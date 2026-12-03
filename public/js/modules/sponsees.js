// Sponsor mode: a private list of the people you sponsor, their step, sobriety milestones and check-ins.
import { config } from '../config.js';
import { formatDate, parseDate, sobriety, today } from '../core/dates.js';
import { limits } from '../core/storage.js';
import { card, escape, heading, icon, readingSection, smsHref, telHref } from '../core/ui.js';

export const sponseesRoute = '#/sponsees';
// Suggest a check-in after this many days without one.
export const CHECKIN_DAYS = 7;
const SOON_DAYS = 7;

const dayNumber = date => {
  const { year, month, day } = parseDate(date);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
};
const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
const plural = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;

export const lastContact = sponsee => sponsee.log[0]?.date ?? null;

export function checkinDue(sponsee, now = today()) {
  const last = lastContact(sponsee);
  return !last || daysBetween(last, now) >= CHECKIN_DAYS;
}

// The milestone reached today, or the next one if it falls within a week.
export function upcomingMilestone(sponsee, now = today()) {
  const stats = sponsee.date ? sobriety(sponsee.date, now) : null;
  if (!stats) return null;
  if (stats.reachedToday) return { label: stats.reachedToday.label, date: stats.reachedToday.date, inDays: 0 };
  const inDays = stats.next.day - stats.days;
  return inDays <= SOON_DAYS ? { label: stats.next.label, date: stats.next.date, inDays } : null;
}

// A summary for Today with counts only, so names never show on the home screen.
export function sponseeSummary(state, now = today()) {
  if (state.vaultLocked) return 'Unlock to see check-ins and milestones.';
  if (!state.sponsees.length) return 'Add the people you sponsor.';
  const due = state.sponsees.filter(item => checkinDue(item, now)).length;
  const soon = state.sponsees.filter(item => upcomingMilestone(item, now)).length;
  return [plural(state.sponsees.length, 'sponsee'), due ? `${due} due for a check-in` : 'all checked in',
    soon ? `${plural(soon, 'milestone')} this week` : ''].filter(Boolean).join(' · ');
}

const stepName = (content, number) => {
  const step = content.steps.find(item => item.number === number);
  return step ? `Step ${number}: ${step.title}` : `Step ${number}`;
};
const contactLabel = (sponsee, now) => {
  const last = lastContact(sponsee);
  if (!last) return 'No check-ins logged';
  const days = daysBetween(last, now);
  return days === 0 ? 'Checked in today' : days === 1 ? 'Checked in yesterday' : `Last check-in ${plural(days, 'day')} ago`;
};
const whenLabel = inDays => inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : `in ${inDays} days`;

function overview({ state, content }) {
  const now = today();
  const people = state.sponsees;
  const conversation = content.resources.find(item => item.conversation);
  const soon = people.map(item => ({ item, milestone: upcomingMilestone(item, now) })).filter(entry => entry.milestone)
    .sort((a, b) => a.milestone.inDays - b.milestone.inDays);
  const due = people.filter(item => checkinDue(item, now));
  return `${heading({ title: 'Your sponsees', kicker: 'Sponsor mode', back: '#/toolkit', backLabel: 'Sponsor Toolkit',
      intro: 'Keep track of the people you sponsor: where they are in the Steps, their milestones and when you last talked.' })}
    <p class="source-note no-print">${icon('lock')} Names, numbers and notes stay on this device. A passcode locks this page, and encryption covers it too.</p>
    ${state.preferences.sponsorMode ? '' : `<section class="panel sponsor-mode-panel">
      <h2>Turn on sponsor mode</h2>
      <p>Sponsor mode adds a sponsee summary to Today, with counts only, so you remember who to call and when a milestone is coming up.</p>
      <label class="check-field"><input type="checkbox" name="sponsor-mode"> Show sponsor mode on Today</label>
    </section>`}
    <div class="actions reading-actions no-print"><a class="button" href="${sponseesRoute}/new">${icon('people')} Add a sponsee</a>
      ${conversation ? `<a class="button secondary" href="#/toolkit/${escape(conversation.category)}/${escape(conversation.id)}/check-in">${icon('message')} Sponsor check-in cards</a>` : ''}</div>
    ${soon.length ? readingSection('Milestones this week', `<ul class="plain-list sponsee-list">${soon.map(({ item, milestone }) => `<li>
      <span class="card-copy"><strong>${escape(item.name)}</strong><span>${escape(milestone.label)} ${escape(whenLabel(milestone.inDays))}</span></span>
      ${item.phone ? `<a class="button secondary" href="${escape(smsHref(item.phone, congratulations(milestone)))}">${icon('message')} Congratulate</a>` : ''}
      </li>`).join('')}</ul>`) : ''}
    ${due.length && people.length > 1 ? readingSection('Due for a check-in', `<p>${due.map(item =>
      `<a href="${sponseesRoute}/${escape(item.id)}">${escape(item.name)}</a>`).join(', ')}</p>`) : ''}
    ${people.length ? `<div class="card-grid sponsee-cards">${people.map(item => {
      const stats = item.date ? sobriety(item.date, now) : null;
      return card({ href: `${sponseesRoute}/${item.id}`, title: item.name, symbol: 'people', tone: checkinDue(item, now) ? 'amber' : 'sage',
        label: item.step ? `Step ${item.step}` : 'Not started on the Steps',
        description: [stats ? plural(stats.days, 'day') : '', contactLabel(item, now)].filter(Boolean).join(' · ') });
    }).join('')}</div>` : '<p class="panel empty">No one here yet. Add someone you sponsor to keep their step and check-ins in one place.</p>'}`;
}

