#!/bin/sh
set -eu
project="$(cd "$(dirname "$0")/.." && pwd)"
bundle="$1"
mkdir -p "$bundle/Contents/MacOS" "$bundle/Contents/Resources/Board/fonts"
cp "$project/native/Info.plist" "$bundle/Contents/Info.plist"
cp "$project/dist/index.html" "$project/dist/styles.css" "$project/dist/app.js" "$bundle/Contents/Resources/Board/"
cp "$project/dist/fonts/PermanentMarker-Regular.ttf" "$project/dist/fonts/LICENSE.txt" "$bundle/Contents/Resources/Board/fonts/"
swiftc -swift-version 5 -parse-as-library -target "$(uname -m)-apple-macos14.0" -module-cache-path "$project/.swift-cache" \
  -O "$project/native/PanelPlan.swift" -o "$bundle/Contents/MacOS/PanelPlan"
codesign --force --sign - "$bundle"
codesign --verify --strict "$bundle"
