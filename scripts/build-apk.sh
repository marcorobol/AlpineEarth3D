#!/usr/bin/env bash
# APK firmato dell'app Android. Chiavi e firma stanno in ~/alpine-earth-firma/ (fuori dal repository):
# gradle.properties (keystore, indirizzo del Worker) e app.env (chiave Esri solo per l'app, facoltativa).
# Uso: scripts/build-apk.sh <indirizzo del Worker>
set -euo pipefail
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-$HOME/Android/jdk21}" ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/sdk}"
[ -f "$HOME/alpine-earth-firma/app.env" ] && . "$HOME/alpine-earth-firma/app.env"
# Le chiavi di .env.local (sviluppo) non entrano nell'app.
VITE_ESRI_API_KEY="${VITE_ESRI_API_KEY:-}" VITE_CESIUM_ION_TOKEN= VITE_PAT_WMS_PROXY="${1:?indirizzo del Worker}" npm run build
node scripts/app-prune.mjs
npx cap sync android
(cd android && ./gradlew --no-daemon clean assembleRelease)
version="$(node -p "require('./package.json').version")"
# Con la versione nel nome (da allegare alla release) e con il nome fisso, per i collegamenti già in giro.
cp android/app/build/outputs/apk/release/app-release.apk "$HOME/alpine-earth-3d-$version.apk"
cp android/app/build/outputs/apk/release/app-release.apk "$HOME/alpine-earth-3d.apk"
