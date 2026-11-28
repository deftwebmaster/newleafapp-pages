import { find } from '../core/content.js';
import { formatDate, today } from '../core/dates.js';
import { limits, newInventoryDraftId } from '../core/storage.js';
import { card, escape, heading, icon, readingSection, stepBookmarkButton } from '../core/ui.js';

export const inventoryRoute = '#/toolkit/steps/step-4/inventory';
const stepRoute = '#/toolkit/steps/step-4';

function entryTitle(entry) {
  const answer = entry.answers.map(text => text.trim()).find(Boolean) ?? '';
  return answer.length > 70 ? `${answer.slice(0, 67).trimEnd()}…` : answer || 'Inventory entry';
}

function overview(worksheets, entries, drafts) {
  return `${heading({ title: 'Guided Step Four inventory', kicker: 'Step Four', back: stepRoute, backLabel: 'Step Four guide',
    intro: 'Start with one situation. Choose a worksheet and work at a pace you can discuss with your sponsor.' })}
    <p class="source-note">${icon('lock')} Answers save in this browser. Anyone with access to this browser profile can read them. To move them to another device, include Step Four inventory and drafts in an encrypted backup.</p>
    <div class="card-grid">${worksheets.map(worksheet => {
      const count = entries.filter(entry => entry.worksheet === worksheet.id).length;
      return card({ href: `${inventoryRoute}/${worksheet.id}`, title: worksheet.title, symbol: 'pen',
        description: drafts.some(draft => draft.worksheet === worksheet.id) ? 'Draft available' : count ? `${count} saved ${count === 1 ? 'entry' : 'entries'}` : 'Start an entry' });
    }).join('')}${card({ href: `${inventoryRoute}/review`, title: 'Review your inventory', symbol: 'book',
      tone: 'amber', description: 'Revisit your answers and notice patterns.' })}</div>`;
}

function savedEntries(worksheet, entries, drafts, state) {
  const back = `${inventoryRoute}/${worksheet.id}`;
  const draftRoute = draft => draft.id === newInventoryDraftId(worksheet.id) ? 'new' : draft.id;
  return `${heading({ title: worksheet.title, intro: worksheet.intro, back: inventoryRoute, backLabel: 'Guided inventory' })}
    <div class="actions inventory-actions">
      ${drafts.some(draft => draftRoute(draft) === 'new') ? '' : `<a class="button" href="${back}/new">${icon('pen')} New entry</a>`}
      ${stepBookmarkButton(state, back.slice(2))}
      <a class="button secondary" href="${inventoryRoute}/review">Review inventory</a></div>
    ${drafts.length ? readingSection('Drafts', `<div class="card-grid">${drafts.map(draft => card({
      href: `${back}/${draftRoute(draft)}`, title: 'Resume draft', description: formatDate(draft.date), symbol: 'pen',
    })).join('')}</div>`) : ''}
    ${entries.length ? readingSection('Saved entries', `<div class="card-grid">${entries.map(entry => card({
      href: `${back}/${entry.id}`, title: entryTitle(entry), description: formatDate(entry.date), symbol: 'pen',
    })).join('')}</div>`) : ''}`;
}

function entryForm(worksheet, entry, draft, draftId, state) {
  const firstUnanswered = worksheet.fields.findIndex((_, index) => !entry?.answers[index]?.trim());
  const current = draft ? Math.min(draft.prompt, worksheet.fields.length - 1) : Math.max(0, firstUnanswered);
  return `${heading({ title: entry ? 'Edit inventory entry' : 'New inventory entry', kicker: worksheet.title,
    intro: worksheet.intro, back: `${inventoryRoute}/${worksheet.id}`, backLabel: 'Back to entries' })}
    <div class="actions inventory-actions">${stepBookmarkButton(state, `${inventoryRoute}/${worksheet.id}`.slice(2))}</div>
    <form id="inventory-form" class="panel inventory-form" data-worksheet="${escape(worksheet.id)}"
      data-entry-id="${escape(draftId === newInventoryDraftId(worksheet.id) ? '' : draftId)}"
      data-draft-id="${escape(draftId)}" data-date="${escape(entry?.date ?? draft?.date ?? today())}" data-prompt="${current}">
      <p class="muted">Drafts save as you write. Save the entry whenever you’re ready to add it to your inventory.</p>
      <p class="eyebrow" data-inventory-progress role="status">Prompt ${current + 1} of ${worksheet.fields.length}</p>
      ${worksheet.fields.map(([prompt, hint], index) => `<div class="field inventory-prompt"${index === current ? '' : ' hidden'}>
        <label for="inventory-answer-${index}" tabindex="-1">${escape(prompt)}</label>
        <p class="muted" id="inventory-hint-${index}">${escape(hint)}</p>
        <textarea id="inventory-answer-${index}" name="answer" rows="5" maxlength="${limits.inventoryAnswer}" autocomplete="off" aria-describedby="inventory-hint-${index}">\n${escape((draft ?? entry)?.answers[index] ?? '')}</textarea>
      </div>`).join('')}
      <div class="actions">
        <button class="button secondary" type="button" data-inventory-move="-1"${current === 0 ? ' disabled' : ''}>${icon('back')} Previous prompt</button>
        <button class="button secondary" type="button" data-inventory-move="1"${current === worksheet.fields.length - 1 ? ' disabled' : ''}>Next prompt ${icon('arrow')}</button>
      </div>
      <div class="actions"><button class="button" type="submit">${icon('check')} Save entry</button>
        <button class="button quiet" type="button" data-action="discard-inventory-draft"${draft ? '' : ' hidden'}>Discard draft</button>
        ${entry ? `<button class="button quiet" type="button" data-action="delete-inventory-entry" data-id="${escape(entry.id)}">${icon('trash')} Delete entry</button>` : ''}
      </div>
      <p class="muted" data-inventory-status role="status"></p>
      <p class="muted" data-inventory-draft-status role="status">${draft ? 'Draft restored.' : ''}</p>
    </form>`;
}

