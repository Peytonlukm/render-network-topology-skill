# Icons and palettes

Use the most specific role supported by the supplied facts. The bundled symbols are a generic visual family, not vendor product logos. No role implies a particular manufacturer.

## Detailed family

All 33 workbench roles have A (shaded equipment) and B (two-tone linework) in `assets/topology-icons.svg`. The Python detailed renderer also reads 51 additional roles from `assets/legacy-icons.svg`. The explicit legacy neutral mode uses `assets/device-icons.svg`. The shared role map is in `assets/icon-system.json`.

- **Classic network / security / compute / DC (15 roles)**: `router`, `core-switch`, `virtual-switch`, `wireless-ap`, `firewall`, `zero-trust-gateway`, `server`, `virtual-machine`, `kubernetes`, `storage`, `rack`, `ups`, `internet`, `cloud`, `laptop`.
- **P0 AI / Optical / SASE / Cloud-Native anti-homogenization roles (18 detailed)**: `ai-gpu-node`, `nvlink-switch`, `dpu-supernic`, `ai-pod-cluster`, `ocs-optical-switch`, `dwdm-roadm`, `sase-pop`, `ztna-broker`, `app-connector`, `derp-relay`, `waf-api-gw`, `k8s-cluster`, `service-mesh-proxy`, `ebpf-telemetry`, `sdwan-edge`, `cdn-edge-pop`, `object-storage`, `vector-db`.

Do not invent a product identity to select an icon. On the 64×64 grid each A symbol defines the measured ink bounds. B is scaled and centered to share the same slot. P0 symbols use an additional one-unit optical inset.

Set `icon_style` to `A` or `B` on the scene or node. Omission inherits from the scene, with A as the fallback. The Python detailed renderer uses `canvas.icon_style` and `node.icon_style`.

Workbench scene and node fields `icon_ink_light`, `icon_accent_light`, `icon_ink_dark`, `icon_accent_dark` accept `#RRGGBB`. A custom device palette uses its own colors. Explicit node colors take priority. Selecting a new palette clears that target’s custom colors for both themes. The reset button clears just the active theme. ISA-101 and risograph preserve their prescribed contrast rules.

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
