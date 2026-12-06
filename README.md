# Quiet List

A touch-first brain-dump list app: undated lists, one tap to capture, no upsells.
"Quiet List" is a working title.

**Status: runs on Cloudflare's free plan (Workers + D1), deployed from `main`.** Everything described here is covered by the
automated tests listed under Verification; the things that still need a real phone are listed there too.

## Using it

| Action | Touch | Without gestures |
| --- | --- | --- |
| Add a task | Pull the list down, or tap **+** | Type in "Add a thought" and press Enter; `N` jumps there. |
| Turn a note into tasks | Paste several lines into "Add a thought" | List options → Smart paste. Review the split (lines, sentences or commas), edit, join or remove rows, then add; one Undo takes the batch back |
| Add steps to a task | Swipe a task part-way left and let go | Open the task → Steps; the steps chip on the task; `S` on a focused task. Three steps at most |
| Focus on three tasks | — | The target button in a list: choose three (from any list), see only those full-screen |
| Back to all lists | Swipe up all the way to the top edge; "Release to view all lists" appears; let go there. Moving back down cancels | The back button in the dock, or the phone's own back gesture |
| Insert a task between two others | Spread two fingers apart between them | Open a task → Insert below; or `+` on a focused task |
| Done / reopen | Swipe a task right | Tick the circle |
| Delete a task | Swipe a task all the way left | Open the task → Delete. Undo in the toast or Ctrl/⌘+Z; Recently deleted keeps it 30 days |
| Reorder | Hold and drag, or drag the grip | Arrow keys on the grip; Up / Down while editing |
| Move a task to another list | — | Open the task → Move |
| Pick one for me | — | The dice button in a list |
| Switch list | Swipe sideways anywhere that is not a task | Dots under the title, `[` `]`, the Lists screen |
| New list at the top | Pull the Lists screen down | New list button, then reorder |
| New list at the end | Tap the empty space under the lists | New list button |
| New list between two lists | Spread two fingers apart between them | New list button, then reorder with the grip or arrow keys |
| Add to a list without opening it | Swipe the list right | Focus the list and press `+` |
| Delete a whole list | Swipe the list left, then confirm | Focus the list and press `Delete`, or List options → Delete list |
| Search every list | — | The search field on the Lists screen |

**How the gestures stay apart.** One finger: a touch that starts on a task belongs to that task; a sideways touch that starts
anywhere else switches list; every touch commits to one direction in its first 10px, so a vertical drag only scrolls or pulls.
Touches that start within 24px of the screen edge are left to the phone's own back gesture. Two fingers: only a vertical spread
with the gap between two rows under it inserts; a pinch-in, a sideways stretch or two fingers moving together do nothing. The
moment a second finger lands, no one-finger gesture can start.

**Zoom.** The browser's two-finger zoom is switched off over the task and list rows only, so the spread gesture can work there.
It is still available on the title area and the rest of the screen, the phone's own zoom and text-size settings are untouched,
and Settings has a Text size control. Page zoom is never disabled globally.

**Steps.** A left swipe now has two stages. Let go between 40px and the old delete distance and the task opens its steps; the
mark under the card is a neutral steps icon until the delete distance is reached, where it turns red exactly as before. Ticking a
step never completes the task. Steps travel with the task (move, sync, backup, Recently deleted).

**Focus.** A session holds one to three tasks (three whenever three are open). It survives closing the app; the dock button shows
a dot while one is running. Finishing the last task plays its own celebration (rings of light and a three-note figure), different
from a list's finale. A list that gets cleared from inside a session is celebrated when the session closes.

**Sharing.** List options → Sharing invites one person to that one list with a link that works once and lasts seven days. Both
people can add, edit, complete, reorder and delete its tasks and steps; only the owner can rename, recolour or delete the list, and
either side can end it. The guest never receives any other list. An invitation also lets its holder create an account, so send the
link only to the person you mean.

**Assistant tidy-up.** A connected assistant can suggest merging duplicates or a new order. Suggestions change nothing: they wait
under "suggestions from your assistant" on the Lists screen, each showing exactly what would change, with Approve and Dismiss.
Merged-away duplicates go to Recently deleted, and an approval can be undone.

**Home-screen shortcuts.** Where the phone supports them (Android Chrome; not iOS), long-pressing the installed icon offers "Add to
Brain dump" and "Open pinned list". Pin a list with the switch in List options.

**Rewards.** Locked trophies and finales are marked Locked and have a Preview button; a preview plays inside the Trophies sheet and
earns, selects and counts nothing. Finishing every task on a list clears it: a finale plays and the cleared-lists tally goes up (once per "fill": a list
counts again only after something new was added to it). Trophies arrive at 1, 5, 10, 25, 50 and 100 clears; extra finale styles
unlock at 3, 10 and 25. The tally is stored with the lists, so it follows the account. Finishing tasks within about three seconds
of each other climbs a scale and shows a ×2, ×3… counter.

