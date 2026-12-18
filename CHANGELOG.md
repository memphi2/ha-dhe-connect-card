# Changelog

All notable changes to this project are documented here.

This repository starts its public release line with `v0.5.0` as a fresh initial
release. Earlier local and prerelease iteration history is intentionally not
listed in this public changelog.

## 0.8.0 - 2026-12-18

- Require `ha-dhe-connect` 2.1.0 and Home Assistant 2026.10.4 or newer for the
  integration's new `water_heater` entity. Discovery, device selection,
  temperature controls, state colors, audits and test fixtures use the new
  domain and `electric`/`off` operation states.
- Include the new electricity price, water price and CO2 emission factor
  number entities in the savings section and visual editor.
- Require an explicit selection when multiple heaters share a device.
  Keep uniquely identified controls available after a heater rename.
- Show the enabled operating mode separately from measured power consumption.
- Update Vite to 8.4.4 and semver to 7.8.6 in the development toolchain.
- Document how to replace an explicit old `climate.*` override; existing
  `device_id` configuration remains unchanged.

## 0.7.5 - 2026-12-10

### Security Maintenance

- Update development dependencies Minimatch to 11.0.10, Cross-spawn to 7.1.2
  and ws to 8.23.2 to address dependency audit findings. The shipped card has
  no new runtime dependencies or configuration changes.

### Installation Guidance

- Document installation from the default HACS catalog; no custom repository
  is required.
- Add the Home Assistant Marketplace badge and direct installation button to
  the README and installation guide.

## 0.7.4 - 2026-11-05

### Home Assistant 2026.11 Preparation

- Use Stiebel Eltron DHE Connect Card as the Marketplace and card-picker name.
- Replace the removed `ha-formfield` wrapper with visible external switch
  labels compatible with both the minimum and current HA components.
- Document Marketplace installation, HACS migration and module resource URLs.
- Move CI and release validation to Node.js 26 following its LTS promotion.
- Keep the existing Home Assistant minimum and release asset names.
- Update Vitest and Undici security patches; temporarily override Minimatch
  to v11 because upstream lint tooling still requests the vulnerable v10.

### Stabilization

- Integrate pending npm and CodeQL updates, preserve consistent workflow SHA
  pins, and limit Dependabot PRs to grouped security fixes. Routine dependency
  refreshes remain reviewed maintenance; audits still cover all dependencies.
- Set absolute climate slider values correctly when HA omits the target
  temperature. Share climate defaults and bounds between controls and actions,
  and keep rounded setpoints within device limits.
- Cancel pending tap/hold gestures when the card configuration changes.
- Preserve an explicitly empty section selection instead of restoring defaults.
- Normalize discovery candidates once, avoiding repeated matching work on
  large dashboards without registry metadata.
- Validate dynamic translation keys and simplify switch-label helpers.
- Include the loaded card version in anonymized support exports, retaining
  the existing v1 schema and privacy behavior.
- Reject empty, duplicate, stale and malformed release archive assets.
- Preserve newer service-call locks when older calls finish after reconnecting
  the card, including failed requests.
- Refresh overview values and names when HA formatting settings change.
- Replace stable support hashes with fresh, export-local opaque identifiers.
- Scan the support registry once per model, share linear discovery state
  projections across cards and skip disabled overview model generation.
- Make editor help visible with mouse, keyboard and touch, including Escape
  dismissal and viewport-aware positioning.
- Test real HA switches, text fields and entity/device pickers against two
  checksum-pinned frontend packages in CI and before release.
- Audit all locked dependencies on PRs, weekly and before releases.
- Clarify test coverage, privacy behavior and development profiling in the docs.

## 0.7.3 - 2026-10-14

### Security Maintenance

- Updated the development and CI toolchain to current Vite, Vitest, ESLint,
  JSDOM, Puppeteer and TypeScript-ESLint releases.
- Added the supported `esbuild` peer explicitly so the full dependency audit is
  free of known vulnerabilities.

### October 2026 Compatibility

- Validated the card against the Home Assistant 2026.10 frontend contract while
  retaining the established Home Assistant 2026.4 HACS minimum.
- Kept CI and release validation on the current Node.js 24 LTS baseline; local development remains
  supported on Node.js 22.13 LTS or Node.js 24 and newer.

## 0.7.2 - 2026-08-22

### Release Hardening

