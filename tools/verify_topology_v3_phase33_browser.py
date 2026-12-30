"""Real, offline Chromium acceptance for Phase 3.3. Build V2 and Phase33 first."""
import json
import struct
import subprocess
import xml.etree.ElementTree as ET

import verify_topology_v2_browser as b

b.SESSION = 'topology-phase33-regression'
OUT = b.ROOT / 'outputs/Topology_V3_Phase33'
FILES = OUT / 'verification'
FILES.mkdir(parents=True, exist_ok=True)
js, command = b.js, b.command
checks, measurements, exports = [], {}, {}
MODES = dict(zip(['hop-path', 'rack', 'sankey', 'chord', 'exploded-25d'],
                 ['hop-path', 'rack-elevation', 'sankey-corridor', 'chord-matrix', 'exploded-25d']))


def check(name, condition, details=None):
    b.require(condition, f'{name} {details or ""}')
    checks.append(name)
    print('Passed: ' + name, flush=True)


def open_file(path):
    command('open', path.as_uri())
    js("""(async()=>{await document.fonts.ready;window.faults=[];
      addEventListener('error',e=>faults.push(e.message));
      addEventListener('unhandledrejection',e=>faults.push(String(e.reason)))})()""")


def click(selector):
    command('click', selector)


def select(mode):
    command('select', '#projection-mode', mode)
    actual = js("document.querySelector('#drawing svg').dataset.projectionMode||'topology'")
    check('Switch to ' + mode, actual == mode, actual)


def screenshot(name):
    js("document.activeElement?.blur();scrollTo(0,0)")
    command('mouse', 'move', '4', '4')
    file = FILES / (name + '.png')
    command('screenshot', str(file), '--full')
    w, h = struct.unpack('>II', file.read_bytes()[16:24])
    check('HD ' + name, w >= 2304 and h >= 1500)
    measurements[name + '_pixels'] = [w, h]


