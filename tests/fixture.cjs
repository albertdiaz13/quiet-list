// An invented document with the same shape and size as a long-used account from before this version:
// 21 lists, 205 tasks, a cleared tally, a "fresh" marker and a bin. No steps, no sharing, no suggestions.
// Every word here is made up; nothing is copied from anyone's real lists.
const COLORS = ['lavender', 'sage', 'peach', 'sky', 'rose', 'teal'];
const WORDS = ['Sort', 'Call', 'Find', 'Fix', 'Plan', 'Buy', 'Read', 'Clean', 'Book', 'Check'];
const THINGS = ['the shelf', 'the bike', 'a recipe', 'the lamp', 'old photos', 'the drawer', 'a map', 'the plants', 'spare keys', 'the kettle'];
const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
function existingData(today = Math.floor(Date.now() / 86400000)) {
  const sizes = [31, 24, 19, 17, 15, 13, 12, 11, 10, 9, 8, 7, 6, 6, 5, 4, 3, 2, 2, 1, 0];      // 205 in all
  let n = 0;
  const lists = sizes.map((size, i) => {
    const tasks = Array.from({ length: size }, (_, j) => ({ id: id('a', ++n), text: `${WORDS[(i + j) % 10]} ${THINGS[(i * 3 + j) % 10]} ${j + 1}`, done: j >= Math.ceil(size * 0.7), rev: 1 + ((i + j) % 4) }));
    tasks.sort((a, b) => Number(a.done) - Number(b.done));
    const list = { id: id('b', i + 1), name: i === 0 ? 'Brain dump' : `Sample list ${i + 1}`, color: COLORS[i % COLORS.length], rev: 1 + (i % 3), tasks };
    if (i === 19) { list.tasks[0].done = true; list.fresh = false; }                          // a cleared list that already counted
    return list;
  });
  const bin = n => ({ id: `t-${id('c', n)}`, kind: 'task', listId: lists[1].id, listName: lists[1].name, task: { id: id('c', n), text: `Binned sample ${n}`, done: false, rev: 1 }, at: today - n });
  return { version: 2, lists, stats: { cleared: 9 }, trash: [bin(1), bin(2), bin(3)] };
}
module.exports = { existingData };
