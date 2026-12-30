'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const skill = fs.existsSync(path.join(root, 'SKILL.md')) ? root : path.join(root, 'render-network-topology');
const Scene = require(path.join(skill, 'scripts/v2/scene.js'));
const Edit = require(path.join(skill, 'scripts/v2/editor-model.js'));
const Analysis = require(path.join(skill, 'scripts/v3/analysis.js'));
const schema = JSON.parse(fs.readFileSync(path.join(skill, 'assets/topology-v3.schema.json'), 'utf8'));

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

const showcase34 = JSON.parse(fs.readFileSync(path.join(skill, 'examples/v3-phase34-workbench.json'), 'utf8'));
const v2Scenes = require('./topology_v2_scenes.js');
const checks = [];

function test(name, fn) {
  try { fn(); checks.push(name); }
  catch (err) { console.error('FAIL [' + name + ']: ' + err.message); process.exit(1); }
}

// 1. U11 Upstream, Downstream Blast Radius, Shortest Path & Fact-Honest Latency
test('U11: Upstream root-cause, downstream blast radius, shortest path, cycle detection, and honest latency aggregation', () => {
  const m = Scene.resolve(showcase34, 'overview');

  const up = Analysis.analyzeSlice(m, { mode: 'upstream', anchorId: 'db-primary' });
  assert.ok(up.nodeIds.has('db-primary'), 'Anchor node is NEVER filtered out');
  assert.ok(up.nodeIds.has('edge-cdn') && up.nodeIds.has('waf-a') && up.nodeIds.has('mesh-gw') && up.nodeIds.has('app-order'));
  assert.ok(up.cyclicEdgeIds.has('e-cycle-hc'), 'Cyclic back-edge detected cleanly without infinite loop');

  const blast = Analysis.analyzeSlice(m, { mode: 'downstream', anchorId: 'waf-a' });
  assert.ok(blast.nodeIds.has('waf-a') && blast.nodeIds.has('db-primary') && blast.nodeIds.has('db-standby'));
  assert.ok(blast.abnormalNodes.some(n => n.id === 'db-primary'));

  // Fully measured path edge-cdn -> db-primary (2.4 + 1.6 + 1.1 + 14.5 = 19.6ms)
  const pathMeasured = Analysis.analyzeSlice(m, { mode: 'path', anchorId: 'edge-cdn', targetId: 'db-primary' });
  assert.equal(pathMeasured.hops[0].length, 5);
  assert.equal(pathMeasured.measuredLatencyMs, 19.6);
  assert.equal(pathMeasured.hasUnmeasuredHop, false);

  // Path via unmeasured edge e-dr-sync (db-primary -> db-standby): MUST NOT fabricate cumulative latency!
  const pathUnmeasured = Analysis.analyzeSlice(m, { mode: 'path', anchorId: 'db-primary', targetId: 'db-standby' });
  assert.equal(pathUnmeasured.hops[0].length, 2);
  assert.equal(pathUnmeasured.hasUnmeasuredHop, true);
  assert.equal(pathUnmeasured.measuredLatencyMs, null, 'Unmeasured hop must return null latency rather than 0 or guess');
});

// 2. U12 Sequence Step Playback (forward, reverse direction flip, fault_cut)
test('U12 (Flows): Sequential step playback supports forward, reversed single-edge response, and fault_cut convergence', () => {
  const s1 = Analysis.resolveFlowStep(showcase34, 'seq-ztna-req-resp', 0);
  assert.equal(s1.direction, 'forward');
  assert.equal(s1.fromId, 'edge-cdn');
  assert.equal(s1.toId, 'waf-a');

  const s5 = Analysis.resolveFlowStep(showcase34, 'seq-ztna-req-resp', 4);
  assert.equal(s5.direction, 'reverse', 'Step 5 reverses e-mesh-app without duplicating edge');
  assert.equal(s5.fromId, 'app-order');
  assert.equal(s5.toId, 'mesh-gw');
  assert.ok(s5.traversedEdgeIds.has('e-cdn-waf') && s5.traversedEdgeIds.has('e-app-db'));

  const f1 = Analysis.resolveFlowStep(showcase34, 'seq-link-failover', 0);
  assert.equal(f1.faultCut, true);
  assert.ok(f1.cutEdgeIds.has('e-app-db'));
});

