"""Offline U11–U15 verification. Build the five workbooks first. Uses the V2 Chromium driver."""
import json
import struct
import subprocess
import xml.etree.ElementTree as ET

import verify_topology_v2_browser as b

b.SESSION = 'topology-phase34-workbench'
OUT = b.ROOT / 'outputs/Topology_V3_Phase34'
FILES = OUT / 'verification'
SKILL = b.ROOT if (b.ROOT / 'SKILL.md').exists() else b.ROOT / 'render-network-topology'
FILES.mkdir(parents=True, exist_ok=True)
checks, measures, exports = [], {}, {}
cmd, js = b.command, b.js
MODES = ['topology', 'hop-path', 'rack', 'sankey', 'chord', 'exploded-25d']


def launch():
    subprocess.run([str(b.BROWSER), '--session', b.SESSION, 'open', (OUT/'index.html').as_uri()],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=45, check=True)


def check(name, ok, detail=None):
    b.require(ok, f'{name}: {detail}')
    checks.append(name)
    print('Passed: ' + name, flush=True)


def open_book(path=OUT / 'index.html', reload=False):
    if reload:
        cmd('reload')
    else:
        cmd('open', path.as_uri())
    js("""(async()=>{
      await document.fonts.ready;
      window.faults=[];
      addEventListener('error',e=>faults.push(e.message));
      addEventListener('unhandledrejection',e=>faults.push(String(e.reason)));
      window.q=s=>document.querySelector(s); window.all=s=>[...document.querySelectorAll(s)];
      window.book=sampleBook; window.wb=book.workbench.state; window.model=()=>book.state.scene;
      window.svg=()=>q('#drawing .topology-v2');
      window.click=s=>q(s).click();
      window.choose=(s,v)=>{const n=q(s);n.value=v;if(n.value!==v)throw Error('Missing '+v);n.dispatchEvent(new Event('change',{bubbles:true}))};
      window.tab=t=>click('[data-wb-tab='+t+']');
      window.proj=m=>choose('#projection-mode',m);
      window.opacity=n=>+getComputedStyle(n).opacity;
      window.wait=ms=>new Promise(r=>setTimeout(r,ms));
      window.view=()=>({projection:model().projection_mode,theme:book.state.theme,...book.workbench.viewState()});
      window.intact=()=>{const m=model(),ids=new Set(m.nodes.map(n=>n.id)),edges=new Set(m.edges.map(e=>e.id));
        return m.edges.every(e=>ids.has(e.source)&&ids.has(e.target))&&m.sequences.every(s=>s.steps.every(t=>edges.has(t.edge)))};
    })()""")


def clean(name):
    info = js("""({faults,urls:performance.getEntriesByType('resource').filter(e=>/^https?:/.test(e.name)).map(e=>e.name)})""")
    check(name + ' offline, no exceptions', info == {'faults': [], 'urls': []}, info)


def shot(name):
    js("document.activeElement?.blur();scrollTo(0,0)")
    cmd('mouse', 'move', '3', '3')
    js('wait(240)')
    dest = FILES / (name + '.png')
    cmd('screenshot', str(dest), '--full')
    w, h = struct.unpack('>II', dest.read_bytes()[16:24])
    measures[name] = [w, h]
    check('HD ' + name, w >= 2304 and h >= 1500)


