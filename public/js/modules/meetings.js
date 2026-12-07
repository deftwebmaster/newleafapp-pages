import { config } from '../config.js';
import { formatDate, parseDate, shiftDate, today } from '../core/dates.js';
import { limits } from '../core/storage.js';
import { card, escape, external, heading, icon, readingSection } from '../core/ui.js';

export const GOAL_DAYS = 90;
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const dayNumber = date => {
  const { year, month, day } = parseDate(date);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
};

// Progress toward 90 meetings in 90 days, counted from the goal's start date.
export function goalProgress(goal, meetings, now = today()) {
  if (!goal) return null;
  const end = shiftDate(goal.start, GOAL_DAYS - 1);
  const day = Math.min(GOAL_DAYS, Math.max(0, dayNumber(now) - dayNumber(goal.start) + 1));
  const count = meetings.filter(meeting => meeting.date >= goal.start && meeting.date <= end).length;
  return { day, count, end, finished: now > end };
}

function goalSection(state) {
  const progress = goalProgress(state.meetingGoal, state.meetings);
  if (!progress) {
    return readingSection('90 meetings in 90 days', `<p>Many newcomers are encouraged to go to 90 meetings in their first 90 days. It builds a routine and helps you meet people. Online meetings count.</p>
      <button class="button secondary" type="button" data-action="start-meeting-goal">${icon('calendar')} Start 90 in 90</button>`);
  }
  const { day, count, end, finished } = progress;
  const message = finished
    ? (count >= GOAL_DAYS ? `You went to ${count} meetings in 90 days. That’s a real foundation.` : `You went to ${count} meetings in 90 days. Every one of them counts.`)
    : count >= day ? 'You’re keeping pace. Keep coming back.' : 'Every meeting counts. Some days have two.';
  return readingSection('90 meetings in 90 days', `<p class="goal-count"><strong>${count}</strong> of ${GOAL_DAYS} meetings</p>
    <progress max="${GOAL_DAYS}" value="${Math.min(count, GOAL_DAYS)}" aria-label="Meetings toward 90"></progress>
    <p class="muted">${finished ? `Finished ${escape(formatDate(end))}` : `Day ${day} of ${GOAL_DAYS} · ends ${escape(formatDate(end))}`}</p>
    <p>${escape(message)}</p>
    <div class="actions">${finished ? `<button class="button secondary" type="button" data-action="start-meeting-goal">Start a new 90 in 90</button>` : ''}
      <button class="button quiet" type="button" data-action="stop-meeting-goal">${finished ? 'Clear' : 'Stop tracking'}</button></div>`);
}

function logForm(state) {
  const names = [...new Set([state.homeGroup, ...state.meetings.map(meeting => meeting.name)].filter(Boolean))].slice(0, 30);
  return `<form class="panel meeting-form" id="meeting-form">
    <h2>Log a meeting</h2>
    <div class="preferences-grid">
      <label class="field"><span>Date</span><input type="date" name="date" value="${today()}" max="${today()}" required></label>
      <label class="field"><span>Meeting</span><input name="name" list="meeting-names" maxlength="${limits.meetingName}" autocomplete="off" required
        value="${escape(state.homeGroup ?? '')}" placeholder="Name or group"></label>
    </div>
    <datalist id="meeting-names">${names.map(name => `<option value="${escape(name)}"></option>`).join('')}</datalist>
    <label class="field"><span>Something to remember</span><input name="note" maxlength="${limits.meetingNote}" autocomplete="off" placeholder="Optional"></label>
    <p class="form-error" role="alert" data-meeting-status></p>
    <div class="actions"><button class="button" type="submit">${icon('check')} Log meeting</button></div>
  </form>`;
}

function recent(meetings) {
  if (!meetings.length) return '';
  const month = today().slice(0, 7);
  const thisMonth = meetings.filter(meeting => meeting.date.startsWith(month)).length;
  return readingSection('Recent meetings', `<p class="muted">${thisMonth} this month · ${meetings.length} logged in all</p>
    <ol class="plain-list meeting-list">${meetings.slice(0, 30).map(meeting => `<li>
      <span class="card-copy"><strong>${escape(meeting.name)}</strong>
        <span>${escape(formatDate(meeting.date, { weekday: 'short', month: 'short', day: 'numeric' }))}${meeting.note ? ` · ${escape(meeting.note)}` : ''}</span></span>
      <button class="button quiet" type="button" data-action="delete-meeting" data-id="${escape(meeting.id)}" aria-label="Remove ${escape(meeting.name)} on ${escape(formatDate(meeting.date))}">${icon('trash')}</button></li>`).join('')}</ol>`);
}

