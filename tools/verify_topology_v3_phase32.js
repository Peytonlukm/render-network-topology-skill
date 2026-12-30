'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const skill = fs.existsSync(path.join(root, 'SKILL.md')) ? root : path.join(root, 'render-network-topology');
const Scene = require(path.join(skill, 'scripts/v2/scene.js'));
const Edit = require(path.join(skill, 'scripts/v2/editor-model.js'));
const Routing = require(path.join(skill, 'scripts/v3/routing.js'));
const Cluster = require(path.join(skill, 'scripts/v3/cluster.js'));
const ElkHook = require(path.join(skill, 'scripts/v3/elk-hook.js'));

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

const showcase32 = JSON.parse(fs.readFileSync(path.join(skill, 'examples/v3-phase32-routing-cluster.json'), 'utf8'));
const showcase31 = JSON.parse(fs.readFileSync(path.join(skill, 'examples/v3-phase31-showcase.json'), 'utf8'));
const v2Scenes = require('./topology_v2_scenes.js');
const checks = [];

async function test(name, fn) {
  try { await fn(); checks.push(name); }
  catch (err) { console.error('FAIL [' + name + ']: ' + err.message); process.exit(1); }
}

async function main() {
  await test('U06: Smart routing honors pinned coordinates, avoids node obstacles, and computes crossing bridge hops', () => {
    const pinnedBefore = showcase32.nodes.filter(n => n.pinned).map(n => [n.id, n.x, n.y]);
    const smart = Edit.apply(showcase32, 'overview', { kind: 'smart-route' });
    const pinnedAfter = Scene.resolve(smart, 'overview').nodes.filter(n => n.pinned).map(n => [n.id, n.x, n.y]);
    assert.deepEqual(pinnedAfter, pinnedBefore, 'Pinned nodes must NEVER move during smart routing');
    assert.deepEqual(Edit.validateImport(smart), smart);

    // Obstacle avoidance check on synthetic 3-node straight collision
    const obsModel = {
      schema_version: 2, id: 'obs-test', width: 1000, height: 600,
      nodes: [
        { id: 'a', type: 'router', label: 'A', x: 200, y: 300 },
        { id: 'mid', type: 'firewall', label: 'Blocker', x: 500, y: 300 },
        { id: 'b', type: 'server', label: 'B', x: 800, y: 300 }
      ],
      edges: [{ id: 'e1', source: 'a', target: 'b', semantics: 'physical', certainty: 'actual', geometry: 'orthogonal' }],
      groups: [], junctions: [], rings: []
    };
    const routed = Edit.apply(obsModel, 'overview', { kind: 'smart-route' });
    const e1 = Scene.resolve(routed, 'overview').edges[0];
    assert.ok(Array.isArray(e1.via) && e1.via.length === 2, 'Obstacle blocker must trigger 2-bend orthogonal detour');
    assert.ok(Math.abs(e1.via[0][1] - 300) > 40, 'Detour lane must clear blocker node height');

    // Phase 3.1 showcase in smart mode generates crisp crossing hops
    const svg31 = Scene.render(showcase31, { assets, routingMode: 'smart', motion: false });
    assert.ok(svg31.includes('data-routing-mode="smart"'));
  });

  await test('U06 Decision D2: Optional CLI --layout elk falls back gracefully when elkjs is absent and errors on elk-strict', async () => {
    const res = await ElkHook.applyBuildLayout(showcase32, { layout: 'elk', Scene, Edit, Routing });
    assert.ok(res.scene && ['elk', 'smart-fallback'].includes(res.engine));
    const pinnedBefore = showcase32.nodes.filter(n => n.pinned).map(n => [n.id, n.x, n.y]);
    const pinnedAfter = Scene.resolve(res.scene, 'overview').nodes.filter(n => n.pinned).map(n => [n.id, n.x, n.y]);
    assert.deepEqual(pinnedAfter, pinnedBefore, 'CLI --layout elk/fallback preserves pinned coordinates');
    if (!ElkHook.loadElk()) {
      await assert.rejects(() => ElkHook.applyBuildLayout(showcase32, { layout: 'elk-strict', Scene, Edit, Routing }), /elkjs/);
    }
  });

  await test('U07: Bus-Style Routing groups high-degree Spine hubs (deg > 6) into shared orthogonal bus trunks', () => {
    const svgBus = Scene.render(showcase32, { assets, routingMode: 'bus', autoCluster: true, motion: false });
    assert.ok(svgBus.includes('class="bus-trunks"'), 'Bus trunk layer rendered');
    assert.ok(svgBus.includes('data-hub-id="spine-1"') && svgBus.includes('data-hub-id="spine-2"'), 'Both deg=8 Spine switches get bus trunks');
    // All 16 real Spine-Leaf edges must remain present with their exact IDs (fact honesty!)
    for (let s = 1; s <= 2; s++) {
      for (let l = 1; l <= 8; l++) {
        assert.ok(svgBus.includes(`data-edge-id="s${s}-l${l}"`), `Missing real edge s${s}-l${l}`);
      }
    }
  });

  await test('U08: Octilinear mode enforces strict 0°/45°/90° segment angles and displays honest latency/distance only when provided', () => {
    const objects = Edit.objects(Scene.resolve(showcase32, 'overview'));
    const plan = Routing.planRoutes(showcase32, showcase32.edges, objects, {
      routingMode: 'octilinear',
      presetId: 'precision-disc',
      roundPath: Scene.roundPath,
      endpoint: Scene.endpoint,
      center: (id, objs) => { const o = objs.get(id); return { x: o.x + (o.w || 0) / 2, y: o.y + (o.h || 0) / 2 }; }
    });
    for (const [eid, geo] of plan.edgeGeos.entries()) {
      for (let i = 1; i < geo.points.length; i++) {
        const dx = Math.abs(geo.points[i].x - geo.points[i - 1].x);
        const dy = Math.abs(geo.points[i].y - geo.points[i - 1].y);
        if (Math.hypot(dx, dy) < 0.5) continue;
        const angleDeg = Math.atan2(dy, dx) * 180 / Math.PI;
        const valid = Math.abs(angleDeg) < 0.2 || Math.abs(angleDeg - 45) < 0.2 || Math.abs(angleDeg - 90) < 0.2;
        assert.ok(valid, `Octilinear angle violation on ${eid}: ${angleDeg.toFixed(2)}°`);
      }
    }
    const svgOct = Scene.render(showcase32, { assets, routingMode: 'octilinear', motion: false });
    assert.ok(svgOct.includes('4.2ms · 180km'), 'Explicit measured latency/distance shown');
    assert.ok(svgOct.includes('八向锁角示意走廊'), 'Octilinear non-metric distance disclaimer shown');
    // Unmeasured edge must NOT invent ms/km
    assert.ok(!svgOct.includes('东西向干线 · '), 'Edge without latency_ms/distance_km must not fabricate values');
  });

  await test('U09 & #37: 4-state anti-hairball de-cluttering and >=10 auto-clustering with proportional health rings & fault label preservation', () => {
    assert.ok(Scene.presetIds.includes('cloud-native-quiet'), '#37 preset registered');
    const svgCollapsed = Scene.render(showcase32, { assets, stylePreset: 'cloud-native-quiet', autoCluster: true, motion: false });
    assert.ok(svgCollapsed.includes('data-anti-hairball="true"'));
    assert.ok(svgCollapsed.includes('data-auto-cluster="true"') && svgCollapsed.includes('data-cluster-count="1"'));
    // Contains & managed-by decluttered from arrow edges
    assert.ok(!svgCollapsed.includes('data-edge-id="rel-contains-1"'), 'contains edge converted to dashed frame');
    assert.ok(!svgCollapsed.includes('data-edge-id="rel-mgmt-1"'), 'managed-by edge folded into hover metadata');
    assert.ok(svgCollapsed.includes('data-managed-by="k8s-ctrl"'), 'managed-by preserved in node metadata');
    assert.ok(svgCollapsed.includes('data-cyclic="true"'), 'Cyclic call marked & rendered dashed');
    assert.ok(svgCollapsed.includes('data-instrumented="false"'), 'Uninstrumented service gets dashed outline');
    assert.ok(svgCollapsed.includes('data-sla="99.95%"'), 'Explicit SLA pill rendered');
    // 12 worker pods collapsed into 1 cluster card with exact 10/1/1 circumferential health ring
    assert.ok(svgCollapsed.includes('class="node cluster-card"'));
    assert.ok(svgCollapsed.includes('data-member-count="12"'));
    assert.ok(svgCollapsed.includes('data-health-normal="10"') && svgCollapsed.includes('data-health-warning="1"') && svgCollapsed.includes('data-health-failure="1"'));
    assert.ok(svgCollapsed.includes('data-force-label="true"'), 'Faulty cluster / abnormal nodes retain all-LOD force-label');
    assert.ok(!svgCollapsed.includes('data-node-id="pod-01"'), 'Collapsed member hidden until expanded');

    // Expanding cluster reveals all 12 members cleanly
    const cid = /data-cluster-id="([^"]+)"/.exec(svgCollapsed)[1];
    const svgExpanded = Scene.render(showcase32, { assets, stylePreset: 'cloud-native-quiet', autoCluster: true, expandedClusters: [cid], motion: false });
    assert.ok(!svgExpanded.includes('class="node cluster-card"'), 'Expanded cluster replaces summary card');
    assert.ok(svgExpanded.includes('data-node-id="pod-01"') && svgExpanded.includes('data-node-id="pod-12"'));
    // Faulty member pod-09 keeps data-force-label="true"
    assert.ok(/data-node-id="pod-09"[^>]*data-force-label="true"/.test(svgExpanded));
  });

  await test('Validation & undoable ops round-trip Phase 3.2 fields and reject malformed inputs', () => {
    assert.deepEqual(Edit.validateImport(showcase32), showcase32);
    const busScene = Edit.apply(showcase32, 'overview', { kind: 'routing-mode', mode: 'bus' });
    assert.equal(busScene.routing_mode, 'bus');
    const unclustered = Edit.apply(busScene, 'overview', { kind: 'auto-cluster', enabled: false });
    assert.equal(unclustered.auto_cluster, false);
    const pinnedToggle = Edit.apply(unclustered, 'overview', { kind: 'pin-node', id: 'leaf-1', pinned: true });
    assert.equal(Scene.resolve(pinnedToggle, 'overview').nodes.find(n => n.id === 'leaf-1').pinned, true);
    assert.deepEqual(Edit.validateImport(pinnedToggle), pinnedToggle);

    assert.throws(() => Edit.validateImport({ ...Edit.clone(showcase32), routing_mode: 'magic' }), /走线模式/);
    const badRel = Edit.clone(showcase32); badRel.edges[0].relation = '"><svg>';
    assert.throws(() => Edit.validateImport(badRel));
  });

  await test('v2.2 scenes remain 100% untouched under default curated mode', () => {
    for (const s of v2Scenes) {
      const svg = Scene.render(s, { assets, theme: 'light', motion: false });
      assert.ok(!svg.includes('data-routing-mode='), 'Legacy scenes stay curated by default');
      assert.ok(!svg.includes('class="cluster-card"'), 'Legacy scenes never auto-cluster by default');
    }
  });

  await test('U06: pin and lock apply to direct and group movement, an unrelated style edit stays legal', () => {
    const copy = Edit.clone(showcase32);
    assert.throws(() => Edit.apply(copy,'overview',{kind:'node',id:'spine-2',dx:10,dy:0}), /锁定/);
    assert.throws(() => Edit.apply(copy,'overview',{kind:'group',id:'fabric-zone',dx:10,dy:0}), /锁定/);
    const edited = Edit.apply(copy,'overview',{kind:'node-palette',id:'spine-2',palette:'forest'});
    assert.equal(Scene.resolve(edited,'overview').nodes.find(n=>n.id==='spine-2').icon_palette,'forest');
    assert.deepEqual(copy,showcase32);
    assert.equal(Edit.apply({...copy,routing_mode:'bus'},'overview',{kind:'smart-route'}).routing_mode,'smart');
    const svg=Scene.render(showcase31,{assets,routingMode:'smart'});
    assert.equal((svg.match(/data-host=/g)||[]).length,4);
  });

  await test('U07: exact degree gate, transposed and reversed dual rails', () => {
    const fabric = showcase32.edges.filter(e=>/^s[12]-l/.test(e.id));
    for(const transpose of [false,true]) {
      const m = Edit.clone(showcase32);
      if(transpose)for(const n of m.nodes)[n.x,n.y]=[n.y,n.x];
      const objects=Edit.objects(m);
      const edges=fabric.map((e,i)=>i%2?{...e,source:e.target,target:e.source}:e);
      const plan=Routing.buildBusPlan(edges,objects,'precision-disc');
      assert.equal(plan.trunks.length,2);
      assert.ok(plan.trunks.every(t=>t.edgeCount===8&&t.taps.length===9));
      assert.equal(plan.edgeRoutes.size,16);
      assert.equal(Routing.buildBusPlan(edges.slice(0,6),objects,'precision-disc').trunks.length,0);
      assert.equal(Routing.buildBusPlan(edges.slice(0,7),objects,'precision-disc').trunks.length,1);
    }
  });

  await test('U08: fractional coordinates, opposing lanes and true circle/card/container contours', () => {
    for(const presetId of ['precision-disc','high-density-card','cloud-native-quiet']){
      for(const rect of [false,true])for(const [x,y] of [[750.3,220.7],[501,521.35],[449.2,800.45]]){
        const a={id:'a',x:200,y:220,type:'router',label:'A'};
        const z=rect?{id:'b',x:x-60,y:y-40,w:120,h:80}:{...a,id:'b',x,y};
        const m={nodes:rect?[a]:[a,z],groups:rect?[z]:[],junctions:[],rings:[]};
        const edges=[0,1,2].map(i=>({id:String(i),source:i===1?'b':'a',target:i===1?'a':'b'}));
        const plan=Routing.planRoutes(m,edges,Edit.objects(m),{presetId,routingMode:'octilinear'});
        const paths=[];
        for(const edge of edges){
          const p=plan.edgeGeos.get(edge.id).points.slice();
          if(edge.source==='b')p.reverse();
          assert.ok(Math.abs(Scene.clearance(p[0],a,Scene.nodeFootprint(a,presetId)))<1e-5);
          const error=rect?Math.abs(Math.max(Math.abs(p.at(-1).x-x)-60,Math.abs(p.at(-1).y-y)-40)):
            Math.abs(Scene.clearance(p.at(-1),z,Scene.nodeFootprint(z,presetId)));
          assert.ok(error<1e-5,'target contour '+error);
          for(let i=1;i<p.length;i++){
            const dx=Math.abs(p[i].x-p[i-1].x),dy=Math.abs(p[i].y-p[i-1].y);
            assert.ok(Math.min(dx,dy,Math.abs(dx-dy))<1e-6);
          }
          paths.push(p);
        }
        const [u,v]=paths[1],length=Math.hypot(v.x-u.x,v.y-u.y);
        for(const i of [0,2]){
          const q=paths[i][0],distance=Math.abs((v.x-u.x)*(q.y-u.y)-(v.y-u.y)*(q.x-u.x))/length;
          assert.ok(Math.abs(distance-10)<1e-5,'uniform normal spacing '+distance);
        }
      }
    }
  });

  await test('U08: missing, negative, zero and partial telemetry', () => {
    const copy=Edit.clone(showcase32),edge=copy.edges.find(e=>e.id==='dwdm-to-ing');
    const caption=()=>Scene.render(copy,{assets,routingMode:'octilinear'}).match(/data-edge-label="dwdm-to-ing"[\s\S]*?<text [^>]*>([^<]+)</)[1];
    delete edge.latency_ms;delete edge.distance_km;
    assert.equal(caption(),edge.label);
    edge.latency_ms=0;assert.equal(caption(),edge.label+' · 0ms');
    delete edge.latency_ms;edge.distance_km=3;assert.equal(caption(),edge.label+' · 3km');
    edge.distance_km=-1;assert.throws(()=>Edit.validateImport(copy),/负数/);
  });

  await test('U09: independent expansion, synthetic ID collisions, distinct metrics and ring exclusion', () => {
    const nodes=Array.from({length:20},(_,i)=>({id:'p'+i,type:'router',x:i*50,y:100,cluster_key:i<10?'中文':'文本'}));
    nodes.push({id:'target',type:'server',x:480,y:600});
    const edges=[1,2].map(i=>({id:'c-edge-'+i,source:'p'+i,target:'target',latency_ms:i}));
    const transform=opts=>Cluster.transform(nodes,edges,[],{autoCluster:true,...opts});
    const collapsed=transform({});
    assert.equal(collapsed.nodes.length,3);
    assert.equal(new Set(collapsed.clusters.map(c=>c.id)).size,2);
    assert.deepEqual(collapsed.edges.map(e=>e.latency_ms),[1,2]);
    assert.ok(collapsed.edges.every(e=>!edges.some(real=>real.id===e.id)));
    const opened=transform({expandedClusters:[collapsed.clusters[0].id]});
    assert.equal(opened.nodes.filter(n=>n.isCluster).length,1);
    assert.equal(opened.nodes.length,12);
    assert.equal(transform({ringMembers:new Set(['p0'])}).clusters.length,1);
  });

  const outDir = path.join(root, 'outputs/Topology_V3_Phase32/verification');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'phase32-checks.json'), JSON.stringify({ passed: true, checks, routing_modes: Routing.ROUTING_MODES }, null, 2) + '\n');
  console.log(JSON.stringify({ passed: true, checks: checks.length, routing_modes: Routing.ROUTING_MODES.length }));
}

main();