def paths():
    open_book()
    result = js('book.editor.check()')
    check('2D default layout, zero findings', result == [] and js("!svg().dataset.projectionMode"), result)
    check('Clean default hash', js("!/[&#](slice|anchor|target|seq|step|scope|zoom|minimap|drawer)=/.test(location.hash)"))
    cmd('click', '#workbench-toggle')
    cmd('click', '[data-node-id=edge-cdn] .node-disc')
    check('Canvas selects analysis anchor', js("q('#wb-anchor').value==='edge-cdn'"))
    cmd('select', '#wb-target', 'db-primary')
    cmd('click', '[data-slice-mode=path]')
    shot('u11-slice-path')
    for mode in MODES:
        # Expected ID sets are deliberately independent of the analysis engine.
        result = js("""(async()=>{
          proj('%s'); choose('#wb-anchor','edge-cdn');choose('#wb-target','db-primary');click('[data-slice-mode=path]');
          await wait(180);
          const nodes=['edge-cdn','waf-a','mesh-gw','app-order','db-primary'];
          const edges=['e-cdn-waf','e-waf-mesh','e-mesh-app','e-app-db'];
          const root=svg(), allNodes=all('#drawing [data-node-id]'), allEdges=all('#drawing .connection');
          const matches=(items,key,expected)=>items.every(n=>opacity(n)===(expected.includes(n.dataset[key])?1:.15)
            &&n.classList.contains('wb-in-slice')===expected.includes(n.dataset[key]));
          const ids=(items,key)=>items.map(n=>n.dataset[key]).sort().join();
          const path=(root.dataset.projectionMode||'topology')==='%s'&&root.classList.contains('wb-slice-active')
            &&ids(allNodes,'nodeId')===model().nodes.map(n=>n.id).sort().join()
            &&ids(allEdges,'edgeId')===model().edges.map(e=>e.id).sort().join()
            &&matches(allNodes,'nodeId',nodes)&&matches(allEdges,'edgeId',edges)
            &&matches(all('#drawing [data-for-node]'),'forNode',nodes)
            &&matches(all('#drawing [data-edge-label]'),'edgeLabel',edges)
            &&q('.wb-anchor').dataset.nodeId==='edge-cdn'&&opacity(q('.wb-anchor'))===1;
          const measured=q('#wb-slice-readout').textContent.includes('19.6ms');
          choose('#wb-anchor','db-primary');choose('#wb-target','db-standby');
          const text=q('#wb-slice-readout').textContent,unknown=text.includes('未测')&&!/[0-9]ms/.test(text)&&!!q('[data-edge-id=e-dr-sync].wb-in-slice');
          const cycles=[];
          for(const mode of ['upstream','downstream']){
            click('[data-slice-mode='+mode+']');
            const e=q('[data-edge-id=e-cycle-hc]');
            cycles.push(e.classList.contains('wb-slice-cycle')&&getComputedStyle(e.querySelector('.connection-main')).strokeDasharray!=='none'
              &&opacity(q('.wb-anchor'))===1&&!!q('[data-node-id='+(mode==='upstream'?'edge-cdn':'db-standby')+'].wb-in-slice'));
          }
          return {path,measured,unknown,upstream:cycles[0],downstream:cycles[1],nodes:allNodes.length,edges:allEdges.length};
        })()""" % (mode, mode))
        measures[mode] = result
        for prop in ['path', 'measured', 'unknown', 'upstream', 'downstream']:
            check(mode + ' ' + prop, result[prop], result)
    cmd('click', '.exploded-callout:not(.is-focus)')
    check('Layer focus preserves slice', js("!!book.state.focusLayer&&opacity(q('.wb-anchor'))===1"))
    js("proj('chord')")
    cmd('hover', '[data-chord-node=mesh-gw] text')
    check('Chord hover preserves anchor', js("svg().classList.contains('chord-active')&&opacity(q('.wb-anchor'))===1"))
    js("proj('topology');click('[data-slice-mode=none]')")
    clean('Slices')


