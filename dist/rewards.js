// Quiet List rewards. Pure data and small helpers: no DOM, no storage.
//
// One number drives everything: tasks cleared (done tasks swept away; `sweptOf` in model.js). Rewards unlock
// at fixed totals of it, in the order below, and nothing else earns or spends anything: no chance, no timers,
// nothing to buy. A reward is a finale (played on a clean sweep), a theme, or a sound pack.

// Yours from the start.
export const REWARD_FREE = { finale: ['confetti'], theme: ['jewel', 'noir', 'sunset', 'light', 'auto'], sounds: ['classic'] };
export const REWARD_KINDS = { finale: 'Finale', theme: 'Theme', sounds: 'Sounds' };
export const REWARD_LADDER = [
  [5, 'finale', 'fireworks', 'Fireworks'],
  [15, 'sounds', 'glass', 'Glass'],
  [30, 'theme', 'neon', 'Neon Arcade'],
  [50, 'finale', 'petals', 'Petal storm'],
  [80, 'sounds', 'wood', 'Wood'],
  [120, 'theme', 'aurora', 'Aurora'],
  [170, 'finale', 'poppers', 'Party poppers'],
  [230, 'theme', 'deepsea', 'Deep Sea'],
  [300, 'sounds', 'arcade', 'Arcade'],
  [400, 'finale', 'stars', 'Shooting stars'],
  [520, 'theme', 'blossom', 'Blossom'],
  [650, 'sounds', 'hush', 'Hush'],
  [800, 'theme', 'moonstone', 'Moonstone'],
  [1000, 'finale', 'supernova', 'Supernova'],
  [1500, 'theme', 'gilt', 'Black Gold'],
].map(([at, kind, id, name]) => ({ at, kind, id, name }));
// Past the last rung the count goes on: every further 500 tasks cleared collects one gold star.
export const STAR_EVERY = 500;
const LADDER_TOP = REWARD_LADDER.at(-1).at;

export const rungOf = (kind, id) => REWARD_LADDER.find(rung => rung.kind === kind && rung.id === id) ?? null;
// Whether a reward can be chosen at `total` tasks cleared. `kept` is what this device was using when rewards
// first got thresholds ({ theme, finale, sounds }): those stay unlocked here whatever the total.
export function isUnlocked(kind, id, total, kept = null) {
  if (REWARD_FREE[kind]?.includes(id) || (!!kept && kept[kind] === id)) return true;
  const rung = rungOf(kind, id);
  return !!rung && total >= rung.at;
}
export const starsAt = total => Math.max(0, Math.floor((total - LADDER_TOP) / STAR_EVERY));
// What comes next after `total`: the next rung, or past the last one the next star. Never nothing.
export function nextReward(total) {
  return REWARD_LADDER.find(rung => rung.at > total)
    ?? { at: LADDER_TOP + (starsAt(total) + 1) * STAR_EVERY, kind: 'star', id: 'star', name: 'the next star' };
}
// How far along the stretch from the last reward to the next one `total` is: { next, from, left, share (0 to 1) }.
export function progressTo(total) {
  const next = nextReward(total);
  const from = next.kind === 'star' ? next.at - STAR_EVERY : REWARD_LADDER.findLast(rung => rung.at <= total)?.at ?? 0;
  return { next, from, left: next.at - total, share: Math.min(1, Math.max(0, (total - from) / (next.at - from))) };
}
// The rungs a sweep crossed, going from `before` tasks cleared to `after`, in order.
export const earnedBetween = (before, after) => REWARD_LADDER.filter(rung => rung.at > before && rung.at <= after);
