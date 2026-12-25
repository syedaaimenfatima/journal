# Journal

A private journal for Android. Everything stays on your phone: no account, no sync, no cloud backup, no internet connections.

- Opens straight to today's page. Just start typing; it saves as you go.
- Voice typing: tap the mic on your keyboard. For fully offline voice, use FUTO Keyboard or FUTO Voice Input.
- Photos, search, a "give me a prompt" button.
- Import from Google's Pixel Journal app (Settings > Export your journal > pick the .zip in this app's Settings).
- Save backup: a .zip with all entries, photos and a readable Journal.txt, saved to Documents/Journal.

## Build and install

Every push to `main` builds a signed APK and posts it as a release.

1. One-time setup: in the repository's **Settings > Secrets and variables > Actions**, add a secret named `SIGNING_KEY` containing the full text of the signing key file. Keep that file somewhere safe and private. Every version must be signed with this same key, or Android won't install updates over the old app.
2. Open **Releases** (on the repository's main page) and download `Journal.apk` from the newest release.
3. Open it on your phone to install. New versions install over the old one and keep your entries.

The build turns off Android's automatic backup, so journal data is never copied to Google Drive.

Uninstalling the app deletes its entries, so save a backup from Settings first.
