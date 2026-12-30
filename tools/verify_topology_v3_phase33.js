'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const skill = fs.existsSync(path.join(root, 'SKILL.md')) ? root : path.join(root, 'render-network-topology');
const Scene = require(path.join(skill, 'scripts/v2/scene.js'));
const Edit = require(path.join(skill, 'scripts/v2/editor-model.js'));
const Views = require(path.join(skill, 'scripts/v3/views.js'));

const glyphSvg = fs.readFileSync(path.join(skill, 'assets/topology-icons.svg'), 'utf8');
const neutralSvg = fs.readFileSync(path.join(skill, 'assets/device-icons.svg'), 'utf8');
const iconSystem = JSON.parse(fs.readFileSync(path.join(skill, 'assets/icon-system.json'), 'utf8'));
const tagMetrics = JSON.parse(fs.readFileSync(path.join(skill, 'assets/tag-metrics.json'), 'utf8'));
const bounds = {};
for (const m of glyphSvg.matchAll(/<symbol\s+([^>]+)>/g)) {
  const id = /id="glyph-icon-([^"]+)"/.exec(m[1]), b = /data-ink-bounds="([^"]+)"/.exec(m[1]);
  if (id && b) bounds[id[1]] = b[1].split(' ').map(Number);
}
const inkPadding = Object.fromEntries([...glyphSvg.matchAll(/<symbol\s+id="glyph-icon-([^"]+)"[^>]*data-ink-padding="([\d.]+)"/g)].map(m => [m[1], Number(m[2])]));
const assets = {
  inkPadding,
  defs: neutralSvg.match(/<defs>([\s\S]*?)<\/defs>/)[1] + glyphSvg.match(/<defs>([\s\S]*?)<\/defs>/)[1],
  bounds, iconSystem, tagMetrics, fontCss: ''
};

const showcase33 = JSON.parse(fs.readFileSync(path.join(skill, 'examples/v3-phase33-projections.json'), 'utf8'));
const v2Scenes = require('./topology_v2_scenes.js');
const checks = [];

function test(name, fn) {
  try { fn(); checks.push(name); }
  catch (err) { console.error('FAIL [' + name + ']: ' + err.message); process.exit(1); }
}

function assertFiniteSvg(svg, label) {
  assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), label + ' valid svg wrapper');
  assert.ok(!/\bNaN\b|\bInfinity\b|\bundefined\b/.test(svg), label + ' contains non-finite or undefined value');
}

// 1. #10 Hop-Path Ribbon
test('#10 Hop-Path Ribbon: preserves IDs, renders explicit telemetry only, and honors no-telemetry fallback on v2.2 scenes', () => {
  const svg = Scene.render(showcase33, { assets, projectionMode: 'hop-path', motion: false });
  assertFiniteSvg(svg, 'hop-path showcase');
  assert.ok(svg.includes('data-projection-mode="hop-path"'));
  assert.ok(svg.includes('data-hop-telemetry="measured"'));
  assert.ok(svg.includes('18.6ms · 2.4% 丢包'), 'Explicit measured latency & loss shown');
  assert.ok(svg.includes('含显式标注的示例逐跳遥测数据（非实测）'), 'Synthetic telemetry disclosed');
  // Unmeasured edge e-idp-sase must not fabricate ms or %
  const idpLabel = /data-edge-label="e-idp-sase"[\s\S]*?<\/g>/.exec(svg)?.[0] || '';
  assert.ok(!/ms|丢包/.test(idpLabel), 'Unmeasured hop edge must not fabricate latency or loss');
  for (const n of showcase33.nodes) assert.ok(svg.includes(`data-node-id="${n.id}"`), 'Missing node ' + n.id);

  // Legacy v2.2 scene has zero latency_ms / loss_pct -> honest fallback banner
  const legacySvg = Scene.render(v2Scenes[0], { assets, projectionMode: 'hop-path', motion: false });
  assertFiniteSvg(legacySvg, 'hop-path legacy');
  assert.ok(legacySvg.includes('data-hop-telemetry="none"'));
  assert.ok(legacySvg.includes('data-honesty-notice="true"'));
  assert.ok(!/\d+(\.\d+)?ms/.test(legacySvg), 'Legacy v2.2 hop view must never fabricate ms');
});