- Validates the generated HACS release archive before publication: only the
  JavaScript bundle and its source map are permitted, with safe paths and the
  same privacy/legal scan applied to their contents.
- Adds the archive validation as a mandatory release-workflow gate and test
  coverage for unsafe, missing and unexpected archive members.

### Home Assistant Compatibility

- Moves editor text controls from the deprecated `ha-textfield` element to
  `ha-input` and removes the associated obsolete MDC error token.
- Declares Home Assistant `2026.4.0` as the HACS minimum and documents the
  Node.js 24 CI baseline consistently.

### Regression Coverage

- Extends Chromium render smoke with editor control, accessible help and
  `config-changed` assertions alongside existing card layout checks.
- Documents development-only timing diagnostics for discovery, overview and
  support-model work without adding production logging overhead.

## 0.7.1 - 2026-08-22

### Home Assistant 2026.8 Compatibility

- Added an unambiguous recovery path for a saved `device_id` whose original
  device was split by Home Assistant 2026.8.
- Kept multi-device installations strict: the card never guesses between
  multiple DHE devices and instead requires selecting the intended device in
  the visual editor.
- Updated diagnostics to audit the resolved DHE device after a valid split.

### Tooling

- Moved CI and release validation to Node.js 24 LTS.
- Added regression coverage for resolved and ambiguous device-split scenarios.

## 0.7.0 - 2026-05-25

### Baseline Hardening

- Removed remaining legacy/fallback migration paths from runtime config
  normalization and the visual editor.
- Removed legacy wellness key remapping aliases and the legacy `compact` to
  `tile_size` fallback path.
- Removed the legacy editor migration module and its now-obsolete test suite.

### Editor And API Surface Cleanup

- Simplified editor config emission flow and reduced duplicate update churn.
- Tightened override/editor helper paths and reduced unused/dead style surface.
- Reduced overview engine API exposure by keeping internal grouping/condition
  helpers private and validating behavior through public tile APIs.
- Restored deterministic ordering in discovery cache signatures and added a
  regression test to prevent order-dependent cache misses on rebuilt HA state
  objects.

### Compatibility

- Current card baseline requires `ha-dhe-connect >= 1.8.4` to ensure the
  post-legacy entity surface is present.

### Validation

- Release preparation validated with lint, typecheck, unit tests, docs checks
  and render smoke.

## 0.6.3 - 2026-05-24

### Editor Ordering Stabilization

- Restored a dedicated `Sections` editor block with explicit section enable/disable
  controls and drag ordering.
- Reordered the visual editor structure to keep action configuration first,
  followed by sections, overview tiles, and then per-section entity editors.
- Synced per-section editor ordering with the selected section order to remove
  UI ordering drift.

### UX And Regression Hardening

- Fixed section drag/toggle regressions introduced during the previous editor
  flattening pass.
- Added/updated editor tests to assert top-level editor ordering and section
  ordering behavior after drag operations.

### Validation

- Validation remains green for this release candidate:
  `npm run lint`, `npm run typecheck`, and targeted editor suites
  `npm run test -- test/editor.test.ts test/editor-ordering.test.ts`.

## 0.6.2 - 2026-05-23

### CI Deprecation Hardening

- Upgraded the `jsdom` toolchain dependency to `^29.1.1` to remove the
  transitive deprecated `whatwg-encoding` path observed during dependency
  installation.
- Added `scripts/deprecated-dependency-check.mjs` and wired
  `npm run deprecation-check` into `npm run check`.
- Added `scripts/npm_ci_with_deprecation_guard.mjs` so CI and Release workflows
  fail immediately when `npm ci` emits deprecation warnings.

### Docs And Release UX

- Refined README quick-start guidance for visual-editor-first setup.
- Updated release documentation linkage for `v0.6.2`.

### Validation

- Full validation remains green after hardening and docs updates:
  `npm run check`, `npm run docs-check`, `npm run render-smoke`,
  `npm run ha:storage-smoke -- test/fixtures/ha-config`,
  `npm audit --omit=dev` and strict TypeScript no-unused checks.

## 0.6.1 - 2026-05-21

### Entity Sync

- Synced card entity coverage with `ha-dhe-connect` `v1.8.0` and added the new
  diagnostics sensor key `wellness_runtime_normalized`.
- Updated integration key fixtures, entity-label translations (`en`/`de`) and
  configuration reference docs for the new sensor.

### UI Semantics

