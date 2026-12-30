'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const skill = fs.existsSync(path.join(root, 'SKILL.md')) ? root : path.join(root, 'render-network-topology');
const Scene = require(path.join(skill, 'scripts/v2/scene.js'));
const Edit = require(path.join(skill, 'scripts/v2/editor-model.js'));
const Presets = require(path.join(skill, 'scripts/v3/presets.js'));

const glyphSvg = fs.readFileSync(path.join(skill, 'assets/topology-icons.svg'), 'utf8');
const neutralSvg = fs.readFileSync(path.join(skill, 'assets/device-icons.svg'), 'utf8');
const iconSystem = JSON.parse(fs.readFileSync(path.join(skill, 'assets/icon-system.json'), 'utf8'));
const tagMetrics = JSON.parse(fs.readFileSync(path.join(skill, 'assets/tag-metrics.json'), 'utf8'));
const bounds = {};
for (const m of glyphSvg.matchAll(/<symbol\s+([^>]+)>/g)) {
  const id = /id="glyph-icon-([^"]+)"/.exec(m[1]), b = /data-ink-bounds="([^"]+)"/.exec(m[1]);
  if (id && b) bounds[id[1]] = b[1].split(' ').map(Number);
}
const inkPadding = Object.fromEntries([...glyphSvg.matchAll(/<symbol\s+id="glyph-icon-([^"]+)"[^>]*data-ink-padding="([\d.]+)"/g)].map(m=>[m[1],Number(m[2])]));
const assets = {
  inkPadding, defs: neutralSvg.match(/<defs>([\s\S]*?)<\/defs>/)[1] + glyphSvg.match(/<defs>([\s\S]*?)<\/defs>/)[1],
  bounds, iconSystem, tagMetrics, fontCss: ''
};

const showcase = JSON.parse(fs.readFileSync(path.join(skill, 'examples/v3-phase31-showcase.json'), 'utf8'));
const v2Scenes = require('./topology_v2_scenes.js');
const checks = [];
function test(name, fn) {
  try { fn(); checks.push(name); }
  catch (err) { console.error('FAIL [' + name + ']: ' + err.message); process.exit(1); }
}

const P0_ICONS = [
  'ai-gpu-node', 'nvlink-switch', 'dpu-supernic', 'ai-pod-cluster', 'ocs-optical-switch', 'dwdm-roadm',
  'sase-pop', 'ztna-broker', 'app-connector', 'derp-relay', 'waf-api-gw', 'k8s-cluster',
  'service-mesh-proxy', 'ebpf-telemetry', 'sdwan-edge', 'cdn-edge-pop', 'object-storage', 'vector-db'
];

test('U05-lite: All 18 P0 anti-homogenization icons exist with valid bounds and catalog categories', () => {
  for (const id of P0_ICONS) {
    assert.ok(bounds[id] && bounds[id].length === 4 && bounds[id].every(Number.isFinite), 'Missing ink bounds for ' + id);
    assert.equal(inkPadding[id],1,'Missing optical inset for '+id);
    const [x,y,w,h]=bounds[id];
    assert.ok(x>0 && y>0 && w>0 && h>0 && x+w<64 && y+h<64,id+' exceeds symbol canvas');
    assert.ok(iconSystem.categories[id], 'Missing category for ' + id);
    assert.ok(glyphSvg.includes(`id="glyph-icon-${id}"`), 'Missing SVG symbol for ' + id);
  }
  assert.ok(Object.keys(iconSystem.categories).length >= 30, 'Expected >= 30 detailed icon categories');
});

test('U01: All Phase 3.1/3.2 style presets render cleanly across light and dark themes', () => {
  const core31 = ['precision-disc', 'whitepaper-flat', 'high-density-card', 'risograph-duotone', 'spatial-glass', 'dual-plane-split'];
  for (const preset of core31) assert.ok(Scene.presetIds.includes(preset), 'Missing preset ' + preset);
  for (const preset of Scene.presetIds) {
    for (const theme of ['light', 'dark']) {
      const svg = Scene.render(showcase, { assets, stylePreset: preset, theme, motion: false });
      assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), `${preset}/${theme} valid SVG`);
      assert.ok(svg.includes(`data-style-preset="${preset}"`), `${preset}/${theme} marker`);
      if (preset === 'risograph-duotone' && theme === 'dark') {
        assert.ok(svg.includes('data-theme="light"') && svg.includes('data-theme-fallback="light"'), 'Risograph dark must fall back to warm editorial light');
        assert.ok(svg.includes('#F6F2EA'), 'Risograph paper color preserved');
      }
    }
  }
});

