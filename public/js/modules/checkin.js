import { formatDate, parseDate, shiftDate, today } from '../core/dates.js';
import { checkinTriggers, limits } from '../core/storage.js';
import { card, escape, heading, icon, readingSection } from '../core/ui.js';

export const moods = Object.freeze({ 1: 'Struggling', 2: 'Low', 3: 'Okay', 4: 'Good', 5: 'Great' });
export const triggerLabels = Object.freeze({
  hungry: 'Hungry', angry: 'Angry', lonely: 'Lonely', tired: 'Tired', stressed: 'Stressed', bored: 'Bored',
  'people-places': 'People or places', celebrating: 'Celebrating', pain: 'In pain',
});
const STRONG = 7;

// Once a day has a check-in, it shows as a short summary first. The form opens with Edit.
function summary(date, checkin) {
  if (!checkin) return '';
  const triggers = checkin.triggers.map(id => triggerLabels[id]).join(', ');
  return `<section class="panel checkin-summary" data-checkin-summary aria-labelledby="checkin-summary-title">
    <h2 id="checkin-summary-title" tabindex="-1">${date === today() ? 'Today' : escape(formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }))}</h2>
    <p class="checkin-summary-line"><strong>${escape(moods[checkin.mood])}</strong> · craving ${checkin.craving}/10</p>
    ${triggers ? `<p class="muted">${escape(triggers)}</p>` : ''}
    ${checkin.note ? `<p class="checkin-summary-note">${escape(checkin.note)}</p>` : ''}
    <div class="actions"><button class="button secondary" type="button" data-checkin-edit>${icon('pen')} Edit check-in</button></div>
  </section>`;
}

function form(date, checkin) {
  const craving = checkin?.craving ?? 0;
  return `<form class="panel checkin-form" id="checkin-form" data-date="${escape(date)}"${checkin ? ' hidden' : ''}>
    <h2>${date === today() ? 'Today' : escape(formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }))}</h2>
    <fieldset class="checkin-moods"><legend>How are you feeling?</legend>
      <div class="segmented checkin-mood-options">
        ${Object.entries(moods).map(([value, label]) => `<label><input type="radio" name="mood" value="${value}" required
          ${Number(value) === checkin?.mood ? 'checked' : ''}><span>${label}</span></label>`).join('')}
      </div>
    </fieldset>
    <label class="field surf-scale"><span>Cravings today</span>
      <input type="range" name="craving" min="0" max="10" step="1" value="${craving}" aria-valuetext="${craving} out of 10">
      <span class="surf-scale-ends" aria-hidden="true"><span>0 · None</span><output>${craving}</output><span>10 · Strongest</span></span></label>
    <fieldset class="checkin-triggers"><legend>Anything weighing on you?</legend>
      ${checkinTriggers.map(id => `<label class="check-field"><input type="checkbox" name="triggers" value="${id}"
        ${checkin?.triggers.includes(id) ? 'checked' : ''}> ${triggerLabels[id]}</label>`).join('')}
    </fieldset>
    <label class="field"><span>A note for yourself</span>
      <textarea name="note" rows="3" maxlength="${limits.checkinNote}" placeholder="Optional">\n${escape(checkin?.note ?? '')}</textarea></label>
    <p class="form-error" role="alert" data-checkin-status></p>
    <div class="actions"><button class="button" type="submit">${icon('check')} ${checkin ? 'Update check-in' : 'Save check-in'}</button>
      ${checkin ? `<button class="button quiet" type="button" data-action="delete-checkin" data-id="${escape(date)}">${icon('trash')} Delete</button>` : ''}</div>
  </form>`;
}

function support(checkin, state) {
  // Past days are history. The banner offers help for a craving happening now.
  if (!checkin || checkin.id !== today() || checkin.craving < STRONG) return '';
  return `<section class="support-panel" aria-labelledby="checkin-support">
    <h2 id="checkin-support" tabindex="-1">${icon('pulse')} That’s a strong craving</h2>
    <p>You don’t have to ride it out alone.</p>
    <div class="actions"><a class="button" href="#/moment/urge-surf">${icon('wind')} Ride out a craving</a>
      <a class="button secondary" href="#/moment">${icon('phone')} ${state.sponsor ? 'Call your sponsor' : 'Reach out'}</a></div>
  </section>`;
}

