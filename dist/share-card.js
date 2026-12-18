// The clean-sweep share card: a picture of the moment, drawn on a canvas in the person's own look, to share or save.
//
// What it shows is all it is given: how many tasks were cleared, the day, and the room's colours. It is never given
// a task's words or a list's name, so it cannot show them. Everything happens on the device; nothing is uploaded.

export const CARD_SIZE = { width: 1080, height: 1350 };                 // 4:5, the tallest a photo feed shows whole
const CARD_FONT = '"Bricolage Grotesque", ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
const CARD_BODY = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';
const PALE_ROOMS = ['light', 'sunset', 'blossom', 'moonstone'];        // rooms where a list's colour is drawn as it is, with an edge (style.css)
const EDGE_BELOW = 1.3;             // a list colour this close to a pale room (contrast) gets that edge on the card; any other is drawn clean

// The words on the card. `count`: tasks cleared by this sweep; `date`: when.
export function cardWords(count, date = new Date()) {
  return {
    title: 'All quiet.',
    count: count.toLocaleString('en-US'),          // the app's own digits, whatever the phone's language
    cleared: count === 1 ? 'task cleared' : 'tasks cleared',
    day: date.toLocaleDateString(undefined, { weekday: 'long' }),
    mark: 'Quiet List',
  };
}

// A colour from cardColours, optionally see-through.
const rgbaOf = ([r, g, b], alpha = 1) => `rgba(${r}, ${g}, ${b}, ${alpha})`;

