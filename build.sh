#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIST_DIR="$ROOT_DIR/dist"
UNSIGNED_WGT="$DIST_DIR/tizen-iptv.wgt"
SIGNED_WGT="$DIST_DIR/tizen-iptv-signed.wgt"
TV_IP="${TV_IP:-10.0.0.2}"
APP_ID="PiIptvTv01.PiIPTV"
SDB_BIN="${SDB_BIN:-$(command -v tizen-sdb || echo "$HOME/.local/bin/tizen-sdb")}"
SDK_TOOL_PATH="${SDK_TOOL_PATH:-/home/owner/share/tmp/sdk_tools}"

mkdir -p "$DIST_DIR"
rm -f "$UNSIGNED_WGT"

(
    cd "$ROOT_DIR"
    zip -r "$UNSIGNED_WGT" \
        config.xml \
        index.html \
        style.css \
        app.js \
        icon.png \
        playlist.m3u
)

echo "Built unsigned widget: $UNSIGNED_WGT"

if [ "${1:-}" = "deploy" ]; then
    AUTHOR_P12="${2:?Usage: $0 deploy <author.p12> <distributor.p12> <password> [device-profile.xml]}"
    DISTRIB_P12="${3:?Usage: $0 deploy <author.p12> <distributor.p12> <password> [device-profile.xml]}"
    CERT_PASS="${4:?Usage: $0 deploy <author.p12> <distributor.p12> <password> [device-profile.xml]}"
    DEVICE_XML="${5:-}"

    cp "$UNSIGNED_WGT" "$SIGNED_WGT"
    "$SDB_BIN" connect "$TV_IP"

    if [ -n "$DEVICE_XML" ] && [ -f "$DEVICE_XML" ]; then
        "$SDB_BIN" permit-install "$TV_IP" "$DEVICE_XML" "$SDK_TOOL_PATH"
    fi

    "$SDB_BIN" resign "$SIGNED_WGT" "$AUTHOR_P12" "$DISTRIB_P12" "$CERT_PASS"
    "$SDB_BIN" install "$TV_IP" "$SIGNED_WGT" "$SDK_TOOL_PATH"
    "$SDB_BIN" launch "$TV_IP" "$APP_ID"
fi
