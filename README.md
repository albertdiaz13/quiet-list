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
| Bring lists from another app | — | Settings → Lists → Bring your lists: choose a file or paste a list, look it over, bring it in; one Undo takes the whole import back |

**First run: Start here.** A new device (nothing saved, no account) opens straight into one real list, *Start here*, with five
tasks that each teach one gesture: swipe right to finish, tap + or pull down to add, hold and drag to reorder, swipe left for
more, and pull up from the bottom to sweep. Any task can be finished any way (its circle works too). With a mouse and no touch
screen the five use a mouse's words ("Drag me right to finish", "Type above or press N to add your own", "Drag my handle to
reorder", "Drag me left for more", "All done? Press Sweep clean") and no finger hints play; each teaching task also tells a
screen reader what does the same without the gesture (its circle, Add a thought, Alt with an arrow, S for steps, the Sweep
button). On a touch screen each teaching task plays one small hint, once: a soft finger dot and a short nudge of the row, or of
the list for the pulls, which also bring up what a real pull shows ("Pull to add", or the sweep's pill). A hint waits until the
list has settled and no finger is resting on the screen, is never shown for a finished task, and after one plays the next waits
until the person has done something (the sweep's hint until something is done); a touch landing mid-hint stops it and whatever
moved goes home in 140ms. With Reduce Motion nothing moves: each teaching task carries a small still arrow instead. "Swipe me left
for more" cannot be deleted by an overshoot: its left swipe holds at the steps stop and opens its steps. Sweeping the five is the
first clean sweep and reaches the first reward (Fireworks, at 5): the finale, then the unlock card. If the person added a task
of their own (the second task asks for that) and left it open, the sweep that takes the last teaching task still ends Start here
with the same card and finale, titled "You've got it" with "What you added is still on the list" (it counts as a sweep, not a
clean sweep). Then come three next steps, under "All quiet" or under the person's own open tasks: **Make your first list** ("Make
a new list" once there is one), **See an example** (adds the sample lists that have tasks in them, Brain dump, Weekend and
Someday, skipping any already there and hidden when all are; Undo takes them away) and **Bring your lists**. There is no
sign-in, notification or rating prompt and no tour, and nothing on the Lists screen mentions accounts until Settings or List
options has been opened once. A new phone that opens an invitation still gets the join sheet and lands in the shared list. Any
saved data (lists, preferences, a look or an account) means the app opens as before. Untouched, Start here is not stored (as the
sample lists were not), so signing in on a new phone does not offer to copy it; its ids are kept in the preferences so the same
list comes back on the next launch. **Settings → About → Replay the welcome** never makes a second Start here: if it is still
there it moves to the top, its teaching tasks open again (any swept or deleted come back first, from Recently deleted as they
were, so the ones already swept are tidied away again without counting a second time; only one gone from Recently deleted too
is written anew) and its hints start over, with Undo putting it back as it was. If it was deleted and is still in Recently
deleted, it comes back from there with its teaching tasks as they were; only if it has gone from there too is a new one put at
the top, beside whatever is there, and once the first five have been counted by a sweep, the new five are marked as counted
already, so replaying is never a way to earn the same clean sweep again. The single-file preview keeps its sample lists and
offers the same next steps, without See an example.

**How the gestures stay apart.** One finger: a sideways touch that starts in the strip near either side of the screen (from 24px
to about 15% of its width) switches list, even on a task; a touch that starts on the middle of a task belongs to that task; a
sideways touch that starts anywhere else switches list; every touch commits to one direction in its first 10px, so a vertical drag only scrolls or pulls.
Touches that start within 24px of the screen edge are left to the phone's own back gesture. Two fingers: only a vertical spread
with the gap between two rows under it inserts; a pinch-in, a sideways stretch or two fingers moving together do nothing. The
moment a second finger lands, no one-finger gesture can start.

**Double taps.** On a phone, a second tap that lands within 0.4 s of the first one lifting, within 30px of it and on a different
control is taken as the second half of a double tap and ignored, so it never lands on what the first tap brought in (a list
opening, a draft starting under the last task, Settings or Rewards rising). When it lands on the same kind of control (the next
task's circle, slid up under the finger) the window is 250ms from lift to the next touch: a thumb's habitual double tap on a
circle ticks only that task, while a quick run on one spot, about three taps a second on the top circle, ticks a task for every
tap. The window runs from the last tap that
counted, so a fast rhythm loses at most every other tap, never a run of them. Tapping the same control twice still counts twice,
so a toggle can be turned on and off again, and a mouse is never affected.

**Zoom.** The browser's two-finger zoom is switched off over the task and list rows only, so the spread gesture can work there.
It is still available on the title area and the rest of the screen, the phone's own zoom and text-size settings are untouched,
and Settings has a Text size control. Page zoom is never disabled globally.

**Steps.** A left swipe now has two stages. Let go between 40px and the old delete distance and the task opens its steps; the
mark under the card is a neutral steps icon until the delete distance is reached, where it turns red exactly as before. Each stop
plays the arming tick once per crossing, the steps stop with a light knock of the phone and the delete stop with a firmer one.
Ticking a step never completes the task. Steps travel with the task (move, sync, backup, Recently deleted).

**Focus.** A session holds one to three tasks (three whenever three are open). It survives closing the app; the target button shows
a dot while one is running. Finishing the last task plays its own celebration (rings of light and a three-note figure), different
from a list's finale. A list finished from inside a session gets its small "all done" moment when the session closes.
A card with a long task grows and the cards scroll, the edge with more beyond it fading; the tick stays beside the words inside
the card, during the session and on its complete screen. Over 56 characters the type steps down one size, and once more on a
phone 700px tall or less. Under each task the list's name shortens with an ellipsis while the step count stays whole, and End
session and Back to lists always share one row (only the largest text on a 320px phone splits a label over two lines).

**Sharing.** List options → Sharing invites one person to that one list with a link that works once and lasts seven days. Both
people can add, edit, complete, reorder and delete its tasks and steps; only the owner can rename, recolour or delete the list, and
either side can end it. The guest never receives any other list. An invitation also lets its holder create an account, so send the
link only to the person you mean. Inside the iPhone shell (`store/ios`) the link is built on the real server's address
(`window.QuietNative.server`), everywhere else on the site's own (`siteAddress()` in `dist/app.js`).

**Assistant tidy-up.** A connected assistant can suggest merging duplicates or a new order. Suggestions change nothing: they wait
under "suggestions from your assistant" on the Lists screen, each showing exactly what would change, with Approve and Dismiss.
Merged-away duplicates go to Recently deleted, and an approval can be undone.

**Home-screen shortcuts.** Where the phone supports them (Android, and desktop installs; not iPhone or iPad), long-pressing the
installed icon offers "Add a task" (it opens Brain dump, or the first list, ready to type; still `./?shortcut=add`) and "Open
pinned list". Pin a list with the switch in List options, which is offered
only there: not on iPhone or iPad (browser, Home Screen or the shell), and not in the single-file preview, which installs nothing.

**Rewards.** One rule: finish tasks, then sweep them away; every task you sweep counts. The number is *tasks cleared*: the done
tasks you have swept, by pulling up at the end of a list, with the Sweep button, or at the sweep stop of a list on the Lists
screen. Nothing else earns or spends anything: no chance, no timers, nothing to buy. Finishing a list's last task earns nothing by
itself. It gets a small moment (a pop of sparks, the all-done sound, one light tap of the phone) and an invitation: "All done.
Pull up to sweep clean", with Sweep turned into the one coloured button on the screen. A sweep that leaves tasks open is quick: the
done rows leave in their wave, a "+N" travels to a small pill above the toast, which counts up ("137 cleared · 33 to Party
poppers"), and is gone in three seconds; tapping it opens Rewards. A sweep that leaves nothing open is a **clean sweep**, the big
moment: the swept rows are seen leaving, then the room's colour drains away and it dims (the noise turned down), and once the
room has begun to darken a card arrives with the sound, whole and solid from its first frame, already saying "+N cleared"; on its
held chord the total counts up, the ring closes on the next reward and a soft light comes up behind the card, and as the count
lands the chosen finale opens from the ring. On the pill and the card the line under the count keeps the old words ("4 to Deep
Sea") while the number climbs, then rolls over in place to the news ("Deep Sea unlocked", or the new distance) as it lands; the
pill makes room for the longer of its two lines as it arrives, so it keeps one width. The clean-sweep card leaves by itself (with
a reward waiting, after 3.4 s, long enough for its Share button) or at a touch, and the toast and its Undo stay in reach above it. While a card is up, nothing
behind it can be reached (Tab stays on the card and the toast; to a screen reader the unlock card is a dialog), Back closes it
rather than leaving the screen under it, and focus comes back to where it was. A clean sweep started from the keyboard puts focus
on its card once the card is in view (a section named "Clean sweep"; with Reduce Motion, at once): Tab goes on to its picture
button, and Escape sends it away and gives focus back to the list's title. It still leaves in its own time, unless focus is on
the picture button. Behind it the list waits as three rows of waves in the list's colour; as
the card leaves they die down to one still line, and the list says "All quiet". Rewards unlock at fixed totals, and a sweep that reaches one (or several: a first big sweep) is followed by one
card that shows them, with "Use it now" and "Later". After a pill it comes about 0.4 s after the count lands; after a clean sweep
it takes the card's place: over 0.28 s the sweep card lifts away with a soft blur while the unlock card rises into the same spot,
its swatch with it, so one card is seen becoming the other. The path:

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
**Rewards** sheet (the ring button on the Lists screen, the count beside the streak there, which answers each sweep, or the
streak itself) shows the total in a ring that fills toward the next reward, clean sweeps, the streak and its week, and the whole
path: each reward with its total, in use, unlocked (tap to use), next (with its progress) or locked. Every one has a Preview: a
finale plays in the sheet, a sound pack plays its phrase, a theme is put on for six seconds and taken off again (or sooner, with
Stop). A preview chooses, earns and stores nothing, and the sheet stays exactly where it was scrolled to (what a preview says is
pinned to the sheet's frame, not put into the part that scrolls). In Settings, themes and sound packs not yet earned wear a
padlock and their total (on a sound pack, a tag under its name), and choosing one says what unlocks it, with a link to the whole
path; a screen reader hears "Arcade, locked. 300 tasks cleared unlocks it", and once it is earned only its name. A ready-made
look whose theme is not yet earned wears its padlock and total too, and tapping it previews the whole look in place. Each
sweep's new total is also said to screen readers. Everything here starts only from your own sweep, never from changes arriving
from another device or the assistant; Undo after a sweep puts back the tasks, both counts and anything put to use from its
unlock card, and dismisses the cards. With Reduce Motion the pill and the cards come and go by a short fade where they stand,
numbers in place, and no finale is drawn: the clean-sweep card shows its final number and news at once and hands over to the
unlock card by a 0.2 s crossfade with no travel, and a sweep on the Lists screen warms its tile with a soft glow over 0.8 s.
Haptics: the phone taps once for a sweep and in a short pattern for a clean sweep or an unlock (Settings → Sound and feel →
Haptics; see Haptics below). The counts are stored with the lists (in a `tally` field that earlier versions of the app leave
alone), so they follow the account; a guest's sweep of a shared list tidies it and earns nothing. A task is counted once:
brought back from Recently deleted and swept again, it adds nothing. If a sync counts a sweep for less than this device did
(another device added a task to the list first, or swept it at the same time; or another tab of the browser saved an older
copy), the total corrects itself and anything put to use from that sweep's card is taken back. Copying the lists kept in a
browser into an account copies the lists, not their tasks cleared: while signed in, the account's own total applies (the copy
dialog says so). Only the lists that fit beside the account's own lists are copied. An account holds up to about 900 kB, and
Recently deleted is not counted, as Bring your lists does not count it when signed in: the server lets the oldest entries in
Recently deleted go to make room. The status line names any that did not fit, and they stay in the browser, returning on
sign-out. *Coming from an earlier version:* each list cleared the old way counts as five tasks cleared and one clean sweep; the
theme, sound pack and finale a device was using when it first runs this version stay unlocked on that device for good; trophies
and the Balloons finale are gone (a saved choice of Balloons plays Confetti). A device coming from the version before the finale
ladder (the live one, shell v8) keeps its Gem shower as Petal storm and its Aurora wave as Shooting stars, the finales that took
their places at the same counts (10 and 25 lists cleared); any other finale it had falls back to Confetti. Finishing tasks
within about three seconds of each other climbs a scale and shows a ×2, ×3… counter.

**Sharing a clean sweep.** The clean-sweep card has one quiet action, a small round button (44px) in its corner, seen once the
count has landed: **Share**, or **Save image** with a download mark where the browser cannot share files. It makes a 1080 × 1350
picture in the look in use: the list's three rows of waves settling into a still line, "All quiet.", the number cleared on a
pill in the list's colour ("12 tasks cleared"), the weekday, and a small "Quiet List" wordmark in text. The picture is never
given a task's words or a list's name, so it cannot show them. It is drawn on the device (`dist/share-card.js`; the fonts are
loaded first, and offline in the preview the fallbacks are used), starting as the finger lands on the button, and nothing is
uploaded. It wears the room's own hairline (Neon Arcade's lit outline, Black Gold's gold); in a pale room a list colour very
close to the background gets a fine ink edge under its waves. While the button is touched or has focus (a keyboard's or a screen
reader's) the card does not leave by itself, and once focus moves on it takes its whole stay again. While the share sheet is
open the card stays; when it closes (shared, saved or cancelled) the card moves on as a touch would, to the unlock card if one
is waiting. If the picture cannot be made, the card's foot line says so and the card leaves by itself as usual. Inside the
iPhone shell a download link saves nothing, so there the button shows only where the web view can hand a file to the share
sheet (`store/ios/README.md`, "Clean-sweep picture"). It is offered on every clean sweep's card and nowhere else, and never asks.

**Renaming and adding.** Hold a list's title (inside the list) or its name on the Lists screen: the name lifts and becomes a
field with the old name selected; Done saves it with Undo, Escape keeps it. Holding anywhere else on a list card still picks it
up to reorder. With a mouse, double-click the name. List options on a phone open without the keyboard rising over them (the name
is one tap away); a new list still opens with its name field ready. Tapping the empty space under the last task opens a new task
card at the end; while something is being typed, a tap there only puts the keyboard away (a box just ticked keeps the focus but
raises no keyboard, so a tap right after a tick opens the new task at once). When the app moves focus itself (Back to the list's
tile, a task added or edited with Enter, a list renamed), the place is kept for keyboards and screen readers alike, but the
focus ring is drawn only for someone using keys: letters, Backspace and Enter typed on a phone's own keyboard do not count as
keyboard use, and nor does a launch nobody has touched yet. Tab, Escape and the arrows still do. (Where a browser has no
`focusVisible` focus option, as in some Safari versions, the placed focus carries a mark that holds the ring off until focus
moves on or a real key is pressed.)

**Sweeping done tasks.** Inside a list, keep pulling up once the list is at its end: it follows the finger (1:1 at first, then
more and more firmly) and a pill rises from the bottom edge, "Pull up to sweep N done". At a firm stop it turns to the accent
colour and says "Release to sweep N done", with the arming tick (the smallest sound there is) and one of the phone; let go there
and the done tasks are swept, come back and it un-arms, let go early and everything glides home. It works from a touch that
starts at the end, from one continuous scroll that arrives there and keeps going (coming back in that same touch, the list comes
back with the finger and then scrolls as usual, and going up again it pulls again), and from anywhere on a list too short to
scroll; never while a task is being edited or a list renamed, and it steps aside for "Release to view all lists" if the finger
carries on to the top edge. Only words being typed hold it off. "Add a thought" does not: the field keeps its focus (and the
keyboard) after each task added, so a pull there puts the keyboard away as it starts, and anything typed but not yet added stays
in the field. Nor does an empty "Another step" (it keeps its focus after each step added; the keyboard goes down), an empty "New
task here" (it closes as the list is pulled), or a box just ticked (a daily task rolling on, a step, a task reopened): half a
step or half a new task typed still holds the pull off, and a drag that starts on the focused field moves its text cursor. A
pull is told from a scroll by its pace: a flick at the end of a list, or a fast scroll that runs past it, never arms the pill (a
scroll that arrives at speed starts no pull until the finger slows). Once it has armed, letting go sweeps, however briskly the
finger lifts: the accent pill, the arming tick and the phone's tick have all said "Release to sweep", and that is kept, so a
steady pull let go at once sweeps every time. When it does sweep, the pill answers at once and steps out for the toast, the done
rows on show leave in a quick wave, and the list closes up in one glide. The Sweep button beside "N done" does the same without
the gesture. On the Lists screen, swiping a list left has stops the card is drawn to and held at: first gold, the broom and
"Sweep N done"; further on red, the bin and "Delete list", which still asks first. A list with nothing done has only the delete
stop; swiping right has one, "Add a task". The strip behind the card stays quiet until a stop is reached, each stop ticks once,
letting go between stops closes the card again, and a second finger landing calls the swipe off. Let go at the gold stop, the
card closes over that same gold strip showing its new count. Swept tasks go to Recently deleted, come back with Undo, and each
one counts as a task cleared on your own lists (see Rewards).

**Paging between lists.** The list that travels in beside the open one is drawn exactly as the real one will be (same header,
progress bar, colours and rows, and any words waiting in the "Add a thought" field with their Add button and date chip), so
nothing moves, fades or refills when it takes over. A second flick made before the first slide has settled is kept and played
as soon as it lands (a real flick, off a task: a swipe on one of the arriving list's tasks is not a page turn); a tap made in
that third of a second lands the list at once and goes to what it was aimed at; and after a nudge that is let go the next
touch does not have to wait for the glide back.

**Look and motion.** Every action for a screen sits in its top bar, top right (back on the left), so nothing is ever drawn over
the rows; the list's name has its own line underneath, keeps to two lines and ends in an ellipsis (holding it to rename shows the
whole name). A list without an icon starts its title at the edge, with no dot of the header's own colour, so a long name often
takes one line fewer; Black Gold keeps its dot, one of its three small lights. In a list with an icon, the count under the title
starts under the name, past the icon, as it starts past Black Gold's dot, at every text size and on a wide screen. On the Lists screen each list card is painted solid in its own colour (its text switches between white and near-black to stay
readable), with a ring
that fills as its tasks get done and its emoji, if it has one; above them sit today's count, the streak and a Today tile listing what is due or overdue (tap it for the agenda); a slow
drift of light moves behind. Each dark theme keeps its own background hue and its own light (Jewel: violet and sapphire; Velvet
Noir: cool black; Neon Arcade: midnight indigo with magenta and cyan; Aurora: polar teal with green and violet), so a warm list
colour never turns the room or frosted glass brown. On the dark themes a chosen thing's wash (a Today chip, a due preset, a
Repeat choice, a search match) turns to light rather than pigment as the list's hue gets warmer, so a yellow or orange list never
paints it khaki or brown; the colour stays in its rim, and cool hues keep theirs. A button that is not ready yet (Look it over
before anything is pasted, Start before three tasks are chosen, Delete my account before its password is typed) is a quiet well
of the room's own ink with muted words in every theme, never the accent drained of its colour, which turned a gold or orange
button khaki; when it wakes, its colour blooms in over the well (a quick ease-out fade) rather than snapping on. Jewel is the default look. Task text is the largest and heaviest thing on screen. Sheets rise from the bottom edge and can be closed with the X, a Done/Cancel
button, a tap outside, Escape, or by dragging the handle (or, when it is scrolled to the top, the body) down. They never enter the
phone's status bar / Dynamic Island or home-indicator areas, and sit on top of the keyboard when it is open. The phone's status
bar and browser toolbar take the colour right under them: the room's ground on the Lists screen, the open list's header inside a
list (a butter header gives a butter toolbar), and whatever comes over the top (a sheet's dimming, the Focus stage, a clean
sweep's dimmed room). In the iPhone shell the status bar's words turn dark on a pale room or header and light on a dark one. On
Android and in an installed desktop window the Lists screen's light starts just below the toolbar, so the two meet without a
seam. The iPhone home-screen web app keeps the status-bar style it was added with (white words drawn over the page), which a page
cannot change, so where the top of the screen is pale (Light, Sunset Lacquer, Blossom and Moonstone, a pale list header, the help pages in
those looks) the app lays a band behind the clock in the same hue, deep and clear (Blossom's plum, Light's violet, Sunset
Lacquer's red, a yellow header's honey), about 5:1 for white words; never in the App Store build, which turns its words dark natively,
and never on Android, which picks its own words from the toolbar colour.

**Motion.** The whole app moves with one voice: five durations (110ms for a press, 160 for a small change and every small exit,
260 for something moving from A to B, 380 for a surface arriving, 600 for a bar or ring filling), a drawer curve for surfaces,
and two springs, one only where a finger let go and one only to confirm something done (`dist/motion.js` and the `--t-*`,
`--ease-*`, `--spring-*` tokens in the stylesheet). Everything a finger lands on answers as it lands, and lets go if the touch
turns into a scroll or a swipe. The app opens in the look and on the screen it was left on, its content rising in once, never a
half-drawn header or another theme first (with Match phone, in the phone's light or dark as it is now). Opening a list, its tile
grows into the list's header and its name into the title; Back folds the header into its tile while the other tiles stay still.
Rows are kept from one redraw to the next, so only what changed moves: a tapped task shows its tick for a beat and then leaves
to its side while the rows close up beneath it, never drawn over another task; "N done" and the header's count roll on. A tap
ticks the circle the finger came down on, even when the rows are still closing up as it lifts: if they slide the next task's
circle under the resting finger, or slide this circle out from under it so that the finger lifts in the gap beside the rows or
on the next task's words, that circle is ticked, and nothing else answers the lift. The edit tools, steps and the Done section
open and close as one move; a typed date's chip makes room by gliding the rows; a carried task or list lifts, knocks at each new
slot and springs into place on top of its neighbours; a repeating task ticks, holds and clears while its date rolls on. Sheets
follow a finger from wherever they are, give a little when pulled up, dim less as they come down, leave at the speed they were
thrown, glide up with the keyboard and to a new height (on a phone by moving and uncovering, their buttons held still); a task
card opening for editing grows with its rounded lower edge whole on every frame. A sheet opened from inside another sheet (Bring
your lists or Recently deleted from Settings, a confirm over List options) opens in silence and closes in silence; on its way
out it slides off in sight over the sheet beneath, and that sheet's dimming lifts with it (for the length of the exit, the
leaving sheet and its dimming are lifted into the top layer as manual popovers). Adding a task in place (a tap under the last
task, Insert below, a two-finger spread): on Enter or Add the composer closes up into the new task while the rows below glide
back, as an edited task closes, and never shows a blank slot; with Reduce Motion the task simply takes the composer's place.
Leaving the list with words typed in "New task here" (Back, the back gesture, another list's pager dot, or another tile on a
wide screen) keeps them as the task, where they were typed, as an edit in progress is kept. This happens quietly: there is no
Add sound, and the composer does not close up over the screen arriving. An empty one simply closes. The toast, the release hint,
the streak banner, a sweep's pill and the note on the Rewards sheet arrive and leave; a second toast (or note) nudges the one
already there and changes its words in place only when they differ. A sweep's cards fade and settle back as they go, and one
still leaving turns round if the next card follows it; a finale called off by Undo fades where it is. The run counter lands with
a bounce each time it climbs. The search field's magnifier lights up on focus and stays upright; only the add field's plus makes
a quarter turn. A new theme dissolves in from the old room's colour, landing in one piece under a thin veil of the old one (no
blank frame, and no second wave of colours catching up; with Reduce Motion it is one clean cut). Anything chosen under Fine-tune
(a ready-made Look, a theme, Frosted glass or Solid, a card style) lands in one piece the same way: the Look rings, the marks
and the Settings rows change with everything else, under the theme's veil for a Look or a theme and at once for a surface or a
card style, and nothing fades in a moment later. The segmented controls slide one thumb, and a small dot beside the name shows
sync waiting (only after 600ms) or offline. Nothing waits on an animation, and every move can be turned round part-way. A tap
restyles only what it touched: keep page-wide `:has()` rules (such as `body:has(...)`) out of the stylesheet, because with one
in place every small change anywhere (a spark, a word read out) restyled every text and box on the page and tripled the time a
tick took on a slow phone; rolling numbers start once a redraw has measured, for the same reason. With Reduce Motion on, nothing
slides, scales or sweeps: screens swap at once (a list taking the screen by a swipe, a page dot or its tile is one clean cut,
its header buttons in the list's own colours at once), sheets and changes use short fades, a finished task shows its tick in
place before it fades, and celebrations are described instead of animated.

**Speed.** The screen out of view (the Lists screen while a list is open, and the other way round) sleeps once it has finished
leaving: it is not styled or laid out until it is shown again (`.pane.asleep`, `content-visibility: hidden`; `sleepOffScreen`),
so a sheet opening, which restyles everything behind it, passes it by. It wakes before anything about it is read, so the tile
and header morph reads the same places as before, and a list folding back into its tile goes to sleep as it lands. A long list
leaves and opens at about the cost of a short one: from the moment its rows have faded on the way back until it has opened again
and nothing is moving, its rows a screen or more from where it was left are passed over by styling and layout (`.row.far`,
`content-visibility: auto`, each held at the height it was drawn at; `passOverFar`), then drawn again in small idle steps once
it has landed (`drawFar`, 40 rows a step), so a screen reader finds every task as soon as nothing is moving; rows are never
skipped at rest, because in Chromium a skipped row leaves the accessibility tree. The place on the list and every row's height
are kept. A finger coming down on Back wakes the Lists screen while it is still down (it is styled and laid out before the
finger lifts; a press that comes to nothing lets it sleep again a second later), so the frame that answers the tap does not wait
for it. On a list of more than 20 tasks the same press also passes over the rows a screen or more away, so that frame prepaints,
paints and hit-tests only the rows near the view; a press that comes to nothing starts drawing them again. Back lets touches
through to the Lists screen from the frame after the tap rather than on it, and on a list of more than 20 tasks only once its
rows have faded (about 80 ms): the whole list is then set aside (`.set-aside`, `content-visibility: hidden` on `#content`, held
at its height; `letThrough`), so letting touches through no longer restyles every row in the middle of the fold (on a 300-task
list with the processor slowed 4x, the longest task mid-fold went from about 100 ms to under 50 ms, and the elements styled from
about 1,000 to about 100). Before then, a touch on the list folding away never reaches its rows: the list lets touches through
at once, so the tap itself lands on the Lists screen, which is already on show, and opens the tile under the finger, or turns
the move round on the list's own tile. It never ticks a task of the list being left, or opens one for editing, out of sight with
nothing to undo. (The guard is a capture listener on the list pane for `pointerdown`, `touchstart` and `click` while it is
`.folding`. A browser's tap is hit-tested again when the finger lifts, so the click goes to the Lists screen.) With no touch,
nothing is restyled mid-fold, as before. The screen left behind is redrawn once a move has settled, never in the middle of one
(`catchUp`, asked again by `settle`), and is asked what is still moving on it only once the next frame is up (`sleepOffScreen`).
The address is set through `history.pushState` / `replaceState` (falling back to `location` where a host refuses), so the
browser no longer looks for an element to scroll to on the tap; Back still fires `hashchange`. A task's swipe icons are drawn
only while it is swiped, and when rows move only those near the screen glide: a row a whole screen or more out of view before
and after is placed directly. Once the audio engine is up (just after the first touch), the chosen pack's room and reverb, then
the shared noise, are built in two short idle steps (in Safari, each step waits only for the task before it), so the first sheet
of a session no longer builds them on the tap; a newly chosen pack is readied the same way. A sheet's own moves (rising,
leaving, springing home after a drag) replace its transform rather than being added to it, so the compositor plays them and they
keep moving while the page is busy (before, Chromium ran them on the main thread and a long frame held the sheet still at the
bottom of the screen); only over a change of height still sliding (`growSheet`) is a move added. Dates on the date sheet and on
rows are formatted with formatters built once (`wordDate`), and the day names are readied when the browser is idle, so the first
tap on a date no longer builds them. Rewards builds its path once and keeps it: opening the sheet repaints only the rungs whose
state has changed, and the path is drawn once the rising sheet's first frame is on the screen (`.rw-path.unshown`,
`content-visibility: hidden` for that frame), so it is never seen empty. From the ninth reward on, each rung is passed over by
styling and layout until it nears the view (`content-visibility: auto`, at the height it was last drawn); a rung reaches 6 px
further out each side than it is drawn, so a focus ring on its edge is never clipped. Opening Settings lays out about 14% fewer
elements in a 21% shorter sheet and asks the server for assistant connections only when Advanced is opened. Settings draws the
groups below its first screen one frame later (`#settings-body.later`): nothing down there can be seen until the sheet is up and
scrolled, and the frame that answers the tap then styles about 160 fewer elements and lays out about 220 fewer objects. Faded in
(Reduce Motion), on a wide screen, or turned round on its way out, both sheets are all there at once, and opening Settings at a
group (from an account page) draws everything first. A pager dot lays the two panes out once in the tap instead of three times.
Known limit: opening a sheet still restyles the whole page on the tap (the native modal makes everything behind it inert, which
keeps focus and screen readers inside the sheet). With the processor slowed 4x in Chromium on the sample lists, the frame that
answers a tap still takes about 85 to 115 ms of main-thread time for the date, list and Settings sheets and for Back, and 75 to
95 ms for Rewards, against a 33 ms frame budget. The cost is spread across the stylesheet (about 10 to 15 µs per element at full
speed) rather than in any one rule. The sheet's own rise does not wait for it. A pager dot's landing still redraws the incoming
list in full (one task of about 60 to 100 ms at 4x).

**Long names, narrow phones and large text.** Tile names on the Lists screen and names in the Move sheet keep to three lines.
Words with no break points (long product codes, joined words) break where they must in toasts, the Move note and the due-date
note, and never push the screen sideways. Each sheet footer keeps its two buttons as a pair (Cancel and Save, Keep it and Delete
list, Keep them and Remove all, Settings' Cancel and Replace), so the main button never wraps onto a row by itself: the pair
shares a row, or each takes a whole row with the main one last. In Bring your lists and Choose three, Cancel and the main button
stay together on the right as a pair, so on a 320px phone at the largest text the main button never wraps onto a row of its
own; there a word-only footer button (Back, Cancel) gives back a little side padding, so Back keeps its row beside "Bring in"
and the preview keeps its height. The "Quiet List" wordmark is a fixed-size logo that never wraps;
where it cannot fit beside the header buttons (320px), only the mark shows. On the Rewards path no line begins or ends with a
separator dot, and rungs of the same kind are the same height. The pager dots, the header buttons, the editing tools (two rows
of five on a phone), the drag handles, the row and step delete buttons, the steps chip and the Done toggle each give a 44px
target; a pager dot's target reaches 16px up into the gap under the progress line, never down onto the list or up onto the count,
so a tap on the list's top row is always the row, and with seven or eight lists on a 320px phone each dot is at least 36px wide.
A task's date chip reaches 44px over its own margin, and the Lists screen's streak and count chips reach 44px past their border,
with 12px between rows of chips so that, stacked on a small phone at the largest text, neither cuts into the other.

**Right-to-left text.** Hebrew and Arabic task text, step text, list names in Focus, search results, pickers and every text field
align to the right paragraph by paragraph (`unicode-bidi: plaintext`), and mixed lists still read correctly. A list's name (in
the header, on the Lists screen and in Move) is as wide as its words, so a one-line name sits beside its dot or ring whatever the
script, a right-to-left name of several lines lines up from the right, and the header's ellipsis stays inside the title. Toasts
(Move, Delete, Rename, Leave, Join and the assistant's tidy-up) quote a name shortened to about 30 characters, cut at a word where
possible and isolated from the sentence (U+2068/U+2069), so a right-to-left name cannot reorder "Moved to …".

**Themes and sound packs.** Ten themes: Jewel, Velvet Noir, Neon Arcade, Aurora, Deep Sea, Blossom, Moonstone, Black Gold, Sunset
Lacquer and Light (plus Match phone). Six of them are rewards (see Rewards for the totals); the four newest each have something no other theme has. Deep Sea
is ultramarine water: daylight comes down in shafts from the surface, living light glows far below, and a list's header floats on
a line of cyan. Blossom is cherry-blossom pink on warm pearl, with petals in and out of focus and every card trimmed in pink. Moonstone is a silver-grey stone with a
band of light across it, and every open card is rimmed with one hairline that runs blue, lilac, sea-green and rose. Black Gold is
the only theme that takes the colour off a list's header: black lacquer, the title and the finished ticks in gold, and the list's
colour kept as three small lights (its dot, the bar that fills, the add button); its header is edged by one hairline of gold that
fades before the corners. Light (porcelain with violet marks) and Sunset Lacquer (a gold-to-apricot-to-coral dusk with
lacquer-red marks) keep their own room and accent with every list, as the reward themes do. A theme with its own room colour and
accent keeps them everywhere (selected text, search matches, chosen dates and icons, finished rows, sheet footers, the toast), so
a warm list never tints them brown or beige. Only Light and Sunset Lacquer lay a faint wash of the list's colour over a surface
(a Due soon row); every other room takes none. On Light and Sunset Lacquer the reward rings and the path's marks are drawn in the
theme's own accent (violet, lacquer red), not in black or brown. On Sunset Lacquer and Blossom the toast and the Rewards preview
note are the room's evening colour (dusk indigo, deep plum) rather than a brown pill, and the wells of chips, pickers and
segmented controls (the date chip on a task and the Lists screen's done, streak and count chips among them) are a breath of the
room's red rather than taupe or tan; a task card style keeps its own ink for them. On Sunset Lacquer the room behind a sheet, and
the Rewards sheet while a finale is previewed, dim to the same dusk indigo as its clean sweep, not to khaki-brown. Light's glow and drift turn a yellow list (marigold to lime) to white
light instead of khaki. A clean sweep dims Blossom to a clear plum and Sunset Lacquer to dusk indigo (a pale warm room turned down
would go dusty). On the pale rooms (Light, Sunset Lacquer, Blossom, Moonstone) the brand mark's metal runs a few steps deeper so
its shape holds against pearl and porcelain. As frosted glass, a banner never thins past 90%, so it
reads over the darkest header, and the pale reward themes and Black Gold keep their sheets nearly whole at 100%.
Settings → Sound and feel → Sounds chooses one of five packs that voice every cue: Classic (the original), Glass, Wood, Arcade and Hush, the
quietest; choosing one plays a short phrase in it. One action is one cue: a sheet rising or being dismissed (and a sweep's card
sent away by a touch, Later, Escape or Back) has the smallest sound there is and gives way to whatever the action itself sounds
(Create, Move, a date, Pick); a sweep sounds once, whichever way it is made, and its card adds only the sound of a reward reached; a gesture reaching the point where
letting go acts plays one small arming tick per crossing; switches play a two-step toggle; a star has its own bright note; paging
sits a rung under adding a task; and every cue keeps to its rung of a loudness ladder that the tests read from the scheduled sound.
Quiet mode silences every cue (haptics have their own switch). The grandest cue (the last done task swept from a finished list)
ends on a chord that is held for about a second and a half in every pack. Previews in Rewards start afresh: playing one after
another (themes, sound packs, the clean-sweep fanfare) cuts the one before short with a 90ms fade, and notes it had still to play
never start, so a cut never clicks (the engine has named lines, `sound.play(name, detail, { line })` and
`sound.demo(id, { line })`, and a new cue on a line hushes the one still sounding there). The audio engine sleeps half a minute
after the last cue and wakes as the next finger lands.

**Haptics.** One module (`dist/haptics.js`) owns every knock, by name: *tick* for a swipe reaching a stop, a reorder's new slot,
a pull or a spread reaching its point, a swipe landing on the next list (not a pager dot or `[` `]`) and a hold picking something
up; *arm*, firmer, when a delete arms; *success* when a task, a step or a Focus session is done, or lists are brought in; *sweep*
for a sweep, *cleansweep* and *unlock* for the two big moments; *warn*, a double knock, for a deletion and for something that
cannot be done (a task deleted by its swipe was felt already, as the swipe armed). Plain taps, buttons, switches and scrolling
get none: the screen answers those. On Android browsers each name is a short vibration (6 to 34 ms); iPhone browsers cannot
vibrate; inside the iPhone shell the app asks `window.QuietNative.haptic(name)` and the phone's own Taptic Engine answers (light
and medium taps for gestures, the success and warning notifications for outcomes). **Settings → Sound and feel → Haptics**, right
after Quiet mode, turns them off and on for this device, and is shown only where something can be felt: a touch phone whose
browser can vibrate, or the shell. It is separate from Quiet mode, which silences sound, not touch.

**Task cards.** Settings → Look → Fine-tune → Task cards paints every task card in one style, whatever each list's colour (a
ready-made look also sets one): List colour (the default), Candy, Ocean glass, Sunset, Mint, Midnight neon or Paper. Each style brings its own ink, so it keeps its contrast on every
theme and surface (measured). A finished card goes quiet by clearing toward its style's pale end (Candy, Sunset, Mint, Paper) or
deep end (Ocean glass, Midnight neon), with a fainter rim, never by being drained of colour, which made the Sunset and Paper cards
khaki. On the warm pale styles (Sunset, Paper) a chosen thing's wash, such as the Today chip, is satin rather than the list's
colour over orange or cream, which read brown. It is a per-device choice.

**Colours and icons.** Thirty list colours, from Garnet, Ruby and Coral through Tangerine, Marigold, Lemon and Butter to Emerald,
Lagoon, Sapphire, Navy, Amethyst, Cocoa, Onyx and Pearl. Each has its own lightness and strength rather than one shared shade, so no
two look alike and none turns brown on the dark themes. Opening a list paints its top bar in the list's colour, with a thin bar
that fills as tasks get done. Settings → Lists → Harmonise list colours recolours every list you own as Rainbow, Warm, Cool or
Pastel in one step, with Undo. Each list can also have an optional emoji, shown on its card, its title and in Focus.

**Bring your lists.** Settings → Lists → Bring your lists (also offered on the first run's "All quiet" screen; `openImport()` in
`dist/app.js` opens it from anywhere) is one sheet. Choose a file or paste a list, then *Look it over*: every list it found is
shown with its colour-to-be, its counts ("4 tasks · 1 done · 2 with dates · 1 with steps") and its first three tasks, and each
name can be changed. If a list has the name of one you already have, a switch (off by default) adds its tasks to the end of yours
instead of making a second one. A line under the lists says what stays behind ("Left behind: 1 note, labels on 1 task, 2 section
headings, 1 deadline, 1 repeating date and 1 unreadable date. Their tasks come across without them.") and what did not fit, and
why; a list that does not fit keeps its card, with only its dot and name faded. *Bring in* closes the sheet and Settings, the new
lists rise in on the Lists screen (with Reduce Motion they only fade in, one after another), the phone gives its success knock,
and the toast's one Undo takes the whole import back. Back returns keyboard focus to *Choose a file*. Understood: plain lines and
Markdown checklists (`- [x]`, `☑`, `✓` or ~~struck~~ lines are done; `# Heading`, a "Name:" line, or an unmarked line above
marked ones starts a new list; an indented line under a task is one of its steps, three at most); lists copied out of Microsoft
To Do and Apple Reminders as text (bullets include the en and em dashes Word, mail and phones write; Smart paste strips the same
marks through the shared `stripMark`); Todoist's *Export as CSV* (one project per file, named after the file; sub-tasks become
steps; comments, descriptions, section headings, deadlines, repeating dates and dates written in another language are counted
and left behind; `@labels` are taken off the end of a task and counted; completed tasks are not in Todoist's export); and any CSV
with a header row (a title, task, name, subject or content column; optional list, done/completed/status/date-completed, due and
notes columns; comma, semicolon or tab; UTF-8, UTF-16, or the Windows encoding Excel and Outlook save CSV in). Dates read: ISO,
12/24/2026 and 24/12/2026 (decided once per column: a first number over 12 anywhere means day first for every row, a second
number over 12 means month first, otherwise the device's language decides; dots are always day first), "Dec 24 2026", "24
December 2026 3pm", "Jan 5", "tomorrow". Done tasks arrive done and carry the `swept` mark, so sweeping them later never counts
them as tasks cleared. Everything is read on the device (`dist/importers.js`, pure, no DOM); a file is never uploaded. Limits:
5 MB per file, a hundred lists in all, 10,000 tasks a list, and about 800 kB of changes per import, so one sync request can always
carry it. Signed in, an import is also planned to fit what the account still has room for (the server's 900 kB per account,
`ACCOUNT_BYTES_MAX`, measured as the server does, without Recently deleted, which gives way), and *Bring in* checks the result
fits before anything changes; the preview says how many tasks stayed behind and why, and a nearly full account is told "Sweep
away some done tasks first, or bring in a smaller file". New lists arrive through the existing `import_lists` change; tasks merged into a list of the same name through a
new change, `import_tasks { listId, tasks: [{ id, text, done, due?, steps?, swept? }] }`, which adds tasks to the end of one of
your lists, never overwrites, and skips ids already there, so a retry adds nothing (an import never merges into a list shared
with you). The server applies it through the same `applyOp`; older app versions never send it. Tasks brought in by `import_tasks`
with a due time get their reminders scheduled, like any other task with a due time. A short guide,
`dist/moving-from-microsoft-to-do.html` (linked from the sheet's "Where to find yours"), walks through three steps with drawn
screens and says plainly what comes across and what stays behind; it says Microsoft has promised an export before To Do closes on
30 June 2027 but has not said its form. Its back arrow (when opened from the sheet, `?from=bring`) and its *Open Bring your lists*
button go to `./?shortcut=bring#overview`, which opens the sheet again.

**Typed dates and repeats.** Typing "dentist fri 3pm", "call mum tomorrow", "pay rent in 2 weeks" or "on 12/24" while adding a task
shows a date chip under the field; the task is added as "dentist" due Friday at 15:00. Tap the chip to keep the words as typed. In
the date sheet, Repeat can be Daily, Weekdays, Weekly or Monthly: finishing a repeating task counts it and brings it back on its next
date (the chip shows a ↻), with Undo. The five Repeat chips sit in two even rows (Never, Daily, Weekdays / Weekly, Monthly), each
44px tall; when space is tight Never takes a row of its own and the rest go two by two.

**Stars and the app badge.** Star a task from its toolbar and it moves to the top of its list with a gold star and a soft glow;
Focus offers starred tasks first. On an installed app, the icon's badge shows how many open tasks are due today or overdue, where
the phone supports badges (iPhone home-screen app on iOS 16.4+, Android, desktop installs).

**Due dates and reminders.** Any task can have a date, optionally a time. The chip on the card says Today, Tomorrow, a weekday or
a date, turns red once it is overdue, and opens the date sheet, where the Date and Time fields sit side by side when they fit
and stack when they don't (320px at the largest text); they are 16px or more at every text size, so a phone never zooms into
them. With a time and "Remind me", the server sends a real notification
at that time, even when the app is closed: Settings → Reminders turns them on for each device and can send a test. That needs an
account; on iPhone it works only in the home-screen app (iOS 16.4 or later). The notification's text is encrypted for that one
device before it leaves the server (RFC 8291); Apple's, Google's or Mozilla's push service carries only ciphertext.

**Streak.** Each day with at least one finished task adds to the streak; it shows as a flame on the Lists screen and is
celebrated at 3, 7, 14, 30, 50 and 100 days. It forgives: one missed day in any seven is a *quiet day*, absorbed by itself; it
neither adds to the streak nor breaks it, and there is nothing to buy, earn or manage. Two missed days in a row, or two in the
same seven days, are a real break, and the streak simply starts again with the next finished task. Today never counts against
it: it is not over yet. Tapping the flame opens Rewards, where the streak shows as a rhythm: the last seven days as seven small
dots, today last (filled for a day with a finished task, a soft hollow ring for a quiet day, faint for nothing yet), "5 of 7
days" beside them, and, while a quiet day of the streak going now is on show, "One quiet day a week is fine." Only the streak
going now has quiet days: after a real break a missed day looks missed, and the best streak stays ("Best: 23 days"), with the
quiet-day line under it when both apply. No red, no countdowns, no warnings and no notifications about streaks. With Reduce
Motion the dots are drawn still; otherwise they fill in one after another as the sheet lands, whole as the ring's line ends. On
a narrow phone with large text the Rewards sheet puts its words under the ring so no phrase breaks. With a pointer, the flame
answers a hover as the count beside it does. The flame is the same orange in the chip and in Rewards. Finishing tasks in quick
succession also sends a wave of light down the rest of the list.

The streak is worked out from the days alone, by one pure function of the stored days and today, the device's local day
(`streakIn` in `dist/model.js`). The newest 21 days with a finished task stay in `stats.days`, the shape every version has used;
the long record, up to 400 days so the 30, 50 and 100-day marks can be reached, and the best streak once its days are let go,
live in an optional `streak` field beside `stats` (`{ days, best, carry }`), which earlier versions, still open in a tab or
cached on a phone, leave alone. Reading takes `stats.days` as the truth from its oldest day on and the record for the days
before it, so a day counted (or taken back) by an earlier version is believed, and its rebuilding of `stats` shortens nothing.
Every write to `stats` and `streak` keeps the fields it does not know. Old documents load byte for byte; the first finished task
starts the record. A streak longer than the 400 days on record keeps counting: as its oldest days are let go, `streak.carry`
(`{ day, run, quiet? }`) keeps how far it had come by the last of them, and once it ends its whole length is kept as the best.
The days are worked out once per change and kept, so a tick costs the same with a year of days as with three weeks.

**Surfaces.** Settings → Look → Fine-tune → Surfaces chooses Solid or Frosted glass with a Transparency slider (10 to 100%).
Cards become translucent; sheets and banners also blur what is behind them. The toast follows the surface as banners do: fully
opaque when Solid, and frosted (blurred, never thinner than 95%) as glass, so a row passing under it never shows its words
through. Each surface has a floor it cannot go below, and a card being swiped or dragged turns solid, so text and controls keep
their contrast at every level (measured, see Verification).

**Words.** Controls and counts say "task" throughout, in the right number: "Added 3 tasks" (quick add and Smart paste), "Edit
task", "0 of 1 step done", "Errands · 0/1 step" on the Focus stage; the + button is "Add a task" to a screen reader, and Recently
deleted is named "Recently deleted tasks and lists". The add field's own invitation, "Add a thought", is kept. Every count is
written in English digits with commas ("1,234 open", "Sweep 2,001 done", "2,345 cleared", the share card's number), whatever the
phone's language, so an Arabic, Persian, Bengali or Marathi phone never shows "٥ open" beside a Latin "3-day streak", and the
counts still roll. Dates still follow the phone's language. Messages say what is in the way and what to do: a full set of lists,
"You can have up to 100 lists. Delete one you no longer need first."; a full account, from the server, "Your lists are full.
Sweep away some done tasks, or delete what you no longer need."; a damaged backup, "A list in this file cannot be read, so
nothing was changed." (or "A task in this file…"). Screen readers and voice control get the words on show: the Sweep button with
nothing left open is "Sweep clean, 3 done tasks" (with tasks open, "Sweep 3 done tasks"); the Lists screen's count chip is "137
cleared. Rewards: 33 to Party poppers" (with ", 1 gold star" past the last rung; with nothing cleared yet, "Rewards: 0 tasks
cleared, …"); and each switch (Quiet mode, Haptics, the Bring your lists merge switch, List options' pin switch, the Due sheet's
Remind me) is named by its label alone, with the line under it read as its description.

**Settings** (sliders button in the Lists screen's top bar) opens on **Look**: six ready-made looks shown as large swatches, each a
small room in its theme with three task cards in its card style on its surface: Jewel box, Midnight pool, Golden hour, Daylight,
Neon nights and Northern lights. One tap puts on the theme, card style and surface together. A look whose theme is not yet earned
wears a padlock and its total (Neon nights at 30 tasks cleared, Northern lights at 120), and a screen reader hears both in its
name; tapping it puts it on for six seconds (a thin bar along the foot of its picture runs down the time) and takes it off again,
choosing and storing nothing, and the sheet stays where it was scrolled to. Stop, a tap on the look still marked as chosen, or any
change under Fine-tune (even a theme that is refused, or the first move of the transparency slider) ends the preview at once and
puts the chosen look back before the change is made; a theme or a surface chosen after a preview clears "Previewing … Stop" and
is said ("Theme: Velvet Noir.", "Surface: Frosted glass.", as task cards say "Task cards: …"). **Fine-tune**, one tap deeper, holds every separate control: Theme (the ten
themes and Match phone, those not yet earned locked), Task cards and Surfaces; its row says what is on now (for example "Jewel ·
List colour · Solid"). Text size stays in view under Look. Then come, in order: **Sound and feel** (Quiet mode, then Haptics where
the phone can give them, then Sounds), **Lists** (Harmonise list colours, Bring your lists, Recently deleted), **Reminders**,
**Account and sync** (sign-in, sync status, Manage account, Backup), **Advanced** (shown when signed in, folded shut: the
assistant connector address and connections) and **About** (the Gestures and shortcuts disclosure, Replay the welcome under it,
Privacy, Support, Delete account when signed in, and the version). In Gestures and shortcuts, "Add" mentions tapping the empty
space under the last task, "Rename a list" says how (hold the name, double-click with a mouse, or List options), and
"Switch list" says where a sideways swipe works. Each disclosure (Fine-tune, Advanced, Gestures and shortcuts)
has its chevron at the right, turning as it opens. Fine-tune and Advanced open by uncovering downward while the rows below slide
down to make room, and fold back the same way; with Reduce Motion they open and close at once and a preview's bar holds still.
Sounds are synthesized in the browser, play only in response to your own touches, never on load and never for changes arriving
from another device.

## What exists

| Piece | State |
| --- | --- |
| Gesture-driven app (add, done, delete, steps, reorder, lists, paging, list swipes, top-edge swipe, sound) | Working. |
| First run (Start here) | Working on a new device; devices used before open as they did. |
| Haptics | Built: Android browsers vibrate, the iPhone shell asks the Taptic Engine. **Not yet felt on a real phone.** |
| Clean-sweep picture (Share / Save image) | Working in the browser tests; drawn on the device, nothing uploaded. The share sheet itself **not yet tried on a real phone.** |
| Bring your lists (importers) | Working for text, Markdown, Todoist CSV and any CSV with a header row; read on the device. |
| Local mode (no sign-in) | Working. Lists stay in one browser. |
| Accounts | Working. Username + password; sign-up needs the setup code, or an invitation to a shared list, unless open sign-up is switched on. Change password, recovery code, sign out everywhere and in-app deletion: see Accounts and store readiness. |
| Sync across devices | Working. Devices on one account see each other's changes within about 8 seconds while in use (30 when left idle); offline changes queue and send later. |
| Sharing one list with one person | Working between two accounts on the same server. Tested with two emulated phones, not yet with two real ones. |
| Installable home-screen app | Manifest, icons (with a one-colour icon for Android's themed icons), shortcuts and offline shell are served. |
| Due dates, typed dates, repeats, stars | Working, on every device and through sync. Typed dates are English only and apply to the add field and quick add, not Smart paste. |
| App icon badge | Built; set on each device from its own copy of the lists. **Not yet tried on a real phone.** |
| Reminders (push notifications) | Built and tested against the encryption standard's own example and a stand-in push service. Needs the one-time key setup below; **not yet tried on a real phone.** |
| Assistant endpoint (MCP) | Working at `/mcp`, protected by OAuth 2.1 with PKCE. Nineteen tools covering lists, tasks, steps, dates and Recently deleted. Tested with the official MCP client library. **Not tested with ChatGPT.** |
| Data from earlier versions | Loads unchanged. A stored document without steps, sharing or suggestions is not rewritten by opening it; tests cover a 21-list, 205-task document byte for byte. |

## Run it on this computer

```bash
SETUP_CODE="choose-a-long-random-phrase" npm start
```

Open http://127.0.0.1:8080, open **Settings** (the sliders button, top right of the Lists screen), choose *Create an account*
under **Account and sync** and enter the setup code. Data is stored in `data/quiet-list.sqlite`. Without `SETUP_CODE`, nobody can create an account.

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

After deploying, the connector address is shown under **Settings → Advanced → Assistants** (`https://…/mcp`; signed in, tap
Advanced to open it).
The assistant is sent to a consent page on your server where you sign in and approve. You can untick write access there,
and disconnect any assistant later from the same screen. The page lists what write access allows (among it, to "move, sweep and
delete tasks"), says an assistant cannot "add to your tasks cleared or streak", and says it can be disconnected "under Settings ›
Advanced › Assistants".

With write access approved, the assistant can do what you do with lists and tasks every day. Every change goes through the
same steps the app uses, so it syncs to your devices and to anyone you share a list with.

| Tool | What it does |
| --- | --- |
| `list_lists` | Your lists in order, with colour, emoji and open and done counts. |
| `get_list` | One list's tasks in order, with stars, due dates (time, reminder, repeat) and steps. |
| `list_recently_deleted` | What was deleted in the last 30 days. |
| `add_task`, `edit_task` | Add a task at the top, the bottom, or straight before another task (`before_task_id`, an id from `get_list`; not combined with `position`, and an id that is not a task on that list is refused); or change its text, date, time, reminder or repeat (day, weekday, week, month). |
| `complete_task` | Mark done or not done. A repeating task moves to its next date instead. |
| `star_task` | Star or unstar. Starring moves the task to the top, as in the app. |
| `move_task` | Reorder within a list, or move to another of your lists. |
| `delete_task`, `clear_done_tasks` | Move one task to Recently deleted, or sweep a list's done tasks there ("Sweep done tasks", like Sweep in the app), reporting how many it `swept`. A sweep by the assistant earns nothing: tasks cleared, rewards and the streak count only what the owner sweeps or finishes in the app. |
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
Advice meant for the owner is reworded for an assistant: at 100 lists, `create_list` and `restore_deleted` say "The owner
already has 100 lists, the most there can be. Ask the owner whether to delete one; do not choose one yourself."; on a full
account, "The owner's lists are full. Ask the owner whether to sweep away done tasks or delete something; do not choose anything
yourself." The app keeps its own wording ("You can have up to 100 lists. Delete one you no longer need first.", exported from
`dist/model.js` as `LISTS_FULL`).

**ChatGPT:** not verified. OpenAI's documentation could not be reached from the build environment. Public descriptions say
ChatGPT's developer mode accepts remote MCP servers that use OAuth with discovery and client registration, which is what this
server implements, and that availability depends on your plan. Treat that as a lead, not a fact, until you have added the
connector in your own ChatGPT and seen it list and add a task. If your plan has no custom connectors, nothing here can change that.

## Accounts and store readiness

Both app stores expect an app that offers accounts to let people delete them from inside the app, and to have a privacy policy and a
support page. All of it is built, and none of it changes how an existing account, session, list, share, reminder or assistant
connection works.

**Manage account** (Settings → Account and sync, once signed in; the group also holds Backup): Change password (other devices are signed out, this one stays; "Show"
lets the new password be read before it is set), Recovery code (makes a new one), Sign out on this device, Sign out everywhere
(every device, this one included; assistants stay connected), and Delete account….

**A device that has been signed out** (from elsewhere: a password change, Sign out everywhere, a deleted account, or a sign-in
that ran out) keeps showing the lists it had, because nothing can clear a device from afar, and the sheets say so; a screen reader
hears it too ("Signed out of NAME on this device. Changes made here are kept on this device until you sign in again."). Settings →
Account and sync then says whose lists they are and offers three ways on: sign in again, "Keep these lists on this device" (they
become the browser's own lists, with no account) or "Remove them from this device" (after a confirmation that says this may be the
only copy). Keeping them (as with the lists kept after a deletion) also keeps tasks the browser had added to its own copy of a
list it once copied into the account: they join the account's version of that list, each after the task it followed. A task the
account knows in any form (in a list or in Recently deleted) is the account's to decide about. Signing in as a different account is refused until one of those is chosen, so a signed-out account's lists are never
thrown away without a word. The same holds when the browser's session turns out to belong to a different account (signed in by
another door, such as an assistant's consent page): sync names the account whose lists it holds (`x-quiet-user`), the server
answers 401 instead of handing over the other account's lists, and edits waiting on the device stay queued for their own account.

**Deleting an account** asks for the password, then removes from the server, at once: the account, its sessions, its lists, its
recovery code, reminders and notification addresses, assistant connections with their tokens, lists it shared (the guest loses the
list exactly as when sharing is stopped), invitations nobody used, and its place on lists other people shared with it (those lists
stay with their owners). A wrong password deletes nothing and counts toward the same lockout as sign-in. On the device, the
account's own lists stay as a local copy with no account; lists the browser held from before signing in are kept beside them.
So are the browser's own tasks cleared, clean sweeps and streak days, which were never copied into the account: each count, and
each day's count, is the larger of the browser's and the account's (never a sum, so it cannot be counted twice). The same holds
for "Keep these lists on this device". That differs from signing out, which removes the account's lists from the device and shows the browser's earlier ones. Other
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

**Pages.** `privacy.html`, `support.html` and `delete-account.html` are served signed out, in the app's look (Light, Blossom and
Moonstone have their own, Sunset Lacquer reads as Light, every other theme gets the Jewel page), under the same strict headers,
and are kept for offline use, logo included (`icons/icon.svg` is kept by the offline worker). Cloudflare answers them at
`/privacy`, `/support` and `/delete-account` (the `.html` addresses redirect there); give the stores those addresses. The privacy
page also lists the short note of recent changes kept in a signed-out browser (see Sync behaviour). Every Settings path on the
pages and in the To Do guide names Settings as it is now (Account and sync › Manage account, Account and sync › Backup, Lists ›
Recently deleted, Lists › Bring your lists, Advanced › Assistants), and a unit test (`tests/account.test.mjs`, "the help pages
name what the app has now…") fails if a path names a group or row that is not in the app. No page mentions trophies; rewards
are "tasks cleared, rewards and streak". The privacy page says Bring your lists reads your file on the device and never uploads
or keeps it, and that the clean-sweep picture (Share or Save image) is drawn on the device and carries only the number of tasks
cleared and the day, never a task or list name. Support has answers for bringing lists from another app, how rewards work
("Every task you finish and then sweep away counts once as a task cleared … Tasks brought in already done from another app,
and tasks on a list someone shares with you, are not counted", as the To Do guide says) and turning sounds or haptics off, and
"I deleted something by mistake" adds "If your synced lists ever fill up, the oldest things there make room for new ones." The
delete-account page's button reads "Open Account and sync". All four pages say "Last updated 18 December 2026". Settings ends with an About
group: Gestures and shortcuts, Replay the welcome, Privacy, Support, Delete account when signed in, and the version.
`delete-account.html` links to `/?settings=account#overview`, which opens the app at Settings → Account and sync. Pages opened
from Settings replace one another in the browser history and return to Settings → About on the Lists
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

The manifest also lists a one-colour icon for Android's themed icons (`icons/monochrome-512.png`, purpose `monochrome`: the same
ring-and-tick mark as every other shipped icon, in white at the maskable icon's size; `tools/build-icons.cjs` redraws it with the
rest when a logo is chosen), and `store/android/twa-manifest.json` carries it as `monochromeIconUrl`
(`node tools/twa-manifest.mjs --write`), with the same two shortcuts ("Add a task" and "Open pinned list"); run without
`--write`, the tool says whether the file still matches the web manifest.

**Store kit.** `store/README.md` ("What this kit assumes") describes round 8 as merged but not yet deployed. The App Store and
Google Play listings mention the gentle streak (one quiet day a week never breaks it) and Bring your lists (Microsoft To Do,
Apple Reminders, Todoist, CSV, looked over first); the swipe line reads "Swipe right to finish a task, left for its steps or to
delete it. Every delete can be undone.", and the description is 2,131 characters. The review notes describe Start here as the
first launch and give the current Settings paths; `privacy-answers.md` says the importer, the share picture and haptics stay on
the device. `tools/store-shots.mjs` seeds 137 tasks cleared in nine sweeps (in `tally`), so the ring is full again, and all five
frames for iPhone 6.9", iPhone 6.3" and Android phone were retaken from round 8 (03 is now "earn new looks").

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
- Signing out (and Sign out everywhere) first sends everything waiting, including what an Undo offer was holding back, and waits for a request already on its way ("Sending 1 change to your account first…"). Only if changes still cannot be sent does it stop and say so: "1 change has not reached your account yet. Check the connection, then sign out again. Signing out now would lose it."
- On a slow connection, Undo remembers the change it offered by its id, not its place in the queue, so a change confirmed while the offer is on screen no longer makes Undo keep the delete it offered.
- Two tabs of one browser, signed out: each change, and anything that stores the lists without changing them (the pin switch, starting Focus), goes onto the newest copy any tab has saved, so an edit begun in one tab before another tab added a task never writes that task away, and an edit left without a change shows what the other tab saved meanwhile. The changes are also noted beside the lists (`quiet-list-v1-log`; the stored document is unchanged), so Undo in one tab puts its own copy back and replays what the other tabs did meanwhile. The note keeps only the last ten minutes and at most 100 changes, never a change that carries whole lists (a restore, a replace, a copy into the account, lists or tasks brought in from another app), and starts afresh when Recently deleted is emptied, so no text deleted for good stays in it. An Undo that would need a change no longer in the note does nothing and says "Not undone: the lists were changed in another tab."
- Two tabs signed in to one account: each takes in what the others queued before it saves the device copy, shows it at once, and lets go of a change only once the tab that made it has sent or undone it, so offline changes made in two tabs both reach the account. Undo takes back only the tab's own changes.
- A full account: Recently deleted gives way to the lists themselves. When a change would take an account past 900 kB, the server lets the oldest entries in Recently deleted go until it fits; only when the lists alone are full is a change refused ("Your lists are full. Sweep away some done tasks, or delete what you no longer need."). A sweep or a delete therefore frees room at once (each swept task used to become a larger Recently deleted entry, so sweeping on a full account was refused with the very message that advised it). Changes that clear things away (`award_sweep`, `clear_done`, `delete_item`, `delete_list`, `delete_step`, `empty_trash`) may run up to 60 kB over for the moment, because a sweep first marks its tasks (`swept: true`) and the next change takes them away. Copying a browser's lists into an account and Bring your lists both plan for this: they weigh the lists alone.

## Verification

```bash
npm test
```

```bash
npm run test:e2e
```

- `npm test`: 188 tests. Model (insert position, move, Recently deleted, tasks cleared, steps, suggestions, list pointers), server (sign-up gate, lockout, two-device sync, retry safety, cross-account isolation, cross-site refusal, OAuth attack cases, revoke, sharing between two accounts including forged pointers and expiry, suggestions applied only on approval, the sharing table healing itself), and the official MCP client library end to end. Round 5 adds: twelve colours, list icons, due dates, the streak; Web Push
encryption reproducing RFC 8291's worked example byte for byte, a signed VAPID token, reminders sent once at their time and only
to their owner, the reminder index following moves, completions and deletions, and dead devices being forgotten. Round 6 adds: thirty colours with the picker and model in step, the typed-date reader (twenty phrases that must parse, fourteen that must not, such as "1/2 cup" or "mondays"), repeat dates across month ends and weekends, stars, and the assistant completing a repeating task. A 21-list, 205-task document in the previous version's shape is checked to load byte for byte and to change only where it is edited. Round 7 adds the assistant's full set of tools, each through the endpoint and through the official MCP client library: lists created, renamed, recoloured, reordered, deleted and restored; tasks starred, moved within and across lists, deleted, restored and cleared; steps; times turned into the right moment for a time zone, with the reminder index following; and refusals (an unknown colour or list, a guest's assistant on a shared list, deleting a shared or last list, a read-only connection). Round 8 (rewards, 85 tests in all): a sweep counts every done task it takes and a clean sweep when nothing is left open, and a swept task brought back from Recently deleted is never counted again; nothing is counted for an empty sweep, for finishing a list, or on a list only shared with you; the old award from cached apps is accepted and changes nothing; old documents (`stats: { cleared: 9 }`) are stored byte for byte and read as 45 tasks cleared and 9 clean sweeps; a document written by this version keeps its tallies through every write the previous version's model makes (it is kept in the tests for that); every stats write keeps every field and stops at the cap; Undo restores tasks and counts with and without an account; and the ladder itself (fifteen rungs at their totals, every theme and sound pack either free or on it, what is kept from before, the stars past the last rung). The motion round adds a loudness ladder for the sounds, read from the envelopes each cue schedules, in all five packs.
- `npm run test:e2e` (needs Playwright + Chromium): 197 scenarios at emulated iPhone and Android sizes with real one- and two-finger touch events, and at desktop size with mouse and keyboard. Everything the earlier versions tested (every gesture and its non-gesture twin, gesture conflicts, zoom, sound rules, rewards and finales, search, move, Recently deleted, safe areas, sheet dismissal, frame times with the processor slowed 4x, two phones syncing on one account, offline catch-up, the assistant flow), plus: steps by part-way swipe, chip, toolbar and keyboard, with the full swipe still deleting; Smart paste review, edit and undo; Focus sessions including the Reduce Motion version; the top-edge swipe (hint only at the edge, release, cancel, and scrolling / pull-to-add / swipes / paging unaffected); home-screen shortcut addresses; the old-shape 21-list document; the assistant's suggestions approved and dismissed across two phones; one list shared between two accounts on separate devices; and, new: every one of the thirty colours on every theme, typed dates, repeats, stars, the badge, the Today tile and Harmonise with Undo; renaming by holding the title or a list's name (and holding the card still reordering), tapping under the last task to add at the end, the two-stop list swipe and pull-up that sweep done tasks and count them, and every finale previewed without choosing anything. Round 8 adds: the travelling list's header compared with the real one mid-drag (title, count, progress bar, buttons; three looks, with and without the island) and nothing animating at the hand-over; flicks in a row all counting; the pull-up sweep from a touch that starts at the end, from a scroll that arrives there mid-gesture and on a short list, with early release, un-arming, a cancelled touch, a second finger, editing, the top-edge swipe taking over, Reduce Motion, and its neighbours unaffected; the list swipe's magnetic stops with their labels and single ticks; the sweep pill, button and stops measured for contrast on six themes, solid and glass (lowest 4.8:1); Quiet mode; and the keyboard twins on the Lists screen. Also: fingers at real speeds (flicks at the end of a list, fast scrolls that overshoot it and stop, coarse test-rig flicks) never sweeping or arming while pulls that settle do, and so does a pull let go the instant it arms (it said "Release to sweep", so letting go sweeps); the browser's own scroll held off during a pull that began mid-scroll, and the same touch pulling again after coming back; the release with the Done section open watched frame by frame (never a bare screen, the list closing as one piece, the pill gone before the toast arrives); the Lists-screen sweep closing over the same gold strip and words; a second finger calling a list swipe off; and, while a list is still arriving, taps going through to it, task swipes and nudges turning no page, and unsent words travelling with the lists. Rewards: finishing a list (its small moment, the invitation, nothing earned); a sweep with tasks left open (the pill above the toast counting up from the old total, no finale, a tap on it opening Rewards, gone in under four seconds, Undo); a clean sweep (the swept rows seen before the room dims, the card, the chosen finale, both counts, its own sound and pattern, the toast's Undo in reach above the dimming, the waves settling into "All quiet" as the card leaves, Undo while the card is still up); reaching a reward (the unlock card, Use it now, Later, and Undo taking the new look back) and a first big sweep unlocking three on one card; the same moments from the Lists screen; the Rewards sheet on phone and desktop (the path and each rung's state, no trophies anywhere); previews choosing and storing nothing, a previewed theme going back by itself, and the sheet not moving by a pixel with or without the browser's scroll anchoring; locked themes and sound packs in Settings; choices kept from before rewards had totals; the gold star past the last rung; all of it with Reduce Motion; a clean sweep on one phone arriving on the other as a number only; sweeps in a row from the Lists screen, a reward reached by the first still getting its card, once; the clean-sweep card solid and whole from its first frame and the finale waiting for its count; the all-done mark coming up only as the finished row clears it; a card holding the room on phone and desktop (Tab stays on it, Back closes it, focus comes back, the list's waves hidden beside it); a sweep that came to less elsewhere taking back what was put to use from it; a 320px phone at the largest text size (the pill above a two-line toast, three rewards on one card with both buttons in sight, totals inside their rings, the path wrapping only between phrases, the preview note clear of the last reward, the lock tags clear of the names); and every reward surface measured for contrast in all ten themes, solid and frosted glass at 100%, with a warm list open (lowest 5.4:1 over 1,124 measurements; a list at rest 6.4:1). The motion round adds: a sheet let go after a short drag settling once with nothing replayed, giving a little upward, and turned round either way; the tile becoming the header and back with nothing clipped or left behind and the other tiles never fading; rows kept as the same nodes across a redraw, Done rows moving one way only, a second toast never blinking the first, presses shown on touch-down and dropped on travel, a ticked step leaving the others still; launch in the saved look on the saved screen; and one cue each for moving, starring, picking and the Today tile. After its review: Back turned round by a tap on either tile with focus kept, a short swipe gliding home, a card following the mouse, the segmented thumb at 320 wide with every text size, a tap ticking the task it came down on (the page's moves held still while it is measured and touched, and a touch within 250ms and 30px of the lift ticking nothing, as the double-tap rule says), a touch that came down on a circle ticking it when the circle slides away before the lift (the finger lifting in the gap beside the rows or on the next task's words) and opening nothing, long frames per everyday move at 4x, a sheet changing height by transform and clip with its buttons held still, the editing card's lower edge on every frame, and Match phone opening light before the stylesheet arrives. `ONLY=<pattern>` runs a subset.
- Contrast is measured from rendered pixels, not from colour tokens: each scenario photographs the screen with and without its text and compares the text colour with what is really behind every glyph. Across six themes, Solid and Frosted glass at 10%, 55% and 100% transparency, at phone and desktop sizes, the lowest text contrast is 4.58:1 (on a solid list tile) and the lowest icon contrast 14:1; every one of the thirty colours keeps its tile text at 4.6:1 or more on all six themes and its list header at 4.9:1 or more; across the seven task card styles the lowest is 5.1:1 (the targets are 4.5:1 and 3:1).
- `tests/worker-smoke.mjs`: the same server in Cloudflare's local Workers runtime with a local D1 database (`npm run cf:dev`), including steps, suggestions and sharing.

- Round 8 (accounts and store readiness) adds 25 unit tests in `tests/account.test.mjs` and `tests/sync.test.mjs`: deletion checked table by table against two other linked accounts; wrong password; password change; sign out everywhere; recovery (once only, indistinguishable failures, throttling); open sign-up on and off with its limits; a database built from the previously deployed tables upgraded in place with nothing lost; the meta and asset-link routes; the polling schedule on a fake clock; and which lists stay on a device after deletion. Two more browser scenarios walk the whole account life on a phone (code shown once, change password, sign out everywhere, recover, delete, lists still on the device, no row left on the server), measure every new screen's contrast on six themes and two surfaces (lowest 5.4:1) and the three pages in both looks (lowest 6.4:1), and open the pages at 390 and 320 px, from Settings and back, and offline. The Worker smoke test covers the same routes in the Workers runtime, where deletion runs as one database batch.
- After two independent reviews of that work, ten more unit tests (35 in the two files, 96 in `npm test`) and one more browser scenario pin what was fixed. Races are made to happen every time, not sometimes, by a test database that holds chosen statements at a gate: forty sign-ups at once make five accounts, forty password guesses reach eight password checks, and a sign-in that has read the old password hash gets no session once the password has changed, been recovered or the account is gone. Also: invitations counting toward both limits while sign-up is open; an IPv6 /64 as one address; the daily cap of 0; text-only names, passwords and codes; a guest who held nothing but a shared list; the tables to check read from the database itself; and the statements on the three pages matched against what the server does. In the browser: the recovery code survives a tap outside, Escape pressed repeatedly, a swipe down and a forced close; a deletion whose answer is lost still leaves the lists on the device (connection dropped, server unreachable afterwards, app closed mid-request); a device signed out from elsewhere offers Keep or Remove, refuses a different sign-in until one is chosen, and keeps its contrast in all six themes; and a session in the same browser that belongs to a busier account neither replaces the held lists nor receives their waiting edit.
- A security check after that found a sheet left open while another tab signed in to a different account (same password) could delete that other account, sync re-sending about 17 times a second (hidden tabs too) while the server answered errors, requests in flight during a deletion re-creating rows for the deleted account, a recovery code lost to a reload, recovery leaving assistants connected, and a boolean `true` opening sign-up. Three more unit tests (38 in the two files, 99 in `npm test`) pin the fixes: every write a request in flight can make (recovery code, invitation, joining a list, reminder, assistant approval, code exchange, token refresh) is stopped at the moment of deletion and checked to leave nothing behind and no list shared with nobody; the retry schedule on a fake clock (2 s doubling to a minute, Retry-After, nothing while hidden, one try on coming back, sent at once on purpose or back online); and recovery cutting assistants off. In the browser: two tabs of one browser, the second signing in to another account, while the first has a Delete account or Change password sheet open (refused, nothing sent once the first tab knows); a reload asks before throwing an unsaved recovery code away; and a server answering 503 is tried twice in three seconds, not fifty. The Worker smoke test adds the refused request naming another account, a token refresh, recovery cutting off an assistant, and a fresh invitation link replacing an unused one.
- Round 8's polish adds six unit test files, in the order `npm test` runs them: `tests/haptics.test.mjs` (the seven names and their patterns, unknown names ignored, the switch, the shell asked by name instead of the browser, the switch offered only where something can be felt, a refusing engine never throwing); `tests/share-card.test.mjs` (the words, one and many, the weekday; exactly five words drawn, all inside the picture, top to bottom, in a dark and a pale room; nothing else given to it can reach it; the pale-room edge only for a list colour close to the room, and the hairline always; and the single-file preview joining every module with no clash of top-level names); `tests/importers.test.mjs` (CSV quoting, dates decided once per column, text, Markdown and Reminders glyphs, dash bullets and `stripMark`, Todoist CSV with its labels, sections and deadlines counted, generic CSV with list, done and status columns, odd input never throwing, planning with and without merging and never into a list shared with you, done tasks never counted as cleared, retries adding nothing, the 100-list limit, lists past it not counted as cut tasks, the size budget and the account-room budget matching the server's limit, colours unchanged by the merge switch, and a signed-in round trip through the server to a second device); `tests/welcome.test.mjs` (Start here in both wordings, its rung arithmetic and the examples); `tests/streak.test.mjs` (15 tests: days in a row, today never against it; a quiet day absorbed and shown; two in a row or two within seven days a break, quiet days exactly seven apart both forgiven; the best streak, and the one kept as days are let go; month and year ends, clock changes, a leap day and a date ahead of today; junk days ignored and the input untouched; a hundred days reached with `stats.days` kept at 21; the 400-day record; a streak longer than the record still counting and its whole length kept as the best once it ends; a malformed carry dropped; the streak worked out once per change of its days; only the streak going now shown with quiet days; documents from before loading byte for byte; unknown `stats` and `streak` fields kept on every write; the previous version's writes shortening nothing; a backup carrying the record; and the server keeping the record, the best and unknown stats fields through a replace and a counted day); and `tests/store.test.mjs` (the signed-out change note: what Undo replays, what it never keeps, how it ages out). Existing files gain: in `tests/sound.test.mjs`, a cue on a line cutting short the one still sounding there (notes still to come never start), a pack readied while nothing is going on so its first cue builds no room and no noise, and, without idle callbacks (Safari), a first touch that opens a sheet finding them built by its click; in `tests/sync.test.mjs`, tasks added to a browser's copy of a copied list being kept, Undo and settling on a slow connection (made to happen every time with a request held at a gate) and two tabs signed in to one account, offline; in `tests/server.test.mjs`, the connector's sweep wording.
- Browser scenarios from round 8's polish, each block named by its prefix (`ONLY='\[f1\]'` runs one). Every browser context is marked as used before (`USED_BEFORE`), so earlier scenarios still start on the sample lists; a scenario opts into a first run with `run(name, { firstRun: true, … })`. `[f1]`: the first run and its sweep, adding one's own task, Reduce Motion, 320px, a mouse, devices used before, Replay the welcome (never doubling it), the left-swipe overshoot and a share-link arrival. `[f2]`: a quiet day keeping an 11-day streak, the streak chip (a button, "Rewards: 11-day streak", with a full-size target) opening Rewards, the week's dots and "5 of 7 days", today's dot filling on a tick and the record written; a real break on a 320px phone with the best read from the long record, every word and dot inside the screen up to the largest text size, and the words (lowest 4.7:1) and dots (3:1 and up) measured in Jewel, Light, Blossom and Aurora, solid and frosted glass; a quiet day under a better best showing both lines, the words under the ring at 320px with no phrase broken; a real break after a quiet day showing no quiet day; the week drawn still with Reduce Motion; and the chip answering a hover on desktop. `[f34]`: a knock for each gesture and none for taps (a task done, a delete arming and not knocking again, Undo, Quiet mode), the switch right after Quiet mode, kept across a reload and independent of Quiet mode; no switch on a desktop, and in the iPhone shell the switch offered and the shell asked by name; a pager dot changing list without a knock while a swipe that lands is felt; the share button in the card's corner (44px), nothing drawn until it is asked for, a 1080 × 1350 PNG holding only the five words, then the card moving on to the unlock card; where files can be shared, the sheet getting the file while the card waits past its usual time, with Reduce Motion, and a touch elsewhere on the card not sharing; the picture's colours in all ten themes with the palest and deepest list colours (title at least 7:1, the day and the name 4.5:1, the number on its pill 4.5:1; lowest measured 13.4, 7.1 and 5.1); and, on a desktop by keyboard, focus on the share button holding the card, the card leaving once focus moves on, and a picture that cannot be made saying so on the card's foot line. `[f5]`: paste, look it over, merge, rename, bring in and one Undo (phone); a Todoist CSV file, a file that is not text and an empty file (desktop); Reduce Motion; and a Windows CSV with UK dates, one list too many, Back by keyboard, and the guide and back (desktop). `[f6]`: one Look in six ready-made looks at iPhone 13 size (one tap puts on theme, cards and surface; the radios below agree; a locked look shows its padlock and total, previews without scrolling the sheet, ends itself or on Stop and stores nothing; Fine-tune opens and closes; the groups come in order with Advanced folded; nothing wider than the screen; every swatch a 44px+ target); Reduce Motion on desktop (Fine-tune at once, a still preview bar, arrow keys moving through the looks); a 320px phone at the largest text size (Jewel box, Daylight and Neon nights fit, every look's picture one height when a name wraps, every text in the Look group 4.5:1 or better, lowest 6.61); and a preview that never sticks (a locked look's name says its padlock and total; the chosen look, a refused theme, a usable theme and the transparency slider mid-drag each put the chosen look back, and it stays after Settings closes; Stop is 44px). `[bv]`: the status bar and toolbar taking the colour under them (the room, an open list's header, a sheet, the Focus picker and stage over a pale and a dark header, checked against the pixel actually on screen; the home-screen band; the Lists screen's top edge meeting the toolbar); warm washes staying light on the dark themes, and Light, Sunset Lacquer and Blossom keeping their own room and accent (Light's Lists screen sampled for a khaki cast); a theme change landing in one piece under a thin veil with no second wave, and with Reduce Motion; and the header dot, the disclosure chevron, the flame, the brand mark and the clean sweep's dim on the pale themes, measured beside the card. The account pages' scenario now also checks the toolbar colour in a list and on the Lists screen and measures the pages in Blossom and Moonstone too, and the paging hand-over check rounds each measure to the hundredth before comparing to the half pixel, so float noise from the travelling pane's scale is not read as a move. `[bl]`: long names on a 320px phone at the largest text (the longest name allowed, 80 characters, an unbroken word, a one-letter name, emoji, Hebrew and Arabic, through the header, Focus, List options, the Due sheet, a move toast, All lists, Settings' Replace confirm and the assistant's tidy-up toast), and Focus with three ordinary long tasks, running and once complete (every card holding its words and its check, the third in sight, the foot on one row, the last card scrolling whole into view); the shared layout check now asserts the 44px targets and that a point just inside the list's top edge or the count's bottom edge is never a pager dot (the floor for other controls stays 28px). `[bm]`: a left swipe ticking at the steps stop and again at delete, and the search magnifier staying upright; a double tap as one tap (circles, drafts, a list opening, sheets) while the same control twice and a steady rhythm still count; the clean-sweep card landing on a dimmed room, its news turning as the count lands and its crossfade into the unlock card; the Reduce Motion versions; and the reward pill keeping one width while its count only climbs. Older scenarios now space out taps that the double-tap rule would merge, and reward checks wait for the news. `[bp]`: a 300-task list (swipe icons drawn only mid-swipe, every row read out, near rows gliding, the screen out of view asleep; Back from part-way down passing the far rows over, and opened again with the place and every row's height kept, no row left passed over and every task in the accessibility tree), and Rewards rising with its path filled as the sheet comes up, never seen empty, all at once with Reduce Motion. `[ba]`: two signed-out tabs (Undo, an edit, the pin switch and starting Focus in one never delete what the other added; Undo after the other tab emptied Recently deleted); two tabs signed in and offline; a slow connection (Undo takes back everything it offered while an earlier change is confirmed, signing out waits for a change on its way, a device signed out from elsewhere says so to a screen reader); task words and numbers; List options on iPhone and Android (no keyboard over the sheet; the pin switch only on Android); the iPhone shell's invitation link; the help pages' logo offline after a fresh install; and the monochrome icon, checked to be the same shape as the maskable icon's mark.
- Round 8's final pass adds five unit tests (188 in `npm test`): in `tests/account.test.mjs`, the help pages naming only Settings paths a person can follow in the app; in `tests/server.test.mjs`, a full account that still sweeps and deletes (Recently deleted giving way, only the lists themselves full), an assistant at the list limit told the choice is the owner's, and tasks brought in syncing through the server still marked as counted; and in `tests/sync.test.mjs`, letting go of an account keeping the browser's own tasks cleared, clean sweeps and streak days, without counting them twice. Existing tests now also check `before_task_id`, the `swept` count and the consent wording (`tests/server.test.mjs`), reminders for tasks brought in (`tests/push.test.mjs`), the list-limit wording (`tests/sync.test.mjs`) and the damaged-backup message (`tests/model.test.mjs`).
- Browser scenarios from round 8's final pass, in eight more blocks (`ONLY='\[z-asks\]'` runs one). `[z-asks]`: every frame of real page turns at the smallest and the largest text, the progress bar staying below the count; and pulling up to sweep right after adding a task, ticking a daily task or a step, adding a step or tapping under the last task (iPhone 13 and Pixel 7 sizes), while half a step or half a task typed still holds it off. `[z-seams]`: Replay the welcome after a sweep, and after Start here was deleted, counting nothing again; counts over a thousand with separators, and 0-9 kept on a phone set to Arabic; and a browser holding more than an account may, copied into a new account (two lists of three copied, the third named and left in the browser). `[z-looks]`: a button not ready yet as a quiet well in every theme, its pair on one row at 320px and the largest text, its colour fading in as it wakes; an open list's count under its name, with an icon and without; the warm pale rooms (rings in the accent, an evening toast, rosy chips, Sunset Lacquer's dusk indigo scrim, finished cards cleared rather than drained); and the date, streak and count chips as 44px targets. `[z-motion]`: a list taking the screen as one clean cut with Reduce Motion; anything chosen under Fine-tune landing in one piece; a sheet closed from over Settings sliding off in sight and in silence; a task typed below the list or between two landing where it was typed, with no blank frame; and three taps a second on the top circle each ticking a task, while a double tap ticks one. `[z-ship]`: a keyboard clean sweep (the names of Sweep clean and the count chip, the card taking focus, Tab to its picture button, Escape giving focus back), also with Reduce Motion; Fine-tune after a Look preview saying the theme and surface chosen; and the pin, Remind me and Bring merge switches named by their label alone. `[z-speed]`, traced in Chrome: a sheet rising, springing home after a short drag and leaving on the compositor, and Rewards rising there while its path is filled; Rewards opened again with the processor slowed 4x (no rung rebuilt, none in view drawn blank as the sheet rises, every reward's Preview read out and reachable); Settings at 4x (the groups below the first screen waiting out the frame that answers the tap, never in view undrawn, all drawn and read out once the sheet is up); and Back on a 300-task list (the Lists screen woken and the far rows passed over while the finger is down, a cancelled press drawing them again, the list set aside after its rows fade, no row restyled mid-fold, the screen behind redrawn only after landing, and the place kept). `[z-final-a]`, the seams between those blocks: Back on a 300-task list, then a tap at once on another tile's place, over a task's circle and over its words, each tap opening that tile with no task of the list folding away ticked, changed or opened for editing; a browser's list copied into an account whose lists are small but whose Recently deleted is large: the copy goes in, and the oldest of Recently deleted makes room; and words typed in "New task here" kept by Back (below the last task) and by a pager dot (between two), once and where they were typed, with nothing left over the screen arriving and no Add sound on Back, while an empty one adds nothing (also with Reduce Motion). `[z-final-b]`, everyday use on a phone: pull up to sweep at everyday paces at iPhone 13 and Pixel 7 sizes and with Reduce Motion (a steady 140px over half a second and 160px over 400ms, a moderate 130px over 450ms, all lifted at once, and a brisk pull that eases), each arming with its tick and the phone's, sweeping on release, with Undo, while a flick at the end neither arms nor sweeps; no focus ring for a finger after Back straight from launch or after a task added with Enter, on a task typed under the last task or edited and saved with Enter, or on a list renamed with Enter (the focus still placed), a real Tab still ringing, the same in a browser without the `focusVisible` option (the app holding the ring off itself, its mark gone once focus moves on), and with keys at phone size Back and Enter still ringing; and the toast over a row, photographed with the row there and hidden, in Jewel and Blossom (Solid, and frosted glass at 100%) and Light (Solid): Solid shows nothing of the row, and glass at most 3 of 255, blurred.
- `node tools/check-ios-bridge.mjs` (19 of 19) also checks that finishing a task asks the phone for its success haptic, that Settings shows the Haptics switch inside the shell, that nothing is asked with it switched off, that a clean sweep's card offers no Save image inside the shell, and the status bar's words: light over Start here on a first launch, then dark over a pale list header with the sample lists.

Not verified, needs real hardware: iPhone Safari and Android Chrome themselves (the two-finger spread, whether Safari honours the zoom opt-out over the rows, the part-way swipe distance under a real thumb, the top-edge swipe's reach and how it sits with the status bar and Dynamic Island), how frosted glass looks and performs on a real phone GPU, long-pressing the installed icon for shortcuts (Android only; iOS has no such menu for web apps), how the sounds actually sound, how each knock feels on Android hardware and through the Taptic Engine, the share sheet itself (iPhone Safari and Android Chrome share files; desktop Chrome mostly saves), the iPhone home-screen app's status-bar band (checked only in a desktop browser with a simulated 47px status bar; switching the meta tag to `default` is the other option, and would reach only new installs), screen readers, two real people sharing a list, and ChatGPT as the connected assistant.

## Layout

- `dist/` — the app. `model.js` (data rules, shared with the server, including the streak's `streakIn`), `store.js` (browser-local lists and the signed-out change note), `sync.js` (account copy, change queue and the polling rhythm), `account.js` (manage account, recovery code, deletion, About), `haptics.js` (named knocks: the browser's vibration or the iPhone shell's), `share-card.js` (the clean-sweep picture, drawn on a canvas, shared or saved), `importers.js` (reading other apps' lists, text, Markdown, Todoist CSV and any CSV with a header row, and planning the one batch of changes that brings them in; pure, no DOM), `sw.js` (offline shell). `privacy.html`, `support.html`, `delete-account.html` and the guide `moving-from-microsoft-to-do.html` share `pages.css` and `pages.js`.
- `server/app.js` — the whole server as one portable handler. `node.js` and `worker.js` are thin hosts for it.
- `server/push.js` — Web Push (message encryption and VAPID) with Web Crypto only, no library.
- `server/migrations/` — database schema for Cloudflare D1. `0002_shares.sql` adds the sharing table, `0003_reminders.sql` the reminder tables and `0004_recovery.sql` the recovery-code table; the server also creates them on first use, so a deploy needs no manual step.
- `tests/` — all of the above.
- `store/` — what the two app stores need: `README.md` (the checklist for both), the listing, graphics, the Android wrapper (`store/android`) and the iPhone shell (`store/ios`), each of those two with its own README.
