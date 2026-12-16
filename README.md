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
| Back to all lists | Pull the list down far, past "Release to add", until "Release for all lists" shows; let go. Or swipe up all the way to the top edge. Moving back cancels | The back button top left, or the phone's own back gesture |
| Due date / reminder | — | Open the task → calendar button, or tap its date chip: Today, Tomorrow, This weekend, Next week, or any date and time, with "Remind me" |
| What is due | — | The "due today · overdue" chip on the Lists screen opens everything due, across lists |
| Insert a task between two others | Spread two fingers apart between them | Open a task → Insert below; or `+` on a focused task |
| Done / reopen | Swipe a task right | Tick the circle |
| Delete a task | Swipe a task all the way left | Open the task → Delete. Undo in the toast or Ctrl/⌘+Z; Recently deleted keeps it 30 days |
| Reorder | Hold and drag, or drag the grip | Arrow keys on the grip; Up / Down while editing |
| Move a task to another list | — | Open the task → Move |
| Pick one for me | — | The dice button in a list |
| Switch list | Swipe sideways starting near either side of the screen (even on a task), or anywhere that is not a task | Dots under the title, `[` `]`, the Lists screen |
| New list at the top | Pull the Lists screen down | New list button, then reorder |
| New list at the end | Tap the empty space under the lists | New list button |
| New list between two lists | Spread two fingers apart between them | New list button, then reorder with the grip or arrow keys |
| Add to a list without opening it | Swipe the list right | Focus the list and press `+` |
| Sweep a list's done tasks away | In the list: keep pulling up once it is at its end, until "Release to sweep N done". On the Lists screen: swipe the list left to its first stop | The Sweep button beside "N done" in the list; on the Lists screen, focus the list and press `S` |
| Delete a whole list | Swipe the list left to its far stop (past the sweep stop, if it has done tasks), then confirm | Focus the list and press `Delete`, or List options → Delete list |
| Search every list | — | The search field on the Lists screen |

**How the gestures stay apart.** One finger: a sideways touch that starts in the strip near either side of the screen (from 24px
to about 15% of its width) switches list, even on a task; a touch that starts on the middle of a task belongs to that task; a
sideways touch that starts anywhere else switches list; every touch commits to one direction in its first 10px, so a vertical drag only scrolls or pulls.
Touches that start within 24px of the screen edge are left to the phone's own back gesture. Two fingers: only a vertical spread
with the gap between two rows under it inserts; a pinch-in, a sideways stretch or two fingers moving together do nothing. The
moment a second finger lands, no one-finger gesture can start.

**Zoom.** The browser's two-finger zoom is switched off over the task and list rows only, so the spread gesture can work there.
It is still available on the title area and the rest of the screen, the phone's own zoom and text-size settings are untouched,
and Settings has a Text size control. Page zoom is never disabled globally.

**Steps.** A left swipe now has two stages. Let go between 40px and the old delete distance and the task opens its steps; the
mark under the card is a neutral steps icon until the delete distance is reached, where it turns red exactly as before. Ticking a
step never completes the task. Steps travel with the task (move, sync, backup, Recently deleted).

**Focus.** A session holds one to three tasks (three whenever three are open). It survives closing the app; the target button shows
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

**Rewards.** Two things earn a clear: finishing every task on a list (a finale plays; once per "fill", so a list counts again only
after something new was added to it), and clearing a list's done tasks away (a sweep of glitter; a list already counted when its
last task was ticked does not count a second time). Trophies arrive at 1, 5, 10, 25, 50 and 100 clears, with a gold badge and a
banner of their own. Seven finales: Confetti from the start, then Fireworks (3), Balloons (5), Petal storm (10), Party poppers (15),
Shooting stars (25) and Supernova (50). Every finale has a Preview button, locked or not; a preview plays inside the Trophies sheet
and earns, selects and counts nothing. Trophies themselves are not previewed. The tally is stored with the lists, so it follows the account. Finishing tasks within about three seconds
of each other climbs a scale and shows a ×2, ×3… counter.

