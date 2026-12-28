'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),skill=fs.existsSync(path.join(root,'SKILL.md'))?root:path.join(root,'render-network-topology');
const args=process.argv.slice(2),options={};
for(let i=0;i<args.length;i+=2){if(!['--output','--model'].includes(args[i])||!args[i+1])throw Error('Usage: node tools/build_topology_v2_design.js [--model model.json] [--output directory]');options[args[i]]=args[i+1];}
const out=path.resolve(options['--output']||path.join(process.cwd(),'outputs','Topology_V2_Design'));
const Scene=require(path.join(skill,'scripts/v2/scene.js')),Edit=require(path.join(skill,'scripts/v2/editor-model.js'));
const scenes=options['--model']?[Edit.validateImport(JSON.parse(fs.readFileSync(path.resolve(options['--model']),'utf8')))]:require('./topology_v2_scenes.js');
for(const [i,s] of scenes.entries()){s.name=s.name||s.title||s.id;s.title=s.title||s.name;s.family=s.family||'custom';s.number=s.number||String(i+1).padStart(2,'0');s.subtitle=s.subtitle||'';s.description=s.description||s.subtitle;s.icon_palette=s.icon_palette||'ocean';}
const read=relative=>fs.readFileSync(path.join(skill,relative),'utf8');
const glyph=read('assets/topology-icons.svg'),neutral=read('assets/device-icons.svg');
const iconSystem=JSON.parse(read('assets/icon-system.json')),tagMetrics=JSON.parse(read('assets/tag-metrics.json'));
const fontCss='/* Embedded unmodified IBM Plex Sans.\n'+read('assets/fonts/IBMPlexSans-LICENSE.txt')+'\n*/\n'+
  [[400,'Regular'],[600,'SemiBold']].map(([weight,name])=>`@font-face{font-family:"IBM Plex Sans";font-style:normal;font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(path.join(skill,'assets/fonts/IBMPlexSans-'+name+'.woff2')).toString('base64')}) format("woff2")}`).join('\n');
