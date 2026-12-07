import { config } from '../config.js';
import { dailyIndex, daypart, durationLabel, formatDate, periodDays, sobriety, today, totalDays } from '../core/dates.js';
import { canEncrypt } from '../core/backup.js';
import { growthMark, leafFall } from '../core/growth.js';
import { canRead } from './prayers.js';
import { creatorsSection } from './creators.js';
import { milestoneCardSection, mountMilestoneCard } from './milestone-card.js';
import { principleTodaySection } from './principles.js';
import { sponseeSummary } from './sponsees.js';
import { stepBookmarkTitle } from './toolkit.js';
import { badge, card, escape, heading, icon, sponsorActions } from '../core/ui.js';

const dayparts = {
  morning: { greeting: 'Good morning', icon: 'sunrise', practice: 'morning', cta: 'Begin your morning reflection' },
  afternoon: { greeting: 'Good afternoon', icon: 'sun', href: '#/prayers/pause-prayer', cta: 'Take a midday pause' },
  evening: { greeting: 'Good evening', icon: 'sunrise', practice: 'evening', cta: 'Look back on your day' },
  night: { greeting: 'Rest well tonight', icon: 'moon', practice: 'evening', cta: 'Close the day gently' },
};

function heroTracker(state, stats) {
  if (!stats) {
    return `<a class="hero-tracker" href="#/sobriety">
      <span class="hero-tracker-icon">${growthMark(null, { size: 'tiny' })}</span>
      <span><strong>${state.date ? 'View sobriety date' : 'Set a sobriety date'}</strong>
      <small>${state.date ? 'Check your device date' : 'Start whenever you’re ready'}</small></span>
      ${icon('arrow', 'card-arrow')}</a>`;
  }
  const remaining = stats.next.day - stats.days;
  const total = state.preferences.showTotalDays && state.history.length ? totalDays(state.date, state.history) : 0;
  return `<a class="hero-growth" href="#/sobriety" aria-label="${stats.days.toLocaleString()} calendar ${stats.days === 1 ? 'day' : 'days'} sober. Next milestone ${escape(stats.next.label)} in ${remaining} ${remaining === 1 ? 'day' : 'days'}.${total ? ` ${total.toLocaleString()} total days in recovery.` : ''}">
    ${growthMark(stats, { size: 'hero' })}
    <span class="hero-growth-copy">
      <span class="hero-count">${stats.days.toLocaleString()}</span>
      <span class="hero-count-unit">${stats.days === 1 ? 'day' : 'days'} sober</span>
      <small>Next: ${escape(stats.next.label)} · ${remaining} ${remaining === 1 ? 'day' : 'days'} to go</small>
      ${total ? `<small>${total.toLocaleString()} total days in recovery</small>` : ''}
    </span>
    ${icon('arrow', 'card-arrow')}</a>`;
}