**Renaming and adding.** Hold a list's title (inside the list) or its name on the Lists screen: the name lifts and becomes a field
with the old name selected; Done saves it with Undo, Escape keeps it. Holding anywhere else on a list card still picks it up to
reorder. With a mouse, double-click the name. Tapping the empty space under the last task opens a new task card at the end.

**Sweeping done tasks.** Inside a list, keep pulling up once the list is at its end: it follows the finger (1:1 at first, then
more and more firmly) and a pill rises from the bottom edge, "Pull up to sweep N done". At a firm stop it turns to the accent
colour and says "Release to sweep N done", with one tick of sound and of the phone; let go there and the done tasks are swept,
come back and it un-arms, let go early and everything glides home. It works from a touch that starts at the end, from one
continuous scroll that arrives there and keeps going (coming back in that same touch, the list comes back with the finger and
then scrolls as usual, and going up again it pulls again), and from anywhere on a list too short to scroll; never while a task
is being edited or a list renamed, and it steps aside for "Release to view all lists" if the finger carries on to the top edge.
A pull is told from a scroll by its pace: a flick at the end of a list, or a fast scroll that runs past it, never arms the pill
(a scroll that arrives at speed starts no pull until the finger slows), and letting go only sweeps once "Release to sweep" has
really been on show, for a moment with the finger settled or a little longer if it is still moving. When it does sweep, the
pill answers at once and steps out for the toast, the done rows on show leave in a quick wave, and the list closes up in one
glide. The Sweep button beside "N done" does the same without the gesture. On the Lists screen, swiping a list left has stops
the card is drawn to and held at: first gold, the broom and "Sweep N done"; further on red, the bin and "Delete list", which
still asks first. A list with nothing done has only the delete stop; swiping right has one, "Add a task". The strip behind the
card stays quiet until a stop is reached, each stop ticks once, letting go between stops closes the card again, and a second
finger landing calls the swipe off. Let go at the gold stop, the card closes over that same gold strip showing its new count.
Swept tasks go to Recently deleted, come back with Undo, and earn a clear on your own lists.

**Paging between lists.** The list that travels in beside the open one is drawn exactly as the real one will be (same header,
progress bar, colours and rows, and any words waiting in the "Add a thought" field with their Add button and date chip), so
nothing moves, fades or refills when it takes over. A second flick made before the first slide has settled is kept and played
as soon as it lands (a real flick, off a task: a swipe on one of the arriving list's tasks is not a page turn); a tap made in
that third of a second lands the list at once and goes to what it was aimed at; and after a nudge that is let go the next
touch does not have to wait for the glide back.

**Look and motion.** Every action for a screen sits in its top bar, top right (back on the left), so nothing is ever drawn over
the rows; the list's name has its own line underneath. On the Lists screen each list card is painted solid in its own colour (its text switches between white and near-black to stay
readable), with a ring
that fills as its tasks get done and its emoji, if it has one; above them sit today's count, the streak and a Today tile listing what is due or overdue (tap it for the agenda); a slow
drift of light moves behind. Each dark theme keeps its own background hue and its own light (Jewel: violet and sapphire; Velvet
Noir: cool black; Neon Arcade: midnight indigo with magenta and cyan; Aurora: polar teal with green and violet), so a warm list
colour never turns the room or frosted glass brown. Jewel is the default look. Task text is the largest and heaviest thing on screen. Sheets rise from the bottom edge and can be closed with the X, a Done/Cancel
button, a tap outside, Escape, or by dragging the handle (or, when it is scrolled to the top, the body) down. They never enter the
phone's status bar / Dynamic Island or home-indicator areas, and sit on top of the keyboard when it is open.

