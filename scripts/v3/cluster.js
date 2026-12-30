/* Topology V3 Anti-Hairball & Auto-Clustering Engine (U09 & #37 cloud-native-quiet).
 * Implements New Relic 4-state de-cluttering (calls -> arrows, contains -> dashed frames,
 * managed-by -> hover metadata, health/SLA -> corner overlays without green normal dots)
 * and >=10 homogeneous node auto-clustering with proportional circumferential health rings.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TopologyV3Cluster = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_CLUSTER_THRESHOLD = 10;

  function severityRank(status) {
    if (status === 'failure' || status === 'alert') return 3;
    if (status === 'warning') return 2;
    if (status === 'standby') return 1;
    return 0;
  }

  function worstStatus(counts) {
    if (counts.failure > 0) return 'failure';
    if (counts.warning > 0) return 'warning';
    return 'normal';
  }

  // Detect mutual/back edges in directed call graphs so cyclic calls render dashed (OBS-04 / OBS-10).
  function detectCyclicEdgeIds(edges) {
    const cyclic = new Set();
    const adj = new Map();
    for (const e of edges) {
      if (e.base_edge) continue;
      if (e.cyclic) cyclic.add(e.id);
      if (e.source === e.target) { cyclic.add(e.id); continue; }
      if (!e.direction) continue;
      const list = adj.get(e.source) || [];
      list.push(e);
      adj.set(e.source, list);
    }
    // Simple back-edge DFS
    const state = new Map(); // 0=unvisited, 1=visiting, 2=done
    function dfs(u) {
      state.set(u, 1);
      for (const e of adj.get(u) || []) {
        const v = e.target;
        const st = state.get(v) || 0;
        if (st === 1) cyclic.add(e.id);
        else if (st === 0) dfs(v);
      }
      state.set(u, 2);
    }
    for (const u of adj.keys()) {
      if (!state.get(u)) dfs(u);
    }
    return cyclic;
  }

  // Transform visible nodes & edges under U09 4-state de-cluttering and >=10 auto-clustering.
  function transform(visibleNodes, visibleEdges, visibleGroups, options = {}) {
    const antiHairball = !!options.antiHairball;
    const autoCluster = !!options.autoCluster;
    const threshold = Number.isInteger(options.clusterThreshold) && options.clusterThreshold >= 2
      ? options.clusterThreshold
      : DEFAULT_CLUSTER_THRESHOLD;
    const expanded = new Set(Array.isArray(options.expandedClusters) ? options.expandedClusters : options.expandedClusters ? [...options.expandedClusters] : []);

    const managedByMap = new Map(); // nodeId -> [{ managerId, edgeId, label }]
    const declutteredEdges = [];
    let workingEdges = visibleEdges;

    // 1. New Relic 4-state de-cluttering (when antiHairball active)
    if (antiHairball) {
      const kept = [];
      for (const e of visibleEdges) {
        if (e.relation === 'contains') {
          declutteredEdges.push({ id: e.id, relation: 'contains', source: e.source, target: e.target });
          continue; // Represented by dashed nested containment frame instead of hairball arrow
        }
        if (e.relation === 'managed-by') {
          declutteredEdges.push({ id: e.id, relation: 'managed-by', source: e.source, target: e.target });
          const targetList = managedByMap.get(e.source) || [];
          targetList.push({ managerId: e.target, edgeId: e.id, label: e.label || 'managed-by' });
          managedByMap.set(e.source, targetList);
          continue; // Folded into hover popover / tooltip metadata
        }
        kept.push(e);
      }
      workingEdges = kept;
    }

    const cyclicEdgeIds = antiHairball ? detectCyclicEdgeIds(workingEdges) : new Set();

    // 2. Auto-clustering (>=10 homogeneous nodes in same group & type/cluster_key)
    const clusters = [];
    let finalNodes = visibleNodes;
    let finalEdges = workingEdges;

    if (autoCluster) {
      const used=new Set([...visibleNodes,...visibleGroups,...visibleEdges].map(n=>n.id));
      function unique(base){
        let id=base,i=1;
        while(used.has(id))id=base+'-'+(++i);
        used.add(id);return id;
      }
      const buckets = new Map();
      for (const n of visibleNodes) {
        // Never absorb pinned/cross-boundary/ring nodes into automatic clusters.
        if (n.pinned || n.locked || n.position_locked || options.ringMembers?.has(n.id) || n.boundary_mode || n.no_cluster) continue;
        const key = `${n.group || '__root__'}::${n.cluster_key || n.type}`;
        const list = buckets.get(key) || [];
        list.push(n);
        buckets.set(key, list);
      }

      const memberToCluster = new Map();
      const collapsedIds = new Set();

      for (const [key, members] of buckets.entries()) {
        if (members.length < threshold) continue;
        const clusterId = unique('cluster-' + key.replace(/[^A-Za-z0-9_-]/g, '-'));
        const isExpanded = expanded.has(clusterId);
        const counts = { normal: 0, warning: 0, failure: 0 };
        for (const m of members) {
          if (m.status === 'failure' || m.status === 'alert') counts.failure++;
          else if (m.status === 'warning') counts.warning++;
          else counts.normal++;
        }
        const cx = Math.round(members.reduce((s, m) => s + m.x, 0) / members.length);
        const cy = Math.round(members.reduce((s, m) => s + m.y, 0) / members.length);
        const sample = members[0];
        const status = worstStatus(counts);
        const clusterObj = {
          id: clusterId,
          isCluster: true,
          expanded: isExpanded,
          type: sample.type,
          group: sample.group,
          plane: sample.plane,
          x: cx,
          y: cy,
          label: sample.cluster_label || `${sample.type} 集群`,
          meta: `${members.length} 个同类节点` + (counts.failure || counts.warning ? ` · ${counts.failure + counts.warning} 异常` : ''),
          status,
          memberCount: members.length,
          memberIds: members.map(m => m.id),
          healthCounts: counts,
          faultNodes: members.filter(m => severityRank(m.status) >= 2).map(m => ({ id: m.id, label: m.label, status: m.status })),
          managedCount:members.filter(m=>managedByMap.has(m.id)).length,
          managedBy: [...new Set(members.flatMap(m => (managedByMap.get(m.id) || []).map(x => x.managerId)))]
        };
        clusters.push(clusterObj);
        if (!isExpanded) {
          for (const m of members) {
            memberToCluster.set(m.id, clusterId);
            collapsedIds.add(m.id);
          }
        }
      }

      if (collapsedIds.size > 0) {
        finalNodes = [
          ...visibleNodes.filter(n => !collapsedIds.has(n.id)),
          ...clusters.filter(c => !c.expanded)
        ];
        // Reroute external edges onto cluster cards & deduplicate faithfully (retaining real member edge IDs)
        const dedup = new Map();
        const rerouted = [];
        for (const e of workingEdges) {
          const src = memberToCluster.get(e.source) || e.source;
          const tgt = memberToCluster.get(e.target) || e.target;
          if (src === tgt && memberToCluster.has(e.source)) continue; // Internal intra-cluster edge folded inside
          if (src === e.source && tgt === e.target) {
            rerouted.push(e);
            continue;
          }
          const sig = JSON.stringify([src,tgt,e.semantics,e.plane,e.relation,e.direction,e.flow,e.base_edge,e.label,e.latency_ms,e.distance_km,e.synthetic]);
          let agg = dedup.get(sig);
          if (!agg) {
            agg = {
              ...e,
              id: unique(`c-edge-${dedup.size + 1}`),
              source: src,
              target: tgt,
              via: undefined,
              source_point: undefined,
              target_point: undefined,
              clusterEdgeMembers: [e.id],
              presentation: 'slash-bundle',
              bundle_count: 1
            };
            dedup.set(sig, agg);
            rerouted.push(agg);
          } else {
            agg.clusterEdgeMembers.push(e.id);
            agg.bundle_count = agg.clusterEdgeMembers.length;
            if (severityRank(e.status) > severityRank(agg.status)) agg.status = e.status;
          }
        }
        // Single-member rerouted edge doesn't need slash-bundle
        for (const agg of dedup.values()) {
          if (agg.bundle_count === 1) {
            agg.presentation = 'single';
            delete agg.bundle_count;
          }
        }
        const mapped=new Map();
        for(const agg of dedup.values())for(const id of agg.clusterEdgeMembers){
          mapped.set(id,agg.id);
          if(cyclicEdgeIds.has(id))cyclicEdgeIds.add(agg.id);
        }
        for(const agg of dedup.values())if(mapped.has(agg.base_edge))agg.base_edge=mapped.get(agg.base_edge);
        finalEdges = rerouted;
      }
    }

    return {
      nodes: finalNodes,
      edges: finalEdges,
      clusters,
      managedByMap,
      declutteredEdges,
      cyclicEdgeIds
    };
  }

  // Generate proportional SVG circumferential health ring arcs for a Cluster Card (Kentik OBS-09 + Datadog OBS-01).
  function healthRingMarkup(counts, cx, cy, r, p, strokeWidth = 4) {
    const total = (counts.normal || 0) + (counts.warning || 0) + (counts.failure || 0);
    if (total <= 0) return '';
    const segments = [
      { key: 'failure', value: counts.failure || 0, color: p.failure },
      { key: 'warning', value: counts.warning || 0, color: p.amber },
      { key: 'normal', value: counts.normal || 0, color: p.line }
    ].filter(s => s.value > 0);
    const circ = 2 * Math.PI * r;
    let offset = 0;
    let out = `<g class="cluster-health-ring" data-health-normal="${counts.normal || 0}" data-health-warning="${counts.warning || 0}" data-health-failure="${counts.failure || 0}">`;
    for (const seg of segments) {
      const len = (seg.value / total) * circ;
      const dash = `${len.toFixed(6)} ${(circ - len).toFixed(6)}`;
      out += `<circle class="health-ring-seg" stroke-linecap="butt" data-health-kind="${seg.key}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="${strokeWidth}" stroke-dasharray="${dash}" stroke-dashoffset="${(-offset).toFixed(6)}" transform="rotate(-90 ${cx} ${cy})"/>`;
      offset += len;
    }
    out += '</g>';
    return out;
  }

  return {
    DEFAULT_CLUSTER_THRESHOLD,
    transform,
    detectCyclicEdgeIds,
    healthRingMarkup
  };
});
