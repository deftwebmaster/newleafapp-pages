// Drafts save shortly after typing stops, and immediately before navigation or when the app is hidden.
import { readEntry } from '../modules/journal.js';
import { readInventoryDraft } from '../modules/step-four.js';
import { app, pending } from './context.js';

const DRAFT_DELAY = 500;
const draftTimers = new Map();
let pendingJournalDraft;
let pendingInventoryDraft;

export function queueDraft(form, run) {
  clearTimeout(draftTimers.get(form)?.timer);
  draftTimers.set(form, { run, timer: setTimeout(() => {
    draftTimers.delete(form);
    run();
  }, DRAFT_DELAY) });
}

export function cancelDraft(form) {
  if (!form) return;
  clearTimeout(draftTimers.get(form)?.timer);
  draftTimers.delete(form);
}

export function cancelAllDrafts() {
  for (const form of draftTimers.keys()) cancelDraft(form);
}

// Waits for draft saves already in progress.
export const settleJournalDraft = () => pendingJournalDraft?.catch(() => {});
export const settleInventoryDraft = () => pendingInventoryDraft?.catch(() => {});
export const settleDrafts = () => Promise.allSettled([pendingJournalDraft, pendingInventoryDraft]);

export function flushDrafts() {
  for (const [form, { run, timer }] of draftTimers) {
    clearTimeout(timer);
    draftTimers.delete(form);
    run();
  }
  return settleDrafts();
}

export async function saveInventoryDraft(form) {
  if (pending.has(form)) return;
  const status = form.querySelector('[data-inventory-draft-status]');
  const request = app.storage.saveInventoryDraft(readInventoryDraft(form));
  pendingInventoryDraft = request;
  try {
    const kept = await request;
    if (pendingInventoryDraft !== request) return;
    const message = kept ? (app.storage.persistent ? 'Draft saved on this device.' : 'Draft kept for this visit.') : '';
    if (status.textContent !== message) status.textContent = message;
    form.querySelector('[data-action="discard-inventory-draft"]').hidden = !kept;
  } catch (error) {
    if (pendingInventoryDraft === request) status.textContent = error?.message?.includes('Reload') ? error.message :
      'Draft could not be saved. Try saving the entry before leaving.';
  } finally {
    if (pendingInventoryDraft === request) pendingInventoryDraft = null;
  }
}

export async function saveJournalDraft(form) {
  if (pending.has(form)) return;
  const status = form.querySelector('[data-journal-draft-status]');
  const request = app.storage.saveJournalDraft(readEntry(form, false));
  pendingJournalDraft = request;
  try {
    const kept = await request;
    if (pendingJournalDraft !== request) return;
    const message = kept ? (app.storage.persistent ? 'Draft saved on this device.' : 'Draft kept for this visit.') : '';
    if (status.textContent !== message) status.textContent = message;
    form.querySelector('[data-action="discard-journal-draft"]').hidden = !kept;
  } catch (error) {
    if (pendingJournalDraft === request) status.textContent = error?.message?.includes('Reload') ? error.message :
      'Draft could not be saved. Try again before leaving.';
  } finally {
    if (pendingJournalDraft === request) pendingJournalDraft = null;
  }
}
