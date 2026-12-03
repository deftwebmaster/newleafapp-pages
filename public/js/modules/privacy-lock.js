import { maxPasscode, minPasscode } from '../core/passcode.js';
import { escape, heading, icon, readingSection } from '../core/ui.js';

// Routes that show private writing: the journal, check-ins, Step Four inventory, the amends list and sponsees.
export const protectedRoute = route => /^(?:journal|check-in|sponsees)(?:\/|$)/.test(route) ||
  /^toolkit\/steps\/step-(?:4\/inventory|8\/amends)(?:\/|$)/.test(route);

const lockedTitle = route => route.startsWith('journal') ? 'Your journal is locked' :
  route.startsWith('check-in') ? 'Your check-ins are locked' :
    route.startsWith('sponsees') ? 'Your sponsees are locked' :
    route.includes('step-8') ? 'Your amends list is locked' : 'Your inventory is locked';

export function lockPage(route) {
  return { title: 'Locked', html: `<div class="reading lock-page">
    ${heading({ title: lockedTitle(route), kicker: 'Passcode lock',
      intro: 'Enter your passcode to continue.', back: '#/today', backLabel: 'Today' })}
    <form class="panel lock-form" id="unlock-form" novalidate>
      <label class="field"><span>Passcode</span>
        <input type="password" name="passcode" autocomplete="off" maxlength="${maxPasscode}" required data-autofocus></label>
      <p class="form-error" role="alert" data-lock-status></p>
      <div class="actions"><button class="button" type="submit">${icon('lock')} Unlock</button></div>
    </form>
    <p class="muted">Forgot your passcode? Clearing personal data in <a href="#/settings/privacy">Settings</a> removes the passcode and everything stored in this browser. Restore an encrypted backup afterward if you have one.</p>
  </div>`, mount(root) {
    // Navigation focuses the field after mounting. This covers the first load and re-renders.
    root.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
  } };
}

export function passcodeField(name, label, { initial = false, create = false } = {}) {
  return `<label class="field"><span>${escape(label)}</span><input type="password" name="${escape(name)}"
    autocomplete="${create ? 'new-password' : 'off'}" ${create ? `minlength="${minPasscode}"` : ''} maxlength="${maxPasscode}" required${initial ? ' data-initial-focus' : ''}></label>`;
}

function encryptionPanel(state, persistent, level = 3) {
  if (!state.lock) return '';
  if (!persistent) return '<p class="muted">Encryption needs browser storage, which isn’t available right now.</p>';
  return `<div class="encryption-panel">
    <h${level}>${icon('lock')} Encryption ${state.vault ? 'is on' : 'is off'}</h${level}>
    <p>${state.vault
      ? 'Your journal, check-ins, Step Four inventory, amends list and sponsee notes are encrypted on this device with a key protected by your passcode. Dates and record counts aren’t hidden.'
      : 'Turn this on to encrypt your journal, check-ins, Step Four inventory, amends list and sponsee notes on this device, so the passcode protects the data itself and not just the pages.'}</p>
    ${state.vault ? '' : '<p class="muted"><strong>If you forget your passcode, encrypted writing can’t be recovered.</strong> Keep an encrypted backup with its own password.</p>'}
    <button class="button ${state.vault ? 'quiet' : 'secondary'}" type="button" data-action="${state.vault ? 'disable-vault' : 'enable-vault'}">${state.vault ? 'Turn off encryption' : 'Encrypt my writing'}</button>
  </div>`;
}

export function lockSection(state, { canLock, locked, persistent = true, level = 2 }) {
  if (!canLock) return readingSection('Passcode lock', '<p>Open Newleaf over HTTPS to set a passcode.</p>', level);
  const actions = state.lock ? `<button class="button secondary" type="button" data-action="change-lock">${icon('lock')} Change passcode</button>
      <button class="button quiet" type="button" data-action="remove-lock">Remove passcode</button>
      ${locked ? '' : '<button class="button quiet" type="button" data-action="lock-now">Lock now</button>'}` :
    `<button class="button secondary" type="button" data-action="set-lock">${icon('lock')} Set a passcode</button>`;
  return readingSection('Passcode lock', `<p>${state.lock
    ? 'Your journal, check-ins, Step Four inventory, amends list and sponsee notes ask for the passcode when Newleaf opens and after a minute in the background.'
    : 'Ask for a passcode before showing your journal, check-ins, Step Four inventory, amends list and sponsee notes.'}</p>
    ${state.vault ? '' : `<p class="muted">On its own, the passcode keeps these pages out of view for someone using this device. ${state.lock
      ? 'Turn on encryption below to protect the stored data too.' : 'Once it’s set, you can also turn on encryption to protect the stored data.'}</p>`}
    <div class="actions">${actions}</div>
    ${encryptionPanel(state, persistent, level + 1)}`, level);
}
