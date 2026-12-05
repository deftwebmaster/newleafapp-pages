// The static guide pages, robots.txt and sitemap.xml are generated from the library and committed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { buildSite, checkSite, siteCards } from '../scripts/build-site.mjs';
import { moduleGraph, withPreloads } from '../scripts/preload.mjs';

const content = JSON.parse(readFileSync(new URL('../public/content/library.json', import.meta.url), 'utf8'));

test('generated pages are up to date (run npm run build:site)', () => {
  assert.deepEqual(checkSite(content), []);
});

test('every generated page is in the sitemap, with a canonical link and valid structured data', () => {
  const files = buildSite(content);
  const sitemap = files.get('sitemap.xml');
  for (const [path, html] of files) {
    if (!path.endsWith('index.html')) continue;
    const url = `https://newleafapp.org/${path.replace(/index\.html$/, '')}`;
    assert.ok(sitemap.includes(`<loc>${url}</loc>`), `${url} is missing from the sitemap`);
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${path} has no canonical link`);
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)) JSON.parse(json);
  }
  assert.match(files.get('robots.txt'), /Sitemap: https:\/\/newleafapp\.org\/sitemap\.xml/);
});

test('every page has its own link preview card, and no card is left over (run npm run build:og)', () => {
  const slugs = siteCards(content).map(card => card.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  const folder = new URL('../public/assets/og/', import.meta.url);
  const missing = slugs.filter(slug => !existsSync(new URL(`${slug}.jpg`, folder)));
  assert.deepEqual(missing, []);
  const extra = readdirSync(folder).filter(file => !slugs.includes(file.replace(/\.jpg$/, '')));
  assert.deepEqual(extra, []);
});

test('static pages show only prayers cleared for publication', () => {
  const files = buildSite(content);
  for (const prayer of content.prayers) {
    const cleared = prayer.source?.rightsStatus === 'original-daymark' ||
      (prayer.editorialStatus === 'published' && prayer.source?.rightsStatus === 'approved');
    assert.equal(files.has(`prayers/${prayer.id}/index.html`), cleared, prayer.id);
  }
});

test('the home page structured data parses', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)];
  assert.ok(blocks.length);
  for (const [, json] of blocks) JSON.parse(json);
});

test('index.html preloads every app module (run npm run build:site)', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.equal(html, withPreloads(html));
  assert.ok(moduleGraph().length > 40);
});

test('every guide page opens as an app route inside the app', async () => {
  const { appRouteFor } = await import('../public/js/core/guide-routes.js');
  const paths = [...buildSite(content).keys()].filter(path => path.endsWith('index.html')).map(path => `/${path.replace(/index\.html$/, '')}`);
  const missing = paths.filter(path => !appRouteFor(path));
  assert.deepEqual(missing, []);
  assert.equal(appRouteFor('/steps/step-4/'), 'toolkit/steps/step-4');
  assert.equal(appRouteFor('/find-a-meeting/'), 'meetings/find');
  assert.equal(appRouteFor('/privacy/'), null);
});
