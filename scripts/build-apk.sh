#!/usr/bin/env bash
# Build an installable Android APK for Pettroz.
# Usage:
#   npm run apk
#   bash scripts/build-apk.sh
#
# The APK is copied to dist/pettroz.apk.
# The first run downloads a local JDK and Android SDK into ~/.cache/pettroz-android
# when they are not already installed. Later runs reuse that toolchain.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TOOLCHAIN="${PETTROZ_ANDROID_CACHE:-$HOME/.cache/pettroz-android}"
OUT_DIR="$ROOT/dist"
OUT_APK="$OUT_DIR/pettroz.apk"

log() { printf '\n==> %s\n' "$*"; }

host_arch() {
  local arch translated
  arch="$(uname -m)"
  translated="$(sysctl -n sysctl.proc_translated 2>/dev/null || true)"
  if [ "$translated" = "1" ]; then
    arch="arm64"
  fi
  case "$arch" in
    arm64|aarch64) echo "arm64" ;;
    *) echo "x64" ;;
  esac
}

java_ok() {
  [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ] && "$JAVA_HOME/bin/java" -version >/dev/null 2>&1
}

ensure_jdk() {
  if java_ok; then
    return
  fi
  if [ -x /usr/libexec/java_home ]; then
    local found
    found="$(/usr/libexec/java_home 2>/dev/null || true)"
    if [ -n "$found" ] && [ -x "$found/bin/java" ]; then
      export JAVA_HOME="$found"
      if java_ok; then
        return
      fi
    fi
  fi

  local arch jdk_dir archive url
  arch="$(host_arch)"
  jdk_dir="$TOOLCHAIN/jdk"
  if [ -x "$jdk_dir/bin/java" ]; then
    export JAVA_HOME="$jdk_dir"
    return
  fi
  # Adoptium macOS archives unpack with Contents/Home.
  if [ -x "$jdk_dir/Contents/Home/bin/java" ]; then
    export JAVA_HOME="$jdk_dir/Contents/Home"
    return
  fi

  log "Downloading JDK 17"
  mkdir -p "$TOOLCHAIN"
  archive="$TOOLCHAIN/jdk17.tar.gz"
  if [ "$arch" = "arm64" ]; then
    url="https://api.adoptium.net/v3/binary/latest/17/ga/mac/aarch64/jdk/hotspot/normal/eclipse"
  else
    url="https://api.adoptium.net/v3/binary/latest/17/ga/mac/x64/jdk/hotspot/normal/eclipse"
  fi
  curl -fL --retry 3 -o "$archive" "$url"
  rm -rf "$TOOLCHAIN/jdk-extract"
  mkdir -p "$TOOLCHAIN/jdk-extract"
  tar -xzf "$archive" -C "$TOOLCHAIN/jdk-extract"
  local extracted
  extracted="$(find "$TOOLCHAIN/jdk-extract" -maxdepth 1 -mindepth 1 -type d | head -1)"
  rm -rf "$jdk_dir"
  mv "$extracted" "$jdk_dir"
  rm -rf "$TOOLCHAIN/jdk-extract" "$archive"
  if [ -x "$jdk_dir/Contents/Home/bin/java" ]; then
    export JAVA_HOME="$jdk_dir/Contents/Home"
  else
    export JAVA_HOME="$jdk_dir"
  fi
  java_ok
}

sdk_root() {
  if [ -n "${ANDROID_HOME:-}" ] && [ -d "$ANDROID_HOME" ]; then
    echo "$ANDROID_HOME"
  elif [ -n "${ANDROID_SDK_ROOT:-}" ] && [ -d "$ANDROID_SDK_ROOT" ]; then
    echo "$ANDROID_SDK_ROOT"
  elif [ -d "$HOME/Library/Android/sdk" ]; then
    echo "$HOME/Library/Android/sdk"
  else
    echo "$TOOLCHAIN/sdk"
  fi
}

