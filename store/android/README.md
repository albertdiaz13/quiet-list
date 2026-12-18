# Android: Quiet List as a Trusted Web Activity

A Trusted Web Activity is Chrome showing your own site full screen, with no address bar, inside an app that
Google Play can list. People who already use the web app in Chrome keep their lists, because it is the same
site and the same storage.

**Nothing here has been built or run.** `twa-manifest.json` was checked against Bubblewrap 1.28.1's own code
(its manifest class loads it and reports no problem, and what it derives from the web manifest matches), but
no Android project was generated, no phone was involved, and Android Studio was never opened.

What you need: a computer (Mac, Windows or Linux) with Node 22 or later, **Bubblewrap 1.28.1 or later**,
about 2 GB of disk for the Android tools Bubblewrap downloads, and the site already live on your own domain.
Bubblewrap 1.28.1's project targets Android 16 (API level 36), which Google Play has required of new apps and
updates since 31 August 2026; an older Bubblewrap builds an app Google refuses. Steps marked **(you)** need
your accounts.

## Before you start

- The site answers at `https://YOUR-DOMAIN` and `https://YOUR-DOMAIN/manifest.webmanifest` opens.
- You have decided the **package name**. It is permanent once published. The default is your address
  backwards plus `twa` (`lists.example.com` gives `com.example.lists.twa`); pass `--package` below for
  another, such as `com.yourname.quietlist`.
- **The logo is chosen and switched** (`store/README.md`, step 2): `node tools/use-logo.mjs <name>`, committed and
  deployed. Bubblewrap copies the launcher icon from the site (`https://YOUR-DOMAIN/icons/icon-512.png` and
  `maskable-512.png`) into the Android project when it makes or updates it (`bubblewrap init`, `bubblewrap
  update`), so an app made before the switch keeps the old icon until it is updated and built again, and would
  not match its Play listing.
- Optional, for a clean notification icon: the switch also writes `dist/icons/monochrome-512.png`. Add it to
  `"icons"` in `dist/manifest.webmanifest`, deploy, then run `node tools/twa-manifest.mjs --write` so the
  Android settings pick it up:
  `{ "src": "icons/monochrome-512.png", "sizes": "512x512", "type": "image/png", "purpose": "monochrome" }`.

## 1. Install Bubblewrap (once)

```bash
npm install -g @bubblewrap/cli
npm ls -g @bubblewrap/cli          # must say 1.28.1 or later
```

The first command you run will offer to download a Java kit (JDK 17) and the Android command-line tools.
Say yes to both.

## 2. Make the project and the signing key (you)

Work in a folder **outside this repository**. The signing key will live there, and it must never be committed.

```bash
mkdir ~/quiet-list-android && cd ~/quiet-list-android
bubblewrap init --manifest=https://YOUR-DOMAIN/manifest.webmanifest
```

It asks about twenty questions. Press Enter for every one (the answers come from the site), except:

| Question | Answer |
| --- | --- |
| Application ID | your package name, if you chose your own |
| Include support for Play Billing | No |
| Request geolocation permission | No |
| Key store location, Key name | Enter (it makes `./android.keystore`, key `android`) |
| First and Last names, Organizational Unit, Organization, Country | your own (the unit can be anything, such as `Apps`; the country is two letters, such as `US`) |
| Password for the key store, password for the key | two long passwords. Put them in your password manager now. |

Back up `android.keystore` and both passwords somewhere safe (not in this repository, not in a chat). With
Play App Signing a lost upload key can be replaced by Google, but it takes days.

Check the Android version it builds for; it must say 36:

```bash
grep targetSdkVersion ~/quiet-list-android/app/build.gradle
```

If it says less, update Bubblewrap (`npm install -g @bubblewrap/cli@latest`) and run `bubblewrap update` in
that folder.

## 3. Use the prepared settings

`init` wrote its own `twa-manifest.json`. Replace it with the prepared one, which is the same plus the
navigation bar in the app's colour and version 1.0.0. From the repository:

```bash
node tools/twa-manifest.mjs --host YOUR-DOMAIN --out ~/quiet-list-android/twa-manifest.json
```

(add `--package com.yourname.quietlist` if you chose your own). Then, in `~/quiet-list-android`:

```bash
bubblewrap update --skipVersionUpgrade
```

## 4. Build

```bash
bubblewrap build
```

It asks for the two passwords and writes:

- `app-release-bundle.aab`: this is what you upload to Google Play;
- `app-release-signed.apk`: this installs straight onto a phone for a first look
  (`bubblewrap install` with the phone connected by USB and USB debugging on).

On the phone the app will show a browser address bar at first. That is expected until step 6 is done.

## 5. Upload to Google Play (you)

1. Play Console → **Create app** (answers in `store/listing/google-play.md`).
2. **Test and release → Testing → Internal testing → Create new release.** Accept Play App Signing when it is
   offered, upload `app-release-bundle.aab`, add yourself as a tester, save and roll out.

## 6. Tie the app to the site (you)

