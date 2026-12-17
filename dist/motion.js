// One motion system for the whole app. The stylesheet holds the same values as custom properties
// (--t-press, --t-quick, --t-move, --t-enter, --t-slow, --ease-drawer, --spring-snap, --spring-pop);
// this is their mirror for animations started from script. Nothing here knows about lists or tasks.
//
// What each value is for:
//   press  a finger goes down or comes up                    quick  a small state changes; every exit of a small thing
//   move   something on screen goes from A to B              enter  a surface arrives (sheet, pane, tile into header)
//   slow   progress that fills, and nothing else
//   out    arrivals and answers        ease  A-to-B moves        drawer  sheets, panes and the header morph
//   snap   where a finger let go (settles in 320ms)          pop    a confirmation of something done (460ms)

const REAL_SPRINGS = typeof CSS !== 'undefined' && CSS.supports?.('transition-timing-function', 'linear(0, 1)');
const SPRING_FALLBACK = 'cubic-bezier(0.3, 1.3, 0.5, 1)';        // an engine that cannot parse linear() would throw on it
export const MOTION = {
  press: 110, quick: 160, move: 260, enter: 380, slow: 600, stagger: 30, rise: 12,
  snapFor: 320, popFor: 460,
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  drawer: 'cubic-bezier(0.32, 0.72, 0, 1)',
  in: 'cubic-bezier(0.5, 0, 0.9, 0.4)',        // only for a card that has been thrown or sent off the screen: it gathers speed as it goes
  snap: REAL_SPRINGS ? 'linear(0, 0.024 3%, 0.104 6.8%, 0.198 10%, 0.534 20.5%, 0.711 27.3%, 0.833 33.5%, 0.92 40.3%, 0.981 48.5%, 1.01 58.5%, 1.015 69.5%, 1)' : SPRING_FALLBACK,
  pop: REAL_SPRINGS ? 'linear(0, 0.029 2.3%, 0.128 5%, 0.268 7.8%, 0.683 15%, 0.794 17.3%, 0.89 19.5%, 0.969 21.8%, 1.03 24%, 1.075 26.3%, 1.104 28.5%, 1.125 32%, 1.121 36%, 1.018 52%, 0.988 61.3%, 1)' : SPRING_FALLBACK,
};
// Reduce Motion: meaning stays (what appeared, what left, what is chosen), travel goes.
export const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Runs `then` when an animation has ended, however it ended (finished, cancelled, or its node removed).
export const afterMotion = (animation, then) => { animation.finished.then(then, then); return animation; };

// Arriving content: each node rises a little and fades in, one after another. At most eight are staggered;
// the rest arrive with the eighth. Nothing is set on the nodes, so a redraw cannot replay it and nothing
// needs cleaning up. With Reduce Motion: one short fade, no travel.
export function riseIn(nodes, { delay = 0, step = MOTION.stagger, by = MOTION.rise, duration = MOTION.enter } = {}) {
  const list = [...nodes].filter(node => node?.isConnected);
  if (stillMotion.matches) return list.map(node => node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'linear' }));
  return list.map((node, i) => node.animate(
    [{ opacity: 0, transform: `translateY(${by}px)` }, { opacity: 1, transform: 'none' }],
    { duration, delay: delay + Math.min(i, 7) * step, easing: MOTION.out, fill: 'backwards' }));
}

// The frame a node is drawn in right now, mid-animation or not: what an interrupted move starts from.
export const shownTransform = node => { const now = getComputedStyle(node).transform; return now === 'none' ? 'none' : now; };
export const shownY = node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m42;

// How fast a finger is moving, in px/ms, from its last few samples (so one late event cannot zero it).
export function speedometer() {
  const seen = [];
  return {
    add(value, time) { seen.push([value, time]); if (seen.length > 5) seen.shift(); },
    // at the moment of letting go (`now`): a finger that stopped and rested before lifting has no speed left
    at(now) {
      if (seen.length < 2) return 0;
      const [v1, t1] = seen.at(-1), [v0, t0] = seen.find(([, t]) => t1 - t <= 100);
      return t1 > t0 && now - t1 < 90 ? (v1 - v0) / (t1 - t0) : 0;
    },
  };
}
// Past an edge the thing follows less and less: it slows before it stops, as real things do.
export const rubberBand = (over, room, give = 0.55) => (over * room * give) / (room + give * Math.abs(over));