def flows():
    js("tab('flows');click('#wb-seq-next');click('#wb-seq-next');click('#wb-seq-prev')")
    check('Step forward and backward', js("wb.stepIndex===0&&!!q('[data-edge-id=e-cdn-waf].wb-seq-current')"))
    cmd('click', '#wb-seq-play')
    check('Timer live and visible', js("!!wb.seqTimer&&q('#wb-seq-play').textContent==='暂停'"))
    check('Auto step and hash', js("(async()=>{await wait(1280);return wb.stepIndex>0&&location.hash.includes('step=')})()"))
    cmd('click', '#wb-seq-play')
    check('Pause clears timer', js('wb.seqTimer===null'))
    js("click('#wb-seq-reset');choose('#wb-seq-select','seq-ztna-req-resp');for(let i=0;i<4;i++)click('#wb-seq-next')")
    check('Reverse response, single edge, no forward marker', js("""(()=>{
      const e=q('.wb-seq-reverse .connection-main');
      return !!e && getComputedStyle(e).markerEnd==='none'&&!!q('.wb-seq-reverse .wb-step-symbol')
        &&q('#wb-seq-readout').textContent.includes('app-order → mesh-gw')&&all('.connection[data-edge-id=e-mesh-app]').length===1;
    })()"""))
    js("click('#wb-seq-play')")
    check('End of sequence stops playback', js("(async()=>{await wait(1320);return !wb.seqTimer&&wb.stepIndex===5})()"))
    js("choose('#wb-seq-select','seq-link-failover');click('#wb-seq-next');click('#wb-seq-next')")
    check('Cut persists during failover', js("""!!q('[data-edge-id=e-app-db].wb-seq-cut .wb-step-symbol')&&
       getComputedStyle(q('.wb-seq-cut .connection-main')).stroke==='rgb(220, 38, 38)'&&!!q('.wb-seq-current[data-edge-id=e-mesh-dr]')"""))
    js("click('#wb-seq-play');click('#wb-close')")
    check('Closing drawer stops timer', js("!wb.seqTimer"))
    js("click('#workbench-toggle');click('#wb-seq-play');book.selectScene(model().id)")
    check('Scene change clears timer and playback', js("!wb.seqTimer&&!wb.sequenceId&&!q('.wb-seq-active')"))
    js("click('#wb-seq-play');dispatchEvent(new Event('pagehide'))")
    check('Pagehide stops timer', js("!wb.seqTimer"))
    js("click('#wb-seq-reset');click('#wb-diff-baseline')")
    check('Initial baseline has no differences', js('wb.diffResult.summary.total===0'))
    baseline = js('model()')
    baseline['nodes'][0]['x'] += 10
    file = FILES / 'comparison.json'

    def upload():
        file.write_text(json.dumps(baseline, ensure_ascii=False), encoding='utf-8')
        cmd('upload', '#wb-diff-file', str(file))
        js('wait(150)')

    upload()
    check('Uploaded coordinate change ignored', js('wb.diffResult.summary.total===0&&wb.diffModel.nodes[0].x!==model().nodes[0].x'))
    cmd('click', '#wb-diff-ignore-layout')
    check('Layout change visible on request', js("wb.diffResult.summary.modified===1&&!!q('[data-diff-id=edge-cdn]')"))
    cmd('click', '#wb-diff-ignore-layout')
    baseline['nodes'][1]['status'] = 'normal'
    baseline['edges'][0]['bandwidth_gbps'] = 400
    next(e for e in baseline['edges'] if e['id']=='e-dr-sync')['latency_ms'] = 0
    baseline['nodes'] = [n for n in baseline['nodes'] if n['id']!='obs-hub']
    baseline['edges'] = [e for e in baseline['edges'] if e['id']!='e-app-obs']
    baseline['nodes'].append(dict(id='old-cache', label='旧缓存', type='server', x=1100, y=650))
    baseline['edges'].append(dict(id='old-link', source='old-cache', target='mesh-gw', geometry='line'))
    upload()
    check('Diff node and edge insert, remove, modify counts', js("""wb.diffResult.summary.total===7&&
        all('[data-state=removed]').length===2&&all('[data-state=added]').length===2&&all('[data-state=modified]').length===3"""))
    check('Removed identities retained, explicit zero distinct', js("""q('[data-diff-id=old-cache]').textContent.includes('旧缓存')
        &&q('[data-diff-id=old-link]').textContent.includes('删除')&&q('[data-diff-id=e-dr-sync]').textContent.includes('0 → 未测')
        &&q('[data-diff-id=e-cdn-waf]').textContent.includes('400 → 200')&&q('[data-diff-id=waf-a]').textContent.includes('normal → warning')"""))
    for key, val in [('node', 'waf-a'), ('edge', 'e-cdn-waf')]:
        cmd('click', '[data-diff-id='+val+']')
        check('Diff focus '+key, js("document.activeElement.matches('.wb-diff-focus[data-"+key+"-id="+val+"]')"))
    js("choose('#wb-seq-select','seq-ztna-req-resp');for(let i=0;i<4;i++)click('#wb-seq-next');q('.wb-list').scrollTop=0")
    shot('u12-flows-diff')
    js("click('#wb-diff-clear');click('#wb-seq-reset')")
    check('Reset removes all flow symbols and diff states', js("!q('.wb-step-symbol,.wb-diff-active,.wb-seq-active')&&!wb.seqTimer"))
    clean('Flows and diff')


