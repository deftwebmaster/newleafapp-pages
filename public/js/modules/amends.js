import { find } from '../core/content.js';
import { formatDate, today } from '../core/dates.js';
import { amendStatuses, limits } from '../core/storage.js';
import { card, escape, heading, icon, readingSection, stepBookmarkButton } from '../core/ui.js';

export const amendsRoute = '#/toolkit/steps/step-8/amends';
export const statusLabels = Object.freeze({ 'not-ready': 'Not ready yet', willing: 'Willing', made: 'Amends made' });
const statusHints = Object.freeze({
  'not-ready': 'It’s okay to start here. Willingness can grow.',
  willing: 'Talk through how and when with your sponsor before acting.',
  made: 'Notice what changed, in you and in the relationship.',
});

// People named in the Step Four inventory who aren't on the amends list yet.
// Resentments name the person in the first answer. Conduct entries name who was affected in the third.
export function suggestions(inventory, amends) {
  const listed = new Set(amends.map(amend => amend.name.trim().toLocaleLowerCase()));
  const names = new Map();
  for (const entry of inventory) {
    const answer = entry.worksheet === 'resentment-inventory' ? entry.answers[0] :
      entry.worksheet === 'conduct-inventory' ? entry.answers[2] : '';
    const name = String(answer ?? '').split('\n')[0].trim().slice(0, limits.amendName);
    const key = name.toLocaleLowerCase();
    if (name && !listed.has(key) && !names.has(key)) names.set(key, name);
  }
  return [...names.values()].slice(0, 12);
}

function overview(state, content) {
  const step = find(content.steps, 'step-8');
  const groups = amendStatuses.map(status => [status, state.amends.filter(amend => amend.status === status)]);
  const suggested = suggestions(state.inventory, state.amends);
  return `${heading({ title: 'Amends list', kicker: 'Step Eight', back: '#/toolkit/steps/step-8', backLabel: step ? `Step 8 guide` : 'Steps',
    intro: 'List the people you have harmed and become willing. You don’t need to know how you’ll make amends yet. Talk with your sponsor before you act.' })}
    <p class="source-note no-print">${icon('lock')} This list stays in this browser. Include it in an encrypted backup to move it.</p>
    <div class="actions reading-actions no-print"><a class="button" href="${amendsRoute}/new">${icon('pen')} Add a person</a>
      ${stepBookmarkButton(state, amendsRoute.slice(2))}
      ${state.amends.length ? `<button class="button secondary" type="button" data-action="print">${icon('print')} Print for your sponsor</button>` : ''}</div>
    ${suggested.length ? `<section class="panel amend-suggestions no-print" aria-labelledby="amend-suggestions-title">
      <h2 id="amend-suggestions-title">From your Step Four inventory</h2>
      <p class="muted">People you wrote about. Add anyone you may owe an amend.</p>
      <div class="actions">${suggested.map(name => `<button class="button secondary" type="button" data-action="add-amend-suggestion" data-name="${escape(name)}">${icon('link')} ${escape(name)}</button>`).join('')}</div>
    </section>` : ''}
    ${state.amends.length ? groups.map(([status, items]) => readingSection(`${statusLabels[status]} (${items.length})`,
      items.length ? items.map(amend => `<details class="inventory-review-entry amend-entry" data-print-open>
        <summary>${escape(amend.name)}</summary>
        ${amend.harm ? `<dl><dt>What happened</dt><dd>${escape(amend.harm)}</dd></dl>` : ''}
        ${amend.amend ? `<dl><dt>Amends I could make</dt><dd>${escape(amend.amend)}</dd></dl>` : ''}
        <a class="button secondary no-print" href="${amendsRoute}/${escape(amend.id)}">Edit</a>
      </details>`).join('') : `<p class="muted">${escape(statusHints[status])}</p>`)).join('') :
      '<p class="panel empty">No one is on your list yet. Start with one name.</p>'}`;
}

function amendForm(amend, name) {
  const status = amend?.status ?? 'not-ready';
  return `${heading({ title: amend ? `Amends: ${amend.name}` : 'Add a person', kicker: 'Step Eight', back: amendsRoute, backLabel: 'Amends list' })}
    <form class="panel amend-form" id="amend-form" data-id="${escape(amend?.id ?? '')}" data-date="${escape(amend?.date ?? today())}">
      <label class="field"><span>Name</span><input name="name" maxlength="${limits.amendName}" autocomplete="off" required value="${escape(amend?.name ?? name ?? '')}"></label>
      <label class="field"><span>What happened, and how did I cause harm?</span>
        <textarea name="harm" rows="5" maxlength="${limits.amendText}">\n${escape(amend?.harm ?? '')}</textarea></label>
      <label class="field"><span>What amends could I make?</span>
        <textarea name="amend" rows="4" maxlength="${limits.amendText}" aria-describedby="amend-hint">\n${escape(amend?.amend ?? '')}</textarea></label>
      <p class="muted" id="amend-hint">Direct amends aren’t always right. Some would cause more harm. Your sponsor can help you decide.</p>
      <fieldset class="segmented amend-status"><legend>Where am I with this?</legend>
        ${amendStatuses.map(value => `<label><input type="radio" name="status" value="${value}" ${value === status ? 'checked' : ''}><span>${statusLabels[value]}</span></label>`).join('')}
      </fieldset>
      <p class="form-error" role="alert" data-amend-status></p>
      <div class="actions"><button class="button" type="submit">${icon('check')} Save</button>
        ${amend ? `<button class="button quiet" type="button" data-action="delete-amend" data-id="${escape(amend.id)}">${icon('trash')} Delete</button>` : ''}</div>
      ${amend ? `<p class="muted">Added ${escape(formatDate(amend.date))}</p>` : ''}
    </form>`;
}

export function amendsPage({ content, parts, state, name }) {
  if (parts.length > 1) return null;
  const [id] = parts;
  let body;
  if (!id) body = overview(state, content);
  else {
    const amend = id === 'new' ? null : state.amends.find(item => item.id === id);
    if (id !== 'new' && !amend) return null;
    body = amendForm(amend, name);
  }
  return { title: 'Step Eight amends', html: `<article class="reading step-four-inventory amends">${body}</article>` };
}

export function amendsCard() {
  return card({ href: amendsRoute, title: 'Amends list', description: 'Keep a private list of people you’ve harmed and where you are with each.',
    symbol: 'link', tone: 'sage' });
}

export function readAmend(form) {
  const data = new FormData(form);
  return { id: form.dataset.id || crypto.randomUUID(), name: String(data.get('name')).trim(), harm: String(data.get('harm') ?? '').trim(),
    amend: String(data.get('amend') ?? '').trim(), status: String(data.get('status') ?? 'not-ready'), date: form.dataset.date, updated: Date.now() };
}
