---
name: render-network-topology
description: Create or revise offline network topology diagrams and interactive engineering workbooks with 33 device roles in two recolorable SVG families (6 palettes), 7 visual style presets, multi-plane filtering, built-in smart orthogonal/bus/octilinear routing, anti-hairball clustering, 5 lossless projections (hop-path, rack U-elevation, Sankey, chord, 2.5D exploded), and a browser troubleshooting workbench (path/blast slice, step flows, JSON diff, C4 zoom/MiniMap, structural inspector, URL snapshot, Draft 2020-12 JSON Schema, and SVG/PNG/JSON/HTML export). Use for network, AI cluster, optical, SASE/zero-trust, cloud-native, ring, data-center, rack, or path-analysis diagrams.
metadata:
  version: "3.1.0"
  codename: "Astra"
---

# Render Network Topology (3.1.0 Astra)

Create an accurate, zero-dependency offline network topology workbook as a single self-contained HTML file (under 1 MB, zero external CDN or runtime network requests). Use the bundled assets and [design standard](references/topology-design-standard.md); user requirements take precedence over visual defaults. The skill is independent of any company, vendor, agent, or workspace.

## Version & Compatibility Model

- **Skill / Product Version**: `3.1.0` (`VERSION`), codename `Astra` (`CODENAME`).
- **Canonical JSON Model Version**: `schema_version: 2` — a strict backward-compatible superset so all existing v2.0–v2.2 JSON models load and render cleanly without migration, while unlocking v3 presets, planes, routing, clustering, projections, and step flows.
- **Validation Boundary**: `assets/topology-v3.schema.json` (Draft 2020-12) defines the structural AI/MCP contract (`checkContract`), while `TopologyEdit.validateImport()` enforces runtime cross-object invariants (unique IDs, endpoint/group/rack references, C4 parent acyclicity, rack U-slot occupancy, ring rules, sequence edge existence, and resource caps).
- **Fact-Honesty Invariant**: Never fabricate unmeasured latency, packet loss, bandwidth, utilization, rack U-slots, cable schedules, or telemetry sparklines. When optional fields are absent, dedicated projections and analysis panels degrade honestly (`measuredLatencyMs: null`, unracked staging tray, equal-width dashed Sankey ribbons). Demo specimens that include synthetic telemetry must explicitly flag `synthetic: true` and disclose it in UI/footers.

## Workflow

1. Read the supplied description, sketch, model, or existing diagram. Record known objects, actual connections, containment (including nested C4 `groups[].parent`), semantic planes, status, optional measured telemetry/rack metadata, audience, and output destination. Use the [brief](references/topology-brief.md) for complex work. Ask only for missing information that changes the topology; distinguish assumptions from facts.
2. Choose a composition (`layered`, `hub-spoke`, `dual-center`, `ring`, `grid`, `nested`, `swimlane`, `capabilities`, or mixed) and optional v3 capabilities from [V2/V3 format and editing](references/topology-v2-design.md). Start from `examples/v2-minimal.json` or one of the v3 showcase specimens (`examples/v3-phase31-showcase.json` through `examples/v3-phase34-workbench.json`). Preserve stable IDs and member mappings across views and projections.
3. Choose a **style preset** (`style_preset`, 7 built-in presets in `assets/style-presets.json`):
   - `precision-disc` (default v2.2 circular disc), `whitepaper-flat`, `high-density-card`, `risograph-duotone` (light-only editorial print, graceful fallback from dark), `spatial-glass` (solid translucent `exportSafe` fallback), `dual-plane-split` (control/data plane separation), and `cloud-native-quiet` (New Relic 4-state de-cluttering + auto-clustering).
4. Choose **semantic planes & cross-boundary cues**:
   - Tag nodes/edges/groups with optional `plane` (`scale-up`, `scale-out`, `storage`, `mgmt`, `control`, `data`) to unlock interactive plane hide/dim chips.
   - Use `boundary_mode` (`straddle` / `cross-zone`) + `span_groups[]`, `presentation: "slash-bundle"` (`bundle_count`, `members[]`) or `differential`, and optional `isa101_mode: true` (quiet grayscale normal state, popping only warning/alert/failure nodes).