def edit():
    for mode in MODES:
        result = js("""(()=>{
          proj('%s');tab('inspector');
          const snap=()=>JSON.stringify(model()),states=[snap()],errors=[];
          const save=()=>{if(!intact())errors.push('binding');states.push(snap())};
          const input=(k,v)=>q('[data-prop='+k+']').value=v;
          choose('#wb-inspect-kind','node');choose('#wb-inspect-id','mesh-gw');
          input('label','网格入口 '+ '%s');input('status','warning');input('rack_id','test-A');input('u_start',6);input('u_height',2);
          click('#wb-save-props');save();
          const n=model().nodes.find(n=>n.id==='mesh-gw');
          if(n.status!=='warning'||n.u_start!==6||n.u_height!==2||n.rack_id!=='test-A'||!n.label.startsWith('网格入口'))errors.push('node');
          choose('#wb-inspect-kind','edge');choose('#wb-inspect-id','e-cdn-waf');
          input('utilization_pct',100.1);click('#wb-save-props');
          if(snap()!==states.at(-1))errors.push('range');
          input('utilization_pct',73.5);input('latency_ms',0);input('bandwidth_gbps',300);input('port_a','bad<port>');
          click('#wb-save-props');if(snap()!==states.at(-1))errors.push('port');
          input('port_a','et-0/2');input('port_b','xe-1/1');click('#wb-save-props');save();
          const e=model().edges.find(e=>e.id==='e-cdn-waf');
          if(e.latency_ms!==0||e.utilization_pct!==73.5||e.port_b!=='xe-1/1'||e.bandwidth_gbps!==300||'status' in e)errors.push('edge');
          q('#wb-new-node-id').value='extra';q('#wb-new-node-label').value='缓存节点';click('#wb-add-node');save();
          choose('#wb-bind-src','extra');choose('#wb-bind-tgt','extra');click('#wb-add-edge');
          if(snap()!==states.at(-1))errors.push('self link');
          choose('#wb-bind-tgt','mesh-gw');click('#wb-add-edge');save();
          if(!model().edges.some(e=>e.source==='extra'&&e.target==='mesh-gw'))errors.push('bind');
          choose('#wb-inspect-kind','node');choose('#wb-inspect-id','mesh-gw');click('#wb-delete-item');save();
          if(model().nodes.some(n=>n.id==='mesh-gw')||model().edges.some(e=>e.source==='extra')
              ||model().sequences.some(s=>s.steps.some(t=>t.edge==='e-mesh-app')))errors.push('cascade');
          for(let i=4;i>=0;i--){click('#wb-undo');if(snap()!==states[i]||!intact())errors.push('undo '+i)}
          for(let i=1;i<=5;i++){click('#wb-redo');if(snap()!==states[i]||!intact())errors.push('redo '+i)}
          for(let i=0;i<5;i++)click('#wb-undo');
          if(snap()!==states[0])errors.push('restore');
          return errors;
        })()""" % (mode, mode))
        check(mode+' inspector, atomic rejection, bindings and full history', result == [], result)
    js("proj('topology');tab('inspector');choose('#wb-inspect-kind','edge');choose('#wb-inspect-id','e-app-db')")
    cmd('fill', '[data-prop=port_a]', 'et-0/1')
    cmd('click', '#wb-save-props')
    check('Save preserves fractional latency', js("model().edges.find(e=>e.id==='e-app-db').latency_ms===14.5"))
    js("q('#wb-body').scrollTop=0")
    shot('u14-inspector-edit')
    js("tab('flows');click('#wb-diff-baseline')")
    check('Initial baseline detects edited port alone', js("wb.diffResult.summary.modified===1&&wb.diffResult.entries[0].changes.length===1&&!!q('[data-diff-id=e-app-db]')"))
    js("tab('inspector');click('#wb-undo');tab('flows')")
    check('Diff recomputes after undo', js('wb.diffResult.summary.total===0'))
    js("click('#wb-diff-clear');tab('analysis')")
    clean('Inspector')