**Motion.** The whole app moves with one voice: five durations (110ms for a press, 160 for a small change and every small exit,
260 for something moving from A to B, 380 for a surface arriving, 600 for a bar or ring filling), a drawer curve for surfaces, and
two springs, one only where a finger let go and one only to confirm something done (`dist/motion.js` and the `--t-*`, `--ease-*`,
`--spring-*` tokens in the stylesheet). Everything a finger lands on answers as it lands, and lets go if the touch turns into a
scroll or a swipe. The app opens in the look and on the screen it was left on, its content rising in once, never a half-drawn
header or another theme first (with Match phone, in the phone's light or dark as it is now). Opening a list, its tile grows into the list's header and its name into the title; Back folds the
header into its tile while the other tiles stay still. Rows are kept from one redraw to the next, so only what changed moves: a
tapped task shows its tick for a beat and then leaves to its side while the rows close up beneath it, never drawn over another
task; "N done" and the header's count roll on. The edit tools, steps and the Done section open and close as one move; a typed date's
chip makes room by gliding the rows; a carried task or list lifts, knocks at each new slot and springs into place on top of its
neighbours; a repeating task ticks, holds and clears while its date rolls on. Sheets follow a finger from wherever they are, give a
little when pulled up, dim less as they come down, leave at the speed they were thrown, glide up with the keyboard and to a new
height (on a phone by moving and uncovering, their buttons held still); a task card opening for editing grows with its rounded
lower edge whole on every frame. The toast and the release hint arrive and leave; a second toast nudges the one already there and
changes its words in place only when they differ. A new theme dissolves in from the
old room's colour, the segmented controls slide one thumb, and a small dot beside the name shows sync waiting (only after 600ms)
or offline. Nothing waits on an animation, and every move can be turned round part-way. A tap restyles only what it touched:
keep page-wide `:has()` rules (such as `body:has(...)`) out of the stylesheet, because with one in place every small change
anywhere (a spark, a word read out) restyled every text and box on the page and tripled the time a tick took on a slow phone;
rolling numbers start once a redraw has measured, for the same reason. With Reduce Motion on, nothing slides,
scales or sweeps: screens swap at once, sheets and changes use short fades, a finished task shows its tick in place before it
fades, and celebrations are described instead of animated.

**Themes and sound packs.** Ten themes: Jewel, Velvet Noir, Neon Arcade, Aurora, Deep Sea, Blossom, Moonstone, Black Gold, Sunset
Lacquer and Light (plus Match phone). The four newest are made to be rewards, and each has something no other theme has. Deep Sea
is ultramarine water: daylight comes down in shafts from the surface, living light glows far below, and a list's header floats on
a line of cyan. Blossom is cherry-blossom pink on warm pearl, with petals in and out of focus and every card trimmed in pink. Moonstone is a silver-grey stone with a
band of light across it, and every open card is rimmed with one hairline that runs blue, lilac, sea-green and rose. Black Gold is
the only theme that takes the colour off a list's header: black lacquer, the title and the finished ticks in gold, and the list's
colour kept as three small lights (its dot, the bar that fills, the add button). A theme with its own room colour and accent keeps
them everywhere (selected text, search matches, chosen dates and icons, finished rows, sheet footers, the toast), so a warm list
never tints them brown or beige, and such a room takes no colour washes at all. As frosted glass, a banner never thins past 90%, so it
reads over the darkest header, and the pale reward themes and Black Gold keep their sheets nearly whole at 100%.
Settings → Sounds chooses one of five packs that voice every cue: Classic (the original), Glass, Wood, Arcade and Hush, the
quietest; choosing one plays a short phrase in it. One action is one cue: a sheet rising or being dismissed has the smallest sound
there is and gives way to whatever the action itself sounds (Create, Move, a date, Pick); a gesture reaching the point where
letting go acts plays one small arming tick per crossing; switches play a two-step toggle; a star has its own bright note; paging
sits a rung under adding a task; and every cue keeps to its rung of a loudness ladder that the tests read from the scheduled sound.
On Android the phone knocks with it: 6ms at a threshold or a new slot, 8 to 12 for a commit, 30 at the end of a Focus session.
Quiet mode silences every cue (the knocks stay). The grandest cue (the last done task swept from a finished list) ends on a
chord that is held for about a second and a half in every pack. The audio engine sleeps half a minute after the last cue and
wakes as the next finger lands.

**Task cards.** Settings → Task cards paints every task card in one style, whatever each list's colour: List colour (the
default), Candy, Ocean glass, Sunset, Mint, Midnight neon or Paper. Each style brings its own ink, so it keeps its contrast on every
theme and surface (measured). It is a per-device choice.