# Measure after layout. Browser coordinates include rotation, nested SVG and zoom.
AUDIT = r"""
window.audit = (svg,model) => {
  const all = q => [...svg.querySelectorAll(q)];
  const rect = el => el.getBoundingClientRect(), frame = rect(svg);
  const issues = [], mode = svg.dataset.projectionMode;
  const assert = (ok, msg) => { if(!ok && issues.length<12) issues.push(msg) };
  const inside = (a,b) => a.left>=b.left-.2 && a.right<=b.right+.2 && a.top>=b.top-.2 && a.bottom<=b.bottom+.2;
  const overlap = (a,b) => a.left<b.right-.1 && b.left<a.right-.1 && a.top<b.bottom-.1 && b.top<a.bottom-.1;
  const distinct = els => {
    const boxes=els.map(rect);
    for(let i=0;i<els.length;i++) {
      assert(inside(boxes[i],frame),'outside '+els[i].outerHTML.slice(0,80));
      for(let j=0;j<i;j++) assert(!overlap(boxes[i],boxes[j]),'overlap '+els[i].outerHTML.slice(0,80)+' / '+els[j].outerHTML.slice(0,80));
    }
  };
  const ids=all('[data-node-id]').map(n=>n.dataset.nodeId).sort();
  assert(JSON.stringify(ids)===JSON.stringify(model.nodes.map(n=>n.id).sort()),'node identity/count');
  function luminance(el) {
    const rgb=getComputedStyle(el).fill.match(/[\d.]+/g).slice(0,3).map(v=>v/255);
    return rgb.reduce((sum,v,i)=>sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),0);
  }
  let min=100, texts=0;
  for(const t of all('text')) {
    if(t.closest('defs'))continue;
    const box=rect(t);
    assert(inside(box,frame),'clip '+t.textContent);
    const parent=t.closest('.note-box,.projection-honesty-banner,.hop-domain-band,.hop-node,.hop-metric-pill,.rack-cabinet,.rack-unit,.rack-unracked-node,.unracked-tray,.sankey-badge,.sankey-node-label,.chord-summary-panel,.exploded-callout,.exploded-node');
    let bg=parent?.querySelector('rect')||svg.querySelector('.paper');
    if(t.closest('.rack-cabinet') && inside(box,rect(parent.querySelectorAll('rect')[1])))bg=parent.querySelectorAll('rect')[1];
    if(parent && !parent.matches('.rack-cabinet'))assert(inside(box,rect(bg)),'overflow '+t.textContent);
    const a=luminance(t),b=luminance(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    assert(ratio>=4.5,'contrast '+ratio+' '+t.textContent);
    min=Math.min(min,ratio);texts++;
  }
  if(mode==='hop-path'){
    distinct(all('.hop-metric-pill rect,.hop-node .node-card'));
    for(const e of model.edges.filter(e=>!e.base_edge)){
      const tag=all('.hop-metric-pill').find(t=>t.dataset.edgeLabel===e.id)?.textContent||'';
      if(Number.isFinite(e.latency_ms))assert(tag.includes(e.latency_ms+'ms'),e.id+' latency');
      if(Number.isFinite(e.loss_pct))assert(tag.includes(e.loss_pct+'% 丢包'),e.id+' loss');
      if(e.latency_ms==null&&e.loss_pct==null)assert(!/\dms|丢包/.test(tag),e.id+' unmeasured');
    }
  }
  if(mode==='rack'){
    distinct(all('.rack-unit .node-card,.rack-unracked-node .node-card'));
    for(const unit of all('.rack-unit')){
      distinct([...unit.querySelectorAll('text')]);
      assert(inside(rect(unit.querySelector('.node-glyph')),rect(unit.querySelector('.node-card'))),'glyph '+unit.dataset.nodeId);
    }
    distinct(all('.rack-ports text'));
  }
  if(mode==='sankey'){
    distinct(all('.sankey-node-label rect,.sankey-badge rect,.sankey-node .node-card'));
    const slots=new Map(), absent=[];
    for(const g of all('.sankey-corridor')){
      const p=g.querySelector('path'), xy=p.getAttribute('d').match(/-?[\d.]+/g).map(Number);
      const e=model.edges.find(e=>e.id===g.dataset.edgeId);
      const measured=e.bandwidth_gbps>0;
      assert(measured===g.hasAttribute('data-bandwidth-gbps'),e.id+' weight');
      assert(measured===all('.sankey-badge').some(t=>t.dataset.edgeLabel===e.id),e.id+' badge');
      if(xy.length!==16)continue;
      if(!measured){
        absent.push(xy[9]-xy[7]);
        if(svg.dataset.sankeyMode==='partial-weighted')assert(p.hasAttribute('stroke-dasharray'),'missing dash');
      }
      for(const [side,id,start,end] of [['out',e.source,xy[1],xy[15]],['in',e.target,xy[7],xy[9]]]){
        const bar=all('.sankey-node').find(n=>n.dataset.nodeId===id);
        const y=bar.transform.baseVal.getItem(0).matrix.f, h=bar.querySelector('rect').height.baseVal.value;
        assert(start>=y-h/2-.01&&end<=y+h/2+.01&&end>start,'bar capacity '+id);
        const key=side+id, ranges=slots.get(key)||[];
        assert(ranges.every(([a,b])=>start>=b+1||end<=a-1),'reused slot '+key);
        ranges.push([start,end]);slots.set(key,ranges);
      }
    }
    if(absent.length)assert(Math.max(...absent)-Math.min(...absent)<.01,'unequal fallback');
  }
  if(mode==='chord'){
    const panel=rect(svg.querySelector('.chord-summary-panel rect'));
    for(const t of all('.chord-node text'))assert(rect(t).right<panel.left,'panel '+t.textContent);
    distinct(all('.chord-summary-panel text'));
    const points=new Set();
    for(const path of all('.chord-ribbon path')){
      const xy=path.getAttribute('d').match(/-?[\d.]+/g);
      for(const i of [0,7,11,18]){
        const key=xy.slice(i,i+2).join('/');
        assert(!points.has(key),'duplicate chord endpoint '+key);points.add(key);
      }
    }
  }
  if(mode==='exploded-25d'){
    const layers=all('.exploded-layer'),cards=all('.exploded-callout');
    assert(layers.length<=8&&layers.length===cards.length&&all('.exploded-layer.is-focus').length===1,'layers');
    const xs=new Set(layers.map(l=>l.dataset.slabCx));
    assert(xs.size===1&&new Set(cards.map(c=>rect(c.querySelector('rect')).x)).size===1,'single axis');
    const guides=all('.exploded-alignment-guides line');
    if(layers.length>1)assert(guides.length===4&&guides.every(g=>g.x1.baseVal.value===g.x2.baseVal.value&&g.hasAttribute('stroke-dasharray')),'guides');
    for(const l of layers){
      const shadow=l.querySelector('.exploded-shadow'),alpha=Number(getComputedStyle(shadow).opacity);
      const plate=l.querySelector('.exploded-slab').getBBox();
      assert(Math.abs(plate.x+plate.width/2-Number(l.dataset.slabCx))<.01,'axis');
      assert(alpha>=.15&&alpha<=.25,'shadow');
      assert(rect(l.querySelector('.exploded-slab')).right<rect(cards[0].querySelector('rect')).left,'callout side');
    }
    distinct(cards.map(c=>c.querySelector('rect')));
    distinct(all('.exploded-node circle,.exploded-node rect'));
    distinct(all('.exploded-callout text'));
  }
  return {mode,texts,min,issues,nodes:ids.length};
};
"""

