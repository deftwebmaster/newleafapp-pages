import { config } from '../config.js';
import { escape, icon } from '../core/ui.js';

// The whole card links to the business. A person with a homepage gets their own link in the byline.
function creatorCard({ href, crest, title, person, personHref, description }) {
  return `<div class="link-card creator-card">
    <img class="icon-badge creator-crest" src="${escape(crest)}" width="48" height="48" alt="" loading="lazy">
    <span class="card-copy"><strong><a class="creator-link" href="${escape(href)}" rel="noreferrer">${escape(title)}</a></strong>
      <small>By ${personHref ? `<a class="creator-person" href="${escape(personHref)}" rel="noreferrer">${escape(person)}</a>` : escape(person)}</small>
      <span>${escape(description)}</span></span>
    ${icon('external', 'card-arrow')}
  </div>`;
}

export function creatorsSection({ divider = false } = {}) {
  return `<section class="home-section${divider ? ' creators-divider' : ''}" aria-labelledby="creators-title">
    <h2 id="creators-title">From the creators</h2>
    <div class="card-grid">
      ${creatorCard({ href: config.site, crest: config.organizationLogoSmall, title: 'Step One Art', person: 'John Hyder', personHref: config.site,
        description: 'Shop unique artwork that supports people in sober living.' })}
      ${creatorCard({ href: config.partner.site, crest: config.partner.crestSmall, title: config.partner.name, person: config.partner.person,
        personHref: config.partner.personSite, description: 'Website development, graphic design, and custom app creation.' })}
    </div>
  </section>`;
}
