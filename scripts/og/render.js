// Draws one 1200 × 630 link preview card per guide page and sends each to build-og.mjs to save.
const width = 1200;
const height = 630;
const inset = 80;
const leaf = new Path2D('M0 0C5-7.5 15-9 23-3.5C17 4 7 5 0 0Z');
const status = document.getElementById('status');
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');

const loadImage = src => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = src;
});

// Breaks text into lines that fit, at most `max` lines, with an ellipsis if it runs over.
function wrap(text, maxWidth, max) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  while (ctx.measureText(`${kept[max - 1]}…`).width > maxWidth) kept[max - 1] = kept[max - 1].replace(/\s*\S+$/, '');
  kept[max - 1] += '…';
  return kept;
}

function sprig(x, y, scale, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.strokeStyle = '#8fc27e55';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-20 * scale, -110 * scale, 10 * scale, -230 * scale);
  ctx.stroke();
  for (let index = 0; index < 7; index++) {
    const t = index / 7;
    const px = -12 * scale * Math.sin(t * Math.PI) + t * 10 * scale;
    const py = -t * 220 * scale;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(side < 0 ? -2.4 : -.7);
      ctx.scale(scale * (3.2 - t * 1.4), scale * (3.2 - t * 1.4));
      ctx.fillStyle = side < 0 ? '#b9dc9840' : '#8fc27e38';
      ctx.fill(leaf);
      ctx.restore();
    }
  }
  ctx.restore();
}

function draw(card, mark) {
  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#0f2a1e');
  background.addColorStop(1, '#1f3d2d');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);
  const glow = ctx.createRadialGradient(1050, 90, 10, 1050, 90, 520);
  glow.addColorStop(0, '#f4d89155');
  glow.addColorStop(1, '#f4d89100');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  sprig(1100, 640, 1.6, -.25);
  sprig(1010, 660, 1.1, .2);

  // Brand.
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(inset, 64, 68, 68, 16);
  ctx.clip();
  ctx.drawImage(mark, inset, 64, 68, 68);
  ctx.restore();
  ctx.fillStyle = '#fffdf0';
  ctx.textBaseline = 'middle';
  ctx.font = '500 44px Fraunces';
  ctx.fillText('Newleaf', inset + 86, 98);

  // Kicker, title and subtitle.
  ctx.textBaseline = 'alphabetic';
  ctx.font = '650 22px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f4d891';
  const kicker = card.kicker.toUpperCase();
  ctx.fillText(wrap(kicker, 900, 1)[0], inset, 205);
  let size = 78;
  let lines;
  for (; size >= 52; size -= 4) {
    ctx.font = `400 ${size}px Fraunces`;
    lines = wrap(card.title, 900, 3);
    if (lines.length <= 2 || size <= 56) break;
  }
  ctx.fillStyle = '#fffdf0';
  const lineHeight = size * 1.1;
  let y = 205 + 22 + size;
  for (const line of lines) {
    ctx.fillText(line, inset, y);
    y += lineHeight;
  }
  if (card.subtitle) {
    ctx.font = 'italic 400 32px Fraunces';
    ctx.fillStyle = '#d9e9b8';
    const room = lines.length === 1 ? 3 : lines.length >= 3 ? 1 : 2;
    for (const line of wrap(card.subtitle, 880, room)) {
      y += 6;
      ctx.fillText(line, inset, y);
      y += 42;
    }
  }

  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#fffdf0b3';
  ctx.fillText('newleafapp.org · Free, private, no account', inset, 575);
}

const toBlob = () => new Promise(resolve => canvas.toBlob(resolve, 'image/png'));

const [cards, mark] = await Promise.all([fetch('/cards.json').then(response => response.json()),
  loadImage('/public/assets/icons/newleaf-192.png'),
  document.fonts.load('400 78px Fraunces'), document.fonts.load('italic 400 32px Fraunces'), document.fonts.load('500 44px Fraunces')]);
const only = new URL(location.href).searchParams.get('only');
for (const [index, card] of cards.entries()) {
  if (only && card.slug !== only) continue;
  draw(card, mark);
  status.textContent = `Saving ${index + 1} of ${cards.length}: ${card.slug}`;
  const response = await fetch(`/save/${card.slug}`, { method: 'POST', body: await toBlob() });
  if (!response.ok) throw new Error(`Saving ${card.slug} failed`);
}
if (!only) await fetch('/done', { method: 'POST' });
status.textContent = only ? `Drew ${only}` : `Saved ${cards.length} cards.`;
