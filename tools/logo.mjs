// The logo, chosen in one place. `store/logo.txt` names one of the four directions in brand/ (settle, luna,
// sweep, queue), and everything that shows the logo is drawn from that one word:
//   - the app's own icons in dist/icons/ and the mark inside the app (`#i-mark`): tools/build-icons.cjs;
//   - the two store icons and the Play feature graphic in store/graphics/: tools/store-shots.mjs.
// `node tools/use-logo.mjs <name>` changes the word and remakes all of them together, so the icon on the phone,
// the icon in the store and the mark in the app can never be three different logos.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LOGOS = { settle: 1, luna: 2, sweep: 3, queue: 4 };
export const CHOICE = 'store/logo.txt';
const brand = file => readFileSync(path.join(root, 'brand', file), 'utf8');

export function checkLogo(name) {
  if (!LOGOS[name]) throw Error(`The logo must be one of ${Object.keys(LOGOS).join(', ')}; "${name}" is not.`);
  return name;
}
// The word in store/logo.txt (lines starting with # are notes for people).
export const chosenLogo = () => checkLogo(readFileSync(path.join(root, CHOICE), 'utf8').split('\n').filter(line => !line.startsWith('#')).join(' ').trim());

// The full-bleed square app icon: the ground and the mark, as drawn in the brand kit.
export const iconSvg = logo => brand(`icon-${LOGOS[logo]}-${logo}.svg`);
// The mark on its own, in its colours for dark grounds (`night`) or light ones (`day`).
export const markSvg = (logo, look = 'night') => brand(`logo-${LOGOS[logo]}-${logo}${look === 'night' ? '-night' : ''}.svg`);
// The word "Quiet List" from the lockup, as one path for a dark ground.
export function wordmarkPath(logo) {
  const found = brand(`lockup-${LOGOS[logo]}-night.svg`).match(/<path fill="#fff6e0" d="[^"]+"\/>/)?.[0];
  if (!found) throw Error(`brand/lockup-${LOGOS[logo]}-night.svg has no wordmark path.`);
  return found;
}

// The mark inside the app, as the <symbol id="i-mark"> that dist/index.html draws in the header and the empty
// list. The app has dark rooms and pale ones, and a symbol cannot change colour with them, so it takes the day
// colours (which read on both) except the brand's two inks, deep ink and violet: those become the header's own
// text colour (`currentColor`), light in a dark room and dark in a pale one.
export function markSymbol(logo) {
  const drawing = markSvg(logo, 'day')
    .replace(/^[\s\S]*?<\/title>\s*/, '').replace(/\s*<\/svg>\s*$/, '')
    .replace(/#1b0e45|#7446e8/gi, 'currentColor')
    .replace(/\s*\n\s*/g, '');
  return `<symbol id="i-mark" viewBox="0 0 640 640">${drawing}</symbol>`;
}
export const MARK_SYMBOL = /<symbol id="i-mark"[\s\S]*?<\/symbol>/;

// Draws one icon with Playwright's Chromium and returns { png, svg }. `shape`:
//   square     the brand icon, full bleed and opaque: the stores' icons, iPhone's home screen (which rounds it);
//   rounded    the same with rounded corners on a transparent ground: the web app's ordinary icons;
//   maskable   full bleed, the mark drawn smaller and centred, so a phone may cut any shape from it;
//   monochrome the mark alone in white on transparent, the same size as maskable: Android's one-colour icon.
export async function drawIcon(browser, logo, shape, size) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><style>html, body { margin: 0; background: transparent; } svg { display: block; width: ${size}px; height: ${size}px; }</style>${iconSvg(logo)}`);
  const svg = await page.evaluate(shape => {
    const NS = 'http://www.w3.org/2000/svg', art = document.querySelector('svg'), side = art.viewBox.baseVal.width;
    const mark = [...art.children].filter(node => node.localName === 'g').at(-1);       // the brand icons end with the mark's group
    if (shape === 'maskable' || shape === 'monochrome') {
      // The mark's extent, strokes included, in the icon's own units.
      const toIcon = art.getCTM().inverse();
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const part of mark.querySelectorAll('path, circle, rect, ellipse, line, polyline, polygon')) {
        const box = part.getBBox(), style = getComputedStyle(part), pad = style.stroke === 'none' ? 0 : parseFloat(style.strokeWidth) / 2;
        const to = toIcon.multiply(part.getCTM());
        for (const [x, y] of [[box.x - pad, box.y - pad], [box.x + box.width + pad, box.y - pad], [box.x - pad, box.y + box.height + pad], [box.x + box.width + pad, box.y + box.height + pad]]) {
          const at = new DOMPoint(x, y).matrixTransform(to);
          left = Math.min(left, at.x); right = Math.max(right, at.x); top = Math.min(top, at.y); bottom = Math.max(bottom, at.y);
        }
      }
      // Its longer side becomes 49% of the icon, centred: the size the brand kit's own adaptive icon gives Settle,
      // well inside the circle that every phone's mask keeps.
      const scale = side * 0.49 / Math.max(right - left, bottom - top);
      const holder = document.createElementNS(NS, 'g');
      holder.setAttribute('transform', `translate(${side / 2} ${side / 2}) scale(${+scale.toFixed(4)}) translate(${-(left + right) / 2} ${-(top + bottom) / 2})`);
      mark.replaceWith(holder);
      holder.append(mark);
      if (shape === 'monochrome') {
        for (const node of [...art.children]) if (node !== holder && node.localName !== 'title') node.remove();
        for (const part of holder.querySelectorAll('*')) {
          if (part.getAttribute('stroke') && part.getAttribute('stroke') !== 'none') part.setAttribute('stroke', '#ffffff');
          if (part.getAttribute('fill') && part.getAttribute('fill') !== 'none') part.setAttribute('fill', '#ffffff');
        }
      }
    }
    if (shape === 'rounded') {
      // iPhone's and Android's own corner, about 22% of the side.
      const clip = document.createElementNS(NS, 'clipPath'), corner = document.createElementNS(NS, 'rect'), holder = document.createElementNS(NS, 'g');
      clip.id = 'corners';
      Object.entries({ width: side, height: side, rx: Math.round(side * 0.2266) }).forEach(([key, value]) => corner.setAttribute(key, value));
      clip.append(corner);
      holder.setAttribute('clip-path', 'url(#corners)');
      holder.append(...[...art.children].filter(node => !['title', 'defs'].includes(node.localName)));
      (art.querySelector('defs') ?? art.insertBefore(document.createElementNS(NS, 'defs'), art.firstChild)).append(clip);
      art.append(holder);
    }
    return art.outerHTML;
  }, shape);
  const png = await page.screenshot({ omitBackground: shape === 'rounded' || shape === 'monochrome' });
  await page.close();
  return { png, svg: svg + '\n' };
}
