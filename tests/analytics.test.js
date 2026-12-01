import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../edge/analytics-worker.js';
import { arrivalSource } from '../public/js/core/analytics-source.js';

test('arrival attribution keeps only recognized source labels and broad referral categories', () => {
  const privateParams = new URLSearchParams('utm_source=private-value&utm_medium=referral&note=private-value');
  assert.deepEqual(arrivalSource('https://steponeart24.com/private-path?name=private-value', privateParams),
    { source: 'steponeart', medium: 'referral' });
  assert.deepEqual(arrivalSource('https://private-source.example/private-path', privateParams),
    { source: 'other', medium: 'referral' });
  assert.deepEqual(arrivalSource('https://newleafapp.org/#/journal', privateParams), {});
  assert.deepEqual(arrivalSource('', new URLSearchParams('utm_source=qr&utm_medium=referral')),
    { source: 'qr', medium: 'referral' });
});

test('the analytics frame loads GA4 worldwide and limits browser identifiers', async () => {
  for (const [country, gpc, storage] of [
    ['US', '0', 'granted'],
    ['US', '1', 'denied'],
    ['FR', '0', 'denied'],
    [undefined, '0', 'denied'],
  ]) {
    const request = new Request('https://metrics.newleafapp.org/?source=google&medium=organic&private=secret',
      { headers: { 'Sec-GPC': gpc } });
    request.cf = { country };
    const response = worker.fetch(request);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors https:\/\/newleafapp\.org/);
    assert.match(html, new RegExp(`analytics_storage: '${storage}'`));
    assert.match(html, /gtag\/js\?id=G-K2LRV47X7J/);
    assert.match(html, /"page_location":"https:\/\/newleafapp\.org\/"/);
    assert.match(html, /"campaign_source":"google"/);
    assert.doesNotMatch(html, /secret/);
  }
});

test('the analytics Worker only serves its dedicated frame and ignores arbitrary attribution values', async () => {
  assert.equal(worker.fetch(new Request('https://newleafapp.org/')).status, 404);
  assert.equal(worker.fetch(new Request('https://metrics.newleafapp.org/journal')).status, 404);
  const response = worker.fetch(new Request('https://metrics.newleafapp.org/?source=secret&medium=referral'));
  assert.doesNotMatch(await response.text(), /secret|campaign_source/);
});
