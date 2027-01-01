# Study Planner

A personal planner and study timer for Windows and Android. Plans stay in step with Google Calendar, the timer locks distracting apps on your phone, and new material, assignments and scores on Ajou University's Blackboard come to you as notifications.

The interface is in Korean; button names below are English translations. Each copy is made for one user, so sign-up is closed.

> [!WARNING]
> This project was made for personal use. I do not recommend using it yourself. It has not been reviewed for security and comes with no warranty or support. If you run your own copy, you do so at your own risk: it handles your school login and access to your Google Calendar. Check the code first, and check that your school allows automated access.
>
> This project is not affiliated with Ajou University, Blackboard or Google.

- [On your computer](#on-your-computer)
- [On your phone](#on-your-phone)
- [Google Calendar](#google-calendar)
- [Blackboard](#blackboard)
- [TOEFL notes](#toefl-notes)
- [Set up your own copy](#set-up-your-own-copy)

## On your computer

Open your site and sign in with Google (**Sign in with Google**) or with a link sent to your email (**Get a sign-in link**). There are three tabs:

| Tab | What it is for |
|---|---|
| **Dashboard** | Today's to-dos, the timer, today's study time and the month |
| **Day** | One day's plans on a timeline |
| **Statistics** | Study time by day, week or month, coloured by subject |

**Add a plan.** Press **Add to-do** (or **+** in the day view), then set the title, date, time, colour and note in one go. Leave the time empty for an all-day to-do. If you delete something by mistake, press **Undo** to bring it back.

**Study with the timer.**

1. Press **Timer settings** and add your subjects. They stay until you delete them.
2. Pick a subject and press **Start**. You can also press the play button beside a to-do to time that task.
3. Press **Stop** when you finish or take a break.

Forgot to start it? Open **Statistics** and press **+** to add the time by hand. Select a record to correct it.

## On your phone

The Android app shows two tabs: **Timer** (with statistics) and **Notifications** (past Blackboard notifications). The timer is shared, so starting it on your computer also starts it on your phone.

**Lock apps while you study.**

1. In the app, open settings, then **App lock** → **Settings**.
2. Turn on the planner under Android's accessibility settings. If Android says the setting is restricted, open the app's info page, choose **⋮ → Allow restricted settings**, and try again.
3. Turn on **Lock apps during the timer** and choose the apps that may stay open.

While the timer runs, every other app is covered. Calls, messages, contacts, alarms and settings always work. Stop the timer and everything opens again. The app only sees which app is in front, never what is on the screen.

## Google Calendar

In settings, press **Connect** next to **Google Calendar**. You may use a different Google account from the one you sign in with.

- Plans you change here reach Google Calendar within seconds.
- Changes made in Google Calendar appear within two minutes while the planner is open, or as soon as you return to its window.
- Only the account's main calendar is used.
- Turn on **Add study records to the calendar** to copy study records to the calendar too.

## Blackboard

A Windows PC checks Blackboard every 30 minutes **while it is on**. You are notified about new material, assignments, changed due dates, and new or corrected scores. Announcements are left out, because the Blackboard app already sends those.

To turn it on, or after changing your school password, run this in the project folder and enter your portal ID and password in the window that opens:

```
node checker/setup.ts
```

| If you want to… | Do this |
|---|---|
| Check right now | `node checker/check.ts` |
| See what happened | Open `%LOCALAPPDATA%\study-planner\blackboard.log` |
| Turn it off | Delete **Study planner - Blackboard** in Windows Task Scheduler |

If the school refuses the login, checking stops at once so that your account is not locked, and your phone tells you. Press **Sign in again** in the app's **Notifications** tab or in settings: the PC then tries the saved password once at its next check. If you changed your school password, run the setup again instead.

Your school password is kept in Windows Credential Manager and sent only to the school's sign-in server.

## TOEFL notes

[TOEFL notes](https://eugenepark0404.github.io/toefl-note/) ([source](https://github.com/eugenepark0404/toefl-note)) share their study time with the planner. Sign in to the planner, then press **Connect planner** in the notes.

- Every subject with TOEFL in its name, in English or Korean, counts. If there is none, one is added with the Korean name.
- **Start studying** in the notes runs the planner's timer, so your phone locks too.
- Minutes typed in the notes are the day's total. Only what the timer did not measure is added as a record.

The notes can read the word book, and read and record TOEFL time, notes, words and progress in the book, nothing else. For your own copy, change the address in `lib/toeflSite.ts`, and `API` in the notes.

**Notes from Claude.** Claude can save what you studied in a chat straight into the notes. In the notes, open **Settings** → **Show connection details**, then add the address and the key to Claude as a custom connector. At the end of a chat, ask Claude to save what you studied today to the TOEFL notes. Claude can read and write notes and add words, but not delete them. Words that are also in the word book share its progress. To cancel the key, change `toefl-claude-1` in `lib/google/server.ts` and deploy.

**Words on your phone.** `/voca` shows a word book by day, with cards and spaced review, after you sign in. The book is not in this repository: put your own in `private/voca.json` (its shape is `Day[]` in `lib/voca.ts`) before you deploy with the Vercel CLI. The TOEFL notes load the same book when they are connected, and what you learned is shared.

## Set up your own copy

You need [Node.js](https://nodejs.org) 24 or later. To try the planner on one computer without any accounts:

```
npm install
npm run dev
```

Open http://localhost:3000. Plans are kept in that browser only.

For sign-in, syncing, the phone app and Blackboard:

1. **Database.** Create a [Supabase](https://supabase.com) project, run the files in `supabase/migrations` in order, and add yourself under Authentication → Users.
2. **Settings.** Copy `.env.example` to `.env.local` and fill it in. Google sign-in and calendar need an OAuth client from [Google Cloud](https://console.cloud.google.com); allow the redirect addresses `https://<your site>/api/google/callback` and `https://<your Supabase project>.supabase.co/auth/v1/callback`.
3. **Site.** Deploy to [Vercel](https://vercel.com) with the same settings. Then set your site address and Google sign-in in Supabase, or run `npx supabase config push` with `supabase/config.jsonc`.
4. **Android app (optional).** Put `sdk.dir` and `siteUrl=https://<your site>` in `android/local.properties`. For instant notifications, add `google-services.json` from a Firebase app named `app.studyplanner`. To sign the app, add `signing.properties` with `file`, `alias` and `password`. Then build:

   ```
   cd android
   ./gradlew assembleRelease
   ```

   Install `app/build/outputs/apk/release/app-release.apk`. Back up your signing key: without it, the app can only be updated by reinstalling.
5. **Blackboard (optional).** See [Blackboard](#blackboard). It works with Ajou University accounts only.

Never commit `.env.local`, `google-services.json`, `signing.properties` or your signing key. They are already ignored.
