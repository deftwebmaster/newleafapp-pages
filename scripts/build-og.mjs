// Draws the link preview card for every guide page into public/assets/og/.
//   npm run build:og, then open the printed address in a browser and leave it open until it says Saved.
// The browser draws each card on a canvas, and this script saves it as a JPEG with macOS sips.
// Run it after npm run build:site whenever page titles change. npm test checks every card exists.
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { siteCards } from './build-site.mjs';

const here = fileURLToPath(new URL('./og/', import.meta.url));
const publicRoot = fileURLToPath(new URL('../public/', import.meta.url));
const target = join(publicRoot, 'assets/og');
const scratch = join(tmpdir(), 'newleaf-og');
const port = Number(process.env.PORT) || 8766;
const content = JSON.parse(readFileSync(join(publicRoot, 'content/library.json'), 'utf8'));
const cards = siteCards(content);
const slugs = new Set(cards.map(card => card.slug));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
mkdirSync(target, { recursive: true });
mkdirSync(scratch, { recursive: true });
let saved = 0;

const body = request => new Promise((resolve, reject) => {
  const chunks = [];
  request.on('data', chunk => chunks.push(chunk));
  request.on('end', () => resolve(Buffer.concat(chunks)));
  request.on('error', reject);
});

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (request.method === 'POST' && pathname.startsWith('/save/')) {
    const slug = pathname.slice(6);
    if (!slugs.has(slug)) return response.writeHead(404).end();
    const png = join(scratch, `${slug}.png`);
    writeFileSync(png, await body(request));
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82', png, '--out', join(target, `${slug}.jpg`)], { stdio: 'ignore' });
    saved += 1;
    return response.writeHead(204).end();
  }
  if (request.method === 'POST' && pathname === '/done') {
    // Remove cards for pages that no longer exist.
    for (const file of readdirSync(target)) if (!slugs.has(file.replace(/\.jpg$/, ''))) rmSync(join(target, file));
    response.writeHead(204).end();
    console.log(`Saved ${saved} cards to public/assets/og/.`);
    server.close();
    return;
  }
  if (pathname === '/cards.json') return response.writeHead(200, { 'Content-Type': types['.json'] }).end(JSON.stringify(cards));
  const file = pathname === '/' ? join(here, 'render.html') : pathname.startsWith('/public/') ?
    normalize(join(publicRoot, pathname.slice(8))) : normalize(join(here, pathname.slice(1)));
  if (!file.startsWith(publicRoot) && !file.startsWith(here)) return response.writeHead(403).end();
  let data;
  try { data = readFileSync(file); } catch { return response.writeHead(404).end(); }
  response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data);
}).listen(port, '127.0.0.1', () => console.log(`Open http://127.0.0.1:${port}/ to draw ${cards.length} cards.`));
