# Installing the phone app

Status (2026-12-22): settings ready, **no build has been made yet**. Checked against Expo's documentation on this date.
Builds run on Expo's computers, so an old Mac or a Windows PC is fine. No Xcode needed.

## What you need
| | Android phone | iPhone |
|---|---|---|
| Expo account ([expo.dev/signup](https://expo.dev/signup)) | Free | Free |
| Apple Developer Program | Not needed | **Required, paid yearly** (also for Expo Go) |
| How it installs | A link that downloads the app | Apple's TestFlight app |

Expo's Free plan includes a limited number of builds each month and can't run up extra charges.
No paid Apple account? Use the website: Safari → Share → **Add to Home Screen**.

## Once, on your computer
Install Node 22 or newer from nodejs.org. Then, in a terminal, one line at a time:

```bash
git clone -b phase-1 https://github.com/baradiel98/clarity-budget.git
```
```bash
cd clarity-budget && npm ci
```
```bash
cd apps/mobile
```
```bash
npx eas-cli@latest login
```
```bash
npx eas-cli@latest init
```

`init` creates the project on Expo and adds a project ID to `app.json`. The ID is not a secret: send it to Claude to save in the project.
Run every `eas-cli` command from `apps/mobile`.

## Android
```bash
npx eas-cli@latest build --platform android --profile preview
```

1. If it offers to create a signing key ("keystore"), say yes. Expo keeps it for you.
2. When the build ends, open its link on the phone, download the app and allow the install.
3. The app starts empty. Tap **Restore a backup** and choose a backup made on the website.

## iPhone (needs the paid Apple account)
**First decide the app's permanent ID.** It is `app.clarity.budget.dev` now, a development name. After the app is on App Store
Connect, a different ID means a different app.

```bash
npx eas-cli@latest build --platform ios --profile production
```
```bash
npx eas-cli@latest submit --platform ios
```

1. Sign in to Apple only when the command asks, in your own terminal. Never send that password to anyone, including Claude.
2. Apple asks about encryption. Clarity encrypts your data with standard methods (AES-256-GCM and Argon2id). The answer is a
   legal statement, so it is yours to give; it is deliberately not pre-filled in the app's settings.
3. After about 10–15 minutes the app appears in TestFlight. Install it from there.

## Good to know
- The phone app and the website keep separate data and don't sync. Move your budget with a backup, and use one of them daily.
- Installing a newer build over the old one is meant to keep your data. **Uninstalling deletes it.** Make a backup before either.
- Building sends Expo the project's code, never your budget: that exists only on your devices.
- By default, anyone with a preview build's link can install the app. They get an empty app, not your data.
- On Android, the app blocks screenshots on purpose. To report a problem, describe it or photograph the screen.
- The version number shown to people (`version` in `app.json`) is changed by hand; the build number goes up by itself.
