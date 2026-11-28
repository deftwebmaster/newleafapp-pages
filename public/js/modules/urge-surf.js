import { escape, heading, icon } from '../core/ui.js';

// Urge surfing: notice a craving as a wave that rises, peaks and passes, without acting on it.
const minute = 60_000;
export const surfLengths = Object.freeze([10, 15, 20]);
const prompts = [
  'Notice where you feel the craving in your body. Your chest, your hands, your stomach. Just notice.',
  'Breathe slowly. Let the feeling be there without doing anything about it.',
  'Name it: “I’m having a craving.” It’s a feeling, not a command.',
  'Is the wave rising, holding steady, or starting to ease? Any answer is okay.',
  'Remember why you chose recovery. Picture tomorrow morning without regret.',
  'Cravings usually peak and pass. Stay with your breath. You’re doing it.',
  'Think of one person you could call when this is over.',
  'Notice how the feeling has changed since you started.',
];
const surf = { phase: 'ready', length: 15, start: null, end: null, deadline: 0, remaining: 15 * minute };
let ticker;
let wakeLock;

const promptAt = elapsed => prompts[Math.min(prompts.length - 1, Math.floor(elapsed / (surf.length * minute) * prompts.length))];

function scale(name, label, value) {
  return `<label class="field surf-scale"><span>${escape(label)}</span>
    <input type="range" name="${name}" min="0" max="10" step="1" value="${value}" aria-valuetext="${value} out of 10">
    <span class="surf-scale-ends" aria-hidden="true"><span>0 · None</span><output>${value}</output><span>10 · Strongest</span></span></label>`;
}

function body() {
  if (surf.phase === 'ready') {
    return `<form class="panel surf-form" data-surf-start>
      ${scale('surf-start', 'How strong is the craving right now?', surf.start ?? 5)}
      <fieldset class="segmented"><legend>How long</legend>
        ${surfLengths.map(length => `<label><input type="radio" name="surf-length" value="${length}" ${length === surf.length ? 'checked' : ''}><span>${length} min</span></label>`).join('')}
      </fieldset>
      <div class="actions"><button class="button" type="submit">${icon('wind')} Start riding it out</button></div>
    </form>`;
  }
  if (surf.phase === 'running') {
    const elapsed = surf.length * minute - surf.remaining;
    return `<section class="panel surf-running">
      <p class="surf-time" role="timer" aria-live="off">${time(surf.remaining)}</p>
      <p class="surf-prompt" aria-live="polite">${escape(promptAt(elapsed))}</p>
      <progress max="${surf.length * 60}" value="${Math.floor(elapsed / 1000)}" aria-label="Time spent riding out the craving"></progress>
      <div class="actions"><button class="button" type="button" data-surf-finish>${icon('check')} I’m through it</button>
        <a class="button secondary" href="#/moment">${icon('phone')} Reach out instead</a></div>
    </section>`;
  }
  if (surf.phase === 'rating') {
    return `<form class="panel surf-form" data-surf-end>
      <h2>You stayed with it.</h2>
      ${scale('surf-end', 'How strong is the craving now?', surf.start ?? 5)}
      <div class="actions"><button class="button" type="submit">${icon('check')} Done</button></div>
    </form>`;
  }
  const change = surf.start - surf.end;
  return `<section class="panel surf-done">
    <h2>${change > 0 ? 'The wave passed.' : 'You rode it out.'}</h2>
    <p>${change > 0 ? `Your craving went from ${surf.start} to ${surf.end}.` : `Your craving is at ${surf.end}. You didn’t act on it, and that matters.`}
      ${surf.end >= 7 ? ' It’s still strong. This is a good moment to call someone.' : ''}</p>
    <div class="actions"><a class="button" href="#/check-in">${icon('pulse')} Do a daily check-in</a>
      <a class="button secondary" href="#/moment">${icon('phone')} Reach out</a>
      <button class="button quiet" type="button" data-surf-again>Start again</button></div>
  </section>`;
}

const time = ms => {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export function urgeSurfPage() {
  return { title: 'Ride out a craving', html: `<div class="reading urge-surf">
    ${heading({ title: 'Ride out a craving', kicker: 'I Need a Moment', back: '#/moment', backLabel: 'I Need a Moment',
      intro: 'Cravings rise, peak and pass, often within 20 or 30 minutes. You don’t have to act on this one. Notice it like a wave and let it move through.' })}
    <div data-surf>${body()}</div>
    <p class="muted">If you’re in danger or might act on the craving, call your sponsor or someone you trust now.</p>
  </div>`, mount: mountUrgeSurf };
}

let requestingLock = false;
const onPage = () => Boolean(globalThis.document?.querySelector('[data-surf]'));

// Keeps the screen awake only while the timer runs on its own page. Leaving the page lets the screen sleep,
// and the timer keeps counting toward its deadline.
async function holdScreen(on) {
  if (!on || document.hidden || !onPage()) {
    const lock = wakeLock;
    wakeLock = null;
    await lock?.release().catch(() => {});
    return;
  }
  if (wakeLock || requestingLock || !navigator.wakeLock) return;
  requestingLock = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (surf.phase === 'running' && onPage() && !document.hidden) wakeLock = lock;
    else await lock.release();
  } catch {
    // The timer still works without a screen lock.
  } finally {
    requestingLock = false;
  }
}

