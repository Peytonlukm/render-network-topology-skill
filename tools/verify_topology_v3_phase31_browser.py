"""Real offline Chromium regression for Phase 3.1. Run after the two workbook builds."""
import json
import subprocess
import xml.etree.ElementTree as ET
import verify_topology_v2_browser as b

b.SESSION = 'topology-phase31-regression'
OUT = b.ROOT / 'outputs/Topology_V3_Phase31'
FILES = OUT / 'verification'
FILES.mkdir(parents=True, exist_ok=True)
js, command, require = b.js, b.command, b.require
checks, exports = [], {}
PRESETS = ['precision-disc', 'whitepaper-flat', 'high-density-card', 'risograph-duotone',
           'spatial-glass', 'dual-plane-split']
CARDS = PRESETS[2:5]


def record(name, condition):
    require(condition, name)
    checks.append(name)
    print('Passed: ' + name, flush=True)


def click(selector):
    command('click', selector)


def select(preset):
    command('select', '#style-preset', preset)


def capture(selector, filename):
    exports[filename] = b.export_blob(selector, FILES / filename)


def open_file(path):
    command('open', path.as_uri())
    js('(async()=>{await document.fonts.ready;return !!window.sampleBook})()')


# Render the real symbols at 16x without their declared cropping viewport.
# Ink extrema include caps, joins and dashed strokes, unlike getBBox().
INK = r"""(async()=>{
  const root=document.querySelector('#drawing svg'), css=root.querySelector('style').textContent;
  const result={}, scale=16, side=64*scale, canvas=document.createElement('canvas');
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  for(const symbol of root.querySelectorAll('symbol[data-ink-padding]')){
    const id=symbol.id.split('-glyph-icon-').pop(),img=new Image();
    const src='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="'+side+'" height="'+side+'" style="--glyph-ink:black;--glyph-accent:black;--glyph-muted:black;--glyph-cut:white"><style>'+css+'</style>'+symbol.innerHTML+'</svg>';
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(src);
    await img.decode();ctx.fillStyle="white";ctx.fillRect(0,0,side,side);ctx.drawImage(img,0,0);
    const a=ctx.getImageData(0,0,side,side).data;
    for(let i=3;i<a.length;i+=4)a[i]=255-a[i-1];
    let x0=side,y0=side,x1=0,y1=0,m=0,mx=0,my=0;
    for(let i=3;i<a.length;i+=4)if(a[i]>8){
      const j=i>>2,x=j%side,y=Math.floor(j/side);
      x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);
      m+=a[i];mx+=(x+.5)*a[i];my+=(y+.5)*a[i];
    }
    const b=[x0,y0,x1-x0,y1-y0].map(v=>v/scale);
    result[id]={b,offset:[mx/m-(x0+x1)/2,my/m-(y0+y1)/2].map(v=>+(v/scale).toFixed(2)),declared:symbol.dataset.inkBounds.split(' ').map(Number)};
  }
  return result;
})()"""