test('U01 + U05-lite: Spatial glass exportSafe removes shadow/backdrop filters and lifts thin strokes', () => {
  const screenSvg = Scene.render(showcase, { assets, stylePreset: 'spatial-glass', theme: 'dark', exportSafe: false, motion: false });
  const exportSvg = Scene.render(showcase, { assets, stylePreset: 'spatial-glass', theme: 'dark', exportSafe: true, motion: false });
  assert.ok(screenSvg.includes('-glass-shadow'), 'Screen spatial-glass uses elevation shadow filter');
  assert.ok(!exportSvg.includes('-glass-shadow') && !exportSvg.includes('backdrop-filter'), 'Export spatial-glass must not use blur/shadow filters');
  assert.ok(exportSvg.includes('data-export-compensated="true"') && exportSvg.includes('data-export-fallback="spatial-solid"'));
  // Ensure no connection-main stroke-width drops below 1.35px in exportSafe mode.
  for (const m of exportSvg.matchAll(/class="connection-main"[^>]*stroke-width="([0-9.]+)"/g)) {
    assert.ok(Number(m[1]) >= 1.35, 'Export stroke floor violated: ' + m[1]);
  }
});

test('U02: Semantic plane detection, hide/dim modes, and honest ring non-closure when a ring plane is hidden', () => {
  const detected = Scene.detectPlanes(showcase, 'overview');
  for (const p of ['scale-up', 'scale-out', 'storage', 'mgmt', 'control', 'data']) {
    assert.ok(detected.includes(p), 'Missing detected plane ' + p);
  }
  const hiddenCtrl = Scene.render(showcase, { assets, hiddenPlanes: ['control'], planeMode: 'hide', motion: false });
  assert.ok(!hiddenCtrl.includes('data-edge-id="e-ctrl-waf"'), 'Hidden control edge must be removed in hide mode');
  assert.ok(!hiddenCtrl.includes('data-node-id="ztna-broker"'), 'Hidden control node must be removed in hide mode');
  const dimmedCtrl = Scene.render(showcase, { assets, hiddenPlanes: ['control'], planeMode: 'dim', motion: false });
  assert.ok(dimmedCtrl.includes('data-edge-id="e-ctrl-waf"') && dimmedCtrl.includes('plane-dimmed'), 'Dim mode retains elements with plane-dimmed');

  // Ring honesty check: hiding a plane that owns one ring segment must prevent closed ring guide.
  const ringScene = Edit.clone(v2Scenes.find(s => s.id === 'ring'));
  const ringEdge = ringScene.edges.find(e => e.geometry === 'ring');
  ringEdge.plane = 'control';
  const openRingSvg = Scene.render(ringScene, { assets, hiddenPlanes: ['control'], planeMode: 'hide', motion: false });
  assert.ok(!openRingSvg.includes('class="ring-guide"'), 'Ring must not fake-close when a ring segment plane is hidden');
});

test('U03: Cross-boundary straddle/cross-zone anchors, slash-bundle (honest count), and differential pairs', () => {
  const svg = Scene.render(showcase, { assets, stylePreset: 'precision-disc', motion: false });
  assert.ok(svg.includes('class="boundary-straddle-collar"'), 'Straddle collar rendered');
  assert.ok(svg.includes('class="boundary-cross-zone-bar"'), 'Cross-zone bridge bar rendered');
  assert.ok(svg.includes('class="slash-bundle-mark"') && svg.includes('/8×NVLink'), 'Slash bundle rendered with explicit label');
  assert.ok(svg.includes('class="differential-pair"') && svg.includes('class="differential-coupler"'), 'Differential pair rendered');

  // Honesty check: slash-bundle without bundle_count/members/bundle_label must NOT invent a badge count.
  const bare = Edit.clone(showcase);
  const sb = bare.edges.find(e => e.id === 'e-scaleup-nv');
  delete sb.bundle_count; delete sb.bundle_label; delete sb.members;
  const bareSvg = Scene.render(bare, { assets, motion: false });
  assert.ok(!bareSvg.includes('/8×NVLink'), 'Removed bundle label must not reappear');
  // Only the remaining storage slash-bundle has a badge; bare edge must have none.
  assert.equal((bareSvg.match(/class="slash-bundle-badge"/g) || []).length, 1, 'Slash bundle without count/members must not fabricate badge');
});

