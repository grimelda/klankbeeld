# Klankbeeld and Soundfall for Android

A thin shell around the web page in the folder above: the page is packed inside the app, so
it works offline. Android 10 and newer. One source makes two apps, which can be installed
side by side:

| | Klankbeeld | Soundfall |
| --- | --- | --- |
| For | GitHub and F-Droid | Google Play |
| App id | `io.github.grimelda.klankbeeld` | `io.github.grimelda.soundfall` |
| Name | Klankbeeld | Soundfall, and Klankbeeld in Dutch (`res/values-nl/strings.xml`) |
| Pro looks | A choice in the settings | Each a one-time purchase |
| Settings mention | Ko-fi and GitHub, with links | The Dutch name, the upgrade, and GitHub in words only |
| Libraries | None | Google Play Billing |
| Internet | No permission | Only for the purchase; the page itself stays offline |

A Pro look (Brass, Tube glow or Pearl) is only a finer finish, never a feature: see
the end of `css/app.css`, and `js/dress.js` for the names on the picture.
What differs is in `src/klankbeeld` and `src/soundfall`; the page itself notices the shop
that Soundfall adds (`js/edition.js`). Google Play does not allow links that can lead to another
way to pay, not even through GitHub, so Soundfall has no link to either.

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
for the Play Console and an `.apk` to try. For the Pro looks to be for sale, make three
one-time products in the Play Console, `look_brass`, `look_tube` and `look_pearl`, and give each
a price. Until then, and outside Google Play, the buttons say that Google Play cannot be reached.

Google Play asks for a privacy policy and, from sellers, for terms: `privacy.html` and
`terms.html` in the folder above. Keep them true when something changes in what the app stores,
sends or sells.

`fastlane/metadata` in the folder above holds the texts and pictures for F-Droid.

## The signing key

Android only installs an update that is signed with the same key as the app it replaces. The
key is the repository secret `ANDROID_KEY`: a PKCS12 keystore as base64 text, with alias and
password `klankbeeld`. Never commit it, and keep a copy somewhere safe: without it, everyone
has to remove the app before they can install a newer one. Without the secret the action still
builds, but with a throwaway key, and makes no release.

## Building it yourself

`./gradlew assembleKlankbeeldDebug` or `assembleSoundfallDebug` in this folder, or open the folder in Android Studio.
