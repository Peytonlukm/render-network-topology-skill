/* Topology V3 Multi-Projection Dedicated View Renderers (Phase 3.3):
 *   #10 hop-path      — Horizontal Hop-Path Ribbon (ThousandEyes OBS-07)
 *   #17 rack          — EIA-310 Rack U-Elevation (NetBox OBS-08)
 *   #24 sankey        — Bandwidth-Weighted Sankey Corridor (Kentik OBS-09 + CROSS-10)
 *   #30 chord         — Radial Chord Peering Matrix (SEC-01 + OBS-09)
 *   #33 exploded-25d  — Single-Axis 2.5D Exploded Stack (U10, CROSS-05 + NET-05)
 *
 * Lossless same-JSON projections: never mutate canonical IDs or topology facts,
 * and strictly enforce no-fabrication fallbacks when optional metadata is absent.
 * Zero external dependencies; runs identically in Node and offline browser HTML.
 */
(function (root, factory) {
  const presets = typeof module === 'object' && module.exports ? require('./presets.js') : root.TopologyV3Presets;
  const api = factory(presets);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TopologyV3Views = api;
})(typeof globalThis === 'object' ? globalThis : this, function (Presets) {
  'use strict';

  const PROJECTION_MODES = Object.freeze(['topology', 'hop-path', 'rack', 'sankey', 'chord', 'exploded-25d']);
  const PROJECTION_META = Object.freeze({
    topology: { id: 'topology', archetype: '02', label: '2D 拓扑画布', shortLabel: '2D 拓扑' },
    'hop-path': { id: 'hop-path', archetype: '10', label: '#10 逐跳路径带', shortLabel: '逐跳路径带' },
    rack: { id: 'rack', archetype: '17', label: '#17 机架 U 位立面', shortLabel: '机架 U 位' },
    sankey: { id: 'sankey', archetype: '24', label: '#24 桑基带宽走廊', shortLabel: '桑基带宽' },
    chord: { id: 'chord', archetype: '30', label: '#30 径向弦矩阵', shortLabel: '径向弦矩阵' },
    'exploded-25d': { id: 'exploded-25d', archetype: '33', label: '#33 单轴 2.5D 爆炸栈', shortLabel: '2.5D 爆炸栈' }
  });

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const f = n => String(Math.round(Number(n) * 1000) / 1000);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function charUnits(ch) {
    return /[^\x00-\x7f]|[MWmw@%]/.test(ch) ? 1.02 : /[A-Z]/.test(ch) ? 0.79 : /[ilI.,:;|! ]/.test(ch) ? 0.42 : 0.64;
  }
  function approxWidth(str, size = 12) {
    let u = 0;
    for (const ch of String(str || '')) u += charUnits(ch);
    return u * size;
  }
  function shorten(str, maxW, size = 12) {
    const s = String(str || '');
    if (approxWidth(s, size) <= maxW) return s;
    let out = '';
    for (const ch of s) {
      if (approxWidth(out + ch + '…', size) > maxW) break;
      out += ch;
    }
    return (out || s.slice(0, 1)) + '…';
  }

  function sw(v, exportSafe) {
    return Presets ? Presets.exportStrokeWidth(v, exportSafe) : (Number(v) || 1.5);
  }

  function statusTone(status, p, isa101) {
    if (status === 'failure' || status === 'alert') return p.failure;
    if (status === 'warning') return p.amber;
    return isa101 ? p.line : p.blue;
  }

  function formatBw(gbps) {
    if (!Number.isFinite(gbps) || gbps <= 0) return '';
    return gbps >= 1000 ? `${gbps / 1000}T` : `${gbps}G`;
  }

  // Try the actual cubic first. A previously placed badge can exclude up
  // to two candidate rows in a gutter, including off-grid curve positions.
  const fullGutter = new Error('Projection label capacity exceeded');
  function badgeLayout(occupied, top, bottom, gutterX) {
    return (mid, w, col, curve) => {
      const fits = pt => pt.y >= top && pt.y <= bottom && occupied.every(b =>
        Math.abs(pt.x - b.x) >= (w + b.w) / 2 + 6 || Math.abs(pt.y - b.y) >= 15 + b.h / 2);
      const choices = [mid];
      if (curve) {
        const { x1, y1, x2, y2, dx } = curve;
        for (const u of [.36, .64, .22, .78, .1, .9]) {
          const v = 1 - u, t = u * u * (3 - 2 * u);
          choices.push({x:x1 + (x2 - x1) * t + 3 * dx * v * u * (v - u), y:y1 + (y2 - y1) * t});
        }
      }
      let pt = choices.find(fits);
      if (!pt) {
        const x = gutterX(col);
        const count = 1 + Math.floor((bottom - top) / 26);
        const free = new Uint8Array(count).fill(1);
        for (const b of occupied) {
          if (Math.abs(x - b.x) >= (w + b.w) / 2 + 6) continue;
          const lo = Math.ceil((b.y - b.h / 2 - 15 - top) / 26);
          const hi = Math.floor((b.y + b.h / 2 + 15 - top) / 26);
          free.fill(0, Math.max(0,lo), Math.max(0,hi + 1));
        }
        for (let i=0; i<count; i++) {
          const y = top + i * 26;
          if (free[i] && (!pt || Math.abs(y-mid.y)<Math.abs(pt.y-mid.y))) pt = {x,y,leader:true};
        }
      }
      if (!pt) throw fullGutter;
      occupied.push({...pt, w, h:20});
      return pt;
    };
  }

  function renderGlyph(n, x, y, size, ctx) {
    const { assets, prefix, theme, baseIcon, iconPalette, preset, isa101, categories } = ctx;
    const bounds = assets?.bounds?.[n.type];
    const cat = assets?.iconSystem?.categories?.[n.type] || categories?.[n.type] || 'network';
    const rawPal = iconPalette(n.icon_palette || baseIcon.id, theme);
    const pal = Presets ? Presets.resolveIconColors(rawPal, preset.id, theme, { isa101 }) : rawPal;
    const accent = pal.categories?.[cat] || pal.accent;
    const style = `--glyph-accent:${accent};--glyph-ink:${pal.ink};--glyph-muted:${pal.muted};--glyph-cut:${ctx.p.cardBg || pal.disc}`;
    if (bounds) {
      const [bx, by, bw, bh] = bounds;
      const side = Math.max(bw, bh) + (assets?.inkPadding?.[n.type] || 1);
      const vx = bx + (bw - side) / 2, vy = by + (bh - side) / 2;
      return `<g style="${style}"><svg class="node-glyph" x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(size)}" viewBox="${f(vx)} ${f(vy)} ${f(side)} ${f(side)}"><use href="#${prefix}-glyph-icon-${esc(n.type)}" width="64" height="64"/></svg></g>`;
    }
    return `<g style="${style}"><svg class="node-glyph neutral" x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(size)}" viewBox="0 0 64 64" fill="none" stroke="${pal.ink}" stroke-width="2.6"><use href="#${prefix}-icon-${esc(n.type)}"/></svg></g>`;
  }

  function honestBanner(x, y, w, text, p, exportSafe, tone = 'info') {
    const accent = tone === 'warn' ? p.amber : p.border;
    return `<g class="projection-honesty-banner" data-honesty-notice="true"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="28" rx="6" fill="${p.note}" stroke="${accent}" stroke-width="${sw(1, exportSafe)}" stroke-dasharray="4 3"/><text x="${f(x + 12)}" y="${f(y + 18)}" class="note-body" style="fill:${p.muted};font-size:11px">${esc(text)}</text></g>`;
  }

  function computeHopRanks(nodes, edges) {
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const adj = new Map(nodes.map(n => [n.id, []]));
    const inDeg = new Map(nodes.map(n => [n.id, 0]));
    const activeEdges = edges.filter(e => !e.base_edge && nodeMap.has(e.source) && nodeMap.has(e.target) && e.source !== e.target);
    for (const e of activeEdges) {
      adj.get(e.source).push(e.target);
      inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1);
    }
    const sortedNodes = [...nodes].sort((a, b) => (a.x - b.x) || (a.y - b.y) || a.id.localeCompare(b.id));
    let roots = sortedNodes.filter(n => (inDeg.get(n.id) || 0) === 0);
    if (!roots.length && sortedNodes.length) roots = [sortedNodes[0]];

    const rank = new Map();
    const queue = [];
    for (const r of roots) { rank.set(r.id, 0); queue.push(r.id); }
    const visitCount = new Map();
    while (queue.length) {
      const u = queue.shift();
      const ru = rank.get(u);
      for (const v of adj.get(u) || []) {
        const nextR = ru + 1;
        const cnt = (visitCount.get(v) || 0) + 1;
        if (cnt > nodes.length + 2) continue; // Cycle guard
        if (!rank.has(v) || (nextR > rank.get(v) && nextR < nodes.length)) {
          rank.set(v, nextR);
          visitCount.set(v, cnt);
          queue.push(v);
        }
      }
    }
    // Any disconnected/unreached cycle component gets deterministic x-based rank
    for (const n of sortedNodes) {
      if (!rank.has(n.id)) {
        const minX = sortedNodes[0].x, maxX = Math.max(minX + 1, sortedNodes.at(-1).x);
        const maxRank = Math.max(1, ...rank.values(), 0);
        rank.set(n.id, Math.round(((n.x - minX) / (maxX - minX)) * maxRank));
      }
    }
    // Compress sparse ranks to contiguous 0..K-1
    const distinct = [...new Set(rank.values())].sort((a, b) => a - b);
    const remap = new Map(distinct.map((r, idx) => [r, idx]));
    for (const [id, r] of rank.entries()) rank.set(id, remap.get(r));
    return { rank, colCount: Math.max(1, distinct.length), activeEdges };
  }

  /* =========================================================================
   * 1. #10 Hop-Path Ribbon ('hop-path')
   * ========================================================================= */
  function renderHopPath(ctx) {
    const { m, visibleNodes, visibleEdges, visibleGroups, p, exportSafe, isa101 } = ctx;
    const { rank, colCount, activeEdges } = computeHopRanks(visibleNodes, visibleEdges);
    const groupMap = new Map(visibleGroups.map(g => [g.id, g]));
    const domainOf = n => n.hop_domain || groupMap.get(n.group)?.label || (n.plane && Presets?.PLANE_META?.[n.plane]?.shortLabel) || '网络域';

    const hasMeasured = activeEdges.some(e => Number.isFinite(e.latency_ms) || Number.isFinite(e.loss_pct));
    const hasSynthetic = activeEdges.some(e => e.synthetic && (Number.isFinite(e.latency_ms) || Number.isFinite(e.loss_pct)));
    const tagOf = e => {
      const fields = [];
      if (Number.isFinite(e.latency_ms)) fields.push(`${e.latency_ms}ms`);
      if (Number.isFinite(e.loss_pct)) fields.push(`${e.loss_pct}% 丢包`);
      return fields.length ? fields.join(' · ') : shorten(e.label, 96, 10);
    };
    const gutter = Math.max(144, ...activeEdges.map(e => Math.ceil(approxWidth(tagOf(e),10)) + 30));
    const width = Math.max(ctx.width, 1200, 144 + colCount * (166 + gutter));
    const counts = Array(colCount).fill(0);
    for (const n of visibleNodes) counts[rank.get(n.id)]++;
    const topY = hasMeasured ? 128 : 162;
    const height = Math.max(ctx.height, topY + 220 + Math.max(260, ...counts.map(n => n * 72),
      ctx.reserveRows ? activeEdges.filter(tagOf).length * 52 : 0));
    const bottomY = height - 122;
    const leftX = 72, rightX = width - 72;
    const plotW = rightX - leftX, plotH = Math.max(260, bottomY - topY);

    const cols = Array.from({ length: colCount }, () => []);
    for (const n of visibleNodes) cols[rank.get(n.id) || 0].push(n);
    cols.forEach(c => c.sort((a, b) => (a.y - b.y) || a.id.localeCompare(b.id)));

    const colW = plotW / Math.max(1, colCount);
    const cardW = clamp(Math.floor(colW - gutter), 150, 206);
    const maxPerCol = Math.max(1, ...cols.map(c => c.length));
    const cardH = clamp(Math.floor((plotH - 64) / Math.max(maxPerCol, 1) - 18), 44, 68);

    // Build contiguous domain column bands
    const colDomains = cols.map(c => {
      if (!c.length) return '网络域';
      return [...new Set(c.map(domainOf))].join(' / ');
    });
    const bands = [];
    for (let i = 0; i < colCount; i++) {
      if (bands.length && bands.at(-1).name === colDomains[i]) bands.at(-1).end = i;
      else bands.push({ name: colDomains[i], start: i, end: i });
    }

    let regions = '', links = '', labels = '', nodesSvg = '';
    if (!hasMeasured) {
      regions += honestBanner(leftX, 122, plotW, '未提供实测逐跳时延（latency_ms）或丢包率（loss_pct），仅按拓扑连通跳序呈现路径，绝不编造指标。', p, exportSafe);
    }

    // Domain column backdrops + hop headers
    bands.forEach((b, bi) => {
      const bx = leftX + b.start * colW + 4;
      const bw = (b.end - b.start + 1) * colW - 8;
      const fill = bi % 2 === 0 ? p.zone : p.inner;
      regions += `<g class="hop-domain-band" data-hop-domain="${esc(b.name)}"><rect x="${f(bx)}" y="${f(topY)}" width="${f(bw)}" height="${f(plotH)}" rx="10" fill="${fill}" stroke="${p.rule}" stroke-width="${sw(1, exportSafe)}" stroke-dasharray="6 5"/><text x="${f(bx + 14)}" y="${f(topY + 22)}" class="region-title" style="font-size:13px">${esc(shorten(b.name, bw - 88, 13))}</text><text x="${f(bx + bw - 14)}" y="${f(topY + 21)}" class="eyebrow" text-anchor="end">HOP ${b.start + 1}${b.end > b.start ? '–' + (b.end + 1) : ''}</text></g>`;
    });

    // Position nodes inside columns
    const pos = new Map();
    cols.forEach((c, ci) => {
      const cx = leftX + (ci + 0.5) * colW;
      const innerTop = topY + 42, innerH = plotH - 56;
      const step = innerH / Math.max(1, c.length);
      c.forEach((n, idx) => {
        const cy = innerTop + (idx + 0.5) * step;
        pos.set(n.id, { x: cx, y: cy, col: ci, w: cardW, h: cardH });
      });
    });
    const place = badgeLayout([...pos.values()], topY + 54, bottomY - 16,
      col => leftX + (colCount === 1 ? .75 : col + 1) * colW);
    // Edges as smooth ribbons + honest telemetry pills
    let markers = '';
    activeEdges.forEach((e, idx) => {
      const s = pos.get(e.source), t = pos.get(e.target);
      if (!s || !t) return;
      const isAbnormal = ['failure', 'alert', 'warning'].includes(e.status) || (Number.isFinite(e.loss_pct) && e.loss_pct > 0);
      const stroke = e.status === 'failure' || e.status === 'alert' || (Number.isFinite(e.loss_pct) && e.loss_pct >= 2)
        ? p.failure
        : e.status === 'warning' || (Number.isFinite(e.loss_pct) && e.loss_pct > 0)
          ? p.amber
          : (isa101 ? p.line : (e.plane && Presets?.planeStyle(e.plane, p)?.color) || p.blue);
      const weight = sw(isAbnormal ? 2.8 : 2.1, exportSafe);
      const markerId = `${ctx.prefix}-hop-arr-${idx}`;
      markers += `<marker id="${markerId}" viewBox="0 0 10 10" refX="8.5" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto"><path d="M1 1.5 8.5 5 1 8.5" fill="none" stroke="${stroke}" stroke-width="${sw(1.6, exportSafe)}" stroke-linecap="round" stroke-linejoin="round"/></marker>`;

      const forward = t.col > s.col;
      const sameCol = t.col === s.col;
      let d, mid;
      if (forward) {
        const x1 = s.x + s.w / 2, y1 = s.y, x2 = t.x - t.w / 2, y2 = t.y;
        const dx = Math.max(36, (x2 - x1) * 0.48);
        d = `M ${f(x1)} ${f(y1)} C ${f(x1 + dx)} ${f(y1)} ${f(x2 - dx)} ${f(y2)} ${f(x2)} ${f(y2)}`;
        mid = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
      } else if (sameCol) {
        const dir = s.y < t.y ? 1 : -1;
        const x1 = s.x + s.w / 2, y1 = s.y, x2 = t.x + t.w / 2, y2 = t.y;
        const bulge = 26;
        d = `M ${f(x1)} ${f(y1)} C ${f(x1 + bulge)} ${f(y1)} ${f(x2 + bulge)} ${f(y2)} ${f(x2)} ${f(y2)}`;
        mid = { x: x1 + bulge * 0.75, y: (y1 + y2) / 2 + dir * 2 };
      } else {
        // Return / cyclic edge arched gracefully underneath
        const x1 = s.x, y1 = s.y + s.h / 2, x2 = t.x, y2 = t.y + t.h / 2;
        const dip = Math.min(bottomY - 12, Math.max(y1, y2) + 46);
        d = `M ${f(x1)} ${f(y1)} C ${f(x1)} ${f(dip)} ${f(x2)} ${f(dip)} ${f(x2)} ${f(y2)}`;
        mid = { x: (x1 + x2) / 2, y: dip - 10 };
      }

      const dash = (!forward || e.cyclic || e.plane === 'control') ? ' stroke-dasharray="5 4"' : '';
      links += `<g class="connection hop-edge" data-edge-id="${esc(e.id)}" data-source="${esc(e.source)}" data-target="${esc(e.target)}" ${Number.isFinite(e.latency_ms) ? `data-latency-ms="${e.latency_ms}"` : ''} ${Number.isFinite(e.loss_pct) ? `data-loss-pct="${e.loss_pct}"` : ''}><path class="connection-main" d="${d}" fill="none" stroke="${stroke}" stroke-width="${weight}" stroke-linecap="round"${dash} marker-end="url(#${markerId})"/></g>`;

      const tag = tagOf(e);
      if (tag) {
        const tw = Math.ceil(approxWidth(tag, 10) + 14);
        const pillStroke = isAbnormal ? stroke : p.border;
        const x1 = s.x + s.w / 2, x2 = t.x - t.w / 2;
        const origin = mid;
        mid = place(mid, tw, clamp(Math.min(s.col,t.col),0,colCount-2), forward ?
          {x1,x2,y1:s.y,y2:t.y,dx:Math.max(36,(x2-x1)*.48)} : null);
        if (mid.leader) links += `<path d="M${f(origin.x)} ${f(origin.y)} L${f(mid.x)} ${f(mid.y)}" stroke="${stroke}" stroke-dasharray="2 3" fill="none"/>`;
        labels += `<g class="hop-metric-pill" data-edge-label="${esc(e.id)}" transform="translate(${f(mid.x - tw / 2)} ${f(mid.y - 10)})"><rect width="${tw}" height="20" rx="10" fill="${p.paper}" stroke="${pillStroke}" stroke-width="${sw(1.1, exportSafe)}"/><text x="${f(tw / 2)}" y="13.5" class="edge-caption" text-anchor="middle" style="font-size:10px;fill:${p.ink}">${esc(tag)}</text></g>`;
      }
    });

    // Nodes as crisp hop cards
    visibleNodes.forEach(n => {
      const pt = pos.get(n.id);
      if (!pt) return;
      const isAbnormal = ['failure', 'alert', 'warning'].includes(n.status);
      const border = isAbnormal ? statusTone(n.status, p, isa101) : p.border;
      const iconSz = Math.min(26, pt.h - 14);
      const labelStr = Array.isArray(n.label) ? n.label.join(' ') : String(n.label || n.id);
      nodesSvg += `<g class="node hop-node" data-node-id="${esc(n.id)}" data-hop-index="${pt.col}" data-node-shape="rect" ${isAbnormal ? 'data-force-label="true"' : ''} transform="translate(${f(pt.x)} ${f(pt.y)})"><title>${esc(labelStr)}${n.meta ? ' · ' + esc(n.meta) : ''} · Hop ${pt.col + 1}</title>`;
      nodesSvg += `<rect class="node-disc node-card" x="${f(-pt.w / 2)}" y="${f(-pt.h / 2)}" width="${f(pt.w)}" height="${f(pt.h)}" rx="10" fill="${p.cardBg || p.inner}" stroke="${border}" stroke-width="${sw(isAbnormal ? 2.4 : 1.4, exportSafe)}"/>`;
      nodesSvg += `<rect x="${f(-pt.w / 2 + 1)}" y="${f(-pt.h / 2 + 8)}" width="3.5" height="${f(pt.h - 16)}" rx="1.75" fill="${statusTone(n.status, p, isa101)}"/>`;
      nodesSvg += renderGlyph(n, -pt.w / 2 + 12, -iconSz / 2, iconSz, ctx);
      const tx = -pt.w / 2 + 16 + iconSz;
      const avail = pt.w - iconSz - 24;
      nodesSvg += `<g class="node-label"><text x="${f(tx)}" y="${n.meta ? -3 : 4}" class="node-name" style="font-size:12px">${esc(shorten(labelStr, avail, 12))}</text>`;
      if (n.meta) nodesSvg += `<text x="${f(tx)}" y="13" class="node-meta" style="font-size:9.5px">${esc(shorten(n.meta, avail, 9.5))}</text>`;
      nodesSvg += `</g></g>`;
    });

    const legendItems = [
      { kind: 'line', color: isa101 ? p.line : p.blue, label: '逐跳转发路径' },
      { kind: 'dash', color: p.line, label: '控制/回环路径' },
      { kind: 'line', color: p.amber, label: '预警 / 轻微丢包' },
      { kind: 'line', color: p.failure, label: '故障 / 高丢包' }
    ];
    const footerExtras = [
      hasMeasured ? '逐跳气泡严格展示模型标注的时延与丢包数值' : '模型无实测时延/丢包字段，仅展示连通跳序',
      hasSynthetic ? '含显式标注的示例逐跳遥测数据（非实测）' : ''
    ].filter(Boolean);

    return {
      width, height, defs: markers,
      body: `<g class="regions">${regions}</g><g class="connections">${links}</g><g class="edge-labels">${labels}</g><g class="nodes">${nodesSvg}</g>`,
      legendItems,
      footerExtras,
      extraAttrs: [`data-hop-columns="${colCount}"`, hasMeasured ? 'data-hop-telemetry="measured"' : 'data-hop-telemetry="none"']
    };
  }

  /* =========================================================================
   * 2. #17 Rack U-Elevation ('rack')
   * ========================================================================= */
  function renderRackElevation(ctx) {
    const { m, visibleNodes, visibleEdges, p, exportSafe, isa101 } = ctx;
    const declaredRacks = Array.isArray(m.racks) ? m.racks : [];
    const rackMap = new Map(declaredRacks.map(r => [r.id, { ...r, inferred:!Number.isInteger(r.u_total),
      u_total: Number.isInteger(r.u_total) ? r.u_total : 0, mounted: [] }]));

    const unracked = [];
    for (const n of visibleNodes) {
      if (n.rack_id && Number.isInteger(n.u_start) && n.u_start >= 1) {
        if (!rackMap.has(n.rack_id)) rackMap.set(n.rack_id, { id:n.rack_id, label:n.rack_id, inferred:true, u_total:0, mounted:[] });
        const rack = rackMap.get(n.rack_id);
        if (rack.inferred) rack.u_total = Math.max(rack.u_total, n.u_start + (n.u_height || 1) - 1);
        rackMap.get(n.rack_id).mounted.push(n);
      } else {
        unracked.push(n);
      }
    }

    const racks = [...rackMap.values()].filter(r => r.u_total > 0);
    const hasRackData = racks.some(r => r.mounted.length > 0);
    const rackGap = 62;
    const width = Math.max(1200, ctx.width, hasRackData ?
      136 + racks.length * (286 + rackGap) + (unracked.length ? 300 : 0) : 0);
    const cols = Math.max(2, Math.min(Math.floor((width - 144) / 222), Math.ceil(Math.sqrt(unracked.length))));
    const portEdges = visibleEdges.filter(e => !e.base_edge && (e.port_a || e.port_b) &&
      visibleNodes.some(n => n.id === e.source) && visibleNodes.some(n => n.id === e.target));
    const inventory = !hasRackData ? visibleEdges.filter(e => !e.base_edge) : [];
    const portCols = Math.floor((width - 136) / 440);
    const portH = hasRackData && portEdges.length ? 38 + 24 * Math.ceil(portEdges.length / portCols) : 0;
    const topY = hasRackData ? 156 : 162;
    // Grow the projection, never the canonical model. Each U owns its
    // whole pitch, including the gap between adjacent stroked faceplates.
    const minPlot = hasRackData ? Math.max(68 + unracked.length * 54,
      ...racks.map(r => 60 + r.u_total * (r.mounted.some(n => (n.u_height || 1) === 1) ? 22 : 16)))
      : 60 + Math.ceil(unracked.length / cols) * 66 +
         (inventory.length ? 52 + Math.ceil(inventory.length / portCols) * 30 : 0);
    const height = Math.max(ctx.height, topY + Math.max(300,minPlot) + 120 + portH);
    const bottomY = height - 120 - portH;
    const leftX = 68, rightX = width - 68;
    const plotW = rightX - leftX, plotH = Math.max(300, bottomY - topY);

    let regions = '', links = '', labels = '', nodesSvg = '';

    if (!hasRackData) {
      // 100% honest fallback when a model has zero physical rack metadata
      regions += honestBanner(leftX, 122, plotW, '模型未提供机柜（racks）与 U 位坐标（rack_id / u_start），未自动编造物理机位；所有对象按未分配清单诚实呈现。', p, exportSafe, 'warn');
      const cellW = Math.floor((plotW - 24 - (cols - 1) * 16) / cols);
      const cellH = 54;
      regions += `<g class="unracked-tray" data-unracked-tray="true"><rect x="${f(leftX)}" y="${f(topY)}" width="${f(plotW)}" height="${f(plotH)}" rx="10" fill="${p.zone}" stroke="${p.rule}" stroke-width="${sw(1, exportSafe)}" stroke-dasharray="6 5"/><text x="${f(leftX + 18)}" y="${f(topY + 26)}" class="region-title" style="font-size:14px">未分配机柜 / U 位对象（${visibleNodes.length}）</text></g>`;
      visibleNodes.forEach((n, i) => {
        const c = i % cols, row = Math.floor(i / cols);
        const cx = leftX + 12 + c * (cellW + 16) + cellW / 2;
        const cy = topY + 46 + row * (cellH + 12) + cellH / 2;
        const isAbnormal = ['failure', 'alert', 'warning'].includes(n.status);
        const border = isAbnormal ? statusTone(n.status, p, isa101) : p.border;
        const labelStr = Array.isArray(n.label) ? n.label.join(' ') : String(n.label || n.id);
        nodesSvg += `<g class="node rack-unracked-node" data-node-id="${esc(n.id)}" data-unracked="true" ${isAbnormal ? 'data-force-label="true"' : ''} data-node-shape="rect" transform="translate(${f(cx)} ${f(cy)})"><rect class="node-disc node-card" x="${f(-cellW / 2)}" y="${f(-cellH / 2)}" width="${f(cellW)}" height="${f(cellH)}" rx="8" fill="${p.cardBg || p.inner}" stroke="${border}" stroke-width="${sw(isAbnormal ? 2.2 : 1.3, exportSafe)}"/>${renderGlyph(n, -cellW / 2 + 10, -13, 26, ctx)}<text x="${f(-cellW / 2 + 44)}" y="-2" class="node-name" style="font-size:12px">${esc(shorten(labelStr, cellW - 56, 12))}</text><text x="${f(-cellW / 2 + 44)}" y="14" class="node-meta" style="font-size:9.5px">${esc(shorten(n.meta || '未指定机柜/U位', cellW - 56, 9.5))}</text></g>`;
      });
      // Logical inventory only. Keep canonical bindings without inventing rack positions or cables.
      if (inventory.length) {
        const top = topY + 74 + Math.ceil(unracked.length / cols) * 66;
        const cell = (plotW - 36) / portCols;
        regions += `<text x="${leftX + 18}" y="${top}" class="region-title" style="font-size:13px">模型连接关系 · 未指定物理布线</text>`;
        inventory.forEach((e,i) => {
          const x = leftX + 18 + i % portCols * cell, y = top + 30 + Math.floor(i / portCols) * 30;
          links += `<g class="connection rack-relation" data-edge-id="${esc(e.id)}" data-source="${esc(e.source)}" data-target="${esc(e.target)}"><title>${esc(e.id)}</title><path class="connection-main" d="M ${f(x)} ${y-4} h 48" stroke="${p.blue}" stroke-width="2" fill="none"/><text x="${f(x+60)}" y="${y}" class="node-name" style="font-size:12px">${esc(shorten(e.source+' — '+e.target+' · '+(e.label||e.id),cell-80,12))}</text></g>`;
        });
      }
      return {
        width, height, defs: '',
        body: `<g class="regions">${regions}</g><g class="connections">${links}</g><g class="nodes">${nodesSvg}</g>`,
        legendItems: [{ kind: 'area', color: p.rule, label: '未分配 U 位暂存区（无编造机位）' }],
        footerExtras: ['模型未提供 rack_id/u_start，机架 U 位视图保持未分配诚实降级态'],
        extraAttrs: ['data-rack-mode="unracked-fallback"', `data-unracked-count="${visibleNodes.length}"`]
      };
    }

    // Reserve right tray for unracked cloud/logical objects if any exist
    const trayW = unracked.length ? clamp(Math.floor(plotW * 0.22), 230, 300) : 0;
    const racksAreaW = plotW - (trayW ? trayW + rackGap : 0);
    const rackW = clamp(Math.floor((racksAreaW - (racks.length - 1) * rackGap) / Math.max(1, racks.length)), 220, 330);
    const totalRacksW = racks.length * rackW + (racks.length - 1) * rackGap;
    const rackStartX = leftX + Math.max(0, Math.floor((racksAreaW - totalRacksW) / 2));

    const unitPositions = new Map();

    racks.forEach((rack, ri) => {
      const rx = rackStartX + ri * (rackW + rackGap);
      const uTotal = rack.u_total;
      const headerH = 44, footH = 16;
      const interiorH = plotH - headerH - footH;
      const uPx = interiorH / uTotal;
      const railW = 28;
      const bayX = rx + railW, bayW = rackW - railW * 2;
      const bayTop = topY + headerH;

      regions += `<g class="rack-cabinet" data-rack-id="${esc(rack.id)}" data-u-total="${uTotal}">`;
      // Cabinet outer shell
      regions += `<rect x="${f(rx)}" y="${f(topY)}" width="${f(rackW)}" height="${f(plotH)}" rx="8" fill="${p.zone}" stroke="${p.border}" stroke-width="${sw(1.8, exportSafe)}"/>`;
      // Cabinet top header
      regions += `<rect x="${f(rx)}" y="${f(topY)}" width="${f(rackW)}" height="${headerH}" rx="8" fill="${p.pipe}" stroke="${p.border}" stroke-width="${sw(1.2, exportSafe)}"/>`;
      regions += `<text x="${f(rx + 12)}" y="${f(topY + 20)}" class="region-title" style="font-size:13px">${esc(shorten(rack.label || rack.id, rackW - 64, 13))}</text>`;
      regions += `<text x="${f(rx + rackW - 12)}" y="${f(topY + 20)}" class="eyebrow" text-anchor="end">${rack.inferred ? '已知至 U' + uTotal : uTotal + 'U'}</text>`;
      if (rack.location || rack.power_redundancy) {
        regions += `<text x="${f(rx + 12)}" y="${f(topY + 35)}" class="node-meta" style="font-size:9.5px">${esc(shorten([rack.location, rack.power_redundancy].filter(Boolean).join(' · '), rackW - 24, 9.5))}</text>`;
      }
      // Inner mounting bay background
      regions += `<rect x="${f(bayX)}" y="${f(bayTop)}" width="${f(bayW)}" height="${f(interiorH)}" fill="${p.inner}" stroke="${p.rule}" stroke-width="${sw(1, exportSafe)}"/>`;
      // EIA-310 U ruler lines & labels (bottom-up: U1 at bottom, uTotal at top)
      const labelStep = uTotal > 30 ? 4 : 2;
      for (let u = 1; u <= uTotal; u++) {
        const uy = bayTop + (uTotal - u) * uPx;
        regions += `<line x1="${f(bayX)}" y1="${f(uy)}" x2="${f(bayX + bayW)}" y2="${f(uy)}" stroke="${p.rule}" stroke-width="0.6" opacity="0.5"/>`;
        if (u === 1 || u === uTotal || u % labelStep === 0) {
          regions += `<text x="${f(rx + railW - 5)}" y="${f(uy + uPx * 0.72)}" class="eyebrow" text-anchor="end" style="font-size:8.5px">${u}</text>`;
          regions += `<text x="${f(bayX + bayW + 5)}" y="${f(uy + uPx * 0.72)}" class="eyebrow" text-anchor="start" style="font-size:8.5px">${u}</text>`;
        }
      }
      regions += '</g>';

      // Mounted units
      const sortedUnits = [...rack.mounted].sort((a, b) => b.u_start - a.u_start);
      sortedUnits.forEach(n => {
        const uH = Math.max(1, Number.isInteger(n.u_height) ? n.u_height : 1);
        const topU = Math.min(uTotal, n.u_start + uH - 1);
        const uy = bayTop + (uTotal - topU) * uPx + 2;
        const uh = uH * uPx - 4;
        const isAbnormal = ['failure', 'alert', 'warning'].includes(n.status);
        const accent = statusTone(n.status, p, isa101);
        const labelStr = Array.isArray(n.label) ? n.label.join(' ') : String(n.label || n.id);
        const uTag = uH > 1 ? `U${n.u_start}–U${topU}` : `U${n.u_start}`;
        const cx = bayX + bayW / 2, cy = uy + uh / 2;

        unitPositions.set(n.id, { x: cx, y: cy, left: rx, right: rx + rackW, bayLeft: bayX, bayRight: bayX + bayW, rackIdx: ri, w: bayW, h: uh });

        nodesSvg += `<g class="node rack-unit" data-node-id="${esc(n.id)}" data-rack-id="${esc(rack.id)}" data-u-start="${n.u_start}" data-u-height="${uH}" data-node-shape="rect" ${isAbnormal ? 'data-force-label="true"' : ''} transform="translate(${f(cx)} ${f(cy)})"><title>${esc(labelStr)} · ${esc(rack.label || rack.id)} ${uTag} (${uH}U)</title>`;
        nodesSvg += `<rect class="node-disc node-card" x="${f(-bayW / 2 + 2)}" y="${f(-uh / 2)}" width="${f(bayW - 4)}" height="${f(uh)}" rx="4" fill="${p.cardBg || p.paper}" stroke="${isAbnormal ? accent : p.border}" stroke-width="${sw(isAbnormal ? 2.2 : 1.3, exportSafe)}"/>`;
        nodesSvg += `<rect x="${f(-bayW / 2 + 2)}" y="${f(-uh / 2)}" width="5" height="${f(uh)}" rx="2" fill="${accent}"/>`;
        const iconSz = clamp(Math.floor(uh - 6), 12, 26);
        nodesSvg += renderGlyph(n, -bayW / 2 + 12, -iconSz / 2, iconSz, ctx);
        const tx = -bayW / 2 + 16 + iconSz;
        const tagW = Math.ceil(approxWidth(uTag, 9) + 14);
        const availW = bayW - iconSz - tagW - 28;
        nodesSvg += `<text x="${f(tx)}" y="${uh >= 34 && n.meta ? -2 : 4}" class="node-name" style="font-size:11.5px">${esc(shorten(labelStr, availW, 11.5))}</text>`;
        if (uh >= 34 && n.meta) {
          nodesSvg += `<text x="${f(tx)}" y="12" class="node-meta" style="font-size:9px">${esc(shorten(n.meta, availW, 9))}</text>`;
        }
        nodesSvg += `<rect x="${f(bayW / 2 - tagW - 6)}" y="${f(-7.5)}" width="${tagW}" height="15" rx="3" fill="${p.note}" stroke="${p.rule}" stroke-width="0.9"/><text x="${f(bayW / 2 - tagW / 2 - 6)}" y="3" class="eyebrow" text-anchor="middle" style="letter-spacing:0;font-size:8.5px;fill:${p.ink}">${esc(uTag)}</text>`;
        nodesSvg += '</g>';
      });
    });

    // Unracked staging tray on right
    if (unracked.length) {
      const tx = rightX - trayW;
      regions += `<g class="unracked-tray" data-unracked-tray="true"><rect x="${f(tx)}" y="${f(topY)}" width="${f(trayW)}" height="${f(plotH)}" rx="10" fill="${p.zone}" stroke="${p.rule}" stroke-width="${sw(1, exportSafe)}" stroke-dasharray="6 5"/><text x="${f(tx + 14)}" y="${f(topY + 24)}" class="region-title" style="font-size:13px">云端 / 未分配机位 (${unracked.length})</text><text x="${f(tx + 14)}" y="${f(topY + 40)}" class="node-meta" style="font-size:9.5px">无 rack_id/u_start · 不编造物理 U 位</text></g>`;
      const itemH = clamp(Math.floor((plotH - 68) / Math.max(1, unracked.length) - 10), 44, 62);
      unracked.forEach((n, idx) => {
        const cx = tx + trayW / 2, cy = topY + 56 + idx * (itemH + 10) + itemH / 2;
        const cw = trayW - 24;
        const isAbnormal = ['failure', 'alert', 'warning'].includes(n.status);
        const labelStr = Array.isArray(n.label) ? n.label.join(' ') : String(n.label || n.id);
        unitPositions.set(n.id, { x: cx, y: cy, left: cx - cw / 2, right: cx + cw / 2, rackIdx: racks.length, w: cw, h: itemH, unracked: true });
        nodesSvg += `<g class="node rack-unracked-node" data-node-id="${esc(n.id)}" data-unracked="true" ${isAbnormal ? 'data-force-label="true"' : ''} data-node-shape="rect" transform="translate(${f(cx)} ${f(cy)})"><rect class="node-disc node-card" x="${f(-cw / 2)}" y="${f(-itemH / 2)}" width="${f(cw)}" height="${f(itemH)}" rx="8" fill="${p.cardBg || p.inner}" stroke="${isAbnormal ? statusTone(n.status, p, isa101) : p.border}" stroke-width="${sw(isAbnormal ? 2.2 : 1.3, exportSafe)}" stroke-dasharray="4 3"/>${renderGlyph(n, -cw / 2 + 10, -13, 26, ctx)}<text x="${f(-cw / 2 + 44)}" y="-2" class="node-name" style="font-size:11.5px">${esc(shorten(labelStr, cw - 54, 11.5))}</text><text x="${f(-cw / 2 + 44)}" y="13" class="node-meta" style="font-size:9.5px">${esc(shorten(n.meta || '逻辑/云端对象', cw - 54, 9.5))}</text></g>`;
      });
    }

    // Physical patch cables routed through inter-rack vertical channels
    const activeEdges = visibleEdges.filter(e => !e.base_edge && unitPositions.has(e.source) && unitPositions.has(e.target));
    const lanes = new Map();
    const lane = (unit, side) => {
      const key = unit.rackIdx + (side > 0 ? 1 : 0);
      const slot = lanes.get(key) || 0;
      lanes.set(key,slot+1);
      return (side > 0 ? unit.right : unit.left) + side * (10 + (slot % 7) * 6);
    };
    let bypass = 0;
    activeEdges.forEach(e => {
      const s = unitPositions.get(e.source), t = unitPositions.get(e.target);
      const stroke = ['failure', 'alert'].includes(e.status) ? p.failure : e.status === 'warning' ? p.amber : (isa101 ? p.line : (e.plane && Presets?.planeStyle(e.plane, p)?.color) || p.blue);
      const weight = sw(1.8, exportSafe);
      const dash = (s.unracked || t.unracked || e.plane === 'control') ? ' stroke-dasharray="5 4"' : '';

      const side = s.rackIdx <= t.rackIdx ? 1 : -1;
      const same = s.rackIdx === t.rackIdx;
      const sx = side > 0 ? s.right : s.left;
      const tx = same || side < 0 ? t.right : t.left;
      const laneX = lane(s,side);
      let d = `M ${f(sx)} ${f(s.y)} H ${f(laneX)}`;
      if (Math.abs(s.rackIdx - t.rackIdx) > 1) {
        // Bypass intervening cabinets above their headers.
        d += ` V ${topY - 10 - (bypass++ % 6) * 5} H ${f(lane(t,-side))}`;
      }
      d += ` V ${f(t.y)} H ${f(tx)}`;
      const portInfo = [e.port_a, e.port_b].filter(Boolean).join(' ↔ ');
      links += `<g class="connection rack-cable" data-edge-id="${esc(e.id)}" data-source="${esc(e.source)}" data-target="${esc(e.target)}"><title>${esc(e.label || e.id)}${portInfo ? ' (' + esc(portInfo) + ')' : ''}</title><path class="connection-main" d="${d}" fill="none" stroke="${stroke}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round"${dash} opacity="0.88"/></g>`;
    });
    if (portH) {
      const names = new Map(visibleNodes.map(n => [n.id, [].concat(n.label || n.id).join(' ')]));
      labels += `<text x="${leftX}" y="${bottomY+24}" class="region-title" style="font-size:12px">端口对照 · 源端 → 目的端</text>`;
      portEdges.forEach((e,i) => {
        const x = leftX + i % portCols * (plotW / portCols), y = bottomY + 46 + 24 * Math.floor(i / portCols);
        const end = (id, port) => shorten(names.get(id),96,11) + (port ? '  /  ' + shorten(port,90,11) : '');
        labels += `<g class="rack-ports" data-for-edge="${esc(e.id)}"><title>${esc([e.port_a,e.port_b].join(' → '))}</title><text x="${f(x)}" y="${y}" class="node-meta" style="font-size:11px">${esc(end(e.source,e.port_a))} → ${esc(end(e.target,e.port_b))}</text></g>`;
      });
    }

    return {
      width, height, defs: '',
      body: `<g class="regions">${regions}</g><g class="connections">${links}</g><g class="edge-labels">${labels}</g><g class="nodes">${nodesSvg}</g>`,
      legendItems: [
        { kind: 'area', color: p.border, label: 'EIA-310 物理机柜 U 位' },
        { kind: 'line', color: isa101 ? p.line : p.blue, label: '机柜间物理跳线' },
        ...(unracked.length ? [{ kind: 'dash', color: p.line, label: '未分配机位逻辑连接' }] : [])
      ],
      footerExtras: [
        `机柜 U 位按自底向上 1U–N U 标注；已上架 ${visibleNodes.length - unracked.length} 台` + (unracked.length ? `，未分配机位 ${unracked.length} 台（不编造 U 位）` : '')
      ],
      extraAttrs: ['data-rack-mode="elevation"', `data-rack-count="${racks.length}"`, `data-unracked-count="${unracked.length}"`]
    };
  }

  /* =========================================================================
   * 3. #24 Sankey Bandwidth Corridor ('sankey')
   * ========================================================================= */
  function renderSankey(ctx) {
    const { visibleNodes, visibleEdges, visibleGroups, p, exportSafe, isa101 } = ctx;
    const { rank, colCount, activeEdges } = computeHopRanks(visibleNodes, visibleEdges);
    const groupMap = new Map(visibleGroups.map(g => [g.id, g]));

    const measuredEdges = activeEdges.filter(e => Number.isFinite(e.bandwidth_gbps) && e.bandwidth_gbps > 0);
    const allWeighted = measuredEdges.length > 0;
    const partialWeighted = allWeighted && measuredEdges.length < activeEdges.length;
    const hasSynthetic = measuredEdges.some(e => e.synthetic);

    const topY = allWeighted && !partialWeighted ? 126 : 160;
    const badge = e => [formatBw(e.bandwidth_gbps), Number.isFinite(e.utilization_pct) ? `${e.utilization_pct}%` : ''].filter(Boolean).join(' · ');
    const span = Math.max(310, ...measuredEdges.map(e => approxWidth(badge(e),9.5) + 210));
    const width = Math.max(1200, ctx.width, Math.ceil(360 + span * (colCount - 1)));
    const leftX = 156, rightX = width - 156, plotW = rightX - leftX;

    let regions = '', links = '', labels = '', nodesSvg = '';
    if (!allWeighted) {
      regions += honestBanner(72, 120, width - 144, '未提供实测带宽（bandwidth_gbps）字段，走廊已严格按等宽降级呈现（条带宽度不代表流量或容量大小）。', p, exportSafe, 'warn');
    } else if (partialWeighted) {
      regions += honestBanner(72, 120, width - 144, `部分链路（${activeEdges.length - measuredEdges.length} 条）未标注 bandwidth_gbps，已用虚线等宽占位呈现，绝不编造带宽数值。`, p, exportSafe);
    }

    const cols = Array.from({ length: colCount }, () => []);
    for (const n of visibleNodes) cols[rank.get(n.id) || 0].push(n);
    cols.forEach(c => c.sort((a, b) => (a.y - b.y) || a.id.localeCompare(b.id)));

    const maxBw = allWeighted ? Math.max(...measuredEdges.map(e => e.bandwidth_gbps)) : 1;
    const edgeWeight = e => {
      if (!allWeighted) return 10;
      if (!Number.isFinite(e.bandwidth_gbps) || e.bandwidth_gbps <= 0) return 6; // Unmeasured honest fallback width
      return clamp(4 + (e.bandwidth_gbps / maxBw) * 24, 4, 28);
    };

    // Reserve each bar's exact input/output budget including the inter-band
    // gaps. Never clamp a cursor onto the preceding band's last slot.
    const barW = 24, gap = 3;
    const colSpanX = colCount > 1 ? (plotW - barW) / (colCount - 1) : 0;
    const pos = new Map(), boxes = [];
    const totals = new Map(visibleNodes.map(n => [n.id, {in:0,out:0}]));
    for (const e of activeEdges) {
      const pitch = edgeWeight(e) + gap;
      totals.get(e.source).out += pitch;
      totals.get(e.target).in += pitch;
    }
    const barHeight = n => Math.max(32, totals.get(n.id).in + gap, totals.get(n.id).out + gap);
    const needs = cols.map(c => c.reduce((h,n) => h + barHeight(n) + 56, 0));
    const plotH = Math.max(300, ctx.height - 122 - topY, 62 + Math.max(...needs, ctx.reserveRows ? measuredEdges.length * 52 : 0));
    const bottomY = topY + plotH, height = Math.ceil(bottomY + 122);
    cols.forEach((c, ci) => {
      const x = colCount > 1 ? leftX + ci * colSpanX : leftX + plotW / 2 - barW / 2;

      const domains = new Set(c.map(n => groupMap.get(n.group)?.label).filter(Boolean));
      const colLabel = domains.size===1 ? [...domains][0] : `阶段 ${ci + 1}`;
      regions += `<text x="${f(x + barW / 2)}" y="${f(topY + 14)}" class="eyebrow" text-anchor="middle">${esc(shorten(colLabel, 150, 10))}</text>`;

      const spare = plotH - 48 - needs[ci];
      const spread = Math.min(84, spare / (c.length + 1));
      let cy = topY + 36 + (spare - spread * (c.length - 1)) / 2;
      c.forEach(n => {
        const h = barHeight(n), y = cy + 39;
        const cursor = sum => y + (h - sum + gap) / 2;
        const budget = totals.get(n.id);
        pos.set(n.id, {x, y, w:barW, h, col:ci, outCursor:cursor(budget.out), inCursor:cursor(budget.in)});
        boxes.push({x:x+barW/2, y:y+h/2, w:barW, h}, {x:x+barW/2, y:y-22, w:164, h:36});
        cy += h + 56 + spread;

      });
    });
    const place = badgeLayout(boxes, topY + 38, bottomY - 14,
      col => leftX + barW / 2 + (col + .5) * colSpanX);
    // Sort edges deterministically so ribbons stack cleanly with minimal crossing
    const orderedEdges = [...activeEdges].sort((a, b) => {
      const sa = pos.get(a.source), sb = pos.get(b.source), ta = pos.get(a.target), tb = pos.get(b.target);
      return (sa.col - sb.col) || (sa.y - sb.y) || (ta.y - tb.y) || a.id.localeCompare(b.id);
    });

    const ribbonOpacity = exportSafe ? 0.56 : 0.42;
    orderedEdges.forEach(e => {
      const s = pos.get(e.source), t = pos.get(e.target);
      if (!s || !t) return;
      const measured = Number.isFinite(e.bandwidth_gbps) && e.bandwidth_gbps > 0;
      const thick = edgeWeight(e);
      const util = Number.isFinite(e.utilization_pct) ? e.utilization_pct : null;
      const congested = util != null && util >= 85;
      const warm = util != null && util >= 70 && util < 85;
      const fill = congested || ['failure', 'alert'].includes(e.status)
        ? p.failure
        : warm || e.status === 'warning'
          ? p.amber
          : (isa101 ? p.line : (e.plane && Presets?.planeStyle(e.plane, p)?.color) || p.blue);

      const y1Top = s.outCursor, y2Top = t.inCursor;
      s.outCursor += thick + gap;
      t.inCursor += thick + gap;

      const x1 = s.x + s.w, x2 = t.x;
      let d, midX, midY;
      if (t.col > s.col) {
        const dx = Math.max(40, (x2 - x1) * 0.48);
        d = `M ${f(x1)} ${f(y1Top)} C ${f(x1 + dx)} ${f(y1Top)} ${f(x2 - dx)} ${f(y2Top)} ${f(x2)} ${f(y2Top)} L ${f(x2)} ${f(y2Top + thick)} C ${f(x2 - dx)} ${f(y2Top + thick)} ${f(x1 + dx)} ${f(y1Top + thick)} ${f(x1)} ${f(y1Top + thick)} Z`;
        midX = (x1 + x2) / 2;
        midY = (y1Top + y2Top + thick) / 2;
      } else {
        // Return / same-column edge as clean thin curve
        const dip = Math.min(bottomY - 10, Math.max(s.y + s.h, t.y + t.h) + 34);
        d = `M ${f(x1)} ${f(y1Top+thick/2)} C ${f(x1+48)} ${f(dip)} ${f(x2-48)} ${f(dip)} ${f(x2)} ${f(y2Top+thick/2)}`;
        midX = (s.x + t.x) / 2;
        midY = dip - 6;
      }

      const isRibbon = t.col > s.col;
      const dash = (!measured && allWeighted) || !isRibbon ? ' stroke-dasharray="4 3"' : '';
      links += `<g class="connection sankey-corridor" data-edge-id="${esc(e.id)}" data-source="${esc(e.source)}" data-target="${esc(e.target)}" data-sankey-measured="${measured ? 'true' : 'false'}" ${measured ? `data-bandwidth-gbps="${e.bandwidth_gbps}"` : ''} ${util != null ? `data-utilization-pct="${util}"` : ''}><title>${esc(e.label || e.id)}${measured ? ' · ' + formatBw(e.bandwidth_gbps) : ' · 未标注带宽'}${util != null ? ' · 利用率 ' + util + '%' : ''}</title>`;
      if (isRibbon) {
        links += `<path class="connection-main" d="${d}" fill="${fill}" fill-opacity="${measured ? ribbonOpacity : 0.16}" stroke="${fill}" stroke-width="${sw(1, exportSafe)}"${dash}/>`;
      } else {
        links += `<path class="connection-main" d="${d}" fill="none" stroke="${fill}" stroke-width="${f(thick)}"${dash}/>`;
      }
      links += '</g>';

      if (measured) {
        const pillText = badge(e), pw = Math.ceil(approxWidth(pillText, 9.5) + 12);
        const pt = place({x:midX,y:midY},pw,clamp(Math.min(s.col,t.col),0,colCount-2),isRibbon ?
          {x1,x2,y1:y1Top+thick/2,y2:y2Top+thick/2,dx:Math.max(40,(x2-x1)*.48)} : null);
        if (pt.leader) links += `<path d="M${f(midX)} ${f(midY)} L${f(pt.x)} ${f(pt.y)}" stroke="${fill}" stroke-dasharray="2 3" fill="none"/>`;
        midX = pt.x;
        midY = pt.y;
        labels += `<g class="sankey-badge" data-edge-label="${esc(e.id)}" transform="translate(${f(midX - pw / 2)} ${f(midY - 9)})"><rect width="${pw}" height="18" rx="9" fill="${p.paper}" stroke="${congested || warm ? fill : p.rule}" stroke-width="1"/><text x="${f(pw / 2)}" y="12.5" class="edge-caption" text-anchor="middle" style="font-size:9.5px;fill:${p.ink}">${esc(pillText)}</text></g>`;
      }
    });

    // Keep labels above the bar, on opaque paper even across skip links.
    visibleNodes.forEach(n => {
      const b = pos.get(n.id);
      if (!b) return;
      const isAbnormal = ['failure', 'alert', 'warning'].includes(n.status);
      const fill = statusTone(n.status, p, isa101);
      const labelStr = Array.isArray(n.label) ? n.label.join(' ') : String(n.label || n.id);
      const inBw = activeEdges.filter(e => e.target === n.id && Number.isFinite(e.bandwidth_gbps)).reduce((s, e) => s + e.bandwidth_gbps, 0);
      const outBw = activeEdges.filter(e => e.source === n.id && Number.isFinite(e.bandwidth_gbps)).reduce((s, e) => s + e.bandwidth_gbps, 0);
      const bwTotal = Math.max(inBw, outBw);
      const subText = bwTotal > 0 ? (partialWeighted ? '已标注 ' : '') + formatBw(bwTotal) : (n.meta || '');
      const lx = b.x + b.w / 2;

      nodesSvg += `<g class="node sankey-node" data-node-id="${esc(n.id)}" data-node-shape="rect" ${isAbnormal ? 'data-force-label="true"' : ''} transform="translate(${f(b.x + b.w / 2)} ${f(b.y + b.h / 2)})"><title>${esc(labelStr)}${bwTotal > 0 ? ' · ' + formatBw(bwTotal) : ''}</title>`;
      nodesSvg += `<rect class="node-disc node-card" x="${f(-b.w / 2)}" y="${f(-b.h / 2)}" width="${f(b.w)}" height="${f(b.h)}" rx="5" fill="${fill}" fill-opacity="${exportSafe ? 0.92 : 0.85}" stroke="${p.border}" stroke-width="${sw(isAbnormal ? 2.2 : 1.1, exportSafe)}"/>`;
      nodesSvg += `</g>`;
      labels += `<g class="sankey-node-label" data-for-node="${esc(n.id)}"><rect x="${f(lx-82)}" y="${f(b.y-40)}" width="164" height="36" rx="5" fill="${p.paper}"/><text x="${f(lx)}" y="${f(b.y - (subText ? 25 : 18))}" class="node-name" text-anchor="middle" style="font-size:11.5px">${esc(shorten(labelStr, 148, 11.5))}</text>`;
      if (subText) labels += `<text x="${f(lx)}" y="${f(b.y - 11)}" class="node-meta" text-anchor="middle" style="font-size:9.5px">${esc(shorten(subText, 148, 9.5))}</text>`;
      labels += '</g>';
    });

    const modeAttr = !allWeighted ? 'equal-fallback' : partialWeighted ? 'partial-weighted' : 'weighted';
    return {
      width, height, defs: '',
      body: `<g class="regions">${regions}</g><g class="connections">${links}</g><g class="nodes">${nodesSvg}</g><g class="edge-labels">${labels}</g>`,
      legendItems: [
        { kind: 'line', color: isa101 ? p.line : p.blue, label: allWeighted ? '带宽加权走廊' : '等宽降级走廊（无实测带宽）' },
        { kind: 'line', color: p.amber, label: '高负载（70%–84%）' },
        { kind: 'line', color: p.failure, label: '拥塞 / 告警（≥85%）' }
      ],
      footerExtras: [
        allWeighted ? '已标注带宽按相对大小绘制，保留最小可读宽度' : '无实测 bandwidth_gbps 字段，走廊采用等宽降级（宽度不代表流量）',
        hasSynthetic ? '含显式标注的示例带宽数据（非实测）' : ''
      ].filter(Boolean),
      extraAttrs: [`data-sankey-mode="${modeAttr}"`]
    };
  }

  /* =========================================================================
   * 4. #30 Radial Chord Matrix ('chord')
   * ========================================================================= */
  function renderRadialChord(ctx) {
    const { visibleNodes, visibleEdges, visibleGroups, p, exportSafe, isa101 } = ctx;
    const activeEdges = visibleEdges.filter(e => !e.base_edge && visibleNodes.some(n => n.id === e.source) && visibleNodes.some(n => n.id === e.target) && e.source !== e.target);
    const groupMap = new Map(visibleGroups.map(g => [g.id, g]));
    const allWeighted = activeEdges.length > 0 && activeEdges.every(e => Number.isFinite(e.bandwidth_gbps) && e.bandwidth_gbps > 0);
    const hasSynthetic = activeEdges.some(e => e.synthetic && Number.isFinite(e.bandwidth_gbps));

    const minRadius = Math.max(202, Math.ceil(visibleNodes.length * 6));
    const width = Math.max(ctx.width, 1380, 2 * minRadius + 850);
    const height = Math.max(ctx.height, 560 + 2 * minRadius, 540 + new Set(visibleNodes.map(n => n.group)).size * 24);
    const panelX = width - 446, panelY = 148, panelW = 382;
    const cx = Math.round((64 + panelX) / 2), cy = Math.round(height / 2);
    const outerR = Math.min(cx - 234, cy - 280);
    const innerR = outerR - 18, groupR = outerR + 12;

    // Order nodes by group then id
    const byGroup = new Map();
    for (const n of visibleNodes) {
      const gid = n.group || '__ungrouped__';
      const list = byGroup.get(gid) || [];
      list.push(n);
      byGroup.set(gid, list);
    }
    const groupsOrdered = [...byGroup.entries()].map(([gid, list]) => ({
      id: gid,
      label: groupMap.get(gid)?.label || (gid === '__ungrouped__' ? '核心对等域' : gid),
      nodes: list.sort((a, b) => a.id.localeCompare(b.id))
    }));

    const deg = new Map(visibleNodes.map(n => [n.id, 0]));
    const bwByNode = new Map(visibleNodes.map(n => [n.id, 0]));
    for (const e of activeEdges) {
      deg.set(e.source, (deg.get(e.source) || 0) + 1);
      deg.set(e.target, (deg.get(e.target) || 0) + 1);
      if (allWeighted) {
        bwByNode.set(e.source, (bwByNode.get(e.source) || 0) + e.bandwidth_gbps);
        bwByNode.set(e.target, (bwByNode.get(e.target) || 0) + e.bandwidth_gbps);
      }
    }

    const weightOf = n => (allWeighted ? bwByNode : deg).get(n.id) || 0;
    const totalWeight = visibleNodes.reduce((s, n) => s + weightOf(n), 0);
    const nodeGap = 4 / outerR, groupGap = 9 / outerR;
    const totalGap = visibleNodes.length * nodeGap + groupsOrdered.length * groupGap;
    // Reserve enough tangent space even for an isolated or very light node.
    const minSpan = 18 / outerR;
    const availAngle = 2 * Math.PI - totalGap - visibleNodes.length * minSpan;

    const groupPalette = isa101 ? [p.line, p.muted, p.border, p.soft] : [p.blue, p.cyan, p.green, p.pink, p.amber, p.border];
    const polar = (r, a) => ({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    const arcBand = (r0, r1, a0, a1) => {
      const large = (a1 - a0) > Math.PI ? 1 : 0;
      const p0 = polar(r1, a0), p1 = polar(r1, a1), p2 = polar(r0, a1), p3 = polar(r0, a0);
      return `M ${f(p0.x)} ${f(p0.y)} A ${f(r1)} ${f(r1)} 0 ${large} 1 ${f(p1.x)} ${f(p1.y)} L ${f(p2.x)} ${f(p2.y)} A ${f(r0)} ${f(r0)} 0 ${large} 0 ${f(p3.x)} ${f(p3.y)} Z`;
    };

    let regions = '', links = '', nodesSvg = '', labels = '';
    // Subtle outer guide ring
    regions += `<circle cx="${cx}" cy="${cy}" r="${f(groupR)}" fill="none" stroke="${p.rule}" stroke-width="1" stroke-dasharray="3 4"/>`;

    const nodeArcs = new Map();
    let angle = -Math.PI / 2;

    groupsOrdered.forEach((g, gi) => {
      const gColor = groupPalette[gi % groupPalette.length];
      const gStart = angle;
      g.nodes.forEach(n => {
        const span = minSpan + (totalWeight ? weightOf(n) / totalWeight : 1 / visibleNodes.length) * availAngle;
        const a0 = angle, a1 = angle + span;
        nodeArcs.set(n.id, { a0, a1, mid: (a0 + a1) / 2, cursor: a0, color: gColor, group: g.id });
        angle = a1 + nodeGap;
      });
      const gEnd = Math.max(gStart + 0.01, angle - nodeGap);
      const p0 = polar(groupR, gStart), p1 = polar(groupR, gEnd);
      const large = (gEnd - gStart) > Math.PI ? 1 : 0;
      regions += `<path class="chord-group-arc" data-chord-group="${esc(g.id)}" d="M ${f(p0.x)} ${f(p0.y)} A ${f(groupR)} ${f(groupR)} 0 ${large} 1 ${f(p1.x)} ${f(p1.y)}" fill="none" stroke="${gColor}" stroke-width="${sw(3, exportSafe)}" stroke-linecap="round"/>`;
      angle += groupGap;
    });

    // Chords connecting source & target arc slices
    const chordOpacity = exportSafe ? 0.44 : 0.30;
    const slot = (arc,id,value) => {
      const count = deg.get(id), total = allWeighted ? bwByNode.get(id) : count;
      const span = arc.a1 - arc.a0;
      const pitch = span * (.15 / count + .85 * (value / total));
      const pad = Math.min(pitch * .12, 1.4 / innerR), start = arc.cursor;
      arc.cursor += pitch;
      return [start + pad, arc.cursor - pad];
    };
    activeEdges.forEach(e => {
      const sa = nodeArcs.get(e.source), ta = nodeArcs.get(e.target);
      if (!sa || !ta) return;
      const wVal = allWeighted ? e.bandwidth_gbps : 1;
      const [sa0,sa1] = slot(sa,e.source,wVal);
      const [ta0,ta1] = slot(ta,e.target,wVal);

      const isAbnormal = ['failure', 'alert', 'warning'].includes(e.status);
      const stroke = isAbnormal ? statusTone(e.status, p, isa101) : sa.color;
      const pA0 = polar(innerR - 2, sa0), pA1 = polar(innerR - 2, sa1);
      const pB0 = polar(innerR - 2, ta0), pB1 = polar(innerR - 2, ta1);
      const d = `M ${f(pA0.x)} ${f(pA0.y)} A ${f(innerR - 2)} ${f(innerR - 2)} 0 0 1 ${f(pA1.x)} ${f(pA1.y)} Q ${cx} ${cy} ${f(pB0.x)} ${f(pB0.y)} A ${f(innerR - 2)} ${f(innerR - 2)} 0 0 1 ${f(pB1.x)} ${f(pB1.y)} Q ${cx} ${cy} ${f(pA0.x)} ${f(pA0.y)} Z`;
      links += `<g class="connection chord-ribbon" data-edge-id="${esc(e.id)}" data-source="${esc(e.source)}" data-target="${esc(e.target)}" data-chord-edge="${esc(e.id)}"><title>${esc(e.source)} ↔ ${esc(e.target)}${e.label ? ' · ' + esc(e.label) : ''}${allWeighted ? ' · ' + formatBw(e.bandwidth_gbps) : ''}</title><path class="connection-main" d="${d}" fill="${stroke}" fill-opacity="${isAbnormal ? 0.65 : chordOpacity}" stroke="${stroke}" stroke-width="${sw(0.9, exportSafe)}"/></g>`;
    });

    // Node perimeter arcs & non-upside-down radial labels
    visibleNodes.forEach(n => {
      const a = nodeArcs.get(n.id);
      if (!a) return;
      const isAbnormal = ['failure', 'alert', 'warning'].includes(n.status);
      const fill = isAbnormal ? statusTone(n.status, p, isa101) : a.color;
      const labelStr = Array.isArray(n.label) ? n.label.join(' ') : String(n.label || n.id);
      const lp = polar(groupR + 12, a.mid);
      const degAng = ((a.mid * 180 / Math.PI) % 360 + 360) % 360;
      const flip = degAng > 90 && degAng < 270;
      const rot = flip ? degAng - 180 : degAng;
      const anchor = flip ? 'end' : 'start';

      nodesSvg += `<g class="node chord-node" ${exportSafe ? '' : 'tabindex="0" role="button"'} data-node-id="${esc(n.id)}" data-chord-node="${esc(n.id)}" ${isAbnormal ? 'data-force-label="true"' : ''}><title>${esc(labelStr)} · ${deg.get(n.id) || 0} 条互联${allWeighted ? ' · ' + formatBw(bwByNode.get(n.id) || 0) : ''}</title>`;
      nodesSvg += `<path class="node-disc" d="${arcBand(innerR, outerR, a.a0, a.a1)}" fill="${fill}" stroke="${p.paper}" stroke-width="${sw(1.2, exportSafe)}"/>`;
      nodesSvg += `<text x="${f(lp.x)}" y="${f(lp.y)}" class="node-name" text-anchor="${anchor}" dominant-baseline="central" transform="rotate(${f(rot)} ${f(lp.x)} ${f(lp.y)})" style="font-size:11px;fill:${p.ink}">${esc(shorten(labelStr, 136, 11))}</text>`;
      nodesSvg += '</g>';
    });

    // Right-side summary panel (domain legend + top peering matrix stats)
    let sideH = 54 + groupsOrdered.length * 24 + 28 + Math.min(6, activeEdges.length) * 22 + 24;
    sideH = Math.min(height - 270, sideH);
    labels += `<g class="chord-summary-panel"><rect x="${panelX}" y="${panelY}" width="${panelW}" height="${sideH}" rx="10" fill="${p.note}" stroke="${p.rule}" stroke-width="${sw(1, exportSafe)}"/>`;
    labels += `<text x="${panelX + 16}" y="${panelY + 26}" class="region-title" style="font-size:13px">对等互联域与权重说明</text>`;
    labels += `<text x="${panelX + 16}" y="${panelY + 44}" class="node-meta" style="font-size:10px">${allWeighted ? '按已标注带宽加权，保留最小可读间距' : '未提供全量带宽，弧长按连接度数均分'}</text>`;
    let sy = panelY + 68;
    groupsOrdered.forEach((g, gi) => {
      const gColor = groupPalette[gi % groupPalette.length];
      labels += `<rect x="${panelX + 16}" y="${sy - 9}" width="10" height="10" rx="2" fill="${gColor}"/><text x="${panelX + 34}" y="${sy}" class="node-name" style="font-size:11px">${esc(shorten(g.label, panelW - 118, 11))}</text><text x="${panelX + panelW - 16}" y="${sy}" class="eyebrow" text-anchor="end">${g.nodes.length} 节点</text>`;
      sy += 24;
    });
    sy += 8;
    labels += `<line x1="${panelX + 16}" y1="${sy - 12}" x2="${panelX + panelW - 16}" y2="${sy - 12}" stroke="${p.rule}" stroke-width="1"/>`;
    labels += `<text x="${panelX + 16}" y="${sy + 2}" class="eyebrow">${exportSafe ? '互联对' : '互联对 · 悬停或聚焦圆弧查看关联弦'}</text>`;
    sy += 22;
    const topEdges = [...activeEdges].sort((a, b) => (b.bandwidth_gbps || 0) - (a.bandwidth_gbps || 0) || a.id.localeCompare(b.id)).slice(0, 6);
    const nameOf = id => { const n = visibleNodes.find(x => x.id === id); return n ? (Array.isArray(n.label) ? n.label.join(' ') : n.label) : id; };
    topEdges.forEach(e => {
      if (sy > panelY + sideH - 12) return;
      const pair = `${shorten(nameOf(e.source), 90, 10)} ↔ ${shorten(nameOf(e.target), 90, 10)}`;
      const val = allWeighted ? formatBw(e.bandwidth_gbps) : (e.label ? shorten(e.label, 68, 9.5) : '互联');
      labels += `<text x="${panelX + 16}" y="${sy}" class="node-meta" style="font-size:10px;fill:${p.ink}">${esc(pair)}</text><text x="${panelX + panelW - 16}" y="${sy}" class="eyebrow" text-anchor="end" style="font-size:9.5px">${esc(val)}</text>`;
      sy += 21;
    });
    labels += '</g>';

    return {
      width, height, defs: '',
      body: `<g class="regions">${regions}</g><g class="connections">${links}</g><g class="nodes">${nodesSvg}</g><g class="edge-labels">${labels}</g>`,
      legendItems: [
        { kind: 'line', color: isa101 ? p.line : p.blue, label: allWeighted ? '带宽加权对等弦' : '连通对等弦（等权）' },
        { kind: 'line', color: p.failure, label: '异常/告警对等链路' }
      ],
      footerExtras: [
        allWeighted ? '弧长与弦宽按标注带宽加权，保留最小可读间距' : '模型无全量带宽字段，弧长按连接度数分配，互联对等权',
        hasSynthetic ? '含显式标注的示例带宽数据（非实测）' : ''
      ].filter(Boolean),
      extraAttrs: [`data-chord-nodes="${visibleNodes.length}"`, `data-chord-edges="${activeEdges.length}"`, `data-chord-weighted="${allWeighted ? 'true' : 'false'}"`]
    };
  }

  /* =========================================================================
   * 5. #33 / U10 Single-Axis Exploded 2.5D Stack ('exploded-25d')
   * Strict CROSS-05 rules:
   *   - Single Z-axis vertical expansion (identical slabCx across all slabs)
   *   - 6-8 layer cap (merges overflow gracefully)
   *   - 15-25% pure shadow plane beneath each slab (opacity 0.20)
   *   - Ultra-fine dashed corner alignment guides
   *   - Single-side right-aligned vertical callout column
   *   - Focus layer in vibrant accent; secondary slabs calm neutral greyscale
   * ========================================================================= */
  function resolveExplodedLayers(nodes, groups) {
    const groupMap = new Map(groups.map(g => [g.id, g]));
    const layerBuckets = new Map();
    const orderHint = key => {
      const m = /^L(\d+)/i.exec(String(key));
      if (m) return -Number(m[1]); // Higher L number (L5 App) at top, L1 Physical at bottom
      const planeOrder = { control: 0, 'scale-out': 1, data: 2, 'scale-up': 3, storage: 4, mgmt: 5 };
      if (planeOrder[key] != null) return planeOrder[key];
      return 10;
    };

    for (const n of nodes) {
      let key, label;
      if (n.layer != null && String(n.layer).trim()) {
        key = String(n.layer).trim();
        label = key;
      } else if (n.plane && Presets?.PLANE_META?.[n.plane]) {
        key = n.plane;
        label = Presets.PLANE_META[n.plane].label;
      } else if (n.group && groupMap.has(n.group)) {
        key = n.group;
        label = groupMap.get(n.group).label || n.group;
      } else {
        key = n.type || 'infra';
        label = '基础架构层';
      }
      if (!layerBuckets.has(key)) layerBuckets.set(key, { id: key, label, nodes: [] });
      layerBuckets.get(key).nodes.push(n);
    }

    let layers = [...layerBuckets.values()].sort((a, b) => {
      const oa = orderHint(a.id), ob = orderHint(b.id);
      if (oa !== ob) return oa - ob;
      const ay = a.nodes.reduce((s, n) => s + n.y, 0) / a.nodes.length;
      const by = b.nodes.reduce((s, n) => s + n.y, 0) / b.nodes.length;
      return ay - by;
    });

    // Strict CROSS-05 cap: max 8 layers (merge smallest trailing layers into bottom consolidated layer)
    if (layers.length > 8) {
      const head = layers.slice(0, 7);
      const tailNodes = layers.slice(7).flatMap(l => l.nodes);
      head.push({ id: 'consolidated-base', label: '合并基础与外围层', nodes: tailNodes });
      layers = head;
    }
    return layers;
  }

  function renderExploded25D(ctx) {
    const { m, visibleNodes, visibleEdges, visibleGroups, p, exportSafe, isa101, options } = ctx;
    const layers = resolveExplodedLayers(visibleNodes, visibleGroups);
    const layerCount = layers.length;

    // Determine active focus layer (explicit option -> scene.focus_layer -> abnormal layer -> top data layer)
    const reqFocus = options.focusLayer || m.focus_layer;
    let focusId = layers.some(l => l.id === reqFocus) ? reqFocus : null;
    if (!focusId) {
      const abn = layers.find(l => l.nodes.some(n => ['failure', 'alert', 'warning'].includes(n.status)));
      focusId = abn ? abn.id : layers[Math.min(1, layers.length - 1)]?.id;
    }

    // Strict SINGLE vertical Z-axis! Every slab shares the EXACT same center X (`slabCx`).
    const width = Math.max(ctx.width, 1400);
    const slabCx = Math.round(width * .35);
    const halfU = Math.round(width * .25);
    const columns = Math.floor(halfU * 1.45 / 116);
    const maxRows = Math.max(1,...layers.map(l => Math.ceil(l.nodes.length / columns)));
    const halfV = 86 + (maxRows - 1) * 52;
    const topCenterY = 130 + halfV;
    const pitch = 92 + (maxRows - 1) * 64;
    const height = Math.max(ctx.height, 2 * topCenterY + pitch * (layerCount - 1));
    const bottomCenterY = height - topCenterY;
    const zSpacing = layerCount > 1 ? Math.min(pitch + 50, (bottomCenterY - topCenterY) / (layerCount - 1)) : 0;
    const stackH = (layerCount - 1) * zSpacing;
    const startY = Math.round((topCenterY + bottomCenterY - stackH) / 2);

    // Right-aligned single vertical callout column (CROSS-05 signature!)
    const calloutX = Math.round(slabCx + halfU + 74);
    const calloutW = Math.max(260, width - calloutX - 64);

    // Isometric mapping for normalized local coordinates u,v in [-1, 1]
    const iso = (u, v, cy) => ({
      x: slabCx + (u - v) * (halfU * 0.5),
      y: cy + (u + v) * (halfV * 0.5)
    });
    const slabCorners = cy => [iso(-1, -1, cy), iso(1, -1, cy), iso(1, 1, cy), iso(-1, 1, cy)];
    const polyStr = pts => pts.map(pt => `${f(pt.x)},${f(pt.y)}`).join(' ');

    const layerIndexOf = new Map();
    const nodePos = new Map();
    const slabY = layers.map((_, idx) => Math.round(startY + idx * zSpacing));

    // Center each row in the usable section of the slab. Reserve the full
    // label footprint even for inactive layers so switching focus stays stable.
    layers.forEach((layer, li) => {
      const cy = slabY[li];
      const sorted = [...layer.nodes].sort((a, b) => (a.x - b.x) || (a.y - b.y) || a.id.localeCompare(b.id));
      const cols = Math.min(columns, sorted.length);
      const rows = Math.ceil(sorted.length / Math.max(1, cols));
      sorted.forEach((n, ni) => {
        const c = ni % cols, r = Math.floor(ni / cols);
        const rowCount = Math.min(cols,sorted.length - r * cols);
        const dx = (c - (rowCount - 1) / 2) * Math.min(166, halfU * 1.25 / Math.max(1,rowCount-1));
        const pt = {x:slabCx + dx, y:cy + (r - (rows-1)/2)*64 - 6 + dx * .045};
        layerIndexOf.set(n.id, li);
        nodePos.set(n.id, { x: pt.x, y: pt.y, layerIdx: li, layerId: layer.id });
      });
    });

    const activeEdges = visibleEdges.filter(e => !e.base_edge && nodePos.has(e.source) && nodePos.has(e.target));

    let guides = '', stackSvg = '', mounts = '', callouts = '';

    // 4 Corner Vertical Dashed Alignment Guides (strictly vertical along Z-axis!)
    if (layerCount > 1) {
      const topC = slabCorners(slabY[0]), botC = slabCorners(slabY[layerCount - 1]);
      guides += '<g class="exploded-alignment-guides" data-single-axis-x="' + slabCx + '">';
      for (let k = 0; k < 4; k++) {
        guides += `<line x1="${f(topC[k].x)}" y1="${f(topC[k].y)}" x2="${f(botC[k].x)}" y2="${f(botC[k].y)}" stroke="${p.border}" stroke-width="${sw(0.85, exportSafe)}" stroke-dasharray="3 4" opacity="0.55"/>`;
      }
      guides += '</g>';
    }

    // Render from BOTTOM layer to TOP layer (painter's algorithm so upper slabs cleanly overlap lower shadows/guides)
    for (let li = layerCount - 1; li >= 0; li--) {
      const layer = layers[li];
      const cy = slabY[li];
      const isFocus = layer.id === focusId;
      const hasAbnormal = layer.nodes.some(n => ['failure', 'alert', 'warning'].includes(n.status));
      const focusColor = hasAbnormal
        ? (layer.nodes.some(n => ['failure', 'alert'].includes(n.status)) ? p.failure : p.amber)
        : (isa101 ? p.ink : p.blue);

      const corners = slabCorners(cy);
      const shadowOffset = 14;
      const shadowCorners = corners.map(pt => ({ x: pt.x, y: pt.y + shadowOffset }));
      const slabFill = isFocus ? (p.cardBg || p.paper) : p.zone;
      const slabStroke = isFocus ? focusColor : p.border;
      const thickness = 7;

      stackSvg += `<g class="exploded-layer${isFocus ? ' is-focus' : ''}" data-exploded-layer="${esc(layer.id)}" data-layer-index="${li}" data-slab-cx="${slabCx}" data-slab-cy="${cy}" data-is-focus="${isFocus ? 'true' : 'false'}" ${exportSafe ? '' : 'tabindex="0" role="button"'}>`;
      // 15–25% pure shadow plane beneath slab (CROSS-05 exact 20% shadow opacity!)
      stackSvg += `<polygon class="exploded-shadow" data-shadow-opacity="0.20" points="${polyStr(shadowCorners)}" fill="${ctx.theme === 'dark' ? '#020617' : '#0F172A'}" opacity="0.20"/>`;
      // Thin architectural slab edge extrusion (front two faces)
      stackSvg += `<polygon points="${f(corners[3].x)},${f(corners[3].y)} ${f(corners[2].x)},${f(corners[2].y)} ${f(corners[2].x)},${f(corners[2].y + thickness)} ${f(corners[3].x)},${f(corners[3].y + thickness)}" fill="${isFocus ? focusColor : p.rule}" opacity="${isFocus ? 0.28 : 0.65}"/>`;
      stackSvg += `<polygon points="${f(corners[2].x)},${f(corners[2].y)} ${f(corners[1].x)},${f(corners[1].y)} ${f(corners[1].x)},${f(corners[1].y + thickness)} ${f(corners[2].x)},${f(corners[2].y + thickness)}" fill="${isFocus ? focusColor : p.rule}" opacity="${isFocus ? 0.18 : 0.45}"/>`;
      // Top isometric plate
      stackSvg += `<polygon class="exploded-slab" points="${polyStr(corners)}" fill="${slabFill}" fill-opacity="${isFocus ? 0.96 : 0.88}" stroke="${slabStroke}" stroke-width="${sw(isFocus ? 2.2 : 1.2, exportSafe)}"/>`;

      // Intra-layer edges drawn cleanly on top of the plate
      activeEdges.filter(e => layerIndexOf.get(e.source) === li && layerIndexOf.get(e.target) === li).forEach(e => {
        const s = nodePos.get(e.source), t = nodePos.get(e.target);
        const eColor = ['failure', 'alert'].includes(e.status) ? p.failure : e.status === 'warning' ? p.amber : (isFocus ? focusColor : p.line);
        stackSvg += `<g class="connection exploded-intra-edge" data-edge-id="${esc(e.id)}" data-source="${esc(e.source)}" data-target="${esc(e.target)}"><path class="connection-main" d="M ${f(s.x)} ${f(s.y)} L ${f(t.x)} ${f(t.y)}" fill="none" stroke="${eColor}" stroke-width="${sw(isFocus ? 2.0 : 1.3, exportSafe)}" opacity="${isFocus ? 0.92 : 0.55}"/></g>`;
      });

      // Nodes mounted on slab
      layer.nodes.forEach(n => {
        const pt = nodePos.get(n.id);
        const isAbn = ['failure', 'alert', 'warning'].includes(n.status);
        const stroke = isAbn ? statusTone(n.status, p, isa101) : (isFocus ? focusColor : p.border);
        const labelStr = Array.isArray(n.label) ? n.label.join(' ') : String(n.label || n.id);
        const r = isFocus ? 17 : 14;
        mounts += `<g class="node exploded-node" data-node-id="${esc(n.id)}" data-layer-id="${esc(layer.id)}" ${isAbn ? 'data-force-label="true"' : ''} transform="translate(${f(pt.x)} ${f(pt.y)})"><title>${esc(labelStr)} · ${esc(layer.label)}</title>`;
        mounts += `<ellipse cx="0" cy="4" rx="${r + 2}" ry="${Math.round(r * 0.52)}" fill="${ctx.theme === 'dark' ? '#020617' : '#0F172A'}" opacity="0.16"/>`;
        mounts += `<circle class="node-disc" r="${r}" fill="${p.paper}" stroke="${stroke}" stroke-width="${sw(isAbn || isFocus ? 2.1 : 1.3, exportSafe)}"/>`;
        mounts += renderGlyph(n, -r * 0.62, -r * 0.62, r * 1.24, ctx);
        if (isFocus || isAbn) {
          const tw = Math.ceil(approxWidth(shorten(labelStr, 96, 9.5), 9.5) + 10);
          mounts += `<rect x="${f(-tw / 2)}" y="${f(r + 3)}" width="${tw}" height="15" rx="3" fill="${p.paper}" stroke="${isAbn ? stroke : p.rule}" stroke-width="0.8"/><text x="0" y="${f(r + 13.5)}" class="node-meta" text-anchor="middle" style="font-size:9.5px;fill:${p.ink}">${esc(shorten(labelStr, 96, 9.5))}</text>`;
        }
        mounts += '</g>';
      });
      stackSvg += '</g>';

      // Inter-layer edges descending FROM this layer TO any lower layer (drawn right after lower layer & before upper layer, or overlay neatly)
      // Draw right-aligned callout row in single vertical column!
      const rightApex = corners[1];
      const boxH = Math.min(62, Math.max(46, zSpacing - 16));
      const boxY = cy - boxH / 2;
      const abnCount = layer.nodes.filter(n => ['failure', 'alert', 'warning'].includes(n.status)).length;
      const nodeNames = layer.nodes.map(n => Array.isArray(n.label) ? n.label.join(' ') : n.label).slice(0, 3).join(' · ');

      callouts += `<g class="exploded-callout${isFocus ? ' is-focus' : ''}" data-callout-layer="${esc(layer.id)}" data-callout-x="${calloutX}" data-exploded-layer="${esc(layer.id)}" ${exportSafe ? '' : 'tabindex="0" role="button"'}>`;
      callouts += `<path d="M ${f(rightApex.x + 4)} ${f(cy)} H ${f(calloutX - 6)}" fill="none" stroke="${isFocus ? focusColor : p.rule}" stroke-width="${sw(isFocus ? 1.8 : 1.1, exportSafe)}" ${isFocus ? '' : 'stroke-dasharray="3 3"'}/><circle cx="${f(rightApex.x + 4)}" cy="${f(cy)}" r="3" fill="${isFocus ? focusColor : p.border}"/>`;
      callouts += `<rect x="${calloutX}" y="${f(boxY)}" width="${calloutW}" height="${f(boxH)}" rx="8" fill="${isFocus ? (p.cardBg || p.paper) : p.note}" stroke="${isFocus ? focusColor : p.rule}" stroke-width="${sw(isFocus ? 2 : 1, exportSafe)}"/>`;
      callouts += `<rect x="${calloutX}" y="${f(boxY)}" width="4" height="${f(boxH)}" rx="2" fill="${isFocus ? focusColor : p.rule}"/>`;
      callouts += `<text x="${calloutX + 14}" y="${f(boxY + 19)}" class="node-name" style="font-size:12.5px;fill:${p.ink}">${esc(shorten(layer.label, calloutW - 168, 12.5))}</text>`;
      callouts += `<text x="${calloutX + calloutW - 12}" y="${f(boxY + 19)}" class="eyebrow" style="letter-spacing:.4px" text-anchor="end">${layer.nodes.length} 节点${abnCount ? ' · ' + abnCount + ' 异常' : ''}</text>`;
      callouts += `<text x="${calloutX + 14}" y="${f(boxY + 37)}" class="node-meta" style="font-size:10px">${esc(shorten(nodeNames + (layer.nodes.length > 3 ? ` 等 ${layer.nodes.length} 项` : ''), calloutW - 26, 10))}</text>`;
      callouts += '</g>';
    }

    // Inter-layer vertical dashed connectors (rendered in dedicated group cleanly above slabs)
    let interLinks = '<g class="connections exploded-inter-edges">';
    activeEdges.filter(e => layerIndexOf.get(e.source) !== layerIndexOf.get(e.target)).forEach(e => {
      const s = nodePos.get(e.source), t = nodePos.get(e.target);
      const touchesFocus = s.layerId === focusId || t.layerId === focusId;
      const isAbn = ['failure', 'alert', 'warning'].includes(e.status);
      const stroke = isAbn ? statusTone(e.status, p, isa101) : (touchesFocus ? (isa101 ? p.ink : p.blue) : p.border);
      interLinks += `<g class="connection exploded-inter-edge" data-edge-id="${esc(e.id)}" data-source="${esc(e.source)}" data-target="${esc(e.target)}" data-inter-layer="true"><title>${esc(e.source)} → ${esc(e.target)}${e.label ? ' · ' + esc(e.label) : ''}</title><path class="connection-main" d="M ${f(s.x)} ${f(s.y)} L ${f(t.x)} ${f(t.y)}" fill="none" stroke="${stroke}" stroke-width="${sw(touchesFocus || isAbn ? 1.7 : 1.0, exportSafe)}" stroke-dasharray="4 3" opacity="${touchesFocus || isAbn ? 0.85 : 0.42}"/></g>`;
    });
    interLinks += '</g>';

    return {
      width, height, defs: '',
      body: `${guides}<g class="exploded-stack">${stackSvg}</g>${interLinks}<g class="exploded-mounts">${mounts}</g><g class="exploded-callouts" data-callout-column="true" data-callout-x="${calloutX}">${callouts}</g>`,
      legendItems: [
        { kind: 'area', color: isa101 ? p.ink : p.blue, label: '当前焦点架构层' },
        { kind: 'area', color: p.border, label: '次要灰阶参考层（15–25% 投影）' },
        { kind: 'dash', color: p.border, label: '跨层纵向对位连接' }
      ],
      footerExtras: [
        `单 Z 轴等距爆炸剖面（共 ${layerCount} 层，上限 8 层）· 单侧垂直标注列${exportSafe ? '' : ' · 点击任意层切换焦点高亮'}`
      ],
      extraAttrs: [
        `data-exploded-layers="${layerCount}"`,
        `data-focus-layer="${esc(focusId || '')}"`,
        `data-single-axis-x="${slabCx}"`,
        `data-callout-x="${calloutX}"`
      ]
    };
  }

  function renderProjection(mode, ctx) {
    if (mode === 'hop-path' || mode === 'sankey') {
      const render = mode === 'hop-path' ? renderHopPath : renderSankey;
      // Most labels sit on the curves. Only a saturated gutter needs the
      // worst-case row budget, independent of the number of other columns.
      try { return render(ctx); }
      catch (error) {
        if (error !== fullGutter) throw error;
        return render({...ctx, reserveRows:true});
      }
    }
    if (mode === 'rack') return renderRackElevation(ctx);
    if (mode === 'chord') return renderRadialChord(ctx);
    if (mode === 'exploded-25d') return renderExploded25D(ctx);
    return null;
  }

  return {
    PROJECTION_MODES,
    PROJECTION_META,
    renderProjection,
    resolveExplodedLayers,
    computeHopRanks
  };
});
