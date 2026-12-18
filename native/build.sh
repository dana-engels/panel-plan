#!/bin/sh
set -eu
project="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$(dirname "$1")"
bundle="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
stage="$(mktemp -d "$(dirname "$bundle")/.panel-plan-build.XXXXXX")"
staged_bundle="$stage/PanelPlan.app"
trap 'if [ -e "$stage/previous.app" ] && [ ! -e "$bundle" ]; then
  mv "$stage/previous.app" "$bundle" || exit 1
fi
rm -rf "$stage"' EXIT
trap 'exit 1' HUP INT TERM

mkdir -p "$staged_bundle/Contents/MacOS" "$staged_bundle/Contents/Resources/Board/fonts"
cp "$project/native/Info.plist" "$staged_bundle/Contents/Info.plist"
for asset in index.html styles.css board.js persistence.js native-bridge.js app.js; do
  cp "$project/dist/$asset" "$staged_bundle/Contents/Resources/Board/"
done
cp "$project/dist/fonts/PermanentMarker-Regular.ttf" "$project/dist/fonts/LICENSE.txt" "$staged_bundle/Contents/Resources/Board/fonts/"
swiftc -swift-version 5 -parse-as-library -target "$(uname -m)-apple-macos14.0" -module-cache-path "$project/.swift-cache" \
  -O "$project/native/BoardFile.swift" "$project/native/PanelPlan.swift" -o "$staged_bundle/Contents/MacOS/PanelPlan"
codesign --force --sign - "$staged_bundle"
codesign --verify --strict "$staged_bundle"
if [ -e "$bundle" ]; then mv "$bundle" "$stage/previous.app"; fi
mv "$staged_bundle" "$bundle"
