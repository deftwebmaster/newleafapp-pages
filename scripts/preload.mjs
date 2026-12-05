// Lists every module the app imports, so index.html can preload them all at once.
// Without this, the browser discovers imports one level at a time: about a dozen round trips on a first visit.
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const start = '<!-- modulepreload:start -->';
const end = '<!-- modulepreload:end -->';

// Static imports only, in the order a depth-first load would reach them.
export function moduleGraph(entries = ['js/app.js', 'js/analytics.js']) {
  const seen = new Set();
  const visit = file => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = readFileSync(join(root, file), 'utf8');
    for (const [, path] of source.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) {
      if (path) visit(relative(root, resolve(dirname(join(root, file)), path)));
    }
  };
  entries.forEach(visit);
  return [...seen];
}

export function preloadBlock() {
  const links = moduleGraph().map(file => `  <link rel="modulepreload" href="./${file}">`);
  return `${start}\n${links.join('\n')}\n  ${end}`;
}

// Returns index.html with the preload block replaced.
export function withPreloads(html) {
  const pattern = new RegExp(`${start}[\\s\\S]*?${end}`);
  if (!pattern.test(html)) throw new Error('index.html is missing the modulepreload markers.');
  return html.replace(pattern, preloadBlock());
}