// 2. #17 Rack U-Elevation
test('#17 Rack U-Elevation: renders 3 racks with exact U slots, stages unracked cloud nodes honestly, and falls back on v2.2 scenes', () => {
  const svg = Scene.render(showcase33, { assets, projectionMode: 'rack', motion: false });
  assertFiniteSvg(svg, 'rack showcase');
  assert.ok(svg.includes('data-projection-mode="rack"'));
  assert.ok(svg.includes('data-rack-mode="elevation"') && svg.includes('data-rack-count="3"'));
  assert.ok(svg.includes('data-unracked-count="2"') && svg.includes('data-unracked-tray="true"'));
  assert.ok(svg.includes('data-node-id="cloud-cdn" data-unracked="true"'));
  assert.ok(svg.includes('data-node-id="saas-idp" data-unracked="true"'));
  assert.ok(svg.includes('data-node-id="gpu-train-01" data-rack-id="rack-b1" data-u-start="18" data-u-height="6"'));
  for (const n of showcase33.nodes) assert.ok(svg.includes(`data-node-id="${n.id}"`), 'Missing node ' + n.id);

  // Legacy v2.2 scene has NO racks -> zero fabricated U-slots
  const legacySvg = Scene.render(v2Scenes[0], { assets, projectionMode: 'rack', motion: false });
  assertFiniteSvg(legacySvg, 'rack legacy');
  assert.ok(legacySvg.includes('data-rack-mode="unracked-fallback"'));
  assert.ok(!legacySvg.includes('class="rack-cabinet"'), 'Legacy v2.2 scene must not fabricate physical racks');
  assert.ok(!legacySvg.includes('data-u-start='), 'Legacy v2.2 scene must not fabricate U positions');
});

// 3. #24 Sankey Bandwidth Corridor
test('#24 Sankey Bandwidth Corridor: scales weighted corridors honestly, marks unmeasured edges, and degrades to equal-width on v2.2 scenes', () => {
  const svg = Scene.render(showcase33, { assets, projectionMode: 'sankey', motion: false });
  assertFiniteSvg(svg, 'sankey showcase');
  assert.ok(svg.includes('data-projection-mode="sankey"'));
  assert.ok(svg.includes('data-sankey-mode="partial-weighted"'));
  assert.ok(svg.includes('data-edge-id="e-ocs-gpu1" data-source="ocs-fabric" data-target="gpu-train-01" data-sankey-measured="true" data-bandwidth-gbps="800" data-utilization-pct="88"'));
  assert.ok(svg.includes('data-edge-id="e-idp-sase" data-source="saas-idp" data-target="sase-gw" data-sankey-measured="false"'));
  assert.ok(!svg.includes('data-edge-label="e-idp-sase"'), 'Unmeasured Sankey corridor must not emit fabricated Gbps pill');
  assert.ok(svg.includes('800G · 88%'), 'Measured bandwidth & utilization rendered');

  // Legacy v2.2 scene has NO bandwidth_gbps -> strict equal-width fallback
  const legacySvg = Scene.render(v2Scenes[0], { assets, projectionMode: 'sankey', motion: false });
  assertFiniteSvg(legacySvg, 'sankey legacy');
  assert.ok(legacySvg.includes('data-sankey-mode="equal-fallback"'));
  assert.ok(legacySvg.includes('等宽降级'));
  assert.ok(!legacySvg.includes('data-bandwidth-gbps='), 'Legacy v2.2 Sankey must never fabricate bandwidth_gbps');
});

