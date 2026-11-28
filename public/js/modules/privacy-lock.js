import { maxPasscode, minPasscode } from '../core/passcode.js';
import { escape, heading, icon, readingSection } from '../core/ui.js';

// Routes that show journal or Step Four writing.
export const protectedRoute = route => /^journal(?:\/|$)/.test(route) || /^toolkit\/steps\/step-4\/inventory(?:\/|$)/.test(route);

export function lockPage(route) {
  const journal = route.startsWith('journal');
  return { title: 'Locked', html: `<div class="reading lock-page">
    ${heading({ title: journal ? 'Your journal is locked' : 'Your inventory is locked', kicker: 'Passcode lock',
      intro: 'Enter your passcode to continue.', back: '#/today', backLabel: 'Today' })}
    <form class="panel lock-form" id="unlock-form" novalidate>
      <label class="field"><span>Passcode</span>
        <input type="password" name="passcode" autocomplete="off" maxlength="${maxPasscode}" required data-autofocus></label>
      <p class="form-error" role="alert" data-lock-status></p>
      <div class="actions"><button class="button" type="submit">${icon('lock')} Unlock</button></div>
    </form>
    <p class="muted">Forgot your passcode? Clearing personal data in <a href="#/settings">Settings</a> removes the passcode and everything stored in this browser. Restore an encrypted backup afterward if you have one.</p>
  </div>`, mount(root) {
    // Navigation focuses the field after mounting. This covers the first load and re-renders.
    root.querySelector('[data-autofocus]')?.focus({ preventScroll: true });
  } };
}

export function passcodeField(name, label, { initial = false, create = false } = {}) {
  return `<label class="field"><span>${escape(label)}</span><input type="password" name="${escape(name)}"
    autocomplete="${create ? 'new-password' : 'off'}" ${create ? `minlength="${minPasscode}"` : ''} maxlength="${maxPasscode}" required${initial ? ' data-initial-focus' : ''}></label>`;
}

export function lockSection(state, { canLock, locked }) {
  if (!canLock) return readingSection('Passcode lock', '<p>Open Newleaf over HTTPS to set a passcode.</p>');
  const actions = state.lock ? `<button class="button secondary" type="button" data-action="change-lock">${icon('lock')} Change passcode</button>
      <button class="button quiet" type="button" data-action="remove-lock">Remove passcode</button>
      ${locked ? '' : '<button class="button quiet" type="button" data-action="lock-now">Lock now</button>'}` :
    `<button class="button secondary" type="button" data-action="set-lock">${icon('lock')} Set a passcode</button>`;
  return readingSection('Passcode lock', `<p>${state.lock
    ? 'Your journal and Step Four inventory ask for the passcode when Newleaf opens and after it has been in the background for a minute.'
    : 'Ask for a passcode before showing your journal and Step Four inventory.'}</p>
    <p class="muted">The passcode keeps these pages out of view for someone using this device. It doesn’t encrypt them in browser storage. Encrypted backups protect a copy with their own password.</p>
    <div class="actions">${actions}</div>`);
}
