# App Store listing (App Store Connect)

Everything typed into App Store Connect for version 1.0, in the order its screens ask for it. Text to paste is
in grey boxes, with its length and the limit. Replace `YOUR-DOMAIN` with the address you bought.

Written in US English ("colorful"), for the English-speaking stores. The app is English only, so do not add
other languages yet.

## Read this before pasting anything

The boxes describe the app **once two branches are merged and deployed** (`store/README.md`, "What this kit
assumes"). Three marks show what depends on more than that:

- **[accounts]** needs the store-readiness branch: accounts anyone can open, deleting the account from inside
  the app, the privacy, support and delete-account pages.
- **[rewards]** needs the reward branch: one number, "tasks cleared", that unlocks themes, sound packs and
  finales, the clean sweep, and the Rewards sheet.
- **[try first]** is not in any box. These lines depend on the phone itself, on a second person or on a real
  assistant app, and **none of them has been tried on a device**. They are listed under "Add after you have
  seen it work"; add each one only once you have seen it work on your own iPhone. Some also need a change to
  the app that is not built yet (`store/ios/README.md`, "Still to build").

If you paste before a branch is in, use the fallback beside its mark, and come back when it is: the
description can be changed with the next version, the promotional text at any time.

## App information

| Field | Limit | Paste | Length |
| --- | --- | --- | --- |
| Name | 30 | `Quiet List: To-Do & Checklist` | 29 |
| Subtitle | 30 | `Swipe to finish, sweep to calm` | 30 |
| Primary category | | Productivity | |
| Secondary category | | Lifestyle | |
| Content rights | | Does not contain, show or access third-party content | |
| Age rating | | Every question "None" or "No" (table below); the result should be 4+ | |
| Privacy Policy URL **[accounts]** | | `https://YOUR-DOMAIN/privacy` | |

Later, once iPhone reminders are built and you have seen one arrive on your phone, the subtitle can become
`Calm task & reminder planner` (28). Not before: the app does not offer reminders on iPhone yet.

Check the name is free before anything else: in App Store Connect, **Apps → + → New App** tells you at once
if the name is taken. Nobody has checked this yet.

## Pricing and availability

Price: free (USD 0.00). No in-app purchases in 1.0. Availability: start with the United States, Canada, the
United Kingdom, Ireland, Australia and New Zealand.

Ireland is in the European Union, so it brings the EU trader question with it (under "Other declarations"
below). If you would rather not answer it yet, leave Ireland out for now.

## Version 1.0

### Promotional text (170) **[rewards]**

Can be changed at any time without a new review.

```
A to-do list that gets quieter as you go. Swipe to finish, sweep the done pile away, and earn new themes and sounds as you clear. No account needed.
```

148 characters. Fallback without **[rewards]** (130):

```
A to-do list that gets quieter as you go. Swipe a task to finish it, then sweep the done pile away in one pull. No account needed.
```

### Description (4000)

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

**If a branch is not in yet:**

| Mark | Change |
| --- | --- |
| **[rewards]** | Replace the first two lines under EARN NEW LOOKS with `• Clear lists to earn trophies and new finales: fireworks, petals, shooting stars and more.` (keep the third), and the second line under SWEEP IT CLEAN with `• Finish every task on a list and a finale plays.` |
| **[accounts]** | Do not submit: Apple requires in-app account deletion from any app that lets people make an account. |
| iPhone build signed out only (`store/ios/README.md`, step 4 of "Try these first") | Delete the second and fourth lines under YOURS, AND PRIVATE. |

**Add after you have seen it work [try first]:** each line below, at the place given, once the condition is
true on your own iPhone. Leave out any that did not work.

| Add | Where | Only when |
| --- | --- | --- |
| `• Spread two fingers to slip a task in between two others.` | after "Pull down to add…" | the spread worked under your own fingers |
| `• Turn on reminders and a notification arrives at the time you set.` | after "A Today card…" | iPhone reminders are built (`store/ios/README.md`) and one arrived on your phone |
| `• Share one list with one person: the groceries, the packing, the plan.` | after "Make an account…" | invitation links are built for the iPhone app (`store/ios/README.md`) and you and a second person, each on a real phone, have shared a list |
| `• Works with no connection at all.` | after "No account needed…" | the Airplane Mode test in `store/ios/README.md` passed |
| `• Back up everything to a file that is yours.` in place of `• Copy a full backup of your lists whenever you like.` | the last line under YOURS, AND PRIVATE | "Download a backup file" is built for the iPhone app and saved a file on your phone |
| the two lines of the block below, with an empty line before | before "No subscription." | you connected a real assistant app to a real account and it added a task (only the official client library has been tried) |

```
IF YOU USE AN AI ASSISTANT
• With an account, an assistant that supports custom connectors (MCP) can add, tidy or tick off tasks for you. You approve the connection first, it only ever sees your own lists, and you can disconnect it at any time.
```

All of them together bring the description to about 2,350 characters, well inside the limit.

### Keywords (100)

Commas, no spaces. None of these repeats a word from the name or either subtitle, which Apple already indexes.

```
todo,simple,minimal,daily,grocery,shopping,organizer,focus,streak,recurring,colorful,today,theme
```

96 characters. Do not add "widget", "siri", "watch" or "reminder": the app has none of them on iPhone yet.

### URLs, version, copyright

| Field | Paste |
| --- | --- |
| Support URL **[accounts]** | `https://YOUR-DOMAIN/support` |
| Marketing URL (optional) | `https://YOUR-DOMAIN/` |
| Version | `1.0` |
| Copyright | `2026 YOUR NAME` (the name on your developer account) |

### What's New in This Version (4000)

App Store Connect does not ask for this on the first version. For the first update:

```
Small fixes and smoother motion. Thank you for the notes you sent: they shaped this one.
```

### Screenshots

Upload in this order. **App Store Connect → your app → 1.0 Prepare for Submission → Previews and Screenshots.**

| Display | Folder | Size |
| --- | --- | --- |
| iPhone 6.9" | `store/screenshots/iphone-6.9/` | 1320 x 2868 |
| iPhone 6.3" | `store/screenshots/iphone-6.3/` | 1206 x 2622 |

1. `01-finish-with-a-swipe.jpg` 2. `02-sweep-it-clean.jpg` 3. `03-earn-new-looks.jpg` **[rewards]**
4. `04-type-it-its-dated.jpg` 5. `05-all-your-lists.jpg`

The first three are what search results show. Frame 3 ("Earn new looks.") is made only from a build that has
the Rewards sheet: until the reward branch is in, the folder holds four pictures and you upload those four.
Retake the whole set from the final build before uploading (`node tools/store-shots.mjs`, then look at every
picture). If Apple's upload screen asks for one size only, give it the 6.9" set. Set the app to iPhone only in
Xcode, or Apple will ask for iPad screenshots too.

### App icon

The icon comes from the build, not from this page. `store/graphics/app-store-icon-1024.png` is the file to put
in the Xcode project (`store/ios/README.md`). It is drawn from the logo in `store/logo.txt`: choose the logo
first (`store/README.md`, step 2).

## Age rating answers

Apple's questionnaire changes its wording from time to time; answer by meaning.

| Question | Answer |
| --- | --- |
| Violence, sexual content, nudity, profanity, drugs, alcohol, tobacco, horror, medical information, gambling, contests | None |
| Unrestricted web access | No. The app shows only its own screens. |
| User-generated content | No. Nothing is public. A list can be shared with one invited person; see the note below. |
| Messaging or chat | No |
| Advertising | No |
| Parental controls, age assurance | No |
| Made for Kids | No |

Note on sharing: one list can be shared with one person the owner invites by link, and either side can end it.
There is no public content, profile, feed or contact with strangers. If a reviewer treats this as
user-generated content, say exactly that in reply; do not change the answer to hide it.

## App Review Information

Sign-in required: **yes**, with the demo account you made (`review-notes.md` says how). Notes: paste the Apple
section of `review-notes.md`. Contact: your own name, phone and email.

## App Privacy

Answers and where each one comes from: `privacy-answers.md`.

## Other declarations

| Question | Answer |
| --- | --- |
| Export compliance (encryption) | Uses only the encryption built into the system (HTTPS). Exempt. Setting `ITSAppUsesNonExemptEncryption` to `NO` in Xcode stops the question being asked on every upload. |
| Advertising identifier (IDFA) | No |
| EU trader status | Required because the list of countries includes Ireland, an EU country: the EU's Digital Services Act makes every app sold in the EU say whether its developer is a trader, and Apple does not show an app in the EU until this is answered. A trader's address, phone and email are shown on the EU listing. Which you are is your own decision (a business, or someone earning from the app, is usually a trader); this kit cannot make it for you. Google asks the same question in the Play Console. |
| Content rights | No third-party content |