// 3. U12 Semantic Dual-JSON Diff
test('U12 (Diff): Semantic diff ignores pure layout x/y moves by default and catches real semantic/telemetry changes', () => {
  const mBase = Scene.resolve(showcase34, 'overview');
  const moved = Edit.apply(showcase34, 'overview', { kind: 'node', id: 'edge-cdn', dx: 24, dy: 16 });
  const diffLayoutOnly = Analysis.diffModels(mBase, Scene.resolve(moved, 'overview'), { ignoreLayout: true });
  assert.equal(diffLayoutOnly.summary.total, 0, 'Pure x/y move must produce 0 semantic diffs when ignoreLayout=true');

  const diffWithLayout = Analysis.diffModels(mBase, Scene.resolve(moved, 'overview'), { ignoreLayout: false });
  assert.ok(diffWithLayout.summary.modified >= 1 && diffWithLayout.nodes.get('edge-cdn')?.state === 'modified', 'With ignoreLayout=false, x/y move is reported');

  // Semantic mutation: change status, add explicit 0 latency vs unmeasured, add node & bind edge
  let mod = Edit.apply(showcase34, 'overview', { kind: 'update-props', targetKind: 'edge', id: 'e-dr-sync', patch: { latency_ms: 0 } });
  mod = Edit.apply(mod, 'overview', { kind: 'add-node', node: { id: 'cache-a', type: 'server', label: 'Redis 缓存', x: 700, y: 450 } });
  mod = Edit.apply(mod, 'overview', { kind: 'add-edge', edge: { id: 'e-app-cache', source: 'app-order', target: 'cache-a', geometry: 'orthogonal' } });
  mod = Edit.apply(mod, 'overview', { kind: 'delete-node', id: 'obs-hub' });

  const diffSem = Analysis.diffModels(mBase, Scene.resolve(mod, 'overview'), { ignoreLayout: true });
  assert.equal(diffSem.nodes.get('cache-a')?.state, 'added');
  assert.equal(diffSem.edges.get('e-app-cache')?.state, 'added');
  assert.equal(diffSem.nodes.get('obs-hub')?.state, 'removed');
  assert.equal(diffSem.edges.get('e-app-obs')?.state, 'removed', 'Binding cascade deleted e-app-obs');
  assert.equal(diffSem.edges.get('e-dr-sync')?.state, 'modified', 'Explicit 0 latency differs from unmeasured undefined!');
});

// 4. U13 / #22 Multi-Level C4 Hierarchy & LOD Thresholds
test('U13/#22: C4 hierarchy tree builds nested Site -> Subzone breadcrumbs and LOD triggers coarse < 55%', () => {
  const m = Scene.resolve(showcase34, 'overview');
  const tree = Analysis.buildC4Tree(m);
  assert.equal(tree.roots.length, 2, 'Two top-level sites (site-a, site-b)');
  assert.equal(tree.map.get('site-a').children.length, 3, 'Site-A has 3 nested C4 subzones');

  const scope = Analysis.resolveC4Scope(m, 'zone-core');
  assert.deepEqual(scope.breadcrumb.map(b => b.id), ['', 'site-a', 'zone-core']);
  assert.deepEqual([...scope.nodeIds].sort(), ['app-order', 'mesh-gw']);

  const siteScope = Analysis.resolveC4Scope(m, 'site-a');
  assert.equal(siteScope.nodeIds.size, 6, 'Site-A scope collects all descendant subzone nodes');

  assert.equal(Analysis.lodLevelForZoom(0.40), 'coarse');
  assert.equal(Analysis.lodLevelForZoom(1.0), 'standard');
  assert.equal(Analysis.lodLevelForZoom(1.45), 'detail');
});