function prayerOfTheDay(content, state, date) {
  const readable = content.prayers.filter(item => canRead(item) && (item.original?.length || item.modern?.length));
  if (!readable.length) return '';
  const [year, month, day] = date.split('-').map(Number);
  const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  const prayer = readable[dailyIndex(dayNumber, readable.length)];
  const text = prayer[state.preferences.language]?.length ? prayer[state.preferences.language] : prayer.original ?? prayer.modern;
  // Show the opening sentences only. The full prayer is one tap away.
  const sentences = text[0].match(/[^.!?]+[.!?]+[”’"]?\s*/g) ?? [text[0]];
  let opening = '';
  for (const sentence of sentences) {
    if (opening && opening.length + sentence.length > 170) break;
    opening += sentence;
  }
  opening = opening.trim();
  const more = opening.length < text[0].trim().length || text.length > 1;
  return `<section class="today-highlight" aria-labelledby="daily-prayer-title">
    <p class="eyebrow">${icon('book')} Prayer for today</p>
    <h2 id="daily-prayer-title">${escape(prayer.title)}</h2>
    <blockquote class="daily-prayer-text"><p>${escape(opening)}${more ? ' …' : ''}</p></blockquote>
    <a class="button secondary" href="#/prayers/${escape(prayer.id)}">Read the full prayer ${icon('arrow')}</a>
  </section>`;
}

function pinnedShortcut(state, content) {
  const draft = state.journalDrafts[0];
  const bookmark = state.preferences.stepBookmark;
  const bookmarkTitle = stepBookmarkTitle(content, bookmark);
  const shortcuts = {
    journal: { href: draft ? `#/journal/${draft.id}` : '#/journal', title: draft ? 'Resume journal draft' : 'Open journal' },
    host: { href: '#/meeting-spark/host', title: 'Meeting Spark Host Mode' },
    morning: { href: '#/practice/morning', title: 'Morning Reflection' },
    'step-work': { href: bookmarkTitle ? `#/${bookmark}` : '#/toolkit/steps', title: 'Continue step work',
      description: bookmarkTitle || 'Browse the Twelve Step guides' },
  };
  const shortcut = shortcuts[state.preferences.shortcut];
  return shortcut ? `<div class="today-pin">${card({ description: 'Pinned shortcut', ...shortcut, symbol: 'pin' })}</div>` : '';
}

const BACKUP_INTERVAL = 30 * 86_400_000;

// Nudges toward a backup when there's writing that exists only in this browser.
export function backupDue(state, now = Date.now()) {
  // Count private writing even while encryption keeps it unreadable, plus the meeting log.
  const writing = state.sealedCount || state.meetings?.length;
  if (!writing) return false;
  if (state.backupSnooze && now < state.backupSnooze) return false;
  return !state.lastBackup || now - state.lastBackup > BACKUP_INTERVAL;
}

function backupReminder(state) {
  if (!backupDue(state)) return '';
  return `<section class="backup-reminder" aria-labelledby="backup-reminder-title">
    ${icon('download', 'backup-reminder-icon')}
    <p class="backup-reminder-copy"><strong id="backup-reminder-title">Back up your writing</strong>
      <span>${state.lastBackup ? 'Your last backup is over a month old.' : 'It’s stored only in this browser.'}</span></p>
    <span class="backup-reminder-actions">${canEncrypt ? '<button class="button secondary" type="button" data-action="export">Back up</button>' :
      '<a class="button secondary" href="#/settings/privacy">Settings</a>'}
      <button class="button quiet" type="button" data-action="snooze-backup">Later</button></span>
  </section>`;
}

// New to Recovery is most useful early on. It stays available from More.
const NEWCOMER_DAYS = 90;

export function home({ state, content, registry, parts }) {
  if (parts.length) return null;
  const stats = sobriety(state.date);
  const [first, ...rest] = config.tagline.split(/(?<=\.)\s+/);
  const start = registry.find(feature => feature.home?.placement === 'support');
  const newcomer = start && (!stats || stats.days < NEWCOMER_DAYS) ? start : null;
  const checkinDone = state.checkins.some(entry => entry.id === today());
  const checkinPinned = state.preferences.shortcut === 'check-in';
  const part = daypart();
  const time = dayparts[part];
  const suggestion = time.practice ? content.practices.find(item => item.id === time.practice) : null;
  const suggestHref = suggestion ? `#/practice/${suggestion.id}` : time.href;
  const milestone = stats?.reachedToday;
  const intro = milestone ? `You reached ${milestone.label} today. Take a moment to honor that.` :
    stats ? 'Every day is a chance to begin again.' : 'A place to begin, and a place to come back to.';
  return { title: 'Today', html: `
    <div class="today-heading">
      <p class="eyebrow">${icon('calendar')} <time datetime="${today()}">${escape(formatDate(today(), { weekday: 'long', month: 'long', day: 'numeric' }))}</time></p>
      <div class="today-heading-row">
        <h1>Today</h1>
        <button class="button secondary today-share no-print" type="button" data-action="share-app">${icon('share')} Share ${escape(config.name)}</button>
      </div>
    </div>
    <section class="hero" data-daypart="${part}" aria-label="Your day in recovery">
      <span class="hero-sky" aria-hidden="true"></span>
      ${milestone ? leafFall() : ''}
      <div class="hero-inner">
        <p class="eyebrow hero-label">${icon(time.icon)} ${escape(time.greeting)}</p>
        <p class="hero-title">${escape(first)}${rest.length ? `<br><em>${escape(rest.join(' '))}</em>` : ''}</p>
        <p class="hero-intro${milestone ? ' hero-milestone' : ''}">${escape(intro)}</p>
        <div class="hero-actions">
          ${heroTracker(state, stats)}
          ${suggestHref ? `<a class="hero-suggest" href="${escape(suggestHref)}">${escape(time.cta)} ${icon('arrow')}</a>` : ''}
        </div>
        <span class="hero-seals">
          <span class="hero-seal">
            <img src="${escape(config.organizationLogoSmall)}" alt="${escape(config.organization)} crest" width="192" height="192">
          </span>
          <span class="hero-seal hero-seal-partner">
            <img src="${escape(config.partner.crestSmall)}" alt="${escape(config.partner.name)} crest" width="192" height="192">
          </span>
        </span>
      </div>
    </section>
    <div class="today-quick-actions card-grid">
      <a href="#/moment" class="moment-banner">
        ${badge('pause', 'amber')}
        <span class="card-copy"><strong>I Need a Moment</strong><span>Pause and reach out.</span></span>
        ${icon('arrow', 'card-arrow')}
      </a>
      ${card({ href: '#/check-in', title: 'Daily check-in', symbol: checkinPinned ? 'pin' : 'pulse', tone: 'sage', done: checkinDone,
        description: checkinDone ? 'You checked in today.' : 'Mood and cravings', label: checkinPinned ? 'Pinned shortcut' : '' })}
    </div>
    ${state.sponsor || newcomer || state.preferences.sponsorMode ? `<div class="today-support card-grid">
      ${state.sponsor ? `<div class="sponsor-strip">${badge('phone', 'clay')}
        <span class="card-copy"><strong>${escape(state.sponsor.name || 'Your sponsor')}</strong><span>One call away.</span></span>
        <span class="actions">${sponsorActions(state.sponsor, { compact: true })}</span></div>` : ''}
      ${newcomer ? card({ ...newcomer.home, href: `#/${newcomer.id}`, symbol: newcomer.icon }) : ''}
      ${state.preferences.sponsorMode ? card({ href: '#/sponsees', title: 'Your sponsees', symbol: 'people', tone: 'clay',
        label: 'Sponsor mode', description: sponseeSummary(state) }) : ''}
    </div>` : ''}
    ${state.preferences.onboarding ? '' : `<section class="welcome panel" aria-labelledby="welcome-title">
      <div><h2 id="welcome-title">Make it yours</h2><p>Choose a theme, prayer language and an optional sobriety date. It takes a minute.</p></div>
      <div class="actions"><button class="button" data-action="setup">Set up ${escape(config.name)}</button>
      <button class="button quiet" data-action="skip-setup">Skip setup</button></div>
    </section>`}
    ${pinnedShortcut(state, content)}
    ${backupReminder(state)}
    ${principleTodaySection(content)}
    ${prayerOfTheDay(content, state, today())}
    <section class="home-section" aria-labelledby="daily-title">
      <h2 id="daily-title">Daily practice</h2>
      <div class="card-grid practice-tiles">${content.practices.map(item => card({
        href: `#/practice/${item.id}`, title: item.title,
        description: item.short, symbol: item.icon, tone: item.tone,
      })).join('')}
      ${card({ href: '#/journal', title: 'Journal', symbol: 'pen', tone: 'clay', done: state.journal.some(entry => entry.id === today()),
        description: state.journal.some(entry => entry.id === today()) ? 'Today’s entry is saved.' : 'Gratitude and an honest look at the day.' })}
      ${card({ href: '#/moment/breathe', title: 'Breathe', symbol: 'wind', tone: 'lavender', description: 'A minute of slow, steady breathing.' })}</div>
    </section>
    <section class="home-section" aria-labelledby="resource-title">
      <h2 id="resource-title">Recovery resources</h2>
      <div class="card-grid">${registry.filter(feature => feature.home && !feature.home.placement).map(feature => card({
        ...feature.home, href: `#/${feature.id}`, symbol: feature.icon,
      })).join('')}</div>
    </section>
    ${creatorsSection()}` };
}

function milestoneRow(mark, stats) {
  const reached = mark.day <= stats.days;
  return `<li><span>${badge(reached ? 'check' : 'calendar')} ${escape(mark.label)}<span class="sr-only">${reached ? ', reached' : ', upcoming'}</span></span>
    <time datetime="${mark.date}">${escape(formatDate(mark.date))}</time></li>`;
}

// The two most recent milestones and everything ahead. Older ones fold away.
function milestoneDates(stats) {
  const reached = stats.marks.filter(mark => mark.day <= stats.days);
  const earlier = reached.slice(0, -2);
  const shown = stats.marks.filter(mark => !earlier.includes(mark));
  return `<section class="panel"><h2>Milestone dates</h2>
    ${earlier.length ? `<details class="milestone-earlier"><summary>Earlier milestones (${earlier.length})</summary>
      <ul class="plain-list milestone-list">${earlier.map(mark => milestoneRow(mark, stats)).join('')}</ul></details>` : ''}
    <ul class="plain-list milestone-list">${shown.map(mark => milestoneRow(mark, stats)).join('')}</ul>
    <div class="actions"><button class="button secondary" type="button" data-action="milestone-calendar">${icon('calendar')} Add to calendar</button></div>
  </section>`;
}

// Earlier periods of sobriety. Time before a relapse still counts.
function journeySection(state) {
  const { history, date } = state;
  const total = totalDays(date, history);
  const periods = history.map((period, index) => {
    const days = periodDays(period);
    return `<li><span class="card-copy"><strong>${escape(formatDate(period.start))} – ${escape(formatDate(period.end))}</strong>
      <span>${days.toLocaleString()} ${days === 1 ? 'day' : 'days'}</span></span>
      <button class="button quiet" type="button" data-action="remove-period" data-index="${index}" aria-label="Remove the period starting ${escape(formatDate(period.start))}">Remove</button></li>`;
  }).join('');
  return `<section class="panel journey" aria-labelledby="journey-title">
    <h2 id="journey-title">Your journey</h2>
    <p>${history.length ? `Including earlier time, you have <strong>${total.toLocaleString()} ${total === 1 ? 'day' : 'days'}</strong> of recovery. Every one of them counts.` :
      'If you’ve had sober time before, you can record it here. Earlier time still counts.'}</p>
    ${periods ? `<ul class="plain-list journey-list">${periods}</ul>` : ''}
    <div class="actions"><button class="button secondary" type="button" data-action="add-period">${icon('calendar')} Add earlier time</button></div>
    ${history.length ? `<label class="check-field"><input type="checkbox" name="show-total-days" ${state.preferences.showTotalDays ? 'checked' : ''}> Show total days on Today</label>` : ''}
  </section>`;
}

export function tracker({ state, parts }) {
  if (parts.length) return null;
  const stats = sobriety(state.date);
  const date = state.date;
  const controls = `<div class="actions"><button class="button" data-action="edit-date">${date ? 'Edit date' : 'Set sobriety date'}</button>
    ${date ? `<button class="button secondary" data-action="start-again">${icon('sunrise')} Start again</button>
      <button class="button quiet" data-action="reset-date">Remove date</button>` : ''}</div>`;
  const details = stats ? `
    <section class="panel count-panel">
      ${stats.reachedToday ? leafFall(14) : ''}
      <div class="count-growth">${growthMark(stats, { size: 'large', label: `Growth ring: ${stats.percent}% of the way to ${stats.next.label}` })}</div>
      <p class="day-count">${stats.days.toLocaleString()}</p>
      <h2>${stats.days === 1 ? 'Calendar day sober' : 'Calendar days sober'}</h2>
      <p>${escape(durationLabel(stats))} since <time datetime="${date}">${escape(formatDate(date))}</time></p>
      ${stats.reachedToday ? `<p class="celebration">${icon('sunrise')} You reached ${escape(stats.reachedToday.label)} today. Take a moment to honor that.</p>` : ''}
      ${controls}
    </section>
    <section class="panel">
      <h2>Your next milestone</h2>
      <p><strong>${escape(stats.next.label)}</strong> on ${escape(formatDate(stats.next.date))}</p>
      <progress max="100" value="${stats.percent}" aria-label="Progress from your previous milestone"></progress>
      <p class="muted">${stats.next.day - stats.days} calendar ${stats.next.day - stats.days === 1 ? 'day' : 'days'} to go</p>
    </section>
    ${milestoneDates(stats)}
    ${milestoneCardSection(stats)}
    ${journeySection(state)}` : `
    <section class="panel count-panel"><div class="count-growth">${growthMark(null, { size: 'large' })}</div>
      <h2>${date ? 'Check the calendar' : 'Start where you are'}</h2>
      <p>${date ? 'Your saved sobriety date is ahead of the device’s current date. Check the device clock or edit your date.' :
        'You can set a date whenever it feels right. You can use all the other resources today.'}</p>${controls}
    </section>
    ${journeySection(state)}`;
  return { title: 'Sobriety', mount: mountMilestoneCard, html: `<div class="reading">
    ${heading({ title: 'Sobriety tracker', intro: 'Every day gives you another chance to practice recovery.', back: '#/today', backLabel: 'Today' })}
    ${details}
    <details class="panel counting"><summary>How the tracker counts days</summary>
      <p>Your start date is day zero. The count advances at local midnight, so the “24 hours” milestone means one calendar day after your start date. Month and year milestones land on the last day of the target month if your original day is missing. Changing your device’s date or time zone can change the count.</p>
    </details></div>` };
}