5. Select **routing & anti-hairball mode** (`routing_mode`):
   - `curated` (default manual coordinates/routes), `smart` (built-in zero-dependency orthogonal obstacle-avoidance + semicircle crossing hops), `bus` (bus-trunk aggregation when node degree exceeds threshold), or `octilinear` (0°/45°/90° corridor lock).
   - Optional build-time `--layout elk` (uses installed `elkjs` if available, else falls back cleanly to built-in `smart` router) or `--layout elk-strict` (fails if `elkjs` is absent). `elkjs` is never bundled into offline HTML.
   - Optional `auto_cluster: true` folds `>= 10` homogeneous normal/sibling nodes into a cluster card with a proportional health ring while keeping abnormal `[data-force-label="true"]` labels visible across all LODs.
6. Select a **lossless projection** (`projection_mode`, all driven by the exact same canonical JSON):
   - `topology` (default 2D canvas), `hop-path` (hop-by-hop ribbon with optional measured latency/loss pills), `rack` (EIA-310 bottom-up U-elevation + honest unracked fallback), `sankey` (bandwidth-weighted traffic corridor), `chord` (radial domain dependency matrix), or `exploded-25d` (single-axis Z-stack with interactive focus layer).
7. Select an **icon role & palette**:
   - All 33 canonical roles have two styles. Set `icon_style` to `"A"` (default, shaded equipment) or `"B"` (two-tone outlines) on the scene or an individual node. Use B for dense diagrams when requested. See [icon catalog](references/icon-catalog.md).
   - For custom colors set `icon_ink_light`, `icon_accent_light`, `icon_ink_dark` and/or `icon_accent_dark` to six-digit hex colors on scenes or nodes. Verify small sizes and both themes. The toolbar and selected-node controls edit these settings and support undo.
   - 6 icon palettes in `assets/icon-palettes.json`: `ocean` (default), `forest`, `violet`, `copper`, `graphite`, `categories`, supporting diagram-wide defaults and per-device overrides without altering connection/status semantics.
8. Build, inspect, and verify. Use the [taste audit](references/topology-taste-audit.md) and [connector guidance](references/diagram-design-alignment.md). Inspect light/dark SVG/PNG (static exports automatically apply `exportSafe` thin-line/contrast compensation and strip all editor/workbench overlays), reopen saved HTML/JSON, and verify actual export bytes before claiming persistence.

## Portable commands

Run from this skill folder; Node uses only built-in modules. No package installation, network, font service, or external skill is required.

```sh
# Build the full specimen workbook (10 V2 scenes with full V3 workbench) and standalone SVGs.
node tools/build_topology_v2_design.js --output outputs/topology-samples

# Render a custom V2/V3 JSON model with optional preset, projection, or build-time layout.
node tools/build_topology_v2_design.js \
  --model examples/v3-phase34-workbench.json \
  --preset high-density-card \
  --projection topology \
  --layout smart \
  --output outputs/my-topology
```

Deliver `index.html` from the chosen output folder. Keep the full JSON when an editable source is requested. HTML embeds all icons, IBM Plex Sans WOFF2 fonts, Schema contract, and data; standalone SVG/PNG show a clean static view.

## Browser Layout Editing & Professional Workbench

