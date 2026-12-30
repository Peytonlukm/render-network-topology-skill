"""Offline Chromium acceptance for Phase 3.2. Build both v3 examples first."""
import json
import struct
import subprocess
import xml.etree.ElementTree as ET

import verify_topology_v2_browser as b

b.SESSION = 'topology-phase32-regression'
OUT = b.ROOT / 'outputs/Topology_V3_Phase32'
FILES = OUT / 'verification'
FILES.mkdir(parents=True, exist_ok=True)
js, command = b.js, b.command
checks, measurements, exports = [], {}, {}


def check(name, condition, details=None):
    b.require(condition, f'{name} {details or ""}')
    checks.append(name)
    print('Passed: ' + name, flush=True)


def open_page(path):
    command('open', path.as_uri())
    js("""(async()=>{await document.fonts.ready;window.faults=[];
      window.addEventListener('error',e=>faults.push(e.message));
      window.addEventListener('unhandledrejection',e=>faults.push(String(e.reason)));
      return !!window.sampleBook})()""")


def click(selector):
    command('click', selector)


def screenshot(name):
    js("document.activeElement?.blur();scrollTo(0,0)")
    command('mouse', 'move', '8', '8')
    file = FILES / (name + '.png')
    command('screenshot', str(file), '--full')
    w, h = struct.unpack('>II', file.read_bytes()[16:24])
    b.require(w >= 2000 and h >= 1450, name)
    measurements[name + '_pixels'] = [w, h]


def route(mode):
    command('select', '#routing-mode', mode)
    check('Routing ' + mode, js("(document.querySelector('#drawing svg').dataset.routingMode||'curated')") == mode)


# Use actual path endpoints, SVG graphics transforms and the browser's text extents.
BUS = r"""(()=>{
 const svg=document.querySelector('#drawing svg'),trunks=[...svg.querySelectorAll('.bus-trunk')];
 const errors=[],ports=[],ys=[],xs=new Set();
 const check=(ok,id)=>{if(!ok)errors.push(id)};
 function boundary(p,id){
   const n=svg.querySelector('[data-node-id="'+id+'"]'),d=n.querySelector('.node-disc');
   const t=n.transform.baseVal.getItem(0).matrix,dx=Math.abs(p.x-t.e),dy=Math.abs(p.y-t.f);
   if(d.tagName==='circle')return Math.abs(Math.hypot(dx,dy)-d.r.baseVal.value);
   return dx<d.width.baseVal.value/2-d.rx.baseVal.value?Math.abs(dy-d.height.baseVal.value/2):Infinity;
 }
 for(let i=1;i<=2;i++){
   const tr=trunks.find(t=>t.dataset.hubId==='spine-'+i),l=tr.querySelector('line');
   const y=l.y1.baseVal.value;ys.push(y);
   const taps=[...svg.querySelectorAll('.bus-tap')].filter(t=>t.dataset.busId===tr.dataset.busId);
   check(taps.length===9&&tr.dataset.edgeCount==='8'&&l.y2.baseVal.value===y,'rail '+i);
   for(let j=1;j<=8;j++){
     const id='s'+i+'-l'+j,el=svg.querySelector('[data-edge-id="'+id+'"]'),p=el.querySelector('.connection-main');
     const a=p.getPointAtLength(0),z=p.getPointAtLength(p.getTotalLength());
     check(boundary(a,el.dataset.source)<.01&&boundary(z,el.dataset.target)<.01,id+' boundary');
     const xy=p.getAttribute('d').match(/-?[\d.]+/g).map(Number);
     check(xy.length===8&&xy[0]===xy[2]&&xy[4]===xy[6]&&xy[3]===y&&xy[5]===y,id+' bends');
     for(const q of [a,z])check(taps.some(t=>Math.abs(t.cx.baseVal.value-q.x)<.01&&t.cy.baseVal.value===y&&
       t.cx.baseVal.value>=l.x1.baseVal.value&&t.cx.baseVal.value<=l.x2.baseVal.value),id+' tap');
     check(!xs.has(z.x),id+' duplicate');xs.add(z.x);
     if(i===1)ports.push(z.x);else ports[j-1]=Math.abs(ports[j-1]-z.x);
   }
 }
 check(trunks.length===2&&Math.abs(ys[1]-ys[0])>=32&&Math.min(...ports)>=18,'separation');
 return {ys,ports,errors};
})()"""

