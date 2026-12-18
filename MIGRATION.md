# Configuration Baseline

## Current Policy

`ha-dhe-connect-card` no longer applies legacy/fallback config migrations.
Card configs are expected to use the current schema directly.
Use `ha-dhe-connect` integration version `2.1.0` or newer with Home Assistant
`2026.10.4` or newer. The integration replaced its `climate` setpoint with a
`water_heater` entity. Keep the existing `device_id`; discovery will select the
new entity after the integration upgrade. If `entities.water_heating` explicitly
points to an old `climate.*` ID, remove that override or select the new
`water_heater.*` entity in the visual editor. Other dashboard automations using
the old entity must be changed separately to `water_heater.set_temperature`,
`water_heater.turn_on` and `water_heater.turn_off`.

If more than one heater matches the selected device, open **Controls** in
the card editor and select the intended water heater. The card leaves the
temperature and power controls unavailable until the selection is unique.

## Required Anchor

Use `device_id` as the primary anchor:

```yaml
type: custom:dhe-connect-card
device_id: <home_assistant_device_id>
```

Top-level `entity` is not migrated anymore and is ignored by current versions.

## Home Assistant 2026.8 Device Split

Home Assistant 2026.8 can split a device which was previously shared by more
than one integration. The card preserves existing YAML and resolves a stale
`device_id` automatically only when exactly one DHE device is registered.
With multiple DHE devices, open the visual editor, select the DHE device again,
and save the card. This keeps discovery scoped to the intended water heater.

## Tile Size

Use `tile_size` directly:

```yaml
tile_size: auto   # auto | compact | normal | large
```

Legacy `compact` is not mapped anymore.

## Wellness Key Names

Use canonical entity keys from the current catalog/integration surface. Old
wellness key aliases are no longer remapped.

## Upgrade Checklist

1. Open the visual editor and select the target DHE device.
2. Save to persist `device_id`.
3. Replace any old `compact` usage with `tile_size`.
4. Replace outdated key names with current catalog keys.