// A number that changed rolls: the old one leaves upward as the new one comes up from below. The node's own
// text is already the new value (screen readers and tests read it at once); what moves is two painted
// stand-ins (its ::before and ::after, fed from data-was and data-now) while the real digits are unpainted.
const rolling = new WeakMap();   // node -> the two animations of a roll in progress
// Rolls start together once the code that changed the numbers has finished: starting an animation on a
// pseudo-element makes the engine work out the page's styles, and doing that halfway through a render
// (between its writes and its measuring) would make it do the work twice.
const rollQueue = [];
const startRolls = () => { for (const start of rollQueue.splice(0)) start(); };
export function rollText(node, from, to, { delay = 0 } = {}) {
  if (stillMotion.matches || from === to || !node?.isConnected) return;
  for (const running of rolling.get(node) ?? []) running.cancel();
  node.dataset.was = from; node.dataset.now = to;
  node.classList.add('rolling');
  const pair = [];
  rolling.set(node, pair);
  const rest = () => {
    if (rolling.get(node) !== pair) return;
    for (const move of pair) move.cancel();
    rolling.delete(node); node.classList.remove('rolling'); delete node.dataset.was; delete node.dataset.now;
  };
  if (!rollQueue.length) queueMicrotask(startRolls);
  rollQueue.push(() => {
    if (rolling.get(node) !== pair) return;
    const timing = { duration: MOTION.quick + 20, delay, easing: MOTION.out, fill: 'both' };
    try {
      if (node.isConnected) pair.push(node.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-70%)' }], { ...timing, pseudoElement: '::before' }),
        node.animate([{ opacity: 0, transform: 'translateY(70%)' }, { opacity: 1, transform: 'none' }], { ...timing, pseudoElement: '::after' }));
    } catch { /* an engine that cannot animate a pseudo-element simply shows the new number */ }
    if (pair.length === 2) pair[1].finished.then(rest, () => {}); else rest();
  });
}
// Writes a short line such as "5 open · 2 done" with each number in its own box, so that a number which
// changes can roll while the words around it stay still. Says whether any number changed.
export function writeCount(node, text, { roll = false, delay = 0 } = {}) {
  const parts = String(text).split(/(\d+)/), words = parts.filter((_, i) => i % 2 === 0).join('#');
  const boxes = [...node.querySelectorAll(':scope > .num')];
  if (node.dataset.words === words && boxes.length === (parts.length - 1) / 2) {
    let changed = false;
    boxes.forEach((box, i) => {
      const now = parts[i * 2 + 1], was = box.dataset.now ?? box.textContent;
      if (box.textContent === now) return;
      box.textContent = now; changed = true;
      if (roll) rollText(box, was, now, { delay });
    });
    return changed;
  }
  node.dataset.words = words;
  node.replaceChildren(...parts.map((part, i) => {
    if (i % 2 === 0) return document.createTextNode(part);
    const box = document.createElement('span'); box.className = 'num'; box.textContent = part; return box;
  }));
  return true;
}