- **Layout Editing (`编辑`)**: Start in view mode; click **编辑** on the 2D canvas to move devices, labels, nested regions, annotations, junctions, ring centers/sizes, circumference anchors, orthogonal corridors, and cubic controls with light snapping (`5px` acquire / `8px` release; `Alt` bypass, `Shift` 1px step), `钉住坐标` (`pinned`), `智能重排走线`, and `检查布局`. Projections keep coordinates read-only while still allowing palette, preset, projection, and semantic property edits.
- **Professional Workbench Drawer (`工作台`)**:
  - **路径影响 (U11)**: Upstream root-cause slice, downstream blast radius, and shortest-path/ECMP tracing across 2D and all 5 projections (dims non-slice nodes/edges/labels to 15%, preserves locked anchor across hidden planes/clusters/projections, marks cyclic back-edges, never fabricates latency across unmeasured hops).
  - **时序 Diff (U12)**: Step-by-step `sequences[]` playback with single-edge reverse response flip and `fault_cut` convergence (respecting `prefers-reduced-motion`), plus semantic Dual-JSON Diff (`ignoreLayout: true` by default, distinguishing explicit `0` vs unmeasured `undefined`, with click-to-focus).
  - **属性结构 (U14)**: Right-side inspector and Binding-safe structural editing (`add-node`, `delete-node` with cascade edge & `sequences[]` cleanup, `add-edge`, `delete-edge`, `update-props`) sharing the unified per-scene Undo/Redo history stack across all 6 projections.
  - **快照契约 (U15)**: Full URL Hash state snapshot, live model validation, and one-click Draft 2020-12 JSON Schema export.
- **Multi-Level LOD, C4 Breadcrumbs & MiniMap (U13 / #22)**:
  - Zooming below 55% (`缩小`) switches to `data-lod="coarse"` hiding non-critical clutter while strictly preserving abnormal `[data-force-label="true"]` names at 100% opacity and WCAG AA+ contrast.
  - Nested `groups[].parent` activates the top C4 drill-down breadcrumb bar.
  - `小地图` opens a floating, `viewBox`-aware interactive MiniMap supporting click-to-recenter and continuous pointer-captured viewport drag.
- **Persistence Boundaries**:
  - **URL Hash**: Ephemeral troubleshooting view state (`scene`, `view`, `theme`, `flow`, `compare`, `preset`, `projection`, `focusLayer`, `isa101`, `routing`, `cluster`, `planeMode`, `hidePlanes`, `expandClusters`, `slice`, `anchor`, `target`, `seq`, `step`, `scope`, `zoom`, `minimap`, `drawer`), omitting defaults.
  - **保存模型 (JSON)**: Full canonical `schema_version: 2` scene data (all views, edits, bindings, sequences, racks) without transient UI drawer state.
  - **保存 HTML**: Entire offline editable workbook (`scenes`, `assets`, and `viewState`) with live canvas/editor/workbench DOM stripped clean; reopens directly into the saved state in view mode.

## Legacy model

For existing Python-model JSON, read [legacy format](references/topology-model.md):

```sh
python scripts/render_topology.py examples/network-topology.json --output outputs/legacy.html
```

Python 3.10+ and its standard library suffice. `canvas.icon_set` is `detailed` (default) or `neutral`; `canvas.icon_palette` uses the same six palette IDs. Detailed mode supports A/B on the canvas and per node, 84 device roles, and global palette selection, but the Python model does not provide the V2/V3 composition, routing, projection, or workbench engine. Do not interchange the two schemas silently.

## Resources and distribution

- `assets/`: `topology-icons.svg` (33 roles in two styles), `legacy-icons.svg` (51 more Python roles), `device-icons.svg` (neutral outlines), `icon-system.json`, `icon-palettes.json` (6 palettes), `style-presets.json` (7 presets), `topology-v3.schema.json` (Draft 2020-12 contract), `tag-metrics.json`, `v2/` (CSS & browser controllers), and unmodified IBM Plex Sans WOFF2 + SIL OFL 1.1 notice in `assets/fonts/`.
- `scripts/v2/` & `scripts/v3/`: zero-dependency UMD rendering, cards, routing, optional build-time `elk-hook`, clustering, multi-projection views, graph analysis, editor model, and snapping logic.
- `tools/`: portable workbook builder (`build_topology_v2_design.js`) and 18-suite verification suite (9 Node + `verify_generic_package.py` + 8 Chromium browser tests).
- Skill distribution follows [LICENSE](LICENSE), including the prohibition on paid distribution of original or modified skill software. Preserve third-party notices. The license permits commercial topology deliverables; do not add visible attribution to a user's drawing unless required by its other assets.