- Refined icon semantics for wellness-related keys: only wellness program
  switches use wellness visual mapping; the new runtime diagnostics sensor keeps
  timer/runtime visuals.

### Validation

- Full validation and render/docs checks remain green after the entity sync.

## 0.6.0 - 2026-05-21

### Stabilization

- Diagnostics rendering now keeps selected diagnostics visible when entities are
  integration-disabled in Home Assistant registry metadata.
- Visual editor entity overrides now keep a working picker even when
  `ha-selector` is unavailable in the current frontend runtime by falling back
  to `ha-entity-picker`.
- Discovery caching now uses a fast-path for unchanged Home Assistant object
  references and lighter signature handling to reduce repeated discovery churn
  on larger dashboards.
- Smoke and live-audit scripts now treat Home Assistant
  `unsupported_grant_type` revoke responses as a known variant and continue with
  explicit localhost token cleanup, reducing noisy false-warning output.

### Validation

- Full project validation stays green (`npm run check`, `npm run docs-check`,
  `npm run render-smoke`) including compatibility, legal/license checks, render
  smoke and Home Assistant fixture/live audit helpers.

## 0.5.1 - 2026-05-21

### Stabilization

- Release hardening: stricter compatibility checks now validate source-map
  linkage, source-map JSON integrity and changelog/README release consistency.
- Docs hardening: `npm run docs-check` now includes release-readiness coverage
  for semver alignment, notes/changelog linkage and screenshot-reference checks.
- Accessibility polish for the visual editor: helper tooltips are now semantic
  keyboard-focusable buttons and foldout summaries have explicit focus-visible
  rings.
- Accessibility polish for support mode and radio favorites: support lists now
  expose explicit ARIA labels; radio favorites expose list semantics and
  `aria-pressed` state.
- Performance stabilization for large dashboards: overview signature handling
  avoids large array serialization churn, support-model cache signatures are
  lighter, and section-visibility filtering is memoized per render signature.
- Regression coverage expanded for editor tooltip behavior, support-list ARIA
  labels, radio favorite accessibility state and section re-render behavior
  during Home Assistant availability changes.

## 0.5.0 - 2026-05-20

### Initial Release

- Initial public release of the DHE Connect Card as a Home Assistant Lovelace
  dashboard card for the `stiebel_dhe_connect` integration.
- Visual editor first setup with mandatory Home Assistant device selection,
  Home Assistant style form fields, collapsible advanced groups and GUI support
  for sections, overview tiles, actions, hidden entity keys and entity
  overrides.
- Automatic same-device entity discovery from Home Assistant state and registry
  metadata, with disabled and hidden registry entities excluded by default.
- Mushroom-style `tap_action`, `hold_action` and `double_tap_action` handling
  for header, overview tiles, entity rows and display-style buttons.
- Responsive dashboard layout with compact default behavior, wide-column section
  reflow, configurable overview columns and dynamic tile sizing.
- State-aware overview engine with conditional tile colors, trend indicators,
  delta values, inline sparklines and compact sensor chips when Home Assistant
  attributes provide that data.
- Stateful icon colors and optional meaningful animations for flow, heating,
  bath fill, timers, wellness programs, radio, safety, alarms and normal device
  states.
- Optional display-style button layout for Eco mode, wellness programs, bath
  fill, timers and temperature memories.
- Weather, radio, diagnostics, support-mode and service-call helper sections
  with guarded Home Assistant service calls and visible error feedback.
- German and English structured translations with CI validation and
  Crowdin/Weblate-ready extraction workflow.
- HACS custom repository metadata, committed production bundle, source map and
  GitHub release workflow for tag-based asset publication.

### Hardening

- Runtime config normalization, legacy pre-`0.5.0` config migration and
  defensive Home Assistant state handling.
- Memoized discovery, keyed section rendering and throttled animation behavior
  for larger dashboards.
- Legal hygiene validation that blocks committed secrets, private HA hosts,
  undocumented media assets, proprietary DHE web assets and copied
  web-interface markers.
- Third-party notice tracking for bundled Lit runtime code.

### Validation

- CI runs structured translation validation, TypeScript type checking, ESLint,
  Vitest unit/render tests, Vite production build, HACS compatibility checks,
  license checks, legal checks, Home Assistant storage fixture smoke and
  Chromium render smoke.
- Local release validation also supports live Home Assistant smoke and entity
  audit scripts through environment-only credentials.