// A box whose height has just changed is shown growing to its new size: its lower edge travels from where it was
// to where it now is, in step with whatever is gliding below it, and mid-move it is still a whole box. It is cut
// off flat one corner's height above that edge, and the edge itself (round corners, border, ring and the end of
// its background) is drawn by a short stand-in for its lower part, its lip, that travels with the cut and is gone
// when the move ends. `extra` is how much taller it became (negative: shorter, in which case the caller keeps the
// old content on show while it closes, and the box is only cut). `spill`: how far its ring and shadow reach out
// at the top and the sides, so the cut never takes them. The box's parent must be what it is placed in.
export function growClip(node, extra, { duration = MOTION.move, easing = MOTION.ease, spill = 6 } = {}) {
  if (stillMotion.matches || !node?.isConnected || Math.abs(extra) < 1) return null;
  const look = getComputedStyle(node), round = parseFloat(look.borderTopLeftRadius) || 0;
  const cut = (bottom, corner = round + spill) => `inset(${-spill}px ${-spill}px ${bottom}px ${-spill}px round ${round + spill}px ${round + spill}px ${corner}px ${corner}px)`;
  const timing = { duration, easing };
  if (extra < 0) return node.animate([{ clipPath: cut(-spill) }, { clipPath: cut(-extra) }], timing);
  if (!LENGTHS || node.offsetParent !== node.parentElement) return node.animate([{ clipPath: cut(extra) }, { clipPath: cut(-spill) }], timing);
  const w = node.offsetWidth, h = node.offsetHeight, tall = Math.max(round, parseFloat(look.borderBottomWidth) || 0, 1);
  const side = edge => `${look[`border${edge}Width`]} ${look[`border${edge}Style`]} ${look[`border${edge}Color`]}`;
  const lip = document.createElement('div');
  lip.className = 'grow-lip'; lip.setAttribute('aria-hidden', 'true');
  Object.assign(lip.style, {
    position: 'absolute', left: `${node.offsetLeft}px`, top: `${node.offsetTop + h - tall}px`, width: `${w}px`, height: `${tall}px`,
    boxSizing: 'border-box', pointerEvents: 'none', borderTop: '0', borderLeft: side('Left'), borderRight: side('Right'), borderBottom: side('Bottom'),
    borderRadius: `0 0 ${look.borderBottomRightRadius} ${look.borderBottomLeftRadius}`,
    // the bottom of the background as the whole box shows it (a gradient runs over the whole box, not over the lip)
    backgroundColor: look.backgroundColor, backgroundImage: look.backgroundImage, backgroundRepeat: 'no-repeat',
    backgroundSize: `${node.clientWidth}px ${node.clientHeight}px`, backgroundPosition: '0 100%',
    boxShadow: outerShadows(look.boxShadow), filter: look.filter, backdropFilter: look.backdropFilter,
    // (a card let go of a moment ago is still easing back from its press: the lip keeps step, about the same centre)
    transformOrigin: `${w / 2}px ${tall - h / 2}px`, scale: look.scale,
  });
  node.parentElement.append(lip);
  for (const press of node.getAnimations()) {
    if (!press.effect?.getKeyframes().some(frame => 'scale' in frame)) continue;
    const twin = lip.animate(press.effect.getKeyframes(), { ...press.effect.getTiming(), fill: 'forwards' });
    twin.currentTime = press.currentTime;
  }
  lip.style.clipPath = `inset(0px ${-4 * spill}px ${-4 * spill}px)`;        // nothing of its ring along its own top
  // The cut and the lip must meet on every frame, so both follow one number each, sampled on the main thread in the
  // same frame. (A clip moves on the main thread and a transform on the compositor: left like that, the lip runs
  // ahead of the cut whenever the page is busy, and a strip of page shows between them.) The card's cut reaches
  // 1px under the lip, so no hairline shows where they meet.
  node.style.clipPath = `inset(${-spill}px ${-spill}px calc(var(--grow-cut) + ${tall - 1}px) ${-spill}px round ${round + spill}px ${round + spill}px 0px 0px)`;
  lip.style.transform = 'translateY(var(--grow-lip))';
  const open = node.animate([{ '--grow-cut': `${extra}px` }, { '--grow-cut': '0px' }], { ...timing, fill: 'forwards' });
  const ride = lip.animate([{ '--grow-lip': `${-extra}px` }, { '--grow-lip': '0px' }], { ...timing, fill: 'forwards' });
  afterMotion(open, () => { open.cancel(); ride.cancel(); lip.remove(); node.style.removeProperty('clip-path'); });
  return open;
}
// (the two numbers a growing box and its lip follow; registered, so they glide rather than jump)
const LENGTHS = (() => {
  try { for (const name of ['--grow-cut', '--grow-lip']) CSS.registerProperty({ name, syntax: '<length>', inherits: false, initialValue: '0px' }); return true; }
  catch { return false; }
})();
// A computed box-shadow list without its inset shadows (a highlight along the top inside would draw across a lip).
const outerShadows = list => list.split(/,(?![^(]*\))/).filter(shadow => !/\binset\b/.test(shadow)).join(',') || 'none';
