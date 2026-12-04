// Release checks: the offline shell, the manifest and the content library hold together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
const files = dir => readdirSync(join(root, dir)).flatMap(name => {
  const path = join(dir, name);
  return statSync(join(root, path)).isDirectory() ? files(path) : [path];
});

test('every app script is in the offline shell, and every shell file exists', () => {
  const source = read('sw.js');
  const shell = JSON.parse(source.match(/const shell = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
  for (const path of files('js')) assert.ok(shell.includes(path), `${path} is missing from sw.js`);
  for (const path of shell) assert.ok(path === '' || existsSync(join(root, path)), `${path} does not exist`);
});

test('every manifest image exists', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const images = [...manifest.icons, ...(manifest.screenshots ?? []), ...(manifest.shortcuts ?? []).flatMap(item => item.icons ?? [])];
  for (const { src } of images) assert.ok(existsSync(join(root, src)), `${src} does not exist`);
});

test('the app version and cache version move together', () => {
  const version = read('js/config.js').match(/version: '([^']+)'/)[1];
  const cache = read('sw.js').match(/CACHE_VERSION = '([^']+)'/)[1];
  assert.ok(cache.startsWith(`${version}-`), `CACHE_VERSION ${cache} should start with ${version}-`);
});

test('library cross-references resolve', () => {
  const content = JSON.parse(read('content/library.json'));
  const prayers = new Set(content.prayers.map(item => item.id));
  const readings = new Set(content.readings.map(item => item.id));
  const resources = new Set([...content.steps, ...content.readings, ...content.worksheets, ...content.resources].map(item => item.id));
  const missing = [];
  const need = (set, id, where) => { if (!set.has(id)) missing.push(`${where} → ${id}`); };
  for (const prayer of content.prayers) {
    prayer.related.forEach(id => need(prayers, id, `prayer ${prayer.id}`));
    prayer.categories.forEach(id => { if (!content.prayerCategories[id]) missing.push(`prayer ${prayer.id} → category ${id}`); });
  }
  for (const item of content.situations) {
    item.prayers.forEach(id => need(prayers, id, `situation ${item.id}`));
    need(readings, item.reading, `situation ${item.id}`);
  }
  for (const step of content.steps) {
    step.prayers.forEach(id => need(prayers, id, `step ${step.id}`));
    [...step.related, ...step.worksheets].forEach(id => need(resources, id, `step ${step.id}`));
    need(readings, step.reading, `step ${step.id}`);
  }
  for (const item of [...content.readings, ...content.resources]) (item.related ?? []).forEach(id => need(resources, id, item.id));
  for (const practice of content.practices) {
    for (const section of practice.sections) {
      if (section.prayer) need(prayers, section.prayer, `practice ${practice.id}`);
      if (section.reading) need(readings, section.reading, `practice ${practice.id}`);
    }
  }
  const ids = [...content.prayers, ...content.steps, ...content.readings, ...content.worksheets, ...content.resources].map(item => item.id);
  assert.equal(new Set(ids).size, ids.length, 'IDs are unique');
  assert.deepEqual(missing, []);
});

test('no file in public/ is left unreferenced', () => {
  const generated = ['guides', 'prayers', 'steps', 'moments', 'practice', 'principles', 'new-to-recovery', 'find-a-meeting']
    .filter(dir => existsSync(join(root, dir))).flatMap(files);
  const sources = ['index.html', 'offline.html', '404.html', 'manifest.webmanifest', 'sw.js', 'css/app.css', ...files('js'), ...generated]
    .map(read).join('\n');
  const assets = files('assets').filter(path => !path.endsWith('OFL.txt'));
  const unused = assets.filter(path => !sources.includes(path.replace(/^assets\//, '')) && !sources.includes(relative('assets', path)));
  assert.deepEqual(unused, []);
});