ANGLES = r"""(()=>{
 const paths=[...document.querySelectorAll('#drawing .connection-main')];
 let max=0,segments=0,diagonal=0;
 const oct=document.querySelector('#drawing svg').dataset.routingMode==='octilinear';
 for(const path of paths){
   const d=path.getAttribute('d');
   if(oct&&/[QCA]/.test(d))throw Error('Nonlinear corridor '+d);
   const xy=d.match(/-?[\d.]+(?:e[+-]?\d+)?/gi).map(Number);
   // Quadratic corner tangents on the smart path are both axial.
   for(let i=2;i<xy.length;i+=2){
     const x=Math.abs(xy[i]-xy[i-2]),y=Math.abs(xy[i+1]-xy[i-1]);
     if(x+y<1e-6)continue;
     const angle=Math.atan2(y,x)*180/Math.PI;
     const delta=Math.min(angle,90-angle,oct?Math.abs(45-angle):90);
     max=Math.max(max,delta);segments++;if(Math.abs(45-angle)<.2)diagonal++;
   }
 }
 return {max,segments,diagonal,paths:paths.length};
})()"""

CONTRAST = r"""(()=>{
 const errors=[];let texts=0,arcs=0,minText=100,minArc=100;
 const lum=color=>color.match(/\d+/g).slice(0,3).reduce((v,x,i)=>{
   x=+x/255;return v+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
 },0);
 function ratio(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
 const holder=document.createElement('div');holder.style.cssText='position:absolute;left:-9999px;width:1600px';
 holder.innerHTML=sampleBook.staticSvg();document.body.append(holder);
 for(const svg of [...document.querySelectorAll('#drawing .topology-v2'),holder.firstElementChild]){
   const card=svg.querySelector('.cluster-card'),rect=card.querySelector('.node-card');
   const bg=getComputedStyle(rect).fill,b=rect.getBoundingClientRect();
   for(const t of svg.querySelectorAll('.node text,.edge-caption')){
     const box=t.closest('.cluster-count-badge,.node-deployment,.node-sla-badge,.note-box')?.querySelector('rect')||
       t.closest('.node')?.querySelector('.node-card');
     if(!box)continue;
     const r=ratio(getComputedStyle(t).fill,getComputedStyle(box).fill);
     if(r<4.5)errors.push([t.textContent,r]);texts++;minText=Math.min(minText,r);
     if(card.contains(t)){
       const a=t.getBoundingClientRect(),badge=card.querySelector('.cluster-count-badge').getBoundingClientRect();
       if(a.left<b.left||a.right>b.right||a.top<b.top||a.bottom>b.bottom||
         (!t.closest('.cluster-count-badge')&&a.right>badge.left&&a.top<badge.bottom))errors.push(t.textContent);
     }
   }
   let start=0;
   for(const c of card.querySelectorAll('.health-ring-seg')){
     const r=ratio(getComputedStyle(c).stroke,bg);
     const circ=2*Math.PI*c.r.baseVal.value,share=c.dataset.healthKind==='normal'?10:1;
     const [a,z]=c.getAttribute('stroke-dasharray').split(' ').map(Number);
     if(r<3||Math.abs(a+z-circ)>.000002||Math.abs(a/circ-share/12)>1e-7||
       Math.abs(+c.getAttribute('stroke-dashoffset')+start)>.000002)errors.push([c.dataset.healthKind,r]);
     start+=a;arcs++;minArc=Math.min(minArc,r);
   }
 }
 holder.remove();return {errors,texts,arcs,minText,minArc};
})()"""


def contrast(key, count):
    info = measurements[key] = js(CONTRAST)
    check(key, not info['errors'] and info['arcs'] == 3*count and info['texts'] >= 20*count, info)