// 5. U14 First-Class Binding Structural Editing & Atomic Validation
test('U14: Structural ops (add/delete/update-props) preserve Binding integrity and atomically reject invalid mutations', () => {
  const added = Edit.apply(showcase34, 'overview', {
    kind: 'add-node',
    node: { id: 'ai-infer-new', type: 'ai-gpu-node', label: '新增推理节点', group: 'zone-core', x: 640, y: 440 }
  });
  assert.ok(Scene.resolve(added, 'overview').nodes.some(n => n.id === 'ai-infer-new'));

  const bound = Edit.apply(added, 'overview', {
    kind: 'add-edge',
    edge: { id: 'e-mesh-new', source: 'mesh-gw', target: 'ai-infer-new', geometry: 'orthogonal', label: '新绑定链路' }
  });
  assert.ok(Scene.resolve(bound, 'overview').edges.some(e => e.id === 'e-mesh-new'));

  const updated = Edit.apply(bound, 'overview', {
    kind: 'update-props',
    targetKind: 'edge',
    id: 'e-mesh-new',
    patch: { bandwidth_gbps: 400, utilization_pct: 45, port_a: 'et-0/1', port_b: 'gpu-0' }
  });
  const eNew = Scene.resolve(updated, 'overview').edges.find(e => e.id === 'e-mesh-new');
  assert.equal(eNew.bandwidth_gbps, 400);
  assert.equal(eNew.port_a, 'et-0/1');

  // Binding-safe delete removes node AND its incident edge cleanly (zero dangling edge!)
  const deleted = Edit.apply(updated, 'overview', { kind: 'delete-node', id: 'ai-infer-new' });
  assert.ok(!Scene.resolve(deleted, 'overview').nodes.some(n => n.id === 'ai-infer-new'));
  assert.ok(!Scene.resolve(deleted, 'overview').edges.some(e => e.id === 'e-mesh-new'));
  assert.deepEqual(Edit.validateImport(deleted), deleted);

  // Atomic rejections
  assert.throws(() => Edit.apply(showcase34, 'overview', { kind: 'update-props', targetKind: 'edge', id: 'e-cdn-waf', patch: { bandwidth_gbps: -50 } }), /bandwidth_gbps/);
  assert.throws(() => Edit.apply(showcase34, 'overview', { kind: 'update-props', targetKind: 'edge', id: 'e-cdn-waf', patch: { port_a: '<img onerror=1>' } }), /端口/);
  assert.throws(() => Edit.apply(showcase34, 'overview', { kind: 'add-edge', edge: { id: 'e-self', source: 'waf-a', target: 'waf-a', geometry: 'line' } }), /不同/);
});

// 6. U15 URL Snapshot Round-Trip
test('U15 (URL Snapshot): Workbench state encodes cleanly to URLSearchParams and omits defaults', () => {
  const emptyParams = Analysis.encodeWorkbenchParams({ sliceMode: 'none', zoom: 1, minimap: false }, new URLSearchParams());
  assert.equal(emptyParams.toString(), '', 'Default workbench state adds zero URL noise');

  const p = Analysis.encodeWorkbenchParams({
    sliceMode: 'path', sliceAnchor: 'edge-cdn', sliceTarget: 'db-primary',
    sequenceId: 'seq-ztna-req-resp', stepIndex: 4, scopeId: 'site-a', zoom: 0.45, minimap: true
  }, new URLSearchParams());
  const decoded = Analysis.decodeWorkbenchParams(p);
  assert.deepEqual(decoded, {
    sliceMode: 'path', sliceAnchor: 'edge-cdn', sliceTarget: 'db-primary',
    sequenceId: 'seq-ztna-req-resp', stepIndex: 4, scopeId: 'site-a', zoom: 0.45, minimap: true
  });
});