// 4. #30 Radial Chord Matrix
test('#30 Radial Chord Matrix: projects nodes & edges losslessly with honest degree fallback when unmeasured', () => {
  const svg = Scene.render(showcase33, { assets, projectionMode: 'chord', motion: false });
  assertFiniteSvg(svg, 'chord showcase');
  assert.ok(svg.includes('data-projection-mode="chord"'));
  assert.ok(svg.includes(`data-chord-nodes="${showcase33.nodes.length}"`));
  assert.ok(svg.includes(`data-chord-edges="${showcase33.edges.length}"`));
  // Because 2 edges intentionally lack bandwidth_gbps, chord stays honestly unweighted (degree-based)
  assert.ok(svg.includes('data-chord-weighted="false"'));
  for (const n of showcase33.nodes) assert.ok(svg.includes(`data-chord-node="${n.id}"`));
  for (const e of showcase33.edges) assert.ok(svg.includes(`data-chord-edge="${e.id}"`));

  // When every edge has explicit bandwidth_gbps, chord switches cleanly to weighted
  const fullBw = Edit.clone(showcase33);
  fullBw.edges.forEach(e => { if (!e.bandwidth_gbps) e.bandwidth_gbps = 10; });
  const svgWeighted = Scene.render(fullBw, { assets, projectionMode: 'chord', motion: false });
  assertFiniteSvg(svgWeighted, 'chord weighted');
  assert.ok(svgWeighted.includes('data-chord-weighted="true"'));
});

// 5. #33 / U10 Single-Axis Exploded 2.5D Stack
test('#33 / U10 Single-Axis Exploded 2.5D Stack: enforces single Z-axis alignment, <=8 layer cap, 15-25% shadow, single-side callouts, and focus switching', () => {
  const svg = Scene.render(showcase33, { assets, projectionMode: 'exploded-25d', motion: false });
  assertFiniteSvg(svg, 'exploded-25d showcase');
  assert.ok(svg.includes('data-projection-mode="exploded-25d"'));
  assert.ok(svg.includes('data-exploded-layers="5"'));
  assert.ok(svg.includes('data-focus-layer="L3 智算互联与转发面"'));

  // Every slab MUST share the exact same single Z-axis center X!
  const slabCxs = [...svg.matchAll(/data-slab-cx="([^"]+)"/g)].map(m => Number(m[1]));
  assert.equal(slabCxs.length, 5);
  assert.equal(new Set(slabCxs).size, 1, 'All 2.5D slabs must align strictly on ONE vertical Z-axis');

  // Every shadow plane opacity MUST lie inside 0.15..0.25 (CROSS-05 rule)
  const shadows = [...svg.matchAll(/data-shadow-opacity="([^"]+)"/g)].map(m => Number(m[1]));
  assert.equal(shadows.length, 5);
  assert.ok(shadows.every(o => o >= 0.15 && o <= 0.25), 'Shadow opacity must be 15-25%');

  // Single-side vertical callout column alignment
  const calloutXs = [...svg.matchAll(/data-callout-x="([^"]+)"/g)].map(m => Number(m[1]));
  assert.ok(calloutXs.length >= 5);
  assert.equal(new Set(calloutXs).size, 1, 'All callout cards must align to a single vertical column');

  // Switching focusLayer updates active layer cleanly
  const svgAlt = Scene.render(showcase33, { assets, projectionMode: 'exploded-25d', focusLayer: 'L5 应用与边缘入口', motion: false });
  assert.ok(svgAlt.includes('data-focus-layer="L5 应用与边缘入口"'));

  // Stress test: 12 distinct layers MUST be capped to <= 8 layers (CROSS-05)
  const stress = Edit.clone(showcase33);
  stress.nodes = Array.from({ length: 12 }, (_, i) => ({
    id: 'n-' + (i + 1), type: 'server', label: 'LayerNode-' + (i + 1),
    layer: `L${i + 1}-Tier`, x: 200 + i * 60, y: 300
  }));
  stress.edges = [{ id: 'e-1', source: 'n-1', target: 'n-12', semantics: 'physical', certainty: 'actual', geometry: 'line' }];
  const layers = Views.resolveExplodedLayers(stress.nodes, []);
  assert.ok(layers.length <= 8, 'Exploded stack must cap layers at 8 (got ' + layers.length + ')');
  const stressSvg = Scene.render(stress, { assets, projectionMode: 'exploded-25d', motion: false });
  assertFiniteSvg(stressSvg, 'exploded-25d 12-layer cap');
  assert.ok(stressSvg.includes('data-exploded-layers="8"'));
});

