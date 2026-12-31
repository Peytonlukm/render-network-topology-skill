# Topology Model · Legacy Compatibility

This file describes the existing Python model and its actual compatibility behavior. New design decisions use [the bundled design standard](topology-design-standard.md); V2 output uses [the separate V2 model](topology-v2-design.md). Legacy defaults such as left-to-right layout, internal neutral labels, inferred standby dashes, or straight-to-orthogonal fallback are not v1.0 design requirements.

## Icon family extension

The detailed family uses a 2.4px normal circular border and external device names. Untagged icons keep centered visible ink at diameter / phi (about 61.8%). Deployment pills sit inside the lower half; tagged glyphs move to y=-14 with maximum 41.5px standard / 26px compact visible ink. Symbols retain their 64×64 space; `data-ink-bounds` includes outer strokes.

`canvas.icon_set` accepts `"detailed"` (default) or `"neutral"`. The detailed family uses shared 64×64 geometry, theme-aware palette variables, category accents and outer status markers. All 84 detailed roles support styles A (shaded) and B (two-tone). Set canvas.icon_style to A or B. An optional node.icon_style overrides the canvas. Theme, family and palette are retained in saved HTML/JSON.

Use JSON with `title`, `canvas`, `groups`, `nodes`, and `edges`. The renderer accepts unknown optional fields and keeps them in the embedded model.

### Deployment tags

Optional `nodes[].deployment` accepts `ha`, `stack`, `cluster`, or `mlag` (case-insensitive input). These draw HA, Stack, Cluster, and MLAG pills inside the lower half, independently of `status`. Pill height is 28px standard / 26px compact, compared with 20px/17px status marks. The pill bottom is inset 5px from the circle's lowest point. Symbol and IBM Plex Sans text are centered as a single group using visible ink metrics; pill widths fit that group with equal padding. Setting no deployment field draws no pill.

`nodes[].deployment_position` accepts `bottom`; older `top`, `top-left`, and `top-right` values normalize to `bottom` for compatibility with older models. This field never creates peers, heartbeat links, or physical connectivity. Deployment fields and embedded open fonts are preserved by HTML/JSON workflows and SVG/PNG export. The detailed family draws these on the 12 supported symbols. The original WOFF2 files and their OFL 1.1 license are in `assets/fonts`; no system font installation is required.

```json
{"id":"fw-pair","label":"Boundary FW","type":"firewall","deployment":"ha","status":"warning"}
```

## Core Fields

| Field | Required | Purpose |
| --- | --- | --- |
| `title` | no | Diagram title and export filename base. |
| `canvas.width`, `canvas.height` | no | Logical drawing area; default is 1440 x 900. |
| `canvas.theme` | no | Initial `light` or `dark` theme. The HTML toolbar can switch it. |
| `canvas.layout` | no | `enterprise` is the default: arrange ordered zones left to right with generous spacing. Use `manual` only to preserve explicit node positions. |
| `canvas.direction`, `canvas.grid` | no | Enterprise direction is `lr`; grid defaults to 24. |
| `canvas.edge_style` | no | Optional global `straight`, `orthogonal`, `curved`, or `wireless` override for all links. |
| `canvas.visual_profile` | no | Optional confirmed visual direction such as `enterprise-orderly`; preserved in the embedded model for future redraws. |
| `canvas.routing` | no | Optional `lane-aware` (default) or `legacy`. Lane-aware routing reserves separate axis-aligned channels for primary, redundant, heartbeat, and management links; `legacy` keeps the earlier midpoint routing for compatibility experiments. |
| `canvas.detail`, `canvas.audience`, `canvas.destination` | no | Optional brief dials: `faithful`/`balanced`/`simplified`, `engineer`/`mixed`/`executive`, and `viewer`/`doc-wide`/`slide-16x9`/`print`. They guide extraction, label density, and safe-area decisions without changing explicit connectivity. |
| `canvas.editable`, `canvas.snap` | no | Enable the embedded first-stage editor and define its grid size. Defaults to editable output with the model grid. |
| `groups[]` | no | Named visual areas; use `id`, `label`, optional `order`, and manual-only `x`, `y`, `width`, `height`, `padding`. Enterprise rendering may resolve temporary bounds internally; an editable export materializes them as manual coordinates. |
| `nodes[]` | yes | Devices with stable `id`, `label`, `type`, optional `group`, `rank`, `order`, `status`, `compact`, `locked`, `vendor`, and manual-only `x`, `y`. `compact: true` uses a smaller circular icon and label for dense sections. |
| `edges[]` | yes | Links with stable `id`, `source`, `target`, optional `label`, `style`, `direction`, `status`, `role`, `locked`, `waypoints`, `label_offset`, `source_anchor`, and `target_anchor`. `waypoints` preserve editable orthogonal/curved routes; anchors use eight 45-degree compass positions: `right` (0 degrees), `bottom-right` (45), `bottom` (90), `bottom-left` (135), `left` (180), `top-left` (225), `top` (270), or `top-right` (315) in SVG clockwise coordinates. The legacy four cardinal values remain valid. `flow` is retained but renders statically. |

