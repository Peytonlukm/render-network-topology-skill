/* Offline card typography and telemetry, shared by the viewer and static builder. */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.TopologyCards = factory;
})(typeof globalThis === 'object' ? globalThis : this, function(helpers) {
  'use strict';
  const { Presets, text, esc, f } = helpers;
  const { hasValidSparkline, validKpis } = Presets;
  // Conservative advances for the bundled Latin face and full-width fallback.
  const advance = c => c.codePointAt(0)>255 ? 1.05 : /[MWmw@%#&]/.test(c) ? 1 :
    /[ ilI.,:;!|]/.test(c) ? .34 : /[A-Z]/.test(c) ? .72 : c==='°' ? .42 : /[0-9]/.test(c) ? .59 : .61;
  const widthOf = (value,size) => Array.from(value).reduce((w,c)=>w+size*advance(c),0);
  function fit(value, width, size) {
    let used=0, result='';
    for (const c of value) {
      used+=advance(c)*size;
      if (used>width) break;
      result+=c;
    }
    return result;
  }
  function shorten(value, width, size) {
    return widthOf(value,size)<=width ? value : fit(value,width-size,size)+'…';
  }
  function cardContent(n, fp, assets, p, accent, exportSafe) {
    const left=-fp.w/2, top=-fp.h/2, x=left+(n.compact?44:48), width=-left-x-10;
    const raw=(Array.isArray(n.label)&&n.label.length?n.label:[n.label]).flatMap(v=>String(v??'').split(/\r?\n/));
    let first=fit(raw[0],width,13);
    if (first.length<raw[0].length) {
      // Keep words together and avoid an isolated last character.
      const words=first.lastIndexOf(' ');
      if (words>0 && widthOf(raw[0].slice(words+1),13)<=width) first=first.slice(0,words);
      else if (raw[0].length-first.length<=2) first=Array.from(first).slice(0,Math.ceil(Array.from(raw[0]).length/2)).join('');
    }
    const rest=[raw[0].slice(first.length).trim(),...raw.slice(1)].filter(Boolean).join(' ');
    const lines=rest?[first,shorten(rest,width,13)]:[first];
    const cy=top+fp.header+fp.body/2;
    const y=cy+4-(lines.length-1)*9.5-(n.meta?8.5:0);
    let out='<g class="node-label">';
    lines.forEach((value,i)=>out+=text(x,y+i*19,value,'node-name'));
    if (n.meta) out+=text(x,y+lines.length*19-2,shorten(String(n.meta),width,10),'node-meta');
    out+='</g>';
    const tag=assets.iconSystem?.deployments[n.deployment];
    let cursor=left+10;
    if (tag) {
      const w=Math.ceil(widthOf(tag.label,9.5))+12;
      out+=`<g class="node-deployment" data-deployment="${esc(n.deployment)}" data-position="header" transform="translate(${f(cursor)} ${f(top+6)})"><title>${esc(tag.description)}</title><rect class="deployment-shape" width="${w}" height="17" rx="8.5" fill="${p.ink}"/>${text(w/2,11.8,tag.label,'kpi-value',`text-anchor="middle" style="fill:${p.paper};font-weight:600"`)}</g>`;
      cursor+=w+5;
    }
    if (n.count) {
      const value='×'+n.count;
      out+=`<g class="count-badge"><title>${esc(value)}</title>${text(cursor,top+18,shorten(value,-left-28-cursor,10),'kpi-value')}</g>`;
    }
    return out+telemetryMarkup(n,left+10,top+fp.header+fp.body-1,fp.w-20,p,accent,exportSafe);
  }

  // U04: Tufte 5:1 Sparkline + Top-3 KPI strip. Strictly never fabricates missing data.
  function telemetryMarkup(n, x, y, width, p, accent, exportSafe) {
    const spark = hasValidSparkline(n) ? n.sparkline : null;
    const kpis = validKpis(n);
    if (!spark && !kpis.length) return '';
    let out = `<g class="node-telemetry" data-node-telemetry="${esc(n.id)}" transform="translate(${f(x)} ${f(y)})">`;
    let cursorY = 0;
    if (spark) {
      const vals = spark.values, min = Math.min(...vals, ...(spark.normalRange || [])), max = Math.max(...vals, ...(spark.normalRange || []));
      const span = max - min || 1, sw = Math.min(64, Math.max(40, width - 46)), sh = 14;
      const sx = i => (i / (vals.length - 1)) * sw;
      const sy = v => sh - ((v - min) / span) * (sh - 2) - 1;
      const pts = vals.map((v, i) => `${f(sx(i))},${f(sy(v))}`).join(' ');
      const last = vals.at(-1), outOfRange = Array.isArray(spark.normalRange) && spark.normalRange.length === 2 && (last > spark.normalRange[1] || last < spark.normalRange[0]);
      const dotColor = outOfRange ? p.failure : accent;
      let band = '';
      if (Array.isArray(spark.normalRange) && spark.normalRange.length === 2) {
        const yTop = sy(spark.normalRange[1]), yBot = sy(spark.normalRange[0]);
        band = `<rect class="sparkline-band" x="0" y="${f(Math.min(yTop, yBot))}" width="${f(sw)}" height="${f(Math.max(1, Math.abs(yBot - yTop)))}" fill="${p.rule}" opacity="0.09"/>`;
      }
      const readout = `${spark.label ? spark.label + ' ' : ''}${last}${spark.unit || ''}`;
      const number=String(last), unit=String(spark.unit||''), room=width-sw-6;
      const result=widthOf(number+unit,9.5)<=room ? number+unit :
        widthOf(number,9.5)+10<=room ? number+'…' : '…';
      const synthNote = spark.synthetic ? ' · 示例数据（非实测）' : '';
      out += `<g class="node-sparkline" data-synthetic="${spark.synthetic ? 'true' : 'false'}"><title>${esc(readout + synthNote)}</title>${band}<polyline points="${pts}" fill="none" stroke="${p.muted}" stroke-width="${exportSafe?1.35:1.25}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${f(sx(vals.length - 1))}" cy="${f(sy(last))}" r="2.1" fill="${dotColor}"/>${text(sw + 5, 11, result, 'kpi-value')}</g>`;
      cursorY += 20;
    }
    if (kpis.length) {
      let kx = 0;
      const available=width-4*(kpis.length-1);
      const desired=kpis.map(k=>Math.ceil(widthOf(k.label+' '+k.value,9.5))+6);
      // Cap wide pills first and redistribute unused space from short ones.
      let free=available, remaining=kpis.length;
      const widths=[];
      for (const i of desired.map((_,i)=>i).sort((a,b)=>desired[a]-desired[b])) {
        widths[i]=Math.min(desired[i],free/remaining);
        free-=widths[i];
        remaining--;
      }
      out += `<g class="node-kpis" transform="translate(0 ${cursorY})">`;
      kpis.forEach((k,i) => {
        const raw = `${k.label} ${k.value}`;
        const pw=widths[i], value=String(k.value), room=pw-6;
        // Prefer the full result over a misleading partial number.
        const labelRoom=room-widthOf(' '+value,9.5);
        const display=desired[i]<=pw*1.25 ? raw : labelRoom>=14 ? shorten(k.label,labelRoom,9.5)+' '+value :
          widthOf(value,9.5)<=room ? value : '…';
        const st = k.status || 'normal';
        const stroke = st === 'alert' || st === 'failure' ? p.failure : st === 'warning' ? p.amber : p.rule;
        const txtCls = st === 'alert' || st === 'failure' ? 'kpi-alert' : st === 'warning' ? 'kpi-warn' : 'kpi-text';
        const synthNote = k.synthetic ? '（示例数据）' : '';
        out += `<g class="kpi-pill" data-kpi-status="${esc(st)}" data-synthetic="${k.synthetic ? 'true' : 'false'}" transform="translate(${f(kx)} 0)"><title>${esc(raw + synthNote)}</title><rect width="${pw}" height="15" rx="3" fill="${p.note}" stroke="${stroke}" stroke-width="${exportSafe?1.35:1}"/>${text(pw / 2, 11, display, txtCls, 'text-anchor="middle"'+(display===raw&&desired[i]>pw ? ` textLength="${f(room)}" lengthAdjust="spacingAndGlyphs"` : ''))}</g>`;
        kx += pw + 4;
      });
      out += '</g>';
    }
    out += '</g>';
    return out;
  }

  return { cardContent, telemetryMarkup, shorten };
});
