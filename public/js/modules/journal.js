import { daypart, formatDate, parseDate, today } from '../core/dates.js';
import { limits } from '../core/storage.js';
import { escape, heading, icon } from '../core/ui.js';

const prompts = [
  'Where was I honest, kind, or useful today?',
  'Was I resentful, selfish, dishonest, or afraid?',
  'Do I owe anyone an apology or a call?',
  'What would I like to do differently tomorrow?',
];

// Names today's entry by the time of day, like the greeting on Today.
const todayLabel = (part = daypart()) => ({ morning: 'This morning', afternoon: 'This afternoon', evening: 'This evening', night: 'Tonight' })[part];

function entryForm(entry, draft, date) {
  const writing = draft ?? entry;
  const gratitude = writing?.gratitude ?? [];
  const isToday = date === today();
  return `<form class="panel journal-form" id="journal-form" data-entry-date="${date}" novalidate>
    <div class="journal-form-head">
      <h2>${isToday ? todayLabel() : escape(formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }))}</h2>
      <label class="field journal-date"><span>Entry date</span>
        <input type="date" name="journal-date" value="${escape(date)}" max="${escape(date > today() ? date : today())}" min="0001-01-01"></label>
    </div>
    <fieldset class="journal-gratitude">
      <legend>Three things I’m grateful for</legend>
      ${[0, 1, 2].map(index => `<label class="gratitude-line"><span class="gratitude-number" aria-hidden="true">${index + 1}</span>
        <span class="sr-only">Gratitude ${index + 1}</span>
        <input name="gratitude" maxlength="${limits.gratitude}" autocomplete="off" value="${escape(gratitude[index] ?? '')}"></label>`).join('')}
    </fieldset>
    <label class="field"><span>Evening inventory</span>
      <textarea name="reflection" rows="6" maxlength="${limits.reflection}" aria-describedby="journal-prompts">\n${escape(writing?.reflection ?? '')}</textarea></label>
    <ul class="journal-prompts" id="journal-prompts">${prompts.map(prompt => `<li>${escape(prompt)}</li>`).join('')}</ul>
    <p class="muted" data-journal-draft-status role="status">${draft ? 'Draft restored.' : ''}</p>
    <div class="actions"><button class="button" type="submit">${icon('check')} ${entry ? 'Update entry' : 'Save entry'}</button>
      <button class="button secondary" type="button" data-action="send-gratitude">${icon('message')} Send gratitude list</button>
      <button class="button quiet" type="button" data-action="discard-journal-draft" data-id="${date}"${draft ? '' : ' hidden'}>Discard draft</button>
      ${entry ? `<button class="button quiet" type="button" data-action="delete-entry" data-id="${escape(entry.id)}">${icon('trash')} Delete</button>` : ''}</div>
  </form>`;
}

function earlierEntries(state, current) {
  const draftDates = new Set(state.journalDrafts.map(draft => draft.id));
  const dates = new Map([...state.journal, ...state.journalDrafts].map(entry => [entry.id, entry]));
  return [...dates.values()].filter(entry => entry.id !== current).sort((a, b) => b.id.localeCompare(a.id))
    .map(entry => ({ ...entry, draft: draftDates.has(entry.id) }));
}

const pageSize = 60;

function historyMatches(entries, { month, query }) {
  const text = query.trim().toLocaleLowerCase();
  return entries.filter(entry => (!month || entry.id.startsWith(month)) &&
    (!text || [...entry.gratitude, entry.reflection].some(value => value.toLocaleLowerCase().includes(text))));
}

function historyRows(matches, hidden, count) {
  return matches.slice(0, count).map(entry => `<li>
    <a class="journal-item" href="#/journal/${escape(entry.id)}">
      <time datetime="${escape(entry.id)}"><span>${escape(formatDate(entry.id, { month: 'short' }))}</span>
        <strong>${escape(formatDate(entry.id, { day: 'numeric' }))}</strong></time>
      <span class="card-copy"><strong>${escape(hidden
        ? formatDate(entry.id, { month: 'long', day: 'numeric', year: 'numeric' })
        : entry.gratitude.find(Boolean) || 'Evening inventory')}</strong>
      <span>${entry.draft ? 'Draft' + (hidden ? '' : ' · ') : ''}${hidden ? (entry.draft ? '' : 'Saved entry') :
        escape(entry.reflection.slice(0, 110) || `${entry.gratitude.filter(Boolean).length} gratitudes`)}</span></span>
      ${icon('arrow', 'card-arrow')}</a></li>`).join('');
}

