import { find } from '../core/content.js';
import { validStepBookmark } from '../core/storage.js';
import { badge, card, escape, external, favoriteButton, heading, icon, list, paragraphs, readingSection, shareButton, stepBookmarkButton } from '../core/ui.js';
import { prayerLinks, readingLink } from './recovery.js';
import { inventoryRoute, stepFourInventory } from './step-four.js';
import { amendsCard, amendsPage } from './amends.js';
import { sponsorCheckin, sponsorConversationCards } from './sponsor-checkin.js';

const itemSets = { steps: 'steps', readings: 'readings', worksheets: 'worksheets', printables: 'worksheets' };
const symbols = { steps: 'leaf', worksheets: 'file', printables: 'print', readings: 'book' };

function groupItems(content, groupId) {
  const collection = itemSets[groupId];
  return collection ? content[collection] : content.resources.filter(item => item.category === groupId);
}

export function toolkitItem(content, id) {
  for (const [group, key] of Object.entries(itemSets)) {
    const item = find(content[key], id);
    if (item) return { ...item, group, route: `toolkit/${group}/${item.id}` };
  }
  const item = find(content.resources, id);
  return item && { ...item, group: item.category, route: `toolkit/${item.category}/${item.id}` };
}

export const toolkitTitle = item => item.number ? `Step ${item.number} · ${item.title}` : item.title;

export function stepBookmarkTitle(content, path) {
  if (!validStepBookmark(path)) return '';
  const [, group, id, , worksheet] = path.split('/');
  if (worksheet && !find(content.steps, 'step-4')?.worksheets.includes(worksheet)) return '';
  const item = find(content[group === 'steps' && !worksheet ? 'steps' : 'worksheets'], worksheet ?? id);
  return item ? toolkitTitle(item) : '';
}

function resourceLinks(ids, content) {
  return `<div class="card-grid">${ids.map(id => toolkitItem(content, id)).filter(Boolean).map(item =>
    card({ href: `#/${item.route}`, title: toolkitTitle(item), symbol: symbols[item.group] ?? 'toolkit' })).join('')}</div>`;
}

function toolkitRows(links) {
  return `<ul class="plain-list toolkit-link-list">${links.map(link => `<li>${link}</li>`).join('')}</ul>`;
}

// A name chosen from the Step Four suggestions, used once to prefill a new amends entry.
let amendDraftName = '';
export function prefillAmendName(name) { amendDraftName = name; }

