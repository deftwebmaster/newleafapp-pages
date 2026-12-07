export const config = Object.freeze({
  name: 'Newleaf',
  organization: 'StepOneArt',
  brandMark: './assets/icons/newleaf-192.png',
  organizationLogo: './assets/images/steponeart-logo.webp',
  // Small copies for Today and the creator cards. The full size shows only on About.
  organizationLogoSmall: './assets/images/steponeart-logo-192.webp',
  organizationArtwork: './assets/images/steponeart-artwork.webp',
  tagline: 'Just for today. Keep growing.',
  // Used for link previews (index.html) and the Share Newleaf button.
  shareTitle: 'Newleaf · A free, private recovery companion',
  site: 'https://steponeart24.com/',
  // site is the ManicWebmaster studio. personSite is Matt's own homepage, used wherever his name links.
  partner: Object.freeze({ name: 'ManicWebmaster', person: 'Matt Livingston', site: 'https://manicwebmaster.com/',
    personSite: 'https://mattlivingston.com/',
    crest: './assets/images/manicwebmaster-crest.webp', crestSmall: './assets/images/manicwebmaster-crest-192.webp' }),
  deployment: 'https://newleafapp.org/',
  // Reminder notifications are sent by the newleaf-push Worker (edge/push).
  push: Object.freeze({ endpoint: 'https://push.newleafapp.org',
    vapidPublicKey: 'BLTyx3UMMNla9rdKpe1gy5byQRIxOMiQ1eBvf8t06MZi1tjTqbML9R1qOOV2VSngcYxJDtZTGY2Y87nyjupi4eU' }),
  version: '2.0.6',
  themeColor: { light: '#f8f7ef', dark: '#24312b' },
});

export function shareURL(route) {
  const current = new URL('.', location.href);
  const isPreview = ['localhost', '127.0.0.1', '[::1]'].includes(current.hostname);
  const canonical = new URL(config.deployment);
  const base = !isPreview && current.origin === canonical.origin ? canonical : current;
  base.hash = route;
  return base.href;
}