// 7. U15 AI/MCP JSON Schema Contract Synchronization
test('U15 (Schema): topology-v3.schema.json aligns 100% with runtime enums (presets, projections, routing, planes, palettes)', () => {
  assert.equal(schema.properties.schema_version.const, 2);
  assert.deepEqual(schema.properties.icon_palette.enum, Scene.paletteIds);
  assert.deepEqual(schema.properties.style_preset.enum, Scene.presetIds);
  assert.deepEqual(schema.properties.routing_mode.enum, Scene.routingModes);
  assert.deepEqual(schema.properties.projection_mode.enum, Scene.projectionModes);
  assert.deepEqual(schema.properties.nodes.items.properties.plane.enum, Scene.planeIds);
  assert.ok(schema.properties.sequences && schema.properties.racks);
});

// 8. Strict sequence edge-existence validation (Structurizr contract)
test('Validation: Rejects sequences referencing non-existent edges or invalid step directions', () => {
  assert.deepEqual(Edit.validateImport(showcase34), showcase34);
  const badEdge = Edit.clone(showcase34);
  badEdge.sequences[0].steps[0].edge = 'ghost-edge';
  assert.throws(() => Edit.validateImport(badEdge), /不存在的基础线路/);

  const badDir = Edit.clone(showcase34);
  badDir.sequences[0].steps[0].direction = 'sideways';
  assert.throws(() => Edit.validateImport(badDir), /forward 或 reverse/);
});

// 9. Phase 3.4 showcase renders cleanly across 2D + all 5 projections in light/dark/exportSafe
test('Phase 3.4 showcase renders cleanly across all 6 projections in light/dark/exportSafe', () => {
  for (const mode of Scene.projectionModes) {
    for (const theme of ['light', 'dark']) {
      const svg = Scene.render(showcase34, { assets, projectionMode: mode, theme, exportSafe: true, motion: false });
      assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'));
      assert.ok(!/\bNaN\b|\bInfinity\b|\bundefined\b/.test(svg), `Non-finite SVG in ${mode}/${theme}`);
    }
  }
});

// 10. Legacy v2.2 scenes remain 100% compatible with analysis/diff/C4
test('v2.2 legacy scenes work seamlessly with U11/U12/U13 engines and keep default output unchanged', () => {
  for (const s of v2Scenes) {
    const m = Scene.resolve(s, 'overview');
    if (m.nodes.length) {
      const sl = Analysis.analyzeSlice(m, { mode: 'downstream', anchorId: m.nodes[0].id });
      assert.ok(sl.nodeIds.has(m.nodes[0].id));
    }
    const diff = Analysis.diffModels(m, m, { ignoreLayout: true });
    assert.equal(diff.summary.total, 0);
    const tree = Analysis.buildC4Tree(m);
    assert.ok(Array.isArray(tree.roots));
  }
});

test('U11: DAG joins, physical returns and capped ECMP are honest', () => {
  const nodes = ['root','end',...Array.from({length:20},(_,i)=>'n'+i)].map(id=>({id}));
  const edges = nodes.slice(2).flatMap(({id},i)=>[
    {id:'a'+i,source:'root',target:id,direction:true,latency_ms:1},
    {id:'b'+i,source:id,target:'end',direction:true,...(i===19?{}:{latency_ms:2})}
  ]);
  const path = Analysis.analyzeSlice({nodes,edges},{mode:'path',anchorId:'root',targetId:'end'});
  assert.ok(path.truncated && path.hasUnmeasuredHop);
  assert.equal(path.measuredLatencyMs,null);
  assert.equal(path.hops.length,16);
  assert.equal(path.edgeIds.size,40);
  edges.push({id:'join',source:'n0',target:'n1',direction:true});
  assert.equal(Analysis.analyzeSlice({nodes,edges},{mode:'downstream',anchorId:'root'}).cyclicEdgeIds.size,0);
  const link={id:'wire',source:'root',target:'end'};
  assert.equal(Analysis.analyzeSlice({nodes,edges:[link]},{mode:'upstream',anchorId:'root'}).cyclicEdgeIds.size,0);
});

