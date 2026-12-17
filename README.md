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
from a list's finale. A list finished from inside a session gets its small "all done" moment when the session closes.

**Sharing.** List options → Sharing invites one person to that one list with a link that works once and lasts seven days. Both
people can add, edit, complete, reorder and delete its tasks and steps; only the owner can rename, recolour or delete the list, and
either side can end it. The guest never receives any other list. An invitation also lets its holder create an account, so send the
link only to the person you mean.

**Assistant tidy-up.** A connected assistant can suggest merging duplicates or a new order. Suggestions change nothing: they wait
under "suggestions from your assistant" on the Lists screen, each showing exactly what would change, with Approve and Dismiss.
Merged-away duplicates go to Recently deleted, and an approval can be undone.

**Home-screen shortcuts.** Where the phone supports them (Android Chrome; not iOS), long-pressing the installed icon offers "Add to
Brain dump" and "Open pinned list". Pin a list with the switch in List options.

**Rewards.** One rule: finish tasks, then sweep them away; every task you sweep counts. The number is *tasks cleared*: the done
tasks you have swept, by pulling up at the end of a list, with the Sweep button, or at the sweep stop of a list on the Lists
screen. Nothing else earns or spends anything: no chance, no timers, nothing to buy. Finishing a list's last task earns nothing by
itself. It gets a small moment (a pop of sparks, the all-done sound, one light tap of the phone) and an invitation: "All done.
Pull up to sweep clean", with Sweep turned into the one coloured button on the screen. A sweep that leaves tasks open is quick: the
done rows leave in their wave, a "+N" travels to a small pill above the toast, which counts up ("137 cleared · 33 to Party
poppers"), and is gone in three seconds; tapping it opens Rewards. A sweep that leaves nothing open is a **clean sweep**, the big
moment: the swept rows are seen leaving, then the room's colour drains away and it dims (the noise turned down), and a card
arrives with the sound, whole and solid from its first frame, already saying "+N cleared"; on its held chord the total counts up,
the ring closes on the next reward and a soft light comes up behind the card, and as the count lands the chosen finale opens from
the ring. It leaves by itself or at a touch, and the toast and its Undo stay in reach above it. While a card is up, nothing
behind it can be reached (Tab stays on the card and the toast; to a screen reader the unlock card is a dialog), Back closes it
rather than leaving the screen under it, and focus comes back to where it was. Behind it the list waits as three rows of waves in the list's colour; as
the card leaves they die down to one still line, and the list says "All quiet". Rewards unlock at fixed totals, and a sweep that reaches one (or several: a first big sweep) is followed by one
card that shows them, with "Use it now" and "Later":

| Tasks cleared | Reward | | Tasks cleared | Reward |
| --- | --- | --- | --- | --- |
| 5 | Fireworks (finale) | | 300 | Arcade (sounds) |
| 15 | Glass (sounds) | | 400 | Shooting stars (finale) |
| 30 | Neon Arcade (theme) | | 520 | Blossom (theme) |
| 50 | Petal storm (finale) | | 650 | Hush (sounds) |
| 80 | Wood (sounds) | | 800 | Moonstone (theme) |
| 120 | Aurora (theme) | | 1,000 | Supernova (finale) |
| 170 | Party poppers (finale) | | 1,500 | Black Gold (theme) |
| 230 | Deep Sea (theme) | | every 500 after | a gold star beside the total |

Free from the start: the Confetti finale; Jewel, Velvet Noir, Sunset Lacquer, Light and Match phone; the Classic sounds. The
**Rewards** sheet (the ring button on the Lists screen, or the count beside the streak there, which answers each sweep) shows the
total in a ring that fills toward the next reward, clean sweeps, the streak, and the whole path: each reward with its total, in use, unlocked
(tap to use), next (with its progress) or locked. Every one has a Preview: a finale plays in the sheet, a sound
pack plays its phrase, a theme is put on for six seconds and taken off again (or sooner, with Stop). A preview chooses, earns and
stores nothing, and the sheet stays exactly where it was scrolled to (what a preview says is pinned to the sheet's frame, not put
into the part that scrolls). In Settings, themes and sound packs not yet earned wear a padlock and their total (on a sound pack, a tag
under its name), and choosing one says what unlocks it, with a link to the whole path. Each sweep's new total is also said to
screen readers. Everything here starts only from your own sweep, never from changes arriving from another device or the
assistant; Undo after a sweep puts back the tasks, both counts and anything put to use from its unlock card, and dismisses the
cards. With Reduce Motion the pill and the cards come and go by a short fade where they stand, numbers in place, and no finale is drawn. On Android the phone
taps once for a sweep and in a short pattern for a clean sweep or an unlock (iPhone browsers have no vibration). The counts are
stored with the lists (in a `tally` field that earlier versions of the app leave alone), so they follow the account; a guest's
sweep of a shared list tidies it and earns nothing. A task is counted once: brought back from Recently deleted and swept again, it
adds nothing. If a sync counts a sweep for less than this device did (another device added a task to the list first, or swept it
at the same time; or another tab of the browser saved an older copy), the total corrects itself and anything put to use from
that sweep's card is taken back. Copying the lists kept
in a browser into an account copies the lists, not their tasks cleared: while signed in, the account's own total applies (the
copy dialog says so).
*Coming from an earlier version:* each list cleared the old way counts as five tasks cleared and one clean sweep; the theme, sound
pack and finale a device was using when it first runs this version stay unlocked on that device for good; trophies and the
Balloons finale are gone (a saved choice of Balloons plays Confetti). Finishing tasks within about three seconds
of each other climbs a scale and shows a ×2, ×3… counter.

