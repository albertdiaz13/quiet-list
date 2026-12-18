# iPhone: Quiet List in a Capacitor shell

The App Store does not list web apps. This folder defines a small native app that carries the web app's own
files inside it (so it opens at once and works with no network), and gives it the phone's haptics, badge,
share sheet, notifications and status bar through one small script.

**This is a starting definition. It has never been built.** There is no Mac in the place it was written, so
Xcode has not opened it, no iPhone has run it, and Apple has not seen it. What could be checked without a Mac
is listed at the end. Budget two to four days on a Mac to finish it, most of them on "Still to build" below.

## What is in this folder

| File | What it is |
| --- | --- |
| `package.json` | The shell's own dependencies: Capacitor 8 and six plugins. Separate from the app's `package.json`, which stays as it is. |
| `capacitor.config.json` | The shell's settings. The web files are bundled from `../../dist`. |
| `native-bridge.js` | Defines `window.QuietNative` and answers three things the app already asks a browser for. |
| `add-bridge.mjs` | Runs by itself after each copy: puts the bridge into the copied app, never into `dist/`. |
| `PrivacyInfo.xcprivacy` | The privacy manifest Apple requires, matching `store/listing/privacy-answers.md`. |

Not here, on purpose: `node_modules/` and the Xcode project (`ios/`). Both are created by the commands below.
Once `ios/` exists, commit it: your Xcode settings live in it. Capacitor adds an ignore file that leaves out
what is regenerated.

Why Capacitor 8 and not 9: version 8 builds with Xcode 26 or later, which is what Apple requires today, and
runs on Node 22, which this project already needs. Version 9 is newer and needs Xcode 27 and Node 24. Move
up when you have a reason to.

## The settings, line by line (`capacitor.config.json` cannot hold comments)

| Key | Value | Why |
| --- | --- | --- |
| `appId` | `com.example.quietlist` | **Change it** to your own bundle identifier, such as `com.yourname.quietlist`. Permanent once published. |
| `appName` | `Quiet List` | The name under the icon. |
| `webDir` | `../../dist` | The app's files are copied into the app, not loaded from the internet. This is the heart of passing guideline 4.2. |
| `backgroundColor` | `#09081c` | What shows for an instant before the first screen is drawn: the app's own dark, not white. |
| `ios.contentInset` | `never` | The app already keeps clear of the Dynamic Island and home indicator itself. |
| `ios.preferredContentMode` | `mobile` | Always the phone layout. |
| `plugins.QuietList.server` | `https://your-domain.example` | **Change it** to your site. Requests for `/api/…` are sent there. Left as it is, the app works signed out only. |
| `plugins.CapacitorHttp.enabled` | `true` | Sends those requests natively, so no cross-site rules apply and the phone keeps the sign-in. |
| `plugins.StatusBar` | light text, over the app | The bridge switches to dark text when a light theme is chosen. |
| `plugins.Badge` | keep the number between launches | The app sets it; nothing else should clear it. |

## Build it: on a Mac

You need: a Mac with Xcode 26 or later (free, from the Mac App Store; about 15 GB), Node 22 or later, an
iPhone and its cable, and your Apple Developer membership (US$99 a year) for anything beyond your own phone.

```bash
cd store/ios
npm install
npx cap add ios        # once: creates ios/, the Xcode project
npx cap sync ios       # every time dist/ or this folder changes: copies the app in and adds the bridge
npx cap open ios       # opens Xcode
```

`npx cap sync ios` should end with `native-bridge.js added to … pages of the copied app.` If it warns that
`plugins.QuietList.server` is not set, you have not changed the address yet.

## Set these in Xcode (once)

Click **App** at the top of the left column, then the **App** target.

1. **General → Identity.** Display Name `Quiet List`, Bundle Identifier the same as `appId`, Version `1.0`,
   Build `1`.
2. **General → Supported Destinations.** Remove iPad, Mac and Apple Vision, leaving iPhone. (Otherwise Apple
   asks for iPad screenshots and reviews it on an iPad.)
3. **General → Deployment Info.** iPhone Orientation: Portrait only.
4. **Signing & Capabilities.** Tick "Automatically manage signing" and choose your Team. No capability needs
   adding: local notifications and the badge need none.
5. **App icon.** In the left column open `Assets` → `AppIcon` and drop
   `store/graphics/app-store-icon-1024.png` on it. It is drawn from the logo in `store/logo.txt`; if the logo
   changes (`node tools/use-logo.mjs <name>`), drop the new file on it again.
