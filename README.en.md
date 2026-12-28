# Render Network Topology

[简体中文](README.md) | **English** | [Français](README.fr.md) | [Español](README.es.md)

A portable network topology skill for users and AI agents. It creates self-contained offline HTML with vector icons, light and dark themes, layout editing, and SVG, PNG and JSON export. The resulting HTML requires no network connection or package installation.

![Ring network with external sites](examples/v2-mixed-ring-light.png)

*Example diagram; its labels are in Chinese.*

## Quick start

Download and extract the complete skill folder, then use `SKILL.md` with an agent that supports skills. The tools can also run independently in a terminal, without a particular host or local directory. Building V2 requires Node.js; rendering legacy models requires Python 3.10 or later. Run the commands from the skill folder.

```sh
node tools/build_topology_v2_design.js --output outputs/samples
node tools/build_topology_v2_design.js --model examples/v2-minimal.json --output outputs/my-topology
```

Open `index.html` in the output folder. It contains all required resources and can be copied to another computer for offline use. Optionally, place the skill folder in your agent's own skills directory. Codex interface information is in `agents/openai.yaml`; other agents can read `SKILL.md` directly.

## Capabilities

- Eight composition types: layered, hub-and-spoke, dual-center, ring, grid, nested regions, swimlanes, and unconnected capability maps. Rings, sites, regions and devices can be combined.
- Connections can express physical, logical and management relationships, as well as primary/standby roles and failure states. Styles include rounded orthogonal lines, straight lines, curves, pipes, multicolor service paths and illustrative packets.
- Six icon palettes: ocean blue, teal, violet, warm copper, graphite and categorical multicolor. Choose a diagram-wide default, then give selected devices their own palette or restore inheritance. Each palette supports both themes.
- Edit positions, labels, regions, rings, junctions and line control points offline. Use light snapping, locking, undo and redo; save editable HTML and complete models, and import models with validation.
- Device alignment follows the icon disc independently of label length. Ring segments share one elliptical skeleton; external branches have separate junctions.

Diagrams are static by default. Service animation is illustrative: colors, widths and packet counts do not represent measurements. The editor adjusts layout and palettes; add or remove actual devices and links by editing the JSON model. Sample coordinates are curated; no general automatic layout is claimed.

## Models, standards and verification

[V2 format and editing](references/topology-v2-design.md) · [Icons and palettes](references/icon-catalog.md) · [Design standard](references/topology-design-standard.md) · [Skill entry point](SKILL.md)

```sh
node tools/verify_topology_v2_ring.js
node tools/verify_topology_v2_editor.js
node tools/verify_topology_v2_snapping.js
node tools/verify_topology_v2_palettes.js
node tools/verify_topology_v2_standard.js
python tools/verify_generic_package.py
```

Build the sample workbook first using the default path (`node tools/build_topology_v2_design.js`), then run the checks. Browser verification scripts additionally require an installed `agent-browser` and an available Chromium browser; neither is required to generate or use the HTML.

The legacy Python model also supports global palettes, layout editing and export:

```sh
python scripts/render_topology.py examples/network-topology.json --output outputs/legacy.html
```

## License

The [skill license](LICENSE) allows use, modification and free sharing of the original and modified versions, as well as commercial topology deliverables and paid hosted services. Paid distribution or resale of the original or modified skill requires written authorization. Valid rights granted under an earlier license are not automatically revoked by an update. See the full license for details. IBM Plex Sans is separately licensed under [SIL OFL 1.1](assets/fonts/IBMPlexSans-LICENSE.txt).

Version 2.2.0 adds navigation from devices to connected links, an expandable legend and saved flow filters in editable HTML. See the [changelog](CHANGELOG.md).