# SVG-local bounds, independent of browser zoom and page scale.
LAYOUT = r"""(async()=>{
  const host=document.createElement('div'),failures=[];
  host.style.cssText='position:absolute;left:-10000px;top:0;width:1600px';
  document.body.append(host);
  const s=structuredClone(sampleBook.state.scene);
  const source=s.nodes.find(n=>n.id==='gpu-a');
  const cases=[];
  for(const compact of [true,false]) for(const deployment of ['ha','mlag','cluster',undefined])
  for(const label of ['华东骨干网边缘安全接入设备超长中文名称',['南区数据中心边缘接入','双活集群第二行设备名称'],'WWW MMMMM WWW 中文ABC'])
  for(const mode of ['both','kpi','spark','none']){
    const n={...source,compact,deployment,label,id:'card-'+cases.length,count:12,
      labelOffset:[500,-500],meta:'长元数据说明 / WMWM 99.99% / 主备',status:'warning',
      kpis:[{label:'温度',value:'123456789.00001°C',synthetic:true},
        {label:'Errors',value:0,synthetic:true},{label:'吞吐流量',value:'23.9Gbps',synthetic:true}]};
    if(!['both','spark'].includes(mode))delete n.sparkline;
    if(!['both','kpi'].includes(mode))delete n.kpis;
    cases.push(n);
  }
  Object.assign(s,{nodes:cases,views:{},edges:[],groups:[],rings:[],annotations:[],junctions:[]});
  const box=el=>{
    const b=el.getBoundingClientRect();
    return {l:b.left,r:b.right,t:b.top,b:b.bottom};
  };
  const inside=(a,b)=>a.l>=b.l-.25&&a.r<=b.r+.25&&a.t>=b.t-.25&&a.b<=b.b+.25;
  const hit=(a,b)=>Math.min(a.r,b.r)-Math.max(a.l,b.l)>.4&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>.4;
  let measured=0;
  for(const preset of ['high-density-card','risograph-duotone','spatial-glass']){
    host.innerHTML=TopologyScene.render(s,{assets:sampleBook.assets,stylePreset:preset,prefix:'test-'+preset,embedFonts:false});
    await document.fonts.ready;
    for(const node of host.querySelectorAll('.nodes>.node')){
      measured++;
      const body=box(node.querySelector('.node-card')),id=node.dataset.nodeId;
      const elements=[...node.querySelectorAll('.node-glyph,.node-label text,.node-deployment,.node-state,.count-badge,.node-sparkline,.kpi-pill')];
      const boxes=elements.map(box);
      for(const [i,a] of boxes.entries()){
        if(!inside(a,body))failures.push([preset,id,'outside',elements[i].className.baseVal]);
        for(let j=0;j<i;j++)if(hit(a,boxes[j]))failures.push([preset,id,'overlap',elements[i].className.baseVal,elements[j].className.baseVal]);
      }
      for(const pill of node.querySelectorAll('.kpi-pill,.node-deployment')){
        if(!inside(box(pill.querySelector('text')),box(pill.querySelector('rect'))))failures.push([preset,id,'pill text']);
      }
      if(!node.querySelector('title').textContent.includes('长元数据说明')||node.querySelectorAll('.node-name').length!==2)failures.push([preset,id,'label']);
    }
  }
  host.remove();
  return {measured,failures:failures.slice(0,8)};
})()"""

# Use the rendered glyphs to check slot size, center and padding at each scale.
ICONS = r"""(()=>{
  const ids=[...document.querySelectorAll('#drawing symbol[data-ink-padding]')].map(s=>s.id.split('-glyph-icon-').pop());
  const model={...sampleBook.state.scene,views:{},edges:[],groups:[],annotations:[],rings:[],junctions:[],
    nodes:ids.flatMap(type=>[false,true].map(compact=>({id:type+compact,type,compact,label:type,x:150,y:220})))};
  const host=document.createElement('div');document.body.append(host);
  let slots=0;
  for(const iconPalette of TopologyScene.paletteIds)for(const theme of ['light','dark'])
  for(const stylePreset of ['precision-disc','high-density-card']){
    host.innerHTML=TopologyScene.render(model,{assets:sampleBook.assets,prefix:'probe',iconPalette,stylePreset,theme,embedFonts:false});
    for(const node of host.querySelectorAll('.nodes>.node')){
      const b=sampleBook.assets.bounds[node.dataset.iconType],g=node.querySelector('.node-glyph'),v=g.viewBox.baseVal;
      const compact=node.dataset.nodeId.endsWith('true'),card=node.dataset.nodeShape==='rect';
      const size=card?(compact?26:30):(compact?64:84)*TopologyScene.TOKENS.glyphRatio;
      if(node.dataset.iconPalette!==iconPalette||Math.abs(g.width.baseVal.value-size)>.001||
         Math.abs(v.x+v.width/2-b[0]-b[2]/2)>.001||Math.abs(v.y+v.height/2-b[1]-b[3]/2)>.001||
         Math.min(v.width-b[2],v.height-b[3])<.99||g.querySelector('use').getBBox().width<=0)throw Error(node.dataset.nodeId);
      slots++;
    }
  }
  host.remove();return slots;
})()"""


