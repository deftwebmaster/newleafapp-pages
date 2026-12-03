// Sponsor mode: saving sponsees and their check-ins.
import { today } from '../core/dates.js';
import { addLogEntry, readSponsee, readSponseeLog, sponseesRoute } from '../modules/sponsees.js';
import { announce, app, keepData, pending, shell } from './context.js';
import { confirmDelete, openDialog } from './dialog.js';
import { formHandlers, UNDRAFTED_FORMS } from './writing.js';

const find = id => app.storage.state.sponsees.find(item => item.id === id);

async function save(form, run) {
  if (pending.has(form)) return;
  const status = form.querySelector('[role="alert"]');
  status.textContent = '';
  pending.add(form);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await run();
    keepData();
  } catch (error) {
    if (form.isConnected) status.textContent = error?.message || 'This could not be saved.';
  } finally {
    submit.disabled = false;
    pending.delete(form);
  }
}

UNDRAFTED_FORMS.push('sponsee-form', 'sponsee-log-form');
Object.assign(formHandlers, {
  'sponsee-form': form => save(form, async () => {
    const existing = form.dataset.id ? find(form.dataset.id) : null;
    if (form.dataset.id && !existing) throw new Error('This sponsee was removed in another tab.');
    const sponsee = readSponsee(form, existing);
    if (!sponsee.name) throw new Error('Enter a name.');
    if (sponsee.date && sponsee.date > today()) throw new Error('Choose a sobriety date up to today.');
    await app.storage.saveSponsee(sponsee);
    delete form.dataset.dirty;
    announce(`${sponsee.name} saved.`);
    location.hash = `${sponseesRoute}/${sponsee.id}`;
  }),
  'sponsee-log-form': form => save(form, async () => {
    const sponsee = find(form.dataset.id);
    if (!sponsee) throw new Error('This sponsee was removed in another tab.');
    const entry = readSponseeLog(form);
    if (!entry.date || entry.date > today()) throw new Error('Choose today or an earlier date.');
    await app.storage.saveSponsee({ ...sponsee, log: addLogEntry(sponsee.log, entry), updated: Date.now() });
    delete form.dataset.dirty;
    announce('Check-in logged.');
    if (form.isConnected) shell.render();
  }),
});

export const sponseeActions = {
  'advance-sponsee-step': async trigger => {
    const sponsee = find(trigger.dataset.id);
    if (!sponsee || sponsee.step >= 12) return;
    const step = sponsee.step + 1;
    await app.storage.saveSponsee({ ...sponsee, step, updated: Date.now() });
    announce(`${sponsee.name} is on Step ${step}.`);
    shell.render();
  },
  'remove-sponsee-log': trigger => {
    const sponsee = find(trigger.dataset.id);
    const entry = sponsee?.log[Number(trigger.dataset.index)];
    if (!entry) return;
    openDialog({ title: 'Remove this check-in?', origin: trigger, confirm: 'Remove', danger: true,
      body: '<p>This check-in will be removed from their log.</p>',
      submit: async () => {
        // Match by value. Another tab may have changed the log since the dialog opened.
        const current = find(sponsee.id);
        if (!current) return;
        const index = current.log.findIndex(item => item.date === entry.date && item.note === entry.note);
        if (index < 0) return;
        await app.storage.saveSponsee({ ...current, log: current.log.filter((_, at) => at !== index), updated: Date.now() });
        announce('Check-in removed.');
      } });
  },
  'delete-sponsee': trigger => {
    const sponsee = find(trigger.dataset.id);
    if (!sponsee) return;
    confirmDelete({ trigger, title: `Delete ${sponsee.name}?`, body: 'Their details, notes and check-in log will be removed from this device.',
      run: () => app.storage.deleteSponsee(sponsee.id), message: `${sponsee.name} deleted.`,
      after: () => { location.hash = sponseesRoute; } });
  },
};