export function readInventoryDraft(form) {
  const { draftId, worksheet, date, prompt } = form.dataset;
  return { id: draftId, worksheet, date, prompt: Number(prompt), updated: Date.now(),
    answers: new FormData(form).getAll('answer') };
}

function mountInventory(root) {
  const form = root.querySelector('#inventory-form');
  if (!form) return;
  const prompts = [...form.querySelectorAll('.inventory-prompt')];
  const progress = form.querySelector('[data-inventory-progress]');
  const previous = form.querySelector('[data-inventory-move="-1"]');
  const next = form.querySelector('[data-inventory-move="1"]');
  let index = Number(form.dataset.prompt);
  form.addEventListener('click', event => {
    const move = event.target.closest('[data-inventory-move]');
    if (!move || move.disabled) return;
    prompts[index].hidden = true;
    index += Number(move.dataset.inventoryMove);
    form.dataset.prompt = String(index);
    prompts[index].hidden = false;
    progress.textContent = `Prompt ${index + 1} of ${prompts.length}`;
    previous.disabled = index === 0;
    next.disabled = index === prompts.length - 1;
    // Keep the page readable without opening the mobile keyboard just to browse prompts.
    prompts[index].querySelector('label').focus();
    if (form.hasAttribute('data-dirty') || !form.querySelector('[data-action="discard-inventory-draft"]').hidden) {
      form.dispatchEvent(new Event('inventory-draft-change', { bubbles: true }));
    }
  });
}

function review(worksheets, entries) {
  return `${heading({ title: 'Review your inventory', back: inventoryRoute, backLabel: 'Guided inventory',
    intro: 'Read through your entries at your own pace. Notice what repeats and choose what you want to discuss with your sponsor.' })}
    ${entries.length ? `<div class="actions reading-actions no-print"><button class="button secondary" type="button" data-action="print">${icon('print')} Print for your sponsor</button></div>
    <p class="source-note no-print">${icon('lock')} Printing shows every saved answer. Keep printed pages somewhere private.</p>` : ''}
    ${worksheets.map(worksheet => {
      const saved = entries.filter(entry => entry.worksheet === worksheet.id);
      return readingSection(worksheet.title, saved.length ? saved.map(entry => `<details class="inventory-review-entry" data-print-open>
        <summary>${escape(entryTitle(entry))}</summary>
        <dl>${worksheet.fields.map(([prompt], index) => entry.answers[index]?.trim() ?
          `<dt>${escape(prompt)}</dt><dd>${escape(entry.answers[index])}</dd>` : '').join('')}</dl>
        <p class="muted inventory-review-date">${escape(formatDate(entry.date))}</p>
        <a class="button secondary no-print" href="${inventoryRoute}/${worksheet.id}/${escape(entry.id)}">Edit entry</a>
      </details>`).join('') : '<p class="muted">No entries yet.</p>');
    }).join('')}`;
}

export function stepFourInventory({ content, parts, state }) {
  if (parts.length > 2) return null;
  const step = find(content.steps, 'step-4');
  if (!step) return null;
  const worksheets = step.worksheets.map(id => find(content.worksheets, id)).filter(worksheet => worksheet?.fields?.length);
  const [section, id] = parts;
  let body;
  if (!section) body = overview(worksheets, state.inventory, state.inventoryDrafts);
  else if (section === 'review' && !id) body = review(worksheets, state.inventory);
  else {
    const worksheet = find(worksheets, section);
    if (!worksheet) return null;
    const entries = state.inventory.filter(entry => entry.worksheet === section);
    const drafts = state.inventoryDrafts.filter(draft => draft.worksheet === section);
    if (!id) body = savedEntries(worksheet, entries, drafts, state);
    else {
      const entry = find(entries, id);
      const draftId = id === 'new' ? newInventoryDraftId(section) : id;
      const draft = drafts.find(item => item.id === draftId);
      if (!entry && !draft && id !== 'new') return null;
      body = entryForm(worksheet, entry, draft, draftId, state);
    }
  }
  return { title: 'Step Four inventory', html: `<article class="reading step-four-inventory">${body}</article>`, mount: mountInventory };
}