**Look and motion.** Calm, neutral surfaces. Task text is the largest and heaviest thing on screen. A list's colour appears
only as a small dot beside its name, the tick ring, the primary button and the focus ring. On phones every action sits in a dock at
the bottom, within thumb reach; while the keyboard is up the dock steps aside and a button in the header leads back to all lists.
On wide screens the dock moves beside the title. Sheets rise from the bottom edge and can be closed with the X, a Done/Cancel
button, a tap outside, Escape, or by dragging the handle down. They never enter the phone's status bar / Dynamic Island or
home-indicator areas, and sit on top of the keyboard when it is open. Nothing waits on an animation. With Reduce Motion on, nothing
slides, scales or sweeps: screens swap at once, sheets use a short fade, and celebrations are described instead of animated.

**Surfaces.** Settings → Surfaces chooses Solid or Frosted glass with a Transparency slider (10 to 100%). Cards become translucent;
the dock, sheets and banners also blur what is behind them. Each surface has a floor it cannot go below, and a card being swiped or
dragged turns solid, so text and controls keep their contrast at every level (measured, see Verification).

**Settings** (gear in the Lists screen's dock): Sound effects, Theme (Jewel, Velvet Noir, Neon Arcade, Aurora, Sunset Lacquer,
Light, Match phone), Surfaces, Text size, Account, Backup and Recently deleted. Sounds are synthesized in the browser, play only in
response to your own touches, never on load and never for changes arriving from another device.

## What exists

| Piece | State |
| --- | --- |
| Gesture-driven app (add, done, delete, steps, reorder, lists, paging, list swipes, top-edge swipe, sound) | Working. |
| Local mode (no sign-in) | Working. Lists stay in one browser. |
| Accounts | Working. Username + password; sign-up needs the setup code, or an invitation to a shared list. |
| Sync across devices | Working. Devices on one account see each other's changes within about 8 seconds; offline changes queue and send later. |
| Sharing one list with one person | Working between two accounts on the same server. Tested with two emulated phones, not yet with two real ones. |
| Installable home-screen app | Manifest, icons, shortcuts and offline shell are served. |
| Assistant endpoint (MCP) | Working at `/mcp`, protected by OAuth 2.1 with PKCE. Tested with the official MCP client library. **Not tested with ChatGPT.** |
| Data from earlier versions | Loads unchanged. A stored document without steps, sharing or suggestions is not rewritten by opening it; tests cover a 21-list, 205-task document byte for byte. |

## Run it on this computer

```bash
SETUP_CODE="choose-a-long-random-phrase" npm start
```

Open http://127.0.0.1:8080, open **Account and backup** (top right of the Lists screen), choose *Create an account* and
enter the setup code. Data is stored in `data/quiet-list.sqlite`. Without `SETUP_CODE`, nobody can create an account.

## Put it on your phones (Cloudflare, free plan)

Why Cloudflare: one account, HTTPS included, a database included, no card needed on the free plan, and no server to maintain.
Free limits (100,000 requests and 5 million database row reads a day at the time of writing) are far above one person's use. Check current limits before relying on them.

The D1 database `quiet-list` exists with its tables, and its id is in `wrangler.toml`. The Worker builds straight from this
repository; to set the same thing up on another account:

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Import a repository**.
2. Connect GitHub when asked and allow access to the `quiet-list` repository only.
3. Pick `quiet-list`. Keep the project name **quiet-list** (it must match `wrangler.toml`). Leave the build command empty and the deploy command as `npx wrangler deploy`.
4. **Save and Deploy**. Later pushes to `main` redeploy automatically.
5. In the Worker's **Settings → Variables and Secrets**, add a **Secret** named `SETUP_CODE` with a long random phrase of your own.

Deploying from a computer instead also works: `npx wrangler login`, then `npx wrangler deploy`, then `npx wrangler secret put SETUP_CODE`.

The address is `https://quiet-list.<your-subdomain>.workers.dev`. Open it, create your account with the setup code,
then **delete the `SETUP_CODE` secret** (same settings page) so nobody else can ever sign up.

Install on the phone:

- **iPhone (Safari):** open the address, Share, *Add to Home Screen*.
- **Android (Chrome):** open the address, menu ⋮, *Add to Home screen* or *Install app*.

Sign in on each device. The address is reachable by anyone who has it, but they see only a sign-in form; lists are returned only to a signed-in owner.

### Known risk on the free plan

Checking a password is deliberately slow work (PBKDF2, 100,000 rounds). Cloudflare's free plan allows about 10 ms of
processor time per request, and this may exceed it, which would show up as sign-in failing with an error page. It was fine in
the local Workers runtime, which does not enforce that limit. If it happens, the Workers Paid plan (US$5 a month at the time of
writing) removes the limit. Do not lower the round count to work around it.

### Alternative: any Node host

`npm start` works on any host with Node 22.13+ and a persistent disk, behind HTTPS, with `PUBLIC_ORIGIN=https://your-address`.
Hosts with a persistent disk generally cost a few dollars a month.

## Connecting an assistant

After deploying, the connector address is shown under **Account and backup → Assistants** (`https://…/mcp`).
The assistant is sent to a consent page on your server where you sign in and approve. You can untick write access there,
and disconnect any assistant later from the same screen.