**Renaming and adding.** Hold a list's title (inside the list) or its name on the Lists screen: the name lifts and becomes a field
with the old name selected; Done saves it with Undo, Escape keeps it. Holding anywhere else on a list card still picks it up to
reorder. With a mouse, double-click the name. Tapping the empty space under the last task opens a new task card at the end.

**Sweeping done tasks.** Inside a list, keep pulling up once the list is at its end: it follows the finger (1:1 at first, then
more and more firmly) and a pill rises from the bottom edge, "Pull up to sweep N done". At a firm stop it turns to the accent
colour and says "Release to sweep N done", with the arming tick (the smallest sound there is) and one of the phone; let go there and the done tasks are swept,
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
Swept tasks go to Recently deleted, come back with Undo, and each one counts as a task cleared on your own lists (see Rewards).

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
lower edge whole on every frame. The toast, the release hint, the streak banner, a sweep's pill and the note on the Rewards
sheet arrive and leave; a second toast (or note) nudges the one already there and changes its words in place only when they
differ. A sweep's cards fade and settle back as they go, and one still leaving turns round if the next card follows it; a
finale called off by Undo fades where it is. The run counter lands with a bounce each time it climbs. A new theme dissolves in from the
old room's colour, the segmented controls slide one thumb, and a small dot beside the name shows sync waiting (only after 600ms)
or offline. Nothing waits on an animation, and every move can be turned round part-way. A tap restyles only what it touched:
keep page-wide `:has()` rules (such as `body:has(...)`) out of the stylesheet, because with one in place every small change
anywhere (a spark, a word read out) restyled every text and box on the page and tripled the time a tick took on a slow phone;
rolling numbers start once a redraw has measured, for the same reason. With Reduce Motion on, nothing slides,
scales or sweeps: screens swap at once, sheets and changes use short fades, a finished task shows its tick in place before it
fades, and celebrations are described instead of animated.

