import { arrivalSource } from './core/analytics-source.js';

if (location.origin === 'https://newleafapp.org' && window.parent === window && navigator.onLine) {
  const url = new URL('https://metrics.newleafapp.org/');
  const source = arrivalSource(document.referrer, new URL(location.href).searchParams);
  url.search = new URLSearchParams(source);

  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.title = 'Newleaf analytics';
  frame.referrerPolicy = 'no-referrer';
  frame.sandbox.add('allow-scripts', 'allow-same-origin');
  frame.src = url.href;
  document.body.append(frame);
}