// Map searches run in the maps app, which uses its own location permission. Newleaf never reads the location.
const mapSearches = Object.freeze([
  { id: 'aa', label: 'A.A. meetings', query: 'AA meetings' },
  { id: 'na', label: 'N.A. meetings', query: 'NA meetings' },
  { id: 'smart', label: 'SMART Recovery', query: 'SMART Recovery meeting' },
  { id: 'al-anon', label: 'Al-Anon', query: 'Al-Anon meeting' },
]);

export function mapSearchURL(query, apple = appleDevice()) {
  return apple ? `https://maps.apple.com/?q=${encodeURIComponent(query)}` :
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${query} near me`)}`;
}

function appleDevice() {
  const agent = globalThis.navigator?.userAgent ?? '';
  return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && (globalThis.navigator?.maxTouchPoints ?? 0) > 1);
}

function finderPage(content) {
  const finders = content.meetingFinders ?? [];
  return { title: 'Find a meeting', html: `<div class="reading meetings">
    ${heading({ title: 'Find a meeting', back: '#/meetings', backLabel: 'Meetings',
      intro: 'Look up meetings near you or online. These open in your browser or maps app. Newleaf never asks for or shares your location.' })}
    ${readingSection('Search your map', `<p>Opens your maps app with a search near where you are. Your maps app may ask to use your location.</p>
      <div class="actions">${mapSearches.map(search => `<a class="button secondary" href="${escape(mapSearchURL(search.query))}" rel="noreferrer">${icon('search')} ${escape(search.label)}</a>`).join('')}</div>
      <p class="muted">Map results come from businesses and listings, and can be out of date. Check the official directories below for current times.</p>`)}
    ${readingSection('Official meeting directories', `<ul class="plain-list finder-list">${finders.map(item => `<li>
      <span class="card-copy"><strong>${external(item.url, item.title)}</strong><span>${escape(item.description)}</span></span></li>`).join('')}</ul>`)}
    ${readingSection('After you go', `<p>Log the meeting to keep track and work toward 90 in 90.</p>
      <a class="button" href="#/meetings">${icon('check')} Log a meeting</a>`)}
    ${card({ href: '#/new-to-recovery', title: 'Going for the first time?', description: 'What to expect and how to ask about sponsorship.', symbol: 'leaf', tone: 'sage' })}
  </div>` };
}

function betweenMeetings() {
  const { gather } = config;
  return readingSection('Between meetings', `<p>${escape(gather.name)} is a free, private community where adults in recovery share encouragement between meetings. It started in Dallas–Fort Worth and welcomes members anywhere. Newleaf users are invited.</p>
      <p>${external(gather.join, `Join Gather with code ${gather.invite}`)}</p>
      <p class="muted">Gather is a separate app with its own account. Nothing in Newleaf is shared with it.</p>`);
}

export function meetings({ parts, state, content }) {
  if (parts.length === 1 && parts[0] === 'find') return finderPage(content);
  if (parts.length) return null;
  return { title: 'Meetings', html: `<div class="reading meetings">
    ${heading({ title: 'Meetings', back: '#/today', backLabel: 'Today',
      intro: 'Keep track of the meetings you go to. Your log stays on this device.' })}
    ${logForm(state)}
    ${goalSection(state)}
    ${readingSection('Home group', `<p>${state.homeGroup ? `<strong>${escape(state.homeGroup)}</strong>` : 'A home group is a meeting you attend regularly and take part in.'}</p>
      <div class="actions"><button class="button secondary" type="button" data-action="edit-home-group">${state.homeGroup ? 'Change home group' : 'Set a home group'}</button>
      <button class="button secondary" type="button" data-action="meeting-reminder">${icon('calendar')} Add a weekly meeting to calendar</button></div>
      <p><a class="button secondary" href="#/meetings/find">${icon('search')} Find a meeting near you</a></p>`)}
    ${recent(state.meetings)}
    ${betweenMeetings()}
  </div>` };
}

export function readMeeting(form) {
  const data = new FormData(form);
  return { id: crypto.randomUUID(), date: String(data.get('date')), name: String(data.get('name')).trim(), note: String(data.get('note') ?? '').trim() };
}

export function weekdayOptions(selected = new Date().getDay()) {
  return weekdays.map((name, index) => `<option value="${index}" ${index === selected ? 'selected' : ''}>${name}</option>`).join('');
}

