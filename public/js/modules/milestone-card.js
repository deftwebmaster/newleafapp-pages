import { config } from '../config.js';
import { saveFile } from '../core/files.js';
import { escape, icon } from '../core/ui.js';

// The card shows the milestone only, never the date.
const width = 1080;
const leaf = 'M0 0C5-7.5 15-9 23-3.5C17 4 7 5 0 0Z';
const imageCache = new Map();

// Shapes for feeds, stories and profile posts. Positions are in card pixels.
export const cardFormats = Object.freeze({
  portrait: { label: 'Post (4:5)', height: 1350, brand: 88, center: 600, radius: 300, unit: 772, message: 1030, host: 1262 },
  story: { label: 'Story (9:16)', height: 1920, brand: 250, center: 900, radius: 360, unit: 1105, message: 1450, host: 1640 },
  square: { label: 'Square (1:1)', height: 1080, brand: 72, center: 480, radius: 255, unit: 632, message: 850, host: 1010 },
});

export const cardMessages = Object.freeze({
  tagline: { label: 'Just for today. Keep growing.', lines: ['Just for today.', 'Keep growing.'] },
  'one-day': { label: 'One day at a time.', lines: ['One day', 'at a time.'] },
  'coming-back': { label: 'Keep coming back.', lines: ['Keep coming back.'] },
  grateful: { label: 'Grateful to be here.', lines: ['Grateful', 'to be here.'] },
  progress: { label: 'Progress, not perfection.', lines: ['Progress,', 'not perfection.'] },
  none: { label: 'No message', lines: [] },
  custom: { label: 'Write your own…', lines: [] },
});
export const maxCustomMessage = 48;

function loadImage(src) {
  if (!imageCache.has(src)) {
    const loading = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = src;
    });
    // Let a later attempt retry instead of reusing a failed load.
    loading.catch(() => imageCache.delete(src));
    imageCache.set(src, loading);
  }
  return imageCache.get(src);
}

function cover(ctx, image, height, focusX = .42) {
  const scale = Math.max(width / image.width, height / image.height);
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  ctx.drawImage(image, (width - drawWidth) * focusX, (height - drawHeight) * .5, drawWidth, drawHeight);
}

function vertical(ctx, height, stops) {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  stops.forEach(([at, color]) => gradient.addColorStop(at, color));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function radial(ctx, x, y, inner, outer, from, to) {
  const glow = ctx.createRadialGradient(x, y, inner, x, y, outer);
  glow.addColorStop(0, from);
  glow.addColorStop(1, to);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, ctx.canvas.height);
}

// A fixed pseudo-random sequence, so the same card always draws the same stars.
function seeded(seed) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return value / 2147483647;
  };
}

