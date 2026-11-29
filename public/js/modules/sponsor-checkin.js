import { escape, heading, icon, readingSection } from '../core/ui.js';

// Keep the current card across background renders. Entering the route starts fresh.
let session = { card: 0, topic: 0 };

export function sponsorConversationCards({ topics, closing }) {
  return readingSection('Conversation cards', `<p>Pick a question to talk through together.</p>
    <div class="sponsor-card-list">${[...topics, closing].map(({ title, question, followUp }) => `
      <details>
        <summary>${escape(title)}</summary>
        <p>${escape(question)}</p>
        <p class="muted">${escape(followUp)}</p>
      </details>`).join('')}</div>`);
}

export function sponsorCheckin({ opening, topics, closing }, guide) {
  const title = 'Three-card sponsor check-in';
  return {
    title,
    html: `<article class="reading">
      ${heading({ title, intro: 'Take turns and pass on any question.', back: guide, backLabel: 'Sponsor check-in guide' })}
      <section class="panel sponsor-checkin" aria-labelledby="sponsor-checkin-card">
        <p class="eyebrow" id="sponsor-checkin-progress"></p>
        <h2 id="sponsor-checkin-card" aria-describedby="sponsor-checkin-progress" tabindex="-1"></h2>
        <label class="field" hidden>Conversation topic
          <select name="sponsor-topic">
            ${topics.map((topic, index) => `<option value="${index}">${escape(topic.title)}</option>`).join('')}
          </select>
        </label>
        <div class="sponsor-card-prompt" aria-live="polite">
          <p data-sponsor-question></p>
          <p class="muted" data-sponsor-follow-up></p>
        </div>
        <div class="actions">
          <button type="button" class="button secondary" data-sponsor-previous hidden>${icon('back')} Previous card</button>
          <button type="button" class="button" data-sponsor-next>Next card ${icon('arrow')}</button>
          <a class="button" href="${escape(guide)}" data-sponsor-finish hidden>${icon('check')} Finish check-in</a>
        </div>
      </section>
    </article>`,
    mount(root, _copy, _storage, { navigate }) {
      if (navigate) session = { card: 0, topic: 0 };
      const panel = root.querySelector('.sponsor-checkin');
      const progress = panel.querySelector('#sponsor-checkin-progress');
      const heading = panel.querySelector('#sponsor-checkin-card');
      const topic = panel.querySelector('select');
      const question = panel.querySelector('[data-sponsor-question]');
      const followUp = panel.querySelector('[data-sponsor-follow-up]');
      const previous = panel.querySelector('[data-sponsor-previous]');
      const next = panel.querySelector('[data-sponsor-next]');
      const finish = panel.querySelector('[data-sponsor-finish]');
      const display = () => {
        const card = [opening, topics[session.topic], closing][session.card];
        progress.textContent = `Card ${session.card + 1} of 3`;
        heading.textContent = session.card === 1 ? 'Explore one topic' : card.title;
        topic.closest('label').hidden = session.card !== 1;
        question.textContent = card.question;
        followUp.textContent = card.followUp;
        previous.hidden = session.card === 0;
        next.hidden = session.card === 2;
        finish.hidden = session.card !== 2;
      };
      topic.value = String(session.topic);
      topic.addEventListener('change', () => {
        session.topic = Number(topic.value);
        display();
      });
      const move = direction => {
        session.card += direction;
        display();
        heading.focus();
      };
      previous.addEventListener('click', () => move(-1));
      next.addEventListener('click', () => move(1));
      display();
    },
  };
}