Android only hides the address bar when the site names the app. The site does that at
`/.well-known/assetlinks.json`, which the server sends when its `ASSET_LINKS` setting is filled. (That route is
in `server/app.js` once the store-readiness branch is merged: it answers 404 while the setting is empty or
malformed. It is not in the code before that merge.)

1. Play Console → **Test and release → App integrity → App signing** (in some layouts: Setup → App signing).
   Copy the **SHA-256 certificate fingerprint** of the *App signing key* and of the *Upload key*.
2. In `~/quiet-list-android`:

   ```bash
   bubblewrap fingerprint add "AA:BB:…the app signing key fingerprint…"
   bubblewrap fingerprint add "CC:DD:…the upload key fingerprint…"
   ```

   Each run rewrites `assetlinks.json` in that folder.
3. Print that file on one line, in `~/quiet-list-android`:

   ```bash
   node -e "console.log(JSON.stringify(require('./assetlinks.json')))"
   ```

   and copy the whole line into the server's `ASSET_LINKS` setting:
   Cloudflare dashboard → Workers & Pages → `quiet-list` → Settings → Variables and Secrets → Add → type
   **Secret**, name `ASSET_LINKS`. It looks like this:

   ```json
   [{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"com.example.lists.twa","sha256_cert_fingerprints":["AA:BB:…","CC:DD:…"]}}]
   ```

   Use type Secret, not Text: every push to the repository redeploys the server, and a redeploy deletes Text
   variables that were added in the dashboard. Secrets stay. (Nothing in this value is secret; it is public by
   design.)
4. Check: `https://YOUR-DOMAIN/.well-known/assetlinks.json` shows that JSON. Then install the app from the
   internal-test link, open it, and the address bar is gone. If it is still there, compare the page with the
   "Digital Asset Links JSON" box on the same Play Console screen (the package name and the App signing
   key's fingerprint must match exactly), then uninstall the app and install it again. Do not clear Chrome's
   data for the site to fix this: that deletes lists saved without an account.

## 7. The closed test (you): start it on day 1 or 2

A new personal developer account cannot publish until **12 testers have been opted in for 14 days in a row**.
Google starts a closed test only once the app's setup is complete, and that includes the store listing, which
every testing track shares. So the listing goes in first.

1. **Main store listing**: paste `store/listing/google-play.md` and upload the icon, the feature graphic and
   the phone screenshots (`store/graphics/`, `store/screenshots/android-phone/`; at least two screenshots).
   They can all be replaced during the test.
2. **App content**: finish every item (`store/listing/google-play.md`, `store/listing/privacy-answers.md`).
3. **Test and release → Testing → Closed testing → Create track** (or use the "Alpha" track that is there).
4. **Countries / regions** (a tab of that track): add every country your testers live in. A tester in a
   country the track does not include cannot install the test.
5. Testers: make an email list with 15 to 20 Google addresses, so that 12 remain if a few drop out.
6. Create a release from the same `.aab` (Promote release → Closed testing) and send it for review.
7. When it is approved, send testers the opt-in link from the track's **Testers** tab, and the script in
   `store/listing/review-notes.md`. The 14 days count from the moment the twelfth tester has opted in.
8. On day 15: **Dashboard → Apply for production**, with the answers you prepared. Google usually replies
   within a week.

Google also asks a new personal account to prove it has a real Android phone (Android 10 or later) through
the Play Console app on that phone. It takes a minute, and it cannot be done on an iPhone.

## Updating the app later

Changes to the web app need no new Android build: deploy the site and everyone has them. Build again only when
the name, icon, colours or shortcuts change, or when Google raises the required Android version:

```bash
node tools/twa-manifest.mjs --host YOUR-DOMAIN --version 1.0.1 --code 2 --out ~/quiet-list-android/twa-manifest.json
cd ~/quiet-list-android && bubblewrap update --skipVersionUpgrade && bubblewrap build
```

`--code` must go up by one with every upload. `node tools/twa-manifest.mjs` on its own checks that
`store/android/twa-manifest.json` still agrees with `dist/manifest.webmanifest`.

## What to test on a real phone (nobody has yet)

- The address bar is gone, the status and navigation bars are the app's dark colour, and there is no flash of
  white at launch.
- Lists made in Chrome before installing are there in the app.
- Reminders: Settings → Reminders asks for the notification permission (Android 13 and later), "Send a test"
  arrives, and the notification's small icon is not a blank square. If it is, add the one-colour icon to the
  web manifest ("Before you start", above) and build again.
- Long-press the icon: "Add a task" (Brain dump, or your first list) and "Open pinned list" open the right screens.
- Two fingers spread between two tasks open a gap for a new one.
- Open a list, tap the back arrow: the list's card should not wear an outline (the app's keyboard-focus ring
  showing after a touch, an app fault in `dist/style.css` `.tile :focus-visible`).
- Offline: Airplane Mode, open the app, add a task, go back online, it syncs.
- The back gesture leaves the app from the Lists screen instead of showing a blank page.
- TalkBack reads the Lists screen and a task, and the swipe alternatives work.

Each line in `store/listing/google-play.md` under "Add after you have seen it work" goes into the listing only
once its test here has passed.
