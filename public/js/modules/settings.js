import { config } from '../config.js';
import { find } from '../core/content.js';
import { formatDate } from '../core/dates.js';
import { canEncrypt } from '../core/backup.js';
import { badge, card, escape, external, heading, icon, readingSection, telHref } from '../core/ui.js';
import { creatorsSection } from './creators.js';
import { toolkitItem, toolkitTitle } from './toolkit.js';
import { lockSection } from './privacy-lock.js';
import { notificationSection } from './notifications.js';

const labels = {
  theme: { system: 'Follow device', light: 'Light', dark: 'Dark' },
  language: { original: 'Original', modern: 'Modern Language' },
  size: { standard: 'Standard', large: 'Large', largest: 'Extra large' },
  motion: { system: 'Follow device', reduced: 'Reduce motion' },
  shortcut: { none: 'No shortcut', journal: 'Resume journal', host: 'Meeting Spark Host Mode', morning: 'Morning Reflection',
    'step-work': 'Continue step work', 'check-in': 'Daily check-in' },
};
const aboutTitle = `About ${config.name}`;

export function preferenceField(key, label, value) {
  return `<label class="field"><span>${escape(label)}</span><select name="${key}">
    ${Object.entries(labels[key]).map(([id, option]) =>
      `<option value="${id}" ${id === value ? 'selected' : ''}>${escape(option)}</option>`).join('')}
    </select></label>`;
}

export function more({ parts }) {
  if (parts.length) return null;
  return { title: 'More', html: `${heading({ title: 'More' })}
    <div class="card-grid">${[
      ['settings', 'Settings', 'Choose preferences and manage local data.', 'settings'],
      ['new-to-recovery', 'New to Recovery', 'Find a place to start with meetings, sponsorship, and daily practice.', 'leaf'],
      ['favorites', 'Favorites', 'Return to prayers, topics, and resources you’ve saved.', 'heart'],
      ['sobriety', 'Sobriety tracker', 'Dates, calendar days and milestones.', 'leaf'],
      ['practice', 'Daily Practice', 'Guided morning and evening reflections.', 'sunrise'],
      ['principles', 'Spiritual principles', 'A principle to practice each day.', 'leaf'],
      ['journal', 'Journal', 'Gratitude lists and evening inventories, kept on this device.', 'pen'],
      ['check-in', 'Daily check-in', 'Mood, cravings and triggers, with a 30-day view.', 'pulse'],
      ['meetings', 'Meetings', 'Log meetings, set a home group and track 90\u00a0in\u00a090.', 'calendar-check'],
      ['meetings/find', 'Find a meeting', 'Meetings near you and online.', 'search'],
      ['privacy', 'Privacy', 'See what the app stores on your device.', 'lock'],
      ['about', aboutTitle, 'Meet the partners behind the app.', 'people'],
    ].map(([id, title, description, symbol]) => card({ href: `#/${id}`, title, description, symbol })).join('')}
    ${card({ dialogAction: 'share-qr', title: 'Share by QR code', description: 'Let someone scan to open Newleaf.', symbol: 'qr' })}</div>
    ${creatorsSection({ divider: true })}` };
}

export function favorites({ parts, content, state }) {
  if (parts.length) return null;
  const saved = state.favorites.map(key => {
    const [group, , id] = key.split('/');
    if (group === 'meeting-spark') {
      const topic = find(content.meetingSpark?.topics ?? [], id);
      return topic && card({ href: `#/${key}`, title: topic.title, symbol: 'people', description: 'Meeting Spark' });
    }
    const items = { prayers: content.prayers, practice: content.practices, principles: content.principles ?? [] };
    const item = group === 'toolkit' ? toolkitItem(content, id) : find(items[group] ?? [], key.split('/')[1]);
    if (!item) return null;
    return card({ href: `#/${key}`, title: toolkitTitle(item), symbol: group === 'prayers' ? 'book' : group === 'principles' ? 'leaf' : 'heart',
      description: { toolkit: 'Sponsor Toolkit', prayers: 'Prayer Library', principles: 'Spiritual principle' }[group] ?? 'Daily Practice' });
  }).filter(Boolean);
  return { title: 'Favorites', html: `${heading({ title: 'Favorites', back: '#/more', backLabel: 'More' })}
    ${saved.length ? `<div class="card-grid">${saved.join('')}</div>` : `<p class="panel empty">Save a prayer, reflection, sponsor resource, or Meeting Spark topic to find it here.</p>`}` };
}

function contactSection(title, contact, label, action, intro) {
  return readingSection(title, `<p>${contact ?
    `${escape(contact.name || label)} · <a href="tel:${escape(telHref(contact.phone))}">${escape(contact.phone)}</a>` : intro}</p>
    <div class="actions"><button class="button secondary" data-action="edit-${action}">${icon('phone')} ${contact ? 'Edit contact' : 'Add contact'}</button>
    ${contact ? `<button class="button quiet" data-action="remove-${action}">Remove</button>` : ''}</div>`, 3);
}