function historyCount(matches, count) {
  if (!matches.length) return 'No earlier entries match.';
  const shown = Math.min(count, matches.length);
  return shown === matches.length ? `${shown} ${shown === 1 ? 'entry' : 'entries'}` : `Showing ${shown} of ${matches.length} entries`;
}

function journalHistory(entries, filters, hide) {
  if (!entries.length) return '';
  const months = [...new Set(entries.map(entry => entry.id.slice(0, 7)))];
  const matches = historyMatches(entries, filters);
  return `<section class="journal-history" aria-labelledby="journal-history-title">
    <h2 id="journal-history-title">Earlier entries</h2>
    <div class="filter-panel journal-history-filters">
      <label class="field"><span>Month</span><select name="journal-month">
        <option value="">All months</option>
        ${months.map(month => `<option value="${month}" ${month === filters.month ? 'selected' : ''}>${escape(formatDate(`${month}-01`, { month: 'long', year: 'numeric' }))}</option>`).join('')}
      </select></label>
      <label class="field search-field"><span>Search entries</span>
        <input name="journal-search" type="search" maxlength="200" autocomplete="off" value="${escape(filters.query)}"></label>
      <label class="check-field"><input name="hide-journal-previews" type="checkbox" ${hide ? 'checked' : ''}> Hide previews</label>
    </div>
    <p class="result-count" data-journal-count role="status" tabindex="-1">${historyCount(matches, filters.count)}</p>
    <ol class="plain-list journal-list" data-journal-results>${historyRows(matches, hide, filters.count)}</ol>
    <button class="button secondary journal-more" type="button" data-journal-more${matches.length <= filters.count ? ' hidden' : ''}>Show more</button>
  </section>`;
}

function mountHistory(root, entries, filters, storage) {
  const history = root.querySelector('.journal-history');
  if (!history) return;
  const month = history.querySelector('[name="journal-month"]');
  const search = history.querySelector('[name="journal-search"]');
  const hide = history.querySelector('[name="hide-journal-previews"]');
  const count = history.querySelector('[data-journal-count]');
  const list = history.querySelector('[data-journal-results]');
  const more = history.querySelector('[data-journal-more]');

  function display() {
    const matches = historyMatches(entries, filters);
    list.innerHTML = historyRows(matches, hide.checked, filters.count);
    count.textContent = historyCount(matches, filters.count);
    more.hidden = matches.length <= filters.count;
  }

  function filter() {
    Object.assign(filters, { month: month.value, query: search.value, count: pageSize });
    display();
  }

  month.addEventListener('change', filter);
  search.addEventListener('input', filter);
  more.addEventListener('click', () => {
    filters.count += pageSize;
    display();
    if (more.hidden) count.focus();
  });
  hide.addEventListener('change', async () => {
    const checked = hide.checked;
    hide.disabled = true;
    display();
    try {
      await storage.update({ preferences: { hideJournalPreviews: checked } });
    } catch {
      hide.checked = storage.state.preferences.hideJournalPreviews;
      display();
      count.textContent = 'The preview setting could not be saved.';
    } finally {
      hide.disabled = false;
    }
  });
}

export const newJournalFilters = () => ({ month: '', query: '', count: pageSize });

export function journal({ parts, state, journalFilters }) {
  if (parts.length > 1) return null;
  const date = parts[0] ?? today();
  if (!parseDate(date)) return null;
  const entry = state.journal.find(item => item.id === date);
  const draft = state.journalDrafts.find(item => item.id === date);
  // Entries written in a time zone that's already a day ahead stay readable.
  if (date > today() && !entry && !draft) return null;
  const entries = earlierEntries(state, date);
  const filters = journalFilters.month && !entries.some(item => item.id.startsWith(journalFilters.month))
    ? Object.assign(journalFilters, { month: '' }) : journalFilters;
  return {
    title: 'Journal',
    html: `<div class="reading journal">
      ${heading({ title: 'Journal', kicker: 'Daily Practice', back: '#/today', backLabel: 'Today',
        intro: 'Drafts save as you write. Choose Save entry when you’re ready to keep it in your journal.' })}
      ${entryForm(entry, draft, date)}
      ${journalHistory(entries, filters, state.preferences.hideJournalPreviews)}
    </div>`,
    mount(root, _copy, storage) { mountHistory(root, entries, filters, storage); },
  };
}

export function readEntry(form, trim = true) {
  const data = new FormData(form);
  const text = value => trim ? String(value).trim() : String(value);
  return {
    id: form.dataset.entryDate,
    gratitude: data.getAll('gratitude').map(text),
    reflection: text(data.get('reflection')),
  };
}
