'use client';

const SIZE = 29;
const DATA_BYTES = 55;
const EC_BYTES = 15;

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGenerator(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor === 0) continue;
    for (let j = 0; j < gen.length; j++) {
      res[i + j] ^= gfMul(gen[j], factor);
    }
  }
  return res.slice(data.length);
}

function placeFinder(grid: Uint8Array[], reserved: boolean[][], r0: number, c0: number): void {
  for (let r = -1; r <= 7; r++) {
    for (let c = -1; c <= 7; c++) {
      const rr = r0 + r;
      const cc = c0 + c;
      if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE) continue;
      const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      const dark =
        inBox &&
        (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
      grid[rr][cc] = dark ? 1 : 0;
      reserved[rr][cc] = true;
    }
  }
}

function placeAlignment(grid: Uint8Array[], reserved: boolean[][], cr: number, cc: number): void {
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const dark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
      grid[cr + r][cc + c] = dark ? 1 : 0;
      reserved[cr + r][cc + c] = true;
    }
  }
}

function encodeQrMatrix(text: string): Uint8Array[] {
  const bytes = new TextEncoder().encode(text.slice(0, 53));
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  pushBits(0, Math.min(4, DATA_BYTES * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(DATA_BYTES);
  for (let i = 0; i < bits.length / 8; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
    data[i] = val;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < DATA_BYTES; i++, p++) data[i] = pads[p % 2];

  const ec = rsEncode(data, EC_BYTES);
  const allBytes = [...data, ...ec];
  const bitStream: number[] = [];
  for (const b of allBytes) for (let i = 7; i >= 0; i--) bitStream.push((b >> i) & 1);

  const grid = Array.from({ length: SIZE }, () => new Uint8Array(SIZE));
  const reserved = Array.from({ length: SIZE }, () => new Array<boolean>(SIZE).fill(false));

  placeFinder(grid, reserved, 0, 0);
  placeFinder(grid, reserved, 0, SIZE - 7);
  placeFinder(grid, reserved, SIZE - 7, 0);
  placeAlignment(grid, reserved, 22, 22);

  for (let i = 8; i < SIZE - 8; i++) {
    grid[6][i] = i % 2 === 0 ? 1 : 0;
    grid[i][6] = i % 2 === 0 ? 1 : 0;
    reserved[6][i] = true;
    reserved[i][6] = true;
  }
  grid[SIZE - 8][8] = 1;
  reserved[SIZE - 8][8] = true;

  const formatBits = 0x77c4;
  for (let i = 0; i < 15; i++) {
    const bit = (formatBits >> (14 - i)) & 1;
    if (i < 6) {
      grid[8][i] = bit;
      reserved[8][i] = true;
    } else if (i === 6) {
      grid[8][7] = bit;
      reserved[8][7] = true;
    } else if (i === 7) {
      grid[8][8] = bit;
      reserved[8][8] = true;
    } else if (i === 8) {
      grid[7][8] = bit;
      reserved[7][8] = true;
    } else {
      grid[14 - i][8] = bit;
      reserved[14 - i][8] = true;
    }

    if (i < 7) {
      grid[SIZE - 1 - i][8] = bit;
      reserved[SIZE - 1 - i][8] = true;
    } else {
      grid[8][SIZE - 15 + i] = bit;
      reserved[8][SIZE - 15 + i] = true;
    }
  }

  let bitIdx = 0;
  let up = true;
  for (let col = SIZE - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < SIZE; step++) {
      const r = up ? SIZE - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (reserved[r][c]) continue;
        const raw = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
        grid[r][c] = (r + c) % 2 === 0 ? raw ^ 1 : raw;
      }
    }
    up = !up;
  }
  return grid;
}

/** Renders a scannable Version 3-L QR Code SVG for a short token (`<= 53` bytes). */
export function QrCodeBox({ value, size = 164 }: { value: string; size?: number }) {
  const matrix = encodeQrMatrix(value);
  return (
    <div className="inline-flex flex-col items-center rounded-card border border-line-subtle bg-white p-3 shadow-soft">
      <svg
        width={size}
        height={size}
        viewBox={`-2 -2 ${SIZE + 4} ${SIZE + 4}`}
        role="img"
        aria-label={`One-time handover QR code for ${value}`}
        shapeRendering="crispEdges"
      >
        <rect x={-2} y={-2} width={SIZE + 4} height={SIZE + 4} fill="#FFFFFF" />
        {matrix.map((row, r) =>
          Array.from(row).map((cell, c) =>
            cell ? (
              <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0F172A" />
            ) : null,
          ),
        )}
      </svg>
    </div>
  );
}
