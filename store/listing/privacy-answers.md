# Privacy answers: App Store privacy label and Google Play Data safety

Both stores ask what the app collects. These are the answers, each with the place in the code or the privacy
page that proves it, so you can defend it if a reviewer asks. File names are from the repository root.

**[accounts]** They describe the app once the store-readiness branch is merged and deployed (account deletion,
recovery code, the privacy, support and delete-account pages, `/api/meta`). Without it, `dist/privacy.html`,
`dist/delete-account.html`, the recovery table and the delete URL below do not exist, and neither store's
form can be answered truthfully: do not fill them in before the first gate in `store/README.md` is passed.

They are a reading of the code, not legal advice. If the code changes, the last section says what to revisit.

## 1. What the app really stores and sends

Without an account nothing leaves the phone: lists are kept in the app's own storage (`dist/store.js`). The
only requests are for the app's own files and for three things that carry no list data:

- "is anyone signed in?" when the app opens (`GET /api/session`, `checkSession()` in `dist/app.js`);
- the support address and whether sign-up is open, when someone opens the Privacy, Support or Delete account
  page (`GET /api/meta`, sent without cookies, in `dist/pages.js`);
- the name of the list and of the person who shared it, when someone opens an invitation link (`GET
  /api/invites/<code>`, `dist/app.js`, "joining a list someone shared").

Three newer features also stay on the phone. Bring your lists reads the pasted text or chosen file on the
device (`dist/importers.js` is pure and makes no request; the file is read with `file.arrayBuffer()` in
`dist/app.js`); only the lists the person brings in are kept, like any list they make. The clean-sweep picture
is drawn on a canvas on the device (`dist/share-card.js`, never given a task's words or a list's name) and goes
only to the phone's own share sheet or a download the person starts. Haptics ask the browser's vibration or
the iPhone shell's Taptic Engine by name (`dist/haptics.js`) and send nothing anywhere.

With an account, the server keeps the following. The table names are the ones created at the top of
`server/app.js` (`SCHEMA` to `SCHEMA_4`).

| Data | Where it is kept | Proof |
| --- | --- | --- |
| Username, date the account was made | `users` | `server/app.js` `SCHEMA`; `dist/privacy.html`, "If you make an account" |
| Password | `users`, only as a salted PBKDF2 hash | `passwordHash()` in `server/app.js` |
| Recovery code | `recovery`, only as a salted hash | `SCHEMA_4`, `recoveryHash()` |
| Lists: names, colours, emoji, tasks, steps, dates, stars, Recently deleted, reward totals, streak | `docs`, one row per account | `SCHEMA`; sent by `api('POST', '/api/ops')` and read by `api('GET', '/api/state')` in `dist/sync.js` |
| Sign-in on each device | `sessions`, a hash of the token, up to 60 days | `startSession()` |
| Sharing: which list, with which account | `shares`; an unused invitation as a hash for 7 days | `SCHEMA_2` |
| Reminders: the notification address the phone or browser hands over, and the times asked for | `push_subs`, `reminders` | `SCHEMA_3`; `POST /api/push/subscribe` |
| A connected assistant: its name and return address, what was allowed, hashes of its tokens | `oauth_clients`, `oauth_grants`, `oauth_tokens` | `SCHEMA` |
| Internet address (IP), only inside counters of recent failed attempts, 15 minutes to a day | `throttle`; expired rows are deleted every minute | `strike()`, `reserveAll()`, `runReminders()` |

What it never has: email address, phone number, real name, location, contacts, photos, microphone or camera,
advertising identifier, purchase history, analytics, crash reports.

Who else touches data:

| Who | What | When | Proof |
| --- | --- | --- | --- |
| Cloudflare | Hosts the server and database, so it handles every request | Always | `wrangler.toml` |
| Apple, Google or Mozilla push service | The reminder's text, encrypted for the one device before it leaves the server | Only if reminders are on | `server/push.js` (RFC 8291) |
| The provider of an AI assistant | The lists and tasks the assistant reads | Only if the person connects one and approves it on the consent page | `/oauth/authorize` and `/mcp` in `server/app.js` |

No third-party code runs in the app at all. The page's own security rule forbids it:
`default-src 'none'; script-src 'self'; connect-src 'self'` (line 6 of `dist/index.html`, and sent again by
the server as `APP_CSP` in `server/app.js`). The font is served by the app itself (`dist/fonts/`). The server logs only the kind
of an error, never a request or a list (`console.error('server error:', …)`).

## 2. App Store: App Privacy

**App Store Connect → your app → App Privacy.**

"Do you or your third-party partners collect data from this app?" **Yes.**