Use canonical device type IDs from [icon-catalog.md](icon-catalog.md). Keep the legacy generic types such as `switch`, `firewall`, `wireless`, `server`, `storage`, and `endpoint` when the role is not known.

Use statuses: `normal`, `highlight`, `warning`, `alert`, `failure`, or `standby`. Use link styles: `straight`, `orthogonal`, `curved`, or `wireless`. A link touching a wireless device defaults to `wireless` unless an explicit style is supplied; this produces a static dotted arc with a wireless-wave marker.

## Example

```json
{
  "title": "总部与云端网络拓扑",
  "canvas": { "width": 1440, "height": 900, "theme": "light", "layout": "enterprise", "direction": "lr", "grid": 24, "snap": 24, "editable": true, "visual_profile": "enterprise-orderly-plus", "routing": "lane-aware", "detail": "faithful", "audience": "mixed", "destination": "viewer" },
  "groups": [
    { "id": "internet", "label": "公网与云服务", "order": 0 },
    { "id": "hq", "label": "总部数据中心", "order": 1 },
    { "id": "users", "label": "办公终端", "order": 2 }
  ],
  "nodes": [
    { "id": "wan", "label": "Internet", "type": "internet", "group": "internet", "rank": 0 },
    { "id": "fw", "label": "边界防火墙", "type": "firewall", "group": "hq", "rank": 1, "status": "highlight" },
    { "id": "core", "label": "核心交换机", "type": "switch", "group": "hq", "rank": 2 },
    { "id": "app", "label": "应用服务器", "type": "server", "group": "hq", "rank": 3 },
    { "id": "db", "label": "数据库", "type": "database", "group": "hq", "rank": 3, "status": "standby" },
    { "id": "pc", "label": "办公终端", "type": "pc", "group": "users", "rank": 4 }
  ],
  "edges": [
    { "id": "wan-fw", "source": "wan", "target": "fw", "label": "ISP", "style": "straight", "direction": true, "status": "highlight" },
    { "id": "fw-core", "source": "fw", "target": "core", "style": "orthogonal" },
    { "id": "core-app", "source": "core", "target": "app", "label": "HTTPS", "style": "curved" },
    { "id": "core-db", "source": "core", "target": "db", "label": "SQL", "style": "orthogonal", "status": "standby", "role": "redundant" },
    { "id": "core-pc", "source": "core", "target": "pc", "style": "straight" }
  ]
}
```

## Icon palettes

`canvas.icon_set` accepts `detailed` (default) or `neutral`. `canvas.icon_palette` accepts `ocean`, `forest`, `violet`, `copper`, `graphite`, or `categories`. A missing palette uses ocean; unknown palettes are rejected. The toolbar switches the global palette without changing graph data. HTML/JSON saving preserves it; SVG/PNG embed the resolved colors. Legacy Python does not implement V2 node palette overrides.