ensure_cmdline_tools() {
  local sdk="$1"
  if [ -x "$sdk/cmdline-tools/latest/bin/sdkmanager" ]; then
    return
  fi

  local arch zip url tmp
  arch="$(host_arch)"
  mkdir -p "$sdk/cmdline-tools" "$TOOLCHAIN"
  zip="$TOOLCHAIN/commandlinetools.zip"
  if [ "$arch" = "arm64" ]; then
    url="https://dl.google.com/android/repository/commandlinetools-mac_arm64-15859902_latest.zip"
  else
    url="https://dl.google.com/android/repository/commandlinetools-mac_x86_64-15859902_latest.zip"
  fi
  log "Downloading Android command-line tools"
  curl -fL --retry 3 -o "$zip" "$url"
  tmp="$TOOLCHAIN/cmdline-extract"
  rm -rf "$tmp"
  mkdir -p "$tmp"
  unzip -q "$zip" -d "$tmp"
  rm -rf "$sdk/cmdline-tools/latest"
  mv "$tmp/cmdline-tools" "$sdk/cmdline-tools/latest"
  rm -rf "$tmp" "$zip"
}

sdkmanager_cmd() {
  "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$ANDROID_HOME" "$@"
}

install_sdk_package() {
  local pkg="$1"
  local required="${2:-required}"
  if sdkmanager_cmd "$pkg"; then
    return 0
  fi
  if [ "$required" = "required" ]; then
    echo "Failed to install Android SDK package: $pkg" >&2
    return 1
  fi
  echo "Optional Android SDK package was not installed: $pkg"
  return 0
}

ensure_sdk_packages() {
  log "Installing Android SDK packages"
  set +o pipefail
  yes | sdkmanager_cmd --licenses >/dev/null || true
  set -o pipefail

  install_sdk_package "platform-tools"
  install_sdk_package "platforms;android-36"
  # API 37 is published as platform 37.0.
  if ! install_sdk_package "platforms;android-37.0" optional; then
    install_sdk_package "platforms;android-37"
  fi
  if [ ! -d "$ANDROID_HOME/platforms/android-37.0" ] && [ ! -d "$ANDROID_HOME/platforms/android-37" ]; then
    echo "Android SDK platform 37 is required to compile this app." >&2
    exit 1
  fi
  install_sdk_package "build-tools;36.0.0"
  install_sdk_package "build-tools;37.0.0" optional
  install_sdk_package "cmake;3.22.1" optional
}

log "Preparing Android toolchain"
ensure_jdk
export PATH="$JAVA_HOME/bin:$PATH"
log "Using Java at $JAVA_HOME"
"$JAVA_HOME/bin/java" -version

ANDROID_HOME="$(sdk_root)"
export ANDROID_HOME
export ANDROID_SDK_ROOT="$ANDROID_HOME"
mkdir -p "$ANDROID_HOME"
ensure_cmdline_tools "$ANDROID_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"

log "Generating the Android project"
# Reuse the generated android/ project for fast rebuilds. Set CLEAN=1 after changing
# icons, app.json or native config to regenerate it from scratch.
PREBUILD_FLAGS="--platform android --no-install"
if [ "${CLEAN:-0}" = "1" ] || [ ! -d "$ROOT/android" ]; then
  PREBUILD_FLAGS="$PREBUILD_FLAGS --clean"
fi
CI=1 npx expo prebuild $PREBUILD_FLAGS

ensure_sdk_packages

printf 'sdk.dir=%s\n' "$ANDROID_HOME" > "$ROOT/android/local.properties"

log "Compiling release APK"
(
  cd "$ROOT/android"
  # arm64-v8a only: all modern phones, and ~4x less native compilation (override with ARCHS=...).
  ./gradlew :app:assembleRelease --build-cache -PreactNativeArchitectures="${ARCHS:-arm64-v8a}"
)

APK_SRC=""
for candidate in \
  "$ROOT/android/app/build/outputs/apk/release/app-release.apk" \
  "$ROOT/android/app/build/outputs/apk/release/app-release-unsigned.apk"
do
  if [ -f "$candidate" ]; then
    APK_SRC="$candidate"
    break
  fi
done

if [ -z "$APK_SRC" ]; then
  APK_SRC="$(find "$ROOT/android/app/build/outputs/apk" -name '*.apk' -type f | head -1 || true)"
fi

if [ -z "$APK_SRC" ] || [ ! -f "$APK_SRC" ]; then
  echo "APK was not produced." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
cp "$APK_SRC" "$OUT_APK"
log "APK ready: $OUT_APK"
ls -lh "$OUT_APK"