AUDIT = """(async()=>{
  const issues=[];
  const rgb=s=>s.match(/[\\d.]+/g).slice(0,3).map(n=>Number(n));
  const lum=s=>rgb(s).map(n=>n/255).reduce((a,v,i)=>a+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),0);
  const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  const bg=n=>{while(n){let c=getComputedStyle(n).backgroundColor;if(!c.endsWith(', 0)'))return c;n=n.parentElement}return 'rgb(255,255,255)'};
  let min=100,count=0;
  for(const t of ['analysis','flows','snapshot','inspector']){
    tab(t);await wait(40);
    for(const n of all('.workbench-drawer,.wb-body,.wb-section,.wb-row,.wb-field,.wb-list,.wb-tabs,.wb-header,.toolbar,.c4-bar,.book-header')){
      if(n.clientWidth&&n.scrollWidth>n.clientWidth+1)issues.push([t,n.className,n.scrollWidth,n.clientWidth]);
    }
    for(const n of all('.workbench-drawer :is(button,select,input,h3,label,strong,small,.wb-readout,.wb-badge),.c4-bar button,#minimap-toggle,#workbench-toggle,.wb-minimap-head,.wb-minimap button,#zoom-out')){
      if(!n.offsetWidth||n.disabled||n.type==='checkbox')continue;
      const color=getComputedStyle(n).color,back=bg(n),cr=ratio(color,back);
      min=Math.min(min,cr);count++;
      const box=n.getBoundingClientRect();
      if(cr<4.5||box.left<-.5||box.right>innerWidth+.5)issues.push([t,n.id||n.textContent.slice(0,16),cr,box.left,box.right]);
    }
    if(document.documentElement.scrollWidth>innerWidth)issues.push(['page',document.documentElement.scrollWidth,innerWidth]);
  }
  tab('analysis');
  return {count,min,issues};
})()"""


