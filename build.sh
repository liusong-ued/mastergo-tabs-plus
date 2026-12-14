#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app="dist/MasterGo Tabs+.app"
mkdir -p "$app/Contents/"{MacOS,Resources}
cp src/Info.plist "$app/Contents/"
cp src/*.js src/AppIcon.icns "$app/Contents/Resources/"
install -m 755 src/launcher "$app/Contents/MacOS/launcher"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
ditto --norsrc --noextattr -c -k --keepParent "$app" dist/MasterGo-Tabs-Plus-macOS.zip
