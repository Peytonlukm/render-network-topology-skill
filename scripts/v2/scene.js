/* Topology V2/V3 design primitives. Shared by the Node builder and offline viewer.
 * Preserves 100% v2.2 precision-disc geometry and invariants while supporting
 * V3 style presets (U01), semantic planes (U02), cross-boundary/bundle syntax (U03),
 * ISA-101 quiet mode & optional honest Sparkline/Top-3 KPIs (U04), and static export
 * thin-line contrast compensation (U05-lite).
 */
(function (root, factory) {
  const palettes = typeof module === 'object' && module.exports
    ? require('../../assets/icon-palettes.json')
    : root.TopologyIconPalettes;
  const presets = typeof module === 'object' && module.exports
    ? require('../v3/presets.js')
    : root.TopologyV3Presets;
  const cards = typeof module === 'object' && module.exports ? require('../v3/cards.js') : root.TopologyCards;
  const routing = typeof module === 'object' && module.exports ? require('../v3/routing.js') : root.TopologyV3Routing;
  const cluster = typeof module === 'object' && module.exports ? require('../v3/cluster.js') : root.TopologyV3Cluster;
  const views = typeof module === 'object' && module.exports ? require('../v3/views.js') : root.TopologyV3Views;
  const api = factory(palettes, presets, cards, routing, cluster, views);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TopologyScene = api;
})(typeof globalThis === 'object' ? globalThis : this, function (iconPalettes, V3Presets, Cards, V3Routing, V3Cluster, V3Views) {
  'use strict';
  const Presets = V3Presets || {
    catalog: { default: 'precision-disc', presets: { 'precision-disc': { id: 'precision-disc', archetype: '02', label: '精密圆盘', nodeShape: 'circle', regionRadius: 10, bandRadius: 6, edgeWidthScale: 1, edgeCornerRadius: 12 } } },
    presetIds: ['precision-disc'],
    defaultPreset: 'precision-disc',
    PLANE_META: {},
    planeIds: ['scale-up', 'scale-out', 'storage', 'mgmt', 'control', 'data'],
    getPreset: () => ({ id: 'precision-disc', archetype: '02', label: '精密圆盘', nodeShape: 'circle', regionRadius: 10, bandRadius: 6, edgeWidthScale: 1, edgeCornerRadius: 12 }),
    resolveTheme: (_, t) => ({ theme: t === 'dark' ? 'dark' : 'light', fallbackFromDark: false }),
    resolvePalette: (_, t, p) => ({ palette: { ...p[t || 'light'] }, preset: { id: 'precision-disc', nodeShape: 'circle', regionRadius: 10, bandRadius: 6, edgeWidthScale: 1, edgeCornerRadius: 12 }, effectiveTheme: t || 'light', fallbackFromDark: false }),
    resolveIconColors: c => c,
    nodeFootprint: n => { const r = n.compact ? 32 : 42; return { shape: 'circle', r, w: r * 2, h: r * 2, rx: r }; },
    planeStyle: () => null,
    exportStrokeWidth: w => Number(w) || 1.8
  };

  const paletteIds = Object.keys(iconPalettes.palettes);
  function iconPalette(id, theme = 'light') {
    const key = paletteIds.includes(id) ? id : iconPalettes.default;
    return { ...iconPalettes.palettes[key][theme], id: key };
  }
  const PALETTES = {
    light: { paper: '#FFFFFF', ink: '#1E293B', muted: '#526B86', soft: '#566D87', rule: '#D7E2EE', zone: '#F5F8FC', inner: '#FFFFFF', note: '#F4F7FB', disc: '#F0F5FC', border: '#6C87A6', line: '#62778D', blue: '#007FB9', cyan: '#007E9E', pink: '#CF327F', green: '#188771', amber: '#946000', failure: '#BB3546', pipe: '#E9F0F7', standby: '#667589' },
    dark: { paper: '#0B182A', ink: '#E5EDF5', muted: '#A0B4CE', soft: '#8CA4C1', rule: '#2C425D', zone: '#102139', inner: '#142A45', note: '#14263D', disc: '#10294D', border: '#6F8AAB', line: '#8298B3', blue: '#65C6F4', cyan: '#56D4EE', pink: '#F283B7', green: '#63C9AE', amber: '#F2BA55', failure: '#FF8494', pipe: '#1D3652', standby: '#A0B0C8' }
  };
  // One pixel below the first visual-review batch, applied to every diagram role.
  const TYPE = Object.freeze({
    title: 27, subtitle: 13, eyebrow: 10, region: 17, regionNote: 11,
    node: 13, meta: 10, edge: 11, noteTitle: 14, noteBody: 11, legend: 11, footer: 9
  });
  const TOKENS = Object.freeze({
    diameter: 84, compactDiameter: 64, frameWidth: 2.4, glyphRatio: (Math.sqrt(5) - 1) / 2,
    radius: 12, compactRadius: 8, parallelSpacing: 12, compactParallelSpacing: 8, maxBends: 2,
    primaryWidth: 2.6, normalWidth: 1.8, auxiliaryWidth: 1.5, minNodeFont: 13
  });
  const CATEGORIES = {
    'router': 'network', 'core-switch': 'network', 'virtual-switch': 'network', 'wireless-ap': 'network',
    'firewall': 'security', 'zero-trust-gateway': 'security', 'server': 'compute', 'virtual-machine': 'compute',
    'kubernetes': 'compute', 'storage': 'storage', 'rack': 'storage', 'ups': 'storage', 'internet': 'network',
    'cloud': 'compute', 'laptop': 'endpoint',
    'ai-gpu-node': 'compute', 'nvlink-switch': 'network', 'dpu-supernic': 'compute', 'ai-pod-cluster': 'compute',
    'ocs-optical-switch': 'network', 'dwdm-roadm': 'network', 'sase-pop': 'security', 'ztna-broker': 'security',
    'app-connector': 'security', 'derp-relay': 'network', 'waf-api-gw': 'security', 'k8s-cluster': 'compute',
    'service-mesh-proxy': 'compute', 'ebpf-telemetry': 'compute', 'sdwan-edge': 'network', 'cdn-edge-pop': 'cloud',
    'object-storage': 'storage', 'vector-db': 'storage'
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const f = n => String(Math.round(Number(n) * 1000) / 1000);
  const pt = p => `${f(p.x)} ${f(p.y)}`;
  const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

  function resolve(scene, view) {
    const selected = scene.views?.[view] || scene.views?.overview || {};
    return { ...scene, ...selected, style_preset: scene.style_preset, routing_mode: scene.routing_mode, auto_cluster: scene.auto_cluster, projection_mode: scene.projection_mode, focus_layer: scene.focus_layer, racks: selected.racks || scene.racks || [], groups: selected.groups || scene.groups || [], nodes: selected.nodes || scene.nodes || [], edges: selected.edges || scene.edges || [], junctions: selected.junctions || scene.junctions || [], rings: selected.rings || scene.rings || [], annotations: selected.annotations || scene.annotations || [] };
  }

  function detectPlanes(scene, view = 'overview') {
    const m = resolve(scene, view);
    const seen = new Set();
    for (const list of [m.edges, m.nodes, m.groups, m.junctions]) {
      for (const item of list) {
        if (item.plane && Presets.planeIds.includes(item.plane)) seen.add(item.plane);
      }
    }
    return Presets.planeIds.filter(id => seen.has(id));
  }

  const { hasValidSparkline, validKpis, nodeFootprint } = Presets;
  const nodeHasMetrics = n => hasValidSparkline(n) || validKpis(n).length > 0;

  // Signed distance to a rounded card or disc. Ring clipping, port placement
  // and the editor use the same contour, including the curved corners.
  function clearance(p, n, fp) {
    if (fp.shape === 'circle') return distance(p,n) - fp.r;
    const dx = Math.abs(p.x-n.x)-fp.w/2+fp.rx, dy = Math.abs(p.y-n.y)-fp.h/2+fp.rx;
    return Math.hypot(Math.max(dx,0),Math.max(dy,0)) + Math.min(Math.max(dx,dy),0) - fp.rx;
  }
  function tooClose(a,b,presetId,gap) {
    const x=nodeFootprint(a,presetId), y=nodeFootprint(b,presetId);
    if (x.shape==='circle' && y.shape==='circle') return distance(a,b)<x.r+y.r+gap;
    if (x.shape==='circle') return clearance(a,b,y)<x.r+gap;
    if (y.shape==='circle') return clearance(b,a,x)<y.r+gap;
    return Math.abs(a.x-b.x)<(x.w+y.w)/2+gap && Math.abs(a.y-b.y)<(x.h+y.h)/2+gap;
  }

  function validateRing(ring) {
    if (!ring || !['cx', 'cy', 'rx', 'ry'].every(k => Number.isFinite(ring[k])) || ring.rx <= 0 || ring.ry <= 0 ||
      (ring.startAngle != null && !Number.isFinite(ring.startAngle)) || (ring.phase != null && !Number.isFinite(ring.phase)))
      throw Error('Ring requires a finite center and positive ellipse radii.');
  }

  function ringPositions(ring, count = ring.members?.length) {
    validateRing(ring);
    if (!Number.isInteger(count) || count < 3) throw Error('A ring requires at least three members.');
    const direction = ring.clockwise === false ? -1 : 1, start = ring.startAngle ?? -Math.PI / 2;
    const steps = 8192, angles = [start], lengths = [0]; let previous = { x: ring.rx * Math.cos(start), y: ring.ry * Math.sin(start) };
    for (let i = 1; i <= steps; i++) {
      const a = start + direction * 2 * Math.PI * i / steps, p = { x: ring.rx * Math.cos(a), y: ring.ry * Math.sin(a) };
      angles.push(a); lengths.push(lengths.at(-1) + distance(previous, p)); previous = p;
    }
    const total = lengths.at(-1), phase = ring.phase || 0;
    return Array.from({ length: count }, (_, i) => {
      const target = (((i + phase) / count) % 1 + 1) % 1 * total;
      let lo = 0, hi = steps; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (lengths[mid] < target) lo = mid; else hi = mid; }
      const u = (target - lengths[lo]) / (lengths[hi] - lengths[lo]), angle = angles[lo] + (angles[hi] - angles[lo]) * u;
      return { x: ring.cx + ring.rx * Math.cos(angle), y: ring.cy + ring.ry * Math.sin(angle) };
    });
  }

  function ringGeometry(edge, objects, presetId) {
    const ring = objects.get(edge.ring); validateRing(ring);
    const members = ring.members || [], i = members.indexOf(edge.source), j = members.indexOf(edge.target), n = members.length;
    if (n < 3 || i < 0 || j < 0 || new Set(members).size !== n) throw Error('Ring endpoints must belong to one ordered cycle.');
    const forward = (i + 1) % n === j, backward = (j + 1) % n === i;
    if (!forward && !backward) throw Error('Ring arcs must connect adjacent cycle members.');
    const s = center(edge.source, objects), t = center(edge.target, objects);
    for (const p of [s, t]) if (Math.abs(((p.x - ring.cx) / ring.rx) ** 2 + ((p.y - ring.cy) / ring.ry) ** 2 - 1) > 1e-6)
      throw Error('Ring member is outside its shared ellipse; update the ring layout first.');
    const a = Math.atan2((s.y - ring.cy) / ring.ry, (s.x - ring.cx) / ring.rx);
    const b = Math.atan2((t.y - ring.cy) / ring.ry, (t.x - ring.cx) / ring.rx);
    const direction = (ring.clockwise === false ? -1 : 1) * (forward ? 1 : -1), tau = 2 * Math.PI;
    const span = ((direction * (b - a)) % tau + tau) % tau, delta = direction * span;
    if (span < 1e-9) throw Error('Adjacent ring members must occupy distinct positions.');
    const skeletonAt = u => { const angle = a + delta * u; return { x: ring.cx + ring.rx * Math.cos(angle), y: ring.cy + ring.ry * Math.sin(angle) }; };
    function arc(offset = 0) {
      const rx = ring.rx - direction * offset, ry = ring.ry - direction * offset;
      if (!Number.isFinite(offset) || rx <= 0 || ry <= 0) throw Error('Ring channel offset exceeds its ellipse radius.');
      const point = angle => ({ x: ring.cx + rx * Math.cos(angle), y: ring.cy + ry * Math.sin(angle) });
      function clip(node, reverse) {
        const fp = nodeFootprint(node, presetId);
        const from = u => point(a + delta * (reverse ? 1 - u : u));
        let lo = 0, hi = 0;
        for (let k = 1; k <= 128; k++) { hi = k / 128; if (clearance(from(hi),node,fp) >= 0) break; lo = hi; }
        if (hi === lo) throw Error('Ring arc has no visible clearance between devices.');
        for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (clearance(from(mid),node,fp) < 0) lo = mid; else hi = mid; }
        return reverse ? 1 - (lo + hi) / 2 : (lo + hi) / 2;
      }
      const u0 = clip(objects.get(edge.source), false), u1 = clip(objects.get(edge.target), true);
      if (u1 <= u0) throw Error('Ring members overlap; enlarge the ring or split the view.');
      const angle0 = a + delta * u0, angle1 = a + delta * u1;
      const at = u => point(angle0 + (angle1 - angle0) * u);
      return {
        d: `M ${pt(at(0))} A ${f(rx)} ${f(ry)} 0 ${Math.abs(angle1 - angle0) > Math.PI ? 1 : 0} ${direction > 0 ? 1 : 0} ${pt(at(1))}`,
        at, tangent: u => { const angle = angle0 + (angle1 - angle0) * u; return { x: -rx * Math.sin(angle) * (angle1 - angle0), y: ry * Math.cos(angle) * (angle1 - angle0) }; }
      };
    }
    const visible = arc();
    return {
      ...visible, points: [visible.at(0), visible.at(1)], skeletonAt,
      skeletonTangent: u => { const angle = a + delta * u; return { x: -ring.rx * Math.sin(angle) * delta, y: ring.ry * Math.cos(angle) * delta }; },
      parallel: offset => arc(offset).d, kind: 'ellipse-arc', ringId: ring.id
    };
  }

  function closedRing(ring, edges) {
    const members = ring.members || [];
    return members.length >= 3 && new Set(members).size === members.length && members.every((id, i) => {
      const next = members[(i + 1) % members.length];
      return edges.some(e => e.geometry === 'ring' && e.ring === ring.id &&
        ((e.source === id && e.target === next) || (e.source === next && e.target === id)));
    });
  }

  function roundPath(raw, radius = 12) {
    const points = raw.filter((p, i) => !i || distance(p, raw[i - 1]) > 0.01);
    if (!points.length) return '';
    let d = `M ${pt(points[0])}`;
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i - 1], b = points[i], c = points[i + 1];
      const ab = distance(a, b), bc = distance(b, c), r = Math.min(radius, ab / 2, bc / 2);
      const p = lerp(b, a, r / ab), q = lerp(b, c, r / bc);
      if (Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) < 0.01) d += ` L ${pt(b)}`;
      else d += ` L ${pt(p)} Q ${pt(b)} ${pt(q)}`;
    }
    if (points.length > 1) d += ` L ${pt(points.at(-1))}`;
    return d;
  }

  function endpoint(id, anchor, other, objects, presetId) {
    if (typeof id === 'object') return { x: id.x, y: id.y };
    const n = objects.get(id);
    if (!n) throw Error(`Unknown relation endpoint: ${id}`);
    if (n.kind === 'junction') return { x: n.x, y: n.y };
    const cx = n.w != null ? n.x + n.w / 2 : n.x, cy = n.h != null ? n.y + n.h / 2 : n.y;
    const vectors = { right: [1, 0], left: [-1, 0], top: [0, -1], bottom: [0, 1], 'top-right': [Math.SQRT1_2, -Math.SQRT1_2], 'bottom-right': [Math.SQRT1_2, Math.SQRT1_2], 'top-left': [-Math.SQRT1_2, -Math.SQRT1_2], 'bottom-left': [-Math.SQRT1_2, Math.SQRT1_2] };
    const v = typeof anchor === 'object' && Number.isFinite(anchor.angle) ? [Math.cos(anchor.angle * Math.PI / 180), Math.sin(anchor.angle * Math.PI / 180)] : vectors[anchor];
    const dx = other.x - cx, dy = other.y - cy, len = Math.hypot(dx, dy) || 1;
    const vector = v || [dx / len, dy / len];
    if (n.w != null) return { x: cx + vector[0] * n.w / 2, y: cy + vector[1] * n.h / 2 };
    if (n.isCluster || (presetId && presetId !== 'precision-disc')) {
      const fp = nodeFootprint(n, presetId);
      if (fp.shape === 'rect') {
        const halfW = fp.w / 2, halfH = fp.h / 2;
        const t = 1 / Math.max(Math.abs(vector[0]) / halfW || 0, Math.abs(vector[1]) / halfH || 0, 1e-6);
        const point = u => ({ x: cx + vector[0] * u, y: cy + vector[1] * u });
        if (clearance(point(t), n, fp) < 1e-8) return point(t);
        let lo = 0, hi = t;
        for (let i=0; i<24; i++) {
          const mid=(lo+hi)/2;
          if (clearance(point(mid),n,fp)<0) lo=mid; else hi=mid;
        }
        return point(hi);
      }
      return { x: cx + vector[0] * fp.r, y: cy + vector[1] * fp.r };
    }
    const r = n.compact ? 32 : 42;
    return { x: cx + vector[0] * r, y: cy + vector[1] * r };
  }

  function center(id, objects) {
    if (typeof id === 'object') return id;
    const n = objects.get(id); if (!n) throw Error(`Missing object ${id}`);
    return { x: n.x + (n.w || 0) / 2, y: n.y + (n.h || 0) / 2 };
  }

  function orthogonal(points) {
    return points.every((p,i)=>!i || Math.abs(p.x-points[i-1].x)<=.002 || Math.abs(p.y-points[i-1].y)<=.002);
  }

  function geometry(edge, objects, presetId, project = true) {
    if (edge.geometry === 'ring') return ringGeometry(edge, objects, presetId);
    const s = edge.source_point ? { ...edge.source_point } : endpoint(edge.source, edge.source_anchor, center(edge.target, objects), objects, presetId);
    const t = edge.target_point ? { ...edge.target_point } : endpoint(edge.target, edge.target_anchor, center(edge.source, objects), objects, presetId);
    if (edge.source_offset) { s.x += edge.source_offset[0]; s.y += edge.source_offset[1]; }
    if (edge.target_offset) { t.x += edge.target_offset[0]; t.y += edge.target_offset[1]; }
    if (edge.geometry === 'line' && edge.via?.length) throw Error('An explicit straight line cannot contain bends.');
    const points = [s, ...(edge.via || []).map(p => ({ x: p[0], y: p[1] })), t];
    // A saved corridor is expressed in the port coordinates of the style in
    // which it was drawn. Only project if the source was verifiably axial.
    // This keeps imported diagonals invalid and never rewrites model bends.
    if (project && edge.geometry==='orthogonal' && edge.via?.length && !orthogonal(points)) {
      for (const other of Presets.presetIds) {
        if (other===(presetId||Presets.defaultPreset)) continue;
        const original=geometry(edge,objects,other,false).points;
        if (!orthogonal(original)) continue;
        const last=original.length-1;
        const axis=(a,b)=>Math.abs(a.x-b.x)<.002?'x':'y';
        const from=axis(original[0],original[1]), to=axis(original[last],original[last-1]);
        points[1][from]=s[from];
        points[last-1][to]=t[to];
        if (!orthogonal(points)) {
          const cross=from==='x'?'y':'x', mid=(s[cross]+t[cross])/2;
          points.splice(1,points.length-2,{...s,[cross]:mid},{...t,[cross]:mid});
        }
        break;
      }
    }
    if (edge.geometry === 'octilinear' && V3Routing) {
      const pts = edge.via?.length ? points : V3Routing.octilinearPoints(s, t, 0);
      const lengths = pts.slice(1).map((p, i) => distance(pts[i], p)), total = lengths.reduce((a, b) => a + b, 0);
      const at = u => { let left = total * u; for (let i = 0; i < lengths.length; i++) { if (left <= lengths[i]) return lerp(pts[i], pts[i + 1], left / (lengths[i] || 1)); left -= lengths[i]; } return pts.at(-1); };
      return { d: roundPath(pts, edge.radius ?? 8), points: pts, at };
    }
    if (edge.geometry === 'curve') {
      const c = edge.controls || [[s.x + (t.x - s.x) * .45, s.y], [t.x - (t.x - s.x) * .45, t.y]];
      const a = { x: c[0][0], y: c[0][1] }, b = { x: c[1][0], y: c[1][1] };
      const at = u => { const v = 1 - u; return { x: v * v * v * s.x + 3 * v * v * u * a.x + 3 * v * u * u * b.x + u * u * u * t.x, y: v * v * v * s.y + 3 * v * v * u * a.y + 3 * v * u * u * b.y + u * u * u * t.y }; };
      return { d: `M ${pt(s)} C ${pt(a)} ${pt(b)} ${pt(t)}`, points: [s, a, b, t], at };
    }
    if (points.length === 2 && edge.geometry !== 'line' && !orthogonal(points)) {
      const x = (s.x + t.x) / 2; points.splice(1, 0, { x, y: s.y }, { x, y: t.y });
    }
    const lengths = points.slice(1).map((p, i) => distance(points[i], p)), total = lengths.reduce((a, b) => a + b, 0);
    const at = u => { let left = total * u; for (let i = 0; i < lengths.length; i++) { if (left <= lengths[i]) return lerp(points[i], points[i + 1], left / (lengths[i] || 1)); left -= lengths[i]; } return t; };
    const compact = [edge.source, edge.target].some(id => objects.get(id)?.compact);
    const presetCorner = presetId && presetId !== 'precision-disc' ? Presets.getPreset(presetId).edgeCornerRadius : null;
    const defaultRadius = compact ? TOKENS.compactRadius : (presetCorner ?? TOKENS.radius);
    return { d: roundPath(points, edge.radius ?? defaultRadius), points, at };
  }

  function offsetPoints(points, offset) {
    return points.map((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
      return { x: p.x - dy / len * offset, y: p.y + dx / len * offset };
    });
  }

  function textWidth(text, size = TYPE.node) { return [...String(text)].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 1 : .58), 0) * size; }
  function text(x, y, value, cls, extra = '') { return `<text x="${f(x)}" y="${f(y)}" class="${cls}" ${extra}>${esc(value)}</text>`; }

  function noteTextWidth(value, size) {
    return [...String(value)].reduce((width, char) => width + size * (char.charCodeAt(0) > 255 ? 1 :
      /\s/.test(char) ? .34 : /[MWmw@%#&]/.test(char) ? .95 : /[ilIjft.,:;'!|]/.test(char) ? .34 :
        /[A-Z]/.test(char) ? .74 : .64), 0);
  }

  function wrapNote(value, maxWidth, size) {
    const lines = [];
    for (const paragraph of String(value).split('\n')) {
      let line = '';
      for (const char of paragraph) {
        if (line && noteTextWidth(line + char, size) > maxWidth + 1e-6) { lines.push(line.trimEnd()); line = ''; }
        if (line || char.trim()) line += char;
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  // Shared quiet tag treatment for captions, explanatory notes and disclaimers.
  function noteBox(x, y, entries, options = {}) {
    const padX = options.padX ?? 12, padY = options.padY ?? 7;
    const natural = Math.max(...entries.map(e => noteTextWidth(e.value, e.size))) + 2 * padX;
    const width = options.width ?? Math.min(options.maxWidth ?? 1472, natural);
    const rows = entries.flatMap((e, i) => wrapNote(e.value, Math.max(1, width - 2 * padX), e.size)
      .map((value, j) => ({ ...e, value, gap: i && j === 0 ? 4 : 0, leading: Math.ceil(e.size * 1.45) })));
    const height = 2 * padY + rows.reduce((h, row) => h + row.leading + row.gap, 0);
    let baseline = y + padY, content = '';
    rows.forEach(row => {
      baseline += row.gap;
      content += text(options.align === 'center' ? x + width / 2 : x + padX, baseline + row.size, row.value, row.cls,
        options.align === 'center' ? 'text-anchor="middle"' : '');
      baseline += row.leading;
    });
    const rx = options.rx ?? 4;
    return `<g class="note-box ${options.className || ''}" data-note-kind="${esc(options.kind || 'annotation')}" data-bounds="${f(x)} ${f(y)} ${f(width)} ${f(height)}"><rect class="note-frame" x="${f(x)}" y="${f(y)}" width="${f(width)}" height="${f(height)}" rx="${rx}"/>${content}</g>`;
  }

  function label(x, y, value, id) {
    const w = noteTextWidth(value, TYPE.edge) + 20;
    return `<g data-edge-label="${esc(id)}">` + noteBox(x - w / 2, y - 12, [{ value, cls: 'edge-caption', size: TYPE.edge }],
      { width: w, padX: 10, padY: 4, align: 'center', className: 'edge-label', kind: 'connection' }) + '</g>';
  }

  function deploymentMarkup(n, r, assets, p) {
    if (!n.deployment) return '';
    const tag = assets.iconSystem?.deployments[n.deployment], metrics = assets.tagMetrics;
    if (!tag || !metrics) throw Error('Deployment tags require the bundled icon catalog and measured font metrics.');
    const layout = assets.iconSystem.layout, h = n.compact ? layout.compactTagHeight : layout.tagHeight,
      size = n.compact ? layout.compactTagFontSize : layout.tagFontSize, scale = size / metrics.em, m = metrics.labels[tag.label],
      [sx, sy, sw, sh] = metrics.symbols[n.deployment], symbolScale = .8, symbolWidth = sw * symbolScale,
      contentWidth = symbolWidth + 6 + (m.xMax - m.xMin) * scale,
      w = Math.max(n.compact ? 56 : 64, Math.ceil((contentWidth + (n.compact ? 18 : 22)) / 2) * 2),
      x = -w / 2, y = r - layout.tagBottomInset - h, tx = symbolWidth + 6 - m.xMin * scale, ty = h / 2 + (m.yMax + m.yMin) * scale / 2;
    return `<g class="node-deployment" data-deployment="${esc(n.deployment)}" data-position="bottom" transform="translate(${f(x)} ${f(y)})"><title>${esc(tag.label + ' · ' + tag.description)}</title><rect class="deployment-shape" width="${w}" height="${h}" rx="${h / 2}" fill="${p.ink}"/><g class="deployment-content" transform="translate(${f((w - contentWidth) / 2)} 0)"><path class="deployment-symbol" d="${tag.path}" transform="translate(${f(-sx * symbolScale)} ${f(h / 2 - (sy + sh / 2) * symbolScale)}) scale(${symbolScale})" fill="none" stroke="${p.paper}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><text class="deployment-text" x="${f(tx)}" y="${f(ty)}" font-size="${size}" font-family="IBM Plex Sans" font-weight="600" style="fill:${p.paper};font-kerning:none;font-variant-ligatures:none">${esc(tag.label)}</text></g></g>`;
  }

  function statusMarkup(n, r, p, options = {}) {
    const status = n.status || (n.standby ? 'standby' : n.focus ? 'highlight' : 'normal');
    // ISA-101 / OBS-10: never show bright green or highlight dots on normal nodes.
    if (status === 'normal' || (options.isa101 && status === 'highlight')) return '';
    const shapes = {
      warning: ['M0-10 10 0 0 10-10 0Z', 'M0-4v5m0 4v.1'],
      alert: ['M-5-9H5L10-4V4L5 9H-5L-10 4V-4Z', 'M0-4v5m0 4v.1'],
      failure: ['M-5-9H5L10-4V4L5 9H-5L-10 4V-4Z', 'm-3-3 6 6m0-6-6 6'],
      standby: ['M0-10A10 10 0 1 1 0 10A10 10 0 1 1 0-10Z', 'M-3-4v8m6-8v8'],
      highlight: ['M0-10A10 10 0 1 1 0 10A10 10 0 1 1 0-10Z', 'm-4 0 3 3 5-6']
    };
    const [shape, mark] = shapes[status] || shapes.highlight;
    const c = status === 'warning' ? p.amber : ['alert', 'failure'].includes(status) ? p.failure : status === 'standby' ? p.standby : p.blue;
    let tx, ty;
    if (options.footprint?.shape === 'rect') {
      tx = options.footprint.w / 2 - 16;
      ty = -options.footprint.h / 2 + 15;
    } else {
      const angle = (n.deployment ? 22.5 : 67.5) * Math.PI / 180, d = r + 7;
      tx = d * Math.cos(angle);
      ty = -d * Math.sin(angle);
    }
    return `<g class="node-state" data-status="${esc(status)}" transform="translate(${f(tx)} ${f(ty)}) scale(${options.footprint?.shape === 'rect' ? .8 : n.compact ? .85 : 1})"><title>${esc(status)}</title><path class="state-shape" d="${shape}" fill="${c}" stroke="${p.disc}" stroke-width="2"/><path class="state-mark" d="${mark}" fill="none" stroke="${p.paper}" stroke-width="2.2" stroke-linecap="round"/></g>`;
  }

  const { cardContent, telemetryMarkup, shorten } = Cards({ Presets, text, esc, f });

  function css(theme, prefix, palette, options = {}) {
    const p = palette || PALETTES[theme];
    const exportSafe = !!options.exportSafe;
    const noteStroke = Presets.exportStrokeWidth(1, exportSafe);
    const rules = `.topology-v2{font-size:${TYPE.node}px;font-family:"Source Han Sans SC","Microsoft YaHei",Arial,sans-serif;color:${p.ink};text-rendering:geometricPrecision}.topology-v2 text{fill:${p.ink}}.topology-v2 .diagram-title{font-size:${TYPE.title}px;font-weight:650}.topology-v2 .diagram-subtitle{font-size:${TYPE.subtitle}px;fill:${p.muted}}.topology-v2 .eyebrow{font:${TYPE.eyebrow}px Consolas,monospace;letter-spacing:1.8px;fill:${p.soft}}.topology-v2 .region-title{font-size:${TYPE.region}px;font-weight:650}.topology-v2 .region-note{font-size:${TYPE.regionNote}px;fill:${p.muted}}.topology-v2 .node-name{font-size:${TYPE.node}px;font-weight:600}.topology-v2 .node-meta{font:${TYPE.meta}px Consolas,"Microsoft YaHei",monospace;fill:${p.muted}}.topology-v2 .edge-caption{font-size:${TYPE.edge}px;fill:${p.muted}}.topology-v2 .annotation-title{font-size:${TYPE.noteTitle}px;font-weight:600;fill:${p.muted}}.topology-v2 .annotation-body{font-size:${TYPE.noteBody}px;fill:${p.muted}}.topology-v2 .legend-text{font-size:${TYPE.legend}px;fill:${p.muted}}.topology-v2 .footer-note{font-size:${TYPE.footer}px;fill:${p.soft}}.topology-v2 .note-frame{fill:${p.note};stroke:${p.divider};stroke-width:${noteStroke}}.topology-v2 .kpi-value,.topology-v2 .kpi-text{font-size:9.5px;fill:${p.muted};font-variant-numeric:tabular-nums}.topology-v2 .kpi-warn{font-size:9.5px;font-weight:600;fill:${p.amber};font-variant-numeric:tabular-nums}.topology-v2 .kpi-alert{font-size:9.5px;font-weight:600;fill:${p.failure};font-variant-numeric:tabular-nums}.topology-v2 .slash-badge-text{font-size:10px;font-weight:600;fill:${p.ink};font-variant-numeric:tabular-nums}.topology-v2 .plane-dimmed{opacity:0.14}.topology-v2 .cluster-card{cursor:pointer}.topology-v2 .cluster-hint{font-size:9.5px;fill:${p.muted}}.topology-v2 .sla-text{font-size:9px;font-weight:600;fill:${p.ink};font-variant-numeric:tabular-nums}.glyph-solid{fill:var(--glyph-ink);stroke:none}.glyph-muted{fill:var(--glyph-muted);stroke:none}.glyph-accent{fill:var(--glyph-accent);stroke:none}.glyph-cutout{fill:var(--glyph-cut);stroke:none}.glyph-line,.glyph-cut-line,.glyph-accent-line{fill:none;stroke-width:3.5;stroke-linecap:round;stroke-linejoin:round}.glyph-line{stroke:var(--glyph-ink)}.glyph-cut-line{stroke:var(--glyph-cut)}.glyph-accent-line{stroke:var(--glyph-accent)}.topology-v2 .packet-moving{visibility:hidden}.topology-v2 .packet-static{visibility:visible}.topology-v2.is-playing .packet-moving{visibility:visible}.topology-v2.is-playing .packet-static{visibility:hidden}@media(prefers-reduced-motion:reduce){.topology-v2 .packet-moving{visibility:hidden!important}.topology-v2 .packet-static{visibility:visible!important}}`;
    // Each comparison pane owns its theme; <use> glyph classes inherit variables.
    return rules.replaceAll('"Source Han Sans SC","Microsoft YaHei",Arial,sans-serif', '"IBM Plex Sans","Source Han Sans SC","Microsoft YaHei",sans-serif')
      .replaceAll('Consolas,"Microsoft YaHei",monospace', '"IBM Plex Sans","Source Han Sans SC",sans-serif')
      .replaceAll('Consolas,monospace', '"IBM Plex Sans",sans-serif').replaceAll('.topology-v2', `[id="${prefix}-root"]`);
  }

  function dashPattern(item, planeInfo) {
    if (typeof item.dash === 'string' && item.dash) return item.dash;
    if (item.semantics === 'management') return '1 6';
    if (item.semantics === 'logical' || item.dash === true) return '7 6';
    if (planeInfo?.dash) return planeInfo.dash;
    return '';
  }

  function render(scene, options = {}) {
    const requestedTheme = options.theme || 'light', view = options.view || 'overview';
    const presetId = options.stylePreset || scene.style_preset || Presets.defaultPreset;
    const isa101 = options.isa101 != null ? !!options.isa101 : !!scene.isa101_mode;
    const exportSafe = !!options.exportSafe;
    const { palette: p, preset, effectiveTheme: theme, fallbackFromDark } = Presets.resolvePalette(presetId, requestedTheme, PALETTES, { isa101, exportSafe });
    const m = resolve(scene, view), prefix = (options.prefix || `${scene.id}-${view}-${theme}`).replace(/[^a-zA-Z0-9_-]/g, '-');
    const assets = options.assets || {}, baseWidth = m.width || 1600, baseHeight = m.height || 1000;
    const baseIcon = iconPalette(options.iconPalette || scene.icon_palette, theme);
    const symbolFamily = n => (n.icon_style || scene.icon_style) === 'B' ? 'line' : 'glyph';
    function deviceColors(n) {
      const category = assets.iconSystem?.categories[n.type] || CATEGORIES[n.type] || 'network';
      const raw = iconPalette(n.icon_palette || baseIcon.id, theme);
      const palette = Presets.resolveIconColors(raw, preset.id, theme, { isa101 });
      const accent = palette.categories?.[category] || palette.accent;
      if (isa101 || preset.id === 'risograph-duotone') return { palette, accent, ink: palette.ink };
      const parent = n.icon_palette ? {} : scene;
      const inkKey = 'icon_ink_' + theme, accentKey = 'icon_accent_' + theme;
      const ink = n[inkKey] || parent[inkKey] || palette.ink;
      const custom = n[accentKey] || (n.accent && (p[n.accent] || n.accent)) || parent[accentKey];
      return { palette, ink, accent: custom || accent };
    }
    const objects = new Map([...m.groups, ...m.nodes, ...m.junctions.map(j => ({ ...j, kind: 'junction' })), ...m.rings].map(n => [n.id, n]));
    const color = k => p[k] || k || p.line;

    // U02: Plane filtering (hide or dim).
    const hiddenPlanes = new Set(Array.isArray(options.hiddenPlanes) ? options.hiddenPlanes : options.hiddenPlanes ? [...options.hiddenPlanes] : []);
    const planeMode = options.planeMode === 'dim' ? 'dim' : 'hide';
    const hidden = item => item.id !== options.keepNode && !!item.plane && hiddenPlanes.has(item.plane);
    const offObjects = new Set([...m.nodes,...m.groups,...m.junctions].filter(hidden).map(x=>x.id));
    const offEdges = new Set(m.edges.filter(e => hidden(e) || offObjects.has(e.source) || offObjects.has(e.target)).map(e=>e.id));
    const isHiddenPlane = item => offObjects.has(item.id) || offEdges.has(item.id) || offEdges.has(item.base_edge);
    const visible = item => planeMode === 'dim' || !isHiddenPlane(item);
    const visibleEdges = m.edges.filter(e => visible(e) && (!e.flow || !options.flow || options.flow === 'all' || e.flow === options.flow));
    const visibleNodes = m.nodes.filter(visible), visibleGroups = m.groups.filter(visible);

    // Phase 3.3: Dedicated multi-projection views (#10/#17/#24/#30/#33) on the exact same canonical JSON.
    const projectionMode = (options.projectionMode || scene.projection_mode || 'topology');
    if (V3Views && projectionMode !== 'topology' && V3Views.PROJECTION_MODES.includes(projectionMode)) {
      const projMeta = V3Views.PROJECTION_META[projectionMode] || { shortLabel: projectionMode };
      const definitions = (assets.defs || '').replace(/id="([^"]+)"/g, (_, id) => `id="${prefix}-${id}"`).replace(/href="#([^"]+)"/g, (_, id) => `href="#${prefix}-${id}"`).replaceAll('url(#device-gloss)', 'url(#'+prefix+'-device-gloss)');
      const proj = V3Views.renderProjection(projectionMode, {
        scene, m, visibleNodes, visibleEdges, visibleGroups, p, width:baseWidth, height:baseHeight,
        assets, prefix, theme, baseIcon, iconPalette, preset, isa101, exportSafe,
        categories: CATEGORIES, deviceColors, symbolFamily, options
      });
      const {width = baseWidth, height = baseHeight} = proj;
      let presetDefs = '', backdrop = '';
      if (preset.id === 'spatial-glass') {
        const g1 = theme === 'dark' ? '#131D33' : '#F8FAFD', g2 = p.paper;
        presetDefs += `<radialGradient id="${prefix}-spatial-bg" cx="35%" cy="18%" r="78%"><stop offset="0%" stop-color="${g1}"/><stop offset="100%" stop-color="${g2}"/></radialGradient>`;
        backdrop = `<rect class="paper" width="${width}" height="${height}" fill="url(#${prefix}-spatial-bg)"/>`;
      } else {
        backdrop = `<rect class="paper" width="${width}" height="${height}" fill="${p.paper}"/>`;
      }
      const ly = height - 58;
      let lx = 64, projLegend = '';
      (proj.legendItems || []).forEach(item => {
        if (item.kind === 'area') projLegend += `<rect x="${lx}" y="${ly - 10}" width="26" height="15" rx="3" fill="${p.zone}" stroke="${item.color}"/>`;
        else projLegend += `<path d="M ${lx} ${ly - 2} H ${lx + 32}" fill="none" stroke="${item.color}" stroke-width="${Presets.exportStrokeWidth(2.2, exportSafe)}" stroke-linecap="round"${item.kind === 'dash' ? ' stroke-dasharray="5 4"' : ''}/>`;
        projLegend += text(lx + 42, ly + 2, item.label, 'legend-text');
        lx += textWidth(item.label, TYPE.legend) + 88;
      });
      const eyebrowExtra = [projMeta.shortLabel, isa101 ? 'ISA-101' : ''].filter(Boolean).join(' / ');
      const meta = options.includeHeader === false ? '' : text(64, 56, m.title, 'diagram-title') +
        (m.subtitle ? noteBox(64, 70, [{ value: m.subtitle, cls: 'diagram-subtitle', size: TYPE.subtitle }], { maxWidth: width - 128, padY: 5, kind: 'subtitle' }) : '') +
        text(width - 64, 54, `${scene.number || '00'} / ${view === 'engineering' ? 'DETAIL' : 'OVERVIEW'} / ${eyebrowExtra}`, 'eyebrow', 'text-anchor="end"');
      const footerParts = [
        'NETWORK TOPOLOGY / ' + (scene.stage === 'visual-specimen' ? '合成设计场景 · ' : '') + projMeta.label,
        ...(proj.footerExtras || []),
        fallbackFromDark ? '孔版印刷流派仅限浅色纸底，已自动回退浅色' : ''
      ].filter(Boolean).join(' · ');
      const footer = noteBox(64, height - 35, [{ value: footerParts, cls: 'footer-note', size: TYPE.footer }], { maxWidth: width - 128, padY: 4, kind: 'footer' });
      const rootAttrs = [
        `xmlns="http://www.w3.org/2000/svg"`,
        `id="${prefix}-root"`,
        `class="topology-v2"`,
        `data-icon-palette="${baseIcon.id}"`,
        `data-style-preset="${esc(preset.id)}"`,
        `data-projection-mode="${esc(projectionMode)}"`,
        `data-scene="${esc(scene.id)}"`,
        `data-view="${view}"`,
        `data-theme="${theme}"`,
        fallbackFromDark ? `data-theme-fallback="light"` : '',
        isa101 ? `data-isa101="true"` : '',
        exportSafe ? `data-export-compensated="true"` : '',
        ...(proj.extraAttrs || []),
        `viewBox="0 0 ${width} ${height}"`,
        `width="${width}"`,
        `height="${height}"`,
        `role="img"`,
        `aria-labelledby="${prefix}-title ${prefix}-desc"`
      ].filter(Boolean).join(' ');
      return `<svg ${rootAttrs}><title id="${prefix}-title">${esc(m.title)} · ${esc(projMeta.label)}</title><desc id="${prefix}-desc">${esc(scene.description || m.subtitle || m.title)}</desc><defs><style>${esc((options.embedFonts === false ? '' : assets.fontCss || '') + css(theme, prefix, p, { exportSafe }) + '.topology-v2 .eyebrow{letter-spacing:.55px}')}</style>${presetDefs}${definitions}${proj.defs || ''}</defs>${backdrop}${meta}${proj.body}<path d="M64 ${height - 95} H${width - 64}" stroke="${p.divider}" stroke-width="${Presets.exportStrokeWidth(1, exportSafe)}"/><g class="legend">${projLegend}</g>${footer}</svg>`;
    }
    const width = baseWidth, height = baseHeight;
    // U09 & #37: 4-state anti-hairball de-cluttering + >=10 auto-clustering
    const routingMode = (options.routingMode || scene.routing_mode || 'curated');
    const antiHairball = options.antiHairball != null ? !!options.antiHairball : (scene.anti_hairball != null ? !!scene.anti_hairball : !!preset.antiHairball);
    const autoCluster = options.autoCluster != null ? !!options.autoCluster : (scene.auto_cluster != null ? !!scene.auto_cluster : !!preset.autoCluster);
    const clusterResult = V3Cluster ? V3Cluster.transform(visibleNodes, visibleEdges, visibleGroups, {
      antiHairball,
      autoCluster,
      clusterThreshold: options.clusterThreshold ?? scene.cluster_threshold,
      ringMembers:new Set([...m.rings.flatMap(r=>r.members),options.keepNode]),
      expandedClusters: options.expandedClusters
    }) : { nodes: visibleNodes, edges: visibleEdges, clusters: [], managedByMap: new Map(), declutteredEdges: [], cyclicEdgeIds: new Set() };

    const renderNodes = clusterResult.nodes;
    const renderEdges = clusterResult.edges;
    const renderObjects = new Map([...visibleGroups, ...renderNodes, ...m.junctions.filter(visible).map(j => ({ ...j, kind: 'junction' })), ...m.rings].map(n => [n.id, n]));

    // U06–U08: Smart routing, Bus-Style routing (deg > 6), Octilinear corridors
    const routePlan = (V3Routing && routingMode !== 'curated')
      ? V3Routing.planRoutes(m, renderEdges, renderObjects, {
          routingMode,
          presetId: preset.id,
          roundPath,
          endpoint,
          center,
          busThreshold: options.busThreshold ?? scene.bus_threshold,
          cornerRadius: preset.edgeCornerRadius
        })
      : null;

    let definitions = (assets.defs || '').replace(/id="([^"]+)"/g, (_, id) => `id="${prefix}-${id}"`).replace(/href="#([^"]+)"/g, (_, id) => `href="#${prefix}-${id}"`).replaceAll('url(#device-gloss)', 'url(#'+prefix+'-device-gloss)');
    let presetDefs = '', backdrop = '';
    if (preset.id === 'risograph-duotone') {
      presetDefs += `<pattern id="${prefix}-riso-dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="0.85" fill="#1D3557" opacity="${p.dotOpacity}"/></pattern>`;
    } else if (preset.id === 'spatial-glass') {
      const g1 = theme === 'dark' ? '#131D33' : '#F8FAFD', g2 = p.paper;
      presetDefs += `<radialGradient id="${prefix}-spatial-bg" cx="35%" cy="18%" r="78%"><stop offset="0%" stop-color="${g1}"/><stop offset="100%" stop-color="${g2}"/></radialGradient>`;
      if (!exportSafe) {
        presetDefs += `<filter id="${prefix}-glass-shadow" x="-15%" y="-15%" width="130%" height="140%"><feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="${theme === 'dark' ? '#000000' : '#0F172A'}" flood-opacity="${theme === 'dark' ? '0.42' : '0.12'}"/></filter>`;
      }
      backdrop = `<rect class="paper" width="${width}" height="${height}" fill="url(#${prefix}-spatial-bg)"/>`;
    }
    if (!backdrop) backdrop = `<rect class="paper" width="${width}" height="${height}" fill="${p.paper}"/>`;

    let bridges='', taps='', regions = '', busTrunks = '', links = '', labels = '', nodes = '', annotations = '', legend = '', markers = '', ringGuides = '';
    const hasSyntheticTelemetry = (routingMode==='octilinear' && renderEdges.some(e=>e.synthetic)) || renderNodes.some(n => !n.isCluster && ((hasValidSparkline(n) && n.sparkline.synthetic) || validKpis(n).some(k => k.synthetic)));

    if (routePlan && routePlan.trunks.length) {
      routePlan.trunks.forEach(tr => {
        busTrunks += `<g class="bus-trunk" data-bus-id="${esc(tr.id)}" data-hub-id="${esc(tr.hubId)}" data-edge-count="${tr.edgeCount}"><line x1="${f(tr.x1)}" y1="${f(tr.y1)}" x2="${f(tr.x2)}" y2="${f(tr.y2)}" stroke="${p.line}" stroke-width="${Presets.exportStrokeWidth(3.6, exportSafe)}" stroke-linecap="round"/>`;
        tr.taps.forEach(tap => {
          taps += `<circle data-bus-id="${esc(tr.id)}" class="bus-tap" cx="${f(tap.x)}" cy="${f(tap.y)}" r="4" fill="${p.paper}" stroke="${p.line}" stroke-width="2.2"/>`;
        });
        busTrunks += '</g>';
      });
    }

    m.rings.forEach(ring => {
      validateRing(ring);
      // A guide is only valid when real visible adjacency edges cover the closed cycle.
      if (closedRing(ring, renderEdges.filter(e => !isHiddenPlane(e)))) {
        const ringW = Presets.exportStrokeWidth(ring.width || 2.6, exportSafe);
        ringGuides += `<ellipse class="ring-guide" data-ring-id="${esc(ring.id)}" cx="${f(ring.cx)}" cy="${f(ring.cy)}" rx="${f(ring.rx)}" ry="${f(ring.ry)}" fill="none" stroke="${p.line}" stroke-width="${ringW}" opacity="0.32"/>`;
      }
    });

    visibleGroups.forEach(g => {
      const isControlGroup = g.plane === 'control';
      const dimCls = planeMode === 'dim' && isHiddenPlane(g) ? ' plane-dimmed' : '';
      const fill = g.fill === 'none' ? 'none' : isControlGroup ? p.controlZone : g.kind === 'band' ? p.pipe : g.parent ? p.inner : p.zone;
      const border = g.accent ? color(g.accent) : isControlGroup ? p.controlRule : p.rule;
      const framed = !['layer', 'collection', 'specimen'].includes(g.kind);
      const rx = g.kind === 'band' ? (preset.bandRadius ?? 6) : (preset.regionRadius ?? 10);
      const sw = Presets.exportStrokeWidth(g.accent || preset.id === 'risograph-duotone' ? 1.5 : 1, exportSafe);
      const dashed = g.dashed || (isControlGroup && preset.id === 'dual-plane-split') || (antiHairball && framed);
      regions += `<g class="region${dimCls}" data-region-id="${esc(g.id)}" data-boundary="${framed ? 'semantic' : 'none'}" ${g.parent ? `data-parent="${esc(g.parent)}"` : ''} ${g.plane ? `data-plane="${esc(g.plane)}"` : ''}>`;
      if (framed) {
        regions += `<rect data-role="bounds" x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="${rx}" fill="${fill}" stroke="${border}" stroke-width="${sw}" ${dashed ? 'stroke-dasharray="7 6"' : ''}/>`;
        if (preset.id === 'risograph-duotone' && fill !== 'none') {
          regions += `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" rx="${rx}" fill="url(#${prefix}-riso-dots)" pointer-events="none"/>`;
        }
      }
      if (g.label) regions += text(g.labelAt?.[0] ?? g.x + 24, g.labelAt?.[1] ?? g.y + 34, g.label, 'region-title');
      if (g.note) regions += noteBox(g.x + 24, g.y + 44, [{ value: g.note, cls: 'region-note', size: TYPE.regionNote }],
        { maxWidth: g.w - 48, padX: 9, padY: 4, kind: 'region' });
      if (g.tag) regions += text(g.x + g.w - 24, g.y + 33, g.tag, 'eyebrow', 'text-anchor="end"');
      regions += '</g>';
    });

    for(const rel of clusterResult.declutteredEdges.filter(r=>r.relation==='contains')){
      const n=renderObjects.get(rel.target);
      if(!n||n.w!=null)continue;
      const fp=nodeFootprint(n,preset.id);
      regions+=`<g class="containment" data-container="${esc(rel.source)}"><title>${esc(rel.source+' 包含 '+rel.target)}</title><rect x="${n.x-fp.w/2-12}" y="${n.y-fp.h/2-12}" width="${fp.w+24}" height="${fp.h+24}" rx="16" stroke="${p.rule}" fill="none" stroke-dasharray="5 5" /></g>`;
    }
    const inks=new Map();
    renderEdges.forEach((e, i) => {
      const base = e.base_edge ? renderEdges.find(b => b.id === e.base_edge) || m.edges.find(b => b.id === e.base_edge) : null;
      if (e.base_edge && !base) throw Error('Business overlay requires an existing base edge.');
      const planeInfo = e.plane ? Presets.planeStyle(e.plane, p) : null;
      const geo = (routePlan && routePlan.edgeGeos.get((base || e).id)) || geometry(base || e, renderObjects, preset.id);
      const rawStroke = ['failure', 'alert'].includes(e.status) ? p.failure : e.status === 'warning' ? p.amber : (e.color ? color(e.color) : (planeInfo ? planeInfo.color : p.line));
      const stroke = isa101 && !['failure', 'warning', 'alert'].includes(e.status) ? p.line : rawStroke;
      const rawWeight = e.width || (planeInfo && !e.role ? planeInfo.width : (e.role === 'primary' ? 2.6 : e.role === 'redundant' ? 1.5 : 1.8));
      const weight = Presets.exportStrokeWidth(rawWeight * (preset.edgeWidthScale || 1), exportSafe);
      inks.set(e.id,{stroke,weight});
      const isCyclic = clusterResult.cyclicEdgeIds.has(e.id);
      const dash = dashPattern(e, planeInfo) || (isCyclic ? '5 4' : '');
      const dimCls = planeMode === 'dim' && isHiddenPlane(e) ? ' plane-dimmed' : '';
      const marker = `${prefix}-arrow-${i}`;
      markers += `<marker id="${marker}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto"><path d="M1 1 9 5 1 9" fill="none" stroke="${stroke}" stroke-width="${Presets.exportStrokeWidth(1.5, exportSafe)}" stroke-linecap="round" stroke-linejoin="round"/></marker>`;
      const arrow = e.direction ? ` marker-end="url(#${marker})"` : '';
      const common = `fill="none" stroke-linecap="round" stroke-linejoin="round"`;
      links += `<g class="connection${dimCls}" data-edge-id="${esc(e.id)}" ${geo.busId?`data-bus-id="${esc(geo.busId)}"`:''} ${routePlan?.edgeGeos.has(e.id)?`data-route-points="${geo.points.map(pt).join(' ')}"`:''} data-source="${esc(typeof e.source === 'string' ? e.source : 'point')}" data-target="${esc(typeof e.target === 'string' ? e.target : 'point')}" data-semantics="${esc(e.semantics || 'physical')}" data-role="${esc(e.role || '')}" data-base-edge="${esc(e.base_edge || '')}" data-presentation="${esc(e.presentation || 'single')}" ${e.plane ? `data-plane="${esc(e.plane)}"` : ''} ${isCyclic ? 'data-cyclic="true"' : ''} ${e.clusterEdgeMembers ? `data-member-edges="${esc(e.clusterEdgeMembers.join(','))}"` : ''}>`;
      if (e.presentation === 'pipe' || e.presentation === 'bands') {
        const channels = e.channels || [{ name: '承载', color: 'blue' }, { name: '业务', color: 'cyan' }, { name: '控制', color: 'pink' }];
        const spacing = e.channel_spacing || ([e.source, e.target].some(id => objects.get(id)?.compact) ? TOKENS.compactParallelSpacing : TOKENS.parallelSpacing), total = (channels.length - 1) * spacing + 10;
        links += `<path class="connection-main pipe-casing" d="${geo.d}" stroke="${p.border}" stroke-width="${total + 3}" ${common}/><path d="${geo.d}" stroke="${p.paper}" stroke-width="${total}" ${common}/>`;
        channels.forEach((c, k) => {
          const offset = (k - (channels.length - 1) / 2) * spacing;
          const d = geo.parallel ? geo.parallel(offset) : e.geometry === 'curve' ? geo.d : roundPath(offsetPoints(geo.points, offset), 12);
          links += `<path class="channel" data-channel="${esc(c.name)}" d="${d}" stroke="${isa101 ? p.line : color(c.color)}" stroke-width="2.2" ${e.geometry === 'curve' ? `transform="translate(0 ${offset})"` : ''} ${common}/>`;
        });
      } else if (e.presentation === 'dual') {
        const spacing = [e.source, e.target].some(id => objects.get(id)?.compact) ? TOKENS.compactParallelSpacing : TOKENS.parallelSpacing;
        [-spacing / 2, spacing / 2].forEach((offset, k) => links += `<path ${k === 0 ? 'class="connection-main"' : ''} d="${geo.parallel ? geo.parallel(offset) : roundPath(offsetPoints(geo.points, offset), 12)}" stroke="${k ? color('standby') : stroke}" stroke-width="${weight}" ${common}/>`);
      } else if (e.presentation === 'differential') {
        // U03: Locked parallel active-active pair (LACP / MLAG / ICL) with end coupler bars.
        const gap = 2.6;
        [-gap, gap].forEach((offset, k) => {
          const d = geo.parallel ? geo.parallel(offset) : roundPath(offsetPoints(geo.points, offset), preset.edgeCornerRadius ?? 10);
          links += `<path ${k === 0 ? 'class="connection-main"' : 'class="differential-pair"'} d="${d}" stroke="${stroke}" stroke-width="${Presets.exportStrokeWidth(Math.max(1.6, weight * 0.9), exportSafe)}" ${dash ? `stroke-dasharray="${dash}"` : ''} ${common}${k === 0 ? arrow : ''}/>`;
        });
        [0.14, 0.86].forEach(u => {
          const pos = geo.at(u), before = geo.at(Math.max(0, u - 0.01)), after = geo.at(Math.min(1, u + 0.01));
          const ang = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
          links += `<line class="differential-coupler" x1="0" y1="${-gap - 2}" x2="0" y2="${gap + 2}" stroke="${stroke}" stroke-width="${Presets.exportStrokeWidth(1.5, exportSafe)}" stroke-linecap="round" transform="translate(${pt(pos)}) rotate(${f(ang)})"/>`;
        });
      } else if (e.presentation === 'slash-bundle') {
        // U03: IEC 60617 single-line slash notation for multi-link aggregate bundles. Never fabricates counts.
        links += `<path class="connection-main" d="${geo.d}" stroke="${stroke}" stroke-width="${Presets.exportStrokeWidth(Math.max(2.3, weight), exportSafe)}" ${dash ? `stroke-dasharray="${dash}"` : ''} ${common}${arrow}/>`;
        const su = Number.isFinite(e.slash_at) ? e.slash_at : 0.5;
        const pos = geo.at(su), before = geo.at(Math.max(0, su - 0.01)), after = geo.at(Math.min(1, su + 0.01));
        const ang = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
        links += `<g class="slash-bundle-mark" transform="translate(${pt(pos)}) rotate(${f(ang)})"><line x1="-5" y1="8" x2="5" y2="-8" stroke="${p.paper}" stroke-width="${Presets.exportStrokeWidth(4.5, exportSafe)}" stroke-linecap="round"/><line x1="-5" y1="8" x2="5" y2="-8" stroke="${stroke}" stroke-width="${Presets.exportStrokeWidth(2, exportSafe)}" stroke-linecap="round"/></g>`;
        const countText = e.bundle_label || (Number.isInteger(e.bundle_count) && e.bundle_count > 0 ? '/' + e.bundle_count : (Array.isArray(e.members) && e.members.length > 0 ? '/' + e.members.length : ''));
        if (countText) {
          const bw = Math.ceil(noteTextWidth(countText, 10) + 10);
          links += `<g class="slash-bundle-badge" transform="translate(${f(pos.x + 8)} ${f(pos.y - 19)})"><rect width="${bw}" height="16" rx="3" fill="${p.paper}" stroke="${stroke}" stroke-width="${Presets.exportStrokeWidth(1.2, exportSafe)}"/>${text(bw / 2, 11.5, countText, 'slash-badge-text', 'text-anchor="middle"')}</g>`;
        }
      } else {
        if (e.presentation === 'overlay' || e.presentation === 'packets') links += `<path class="connection-base" d="${geo.d}" stroke="${p.line}" stroke-width="${weight + 4}" ${common}/>`;
        links += `<path class="connection-main" d="${geo.d}" stroke="${stroke}" stroke-width="${weight}" ${dash ? `stroke-dasharray="${dash}"` : ''} ${common}${arrow}/>`;
      }
      if (!routePlan && e.hop) {
        const [x, y] = e.hop;
        links += `<path class="crossing-hop" d="M ${x - 9} ${y} H ${x + 9}" fill="none" stroke="${p.paper}" stroke-width="${weight + 5}"/><path class="crossing-hop" d="M ${x - 9} ${y} A 9 9 0 0 1 ${x + 9} ${y}" fill="none" stroke="${stroke}" stroke-width="${weight}"/>`;
      }
      const multiHops = [
        ...(!routePlan && Array.isArray(e.hops) ? e.hops.map(h => Array.isArray(h) ? { x: h[0], y: h[1], angle: 0 } : h) : []),
        ...(routePlan?.hopsByEdge?.get(e.id) || [])
      ];
      multiHops.forEach(h => {
        const angle=(h.angle%180+180)%180;
        const arc='M -8 0 A 8 8 0 0 1 8 0';
        const under=h.underId ? `<path d="M0 -5 V5" fill="none" stroke="${inks.get(h.underId)?.stroke||p.line}" stroke-width="${h.underBus?3.6:inks.get(h.underId)?.weight||1.8}"/>` : '';
        const gap=e.presentation==='differential'?9:weight+4;
        bridges += `<g class="crossing-hop${dimCls}" data-host="${esc(e.id)}" transform="translate(${f(h.x)} ${f(h.y)}) rotate(${f(angle)})" pointer-events="none"><path d="M -9 0 H 9" fill="none" stroke="${p.paper}" stroke-width="${gap}"/>${under}<path d="${arc}" fill="none" stroke="${p.paper}" stroke-width="${weight+4}"/><path d="${arc}" fill="none" stroke="${stroke}" stroke-width="${weight}"/></g>`;
      });
      if (e.presentation === 'packets' || e.presentation === 'overlay') {
        [.22, .47, .73].forEach((u, k) => {
          const pos = geo.at(u), packetColor = isa101 ? p.line : color((e.channels || [])[k]?.color || e.color || 'blue');
          const before = geo.at(Math.max(0, u - .002)), after = geo.at(Math.min(1, u + .002));
          const angle = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI;
          const box = `<rect x="-7" y="-4" width="14" height="8" rx="2" fill="${packetColor}" stroke="${p.paper}" stroke-width="1.5"/>`;
          links += `<g class="packet-static" transform="translate(${pt(pos)}) rotate(${f(angle)})">${box}</g>`;
          if (options.motion !== false) links += `<g class="packet-moving">${box}<animateMotion dur="${6 - k * .7}s" begin="indefinite" repeatCount="indefinite" rotate="auto" path="${geo.d}"/></g>`;
        });
      }
      links += '</g>';
      if (e.state_label) {
        const pos = geo.at(e.state_at ?? .5), c = e.status === 'failure' ? p.failure : p.amber;
        labels += `<g class="edge-state${dimCls}" data-for-edge="${esc(e.id)}" data-edge-state="${esc(e.status || 'protection')}"><circle cx="${f(pos.x)}" cy="${f(pos.y)}" r="8" fill="${p.paper}" stroke="${c}" stroke-width="2"/><path d="M${f(pos.x - 3)} ${f(pos.y - 3)} l6 6 m0 -6 l-6 6" stroke="${c}" stroke-width="1.8"/></g>`;
      }
      if (e.label || (routingMode === 'octilinear' && (Number.isFinite(e.latency_ms) || Number.isFinite(e.distance_km)))) {
        const pos = e.labelAt ? { x: e.labelAt[0], y: e.labelAt[1] } : geo.at(.5);
        const metricTag = routingMode === 'octilinear'
          ? [Number.isFinite(e.latency_ms) ? `${e.latency_ms}ms` : '', Number.isFinite(e.distance_km) ? `${e.distance_km}km` : ''].filter(Boolean).join(' · ')
          : '';
        const textVal = [e.label, metricTag].filter(Boolean).join(' · ');
        const loc=routePlan ? routePlan.placeLabel(geo,noteTextWidth(textVal,TYPE.edge)+20,26) : {x:pos.x,y:pos.y-(e.labelAt?0:23)};
        labels += `<g class="${dimCls.trim()}">${label(loc.x,loc.y,textVal,e.id)}</g>`;
      }
    });

    m.junctions.filter(visible).forEach(j => links += `<circle class="junction${isHiddenPlane(j) ? ' plane-dimmed' : ''}" data-junction-id="${esc(j.id)}" cx="${j.x}" cy="${j.y}" r="4.5" fill="${isa101 ? p.line : color(j.color || 'blue')}" stroke="${p.paper}" stroke-width="2"/>`);

    renderNodes.forEach(n => {
      if (n.isCluster) {
        const {w:cw,h:ch} = nodeFootprint(n,preset.id), x0 = -cw / 2, y0 = -ch / 2;
        const isAbnormal = n.status === 'failure' || n.status === 'warning';
        const borderStroke = n.status === 'failure' ? p.failure : n.status === 'warning' ? p.amber : p.border;
        const bounds = assets.bounds?.[n.type];
        const { palette, accent, ink } = deviceColors(n);
        const managedList = n.managedBy?.length ? ` · ${n.managedCount} 个成员托管于 ${n.managedBy.join(', ')}` : '';
        const faultSummary = n.faultNodes?.length ? ` · 异常节点：${n.faultNodes.map(fn => fn.label).join(', ')}` : '';
        nodes += `<g class="node cluster-card" ${exportSafe?'':'role="button" tabindex="0"'} data-node-id="${esc(n.id)}" data-cluster-id="${esc(n.id)}" data-member-count="${n.memberCount}" data-member-ids="${esc(n.memberIds.join(','))}" data-node-shape="rect" ${isAbnormal ? 'data-force-label="true"' : ''} ${n.managedBy?.length ? `data-managed-by="${esc(n.managedBy.join(','))}"` : ''} transform="translate(${n.x} ${n.y})" style="--glyph-accent:${accent};--glyph-ink:${ink};--glyph-muted:${palette.muted};--glyph-cut:${p.cardBg || palette.disc}"><title>${esc(n.label + ' (' + n.memberCount + ' 节点)' + faultSummary + managedList + (exportSafe?'':' · 点击展开'))}</title>`;
        nodes += `<rect class="node-disc node-card" x="${f(x0)}" y="${f(y0)}" width="${cw}" height="${ch}" rx="12" fill="${p.cardBg || p.inner}" stroke="${borderStroke}" stroke-width="${Presets.exportStrokeWidth(isAbnormal ? 2.6 : 1.6, exportSafe)}"/>`;
        // Left circular icon framed by proportional circumferential health ring (Kentik OBS-09 + Datadog OBS-01)
        const ringCx = x0 + 34, ringCy = 0, ringR = 22;
        nodes += `<circle cx="${f(ringCx)}" cy="${f(ringCy)}" r="${ringR - 2}" fill="${palette.disc}"/>`;
        if (V3Cluster) nodes += V3Cluster.healthRingMarkup(n.healthCounts, ringCx, ringCy, ringR, p, 4);
        if (bounds) {
          const [bx, by, bw, bh] = bounds, side = Math.max(bw, bh) + 1, vx = bx + (bw - side) / 2, vy = by + (bh - side) / 2;
          nodes += `<svg class="node-glyph" x="${f(ringCx - 12)}" y="${f(ringCy - 12)}" width="24" height="24" viewBox="${vx} ${vy} ${side} ${side}"><use href="#${prefix}-${symbolFamily(n)}-icon-${esc(n.type)}" width="64" height="64"/></svg>`;
        }
        const tx=x0+70, counts=n.healthCounts;
        const summary=`正常 ${counts.normal} · 预警 ${counts.warning} · 故障 ${counts.failure}`;
        const hint=exportSafe ? n.memberCount+' 个成员'+(managedList?' · '+n.managedCount+' 个受管':'') : '点击展开 '+n.memberCount+' 个成员';

        nodes += `<g class="node-label" ${isAbnormal ? 'data-force-label="true"' : ''}>${text(tx,-15,shorten(String(n.label),cw-128,13),'node-name')}${text(tx,6,summary,'node-meta',noteTextWidth(summary,10)>cw-84?'textLength="'+(cw-84)+'" lengthAdjust="spacingAndGlyphs"':'')}${text(tx,25,shorten(hint,cw-82,9.5),'cluster-hint')}</g>`;
        // Count badge top-right
        const cntLabel = '×' + n.memberCount;
        const cntW = Math.ceil(noteTextWidth(cntLabel, 10) + 12);
        nodes += `<g class="cluster-count-badge" transform="translate(${f(x0 + cw - cntW - 8)} ${f(y0 + 7)})"><rect width="${cntW}" height="17" rx="8.5" fill="${isAbnormal ? borderStroke : palette.ink}"/>${text(cntW / 2, 12, cntLabel, 'kpi-value', `text-anchor="middle" style="fill:${p.paper};font-weight:600"`)}</g>`;
        nodes += '</g>';
        return;
      }
      const hasMetrics = nodeHasMetrics(n);
      const fp = nodeFootprint(n, preset.id);
      const r = fp.shape === 'circle' ? fp.r : (n.compact ? 32 : 42);
      const bounds = assets.bounds?.[n.type];
      const { palette, accent, ink } = deviceColors(n);
      const group = visibleGroups.find(g => g.id === n.group), framed = group && !['layer', 'collection', 'specimen'].includes(group.kind);
      const labelFill = group?.plane === 'control' ? p.controlZone : group?.kind === 'band' ? p.pipe : framed ? (group?.parent ? p.inner : p.zone) : p.paper;
      const isAbnormal = ['warning', 'alert', 'failure'].includes(n.status);
      const abnormalColor = n.status === 'warning' ? p.amber : p.failure;
      const isControlNode = preset.id === 'dual-plane-split' && n.plane === 'control';
      const quietStatus = isa101 || antiHairball;
      const stroke = isAbnormal && quietStatus ? abnormalColor : isControlNode ? p.control : (n.focus && !quietStatus ? accent : palette.border);
      const frameW = Presets.exportStrokeWidth(isAbnormal && quietStatus ? 3.2 : isControlNode ? 1.8 : (n.focus ? 3 : 2.4), exportSafe);
      const uninstrumented = n.instrumented === false;
      const managedEntries = clusterResult.managedByMap.get(n.id) || [];
      const dimCls = planeMode === 'dim' && isHiddenPlane(n) ? ' plane-dimmed' : '';

      // U03: Cross-boundary decorations rendered behind node body.
      let boundaryDecor = '';
      if (n.boundary_mode === 'straddle') {
        const bw = fp.shape === 'rect' ? fp.w + 14 : r * 2 + 14;
        const bh = fp.shape === 'rect' ? fp.h + 14 : r * 2 + 14;
        boundaryDecor = `<g class="boundary-straddle-collar" data-boundary-mode="straddle"><rect x="${f(-bw / 2)}" y="${f(-bh / 2)}" width="${f(bw)}" height="${f(bh)}" rx="${fp.shape === 'rect' ? fp.rx + 4 : bh / 2}" fill="${p.paper}" stroke="${accent}" stroke-width="${Presets.exportStrokeWidth(1.5, exportSafe)}" stroke-dasharray="4 3"/><line x1="${f(-bw / 2 - 8)}" y1="0" x2="${f(-bw / 2)}" y2="0" stroke="${accent}" stroke-width="2"/><line x1="${f(bw / 2)}" y1="0" x2="${f(bw / 2 + 8)}" y2="0" stroke="${accent}" stroke-width="2"/></g>`;
      } else if (n.boundary_mode === 'cross-zone') {
        let spanW = Number.isFinite(n.span_width) ? n.span_width : 220;
        if (Array.isArray(n.span_groups) && n.span_groups.length >= 2) {
          const gs = n.span_groups.map(gid => visibleGroups.find(g => g.id === gid)).filter(Boolean);
          if (gs.length >= 2) {
            const leftEdge = Math.min(...gs.map(g => g.x + g.w * 0.25));
            const rightEdge = Math.max(...gs.map(g => g.x + g.w * 0.75));
            spanW = Math.max(fp.w + 40, rightEdge - leftEdge);
          }
        }
        const barH = 18;
        boundaryDecor = `<g class="boundary-cross-zone-bar" data-boundary-mode="cross-zone"><rect x="${f(-spanW / 2)}" y="${f(-barH / 2)}" width="${f(spanW)}" height="${barH}" rx="9" fill="${p.pipe}" stroke="${accent}" stroke-width="${Presets.exportStrokeWidth(1.4, exportSafe)}" stroke-dasharray="5 3"/></g>`;
      }

      if(routePlan&&boundaryDecor){
        regions+=`<g class="${dimCls.trim()}" transform="translate(${n.x} ${n.y})">${boundaryDecor}</g>`;
        boundaryDecor='';
      }
      const lines = Array.isArray(n.label) ? n.label : [n.label];
      const managedTooltip = managedEntries.length ? ` · 托管于 ${managedEntries.map(x => x.managerId).join(', ')}` : '';
      const slaTooltip = n.sla ? ` · SLA ${n.sla}` : '';
      nodes += `<g class="node${dimCls}" data-node-id="${esc(n.id)}" data-icon-type="${esc(n.type)}" data-radius="${r}" data-icon-palette="${palette.id}" data-node-shape="${fp.shape}" ${n.plane ? `data-plane="${esc(n.plane)}"` : ''} ${n.boundary_mode ? `data-boundary-mode="${esc(n.boundary_mode)}"` : ''} ${n.pinned ? 'data-pinned="true"' : ''} ${uninstrumented ? 'data-instrumented="false"' : ''} ${isAbnormal ? 'data-force-label="true"' : ''} ${managedEntries.length ? `data-managed-by="${esc(managedEntries.map(x => x.managerId).join(','))}"` : ''} transform="translate(${n.x} ${n.y})" style="--glyph-accent:${accent};--glyph-ink:${ink};--glyph-muted:${palette.muted};--glyph-cut:${fp.shape === 'rect' ? (p.cardBg || palette.disc) : palette.disc}"><title>${esc(n.full_label || n.label)}${n.meta ? ' · ' + esc(n.meta) : ''}${slaTooltip}${managedTooltip}</title>${boundaryDecor}`;

      if (fp.shape === 'rect') {
        // Card presets (#05 high-density-card, #29 risograph-duotone, #34 spatial-glass, #37 cloud-native-quiet)
        const cw = fp.w, ch = fp.h, crx = fp.rx, x0 = -cw / 2, y0 = -ch / 2;
        const cardFill = p.cardBg || palette.disc;
        const glassOpacity = p.glassOpacity ?? 1;
        const filterAttr = preset.id === 'spatial-glass' && !exportSafe ? ` filter="url(#${prefix}-glass-shadow)"` : '';
        const cardStroke = preset.exportFallback && exportSafe && !isAbnormal ? p.border : stroke;
        const cardStrokeW = Presets.exportStrokeWidth(isAbnormal && quietStatus ? 2.8 : preset.id === 'risograph-duotone' ? 1.75 : 1.5, exportSafe);
        nodes += `<rect class="node-disc node-card" x="${f(x0)}" y="${f(y0)}" width="${f(cw)}" height="${f(ch)}" rx="${crx}" fill="${cardFill}" fill-opacity="${glassOpacity}" stroke="${cardStroke}" stroke-width="${cardStrokeW}" ${uninstrumented ? 'stroke-dasharray="5 3"' : ''}${filterAttr}/>`;
        if (preset.id === 'spatial-glass') {
          // 1px top-left specular highlight rim
          nodes += `<path class="spatial-specular" d="M ${f(x0 + crx)} ${f(y0 + 1)} H ${f(x0 + cw - crx)}" fill="none" stroke="${p.specular || '#FFFFFF'}" stroke-opacity="${exportSafe ? 0.55 : 0.45}" stroke-width="${Presets.exportStrokeWidth(1.2, exportSafe)}"/>`;
        } else if (preset.id === 'high-density-card') {
          // Subtle left category accent stripe
          nodes += `<rect x="${f(x0 + 1)}" y="${f(y0 + 8)}" width="3.5" height="${f(ch - 16)}" rx="1.75" fill="${isAbnormal && quietStatus ? abnormalColor : accent}"/>`;
        }
        // Left icon badge inside card
        const iconSize = n.compact ? 26 : 30, iconX = fp.stacked?-iconSize/2:x0 + 11, iconY = y0 + fp.header + (fp.stacked?7:(fp.body-iconSize)/2);
        if (bounds) {
          const [bx, by, bw, bh] = bounds, side = Math.max(bw, bh) + 1, vx = bx + (bw - side) / 2, vy = by + (bh - side) / 2;
          nodes += `<svg class="node-glyph" x="${f(iconX)}" y="${f(iconY)}" width="${iconSize}" height="${iconSize}" viewBox="${vx} ${vy} ${side} ${side}"><use href="#${prefix}-${symbolFamily(n)}-icon-${esc(n.type)}" width="64" height="64"/></svg>`;
        } else {
          nodes += `<svg class="node-glyph neutral" x="${f(iconX)}" y="${f(iconY)}" width="${iconSize}" height="${iconSize}" viewBox="0 0 64 64" fill="none" stroke="${palette.ink}" stroke-width="2.6"><use href="#${prefix}-icon-${esc(n.type)}"/></svg>`;
        }
        nodes += fp.stacked ? `<g class="node-label" ${isAbnormal?'data-force-label="true"':''}>${text(0,ch/2-10,shorten(String(n.label),cw-8,11.5),'node-name','text-anchor="middle" style="font-size:11.5px"')}</g>` : cardContent(n, fp, assets, p, isAbnormal ? abnormalColor : accent, exportSafe);
        if (n.sla) {
          const sw = Math.ceil(noteTextWidth('SLA ' + n.sla, 9) + 10);
          nodes += `<g class="node-sla-badge" data-sla="${esc(n.sla)}" transform="translate(${f(x0 + 8)} ${f(y0 + ch - 17)})"><rect width="${sw}" height="15" rx="3" fill="${p.note}" stroke="${p.rule}" stroke-width="1"/>${text(sw / 2, 10.5, 'SLA ' + n.sla, 'sla-text', 'text-anchor="middle"')}</g>`;
        }
      } else {
        // Circle presets (#02 precision-disc, #01 whitepaper-flat, #36 dual-plane-split)
        if (isAbnormal && quietStatus) {
          nodes += `<circle class="isa101-halo" r="${r + 6}" fill="none" stroke="${abnormalColor}" stroke-width="2" stroke-dasharray="4 3" opacity="0.85"/>`;
        }
        const discFill = isControlNode ? p.controlZone : palette.disc;
        nodes += `<circle class="node-disc" r="${r}" fill="${discFill}" stroke="${stroke}" stroke-width="${frameW}" ${uninstrumented ? 'stroke-dasharray="5 3"' : ''}/>`;
        if (bounds) {
          const [x, y, w, h] = bounds, side = Math.max(w, h) + (assets.inkPadding?.[n.type] || 0), size = n.deployment ? (n.compact ? 26 : 41.5) : 2 * r * TOKENS.glyphRatio,
            centerY = n.deployment ? -14 : 0, vx = x + (w - side) / 2, vy = y + (h - side) / 2;
          nodes += `<svg class="node-glyph" x="${-size / 2}" y="${centerY - size / 2}" width="${size}" height="${size}" viewBox="${vx} ${vy} ${side} ${side}"><use href="#${prefix}-${symbolFamily(n)}-icon-${esc(n.type)}" width="64" height="64"/></svg>`;
        } else nodes += `<svg class="node-glyph neutral" x="-23" y="-23" width="46" height="46" viewBox="0 0 64 64" fill="none" stroke="${palette.ink}" stroke-width="2.6"><use href="#${prefix}-icon-${esc(n.type)}"/></svg>`;
        const nameWidth = Math.max(...lines.map(l => textWidth(l, TYPE.node)), n.meta ? textWidth(n.meta, TYPE.meta) : 0) + 14;
        const labelH = lines.length * 19 + (n.meta ? 16 : 0);
        nodes += `<g class="node-label" ${isAbnormal ? 'data-force-label="true"' : ''} transform="translate(${n.labelOffset?.[0] || 0} ${n.labelOffset?.[1] || 0})"><rect x="${-nameWidth / 2}" y="${r + 9}" width="${nameWidth}" height="${labelH}" rx="3" fill="${labelFill}"/>`;
        lines.forEach((line, i) => nodes += text(0, r + 24 + i * 19, line, 'node-name', 'text-anchor="middle"'));
        if (n.meta) nodes += text(0, r + 42 + (lines.length - 1) * 19, n.meta, 'node-meta', 'text-anchor="middle"');
        nodes += '</g>';
        if (hasMetrics) {
          const mw = validKpis(n).length === 3 ? 146 : 112;
          nodes += telemetryMarkup(n, -mw / 2 + (n.labelOffset?.[0] || 0), r + 14 + labelH + (n.labelOffset?.[1] || 0), mw, p, isAbnormal ? abnormalColor : accent, exportSafe);
        }
        nodes += deploymentMarkup(n, r, assets, { ...p, ink: palette.ink });
      }
      if (n.count && fp.shape === 'circle') nodes += `<g class="count-badge"><rect x="24" y="-53" width="45" height="23" rx="5" fill="${p.paper}" stroke="${p.rule}"/>${text(46, -37, '×' + n.count, 'edge-caption', 'text-anchor="middle"')}</g>`;
      nodes += statusMarkup(n, r, { ...p, disc: fp.shape === 'rect' ? (p.cardBg || palette.disc) : palette.disc }, { isa101: quietStatus, footprint: fp });
      nodes += '</g>';
    });

    m.annotations.forEach((a, index) => {
      const entries = [{ value: a.title, cls: 'annotation-title', size: TYPE.noteTitle },
        ...(a.lines || []).map(value => ({ value, cls: 'annotation-body', size: TYPE.noteBody }))];
      annotations += `<g data-annotation-index="${index}">` + noteBox(a.x, a.y, entries, {
        width: a.w, maxWidth: width - a.x - 64,
        className: 'annotation', kind: 'annotation', align: a.align
      }) + '</g>';
    });

    const ly = height - 58;
    let lx = 64;
    (m.legend || []).forEach(item => {
      const planeInfo = item.plane ? Presets.planeStyle(item.plane, p) : null;
      const c = isa101 ? p.line : (item.color ? color(item.color) : (planeInfo ? planeInfo.color : p.line));
      const dash = dashPattern(item, planeInfo);
      if (item.type === 'area') legend += `<rect x="${lx}" y="${ly - 10}" width="26" height="15" rx="3" fill="${p.zone}" stroke="${c}"/>`;
      else if (item.type === 'junction') legend += `<circle cx="${lx + 14}" cy="${ly - 2}" r="4" fill="${c}"/>`;
      else if (item.type === 'state') legend += `<circle cx="${lx + 16}" cy="${ly - 2}" r="6" fill="${p.paper}" stroke="${c}" stroke-width="2"/>`;
      else if (item.type === 'slash') legend += `<g><path d="M ${lx} ${ly - 2} H ${lx + 32}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/><line x1="${lx + 12}" y1="${ly + 4}" x2="${lx + 20}" y2="${ly - 8}" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/></g>`;
      else if (item.type === 'differential') legend += `<g><path d="M ${lx} ${ly - 4.5} H ${lx + 32}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/><path d="M ${lx} ${ly + 0.5} H ${lx + 32}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/></g>`;
      else legend += `<path d="M ${lx} ${ly - 2} H ${lx + 32}" fill="none" stroke="${c}" stroke-width="${item.type === 'pipe' ? 7 : 2}" stroke-linecap="round" ${dash ? `stroke-dasharray="${esc(dash)}"` : ''}/>`;
      legend += text(lx + 42, ly + 2, item.label, 'legend-text'); lx += textWidth(item.label, TYPE.legend) + 91;
    });

    const eyebrowExtra = [
      preset.id !== 'precision-disc' ? preset.shortLabel : '',
      isa101 ? 'ISA-101' : '',
      routingMode==='curated' && !autoCluster && m.edit_validation?.status === 'draft' ? '编辑待修' : ''
    ].filter(Boolean).join(' / ');
    const meta = options.includeHeader === false ? '' : text(64, 56, m.title, 'diagram-title') +
      (m.subtitle ? noteBox(64, 70, [{ value: m.subtitle, cls: 'diagram-subtitle', size: TYPE.subtitle }], { maxWidth: width - 128, padY: 5, kind: 'subtitle' }) : '') +
      text(width - 64, 54, `${scene.number || '00'} / ${view === 'engineering' ? 'DETAIL' : 'OVERVIEW'}${eyebrowExtra ? ' / ' + eyebrowExtra : ''}`, 'eyebrow', 'text-anchor="end"');
    const collapsedClusters = clusterResult.clusters.filter(c => !c.expanded).length;
    const footerParts = [
      'NETWORK TOPOLOGY / ' + (scene.stage === 'visual-specimen' ? '合成设计场景 · ' : '') + (m.viewNote || '颜色与线宽表达类别，不代表测量值'),
      hasSyntheticTelemetry ? '含显式标注的示例遥测数据（非实测）' : '',
      routingMode === 'octilinear' ? '八向锁角示意走廊，连线长度不代表物理距离或时延' : '',
      clusterResult.declutteredEdges.length ? `四态去线已收纳 ${clusterResult.declutteredEdges.length} 条包含/托管关系` : '',
      fallbackFromDark ? '孔版印刷流派仅限浅色纸底，已自动回退浅色' : ''
    ].filter(Boolean).join(' · ');
    const footer = noteBox(64, height - 35, [{ value: footerParts, cls: 'footer-note', size: TYPE.footer }],
      { maxWidth: width - 128, padY: 4, kind: 'footer' });

    const rootAttrs = [
      `xmlns="http://www.w3.org/2000/svg"`,
      `id="${prefix}-root"`,
      `class="topology-v2"`,
      `data-icon-palette="${baseIcon.id}"`,
      `data-style-preset="${esc(preset.id)}"`,
      `data-scene="${esc(scene.id)}"`,
      `data-view="${view}"`,
      `data-theme="${theme}"`,
      fallbackFromDark ? `data-theme-fallback="light"` : '',
      isa101 ? `data-isa101="true"` : '',
      routingMode !== 'curated' ? `data-routing-mode="${esc(routingMode)}"` : '',
      antiHairball ? `data-anti-hairball="true"` : '',
      autoCluster ? `data-auto-cluster="true"` : '',
      ...(!exportSafe && clusterResult.clusters.some(c=>c.expanded)?[`data-expanded-groups="${esc(JSON.stringify(clusterResult.clusters.filter(c=>c.expanded).map(c=>[c.id,c.label,c.memberCount])))}"`]:[]),
      collapsedClusters > 0 ? `data-cluster-count="${collapsedClusters}"` : '',
      exportSafe ? `data-export-compensated="true"` : '',
      preset.id === 'spatial-glass' && exportSafe ? `data-export-fallback="spatial-solid"` : '',
      `viewBox="0 0 ${width} ${height}"`,
      `width="${width}"`,
      `height="${height}"`,
      `role="img"`,
      `aria-labelledby="${prefix}-title ${prefix}-desc"`
    ].filter(Boolean).join(' ');

    return `<svg ${rootAttrs}><title id="${prefix}-title">${esc(m.title)}</title><desc id="${prefix}-desc">${esc(scene.description || m.subtitle || m.title)}</desc><defs><style>${esc((options.embedFonts === false ? '' : assets.fontCss || '') + css(theme, prefix, p, { exportSafe }))}</style>${presetDefs}${definitions}${markers}</defs>${backdrop}${meta}<g class="regions">${regions}</g><g class="ring-guides">${ringGuides}</g>${busTrunks ? `<g class="bus-trunks">${busTrunks}</g>` : ''}<g class="connections">${links}</g>${bridges}${taps}<g class="edge-labels">${labels}</g><g class="nodes">${nodes}</g><g class="annotations">${annotations}</g><path d="M64 ${height - 95} H${width - 64}" stroke="${p.divider}" stroke-width="${Presets.exportStrokeWidth(1, exportSafe)}"/><g class="legend">${legend}</g>${footer}</svg>`;
  }

  return {
    PALETTES, TYPE, TOKENS, iconPalettes, paletteIds, iconPalette, iconTypes: Object.freeze(Object.keys(CATEGORIES)),
    stylePresets: Presets.catalog, presetIds: Presets.presetIds,
    PLANE_META: Presets.PLANE_META, planeIds: Presets.planeIds,
    routingModes: V3Routing ? V3Routing.ROUTING_MODES : ['curated'],
    projectionModes: V3Views ? V3Views.PROJECTION_MODES : ['topology'],
    projectionMeta: V3Views ? V3Views.PROJECTION_META : { topology: { id: 'topology', label: '2D 拓扑画布', shortLabel: '2D 拓扑' } },
    detectPlanes, nodeFootprint, clearance, tooClose, resolve, render, geometry, ringPositions, roundPath, endpoint, textWidth
  };
});
