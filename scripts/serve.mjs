// A small static server for local development, with no dependencies.
//   npm start            serves public/ at http://127.0.0.1:8765/ (npm start -- 8767 for another port)
// Responses aren't cached, so edits show up on reload. The service worker still caches the app shell:
// use Reload to update, or unregister it in the browser's developer tools.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const port = Number(process.argv[2] ?? process.env.PORT) || 8765;
const host = process.env.HOST || '127.0.0.1';
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
};

async function resolve(pathname) {
  const path = normalize(join(root, decodeURIComponent(pathname)));
  if (!path.startsWith(root.endsWith(sep) ? root : root + sep) && path + sep !== root) return null;
  const info = await stat(path).catch(() => null);
  if (info?.isDirectory()) return resolve(`${pathname.replace(/\/?$/, '/')}index.html`);
  return info?.isFile() ? path : null;
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, `http://${request.headers.host}`);
  const path = await resolve(pathname);
  const file = path ?? join(root, '404.html');
  response.writeHead(path ? 200 : 404, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
  response.end(await readFile(file));
}).listen(port, host, () => console.log(`Newleaf at http://${host}:${port}/`));