function congratulations(milestone) {
  return milestone.inDays === 0 ? `Happy ${milestone.label}! I’m proud of you. One day at a time.` :
    `Your ${milestone.label} is coming up ${whenLabel(milestone.inDays)}. I’m proud of you.`;
}

function detail({ state, content }, sponsee) {
  const now = today();
  const stats = sponsee.date ? sobriety(sponsee.date, now) : null;
  const milestone = upcomingMilestone(sponsee, now);
  const number = telHref(sponsee.phone);
  const step = sponsee.step ? content.steps.find(item => item.number === sponsee.step) : null;
  const nextStep = Math.min(12, sponsee.step + 1);
  // The public guide page reads well in a text message and works without the app.
  const stepLink = step ? new URL(`steps/${step.id}/`, config.deployment).href : '';
  return `${heading({ title: sponsee.name, kicker: 'Sponsee', back: sponseesRoute, backLabel: 'Sponsees' })}
    <div class="actions reading-actions no-print">
      ${number ? `<a class="button" href="tel:${escape(number)}">${icon('phone')} Call</a>
        <a class="button secondary" href="sms:${escape(number)}">${icon('message')} Text</a>` : ''}
      <a class="button secondary" href="${sponseesRoute}/${escape(sponsee.id)}/edit">${icon('pen')} Edit</a>
    </div>
    ${readingSection('Sobriety', stats ? `<p class="sponsee-count"><strong>${stats.days.toLocaleString()}</strong> ${stats.days === 1 ? 'day' : 'days'} since ${escape(formatDate(sponsee.date))}</p>
      <p>${milestone ? `<strong>${escape(milestone.label)}</strong> ${escape(whenLabel(milestone.inDays))}.` : `Next: ${escape(stats.next.label)} on ${escape(formatDate(stats.next.date))}.`}</p>
      ${milestone && number ? `<a class="button secondary" href="${escape(smsHref(sponsee.phone, congratulations(milestone)))}">${icon('message')} Send congratulations</a>` : ''}` :
      `<p>${sponsee.date ? 'Their date is after today’s date on this device.' : 'Add their sobriety date to see milestones coming up.'}</p>`)}
    ${readingSection('Step work', `<p>${step ? `Working <strong>${escape(stepName(content, sponsee.step))}</strong>` : 'Not started on the Steps yet.'}</p>
      <div class="actions">
        ${step ? `<a class="button secondary" href="#/toolkit/steps/${escape(step.id)}">${icon('book')} Open the Step ${step.number} guide</a>` : ''}
        ${step && number ? `<a class="button secondary" href="${escape(smsHref(sponsee.phone, `Here’s the Step ${step.number} guide we talked about: ${stepLink}`))}">${icon('message')} Text the guide</a>` : ''}
        ${sponsee.step < 12 ? `<button class="button quiet" type="button" data-action="advance-sponsee-step" data-id="${escape(sponsee.id)}">${icon('check')} ${step ? `Move to Step ${nextStep}` : 'Start Step 1'}</button>` : ''}
      </div>`)}
    <form class="panel sponsee-log-form" id="sponsee-log-form" data-id="${escape(sponsee.id)}">
      <h2>Log a check-in</h2>
      <div class="preferences-grid">
        <label class="field"><span>Date</span><input type="date" name="date" value="${now}" max="${now}" required></label>
        <label class="field"><span>Note</span><input name="note" maxlength="${limits.sponseeLogNote}" autocomplete="off" placeholder="Optional, such as Talked through Step 4"></label>
      </div>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button class="button" type="submit">${icon('check')} Log check-in</button></div>
    </form>
    ${sponsee.log.length ? readingSection('Check-ins', `<ol class="plain-list meeting-list">${sponsee.log.slice(0, 30).map((entry, index) => `<li>
      <span class="card-copy"><strong>${escape(formatDate(entry.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }))}</strong>
        ${entry.note ? `<span>${escape(entry.note)}</span>` : ''}</span>
      <button class="button quiet" type="button" data-action="remove-sponsee-log" data-id="${escape(sponsee.id)}" data-index="${index}" aria-label="Remove the check-in on ${escape(formatDate(entry.date))}">${icon('trash')}</button></li>`).join('')}</ol>`) : ''}
    ${sponsee.notes ? readingSection('Notes', `<p class="sponsee-notes">${escape(sponsee.notes)}</p>`) : ''}`;
}