**Themes and sound packs.** Ten themes: Jewel, Velvet Noir, Neon Arcade, Aurora, Deep Sea, Blossom, Moonstone, Black Gold, Sunset
Lacquer and Light (plus Match phone). Six of them are rewards (see Rewards for the totals); the four newest each have something no other theme has. Deep Sea
is ultramarine water: daylight comes down in shafts from the surface, living light glows far below, and a list's header floats on
a line of cyan. Blossom is cherry-blossom pink on warm pearl, with petals in and out of focus and every card trimmed in pink. Moonstone is a silver-grey stone with a
band of light across it, and every open card is rimmed with one hairline that runs blue, lilac, sea-green and rose. Black Gold is
the only theme that takes the colour off a list's header: black lacquer, the title and the finished ticks in gold, and the list's
colour kept as three small lights (its dot, the bar that fills, the add button). A theme with its own room colour and accent keeps
them everywhere (selected text, search matches, chosen dates and icons, finished rows, sheet footers, the toast), so a warm list
never tints them brown or beige, and such a room takes no colour washes at all. As frosted glass, a banner never thins past 90%, so it
reads over the darkest header, and the pale reward themes and Black Gold keep their sheets nearly whole at 100%.
Settings → Sounds chooses one of five packs that voice every cue: Classic (the original), Glass, Wood, Arcade and Hush, the
quietest; choosing one plays a short phrase in it. One action is one cue: a sheet rising or being dismissed (and a sweep's card
sent away by a touch, Later, Escape or Back) has the smallest sound there is and gives way to whatever the action itself sounds
(Create, Move, a date, Pick); a sweep sounds once, whichever way it is made, and its card adds only the sound of a reward reached; a gesture reaching the point where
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
| Accounts | Working. Username + password; sign-up needs the setup code, or an invitation to a shared list, unless open sign-up is switched on. Change password, recovery code, sign out everywhere and in-app deletion: see Accounts and store readiness. |
| Sync across devices | Working. Devices on one account see each other's changes within about 8 seconds while in use (30 when left idle); offline changes queue and send later. |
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
change who it is shared with, sign in, change your account, approve its own suggestions, or add to your tasks cleared and streak.
It sees only your own lists, never one that someone else shares with you, so it cannot change those at all.

**ChatGPT:** not verified. OpenAI's documentation could not be reached from the build environment. Public descriptions say
ChatGPT's developer mode accepts remote MCP servers that use OAuth with discovery and client registration, which is what this
server implements, and that availability depends on your plan. Treat that as a lead, not a fact, until you have added the
connector in your own ChatGPT and seen it list and add a task. If your plan has no custom connectors, nothing here can change that.

## Accounts and store readiness

Both app stores expect an app that offers accounts to let people delete them from inside the app, and to have a privacy policy and a
support page. All of it is built, and none of it changes how an existing account, session, list, share, reminder or assistant
connection works.

**Manage account** (Settings → Account, once signed in): Change password (other devices are signed out, this one stays; "Show"
lets the new password be read before it is set), Recovery code (makes a new one), Sign out on this device, Sign out everywhere
(every device, this one included; assistants stay connected), and Delete account….

**A device that has been signed out** (from elsewhere: a password change, Sign out everywhere, a deleted account, or a sign-in
that ran out) keeps showing the lists it had, because nothing can clear a device from afar, and the sheets say so. Settings →
Account then says whose lists they are and offers three ways on: sign in again, "Keep these lists on this device" (they become
the browser's own lists, with no account) or "Remove them from this device" (after a confirmation that says this may be the only
copy). Signing in as a different account is refused until one of those is chosen, so a signed-out account's lists are never
thrown away without a word. The same holds when the browser's session turns out to belong to a different account (signed in by
another door, such as an assistant's consent page): sync names the account whose lists it holds (`x-quiet-user`), the server
answers 401 instead of handing over the other account's lists, and edits waiting on the device stay queued for their own account.

**Deleting an account** asks for the password, then removes from the server, at once: the account, its sessions, its lists, its
recovery code, reminders and notification addresses, assistant connections with their tokens, lists it shared (the guest loses the
list exactly as when sharing is stopped), invitations nobody used, and its place on lists other people shared with it (those lists
stay with their owners). A wrong password deletes nothing and counts toward the same lockout as sign-in. On the device, the
account's own lists stay as a local copy with no account; lists the browser held from before signing in are kept beside them.
That differs from signing out, which removes the account's lists from the device and shows the browser's earlier ones. Other
devices are signed out and keep the copy they already had, with the choices described above.

