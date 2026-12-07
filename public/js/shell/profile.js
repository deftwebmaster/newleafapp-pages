// Sobriety date and history, contacts and phone list, setup, meetings and calendar reminders.
import { config } from '../config.js';
import { formatDate, periodProblem, sobriety, today } from '../core/dates.js';
import { limits } from '../core/storage.js';
import { escape, icon, smsHref } from '../core/ui.js';
import { meetingCalendar, milestoneCalendar, reminderCalendar, reminderFields } from '../modules/reminders.js';
import { weekdayOptions } from '../modules/meetings.js';
import { preferenceField } from '../modules/settings.js';
import { announce, app, dialog, keepData, main, setPreferences, shell } from './context.js';
import { clipboard, dialogOriginElement, fileReady, openDialog } from './dialog.js';

function dateField(date, optional = false) {
  const current = today();
  return `<label class="field"><span>Sobriety date</span>
    <input type="date" name="date" value="${escape(date)}" min="0001-01-01" max="${current}" data-initial-focus ${optional ? '' : 'required'}>
    </label><p class="muted">Choose today or an earlier date.${optional ? ' You can leave this blank during setup.' : ''}</p>`;
}

function editContact(trigger, key, label) {
  const contact = app.storage.state[key];
  const title = contact ? `Edit ${label.toLowerCase()}` :
    key === 'sponsor' ? 'Add your sponsor' : 'Add a backup contact';
  openDialog({ title, confirm: 'Save contact', origin: trigger,
    body: `<p>This stays on this device. You can include it in an encrypted backup.</p>
      <label class="field"><span>Name</span><input name="name" maxlength="${limits.name}" autocomplete="off" value="${escape(contact?.name ?? '')}" placeholder="Optional" data-initial-focus></label>
      <label class="field"><span>Phone number</span><input name="phone" type="tel" inputmode="tel" maxlength="${limits.phone}" autocomplete="off" required value="${escape(contact?.phone ?? '')}"></label>`,
    submit: async data => {
      await app.storage.update({ [key]: { name: String(data.get('name')).trim(), phone: String(data.get('phone')).trim() } });
      announce(`${label} saved.`);
      keepData();
    } });
}

function removeContact(trigger, key, label) {
  openDialog({ title: `Remove ${label.toLowerCase()}?`,
    body: '<p>The name and number will be removed from this device.</p>', origin: trigger,
    confirm: 'Remove', danger: true, submit: async () => {
      await app.storage.update({ [key]: null });
      announce(`${label} removed.`);
    } });
}

function setup() {
  const { date, preferences } = app.storage.state;
  openDialog({ title: `Set up ${config.name}`, confirm: 'Save preferences', cancel: 'Close',
    body: `<p>Choose how you’d like the app to feel. You can change these settings anytime.</p>
      ${dateField(date, true)}
      ${preferenceField('theme', 'Theme', preferences.theme)}
      ${preferenceField('language', 'Prayer language', preferences.language)}`,
    submit: async data => {
      await app.storage.update({ date: data.get('date') || undefined,
        preferences: { theme: data.get('theme'), language: data.get('language'), onboarding: true } });
      setPreferences();
      announce('Setup saved.');
      if (data.get('date')) keepData();
    } });
}

function editDate() {
  const { date } = app.storage.state;
  openDialog({ title: date ? 'Edit sobriety date' : 'Set sobriety date', confirm: 'Save date',
    body: dateField(date),
    submit: async data => {
      await app.storage.update({ date: data.get('date') });
      announce('Sobriety date saved.');
      keepData();
    } });
}

function startAgain(trigger) {
  const { date, history } = app.storage.state;
  if (!date) return editDate();
  const current = today();
  openDialog({ title: 'Start again', origin: trigger, confirm: 'Save new start date',
    body: `<p>Starting again takes courage. The time you had still counts, and what you learned stays with you.</p>
      <label class="field"><span>New start date</span><input type="date" name="date" value="${current}" min="${escape(date)}" max="${current}" required data-initial-focus></label>
      <label class="check-field"><input type="checkbox" name="keep" checked> Keep my time since ${escape(formatDate(date))} in my journey</label>
      <p class="muted">Today may be a good day to call your sponsor or someone on your phone list.</p>`,
    submit: async data => {
      const next = String(data.get('date'));
      if (!next || next < date || next > today()) throw new Error(`Choose a date from ${formatDate(date)} to today.`);
      const keep = Boolean(data.get('keep')) && next > date;
      await app.storage.update({ date: next, history: keep ? [{ start: date, end: next }, ...history].slice(0, 100) : undefined });
      announce('Your new start date is saved. One day at a time.');
    } });
}