function form({ content }, sponsee) {
  const now = today();
  return `${heading({ title: sponsee ? `Edit ${sponsee.name}` : 'Add a sponsee', kicker: 'Sponsor mode',
      back: sponsee ? `${sponseesRoute}/${sponsee.id}` : sponseesRoute, backLabel: sponsee ? sponsee.name : 'Sponsees' })}
    <form class="panel sponsee-form" id="sponsee-form" data-id="${escape(sponsee?.id ?? '')}">
      <label class="field"><span>Name</span><input name="name" maxlength="${limits.name}" autocomplete="off" required value="${escape(sponsee?.name ?? '')}" data-autofocus></label>
      <label class="field"><span>Phone number</span><input name="phone" type="tel" inputmode="tel" maxlength="${limits.phone}" autocomplete="off" placeholder="Optional" value="${escape(sponsee?.phone ?? '')}"></label>
      <label class="field"><span>Sobriety date</span><input type="date" name="date" min="0001-01-01" max="${now}" value="${escape(sponsee?.date ?? '')}"></label>
      <label class="field"><span>Current step</span><select name="step">
        <option value="0" ${!sponsee?.step ? 'selected' : ''}>Not started yet</option>
        ${content.steps.map(step => `<option value="${step.number}" ${sponsee?.step === step.number ? 'selected' : ''}>${escape(stepName(content, step.number))}</option>`).join('')}
      </select></label>
      <label class="field"><span>Notes</span><textarea name="notes" rows="5" maxlength="${limits.sponseeNotes}" placeholder="Anything you want to remember, such as what they’re working on">${escape(sponsee?.notes ?? '')}</textarea></label>
      <p class="form-error" role="alert"></p>
      <div class="actions"><button class="button" type="submit">${icon('check')} Save</button>
        ${sponsee ? `<button class="button quiet" type="button" data-action="delete-sponsee" data-id="${escape(sponsee.id)}">${icon('trash')} Delete</button>` : ''}</div>
    </form>`;
}

export function sponsees(context) {
  const { parts, state } = context;
  if (parts.length > 2) return null;
  const [id, action] = parts;
  let body;
  let title = 'Sponsees';
  if (!id) body = overview(context);
  else if (id === 'new' && !action) {
    body = form(context, null);
    title = 'Add a sponsee';
  } else {
    const sponsee = state.sponsees.find(item => item.id === id);
    if (!sponsee || (action && action !== 'edit')) return null;
    body = action ? form(context, sponsee) : detail(context, sponsee);
    title = sponsee.name;
  }
  return { title, html: `<article class="reading sponsees">${body}</article>` };
}

export function readSponsee(form, existing) {
  const data = new FormData(form);
  const date = String(data.get('date') ?? '');
  return { id: existing?.id ?? crypto.randomUUID(), name: String(data.get('name')).trim(), phone: String(data.get('phone') ?? '').trim(),
    date: date || null, step: Number(data.get('step')) || 0, notes: String(data.get('notes') ?? '').trim(),
    log: existing?.log ?? [], updated: Date.now() };
}

export function readSponseeLog(form) {
  const data = new FormData(form);
  return { date: String(data.get('date') ?? ''), note: String(data.get('note') ?? '').trim() };
}

// Keeps the log within its limit, newest first.
export function addLogEntry(log, entry) {
  return [entry, ...log].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limits.sponseeLog);
}

