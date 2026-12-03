// The reminder notifications section in Settings.
import { config } from '../config.js';
import { pushKinds } from '../core/push.js';
import { escape, icon, readingSection } from '../core/ui.js';

function choices(saved) {
  return Object.entries(pushKinds).map(([kind, item]) => {
    const current = saved?.reminders.find(reminder => reminder.kind === kind);
    const on = saved ? Boolean(current) : !item.off;
    return `<div class="reminder-choice">
      <label class="check-field"><input type="checkbox" name="push-kind" value="${kind}" ${on ? 'checked' : ''}> ${escape(item.label)}</label>
      <label class="field"><span class="sr-only">${escape(item.label)} time</span><input type="time" name="push-${kind}-time" value="${escape(current?.time ?? item.time)}" required></label>
    </div>`;
  }).join('');
}

export function notificationSection(state, push) {
  const saved = state.pushReminders;
  const support = push?.support ?? 'unsupported';
  const privacy = `<p class="muted">To remind you while ${escape(config.name)} is closed, this browser’s push address, your time zone and the times you choose are kept on ${escape(config.name)}’s notification service. Notifications show only the reminder text, never anything you’ve written. <a href="#/privacy">Privacy</a></p>`;
  let body;
  if (support === 'install') {
    body = `<p>On iPhone and iPad, notifications work in the Home Screen app. In Safari, tap Share, then Add to Home Screen. Open ${escape(config.name)} from your Home Screen and come back here.</p>`;
  } else if (support !== 'ready') {
    body = '<p>This browser can’t show notifications from Newleaf. You can add reminders to your calendar instead.</p>';
  } else if (push.permission === 'denied') {
    body = `<p>Notifications are blocked for ${escape(config.name)}. Allow them in your device or browser settings, then reload.</p>`;
  } else {
    const on = push.subscribed && saved;
    body = `<p>${on ? `${icon('check')} Notifications are on.` : push.lost ? 'Notifications stopped on this device. Turn them on again to keep getting reminders.' :
      'Get a gentle reminder at the times you choose, even when the app is closed.'}</p>
      <form id="push-form" class="push-form">
        <fieldset class="reminder-choices"><legend>Remind me about</legend>${choices(saved)}</fieldset>
        <p class="form-error" role="alert"></p>
        <div class="actions"><button class="button${on ? ' secondary' : ''}" type="submit">${icon('clock')} ${on ? 'Save reminder times' : 'Turn on notifications'}</button>
          ${on ? `<button class="button secondary" type="button" data-action="push-test">Send a test</button>
            <button class="button quiet" type="button" data-action="push-off">Turn off</button>` : ''}</div>
      </form>`;
  }
  return readingSection('Reminder notifications', `${body}${support === 'ready' && push.permission !== 'denied' ? privacy : ''}`, 3);
}

export function readPushForm(form) {
  const data = new FormData(form);
  return data.getAll('push-kind').filter(kind => Object.hasOwn(pushKinds, kind))
    .map(kind => ({ kind, time: String(data.get(`push-${kind}-time`)) }));
}