function addPeriod(trigger) {
  const current = today();
  openDialog({ title: 'Add earlier sober time', origin: trigger, confirm: 'Add to journey',
    body: `<p>Record a time you were sober before your current date. It’s added to your total.</p>
      <label class="field"><span>Started</span><input type="date" name="start" max="${escape(app.storage.state.date ?? current)}" required data-initial-focus></label>
      <label class="field"><span>Ended</span><input type="date" name="end" max="${escape(app.storage.state.date ?? current)}" required></label>`,
    submit: async data => {
      const start = String(data.get('start'));
      const end = String(data.get('end'));
      const { history, date } = app.storage.state;
      const problem = periodProblem({ start, end }, history, date);
      if (problem) throw new Error(problem);
      if (history.length >= 100) throw new Error('Your journey can hold up to 100 earlier periods.');
      await app.storage.update({ history: [...history, { start, end }] });
      announce('Earlier time added to your journey.');
    } });
}

function editPerson(trigger) {
  const { phoneList } = app.storage.state;
  const person = phoneList.find(item => item.id === trigger.dataset.id);
  openDialog({ title: person ? `Edit ${person.name}` : 'Add to your phone list', origin: trigger, confirm: 'Save',
    body: `<p>This stays on this device. You can include it in an encrypted backup.</p>
      <label class="field"><span>Name</span><input name="name" maxlength="${limits.name}" autocomplete="off" required value="${escape(person?.name ?? '')}" data-initial-focus></label>
      <label class="field"><span>Phone number</span><input name="phone" type="tel" inputmode="tel" maxlength="${limits.phone}" autocomplete="off" required value="${escape(person?.phone ?? '')}"></label>
      <label class="field"><span>How you know them</span><input name="role" maxlength="${limits.role}" autocomplete="off" placeholder="Optional, such as Home group" value="${escape(person?.role ?? '')}"></label>`,
    submit: async data => {
      const next = { id: person?.id ?? crypto.randomUUID(), name: String(data.get('name')).trim(),
        phone: String(data.get('phone')).trim(), role: String(data.get('role')).trim() };
      if (!next.name) throw new Error('Enter a name.');
      const list = person ? phoneList.map(item => item.id === person.id ? next : item) : [...phoneList, next];
      if (list.length > limits.phoneList) throw new Error(`Your phone list can hold up to ${limits.phoneList} people.`);
      await app.storage.update({ phoneList: list });
      announce(`${next.name} saved.`);
      keepData();
    } });
}

function gratitudeMessage(form) {
  const items = new FormData(form).getAll('gratitude').map(item => String(item).trim()).filter(Boolean);
  if (!items.length) return '';
  return `Today I’m grateful for:\n${items.map((item, index) => `${index + 1}. ${item}`).join('\n')}`;
}

// Prepares a text to the sponsor or anyone on the phone list. Nothing leaves the device until a button is chosen.
function sendGratitude(trigger) {
  const message = gratitudeMessage(trigger.form ?? main.querySelector('#journal-form'));
  if (!message) {
    announce('Write at least one gratitude first.');
    return;
  }
  const { sponsor, backupContact, phoneList } = app.storage.state;
  const people = [sponsor && { name: sponsor.name || 'your sponsor', phone: sponsor.phone },
    backupContact && { name: backupContact.name || 'your backup contact', phone: backupContact.phone }, ...phoneList].filter(Boolean);
  openDialog({ title: 'Send your gratitude list', origin: trigger, cancel: 'Done',
    body: `<label class="field"><span>Message</span><textarea name="gratitude-message" rows="6" maxlength="1200" data-initial-focus>${escape(message)}</textarea></label>
      ${people.length ? `<div class="actions gratitude-recipients">${people.map(person =>
        `<a class="button secondary" href="${escape(smsHref(person.phone, message))}" data-sms="${escape(person.phone)}">${icon('message')} Text ${escape(person.name)}</a>`).join('')}</div>` :
        '<p class="muted">Add your sponsor in Settings to text them in one tap.</p>'}
      <div class="actions">${navigator.share ? `<button class="button secondary" type="button" data-action="share-gratitude">${icon('share')} Share</button>` : ''}
        <button class="button quiet" type="button" data-action="copy-gratitude">${icon('copy')} Copy</button></div>
      <p class="muted gratitude-status" role="status"></p>` });
}

