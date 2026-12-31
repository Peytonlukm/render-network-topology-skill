(function(root){
  'use strict';
  const S=root.TopologyScene,M=root.TopologyEdit,P=root.TopologySnap,NS='http://www.w3.org/2000/svg';
  function create(api){
    const q=s=>document.querySelector(s),drawing=api.drawing,histories=new Map();
    let lastCheck=null,enabled=false,selection=null,gesture=null,snapFeedback=null,heldAlt=false,heldShift=false,context='',lastError='',checkedFindings=[];
    function current(){
      const m=S.resolve(api.scene(),api.view()), root=svg();
      if(!root)return m;
      // Keep the editable source intact. Only rendered objects can be targets,
      // snap guides or contributors to a visible-view collision report.
      for(const [key,attr,field] of [['nodes','node','nodeId'],['groups','region','regionId'],['edges','edge','edgeId'],['junctions','junction','junctionId']]){
        const ids=new Set([...root.querySelectorAll('[data-'+attr+'-id]')].map(el=>el.dataset[field]));
        m[key]=m[key].filter(item=>ids.has(item.id));
      }
      return m;
    }
    const svg=()=>drawing.querySelector('svg.topology-v2');
    const history=()=>{const id=api.scene().id;if(!histories.has(id))histories.set(id,{undo:[],redo:[]});return histories.get(id);};
    function replace(scene){lastCheck=null;api.replace(scene);api.render();}
    function commit(before,view){
      if(JSON.stringify(api.scene())===JSON.stringify(before))return;
      const h=history();h.undo.push({scene:before,view});if(h.undo.length>80)h.undo.shift();h.redo=[];
      check();refresh();
    }
    function change(op){try{const before=M.clone(api.scene()),next=M.apply(before,api.view(),op);replace(next);commit(before,api.view());return true;}catch(error){api.notify(error.message);}}
    function undo(redo=false){
      cancelGesture();const h=history(),from=redo?h.redo:h.undo,to=redo?h.undo:h.redo;if(!from.length)return;
      const entry=from.pop();to.push({scene:M.clone(api.scene()),view:api.view()});api.setView(entry.view);selection=null;replace(entry.scene);api.notify(redo?'已重做。':'已撤销。');
    }
    function point(event){const matrix=svg()?.getScreenCTM();return matrix?new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()):null;}
    function bounds(el){
      if(!el)return null;const b=el.getBBox(),matrix=svg().getScreenCTM().inverse().multiply(el.getScreenCTM()),a=new DOMPoint(b.x,b.y).matrixTransform(matrix),z=new DOMPoint(b.x+b.width,b.y+b.height).matrixTransform(matrix);
      return {x:a.x,y:a.y,w:z.x-a.x,h:z.y-a.y};
    }
    function element(name,attrs){const e=document.createElementNS(NS,name);for(const [key,value] of Object.entries(attrs))e.setAttribute(key,String(value));return e;}
    function handle(parent,kind,id,x,y,extra={}){
      const e=element('circle',{cx:x,cy:y,r:7,class:'edit-handle','data-edit-kind':kind,'data-edit-id':id,...extra});parent.append(e);return e;
    }
    function choose(kind,id,index){
      if(svg()?.dataset.projectionMode)return;
      if(kind?.startsWith('node')&&!current().nodes.some(n=>n.id===id)||kind?.startsWith('edge')&&!current().edges.some(e=>e.id===id)){
        selection=null;refresh();api.notify('聚类摘要只读，请先展开成员。');return;
      }
      if(kind==='edge'){
        const e=current().edges.find(e=>e.id===id);if(e?.base_edge){id=e.base_edge;api.notify('业务高亮跟随基础线路，已选中基础线。');}
      }
      selection={kind,id,index};refresh();
    }
    const isLocked=item=>!!(item?.locked||item?.position_locked);
    const types={node:'设备','node-label':'设备名称',edge:'线路','edge-label':'线路标签',group:'区域',junction:'接点',ring:'环网',annotation:'说明'};
    const semantics={physical:'物理',logical:'逻辑',management:'管理',business:'业务',aggregate:'汇总'};
    const terms=new Map(Object.entries({primary:'主用',standby:'备用',backup:'备用',heartbeat:'心跳',peer:'对等',
      redundant:'冗余',blocked:'阻塞',failure:'中断',conceptual:'示意',uncertain:'待确认',pending:'待确认'}));
    const describe=value=>terms.get(value)||value;
    const name=item=>item?.full_label||item?.label||item?.title||item?.id;
    function edgeName(e,map){
      const endpoint=id=>name(map.get(id))||id;
      return endpoint(e.source)+(e.direction?' → ':' — ')+endpoint(e.target);
    }
    function updateSelection(m){
      const sel=q('#editor-selection'),map=M.objects(m),kind=selection?.kind,id=selection?.id;
      const edges=m.edges.filter(e=>!e.flow||e.flow===q('#flow-filter').value||q('#flow-filter').value==='all');
      const items={node:m.nodes,group:m.groups,ring:m.rings,edge:edges,junction:m.junctions,annotation:m.annotations};
      const edgeOption=e=>[edgeName(e,map),e.label,e.id].filter(Boolean).join('  ·  ');
      sel.replaceChildren(new Option('在图上点击，或从列表选择',''));
      for(const [key,list] of Object.entries(items)){
        if(!list.length)continue;
        const group=document.createElement('optgroup');group.label=types[key];
        list.forEach((n,i)=>{
          const caption=key==='edge'?edgeOption(n):name(n)||'说明 '+(i+1);
          group.append(new Option(caption,key+'|'+(key==='annotation'?i:n.id)));
        });
        sel.append(group);
      }
      const ownerKind=kind?.replace('-label','');
      const item=kind==='annotation'?m.annotations[selection.index]:items[ownerKind]?.find(n=>n.id===id);
      if(selection&&!item)selection=null;
      if(item&&kind!==ownerKind)sel.append(new Option(types[kind]+' · '+(item.label||item.id),kind+'|'+id));
      sel.value=selection?kind+'|'+(kind==='annotation'?selection.index:id):'';
      const node=kind==='node'&&item,edge=kind==='edge'&&item;
      const locked=isLocked(item),ring=edge?.geometry==='ring';
      q('#node-controls').hidden=!node;
      q('#node-palette').disabled=!node||locked;
      q('#node-palette').value=node?.icon_palette||'inherit';
      if(node)syncIconControls('node',node,locked);
      const pinBox=q('#node-pin');if(pinBox){pinBox.disabled=!node;pinBox.checked=!!node?.pinned;}
      const related=q('#related-edges');
      const links=node?edges.filter(e=>!e.base_edge&&(e.source===id||e.target===id)):[];
      related.replaceChildren(new Option('关联线路 ('+links.length+')',''),...links.map(e=>new Option(edgeOption(e),e.id)));
      related.disabled=!links.length;
      q('#route-controls').hidden=!edge;
      q('#route-geometry').disabled=q('#route-reset').disabled=!edge||locked||ring||!!svg().dataset.routingMode;
      if(edge)q('#route-geometry').value=edge.geometry;
      let caption='选择设备或线路',hint='拖动对象调整布局，名称和线路标签可单独移动。';
      if(item){
        caption=ownerKind==='edge'?edgeName(item,map):name(item)||'说明 '+(selection.index+1);
        hint='拖动或用方向键移动 · Shift 精调 1 px · Alt 暂停吸附';
        if(edge){
          const facts=[semantics[edge.semantics]||edge.semantics||'物理',edge.label,
            edge.members?.length?edge.members.length+' 个成员':'',describe(edge.role),
            edge.status!=='normal'?describe(edge.status):'',edge.certainty!=='actual'?describe(edge.certainty):''].filter(Boolean);
          hint=facts.join(' · ')+'　'+(ring?'共用环段，移动环网或环上设备调整路径。':
            edge.geometry==='curve'?'拖动控制点调整弧度。':edge.geometry==='line'?'选用折线或曲线可增加控制点。':'拖动中间控制点调整走线。');
        }
        if(node?.pinned)hint='坐标已固定，取消勾选后可移动。';
        if(edge&&svg().dataset.routingMode)hint='当前为自动走线，切换到手动精排可调整控制点。';
        if(locked)hint='对象已锁定，无法调整。';
      }
      q('#selection-kind').textContent=item?types[kind]:'布局';
      q('#selection-title').textContent=caption;
      q('#selection-title').title=caption;
      q('#selection-id').textContent=item?.id||'';
      q('#selection-id').title=item?.id||'';
      q('#editor-context').textContent=hint;
      q('#editor-context').title=edge&&Array.isArray(edge.members)?hint+'　'+edge.members.join(' / '):hint;
    }
    q('#related-edges').addEventListener('change',event=>{
      if(event.target.value)choose('edge',event.target.value);
    });


    function refresh(){
      const root=svg();if(!root)return;
      drawing.classList.toggle('is-editing',enabled);q('#edit').setAttribute('aria-pressed',String(enabled));q('#edit').textContent=enabled?'完成编辑':'编辑';
      q('#editor-tools').hidden=!enabled;q('#editor-hint').hidden=!enabled;
      const snapStatus=q('#editor-snap-status');snapStatus.textContent=snapFeedback?.label?'吸附 · '+snapFeedback.label:q('#editor-snap').checked?(gesture&&(heldAlt||gesture.last?.altKey)?'吸附已暂停':'靠近吸附 · Alt 暂停'):'自由定位';snapStatus.dataset.active=String(!!snapFeedback?.label);
      q('#editor-undo').disabled=!history().undo.length;q('#editor-redo').disabled=!history().redo.length;
      for(const action of ['undo','redo']){
        const button=q('#wb-'+action);
        if(button)button.disabled=!history()[action].length;
      }
      q('#compare').disabled=enabled;q('#play').disabled=enabled||!drawing.querySelector('animateMotion')||matchMedia('(prefers-reduced-motion:reduce)').matches;
      root.querySelectorAll('.editor-overlay,.connection-hit,.edit-route-halo').forEach(n=>n.remove());root.querySelectorAll('.editor-selected').forEach(n=>n.classList.remove('editor-selected'));
      const projected=!!root.dataset.projectionMode;
      q('#editor-selection').disabled=projected;
      if(!enabled)return;
      if(projected){
        selection=null;updateSelection(current());
        q('#editor-context').textContent='投影坐标只读，切回 2D 拓扑可调整布局。';
        return;
      }
      root.setAttribute('tabindex','0');root.setAttribute('aria-label','可编辑拓扑，选择对象后可用方向键微调');
      const m=current();
      if(!gesture)updateSelection(m);
      root.querySelectorAll('.connection').forEach(g=>{const p=g.querySelector('.connection-main');if(p)g.prepend(element('path',{d:p.getAttribute('d'),class:'connection-hit'}));});
      const overlay=element('g',{class:'editor-overlay','aria-hidden':'true'});root.append(overlay);
      for(const r of m.rings){
        handle(overlay,'ring',r.id,r.cx,r.cy-r.ry-26,{'data-selection-kind':'ring',class:'edit-handle ring-move-handle'});
        const label=element('text',{x:r.cx+15,y:r.cy-r.ry-22,class:'edit-ring-caption'});label.textContent='移动环网';overlay.append(label);
      }
      let selected,edge=null;
      if(selection){
        const escaped=CSS.escape(selection.id||'');
        selected=selection.kind==='node'?root.querySelector('[data-node-id="'+escaped+'"]'):selection.kind==='node-label'?root.querySelector('[data-node-id="'+escaped+'"] .node-label'):selection.kind==='group'?root.querySelector('[data-region-id="'+escaped+'"]'):selection.kind==='edge'?root.querySelector('[data-edge-id="'+escaped+'"]'):selection.kind==='edge-label'?root.querySelector('[data-edge-label="'+escaped+'"]'):selection.kind==='junction'?root.querySelector('[data-junction-id="'+escaped+'"]'):selection.kind==='annotation'?root.querySelector('[data-annotation-index="'+selection.index+'"]'):null;
        selected?.classList.add('editor-selected');
        if(selected&&selection.kind==='node'){
          const n=m.nodes.find(n=>n.id===selection.id);
          if(selected.dataset.nodeShape==='rect'){
            const card=selected.querySelector('.node-card'), b=bounds(card);
            overlay.append(element('rect',{x:b.x-6,y:b.y-6,width:b.w+12,height:b.h+12,rx:Number(card.getAttribute('rx'))+6,class:'edit-focus-ring'}));
          }else overlay.append(element('circle',{cx:n.x,cy:n.y,r:Number(selected.dataset.radius)+8,class:'edit-focus-ring'}));
        }
        if(selected&&selection.kind==='junction'){
          overlay.append(element('circle',{cx:selected.getAttribute('cx'),cy:selected.getAttribute('cy'),r:12,class:'edit-focus-ring'}));
        }
        if(selected&&['node-label','edge-label','annotation'].includes(selection.kind)){
          const box=bounds(selected);
          overlay.append(element('rect',{x:box.x-4,y:box.y-4,width:box.w+8,height:box.h+8,rx:4,class:'edit-selection-bounds'}));
        }
        if(selection.kind==='group'){
          const g=m.groups.find(g=>g.id===selection.id);if(g)overlay.append(element('rect',{x:g.x,y:g.y,width:g.w,height:g.h,rx:4,class:'edit-selection-bounds'}));
        }
        if(selection.kind==='ring'){
          const r=m.rings.find(r=>r.id===selection.id);if(r){overlay.append(element('ellipse',{cx:r.cx,cy:r.cy,rx:r.rx+8,ry:r.ry+8,class:'edit-selection-bounds'}));handle(overlay,'ring-size',r.id,r.cx+r.rx,r.cy+r.ry);}
        }
        if(selection.kind==='edge'){
          edge=m.edges.find(e=>e.id===selection.id);
          if(selected){
            // Draw behind the original stroke so dashes, direction and status remain visible.
            const main=selected.querySelector('.connection-main');
            if(main){
              const halo=element('path',{d:main.getAttribute('d'),class:'edit-route-halo',
                'stroke-width':Number(main.getAttribute('stroke-width'))+12});
              selected.prepend(halo);
            }
          }
          if(edge&&!root.dataset.routingMode&&edge.geometry!=='ring'&&!isLocked(edge)){
            const geo=M.edgeGeometry(edge,m),map=M.objects(m);
            for(const [end,p] of [['source',geo.points[0]],['target',geo.points.at(-1)]]){
              const owner=map.get(edge[end]);if(owner&&!isLocked(owner)&&owner.w==null&&owner.kind!=='junction')handle(overlay,'anchor',edge.id,p.x,p.y,{'data-end':end});
            }
            if(edge.geometry==='curve'){
              for(const [i,p] of geo.points.slice(1,3).entries()){
                const from=i?geo.points.at(-1):geo.points[0];overlay.append(element('path',{d:`M ${from.x} ${from.y} L ${p.x} ${p.y}`,class:'edit-control-guide'}));handle(overlay,'control',edge.id,p.x,p.y,{'data-index':i});
              }
            }else if(edge.geometry!=='line'){
              const p=geo.points.length>=4?{x:(geo.points[1].x+geo.points[2].x)/2,y:(geo.points[1].y+geo.points[2].y)/2}:geo.at(.5);
              handle(overlay,'route',edge.id,p.x,p.y,{'data-axis':geo.points.length>2&&Math.abs(geo.points[1].x-geo.points[0].x)<.01?'y':'x'});
            }
          }
        }
      }
      const matrix=root.getScreenCTM(),scale=Math.max(.01,Math.hypot(matrix.a,matrix.b));
      if(q('#editor-snap').checked){
        const ids=selection?.kind==='node'?[selection.id]:edge&&edge.geometry!=='ring'?[edge.source,edge.target]:[];
        for(const id of new Set(ids)){
          const n=m.nodes.find(n=>n.id===id);if(!n)continue;
          for(const p of P.ports(n,m.style_preset))overlay.append(element('circle',{cx:p.x,cy:p.y,r:2.6/scale,class:'edit-snap-port','data-port-angle':p.angle}));
        }
      }
      if(snapFeedback?.label){
        overlay.setAttribute('data-snap-active',snapFeedback.label);
        for(const g of snapFeedback.guides)overlay.append(g.type==='point'?element('circle',{cx:g.x,cy:g.y,r:4/scale,class:'edit-snap-point'}):element('line',{x1:g.x1,y1:g.y1,x2:g.x2,y2:g.y2,class:'edit-snap-guide'}));
      }
      if(!gesture){
      const validation=lastCheck||(!api.filtered()&&m.edit_validation);
      q('#editor-validation').textContent=validation?.status==='draft'?'编辑待修 · '+(validation.findings?.length||0)+' 项':validation?.status==='checked'?'当前布局检查通过':'当前视图 · 尚未检查';
      q('#editor-validation').dataset.state=validation?.status||'initial';
      const findings=q('#editor-findings');findings.replaceChildren();
      if(validation?.status==='draft')for(const message of (validation.findings||[]).slice(0,5)){const li=document.createElement('li');li.textContent=message;findings.append(li);}
      findings.hidden=!findings.children.length;}
    }
    function afterRender(){
      const next=api.scene().id+'|'+api.view()+'|'+api.filterKey();if(next!==context){context=next;lastCheck=null;selection=null;checkedFindings=[];}
      refresh();
    }
    function toggle(){cancelGesture();enabled=!enabled;selection=null;if(enabled)api.singleView();api.render();}
    function cancelGesture(){if(!gesture)return;const old=gesture.before;gesture=null;snapFeedback=null;replace(old);}
    function opFor(g,p,event){
      const step=event.shiftKey||heldShift?1:Number(q('#editor-grid').value),dx=p.x-g.start.x,dy=p.y-g.start.y;
      const op={kind:g.kind,id:g.id,index:g.index,dx,dy,axis:g.axis};
      if(g.kind==='anchor'){
        const m=S.resolve(g.before,g.view),e=m.edges.find(e=>e.id===g.id),n=m.nodes.find(n=>n.id===e[g.end]);
        op.end=g.end;op.angle=Math.atan2(p.y-n.y,p.x-n.x)*180/Math.PI;
      }else if(g.kind==='route'||g.kind==='control'){op.x=p.x;op.y=p.y;}
      const matrix=svg().getScreenCTM(),scale={x:Math.hypot(matrix.a,matrix.b),y:Math.hypot(matrix.c,matrix.d)};
      snapFeedback=P.update(g.snap,op,{scale,step,enabled:q('#editor-snap').checked&&!event.altKey&&!heldAlt});return snapFeedback.op;
    }
    drawing.addEventListener('pointerdown',event=>{
      if(!enabled||event.button!==0)return;
      if(svg()?.dataset.projectionMode){
        selection=null;refresh();event.preventDefault();api.notify('当前为专用投影视图，切回“2D 拓扑”可拖拽坐标；配色与投影切换仍可撤销/重做。');return;
      }
      if(event.target.closest?.('.cluster-card,[data-member-edges]')){
        selection=null;refresh();event.preventDefault();api.notify('聚类摘要只读，请退出编辑并展开成员后再编辑。');return;
      }
      if(svg().dataset.routingMode&&event.target.closest?.('[data-edge-label]')){api.notify('自动走线会放置标签，切换到手动精排后可拖动。');return;}
      const target=event.target,handle=target.closest?.('[data-edit-kind]');let kind,id,index,end,axis;
      if(handle){kind=handle.dataset.editKind;id=handle.dataset.editId;index=Number(handle.dataset.index);end=handle.dataset.end;axis=handle.dataset.axis;}
      else if(target.closest?.('[data-edge-label]')){kind='edge-label';id=target.closest('[data-edge-label]').dataset.edgeLabel;}
      else if(target.closest?.('.node-label')&&!target.closest('[data-node-shape=rect]')){kind='node-label';id=target.closest('.node').dataset.nodeId;}
      else if(target.closest?.('.node')){kind='node';id=target.closest('.node').dataset.nodeId;}
      else if(target.closest?.('[data-junction-id]')){kind='junction';id=target.closest('[data-junction-id]').dataset.junctionId;}
      else if(target.closest?.('[data-annotation-index]')){kind='annotation';index=Number(target.closest('[data-annotation-index]').dataset.annotationIndex);}
      else if(target.closest?.('.connection')){choose('edge',target.closest('.connection').dataset.edgeId);event.preventDefault();return;}
      else if(target.closest?.('.region')){kind='group';id=target.closest('.region').dataset.regionId;}
      else{selection=null;refresh();return;}
      choose(['anchor','route','control'].includes(kind)?'edge':kind==='ring-size'?'ring':kind,id,index);
      const p=point(event);if(!p)return;
      const selector=kind==='node-label'?'[data-node-id="'+CSS.escape(id)+'"] .node-label':kind==='edge-label'?'[data-edge-label="'+CSS.escape(id)+'"]':kind==='annotation'?'[data-annotation-index="'+index+'"]':null;
      gesture={kind,id,index,end,axis,start:p,before:M.clone(api.scene()),view:api.view(),pointer:event.pointerId,changed:false};
      gesture.snap=P.create(current(),{...gesture,box:selector?bounds(svg().querySelector(selector)):null});snapFeedback=null;
      drawing.setPointerCapture?.(event.pointerId);event.preventDefault();
    });
    function moveGesture(event){
      if(!gesture)return;const p=point(event);if(!p)return;gesture.last={clientX:event.clientX,clientY:event.clientY,shiftKey:event.shiftKey,altKey:event.altKey};
      try{
        if(!gesture.changed&&Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y)<1)return;
        const op=opFor(gesture,p,event);
        const next=M.apply(gesture.before,gesture.view,op);api.replace(next);api.render();gesture.changed=true;lastError='';
      }catch(error){snapFeedback=null;gesture.snap.latch={};refresh();if(error.message!==lastError){lastError=error.message;api.notify(error.message);}}
    }
    document.addEventListener('pointermove',event=>{
      if(!gesture||event.pointerId!==gesture.pointer)return;moveGesture(event);
      event.preventDefault();
    },{passive:false});
    document.addEventListener('pointerup',event=>{if(!gesture||event.pointerId!==gesture.pointer)return;const g=gesture;gesture=null;snapFeedback=null;if(drawing.hasPointerCapture?.(event.pointerId))drawing.releasePointerCapture(event.pointerId);if(g.changed)commit(g.before,g.view);else refresh();});
    document.addEventListener('pointercancel',()=>cancelGesture());
    function modifier(event){
      if(!['Alt','Shift'].includes(event.key))return;
      if(event.key==='Alt')heldAlt=event.type==='keydown';else heldShift=event.type==='keydown';
      if(enabled&&gesture?.last){event.preventDefault();moveGesture({...gesture.last,altKey:heldAlt,shiftKey:heldShift});}
    }
    document.addEventListener('keyup',modifier);
    window.addEventListener('blur',()=>{heldAlt=false;heldShift=false;cancelGesture();});
    document.addEventListener('keydown',event=>{
      modifier(event);
      if(!enabled||event.target.closest('input,select,textarea,[contenteditable]'))return;
      if(event.key==='Escape'){event.preventDefault();if(gesture)cancelGesture();else{enabled=false;selection=null;api.render();}return;}
      if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();undo(event.key.toLowerCase()==='y'||event.shiftKey);return;}
      const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]},v=directions[event.key];
      if(v&&selection&&['node','node-label','group','ring','junction','annotation','edge-label'].includes(selection.kind)){
        event.preventDefault();const step=event.shiftKey?1:Number(q('#editor-grid').value);change({...selection,dx:v[0]*step,dy:v[1]*step});
      }
    });
    function check(){
      const root=svg();if(!root)return [];
      if(root.dataset.projectionMode){checkedFindings=[];lastCheck={status:'checked',findings:[]};return [];}
      const m=current(),findings=[],seen=new Set(),add=message=>{if(!seen.has(message)){findings.push(message);seen.add(message);}};
      const summaries=[...root.querySelectorAll('.cluster-card')].map(el=>{
        const t=el.transform.baseVal.getItem(0).matrix;
        return {id:el.dataset.nodeId,x:t.e,y:t.f,isCluster:true};
      });
      const nodes=[...m.nodes,...summaries].map(n=>{
        const el=root.querySelector('[data-node-id="'+CSS.escape(n.id)+'"]');
        const fp=S.nodeFootprint(n,m.style_preset);
        return {...n,fp,hw:fp.w/2,hh:fp.h/2,label:bounds(el.querySelector('.node-label')),pill:bounds(el.querySelector('.deployment-shape'))};
      });
      const boxes=[...nodes.map(n=>({...n.label,id:'设备名称 '+n.id})),...[...root.querySelectorAll('.note-box,.region-title,.region-note'+(root.dataset.routingMode?',.region .eyebrow':''))].map(el=>({...bounds(el),id:el.closest('[data-edge-label]')?'线路标签 '+el.closest('[data-edge-label]').dataset.edgeLabel:el.textContent.slice(0,18)}))];
      const inBox=(p,b,pad=2)=>p.x>b.x-pad&&p.x<b.x+b.w+pad&&p.y>b.y-pad&&p.y<b.y+b.h+pad;
      for(let i=0;i<nodes.length;i++){
        const n=nodes[i];for(const other of nodes.slice(i+1))if(S.tooClose(n,other,m.style_preset,8))add('设备 '+n.id+' 与 '+other.id+' 间距不足。');
        const g=m.groups.find(g=>g.id===n.group);if(g&&!['layer','collection','specimen'].includes(g.kind)&&!['straddle','cross-zone'].includes(n.boundary_mode)&&(n.x-n.hw<g.x||n.y-n.hh<g.y||n.x+n.hw>g.x+g.w||n.y+n.hh>g.y+g.h))add('设备 '+n.id+' 超出所属区域。');
        if(n.x-n.hw<0||n.y-n.hh<110||n.x+n.hw>m.width||n.y+n.hh>m.height-100)add('设备 '+n.id+' 靠近画布标题、页脚或边缘。');
        for(const b of boxes){if(b.id==='设备名称 '+n.id)continue;const dx=Math.max(b.x-n.x,0,n.x-b.x-b.w),dy=Math.max(b.y-n.y,0,n.y-b.y-b.h);if(n.fp.shape==='rect' ? dx<n.hw+2&&dy<n.hh+2 : Math.hypot(dx,dy)<n.fp.r+2)add(b.id+' 靠近设备 '+n.id+'。');}
      }
      root.querySelectorAll('.connection-main').forEach(path=>{
        const g=path.closest('.connection'),e={id:g.dataset.edgeId,source:g.dataset.source,target:g.dataset.target},len=path.getTotalLength();
        for(let i=0;i<=len;i+=4){const p=path.getPointAtLength(i);
          for(const n of nodes){if(n.id!==e.source&&n.id!==e.target&&S.clearance(p,n,n.fp)<2)add('线路 '+e.id+' 穿过设备 '+n.id+'。');if(n.pill&&inBox(p,n.pill,3))add('线路 '+e.id+' 靠近组合标签 '+n.id+'。');}
          for(const b of boxes)if(inBox(p,b))add('线路 '+e.id+' 穿过 '+b.id+'。');
        }
      });
      // The live plan includes synthetic connections. Only deliberately shared
      // rails and crossings with a bridge at the actual intersection are exempt.
      const live=[...root.querySelectorAll('.connection[data-route-points]')].map(g=>{
        const xy=g.dataset.routePoints.split(' ').map(Number),points=[];
        for(let j=0;j<xy.length;j+=2)points.push({x:xy[j],y:xy[j+1]});
        return {...g.dataset,points};
      });
      const bridges=[...root.querySelectorAll('.crossing-hop[data-host]')].map(el=>el.transform.baseVal.getItem(0).matrix);
      const pairs=new Set(), crossings=new Set();
      for(const [i,a] of live.entries())for(const b of live.slice(i+1)){
        if(a.busId&&a.busId===b.busId)continue;
        for(let j=1;j<a.points.length;j++)for(let k=1;k<b.points.length;k++){
          const hit=TopologyV3Routing.segmentIntersect(a.points[j-1],a.points[j],b.points[k-1],b.points[k]);
          if(!hit)continue;
          if(!hit.overlap&&bridges.some(t=>Math.hypot(hit.x-t.e,hit.y-t.f)<.1))continue;
          const pair=[a.edgeId,b.edgeId].sort().join(' / ');
          if(!hit.overlap&&root.dataset.routingMode==='octilinear')crossings.add(pair);
          else pairs.add(pair);
        }
      }
      for(const ids of root.dataset.routingMode?pairs:M.crossings(m))add('独立线路 '+ids+' 存在交叉或重叠，请调整走廊。');
      if(crossings.size)add('八向走廊有 '+crossings.size+' 对线路相交，含 '+[...crossings].slice(0,2).join('、')+'。可切换到总线或智能模式查看跨线桥。');
      checkedFindings=findings;
      lastCheck={status:findings.length?'draft':'checked',findings};
      if(!api.filtered()&&(m.coordinates==='manual'||api.scene().editor_version)){const scene=M.clone(api.scene()),target=M.materialize(scene,api.view());target.edit_validation={status:findings.length?'draft':'checked',findings};scene.views[api.view()].edit_validation=target.edit_validation;api.replace(scene);}
      api.render();return findings;
    }
    q('#edit').addEventListener('click',toggle);
    function syncIconControls(scope,target,locked=false){
      const node=scope==='node',scene=api.scene(),theme=api.theme();
      const parent=node&&!target.icon_palette?scene:{};
      const colors=TopologyScene.iconPalette(target.icon_palette||scene.icon_palette,theme);
      const category=node?api.assets.iconSystem.categories[target.type]:null;
      const style=q('#'+scope+'-icon-style');
      style.value=target.icon_style||(node?'inherit':'A');
      style.disabled=locked;
      const reset=q('#'+scope+'-colors-reset');
      reset.disabled=locked||!(target['icon_ink_'+theme]||target['icon_accent_'+theme]);
      for(const channel of ['ink','accent']){
        const input=q('#'+scope+'-'+channel),key='icon_'+channel+'_'+theme;
        const accent=channel==='accent';
        const explicit=accent&&/^#[0-9a-f]{6}$/i.test(target.accent)?target.accent:null;
        input.value=target[key]||explicit||parent[key]||(accent&&colors.categories?.[category])||colors[channel];
        input.disabled=locked;
      }
    }
    for(const scope of ['scene','node']){
      function appearance(values){
        if(scope==='node'&&selection?.kind!=='node')return;
        change({kind:'icon-appearance',id:scope==='node'?selection.id:null,theme:api.theme(),...values});
      }
      q('#'+scope+'-icon-style').addEventListener('change',e=>appearance({style:e.target.value}));
      for(const channel of ['ink','accent']){
        q('#'+scope+'-'+channel).addEventListener('change',e=>appearance({[channel]:e.target.value}));
      }
      q('#'+scope+'-colors-reset').addEventListener('click',()=>appearance({ink:null,accent:null}));
    }
    q('#node-palette').addEventListener('change',event=>{if(selection?.kind==='node')change({kind:'node-palette',id:selection.id,palette:event.target.value});});
    q('#node-pin')?.addEventListener('change',event=>{if(selection?.kind==='node')change({kind:'pin-node',id:selection.id,pinned:event.target.checked});});
    q('#editor-smart-route')?.addEventListener('click',()=>{if(change({kind:'smart-route'}))api.notify('已按当前固定坐标完成智能正交避障重排（可撤销）。');});
    q('#editor-snap').addEventListener('change',()=>{if(gesture?.last)moveGesture(gesture.last);else{snapFeedback=null;refresh();}});
    q('#editor-undo').addEventListener('click',()=>undo());q('#editor-redo').addEventListener('click',()=>undo(true));
    q('#editor-check').addEventListener('click',()=>{const findings=check();api.render();api.notify(findings.length?'发现 '+findings.length+' 项布局问题，请按提示调整。':'当前布局的设备、名称与线路检查通过。');});
    q('#editor-selection').addEventListener('change',event=>{const [kind,id]=event.target.value.split('|');if(kind)choose(kind,kind==='annotation'?undefined:id,kind==='annotation'?Number(id):undefined);else{selection=null;refresh();}});
    q('#route-geometry').addEventListener('change',event=>{if(selection)change({kind:'geometry',id:selection.id,geometry:event.target.value});});
    q('#route-reset').addEventListener('click',()=>{if(selection)change({kind:'reset-route',id:selection.id});});
    q('#editor-reset').addEventListener('click',()=>{const before=M.clone(api.scene());selection=null;api.restoreInitial();api.render();commit(before,api.view());api.notify('已还原打开页面时的布局，可撤销。');});
    return {syncIconControls,get canUndo(){return !!history().undo.length;},get canRedo(){return !!history().redo.length;},afterRender,cancelGesture,check,toggle,choose,undo,applyOp(op){cancelGesture();return !!change(op);},setPalette(palette){cancelGesture();change({kind:'palette',palette});},setStylePreset(preset){cancelGesture();change({kind:'style-preset',preset});},setProjectionMode(mode){cancelGesture();change({kind:'projection-mode',mode});},setIsa101(enabled){cancelGesture();change({kind:'isa101',enabled});},setRoutingMode(mode){cancelGesture();change({kind:'routing-mode',mode});},setAutoCluster(enabled){cancelGesture();change({kind:'auto-cluster',enabled});},loaded(){histories.delete(api.scene().id);selection=null;context='';},get enabled(){return enabled;},get selection(){return selection;},get findings(){return checkedFindings;}};
  }
  root.TopologyEditor={create};
})(globalThis);