STRESS = r"""(()=>{
 const results={}, base=sampleBook.state.scene, clone=()=>structuredClone(base);
 const render=(key,m,mode)=>{
   const box=document.createElement('section');
   document.body.append(box);
   box.innerHTML=TopologyScene.render(m,{assets:sampleBook.assets,projectionMode:mode,prefix:'stress',embedFonts:false});
   const svg=box.firstChild;
   results[key]={...audit(svg,m),slabs:svg.dataset.explodedLayers,mode:svg.dataset.sankeyMode||mode};
   box.remove();
 };
 const rack=clone();
 rack.racks=rack.racks.slice(0,1);rack.edges=[];
 rack.nodes=Array.from({length:42},(_,i)=>({...base.nodes[2],id:'unit-'+i,rack_id:rack.racks[0].id,
    u_height:1,u_start:i+1,label:'机架服务器连续相邻单元 '+i}));
 render('42 adjacent 1U',rack,'rack');
 const tray=clone();tray.edges=[];tray.racks=[];
 tray.nodes=Array.from({length:67},(_,i)=>({...base.nodes[0],id:'tray-'+i}));
 render('67 unassigned',tray,'rack');
 rack.nodes.push(...tray.nodes.slice(0,24));
 render('mixed tray',rack,'rack');
 const dense=clone();dense.racks=[];
 dense.nodes=Array.from({length:26},(_,i)=>({...base.nodes[0],id:'n'+i,x:i*20,y:i*50,
   label:'多象限中文放射标签超长机柜设备名称示例第'+i+'号',layer:'L'+(i%12)+' 核心业务与基础架构'}));
 dense.edges=[];
 for(let i=1;i<=24;i++)for(const [a,b] of [[0,i],[i,25]])dense.edges.push({
   id:'e'+a+'-'+b,source:'n'+a,target:'n'+b,synthetic:true,bandwidth_gbps:100,latency_ms:0,loss_pct:0
 });
 render('24 in and out',dense,'sankey');
 render('zero telemetry and fanout',dense,'hop-path');
 render('four quadrants',dense,'chord');
 dense.edges[0].bandwidth_gbps=.001;
 render('skewed chords',dense,'chord');
 render('12 into 8',dense,'exploded-25d');
 const cross=clone();
 cross.nodes=cross.nodes.slice(0,4);
 cross.edges=[[0,3],[1,2]].map(([a,b])=>({id:'e'+a,source:cross.nodes[a].id,target:cross.nodes[b].id,
   latency_ms:18.6,loss_pct:2.4,bandwidth_gbps:800,utilization_pct:88,synthetic:true}));
 render('coincident hop labels',cross,'hop-path');
 render('coincident corridor badges',cross,'sankey');
 return results;
})()"""


def audit_view(key, count):
    results = js("""(()=>{
      const model=sampleBook.state.scene;
      const live=[...document.querySelectorAll('#drawing svg.topology-v2')];
      const data=live.map(svg=>audit(svg,model));
      for(const svg of live){
        const host=document.createElement('section');document.body.append(host);
        host.innerHTML=TopologyScene.render(model,{assets:sampleBook.assets,theme:svg.dataset.theme,exportSafe:true,
          prefix:'audit',focusLayer:sampleBook.state.focusLayer});
        const root=host.firstChild;
        if(!root.dataset.exportCompensated||root.querySelector('[role=button],[tabindex],animateMotion'))throw Error('unclean export');
        data.push(audit(root,model));host.remove();
      }
      return data;
    })()""")
    measurements[key] = results
    check(key, len(results) == count * 2 and all(r['texts'] > 20 and r['min'] >= 4.5
          and not r['issues'] for r in results), results)


def drag(selector):
    x, y = js("""(()=>{const e=document.querySelector(%s);
        e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();
        return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()""" % json.dumps(selector))
    command('mouse', 'move', str(x), str(y))
    command('mouse', 'down', 'left')
    command('mouse', 'move', str(x + 16), str(y + 8))
    command('mouse', 'move', str(x + 36), str(y + 24))
    command('mouse', 'up', 'left')


