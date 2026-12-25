# Journal

A private journal for Android. Everything stays on your phone: no account, no sync, no cloud backup, no internet connections.

- Opens straight to today's page. Just start typing; it saves as you go.
- Voice typing: tap the mic on your keyboard. For fully offline voice, use FUTO Keyboard or FUTO Voice Input.
- Photos, search, a "give me a prompt" button.
- Import from Google's Pixel Journal app (Settings > Export your journal > pick the .zip in this app's Settings).
- Save backup: a .zip with all entries, photos and a readable Journal.txt, saved to Documents/Journal.

## Build the APK (GitHub)

1. Create a new GitHub repository and upload everything in this folder (including the hidden `.github` folder).
2. GitHub builds it automatically. Open the **Actions** tab, click the latest "Build Android APK" run, and download **Journal-apk** at the bottom.
3. Unzip it on your phone and open `app-debug.apk` to install (allow installs from that app if Android asks).

The build turns off Android's automatic backup, so journal data is never copied to Google Drive.

## Updating later
Install the new APK over the old one. Your entries are kept. Uninstalling the app deletes its entries, so save a backup first.
