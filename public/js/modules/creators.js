import { config } from '../config.js';
import { badge, escape, icon } from '../core/ui.js';

// The whole card links to the business. A byline is shown only when the person isn't the title.
// A card without a crest shows an icon badge instead; note replaces the byline.
function creatorCard({ href, crest, symbol, title, person, personHref, note, description, wide = false }) {
  return `<div class="link-card creator-card${wide ? ' creator-card-wide' : ''}">
    ${crest ? `<img class="icon-badge creator-crest" src="${escape(crest)}" width="48" height="48" alt="" loading="lazy">` : badge(symbol)}
    <span class="card-copy"><strong><a class="creator-link" href="${escape(href)}" rel="noreferrer">${escape(title)}</a></strong>
      ${note ? `<small>${note}</small>` : person ? `<small>By ${personHref ? `<a class="creator-person" href="${escape(personHref)}" rel="noreferrer">${escape(person)}</a>` : escape(person)}</small>` : ''}
      <span>${escape(description)}</span></span>
    ${icon('external', 'card-arrow')}
  </div>`;
}

export function creatorsSection({ divider = false } = {}) {
  return `<section class="home-section${divider ? ' creators-divider' : ''}" aria-labelledby="creators-title">
    <h2 id="creators-title">From the creators</h2>
    <div class="card-grid">
      ${creatorCard({ href: config.gather.join, symbol: 'people', title: config.gather.name, wide: true,
        note: `You’re invited · code <b class="invite-code">${escape(config.gather.invite)}</b>`,
        description: 'A free peer community for adults in recovery. Come together. Grow together.' })}
      ${creatorCard({ href: config.site, crest: config.organizationLogoSmall, title: 'Step One Art', person: 'John Hyder', personHref: config.site,
        description: 'Shop unique artwork that supports people in sober living.' })}
      ${creatorCard({ href: config.partner.site, crest: config.partner.logoSmall, title: config.partner.name,
        description: 'Website development, graphic design, and custom app creation.' })}
    </div>
  </section>`;
}
