import { analyticsSource } from '../public/js/core/analytics-source.js';

const appOrigin = 'https://newleafapp.org';
const measurementId = 'G-K2LRV47X7J';

export default {
  fetch(request) {
    const url = new URL(request.url);
    if (url.hostname !== 'metrics.newleafapp.org' || url.pathname !== '/' || request.method !== 'GET') {
      return new Response(null, { status: 404 });
    }

    const { source, medium } = analyticsSource(url.searchParams.get('source'), url.searchParams.get('medium'));
    const analyticsStorage = request.cf?.country === 'US' && request.headers.get('Sec-GPC') !== '1'
      ? 'granted' : 'denied';
    const nonce = crypto.randomUUID();
    const page = {
      page_location: `${appOrigin}/`,
      page_title: 'Newleaf',
      page_referrer: '',
      campaign_source: source,
      campaign_medium: medium,
    };
    const config = {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_domain: 'none',
      cookie_expires: 90 * 24 * 60 * 60,
      cookie_update: false,
    };

    return new Response(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Newleaf analytics</title>
<script nonce="${nonce}">
  if (window.parent !== window) {
    window.dataLayer = [];
    function gtag() { window.dataLayer.push(arguments); }
    gtag('consent', 'default', {
      analytics_storage: '${analyticsStorage}',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    gtag('set', ${JSON.stringify(page)});
    gtag('set', 'ads_data_redaction', true);
    gtag('js', new Date());
    gtag('config', '${measurementId}', ${JSON.stringify(config)});
    gtag('event', 'page_view', ${JSON.stringify(page)});

    const tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=${measurementId}';
    document.head.append(tag);
  }
</script>
</html>`, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': [
          "default-src 'none'",
          `script-src 'nonce-${nonce}' https://www.googletagmanager.com`,
          'connect-src https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com',
          'img-src https://*.google-analytics.com https://www.googletagmanager.com',
          `frame-ancestors ${appOrigin}`,
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; '),
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex',
      },
    });
  },
};
