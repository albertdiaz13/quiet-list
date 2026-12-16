# The road to both stores

A checklist for getting Quiet List into Google Play and the App Store. Each step says what to run or which
screen to open, what it costs, and what to paste. **(you)** marks a step only the owner can do: it needs your
identity, your card or your accounts. Everything else in this folder is already made.

Replace `YOUR-DOMAIN` everywhere with the address you buy in step 3.

## What this kit assumes

It is written for the app as it will be once two branches are merged into the code you deploy:

| Branch | What it brings that the kit relies on | When this was written |
| --- | --- | --- |
| `claude/r8-store` (store readiness) | deleting an account from inside the app, the recovery code, the `OPEN_SIGNUP` switch, the privacy, support and delete-account pages, `CONTACT_EMAIL`, `ASSET_LINKS` (`/.well-known/assetlinks.json`), the dark colour `#09081c` in the web manifest | work in progress, not merged |
| `claude/r8-rewards` (rewards) | one number, "tasks cleared"; the clean sweep; the Rewards sheet in place of Trophies | work in progress, not merged |

On a tree without them, steps below point at things that do not exist yet (`dist/privacy.html`, Manage
account, `OPEN_SIGNUP`), and `node tools/twa-manifest.mjs` reports the old colour `#120a24` against the
`#09081c` in `store/android/twa-manifest.json`. That is expected until the merge: do not run its `--write`
there. (Checked against the store-readiness branch's own manifest, the file matches today.)

The listing files mark what depends on what: **[accounts]** (store readiness), **[rewards]**, and
**[try first]** for anything that depends on a real phone, a second person or a real assistant app. The
[try first] lines are kept out of every box you paste, because none of them has been tried. The motion work
being done at the same time changes no claim, only how things look: retake the screenshots after it too.

**Two gates:**

1. **Before anything is sent to Google or Apple** (step 21 at the latest): the build with account deletion and
   the three pages is deployed. `https://YOUR-DOMAIN/privacy`, `/support` and `/delete-account` each open a
   page, not an error; signed in, the app's Settings → Account shows **Manage account**; and
   `node tools/twa-manifest.mjs` says the Android settings match.
2. **Before the final pictures and text** (step 28): the reward branch is deployed. The Lists screen has the
   Rewards button, and `node tools/store-shots.mjs` makes frame 3 instead of leaving it out. Text pasted before
   that uses the **[rewards]** fallbacks and is replaced then.

## What has not been tested

Read this first, because it changes how much time to allow.

- **Nothing here has run on a real phone.** Not the Android app, not the iPhone app, not reminders, shortcuts,
  the two-finger spread, the badge, the share sheet, two real people sharing a list, or a real assistant app.
  The listing lines about them wait under "Add after you have seen it work" until you have.
- **Nothing has been built in Android Studio or Xcode.** The Android settings were checked against the
  packaging tool's own code; the iPhone shell was checked in a desktop browser with a stand-in for the phone.
- **No account, key, certificate, domain or store entry exists.** This kit made none and contacted no store
  and no live site.
- **The name "Quiet List" has not been checked** against either store or any trademark register.
- **Nobody has chosen the logo.** Settle is in place for now. Until step 2 is done, the committed screenshots
  show the app's old mark (the Q with a tick) beside a Settle store icon.
- **The committed screenshots are from today's code**, before either branch: four frames, no "Earn new looks."
  (frame 3 is made only from a build with the Rewards sheet), a Trophies button on the Lists screen. They are
  for looking at, not for uploading: retake them from the final build (step 28).
- **The screenshots are made on whatever computer runs the script.** Made here, on Linux, the text is set in
  Inter and the emoji are Google's; made on a Mac, every set, the Android one included, shows Apple's.
- **The iPhone app needs more engineering before it can be submitted** (`ios/README.md`, "Still to build"),
  including invitation links, which are dead links inside the iPhone app today.
- **The Android app needs no new code**, but it copies its icon from the site when it is built, so it must be
  built after the logo is switched and deployed.

Two weeks gets both submissions filed and test versions in people's hands. Both stores live is more likely in
week three to five: Google makes a new account wait 14 days, and Apple's first review can take a few days or
longer. Counted from 16 December, the iPhone submission (day 8 to 10) falls on 24 to 26 December: allow for
the holidays (see that step).

## What it costs

| | Cost |
| --- | --- |
| Google Play developer account | US$25, once |
| Apple Developer Program | US$99 a year |
| Domain | about US$11 a year |
| Cloudflare Workers Paid, from launch day | US$5 a month |
| **First year** | **about US$195**, plus a Mac and an Android phone if you cannot borrow them |

## Day 0: start the waits, choose the logo (about two hours)

Do these today. The two accounts and the testers each start a wait that nobody can shorten, everything else
needs the domain, and the Android app, both listings and every picture need the logo.

| # | Do | Where | Cost |
| --- | --- | --- | --- |
| 1 | **(you) Check the name.** Search "Quiet List" in the App Store and Google Play, and in the trademark registers of the countries you will sell in (USPTO, EUIPO, UK IPO). | their websites | free |
| 2 | **(you) Choose the logo**, then switch everything to it with one command: `node tools/use-logo.mjs settle` (or `luna`, `sweep`, `queue`). It changes `store/logo.txt` and redraws, together, the store icons and feature graphic (`store/graphics/`), the app's home-screen icons (`dist/icons/`, by `tools/build-icons.cjs`) and the mark inside the app (`dist/index.html`, and the preview). Commit and deploy it. Never change one of these without the others; a change after step 18 means a new Android build and new screenshots. | `brand/brand-kit.html` shows all four | free |
| 3 | **(you) Buy the domain.** The Android app is tied to one address for good, and lists saved by people without an account live under that address, so it must be the permanent one. | Cloudflare dashboard → Domain Registration → Register Domains | about US$11 a year |
| 4 | **(you) Open a Google Play developer account**, personal. Identity check follows; allow a few days. | `play.google.com/console/signup` | US$25 |
| 5 | **(you) Enrol in the Apple Developer Program**, as an individual. Approval takes hours to two weeks. | `developer.apple.com/programs/enroll` | US$99 a year |
| 6 | **(you) Ask 15 to 20 people with Android phones** to test for two weeks. You need 12 to stay the whole time. Collect their Google email addresses and the countries they live in. | your own messages | free |
| 7 | **(you) Find the hardware:** a Mac that runs Xcode 26 or later, an iPhone, and an Android phone (Android 10 or later; Google makes you prove you have one). | borrow or buy | |

## Day 1: the app on its domain, as it will ship (about an hour)

| # | Do | Where |
| --- | --- | --- |
| 8 | **The two branches merged and deployed** ("What this kit assumes"). An engineer's step. | the repository |
| 9 | **(you)** Point the domain at the app. | Cloudflare dashboard → Workers & Pages → `quiet-list` → Settings → Domains & Routes → Add → Custom domain → `YOUR-DOMAIN` |
| 10 | **(you)** Add your support email as the server's `CONTACT_EMAIL`. It appears on the privacy and support pages. | same Worker → Settings → Variables and Secrets → Add → type **Secret** |
| 11 | **(you)** Put your name on the privacy page, where the stores look for who is responsible (below). Read its two sentences about backups while you are there. | `dist/privacy.html` |
| 12 | **(you)** Make sure reminders can work: on `https://YOUR-DOMAIN`, Settings → Reminders. If it says they are not set up, the server is missing its notification key: add the Secret `VAPID_PRIVATE` as `README.md` explains ("Deploy", step 6). Also change `PUSH_SUBJECT` in `wrangler.toml` to `https://YOUR-DOMAIN`. Without the key, the reminders line stays out of the Play listing. | same place as step 10 |
| 13 | **Gate 1:** open `https://YOUR-DOMAIN/privacy`, `/support` and `/delete-account` and check they read well; sign in and find Settings → Account → Manage account. | a browser |
| 14 | **(you)** Move to the paid plan (US$5 a month) before the public arrives. The free one stops answering after 100,000 requests in a day, for everyone at once. | Cloudflare dashboard → Workers & Pages → Plans |
| 15 | **(you)** Let people create accounts: add `OPEN_SIGNUP` with the value `1`. Do it when you are ready for strangers, and before any reviewer or tester looks. | same place as step 10, type **Secret** |
| 16 | **(you)** Make the demo account the reviewers will use. | `listing/review-notes.md`, top |

Use type **Secret** for every setting you add in the dashboard, even though none of these is secret. Each push
to the repository redeploys the server, and a redeploy deletes plain Text variables added in the dashboard.
Secrets stay.

Step 11, exactly: in `dist/privacy.html`, find these two lines

```html
  <h2>Contact</h2>
  <p data-contact>Contact details will be added before the public launch.</p>
```

and put this line between them, with your own details:

```html
  <p>Quiet List is made by YOUR FULL NAME (or YOUR COMPANY NAME), YOUR CITY, YOUR COUNTRY.</p>
```

Then change the date in `Last updated 16 December 2026.` at the bottom of the same file to today's, commit and
deploy. (The email line under it fills itself in from `CONTACT_EMAIL`.)

## Day 1 to 2: Android, its listing, and the 14-day clock

Google starts a closed test only once the app's setup is complete, and that includes the store listing:
name, descriptions, icon, feature graphic and at least two phone screenshots, shared by every testing track.
So the listing goes in before the test, from the pictures you have; all of it can be replaced during the test.
Follow `android/README.md` from top to bottom. In short:

| # | Do | Who |
| --- | --- | --- |
| 17 | `npm install -g @bubblewrap/cli` (1.28.1 or later), then `bubblewrap init`, which also makes your signing key. Keep the key and its passwords outside the repository. | you |
| 18 | `node tools/twa-manifest.mjs --host YOUR-DOMAIN --out ~/quiet-list-android/twa-manifest.json`, then `bubblewrap update --skipVersionUpgrade` and `bubblewrap build`. | you |
| 19 | Upload `app-release-bundle.aab` to Internal testing. | you |
| 20 | Copy the two fingerprints from the Play Console into the server's `ASSET_LINKS` setting. | you |
| 21 | Retake the screenshots from what is deployed (`node tools/store-shots.mjs`, then look at every one). Paste the Play listing and upload `graphics/` and `screenshots/android-phone/`. Fill in **App content**, Data safety included. | `listing/google-play.md`, `listing/privacy-answers.md` |
| 22 | **Start the closed test**: add your testers' countries to the track, send the release for review, then send testers the link and the script. The 14 days start when the twelfth has joined. | `android/README.md`, step 7 |
| 23 | **First test on your own Android phone**: install the internal-test app and work through "What to test on a real phone" in `android/README.md`. Then add to the Play description each line under "Add after you have seen it work" whose test passed. Leave the others out. | you |

## Day 2 to 6: iPhone

Follow `ios/README.md`. This is the part with real engineering left in it.

| # | Do | Who |
| --- | --- | --- |
| 24 | On the Mac: `cd store/ios && npm install && npx cap add ios && npx cap sync ios && npx cap open ios`. | you, or whoever has the Mac |
| 25 | Set the eight things in Xcode and run it on your iPhone. | same |
| 26 | Work through "Try these first on the phone" and "Still to build". Invitation links must be built, or sharing hidden in the iPhone build, before submitting. | an engineer |
| 27 | Archive and upload. Install from TestFlight. Share the public TestFlight link with friends. Then add to the App Store description and the Apple review note each line you saw work on the iPhone. | you |

## Day 5 to 8: the final pictures and text

| # | Do | Where |
| --- | --- | --- |
| 28 | **Gate 2**, then retake every screenshot from the final build: `node tools/store-shots.mjs`. Look at every picture. Replace the Play screenshots with the new set, and swap any [rewards] fallback in the Play text for the real line. | `screenshots/` |
| 29 | Paste the App Store text and upload `screenshots/iphone-6.9/` and `screenshots/iphone-6.3/`. | `listing/app-store.md` |
| 30 | Answer the App Store privacy form (Google's was done in step 21). | `listing/privacy-answers.md` |

## Day 8 to 10: submit the iPhone app (you)

Monday to Thursday. Paste the Apple note from `listing/review-notes.md`, with the demo account. Keep the
server up and the demo account working until the review is over.

Counted from 16 December, day 8 to 10 is 24 to 26 December. In past years Apple has announced that App Store
Connect slows or pauses reviews around Christmas; check `developer.apple.com/news` for this year's dates.
Either submit before that pause or expect the answer after it, and do not plan a launch on the review coming
back in a day.

## Day 15: apply for Google Play production (you)

Play Console → Dashboard → Apply for production, with the answers in `listing/review-notes.md`. Google usually
replies within a week.

## What is in this folder

| Path | What |
| --- | --- |
| `listing/app-store.md`, `listing/google-play.md` | Every field of both listings, with lengths counted, and the lines to add once seen working |
| `listing/privacy-answers.md` | The privacy label and Data safety answers, each with its proof in the code |
| `listing/review-notes.md` | Notes for both review teams, the demo account, the tester script |
| `logo.txt` | The chosen logo, the one switch every icon and graphic is drawn from. Change it with `node tools/use-logo.mjs`, never by hand. |
| `screenshots/` | The captioned screenshots at each of three sizes, made by `tools/store-shots.mjs` |
| `graphics/` | Google Play feature graphic and icon, App Store icon |
| `android/` | Settings and steps for the Android app |
| `ios/` | Definition and steps for the iPhone app |

The tools, run from the repository root:

| Command | What it does |
| --- | --- |
| `node tools/use-logo.mjs <name>` | Chooses the logo and redraws everything that shows it: `dist/icons/`, the in-app mark, the preview, `store/graphics/`. |
| `node tools/store-shots.mjs` | Starts the app with invented lists and remakes every screenshot and graphic. `--only` (frame numbers, a word, `screenshots` or `graphics`), `--sizes` and `--raw` are explained at the top of the file. Each frame is one small function there, to re-aim. |
| `node tools/build-icons.cjs` | Redraws the app's own icons and in-app mark from `store/logo.txt` (`use-logo.mjs` runs it). |
| `node tools/twa-manifest.mjs` | Checks the Android settings against the web app's manifest; with `--host` and `--out`, writes a filled copy. |
| `node tools/check-ios-bridge.mjs` | Tries the iPhone bridge against the real app in a desktop browser. |

All but `twa-manifest.mjs` need Playwright with Chromium, as the browser tests do:
`npm install --no-save playwright && npx playwright install chromium`.