def layout():
    js("click('#zoom-fit');click('#minimap-toggle');click('[data-c4-child=site-a]');click('[data-c4-child=zone-core]')")
    check('Nested C4 breadcrumb and scope', js("""all('.c4-crumb').map(b=>b.textContent).join(' › ')==='Global 全局 › Site-A 主生产中心 › 微服务核心子域'
        &&all('.node.wb-in-scope').map(n=>n.dataset.nodeId).sort().join()==='app-order,mesh-gw'"""))
    for theme in ('light','dark'):
        if theme=='dark':
            cmd('click', '#theme')
        for level, action in [('standard', ''), ('coarse', "click('#zoom-out');"*3), ('detail', "click('#zoom-fit');"+"click('#zoom-in');"*3)]:
            result = js("""(async()=>{%s await wait(210);
              const faults=['db-primary','waf-a'].map(id=>{
                const n=q('[data-node-id='+id+'][data-force-label=true]'), text=n.querySelector('.node-name');
                const lum=c=>c.match(/[\\d.]+/g).slice(0,3).map(n=>n/255).reduce((a,v,i)=>a+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),0);
                const a=lum(getComputedStyle(text).fill),b=lum(getComputedStyle(n.querySelector('.node-disc')).fill);
                let alpha=1;for(let t=text;t&&t!==svg();t=t.parentNode)alpha*=opacity(t);
                return {alpha,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),visible:getComputedStyle(text).visibility==='visible'};
              });
              const d=q('#drawing').getBoundingClientRect(),s=svg().getBoundingClientRect();
              return {lod:svg().dataset.lod,z:book.state.zoom,hidden:opacity(q('.node-meta'))===0,center:Math.abs(d.left+d.right-s.left-s.right)<3,faults};
            })()""" % action)
            measures[theme+level]=result
            check(theme+' '+level+' forced label contrast and opacity', result['lod']==level and all(
                r['visible'] and r['alpha']==1 and r['ratio']>=4.5 for r in result['faults']), result)
            if level=='coarse':
                check(theme+' centered coarse view', result['hidden'] and result['center'] and result['z']<.55, result)
                if theme=='light':
                    shot('u13-lod-c4-minimap')
        js("click('#zoom-fit')")
        for width in (2304,390):
            cmd('set','viewport',str(width),'1600')
            res=js(AUDIT)
            measures[theme+str(width)]=res
            check(theme+' drawer contrast and containment '+str(width),res['count']>35 and not res['issues'],res)
            if width==390:
                js("tab('inspector')")
                cmd('screenshot',str(FILES/('mobile-'+theme+'.png')),'--full')
                js("tab('analysis')")
        cmd('set','viewport','2304','1600')
    js("click('#theme');click('.c4-crumb')")
    check('Global reset', js("!wb.scopeId&&!q('.wb-scope-active')&&all('.c4-crumb').length===1"))
    clean('Responsive')


def drag_map():
    # An explicit test fixture stretches the rack view without adding rack facts to the sample.
    js("""book.editor.applyOp({kind:'update-props',targetKind:'node',id:'waf-a',patch:{rack_id:'test',u_start:60,u_height:1}});
        proj('rack');for(let i=0;i<6;i++)click('#zoom-in');q('#drawing').scrollTo(0,0);scrollTo(0,0)""")
    cmd('set','viewport','1500','1150')
    js("q('#wb-minimap').scrollIntoView({block:'center'});wait(220)")
    check('Dynamic rack viewBox', js("""svg().viewBox.baseVal.height>1000&&
        q('#wb-minimap svg').getAttribute('viewBox')===svg().getAttribute('viewBox')"""))
    coords=js("""(()=>{const v=q('.wb-minimap-viewport').getBoundingClientRect();window.originalVP=q('.wb-minimap-viewport');
       return [Math.round(v.left+v.width/2), Math.round(v.top+v.height/2)]})()""")
    x,y=coords
    cmd('mouse','move',str(x),str(y))
    cmd('mouse','down','left')
    positions=[]
    for delta in (6,12,18):
        cmd('mouse','move',str(x+delta),str(y+delta))
        positions.append(js("[q('#drawing').scrollLeft,q('#drawing').scrollTop]"))
    cmd('mouse','up','left')
    measures['drag']=positions
    check('Pointer capture with continuous X/Y pan and stable DOM',
          all(a[0]<b[0] and a[1]<b[1] for a,b in zip([[0,0]]+positions,positions))
          and js("originalVP===q('.wb-minimap-viewport')"),positions)
    x,y=js("""(()=>{const r=q('#wb-minimap svg').getBoundingClientRect();return [Math.round(r.left+r.width/2),Math.round(r.top+r.height*.8)]})()""")
    cmd('mouse','move',str(x),str(y))
    cmd('mouse','down','left')
    cmd('mouse','up','left')
    check('Click recenters rack viewport', js("""(()=>{const d=q('#drawing');return Math.abs(d.scrollLeft-(d.scrollWidth-d.clientWidth)/2)<25&&d.scrollTop>d.scrollHeight*.55})()"""))
    js("click('#zoom-fit');book.editor.undo();book.editor.undo();scrollTo(0,0)")
    cmd('set','viewport','2304','1600')
    check('Fixture removed through editor history', js("!model().projection_mode&&!model().nodes.some(n=>n.rack_id)"))
    clean('MiniMap')