The lists to keep are written to the device (`quiet-list-kept`) before the delete request is sent. If the answer never arrives
(a dropped connection, the app closed mid-request), the app asks the server who it is signed in as; once the session is gone,
at that moment or the next time the app opens, it takes the lists as its own and says the account is deleted. The copy is cleared
only when the deletion is known to have happened or, ten minutes or more later, known not to have. Also removed with the account:
an assistant app's registration that no other account uses, and a guest's pointer to a list the account shared, even when that
pointer was the guest's only list (they are given an empty list of their own).

**Recovery code.** A new account is shown a code once (four groups of five characters, with no look-alike letters). "Forgot
password?" on the sign-in form takes the username, the code and a new password; it signs in, ends every other session, disconnects
every assistant (recovery is the way back in when someone else may know the old password) and gives a fresh code, because each
code works once. The server keeps only a salted hash, in a `recovery` table that is created on first use.
Without the code a password cannot be reset: there is no email on file to prove who is asking. Accounts made before this version
have no code until their owner makes one under Manage account. While a code is on screen the sheet has one way out, "I have
saved it": a tap outside, Escape, the back gesture and a swipe down are all refused, and if the browser closes the sheet anyway
the same code is shown again.

**Open sign-up** is off unless the Worker variable `OPEN_SIGNUP` is exactly the text `1` (in `wrangler.toml`, `OPEN_SIGNUP = "1"`; a
boolean `true` or a number leaves it closed). While it is off, accounts need the setup code or
an invitation, as before. While it is on, anyone can create an account without a code, limited to 5 new accounts an hour per
address and `SIGNUP_DAILY_CAP` a day for the whole server (the form says "try again tomorrow" after that). Both limits count
every new account made while sign-up is open, invitations included (an invitation lasts a week, so it can wait a day), and a
place is taken before the slow password work, so sign-ups sent in one burst cannot all get in. `SIGNUP_DAILY_CAP=0` means no
new accounts today; a value that is not a number means the default.

**Limits and addresses.** Every per-address limit treats an IPv6 network (a /64, which is what one home or phone connection is
given) as one address. Password and recovery-code attempts are counted before the slow hashing and uncounted when they turn out
right, so a successful sign-in leaves no counter behind. A sign-in only gets a session while the password it was checked against
is still the account's, which closes the gap in which someone holding an old password could stay signed in through a password
change, a recovery or a deletion. Names, passwords and codes must arrive as text; anything else is refused with 400.

**Pages.** `privacy.html`, `support.html` and `delete-account.html` are served signed out, in the app's look, under the same strict
headers, and are kept for offline use. Cloudflare answers them at `/privacy`, `/support` and `/delete-account` (the `.html`
addresses redirect there); give the stores those addresses. Settings ends with an About group: version, Privacy, Support and, when
signed in, Delete account. `delete-account.html` links to `/?settings=account#overview`, which opens the app at Settings →
Account. Pages opened from Settings replace one another in the browser history and return to Settings → About on the Lists
screen, so the phone's own Back never lands on a page already left.

**Polite sync.** An open, signed-in app asks the server for changes every 8 seconds while someone is using it (a touch, key or
click in the last minute), every 30 seconds after that, and not at all while hidden or offline. It looks once straight away when
it comes back on screen, regains focus, comes back online, or a push message arrives. Changes made on the device are still sent
at once. An untouched open app makes about 120 requests an hour instead of 450. When the server answers changes with an error or
"busy" (5xx, 408, 409, 429), they are tried again after 2 seconds, then 4, doubling to a minute (or after the server's
`Retry-After`, up to ten minutes), and never from a hidden tab; showing the app again tries once. Signing out or sharing a list
still sends at once. The account actions (password, recovery code, sign out everywhere, delete, assistant connections, sharing,
reminders) name the account on screen with `x-quiet-user` too, so a sheet left open while another tab signed in to a different
account is refused and acts on nobody.