test('U04: ISA-101 quiet mode, Top-3 KPI cap, strict non-fabrication, and synthetic disclosure', () => {
  const isaSvg = Scene.render(showcase, { assets, isa101: true, stylePreset: 'precision-disc', motion: false });
  assert.ok(isaSvg.includes('data-isa101="true"'), 'ISA-101 marker present');
  assert.ok(isaSvg.includes('class="isa101-halo"'), 'Abnormal nodes pop out with ISA-101 halo');
  // Normal node (k8s-b) must have zero status badge in ISA-101; focus-only node (waf-gw) also suppresses highlight dot.
  assert.ok(!isaSvg.includes('data-status="highlight"'), 'ISA-101 suppresses non-fault highlight status dots');
  // Node without telemetry (dpu-a) emits zero telemetry markup.
  assert.ok(!isaSvg.includes('data-node-telemetry="dpu-a"'), 'Nodes without telemetry must emit zero sparkline/KPI markup');
  assert.ok(isaSvg.includes('data-node-telemetry="gpu-a"'), 'Nodes with explicit telemetry render sparkline/KPIs');
  assert.ok(isaSvg.includes('示例遥测数据（非实测）'), 'Synthetic telemetry triggers explicit footer disclaimer');

  // Top-3 KPI hard cap test.
  const capped = Edit.clone(showcase);
  const gpu = capped.nodes.find(n => n.id === 'gpu-a');
  gpu.kpis = [
    { label: 'K1', value: '1' }, { label: 'K2', value: '2' }, { label: 'K3', value: '3' },
    { label: 'K4', value: '4' }, { label: 'K5', value: '5' }
  ];
  const cappedSvg = Scene.render(capped, { assets, motion: false });
  assert.ok(cappedSvg.includes('K3 3') && !cappedSvg.includes('K4 4'), 'KPI pills hard-capped at Top 3');
});

test('Model edit ops and strict import validation round-trip Phase 3.1 fields and reject injection', () => {
  const validated = Edit.validateImport(showcase);
  assert.deepEqual(validated, showcase);
  const changed = Edit.apply(showcase, 'overview', { kind: 'style-preset', preset: 'spatial-glass' });
  assert.equal(changed.style_preset, 'spatial-glass');
  const quiet = Edit.apply(changed, 'overview', { kind: 'isa101', enabled: true });
  assert.equal(quiet.isa101_mode, true);
  assert.deepEqual(Edit.validateImport(quiet), quiet);

  // Reject invalid v3 fields / injection attempts
  assert.throws(() => Edit.validateImport({ ...Edit.clone(showcase), style_preset: 'nonexistent' }), /风格/);
  assert.throws(() => Edit.validateImport({ ...Edit.clone(showcase), isa101_mode: 'yes' }), /ISA-101/);
  const badPlane = Edit.clone(showcase); badPlane.edges[0].plane = 'invalid-plane';
  assert.throws(() => Edit.validateImport(badPlane), /平面/);
  const badSpark = Edit.clone(showcase); badSpark.nodes[0].sparkline = { values: [42] };
  assert.throws(() => Edit.validateImport(badSpark), /Sparkline/);
  const xssPreset = Edit.clone(showcase); xssPreset.style_preset = '"><script>';
  assert.throws(() => Edit.validateImport(xssPreset));
});

test('v2.2 backward compatibility: all 10 existing v2.2 scenes still validate and render identically under precision-disc', () => {
  for (const s of v2Scenes) {
    assert.deepEqual(Edit.validateImport(s), Edit.clone(s));
    const svg = Scene.render(s, { assets, theme: 'light', motion: false });
    assert.ok(svg.includes('data-style-preset="precision-disc"'));
    assert.ok(!svg.includes('class="node-telemetry"'), 'Legacy v2.2 scenes never fabricate telemetry');
  }
});