def snapshot():
    js("""tab('analysis');choose('#wb-anchor','edge-cdn');choose('#wb-target','db-primary');click('[data-slice-mode=path]');
      click('[data-c4-child=site-a]');click('[data-c4-child=zone-core]');proj('hop-path');
      tab('flows');choose('#wb-seq-select','seq-ztna-req-resp');for(let i=0;i<4;i++)click('#wb-seq-next');
      click('#zoom-out');click('#theme');tab('snapshot')""")
    expected=dict(projection='hop-path',theme='dark',sliceMode='path',sliceAnchor='edge-cdn',sliceTarget='db-primary',
                  sequenceId='seq-ztna-req-resp',stepIndex=4,scopeId='zone-core',zoom=.75,minimap=True,drawer=True)
    fields=js("Object.fromEntries(new URLSearchParams(location.hash.slice(1)))")
    measures['snapshot']=fields
    check('All troubleshooting fields serialized',js('view()')==expected and
          all(k in fields for k in 'projection slice anchor target seq step scope zoom minimap drawer'.split()),fields)
    cmd('click','#wb-validate-schema')
    check('Schema validation and URL display',js("q('#wb-schema-status').textContent.includes('校验通过')&&q('#wb-snapshot-url').textContent===location.href"))
    shot('u15-dark-workbench')
    clean('Snapshot before reload')
    open_book(reload=True)

    def verify_view(name):
        state=js("view()")
        check(name+' exact state',state==expected and fields==js("Object.fromEntries(new URLSearchParams(location.hash.slice(1)))"),state)
        check(name+' live overlays',js("""!!q('.wb-seq-reverse .wb-step-symbol')&&opacity(q('.wb-anchor'))===1&&
            !!q('.wb-slice-active.wb-scope-active')&&all('#wb-minimap').length===1&&!q('#workbench-drawer').hidden&&
            q('.c4-crumb.is-current').dataset.c4Scope==='zone-core'"""))
        clean(name)

    verify_view('Hash reload')
    js("tab('snapshot')")
    b.instrument()
    original=js("model()")
    for button,file in [('wb-download-schema','topology-v3.schema.json'),('export-svg','static.svg'),('export-png','static.png'),
                        ('export-json','model.json'),('save-html','editable.html')]:
        exports[file]=b.export_blob('#'+button,FILES/file)
    schema=json.loads((FILES/'topology-v3.schema.json').read_text(encoding='utf-8'))
    check('Schema download equals local contract',schema==json.loads((SKILL/'assets/topology-v3.schema.json').read_text(encoding='utf-8'))
          and exports['topology-v3.schema.json']['name']=='topology-v3.schema.json')
    check('JSON equals current canonical model',json.loads((FILES/'model.json').read_text(encoding='utf-8'))==original)
    svg=ET.parse(FILES/'static.svg').getroot()
    dims=tuple(map(int,svg.attrib['viewBox'].split()[2:]))
    check('Clean static SVG and no workbench DOM',js("""!/(wb-|data-lod|workbench-drawer|<animate|<script)/.test(book.staticSvg())""")
          and 'wb-' not in (FILES/'static.svg').read_text(encoding='utf-8'))
    check('Static PNG has full viewBox resolution',struct.unpack('>II',(FILES/'static.png').read_bytes()[16:24])==dims,dims)
    check('HTML stores view state only, no live map, controls, glyph or canvas content',js("""(async()=>{
      const html=await __v2Capture.at(-1).blob.text(),doc=new DOMParser().parseFromString(html,'text/html');
      return !doc.querySelector('#wb-minimap,.wb-step-symbol,#wb-body *,#drawing *,#c4-breadcrumbs *,.has-drawer')&&
        doc.querySelector('#workbench-drawer').hidden&&!/elkjs/i.test(html)&&JSON.parse(doc.querySelector('#design-data').textContent).viewState.minimap;
    })()"""))
    clean('All five exports')
    open_book(FILES/'editable.html')
    verify_view('Saved offline HTML')
    js("proj('topology')")
    cmd('upload','#import-json',str(FILES/'model.json'))
    js('wait(180)')
    check('JSON import restores projection and facts',js('model()')==original and js("!wb.sequenceId&&!wb.scopeId&&wb.sliceMode==='none'"))
    clean('JSON round trip')
    cmd('open',(FILES/'static.svg').as_uri())
    check('SVG reopens',js("document.documentElement.localName==='svg'&&document.querySelectorAll('[data-node-id]').length===8"))
    cmd('open',(FILES/'static.png').as_uri())
    check('PNG reopens',js("[document.images[0].naturalWidth,document.images[0].naturalHeight]")==list(dims))