// The room's colours as the app paints them, read from an element that wears the swept list's colour (class "hue"),
// each as [red, green, blue]: the picture is sRGB, and plain numbers draw the same in every browser's canvas.
// `edge` is the hairline round the app's cards, the one thing that tells the dark rooms apart (Neon's lit outline,
// Black Gold's gold); a see-through colour is taken as it shows over the room.
const CARD_COLOURS = { bg: '--bg', ink: '--ink', muted: '--muted', line: '--list-line', tile: '--tile', tile2: '--tile2', onTile: '--on-tile', edge: '--edge' };
export function cardColours(probe, theme) {
  const colours = { pale: PALE_ROOMS.includes(theme) };
  const swatch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  let under = '#000';
  for (const [name, variable] of Object.entries(CARD_COLOURS)) {
    probe.style.color = `var(${variable})`;
    swatch.fillStyle = under;
    swatch.fillRect(0, 0, 1, 1);
    swatch.fillStyle = '#000';
    swatch.fillStyle = getComputedStyle(probe).color;
    swatch.fillRect(0, 0, 1, 1);
    colours[name] = [...swatch.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    if (name === 'bg') under = rgbaOf(colours.bg);
  }
  probe.style.color = '';
  return colours;
}

// WCAG contrast between two colours from cardColours.
const luminanceOf = rgb => rgb.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
export function contrastOf(a, b) {
  const [light, dark] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// The fonts the card is drawn in, loaded first; if they cannot be (offline in the preview, say), the card is drawn in
// the fallbacks rather than waiting.
export async function cardFonts() {
  if (!document.fonts?.load) return;
  const loads = Promise.all([document.fonts.load(`800 132px ${CARD_FONT}`), document.fonts.load(`700 48px ${CARD_FONT}`)]).catch(() => null);
  await Promise.race([loads, new Promise(resolve => setTimeout(resolve, 1500))]);
}

// One row of the app's waves (the drawing above a list that has been swept clean): four crests across `width`, raised
// to `height` (0 is the still line). The same curve as emptyArt() in app.js, at the card's scale.
function waveRow(ctx, left, y, width, height) {
  const step = width / 4;
  ctx.beginPath();
  ctx.moveTo(left, y);
  for (let i = 0; i < 4; i++) {
    const lift = i % 2 ? height : -height;          // up, then down: the "t" of the SVG path mirrors each control point
    ctx.quadraticCurveTo(left + step * (i + 0.5), y + lift, left + step * (i + 1), y);
  }
  ctx.stroke();
}

// Draws the card. `words` from cardWords, `colours` from cardColours.
export function drawCard(ctx, words, colours) {
  const { width: W, height: H } = CARD_SIZE, mid = W / 2;
  ctx.save();
  ctx.fillStyle = rgbaOf(colours.bg);
  ctx.fillRect(0, 0, W, H);
  // the room's one light, in the list's colour, behind the drawing
  const glow = ctx.createRadialGradient(mid, 470, 0, mid, 470, 720);
  glow.addColorStop(0, rgbaOf(colours.tile, colours.pale ? 0.42 : 0.3));
  glow.addColorStop(0.55, rgbaOf(colours.tile, colours.pale ? 0.12 : 0.08));
  glow.addColorStop(1, rgbaOf(colours.tile, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // the card's own hairline, in the room's edge colour, as round the app's cards
  ctx.strokeStyle = rgbaOf(colours.edge); ctx.lineWidth = 3;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(36, 36, W - 72, H - 72, 72); else ctx.rect(36, 36, W - 72, H - 72);
  ctx.stroke();

  // the noise turned down: a wave, a ripple, a still line
  const left = mid - 312;
  const edged = colours.pale && contrastOf(colours.line, colours.bg) < EDGE_BELOW;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [y, height, alpha] of [[372, 66, 0.3], [480, 26, 0.6], [588, 0, 1]]) {
    ctx.globalAlpha = alpha;
    if (edged) {                    // a pale list in a pale room: a fine edge in ink under the colour, so its line still shows (as in the app)
      ctx.strokeStyle = rgbaOf(colours.ink, 0.2); ctx.lineWidth = 26;
      waveRow(ctx, left, y + 1.5, 624, height);
    }
    ctx.strokeStyle = rgbaOf(colours.line); ctx.lineWidth = 20;
    waveRow(ctx, left, y, 624, height);
  }
  ctx.globalAlpha = 1;

  // the words
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = rgbaOf(colours.ink);
  ctx.font = `800 132px ${CARD_FONT}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '-4px';
  ctx.fillText(words.title, mid, 812, W - 120);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

  // "12 tasks cleared": the number in the list's colour, as on the clean-sweep card
  ctx.font = `800 54px ${CARD_FONT}`;
  const number = ctx.measureText(words.count).width;
  ctx.font = `700 50px ${CARD_FONT}`;
  const rest = ctx.measureText(words.cleared).width, padX = 26, gap = 20;
  const pill = number + padX * 2, line = Math.min(pill + gap + rest, W - 120), start = mid - line / 2, top = 870, tall = 80;
  const jewel = ctx.createLinearGradient(start, top, start + pill * 0.6, top + tall);
  jewel.addColorStop(0, rgbaOf(colours.tile)); jewel.addColorStop(1, rgbaOf(colours.tile2));
  ctx.fillStyle = jewel;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(start, top, pill, tall, 28); else ctx.rect(start, top, pill, tall);      // (Safari before 16: square corners)
  ctx.fill();
  ctx.fillStyle = rgbaOf(colours.onTile); ctx.font = `800 54px ${CARD_FONT}`; ctx.textAlign = 'left';
  ctx.fillText(words.count, start + padX, top + 58);
  ctx.fillStyle = rgbaOf(colours.ink); ctx.font = `700 50px ${CARD_FONT}`;
  ctx.fillText(words.cleared, start + pill + gap, top + 58, W - 120 - pill - gap);

  ctx.textAlign = 'center';
  ctx.fillStyle = rgbaOf(colours.muted); ctx.font = `500 42px ${CARD_BODY}`;
  ctx.fillText(words.day, mid, 1032);

  // the wordmark, small, at the foot
  ctx.font = `700 40px ${CARD_FONT}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = '-0.5px';
  ctx.fillText(words.mark, mid, H - 92);
  ctx.restore();
}

// The card as a PNG.
export async function cardImage(words, colours) {
  await cardFonts();
  const canvas = document.createElement('canvas');
  canvas.width = CARD_SIZE.width; canvas.height = CARD_SIZE.height;
  drawCard(canvas.getContext('2d'), words, colours);
  return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The picture could not be made.'))), 'image/png'));
}

// Whether this browser can hand a picture to the share sheet (else the card offers Save image).
export function canShareFiles() {
  try { return !!navigator.canShare?.({ files: [new File([''], 'all-quiet.png', { type: 'image/png' })] }); } catch { return false; }
}

// Shares the picture, or saves it where sharing files is not possible. Answers 'shared', 'saved' or 'cancelled'.
export async function shareOrSave(blob, name = 'all-quiet.png') {
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (error) { if (error?.name === 'AbortError') return 'cancelled'; }      // any other refusal: saved instead
  }
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'saved';
}
