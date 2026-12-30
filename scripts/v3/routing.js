/* Topology V3 Smart Routing Engine (U06: Obstacle Avoidance + Crossing Hops,
 * U07: Bus-Style Routing for high-degree hubs > 6, U08: 0°/45°/90° Octilinear Corridors).
 * Zero external dependencies; runs identically in Node and offline browser HTML.
 */
(function (root, factory) {
  const presets = typeof module === 'object' && module.exports
    ? require('./presets.js')
    : root.TopologyV3Presets;
  const api = factory(presets);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TopologyV3Routing = api;
})(typeof globalThis === 'object' ? globalThis : this, function (Presets) {
  'use strict';

  const ROUTING_MODES = Object.freeze(['curated', 'smart', 'bus', 'octilinear']);
  const DEFAULT_BUS_DEGREE = 6;

  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const cross2 = (a, b) => a.x * b.y - a.y * b.x;

  function boxForNode(n, presetId, pad = 12) {
    const fp = Presets ? Presets.nodeFootprint(n, presetId) : { w: n.compact ? 64 : 84, h: n.compact ? 64 : 84 };
    const hw = fp.w / 2 + pad, hh = fp.h / 2 + pad;
    return { id: n.id, left: n.x - hw, right: n.x + hw, top: n.y - hh, bottom: n.y + hh, cx: n.x, cy: n.y };
  }

  // Axis-aligned segment vs expanded obstacle rectangle intersection.
  function segHitsBox(a, b, box) {
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
    if (maxX <= box.left || minX >= box.right || maxY <= box.top || minY >= box.bottom) return false;
    if (Math.abs(a.x - b.x) < 0.01) {
      return a.x > box.left && a.x < box.right && maxY > box.top && minY < box.bottom;
    }
    if (Math.abs(a.y - b.y) < 0.01) {
      return a.y > box.top && a.y < box.bottom && maxX > box.left && minX < box.right;
    }
    // Liang-Barsky for octilinear / diagonal segments
    const dx = b.x - a.x, dy = b.y - a.y;
    let t0 = 0, t1 = 1;
    const checks = [[-dx, a.x - box.left], [dx, box.right - a.x], [-dy, a.y - box.top], [dy, box.bottom - a.y]];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-9) { if (q <= 0) return false; }
      else {
        const r = q / p;
        if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
        else { if (r < t0) return false; if (r < t1) t1 = r; }
      }
    }
    return t1 - t0 > 1e-6;
  }

  function segmentIntersect(a, b, c, d) {
    const ab = { x: b.x - a.x, y: b.y - a.y };
    const cd = { x: d.x - c.x, y: d.y - c.y };
    const ac = { x: c.x - a.x, y: c.y - a.y };
    const den = cross2(ab, cd);
    if (Math.abs(den) < 1e-8) {
      if (Math.abs(cross2(ab, ac)) > 1e-4) return null;
      const axis = Math.abs(ab.x) >= Math.abs(ab.y) ? 'x' : 'y';
      const lo = Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis]));
      const hi = Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis]));
      return hi - lo > 2 ? { overlap: true, length: hi - lo } : null;
    }
    const u = cross2(ac, cd) / den, v = cross2(ac, ab) / den;
    if (u > 0.005 && u < 0.995 && v > 0.005 && v < 0.995) {
      return { x: a.x + u * ab.x, y: a.y + u * ab.y, u, v };
    }
    return null;
  }

  function simplifyPolyline(pts) {
    const clean = [];
    for (const p of pts) {
      if (!clean.length || dist(clean.at(-1), p) > 1e-4) clean.push({ x: p.x, y: p.y });
    }
    if (clean.length <= 2) return clean;
    const out = [clean[0]];
    for (let i = 1; i < clean.length - 1; i++) {
      const a = out.at(-1), b = clean[i], c = clean[i + 1];
      if (Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) > 1e-4) out.push(b);
    }
    out.push(clean.at(-1));
    return out;
  }

  function polylineLength(pts) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
    return total;
  }

  function buildGeoFromPoints(points, radius = 10, roundPathFn) {
    const pts = simplifyPolyline(points);
    const lengths = pts.slice(1).map((p, i) => dist(pts[i], p));
    const total = lengths.reduce((a, b) => a + b, 0);
    const at = u => {
      if (!pts.length) return { x: 0, y: 0 };
      if (pts.length === 1 || total <= 1e-6) return pts[0];
      let left = Math.max(0, Math.min(1, u)) * total;
      for (let i = 0; i < lengths.length; i++) {
        if (left <= lengths[i] || i === lengths.length - 1) {
          const t = lengths[i] > 1e-6 ? left / lengths[i] : 0;
          return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, y: pts[i].y + (pts[i + 1].y - pts[i].y) * t };
        }
        left -= lengths[i];
      }
      return pts.at(-1);
    };
    const d = roundPathFn ? roundPathFn(pts, radius) : ('M ' + pts.map(p => `${p.x} ${p.y}`).join(' L '));
    return { d, points: pts, at };
  }

  function portOnNode(node, side, offset, presetId) {
    if (!node) return { x: 0, y: 0 };
    if (node.kind === 'junction') return { x: node.x, y: node.y };
    if (node.w != null) {
      const cx = node.x + node.w / 2, cy = node.y + node.h / 2;
      if (side === 'top') return { x: cx + offset, y: node.y };
      if (side === 'bottom') return { x: cx + offset, y: node.y + node.h };
      if (side === 'left') return { x: node.x, y: cy + offset };
      return { x: node.x + node.w, y: cy + offset };
    }
    const fp = Presets ? Presets.nodeFootprint(node, presetId) : { shape: 'circle', r: node.compact ? 32 : 42, w: 84, h: 84 };
    if (fp.shape === 'rect') {
      const hw = fp.w / 2, hh = fp.h / 2;
      const clampX = Math.max(-hw + fp.rx + 4, Math.min(hw - fp.rx - 4, offset));
      const clampY = Math.max(-hh + fp.rx + 4, Math.min(hh - fp.rx - 4, offset));
      if (side === 'top') return { x: node.x + clampX, y: node.y - hh };
      if (side === 'bottom') return { x: node.x + clampX, y: node.y + hh };
      if (side === 'left') return { x: node.x - hw, y: node.y + clampY };
      return { x: node.x + hw, y: node.y + clampY };
    }
    const r = fp.r;
    const clamped = Math.max(-r * 0.62, Math.min(r * 0.62, offset));
    const chord = Math.sqrt(Math.max(1, r * r - clamped * clamped));
    if (side === 'top') return { x: node.x + clamped, y: node.y - chord };
    if (side === 'bottom') return { x: node.x + clamped, y: node.y + chord };
    if (side === 'left') return { x: node.x - chord, y: node.y + clamped };
    return { x: node.x + chord, y: node.y + clamped };
  }

  // Find complete rows/columns before partitioning outliers by their bearing.
  function buildBusPlan(edges, objects, presetId, options = {}) {
    const threshold = Number.isInteger(options.busThreshold)?options.busThreshold:DEFAULT_BUS_DEGREE;
    const incident = new Map(), edgeRoutes = new Map(), trunks = [], groups = [];
    for (const edge of edges) {
      if (edge.base_edge || edge.geometry === 'ring' || edge.source_point || edge.target_point) continue;
      for (const [id, other] of [[edge.source, edge.target],[edge.target, edge.source]]) {
        const hub = objects.get(id), peer = objects.get(other);
        if (!hub || !peer || hub === peer || hub.w != null || peer.w != null || peer.kind==='junction') continue;
        if (!incident.has(hub)) incident.set(hub, []);
        incident.get(hub).push({edge, peer});
      }
    }
    const reserved = new Set(), byPort = new Map();
    for (const [hub, items] of incident) {
      if (items.length <= threshold) continue;
      const buckets = new Map();
      for (const item of items) {
        for (const axis of ['x','y']) {
          const key = axis + ':' + Math.round(item.peer[axis]/4);
          if (!buckets.has(key)) buckets.set(key, {axis, row:[]});
          buckets.get(key).row.push(item);
        }
      }
      function add(axis, items) {
        const along = axis==='y'?'x':'y';
        const row = items.filter(it=>!reserved.has(it.edge));
        if (row.length<3 || new Set(row.map(it=>it.peer[along])).size<3) return;
        const sign = Math.sign(row[0].peer[axis]-hub[axis]);
        if (!sign || row.some(it=>Math.sign(it.peer[axis]-hub[axis])!==sign)) return;
        const side = axis==='y' ? (sign>0?'bottom':'top') : (sign>0?'right':'left');
        const back = {top:'bottom',bottom:'top',left:'right',right:'left'}[side];
        const port = portOnNode(hub,side,0,presetId);
        const end = Math.min(...row.map(it=>sign*portOnNode(it.peer,back,0,presetId)[axis]));
        if (end-sign*port[axis]<48) return;
        const group = {axis,along,side,back,port,hub,row,mid:(port[axis]+sign*end)/2};
        groups.push(group);
        for (const it of row) {
          reserved.add(it.edge);
          const key = it.peer.id+':'+back;
          if (!byPort.has(key)) byPort.set(key,[]);
          it.siblings=byPort.get(key);
          it.siblings.push(it);
        }
      }
      for (const b of [...buckets.values()].sort((a,b)=>b.row.length-a.row.length)) add(b.axis,b.row);
      for (const axis of ['y','x']) for (const sign of [1,-1]) {
        add(axis, items.filter(({peer})=>sign*(peer[axis]-hub[axis])>Math.abs(peer[axis==='x'?'y':'x']-hub[axis])));
      }
    }
    for (const g of groups) {
      const {axis,along,side,back,port,hub,row,mid}=g;
      const neighbours=groups.filter(o=>o.axis===axis && Math.abs(o.mid-mid)<36);
      const rail=Math.round(mid+(neighbours.indexOf(g)-(neighbours.length-1)/2)*40);
      const id='bus-'+hub.id+'-'+side, taps=[{...port,[axis]:rail}];
      const routes=[];
      for (const it of row) {
        const fp=Presets.nodeFootprint(it.peer,presetId);
        const span=fp.shape==='circle'?fp.r*1.2:(axis==='y'?fp.w:fp.h)-2*(fp.rx+4);
        const offset=(it.siblings.indexOf(it)-(it.siblings.length-1)/2)*Math.min(22,span/Math.max(1,it.siblings.length-1));
        const end=portOnNode(it.peer,back,offset,presetId);
        const tap={...end,[axis]:rail};
        taps.push(tap);
        const points=[port,taps[0],tap,end];
        routes.push([it.edge.id,{points:it.edge.source===hub.id?points:points.reverse(),busId:id}]);
      }
      const lo=Math.min(...taps.map(p=>p[along])), hi=Math.max(...taps.map(p=>p[along]));
      const a={[axis]:rail,[along]:lo}, b={[axis]:rail,[along]:hi};
      // Fall back to the individual obstacle router if a shared trunk is obstructed.
      const blocked=(options.boxes||[]).some(box=>segHitsBox(a,b,box) || routes.some(([,r],index)=>{
        const edge=row[index].edge;
        if(box.id===edge.source||box.id===edge.target)return false;
        return segHitsBox(r.points[0],r.points[1],box)||segHitsBox(r.points[2],r.points[3],box);
      }));
      if (blocked) continue;
      for (const [key,val] of routes) edgeRoutes.set(key,val);
      trunks.push({id,hubId:hub.id,orientation:axis==='y'?'horizontal':'vertical',
        x1:a.x,y1:a.y,x2:b.x,y2:b.y,taps,edgeCount:row.length});
    }
    return {edgeRoutes,trunks};
  }

  // U08: Strict 0°/45°/90° octilinear corridor routing with parallel lane spacing.
  function octilinearPoints(s, t, parallelOffset = 0) {
    const dx = t.x - s.x, dy = t.y - s.y;
    const adx = Math.abs(dx), ady = Math.abs(dy);
    const sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1;
    let pts;
    if (adx < 1e-8 || ady < 1e-8 || Math.abs(adx - ady) < 1e-8) {
      pts = [s, t];
    } else if (adx > ady) {
      // Horizontal approach + 45° diagonal + horizontal exit (centered symmetry)
      const diag = ady;
      const straight = (adx - diag) / 2;
      const p1 = { x: s.x + sx * straight, y: s.y };
      const p2 = { x: p1.x + sx * diag, y: t.y };
      pts = [s, p1, p2, t];
    } else {
      // Vertical approach + 45° diagonal + vertical exit
      const diag = adx;
      const straight = (ady - diag) / 2;
      const p1 = { x: s.x, y: s.y + sy * straight };
      const p2 = { x: t.x, y: p1.y + sy * diag };
      pts = [s, p1, p2, t];
    }
    if (Math.abs(parallelOffset) > 0.1 && pts.length >= 2) {
      // Shift every segment strictly along its own unit normal and intersect consecutive shifted lines
      // so every resulting segment preserves exact 0° / 45° / 90° angle!
      const segs = [];
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const vx = b.x - a.x, vy = b.y - a.y, len = Math.hypot(vx, vy) || 1;
        const nx = -vy / len * parallelOffset, ny = vx / len * parallelOffset;
        segs.push({ a: { x: a.x + nx, y: a.y + ny }, b: { x: b.x + nx, y: b.y + ny }, vx, vy });
      }
      const shifted = [segs[0].a];
      for (let i = 1; i < segs.length; i++) {
        const s1 = segs[i - 1], s2 = segs[i];
        const den = s1.vx * s2.vy - s1.vy * s2.vx;
        if (Math.abs(den) < 1e-8) {
          shifted.push(s1.b);
        } else {
          const dx0 = s2.a.x - s1.a.x, dy0 = s2.a.y - s1.a.y;
          const tHit = (dx0 * s2.vy - dy0 * s2.vx) / den;
          shifted.push({ x: s1.a.x + tHit * s1.vx, y: s1.a.y + tHit * s1.vy });
        }
      }
      shifted.push(segs.at(-1).b);
      pts = shifted;
    }
    return simplifyPolyline(pts);
  }

  // U06: Lightweight zero-dependency orthogonal obstacle-avoidance search.
  function routeOrthogonalAvoid(s, t, obstacles, existingSegments, options = {}) {
    const pad = options.pad ?? 14;
    const width = options.width || 1600;
    const height = options.height || 1000;
    const candidates = [];

    // 0-bend / 1-bend L candidates
    if (s.x === t.x || s.y === t.y) {
      candidates.push([s, t]);
    } else {
      candidates.push([s, { x: t.x, y: s.y }, t]);
      candidates.push([s, { x: s.x, y: t.y }, t]);
    }

    // Build candidate X and Y corridor lanes from midpoints + obstacle clearances
    const xLanes = new Set([Math.round((s.x + t.x) / 2)]);
    const yLanes = new Set([Math.round((s.y + t.y) / 2)]);
    for(const delta of [-24,24]){
      xLanes.add(s.x+delta);xLanes.add(t.x+delta);
      yLanes.add(s.y+delta);yLanes.add(t.y+delta);
    }
    const minX = Math.min(s.x, t.x) - 80, maxX = Math.max(s.x, t.x) + 80;
    const minY = Math.min(s.y, t.y) - 80, maxY = Math.max(s.y, t.y) + 80;
    for (const box of obstacles) {
      if (box.right >= minX && box.left <= maxX && box.bottom >= minY && box.top <= maxY) {
        xLanes.add(Math.round(box.left - pad));
        xLanes.add(Math.round(box.right + pad));
        yLanes.add(Math.round(box.top - pad));
        yLanes.add(Math.round(box.bottom + pad));
      }
    }
    // Add modest outer escape lanes if direct box region is congested
    xLanes.add(Math.max(40, Math.round(Math.min(s.x, t.x) - 44)));
    xLanes.add(Math.min(width - 40, Math.round(Math.max(s.x, t.x) + 44)));
    yLanes.add(Math.max(118, Math.round(Math.min(s.y, t.y) - 44)));
    yLanes.add(Math.min(height - 108, Math.round(Math.max(s.y, t.y) + 44)));

    for (const lx of xLanes) {
      if (lx < 32 || lx > width - 32) continue;
      candidates.push([s, { x: lx, y: s.y }, { x: lx, y: t.y }, t]);
    }
    for (const ly of yLanes) {
      if (ly < 105 || ly > height - 98) continue;
      candidates.push([s, { x: s.x, y: ly }, { x: t.x, y: ly }, t]);
    }

    // When a caption blocks the last approach, step around its nearest
    // side. Extra bends live only in the projected route, never in v2 via.
    if(options.valid){
      for(const [from,to,reverse] of [[s,t,false],[t,s,true]]){
        for(const axis of ['x','y']){
          const side=axis==='x'?'y':'x',sign=Math.sign(to[axis]-from[axis]);
          const near=axis==='x'?'left':'top',far=axis==='x'?'right':'bottom';
          const lo=axis==='x'?'top':'left',hi=axis==='x'?'bottom':'right';
          for(const b of obstacles){
            if(to[side]<=b[lo]||to[side]>=b[hi])continue;
            const enter=b[sign>0?near:far]-sign*12,exit=b[sign>0?far:near]+sign*7;
            if((enter-from[axis])*sign<16||(to[axis]-exit)*sign<16)continue;
            for(const shift of [b[lo]-8,b[hi]+8]){
              if(shift<32||shift>(axis==='x'?height-100:width-32))continue;
              const pts=[from,{...from,[axis]:enter},{[axis]:enter,[side]:shift},
                {[axis]:exit,[side]:shift},{...to,[axis]:exit},to];
              candidates.push(reverse?pts.reverse():pts);
            }
          }
        }
      }
    }
    let best = null, bestScore = Infinity;
    for (const raw of candidates) {
      const pts = simplifyPolyline(raw);
      if(options.valid&&!options.valid(pts))continue;
      let obsHits = 0, crossings = 0, overlaps = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        for (const box of obstacles) {
          if (segHitsBox(a, b, box)) obsHits++;
        }
        for (const seg of existingSegments) {
          const hit = segmentIntersect(a, b, seg.a, seg.b);
          if (!hit) {
            const axis=a.x===b.x?'x':'y', along=axis==='x'?'y':'x';
            if(seg.a[axis]===seg.b[axis]&&Math.abs(seg.a[axis]-a[axis])<12&&
              Math.min(Math.max(a[along],b[along]),Math.max(seg.a[along],seg.b[along]))-
              Math.max(Math.min(a[along],b[along]),Math.min(seg.a[along],seg.b[along]))>10)crossings+=8;
            continue;
          }
          if (hit.overlap) overlaps++;
          else crossings+=Math.min(dist(a,hit),dist(b,hit),dist(seg.a,hit),dist(seg.b,hit))<15 ? 10 : 1;
        }
      }
      const bends = Math.max(0, pts.length - 2);
      const len = polylineLength(pts);
      const short=pts.length>2 && (dist(pts[0],pts[1])<12||dist(pts.at(-1),pts.at(-2))<12);
      const centering=pts.length===4 ? Math.abs(dist(pts[0],pts[1])-dist(pts[2],pts[3]))*.008 : 0;
      const score = centering+(short?100:0)+obsHits * 10000 + overlaps * 4000 + crossings * 12 + bends * 24 + len * 0.04;
      if (score < bestScore) {
        bestScore = score;
        best = { points: pts, obsHits, crossings, overlaps, score };
      }
    }
    return best || { points: [s, {x:s.x,y:t.y}, t], obsHits: 0, crossings: 0, overlaps: 0, score: Infinity };
  }

  // Compute crossing bridge hops automatically on routed orthogonal/octilinear segments.
  function computeAutoHops(routedList) {
    const hopsByEdge = new Map();
    const allSegs = [], placed=[];
    for (const item of routedList) {
      const pts = item.points;
      for (let i = 1; i < pts.length; i++) {
        allSegs.push({ busId:item.busId, edge: item.edge, a: pts[i - 1], b: pts[i], horiz: Math.abs(pts[i - 1].y - pts[i].y) < 0.05 });
      }
    }
    for (let i = 0; i < allSegs.length; i++) {
      for (let j = i + 1; j < allSegs.length; j++) {
        const s1 = allSegs[i], s2 = allSegs[j];
        if (s1.edge.id === s2.edge.id) continue;
        if(s1.busId && s1.busId===s2.busId)continue;
        const hit = segmentIntersect(s1.a, s1.b, s2.a, s2.b);
        if (!hit || hit.overlap) continue;
        // Skip crossings within 12px of a bend/endpoint so hop arcs stay crisp.
        const nearEnd = p => dist(hit, p) < 12;
        if (nearEnd(s1.a) || nearEnd(s1.b) || nearEnd(s2.a) || nearEnd(s2.b)) continue;
        // Prefer drawing the hop bridge on the horizontal segment (classic schematic convention).
        const host = s1.busId && s2.busId ? (s1.horiz?s2:s1) : s1.horiz && !s2.horiz ? s1 : !s1.horiz && s2.horiz ? s2 : s2;
        const list = hopsByEdge.get(host.edge.id) || [];
        if (!placed.some(h => dist(h,hit)<17)) {
          placed.push(hit);
          const ang = Math.atan2(host.b.y - host.a.y, host.b.x - host.a.x) * 180 / Math.PI;
          const under=host===s1?s2:s1;
          list.push({underId:under.edge.id,underBus:!!under.busId, x: Math.round(hit.x * 100) / 100, y: Math.round(hit.y * 100) / 100, angle: ang });
          hopsByEdge.set(host.edge.id, list);
        }
      }
    }
    return hopsByEdge;
  }

  function obstaclesFor(m, objects, presetId) {
    const boxes=[];
    for (const n of objects.values()) {
      if (n.w != null) {
        const x=n.labelAt?.[0]??n.x+24,y=n.labelAt?.[1]??n.y+34;
        if(n.label)boxes.push({left:x-5,right:x+measure(n.label,17)+6,top:y-20,bottom:y+9});
        if(n.note)boxes.push({left:n.x+18,right:n.x+50+measure(n.note,11),top:n.y+40,bottom:n.y+72});
        if(n.tag)boxes.push({left:n.x+n.w-30-n.tag.length*8,right:n.x+n.w-18,top:n.y+18,bottom:n.y+39});
        continue;
      }
      if(n.kind==='junction'||n.members)continue;
      const fp=Presets.nodeFootprint(n,presetId);
      boxes.push(boxForNode(n,presetId,7));
      if(fp.shape!=='circle')continue;
      const lines=Array.isArray(n.label)?n.label:[n.label||''];
      const w=Math.max(...lines.map(l=>measure(l,13)),measure(n.meta||'',10))+24;
      const x=n.x+(n.labelOffset?.[0]||0),y=n.y+fp.r+9+(n.labelOffset?.[1]||0);
      boxes.push({left:x-w/2,right:x+w/2,top:y-4,bottom:y+lines.length*19+(n.meta?16:0)+5});
    }
    for(const a of m.annotations||[]) boxes.push({left:a.x-4,right:a.x+(a.w||240)+4,top:a.y-5,bottom:a.y+30+(a.lines||[]).length*16});
    return boxes;
  }
  const measure=(s,size)=>Array.from(String(s)).reduce((v,c)=>v+size*(c.charCodeAt(0)>255?1:.6),0);

  const normal={left:[-1,0],right:[1,0],top:[0,-1],bottom:[0,1]};
  function sides(n,other,anchor) {
    const dx=other.x-n.x,dy=other.y-n.y;
    const first=dx>0?'right':'left',second=dy>0?'bottom':'top';
    const order=Math.abs(dx)>Math.abs(dy)?[first,second]:[second,first];
    return [...new Set([...(Object.hasOwn(normal,anchor)?[anchor]:[]),...order,...Object.keys(normal)])];
  }

  function planRoutes(m, visibleEdges, objects, options = {}) {
    const mode = ROUTING_MODES.includes(options.routingMode) ? options.routingMode : 'curated';
    if(mode==='curated')return null;
    const presetId=options.presetId||'precision-disc', oct=mode==='octilinear';
    const boxes=obstaclesFor(m,objects,presetId);
    const edgeGeos=new Map(), existingSegments=[], routed=[];
    const baseEdges=visibleEdges.filter(e=>!e.base_edge&&e.geometry!=='ring');
    const fabric=buildBusPlan(baseEdges,objects,presetId,{
      busThreshold:options.busThreshold, boxes
    });
    const center=(id)=>{
      const n=objects.get(id)||id;
      return {x:n.x+(n.w||0)/2,y:n.y+(n.h||0)/2};
    };
    const bus=oct?{edgeRoutes:new Map(),trunks:[]}:fabric;
    // A high fan-out row uses ordered ports even when the trunks are disabled.
    const preferred=(e,end)=>{
      const row=fabric.edgeRoutes.get(e.id);
      if(!row)return e[end+'_anchor'];
      const [a,b]=end==='source'?row.points:row.points.slice().reverse();
      return sides(a,b)[0];
    };
    const ports=new Map(), occupied=new Map(), pairs=new Map();
    for(const e of baseEdges){
      if(bus.edgeRoutes.has(e.id))continue;
      const key=JSON.stringify([e.source,e.target].sort());
      if(!pairs.has(key))pairs.set(key,[]);
      pairs.get(key).push(e);
      for(const end of ['source','target']){
        const id=e[end],other=center(e[end==='source'?'target':'source']);
        const side=sides(center(id),other,preferred(e,end))[0],key=id+':'+side;
        if(!ports.has(key))ports.set(key,[]);
        ports.get(key).push({e,v:normal[side][0]?other.y:other.x});
      }
    }
    for(const list of ports.values())list.sort((a,b)=>a.v-b.v);
    function choices(e,end){
      const id=e[end], n=objects.get(id), point=e[end+'_point'];
      if(point||!n||n.kind==='junction')return [{p:point||center(id),v:[0,0],cost:0}];
      const other=center(e[end==='source'?'target':'source']);
      return sides(center(id),other,preferred(e,end)).map((side,i)=>{
        const set=ports.get(id+':'+side),index=set?.findIndex(x=>x.e===e)??-1;
        const fp=n.w!=null?n:Presets.nodeFootprint(n,presetId);
        const span=fp.shape==='circle'?fp.r*1.2:(normal[side][0]?fp.h:fp.w)-2*((fp.rx||0)+4);
        const shift=index<0?0:(index-(set.length-1)/2)*Math.min(14,span/Math.max(1,set.length-1));
        let offset=n.sla&&side==='bottom'?Math.max(14,shift+26):shift;
        if(index<0){
          const axis=normal[side][0]?'y':'x';
          const used=occupied.get(id+':'+side)||[];
          for(const d of [0,20,-20,36,-36]) {
            const p=portOnNode(n,side,d,presetId);
            if(used.every(q=>Math.abs(p[axis]-q[axis])>=11)){offset=d;break;}
          }
        }
        return {p:portOnNode(n,side,offset,presetId),v:normal[side],cost:i*18+(i&&preferred(e,end)?24:0)};
      });
    }
    function solve(e) {
      const obs=boxes.filter(b=>b.id!==e.source&&b.id!==e.target);
      const group=pairs.get(JSON.stringify([e.source,e.target].sort()));
      let best=null;
      for(const a of choices(e,'source'))for(const b of choices(e,'target')){
        const penalty=a.cost+b.cost;
        if(best&&best.score<penalty)continue;
        const s=a.p,t=b.p;
        const outward=(port,next)=>!port.v.some(Boolean)||
          (next.x-port.p.x)*port.v[0]+(next.y-port.p.y)*port.v[1]>0;
        const valid=pts=>pts.length>=2&&outward(a,pts[1])&&outward(b,pts.at(-2));
        if(oct){
          // Equal signed normal offsets for both directions, with the ends
          // projected back to the actual contours along the terminal rays.
          let pts=octilinearPoints(s,t);
          if(fabric.edgeRoutes.has(e.id)&&!penalty){
            const axis=a.v[1]?'y':'x',cross=axis==='x'?'y':'x';
            const v=Math.sign(t[axis]-s[axis]),u=Math.sign(t[cross]-s[cross]);
            const rise=Math.abs(t[axis]-s[axis]),run=Math.abs(t[cross]-s[cross]);
            // Ordered parallel lanes through the centre, including opposite
            // fans. Shorter spans need only a single diagonal transition.
            const lead=Math.min(15,rise*.22);
            if(run>rise-2*lead){
              const list=ports.get(e.source+':'+preferred(e,'source'));
              const rank=list.findIndex(x=>x.e===e)-(list.length-1)/2;
              const mid=rise/2-rank*Math.min(12,(rise-2*lead-18)/list.length);
              const p={...s,[axis]:s[axis]+v*lead},q={...t,[axis]:t[axis]-v*lead};
              pts=simplifyPolyline([s,p,{[axis]:s[axis]+v*mid,[cross]:s[cross]+u*(mid-lead)},
                {[axis]:s[axis]+v*mid,[cross]:t[cross]-u*(rise-lead-mid)},q,t]);
            }
          }
          if(group.length>1){
            const extent=id=>{
              const n=objects.get(id);
              if(!n||n.kind==='junction')return 0;
              const fp=n.w!=null?n:Presets.nodeFootprint(n,presetId);
              return Math.min(fp.w,fp.h)*.8;
            };
            const spacing=Math.min(10,extent(e.source)/(group.length-1),extent(e.target)/(group.length-1));
            const offset=(group.indexOf(e)-(group.length-1)/2)*spacing*(e.source<e.target?1:-1);
            pts=octilinearPoints(center(e.source),center(e.target),offset);
            for(const [end,reverse] of [['source',false],['target',true]]){
              const n=objects.get(e[end]);
              if(!n||n.kind==='junction')continue;
              const fp=n.w!=null?{...n,rx:0}:Presets.nodeFootprint(n,presetId),c=center(e[end]);
              const inside=p=>{
                const x=Math.abs(p.x-c.x)-fp.w/2+fp.rx,y=Math.abs(p.y-c.y)-fp.h/2+fp.rx;
                return Math.hypot(Math.max(0,x),Math.max(0,y))<=fp.rx;
              };
              if(reverse)pts.reverse();
              while(pts.length>2&&inside(pts[1]))pts.shift();
              let lo=pts[0],hi=pts[1];
              if(hi&&inside(lo))for(let k=0;k<35;k++){
                const mid={x:(lo.x+hi.x)/2,y:(lo.y+hi.y)/2};
                if(inside(mid))lo=mid;else hi=mid;
              }
              if(hi)pts[0]=lo;
              if(reverse)pts.reverse();
            }
          }
          if(pts.length>1&&(group.length>1||valid(pts))){
            let score=penalty+polylineLength(pts)*.05;
            for(let j=1;j<pts.length;j++){
              if(obs.some(o=>segHitsBox(pts[j-1],pts[j],o)))score+=10000;
              if(existingSegments.some(o=>segmentIntersect(pts[j-1],pts[j],o.a,o.b)?.overlap))score+=4000;
            }
            if(!best||score<best.score)best={points:pts,score};
            if(group.length>1||(fabric.edgeRoutes.has(e.id)&&!penalty&&score<4000))return pts;
          }
        }
        const candidate=routeOrthogonalAvoid(s,t,obs,existingSegments,{width:m.width,height:m.height,valid});
        if(oct&&Number.isFinite(candidate.score)){
          const corners=candidate.points, beveled=[s];
          for(let i=1;i<corners.length-1;i++){
            const p=corners[i],l=corners[i-1],r=corners[i+1];
            const size=Math.min(42,dist(l,p)*.35,dist(p,r)*.35);
            const towards=q=>({x:p.x+Math.sign(q.x-p.x)*size,y:p.y+Math.sign(q.y-p.y)*size});
            const x=towards(l),y=towards(r);
            if(obs.some(box=>segHitsBox(x,y,box)))beveled.push(p);
            else beveled.push(x,y);
          }
          candidate.points=[...beveled,t];
        }
        const score=candidate.score+penalty+(oct?100:0);
        if(!best||score<best.score)best={points:candidate.points,score};
      }
      return best.points;
    }
    for(const e of [...baseEdges].sort((a,b)=>Number(bus.edgeRoutes.has(b.id))-Number(bus.edgeRoutes.has(a.id)))){
      const rail=bus.edgeRoutes.get(e.id), pts=rail?.points||solve(e);
      const geo=buildGeoFromPoints(pts,options.cornerRadius??8,rail||oct?null:options.roundPath);
      geo.busId=rail?.busId;
      if(!oct&&geo.points.length>=2)for(const end of ['source','target']){
        const [p,q]=end==='source'?geo.points:geo.points.slice().reverse();
        const key=e[end]+':'+sides(p,q)[0];
        if(!occupied.has(key))occupied.set(key,[]);
        occupied.get(key).push(p);
      }
      edgeGeos.set(e.id,geo);
      routed.push({edge:e,points:geo.points,busId:geo.busId});
      for(let i=1;i<geo.points.length;i++)existingSegments.push({a:geo.points[i-1],b:geo.points[i]});
    }
    const hopsByEdge=oct?new Map():computeAutoHops(routed);
    function placeLabel(geo,w,h){
      let best=null;
      for(const u of [.5,.35,.65,.2,.8,.1,.9]){
        const p=geo.at(u);
        for(const gap of [9,26,46,72,110])for(const [dx,dy] of [[0,-1],[0,1],[1,0],[-1,0]]){
          const x=p.x+dx*(gap+w/2),y=p.y+dy*(gap+h/2);
          const r={left:x-w/2-4,right:x+w/2+4,top:y-h/2-4,bottom:y+h/2+4};
          if(r.left<4||r.right>(m.width||1600)-4||r.top<106||r.bottom>(m.height||1000)-98)continue;
          let score=gap+Math.abs(u-.5)*100+Math.abs(dx)*8;
          if(boxes.some(b=>b.left<r.right&&b.right>r.left&&b.top<r.bottom&&b.bottom>r.top))score+=10000;
          if(existingSegments.some(s=>segHitsBox(s.a,s.b,r)))score+=2000;
          if(!best||score<best.score)best={x,y,r,score};
        }
      }
      if(best)boxes.push(best.r);
      return best||geo.at(.5);
    }
    return {mode,edgeGeos,trunks:bus.trunks,hopsByEdge,placeLabel};
  }

  // Persistable <=2-bend smart orthogonal route materializer for Edit.apply({kind:'smart-route'})
  // and the CLI fallback. Never moves pinned/locked nodes.
  function materializeSmartRoutes(m, objects, options = {}) {
    const presetId = m.style_preset || 'precision-disc';
    const endpointFn = options.endpoint;
    const centerFn = options.center;
    const nodeList = m.nodes;
    const allBoxes = nodeList.map(n => boxForNode(n, presetId, 12));
    const existingSegments = [];
    const routed = [];

    for (const e of m.edges) {
      if (e.base_edge || e.geometry === 'ring' || e.geometry === 'curve' || e.geometry === 'line' || e.locked) continue;
      const s = e.source_point ? { ...e.source_point } : endpointFn(e.source, e.source_anchor, centerFn(e.target, objects), objects, presetId);
      const t = e.target_point ? { ...e.target_point } : endpointFn(e.target, e.target_anchor, centerFn(e.source, objects), objects, presetId);
      for(const [p,offset] of [[s,e.source_offset],[t,e.target_offset]])if(offset){p.x+=offset[0];p.y+=offset[1];}
      const obstacles = allBoxes.filter(b => b.id !== e.source && b.id !== e.target);
      const best = routeOrthogonalAvoid(s, t, obstacles, existingSegments, {
        width: m.width || 1600,
        height: m.height || 1000,
        pad: 14
      });
      const inner = best.points.slice(1, -1);
      if (inner.length <= 2) {
        e.via = inner.map(p => [p.x, p.y]);
        if (!e.via.length) delete e.via;
      }
      routed.push({ edge: e, points: best.points });
      for (let i = 1; i < best.points.length; i++) {
        existingSegments.push({ edgeId: e.id, a: best.points[i - 1], b: best.points[i] });
      }
    }
    const hops = computeAutoHops(routed);
    for (const e of m.edges) {
      if(!routed.some(r=>r.edge===e))continue;
      const list = hops.get(e.id);
      if (list && list.length) {
        e.gaps = list.map(h => ({ x: h.x, y: h.y }));
        e.hops = list.map(h => [h.x, h.y]);
      } else if (e.hops) {
        delete e.hops; delete e.gaps;
      }
    }
    return { routedCount: routed.length, hopCount: [...hops.values()].reduce((a, b) => a + b.length, 0) };
  }

  return {
    ROUTING_MODES,
    DEFAULT_BUS_DEGREE,
    planRoutes,
    buildBusPlan,
    octilinearPoints,
    routeOrthogonalAvoid,
    computeAutoHops,
    segmentIntersect,
    materializeSmartRoutes
  };
});