function storageNote(persistence) {
  if (persistence === 'persisted') return `<p class="muted">${icon('check')} This browser has agreed to keep ${escape(config.name)}’s data until you remove it.</p>`;
  if (persistence === 'best-effort') {
    return `<p class="muted">This browser may clear ${escape(config.name)}’s data if the device runs low on space or the site goes unused for a while. Installing the app helps. Keep a recent backup either way.</p>
      <p><button class="button quiet" type="button" data-action="persist-storage">Ask this browser to keep my data</button></p>`;
  }
  return '';
}

// Settings are grouped so the page opens short. A route such as #/settings/privacy opens one group.
export const settingsGroups = Object.freeze({
  people: { title: 'Your people', summary: 'Sponsor, backup contact, phone list and sponsor mode', symbol: 'people' },
  privacy: { title: 'Privacy and your data', summary: 'Passcode, encryption, backups and storage', symbol: 'lock' },
  today: { title: 'Today and appearance', summary: 'Sobriety date, shortcut, notifications, theme and text size', symbol: 'sun' },
  app: { title: 'About this app', summary: 'Install, favorites, privacy and version', symbol: 'leaf' },
});

function group(id, open, body) {
  const { title, summary, symbol } = settingsGroups[id];
  return `<details class="settings-group" id="settings-${id}"${open ? ' open' : ''}>
    <summary>${badge(symbol)}<span class="card-copy"><h2>${escape(title)}</h2><span>${escape(summary)}</span></span>${icon('chevron', 'settings-chevron')}</summary>
    <div class="settings-group-body">${body}</div>
  </details>`;
}

