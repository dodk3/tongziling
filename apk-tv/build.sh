#!/usr/bin/env bash
# Fluid Cloud TV 壳：纯命令行构建（无 Gradle），工具链复用 JDK17 / build-tools 34。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"; cd "$ROOT"
OLD_TOOL="/home/user/Doubao/chats/38459695581537794/apkbuild"
export JAVA_HOME="${JAVA_HOME:-$OLD_TOOL/jdk17}"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="${ANDROID_SDK:-$OLD_TOOL/sdk}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
APP=fluid-cloud-tv-v1.0.0
KS="../apk-v7/liutiyun-v7.jks"
rm -rf out && mkdir -p out/gen out/classes out/dex
echo "== aapt2 compile res =="
"$BT/aapt2" compile --dir app/res -o out/res.zip
echo "== aapt2 link =="
"$BT/aapt2" link -o out/base.apk -I "$PLATFORM" --manifest app/AndroidManifest.xml -R out/res.zip --java out/gen --auto-add-overlay
echo "== javac =="
javac -nowarn -source 8 -target 8 -encoding UTF-8 -classpath "$PLATFORM" -d out/classes $(find app/src out/gen -name '*.java')
echo "== d8 =="
"$BT/d8" --release --min-api 21 --lib "$PLATFORM" --output out/dex $(find out/classes -name '*.class')
echo "== package =="
cp out/base.apk "out/$APP-unsigned.apk"
(cd out/dex && zip -q -X "../$APP-unsigned.apk" classes.dex)
echo "== zipalign =="
"$BT/zipalign" -f -p 4 "out/$APP-unsigned.apk" "out/$APP-aligned.apk"
echo "== sign =="
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:liutiyun2026 --key-pass pass:liutiyun2026 --ks-key-alias liutiyun --min-sdk-version 21 --out "$APP.apk" "out/$APP-aligned.apk"
"$BT/apksigner" verify --print-certs "$APP.apk" | grep -E "Signer #1 certificate (DN|SHA-256)"
ls -lh "$APP.apk"
echo "DONE: $ROOT/$APP.apk"