// 6. Lossless same-JSON identity across all 6 projections
test('Lossless same-JSON contract: rendering all 6 projections never mutates the source model and preserves all node IDs', () => {
  const before = JSON.stringify(showcase33);
  for (const mode of Scene.projectionModes) {
    const svg = Scene.render(showcase33, { assets, projectionMode: mode, motion: false });
    assertFiniteSvg(svg, 'mode ' + mode);
    for (const n of showcase33.nodes) {
      assert.ok(svg.includes(`data-node-id="${n.id}"`), `Mode ${mode} dropped canonical node ${n.id}`);
    }
  }
  assert.equal(JSON.stringify(showcase33), before, 'Projection rendering mutated input JSON!');
});

// 7. Dual theme + ISA-101 + exportSafe across all 5 dedicated projections
test('Theme, ISA-101 & exportSafe compatibility across all 5 dedicated projections', () => {
  for (const mode of Scene.projectionModes.filter(m => m !== 'topology')) {
    for (const theme of ['light', 'dark']) {
      for (const isa101 of [false, true]) {
        const svg = Scene.render(showcase33, { assets, projectionMode: mode, theme, isa101, exportSafe: true, motion: false });
        assertFiniteSvg(svg, `${mode}/${theme}/isa=${isa101}`);
        assert.ok(svg.includes(`data-theme="${theme}"`));
        assert.ok(svg.includes('data-export-compensated="true"'));
        if (isa101) assert.ok(svg.includes('data-isa101="true"'));
      }
    }
  }
});

// 8. Validation & undoable projection-mode op
test('Validation & undoable ops accept Phase 3.3 schema and reject invalid rack/bandwidth/telemetry inputs', () => {
  assert.deepEqual(Edit.validateImport(showcase33), showcase33);
  const p = Edit.apply(showcase33, 'overview', { kind: 'projection-mode', mode: 'exploded-25d' });
  assert.equal(p.projection_mode, 'exploded-25d');
  const back = Edit.apply(p, 'overview', { kind: 'projection-mode', mode: 'topology' });
  assert.equal(back.projection_mode, undefined, 'Resetting to topology removes projection_mode cleanly');

  // Invalid projection mode
  assert.throws(() => Edit.validateImport({ ...Edit.clone(showcase33), projection_mode: 'hologram' }), /投影/);
  // Zero / negative bandwidth
  const badBw = Edit.clone(showcase33); badBw.edges[0].bandwidth_gbps = -10;
  assert.throws(() => Edit.validateImport(badBw), /bandwidth_gbps/);
  // Utilization > 100
  const badUtil = Edit.clone(showcase33); badUtil.edges[0].utilization_pct = 120;
  assert.throws(() => Edit.validateImport(badUtil), /0–100/);
  // Loss < 0
  const badLoss = Edit.clone(showcase33); badLoss.edges[0].loss_pct = -1;
  assert.throws(() => Edit.validateImport(badLoss), /0–100/);
  // Rack U overlap
  const overlapRack = Edit.clone(showcase33);
  overlapRack.nodes.find(n => n.id === 'waf-gw').u_start = 38; // Collides with sase-gw (38..39)
  assert.throws(() => Edit.validateImport(overlapRack), /重叠/);
  // Rack U out of bounds
  const oobRack = Edit.clone(showcase33);
  oobRack.nodes.find(n => n.id === 'sase-gw').u_start = 42; // 42..43 > 42U
  assert.throws(() => Edit.validateImport(oobRack), /高度范围/);
  // XSS in port_a
  const xssPort = Edit.clone(showcase33); xssPort.edges[0].port_a = '<script>';
  assert.throws(() => Edit.validateImport(xssPort), /端口/);
});