export function settings({ parts, content, state, installable, offlineUnavailable, persistence, canLock, locked, persistent, push }) {
  if (parts.length > 1 || (parts[0] && !Object.hasOwn(settingsGroups, parts[0]))) return null;
  const opened = parts[0];
  const prefs = state.preferences;
  const people = `${contactSection('Your sponsor', state.sponsor, 'Sponsor', 'sponsor',
      'Save your sponsor’s number for one-tap calls and texts from Today and I Need a Moment.')}
    ${contactSection('Backup contact', state.backupContact, 'Backup contact', 'backup-contact',
      'Optionally add a trusted person to call or text from I Need a Moment.')}
    ${readingSection('Phone list', `<p>Add people from meetings and your recovery community. They appear in I Need a Moment for one-tap calls and texts.</p>
      ${state.phoneList.length ? `<ul class="plain-list phone-list">${state.phoneList.map(person => `<li>
        <span class="card-copy"><strong>${escape(person.name)}</strong><span>${escape([person.role, person.phone].filter(Boolean).join(' · '))}</span></span>
        <span class="actions"><button class="button quiet" type="button" data-action="edit-person" data-id="${escape(person.id)}" aria-label="Edit ${escape(person.name)}">Edit</button>
        <button class="button quiet" type="button" data-action="remove-person" data-id="${escape(person.id)}" aria-label="Remove ${escape(person.name)}">Remove</button></span></li>`).join('')}</ul>` : ''}
      <button class="button secondary" type="button" data-action="edit-person" ${state.phoneList.length >= 50 ? 'disabled' : ''}>${icon('people')} Add a person</button>`, 3)}
    ${readingSection('Sponsor mode', `<p>If you sponsor others, keep track of their step, milestones and check-ins. It stays on this device, and your passcode covers it.</p>
      <label class="check-field"><input type="checkbox" name="sponsor-mode" ${prefs.sponsorMode ? 'checked' : ''}> Show sponsor mode on Today</label>
      <p><a class="button secondary" href="#/sponsees">${icon('people')} Your sponsees</a></p>`, 3)}`;
  const privacyAndData = `${lockSection(state, { canLock, locked, persistent, level: 3 })}
    ${readingSection('Backups and storage', `<p>Create a password-protected backup before switching devices or clearing browser data. Keep the file and its password to restore it later.</p>
      <p class="muted" data-last-backup>${state.lastBackup
        ? `Last backup saved ${escape(new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(state.lastBackup))}.`
        : 'No backups recorded on this device.'}</p>
      ${storageNote(persistence)}
      ${canEncrypt ? '' : '<p>Open Newleaf over HTTPS to create or restore encrypted backups.</p>'}
      <div class="actions"><button class="button secondary" data-action="export" ${canEncrypt ? '' : 'disabled'}>Create backup</button>
      <button class="button secondary" data-action="choose-import">Restore backup</button>
      <button class="button danger" data-action="clear-data">Clear personal data</button></div>
      <input type="file" id="import-file" accept=".json,application/json" hidden aria-label="Backup file">`, 3)}`;
  const todayAndLook = `${readingSection('Sobriety date', `<p>${state.date ? escape(formatDate(state.date)) : 'You can add a date whenever you’re ready.'}</p>
      <a class="button secondary" href="#/sobriety">Manage sobriety date ${icon('arrow')}</a>`, 3)}
    ${readingSection('Pinned shortcut', `<form id="shortcut-form">${preferenceField('shortcut', 'Shortcut on Today', prefs.shortcut)}</form>`, 3)}
    ${notificationSection(state, push)}
    ${readingSection('Calendar reminders', `<p>Prefer your calendar? Add morning and evening reflection reminders to it. Your calendar app sends the alerts, with no notifications or account needed.</p>
      <button class="button secondary" type="button" data-action="reminders">${icon('calendar')} Add reminders to calendar</button>`, 3)}
    ${readingSection('Appearance and reading', `<form class="preferences-grid" id="preference-form">
      ${preferenceField('theme', 'Theme', prefs.theme)}
      ${preferenceField('language', 'Prayer language', prefs.language)}
      ${preferenceField('size', 'Reading text size', prefs.size)}
      ${preferenceField('motion', 'Motion', prefs.motion)}
      </form>`, 3)}`;
  const app = `${readingSection(`Install ${config.name}`, `
      ${installable ? `<p><button class="button" data-action="install">Install ${escape(config.name)}</button></p>` : ''}
      <details><summary>iPhone or iPad</summary><p>Open this app in Safari, tap Share, then Add to Home Screen. If shown, turn on Open as Web App and tap Add.</p></details>
      <details><summary>Android</summary><p>In Chrome, open the browser menu and choose Add to Home screen or Install app.</p></details>
      <details><summary>Desktop</summary><p>Use the install icon in the address bar or the browser’s install menu when available. In Safari on supported Macs, choose File, then Add to Dock.</p></details>
      <p>${offlineUnavailable ? 'This browser can’t save the app for offline use. Open it in Safari, Chrome, Edge, or Firefox to install it.' :
        'The app downloads its offline library on your first successful online visit.'}</p>`, 3)}
    ${readingSection('App information', `<div class="actions">
      <a class="button secondary" href="#/favorites">${icon('heart')} Favorites</a>
      <a class="button secondary" href="#/privacy">${icon('lock')} Privacy</a>
      <a class="button secondary" href="#/about">${escape(aboutTitle)}</a></div>
      <p class="muted">App version ${escape(config.version)} · Content version ${escape(content.version)}</p>`, 3)}`;
  return { title: 'Settings', html: `<div class="reading settings">
    ${heading({ title: 'Settings', back: '#/more', backLabel: 'More' })}
    ${group('people', opened === 'people', people)}
    ${group('privacy', opened === 'privacy', privacyAndData)}
    ${group('today', opened === 'today', todayAndLook)}
    ${group('app', opened === 'app', app)}
    </div>` };
}

export function privacy({ parts }) {
  if (parts.length) return null;
  return { title: 'Privacy', html: `<article class="reading">
    ${heading({ title: 'Privacy', intro: 'Your recovery information stays in this browser.', back: '#/more', backLabel: 'More' })}
    ${readingSection('What the app stores', '<p>The app saves your optional sobriety date and earlier sober time, recovery contacts and phone list, journal entries and drafts, daily check-ins, meeting log, Step Four inventory, amends list, sponsees and sponsor notes, favorites, and preferences on your device. It uses your theme preference to set the appearance as the app opens. It downloads app files and recovery readings for offline use.</p><p>There are no accounts or ads. Your browser can retain recently visited addresses.</p>')}
    ${readingSection('Who can see it', '<p>Someone with access to this browser profile can read its stored data. An optional passcode hides your journal, check-ins, Step Four inventory, amends list and sponsee notes, and can also encrypt them on this device. New exports are encrypted with the password you choose. Older backup files are readable by anyone who has a copy. The static host receives normal requests for app files without your sobriety date or personal recovery information.</p>')}
    ${readingSection('Reminder notifications', '<p>Notifications are off unless you turn them on in Settings. To deliver them while the app is closed, Newleaf’s notification service keeps this browser’s push address, your time zone and the reminder times you chose. It doesn’t receive your name, sobriety date, or anything you write. Notifications contain only fixed reminder text, such as “Morning reflection.” Your browser’s push service (Apple, Google, Mozilla or Microsoft) delivers them. Turning notifications off, or clearing your personal data, removes this from the service.</p>')}
    ${readingSection('Site analytics', '<p>When you open Newleaf online, Google Analytics measures visits to the site and broad referral sources, such as Google or Step One Art. It sees the Newleaf home address and standard browser and approximate location information. The tag runs in a separate frame. Recovery screens, form entries, and stored recovery information stay in the app.</p><p>For U.S. visits, Google Analytics can use a browser cookie that lasts up to 90 days to estimate distinct and returning visitors. It runs without analytics cookies for other locations and when your browser sends Global Privacy Control. Analytics advertising features are disabled.</p><p>Cloudflare Web Analytics also counts visits in that same separate frame. It uses no cookies and sees the same limited information: the Newleaf home address, a broad referral source, page load timing, and standard browser and approximate location information.</p>')}
    ${readingSection('Your choices', '<p>Export, import, or erase your personal data from <a href="#/settings/privacy">Settings</a>. Clearing browser storage or removing the app can erase local data. External sites, calls, and sharing services follow their own privacy practices. Shared links point to public resources.</p>')}
    </article>` };
}