6. **Launch screen.** Open `LaunchScreen.storyboard`, delete the picture in it (Capacitor's own splash), and
   set the view's Background to the custom colour `#09081C`.
7. **Info.** Add the row `ITSAppUsesNonExemptEncryption` = `NO` (the app uses only the system's HTTPS).
8. **Privacy manifest.** File → Add Files to "App"…, choose `store/ios/PrivacyInfo.xcprivacy`, tick the App
   target.

Then plug in the iPhone, choose it at the top of the window, and press Run.

## Try these first on the phone

These are the parts most likely to need fixing, in the order to try them.

1. **It opens, with no white flash, and the top bar clears the Dynamic Island.**
2. **Airplane Mode.** Close the app, switch the network off, open it: lists are there and everything works.
3. **Haptics.** Finish a task, reorder one, sweep a list: each gives a tap. (The app asks
   `QuietNative.haptic(name)`; the bridge turns each name into the Taptic Engine's own feedback.) Settings →
   Haptics turns them off and on again.
4. **Sign in.** Settings → Account and sync → Sign in with a test account. Then close the app fully and open it again:
   still signed in? Change a list on the web: does it arrive within half a minute? Change one here: does the
   web get it? Leave it open and idle for two minutes: does it still say it is in sync?
   This is the least certain part. The bridge sends `/api/…` through Capacitor's native requests, which
   should carry the sign-in cookie and the "nothing changed" answer (HTTP 304) correctly, but that has not
   been seen working. If it does not, the lasting fix is in the app and server, not here: sign-in by token
   (an `Authorization` header) and a server address in `dist/sync.js`. Until then, set
   `plugins.QuietList.server` back to the placeholder and ship 1.0 signed out only.
5. **Your lists survive.** Add a list, close the app fully, restart the phone, open the app: the list is
   there. (The second copy only matters when iOS empties the web view's storage, which cannot be made to
   happen by hand; the desktop check below covers that path.)
6. **VoiceOver.** Turn it on and walk the Lists screen and one task.
7. **No stray outlines.** Open a list, then tap the back arrow: the list's card on the Lists screen should not
   wear an outline. If it does, that is the app's keyboard-focus ring showing after a touch (`.tile
   :focus-visible` in `dist/style.css`, set by `showHome()` in `dist/app.js`), an app fault to fix there. The
   screenshots clear it before each picture, so they cannot show it either way.

## Still to build (in `dist/`, so not part of this kit)

The shell is ready for these, but the app does not ask for them yet. Most are small; invitation links are the
one with a decision in it. Until each is done and seen working on an iPhone, do not claim it: the listing and
the review notes keep these lines out of their boxes, in tables of what to add.

| What | Where in the app | What to do |
| --- | --- | --- |
| Reminders | `reminderBlock()`, `pushReady()`, `ensureReminders()` | Inside the shell these say "add Quiet List to your Home Screen", which is wrong there and reads as a wrapped website. When `window.QuietNative?.reminders` exists: ask with `reminders.allow()`, and after every change call `reminders.sync([{ id, title, body, at }])` with each open task that has a time and "Remind me". No account is needed for these. |
| Badge | `updateBadge()` | Works as it is, but iPhone shows it only after notifications are allowed, which today only the reminders change above will ask for. |
| Invitation links (the link is built; how an iPhone opens it is a decision) | `siteAddress()` in `dist/app.js`, used by the list's Share sheet | Built: inside the shell the link is made on `window.QuietNative.server` (`https://YOUR-DOMAIN/#join-…`), not on the shell's own `capacitor://localhost`, so the link handed to "Copy" works for the person who receives it. See it once on an iPhone before claiming sharing. Still open: an invitation opened on an iPhone opens Safari, never the app, unless the shell claims the domain (Associated Domains in Xcode, `applinks:YOUR-DOMAIN`, plus an `apple-app-site-association` file the server sends at `/.well-known/`), or the app offers a "Paste an invitation link" entry that starts the same join screen. Joining in Safari and then signing in to the app with the same account works today, so sharing need not be hidden for this. |
| Share sheet | "Copy" beside the invitation link; Backup | Offer `QuietNative.share({ title, text, url })` for the invitation link, once the link itself is right (row above). |
| Clean-sweep picture | The share button on the clean-sweep card: `offerShare()` in `dist/app.js`, `shareOrSave()` in `dist/share-card.js` | In the shell the button shows only if the web view itself can share files (`navigator.canShare({ files })`); otherwise it is hidden, because its fallback is a download link. To offer it there too: add `@capacitor/filesystem`, write the PNG to the cache directory, hand its `uri` to `Share.share({ files: [uri] })` from a new `QuietNative.shareFile(blob, name)`, and have `shareOrSave()` and `offerShare()` use that when it exists. |
| Backup file | "Download a backup file" | A download link does not save a file in an iPhone web view. In the shell, hand the backup to the share sheet instead. "Copy backup as text" already works. |
| Web-only words | `dist/support.html` "Putting the app on my phone"; "Saved in this browser only."; "The lists already in this browser…" | The bridge marks the page with `data-native="ios"`. Hide the install section when it is set, and say "on this device" in place of "in this browser". |
| Version | `APP_VERSION` in `dist/account.js` | Says 0.8.0; the store version is 1.0. |

## Upload

1. In Xcode choose **Any iOS Device** at the top, then **Product → Archive**.
2. In the window that opens: **Distribute App → App Store Connect → Upload**.
3. App Store Connect → your app → **TestFlight**. The build appears after some minutes. Add yourself under
   Internal Testing and install it with the TestFlight app. For a public link (up to 10,000 people), make an
   External group; the first build needs a short beta review.
4. When it is right: the version page → choose the build → fill in `store/listing/app-store.md` → **Add for
   Review**. Submit Monday to Thursday; Friday submissions wait over the weekend.

No Mac at all: Xcode Cloud (25 hours a month come with the membership) can build and upload from the
repository, but it has to be set up in Xcode once and someone still has to test on an iPhone. Borrowing a Mac
for a day is quicker.

## What Apple's reviewers look for (guideline 4.2, "minimum functionality")

The wording is: "Your app should include features, content, and UI that elevate it beyond a repackaged
website." Wrapped web apps are rejected under it and also approved under it; what moves the answer:

- **It runs with no network.** Bundled files, not a web address. This shell does that.
- **It feels like the phone.** Haptics on every gesture, the system share sheet, a badge, real notifications.
  The shell has all four behind `window.QuietNative`. The app asks for haptics by name already; the share sheet
  and reminders still need the app changes above.
- **No signs of a browser.** No address bar, no "install this web app" or "add to Home Screen" words, nothing
  that opens Safari unexpectedly, correct spacing around the Dynamic Island and home indicator.
- **Nothing half-finished.** More than four in ten rejections are for incompleteness: a crash, a placeholder,
  a demo account that does not work, a server that is down during review.
- **A note that says so.** `store/listing/review-notes.md` lists the native features and explains that no
  sign-in is needed. Budget one rejection and one reply.

Also required, and already in the app once the store-readiness branch is merged: deleting an account from
inside the app, no forced sign-in, a privacy policy link in the app.

## What was checked without a Mac

- The three JSON and property-list files parse.
- Every plugin name and method the bridge calls exists in the published 8.x packages (read from their type
  definitions), and `capacitor:copy:after` is the hook name the 8.7.1 command-line tool runs, in this folder,
  after a copy.
- The bridge decides that a request is for `/api/…` on the page's own address by comparing scheme and host,
  not `origin`: `capacitor:` is not a web scheme, so its origin is opaque ("null"), and WebKit has not always
  agreed with that. The desktop check below runs on `http`, so this part is reasoned, not run.
- `node tools/check-ios-bridge.mjs` copies `dist/` as Capacitor would, runs `add-bridge.mjs` over the copy,
  opens it in Chromium with a stand-in for the native layer, and confirms: the app starts with the bridge on
  the page; finishing a task asks for the success haptic, Settings shows the Haptics switch, and switched off
  nothing is asked; a clean sweep's card offers no Save image (a download link saves nothing in a web view); the badge, share sheet, reminders and status bar
  calls are the ones the plugins expect; `/api/…` is sent to the server address; the lists are copied out
  when the app leaves the screen and brought back if the web view's storage is found empty.

That proves the wiring. It says nothing about how it feels in the hand, whether Xcode builds it first time, or
what Apple decides. The sign-in cookie and the "nothing changed" (304) answer through native requests remain
unseen until step 4 of "Try these first".
