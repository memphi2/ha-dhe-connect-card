# Installation

This card is a Lovelace frontend module for Home Assistant. It expects the
`stiebel_dhe_connect` integration to provide the device entities.

## Prerequisites

- Home Assistant with dashboards enabled.
- Home Assistant 2026.10.4 or newer. Original frontend components from an
  older regression baseline and the pinned current package are tested in Chromium.
  See the [validation boundaries](development.md#validation-boundaries) for
  the exact packages and what is not covered by those tests.
- The DHE integration is installed and configured (`ha-dhe-connect >= 2.1.0`).
- At least one DHE device exists in the Home Assistant device registry.
- Browser cache can be cleared or refreshed after updates.

## Recommended: Marketplace Or HACS

[![Open in Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=memphi2&repository=ha-dhe-connect-card&category=plugin)

The card is included in the [default HACS catalog](https://github.com/hacs/default/blob/master/plugin).
No custom repository is required.

### Home Assistant 2026.11: Marketplace

Open the button above or **Settings > Marketplace**, search for **DHE Connect**,
and install **Stiebel Eltron DHE Connect Card** by **memphi2** from the
**Dashboard** category (`plugin` in the catalog). Reload the browser.
The Marketplace uses the existing `hacs.json` and release JavaScript asset.
It creates a module resource under
`/local/community/ha-dhe-connect-card/ha-dhe-connect-card.js` with a version
query parameter. For YAML-managed resources, add the module resource yourself.

Existing HACS resources and repositories are carried over during the upgrade.
Existing `/hacsfiles/` URLs remain supported; do not add a duplicate resource.

Reference: [Marketplace dashboard packaging](https://contributors.home-assistant.io/marketplace/guides/dashboard/).

### Earlier Home Assistant Versions

1. [Open HACS](https://my.home-assistant.io/redirect/hacs_repository/?owner=memphi2&repository=ha-dhe-connect-card&category=plugin).
2. Search its dashboard/Lovelace catalog for **DHE Connect**.
3. Install **Stiebel Eltron DHE Connect Card** by **memphi2**.
4. Reload the browser tab.
5. Add the card to a dashboard through the visual editor and select the DHE
   Home Assistant device.

Minimal YAML config:

```yaml
type: custom:dhe-connect-card
device_id: <home_assistant_device_id>
```

HACS should add the resource automatically. If it does not, add:

```yaml
url: /hacsfiles/ha-dhe-connect-card/ha-dhe-connect-card.js
type: module
```

## Manual Installation

Manual installation is useful for local testing or when HACS is not available.

Build the bundle:

```bash
npm ci
npm run build
```

Create a directory in Home Assistant:

```text
config/www/community/ha-dhe-connect-card/
```

Copy these files into that directory:

```text
dist/ha-dhe-connect-card.js
dist/ha-dhe-connect-card.js.map
```

Add this dashboard resource:

```yaml
url: /local/community/ha-dhe-connect-card/ha-dhe-connect-card.js
type: module
```

## Updating

For HACS installations:

1. Update through HACS.
2. Restart or reload the Home Assistant frontend if HACS asks for it.
3. Reload the dashboard.
4. Clear the browser cache if the old bundle is still visible.

For manual installations:

1. Run `npm ci` if dependencies changed.
2. Run `npm run build`.
3. Replace the files in `config/www/community/ha-dhe-connect-card/`.
4. Reload the dashboard.

## Cache Busting

If Home Assistant still renders an old card version:

1. Hard reload the browser tab.
2. Open Home Assistant settings and reload dashboard resources.
3. Temporarily append a query string to the resource URL:

```yaml
url: /local/community/ha-dhe-connect-card/ha-dhe-connect-card.js?v=dev
type: module
```

Remove the query string after the browser has picked up the new bundle.

## First Card

Start with the smallest possible config:

```yaml
type: custom:dhe-connect-card
device_id: <home_assistant_device_id>
```

Then open the visual editor to enable sections, display-style buttons, icon
animations or custom actions.

When using the visual editor, the DHE device selector is mandatory. YAML
dashboards should use the same Home Assistant `device_id` value.