export function toolkit({ content, parts, registry, state }) {
  if (parts[0] === 'steps' && parts[1] === 'step-4' && parts[2] === 'inventory') {
    return stepFourInventory({ content, parts: parts.slice(3), state });
  }
  if (parts[0] === 'steps' && parts[1] === 'step-8' && parts[2] === 'amends') {
    // A suggested name prefills the next new entry only.
    if (!parts[3]) amendDraftName = '';
    return amendsPage({ content, parts: parts.slice(3), state, name: amendDraftName });
  }
  const inventory = card({ href: inventoryRoute, title: 'Guided Step Four inventory',
    description: 'Work through the worksheets privately and come back to saved entries.', symbol: 'pen', tone: 'sage' });
  if (!parts.length) {
    const spark = registry.find(feature => feature.id === 'meeting-spark');
    const steps = find(content.toolkitGroups, 'steps');
    const bookmark = state.preferences.stepBookmark;
    const bookmarkTitle = stepBookmarkTitle(content, bookmark);
    const workGroups = ['readings', 'worksheets', 'printables'];
    const groups = content.toolkitGroups.filter(group => group.id !== 'steps').map(group => {
      const items = groupItems(content, group.id);
      const directResource = !itemSets[group.id] && items.length === 1 ? items[0] : null;
      const path = directResource ? `${group.id}/${directResource.id}` : group.id;
      return { id: group.id, link: card({
        title: directResource?.title ?? group.title,
        description: directResource?.intro ?? group.description,
        href: `#/toolkit/${path}`, symbol: group.icon, tone: group.tone,
      }) };
    });
    return { title: 'Sponsor Toolkit', html: `
      ${heading({ title: 'Sponsor Toolkit', intro: 'Reading, questions and practical exercises for working the Steps together.' })}
      ${steps ? `<section class="toolkit-feature" aria-labelledby="toolkit-steps-title">
        ${badge(steps.icon, steps.tone)}
        <div>
          <h2 id="toolkit-steps-title">${escape(steps.title)}</h2>
          <p>${escape(bookmarkTitle || steps.description)}</p>
          <div class="actions">
            ${bookmarkTitle ? `<a class="button" href="#/${escape(bookmark)}">Resume step work ${icon('arrow')}</a>` : ''}
            <a class="button${bookmarkTitle ? ' secondary' : ''}" href="#/toolkit/steps">Browse all steps</a>
          </div>
        </div>
      </section>` : ''}
      <div class="toolkit-groups">
        <section aria-labelledby="toolkit-work-title">
          <h2 id="toolkit-work-title">Step work resources</h2>
          ${toolkitRows([inventory, ...groups.filter(group => workGroups.includes(group.id)).map(group => group.link)])}
        </section>
        <section aria-labelledby="toolkit-sponsor-title">
          <h2 id="toolkit-sponsor-title">Sponsorship and meetings</h2>
          ${toolkitRows([...groups.filter(group => !workGroups.includes(group.id)).map(group => group.link),
            spark && content.meetingSpark ? card({ href: `#/${spark.id}`, title: spark.name, symbol: spark.icon,
              tone: 'amber', description: 'Pick a meeting topic and time shares.' }) : '',
            card({ href: '#/sponsees', title: 'Your sponsees', symbol: 'people', tone: 'clay',
              description: 'Sponsor mode: track step work, milestones and check-ins privately.' })].filter(Boolean))}
        </section>
      </div>` };
  }

  const [groupId, id, action] = parts;
  const group = find(content.toolkitGroups, groupId);
  if (!group || parts.length > 3) return null;
  const items = groupItems(content, groupId);

  if (!id) {
    return { title: group.title, html: `
      ${heading({ title: group.title, intro: group.description, back: '#/toolkit', backLabel: 'Sponsor Toolkit' })}
      ${groupId === 'steps' ? `<p class="source-note">${external(content.references.steps, 'Read A.A.’s published Twelve Steps')}</p>` : ''}
      <div class="card-grid">${items.map(item => card({ href: `#/toolkit/${groupId}/${item.id}`,
        title: toolkitTitle(item), description: item.principle ?? item.reference ?? item.intro,
        symbol: group.icon, tone: group.tone })).join('')}</div>` };
  }

  const item = find(items, id);
  if (!item) return null;
  const guide = `#/toolkit/${groupId}/${item.id}`;
  if (action) return action === 'check-in' && item.conversation ? sponsorCheckin(item.conversation, guide) : null;

  const title = toolkitTitle(item);
  const favoriteGroup = groupId === 'printables' ? 'worksheets' : groupId;
  const controls = `<div class="actions reading-actions">${favoriteButton(state, `toolkit/${favoriteGroup}/${item.id}`)}
    ${shareButton(groupId === 'readings' ? 'Share assignment' : 'Share link')}
    ${item.number || item.fields ? stepBookmarkButton(state, `toolkit/${groupId}/${item.id}`) : ''}
    ${item.fields ? `<button class="button" data-action="print">${icon('print')} Print worksheet</button>` : ''}</div>`;
  let body;
  if (item.number) {
    body = `${readingSection('Purpose and principles', paragraphs([item.principle + '. Discuss this suggested approach and pace with your sponsor.']))}
      ${item.number === 4 ? inventory : ''}
      ${item.number === 8 || item.number === 9 ? amendsCard() : ''}
      ${readingSection('Reading assignment', readingLink(item.reading, content))}
      ${readingSection('Discussion questions', list(item.questions))}
      ${readingSection(item.number === 4 ? 'Try a sample inventory' : 'Practice the principle',
        paragraphs(item.exercises) + (item.number === 3 ? inventory : ''))}
      ${item.sponsorTips?.length ? readingSection('For sponsors', list(item.sponsorTips)) : ''}
      ${item.worksheets.length ? readingSection('Worksheets', resourceLinks(item.worksheets, content)) : ''}
      ${readingSection('Related prayers', prayerLinks(item.prayers, content))}
      ${readingSection('Related resources', resourceLinks(item.related, content))}`;
  } else if (item.fields) {
    body = `<p class="source-note">Print or save a blank copy. Keep any answers somewhere private.</p>
      ${item.fields.map(([prompt, hint]) => readingSection(prompt,
        `<p>${escape(hint)}</p><div class="worksheet-lines" aria-hidden="true"></div>`)).join('')}
      <a class="back no-print" href="#/toolkit/steps/step-${item.step}">${icon('back')} Step ${item.step} guide</a>`;
  } else if (item.instructions) {
    body = `${readingSection('What to read', `<p><strong>${escape(item.source)}</strong><br>${escape(item.reference)}</p>
      ${external(item.url, 'Open the source')}`)}
      ${readingSection('How to approach it', paragraphs([item.instructions]))}
      ${readingSection('Reflection questions', list(item.questions))}
      ${readingSection('Related resources', resourceLinks(item.related, content))}`;
  } else {
    body = item.conversation ? `<p class="reading-actions"><a class="button" href="${escape(guide)}/check-in">${icon('people')} Start a three-card check-in</a></p>` : '';
    body += item.sections.map(section => readingSection(section.title, section.items ? list(section.items) : paragraphs(section.text))).join('');
    if (item.conversation) body += sponsorConversationCards(item.conversation);
    if (item.source) body += readingSection('Further reading', external(item.source.url, item.source.title));
    body += readingSection('Related resources', resourceLinks(item.related, content));
  }

  const back = !itemSets[groupId] && items.length === 1 ? { back: '#/toolkit', backLabel: 'Sponsor Toolkit' } :
    { back: `#/toolkit/${groupId}`, backLabel: group.title };
  return { title, shareTitle: title, html: `<article class="reading ${item.fields ? 'worksheet' : ''}">
    ${heading({ title, intro: item.intro, kicker: item.step ? `Step ${item.step}` : '',
      ...back })}${controls}${body}</article>` };
}