// 9. All v2.2 legacy scenes stress test across all 5 dedicated projections
test('All v2.2 legacy scenes render cleanly across all 5 dedicated projections (zero throws, finite SVG)', () => {
  let combos = 0;
  for (const s of v2Scenes) {
    const views = s.views?.engineering ? ['overview', 'engineering'] : ['overview'];
    for (const view of views) {
      for (const mode of Scene.projectionModes.filter(m => m !== 'topology')) {
        const svg = Scene.render(s, { assets, view, projectionMode: mode, motion: false });
        assertFiniteSvg(svg, `${s.id}/${view}/${mode}`);
        const ids = [...svg.matchAll(/ data-node-id="([^"]+)"/g)].map(m => m[1]).sort();
        assert.deepEqual(ids, Scene.resolve(s, view).nodes.map(n=>n.id).sort(), `${s.id}/${view}/${mode} node set`);
        combos++;
      }
    }
  }
  assert.ok(combos >= 65, 'Expected >= 65 legacy projection combos, got ' + combos);
});

// 10. Default v2.2 rendering remains 100% untouched
test('v2.2 legacy scenes emit zero data-projection-mode under default topology view', () => {
  for (const s of v2Scenes) {
    const svg = Scene.render(s, { assets, theme: 'light', motion: false });
    assert.ok(!svg.includes('data-projection-mode='), 'Legacy default SVG must remain clean');
  }
});

test('Rack occupancy is enforced without a catalog and with minimal cabinets', () => {
  const m = Edit.clone(showcase33);
  m.nodes = m.nodes.slice(0,2).map((n,i)=>({...n,rack_id:'tiny',u_start:i+1,u_height:1}));
  m.edges = [];
  m.racks = [{id:'tiny',u_total:2}];
  assert.match(Scene.render(Edit.validateImport(m), {projectionMode:'rack'}), /data-u-total="2"/);
  delete m.racks;
  assert.match(Scene.render(Edit.validateImport(m), {projectionMode:'rack'}), /已知至 U2/);
  m.nodes[0].u_start = 2;
  assert.throws(()=>Edit.validateImport(m), /重叠/);
  for (const invalid of [{racks:{}},{focus_layer:[]},{nodes:[{...m.nodes[0],layer:{}}]}])
    assert.throws(()=>Edit.validateImport({...m,...invalid}), /机柜列表|投影分层/);
});

test('Explicit zero telemetry, fractional bandwidth and unmeasured edges stay distinct', () => {
  const m = Edit.clone(showcase33);
  m.edges = [{...m.edges[0],latency_ms:0,loss_pct:0,bandwidth_gbps:.001,utilization_pct:0}];
  assert.match(Scene.render(m,{projectionMode:'hop-path'}), /0ms · 0% 丢包/);
  const weighted = Scene.render(m,{projectionMode:'sankey'});
  assert.match(weighted, /data-sankey-mode="weighted"/);
  assert.match(weighted, /0\.001G · 0%/);
  delete m.edges[0].bandwidth_gbps;
  const fallback = Scene.render(m,{projectionMode:'sankey'});
  assert.match(fallback, /data-sankey-mode="equal-fallback"/);
  assert.doesNotMatch(fallback, /data-bandwidth-gbps=|sankey-badge/);
});

test('All static projections are free of interactive controls and transient state', () => {
  const m = Edit.clone(showcase33);
  m.width=400; m.height=300;
  for(const projectionMode of Scene.projectionModes.slice(1)){
    const svg=Scene.render(m,{projectionMode,exportSafe:true});
    assertFiniteSvg(svg,projectionMode);
    assert.doesNotMatch(svg,/tabindex=|role="button"|chord-active|is-chord-focus|<animateMotion/);
    assert.match(svg,/data-export-compensated="true"/);
  }
});

const outDir = path.join(root, 'outputs/Topology_V3_Phase33/verification');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'phase33-checks.json'), JSON.stringify({ passed: true, checks, projection_modes: Scene.projectionModes }, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, checks: checks.length, projection_modes: Scene.projectionModes.length }));