| Worker variable | Default | What it does |
| --- | --- | --- |
| `OPEN_SIGNUP` | unset (closed) | `1` lets anyone create an account without the setup code. |
| `SIGNUP_DAILY_CAP` | `300` | New accounts allowed per day while sign-up is open, invitations included. `0` allows none. |
| `CONTACT_EMAIL` | unset | Shown on the three pages. Unset, they say "Contact details will be added before the public launch." |
| `ASSET_LINKS` | unset | JSON served at `/.well-known/assetlinks.json` for an Android app (below). Unset or malformed: 404. |

The Node host reads the same names from the environment. New routes: `POST /api/account/delete { password }`,
`POST /api/account/password { current, next }`, `POST /api/account/signout-all`, `POST /api/account/recovery { password }`,
`POST /api/recover { username, code, newPassword }`, `GET /api/meta` (public: `{ contact, signup }`), and
`GET /.well-known/assetlinks.json`. `GET /api/session` now also says `signup: "open" | "code" | "invite"`.

**Android app link.** An Android wrapper (Trusted Web Activity) is tied to the site by a Digital Asset Links file. Once the
package exists, set `ASSET_LINKS` to one line of JSON with your own package name and the SHA-256 fingerprints of the Play
app-signing key and the upload key (the Play Console lists both under its app signing page):

```json
[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"your.package.name","sha256_cert_fingerprints":["AA:BB:…"]}}]
```

**Before submitting to a store:** set `CONTACT_EMAIL`; add the name of the developer or company to `dist/privacy.html` (the stores
match it against the listing); check the two statements about database backups in `privacy.html` and `delete-account.html`
against the host's current retention; switch `OPEN_SIGNUP` on when the public may come in; and fill `ASSET_LINKS` for Android.
The database upgrade needs no manual step, though `npx wrangler d1 migrations apply quiet-list` keeps the migration record tidy.

## How the security works

- List data sits in one database row per owner. The only code that touches it takes the owner from a verified session or token, never from the request. Tests try to cross accounts through every endpoint and tool.
- A shared list stays in its owner's row. The guest's row holds only a pointer; the server checks the share on every read and write, lets the guest use task-level changes only, and stores invitation codes only as hashes (single use, seven days).
- Passwords: salted PBKDF2-SHA256, 12-character minimum, lockout after repeated failures. Session and assistant tokens are random and stored only as hashes.
- Session cookie: HttpOnly, SameSite=Lax, Secure on HTTPS. Changes require a same-origin request; page scripts cannot read the cookie.
- No secrets in the browser bundle or this repository. `.dev.vars` (local test value only) and `data/` are git-ignored.
- OAuth: PKCE required, exact return-address match, single-use codes, rotating refresh tokens, one-hour access tokens, per-connection revoke.
- Strict Content-Security-Policy; no third-party requests (the font is served by the app).
- Account deletion takes the account's id only from the verified session, and every statement in it is keyed to that id; a test deletes one of three linked accounts and compares every table row by row. A recovery attempt answers a wrong code, an unknown username and an account without a code identically, and is throttled per name and per address like sign-in. Counters that have run out are deleted, so no address lingers in the database.
- Not done: two-factor sign-in, encryption of list text at rest beyond what the host provides, an independent security review.

## Sync behaviour to know about

- Each device keeps a copy so the app opens instantly and works offline. Signing out removes that copy from the device.
- If two devices edit the same item's text while apart, the later one to reach the server wins. Different items never conflict.
- Deleting with Undo on screen is not sent until the Undo offer disappears (about 7 seconds).
- Other devices pick changes up within about 8 seconds while someone is using them, 30 when left idle, and at once on returning to the app (polling, not push; hidden or offline apps do not ask).

## Verification

```bash
npm test
```

```bash
npm run test:e2e
```

