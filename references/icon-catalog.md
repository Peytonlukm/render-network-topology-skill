# Icons and palettes

Use the most specific role supported by the supplied facts. The bundled symbols are a generic visual family, not vendor product logos. No role implies a particular manufacturer.

## Detailed family

`assets/icon-system.json` maps **30 detailed bundled symbols** (12 classic v2 network/DC roles plus 18 calibrated P0 AI/Optical/SASE/Cloud-Native roles) in `assets/topology-icons.svg`, paired with 3 neutral outline roles (`wireless-ap`, `kubernetes`, `internet`) in `assets/device-icons.svg`, forming **33 canonical icon types** synchronized with `assets/topology-v3.schema.json`:

- **Classic network / security / compute / DC (12 detailed + 3 outline)**: `router`, `core-switch`, `virtual-switch`, `wireless-ap`, `firewall`, `zero-trust-gateway`, `server`, `virtual-machine`, `kubernetes`, `storage`, `rack`, `ups`, `internet`, `cloud`, `laptop`.
- **P0 AI / Optical / SASE / Cloud-Native anti-homogenization roles (18 detailed)**: `ai-gpu-node`, `nvlink-switch`, `dpu-supernic`, `ai-pod-cluster`, `ocs-optical-switch`, `dwdm-roadm`, `sase-pop`, `ztna-broker`, `app-connector`, `derp-relay`, `waf-api-gw`, `k8s-cluster`, `service-mesh-proxy`, `ebpf-telemetry`, `sdwan-edge`, `cdn-edge-pop`, `object-storage`, `vector-db`.

Do not invent a product identity to select an icon. Every detailed symbol carries measured `data-ink-bounds` and `data-ink-padding` calibrated against the 64×64 grid.

Ordinary circles are 84px in diameter, compact circles 64px, with 2.4px borders. Untagged visible ink is about 61.8% of diameter. A lower deployment pill reserves a separate slot: glyph ink is 41.5px / compact 26px, y=-14; pill inset 5px, height 28px / compact 26px. `tag-metrics.json` contains measured symbol and font bounds.

Deployment modes `ha`, `stack`, `cluster`, `mlag` are independent of runtime status. A tag does not invent peer devices or links. Names stay outside the circle below, with a deliberate offset where needed. Embed unmodified IBM Plex Sans and preserve the bundled OFL notice; use a local Chinese fallback.

## Six palettes

`assets/icon-palettes.json` is the single source for both renderers. Each palette has light and dark ink, accent, muted, disc and border values.

| ID | Name | Use |
| --- | --- | --- |
| `ocean` | 海洋蓝 | Default clear blue family |
| `forest` | 青绿 | Green and teal family |
| `violet` | 紫罗兰 | Purple family |
| `copper` | 暖铜 | Warm brown and copper family |
| `graphite` | 石墨灰 | Restrained neutral family |
| `categories` | 分类多彩 | Different accents for role categories |

V2: set `scene.icon_palette`; optionally set `node.icon_palette`. Missing node values inherit the scene default. A node override inside a materialized view belongs to that view. The whole-scene default is shared across views. An explicit `node.accent` remains an intentional custom accent; the rest of that icon still follows its palette. Do not recolor links, status markers or business semantics when switching icon palettes.

Legacy Python: set `canvas.icon_set` to `detailed` or `neutral`, and `canvas.icon_palette` to a palette ID. Palette selection is global. Older unrecognized detailed-family names normalize to `detailed`; use canonical names in newly saved models.

A new palette must provide both themes. Verify meaningful ink and accent against the actual disc, deployment text against its pill, and label contrast against the page. Muted fills are secondary detail and must not be the only cue for identity or status.
