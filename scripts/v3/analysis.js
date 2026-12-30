/* Topology V3 Workbench Analysis, Sequence Flows, Semantic Diff, C4 Hierarchy & URL Snapshot Engine (Phase 3.4: U11–U15, #22).
 * Pure deterministic graph logic; zero external dependencies; runs identically in Node and offline browser HTML.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TopologyV3Analysis = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const SLICE_MODES = Object.freeze(['none', 'upstream', 'downstream', 'path']);

  function baseEdges(model) {
    return (model?.edges || []).filter(e => !e.base_edge);
  }

  /* =========================================================================
   * U11: Upstream Root-Cause Slice, Downstream Blast Radius & Shortest Path
   * Preserves canonical node & edge IDs across 2D Topology and all 5 projections.
   * Anchor node is NEVER filtered out (Dynatrace invariant).
   * ========================================================================= */
  function analyzeSlice(model, opts = {}) {
    const mode = SLICE_MODES.includes(opts.mode) ? opts.mode : 'none';
    const anchorId = opts.anchorId || '';
    const targetId = opts.targetId || '';
    const nodes = model?.nodes || [];
    const edges = baseEdges(model);
    const nodeMap = new Map(nodes.map(n => [n.id, n]));

    const empty = {
      mode: 'none', anchorId: '', targetId: '',
      nodeIds: new Set(), edgeIds: new Set(), cyclicEdgeIds: new Set(),
      depthByNode: new Map(), hops: [], measuredLatencyMs: null, hasUnmeasuredHop: false,
      abnormalNodes: []
    };
    if (mode === 'none' || !anchorId || !nodeMap.has(anchorId)) return empty;

    const outAdj = new Map(nodes.map(n => [n.id, []]));
    const inAdj = new Map(nodes.map(n => [n.id, []]));
    for (const e of edges) {
      if (!nodeMap.has(e.source) || !nodeMap.has(e.target) || e.source === e.target) continue;
      if (e.direction === 'backward' || e.direction === 'reverse') {
        outAdj.get(e.target).push({ to: e.source, edge: e });
        inAdj.get(e.source).push({ to: e.target, edge: e });
      } else if (e.direction === 'forward' || e.direction === true) {
        outAdj.get(e.source).push({ to: e.target, edge: e });
        inAdj.get(e.target).push({ to: e.source, edge: e });
      } else {
        // Undirected physical/logical link is traversable in both directions
        outAdj.get(e.source).push({ to: e.target, edge: e });
        outAdj.get(e.target).push({ to: e.source, edge: e });
        inAdj.get(e.source).push({ to: e.target, edge: e });
        inAdj.get(e.target).push({ to: e.source, edge: e });
      }
    }

    const nodeIds = new Set([anchorId]);
    const edgeIds = new Set();
    const cyclicEdgeIds = new Set();
    const depthByNode = new Map([[anchorId, 0]]);

    if (mode === 'upstream' || mode === 'downstream') {
      const adj = mode === 'upstream' ? inAdj : outAdj;
      const queue = [anchorId];
      while (queue.length) {
        const u = queue.shift();
        const du = depthByNode.get(u);
        for (const { to, edge } of adj.get(u) || []) {
          edgeIds.add(edge.id);
          if (!depthByNode.has(to)) {
            depthByNode.set(to, du + 1);
            nodeIds.add(to);
            queue.push(to);
          }
        }
      }
      // A lateral BFS edge can be a DAG join. Mark only explicit cycles
      // and DFS back edges, skipping the return along an undirected tree edge.
      const seen = new Set(), active = new Set();
      function visit(u, incoming) {
        seen.add(u); active.add(u);
        for (const { to, edge } of adj.get(u)) {
          if (edge.id === incoming) continue;
          if (edge.cyclic || active.has(to)) cyclicEdgeIds.add(edge.id);
          if (!seen.has(to)) visit(to, edge.id);
        }
        active.delete(u);
      }
      visit(anchorId);
      const abnormalNodes = [...nodeIds].map(id => nodeMap.get(id)).filter(n => n && ['failure', 'alert', 'warning'].includes(n.status));
      return {
        mode, anchorId, targetId: '', nodeIds, edgeIds, cyclicEdgeIds, depthByNode,
        hops: [], measuredLatencyMs: null, hasUnmeasuredHop: false, abnormalNodes
      };
    }

    // mode === 'path': Shortest path(s) between anchorId and targetId (supports ECMP ties)
    if (!targetId || !nodeMap.has(targetId) || targetId === anchorId) {
      return {
        mode, anchorId, targetId, nodeIds, edgeIds, cyclicEdgeIds, depthByNode,
        hops: targetId === anchorId ? [[anchorId]] : [], measuredLatencyMs: null, hasUnmeasuredHop: false,
        abnormalNodes: ['failure', 'alert', 'warning'].includes(nodeMap.get(anchorId)?.status) ? [nodeMap.get(anchorId)] : []
      };
    }

    const dist = new Map([[anchorId, 0]]);
    const parents = new Map();
    const queue = [anchorId];
    while (queue.length) {
      const u = queue.shift();
      const du = dist.get(u);
      if (dist.has(targetId) && du >= dist.get(targetId)) continue;
      for (const { to, edge } of outAdj.get(u) || []) {
        if (!dist.has(to)) {
          dist.set(to, du + 1);
          parents.set(to, [{ from: u, edge }]);
          queue.push(to);
        } else if (dist.get(to) === du + 1) {
          parents.get(to).push({ from: u, edge });
        }
      }
    }

    if (!dist.has(targetId)) {
      return {
        mode, anchorId, targetId, nodeIds, edgeIds, cyclicEdgeIds, depthByNode,
        hops: [], measuredLatencyMs: null, hasUnmeasuredHop: false,
        abnormalNodes: ['failure', 'alert', 'warning'].includes(nodeMap.get(anchorId)?.status) ? [nodeMap.get(anchorId)] : [],
        unreachable: true
      };
    }

    // Collect the full shortest-path DAG even when the displayed list is capped.
    const pending = [targetId];
    nodeIds.add(targetId);
    while (pending.length) {
      const id = pending.pop();
      depthByNode.set(id, dist.get(id));
      for (const {from, edge} of parents.get(id) || []) {
        edgeIds.add(edge.id);
        if (edge.cyclic) cyclicEdgeIds.add(edge.id);
        if (!nodeIds.has(from)) { nodeIds.add(from); pending.push(from); }
      }
    }
    // Reconstruct shortest paths (cap enumeration at 16 for huge ECMP fabrics)
    const hops = [];
    let truncated = false;
    function backtrack(curr, pathNodes, pathEdges) {
      if (hops.length >= 16) return;
      if (curr === anchorId) {
        hops.push({ nodes: [...pathNodes].reverse(), edges: [...pathEdges].reverse() });
        return;
      }
      for (const p of parents.get(curr) || []) {
        if (hops.length === 16) { truncated = true; break; }
        backtrack(p.from, [...pathNodes, p.from], [...pathEdges, p.edge]);
      }
    }
    backtrack(targetId, [targetId], []);

    // Never present one ECMP route's latency as a total across unmeasured alternatives.
    const primaryEdges = hops[0]?.edges || [];
    const hasUnmeasuredHop = edges.some(e => edgeIds.has(e.id) && !Number.isFinite(e.latency_ms));
    const measuredLatencyMs = primaryEdges.length && !hasUnmeasuredHop
      ? Number(primaryEdges.reduce((s, e) => s + e.latency_ms, 0).toFixed(3))
      : null;

    const abnormalNodes = [...nodeIds].map(id => nodeMap.get(id)).filter(n => n && ['failure', 'alert', 'warning'].includes(n.status));
    return {
      mode, anchorId, targetId, nodeIds, edgeIds, cyclicEdgeIds, depthByNode,
      hops: hops.map(h => h.nodes), truncated, synthetic: primaryEdges.some(e => e.synthetic), measuredLatencyMs, hasUnmeasuredHop, abnormalNodes, unreachable: false
    };
  }

  /* =========================================================================
   * U12 (Part A): Flows Sequential Step Playback (IcePanel / Meta DSF style)
   * ========================================================================= */
  function resolveFlowStep(model, sequenceId, stepIndex) {
    const seqs = Array.isArray(model?.sequences) ? model.sequences : [];
    const seq = seqs.find(s => s.id === sequenceId) || null;
    if (!seq || !Array.isArray(seq.steps) || !seq.steps.length) return null;
    const idx = Math.max(0, Math.min(seq.steps.length - 1, Number.isInteger(stepIndex) ? stepIndex : 0));
    const edgeMap = new Map(baseEdges(model).map(e => [e.id, e]));
    const traversedEdgeIds = new Set();
    const traversedNodeIds = new Set();
    const cutEdgeIds = new Set();
    for (let i = 0; i <= idx; i++) {
      const st = seq.steps[i];
      const e = edgeMap.get(st.edge);
      if (!e) continue;
      if (st.fault_cut) cutEdgeIds.add(e.id);
      else {
        traversedEdgeIds.add(e.id);
        traversedNodeIds.add(e.source);
        traversedNodeIds.add(e.target);
      }
    }
    const step = seq.steps[idx];
    const activeEdge = edgeMap.get(step.edge) || null;
    const reverse = step.direction === 'reverse';
    return {
      sequenceId: seq.id,
      sequenceLabel: seq.label || seq.id,
      stepIndex: idx,
      totalSteps: seq.steps.length,
      step,
      activeEdgeId: activeEdge?.id || step.edge,
      fromId: activeEdge ? (reverse ? activeEdge.target : activeEdge.source) : '',
      toId: activeEdge ? (reverse ? activeEdge.source : activeEdge.target) : '',
      direction: reverse ? 'reverse' : 'forward',
      faultCut: !!step.fault_cut,
      traversedEdgeIds,
      traversedNodeIds,
      cutEdgeIds
    };
  }

  /* =========================================================================
   * U12 (Part B): Semantic Dual-JSON Diff (excludes pure layout noise by default)
   * Distinguishes unmeasured (undefined), explicit zero (0), synthetic, and measured!
   * ========================================================================= */
  const NODE_SEMANTIC_KEYS = ['label', 'type', 'meta', 'status', 'plane', 'group', 'deployment', 'boundary_mode', 'rack_id', 'u_start', 'u_height', 'layer', 'hop_domain', 'sla', 'instrumented', 'icon_palette', 'pinned', 'no_cluster', 'span_groups', 'sparkline', 'kpis'];
  const EDGE_SEMANTIC_KEYS = ['source', 'target', 'semantics', 'role', 'status', 'certainty', 'plane', 'direction', 'presentation', 'label', 'relation', 'cyclic', 'bandwidth_gbps', 'utilization_pct', 'latency_ms', 'loss_pct', 'distance_km', 'port_a', 'port_b', 'bundle_count', 'bundle_label', 'members', 'synthetic'];
  const GROUP_SEMANTIC_KEYS = ['label', 'tag', 'note', 'kind', 'parent', 'plane', 'accent', 'dashed'];

  function stableValue(v) {
    if (v === undefined) return '__UNMEASURED__';
    return JSON.stringify(v, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, value[k]])) : value);
  }

  function diffFieldList(a, b, keys) {
    const changes = [];
    for (const k of keys) {
      if (stableValue(a[k]) !== stableValue(b[k])) {
        changes.push({ field: k, before: a[k], after: b[k] });
      }
    }
    return changes;
  }

  function diffModels(baseModel, targetModel, options = {}) {
    const ignoreLayout = options.ignoreLayout !== false;
    const nodeKeys = ignoreLayout ? NODE_SEMANTIC_KEYS : [...NODE_SEMANTIC_KEYS, 'x', 'y', 'labelOffset'];
    const edgeKeys = ignoreLayout ? EDGE_SEMANTIC_KEYS : [...EDGE_SEMANTIC_KEYS, 'geometry', 'via', 'controls', 'labelAt'];
    const groupKeys = ignoreLayout ? GROUP_SEMANTIC_KEYS : [...GROUP_SEMANTIC_KEYS, 'x', 'y', 'w', 'h'];

    function compareCollection(baseList, targetList, keys, kind) {
      const bMap = new Map((baseList || []).map(x => [x.id, x]));
      const tMap = new Map((targetList || []).map(x => [x.id, x]));
      const byId = new Map();
      const entries = [];
      for (const [id, item] of tMap.entries()) {
        if (!bMap.has(id)) {
          const rec = { kind, id, label: item.label || id, state: 'added', changes: [] };
          byId.set(id, rec); entries.push(rec);
        } else {
          const changes = diffFieldList(bMap.get(id), item, keys);
          if (changes.length) {
            const rec = { kind, id, label: item.label || id, state: 'modified', changes };
            byId.set(id, rec); entries.push(rec);
          }
        }
      }
      for (const [id, item] of bMap.entries()) {
        if (!tMap.has(id)) {
          const rec = { kind, id, label: item.label || id, state: 'removed', changes: [] };
          byId.set(id, rec); entries.push(rec);
        }
      }
      return { byId, entries };
    }

    const nDiff = compareCollection(baseModel?.nodes, targetModel?.nodes, nodeKeys, 'node');
    const eDiff = compareCollection(baseEdges(baseModel), baseEdges(targetModel), edgeKeys, 'edge');
    const gDiff = compareCollection(baseModel?.groups, targetModel?.groups, groupKeys, 'group');
    const entries = [...nDiff.entries, ...eDiff.entries, ...gDiff.entries];
    const summary = {
      added: entries.filter(x => x.state === 'added').length,
      removed: entries.filter(x => x.state === 'removed').length,
      modified: entries.filter(x => x.state === 'modified').length,
      total: entries.length,
      ignoreLayout
    };
    return { summary, nodes: nDiff.byId, edges: eDiff.byId, groups: gDiff.byId, entries };
  }

  /* =========================================================================
   * U13 / #22: Multi-Level Semantic Zoom (LOD) & C4 Hierarchy Breadcrumbs
   * ========================================================================= */
  function lodLevelForZoom(zoom) {
    const z = Number(zoom) || 1;
    if (z < 0.55) return 'coarse';
    if (z > 1.25) return 'detail';
    return 'standard';
  }

  function buildC4Tree(model) {
    const groups = model?.groups || [];
    const nodes = model?.nodes || [];
    const gMap = new Map(groups.map(g => [g.id, { ...g, children: [], nodes: [] }]));
    const roots = [];
    for (const g of gMap.values()) {
      if (g.parent && gMap.has(g.parent)) gMap.get(g.parent).children.push(g);
      else roots.push(g);
    }
    for (const n of nodes) {
      if (n.group && gMap.has(n.group)) gMap.get(n.group).nodes.push(n);
    }
    return { roots, map: gMap };
  }

  function resolveC4Scope(model, scopeGroupId) {
    const groups = model?.groups || [];
    const nodes = model?.nodes || [];
    const gMap = new Map(groups.map(g => [g.id, g]));
    if (!scopeGroupId || !gMap.has(scopeGroupId)) {
      return {
        scopeId: '',
        breadcrumb: [{ id: '', label: 'Global 全局', level: 0 }],
        childScopes: groups.filter(g => !g.parent).map(g => ({ id: g.id, label: g.label || g.id })),
        groupIds: new Set(groups.map(g => g.id)),
        nodeIds: new Set(nodes.map(n => n.id)),
        bounds: { x: 0, y: 0, w: model?.width || 1600, h: model?.height || 1000 }
      };
    }

    // Build breadcrumb chain up to Global
    const chain = [];
    const seen = new Set();
    let cur = scopeGroupId;
    while (cur && gMap.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      const g = gMap.get(cur);
      chain.unshift({ id: g.id, label: g.label || g.id });
      cur = g.parent;
    }
    const breadcrumb = [{ id: '', label: 'Global 全局', level: 0 }, ...chain.map((c, i) => ({ ...c, level: i + 1 }))];

    // Collect descendant groups and contained nodes
    const groupIds = new Set([scopeGroupId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const g of groups) {
        if (g.parent && groupIds.has(g.parent) && !groupIds.has(g.id)) {
          groupIds.add(g.id); changed = true;
        }
      }
    }
    const nodeIds = new Set(nodes.filter(n => n.group && groupIds.has(n.group)).map(n => n.id));
    const childScopes = groups.filter(g => g.parent === scopeGroupId).map(g => ({ id: g.id, label: g.label || g.id }));
    const g = gMap.get(scopeGroupId);
    return {
      scopeId: scopeGroupId,
      breadcrumb,
      childScopes,
      groupIds,
      nodeIds,
      bounds: { x: g.x, y: g.y, w: g.w, h: g.h }
    };
  }

  /* =========================================================================
   * U15: Unified URL Snapshot Encoder / Decoder
   * ========================================================================= */
  function encodeWorkbenchParams(wb, params) {
    if (!wb || !params) return params;
    if (wb.sliceMode && wb.sliceMode !== 'none' && wb.sliceAnchor) {
      params.set('slice', wb.sliceMode);
      params.set('anchor', wb.sliceAnchor);
      if (wb.sliceMode === 'path' && wb.sliceTarget) params.set('target', wb.sliceTarget);
    }
    if (wb.sequenceId) {
      params.set('seq', wb.sequenceId);
      if (Number.isInteger(wb.stepIndex) && wb.stepIndex > 0) params.set('step', String(wb.stepIndex));
    }
    if (wb.scopeId) params.set('scope', wb.scopeId);
    if (Number.isFinite(wb.zoom) && Math.abs(wb.zoom - 1) > 0.005) params.set('zoom', String(Math.round(wb.zoom * 100) / 100));
    if (wb.open) params.set('drawer', '1');
    if (wb.minimap) params.set('minimap', '1');
    return params;
  }

  function decodeWorkbenchParams(params) {
    const sliceMode = SLICE_MODES.includes(params.get('slice')) ? params.get('slice') : 'none';
    const zoomRaw = Number(params.get('zoom'));
    const stepRaw = Number(params.get('step'));
    return {
      sliceMode,
      sliceAnchor: params.get('anchor') || '',
      sliceTarget: params.get('target') || '',
      sequenceId: params.get('seq') || '',
      stepIndex: Number.isInteger(stepRaw) && stepRaw >= 0 ? stepRaw : 0,
      scopeId: params.get('scope') || '',
      zoom: Number.isFinite(zoomRaw) && zoomRaw >= 0.35 && zoomRaw <= 1.75 ? zoomRaw : 1,
      minimap: params.get('minimap') === '1'
    };
  }

  return {
    SLICE_MODES,
    analyzeSlice,
    resolveFlowStep,
    diffModels,
    lodLevelForZoom,
    buildC4Tree,
    resolveC4Scope,
    encodeWorkbenchParams,
    decodeWorkbenchParams
  };
});
