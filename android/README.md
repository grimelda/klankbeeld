# Klankbeeld and Soundfall for Android

A thin shell around the web page in the folder above: the page is packed inside the app, so
it works offline. Android 10 and newer. One source makes two apps, which can be installed
side by side:

| | Klankbeeld | Soundfall |
| --- | --- | --- |
| For | GitHub and F-Droid | Google Play |
| App id | `io.github.grimelda.klankbeeld` | `io.github.grimelda.soundfall` |
| Name | Klankbeeld | Soundfall, and Klankbeeld in Dutch (`res/values-nl/strings.xml`) |
| Asks for support | With links to Ko-fi and GitHub | In words only, without links |

Both are free, have no libraries and no permission to use the internet. The three Pro looks
(Brass, Tube glow and Pearl) are a finer finish, never a feature, and a choice in the settings
of both: see the end of `css/app.css`, and `js/dress.js` for the names on the picture.

What differs is in `android/build.gradle` and `src/*/res`; the page asks the app which of the two
it is (`PLAY` in `js/i18n.js`). Google Play does not allow links that can lead to another way to
pay, not even through GitHub, so Soundfall has no link to either.

| Saved from the page | Ends up in |
| --- | --- |
| MP3, WAV | `Recordings/Klankbeeld` (Android 10 and 11: `Music/Klankbeeld`) |
| PNG, JPG | `Pictures/Klankbeeld` |
| Settings | `Download/Klankbeeld` |

Soundfall uses its own name for these folders.

## Getting the app

Every change on `main` is built by [the Android app action](../.github/workflows/android.yml)
and put under [Releases](https://github.com/grimelda/klankbeeld/releases/latest) as
`Klankbeeld-<version>-build<number>.apk`. The version comes from `package.json`; the number
goes up by itself. Open the file on a phone to install it over the previous one.

Soundfall is on the page of each run under
[Actions](https://github.com/grimelda/klankbeeld/actions/workflows/android.yml), as an `.aab`
for the Play Console and an `.apk` to try.

Google Play asks for a privacy policy: that is `privacy.html` in the folder above. Keep it true
when something changes in what the app stores or sends.

`fastlane/metadata` in the folder above holds the texts and pictures for F-Droid.

## The signing key

Android only installs an update that is signed with the same key as the app it replaces. The
key is the repository secret `ANDROID_KEY`: a PKCS12 keystore as base64 text, with alias and
password `klankbeeld`. Never commit it, and keep a copy somewhere safe: without it, everyone
has to remove the app before they can install a newer one. Without the secret the action still
builds, but with a throwaway key, and makes no release.

## Building it yourself

`./gradlew assembleKlankbeeldDebug` or `assembleSoundfallDebug` in this folder, or open the folder in Android Studio.