def main():
    page = OUT / 'index.html'
    subprocess.run([str(b.BROWSER), '--session', b.SESSION, 'open', page.as_uri()],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=45, check=True)
    command('set', 'viewport', '1900', '1350')
    command('set', 'offline', 'on')
    open_file(page)
    b.instrument()
    command('screenshot', str(FILES / 'showcase.png'), '--full')
    ink = js(INK)
    (FILES / 'p0-ink.json').write_text(json.dumps(ink, indent=2), encoding='utf-8')
    record('18 P0 contours including stroke match within 0.1 SVG unit',
           len(ink) == 18 and all(max(abs(x-y) for x, y in zip(v['b'], v['declared'])) <= .1 for v in ink.values()))
    record('P0 ink centroid offset stays within 10% of the long side',
           all(sum(x*x for x in v['offset']) ** .5 <= .10 * max(v['b'][2:]) for v in ink.values()))
    record('864 P0 glyph slots in 6 palettes, both themes and 4 sizes', js(ICONS) == 864)
    layout = js(LAYOUT)
    require(not layout['failures'], str(layout))
    record('288 card cases fit with separated labels, badges, metadata and telemetry', layout['measured'] == 288)
    layout_findings = {}
    for preset in PRESETS:
        select(preset)
        layout_findings[preset] = js('sampleBook.editor.check()')
        require(js("""(()=>{
          const nodes=[...document.querySelectorAll('#drawing .node-disc,#drawing .node-label,#drawing .node-deployment,#drawing .node-state')];
          return [...document.querySelectorAll('#drawing .slash-bundle-badge')].every(b=>{
            const r=b.getBoundingClientRect();
            return nodes.every(n=>{const a=n.getBoundingClientRect();
              return r.right<=a.left||r.left>=a.right||r.bottom<=a.top||r.top>=a.bottom;});
          });
        })()"""), 'Bundle label occluded: ' + preset)
        record('Actual preset and node shape ' + preset, js("""(()=>{
          const svg=document.querySelector('#drawing svg');
          return [svg.dataset.stylePreset,svg.querySelector('.node').dataset.nodeShape]})()""")
               == [preset, 'rect' if preset in CARDS else 'circle'])
    (FILES / 'showcase-layout.json').write_text(json.dumps(layout_findings, ensure_ascii=False, indent=2), encoding='utf-8')
    record('Showcase has no node, pill, caption or region collisions across six presets',
           all(all(item.startswith('独立线路') for item in issues) for issues in layout_findings.values()))
    select('precision-disc')
    command('reload')
    record('URL resets the original split preset to default', js("document.querySelector('#style-preset').value") == 'precision-disc')
    b.instrument()
    click('#edit')
    select('high-density-card')
    click('#isa101-toggle')
    click('#editor-undo')
    record('Undo quiet mode only', js("!sampleBook.state.scene.isa101_mode && sampleBook.state.scene.style_preset==='high-density-card'"))
    click('#editor-undo')
    record('Undo style', js("document.querySelector('#style-preset').value==='precision-disc'"))
    click('#editor-redo')
    click('#editor-redo')
    record('Redo style and quiet mode', js("document.querySelector('#drawing svg[data-style-preset=high-density-card][data-isa101=true]')!==null"))
    command('select', '#editor-selection', 'node|gpu-a')
    record('Rectangular selection and eight on-contour ports', js("""(()=>{
      const n=sampleBook.state.scene.nodes.find(n=>n.id==='gpu-a'),fp=TopologyScene.nodeFootprint(n,'high-density-card'),
        ring=document.querySelector('rect.edit-focus-ring'),ports=[...document.querySelectorAll('.edit-snap-port')];
      return !!ring&&ring.width.baseVal.value===fp.w+12&&ports.length===8&&ports.every(p=>
        Math.abs(TopologyScene.clearance({x:+p.getAttribute('cx'),y:+p.getAttribute('cy')},n,fp))<.01);
    })()"""))
    command('select', '#editor-selection', 'edge|e-scaleup-nv')
    drag = js("""(()=>{
      const h=document.querySelector('.edit-handle[data-end=source]'),r=h.getBoundingClientRect(),
        target=document.querySelector('.edit-snap-port[data-port-angle="315"]').getBoundingClientRect();
      return [r.x+r.width/2,r.y+r.height/2,target.x+target.width/2,target.y+target.height/2].map(Math.round);
    })()""")
    command('mouse','move',str(drag[0]),str(drag[1]))
    command('mouse','down','left')
    command('mouse','move',str(drag[2]),str(drag[3]))
    command('mouse','up','left')
    record('Actual card endpoint drag snaps to the northeast port and stays attached', js("""(()=>{
        const edge=TopologyScene.resolve(sampleBook.state.scene,'overview').edges.find(e=>e.id==='e-scaleup-nv'),
          line=document.querySelector('[data-edge-id=e-scaleup-nv] .connection-main'),p=line.getPointAtLength(0),
          h=document.querySelector('.edit-handle[data-end=source]');
        return (edge.source_anchor.angle+360)%360===315&&Math.hypot(p.x-h.cx.baseVal.value,p.y-h.cy.baseVal.value)<.01;
    })()"""))
    click('#editor-undo')
    click('[data-plane-action=toggle-control]')
    record('Hide removes nodes, edges, selection options, counts and hidden crossings', js("""(()=>{
      const issues=sampleBook.editor.check();
      return !document.querySelector('#drawing [data-plane=control]')&&!document.querySelector('#editor-selection option[value="node|ztna-broker"]')&&
        document.querySelector('#counts').textContent.startsWith('12 ')&&!issues.some(m=>m.includes('e-ctrl-'));
    })()"""))
    click('[data-plane-action=toggle-mode]')
    record('Dim restores inactive objects at 14% opacity', js("getComputedStyle(document.querySelector('#drawing [data-node-id=ztna-broker]')).opacity==='0.14'"))
    click('[data-plane-action=show-all]')
    click('#isa101-toggle')
    click('#edit')
    record('All three example KPI labels and values are legible', js("""[...document.querySelectorAll('[data-node-id=gpu-a] .kpi-pill text')].map(t=>t.textContent)""")==['GPU 86%', 'Temp 79°C', 'Drop 0'])
    command('screenshot', str(FILES / 'card-review.png'), '--full')
    click('#theme')
    select('risograph-duotone')
    click('#compare')
    record('Riso fallback is visible in comparison, legend and export scope', js("""(()=>{
      document.querySelector('#legend-toggle').click();
      return document.querySelectorAll('#drawing svg[data-theme=light]').length===2&&
        document.querySelectorAll('.frame-label')[1].textContent.includes('仅浅色')&&
        document.querySelector('#legend-detail').textContent.includes('仅浅色')&&
        document.querySelector('#export-svg').title.includes('仅浅色');
    })()"""))
    click('#legend-toggle')
    command('screenshot', str(FILES / 'riso-compare.png'), '--full')
    select('spatial-glass')
    record('Switching away restores requested dark comparison', js("!!document.querySelector('#drawing svg[data-theme=dark]')"))
    click('#compare')
    click('#isa101-toggle')
    click('[data-plane-toggle=mgmt]')
    record('Screen keeps glass elevation', js("!!document.querySelector('#drawing .node-card[filter]')"))
    command('screenshot', str(FILES / 'glass-dark.png'), '--full')
    capture('#export-json', 'model.json')
    capture('#export-svg', 'static.svg')
    capture('#export-png', 'static.png')
    svg = (FILES / 'static.svg').read_text(encoding='utf-8')
    tree = ET.fromstring(svg)
    record('Standalone SVG is compensated, solid and free of editor overlays and filters',
           tree.get('data-export-compensated') == 'true' and tree.get('data-export-fallback') == 'spatial-solid'
           and tree.get('data-isa101') == 'true' and tree.get('data-theme') == 'dark'
           and all(token not in svg for token in ['backdrop-filter', 'glass-shadow', 'editor-overlay', 'animateMotion']))
    record('PNG rasterizer received exactly the compensated SVG', js("""(async()=>{
      const blobs=[...window.__v2BlobUrls.values()].filter(x=>x.type.startsWith('image/svg+xml'));
      return blobs.length>=2&&await blobs.at(-1).text()===await blobs.at(-2).text();
    })()"""))
    click('#compare')
    capture('#save-html', 'editable.html')
    expected = js('JSON.stringify(sampleBook.state.scene)')
    saved_hash = js('location.hash')
    record('JSON download preserves the complete model',
           json.loads(expected) == json.loads((FILES / 'model.json').read_text(encoding='utf-8')))
    open_file(FILES / 'editable.html')
    record('Offline HTML restores comparison, quiet mode, planes, hash and model',
           js('JSON.stringify(sampleBook.state.scene)') == expected and js('location.hash') == saved_hash
           and js("""!sampleBook.editor.enabled&&sampleBook.state.compare&&sampleBook.state.planeMode==='dim'&&
           document.querySelectorAll('#drawing svg[data-isa101=true] .connection.plane-dimmed').length===2&&
           document.querySelector('#isa101-toggle').ariaPressed==='true'&&
           !performance.getEntriesByType('resource').some(r=>/^https?:/.test(r.name))"""))
    click('#edit')
    click('#isa101-toggle')
    command('reload')
    record('Explicit ISA off survives reload of an ISA-enabled file', js("!sampleBook.state.scene.isa101_mode"))
    command('upload', '#import-json', str(FILES / 'model.json'))
    record('JSON import restores style and ISA, clears stale filters and undo',
           js('JSON.stringify(sampleBook.state.scene)') == expected and
           js("sampleBook.state.hiddenPlanes.size===0&&sampleBook.state.planeMode==='hide'&&document.querySelector('#editor-undo').disabled"))
    model = json.loads(expected)
    model.update(id='card-collision', family='卡片检查', nodes=[
        dict(id='one', type='router', label='甲', x=300, y=300),
        dict(id='two', type='server', label='乙', x=440, y=300, plane='control'),
        dict(id='three', type='server', label='丙', x=300, y=380),
    ], views={}, edges=[], groups=[], annotations=[], junctions=[], rings=[])
    extra = FILES / 'card-collision.json'
    extra.write_text(json.dumps(model), encoding='utf-8')
    command('upload', '#import-json', str(extra))
    findings = js('sampleBook.editor.check()')
    record('Card width catches overlap while short height permits vertically adjacent cards',
           any('one 与 two' in s for s in findings) and not any('three' in s for s in findings))
    click('[data-plane-toggle=control]')
    record('Hidden card no longer participates in layout checks', js('sampleBook.editor.check().length') == 0)
    click('#scene-nav .scene-tab:first-child')
    record('Scene switch resets plane filters and controls', js("sampleBook.state.hiddenPlanes.size===0&&document.querySelectorAll('.plane-chip').length===6"))
    open_file(FILES / 'static.svg')
    record('Standalone SVG reopens in Chromium', js("document.documentElement.dataset.exportCompensated==='true'"))
    command('open', (FILES / 'static.png').as_uri())
    record('PNG decodes to the complete canvas with actual image detail', js("""(async()=>{
      const img=document.images[0];await img.decode();
      const c=document.createElement('canvas'),ctx=c.getContext('2d');c.width=160;c.height=100;
      ctx.drawImage(img,0,0,160,100);
      return img.naturalWidth===1600&&img.naturalHeight===1000&&
        new Set(new Uint32Array(ctx.getImageData(0,0,160,100).data.buffer)).size>100;
    })()"""))
    report = dict(passed=True, checks=checks, exports=exports, card_cases=layout['measured'], ink=ink)
    (FILES / 'phase31-browser-checks.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps(dict(passed=True, checks=len(checks), exports=len(exports))))


if __name__ == '__main__':
    try:
        main()
    finally:
        try:
            command('close')
        except Exception:
            pass