// Designs: background, wreath colors and text colors.
export const cardStyles = Object.freeze({
  sunrise: {
    label: 'Sunrise', images: ['./assets/images/daybreak.jpg'],
    async paint(ctx, height, layout, [background]) {
      cover(ctx, background, height);
      vertical(ctx, height, [[0, '#0f2a1ecc'], [.35, '#0f2a1e8c'], [.7, '#0f2a1ed9'], [1, '#0b2016f7']]);
      radial(ctx, 540, layout.center, 40, layout.radius * 1.4, '#0c22179e', '#0c221700');
    },
    leaves: ['#b9dc98e6', '#8fc27ecc'], number: '#fffdf0', unit: '#f4d891', message: '#d9e9b8', brand: '#fffdf0', host: '#fffdf0cc',
  },
  meadow: {
    label: 'Meadow', images: [],
    paint(ctx, height, layout) {
      vertical(ctx, height, [[0, '#fbfaf2'], [.6, '#f1f3e3'], [1, '#e3ecd4']]);
      radial(ctx, 540, layout.center, 20, layout.radius * 1.6, '#fff6d6', '#fff6d600');
      // Soft hills along the bottom.
      for (const [offset, color] of [[.86, '#d5e4c4'], [.92, '#c3d8b0']]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, height * offset);
        ctx.bezierCurveTo(width * .3, height * (offset - .05), width * .65, height * (offset + .04), width, height * (offset - .03));
        ctx.lineTo(width, height);
        ctx.lineTo(0, height);
        ctx.fill();
      }
    },
    leaves: ['#5f9a5ee6', '#3f7a4bd9'], number: '#1f3a2a', unit: '#8a5a1c', message: '#2f5a3d', brand: '#1f3a2a', host: '#1f3a2acc',
  },
  night: {
    label: 'Night sky', images: [],
    paint(ctx, height, layout) {
      vertical(ctx, height, [[0, '#0b1a2b'], [.55, '#13273a'], [1, '#1b3328']]);
      const random = seeded(42);
      for (let index = 0; index < 140; index++) {
        const x = random() * width;
        const y = random() * height * .8;
        const size = random() * 2.2 + .4;
        ctx.fillStyle = `rgba(255, 248, 220, ${.25 + random() * .6})`;
        ctx.beginPath();
        ctx.arc(x, y, size, 0, Math.PI * 2);
        ctx.fill();
      }
      // Crescent moon.
      const moonX = 850;
      const moonY = Math.max(layout.brand + 60, layout.center - layout.radius - 40);
      ctx.fillStyle = '#f6e7b5';
      ctx.beginPath();
      ctx.arc(moonX, moonY, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0e1e30';
      ctx.beginPath();
      ctx.arc(moonX + 20, moonY - 12, 42, 0, Math.PI * 2);
      ctx.fill();
      radial(ctx, 540, layout.center, 30, layout.radius * 1.5, '#f4d89122', '#f4d89100');
    },
    leaves: ['#d9c88ad9', '#a9b98acc'], number: '#fdf6dd', unit: '#f4d891', message: '#cfdcc0', brand: '#fdf6dd', host: '#fdf6ddb3',
  },
  bloom: {
    label: 'Bloom', images: [],
    paint(ctx, height, layout) {
      vertical(ctx, height, [[0, '#f7e3d6'], [.5, '#f3d3c0'], [1, '#e9bca5']]);
      radial(ctx, 540, layout.center, 10, layout.radius * 1.5, '#fff3e6', '#fff3e600');
      // Petal rings behind the wreath.
      ctx.save();
      ctx.translate(540, layout.center);
      for (let index = 0; index < 12; index++) {
        ctx.rotate(Math.PI / 6);
        ctx.fillStyle = index % 2 ? '#f9e4d4aa' : '#fbeee2aa';
        ctx.beginPath();
        ctx.ellipse(0, -layout.radius * .98, layout.radius * .2, layout.radius * .42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
    leaves: ['#7fa56ee6', '#5c8a5ad9'], number: '#5a2b1d', unit: '#7a4a1e', message: '#6a3a28', brand: '#5a2b1d', host: '#5a2b1dcc',
  },
});

function split(label) {
  const match = /^([\d,]+)\s+(.+)$/.exec(label);
  return match ? [match[1], match[2]] : [label, ''];
}

function drawLaurel(ctx, cx, cy, radius, colors) {
  const shape = new Path2D(leaf);
  const size = radius / 300;
  for (const side of [-1, 1]) {
    for (let index = 0; index < 10; index++) {
      // Bottom to top along each side of the wreath.
      const angle = (side < 0 ? 122 + index * 15 : 58 - index * 15) * Math.PI / 180;
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      const tangent = side < 0 ? Math.atan2(Math.cos(angle), -Math.sin(angle)) : Math.atan2(-Math.cos(angle), Math.sin(angle));
      for (const tilt of [-.55, .55]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tangent + tilt * side);
        const scale = (3.5 - index * .15) * size;
        ctx.scale(scale, scale);
        ctx.fillStyle = tilt < 0 ? colors[0] : colors[1];
        ctx.fill(shape);
        ctx.restore();
      }
    }
  }
}

// Wraps custom text onto at most two lines.
export function messageLines(message, custom = '') {
  if (message !== 'custom') return cardMessages[message]?.lines ?? cardMessages.tagline.lines;
  const text = String(custom).replace(/\s+/g, ' ').trim().slice(0, maxCustomMessage);
  if (!text) return [];
  if (text.length <= 22) return [text];
  const words = text.split(' ');
  let first = '';
  while (words.length && `${first} ${words[0]}`.trim().length <= Math.ceil(text.length / 2) + 4) first = `${first} ${words.shift()}`.trim();
  return first && words.length ? [first, words.join(' ')] : [text];
}

const inset = 88;

function drawBrand(ctx, layout, theme, mark) {
  const markSize = 104;
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(inset, layout.brand, markSize, markSize, 24);
  else ctx.rect(inset, layout.brand, markSize, markSize);
  ctx.clip();
  ctx.drawImage(mark, inset, layout.brand, markSize, markSize);
  ctx.restore();
  ctx.fillStyle = theme.brand;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'start';
  ctx.font = '500 70px Fraunces, Georgia, serif';
  ctx.fillText(config.name, inset + markSize + 26, layout.brand + markSize / 2);
}

function drawHost(ctx, layout, theme) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '600 34px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = theme.host;
  ctx.fillText(new URL(config.deployment).host, 540, layout.host);
  ctx.textAlign = 'start';
}

// Breaks text into lines that fit the card at the current font.
function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// A spiritual principle as a shareable image: the title, its one-line summary and a sprig of leaves.
export async function drawPrincipleCard(canvas, principle, { style = 'sunrise', format = 'portrait' } = {}) {
  const theme = cardStyles[style] ?? cardStyles.sunrise;
  const layout = cardFormats[format] ?? cardFormats.portrait;
  const height = layout.height;
  const [images, mark] = await Promise.all([Promise.all(theme.images.map(loadImage)), loadImage(config.brandMark),
    document.fonts?.load('300 160px Fraunces'), document.fonts?.load('italic 400 60px Fraunces'), document.fonts?.load('500 70px Fraunces')]);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  await theme.paint(ctx, height, layout, images);
  drawBrand(ctx, layout, theme, mark);

  // Measure the title and summary first, so the whole block can sit centred between the brand row and the address.
  const maxWidth = width - 2 * inset;
  // Story cards are tall, so their text runs a little larger.
  const grow = format === 'story' ? 1.2 : 1;
  let titleSize = Math.round((principle.title.length > 12 ? 128 : 160) * grow);
  ctx.font = `300 ${titleSize}px Fraunces, Georgia, serif`;
  while (ctx.measureText(principle.title).width > maxWidth && titleSize > 80) {
    titleSize -= 8;
    ctx.font = `300 ${titleSize}px Fraunces, Georgia, serif`;
  }
  ctx.font = `italic 400 ${Math.round(64 * grow)}px Fraunces, Georgia, serif`;
  const summary = wrap(ctx, principle.summary, maxWidth - 40).slice(0, 3);
  const sprig = 120;
  const block = sprig + 70 + titleSize * 1.1 + 40 + summary.length * 82 * grow;
  const top = layout.brand + 104 + (layout.host - 60 - layout.brand - 104 - block) / 2;

  // A small sprig above the title, drawn from the same leaf as the milestone wreath.
  const shape = new Path2D(leaf);
  const sprigY = top + sprig * .72;
  for (const [side, tilt, color] of [[-1, -.5, theme.leaves[0]], [1, .5, theme.leaves[1]], [-1, -.2, theme.leaves[1]], [1, .2, theme.leaves[0]]]) {
    ctx.save();
    ctx.translate(540, sprigY + (Math.abs(tilt) < .3 ? 34 : 0));
    ctx.rotate(-Math.PI / 2 + side * (.55 + tilt));
    ctx.scale(3.6, 3.6);
    ctx.fillStyle = color;
    ctx.fill(shape);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const eyebrowY = top + sprig + 70;
  ctx.font = '650 36px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = theme.unit;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
  ctx.fillText('SPIRITUAL PRINCIPLE', 540, eyebrowY);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  const titleY = eyebrowY + titleSize * 1.1;
  ctx.font = `300 ${titleSize}px Fraunces, Georgia, serif`;
  ctx.fillStyle = theme.number;
  ctx.fillText(principle.title, 540, titleY);

  ctx.font = `italic 400 ${Math.round(64 * grow)}px Fraunces, Georgia, serif`;
  ctx.fillStyle = theme.message;
  summary.forEach((line, index) => ctx.fillText(line, 540, titleY + 40 + (index + 1) * 82 * grow));
  drawHost(ctx, layout, theme);
}

export async function drawMilestoneCard(canvas, label, { style = 'sunrise', format = 'portrait', message = 'tagline', custom = '' } = {}) {
  const theme = cardStyles[style] ?? cardStyles.sunrise;
  const layout = cardFormats[format] ?? cardFormats.portrait;
  const height = layout.height;
  const [images, mark] = await Promise.all([Promise.all(theme.images.map(loadImage)), loadImage(config.brandMark),
    document.fonts?.load('300 200px Fraunces'), document.fonts?.load('italic 400 60px Fraunces'), document.fonts?.load('500 70px Fraunces')]);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  await theme.paint(ctx, height, layout, images);

  drawBrand(ctx, layout, theme, mark);

  // Wreath and milestone.
  const scale = layout.radius / 300;
  drawLaurel(ctx, 540, layout.center, layout.radius, theme.leaves);
  const [number, unit] = split(label);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.number;
  ctx.font = `300 ${Math.round((number.length > 4 ? 190 : number.length > 2 ? 230 : 300) * scale)}px Fraunces, Georgia, serif`;
  ctx.fillText(number, 540, layout.center + 90 * scale);
  ctx.font = `650 ${Math.round(38 * Math.min(1, scale))}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = theme.unit;
  ctx.fillText(unit ? `${unit} of recovery`.toUpperCase() : 'IN RECOVERY', 540, layout.unit);

  const lines = messageLines(message, custom);
  ctx.font = `italic 400 ${lines.some(line => line.length > 18) ? 56 : 64}px Fraunces, Georgia, serif`;
  ctx.fillStyle = theme.message;
  lines.forEach((line, index) => ctx.fillText(line, 540, layout.message + index * 78, width - 2 * inset));
  drawHost(ctx, layout, theme);
}

const options = (entries, selected) => Object.entries(entries).map(([id, item]) =>
  `<option value="${id}" ${id === selected ? 'selected' : ''}>${escape(item.label)}</option>`).join('');

export function milestoneCardSection(stats) {
  const reached = stats?.marks.filter(mark => mark.day <= stats.days) ?? [];
  if (!reached.length) return '';
  const chosen = stats.reachedToday ?? reached.at(-1);
  // Today's count, unless it's already one of the milestones.
  const count = stats.reachedToday ? '' : `${stats.days.toLocaleString()} ${stats.days === 1 ? 'day' : 'days'}`;
  return `<section class="panel milestone-card" aria-labelledby="milestone-card-title">
    <h2 id="milestone-card-title">${icon('image')} Celebrate a milestone</h2>
    <p>Make an image to share with your sponsor, home group, or anyone cheering you on. It shows the milestone only, never your date.</p>
    <div class="preferences-grid milestone-options">
      <label class="field"><span>Milestone</span><select name="milestone-card">
        ${reached.map(mark => `<option value="${escape(mark.label)}" ${mark === chosen ? 'selected' : ''}>${escape(mark.label)}</option>`).join('')}
        ${count ? `<option value="${escape(count)}">${escape(count)} (today’s count)</option>` : ''}
      </select></label>
      <label class="field"><span>Design</span><select name="card-style">${options(cardStyles, 'sunrise')}</select></label>
      <label class="field"><span>Shape</span><select name="card-format">${options(cardFormats, 'portrait')}</select></label>
      <label class="field"><span>Message</span><select name="card-message">${options(cardMessages, 'tagline')}</select></label>
    </div>
    <label class="field card-custom" hidden><span>Your message</span><input name="card-custom" maxlength="${maxCustomMessage}" autocomplete="off" placeholder="A few words for the card"></label>
    <div class="milestone-preview"><canvas role="img" aria-label="${escape(chosen.label)} milestone card"></canvas></div>
    <div class="actions"><button class="button" type="button" data-card-share>${icon('share')} Share image</button>
      <button class="button secondary" type="button" data-card-save>${icon('download')} Save image</button></div>
    <p class="muted milestone-status" role="status"></p>
  </section>`;
}

function blob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(file => file ? resolve(file) : reject(new Error('The image could not be created.')), 'image/png'));
}

// Shares or saves the drawn canvas as a PNG and reports the result in the status line.
async function exportCanvas({ canvas, ready, redraw, name, title, share, status }) {
  await ready().catch(() => {
    // Draw again in case an image failed to load the first time.
    redraw();
    return ready();
  });
  const file = new File([await blob(canvas)], name, { type: 'image/png' });
  if (share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      status.textContent = 'Shared.';
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
    }
    return;
  }
  const result = await saveFile(file, { title });
  if (result === 'cancelled') return;
  status.textContent = result === 'shared' ? 'Image ready to save or share.' :
    share ? 'Sharing images isn’t supported here, so the image was saved instead.' : 'Image saved.';
}

export function mountMilestoneCard(root) {
  const section = root.querySelector('.milestone-card');
  if (!section) return;
  const canvas = section.querySelector('canvas');
  const field = name => section.querySelector(`[name="${name}"]`);
  const select = field('milestone-card');
  const customField = section.querySelector('.card-custom');
  const status = section.querySelector('.milestone-status');
  const choices = () => ({ style: field('card-style').value, format: field('card-format').value,
    message: field('card-message').value, custom: field('card-custom').value });
  let ready;
  let pendingDraw;
  const draw = () => {
    const { style, format, message } = choices();
    customField.hidden = message !== 'custom';
    canvas.dataset.format = format;
    canvas.setAttribute('aria-label', `${select.value} milestone card, ${cardStyles[style]?.label ?? ''} design`);
    const attempt = drawMilestoneCard(canvas, select.value, choices());
    attempt.then(() => {
      if (ready === attempt && status.dataset.error) {
        status.textContent = '';
        delete status.dataset.error;
      }
    }, () => {
      if (ready !== attempt) return;
      status.textContent = 'The preview could not be drawn. Try another design or reload the page.';
      status.dataset.error = '';
    });
    ready = attempt;
  };
  draw();
  section.addEventListener('change', event => { if (event.target.matches('select')) draw(); });
  // Redraw shortly after typing stops.
  field('card-custom').addEventListener('input', () => {
    clearTimeout(pendingDraw);
    pendingDraw = setTimeout(draw, 250);
  });
  section.addEventListener('click', async event => {
    const share = event.target.closest('[data-card-share]');
    const download = event.target.closest('[data-card-save]');
    if (!share && !download) return;
    try {
      clearTimeout(pendingDraw);
      draw();
      const { style, format } = choices();
      await exportCanvas({ canvas, ready: () => ready, redraw: draw, share, status,
        name: `newleaf-${select.value.replace(/[\s,]+/g, '-')}-${style}-${format}.png`, title: `${select.value} · ${config.name}` });
    } catch (error) {
      status.textContent = error?.message || 'The image could not be prepared.';
    }
  });
}

// The share-as-image panel on a principle page. It draws only once opened.
export function principleCardSection(principle) {
  return `<details class="panel milestone-card principle-card" data-principle="${escape(principle.id)}">
    <summary><h2>${icon('image')} Share as an image</h2></summary>
    <p>Make an image of this principle for your sponsor, your home group or your own lock screen.</p>
    <div class="preferences-grid milestone-options">
      <label class="field"><span>Design</span><select name="card-style">${options(cardStyles, 'sunrise')}</select></label>
      <label class="field"><span>Shape</span><select name="card-format">${options(cardFormats, 'portrait')}</select></label>
    </div>
    <div class="milestone-preview"><canvas role="img" aria-label="${escape(principle.title)} principle card"></canvas></div>
    <div class="actions"><button class="button" type="button" data-card-share>${icon('share')} Share image</button>
      <button class="button secondary" type="button" data-card-save>${icon('download')} Save image</button></div>
    <p class="muted milestone-status" role="status"></p>
  </details>`;
}

export function mountPrincipleCard(root, principle) {
  const section = root.querySelector('.principle-card');
  if (!section || !principle) return;
  const canvas = section.querySelector('canvas');
  const status = section.querySelector('.milestone-status');
  const field = name => section.querySelector(`[name="${name}"]`);
  const choices = () => ({ style: field('card-style').value, format: field('card-format').value });
  let ready;
  const draw = () => {
    const { style, format } = choices();
    canvas.dataset.format = format;
    canvas.setAttribute('aria-label', `${principle.title} principle card, ${cardStyles[style]?.label ?? ''} design`);
    const attempt = drawPrincipleCard(canvas, principle, choices());
    ready = attempt;
    attempt.then(() => {
      if (ready === attempt && status.dataset.error) {
        status.textContent = '';
        delete status.dataset.error;
      }
    }, () => {
      if (ready !== attempt) return;
      status.textContent = 'The preview could not be drawn. Try another design or reload the page.';
      status.dataset.error = '';
    });
  };
  if (section.open) draw();
  section.addEventListener('toggle', () => { if (section.open && !ready) draw(); });
  section.addEventListener('change', event => { if (event.target.matches('select')) draw(); });
  section.addEventListener('click', async event => {
    const share = event.target.closest('[data-card-share]');
    const download = event.target.closest('[data-card-save]');
    if (!share && !download) return;
    try {
      draw();
      const { style, format } = choices();
      await exportCanvas({ canvas, ready: () => ready, redraw: draw, share, status,
        name: `newleaf-${principle.id}-${style}-${format}.png`, title: `${principle.title} · ${config.name}` });
    } catch (error) {
      status.textContent = error?.message || 'The image could not be prepared.';
    }
  });
}