test('U12: object key order is not a change, and hidden layout differences are optional', () => {
  const before=Edit.clone(showcase34), after=Edit.clone(showcase34);
  before.nodes[0].kpis=[{label:'rate',value:0}];
  after.nodes[0].kpis=[{value:0,label:'rate'}];
  after.nodes[0].labelOffset=[10,15];
  assert.equal(Analysis.diffModels(before,after).summary.total,0);
  assert.equal(Analysis.diffModels(before,after,{ignoreLayout:false}).summary.modified,1);
});

test('U14: deleting a binding clears dependent steps and rejects invalid atomic batches', () => {
  const raw=JSON.stringify(showcase34);
  const changed=Edit.apply(showcase34,'overview',{kind:'delete-edge',id:'e-mesh-app'});
  assert.ok(changed.sequences.every(s=>s.steps.every(t=>t.edge!=='e-mesh-app')));
  assert.deepEqual(Edit.validateImport(changed),changed);
  for(const op of [
    {kind:'update-props',targetKind:'node',id:'waf-a',patch:{label:'new',status:'other'}},
    {kind:'update-props',targetKind:'edge',id:'e-dr-sync',patch:{source:'new'}},
    {kind:'add-node',node:{id:'bad',type:'fake'}},
    {kind:'add-edge',edge:{id:'bad',source:'mesh-gw',target:'no-node'}},
    {kind:'add-group',group:{id:'bad',w:-1}}
  ]) {
    assert.throws(()=>Edit.apply(showcase34,'overview',op));
    assert.equal(JSON.stringify(showcase34),raw);
  }
});

test('U15: all icon types, enum sets, nested views and contract boundaries', () => {
  const p=schema.properties, n=p.nodes.items.properties;
  assert.equal(Scene.iconTypes.length,33);
  assert.deepEqual(new Set(n.type.enum),new Set(Scene.iconTypes));
  for (const key of ['edges','groups','nodes']) assert.deepEqual(p[key].items.properties.plane.enum,Scene.planeIds);
  for (const [key,valid] of Object.entries({projection_mode:Scene.projectionModes,style_preset:Scene.presetIds,
      icon_palette:Scene.paletteIds,routing_mode:Scene.routingModes})) {
    for(const v of valid) Edit.validateImport({...showcase34,[key]:v});
    assert.throws(()=>Edit.validateImport({...showcase34,[key]:'unlisted'}));
  }
  for(const type of Scene.iconTypes) {
    const m=Edit.clone(showcase34);m.nodes[0].type=type;Edit.validateImport(m);
  }
  for(const mutate of [
    m=>m.nodes[0].type='fake',m=>m.nodes[0].layer=3,m=>m.nodes[0].u_start=1.5,
    m=>m.edges[0].semantics='fake',m=>m.edges[0].status='fake',m=>m.edges[0].direction='fake',
    m=>m.edges[0].source=m.edges[0].target,m=>m.edges[0].loss_pct=101,m=>m.edges[0].latency_ms=-1,
    m=>m.sequences[0].steps[0].fault_cut=1,m=>m.sequences[0].steps[0].note='x'.repeat(501),
    m=>delete m.sequences[0].label,m=>m.sequences.push(m.sequences[0]),
    m=>m.views={overview:{nodes:m.nodes.map(n=>({...n,status:'unknown'}))}},
    m=>m.groups[0].parent=m.groups[1].id,m=>m.nodes[0].group='missing'
  ]) {
    const m=Edit.clone(showcase34); mutate(m); assert.throws(()=>Edit.validateImport(m));
  }
  for (const legacy of v2Scenes) Edit.validateImport(legacy);
  assert.equal(Analysis.lodLevelForZoom(.55),'standard');
  assert.equal(Analysis.lodLevelForZoom(1.25),'standard');
});

const outDir = path.join(root, 'outputs/Topology_V3_Phase34/verification');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'phase34-checks.json'), JSON.stringify({ passed: true, checks }, null, 2) + '\n');
console.log(JSON.stringify({ passed: true, checks: checks.length }));
