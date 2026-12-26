#!/bin/sh
# Run by Xcode: the app is the web page itself, copied in as it is, with the version from package.json.
set -e
cd "$SRCROOT/.."
to="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH/web"
rm -rf "$to"
mkdir -p "$to"
rsync -R index.html manifest.webmanifest css/* js/* icons/* vendor/*.wasm "$to"
version=$(plutil -extract version raw -o - package.json)
plutil -replace CFBundleShortVersionString -string "$version" "$TARGET_BUILD_DIR/$INFOPLIST_PATH"
