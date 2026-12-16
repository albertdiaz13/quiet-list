# The road to both stores

A checklist for getting Quiet List into Google Play and the App Store. Each step says what to run or which
screen to open, what it costs, and what to paste. **(you)** marks a step only the owner can do: it needs your
identity, your card or your accounts. Everything else in this folder is already made.

Replace `YOUR-DOMAIN` everywhere with the address you buy in step 2.

## What has not been tested

Read this first, because it changes how much time to allow.

- **Nothing here has run on a real phone.** Not the Android app, not the iPhone app.
- **Nothing has been built in Android Studio or Xcode.** The Android settings were checked against the
  packaging tool's own code; the iPhone shell was checked in a desktop browser with a stand-in for the phone.
- **No account, key, certificate, domain or store entry exists.** This kit made none and contacted no store
  and no live site.
- **The name "Quiet List" has not been checked** against either store or any trademark register.
- **The screenshots were made on a Linux machine.** The text in them is set in Inter and the emoji are
  Google's. Retaken on a Mac they come out in Apple's own type and emoji (`node tools/store-shots.mjs`).
- **Screenshots 2 and 3 show the app as it is today.** The sweep celebration and the Rewards screen are being
  rebuilt; retake the set when they are in, or the caption "Earn new looks." sits over a screen of trophies.
- **The iPhone app needs more engineering before it can be submitted** (`ios/README.md`, "Still to build").
  The Android app does not.

Two weeks gets both submissions filed and test versions in people's hands. Both stores live is more likely in
week three to five: Google makes a new account wait 14 days, and Apple's first review can take a few days or
longer.

## What it costs

| | Cost |
| --- | --- |
| Google Play developer account | US$25, once |
| Apple Developer Program | US$99 a year |
| Domain | about US$11 a year |
| Cloudflare Workers Paid, from launch day | US$5 a month |
| **First year** | **about US$195**, plus a Mac and an Android phone if you cannot borrow them |

## Day 0: start the three waits (about two hours) (you)

Do these today. The two accounts and the testers each start a wait that nobody can shorten, and everything
else needs the domain.

| # | Do | Where | Cost |
| --- | --- | --- | --- |
| 1 | **Check the name.** Search "Quiet List" in the App Store and Google Play, and in the trademark registers of the countries you will sell in (USPTO, EUIPO, UK IPO). | their websites | free |
| 2 | **Buy the domain.** The Android app is tied to one address for good, and lists saved by people without an account live under that address, so it must be the permanent one. | Cloudflare dashboard → Domain Registration → Register Domains | about US$11 a year |
| 3 | **Open a Google Play developer account**, personal. Identity check follows; allow a few days. | `play.google.com/console/signup` | US$25 |
| 4 | **Enrol in the Apple Developer Program**, as an individual. Approval takes hours to two weeks. | `developer.apple.com/programs/enroll` | US$99 a year |
| 5 | **Ask 15 to 20 people with Android phones** to test for two weeks. You need 12 to stay the whole time. Collect their Google email addresses. | your own messages | free |
| 6 | **Find the hardware:** a Mac that runs Xcode 26 or later, an iPhone, and an Android phone (Android 10 or later; Google makes you prove you have one). | borrow or buy | |

## Day 1: move the app to its domain (you, about an hour)

| # | Do | Where |
| --- | --- | --- |
| 7 | Point the domain at the app. | Cloudflare dashboard → Workers & Pages → `quiet-list` → Settings → Domains & Routes → Add → Custom domain → `YOUR-DOMAIN` |
| 8 | Add your support email as the server's `CONTACT_EMAIL`. It appears on the privacy and support pages. | same Worker → Settings → Variables and Secrets → Add → type **Secret** |
| 9 | Put your name (or company) on the privacy page, where the stores look for it, and read its two sentences about backups. | `dist/privacy.html` |
| 10 | Open the three pages and check they read well: `https://YOUR-DOMAIN/privacy`, `/support`, `/delete-account`. | a browser |
| 11 | Move to the paid plan (US$5 a month) before the public arrives. The free one stops answering after 100,000 requests in a day, for everyone at once. | Cloudflare dashboard → Workers & Pages → Plans |
| 12 | Let people create accounts: add `OPEN_SIGNUP` with the value `1`. Do it when you are ready for strangers, and before any reviewer looks. | same place as step 8, type **Secret** |
| 13 | Make the demo account the reviewers will use. | `listing/review-notes.md`, top |

