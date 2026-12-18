# Notes for the reviewers

Paste these into the stores' review fields. They are written to be true of the app once the store-readiness
and reward branches are deployed (`store/README.md`, "What this kit assumes"), and they hold nothing that needs
a change not yet built. A reviewer who finds a claim that is not there trusts nothing else in the note, so:

- nothing in this kit has been tried on a real phone: each line under WHAT IS NATIVE is to be checked on your
  own iPhone before you paste it, and deleted if it did not work;
- what can be added once it is built and seen working is listed under each box, never inside it, so that no
  mark can be pasted by mistake.

## Before you paste: make the demo account (you, once)

Reviewers need an account that already has lists in it, on the live server.

1. On your phone or computer open `https://YOUR-DOMAIN`, then Settings (the sliders button on the Lists screen)
   → Account and sync → Create an account.
2. Username: something plain such as `appreview`. Password: at least 12 characters, made for this purpose only.
3. Write down the recovery code it shows; it is shown once.
4. Add three or four lists with a few tasks, some finished, one with a date and time.
5. Keep the username and password in your password manager, not in this repository. You will type them into
   App Store Connect (**App Review Information → Sign-in required**) and the Play Console
   (**App content → App access**).

If new accounts are still closed on the server (`OPEN_SIGNUP` not set to `1`), the reviewers can still use this
account, but they cannot try making one. Open sign-up before you submit, or say so in the note.

## Apple: App Review notes (4000 characters)

```
Quiet List is a to-do list. Thank you for reviewing it.

NO ACCOUNT IS NEEDED
The app opens straight into one short list, Start here, whose five tasks each teach one gesture (each also has a plain button). Everything works without signing in: add, swipe to finish, sweep, dates, themes, Focus. Lists are then kept on the phone only.

THE DEMO ACCOUNT
An account is optional and adds sync between devices. The sign-in details are in the Sign-In Information fields above. To sign in: Lists screen > sliders button (top right) > Account and sync > Sign in.
To try creating an account: same screen > Create an account. It asks for a username and a password only, no email.

ACCOUNT DELETION
Signed in: sliders button > Account and sync > Manage account > Delete account… > type the password > Delete my account. The account and everything stored with it are erased from our server at once. The same steps are at https://YOUR-DOMAIN/delete-account

WHAT IS NATIVE
- The app's files are inside the app. It opens instantly and works fully offline (try Airplane Mode).
- Haptic feedback on finishing, reordering and sweeping tasks.
- A second copy of your lists is kept outside the web view, so they survive iOS clearing web storage.
There is no browser bar, and no link that leaves the app except the mail link on the Support page.

THE ASSISTANT CONNECTION (third-party AI)
Under Advanced > Assistants (shown once signed in), a person can connect their own AI assistant through a standard connector address (MCP, with OAuth). Nothing is connected unless they set it up themselves, and it cannot start without our approval page, which says what the assistant will be able to do and lets them refuse write access. From then on the assistant can read, and if allowed change, that person's own lists; never a list someone else shared with them. It can be disconnected on the same screen. You do not need an assistant to review the app.

PRIVACY
No ads, no analytics, no tracking, no third-party SDKs that collect data. Privacy policy: https://YOUR-DOMAIN/privacy (also in the app: sliders button > About > Privacy).

Contact: YOUR NAME, YOUR EMAIL, YOUR PHONE
```

2,149 characters as written; the limit is 4,000.

The three lines under WHAT IS NATIVE come with the shell as it is defined in `store/ios/`, but none has been
seen on an iPhone: try each on yours (Airplane Mode; finish, reorder and sweep a task; the lists still there
after a restart) and delete any that did not work. Until the web-only words listed in `store/ios/README.md`,
"Still to build", are changed, the Support page and the Reminders setting still mention "Add to Home Screen",
which a reviewer will read as a wrapped website: fix that first.

**Add when built and seen working.** Each needs a change listed in `store/ios/README.md`, "Still to build",
and then your own eyes on it, on your iPhone:

| Add | Where | Only when |
| --- | --- | --- |
| `- Reminders are local notifications scheduled on the phone: open a task > calendar button > pick a time > Remind me.` | under WHAT IS NATIVE, before "There is no browser bar" | iPhone reminders are built and one arrived |
| `- The app icon's badge shows how many tasks are due today, once notifications are allowed.` | the same place | the badge showed on your phone |
| `- The system share sheet for an invitation to a shared list and for a backup of your lists.` | the same place | both open the share sheet |
| ` and sharing one list with one person` | in THE DEMO ACCOUNT, after "adds sync between devices" | invitation links are built for the iPhone app, and a second person on a real phone joined a list you shared from it |
| the SHARING block below, with an empty line before it | before PRIVACY | the same |

```
SHARING
One list can be shared with one invited person by a private link that works once and lasts seven days. There is no public content, no profiles, and no contact between strangers.
```

An invitation made in the iPhone app is a link on the real server's address (`window.QuietNative.server`), so it
works for the person who receives it; send one from the iPhone build to a second phone once before you submit.
That link opens in Safari, not in the app (`store/ios/README.md`, "Still to build", says how to change that):
joining there and then signing in to the app with the same account brings the shared list in.

If the review comes back citing guideline 4.2 (minimum functionality), reply in the Resolution Center with the
"WHAT IS NATIVE" list again, add that the app's files are bundled and it runs with no network at all, and offer
a short screen recording of Airplane Mode use, a reminder arriving and the haptics. Do not resubmit the same
build without replying; the research found replies that explain the native features do change the outcome.

## Google Play: App access instructions

**App content → App access → All or some functionality is restricted → Add instructions.** Name: `Demo account`.
Username and password: the demo account. Any other information:

```
No account is needed: the app opens into its first list, Start here, and everything works signed out, with lists kept on the phone. This optional account adds sync between devices and sharing one list with one person. To sign in: Lists screen > sliders button (top right) > Account and sync > Sign in. To delete an account: Account and sync > Manage account > Delete account…
```

## Google Play: if they ask whether it is only a website

Google removes apps that wrap someone else's site or add nothing to it. If a reviewer raises that, answer with
what is true of the Android app:

```
Quiet List on Android is our own web app shown by Chrome as a Trusted Web Activity, verified with Digital Asset Links on our own domain. It works offline once opened, sends task reminders as notifications (for people who have an account and turn reminders on), offers two shortcuts from the app icon, and gives a short vibration on gestures. Lists made in Chrome before installing are there in the app.
```

None of those has been tried on a real phone yet. Try each on your test phone first, and take out any that
did not work before you send it.

## Google Play: applying for production after the closed test

After 14 days with 12 testers opted in, the console asks how the test went. Answer from what really happened.
Keep notes during the test so these are easy:

| They ask | Have ready |
| --- | --- |
| How did you recruit testers? | Who they were (friends, colleagues, a community) and how you asked them |
| How easy was it to recruit them? | One honest sentence |
| What did testers do in the app? | The script you gave them (below) and what they actually used |
| What feedback did you get, and how did you collect it? | The form or chat you used, and two or three real quotes |
| What did you change because of it? | The fixes you shipped during the 14 days, with dates |
| Why is the app ready for production? | Crash-free use by N testers over 14 days, the fixes above, account deletion and privacy pages in place |

A short script to send testers on day 1, so their use counts as real engagement:

```
Thanks for testing Quiet List. Over the next two weeks, please:
1. Make two lists of your own and use them for real: groceries, this week, anything.
2. Swipe tasks right to finish them, then pull up at the end of the list to sweep them away.
3. Type a task with a date, like "call mum fri 3pm".
4. Try Focus (the target button) once.
5. Keep the app installed for the full 14 days, and open it every couple of days.
If you have a minute more: press and hold the app's icon and try the two shortcuts; spread two fingers between two tasks; open the app once with no connection. Tell me whether each worked.
Tell me anything that felt wrong, slow or confusing: [your form or chat link]
```