**Colours and icons.** Thirty list colours, from Garnet, Ruby and Coral through Tangerine, Marigold, Lemon and Butter to Emerald,
Lagoon, Sapphire, Navy, Amethyst, Cocoa, Onyx and Pearl. Each has its own lightness and strength rather than one shared shade, so no
two look alike and none turns brown on the dark themes. Opening a list paints its top bar in the list's colour, with a thin bar
that fills as tasks get done. Settings → Harmonise list colours recolours every list you own as Rainbow, Warm, Cool or Pastel in
one step, with Undo. Each list can also have an optional emoji, shown on its card, its title and in Focus.

**Typed dates and repeats.** Typing "dentist fri 3pm", "call mum tomorrow", "pay rent in 2 weeks" or "on 12/24" while adding a task
shows a date chip under the field; the task is added as "dentist" due Friday at 15:00. Tap the chip to keep the words as typed. In
the date sheet, Repeat can be Daily, Weekdays, Weekly or Monthly: finishing a repeating task counts it and brings it back on its next
date (the chip shows a ↻), with Undo.

**Stars and the app badge.** Star a task from its toolbar and it moves to the top of its list with a gold star and a soft glow;
Focus offers starred tasks first. On an installed app, the icon's badge shows how many open tasks are due today or overdue, where
the phone supports badges (iPhone home-screen app on iOS 16.4+, Android, desktop installs).

**Due dates and reminders.** Any task can have a date, optionally a time. The chip on the card says Today, Tomorrow, a weekday or
a date, turns red once it is overdue, and opens the date sheet. With a time and "Remind me", the server sends a real notification
at that time, even when the app is closed: Settings → Reminders turns them on for each device and can send a test. That needs an
account; on iPhone it works only in the home-screen app (iOS 16.4 or later). The notification's text is encrypted for that one
device before it leaves the server (RFC 8291); Apple's, Google's or Mozilla's push service carries only ciphertext.

**Streak.** Each day with at least one finished task extends the streak; it shows as a flame on the Lists screen and is celebrated
at 3, 7, 14, 30, 50 and 100 days. Finishing tasks in quick succession also sends a wave of light down the rest of the list.

**Surfaces.** Settings → Surfaces chooses Solid or Frosted glass with a Transparency slider (10 to 100%). Cards become translucent;
sheets and banners also blur what is behind them. Each surface has a floor it cannot go below, and a card being swiped or
dragged turns solid, so text and controls keep their contrast at every level (measured, see Verification).

**Settings** (sliders button in the Lists screen's top bar): Quiet mode (on: no sound effects), Theme (Jewel, Velvet Noir, Neon Arcade, Aurora, Sunset
Lacquer, Light, Match phone), Task cards, Surfaces, Text size, Reminders, Account, Backup and Recently deleted. Sounds are synthesized in the browser, play only in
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
| Due dates, typed dates, repeats, stars | Working, on every device and through sync. Typed dates are English only and apply to the add field and quick add, not Smart paste. |
| App icon badge | Built; set on each device from its own copy of the lists. **Not yet tried on a real phone.** |
| Reminders (push notifications) | Built and tested against the encryption standard's own example and a stand-in push service. Needs the one-time key setup below; **not yet tried on a real phone.** |
| Assistant endpoint (MCP) | Working at `/mcp`, protected by OAuth 2.1 with PKCE. Nineteen tools covering lists, tasks, steps, dates and Recently deleted. Tested with the official MCP client library. **Not tested with ChatGPT.** |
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

