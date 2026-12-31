# Changelog

Starting with 3.1.0, give every release a unique codename. Keep the numeric version in `VERSION` and the name in `CODENAME`. Use `vX.Y.Z` for the Git tag and `X.Y.Z Codename` in release titles, the skill metadata and the project pages.

## 3.1.0 — Astra — 2026-12-31

- Added A (shaded) and B (two-tone) SVG families for all 33 workbench roles and 51 additional legacy roles. Existing models default to A.
- Added per-scene and per-device style and theme color controls, history, schema validation and export persistence. The legacy detailed renderer supports A/B and the six palettes.
- Reused the embedded font sheet for standalone SVG and PNG exports to keep offline workbooks compact.

## 3.0.0 — 2026-12-30

- **Phase 3.1 — Style Engine, Planes, Cross-Boundary, ISA-101 & P0 Icons (`U01–U05-lite`)**:
  - Add 7 visual style presets (`precision-disc`, `whitepaper-flat`, `high-density-card`, `risograph-duotone` light-only editorial fallback, `spatial-glass`, `dual-plane-split`, `cloud-native-quiet`) decoupled cleanly from the 6 icon palettes (`assets/style-presets.json`, `scripts/v3/presets.js`, `scripts/v3/cards.js`).
  - Add 6 semantic network planes (`scale-up`, `scale-out`, `storage`, `mgmt`, `control`, `data`) with interactive hide/dim plane chips and one-click control-plane toggle.
  - Add cross-boundary straddle/cross-zone nodes, `slash-bundle` and `differential` edge presentations, ISA-101 quiet high-performance HMI mode, optional Sparkline/Top-3 KPI slots, static export thin-line/contrast compensation (`exportSafe`), and 18 calibrated P0 AI/Optical/SASE/Cloud-Native icons (33 canonical icon types total).
- **Phase 3.2 — Smart Routing & Anti-Hairball (`U06–U09`, `#37`)**:
  - Add zero-dependency built-in orthogonal obstacle-avoidance with semicircle crossing hops (`smart`), high-fanout Bus-Style trunk routing (`bus`), strict 0°/45°/90° octilinear corridors (`octilinear`), and optional build-time `--layout elk|elk-strict` CLI hook without ever bundling `elkjs` into offline HTML.
  - Add 4-state anti-hairball decluttering (`calls`, `contains`, `managed-by`, `cyclic`), `>= 10` auto-clustering cards with proportional health rings, individual cluster expand/collapse, and all-LOD forced visibility for abnormal nodes.
- **Phase 3.3 — Lossless Multi-Projection Dedicated Views (`U10`, `#10/#17/#24/#30/#33`)**:
  - Add 5 dedicated projections driven by the exact same canonical JSON: `#10` Hop-Path Ribbon (`hop-path`), `#17` EIA-310 Rack U-Elevation (`rack`), `#24` Sankey Bandwidth Corridor (`sankey`), `#30` Radial Chord Matrix (`chord`), and `#33/U10` Single-Axis Exploded 2.5D Stack (`exploded-25d`).
  - Enforce strict no-fabrication fallbacks when telemetry, bandwidth, or physical rack U-slot fields are unmeasured or omitted.
- **Phase 3.4 — Professional Workbench Interactions & AI/MCP Contract (`U11–U15`, `#22`)**:
  - Add cross-projection Path Trace, Downstream Blast Radius, and Upstream Root-Cause slicing (`U11`) with honest `null` latency on unmeasured hops and Dynatrace anchor-never-hidden invariant.
  - Add `sequences[]` step playback with single-edge reverse response flip and `fault_cut` convergence plus semantic Dual-JSON Diff (`U12`, ignoring pure layout moves by default and distinguishing explicit `0` vs unmeasured).
  - Add `< 55%` coarse LOD semantic zoom preserving abnormal labels, C4 nested group drill-down breadcrumbs, and a `viewBox`-aware pointer-captured draggable MiniMap (`U13/#22`).
  - Add right-side 4-tab Workbench Drawer with full-projection property inspector and Binding-safe structural editing (`add/delete/update-props` sharing unified Undo/Redo history, `U14`).
  - Add 10-field URL Hash & offline HTML troubleshooting snapshot persistence and bundled Draft 2020-12 JSON Schema (`assets/topology-v3.schema.json`, `U15`) synced with `TopologyEdit.validateImport()`.
- **Compatibility & Verification**:
  - Maintain 100% backward compatibility with `schema_version: 2` (v2.0–v2.2) models, legacy Python models, 6 icon palettes, IBM Plex Sans OFL fonts, and LICENSE terms; keep every offline HTML workbook under 1 MB with 0 external runtime URLs; verified by 18 automated test suites (9 Node + `verify_generic_package.py` + 8 Chromium suites / 340 browser checks).

## 2.2.0 — 2026-12-28

- Inspect selected devices and links in a stable toolbar. Jump from a device to a connected base link by endpoint names and ID.
- Highlight the selected object without changing its stored status or line style. Keep selection guides out of static exports.
- Expand the current legend in either theme. Use the same default and custom dash patterns for links and legend keys.
- Restore the selected business flow when reopening an editable workbook. Keep the design guide available offline and capture the PNG filename with its view.
- Keep V2 model IDs, aggregate members, overlay references and the legacy Python format compatible.

## 2.1.1 — 2026-11-05

- Prohibit paid distribution of both the original and modified skill under the updated license.
- Continue to allow free sharing, commercial topology deliverables and paid hosted services; recognize previously granted rights and preserve third-party font notices.

## 2.1.0 — 2026-11-05

- Remove company-specific wording and asset names; ship a standalone, agent-independent skill folder.
- Add six light/dark icon palettes, whole-diagram selection and V2 per-device overrides.
- Persist palette edits through undo/redo, editable HTML, full JSON import/export and static SVG/PNG.
- Add portable V2 custom-model rendering and palette/package verification; refresh specimens.
- Retain circle-based snapping, continuous ring geometry, mixed compositions and legacy Python editing.
- Preserve the existing restriction on paid distribution of modified skill software and font notices.

## 2.0.0

Offline V2 composition workbook with semantic connections, mixed rings, layout editing, snapping and export.
