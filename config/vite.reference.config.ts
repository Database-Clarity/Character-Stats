import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [
        {
            name: 'reference-public-data',
            enforce: 'pre',
            transform(code, id) {
                if (!/\/sources\/(?:stats\/[^/]+|movement)\.json$/.test(id)) return;
                // Author notes are deliberately omitted from the published consumer data.
                const data: unknown = JSON.parse(code, (key, value: unknown) =>
                    key === 'Notes' ? undefined : value,
                );
                return JSON.stringify(data);
            },
        },
        react(),
    ],
    root: 'src/reference',
    base: '/reference/',
    build: { outDir: '../../dist/reference', emptyOutDir: true },
});
