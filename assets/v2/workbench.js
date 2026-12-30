/* Phase 3.4 Professional Workbench Controller (U11–U15, #22).
 * Zero external dependencies; strictly XSS-safe (textContent/DOM APIs only);
 * excluded cleanly from staticSvg() and save-html DOM snapshots.
 */
(function (root) {
  'use strict';

  function create(api) {
    const A = root.TopologyV3Analysis;
    if (!A) return null;
    const q = s => document.querySelector(s);
    const drawing = api.drawing;
    const stage = q('#canvas-stage');
    const drawer = q('#workbench-drawer');
    const toggleBtn = q('#workbench-toggle');
    const minimapBtn = q('#minimap-toggle');
    const c4Bar = q('#c4-breadcrumbs');

    const initWb = A.decodeWorkbenchParams(api.params);
    const wb = {
      open: api.params.get('drawer') === '1',
      tab: 'analysis',
      sliceMode: initWb.sliceMode,
      sliceAnchor: initWb.sliceAnchor,
      sliceTarget: initWb.sliceTarget,
      sequenceId: initWb.sequenceId,
      stepIndex: initWb.stepIndex,
      seqTimer: null,
      diffModel: null,
      diffResult: null,
      diffIgnoreLayout: true,
      scopeId: initWb.scopeId,
      minimap: initWb.minimap,
      inspectKind: 'node',
      inspectId: ''
    };
    if (initWb.zoom !== 1) api.state.zoom = initWb.zoom;

    const el = (tag, attrs = {}, text = '') => {
      const node = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (v != null) node.setAttribute(k, String(v));
      }
      if (text) node.textContent = text;
      return node;
    };

    const currentModel = () => root.TopologyScene.resolve(api.state.scene, api.state.view);
    const activeSvgs = () => [...drawing.querySelectorAll('svg.topology-v2')];

    /* ----- U13 / #22 C4 Breadcrumbs ----- */
    function renderBreadcrumbs() {
      if (!c4Bar) return;
      const m = currentModel();
      if (!m.groups.some(g => g.parent)) {
        c4Bar.hidden = true;
        c4Bar.replaceChildren();
        return;
      }
      if (wb.scopeId && !m.groups.some(g => g.id === wb.scopeId)) wb.scopeId = '';
      const scope = A.resolveC4Scope(m, wb.scopeId);
      c4Bar.hidden = false;
      c4Bar.replaceChildren();
      c4Bar.append(el('span', { class: 'c4-bar-label' }, 'C4 下钻'));
      scope.breadcrumb.forEach((crumb, idx) => {
        if (idx > 0) c4Bar.append(el('span', { class: 'c4-sep' }, '›'));
        const btn = el('button', {
          type: 'button',
          class: 'c4-crumb' + (crumb.id === wb.scopeId ? ' is-current' : ''),
          'data-c4-scope': crumb.id
        }, crumb.label);
        btn.onclick = () => { wb.scopeId = crumb.id; applyOverlays(); renderBreadcrumbs(); api.updateHash(); };
        c4Bar.append(btn);
      });
      if (scope.childScopes.length) {
        c4Bar.append(el('span', { class: 'c4-sep' }, '|'));
        scope.childScopes.forEach(ch => {
          const btn = el('button', { type: 'button', class: 'c4-child-btn', 'data-c4-child': ch.id }, '+ ' + ch.label);
          btn.onclick = () => { wb.scopeId = ch.id; applyOverlays(); renderBreadcrumbs(); api.updateHash(); };
          c4Bar.append(btn);
        });
      }
    }

    /* ----- U11 / U12 / U13 Live SVG Overlay Application (works across 2D + all 5 projections!) ----- */
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const NS = 'http://www.w3.org/2000/svg';
    const nodeIds = n => n.dataset.memberIds?.split(',') || [n.dataset.nodeId || n.dataset.forNode];
    const edgeIds = e => e.dataset.memberEdges?.split(',') ||
      [e.dataset.baseEdge || e.dataset.edgeId || e.dataset.edgeLabel || e.dataset.forEdge];
    const matches = (ids, set) => ids.some(id => set.has(id));

    // A static direction glyph remains readable with motion disabled. Suppress
    // the original forward marker while playing reverse or a fault cut.
    function markStep(edge, cut, reverse) {
      const path = edge.querySelector('.connection-main');
      if (!path) return;
      const length = path.getTotalLength();
      const at = length * (path.getAttribute('fill') && path.getAttribute('fill') !== 'none' ? .23 : .35);
      const p = path.getPointAtLength(at), end = path.getPointAtLength(at + 1);
      const angle = Math.atan2(end.y - p.y, end.x - p.x) * 180 / Math.PI;
      const badge = document.createElementNS(NS, 'g');
      badge.setAttribute('class', 'wb-step-symbol');
      badge.setAttribute('transform', 'translate('+p.x+' '+p.y+') rotate('+(cut ? 0 : angle + (reverse ? 180 : 0))+')');
      const bg = document.createElementNS(NS, 'circle');
      bg.setAttribute('r', '12');
      bg.setAttribute('fill', cut ? '#b91c1c' : reverse ? '#6d28d9' : '#03628c');
      bg.setAttribute('stroke', 'white');
      const glyph = document.createElementNS(NS, 'path');
      glyph.setAttribute('d', cut ? 'M-5 -5L5 5M-5 5L5 -5' : 'M-7 0H6M0 -6L6 0L0 6');
      glyph.setAttribute('fill', 'none');
      glyph.setAttribute('stroke', 'white');
      glyph.setAttribute('stroke-width', '2.6');
      badge.append(bg, glyph); edge.append(badge);
    }

    function applyOverlays() {
      const m = currentModel();
      const scope = wb.scopeId ? A.resolveC4Scope(m, wb.scopeId) : null;
      const slice = A.analyzeSlice(m, {mode:wb.sliceMode, anchorId:wb.sliceAnchor, targetId:wb.sliceTarget});
      const step = A.resolveFlowStep(m, wb.sequenceId, wb.stepIndex);
      const diff = wb.diffResult;
      const scopeEdges = scope && new Set(m.edges.filter(e => scope.nodeIds.has(e.source) || scope.nodeIds.has(e.target)).map(e => e.id));
      function highlight(el, ids, changes) {
        const states = ids.map(id => changes?.get(id)?.state);
        for (const state of ['added','modified']) el.classList.toggle('wb-diff-'+state, states.includes(state));
      }
      for (const svg of activeSvgs()) {
        svg.dataset.lod = A.lodLevelForZoom(api.state.zoom);
        svg.classList.toggle('wb-slice-active', !!slice.nodeIds.size);
        svg.classList.toggle('wb-scope-active', !!scope);
        svg.classList.toggle('wb-seq-active', !!step);
        svg.classList.toggle('wb-diff-active', !!diff);
        svg.querySelectorAll('.wb-step-symbol').forEach(el => el.remove());
        svg.querySelectorAll('.wb-diff-focus').forEach(el => el.classList.remove('wb-diff-focus'));
        svg.querySelectorAll('[data-region-id]').forEach(el => {
          const id = el.dataset.regionId;
          el.classList.toggle('wb-in-scope', !!scope?.groupIds.has(id));
          highlight(el, [id], diff?.groups);
        });
        svg.querySelectorAll('[data-node-id],[data-for-node]').forEach(el => {
          const ids = nodeIds(el);
          el.classList.toggle('wb-in-scope', !!scope && matches(ids, scope.nodeIds));
          el.classList.toggle('wb-in-slice', matches(ids, slice.nodeIds));
          el.classList.toggle('wb-anchor', !!slice.anchorId && ids.includes(slice.anchorId));
          el.classList.toggle('wb-seq-node', !!step && matches(ids, step.traversedNodeIds));
          highlight(el, ids, diff?.nodes);
        });
        const buses = new Set();
        svg.querySelectorAll('.connection,[data-edge-label],[data-for-edge]').forEach(el => {
          const ids = edgeIds(el);
          const hit = matches(ids, slice.edgeIds);
          if (hit && el.dataset.busId) buses.add(el.dataset.busId);
          el.classList.toggle('wb-in-scope', !!scope && matches(ids, scopeEdges));
          el.classList.toggle('wb-in-slice', hit);
          el.classList.toggle('wb-slice-cycle', matches(ids, slice.cyclicEdgeIds));
          const cut = !!step && matches(ids, step.cutEdgeIds);
          const current = !!step && !cut && ids.includes(step.activeEdgeId);
          const reverse = current && step.direction === 'reverse';
          el.classList.toggle('wb-seq-cut', cut);
          el.classList.toggle('wb-seq-current', current);
          el.classList.toggle('wb-seq-reverse', reverse);
          el.classList.toggle('wb-seq-traversed', !!step && !current && !cut && matches(ids, step.traversedEdgeIds));
          if (cut || current) markStep(el, cut, reverse);
          highlight(el, ids, diff?.edges);
        });
        svg.querySelectorAll('.bus-trunk').forEach(el => el.classList.toggle('wb-in-slice', buses.has(el.dataset.busId)));
      }
    }

    function focusDiff(entry) {
      const selector = {node:'[data-node-id]',edge:'.connection',group:'[data-region-id]'}[entry.kind];
      const ids = entry.kind === 'node' ? nodeIds : entry.kind === 'edge' ? edgeIds : el => [el.dataset.regionId];
      const target = [...drawing.querySelectorAll(selector)].find(el => ids(el).includes(entry.id));
      if (!target) { api.notify('当前投影或筛选未显示该对象。'); return; }
      drawing.querySelectorAll('.wb-diff-focus').forEach(el => el.classList.remove('wb-diff-focus'));
      target.classList.add('wb-diff-focus');
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex','-1');
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center',inline:'center',behavior:reduced.matches?'instant':'smooth'});
    }

    /* Keep the same SVG and pointer capture throughout a drag. Both transforms
       include the viewBox origin, letterboxing, borders and current zoom. */
    let syncViewport = () => {};
    const resize = new ResizeObserver(() => syncViewport());
    resize.observe(drawing);
    drawing.addEventListener('scroll', () => syncViewport(), {passive:true});
    function renderMiniMap() {
      q('#wb-minimap')?.remove();
      syncViewport = () => {};
      minimapBtn?.setAttribute('aria-pressed', String(wb.minimap));
      const svg = activeSvgs()[0];
      if (!wb.minimap || !svg) return;
      const vb = svg.viewBox.baseVal;
      const box = el('div', {id:'wb-minimap',class:'wb-minimap',role:'region','aria-label':'拓扑小地图'});
      const head = el('div', {class:'wb-minimap-head'});
      const close = el('button', {type:'button',class:'wb-btn-sm','aria-label':'关闭小地图'}, '×');
      close.onclick = () => minimapBtn.click();
      head.append(el('span',{},'小地图 · '+Math.round(api.state.zoom*100)+'% · '+A.lodLevelForZoom(api.state.zoom)),close);
      const mini = document.createElementNS(NS,'svg');
      mini.setAttribute('viewBox',[vb.x,vb.y,vb.width,vb.height].join(' '));
      function rect(attrs) {
        const r = document.createElementNS(NS,'rect');
        for (const [k,v] of Object.entries(attrs)) r.setAttribute(k,v);
        mini.append(r);
        return r;
      }
      const inverse = svg.getScreenCTM().inverse();
      svg.querySelectorAll('[data-region-id],[data-node-id]').forEach(node => {
        const region = node.hasAttribute('data-region-id');
        const r = (node.querySelector('.node-disc') || node).getBoundingClientRect();
        const a = new DOMPoint(r.left,r.top).matrixTransform(inverse);
        const b = new DOMPoint(r.right,r.bottom).matrixTransform(inverse);
        rect({x:a.x,y:a.y,width:Math.max(12,b.x-a.x),height:Math.max(8,b.y-a.y),rx:8,
          fill:region?'none':node.dataset.forceLabel?'#dc2626':'#007fb9',
          stroke:region?'#8496aa':'none','stroke-width':6});
      });
      const vp = rect({class:'wb-minimap-viewport'});
      box.append(head,mini); stage.append(box);
      const clamp = (v,lo,hi) => Math.min(hi, Math.max(lo,v));
      syncViewport = () => {
        const frame = drawing.getBoundingClientRect(), inv = svg.getScreenCTM().inverse();
        const x = frame.left+drawing.clientLeft, y = frame.top+drawing.clientTop;
        const a = new DOMPoint(x,y).matrixTransform(inv);
        const b = new DOMPoint(x+drawing.clientWidth,y+drawing.clientHeight).matrixTransform(inv);
        const left = clamp(a.x,vb.x,vb.x+vb.width), top = clamp(a.y,vb.y,vb.y+vb.height);
        vp.setAttribute('x',left); vp.setAttribute('y',top);
        vp.setAttribute('width',clamp(b.x-left,0,vb.x+vb.width-left));
        vp.setAttribute('height',clamp(b.y-top,0,vb.y+vb.height-top));
        box.style.top = Math.max(6,drawing.offsetTop+drawing.clientHeight-box.offsetHeight-12)+'px';
        box.style.left = Math.max(6,drawing.offsetLeft+drawing.clientWidth-box.offsetWidth-12)+'px';
      };
      syncViewport();
      let drag;
      function position(ev) {
        const point = new DOMPoint(ev.clientX,ev.clientY).matrixTransform(mini.getScreenCTM().inverse());
        return point.matrixTransform(svg.getScreenCTM());
      }
      function center(ev) {
        const p = position(ev), r = drawing.getBoundingClientRect();
        drawing.scrollBy(p.x-r.left-drawing.clientLeft-drawing.clientWidth/2,p.y-r.top-drawing.clientTop-drawing.clientHeight/2);
        syncViewport();
      }
      mini.addEventListener('pointerdown', ev => {
        if (ev.button!==0 || drag) return;
        ev.preventDefault();
        mini.setPointerCapture(ev.pointerId);
        if (ev.target!==vp) center(ev);
        drag={id:ev.pointerId,x:ev.clientX,y:ev.clientY,moved:false};
      });
      mini.addEventListener('pointermove', ev => {
        if (drag?.id!==ev.pointerId) return;
        const dx=ev.clientX-drag.x, dy=ev.clientY-drag.y;
        if (!dx && !dy) return;
        const scale=svg.getScreenCTM().a/mini.getScreenCTM().a;
        drawing.scrollBy(dx*scale,dy*scale);
        drag.x=ev.clientX; drag.y=ev.clientY; drag.moved=true;
        syncViewport();
      });
      mini.addEventListener('pointerup', ev => {
        if (drag?.id!==ev.pointerId) return;
        if (!drag.moved) center(ev);
        drag=null;
      });
      for (const event of ['lostpointercapture','pointercancel']) mini.addEventListener(event,()=>{drag=null;});
    }

    /* ----- Right-Side Multi-Tab Drawer Renderer ----- */
    function renderDrawer() {
      if (!drawer || !stage) return;
      drawer.hidden = !wb.open;
      stage.classList.toggle('has-drawer', wb.open);
      if (toggleBtn) toggleBtn.setAttribute('aria-pressed', String(wb.open));
      if (!wb.open) return;

      drawer.querySelectorAll('.wb-tab').forEach(btn => {
        btn.setAttribute('aria-selected', String(btn.dataset.wbTab === wb.tab));
      });
      const body = q('#wb-body');
      body.replaceChildren();
      const m = currentModel();

      if (wb.tab === 'analysis') {
        const sec = el('div', { class: 'wb-section' });
        sec.append(el('h3', {}, 'U11 · 路径追踪 / 爆炸半径 / 上游溯源'));
        const anchorSel = el('select', { id: 'wb-anchor', 'aria-label': '锚点设备' });
        anchorSel.append(new Option('选择锚点设备', ''));
        m.nodes.forEach(n => anchorSel.append(new Option((Array.isArray(n.label) ? n.label.join(' ') : n.label) + ' (' + n.id + ')', n.id)));
        anchorSel.value = wb.sliceAnchor;
        anchorSel.onchange = () => { wb.sliceAnchor = anchorSel.value; api.render({preserveZoom:true}); };

        const targetSel = el('select', { id: 'wb-target', 'aria-label': '目标设备（两点路径）' });
        targetSel.append(new Option('选择目标设备（两点路径）', ''));
        m.nodes.forEach(n => targetSel.append(new Option((Array.isArray(n.label) ? n.label.join(' ') : n.label) + ' (' + n.id + ')', n.id)));
        targetSel.value = wb.sliceTarget;
        targetSel.onchange = () => { wb.sliceTarget = targetSel.value; if (wb.sliceMode === 'path') { applyOverlays(); renderDrawer(); api.updateHash(); } };

        const f1 = el('label', { class: 'wb-field' }, '锚点设备（永不隐藏）'); f1.append(anchorSel);
        const f2 = el('label', { class: 'wb-field' }, '目的设备（两点逐跳用）'); f2.append(targetSel);
        sec.append(f1, f2);

        const row = el('div', { class: 'wb-row' });
        [['upstream', '上游溯源'], ['downstream', '爆炸半径'], ['path', '两点路径'], ['none', '清除切片']].forEach(([mode, label]) => {
          const btn = el('button', { type: 'button', class: 'wb-btn-sm' + (wb.sliceMode === mode && mode !== 'none' ? ' wb-btn-primary' : ''), 'data-slice-mode': mode }, label);
          btn.onclick = () => {
            wb.sliceMode = mode;
            if (mode !== 'none' && !wb.sliceAnchor && m.nodes.length) wb.sliceAnchor = m.nodes[0].id;
            if (mode === 'path' && !wb.sliceTarget && m.nodes.length > 1) wb.sliceTarget = m.nodes.at(-1).id;
            api.render({preserveZoom:true});
          };
          row.append(btn);
        });
        sec.append(row);

        const res = A.analyzeSlice(m, { mode: wb.sliceMode, anchorId: wb.sliceAnchor, targetId: wb.sliceTarget });
        const box = el('div', { id: 'wb-slice-readout', class: 'wb-readout' });
        if (res.mode === 'none') {
          box.textContent = '选择锚点并点击上方模式按钮，可跨 2D 拓扑与全部 5 种专用投影一键切片高亮（非关联元素淡化至 15%，锚点恒定保留）。';
        } else if (res.unreachable) {
          box.textContent = `从 ${res.anchorId} 到 ${res.targetId} 当前拓扑中无可达有向路径。`;
        } else {
          const lines = [`模式：${res.mode} · 命中 ${res.nodeIds.size} 台设备、${res.edgeIds.size} 条链路`];
          if (res.cyclicEdgeIds.size) lines.push(`检测到 ${res.cyclicEdgeIds.size} 条循环回边（虚线标识）`);
          if (res.abnormalNodes.length) lines.push(`波及异常节点：${res.abnormalNodes.map(n => n.label).join('、')}`);
          if (res.mode === 'path' && res.hops.length) {
            lines.push(`最短跳数：${res.hops[0].length - 1} 跳（${res.truncated ? "至少 " : ""}${res.hops.length} 条等价路径）`);
            lines.push(res.hops[0].join(' → '));
            if (res.hasUnmeasuredHop) lines.push('路径含未测跳点，累计时延未知');
            else if (res.measuredLatencyMs != null) lines.push((res.hops.length>1?'首条':'')+'路径累计时延：'+res.measuredLatencyMs+'ms'+(res.synthetic?'（样例数据）':''));
          }
          box.textContent = lines.join('\n');
          box.style.whiteSpace = 'pre-line';
        }
        sec.append(box);
        body.append(sec);
      }

      if (wb.tab === 'flows') {
        // Part A: U12 Sequence Step Playback
        const seqSec = el('div', { class: 'wb-section' });
        seqSec.append(el('h3', {}, 'U12 · Flows 时序步骤播放'));
        const seqs = Array.isArray(api.state.scene.sequences) ? api.state.scene.sequences : [];
        if (!seqs.length) {
          seqSec.append(el('div', { class: 'wb-readout' }, '当前模型未定义 sequences[] 步骤脚本。加载含 sequences[] 的 V3 模型即可单步播放握手/断链收敛流程。'));
        } else {
          const sel = el('select', { id: 'wb-seq-select', 'aria-label': '选择时序脚本' });
          sel.append(new Option('（关闭时序高亮）', ''));
          seqs.forEach(s => sel.append(new Option(s.label || s.id, s.id)));
          sel.value = wb.sequenceId;
          sel.onchange = () => { stopSeqPlay(); wb.sequenceId = sel.value; wb.stepIndex = 0; applyOverlays(); renderDrawer(); api.updateHash(); };
          seqSec.append(sel);

          const ctl = el('div', { class: 'wb-row' });
          const bPrev = el('button', { id: 'wb-seq-prev', type: 'button', class: 'wb-btn-sm' }, '◀ 上一步');
          const bPlay = el('button', { id: 'wb-seq-play', type: 'button', class: 'wb-btn-sm wb-btn-primary' }, wb.seqTimer ? '暂停' : '▶ 自动播放');
          const bNext = el('button', { id: 'wb-seq-next', type: 'button', class: 'wb-btn-sm' }, '下一步 ▶');
          const bReset = el('button', { id: 'wb-seq-reset', type: 'button', class: 'wb-btn-sm' }, '重置');
          bPrev.onclick = () => { stopSeqPlay(); if (!wb.sequenceId) wb.sequenceId = seqs[0].id; wb.stepIndex = Math.max(0, wb.stepIndex - 1); applyOverlays(); renderDrawer(); api.updateHash(); };
          bNext.onclick = () => {
            stopSeqPlay();
            if (!wb.sequenceId) { wb.sequenceId = seqs[0].id; wb.stepIndex = 0; }
            else { const s = seqs.find(x => x.id === wb.sequenceId); wb.stepIndex = Math.min((s?.steps.length || 1) - 1, wb.stepIndex + 1); }
            applyOverlays(); renderDrawer(); api.updateHash();
          };
          bReset.onclick = () => { stopSeqPlay(); wb.sequenceId = ''; wb.stepIndex = 0; applyOverlays(); renderDrawer(); api.updateHash(); };
          bPlay.disabled = reduced.matches;
          if (reduced.matches) bPlay.textContent = '已启用减少动态效果';
          bPlay.onclick = () => {
            if (reduced.matches) return;
            if (wb.seqTimer) { stopSeqPlay(); renderDrawer(); return; }
            if (!wb.sequenceId) { wb.sequenceId = seqs[0].id; wb.stepIndex = 0; }
            if (wb.stepIndex >= seqs.find(s => s.id === wb.sequenceId).steps.length-1) wb.stepIndex=0;
            wb.seqTimer = setInterval(() => {
              const s = currentModel().sequences?.find(x => x.id === wb.sequenceId);
              if (!s || wb.stepIndex >= s.steps.length - 1) { stopSeqPlay(); renderDrawer(); return; }
              wb.stepIndex++;
              if (wb.stepIndex === s.steps.length-1) stopSeqPlay();
              applyOverlays(); renderDrawer(); api.updateHash();
            }, 1200);
            applyOverlays(); renderDrawer(); api.updateHash();
          };
          ctl.append(bPrev, bPlay, bNext, bReset);
          seqSec.append(ctl);

          const stInfo = A.resolveFlowStep(api.state.scene, wb.sequenceId, wb.stepIndex);
          const readout = el('div', { id: 'wb-seq-readout', class: 'wb-readout' });
          if (stInfo) {
            const dirTxt = stInfo.faultCut ? '⚡ 链路中断收敛' : stInfo.direction === 'reverse' ? '← 反向响应' : '→ 正向请求';
            readout.textContent = `Step ${stInfo.stepIndex + 1}/${stInfo.totalSteps} · ${dirTxt}\n${stInfo.step.label || stInfo.activeEdgeId} (${stInfo.fromId} → ${stInfo.toId})` + (stInfo.step.note ? `\n${stInfo.step.note}` : '');
            readout.style.whiteSpace = 'pre-line';
          } else {
            readout.textContent = '点击“下一步”或选择流程即可按步演练请求/响应翻转与断链收敛。';
          }
          seqSec.append(readout);
        }
        body.append(seqSec);

        // Part B: U12 Dual-JSON Semantic Diff
        const diffSec = el('div', { class: 'wb-section' });
        diffSec.append(el('h3', {}, 'U12 · 双版本拓扑 JSON 语义 Diff'));
        const ignoreChk = el('input', { id: 'wb-diff-ignore-layout', type: 'checkbox' });
        ignoreChk.checked = wb.diffIgnoreLayout;
        ignoreChk.onchange = () => {
          wb.diffIgnoreLayout = ignoreChk.checked;
          if (wb.diffModel) { wb.diffResult = A.diffModels(root.TopologyScene.resolve(wb.diffModel, api.state.view), currentModel(), { ignoreLayout: wb.diffIgnoreLayout }); applyOverlays(); renderDrawer(); }
        };
        const chkLbl = el('label', { class: 'wb-row', style: 'font-size:11px;color:var(--muted)' });
        chkLbl.append(ignoreChk, '忽略纯布局坐标改动（仅对比语义与指标）');
        diffSec.append(chkLbl);

        const diffRow = el('div', { class: 'wb-row' });
        const bCompareInit = el('button', { id: 'wb-diff-baseline', type: 'button', class: 'wb-btn-sm wb-btn-primary' }, '对比初始基线');
        const bUploadDiff = el('button', { id: 'wb-diff-upload-btn', type: 'button', class: 'wb-btn-sm' }, '导入基线 JSON');
        const bClearDiff = el('button', { id: 'wb-diff-clear', type: 'button', class: 'wb-btn-sm' }, '清除 Diff');
        const fileIn = el('input', { id: 'wb-diff-file', type: 'file', accept: '.json,application/json', hidden: '' });
        bCompareInit.onclick = () => {
          const baseScene = api.initial.get(api.state.scene.id);
          if (!baseScene) return;
          wb.diffModel = baseScene;
          wb.diffResult = A.diffModels(root.TopologyScene.resolve(baseScene, api.state.view), currentModel(), { ignoreLayout: wb.diffIgnoreLayout });
          applyOverlays(); renderDrawer();
        };
        bUploadDiff.onclick = () => fileIn.click();
        fileIn.onchange = async ev => {
          const f = ev.target.files[0]; if (!f) return;
          try {
            if (f.size > 5*1024*1024) throw Error('文件超过 5MB');
            const scene = api.state.scene;
            const parsed = root.TopologyEdit.validateImport(JSON.parse(await f.text()));
            if (api.state.scene !== scene) return;
            wb.diffModel = parsed;
            wb.diffResult = A.diffModels(root.TopologyScene.resolve(parsed, api.state.view), currentModel(), { ignoreLayout: wb.diffIgnoreLayout });
            applyOverlays(); renderDrawer();
            api.notify('已完成语义 Diff 对比。');
          } catch (err) { api.notify('Diff 文件无效：' + err.message); }
          finally { ev.target.value = ''; }
        };
        bClearDiff.onclick = () => { wb.diffModel = null; wb.diffResult = null; applyOverlays(); renderDrawer(); };
        diffRow.append(bCompareInit, bUploadDiff, bClearDiff, fileIn);
        diffSec.append(diffRow);

        if (wb.diffResult) {
          const s = wb.diffResult.summary;
          const sumRow = el('div', { id: 'wb-diff-summary', class: 'wb-row' });
          sumRow.append(
            el('span', { class: 'wb-badge added' }, `+${s.added} 新增`),
            el('span', { class: 'wb-badge removed' }, `-${s.removed} 删除`),
            el('span', { class: 'wb-badge modified' }, `~${s.modified} 变更`)
          );
          diffSec.append(sumRow);
          const list = el('ul', { class: 'wb-list' });
          if (!wb.diffResult.entries.length) {
            list.append(el('li', {}, '无语义差异（两份拓扑事实一致）。'));
          } else {
            wb.diffResult.entries.forEach(entry => {
              const li = el('li');
              const format = v => v === undefined ? '未测/未设置' : typeof v==='object' ? JSON.stringify(v) : String(v);
              const desc = entry.changes.map(c => c.field+' '+format(c.before)+' → '+format(c.after)).join(' · ');
              const removed = entry.state === 'removed';
              const item = el(removed?'div':'button', {class:'wb-diff-item','data-diff-id':entry.id,'data-state':entry.state});
              const badge = {added:'+ 新增',removed:'− 删除',modified:'~ 变更'}[entry.state];
              item.append(el('span',{class:'wb-badge '+entry.state},badge), ' '+entry.label+' ('+entry.id+')');
              if (desc) item.append(el('small',{},desc));
              if (!removed) item.onclick = () => focusDiff(entry);
              li.append(item); list.append(li);
            });
          }
          diffSec.append(list);
        }
        body.append(diffSec);
      }

      if (wb.tab === 'inspector') {
        // U14: Right-Side Inspector + First-Class Binding Structural Editing
        const inspSec = el('div', { class: 'wb-section' });
        inspSec.append(el('h3', {}, 'U14 · 对象属性检查器（全投影可编辑）'));
        const historyRow = el('div',{class:'wb-row'});
        for (const [key,text,enabled] of [['undo','撤销',api.editor.canUndo],['redo','重做',api.editor.canRedo]]) {
          const btn = el('button',{id:'wb-'+key,type:'button',class:'wb-btn-sm'},text);
          btn.disabled = !enabled;
          btn.onclick = () => api.editor.undo(key==='redo');
          historyRow.append(btn);
        }
        inspSec.append(historyRow);
        const kindSel = el('select', { id: 'wb-inspect-kind', 'aria-label': '对象类别' });
        [['node', '设备节点'], ['edge', '连线关系'], ['group', '区域容器']].forEach(([k, l]) => kindSel.append(new Option(l, k)));
        kindSel.value = wb.inspectKind;
        const itemSel = el('select', { id: 'wb-inspect-id', 'aria-label': '选择检查对象' });
        const list = wb.inspectKind === 'node' ? m.nodes : wb.inspectKind === 'edge' ? m.edges.filter(e => !e.base_edge) : m.groups;
        if (!list.some(x => x.id === wb.inspectId)) wb.inspectId = list[0]?.id || '';
        list.forEach(x => itemSel.append(new Option((x.label || x.id) + ' (' + x.id + ')', x.id)));
        itemSel.value = wb.inspectId;
        kindSel.onchange = () => { wb.inspectKind = kindSel.value; wb.inspectId = ''; renderDrawer(); };
        itemSel.onchange = () => { wb.inspectId = itemSel.value; renderDrawer(); };
        inspSec.append(el('div', { class: 'wb-row' }));
        inspSec.lastChild.append(kindSel, itemSel);

        const target = list.find(x => x.id === wb.inspectId);
        if (target) {
          const form = el('form', { id: 'wb-props-form', class: 'wb-row' });
          const inputs = {};
          const addInput = (key, label, val, type = 'text', opts = null) => {
            const wrap = el('label', { class: 'wb-field' }, label);
            let ctrl;
            if (opts) {
              ctrl = el('select', { 'data-prop': key });
              opts.forEach(([ov, ol]) => ctrl.append(new Option(ol, ov)));
              ctrl.value = val ?? '';
            } else {
              ctrl = el('input', { type, 'data-prop': key, value: val ?? '' });
            }
            if (type === 'number') {
              ctrl.step = key.startsWith('u_') ? '1' : 'any';
              ctrl.min = key.startsWith('u_') ? '1' : '0';
              if (key.endsWith('_pct')) ctrl.max = '100';
            }
            ctrl.dataset.original = ctrl.value;
            inputs[key] = ctrl;
            wrap.append(ctrl);
            form.append(wrap);
          };
          addInput('label', '名称', Array.isArray(target.label) ? target.label.join(' ') : target.label);
          if (wb.inspectKind === 'node') {
            addInput('meta', '副标题 / 规格', target.meta);
            addInput('status', '运行状态', target.status || '', 'select', [['','未指定'], ['normal', '正常'], ['standby', '备用'], ['warning', '预警'], ['alert','告警'], ['failure', '故障']]);
            addInput('plane', '语义平面', target.plane || '', 'select', [['', '未指定'], ...root.TopologyScene.planeIds.map(id => [id, id])]);
            addInput('sla', 'SLA 标签', target.sla);
            addInput('layer', '2.5D 分层', target.layer);
            addInput('rack_id', '机柜 ID', target.rack_id);
            addInput('u_start', '起始 U 位', target.u_start, 'number');
            addInput('u_height', '占用高度 U', target.u_height, 'number');
          } else if (wb.inspectKind === 'edge') {
            addInput('status', '链路状态', target.status || '', 'select', [['','未指定'], ['normal', '正常'], ['standby','备用'], ['warning', '预警'], ['alert','告警'], ['failure', '故障'], ['blocked', '阻塞']]);
            addInput('plane', '语义平面', target.plane || '', 'select', [['', '未指定'], ...root.TopologyScene.planeIds.map(id => [id, id])]);
            addInput('bandwidth_gbps', '带宽 (Gbps)', target.bandwidth_gbps, 'number');
            addInput('utilization_pct', '利用率 (%)', target.utilization_pct, 'number');
            addInput('latency_ms', '时延 (ms)', target.latency_ms, 'number');
            addInput('loss_pct', '丢包 (%)', target.loss_pct, 'number');
            addInput('port_a', '源端口', target.port_a);
            addInput('port_b', '目的端口', target.port_b);
          } else {
            addInput('tag', '右上角标', target.tag);
            addInput('note', '区域备注', target.note);
          }
          const btnRow = el('div', { class: 'wb-row', style: 'width:100%' });
          const saveBtn = el('button', { id: 'wb-save-props', type: 'submit', class: 'wb-btn-sm wb-btn-primary' }, '应用属性（可撤销）');
          btnRow.append(saveBtn);
          if (wb.inspectKind !== 'group') {
            const delBtn = el('button', { id: 'wb-delete-item', type: 'button', class: 'wb-btn-sm wb-btn-danger' }, wb.inspectKind === 'node' ? '删除节点及绑定连线' : '删除连线');
            delBtn.onclick = () => {
              if (api.editor.applyOp({ kind: wb.inspectKind === 'node' ? 'delete-node' : 'delete-edge', id: target.id })) {
                wb.inspectId = '';
                api.notify('已删除对象并同步清理关联绑定（支持撤销）。');
                renderDrawer();
              }
            };
            btnRow.append(delBtn);
          }
          form.append(btnRow);
          form.onsubmit = ev => {
            ev.preventDefault();
            const patch = {};
            const numKeys = new Set(['u_start', 'u_height', 'bandwidth_gbps', 'utilization_pct', 'latency_ms', 'loss_pct']);
            for (const [k, ctrl] of Object.entries(inputs)) {
              if (ctrl.value === ctrl.dataset.original) continue;
              const raw = ctrl.value.trim();
              if (!raw) patch[k] = undefined;
              else patch[k] = numKeys.has(k) ? Number(raw) : raw;
            }
            if (!Object.keys(patch).length) return;
            if (api.editor.applyOp({ kind: 'update-props', targetKind: wb.inspectKind, id: target.id, patch })) {
              api.notify('属性已更新（可撤销）。');
              renderDrawer();
            }
          };
          inspSec.append(form);
        }
        body.append(inspSec);

        // Structural Add Node + Bind Edge forms
        const structSec = el('div', { class: 'wb-section' });
        structSec.append(el('h3', {}, '新增节点与绑定连线'));
        const newNodeId = el('input', { id: 'wb-new-node-id', placeholder: '节点 ID（如 edge-new）' });
        const newNodeLbl = el('input', { id: 'wb-new-node-label', placeholder: '显示名称' });
        const newNodeType = el('select', { id: 'wb-new-node-type', 'aria-label': '新节点类型' });
        [...root.TopologyV3Schema.properties.nodes.items.properties.type.enum].sort().forEach(t => newNodeType.append(new Option(t, t)));
        newNodeType.value = 'server';
        const addNodeBtn = el('button', { id: 'wb-add-node', type: 'button', class: 'wb-btn-sm wb-btn-primary' }, '+ 新增节点');
        addNodeBtn.onclick = () => {
          let next = m.nodes.length + 1;
          while (m.nodes.some(n=>n.id==='node-'+next)) next++;
          const idVal = newNodeId.value.trim() || ('node-' + next);
          const lblVal = newNodeLbl.value.trim() || idVal;
          const width = m.width || 1600, height = m.height || 1000;
          let position;
          for (let y=190; y<=height-150 && !position; y+=110) {
            for (let x=120; x<=width-100; x+=185) {
              if (!m.nodes.some(n=>Math.abs(n.x-x)<176 && Math.abs(n.y-y)<110) &&
                  !m.groups.some(g=>x>g.x-80 && x<g.x+g.w+80 && Math.abs(y-g.y-25)<72) &&
                  !m.annotations.some(a=>x>a.x-80 && x<a.x+(a.w||0)+80 && Math.abs(y-a.y)<90)) {
                position={x,y}; break;
              }
            }
          }
          const ok = api.editor.applyOp({
            kind: 'add-node',
            node: { id: idVal, type: newNodeType.value, label: lblVal, ...position }
          });
          if (ok) { wb.inspectKind = 'node'; wb.inspectId = idVal; api.notify('已新增节点 ' + idVal); renderDrawer(); }
        };
        const r1 = el('div', { class: 'wb-row' }); r1.append(newNodeId, newNodeLbl, newNodeType, addNodeBtn);
        structSec.append(r1);

        const srcSel = el('select', { id: 'wb-bind-src', 'aria-label': '源节点' });
        const tgtSel = el('select', { id: 'wb-bind-tgt', 'aria-label': '目的节点' });
        m.nodes.forEach(n => { srcSel.append(new Option(n.id, n.id)); tgtSel.append(new Option(n.id, n.id)); });
        if (m.nodes.length > 1) tgtSel.value = m.nodes[1].id;
        const edgeLbl = el('input', { id: 'wb-bind-label', placeholder: '连线标签（可选）' });
        const bindBtn = el('button', { id: 'wb-add-edge', type: 'button', class: 'wb-btn-sm' }, '+ 绑定连线');
        bindBtn.onclick = () => {
          let next = m.edges.length + 1, eid;
          do { eid = 'bind-' + srcSel.value.slice(0,40) + '-' + tgtSel.value.slice(0,40) + '-' + next++; }
          while (m.edges.some(e => e.id === eid));
          const ok = api.editor.applyOp({
            kind: 'add-edge',
            edge: { id: eid, source: srcSel.value, target: tgtSel.value, geometry: 'orthogonal', semantics: 'physical', certainty: 'actual', direction: 'forward', ...(edgeLbl.value.trim() ? { label: edgeLbl.value.trim() } : {}) }
          });
          if (ok) { wb.inspectKind = 'edge'; wb.inspectId = eid; api.notify('已绑定连线 ' + eid); renderDrawer(); }
        };
        const r2 = el('div', { class: 'wb-row' }); r2.append(srcSel, tgtSel, edgeLbl, bindBtn);
        structSec.append(r2);
        body.append(structSec);
      }

      if (wb.tab === 'snapshot') {
        const sec = el('div', { class: 'wb-section' });
        sec.append(el('h3', {}, 'U15 · URL 全状态快照与 AI/MCP Schema 契约'));
        const urlBox = el('div', { id: 'wb-snapshot-url', class: 'wb-readout', style: 'word-break:break-all;font-family:Consolas,monospace;font-size:10px' }, location.href);
        const row = el('div', { class: 'wb-row' });
        const copyBtn = el('button', { id: 'wb-copy-url', type: 'button', class: 'wb-btn-sm wb-btn-primary' }, '复制复现链接');
        copyBtn.onclick = async () => {
          api.updateHash();
          urlBox.textContent = location.href;
          try { await navigator.clipboard.writeText(location.href); api.notify('已复制当前排障现场 URL 快照。'); }
          catch { api.notify('URL 快照已更新至地址栏，可直接复制。'); }
        };
        const schemaBtn = el('button', { id: 'wb-download-schema', type: 'button', class: 'wb-btn-sm' }, '下载 JSON Schema');
        schemaBtn.onclick = () => {
          if (!root.TopologyV3Schema) return;
          api.download('topology-v3.schema.json', 'application/schema+json;charset=utf-8', JSON.stringify(root.TopologyV3Schema, null, 2));
          api.notify('已导出 AI/MCP 声明式 JSON Schema 契约。');
        };
        const validateBtn = el('button', { id: 'wb-validate-schema', type: 'button', class: 'wb-btn-sm' }, '校验当前模型');
        const schemaOut = el('div', { id: 'wb-schema-status', class: 'wb-readout' },
          `契约版本：Draft 2020-12 · 支持 ${root.TopologyScene.presetIds.length} 皮肤 / ${root.TopologyScene.routingModes.length} 走线 / ${root.TopologyScene.projectionModes.length} 投影 / ${root.TopologyScene.planeIds.length} 平面。`);
        validateBtn.onclick = () => {
          try {
            root.TopologyEdit.validateImport(api.state.scene);
            schemaOut.textContent = `校验通过：${m.nodes.length} 节点、${m.edges.length} 连线、${m.groups.length} 区域、${(api.state.scene.sequences || []).length} 时序流程符合 V3 AI/MCP 契约。`;
          } catch (err) { schemaOut.textContent = '校验失败：' + err.message; }
        };
        row.append(copyBtn, schemaBtn, validateBtn);
        sec.append(urlBox, row, schemaOut);
        body.append(sec);
      }
    }

    function stopSeqPlay() {
      if (wb.seqTimer) { clearInterval(wb.seqTimer); wb.seqTimer = null; }
    }

    function pausePlayback() {
      if (wb.seqTimer) { stopSeqPlay(); renderDrawer(); }
    }
    root.addEventListener('pagehide', pausePlayback);
    document.addEventListener('visibilitychange', () => { if(document.hidden) pausePlayback(); });
    reduced.addEventListener('change', () => { stopSeqPlay(); renderDrawer(); });

    /* ----- Wire UI Triggers ----- */
    toggleBtn?.addEventListener('click', () => { wb.open = !wb.open; stopSeqPlay(); renderDrawer(); api.updateHash(); });
    q('#wb-close')?.addEventListener('click', () => { wb.open = false; stopSeqPlay(); renderDrawer(); api.updateHash(); });
    drawer?.querySelectorAll('.wb-tab').forEach(btn => {
      btn.addEventListener('click', () => { stopSeqPlay(); wb.tab = btn.dataset.wbTab; renderDrawer(); q('#wb-body').scrollTop=0; });
    });
    minimapBtn?.addEventListener('click', () => { wb.minimap = !wb.minimap; renderMiniMap(); api.updateHash(); });

    // Clicking a node in view mode while Workbench Drawer is open syncs Inspector / Anchor conveniently!
    drawing.addEventListener('click', ev => {
      if (!wb.open || api.editor?.enabled) return;
      const edge = ev.target.closest?.('.connection,[data-edge-label],[data-for-edge]');
      if (wb.tab === 'inspector' && edge && !edge.dataset.memberEdges) {
        wb.inspectKind = 'edge'; wb.inspectId = edgeIds(edge)[0]; renderDrawer(); return;
      }
      const node = ev.target.closest?.('[data-node-id],[data-for-node]');
      if (!node || node.classList.contains('cluster-card')) return;
      const nid = node.dataset.nodeId || node.dataset.forNode;
      if (wb.tab === 'inspector') { wb.inspectKind = 'node'; wb.inspectId = nid; renderDrawer(); }
      else if (wb.tab === 'analysis') { wb.sliceAnchor = nid; api.render({preserveZoom:true}); }
    });

    function afterRender() {
      const m = currentModel();
      if (!m.nodes.some(n=>n.id===wb.sliceAnchor)) { wb.sliceMode='none'; wb.sliceAnchor=''; }
      if (!m.nodes.some(n=>n.id===wb.sliceTarget)) wb.sliceTarget='';
      if (!m.groups.some(g=>g.id===wb.scopeId)) wb.scopeId='';
      const step = A.resolveFlowStep(m,wb.sequenceId,wb.stepIndex);
      if (!step) { stopSeqPlay(); wb.sequenceId=''; }
      wb.stepIndex = step?.stepIndex || 0;
      if (wb.diffModel) wb.diffResult=A.diffModels(root.TopologyScene.resolve(wb.diffModel,api.state.view),m,{ignoreLayout:wb.diffIgnoreLayout});
      renderBreadcrumbs();
      applyOverlays();
      renderDrawer();
      renderMiniMap();
    }

    function resetScene() {
      stopSeqPlay();
      wb.sliceMode = 'none'; wb.sliceAnchor = ''; wb.sliceTarget = '';
      wb.sequenceId = ''; wb.stepIndex = 0; wb.scopeId = '';
      wb.diffModel = null; wb.diffResult = null; wb.inspectId = '';
    }

    function encodeHash(params) {
      A.encodeWorkbenchParams({ ...wb, zoom: api.state.zoom }, params);

    }

    function viewState() {
      const out = {};
      if (wb.sliceMode !== 'none' && wb.sliceAnchor) {
        out.sliceMode = wb.sliceMode; out.sliceAnchor = wb.sliceAnchor;
        if (wb.sliceMode === 'path' && wb.sliceTarget) out.sliceTarget = wb.sliceTarget;
      }
      if (wb.sequenceId) { out.sequenceId = wb.sequenceId; if (wb.stepIndex) out.stepIndex = wb.stepIndex; }
      if (wb.scopeId) out.scopeId = wb.scopeId;
      if (Math.abs(api.state.zoom - 1) > 0.005) out.zoom = Math.round(api.state.zoom * 100) / 100;
      if (wb.minimap) out.minimap = true;
      if (wb.open) out.drawer = true;
      return out;
    }

    return { state: wb, afterRender, applyOverlays, renderDrawer, renderMiniMap, resetScene, encodeHash, viewState };
  }

  root.TopologyWorkbench = { create };
})(globalThis);
