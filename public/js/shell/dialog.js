import { canShareFile, homeScreenApp } from '../core/files.js';
import { escape, icon } from '../core/ui.js';
import { announce, app, dialog, main, shell } from './context.js';

let dialogOrigin;
let dialogSubmit;
export const dialogOriginElement = () => dialogOrigin;

export function openDialog({ title, body, confirm, cancel = 'Cancel', submit, danger = false, origin = document.activeElement }) {
  dialogOrigin = origin;
  dialogSubmit = submit;
  dialog.innerHTML = `<form>
    <div class="dialog-head"><h2 id="dialog-title">${escape(title)}</h2>
    <button class="icon-button" type="button" data-action="dismiss-dialog" aria-label="Close dialog">${icon('close')}</button></div>
    ${body}
    <p class="form-error" role="alert"></p>
    <div class="actions dialog-actions"><button class="button secondary" type="button" data-action="dismiss-dialog">${escape(cancel)}</button>
    ${confirm ? `<button class="button ${danger ? 'danger' : ''}" type="submit">${escape(confirm)}</button>` : ''}</div>
    </form>`;
  if (!dialog.open) dialog.showModal();
  (dialog.querySelector('[data-initial-focus]') ?? dialog.querySelector('.dialog-actions button')).focus();
}

dialog.addEventListener('close', () => {
  if (dialog.open) return;
  if (dialogOrigin?.isConnected) dialogOrigin.focus();
  else main.focus({ preventScroll: true });
  dialogOrigin = null;
  dialogSubmit = null;
  app.pendingFile = null;
  dialog.replaceChildren();
});

dialog.addEventListener('submit', async event => {
  event.preventDefault();
  if (!dialogSubmit || dialog.dataset.busy) return;
  dialog.dataset.busy = 'true';
  dialog.querySelector('.form-error').textContent = '';
  dialog.querySelectorAll('button').forEach(button => { button.disabled = true; });
  try {
    const next = await dialogSubmit(new FormData(event.target));
    if (next) openDialog({ ...next, origin: dialogOrigin });
    else {
      dialog.close();
      shell.render({ chrome: true });
    }
  } catch (error) {
    dialog.querySelector('.form-error').textContent = error.message || 'This change could not be saved.';
  } finally {
    dialog.removeAttribute('data-busy');
    dialog.querySelectorAll('button').forEach(button => { button.disabled = false; });
  }
});

dialog.addEventListener('cancel', event => {
  if (dialog.dataset.busy) event.preventDefault();
});

// A generated file is saved from its own button so the share sheet or download has a fresh tap.
export function fileReady({ title, intro, file, saved }) {
  app.pendingFile = { file, saved };
  const shareChoice = canShareFile(file) && !homeScreenApp();
  return { title, cancel: 'Done', body: `<p>${escape(intro)}</p>
    <p class="muted file-name">${icon('file')} ${escape(file.name)}</p>
    <div class="actions"><button class="button" type="button" data-action="save-file" data-initial-focus>${icon('download')} ${homeScreenApp() ? 'Save or share file' : 'Save file'}</button>
    ${shareChoice ? `<button class="button secondary" type="button" data-action="save-file" data-share="true">${icon('share')} Share file</button>` : ''}</div>
    <p class="muted file-status" role="status"></p>` };
}

export function confirmDelete({ trigger, title, body, run, message, after }) {
  openDialog({ title, origin: trigger, confirm: 'Delete', danger: true, body: `<p>${escape(body)}</p>`,
    submit: async () => {
      await run();
      announce(message);
      after?.();
    } });
}

export async function clipboard(value, label, origin, status, fallback) {
  try {
    await navigator.clipboard.writeText(value);
    if (status) status.textContent = label;
    else announce(label);
  } catch {
    // Inside a dialog, reveal a field to copy from instead of replacing the dialog.
    if (fallback?.isConnected) {
      fallback.closest('[hidden]')?.removeAttribute('hidden');
      fallback.focus();
      fallback.select();
      if (status) status.textContent = 'Select and copy the link.';
      return;
    }
    openDialog({ title: 'Copy manually', cancel: 'Done', origin,
      body: `<p>Select and copy the text below.</p><label class="field"><span>Text to copy</span>
        <textarea data-initial-focus rows="5" readonly>${escape(value)}</textarea></label>` });
    dialog.querySelector('textarea').select();
  }
}

export async function share(origin, data) {
  if (navigator.share) {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  await clipboard(data.url, 'Link copied.', origin);
}
