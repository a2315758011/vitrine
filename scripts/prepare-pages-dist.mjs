import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = process.cwd();
const srcDist = resolve(root, 'dist');
const outDir = resolve(root, 'dist-pages');
const subpathDir = resolve(outDir, 'vitrine');

await rm(outDir, { recursive: true, force: true });
await mkdir(subpathDir, { recursive: true });

// Place all Vite-built `/vitrine/` static files under `dist-pages/vitrine/`.
await cp(srcDist, subpathDir, { recursive: true });

// Copy index.html to root so Cloudflare Pages native SPA fallback serves HTTP 200
// for deep links like `/vitrine/skills` and `/vitrine/scenes/<slug>`.
await cp(resolve(srcDist, 'index.html'), resolve(outDir, 'index.html'));

const headers = [
  '/vitrine/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/vitrine/draco/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/vitrine/previews/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
].join('\n');

const redirects = ['/ /vitrine/ 308', '/vitrine /vitrine/ 308', ''].join('\n');

await writeFile(resolve(outDir, '_headers'), headers, 'utf8');
await writeFile(resolve(outDir, '_redirects'), redirects, 'utf8');

console.log('[pages] Prepared dist-pages/ with /vitrine/ static assets, SPA fallback, and headers');