// WCAG 2.x relative luminance, with alpha composited in sRGB before linearization.
const rgb = hex => {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  return hex.slice(1).match(/../g).map(v => parseInt(v,16));
};
const blend = (fg,bg,alpha) => '#' + rgb(fg).map((c,i) =>
  Math.round(c*alpha+rgb(bg)[i]*(1-alpha)).toString(16).padStart(2,'0')).join('');
const luminance = hex => rgb(hex).reduce((sum,c,i) => {
  const x=c/255;
  return sum+[.2126,.7152,.0722][i]*(x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4);
},0);
const contrasts = [];
test('WCAG: 6 styles × 2 requested themes × quiet on/off × screen/export, including icon palettes', () => {
  const failures=[];
  for(const id of Scene.presetIds) for(const requested of ['light','dark'])
  for(const isa101 of [false,true]) for(const exportSafe of [false,true]) {
    const options={isa101,exportSafe};
    const {palette:p,effectiveTheme:theme,preset}=Presets.resolvePalette(id,requested,Scene.PALETTES,options);
    assert.equal(theme, id==='risograph-duotone'?'light':requested);
    const row={id,requested,theme,isa101,exportSafe,count:0};
    const check=(role,fg,bg,min)=>{
      const a=luminance(fg),b=luminance(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      const key=min===3?'graphics':'text';
      if(!row[key]||ratio<row[key].ratio)row[key]={role,fg,bg,ratio};
      row.count++;
      if(!(ratio>=min))failures.push([id,requested,isa101,exportSafe,role,fg,bg,ratio.toFixed(3)].join('/'));
    };
    const surfaces=[p.paper,p.zone,p.inner,p.note,p.pipe,p.controlZone,p.disc];
    if(id==='spatial-glass') surfaces.push(theme==='dark'?'#131D33':'#F8FAFD');
    if(id==='risograph-duotone')for(const bg of [p.pipe,p.zone,p.inner,p.controlZone])surfaces.push(blend('#1D3557',bg,p.dotOpacity));
    const cards=p.cardBg?[...new Set([...surfaces,'#000000','#FFFFFF'].map(bg=>blend(p.cardBg,bg,p.glassOpacity??1)))]:[];
    const backgrounds=[...new Set([...surfaces,...cards])];
    for(const bg of backgrounds){
      for(const key of ['ink','soft','muted'])check(key,p[key],bg,4.5);
      for(const key of ['rule','border','line','blue','cyan','pink','green','amber','failure','standby','control','controlRule'])check(key,p[key],bg,3);
      for(const plane of Presets.planeIds)check(plane,Presets.planeStyle(plane,p).color,bg,3);
    }
    for(const key of ['amber','failure','muted'])check('KPI '+key,p[key],p.note,4.5);
    for(const bg of cards.length?cards:surfaces) {
      const band=blend(p.rule,bg,.09);
      for(const key of ['muted','amber','failure'])check('trend '+key,p[key],band,3);
    }
    for(const pid of Scene.paletteIds){
      const icon=Presets.resolveIconColors(Scene.iconPalette(pid,theme),id,theme,options);
      const fills=cards.length?cards:[icon.disc,...(id==='dual-plane-split'?[p.controlZone]:[])];
      for(const bg of fills){
        for(const key of ['ink','muted','accent','border'])check(pid+'.'+key,icon[key],bg,3);
        for(const [key,c] of Object.entries(icon.categories||{}))check(pid+'.'+key,c,bg,3);
      }
      check(pid+'.deployment',p.paper,icon.ink,4.5);
      for(const bg of surfaces){
        check(pid+'.outline',icon.border,bg,3);
        check(pid+'.focus',icon.accent,bg,3);
        for(const [key,c] of Object.entries(icon.categories||{}))check(pid+'.focus.'+key,c,bg,3);
        if(isa101)for(const key of ['amber','failure'])check('halo '+key,blend(p[key],bg,.85),bg,3);
      }
    }
    const svg=Scene.render(showcase,{...options,stylePreset:id,theme:requested,assets,motion:false});
    assert.ok(svg.includes('fill:'+p.muted)&&svg.includes('stroke="'+p.controlRule+'"'));
    if(preset.exportFallback)assert.ok(svg.includes('fill-opacity="'+p.glassOpacity+'"'));
    contrasts.push(row);
  }
  assert.equal(contrasts.length, Scene.presetIds.length * 8);
  assert.equal(failures.length,0,JSON.stringify(failures.slice(0,22)));
});

test('Card geometry: rendered anchors, eight ports and drag acquisition agree at both sizes',()=>{
  const Snap=require(path.join(skill,'scripts/v2/snap.js'));
  for(const preset of Scene.presetIds)for(const compact of [false,true]){
    const m=Scene.resolve({...Edit.clone(showcase),style_preset:preset},'overview');
    const n=m.nodes.find(n=>n.id==='gpu-a');n.compact=compact;
    const fp=Scene.nodeFootprint(n,preset);
    const box=Snap.create(m,{kind:'node',id:n.id}).box;
    assert.deepEqual([box.w,box.h],[fp.w,fp.h]);
    const ctx=Snap.create(m,{kind:'anchor',id:'e-scaleup-nv',end:'source'});
    assert.equal(ctx.points.length,8);
    for(const port of ctx.points){
      assert.ok(Math.abs(Scene.clearance(port,n,fp))<.001);
      const op=Snap.update(ctx,{angle:port.angle+.2}).op;
      assert.equal(op.angle,port.angle);
      const actual=Edit.edgeGeometry({...m.edges.find(e=>e.id==='e-scaleup-nv'),source_anchor:{angle:op.angle}},m).points[0];
      assert.ok(Math.hypot(actual.x-port.x,actual.y-port.y)<.001);
    }
  }
});

test('Filtering suppresses dependent routes and empty telemetry cannot imply a measurement',()=>{
  const s=Edit.clone(showcase);
  s.nodes[0].plane='mgmt';
  const e=s.edges[0];
  s.edges.push({...e,id:'overlay-test',base_edge:e.id,plane:'data',presentation:'overlay'});
  for(const hiddenPlanes of [['mgmt'],['control']]){
    const svg=Scene.render(s,{assets,hiddenPlanes});
    for(const id of [e.id,'overlay-test'])assert.ok(!svg.includes('data-edge-id="'+id+'"'));
  }
  const bad=Edit.clone(showcase), n=bad.nodes[0];
  n.kpis=[{label:'rate',value:' '}];
  assert.throws(()=>Edit.validateImport(bad),/KPI/);
  assert.ok(!Scene.render(bad,{assets}).includes('data-node-telemetry="'+n.id+'"'));
  n.kpis=[{label:'rate',value:0}];
  assert.ok(Scene.render(bad,{assets}).includes('rate 0'));
  n.sparkline={values:[0,1],normalRange:[2,1]};
  assert.throws(()=>Edit.validateImport(bad),/Sparkline/);
});

test('All ten legacy scenes validate after all six preset switches without changing stored corridors',()=>{
  for(const scene of v2Scenes)for(const preset of Scene.presetIds){
    const next=Edit.apply(scene,'overview',{kind:'style-preset',preset});
    assert.deepEqual(Edit.validateImport(next),Edit.clone(next));
    assert.deepEqual(next.edges,Edit.clone(scene.edges));
    for(const view of ['overview',...(scene.views?.engineering?['engineering']:[])]){
      const m=Scene.resolve(next,view);
      for(const edge of m.edges.filter(e=>e.geometry==='orthogonal')){
        const geo=Edit.edgeGeometry(edge,m);
        assert.equal(geo.d,Scene.geometry(edge,Edit.objects(m),preset).d);
      }
    }
  }
  const bad=Edit.clone(showcase);
  bad.edges[0].via[0][0]+=.33;
  assert.throws(()=>Edit.validateImport(bad),/斜向/);
});

const outDir = path.join(root, 'outputs/Topology_V3_Phase31/verification');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'phase31-checks.json'), JSON.stringify({ passed: true, checks, contrasts, p0_icons: P0_ICONS.length, style_presets: Presets.presetIds }, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, checks: checks.length, wcag_cases: contrasts.length, contrast_checks: contrasts.reduce((v,c)=>v+c.count,0), p0_icons: P0_ICONS.length, style_presets: Presets.presetIds.length }));