export function about({ parts }) {
  if (parts.length) return null;
  const { partner } = config;
  return { title: aboutTitle, html: `<article class="reading">
    ${heading({ title: aboutTitle, intro: 'A free companion for prayer, reflection, sponsorship, and the everyday work of recovery.', back: '#/more', backLabel: 'More' })}
    ${readingSection('The collaboration', `<p>${escape(config.name)} is a collaboration between <a href="${escape(config.site)}" rel="noreferrer">John Hyder</a> and <a href="${escape(partner.site)}" rel="noreferrer">${escape(partner.name)}</a>.</p>
      <p>Original idea by John Hyder, with input by ${escape(partner.name)}. All app development and design by ${escape(partner.name)}.</p>
      <p>John and Matt also run <a href="${escape(config.gather.join)}" rel="noreferrer">${escape(config.gather.name)}</a>, a free peer community for adults in recovery. Newleaf users are invited to join with code <strong>${escape(config.gather.invite)}</strong>.</p>`)}
    <section class="reading-section about-mission">
      <a class="about-seal-link" href="${escape(config.site)}" rel="noreferrer" aria-label="Visit ${escape(config.organization)}">
        <img class="organization-seal" src="${escape(config.organizationLogo)}" width="512" height="512"
          alt="${escape(config.organization)} emblem with wings, a cross, and mountains. The motto reads ‘You are worth it and you can do it.’">
      </a>
      <div class="about-mission-copy">
        <h2>${escape(config.organization)}</h2>
        <p>John Hyder founded ${escape(config.organization)} to support the recovery community through art and service.</p>
        ${external(config.site, `Visit ${config.organization}`)}
      </div>
    </section>
    <section class="reading-section about-mission">
      <a class="about-seal-link" href="${escape(partner.site)}" rel="noreferrer" aria-label="Visit ${escape(partner.name)}">
        <img class="organization-seal" src="${escape(partner.logo)}" width="512" height="512"
          alt="${escape(partner.name)}’s logo: a cartoon monkey in sunglasses with binary code in the lenses.">
      </a>
      <div class="about-mission-copy">
        <h2>${escape(partner.name)}</h2>
        <p>Matt designs and builds websites and apps.</p>
        <p>${external(partner.site, 'Hire Matt for app or web design')}</p>
      </div>
    </section>
    ${readingSection('How Newleaf is built', `<p>${escape(config.name)} keeps your recovery information on your device. There are no accounts or ads, and it works offline once it has loaded.</p>
      <p>Your journal, check-ins, Step Four inventory, amends list and sponsee notes can be locked with a passcode and encrypted. Backups are encrypted with a password you choose.</p>
      <p><a href="#/privacy">Privacy</a></p>`)}
    ${readingSection('An independent resource', `<p>${escape(config.name)} is an independent recovery resource. It is not affiliated with or endorsed by Alcoholics Anonymous. The guides draw on Twelve Step principles and welcome people from any recovery path.</p><p>For support, speak with a sponsor, recovery peer, or qualified care professional. In an emergency, call your local emergency number. The app cannot provide emergency services, treatment, professional care, or sponsorship.</p>`)}
    <div class="about-artwork">
      <a class="about-steponeart-artwork" href="${escape(config.site)}" rel="noreferrer" aria-label="Visit ${escape(config.organization)}">
        <img src="${escape(config.organizationArtwork)}" width="800" height="800" loading="lazy"
          alt="${escape(config.organization)} emblem surrounded by illustrated portraits and mountain landscapes.">
      </a>
      <a href="${escape(partner.site)}" rel="noreferrer" aria-label="Visit ${escape(partner.name)}">
        <img src="${escape(partner.logo)}" width="512" height="512" loading="lazy"
          alt="${escape(partner.name)}’s logo: a cartoon monkey in sunglasses with binary code in the lenses.">
      </a>
    </div>
    </article>` };
}