function draw() {
  const root = document.querySelector('[data-surf]');
  if (!root) return;
  if (surf.phase === 'running') {
    const elapsed = surf.length * minute - surf.remaining;
    const timer = root.querySelector('.surf-time');
    const prompt = root.querySelector('.surf-prompt');
    if (timer && prompt) {
      timer.textContent = time(surf.remaining);
      const next = promptAt(elapsed);
      if (prompt.textContent !== next) {
        prompt.textContent = next;
        // A gentle buzz marks each new prompt on phones that support it.
        if (navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(40);
      }
      root.querySelector('progress').value = Math.floor(elapsed / 1000);
      return;
    }
  }
  root.innerHTML = body();
}

function tick() {
  if (surf.phase !== 'running') return;
  surf.remaining = Math.max(0, surf.deadline - Date.now());
  if (!surf.remaining) finish();
  else {
    draw();
    holdScreen(onPage());
  }
}

function finish() {
  clearInterval(ticker);
  surf.phase = 'rating';
  holdScreen(false);
  draw();
  document.querySelector('[data-surf] input')?.focus();
}

export function mountUrgeSurf(root) {
  const area = root.querySelector('[data-surf]');
  if (!area) return;
  // Coming back to a timer that's still running.
  if (surf.phase === 'running') holdScreen(true);
  area.addEventListener('input', event => {
    if (event.target.type !== 'range') return;
    const value = event.target.value;
    event.target.setAttribute('aria-valuetext', `${value} out of 10`);
    event.target.closest('.surf-scale').querySelector('output').textContent = value;
  });
  area.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(event.target);
    if (event.target.hasAttribute('data-surf-start')) {
      Object.assign(surf, { start: Number(data.get('surf-start')), end: null, length: Number(data.get('surf-length')) || 15 });
      surf.remaining = surf.length * minute;
      surf.deadline = Date.now() + surf.remaining;
      surf.phase = 'running';
      clearInterval(ticker);
      ticker = setInterval(tick, 500);
      holdScreen(true);
      draw();
      area.querySelector('[data-surf-finish]')?.focus();
    } else {
      surf.end = Number(data.get('surf-end'));
      surf.phase = 'done';
      draw();
      area.querySelector('h2')?.setAttribute('tabindex', '-1');
      area.querySelector('h2')?.focus();
    }
  });
  area.addEventListener('click', event => {
    if (event.target.closest('[data-surf-finish]')) finish();
    if (event.target.closest('[data-surf-again]')) {
      Object.assign(surf, { phase: 'ready', end: null });
      draw();
    }
  });
}

globalThis.document?.addEventListener('visibilitychange', () => {
  tick();
  holdScreen(surf.phase === 'running');
});

// HALT: four common states that make cravings louder.
const halt = [
  ['hungry', 'Hungry', 'Eat something simple and drink some water. Low blood sugar can make a craving feel louder.', ''],
  ['angry', 'Angry', 'Pause before you act. Breathe, write it down, or talk it through with someone you trust.', '#/moment/anger'],
  ['lonely', 'Lonely', 'Reach out. Call someone on your phone list, or find a meeting, in person or online.', '#/moment/loneliness'],
  ['tired', 'Tired', 'Rest if you can. Even 20 minutes lying down can help. Things often look different after sleep.', ''],
];

export function haltSection() {
  return `<section class="panel halt" aria-labelledby="halt-title">
    <h2 id="halt-title">Check HALT</h2>
    <p class="muted">Am I hungry, angry, lonely or tired? Choose any that fit.</p>
    <div class="halt-choices">${halt.map(([id, label]) =>
      `<label class="check-field halt-choice"><input type="checkbox" name="halt" value="${id}"> ${label}</label>`).join('')}</div>
    <ul class="plain-list halt-tips" aria-live="polite">${halt.map(([id, label, tip, href]) => `<li data-halt="${id}" hidden>
      <strong>${label}.</strong> ${escape(tip)}${href ? ` <a href="${href}">More for this moment</a>` : ''}</li>`).join('')}</ul>
  </section>`;
}

export function mountHalt(root) {
  const section = root.querySelector('.halt');
  section?.addEventListener('change', event => {
    if (event.target.name !== 'halt') return;
    section.querySelector(`[data-halt="${event.target.value}"]`).hidden = !event.target.checked;
  });
}
