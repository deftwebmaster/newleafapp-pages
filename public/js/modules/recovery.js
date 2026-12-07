import { find } from '../core/content.js';
import { backupContactActions, phoneListActions, badge, card, escape, external, favoriteButton, heading, icon, list, paragraphs, readingSection, shareButton, sponsorActions } from '../core/ui.js';
import { breathePage, breathePanel, mountBreathe } from './breathe.js';
import { haltSection, mountHalt, urgeSurfPage } from './urge-surf.js';

export function prayerLinks(ids, content) {
  return `<div class="card-grid">${ids.map(id => find(content.prayers, id)).filter(Boolean).map(prayer =>
    card({ href: `#/prayers/${prayer.id}`, title: prayer.title, symbol: 'book' })).join('')}</div>`;
}

export function readingLink(id, content) {
  const reading = find(content.readings, id);
  if (!reading) return '';
  return card({ href: `#/toolkit/readings/${reading.id}`, title: reading.title,
    description: reading.reference, symbol: 'book', tone: 'amber' });
}

export function newToRecovery({ content, parts }) {
  const guide = content.newToRecovery;
  if (parts.length || !guide) return null;

  return { title: guide.title, html: `<article class="reading newcomer-guide">
    ${heading({ title: guide.title, intro: guide.intro, back: '#/today', backLabel: 'Today' })}
    ${guide.sections.map(section => `<section class="reading-section">
      <header class="newcomer-section-heading">
        ${badge(section.icon, section.tone)}<h2>${escape(section.title)}</h2>
      </header>
      ${paragraphs(section.text)}
      ${section.example ? `<blockquote><p>${escape(section.example)}</p></blockquote>` : ''}
      ${section.actions ? list(section.actions, true) : ''}
      <div class="actions">${section.links.map(link => link.href.startsWith('#/')
        ? `<a class="button secondary" href="${escape(link.href)}">${escape(link.label)} ${icon('arrow')}</a>`
        : external(link.href, link.label)).join('')}</div>
    </section>`).join('')}
    ${card({ href: '#/moment', title: 'I Need a Moment', description: 'Find a next step for what you’re feeling right now.', symbol: 'pause', tone: 'amber' })}
    </article>` };
}

// The U.S. numbers show first where the device appears to be in the U.S. Elsewhere, local help leads.
const usTimeZone = /^(?:America\/(?:New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Sitka|Nome|Adak|Yakutat|Metlakatla|Menominee|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)|Pacific\/Honolulu)$/;

export function inUnitedStates() {
  let zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''; } catch { /* Unknown time zone. */ }
  if (zone) return usTimeZone.test(zone);
  try { return new Intl.Locale(navigator.language).region === 'US'; } catch { return false; }
}

function crisisHelp(content) {
  const us = `<div class="actions"><a class="button" href="tel:911">Call 911 (U.S.)</a>
    <a class="button secondary" href="tel:988">Call 988 (U.S.)</a><a class="button secondary" href="sms:988">Text 988 (U.S.)</a></div>
    <p>The U.S. 988 Lifeline offers crisis support for emotional distress and substance use.</p>`;
  const local = content.references.helplines ? `<p>${external(content.references.helplines, 'Find a free, confidential helpline in your country')}</p>` : '';
  return `<section class="support-panel" aria-labelledby="live-support">
    <h2 id="live-support">${icon('phone')} Live support</h2>
    <p>If there’s immediate danger, a suspected overdose, or a medical emergency, call your local emergency number now.</p>
    ${inUnitedStates() ? `${us}<p>Outside the U.S., use your local crisis service.</p>${local}` :
      `${local}<details class="crisis-us"><summary>In the United States</summary>${us}</details>`}
    <p>${external(content.references.crisis, 'SAMHSA crisis resources')} · Phone and text require service.</p>
    </section>`;
}

// A quiet line on the I Need a Moment page, so emergency help is never more than a scroll away.
function crisisLine(content) {
  const help = content.references.helplines ? `, or <a href="${escape(content.references.helplines)}" rel="noreferrer">find a helpline in your country</a>` : '';
  return `<p class="moment-crisis">${icon('phone')} In immediate danger or crisis? ${inUnitedStates() ?
    `<a href="tel:988">Call</a> or <a href="sms:988">text 988</a> (U.S.), or call <a href="tel:911">911</a> in an emergency.` :
    `Call your local emergency number now${help}.`}</p>`;
}

function momentContacts({ sponsor, backupContact, phoneList }) {
  return `${sponsor || !backupContact ? `<div class="actions">${sponsorActions(sponsor)}</div>` : ''}
    ${backupContact ? `<div class="backup-contact-actions"><p class="muted">Backup contact</p>
      <div class="actions">${backupContactActions(backupContact)}</div></div>` : ''}
    ${phoneList?.length ? `<div class="backup-contact-actions"><p class="muted">Your phone list</p>${phoneListActions(phoneList, { limit: 3 })}</div>` :
      `<p class="muted"><a href="#/settings/people">Add people to your phone list</a> so more help is one tap away.</p>`}`;
}