// A simple 30-day picture: bars for cravings and dots for mood.
function trend(checkins, end) {
  const days = Array.from({ length: 30 }, (_, index) => shiftDate(subtract(end, 29), index));
  const byDate = new Map(checkins.map(item => [item.id, item]));
  const recorded = days.map(day => byDate.get(day)).filter(Boolean);
  if (recorded.length < 2) return '';
  const width = 300;
  const height = 120;
  const step = width / days.length;
  const bars = days.map((day, index) => {
    const item = byDate.get(day);
    if (!item) return '';
    const bar = item.craving / 10 * (height - 20);
    return `<rect class="trend-craving" x="${(index * step + 1).toFixed(1)}" y="${(height - bar).toFixed(1)}" width="${(step - 2).toFixed(1)}" height="${bar.toFixed(1)}" rx="1.5"/>`;
  }).join('');
  const points = days.map((day, index) => {
    const item = byDate.get(day);
    return item ? [(index * step + step / 2).toFixed(1), (height - (item.mood - 1) / 4 * (height - 20) - 6).toFixed(1)] : null;
  }).filter(Boolean);
  const average = key => (recorded.reduce((sum, item) => sum + item[key], 0) / recorded.length).toFixed(1);
  const counts = checkinTriggers.map(id => [id, recorded.filter(item => item.triggers.includes(id)).length])
    .filter(([, count]) => count).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const summary = `${recorded.length} check-ins in the last 30 days. Average craving ${average('craving')} out of 10. Average mood ${average('mood')} out of 5.`;
  return readingSection('The last 30 days', `<figure class="checkin-trend">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(summary)}">
        <line class="trend-axis" x1="0" y1="${height}" x2="${width}" y2="${height}"/>
        ${bars}
        <polyline class="trend-mood" points="${points.map(point => point.join(',')).join(' ')}"/>
        ${points.map(([x, y]) => `<circle class="trend-mood-dot" cx="${x}" cy="${y}" r="2.6"/>`).join('')}
      </svg>
      <figcaption><span class="trend-key trend-key-craving"></span> Cravings <span class="trend-key trend-key-mood"></span> Mood</figcaption>
    </figure>
    <p>${escape(summary)}</p>
    ${counts.length ? `<p>Most common: ${counts.map(([id, count]) => `${escape(triggerLabels[id])} (${count})`).join(', ')}.</p>` : ''}`);
}

function subtract(date, days) {
  const { year, month, day } = parseDate(date);
  const value = new Date(Date.UTC(year, month - 1, day - days));
  return value.toISOString().slice(0, 10);
}

function history(checkins, current) {
  const recent = checkins.filter(item => item.id !== current).slice(0, 14);
  if (!recent.length) return '';
  return readingSection('Earlier check-ins', `<ol class="plain-list checkin-history">${recent.map(item => `<li>
    <a class="journal-item" href="#/check-in/${escape(item.id)}">
      <time datetime="${escape(item.id)}"><span>${escape(formatDate(item.id, { month: 'short' }))}</span><strong>${escape(formatDate(item.id, { day: 'numeric' }))}</strong></time>
      <span class="card-copy"><strong>${escape(moods[item.mood])} · craving ${item.craving}/10</strong>
        <span>${escape(item.triggers.map(id => triggerLabels[id]).join(', ') || 'No triggers noted')}</span></span>
      ${icon('arrow', 'card-arrow')}</a></li>`).join('')}</ol>`);
}

export function checkin({ parts, state }) {
  if (parts.length > 1) return null;
  const date = parts[0] ?? today();
  if (!parseDate(date) || date > today()) return null;
  const current = state.checkins.find(item => item.id === date);
  return { title: 'Daily check-in', html: `<div class="reading checkin">
    ${heading({ title: 'Daily check-in', kicker: 'Daily Practice', back: '#/today', backLabel: 'Today',
      intro: 'A quick, private look at how you’re doing. Patterns are easier to see over time, and easier to talk about with your sponsor.' })}
    ${support(current, state)}
    ${summary(date, current)}
    ${form(date, current)}
    ${trend(state.checkins, today())}
    ${history(state.checkins, date)}
    ${card({ href: '#/moment/urge-surf', title: 'Ride out a craving', description: 'A guided timer for letting a craving rise and pass.', symbol: 'wind', tone: 'amber' })}
  </div>`, mount: mountCheckin };
}

function mountCheckin(root) {
  root.querySelector('[data-checkin-edit]')?.addEventListener('click', () => {
    const form = root.querySelector('#checkin-form');
    root.querySelector('[data-checkin-summary]').hidden = true;
    form.hidden = false;
    form.querySelector('input[name="mood"]:checked, input[name="mood"]')?.focus();
  });
  root.querySelector('#checkin-form')?.addEventListener('input', event => {
    if (event.target.name !== 'craving') return;
    event.target.setAttribute('aria-valuetext', `${event.target.value} out of 10`);
    event.target.closest('label').querySelector('output').textContent = event.target.value;
  });
}

export function readCheckin(form) {
  const data = new FormData(form);
  return { id: form.dataset.date, mood: Number(data.get('mood')), craving: Number(data.get('craving')),
    triggers: data.getAll('triggers').map(String), note: String(data.get('note') ?? '').trim(), updated: Date.now() };
}
