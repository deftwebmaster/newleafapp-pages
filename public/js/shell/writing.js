// Journal, Step Four, amends, check-ins and the meeting log: saving forms and deleting entries.
import { formatDate, today } from '../core/dates.js';
import { readAmend, amendsRoute } from '../modules/amends.js';
import { readCheckin } from '../modules/checkin.js';
import { readEntry } from '../modules/journal.js';
import { readMeeting } from '../modules/meetings.js';
import { inventoryRoute, readInventoryDraft } from '../modules/step-four.js';
import { prefillAmendName } from '../modules/toolkit.js';
import { announce, app, keepData, main, pending, shell } from './context.js';
import { confirmDelete, openDialog } from './dialog.js';
import { cancelDraft, settleInventoryDraft, settleJournalDraft } from './drafts.js';
import { verifyPasscode } from './privacy.js';

// Forms without drafts. Their typing exists only on the page until it's saved.
export const UNDRAFTED_FORMS = ['checkin-form', 'meeting-form', 'amend-form'];
// Other modules add their own form handlers here.
export const formHandlers = {};

async function unlock(form) {
  if (pending.has(form)) return;
  pending.add(form);
  const status = form.querySelector('[data-lock-status]');
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await verifyPasscode(new FormData(form).get('passcode'));
    shell.render({ navigate: true });
  } catch (error) {
    status.textContent = error.message;
    const field = form.querySelector('[name="passcode"]');
    field.value = '';
    field.focus();
  } finally {
    button.disabled = false;
    pending.delete(form);
  }
}

// Saves a form that has no draft, then shows the result.
async function saveSimple(form, save) {
  if (pending.has(form)) return;
  const status = form.querySelector('[role="alert"]');
  status.textContent = '';
  pending.add(form);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await save();
    keepData();
  } catch (error) {
    if (form.isConnected) status.textContent = error?.message || 'This could not be saved.';
  } finally {
    submit.disabled = false;
    pending.delete(form);
  }
}

async function saveInventory(form) {
  if (pending.has(form)) return;
  cancelDraft(form);
  const status = form.querySelector('[data-inventory-status]');
  const { entryId } = form.dataset;
  const { id: draftId, worksheet, answers, date, updated } = readInventoryDraft(form);
  if (!answers.some(answer => answer.trim())) {
    status.textContent = 'Answer at least one prompt before saving.';
    return;
  }
  pending.add(form);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  const fields = form.querySelectorAll('textarea');
  fields.forEach(field => { field.readOnly = true; });
  try {
    const id = entryId || crypto.randomUUID();
    await app.storage.saveInventoryEntry({ id, worksheet, answers, date, updated }, draftId);
    keepData();
    if (form.isConnected) location.hash = `${inventoryRoute}/${worksheet}`;
  } catch (error) {
    status.textContent = error.message || 'The inventory entry could not be saved.';
  } finally {
    submit.disabled = false;
    fields.forEach(field => { field.readOnly = false; });
    pending.delete(form);
  }
}

async function saveJournal(form) {
  if (pending.has(form)) return;
  const entry = readEntry(form);
  if (!entry.reflection && !entry.gratitude.some(Boolean)) {
    announce('Write a gratitude or a few lines before saving.');
    return;
  }
  cancelDraft(form);
  pending.add(form);
  try {
    await app.storage.saveEntry(entry);
    announce('Journal entry saved.');
    keepData();
    if (form.isConnected) shell.render();
  } catch (error) {
    announce(error?.message || 'The entry could not be saved.');
  } finally { pending.delete(form); }
}

Object.assign(formHandlers, {
  'unlock-form': unlock,
  'checkin-form': form => saveSimple(form, async () => {
    const checkin = readCheckin(form);
    if (!checkin.mood) throw new Error('Choose how you’re feeling.');
    await app.storage.saveCheckin(checkin);
    announce(checkin.craving >= 7 ? 'Check-in saved. You don’t have to face this craving alone.' : 'Check-in saved.');
    if (form.isConnected) {
      shell.render();
      // Keep focus on the result instead of dropping it to the top of the page.
      main.querySelector('#checkin-support, #checkin-summary-title')?.focus({ preventScroll: false });
    }
  }),
  'meeting-form': form => saveSimple(form, async () => {
    const meeting = readMeeting(form);
    if (!meeting.name) throw new Error('Enter the meeting name.');
    if (!meeting.date || meeting.date > today()) throw new Error('Choose today or an earlier date.');
    await app.storage.saveMeeting(meeting);
    announce(`${meeting.name} logged.`);
    if (form.isConnected) {
      shell.render();
      main.querySelector('#meeting-form [name="name"]')?.focus({ preventScroll: true });
    }
  }),
  'amend-form': form => saveSimple(form, async () => {
    const amend = readAmend(form);
    if (!amend.name) throw new Error('Enter a name.');
    await app.storage.saveAmend(amend);
    prefillAmendName('');
    announce('Amends list saved.');
    location.hash = amendsRoute;
  }),
  'inventory-form': saveInventory,
  'journal-form': saveJournal,
});

