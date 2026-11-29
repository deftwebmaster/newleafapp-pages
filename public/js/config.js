export const config = Object.freeze({
  name: 'Newleaf',
  organization: 'StepOneArt',
  brandMark: './assets/icons/newleaf-192.png',
  organizationLogo: './assets/images/steponeart-logo.webp',
  organizationArtwork: './assets/images/steponeart-artwork.webp',
  tagline: 'Just for today. Keep growing.',
  // Used for link previews (index.html) and the Share Newleaf button.
  shareTitle: 'Newleaf · A free, private recovery companion',
  site: 'https://steponeart24.com/',
  // The compact vh crest appears on Today, and the full crest appears on About Newleaf.
  partner: Object.freeze({ name: 'voidhaze', person: 'Matt Livingston', site: 'https://voidhaze.com/',
    designSite: 'https://manicwebmaster.com/',
    mark: './assets/images/voidhaze-mark.webp', logo: './assets/images/voidhaze-crest.webp' }),
  deployment: 'https://newleafapp.org/',
  version: '1.9.3',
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
