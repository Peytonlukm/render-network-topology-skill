# Render Network Topology

[简体中文](README.md) | **English** | [Français](README.fr.md) | [Español](README.es.md)

A portable network topology skill for users and AI agents. It creates self-contained offline HTML with vector icons, light and dark themes, layout editing, and SVG, PNG and JSON export. The resulting HTML requires no network connection or package installation.

**[3.1.0 Astra](https://github.com/Peytonlukm/render-network-topology-skill/releases/tag/v3.1.0)** · [Download skill](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/render-network-topology-v3.1.0.zip) · [Offline workbench](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/Topo-Workbench-v3.1.0.html) · [Icon studio](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/Topo-Icons-v3.1.0.html) · [Release notes](CHANGELOG.md)

Switch all 33 workbench roles between shaded (A) and two-tone (B) icons. Set the main and accent colors for the whole diagram or select a device in edit mode. The Python renderer adds 51 roles, for a total of 168 SVGs across the two styles.

![Ring network with external sites](examples/v2-mixed-ring-light.png)

*Example diagram; its labels are in Chinese.*

## Quick start

Download and extract the complete skill folder, then use `SKILL.md` with an agent that supports skills. The tools can also run independently in a terminal, without a particular host or local directory. Building V2 requires Node.js; rendering legacy models requires Python 3.10 or later. Run the commands from the skill folder.

```sh
node tools/build_topology_v2_design.js --output outputs/samples
node tools/build_topology_v2_design.js --model examples/v3-phase34-workbench.json --preset high-density-card --layout smart --output outputs/my-topology
```

Open `index.html` in the output folder. It contains all required resources and can be copied to another computer for offline use. Optionally, place the skill folder in your agent's own skills directory. Codex interface information is in `agents/openai.yaml`; other agents can read `SKILL.md` directly.

## Capabilities

- Eight composition families plus mixed layouts and nested C4 hierarchy domains (`groups[].parent`).
- 7 visual style presets, 6 light/dark icon palettes, and 33 canonical vector icons (including 18 calibrated P0 AI/Optical/SASE/Cloud-Native symbols), plus 6 semantic network planes, cross-boundary nodes, ISA-101 quiet mode, and `exportSafe` static export contrast compensation.
- 4 zero-dependency offline routing modes (`curated`, `smart` obstacle-avoidance with crossing hops, `bus` trunk aggregation, `octilinear` 0°/45°/90° corridors), optional build-time `--layout elk|elk-strict` hook (never bundling `elkjs` into HTML), 4-state anti-hairball decluttering, and `>= 10` health-ring auto-clustering.
- 5 lossless same-JSON projections (`hop-path`, EIA-310 `rack`, `sankey`, radial `chord`, and `exploded-25d` Z-stack) with strict no-fabrication fallbacks whenever telemetry, bandwidth, or physical rack metadata is omitted.
- Offline troubleshooting workbench drawer: cross-projection path/blast/upstream slicing, single-edge forward/reverse Flows step playback, semantic Dual-JSON Diff, `< 55%` coarse LOD preserving abnormal labels, C4 drill-down breadcrumbs, draggable `viewBox`-aware MiniMap, full-projection Binding-safe structural editing with unified Undo/Redo, URL snapshot persistence, and Draft 2020-12 JSON Schema (`assets/topology-v3.schema.json`).

Diagrams are static by default. Unmeasured telemetry or rack metadata is never fabricated; demo specimens with synthetic metrics explicitly set `synthetic: true` and disclose it. Every generated offline HTML workbook stays under 1 MB with zero external runtime requests.

## Models, standards and verification

[V2 format and editing](references/topology-v2-design.md) · [Icons and palettes](references/icon-catalog.md) · [Design standard](references/topology-design-standard.md) · [Skill entry point](SKILL.md)

```sh
node tools/verify_topology_v2_ring.js
node tools/verify_topology_v2_editor.js
node tools/verify_topology_v2_snapping.js
node tools/verify_topology_v2_palettes.js
node tools/verify_topology_v2_standard.js
node tools/verify_topology_v3_phase31.js
node tools/verify_topology_v3_phase32.js
node tools/verify_topology_v3_phase33.js
node tools/verify_topology_v3_phase34.js
python tools/verify_generic_package.py
```

Build the sample workbook first using the default path (`node tools/build_topology_v2_design.js`), then run the checks. Browser verification scripts additionally require an installed `agent-browser` and an available Chromium browser; neither is required to generate or use the HTML.

The legacy Python model also supports global palettes, layout editing and export:

```sh
python scripts/render_topology.py examples/network-topology.json --output outputs/legacy.html
```

## License

The [skill license](LICENSE) allows use, modification and free sharing of the original and modified versions, as well as commercial topology deliverables and paid hosted services. Paid distribution or resale of the original or modified skill requires written authorization. Valid rights granted under an earlier license are not automatically revoked by an update. See the full license for details. IBM Plex Sans is separately licensed under [SIL OFL 1.1](assets/fonts/IBMPlexSans-LICENSE.txt).