def main():
    url = OUT / 'index.html'
    subprocess.run([str(b.BROWSER), '--session', b.SESSION, 'open', url.as_uri()],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=45, check=True)
    command('set', 'viewport', '2560', '1800')
    command('set', 'offline', 'on')
    open_file(url)
    b.instrument()
    js(AUDIT)
    measurements['browser'] = js('navigator.userAgent')
    original = js('sampleBook.state.scene')
    check('Default 2D clean', js("!document.querySelector('#drawing [data-projection-mode]') && sampleBook.editor.check().length===0"))
    stress = measurements['stress'] = js(STRESS)
    for key, result in stress.items():
        check(key, not result['issues'], result)
    check('Layer cap and full bandwidth mode', stress['12 into 8']['slabs'] == '8' and
          stress['24 in and out']['mode'] == 'weighted')
    for mode, name in MODES.items():
        select(mode)
        audit_view(mode + ' light + exportSafe', 1)
        screenshot(name)
        click('#theme')
        audit_view(mode + ' dark + exportSafe', 1)
        if mode == 'exploded-25d':
            screenshot(name + '-dark')
        click('#theme')
        click('#compare')
        audit_view(mode + ' comparison + exportSafe', 2)
        click('#isa101-toggle')
        audit_view(mode + ' comparison ISA-101 + exportSafe', 2)
        click('#isa101-toggle')
        click('#compare')

    select('chord')
    command('hover', '[data-chord-node=spine-ai] text')
    linked = """(()=>{
      const n=document.querySelector('.chord-active .chord-node.is-chord-focus');
      if(!n)return false;
      const id=n.dataset.nodeId;
      return !!document.querySelector('.chord-ribbon.is-chord-focus')&&[...document.querySelectorAll('.chord-ribbon')].every(
        r=>r.classList.contains('is-chord-focus')===[r.dataset.source,r.dataset.target].includes(id));
    })()"""
    clear = "!document.querySelector('.chord-active,.is-chord-focus')"
    check('Pointer highlights only incident ribbons', js(linked))
    command('press', 'Escape')
    check('Escape without keyboard focus', js(clear))
    command('mouse', 'move', '4', '4')
    js("document.querySelector('[data-chord-node=cloud-cdn]').focus()")
    command('press', 'Tab')
    check('Keyboard highlights only incident ribbons', js(linked))
    check('Static render during highlight', js("""!/(chord-active|is-chord-focus|tabindex=|role="button")/.test(sampleBook.staticSvg())"""))
    command('press', 'Escape')
    check('Escape after focus', js(clear))
    exports['chord.svg'] = b.export_blob('#export-svg', FILES/'chord.svg')
    select('exploded-25d')
    layer = """(()=>{const svg=document.querySelector('#drawing svg'),id=svg.dataset.focusLayer;
      return id===sampleBook.state.focusLayer && id===new URLSearchParams(location.hash.slice(1)).get('focusLayer') &&
        id===svg.querySelector('.exploded-layer.is-focus').dataset.explodedLayer &&
        id===svg.querySelector('.exploded-callout.is-focus').dataset.explodedLayer ? id : null})()"""
    click('.exploded-callout[data-callout-layer^=L5] rect')
    check('Click layer and hash', (js(layer) or '').startswith('L5'))
    js("document.querySelector('.exploded-callout[data-callout-layer^=L2]').focus()")
    command('press', 'Enter')
    focus = js(layer)
    check('Keyboard layer and hash', (focus or '').startswith('L2') and js("document.activeElement.matches('.exploded-callout.is-focus')"))
    command('reload')
    check('Reload from hash', js(layer) == focus)
    open_file(url)
    b.instrument()
    click('#edit')
    select('rack')
    before = js('sampleBook.state.scene')
    drag('.rack-unit .node-card')
    check('Projection blocks real pointer drag and edit handles', js('sampleBook.state.scene') == before and
          js("""!sampleBook.editor.selection&&!document.querySelector('.edit-handle')&&
            document.querySelector('#toast').textContent.includes('2D')"""))
    click('#editor-undo')
    check('Undo projection-mode', js('sampleBook.state.scene') == original)
    click('#editor-redo')
    check('Redo projection-mode', js('sampleBook.state.scene') == before)
    select('topology')
    drag('[data-node-id=cloud-cdn] .node-disc')
    check('Return to 2D and drag', js('TopologyScene.resolve(sampleBook.state.scene,sampleBook.state.view).nodes[0].x') != original['nodes'][0]['x'])
    click('#editor-undo')
    check('Undo restores every model field', js('sampleBook.state.scene') == original)
    click('#edit')
    select('exploded-25d')
    click('.exploded-callout[data-callout-layer^=L2] rect')
    check('Focus before save', js(layer) == focus)
    for selector, name in [('#export-svg','static.svg'),('#export-png','static.png'),
                           ('#export-json','model.json'),('#save-html','editable.html')]:
        exports[name] = b.export_blob(selector, FILES/name)
    expected = dict(original, projection_mode='exploded-25d')
    check('JSON preserves full model and original focus_layer', json.loads((FILES/'model.json').read_text(encoding='utf-8')) == expected)
    check('No runtime errors before reload', not js('faults'))
    open_file(FILES/'editable.html')
    check('Saved HTML restores projection, focusLayer, hash and canonical model',
          js('sampleBook.state.scene') == expected and js(layer) == focus and
          js("""new URLSearchParams(location.hash.slice(1)).get('projection')==='exploded-25d'&&!sampleBook.editor.enabled"""))
    command('upload', '#import-json', str(FILES/'model.json'))
    js("""(async()=>{for(let i=0;i<100&&!document.querySelector('#toast').textContent.includes('已导入');i++)
      await new Promise(r=>setTimeout(r,20))})()""")
    check('Reimport JSON resets transient focus only', js('sampleBook.state.scene') == expected and
          js(layer) == original['focus_layer'] and js("document.querySelector('#toast').textContent.includes('已导入')"))
    for name, mode in [('chord.svg','chord'),('static.svg','exploded-25d')]:
        root = ET.parse(FILES/name).getroot()
        command('open', (FILES/name).as_uri())
        check(name + ' standalone clean', root.get('data-projection-mode') == mode and js("""
          !!document.querySelector('svg[data-export-compensated]')&&!document.querySelector(
          '.editor-overlay,.connection-hit,.edit-handle,.chord-active,.is-chord-focus,script,animateMotion,[tabindex],[role=button],foreignObject,parsererror')"""))
    command('open', (FILES/'static.png').as_uri())
    decoded = measurements['png'] = js("""(async()=>{
      const img=document.images[0];await img.decode();
      const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
      canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;g.drawImage(img,0,0);
      return [canvas.width,canvas.height,new Set(new Uint32Array(g.getImageData(0,0,canvas.width,canvas.height).data.buffer)).size];
    })()""")
    check('Full PNG dimensions and detail', decoded[:2] == [int(root.get('width')),int(root.get('height'))] and decoded[2]>200, decoded)

    open_file(b.ROOT/'outputs/Topology_V2_Design/index.html')
    click('[data-scene=layered].scene-tab')
    click('#view-controls [data-view=engineering]')
    js(AUDIT)
    for mode in MODES:
        select(mode)
        info = measurements['legacy '+mode] = js(r"""(()=>{
          const svg=document.querySelector('#drawing svg'),d=svg.dataset;
          const model=TopologyScene.resolve(sampleBook.state.scene,'engineering');
          const r=audit(svg,model);
          r.honest={
            'hop-path':d.hopTelemetry==='none'&&!svg.querySelector('[data-latency-ms],[data-loss-pct]')&&!/\dms/.test(svg.textContent),
            rack:d.rackMode==='unracked-fallback'&&!svg.querySelector('.rack-cabinet,[data-u-start]')&&Number(d.unrackedCount)===model.nodes.length,
            sankey:d.sankeyMode==='equal-fallback'&&!svg.querySelector('[data-bandwidth-gbps],.sankey-badge'),
            chord:d.chordWeighted==='false',
            'exploded-25d':Number(d.explodedLayers)<=8&&!svg.querySelector('[data-bandwidth-gbps],[data-latency-ms],[data-u-start]')
          }[d.projectionMode];
          return r;
        })()""")
        check('Legacy layered detail ' + mode, info['honest'] and not info['issues'] and info['nodes']>=16, info)
    check('Legacy offline, no script errors or network resources', js("""!faults.length&&
      !performance.getEntriesByType('resource').some(e=>/^https?:/.test(e.name))"""))
    (FILES/'phase33-browser-checks.json').write_text(json.dumps(dict(passed=True, checks=checks,
        measurements=measurements, exports=exports), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps(dict(passed=True, checks=len(checks), exports=len(exports))))


if __name__ == '__main__':
    try:
        main()
    finally:
        command('close')
