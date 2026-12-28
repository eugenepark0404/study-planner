# Study Planner

A personal planner and study timer for Windows and Android. Plans stay in step with Google Calendar, the timer locks distracting apps on your phone, and new material, assignments and scores on Ajou University's Blackboard come to you as notifications.

The interface is in Korean; button names below are given as they appear on screen. Each copy is made for one user, so sign-up is closed.

> [!WARNING]
> I built this for my own use. It has not been reviewed for security and comes with no warranty or support. If you run your own copy, you do so at your own risk: it handles your school login, your scores and access to your Google Calendar. Check the code first, and check that your school allows automated access.
>
> This project is not affiliated with Ajou University, Blackboard or Google.

- [On your computer](#on-your-computer)
- [On your phone](#on-your-phone)
- [Google Calendar](#google-calendar)
- [Blackboard](#blackboard)
- [TOEFL notes](#toefl-notes)
- [Set up your own copy](#set-up-your-own-copy)

## On your computer

Open your site and sign in with Google (**구글로 로그인**) or with a link sent to your email (**로그인 링크 받기**). There are four tabs:

| Tab | What it is for |
|---|---|
| **대시보드** Dashboard | Today's to-dos, the timer, today's study time and the month |
| **일간** Day | One day's plans on a timeline |
| **통계** Statistics | Study time by day, week or month, coloured by subject |
| **성적** Scores | Your scores next to the class average and median |

**Add a plan.** Press **할 일 추가** (or **+** in the day view), then set the title, date, time, colour and note in one go. Leave the time empty for an all-day to-do. If you delete something by mistake, press **되돌리기** to bring it back.

**Study with the timer.**

1. Press **타이머 설정** and add your subjects. They stay until you delete them.
2. Pick a subject and press **시작**. You can also press the play button beside a to-do to time that task.
3. Press **멈추기** when you finish or take a break.

Forgot to start it? Open **통계** and press **+** to add the time by hand. Select a record to correct it.

**Edit scores.** Open a course and select any row to change or delete it, or press **점수 추가** to add one. Your changes stay when scores are read again, but if the school later changes a figure you edited, the school's figure is shown. Deleted school scores can be restored at the bottom of the course.

## On your phone

The Android app shows three tabs: **타이머** (timer and statistics), **성적** (scores) and **알림** (past Blackboard notifications). The timer is shared, so starting it on your computer also starts it on your phone.

**Lock apps while you study.**

1. In the app, open settings, then **앱 잠금** → **설정**.
2. Turn on **플래너** under Android's accessibility settings. If Android says the setting is restricted, open the app's info page, choose **⋮ → 제한된 설정 허용**, and try again.
3. Turn on **타이머 중에 앱 잠그기** and choose the apps that may stay open.

While the timer runs, every other app is covered. Calls, messages, contacts, alarms and settings always work. Stop the timer and everything opens again. The app only sees which app is in front, never what is on the screen.

## Google Calendar

In settings, press **연결** next to **구글 캘린더**. You may use a different Google account from the one you sign in with.

- Plans you change here reach Google Calendar within seconds.
- Changes made in Google Calendar appear within two minutes while the planner is open, or as soon as you return to its window.
- Only the account's main calendar is used.
- Turn on **공부 기록도 캘린더에 올리기** to copy study records to the calendar too.

## Blackboard

A Windows PC checks Blackboard every 30 minutes **while it is on**. You are notified about new material, assignments, changed due dates, and new or corrected scores. Announcements are left out, because the Blackboard app already sends those.

Scores and class figures are read every six hours, and whenever a new score appears.

To turn it on, or after changing your school password, run this in the project folder and enter your portal ID and password in the window that opens:

```
node checker/setup.ts
```

| If you want to… | Do this |
|---|---|
| Check right now | `node checker/check.ts` |
| See what happened | Open `%LOCALAPPDATA%\study-planner\blackboard.log` |
| Turn it off | Delete **Study planner - Blackboard** in Windows Task Scheduler |

If the school refuses the login, checking stops at once so that your account is not locked, and your phone tells you. Run the setup again to continue.

Your school password is kept in Windows Credential Manager and sent only to the school's sign-in server. Scores are stored encrypted.

## TOEFL notes

[TOEFL notes](https://eugenepark0404.github.io/toefl-note/) ([source](https://github.com/eugenepark0404/toefl-note)) share their study time with the planner. Sign in to the planner, then press **플래너 연결** in the notes.

- Every subject with 토플 or TOEFL in its name counts. If there is none, 토플 is added.
- **공부 시작** in the notes runs the planner's timer, so your phone locks too.
- Minutes typed in the notes are the day's total. Only what the timer did not measure is added as a record.

The notes can read and record TOEFL time only. For your own copy, change the address in `lib/toeflSite.ts`, and `API` in the notes.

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
