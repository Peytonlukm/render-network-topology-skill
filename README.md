# Render Network Topology

**简体中文** | [English](README.en.md) | [Français](README.fr.md) | [Español](README.es.md)

面向不同 agent 和用户的通用网络拓扑技能。生成自包含的离线 HTML，包含矢量图标、深浅主题、布局编辑和 SVG／PNG／JSON 导出，无需联网或安装依赖包。

**[3.1.0 Astra](https://github.com/Peytonlukm/render-network-topology-skill/releases/tag/v3.1.0)** · [下载技能](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/render-network-topology-v3.1.0.zip) · [离线工作台](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/Topo-Workbench-v3.1.0.html) · [图标调色台](https://github.com/Peytonlukm/render-network-topology-skill/releases/download/v3.1.0/Topo-Icons-v3.1.0.html) · [发布说明](CHANGELOG.md)

工作台的 33 类设备都可切换 A 轻立体和 B 双色线面风格。用工具栏设置整图的主体色与强调色，或进入编辑模式为单个设备调色。Python 详细模式另含 51 类设备，两套共 168 枚 SVG。

![环网与外接站点](examples/v2-mixed-ring-light.png)

## 直接使用

下载并解压整个技能文件夹，在能读取技能的 agent 中使用 `SKILL.md`。也可以在终端独立运行；不依赖特定宿主或本机目录。V2 构建需要 Node.js；旧模型渲染需要 Python 3.10+。命令均从技能根目录执行。

```sh
node tools/build_topology_v2_design.js --output outputs/samples
node tools/build_topology_v2_design.js --model examples/v3-phase34-workbench.json --preset high-density-card --layout smart --output outputs/my-topology
```

打开输出目录中的 `index.html`。文件包含全部资源，可以复制到其他电脑离线打开。可选地将此文件夹放入 agent 自己的技能目录；Codex 的界面信息在 `agents/openai.yaml`，其他 agent 可直接读取 `SKILL.md`。

## 能力

- 八类构图与混合编排：分层、中心辐射、双中心、环网、网格、嵌套区域、泳道、无连线能力图，兼容 C4 多级嵌套域。
- 7 套视觉皮肤 + 6 套图标配色 + 33 类规范图标（含 18 个 AI/光网/SASE/云原生 P0 专属图标）；支持 6 类语义平面图层显隐/淡化、跨界锚点、ISA-101 静默降噪与导出防丢边补偿。
- 4 种离线零依赖走线与防毛线球：手动精排、内置正交避障 + 半圆跨线桥、高扇出总线聚合、0°/45°/90° 八向锁角，以及可选构建期 `--layout elk|elk-strict`；支持 4 态去杂讯与同类节点 `≥10` 圆周健康环自动聚类。
- 5 种同源无损专用投影（与 2D 共用同一份 `schema_version: 2` JSON）：`#10` 逐跳路径带、`#17` EIA-310 机架 U 位图、`#24` 桑基带宽走廊、`#30` 径向弦图矩阵、`#33` 单轴爆炸 2.5D 叠层；缺测字段严格诚实降级，绝不编造数据。
- 专业离线工作台抽屉：跨投影路径追踪/爆炸半径/上游溯源、Flows 单边双向时序播放与语义 Dual-JSON Diff、`<55%` 粗粒度 LOD 与故障名称全 LOD 强保留、C4 面包屑下钻、可拖拽动态小地图、全投影属性检查器与 Binding 级增删改（统一撤销/重做）、URL 全状态快照与 Draft 2020-12 AI/MCP JSON Schema 契约。

默认静态。业务动画与未标注实测字段的样板数据均不冒充真实监测值；`synthetic: true` 示例数据会在界面与页脚显式披露。离线单文件 HTML 保持在 1 MB 以内且零外部网络请求。

## 模型、规范与验证

[V2 格式与编辑](references/topology-v2-design.md) · [图标及配色](references/icon-catalog.md) · [通用设计规范](references/topology-design-standard.md) · [技能入口](SKILL.md)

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

先按默认路径构建样板（`node tools/build_topology_v2_design.js`），再运行检查。浏览器检查脚本另需已安装的 `agent-browser` 与可用 Chromium；不属于生成或使用 HTML 的依赖。

旧 Python 模型继续支持全局配色、布局编辑和导出：

```sh
python scripts/render_topology.py examples/network-topology.json --output outputs/legacy.html
```

## 许可

[技能许可](LICENSE)允许使用、修改和免费分享原版及修改版，也允许商业拓扑成品交付与收费在线服务；未经授权，不得有偿分发或转售原版或修改版技能。此前旧许可授予的有效权利不因许可更新而自动撤销。具体范围以许可全文为准。IBM Plex Sans 单独遵循 [SIL OFL 1.1](assets/fonts/IBMPlexSans-LICENSE.txt)。
