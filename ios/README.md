# Klankbeeld for iPhone and iPad

A thin shell around the web page in the folder above, like the one for [Android](../android/README.md):
the page is packed inside the app, so it works offline. iOS 15 and newer, no libraries. The page asks
for the microphone, files and a screen that stays on as it does in Safari, and `Klankbeeld/App.swift`
answers. So a change to the page needs no change here.

Not needed to try it: open the page in Safari, then Share, Add to Home Screen.

What you save is in the Files app, under On My iPhone, Klankbeeld.

## Try it on an iPhone

1. Open `Klankbeeld.xcodeproj` in Xcode 16 or newer, on a Mac.
2. Click Klankbeeld in the list on the left, then Signing & Capabilities, and choose your Apple
   account as the team. A free account will do; the app then works for a week at a time.
3. Connect the iPhone, choose it at the top, and press the play button.

[The iOS app action](../.github/workflows/ios.yml) builds the app when something in this folder
changes, starts it on a simulated iPhone and opens a sound in it (`check.js`).

## Before it can go to the App Store

- An Apple Developer account, paid yearly. Product, Archive in Xcode then makes the upload. Raise
  `CURRENT_PROJECT_VERSION` in `App.xcconfig` for each upload; the version comes from `package.json`.
- Apple may refuse the Ko-fi line in the settings, because tips have to go through its own payments.
- The App Store adds terms of its own that clash with the GPL. Whoever holds all the copyright can
  still put it there; code from others, and LAME (LGPL), need a look first.
- The real microphone, the silent switch and a phone call in between have to be tried on a device.