- `npm test`: 124 tests. Model (insert position, move, Recently deleted, tasks cleared, steps, suggestions, list pointers), server (sign-up gate, lockout, two-device sync, retry safety, cross-account isolation, cross-site refusal, OAuth attack cases, revoke, sharing between two accounts including forged pointers and expiry, suggestions applied only on approval, the sharing table healing itself), and the official MCP client library end to end. Round 5 adds: twelve colours, list icons, due dates, the streak; Web Push
encryption reproducing RFC 8291's worked example byte for byte, a signed VAPID token, reminders sent once at their time and only
to their owner, the reminder index following moves, completions and deletions, and dead devices being forgotten. Round 6 adds: thirty colours with the picker and model in step, the typed-date reader (twenty phrases that must parse, fourteen that must not, such as "1/2 cup" or "mondays"), repeat dates across month ends and weekends, stars, and the assistant completing a repeating task. A 21-list, 205-task document in the previous version's shape is checked to load byte for byte and to change only where it is edited. Round 7 adds the assistant's full set of tools, each through the endpoint and through the official MCP client library: lists created, renamed, recoloured, reordered, deleted and restored; tasks starred, moved within and across lists, deleted, restored and cleared; steps; times turned into the right moment for a time zone, with the reminder index following; and refusals (an unknown colour or list, a guest's assistant on a shared list, deleting a shared or last list, a read-only connection). Round 8 (rewards, 85 tests in all): a sweep counts every done task it takes and a clean sweep when nothing is left open, and a swept task brought back from Recently deleted is never counted again; nothing is counted for an empty sweep, for finishing a list, or on a list only shared with you; the old award from cached apps is accepted and changes nothing; old documents (`stats: { cleared: 9 }`) are stored byte for byte and read as 45 tasks cleared and 9 clean sweeps; a document written by this version keeps its tallies through every write the previous version's model makes (it is kept in the tests for that); every stats write keeps every field and stops at the cap; Undo restores tasks and counts with and without an account; and the ladder itself (fifteen rungs at their totals, every theme and sound pack either free or on it, what is kept from before, the stars past the last rung). The motion round adds a loudness ladder for the sounds, read from the envelopes each cue schedules, in all five packs.
- `npm run test:e2e` (needs Playwright + Chromium): @@E2E@@ scenarios at emulated iPhone and Android sizes with real one- and two-finger touch events, and at desktop size with mouse and keyboard. Everything the earlier versions tested (every gesture and its non-gesture twin, gesture conflicts, zoom, sound rules, rewards and finales, search, move, Recently deleted, safe areas, sheet dismissal, frame times with the processor slowed 4x, two phones syncing on one account, offline catch-up, the assistant flow), plus: steps by part-way swipe, chip, toolbar and keyboard, with the full swipe still deleting; Smart paste review, edit and undo; Focus sessions including the Reduce Motion version; the top-edge swipe (hint only at the edge, release, cancel, and scrolling / pull-to-add / swipes / paging unaffected); home-screen shortcut addresses; the old-shape 21-list document; the assistant's suggestions approved and dismissed across two phones; one list shared between two accounts on separate devices; and, new: every one of the thirty colours on every theme, typed dates, repeats, stars, the badge, the Today tile and Harmonise with Undo; renaming by holding the title or a list's name (and holding the card still reordering), tapping under the last task to add at the end, the two-stop list swipe and pull-up that sweep done tasks and count them, and every finale previewed without choosing anything. Round 8 adds: the travelling list's header compared with the real one mid-drag (title, count, progress bar, buttons; three looks, with and without the island) and nothing animating at the hand-over; flicks in a row all counting; the pull-up sweep from a touch that starts at the end, from a scroll that arrives there mid-gesture and on a short list, with early release, un-arming, a cancelled touch, a second finger, editing, the top-edge swipe taking over, Reduce Motion, and its neighbours unaffected; the list swipe's magnetic stops with their labels and single ticks; the sweep pill, button and stops measured for contrast on six themes, solid and glass (lowest 4.8:1); Quiet mode; and the keyboard twins on the Lists screen. Also: fingers at real speeds (flicks at the end of a list, fast scrolls that overshoot it and stop, coarse test-rig flicks) never sweeping or arming while pulls that settle do; the browser's own scroll held off during a pull that began mid-scroll, and the same touch pulling again after coming back; the release with the Done section open watched frame by frame (never a bare screen, the list closing as one piece, the pill gone before the toast arrives); the Lists-screen sweep closing over the same gold strip and words; a second finger calling a list swipe off; and, while a list is still arriving, taps going through to it, task swipes and nudges turning no page, and unsent words travelling with the lists. Rewards: finishing a list (its small moment, the invitation, nothing earned); a sweep with tasks left open (the pill above the toast counting up from the old total, no finale, a tap on it opening Rewards, gone in under four seconds, Undo); a clean sweep (the swept rows seen before the room dims, the card, the chosen finale, both counts, its own sound and pattern, the toast's Undo in reach above the dimming, the waves settling into "All quiet" as the card leaves, Undo while the card is still up); reaching a reward (the unlock card, Use it now, Later, and Undo taking the new look back) and a first big sweep unlocking three on one card; the same moments from the Lists screen; the Rewards sheet on phone and desktop (the path and each rung's state, no trophies anywhere); previews choosing and storing nothing, a previewed theme going back by itself, and the sheet not moving by a pixel with or without the browser's scroll anchoring; locked themes and sound packs in Settings; choices kept from before rewards had totals; the gold star past the last rung; all of it with Reduce Motion; a clean sweep on one phone arriving on the other as a number only; sweeps in a row from the Lists screen, a reward reached by the first still getting its card, once; the clean-sweep card solid and whole from its first frame and the finale waiting for its count; the all-done mark coming up only as the finished row clears it; a card holding the room on phone and desktop (Tab stays on it, Back closes it, focus comes back, the list's waves hidden beside it); a sweep that came to less elsewhere taking back what was put to use from it; a 320px phone at the largest text size (the pill above a two-line toast, three rewards on one card with both buttons in sight, totals inside their rings, the path wrapping only between phrases, the preview note clear of the last reward, the lock tags clear of the names); and every reward surface measured for contrast in all ten themes, solid and frosted glass at 100%, with a warm list open (lowest 5.4:1 over 1,124 measurements; a list at rest 6.4:1). The motion round adds: a sheet let go after a short drag settling once with nothing replayed, giving a little upward, and turned round either way; the tile becoming the header and back with nothing clipped or left behind and the other tiles never fading; rows kept as the same nodes across a redraw, Done rows moving one way only, a second toast never blinking the first, presses shown on touch-down and dropped on travel, a ticked step leaving the others still; launch in the saved look on the saved screen; and one cue each for moving, starring, picking and the Today tile. After its review: Back turned round by a tap on either tile with focus kept, a short swipe gliding home, a card following the mouse, the segmented thumb at 320 wide with every text size, a tap ticking the task it came down on, long frames per everyday move at 4x, a sheet changing height by transform and clip with its buttons held still, the editing card's lower edge on every frame, and Match phone opening light before the stylesheet arrives. `ONLY=<pattern>` runs a subset.
- Contrast is measured from rendered pixels, not from colour tokens: each scenario photographs the screen with and without its text and compares the text colour with what is really behind every glyph. Across six themes, Solid and Frosted glass at 10%, 55% and 100% transparency, at phone and desktop sizes, the lowest text contrast is 4.58:1 (on a solid list tile) and the lowest icon contrast 14:1; every one of the thirty colours keeps its tile text at 4.6:1 or more on all six themes and its list header at 4.9:1 or more; across the seven task card styles the lowest is 5.1:1 (the targets are 4.5:1 and 3:1).
- `tests/worker-smoke.mjs`: the same server in Cloudflare's local Workers runtime with a local D1 database (`npm run cf:dev`), including steps, suggestions and sharing.

- Round 8 (accounts and store readiness) adds 25 unit tests in `tests/account.test.mjs` and `tests/sync.test.mjs`: deletion checked table by table against two other linked accounts; wrong password; password change; sign out everywhere; recovery (once only, indistinguishable failures, throttling); open sign-up on and off with its limits; a database built from the previously deployed tables upgraded in place with nothing lost; the meta and asset-link routes; the polling schedule on a fake clock; and which lists stay on a device after deletion. Two more browser scenarios walk the whole account life on a phone (code shown once, change password, sign out everywhere, recover, delete, lists still on the device, no row left on the server), measure every new screen's contrast on six themes and two surfaces (lowest 5.4:1) and the three pages in both looks (lowest 6.4:1), and open the pages at 390 and 320 px, from Settings and back, and offline. The Worker smoke test covers the same routes in the Workers runtime, where deletion runs as one database batch.
- After two independent reviews of that work, ten more unit tests (35 in the two files, 96 in `npm test`) and one more browser scenario pin what was fixed. Races are made to happen every time, not sometimes, by a test database that holds chosen statements at a gate: forty sign-ups at once make five accounts, forty password guesses reach eight password checks, and a sign-in that has read the old password hash gets no session once the password has changed, been recovered or the account is gone. Also: invitations counting toward both limits while sign-up is open; an IPv6 /64 as one address; the daily cap of 0; text-only names, passwords and codes; a guest who held nothing but a shared list; the tables to check read from the database itself; and the statements on the three pages matched against what the server does. In the browser: the recovery code survives a tap outside, Escape pressed repeatedly, a swipe down and a forced close; a deletion whose answer is lost still leaves the lists on the device (connection dropped, server unreachable afterwards, app closed mid-request); a device signed out from elsewhere offers Keep or Remove, refuses a different sign-in until one is chosen, and keeps its contrast in all six themes; and a session in the same browser that belongs to a busier account neither replaces the held lists nor receives their waiting edit.
- A security check after that found a sheet left open while another tab signed in to a different account (same password) could delete that other account, sync re-sending about 17 times a second (hidden tabs too) while the server answered errors, requests in flight during a deletion re-creating rows for the deleted account, a recovery code lost to a reload, recovery leaving assistants connected, and a boolean `true` opening sign-up. Three more unit tests (38 in the two files, 99 in `npm test`) pin the fixes: every write a request in flight can make (recovery code, invitation, joining a list, reminder, assistant approval, code exchange, token refresh) is stopped at the moment of deletion and checked to leave nothing behind and no list shared with nobody; the retry schedule on a fake clock (2 s doubling to a minute, Retry-After, nothing while hidden, one try on coming back, sent at once on purpose or back online); and recovery cutting assistants off. In the browser: two tabs of one browser, the second signing in to another account, while the first has a Delete account or Change password sheet open (refused, nothing sent once the first tab knows); a reload asks before throwing an unsaved recovery code away; and a server answering 503 is tried twice in three seconds, not fifty. The Worker smoke test adds the refused request naming another account, a token refresh, recovery cutting off an assistant, and a fresh invitation link replacing an unused one.

Not verified, needs real hardware: iPhone Safari and Android Chrome themselves (the two-finger spread, whether Safari honours the zoom opt-out over the rows, the part-way swipe distance under a real thumb, the top-edge swipe's reach and how it sits with the status bar and Dynamic Island), how frosted glass looks and performs on a real phone GPU, long-pressing the installed icon for shortcuts (Android only; iOS has no such menu for web apps), how the sounds actually sound, screen readers, two real people sharing a list, and ChatGPT as the connected assistant.

## Layout

- `dist/` — the app. `model.js` (data rules, shared with the server), `store.js` (browser-local lists), `sync.js` (account copy, change queue and the polling rhythm), `account.js` (manage account, recovery code, deletion, About), `sw.js` (offline shell). `privacy.html`, `support.html` and `delete-account.html` share `pages.css` and `pages.js`.
- `server/app.js` — the whole server as one portable handler. `node.js` and `worker.js` are thin hosts for it.
- `server/push.js` — Web Push (message encryption and VAPID) with Web Crypto only, no library.
- `server/migrations/` — database schema for Cloudflare D1. `0002_shares.sql` adds the sharing table, `0003_reminders.sql` the reminder tables and `0004_recovery.sql` the recovery-code table; the server also creates them on first use, so a deploy needs no manual step.
- `tests/` — all of the above.