export function moments({ content, parts, state }) {
  if (parts.length === 1 && parts[0] === 'breathe') return { ...breathePage(), mount: mountBreathe };
  if (parts.length === 1 && parts[0] === 'urge-surf') return urgeSurfPage();
  if (!parts.length) {
    const mount = root => { mountBreathe(root); mountHalt(root); };
    return { title: 'I Need a Moment', mount, html: `<div class="moment-layout">
      ${heading({ title: 'What’s happening right now?', intro: 'Choose what fits this moment. You can start with one small action.',
        kicker: 'I Need a Moment', back: '#/today', backLabel: 'Today' })}
      <div class="moment-first${state.sponsor || state.backupContact || state.phoneList.length ? ' has-contacts' : ''}">
        ${breathePanel({ compact: true })}
        <section class="sponsor-panel" aria-labelledby="sponsor-title">
          <h2 id="sponsor-title">${state.sponsor || state.backupContact || state.phoneList.length ? 'Reach out now' : 'Keep your sponsor close'}</h2>
          <p>${state.sponsor || state.backupContact || state.phoneList.length ? 'A short call can change the direction of a day.' : 'Save a number once, then call or text in one tap. It stays on this device.'}</p>
          ${momentContacts(state)}
        </section>
      </div>
      ${crisisLine(content)}
      <div class="card-grid moment-tools">
        ${card({ href: '#/moment/urge-surf', title: 'Ride out a craving', description: 'A guided timer for letting a craving rise and pass.', symbol: 'wind', tone: 'amber' })}
        ${card({ href: '#/check-in', title: 'Daily check-in', description: 'Note your mood, cravings and what set them off.', symbol: 'pulse', tone: 'sage' })}
      </div>
      ${haltSection()}
      <h2 class="moment-choose">Or choose what fits</h2>
      <div class="card-grid moment-grid">${content.situations.map(item => card({
        href: `#/moment/${item.id}`, title: item.title, symbol: item.icon, tone: item.tone,
      })).join('')}</div></div>` };
  }
  const item = parts.length === 1 ? find(content.situations, parts[0]) : null;
  if (!item) return null;
  const urgentHelp = item.urgent ? crisisHelp(content) : '';
  const title = item.detailTitle ?? item.title;
  return { title, html: `<article class="reading moment-reading">
    ${heading({ title, intro: item.grounding, back: '#/moment', backLabel: 'I Need a Moment' })}
    ${urgentHelp}
    ${readingSection('What you can do now', list(item.actions, true))}
    ${readingSection('Reach out', `${paragraphs([item.connection])}${momentContacts(state)}`)}
    ${item.id === 'urge' ? card({ href: '#/moment/urge-surf', title: 'Ride out this craving', description: 'A guided timer that helps you let it rise and pass.', symbol: 'wind', tone: 'amber' }) : ''}
    ${card({ href: '#/moment/breathe', title: 'Breathe first', description: 'A minute of slow breathing before the next step.', symbol: 'wind', tone: 'lavender' })}
    ${readingSection('A principle to come back to', paragraphs([item.principle]))}
    ${readingSection('Prayers for this moment', prayerLinks(item.prayers, content))}
    ${readingSection('Suggested reading', readingLink(item.reading, content))}
    </article>` };
}

export function practice({ parts, content, state }) {
  if (!parts.length) {
    return { title: 'Daily Practice', html: `
      ${heading({ title: 'Daily Practice', intro: 'Take a few quiet minutes at the start or end of your day.' })}
      <div class="card-grid">${content.practices.map(item => card({ href: `#/practice/${item.id}`,
        title: item.title, description: item.short, symbol: item.icon, tone: item.tone })).join('')}
      ${card({ dialogAction: 'reminders', title: 'Daily reminders', symbol: 'calendar', tone: 'lavender',
        description: 'Add morning and evening reminders to your calendar.' })}</div>` };
  }

  const item = parts.length === 1 ? find(content.practices, parts[0]) : null;
  if (!item) return null;
  return { title: item.title, shareTitle: item.title, html: `<article class="reading practice">
    ${heading({ title: item.title, intro: item.intro, kicker: 'Daily Practice', back: '#/today', backLabel: 'Today' })}
    <div class="actions reading-actions">${favoriteButton(state, `practice/${item.id}`)}${shareButton()}</div>
    ${item.sections.map(section => readingSection(section.title,
      `${paragraphs(section.text ?? [])}${section.questions ? list(section.questions) : ''}
      ${section.reading ? readingLink(section.reading, content) : ''}${section.prayer ? prayerLinks([section.prayer], content) : ''}`)).join('')}
    ${card({ href: '#/journal', title: item.id === 'evening' ? 'Write tonight’s inventory' : 'Open your journal', symbol: 'pen', tone: 'clay',
      description: 'Three gratitudes and a few honest lines, kept on this device.' })}
    </article>` };
}