const bounds={};
for(const match of glyph.matchAll(/<symbol\s+([^>]+)>/g)){const id=/id="glyph-icon-([^"]+)"/.exec(match[1]),b=/data-ink-bounds="([^"]+)"/.exec(match[1]);if(id&&b)bounds[id[1]]=b[1].split(' ').map(Number)}
const assets={defs:neutral.match(/<defs>([\s\S]*?)<\/defs>/)[1]+glyph.match(/<defs>([\s\S]*?)<\/defs>/)[1],bounds,iconSystem,tagMetrics,fontCss};
fs.mkdirSync(path.join(out,'models'),{recursive:true});fs.mkdirSync(path.join(out,'svg'),{recursive:true});fs.mkdirSync(path.join(out,'previews'),{recursive:true});fs.mkdirSync(path.join(out,'verification'),{recursive:true});
const variants=[];
for(const scene of scenes){
  const fileId=encodeURIComponent(scene.id);
  fs.writeFileSync(path.join(out,'models',fileId+'.json'),JSON.stringify(scene,null,2)+'\n');
  for(const view of scene.views?.engineering?['overview','engineering']:['overview'])for(const theme of ['light','dark']){
    const relative=`svg/${fileId}-${view}-${theme}.svg`;
    fs.writeFileSync(path.join(out,relative),Scene.render(scene,{view,theme,assets,motion:false,flow:scene.default_flow||'all'}));
    variants.push({scene:scene.id,view,theme,file:relative,nodes:Scene.resolve(scene,view).nodes.length});
  }
}
const paletteOptions=Object.entries(Scene.iconPalettes.palettes).map(([id,p])=>`<option value="${id}">${p.label}</option>`).join('');
const data=JSON.stringify({scenes,assets}).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
const labels={layered:'园区 / 接入—汇聚—核心','hub-spoke':'分支 / 共享服务','dual-center':'双站点 / 共享承载',ring:'城域环 / RPL 状态','mixed-ring':'环网 / 外部站点 / 内部设备',grid:'站点 / 资源矩阵',nested:'管理域 / 网络域 / 子区域',swimlane:'业务路径 / 安全服务链',capabilities:'能力带 / 无连线',connections:'管道 / CoS / 数据包'};
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sample=!options['--model'];
const nav=scenes.map(s=>`${s.composition_example||s.id==='connections'?'<div class="nav-divider"></div>':''}<button class="scene-tab" data-scene="${s.id}"><span class="num">${escape(s.number)}</span><span><span class="nav-title">${escape(s.family)}</span><small>${escape(labels[s.id]||s.family)}</small></span></button>`).join('');
const html=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Network Topology · 通用拓扑工作台</title><style>${fontCss}${read('assets/v2/book.css')}${read('assets/v2/editor.css')}</style></head><body data-theme="light"><header class="book-header"><div class="brand"><span class="brand-mark">NET</span><div class="brand-title">${sample?'拓扑设计样板':'网络拓扑'}<span class="brand-subtitle">TOPOLOGY / COMPOSITION & CONNECTIONS</span></div></div><div class="header-actions"><span class="phase">V2</span><button id="compare" aria-pressed="false">深浅对照</button><button id="theme">深色主题</button></div></header><div class="shell"><aside class="sidebar"><div class="nav-label">${sample?'EIGHT COMPOSITIONS':'YOUR TOPOLOGY'}</div><nav id="scene-nav" class="scene-nav" aria-label="构图与连线样板">${nav}</nav><p class="side-foot">${sample?'8 类构图 · 1 个组合示例<br>6 类连线 · 通用规范 v1.0':'独立拓扑 · 通用图标与配色'}<br>浅深主题 · 可追溯双视图<br>默认静态 · 业务流按需播放</p></aside><main class="main"><div class="intro"><div><div class="eyebrow" id="scene-eyebrow"></div><h1 id="scene-name"></h1><p id="scene-description"></p></div><div class="scene-counter" id="scene-counter"></div></div><div class="toolbar"><div class="toolbar-left"><div id="view-controls" class="segmented" role="group" aria-label="视图"><button data-view="overview" aria-pressed="true">方案总览</button><button data-view="engineering" aria-pressed="false">工程详图</button></div><select id="flow-filter" aria-label="选择业务路径" hidden></select><label class="palette-picker">整体配色<select id="icon-palette" aria-label="整体图标配色">${paletteOptions}</select></label><button id="edit" aria-pressed="false">编辑</button><button id="play">播放业务流</button><span class="motion-reduced" id="motion-note"></span></div><div class="toolbar-right"><button id="legend-toggle" aria-expanded="false" aria-controls="legend-detail">图例</button><span class="view-label" id="zoom-label">适应画布</span><button id="zoom-in" title="放大查看">放大</button><button id="zoom-fit">适应</button><button id="fullscreen">全屏</button><span class="tool-divider"></span><div class="export-group" role="group" aria-label="导出当前视图">
  <span>导出</span><button id="export-svg">SVG</button><button id="export-png">PNG</button>
</div><span class="tool-divider"></span>
<button id="import-model" title="导入 V2 场景 JSON">导入模型</button>
<button id="export-json" title="JSON · 当前场景的全部视图，可重新导入">保存模型</button>
<button id="save-html" title="保存整本可编辑工作簿，含当前视图、主题与业务筛选">保存 HTML</button><input id="import-json" type="file" accept=".json,application/json" hidden></div></div>
<div id="legend-detail" role="region" aria-label="当前视图图例" hidden></div>
<div id="editor-tools" class="editor-tools" role="group" aria-label="布局编辑工具" hidden><label class="object-picker">对象<select id="editor-selection" aria-label="选中对象"></select></label><label>步长<select id="editor-grid" aria-label="移动步长"><option value="8">8 px</option><option value="1">1 px</option><option value="16">16 px</option></select></label><label class="editor-snap-toggle"><input id="editor-snap" type="checkbox" checked>轻量吸附</label><span id="editor-snap-status" title="靠近参考点自动对齐；Alt 暂停吸附，Shift 以 1px 精调。">靠近吸附 · Alt 暂停</span><div class="editor-history"><button id="editor-undo" disabled>撤销</button><button id="editor-redo" disabled>重做</button><button id="editor-check">检查布局</button><button id="editor-reset">还原当前图</button></div></div>
<div id="editor-hint" class="editor-hint" hidden>
  <div class="selection-line">
    <div class="selection-info" aria-live="polite" aria-atomic="true">
      <span id="selection-kind"></span><strong id="selection-title"></strong><code id="selection-id"></code>
    </div>
    <div id="node-controls" hidden><label>设备配色<select id="node-palette" aria-label="选中图标配色" disabled><option value="inherit">继承整体</option>${paletteOptions}</select></label>
      <select id="related-edges" aria-label="转到关联线路"></select>
    </div>
    <div id="route-controls" class="route-controls" hidden><label>形状<select id="route-geometry" aria-label="线路形状"><option value="line">直线</option><option value="orthogonal">圆角折线</option><option value="curve">曲线</option><option value="ring" disabled>共同环段</option></select></label><button id="route-reset">重置走线</button></div>
  </div>
  <div class="edit-feedback"><p id="editor-context"></p><span id="editor-validation" role="status" aria-live="polite"></span></div><ul id="editor-findings" hidden></ul></div><section id="drawing" class="drawing" aria-label="当前拓扑样板"></section><div class="statusbar"><span id="counts"></span><span id="motion-status">静态呈现</span></div><dl class="readout"><div><dt>如何阅读</dt><dd id="read"></dd></div><div><dt>关系含义</dt><dd id="meaning"></dd></div><div><dt>设计重点</dt><dd id="focus"></dd></div></dl><footer class="book-footer"><p>按 v1.0 规范编排，可编辑设备、区域、环网、线路与标签。保存 HTML 可继续编辑；模型 JSON 可重新导入。<br>颜色与线宽默认表达类别；测量值需在模型中明确标注。</p><a download="设计规范.md" href="data:text/markdown;charset=utf-8;base64,${Buffer.from(read('references/topology-v2-design.md')).toString('base64')}">下载设计规范</a></footer></main></div><div id="toast" class="toast" role="status" aria-live="polite"></div><script id="design-data" type="application/json">${data}</script><script>globalThis.TopologyIconPalettes=${JSON.stringify(Scene.iconPalettes)};</script><script>${read('scripts/v2/scene.js')}</script><script>${read('scripts/v2/editor-model.js')}</script><script>${read('scripts/v2/snap.js')}</script><script>${read('assets/v2/editor.js')}</script><script>${read('assets/v2/book.js')}</script></body></html>`;
fs.writeFileSync(path.join(out,'index.html'),html);
fs.copyFileSync(path.join(skill,'references/topology-v2-design.md'),path.join(out,'设计规范.md'));
fs.copyFileSync(path.join(skill,'references/topology-design-standard.md'),path.join(out,'正式设计规范_v1.0.md'));
fs.copyFileSync(path.join(skill,'assets/fonts/IBMPlexSans-LICENSE.txt'),path.join(out,'字体许可.txt'));
const manifest={date:'2026-11-05',stage:'visual-review',standards_version:'1.0',icon_revision:iconSystem.revision,icon_palettes:Scene.paletteIds,automatic_layout_implemented:false,layout_editor_implemented:true,proximity_snapping_implemented:true,snapping_screen_pixels:{acquire:5,release:8},scene_count:options['--model']?scenes.length:8,specimen_count:scenes.length,composition_example_count:scenes.filter(s=>s.composition_example).length,line_expression_count:6,dual_view_scenes:scenes.filter(s=>s.views?.engineering).map(s=>s.id),variants,build_files:['tools/build_topology_v2_design.js','tools/topology_v2_scenes.js'].map(file=>({file,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')})),source_files:['scripts/v2/scene.js','scripts/v2/editor-model.js','scripts/v2/snap.js','assets/v2/editor.js','assets/v2/editor.css','assets/v2/book.css','assets/v2/book.js','assets/topology-icons.svg','assets/device-icons.svg','references/topology-v2-design.md','references/topology-design-standard.md','assets/icon-system.json','assets/icon-palettes.json','assets/icon-theme.css','assets/tag-metrics.json','assets/fonts/IBMPlexSans-Regular.woff2','assets/fonts/IBMPlexSans-SemiBold.woff2','assets/fonts/IBMPlexSans-LICENSE.txt','assets/fonts/sources.json'].map(file=>({file,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(skill,file))).digest('hex')}))};
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({output:out,scenes:scenes.length,line_expressions:sample?6:0,standalone_svg_variants:variants.length,dual_views:manifest.dual_view_scenes},null,2));