def main():
    url = OUT / 'index.html'
    subprocess.run([str(b.BROWSER), '--session', b.SESSION, 'open', url.as_uri()],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=45, check=True)
    command('set', 'viewport', '2304', '1740')
    command('set', 'offline', 'on')
    open_page(url)
    b.instrument()
    measurements['browser'] = js('navigator.userAgent')
    js("""window.model=()=>TopologyScene.resolve(sampleBook.state.scene,sampleBook.state.view);
          window.pods=()=>model().nodes.filter(n=>n.id.startsWith('pod-'));
          window.visiblePods=()=>document.querySelectorAll('#drawing [data-node-id^=pod-]').length;
          window.positions=()=>model().nodes.map(n=>[n.id,n.x,n.y]);
          window.original=JSON.stringify(pods());window.coords=JSON.stringify(positions())""")
    route('curated')
    route('smart')
    route('bus')
    for preset in ['precision-disc', 'high-density-card', 'cloud-native-quiet']:
        command('select', '#style-preset', preset)
        info = measurements[preset] = js(BUS)
        issues = js('sampleBook.editor.check()')
        check(preset + ' rails, taps, contours and clear labels',
              not info['errors'] and not any('穿过' in i or '间距' in i or '靠近' in i for i in issues), [info, issues])
    check('No false positives on collapsed bus', not issues, issues)
    check('Four states and metadata', js("""(()=>{
      const s=document.querySelector('#drawing svg');
      return !!s.querySelector('.containment rect[stroke-dasharray]')&&!!s.querySelector('[data-cyclic] path[stroke-dasharray][marker-end]')&&
        !!s.querySelector('[data-instrumented=false] .node-card[stroke-dasharray]')&&!!s.querySelector('[data-sla="99.95%"]')&&
        !s.querySelector('.node-state')&&!s.querySelector('[data-edge-id^=rel-]')&&!!s.querySelector('.cluster-card[data-force-label=true]');
    })()"""))
    contrast('light + exportSafe', 2)
    screenshot('bus-cluster')
    command('hover', '[data-node-id=api-ingress]')
    check('Visible management tooltip on hover', js("""document.querySelector('#managed-hint')?.getBoundingClientRect().width>50&&
      document.querySelector('#managed-hint').textContent.includes('k8s-ctrl')"""))
    js("document.querySelector('[data-node-id=api-ingress]').focus()")
    check('Visible management tooltip on focus', js("!!document.querySelector('#managed-hint')?.offsetWidth"))
    route('octilinear')
    angles = measurements['octilinear'] = js(ANGLES)
    check('Rendered octilinear angles', angles['max'] < .2 and angles['diagonal'] and angles['paths'] == 21, angles)
    issues = measurements['octilinear_findings'] = js('sampleBook.editor.check()')
    check('Only real octilinear crossings, no overlaps or label collisions',
          all(i.startswith('八向走廊') for i in issues), issues)
    check('Measured fields and disclaimer', js("""(()=>{
      const el=document.querySelector('#drawing svg'),labels=el.querySelector('.edge-labels').textContent;
      return labels.includes('4.2ms · 180km')&&(labels.match(/ms|km/g)||[]).length===2&&
        !el.querySelector('[data-edge-label=spine2-to-ing]').textContent.match(/ms|km/)&&
        el.querySelector('.footer-note').textContent.includes('不代表物理距离');
    })()"""))
    screenshot('octilinear')
    route('bus')
    click('#cluster-toggle')
    check('Clustering off exposes all members', js("visiblePods()===12&&!document.querySelector('.cluster-card')"))
    click('#cluster-toggle')
    click('.cluster-card')
    check('Expand retains fault labels and IDs', js("""visiblePods()===12&&
        document.querySelectorAll('[data-node-id^=pod-][data-force-label=true]').length===2&&
        document.querySelectorAll('[data-collapse-cluster]').length===1"""))
    expanded = measurements['expanded_findings'] = js('sampleBook.editor.check()')
    check('Expanded layout', not expanded, expanded)
    check('All twelve member names fit without truncation', js("""pods().every(n=>{
       const el=document.querySelector('[data-node-id="'+n.id+'"]'),t=el.querySelector('.node-name');
       const a=t.getBoundingClientRect(),b=el.querySelector('.node-card').getBoundingClientRect();
       return t.textContent===n.label&&a.left>b.left&&a.right<b.right&&a.bottom<b.bottom;
    })"""))
    screenshot('expanded-pods')
    click('[data-collapse-cluster]')
    check('Single collapse leaves clustering enabled', js("""!visiblePods()&&!!document.querySelector('.cluster-card')&&
        document.querySelector('#cluster-toggle').ariaPressed==='true'"""))
    click('#theme')
    contrast('dark + exportSafe', 2)
    screenshot('dark-cloud-quiet')
    click('#compare')
    contrast('compare + exportSafe', 3)
    click('#isa101-toggle')
    contrast('compare ISA-101 + exportSafe', 3)
    click('#compare')
    click('#edit')
    click('.cluster-card')
    drag = js("""(()=>{const r=document.querySelector('.cluster-card').getBoundingClientRect();
       return [Math.round(r.x+35),Math.round(r.y+35)]})()""")
    command('mouse', 'move', str(drag[0]), str(drag[1]))
    command('mouse', 'down', 'left')
    command('mouse', 'move', str(drag[0]+64), str(drag[1]+22))
    command('mouse', 'up', 'left')
    click('#editor-check')
    check('Synthetic card rejects selection and drag', js("""!sampleBook.editor.selection&&
        original===JSON.stringify(pods())&&coords===JSON.stringify(positions())&&!faults.length"""))
    command('select', '#editor-selection', 'node|leaf-1')
    click('#node-pin')
    js("window.pinned=()=>!!model().nodes.find(n=>n.id==='leaf-1').pinned;window.snapshot=JSON.stringify(sampleBook.state.scene)")
    check('Pin operation', js("pinned()&&coords===JSON.stringify(positions())"))
    click('#editor-smart-route')
    check('Smart reroute preserves every coordinate', js("""pinned()&&coords===JSON.stringify(positions())&&
        sampleBook.state.scene.routing_mode==='smart'&&!sampleBook.editor.findings.length"""), js('sampleBook.editor.findings'))
    js("window.after=JSON.stringify(sampleBook.state.scene)")
    click('#editor-undo')
    check('Undo reroute exactly', js("snapshot===JSON.stringify(sampleBook.state.scene)"))
    click('#editor-undo')
    check('Undo pin', js("!pinned()&&coords===JSON.stringify(positions())"))
    click('#editor-redo')
    click('#editor-redo')
    check('Redo both operations exactly', js("after===JSON.stringify(sampleBook.state.scene)&&original===JSON.stringify(pods())"))
    for selector, name in [('#export-svg','static.svg'),('#export-png','static.png'),('#export-json','model.json')]:
        exports[name] = b.export_blob(selector, FILES/name)
    ET.parse(FILES/'static.svg')
    click('#edit')
    click('.cluster-card')
    click('#edit')
    command('select', '#editor-selection', 'node|pod-09')
    check('Expanded member selectable', js("sampleBook.editor.selection.id==='pod-09'"))
    exports['editable.html'] = b.export_blob('#save-html', FILES/'editable.html')
    check('No browser errors during editing', not js('faults'), js('faults'))
    open_page(FILES/'editable.html')
    restored = js("""(()=>{
      const s=sampleBook.state,m=TopologyScene.resolve(s.scene,s.view);
      return {scene:JSON.stringify(s.scene),ok:s.theme==='dark'&&s.scene.isa101_mode&&s.scene.routing_mode==='smart'&&
        s.expandedClusters.size===1&&m.nodes.filter(n=>n.id.startsWith('pod-')).length===12&&
        document.querySelectorAll('[data-node-id^=pod-]').length===12&&!sampleBook.editor.enabled};
    })()""")
    check('Offline HTML round trip with all data and expanded state',
          restored['ok'] and json.loads(restored['scene']) == json.loads((FILES/'model.json').read_text(encoding='utf-8')))
    click('[data-collapse-cluster]')
    check('Reopened workbook collapses again', js("!!document.querySelector('.cluster-card')"))
    command('open', (FILES/'static.svg').as_uri())
    check('Standalone SVG reopens with no editor artifacts', js("""!document.documentElement.textContent.includes('编辑待修')&&!!document.querySelector('svg[data-routing-mode=smart] .cluster-card')&&
        !document.querySelector('.editor-overlay,.connection-hit,.edit-route-halo,script,animateMotion,foreignObject,#managed-hint,parsererror')"""))
    command('open', (FILES/'static.png').as_uri())
    check('Standalone PNG decodes with image detail', js("""(async()=>{
      const i=document.images[0];await i.decode();const c=document.createElement('canvas'),x=c.getContext('2d');
      x.drawImage(i,0,0,300,150);return i.naturalWidth===1600&&i.naturalHeight===1000&&
        new Set(new Uint32Array(x.getImageData(0,0,300,150).data.buffer)).size>100;
    })()"""))
    open_page(b.ROOT/'outputs/Topology_V3_Phase31/index.html')
    baseline = measurements['curated31'] = js('sampleBook.editor.check()')
    check('Curated baseline has four crossings', len(baseline)==4 and all('交叉' in i for i in baseline), baseline)
    route('smart')
    angles = measurements['orthogonal'] = js(ANGLES)
    check('Smart path tangents remain axial', angles['max'] < .01 and angles['paths']==12, angles)
    hops = measurements['hops'] = js("""[...document.querySelectorAll('.crossing-hop[data-host]')].map(el=>{
       const t=el.transform.baseVal.getItem(0).matrix;
       return [el.dataset.host,t.e,t.f,el.lastElementChild.getAttribute('d'),el.lastElementChild.getTotalLength()]
    })""")
    issues = js('sampleBook.editor.check()')
    check('Four distinct bridges and no remaining collisions', len(hops)==4 and len({tuple(h[1:3]) for h in hops})==4
          and all('A 8 8' in h[3] and 25<h[4]<26 for h in hops) and not issues, [hops,issues])
    screenshot('phase31-smart-hops')
    check('Smart stress run without browser errors', not js('faults'))
    (FILES/'phase32-browser-checks.json').write_text(json.dumps(dict(passed=True, checks=checks, measurements=measurements,
        exports=exports), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(json.dumps(dict(passed=True, checks=len(checks), exports=len(exports))))


if __name__ == '__main__':
    try:
        main()
    finally:
        command('close')
