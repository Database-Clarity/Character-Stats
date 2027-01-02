// Puts a preview build together the way the live site is laid out: the editor, the partner
// reference, and the files next to them. Run by `npm run build:preview`.
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';

const out = 'dist-preview';
await rm(out, { recursive: true, force: true });
await mkdir(out + '/editor', { recursive: true });
await cp('dist/index.html', out + '/editor/index.html');
await cp('dist/assets', out + '/editor/assets', { recursive: true });
await cp('dist/reference', out + '/reference', { recursive: true });
for (const path of ['locale', 'update.json', 'schema.json', 'character-stats.d.ts'])
    await cp(path, out + '/' + path, { recursive: true });
await writeFile(out + '/robots.txt', 'User-agent: *\nDisallow: /\n');
await writeFile(
    out + '/index.html',
    `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Character Stats preview</title>
<style>body{margin:15vh auto;width:min(100% - 32px,420px);background:#111217;color:#dadaea;font:16px 'Segoe UI',system-ui,sans-serif}a{display:block;margin-top:10px;padding:14px 16px;border:1px solid #444754;background:#22242e;color:#fff;text-decoration:none}</style>
<h1>Character Stats preview</h1>
<a href="/reference/">Partner reference</a>
<a href="/editor/">Editor</a></html>
`,
);