Tools: `list_lists`, `get_list`, `add_task`, `edit_task`, `complete_task`, and `suggest_tidy_up`, which only queues
suggestions for you to approve in the app. There is deliberately no tool to delete anything, or to create, rename or delete
lists, and the assistant sees only your own lists, never one that someone else shares with you.

**ChatGPT:** not verified. OpenAI's documentation could not be reached from the build environment. Public descriptions say
ChatGPT's developer mode accepts remote MCP servers that use OAuth with discovery and client registration, which is what this
server implements, and that availability depends on your plan. Treat that as a lead, not a fact, until you have added the
connector in your own ChatGPT and seen it list and add a task. If your plan has no custom connectors, nothing here can change that.

## How the security works

- List data sits in one database row per owner. The only code that touches it takes the owner from a verified session or token, never from the request. Tests try to cross accounts through every endpoint and tool.
- A shared list stays in its owner's row. The guest's row holds only a pointer; the server checks the share on every read and write, lets the guest use task-level changes only, and stores invitation codes only as hashes (single use, seven days).
- Passwords: salted PBKDF2-SHA256, 12-character minimum, lockout after repeated failures. Session and assistant tokens are random and stored only as hashes.
- Session cookie: HttpOnly, SameSite=Lax, Secure on HTTPS. Changes require a same-origin request; page scripts cannot read the cookie.
- No secrets in the browser bundle or this repository. `.dev.vars` (local test value only) and `data/` are git-ignored.
- OAuth: PKCE required, exact return-address match, single-use codes, rotating refresh tokens, one-hour access tokens, per-connection revoke.
- Strict Content-Security-Policy; no third-party requests (the font is served by the app).
- Not done: password change/reset, account deletion, sign-out of all devices, two-factor sign-in, encryption of list text at rest beyond what the host provides, an independent security review.

## Sync behaviour to know about

- Each device keeps a copy so the app opens instantly and works offline. Signing out removes that copy from the device.
- If two devices edit the same item's text while apart, the later one to reach the server wins. Different items never conflict.
- Deleting with Undo on screen is not sent until the Undo offer disappears (about 7 seconds).
- Other devices pick changes up within about 8 seconds while open (polling, not push).

## Verification

```bash
npm test
```

```bash
npm run test:e2e
```

- `npm test`: 39 tests. Model (insert position, move, Recently deleted, cleared tally, steps, suggestions, list pointers), server (sign-up gate, lockout, two-device sync, retry safety, cross-account isolation, cross-site refusal, OAuth attack cases, revoke, sharing between two accounts including forged pointers and expiry, suggestions applied only on approval, the sharing table healing itself), and the official MCP client library end to end. A 21-list, 205-task document in the previous version's shape is checked to load byte for byte and to change only where it is edited.
- `npm run test:e2e` (needs Playwright + Chromium): 62 scenarios at emulated iPhone and Android sizes with real one- and two-finger touch events, and at desktop size with mouse and keyboard. Everything the earlier versions tested (every gesture and its non-gesture twin, gesture conflicts, zoom, sound rules, trophies and finales, search, move, Recently deleted, safe areas, sheet dismissal, frame times with the processor slowed 4x, two phones syncing on one account, offline catch-up, the assistant flow), plus: steps by part-way swipe, chip, toolbar and keyboard, with the full swipe still deleting; Smart paste review, edit and undo; Focus sessions including the Reduce Motion version; the top-edge swipe (hint only at the edge, release, cancel, and scrolling / pull-to-add / swipes / paging unaffected); reward previews changing nothing; home-screen shortcut addresses; the old-shape 21-list document; the assistant's suggestions approved and dismissed across two phones; and one list shared between two accounts on separate devices. `ONLY=<pattern>` runs a subset.
- Contrast is measured from rendered pixels, not from colour tokens: each scenario photographs the screen with and without its text and compares the text colour with what is really behind every glyph. Across six themes, Solid and Frosted glass at 10%, 55% and 100% transparency, at phone and desktop sizes, the lowest text contrast is 6.0:1 and the lowest icon contrast 12:1 (the targets are 4.5:1 and 3:1).
- `tests/worker-smoke.mjs`: the same server in Cloudflare's local Workers runtime with a local D1 database (`npm run cf:dev`), including steps, suggestions and sharing.

Not verified, needs real hardware: iPhone Safari and Android Chrome themselves (the two-finger spread, whether Safari honours the zoom opt-out over the rows, the part-way swipe distance under a real thumb, the top-edge swipe's reach and how it sits with the status bar and Dynamic Island), how frosted glass looks and performs on a real phone GPU, long-pressing the installed icon for shortcuts (Android only; iOS has no such menu for web apps), how the sounds actually sound, screen readers, two real people sharing a list, and ChatGPT as the connected assistant.

## Layout

- `dist/` — the app. `model.js` (data rules, shared with the server), `store.js` (browser-local lists), `sync.js` (account copy and change queue), `sw.js` (offline shell).
- `server/app.js` — the whole server as one portable handler. `node.js` and `worker.js` are thin hosts for it.
- `server/migrations/` — database schema for Cloudflare D1. `0002_shares.sql` adds the sharing table; the server also creates it on first use, so a deploy needs no manual step.
- `tests/` — all of the above.
