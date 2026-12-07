// Use fixed labels so shared links cannot pass private query values to analytics.
const sources = [
  ['google', 'organic', ['google.com']],
  ['bing', 'organic', ['bing.com']],
  ['duckduckgo', 'organic', ['duckduckgo.com']],
  ['facebook', 'social', ['facebook.com', 'fb.com']],
  ['instagram', 'social', ['instagram.com']],
  ['reddit', 'social', ['reddit.com']],
  ['youtube', 'social', ['youtube.com', 'youtu.be']],
  ['tiktok', 'social', ['tiktok.com']],
  ['steponeart', 'referral', ['steponeart24.com']],
  ['mattlivingston', 'referral', ['mattlivingston.com']],
  ['manicwebmaster', 'referral', ['manicwebmaster.com']],
  ['qr', 'referral', []],
  ['other', 'referral', []],
];

export function analyticsSource(source, medium) {
  const entry = sources.find(([name, channel]) => name === source && channel === medium);
  return entry ? { source: entry[0], medium: entry[1] } : {};
}

export function arrivalSource(referrer, params) {
  const tagged = analyticsSource(params.get('utm_source'), params.get('utm_medium'));
  if (tagged.source) return tagged;
  if (!referrer) return {};
  let host;
  try { host = new URL(referrer).hostname; }
  catch { return {}; }
  if (host === 'newleafapp.org') return {};

  const entry = sources.find(([, , hosts]) => (
    hosts.some(domain => host === domain || host.endsWith(`.${domain}`))
  ));
  return entry ? { source: entry[0], medium: entry[1] } : { source: 'other', medium: 'referral' };
}
