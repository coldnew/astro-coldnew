#!/bin/sh
# Device build as an unsigned-then-ad-hoc-signed .ipa (Carryseed installs these).
set -e
cd "$(dirname "$0")"
xcodegen generate --quiet
xcodebuild -project Notes.xcodeproj -scheme Notes -sdk iphoneos -configuration Release \
  -derivedDataPath build CODE_SIGNING_ALLOWED=NO -quiet
rm -rf build/ipa Notes.ipa
mkdir -p build/ipa/Payload
cp -R build/Build/Products/Release-iphoneos/Notes.app build/ipa/Payload/
# The web app's UI, served from inside the app (App/LocalWeb.swift).
cp -R ../dist-notes build/ipa/Payload/Notes.app/web
codesign --force --sign - build/ipa/Payload/Notes.app
(cd build/ipa && zip -qr ../../Notes.ipa Payload)
echo "$(pwd)/Notes.ipa"
