# Android: Quiet List as a Trusted Web Activity

A Trusted Web Activity is Chrome showing your own site full screen, with no address bar, inside an app that
Google Play can list. People who already use the web app in Chrome keep their lists, because it is the same
site and the same storage.

**Nothing here has been built or run.** `twa-manifest.json` was checked against Bubblewrap 1.28.1's own code
(its manifest class loads it and reports no problem, and what it derives from the web manifest matches), but
no Android project was generated, no phone was involved, and Android Studio was never opened.

What you need: a computer (Mac, Windows or Linux) with Node 22 or later, about 2 GB of disk for the Android
tools Bubblewrap downloads, and the site already live on your own domain. Steps marked **(you)** need your
accounts.

## Before you start

- The site answers at `https://YOUR-DOMAIN` and `https://YOUR-DOMAIN/manifest.webmanifest` opens.
- You have decided the **package name**. It is permanent once published. The default is your address
  backwards plus `twa` (`lists.example.com` gives `com.example.lists.twa`); pass `--package` below for
  another, such as `com.yourname.quietlist`.
- The launcher icon is taken from the site (`dist/icons/`). If you have picked a new logo, those files must be
  updated and deployed first, or the app's icon will not match its Play listing.

## 1. Install Bubblewrap (once)

```bash
npm install -g @bubblewrap/cli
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
3. Put the contents of that file, **on one line**, into the server's `ASSET_LINKS` setting:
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

## 7. The closed test (you): start it on day 1

A new personal developer account cannot publish until **12 testers have been opted in for 14 days in a row**.

1. **Test and release → Testing → Closed testing → Create track** (or use the "Alpha" track that is there).
2. Testers: make an email list with 15 to 20 Google addresses, so that 12 remain if a few drop out.
3. Create a release from the same `.aab` (Promote release → Closed testing), finish the items under
   **App content** (`store/listing/google-play.md`), and send it for review.
4. When it is approved, send testers the opt-in link from the track's **Testers** tab, and the script in
   `store/listing/review-notes.md`. The 14 days count from the moment the twelfth tester has opted in.
5. On day 15: **Dashboard → Apply for production**, with the answers you prepared. Google usually replies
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
  arrives, and the notification's small icon is not a blank square. If it is, the site needs a one-colour
  icon in its manifest (see the report that came with this kit).
- Long-press the icon: "Add to Brain dump" and "Open pinned list" open the right screens.
- Offline: Airplane Mode, open the app, add a task, go back online, it syncs.
- The back gesture leaves the app from the Lists screen instead of showing a blank page.
- TalkBack reads the Lists screen and a task, and the swipe alternatives work.