dialog.addEventListener('input', event => {
  if (event.target.name !== 'gratitude-message') return;
  const body = event.target.value;
  dialog.querySelectorAll('[data-sms]').forEach(link => { link.href = smsHref(link.dataset.sms, body); });
});

function editHomeGroup(trigger) {
  openDialog({ title: 'Home group', origin: trigger, confirm: 'Save',
    body: `<label class="field"><span>Meeting name</span><input name="name" maxlength="${limits.meetingName}" autocomplete="off"
      value="${escape(app.storage.state.homeGroup ?? '')}" placeholder="Leave blank to clear" data-initial-focus></label>`,
    submit: async data => {
      const name = String(data.get('name')).trim();
      await app.storage.update({ homeGroup: name || null });
      announce(name ? 'Home group saved.' : 'Home group cleared.');
    } });
}

function startMeetingGoal(trigger) {
  const current = today();
  openDialog({ title: 'Start 90 in 90', origin: trigger, confirm: 'Start',
    body: `<p>Count meetings for 90 days from your start date. Meetings you’ve already logged since then are included.</p>
      <label class="field"><span>Start date</span><input type="date" name="start" value="${current}" max="${current}" required data-initial-focus></label>`,
    submit: async data => {
      const start = String(data.get('start'));
      if (!start || start > today()) throw new Error('Choose today or an earlier date.');
      await app.storage.update({ meetingGoal: { start } });
      announce('90 in 90 started. Keep coming back.');
      keepData();
    } });
}

function meetingReminder(trigger) {
  openDialog({ title: 'Add a weekly meeting', origin: trigger, confirm: 'Create calendar file',
    body: `<p>Your calendar will remind you 30 minutes before, every week.</p>
      <label class="field"><span>Meeting</span><input name="name" maxlength="${limits.meetingName}" autocomplete="off" required
        value="${escape(app.storage.state.homeGroup ?? '')}" data-initial-focus></label>
      <div class="preferences-grid"><label class="field"><span>Day</span><select name="weekday">${weekdayOptions()}</select></label>
      <label class="field"><span>Time</span><input type="time" name="time" value="19:00" required></label></div>`,
    submit: async data => {
      const name = String(data.get('name')).trim();
      const calendar = meetingCalendar({ name, weekday: Number(data.get('weekday')), time: String(data.get('time')) });
      const file = new File([calendar], `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'meeting'}.ics`, { type: 'text/calendar' });
      return fileReady({ title: 'Calendar file ready', file,
        intro: 'Open the file to add the meeting to your calendar. On iPhone, open it from Safari or Files.',
        saved: async result => result === 'shared' ? 'Calendar file shared.' : 'Calendar file download started. Open it to add the meeting.' });
    } });
}

function milestoneReminders(trigger) {
  const stats = sobriety(app.storage.state.date);
  if (!stats) return;
  const upcoming = stats.marks.filter(mark => mark.day > stats.days);
  openDialog({ title: 'Add milestones to your calendar', origin: trigger, confirm: 'Create calendar file',
    body: `<p>Your calendar will remind you on the morning of each upcoming milestone: ${escape(upcoming.map(mark => mark.label).join(', '))}.</p>
      <p class="muted">Events are titled discreetly, for example “${escape(config.name)}: ${escape(upcoming[0]?.label ?? '1 year')}”. You can delete them from your calendar anytime. If you change your sobriety date, create a new file.</p>`,
    submit: async () => {
      const file = new File([milestoneCalendar(stats.marks)], `${config.name.toLowerCase()}-milestones.ics`, { type: 'text/calendar' });
      return fileReady({ title: 'Calendar file ready', file,
        intro: 'Open the file to add your milestones. On iPhone, open it from Safari or Files and choose Add All.',
        saved: async result => result === 'shared' ? 'Calendar file shared.' : 'Calendar file download started. Open it to add your milestones.' });
    } });
}