export const writingActions = {
  'discard-journal-draft': trigger => openDialog({
    title: 'Discard this draft?', body: '<p>This removes your unfinished changes. Any saved entry for this day stays in your journal.</p>',
    origin: trigger, confirm: 'Discard draft', danger: true, submit: async () => {
      cancelDraft(trigger.form);
      await settleJournalDraft();
      await app.storage.discardJournalDraft(trigger.dataset.id);
      announce('Journal draft discarded.');
    },
  }),
  'delete-entry': trigger => openDialog({
    title: 'Delete this entry?', body: '<p>This journal entry will be removed from this device. This can’t be undone unless you have a backup.</p>',
    origin: trigger, confirm: 'Delete entry', danger: true, submit: async () => {
      cancelDraft(trigger.form);
      await settleJournalDraft();
      await app.storage.deleteEntry(trigger.dataset.id);
      announce('Journal entry deleted.');
      if (location.hash !== '#/journal') location.hash = '#/journal';
    },
  }),
  'delete-inventory-entry': trigger => {
    const entry = app.storage.state.inventory.find(item => item.id === trigger.dataset.id);
    if (!entry) return;
    openDialog({ title: 'Delete this inventory entry?', body: '<p>This removes the entry from this browser.</p>',
      origin: trigger, confirm: 'Delete entry', danger: true, submit: async () => {
        cancelDraft(trigger.form);
        await settleInventoryDraft();
        await app.storage.deleteInventoryEntry(entry.id);
        announce('Inventory entry deleted.');
        location.hash = `${inventoryRoute}/${entry.worksheet}`;
      } });
  },
  'discard-inventory-draft': trigger => {
    const { draftId, worksheet, entryId } = trigger.form.dataset;
    openDialog({ title: 'Discard this Step Four draft?', origin: trigger, confirm: 'Discard draft', danger: true,
      body: '<p>This removes your unfinished changes. Any saved inventory entry stays on this device.</p>',
      submit: async () => {
        cancelDraft(trigger.form);
        await settleInventoryDraft();
        await app.storage.discardInventoryDraft(draftId);
        if (!app.storage.state.inventory.some(entry => entry.id === entryId)) location.hash = `${inventoryRoute}/${worksheet}`;
        announce('Step Four draft discarded.');
      } });
  },
  'pin-step-work': async trigger => {
    const { key } = trigger.dataset;
    const { preferences } = app.storage.state;
    const pinned = preferences.shortcut === 'step-work' && preferences.stepBookmark === key;
    await app.storage.update({ preferences: { shortcut: pinned ? 'none' : 'step-work', stepBookmark: pinned ? null : key } });
    trigger.setAttribute('aria-pressed', String(!pinned));
    announce(pinned ? 'Step work shortcut removed.' : 'Step work pinned to Today.');
  },
  'delete-meeting': trigger => {
    const meeting = app.storage.state.meetings.find(item => item.id === trigger.dataset.id);
    if (meeting) confirmDelete({ trigger, title: 'Remove this meeting?', body: `${meeting.name} on ${formatDate(meeting.date)} will be removed from your log.`,
      run: () => app.storage.deleteMeeting(meeting.id), message: 'Meeting removed.' });
  },
  'delete-checkin': trigger => confirmDelete({ trigger, title: 'Delete this check-in?', body: 'This check-in will be removed from this device.',
    run: () => app.storage.deleteCheckin(trigger.dataset.id), message: 'Check-in deleted.',
    after: () => { if (location.hash !== '#/check-in') location.hash = '#/check-in'; } }),
  'delete-amend': trigger => confirmDelete({ trigger, title: 'Delete this entry?', body: 'This person will be removed from your amends list.',
    run: () => app.storage.deleteAmend(trigger.dataset.id), message: 'Entry deleted.', after: () => { location.hash = amendsRoute; } }),
  'add-amend-suggestion': trigger => {
    prefillAmendName(trigger.dataset.name ?? '');
    location.hash = `${amendsRoute}/new`;
  },
};