Use type **Secret** for every setting you add in the dashboard, even though none of these is secret. Each push
to the repository redeploys the server, and a redeploy deletes plain Text variables added in the dashboard.
Secrets stay. Also change `PUSH_SUBJECT` in `wrangler.toml` to `https://YOUR-DOMAIN`.

## Day 1 to 2: Android, and start the 14-day clock

Follow `android/README.md` from top to bottom. In short:

| # | Do | Who |
| --- | --- | --- |
| 14 | `npm install -g @bubblewrap/cli`, then `bubblewrap init`, which also makes your signing key. Keep the key and its passwords outside the repository. | you |
| 15 | `node tools/twa-manifest.mjs --host YOUR-DOMAIN --out ~/quiet-list-android/twa-manifest.json`, then `bubblewrap update --skipVersionUpgrade` and `bubblewrap build`. | you |
| 16 | Upload `app-release-bundle.aab` to Internal testing. | you |
| 17 | Copy the two fingerprints from the Play Console into the server's `ASSET_LINKS` setting. | you |
| 18 | Fill in **App content** from `listing/google-play.md` and `listing/privacy-answers.md`. | you |
| 19 | **Start the closed test** and send your testers the link and the script. The 14 days start when the twelfth has joined. | you |

## Day 2 to 6: iPhone

Follow `ios/README.md`. This is the part with real engineering left in it.

| # | Do | Who |
| --- | --- | --- |
| 20 | On the Mac: `cd store/ios && npm install && npx cap add ios && npx cap sync ios && npx cap open ios`. | you, or whoever has the Mac |
| 21 | Set the eight things in Xcode and run it on your iPhone. | same |
| 22 | Work through "Try these first on the phone" and "Still to build". | an engineer |
| 23 | Archive and upload. Install from TestFlight. Share the public TestFlight link with friends. | you |

## Day 5 to 8: the listings

| # | Do | Where |
| --- | --- | --- |
| 24 | **Choose the logo.** Then make the graphics from it: `node tools/store-shots.mjs --only graphics --logo settle` (or `luna`, `sweep`, `queue`). The app's own icon files in `dist/icons/` must be remade from the same choice. | `brand/brand-kit.html` shows all four |
| 25 | Retake the screenshots once the app is final: `node tools/store-shots.mjs`. Look at every one. | `screenshots/` |
| 26 | Paste the App Store text and upload `screenshots/iphone-6.9/` and `screenshots/iphone-6.3/`. | `listing/app-store.md` |
| 27 | Paste the Google Play text and upload `graphics/` and `screenshots/android-phone/`. | `listing/google-play.md` |
| 28 | Answer both privacy forms. | `listing/privacy-answers.md` |

## Day 8 to 10: submit the iPhone app (you)

Monday to Thursday. Paste the Apple note from `listing/review-notes.md`, with the demo account. Keep the
server up and the demo account working until the review is over.

## Day 15: apply for Google Play production (you)

Play Console → Dashboard → Apply for production, with the answers in `listing/review-notes.md`. Google usually
replies within a week.

## What is in this folder

| Path | What |
| --- | --- |
| `listing/app-store.md`, `listing/google-play.md` | Every field of both listings, with lengths counted |
| `listing/privacy-answers.md` | The privacy label and Data safety answers, each with its proof in the code |
| `listing/review-notes.md` | Notes for both review teams, the demo account, the tester script |
| `screenshots/` | Five captioned screenshots at each of three sizes, made by `tools/store-shots.mjs` |
| `graphics/` | Google Play feature graphic and icon, App Store icon |
| `android/` | Settings and steps for the Android app |
| `ios/` | Definition and steps for the iPhone app |

The tools, run from the repository root:

| Command | What it does |
| --- | --- |
| `node tools/store-shots.mjs` | Starts the app with invented lists and remakes every screenshot and graphic. `--logo`, `--only`, `--sizes` and `--raw` are explained at the top of the file. |
| `node tools/twa-manifest.mjs` | Checks the Android settings against the web app's manifest; with `--host` and `--out`, writes a filled copy. |
| `node tools/check-ios-bridge.mjs` | Tries the iPhone bridge against the real app in a desktop browser. |

The first and third need Playwright with Chromium, as the browser tests do:
`npm install --no-save playwright && npx playwright install chromium`.
