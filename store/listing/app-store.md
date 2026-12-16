# App Store listing (App Store Connect)

Everything typed into App Store Connect for version 1.0, in the order its screens ask for it. Text to paste is
in grey boxes, with its length and the limit. Replace `YOUR-DOMAIN` with the address you bought.

Written in US English ("colorful"), for the English-speaking stores. The app is English only, so do not add
other languages yet.

Two marks show sentences that are only true once other work is in the build you upload. If that work is not
in, use the fallback beside the mark.

- **[rewards]** needs the new reward ladder (themes, sound packs and finales unlocked by tasks swept).
- **[reminders]** needs reminders working inside the iPhone app (they are local notifications there; see
  `store/ios/README.md`, "Still to build").

## App information

| Field | Limit | Paste | Length |
| --- | --- | --- | --- |
| Name | 30 | `Quiet List: To-Do & Checklist` | 29 |
| Subtitle **[reminders]** | 30 | `Calm task & reminder planner` | 28 |
| Subtitle, fallback and later test | 30 | `Swipe to finish, sweep to calm` | 30 |
| Primary category | | Productivity | |
| Secondary category | | Lifestyle | |
| Content rights | | Does not contain, show or access third-party content | |
| Age rating | | Every question "None" or "No" (table below); the result should be 4+ | |
| Privacy Policy URL | | `https://YOUR-DOMAIN/privacy` | |

Check the name is free before anything else: in App Store Connect, **Apps → + → New App** tells you at once
if the name is taken. Nobody has checked this yet.

## Pricing and availability

Price: free (USD 0.00). No in-app purchases in 1.0. Availability: start with the United States, Canada, the
United Kingdom, Ireland, Australia and New Zealand.

## Version 1.0

### Promotional text (170)

Can be changed at any time without a new review. **[rewards]**

```
A to-do list that gets quieter as you go. Swipe to finish, sweep the done pile away, and earn new themes and sounds as you clear. No account needed.
```

Fallback without **[rewards]**:

```
A to-do list that gets quieter as you go. Swipe a task to finish it, then sweep the done pile away in one pull. No account needed.
```

### Description (4000)

```
Quiet List is a to-do list that gets quieter as you go.

Write down what is on your mind. Swipe a task to finish it. When the done pile has grown, sweep it away and watch the list go still. That is the whole idea, and it feels good every time.

FINISH WITH A SWIPE
• Swipe right to finish a task, left to delete it. Every delete can be undone.
• Pull down to add. Hold and drag to reorder. Spread two fingers to slip a task in between two others.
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
• Turn on reminders and a notification arrives at the time you set.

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
• Share one list with one person: the groceries, the packing, the plan.
• No ads. No analytics. No tracking.
• Delete your account from inside the app whenever you like.
• Works offline. Back up everything to a file that is yours.

IF YOU USE AN AI ASSISTANT
• With an account, an assistant that supports custom connectors (MCP) can add, tidy or tick off tasks for you. You approve the connection first, it only ever sees your own lists, and you can disconnect it at any time.

No subscription.
```

What to change if work is missing from the build:

- Without **[rewards]**: replace the three lines under EARN NEW LOOKS with
  `• Clear lists to earn trophies and new finales: fireworks, petals, shooting stars and more.` and
  `• Ten themes, from deep Jewel to Blossom and Black Gold, five sound packs, and a Quiet mode with no sound at all.`
  and change the second line under SWEEP IT CLEAN to `• Finish every task on a list and a finale plays.`
- Without **[reminders]**: delete the line `• Turn on reminders and a notification arrives at the time you set.`
- If the iPhone build ships without accounts: delete the second, third and fifth lines under YOURS, AND PRIVATE
  and the whole IF YOU USE AN AI ASSISTANT block.
- If "Download a backup file" does not save a file in the iPhone build (`store/ios/README.md`, "Still to
  build"): change the last line under YOURS, AND PRIVATE to
  `• Works offline. Copy a full backup of your lists whenever you like.`

### Keywords (100)

Commas, no spaces. None of these repeats a word from the name or subtitle, which Apple already indexes.

```
todo,simple,minimal,daily,grocery,shopping,shared,notes,organizer,focus,habit,streak,swipe,theme
```

96 characters. Do not add "widget", "siri" or "watch": the app has none of them.

### URLs, version, copyright

| Field | Paste |
| --- | --- |
| Support URL | `https://YOUR-DOMAIN/support` |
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

The first three are what search results show. Frame 3 says "Earn new looks."; until **[rewards]** is in, the
screen under it shows trophies, so retake the set (`node tools/store-shots.mjs`) before uploading. If Apple's
upload screen asks for one size only, give it that one. Set the app to iPhone only in Xcode, or Apple will ask
for iPad screenshots too.

### App icon

The icon comes from the build, not from this page. `store/graphics/app-store-icon-1024.png` is the file to put
in the Xcode project (`store/ios/README.md`).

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
| EU trader status | Your own decision and details. This kit cannot answer it for you. |
| Content rights | No third-party content |
