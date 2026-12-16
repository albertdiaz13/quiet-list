# Google Play listing (Play Console)

Everything typed into the Play Console, in the order its menu asks for it. Text to paste is in grey boxes, with
its length and the limit. Replace `YOUR-DOMAIN` with the address you bought. US English; English only for now.

## Read this before pasting anything

You paste this on day 1 or 2, before the closed test starts (`store/README.md`, step 21): Google shares the
listing with every testing track and will not start a closed test without it. The boxes describe the app **once
two branches are merged and deployed** (`store/README.md`, "What this kit assumes"). Three marks:

- **[accounts]** needs the store-readiness branch: accounts anyone can open, deleting the account from inside
  the app, the privacy, support and delete-account pages. Without it there is no fallback: do not send anything
  to Google (the first gate in `store/README.md`).
- **[rewards]** needs the reward branch: "tasks cleared", the clean sweep and the Rewards sheet. If it is not in
  when you paste, use the fallbacks, and replace them when it is.
- **[try first]** is not in any box. These lines depend on the phone itself, on a second person or on a real
  assistant app, and **none of them has been tried on a device**. Add each one only after you have seen it work
  on your test phone ("Add after you have seen it work", below).

Everything here can be changed later; each change goes through a short review.

Google's rules for this text: no "best", "#1", "top", "new", "free", "sale" or similar in the title, the short
description, the icon or the graphics; no emoji in the title; no calls to action such as "download now".
The advice against "new" is aimed at claims about the app ("New!"). Here it describes what is earned ("earn
new themes", and the screenshot caption "Earn new looks."). If the console objects all the same, the short
description still fits with "more" in its place, and frame 3's caption is one line in `tools/store-shots.mjs`.

## Create app

| Field | Answer |
| --- | --- |
| App name | `Quiet List: Calm To-Do & Tasks` (30 of 30) |
| Default language | English (United States) |
| App or game | App |
| Free or paid | Free. This cannot be changed to paid later. |

## Main store listing

**Grow users → Store presence → Main store listing.**

### Short description (80) **[rewards]**

```
A calm, colorful to-do list. Swipe to finish, sweep to clear, earn new themes.
```

78 characters. Fallback without **[rewards]** (76):

```
A calm, colorful to-do list. Swipe to finish, then sweep the done pile away.
```

### Full description (4000)

```
Quiet List is a to-do list that gets quieter as you go.

Write down what is on your mind. Swipe a task to finish it. When the done pile has grown, sweep it away and watch the list go still. That is the whole idea, and it feels good every time.

FINISH WITH A SWIPE
• Swipe right to finish a task, left to delete it. Every delete can be undone.
• Pull down to add. Hold and drag to reorder.
• Every gesture also has a plain button, so nothing is hidden.

SWEEP IT CLEAN
• Pull up past the end of a list and its finished tasks are swept away together.
• Sweep a list with nothing left open and you get a clean sweep, with the finale you chose.
• Swept tasks wait in Recently deleted for 30 days, in case you change your mind.

EARN NEW LOOKS
• Every task you sweep counts. Reach the next total and something new is yours: a theme, a sound pack or a finale.
• Nothing is random and nothing is for sale. Finish things, get nice things.
• Ten themes, from deep Jewel to Blossom and Black Gold, five sound packs, and a Quiet mode with no sound at all.

TYPE IT, IT'S DATED
• Type "dentist fri 3pm" and the task is set for Friday at 3:00.
• Repeat daily, on weekdays, weekly or monthly.
• A Today card gathers everything due or overdue, across all your lists.

MADE FOR REAL LISTS
• Lists in thirty colors, each with its own emoji and a ring that fills as you finish.
• Paste a whole note and turn it into tasks.
• Break a task into up to three steps. Star what matters.
• Focus: choose three tasks and see only those.
• Can't decide? Let the dice pick one.
• Search every list at once.

YOURS, AND PRIVATE
• No account needed. Without one, your lists never leave your phone.
• Make an account with a username and a password (no email address) to sync between your devices.
• No ads. No analytics. No tracking.
• Delete your account from inside the app whenever you like.
• Copy a full backup of your lists whenever you like.

No subscription.
```

1,936 characters as written.

**If the reward branch is not in yet [rewards]:** replace the first two lines under EARN NEW LOOKS with
`• Clear lists to earn trophies and new finales: fireworks, petals, shooting stars and more.` (keep the third),
and the second line under SWEEP IT CLEAN with `• Finish every task on a list and a finale plays.`

**Add after you have seen it work [try first]:** each line below, at the place given, once the condition is
true on your own Android phone (the closed test is the time). Leave out any that did not work.

| Add | Where | Only when |
| --- | --- | --- |
| `• Spread two fingers to slip a task in between two others.` | after "Pull down to add…" | the spread worked under your own fingers |
| `• With an account, turn on reminders and a notification arrives at the time you set.` | after "A Today card…" | the server's reminder key is set (`store/README.md`, step 12) and a reminder arrived on the phone, from the installed app |
| `• Press and hold the app's icon to add a task or open your pinned list.` | after "Search every list at once." | both shortcuts opened the right screen from the installed app's icon |
| `• Share one list with one person: the groceries, the packing, the plan.` | after "Make an account…" | you and a second person, each on a real phone, have shared a list (only two emulated phones have) |
| `• Works with no connection at all.` | after "No account needed…" | the Airplane Mode test in `store/android/README.md` passed |
| `• Back up everything to a file that is yours.` in place of `• Copy a full backup of your lists whenever you like.` | the last line under YOURS, AND PRIVATE | "Download a backup file" saved a file from the installed app |
| the two lines of the block below, with an empty line before | before "No subscription." | you connected a real assistant app to a real account and it added a task (only the official client library has been tried) |

```
IF YOU USE AN AI ASSISTANT
• With an account, an assistant that supports custom connectors (MCP) can add, tidy or tick off tasks for you. You approve the connection first, it only ever sees your own lists, and you can disconnect it at any time.
```

All of them together bring the description to about 2,500 characters, well inside the limit.

### Graphics

| Slot | File | Size |
| --- | --- | --- |
| App icon | `store/graphics/play-icon-512.png` | 512 x 512 |
| Feature graphic | `store/graphics/play-feature-graphic-1024x500.png` | 1024 x 500 |
| Phone screenshots, in order | every file in `store/screenshots/android-phone/` | 1440 x 2560 (9:16) |

The icon and the feature graphic are drawn from the logo in `store/logo.txt`: choose the logo before you upload
them (`store/README.md`, step 2). Google needs at least two phone screenshots before a closed test can start.
Frame 3 ("Earn new looks.") is made only from a build with the Rewards sheet, so the folder holds four pictures
until the reward branch is in, and five after it. The icon and the screenshots can be replaced at any time,
including during the closed test: retake the set from the final build (`node tools/store-shots.mjs`) and
upload it again. Leave the tablet and Chromebook slots empty.

Two things Google recommends that these pictures only partly follow, so you know: it advises against phone
outlines in screenshots ("device imagery"), and against a feature graphic that repeats the icon. The
screenshots use a plain outline with no brand on it, and the feature graphic uses the mark as a large
background shape beside the name. Neither is a rule that blocks publishing.

### Category, tags, contact

| Field | Answer |
| --- | --- |
| App category | Productivity |
| Tags | The closest the console offers to: To-do list, Task management, Productivity |
| Email | your support address (the same one as `CONTACT_EMAIL`) |
| Website | `https://YOUR-DOMAIN/` |
| Phone | leave empty |

## App content

**Policy and programs → App content.** Every item here must be finished before a release can go to review.

| Item | Answer |
| --- | --- |
| Privacy policy **[accounts]** | `https://YOUR-DOMAIN/privacy` |
| App access | "All or some functionality is restricted". Add the demo account from `review-notes.md` and paste its Google note. |
| Ads | No, my app does not contain ads |
| Content rating | Start the questionnaire; category "Utility, Productivity, Communication, or Other"; answers below |
| Target audience | 13 to 15, 16 to 17, 18 and over. Not designed for children. Could the listing appeal to children by accident: No. |
| News app | No |
| Data safety **[accounts]** | `privacy-answers.md` |
| Government app | No |
| Financial features | My app does not provide any financial features |
| Health | No health features |
| Advertising ID | No |

### Content rating questionnaire

Answer by meaning; the wording changes.

| Question | Answer |
| --- | --- |
| Violence, blood, fear | No |
| Sexuality, nudity | No |
| Language | No |
| Controlled substances | No |
| Gambling, simulated gambling, cash prizes | No |
| Can users interact or exchange content with other users? | **Yes.** One list can be shared with one person the owner invites; both can write tasks on it. |
| Is everything users exchange public? Can strangers meet? | No. Invitation by private link only, one person per list. |
| Can users block or leave? | Yes. Either person can stop the sharing at any time. |
| Does the app share the user's location? | No |
| Can users buy digital goods? | No |
| Is the app a browser or search engine? | No |

Expect "Everyone" with the note "Users Interact".

## Release notes ("What's new", 500 per language)

First release:

```
Hello. This is the first release of Quiet List: swipe to finish, sweep it clean, and tell us what you think.
```

## Countries

Start with the United States, Canada, the United Kingdom, Ireland, Australia and New Zealand. The closed test
has its own list of countries (`store/android/README.md`, step 7): every tester must live in one of them.

Ireland is in the European Union, so Google asks for your EU trader status, as Apple does (`app-store.md`,
"Other declarations", says why). Leave Ireland out if you would rather not answer it yet.