6. Reminders (optional): a notification signing key pair (VAPID). The public half goes in `wrangler.toml` as `VAPID_PUBLIC`
   (with `PUSH_SUBJECT`, the app's own https address); the private half only as a **Secret** named `VAPID_PRIVATE`. The
   `[triggers]` block in `wrangler.toml` runs the reminder check once a minute (well inside the free plan). Without the key, the
   app works as before and the Reminders setting says they are not set up.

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

With write access approved, the assistant can do what you do with lists and tasks every day. Every change goes through the
same steps the app uses, so it syncs to your devices and to anyone you share a list with.

| Tool | What it does |
| --- | --- |
| `list_lists` | Your lists in order, with colour, emoji and open and done counts. |
| `get_list` | One list's tasks in order, with stars, due dates (time, reminder, repeat) and steps. |
| `list_recently_deleted` | What was deleted in the last 30 days. |
| `add_task`, `edit_task` | Add a task, or change its text, date, time, reminder or repeat (day, weekday, week, month). |
| `complete_task` | Mark done or not done. A repeating task moves to its next date instead. |
| `star_task` | Star or unstar. Starring moves the task to the top, as in the app. |
| `move_task` | Reorder within a list, or move to another of your lists. |
| `delete_task`, `clear_done_tasks` | Move one task, or a list's finished tasks, to Recently deleted. |
| `add_step`, `edit_step`, `delete_step` | Add up to three steps, tick, untick, reword or remove one. |
| `create_list`, `edit_list`, `move_list` | Make a list, rename it, change its colour or emoji, reorder your lists. |
| `delete_list` | Move a list and its tasks to Recently deleted. Refused for your last list and for a list you are sharing. |
| `restore_deleted` | Bring a task or list back from Recently deleted. |
| `suggest_tidy_up` | Only queues merges or a new order for you to approve in the app. |

Read-only approval allows the first three only. Deleting always goes to Recently deleted, and the tool descriptions tell the
assistant to delete only when you ask. A time on a task needs your time zone (for example `Europe/London`) so the reminder
comes at the right moment; the assistant passes it with the time. The assistant cannot empty Recently deleted, share a list or
change who it is shared with, sign in, change your account, approve its own suggestions, or add to your trophies and streak.
It sees only your own lists, never one that someone else shares with you, so it cannot change those at all.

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

- `npm test`: 74 tests. Model (insert position, move, Recently deleted, cleared tally, steps, suggestions, list pointers), server (sign-up gate, lockout, two-device sync, retry safety, cross-account isolation, cross-site refusal, OAuth attack cases, revoke, sharing between two accounts including forged pointers and expiry, suggestions applied only on approval, the sharing table healing itself), and the official MCP client library end to end. Round 5 adds: twelve colours, list icons, due dates, the streak; Web Push
encryption reproducing RFC 8291's worked example byte for byte, a signed VAPID token, reminders sent once at their time and only
to their owner, the reminder index following moves, completions and deletions, and dead devices being forgotten. Round 6 adds: thirty colours with the picker and model in step, the typed-date reader (twenty phrases that must parse, fourteen that must not, such as "1/2 cup" or "mondays"), repeat dates across month ends and weekends, stars, and the assistant completing a repeating task. A 21-list, 205-task document in the previous version's shape is checked to load byte for byte and to change only where it is edited. Round 7 adds the assistant's full set of tools, each through the endpoint and through the official MCP client library: lists created, renamed, recoloured, reordered, deleted and restored; tasks starred, moved within and across lists, deleted, restored and cleared; steps; times turned into the right moment for a time zone, with the reminder index following; and refusals (an unknown colour or list, a guest's assistant on a shared list, deleting a shared or last list, a read-only connection). Clearing done tasks counts toward trophies once per sweep and never twice for an already-counted list. The motion round adds a loudness ladder for the sounds, read from the envelopes each cue schedules, in all five packs.
- `npm run test:e2e` (needs Playwright + Chromium): 103 scenarios at emulated iPhone and Android sizes with real one- and two-finger touch events, and at desktop size with mouse and keyboard. Everything the earlier versions tested (every gesture and its non-gesture twin, gesture conflicts, zoom, sound rules, trophies and finales, search, move, Recently deleted, safe areas, sheet dismissal, frame times with the processor slowed 4x, two phones syncing on one account, offline catch-up, the assistant flow), plus: steps by part-way swipe, chip, toolbar and keyboard, with the full swipe still deleting; Smart paste review, edit and undo; Focus sessions including the Reduce Motion version; the top-edge swipe (hint only at the edge, release, cancel, and scrolling / pull-to-add / swipes / paging unaffected); reward previews changing nothing; home-screen shortcut addresses; the old-shape 21-list document; the assistant's suggestions approved and dismissed across two phones; one list shared between two accounts on separate devices; and, new: every one of the thirty colours on every theme, typed dates, repeats, stars, the badge, the Today tile and Harmonise with Undo; renaming by holding the title or a list's name (and holding the card still reordering), tapping under the last task to add at the end, the two-stop list swipe and pull-up that clear done tasks and count them, and every finale previewed without choosing anything. Round 8 adds: the travelling list's header compared with the real one mid-drag (title, count, progress bar, buttons; three looks, with and without the island) and nothing animating at the hand-over; flicks in a row all counting; the pull-up sweep from a touch that starts at the end, from a scroll that arrives there mid-gesture and on a short list, with early release, un-arming, a cancelled touch, a second finger, editing, the top-edge swipe taking over, Reduce Motion, and its neighbours unaffected; the list swipe's magnetic stops with their labels and single ticks; the sweep pill, button and stops measured for contrast on six themes, solid and glass (lowest 4.8:1); Quiet mode; and the keyboard twins on the Lists screen. Also: fingers at real speeds (flicks at the end of a list, fast scrolls that overshoot it and stop, coarse test-rig flicks) never sweeping or arming while pulls that settle do; the browser's own scroll held off during a pull that began mid-scroll, and the same touch pulling again after coming back; the release with the Done section open watched frame by frame (never a bare screen, the list closing as one piece, the pill gone before the toast arrives); the Lists-screen sweep closing over the same gold strip and words; a second finger calling a list swipe off; and, while a list is still arriving, taps going through to it, task swipes and nudges turning no page, and unsent words travelling with the lists. The motion round adds: a sheet let go after a short drag settling once with nothing replayed, giving a little upward, and turned round either way; the tile becoming the header and back with nothing clipped or left behind and the other tiles never fading; rows kept as the same nodes across a redraw, Done rows moving one way only, a second toast never blinking the first, presses shown on touch-down and dropped on travel, a ticked step leaving the others still; launch in the saved look on the saved screen; and one cue each for moving, starring, picking and the Today tile. After its review: Back turned round by a tap on either tile with focus kept, a short swipe gliding home, a card following the mouse, the segmented thumb at 320 wide with every text size, a tap ticking the task it came down on, long frames per everyday move at 4x, a sheet changing height by transform and clip with its buttons held still, the editing card's lower edge on every frame, and Match phone opening light before the stylesheet arrives. `ONLY=<pattern>` runs a subset.
- Contrast is measured from rendered pixels, not from colour tokens: each scenario photographs the screen with and without its text and compares the text colour with what is really behind every glyph. Across six themes, Solid and Frosted glass at 10%, 55% and 100% transparency, at phone and desktop sizes, the lowest text contrast is 4.58:1 (on a solid list tile) and the lowest icon contrast 14:1; every one of the thirty colours keeps its tile text at 4.6:1 or more on all six themes and its list header at 4.9:1 or more; across the seven task card styles the lowest is 5.1:1 (the targets are 4.5:1 and 3:1).
- `tests/worker-smoke.mjs`: the same server in Cloudflare's local Workers runtime with a local D1 database (`npm run cf:dev`), including steps, suggestions and sharing.

Not verified, needs real hardware: iPhone Safari and Android Chrome themselves (the two-finger spread, whether Safari honours the zoom opt-out over the rows, the part-way swipe distance under a real thumb, the top-edge swipe's reach and how it sits with the status bar and Dynamic Island), how frosted glass looks and performs on a real phone GPU, long-pressing the installed icon for shortcuts (Android only; iOS has no such menu for web apps), how the sounds actually sound, screen readers, two real people sharing a list, and ChatGPT as the connected assistant.

## Layout

- `dist/` — the app. `model.js` (data rules, shared with the server), `store.js` (browser-local lists), `sync.js` (account copy and change queue), `sw.js` (offline shell).
- `server/app.js` — the whole server as one portable handler. `node.js` and `worker.js` are thin hosts for it.
- `server/push.js` — Web Push (message encryption and VAPID) with Web Crypto only, no library.
- `server/migrations/` — database schema for Cloudflare D1. `0002_shares.sql` adds the sharing table and `0003_reminders.sql` the reminder tables; the server also creates them on first use, so a deploy needs no manual step.
- `tests/` — all of the above.