def extra():
    open_book(b.ROOT/'outputs/Topology_V3_Phase32/index.html')
    check('Flat model omits breadcrumb bar',js("q('#c4-breadcrumbs').hidden&&!model().groups.some(g=>g.parent)"))
    result=js("""(()=>{
      const id=q('.cluster-card').dataset.memberIds.split(',')[0];click('#workbench-toggle');choose('#wb-anchor',id);
      click('[data-slice-mode=downstream]');
      const locked=()=>!!q('.wb-anchor')&&q('.wb-anchor').dataset.nodeId===id&&opacity(q('.wb-anchor'))===1;
      const ok=locked(),card=q('.cluster-card');
      if (card) card.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      return {ok,expanded:!!card&&book.state.expandedClusters.size>0,retained:locked()};
    })()""")
    check('Cluster member anchor survives expansion',all(result.values()),result)
    clean('Clustering')
    open_book()
    js("""click('#workbench-toggle');choose('#wb-anchor','edge-cdn');click('[data-slice-mode=downstream]');
       click('[data-plane-toggle=data]')""")
    check('Anchor survives hidden plane',js("book.state.hiddenPlanes.has('data')&&opacity(q('.wb-anchor'))===1"))
    js("click('[data-plane-toggle=data]');tab('flows');click('#wb-seq-play')")
    cmd('set','media','reduced-motion')
    js('wait(180)')
    check('Reduced motion stops timer and prevents autoplay',js("matchMedia('(prefers-reduced-motion:reduce)').matches&&!wb.seqTimer&&q('#wb-seq-play').disabled"))
    js("choose('#wb-seq-select','seq-ztna-req-resp');for(let i=0;i<4;i++)click('#wb-seq-next')")
    check('Reduced motion keeps static reverse arrow',js("!!q('.wb-seq-reverse .wb-step-symbol')&&getComputedStyle(q('.wb-seq-reverse .connection-main')).animationName==='none'"))
    clean('Reduced motion')


def main():
    cmd('set','viewport','2304','1600')
    cmd('set','offline','on')
    measures['browser']=js('navigator.userAgent')
    paths()
    flows()
    edit()
    layout()
    drag_map()
    snapshot()
    extra()
    (FILES/'phase34-browser-checks.json').write_text(json.dumps(dict(passed=True,checks=checks,measurements=measures,
        exports=exports),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(dict(passed=True,checks=len(checks),exports=len(exports))))


if __name__=='__main__':
    launch()
    try:
        main()
    finally:
        cmd('close')
