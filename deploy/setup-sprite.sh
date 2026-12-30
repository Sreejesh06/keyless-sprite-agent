#!/usr/bin/env bash
set -euo pipefail

SPRITE_NAME="${1:-keyless-cos}"

echo "==> 1. Creating persistent Fly.io Sprite: ${SPRITE_NAME}"
fly sprites create --skip-console "${SPRITE_NAME}" || true

echo "==> 2. Syncing Keyless source onto the Sprite's persistent POSIX disk"
fly sprites exec -s "${SPRITE_NAME}" -- mkdir -p /opt/keyless /var/lib/keyless
tar -czf - package.json src deploy | fly sprites exec -s "${SPRITE_NAME}" -- tar -xzf - -C /opt/keyless

echo "==> 3. Installing systemd service so Keyless auto-wakes on HTTP requests"
fly sprites exec -s "${SPRITE_NAME}" -- bash -lc '
  cp /opt/keyless/deploy/keyless.service /etc/systemd/system/keyless.service
  systemctl daemon-reload
  systemctl enable --now keyless.service
'

echo "==> 4. Verifying Sprites 2 Connector Gateway visibility inside the Sprite"
fly sprites connectors list -s "${SPRITE_NAME}" || true

echo "==> Done! Expose port 8080 via Fly.io Sprites service URL and open your Keyless console."
