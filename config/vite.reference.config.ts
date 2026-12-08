import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED_DEV_FILES = new Set(['locale/en.json', 'src/reference/layout.json']);

function referenceDevSyncPlugin(): Plugin {
    return {
        name: 'reference-dev-sync',
        configureServer(server) {
            server.middlewares.use('/reference/__dev/sync', async (req, res, next) => {
                if (req.method === 'GET') {
                    try {
                        const [localeText, layoutText] = await Promise.all([
                            fs.readFile(path.join(repoRoot, 'locale/en.json'), 'utf8'),
                            fs
                                .readFile(path.join(repoRoot, 'src/reference/layout.json'), 'utf8')
                                .catch(() => '{"lines":{},"order":{}}\n'),
                        ]);
                        res.setHeader('Content-Type', 'application/json');
                        res.setHeader('Cache-Control', 'no-store');
                        res.end(
                            JSON.stringify({
                                locale: JSON.parse(localeText),
                                layout: JSON.parse(layoutText),
                                head: String(Date.now()),
                                branch: 'local-dev',
                            }),
                        );
                    } catch (error) {
                        res.statusCode = 500;
                        res.setHeader('Content-Type', 'application/json');
                        res.end(
                            JSON.stringify({
                                error:
                                    error instanceof Error
                                        ? error.message
                                        : 'Failed to read repo files',
                            }),
                        );
                    }
                    return;
                }
                if (req.method === 'POST') {
                    try {
                        const chunks: Buffer[] = [];
                        for await (const chunk of req) {
                            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
                        }
                        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
                            files?: Record<string, string>;
                        };
                        const files = body.files ?? {};
                        const entries = Object.entries(files);
                        if (entries.length === 0) {
                            res.statusCode = 400;
                            res.end(JSON.stringify({ error: 'No files provided' }));
                            return;
                        }
                        for (const [filePath, content] of entries) {
                            if (!ALLOWED_DEV_FILES.has(filePath) || typeof content !== 'string') {
                                res.statusCode = 400;
                                res.end(JSON.stringify({ error: `Disallowed file: ${filePath}` }));
                                return;
                            }
                            JSON.parse(content);
                        }
                        for (const [filePath, content] of entries) {
                            const fullPath = path.join(repoRoot, filePath);
                            await fs.writeFile(fullPath, content, 'utf8');
                        }
                        res.setHeader('Content-Type', 'application/json');
                        res.end(
                            JSON.stringify({
                                sha: String(Date.now()),
                                branch: 'local-dev',
                            }),
                        );
                    } catch (error) {
                        res.statusCode = 400;
                        res.setHeader('Content-Type', 'application/json');
                        res.end(
                            JSON.stringify({
                                error:
                                    error instanceof Error
                                        ? error.message
                                        : 'Failed to write repo files',
                            }),
                        );
                    }
                    return;
                }
                next();
            });
        },
    };
}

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
        referenceDevSyncPlugin(),
        react(),
    ],
    root: 'src/reference',
    base: '/reference/',
    build: { outDir: '../../dist/reference', emptyOutDir: true },
});
