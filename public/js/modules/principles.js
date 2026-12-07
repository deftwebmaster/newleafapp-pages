import { find } from '../core/content.js';
import { dailyIndex, parseDate, today } from '../core/dates.js';
import { card, escape, favoriteButton, heading, icon, paragraphs, readingSection, shareButton } from '../core/ui.js';
import { mountPrincipleCard, principleCardSection } from './milestone-card.js';

const dayNumber = date => {
  const { year, month, day } = parseDate(date);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
};

// A different principle each calendar day. The rotation reaches every principle before repeating.
export function principleFor(content, date = today()) {
  const items = content.principles ?? [];
  return items.length ? items[dailyIndex(dayNumber(date), items.length)] : null;
}

export function principleTodaySection(content) {
  const principle = principleFor(content);
  if (!principle) return '';
  return `<section class="today-highlight principle-today" aria-labelledby="daily-principle-title">
    <p class="eyebrow">${icon('leaf')} Principle for today</p>
    <h2 id="daily-principle-title">${escape(principle.title)}</h2>
    <p class="principle-summary">${escape(principle.summary)}</p>
    <p class="principle-practice"><strong>Try this:</strong> ${escape(principle.practice)}</p>
    <a class="button secondary" href="#/principles/${escape(principle.id)}">Reflect on ${escape(principle.title.toLowerCase())} ${icon('arrow')}</a>
  </section>`;
}

export function principles({ parts, content, state }) {
  const items = content.principles ?? [];
  if (!items.length || parts.length > 1) return null;
  if (!parts.length) {
    const current = principleFor(content);
    return { title: 'Spiritual principles', html: `
      ${heading({ title: 'Spiritual principles', back: '#/today', backLabel: 'Today',
        intro: 'The values recovery asks us to practice, one day at a time. Today shows a different principle each day.' })}
      ${current ? `<div class="card-grid principle-current">${card({ href: `#/principles/${current.id}`, title: current.title, label: 'Today’s principle',
        description: current.summary, symbol: 'sunrise', tone: 'amber' })}</div>` : ''}
      <div class="card-grid">${items.map(item => card({ href: `#/principles/${item.id}`, title: item.title,
        description: item.summary, symbol: 'leaf', tone: item.step ? 'sage' : 'lavender' })).join('')}</div>` };
  }
  const item = find(items, parts[0]);
  if (!item) return null;
  const step = item.step ? content.steps.find(entry => entry.number === item.step) : null;
  const isToday = principleFor(content)?.id === item.id;
  return { title: item.title, shareTitle: `${item.title} · A spiritual principle`, mount: root => mountPrincipleCard(root, item),
    html: `<article class="reading principle">
    ${heading({ title: item.title, intro: item.summary, kicker: isToday ? 'Principle for today' : 'Spiritual principle',
      back: '#/principles', backLabel: 'Principles' })}
    <div class="actions reading-actions">${favoriteButton(state, `principles/${item.id}`)}${shareButton()}</div>
    ${readingSection('Reflection', paragraphs(item.reflection))}
    ${readingSection('Practice it today', `<p>${escape(item.practice)}</p>`)}
    ${readingSection('A question for your journal', `<p>${escape(item.question)}</p>
      <a class="button secondary" href="#/journal">${icon('pen')} Open your journal</a>`)}
    ${step ? card({ href: `#/toolkit/steps/${step.id}`, title: `Step ${step.number}: ${step.title}`, label: 'Related step',
      description: step.principle, symbol: 'toolkit', tone: 'clay' }) : ''}
    ${principleCardSection(item)}
    </article>` };
}
