import { config } from '../config.js';
import { escape, icon } from '../core/ui.js';

function creatorCard({ href, crest, title, person, description }) {
  return `<a class="link-card" href="${escape(href)}" rel="noreferrer">
    <img class="icon-badge creator-crest" src="${escape(crest)}" width="48" height="48" alt="" loading="lazy">
    <span class="card-copy"><strong>${escape(title)}</strong>
      <small>By ${escape(person)}</small><span>${escape(description)}</span></span>
    ${icon('external', 'card-arrow')}
  </a>`;
}

export function creatorsSection({ divider = false } = {}) {
  return `<section class="home-section${divider ? ' creators-divider' : ''}" aria-labelledby="creators-title">
    <h2 id="creators-title">From the creators</h2>
    <div class="card-grid">
      ${creatorCard({ href: config.site, crest: config.organizationLogo, title: 'Step One Art', person: 'John Hyder',
        description: 'Shop unique artwork that supports people in sober living.' })}
      ${creatorCard({ href: config.partner.site, crest: config.partner.crest, title: config.partner.name, person: config.partner.person,
        description: 'Website development, graphic design, and custom app creation.' })}
    </div>
  </section>`;
}