| Data type | Collected | Linked to the person | Used for tracking | Purpose |
| --- | --- | --- | --- | --- |
| Identifiers → **User ID** (the username) | Yes | Yes | No | App Functionality |
| User Content → **Other User Content** (lists, tasks, steps, dates) | Yes | Yes | No | App Functionality |

Tick nothing else. Why not, for the ones a reviewer might ask about:

| Type | Why it is not ticked |
| --- | --- |
| Contact Info | An account is a username and a password. No name, email or phone is asked for anywhere. |
| Identifiers → Device ID | The iPhone app's reminders are local notifications, so no notification address leaves the phone. Tick this, linked, App Functionality, the day reminders are sent from the server to the iPhone app. |
| Usage Data, Diagnostics | No analytics and no crash reporting are in the app. |
| Location | Never asked for. The server sees an internet address, as any server does; it is kept only in the short-lived counters above and never turned into a place. |
| Passwords | Apple has no data type for sign-in credentials, and the server never holds the password itself, only a hash. If you prefer to be conservative, tick **Other Data**, linked, App Functionality. |

"Tracking": **No.** Nothing is combined with data from other companies and nothing goes to a data broker.

If the iPhone build ships with no accounts at all (lists on the phone only), the answer to the first question
is **No, we do not collect data from this app**, and the label reads "Data Not Collected".

Privacy Policy URL: `https://YOUR-DOMAIN/privacy`. The same page is inside the app: Settings → About → Privacy.

Apple also requires clear disclosure and permission before personal data goes to a third-party AI. Here that
is the assistant connection: it is off until the person sets it up, and it cannot start without the approval
page that says what the assistant will be able to do. `review-notes.md` tells the reviewer where it is.

The Xcode project needs a privacy manifest that says the same thing. `store/ios/PrivacyInfo.xcprivacy` is
ready: User ID and Other User Content, linked, not tracking, App Functionality, plus the one "required reason"
the shell uses (its second copy of the lists is kept in UserDefaults, reason CA92.1).

## 3. Google Play: Data safety

**Play Console → Policy and programs → App content → Data safety.**

### Data collection and security

| Question | Answer | Proof |
| --- | --- | --- |
| Does your app collect or share any of the required user data types? | Yes | Section 1 |
| Is all of the user data collected by your app encrypted in transit? | Yes | Served over HTTPS only; `strict-transport-security` in `baseHeaders()`, `server/app.js` |
| Which methods of account creation does your app support? | Username and password | `POST /api/signup` |
| Delete account URL | `https://YOUR-DOMAIN/delete-account` | `dist/delete-account.html`; in the app: Settings → Account and sync → Manage account → Delete account… |
| Can people ask for some data to be deleted without deleting the account? | Yes, same URL | Its section "Deleting only some things": delete a task or list, then Recently deleted → Empty now |

### Data types

| Data type | Collected | Shared | Processed ephemerally | Required or optional | Purposes |
| --- | --- | --- | --- | --- | --- |
| Personal info → **User IDs** | Yes | No | No | Optional: only with an account | App functionality, Account management |
| App activity → **Other user-generated content** | Yes | No | No | Optional: only with an account | App functionality |
| Device or other IDs → **Device or other IDs** | Yes | No | No | Optional: only when reminders are on | App functionality |

The third row is the notification address Chrome hands the app when someone turns reminders on. It identifies
one installation, which is what Google means by a device ID.

Tick nothing else: no location, name, email, address, phone, financial or health data, messages, photos,
audio, files, calendar, contacts, web history, crash logs or diagnostics. Passwords have no data type on this
form; they are covered by the account-creation question above.

### Why "Shared" is No everywhere

Google does not count these as sharing, and the app does nothing else:

- a company that only stores or carries data for the app (Cloudflare; the push service carrying an encrypted
  reminder to the person's own phone);
- a transfer the person starts themselves after a clear screen that asks them (connecting an assistant).

### Other questions on the form

| Question | Answer |
| --- | --- |
| Has the app been independently security reviewed? | No |
| Does the app follow the Families policy? | Not applicable: it is not aimed at children |

## 4. Revisit these answers when

| Change | What to update |
| --- | --- |
| An email address is ever collected (password reset by email, a newsletter) | Add Contact Info / Email address on both stores; update `dist/privacy.html` |
| Analytics or crash reporting is added | Add Usage Data / Diagnostics (Apple), App info and performance (Google). The research advises against adding any. |
| Reminders are sent from the server to the iPhone app | Add Device ID on Apple |
| Purchases arrive (planned for 1.1) | Add Purchases / Purchase history on both stores |
| Sign in with Google, Apple or another company is added | New data types, and Sign in with Apple becomes required on iPhone |