function calendarReminders(trigger) {
  openDialog({ title: 'Add reminders to your calendar', origin: trigger, confirm: 'Create calendar file',
    body: `<p>Your calendar app will remind you each day. Nothing personal goes into the file, and you can delete the events from your calendar anytime.</p>
      <fieldset class="reminder-choices"><legend>Daily reminders</legend>${reminderFields()}</fieldset>`,
    submit: async data => {
      const choices = data.getAll('kind').map(kind => ({ kind, time: String(data.get(`${kind}-time`)) }));
      const calendar = reminderCalendar(choices);
      const file = new File([calendar], `${config.name.toLowerCase()}-reminders.ics`, { type: 'text/calendar' });
      return fileReady({ title: 'Calendar file ready', file,
        intro: 'Open the file to add the reminders. On iPhone, open it from Safari or Files and choose Add All.',
        saved: async result => result === 'shared' ? 'Calendar file shared.' : 'Calendar file download started. Open it to add the reminders.' });
    } });
}

export const profileActions = {
  setup,
  'skip-setup': async () => {
    await app.storage.update({ preferences: { onboarding: true } });
    announce('Setup skipped. Preferences are available in Settings.');
    shell.render();
    main.focus({ preventScroll: true });
  },
  'edit-date': editDate,
  'edit-sponsor': trigger => editContact(trigger, 'sponsor', 'Sponsor contact'),
  'remove-sponsor': trigger => removeContact(trigger, 'sponsor', 'Sponsor contact'),
  'edit-backup-contact': trigger => editContact(trigger, 'backupContact', 'Backup contact'),
  'remove-backup-contact': trigger => removeContact(trigger, 'backupContact', 'Backup contact'),
  'reset-date': () => openDialog({
    title: 'Remove sobriety date?', body: '<p>The current date will be removed, and it won’t be added to your journey. To keep this time, choose Start again instead.</p>',
    confirm: 'Remove date', danger: true, submit: async () => {
      await app.storage.update({ date: null });
      announce('Sobriety date removed.');
    },
  }),
  'start-again': startAgain,
  'add-period': addPeriod,
  'remove-period': trigger => {
    const index = Number(trigger.dataset.index);
    const period = app.storage.state.history[index];
    if (!period) return;
    openDialog({ title: 'Remove this period?', origin: trigger, confirm: 'Remove', danger: true,
      body: `<p>${escape(formatDate(period.start))} – ${escape(formatDate(period.end))} will be removed from your journey.</p>`,
      submit: async () => {
        // Match by dates. Another tab may have reloaded the history since the dialog opened.
        const { history } = app.storage.state;
        const remaining = history.filter(item => item.start !== period.start || item.end !== period.end);
        if (remaining.length === history.length) {
          announce('That period was already removed.');
          return;
        }
        await app.storage.update({ history: remaining });
        announce('Period removed.');
      } });
  },
  'edit-person': editPerson,
  'remove-person': trigger => {
    const person = app.storage.state.phoneList.find(item => item.id === trigger.dataset.id);
    if (!person) return;
    openDialog({ title: `Remove ${person.name}?`, origin: trigger, confirm: 'Remove', danger: true,
      body: '<p>Their name and number will be removed from this device.</p>',
      submit: async () => {
        await app.storage.update({ phoneList: app.storage.state.phoneList.filter(item => item.id !== person.id) });
        announce(`${person.name} removed.`);
      } });
  },
  'send-gratitude': sendGratitude,
  'share-gratitude': async () => {
    const text = dialog.querySelector('[name="gratitude-message"]')?.value ?? '';
    try { await navigator.share({ text }); } catch { /* Cancelled or unavailable. */ }
  },
  'copy-gratitude': () => clipboard(dialog.querySelector('[name="gratitude-message"]')?.value ?? '', 'Message copied.',
    dialogOriginElement(), dialog.querySelector('.gratitude-status'), dialog.querySelector('[name="gratitude-message"]')),
  'edit-home-group': editHomeGroup,
  'start-meeting-goal': startMeetingGoal,
  'stop-meeting-goal': trigger => openDialog({ title: 'Stop tracking 90 in 90?', origin: trigger, confirm: 'Stop',
    body: '<p>Your meeting log stays. Only the 90-day count is cleared.</p>', submit: async () => {
      await app.storage.update({ meetingGoal: null });
      announce('90 in 90 cleared.');
    } }),
  'meeting-reminder': meetingReminder,
  reminders: calendarReminders,
  'milestone-calendar': milestoneReminders,
};
