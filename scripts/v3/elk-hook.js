/* Optional build-time ELK.js layout hook (Decision D2).
 * Keeps browser offline HTML 100% zero-dependency. If `elkjs` is installed locally in Node,
 * lays out unpinned nodes with ELK layered/orthogonal algorithm while strictly honoring
 * `pinned: true` / `locked: true` coordinates. Otherwise falls back cleanly to built-in
 * zero-dependency `TopologyV3Routing.materializeSmartRoutes`.
 */
'use strict';

function loadElk() {
  try {
    return require('elkjs');
  } catch {
    return null;
  }
}

async function applyBuildLayout(scene, options = {}) {
  const mode = options.layout || 'none';
  if (mode === 'curated') return {scene: {...scene, routing_mode: 'curated'}, engine:'curated', usedElk:false};
  if (!mode || mode === 'none') {
    return { scene, engine: 'curated', usedElk: false };
  }
  const Scene = options.Scene;
  const Edit = options.Edit;
  const Routing = options.Routing;
  const out = Edit.clone(scene);
  out.routing_mode = 'smart';

  if (mode === 'elk' || mode === 'elk-strict') {
    const ELK = loadElk();
    if (!ELK) {
      if (mode === 'elk-strict') {
        throw Error('Optional dependency `elkjs` is not installed; install elkjs or use --layout smart.');
      }
      // Graceful fallback to zero-dependency built-in smart router
      for (const view of ['overview', ...(out.views?.engineering ? ['engineering'] : [])]) {
        const m = Edit.materialize(out, view);
        Routing.materializeSmartRoutes(m, Edit.objects(m), { endpoint: Scene.endpoint, center: (id, objs) => { const n = objs.get(id); return { x: n.x + (n.w || 0) / 2, y: n.y + (n.h || 0) / 2 }; } });
      }
      return { scene: out, engine: 'smart-fallback', usedElk: false, note: 'elkjs not installed; used built-in zero-dependency smart router.' };
    }

    const elk = new ELK();
    for (const view of ['overview', ...(out.views?.engineering ? ['engineering'] : [])]) {
      const m = Edit.materialize(out, view);
      const pinnedIds = new Set(m.nodes.filter(n => n.pinned || n.locked || n.position_locked).map(n => n.id));
      const graph = {
        id: out.id + '-' + view,
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'RIGHT',
          'elk.edgeRouting': 'ORTHOGONAL',
          'elk.spacing.nodeNode': '48',
          'elk.layered.spacing.nodeNodeBetweenLayers': '96'
        },
        children: m.nodes.map(n => {
          const fp = Scene.nodeFootprint(n, out.style_preset);
          return {
            id: n.id,
            width: fp.w,
            height: fp.h,
            ...(pinnedIds.has(n.id) ? { x: n.x - fp.w / 2, y: n.y - fp.h / 2, layoutOptions: { 'elk.position': `(${n.x - fp.w / 2},${n.y - fp.h / 2})` } } : {})
          };
        }),
        edges: m.edges.filter(e => !e.base_edge && e.geometry !== 'ring' && m.nodes.some(n=>n.id===e.source) && m.nodes.some(n=>n.id===e.target)).map(e => ({
          id: e.id,
          sources: [e.source],
          targets: [e.target]
        }))
      };
      const laidOut = await elk.layout(graph);
      for (const child of laidOut.children || []) {
        const node = m.nodes.find(n => n.id === child.id);
        if (!node || pinnedIds.has(node.id)) continue; // Strict pin contract!
        node.x = Math.round(child.x + child.width / 2);
        node.y = Math.round(child.y + child.height / 2);
      }
      Routing.materializeSmartRoutes(m, Edit.objects(m), { endpoint: Scene.endpoint, center: (id, objs) => { const n = objs.get(id); return { x: n.x + (n.w || 0) / 2, y: n.y + (n.h || 0) / 2 }; } });
    }
    return { scene: out, engine: 'elk', usedElk: true };
  }

  if (mode === 'smart') {
    for (const view of ['overview', ...(out.views?.engineering ? ['engineering'] : [])]) {
      const m = Edit.materialize(out, view);
      Routing.materializeSmartRoutes(m, Edit.objects(m), { endpoint: Scene.endpoint, center: (id, objs) => { const n = objs.get(id); return { x: n.x + (n.w || 0) / 2, y: n.y + (n.h || 0) / 2 }; } });
    }
    return { scene: out, engine: 'smart', usedElk: false };
  }

  throw Error('Unsupported --layout mode: ' + mode + ' (expected curated | smart | elk | elk-strict)');
}

module.exports = { loadElk, applyBuildLayout };
