# Klankbeeld for Android

A thin shell around the web page in the folder above: the page is packed inside the app, so
it works offline, and the app has no internet permission. Android 10 and newer. There are no
libraries, only two small Java files and `bridge.js`, which hands saved files to Android.

| Saved from the page | Ends up in |
| --- | --- |
| MP3, WAV | `Recordings/Klankbeeld` (Android 10 and 11: `Music/Klankbeeld`) |
| PNG, JPG | `Pictures/Klankbeeld` |
| Settings | `Download/Klankbeeld` |

## Getting the app

Every change on `main` is built by [the Android app action](../.github/workflows/android.yml)
and put under [Releases](https://github.com/grimelda/klankbeeld/releases/latest) as
`Klankbeeld-<version>-build<number>.apk`. The version comes from `package.json`; the number
goes up by itself. Open the file on a phone to install it over the previous one.

## The signing key

Android only installs an update that is signed with the same key as the app it replaces. The
key is the repository secret `ANDROID_KEY`: a PKCS12 keystore as base64 text, with alias and
password `klankbeeld`. Never commit it, and keep a copy somewhere safe: without it, everyone
has to remove the app before they can install a newer one. Without the secret the action still
builds, but with a throwaway key, and makes no release.

## Building it yourself

`./gradlew assembleDebug` in this folder, or open the folder in Android Studio.
