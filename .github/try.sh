set -x
mkdir -p shots
adb install android/build/outputs/apk/klankbeeld/debug/*.apk; adb install android/build/outputs/apk/soundfall/debug/*.apk
for N in klankbeeld soundfall; do P=io.github.grimelda.$N
adb logcat -c
adb shell am start -W -n $P/io.github.grimelda.klankbeeld.MainActivity; sleep 12
adb exec-out screencap -p > shots/$N-1-ask.png
adb shell uiautomator dump /sdcard/u.xml; adb shell cat /sdcard/u.xml | grep -o 'text="[^"]*"' | sort -u
# press the real "While using the app" button
xy=$(adb shell cat /sdcard/u.xml | grep -o 'permission_allow_foreground_only_button"[^>]*bounds="[^"]*"' | grep -o '\[[0-9]*,[0-9]*\]\[[0-9]*,[0-9]*\]' | tr '[],' '   ' | awk '{print int(($1+$3)/2), int(($2+$4)/2)}')
adb shell input tap $xy; sleep 6
adb exec-out screencap -p > shots/$N-2-listening.png
adb forward tcp:9222 localabstract:webview_devtools_remote_$(adb shell pidof $P)
node .github/try.mjs || echo "::error::TRY FAILED"
adb exec-out screencap -p > shots/$N-3-saved.png
for t in audio images downloads; do adb shell content query --uri content://media/external/$( [ $t = downloads ] && echo downloads || echo $t/media ) --projection _display_name:relative_path:mime_type:_size:is_pending; done
adb logcat -d | grep -E "AndroidRuntime|FATAL|SecurityException|Billing" | grep -v "RuntimeInit\|boot image\|lock prof\|VM\|Calling" | tail -20
adb shell am force-stop $P
done
adb shell cmd locale set-app-locales $P --locales nl-NL; adb shell am start -W -n $P/io.github.grimelda.klankbeeld.MainActivity; sleep 8
adb forward tcp:9222 localabstract:webview_devtools_remote_$(adb shell pidof $P)
node .github/try.mjs after
adb exec-out screencap -p > shots/x-dutch.png
adb shell input keyevent 3; sleep 1; adb shell input swipe 540 1700 540 300 200; sleep 3
adb exec-out screencap -p > shots/y-apps.png
set +x
pip3 install --break-system-packages -q pillow
python3 - <<'P'
from PIL import Image
import glob
ims=[Image.open(f).convert('RGB') for f in sorted(glob.glob('shots/*.png'))]
for i in ims: i.thumbnail((760,760))
o=Image.new('RGB',(sum(i.width+8 for i in ims),760)); x=0
for i in ims: o.paste(i,(x,0)); x+=i.width+8
o.save('all.jpg',quality=80)
P
base64 -w 3000 all.jpg | sed 's/^/B64:/'
