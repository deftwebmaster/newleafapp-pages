const appOrigin = 'https://newleafapp.org';
const analyticsURL = 'https://newleafapp-pages.pages.dev/analytics';

async function loadTag() {
  // Some visitors may have used the Pages hostname to store recovery data.
  let databases;
  try { databases = await indexedDB.databases(); }
  catch { return; }
  if (databases.some(database => database.name === 'daymark-local')) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', {
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  window.gtag('set', {
    page_location: `${appOrigin}/`,
    page_title: 'Newleaf',
    page_referrer: '',
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  window.gtag('js', new Date());

  const tag = document.createElement('script');
  tag.async = true;
  tag.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-T8248F8J';
  document.head.append(tag);
}

if (location.origin === appOrigin && window.parent === window && navigator.onLine) {
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.title = 'Newleaf analytics';
  frame.referrerPolicy = 'no-referrer';
  frame.sandbox.add('allow-scripts', 'allow-same-origin');
  frame.setAttribute('credentialless', '');
  frame.src = analyticsURL;
  document.body.append(frame);
} else if (location.href === analyticsURL && window.parent !== window) {
  await loadTag();
}
