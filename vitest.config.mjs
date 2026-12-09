import { defineConfig } from 'vitest/config';
const rootDir = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
export default defineConfig({
    resolve: {
        alias: {
            '@': rootDir,
        },
    },
    test: {
        globals: true,
        environment: 'node',
    },
});
