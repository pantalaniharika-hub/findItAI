import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState: {
  user: { id: string; email: string } | null;
  lostItemOwnerId: string;
} = {
  user: null,
  lostItemOwnerId: 'owner-user-1',
};

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: mockState.user },
        error: null,
      }),
    },
    from: (table: string) => {
      if (table === 'items') {
        return {
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({
                data: {
                  id: val,
                  type: 'lost',
                  title: 'Navy Headphones',
                  owner_id: mockState.lostItemOwnerId,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'agent_runs') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === 'item_private_details') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { details: 'SECRET_WALLPAPER_AND_SERIAL_9911' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          order: () => ({
            range: async () => ({ data: [], error: null }),
          }),
        }),
      };
    },
  }),
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: () => ({
    from: (table: string) => {
      if (table === 'matches') {
        return {
          select: () => ({
            eq: () => ({
              single: async () => ({
                data: {
                  id: 'match-1',
                  status: 'candidate',
                  lost_item: {
                    id: 'item-1',
                    title: 'Navy Headphones',
                    owner_id: mockState.lostItemOwnerId,
                  },
                  found_item: {
                    id: 'item-2',
                    title: 'Found Headphones',
                    owner_id: 'other-finder-2',
                  },
                },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        from: () => ({}),
      };
    },
  }),
}));

import { GET as getItems } from '@/app/api/items/route';
import { GET as getItemById } from '@/app/api/items/[id]/route';
import { GET as getVerification } from '@/app/api/verifications/[matchId]/route';

describe('API Auth Guard & Private Detail Isolation', () => {
  beforeEach(() => {
    mockState.user = null;
    mockState.lostItemOwnerId = 'owner-user-1';
  });

  it('rejects unauthenticated callers with HTTP 401 on protected routes', async () => {
    const res1 = await getItems(new Request('http://localhost:3000/api/items'));
    expect(res1.status).toBe(401);

    const res2 = await getItemById(new Request('http://localhost:3000/api/items/item-1'), {
      params: Promise.resolve({ id: 'item-1' }),
    });
    expect(res2.status).toBe(401);

    const res3 = await getVerification(
      new Request('http://localhost:3000/api/verifications/match-1'),
      {
        params: Promise.resolve({ matchId: 'match-1' }),
      },
    );
    expect(res3.status).toBe(401);
  });

  it('never leaks ownPrivateDetails to another authenticated user on /api/items/[id]', async () => {
    mockState.user = { id: 'other-finder-2', email: 'finder@campus.edu' };
    const res = await getItemById(new Request('http://localhost:3000/api/items/item-1'), {
      params: Promise.resolve({ id: 'item-1' }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ownPrivateDetails: string | null; isOwner: boolean };
    expect(json.isOwner).toBe(false);
    expect(json.ownPrivateDetails).toBeNull();
  });

  it('returns ownPrivateDetails only when caller owns the lost report', async () => {
    mockState.user = { id: 'owner-user-1', email: 'owner@campus.edu' };
    const res = await getItemById(new Request('http://localhost:3000/api/items/item-1'), {
      params: Promise.resolve({ id: 'item-1' }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ownPrivateDetails: string | null; isOwner: boolean };
    expect(json.isOwner).toBe(true);
    expect(json.ownPrivateDetails).toBe('SECRET_WALLPAPER_AND_SERIAL_9911');
  });

  it('blocks non-owners from accessing /api/verifications/[matchId] with HTTP 403', async () => {
    mockState.user = { id: 'other-finder-2', email: 'finder@campus.edu' };
    const res = await getVerification(
      new Request('http://localhost:3000/api/verifications/match-1'),
      {
        params: Promise.resolve({ matchId: 'match-1' }),
      },
    );
    expect(res.status).toBe(403);
  });
});
