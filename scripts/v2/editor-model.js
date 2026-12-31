(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./scene.js'),require('../v3/routing.js'),require('../../assets/topology-v3.schema.json'));
  else root.TopologyEdit=factory(root.TopologyScene,root.TopologyV3Routing,root.TopologyV3Schema);
})(typeof globalThis!=='undefined'?globalThis:this,function(Scene,Routing,Schema){
  'use strict';
  const clone=value=>JSON.parse(JSON.stringify(value));
  const lists=['nodes','groups','edges','rings','junctions','annotations'];
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const point=p=>({x:p[0],y:p[1]});
  const movePair=(p,d)=>[p[0]+d.x,p[1]+d.y];
  const tau=2*Math.PI,mod=a=>(a%tau+tau)%tau;
  function objects(m){return new Map([...m.groups,...m.nodes,...m.junctions.map(j=>({...j,kind:'junction'})),...m.rings].map(n=>[n.id,n]));}
  function materialize(scene,view){
    scene.views=scene.views||{};
    const current=Scene.resolve(scene,view),target=scene.views[view]||(scene.views[view]={});
    lists.forEach(key=>{if(!Object.hasOwn(target,key))target[key]=clone(current[key]||[]);});
    return Scene.resolve(scene,view);
  }
  function requireUnlocked(items,moving=true){if(items.some(n=>n.locked||n.position_locked||(moving&&n.pinned)))throw Error('所选对象或成员已锁定，不能移动。');}
  function edgeGeometry(e,m){const base=e.base_edge?m.edges.find(b=>b.id===e.base_edge):e;return Scene.geometry(base,objects(m),m.style_preset);}
  function fitOrthogonal(edge,previous,m){
    const old=Scene.geometry(previous.edge,objects(previous.model),previous.model.style_preset);
    const now=Scene.geometry(edge,objects(m),m.style_preset),s=now.points[0],t=now.points.at(-1),p=old.points;
    if(Math.abs(s.x-t.x)<.001||Math.abs(s.y-t.y)<.001){edge.via=[];return;}
    const axis=(a,b)=>Math.abs(a.x-b.x)>=Math.abs(a.y-b.y)?'h':'v';
    const first=axis(p[0],p[1]),last=axis(p.at(-2),p.at(-1));
    if(first!==last)edge.via=first==='h'?[[t.x,s.y]]:[[s.x,t.y]];
    else if(first==='h'){
      const lane=p.length>2?p[1].x:(s.x+t.x)/2;
      edge.via=[[lane,s.y],[lane,t.y]];
    }else{
      const lane=p.length>2?p[1].y:(s.y+t.y)/2;
      edge.via=[[s.x,lane],[t.x,lane]];
    }
  }
  function retarget(m,before,deltas){
    for(const e of m.edges){
      const old=before.edges.find(x=>x.id===e.id),a=deltas.get(e.source)||{x:0,y:0},b=deltas.get(e.target)||{x:0,y:0};
      if(!a.x&&!a.y&&!b.x&&!b.y)continue;
      const together=Math.abs(a.x-b.x)<.001&&Math.abs(a.y-b.y)<.001;
      if(e.labelAt)e.labelAt=movePair(old.labelAt,{x:(a.x+b.x)/2,y:(a.y+b.y)/2});
      if(e.base_edge)continue;
      for(const end of ['source','target']){const d=end==='source'?a:b;if(e[end+'_point'])e[end+'_point']={x:old[end+'_point'].x+d.x,y:old[end+'_point'].y+d.y};}
      if(e.geometry==='ring')continue;
      if(together){
        for(const key of ['via','controls'])if(e[key])e[key]=old[key].map(p=>movePair(p,a));
      }else if(e.geometry==='curve'){
        // The first control belongs to the source, the second to the target.
        if(old.controls)e.controls=[movePair(old.controls[0],a),movePair(old.controls[1],b)];
      }else if(e.geometry!=='line')fitOrthogonal(e,{edge:old,model:before},m);
    }
  }
  function descendants(m,id){
    const ids=new Set([id]);let changed=true;
    while(changed){changed=false;m.groups.forEach(g=>{if(ids.has(g.parent)&&!ids.has(g.id)){ids.add(g.id);changed=true;}});}
    return ids;
  }
  function contains(box,p){return p.x>=box.x&&p.x<=box.x+box.w&&p.y>=box.y&&p.y<=box.y+box.h;}
  function moveItems(m,items,d){
    requireUnlocked(items);const deltas=new Map();
    for(const n of items){n.x+=d.x;n.y+=d.y;if(n.labelAt)n.labelAt=movePair(n.labelAt,d);if(n.id)deltas.set(n.id,d);}
    return deltas;
  }
  function moveRing(m,ring,d){
    const members=m.nodes.filter(n=>ring.members.includes(n.id));
    const inside=n=>((n.x-ring.cx)/ring.rx)**2+((n.y-ring.cy)/ring.ry)**2<.98;
    const items=[...members,...m.nodes.filter(n=>!ring.members.includes(n.id)&&!n.group&&inside(n)),...m.junctions.filter(inside),...m.annotations.filter(inside)];
    requireUnlocked([ring,...items]);
    ring.cx+=d.x;ring.cy+=d.y;return moveItems(m,items,d);
  }
  function moveNode(m,n,p){
    const rings=m.rings.filter(r=>r.members.includes(n.id));
    if(rings.length>1)throw Error('共享多环设备需整体调整各环，当前不能单独拖动。');
    requireUnlocked([n,...rings]);
    if(rings.length){
      const r=rings[0],a=Math.atan2((p.y-r.cy)/r.ry,(p.x-r.cx)/r.rx),dir=r.clockwise===false?-1:1,
        angle=v=>Math.atan2((v.y-r.cy)/r.ry,(v.x-r.cx)/r.rx),idx=r.members.indexOf(n.id),
        prev=m.nodes.find(x=>x.id===r.members[(idx+r.members.length-1)%r.members.length]),next=m.nodes.find(x=>x.id===r.members[(idx+1)%r.members.length]);
      if(mod(dir*(a-angle(prev)))>=mod(dir*(angle(next)-angle(prev))))throw Error('环上节点不能越过相邻设备，邻接顺序保持不变。');
      p={x:r.cx+r.rx*Math.cos(a),y:r.cy+r.ry*Math.sin(a)};
      if(m.nodes.some(other=>other.id!==n.id&&r.members.includes(other.id)&&Scene.tooClose({...n,...p},other,m.style_preset,12)))throw Error('环上设备间距不足，请沿环选择更空的位置。');
    }
    const d={x:p.x-n.x,y:p.y-n.y};n.x=p.x;n.y=p.y;return new Map([[n.id,d]]);
  }
  function apply(input,view,op){
    const scene=clone(input);
    if(['palette','node-palette','icon-appearance'].includes(op.kind)){
      let target=scene;
      if(op.kind==='node-palette'||op.id!=null){
        target=materialize(scene,view).nodes.find(n=>n.id===op.id);
        if(!target)throw Error('设备不存在。');
        requireUnlocked([target],false);
      }
      if(op.kind!=='icon-appearance'){
        if(op.kind==='node-palette'&&op.palette==='inherit')delete target.icon_palette;
        else if(Scene.paletteIds.includes(op.palette))target.icon_palette=op.palette;
        else throw Error('请选择内置图标配色。');
        for(const theme of ['light','dark']){
          delete target['icon_ink_'+theme];
          delete target['icon_accent_'+theme];
        }
      }else if(op.style!=null){
        if(op.style==='inherit')delete target.icon_style;
        else if(['A','B'].includes(op.style))target.icon_style=op.style;
        else throw Error('未知图标风格。');
      }else{
        if(!['light','dark'].includes(op.theme))throw Error('未知图标主题。');
        for(const field of ['ink','accent']){
          if(!Object.hasOwn(op,field))continue;
          const key='icon_'+field+'_'+op.theme;
          if(op[field]===null)delete target[key];
          else if(typeof op[field]==='string'&&/^#[0-9a-f]{6}$/i.test(op[field]))target[key]=op[field];
          else throw Error('请使用六位十六进制颜色。');
        }
      }
      return scene;
    }
    if(['style-preset','isa101','routing-mode','auto-cluster','pin-node','projection-mode'].includes(op.kind)){
      if(op.kind==='style-preset'){
        if(!Scene.presetIds.includes(op.preset))throw Error('请选择内置风格皮肤。');
        if(op.preset==='precision-disc')delete scene.style_preset;else scene.style_preset=op.preset;
        return scene;
      }
      if(op.kind==='projection-mode'){
        if(!Scene.projectionModes.includes(op.mode))throw Error('请选择内置投影视图模式。');
        if(op.mode==='topology')delete scene.projection_mode;else scene.projection_mode=op.mode;
        return scene;
      }
      if(op.kind==='isa101'){
        if(op.enabled)scene.isa101_mode=true;else delete scene.isa101_mode;
        return scene;
      }
      if(op.kind==='routing-mode'){
        if(!Scene.routingModes.includes(op.mode))throw Error('请选择内置走线模式。');
        if(op.mode==='curated')delete scene.routing_mode;else scene.routing_mode=op.mode;
        return scene;
      }
      if(op.kind==='auto-cluster'){
        if(op.enabled)scene.auto_cluster=true;else if(op.enabled===false)scene.auto_cluster=false;else delete scene.auto_cluster;
        return scene;
      }
      if(op.kind==='pin-node'){
        const m=materialize(scene,view),n=m.nodes.find(n=>n.id===op.id);if(!n)throw Error('设备不存在。');
        if(op.pinned)n.pinned=true;else delete n.pinned;
        return scene;
      }
    }
    const m=materialize(scene,view),before=clone(m),map=objects(m);
    if(op.kind==='smart-route'){
      if(!Routing)throw Error('智能路由模块未加载。');
      scene.routing_mode='smart';
      Routing.materializeSmartRoutes(m,map,{endpoint:Scene.endpoint,center:(id,objs)=>{const o=objs.get(id);return {x:o.x+(o.w||0)/2,y:o.y+(o.h||0)/2};}});
      m.edit_validation={status:'draft',findings:['智能走线已更新，等待检查。']};
      scene.views[view].edit_validation=m.edit_validation;
      scene.coordinates='manual';scene.editor_version=1;
      return scene;
    }
    // U14: First-class structural editing operations (Binding-safe + atomically validated).
    if(['add-node','delete-node','add-edge','delete-edge','add-group','update-props'].includes(op.kind)){
      const targetView=scene.views[view];
      const syncTop=()=>{
        if(view==='overview'){
          scene.nodes=targetView.nodes;scene.edges=targetView.edges;scene.groups=targetView.groups;
        }
      };
      if(op.kind==='add-node'){
        const node=clone(op.node||{});
        if(!node.id||map.has(node.id))throw Error('节点 ID 为空或已存在。');
        if(!Object.hasOwn(node,'type'))node.type='server';
        if(!Object.hasOwn(node,'label'))node.label=node.id;
        if(!Object.hasOwn(node,'x'))node.x=Math.round((m.width||1600)/2);
        if(!Object.hasOwn(node,'y'))node.y=Math.round((m.height||1000)/2);
        targetView.nodes.push(node);
        syncTop();validateImport(scene);
        scene.coordinates='manual';scene.editor_version=1;
        return scene;
      }
      if(op.kind==='delete-node'){
        const idx=targetView.nodes.findIndex(x=>x.id===op.id);
        if(idx<0)throw Error('设备不存在。');
        const victim=targetView.nodes[idx];requireUnlocked([victim]);
        if((targetView.rings||[]).some(r=>r.members?.includes(op.id)))throw Error('环网成员不能直接删除，请先调整环网定义。');
        requireUnlocked(targetView.edges.filter(e=>e.source===op.id||e.target===op.id),false);
        targetView.nodes.splice(idx,1);
        const removedEdges=new Set();
        targetView.edges=targetView.edges.filter(e=>{
          const hit=e.source===op.id||e.target===op.id;
          if(hit)removedEdges.add(e.id);
          return !hit;
        });
        targetView.edges=targetView.edges.filter(e=>!e.base_edge||!removedEdges.has(e.base_edge));
        if(view==='overview'&&Array.isArray(scene.sequences)){
          scene.sequences=scene.sequences.map(s=>({...s,steps:(s.steps||[]).filter(st=>!removedEdges.has(st.edge))})).filter(s=>s.steps.length>0);
        }
        syncTop();validateImport(scene);
        scene.coordinates='manual';scene.editor_version=1;
        return scene;
      }
      if(op.kind==='add-edge'){
        const edge=clone(op.edge||{});
        if(!edge.id||map.has(edge.id)||targetView.edges.some(x=>x.id===edge.id))throw Error('线路 ID 为空或已存在。');
        if(!edge.source||!edge.target||edge.source===edge.target)throw Error('线路必须连接两个不同的有效节点。');
        if(!Object.hasOwn(edge,'geometry'))edge.geometry='orthogonal';
        if(!Object.hasOwn(edge,'semantics'))edge.semantics='physical';
        if(!Object.hasOwn(edge,'certainty'))edge.certainty='actual';
        targetView.edges.push(edge);
        syncTop();validateImport(scene);
        scene.coordinates='manual';scene.editor_version=1;
        return scene;
      }
      if(op.kind==='delete-edge'){
        const idx=targetView.edges.findIndex(x=>x.id===op.id);
        if(idx<0)throw Error('线路不存在。');
        requireUnlocked(targetView.edges.filter(e=>e.id===op.id||e.base_edge===op.id));
        targetView.edges.splice(idx,1);
        targetView.edges=targetView.edges.filter(e=>e.base_edge!==op.id);
        if(view==='overview'&&Array.isArray(scene.sequences)){
          scene.sequences=scene.sequences.map(s=>({...s,steps:(s.steps||[]).filter(st=>st.edge!==op.id)})).filter(s=>s.steps.length>0);
        }
        syncTop();validateImport(scene);
        scene.coordinates='manual';scene.editor_version=1;
        return scene;
      }
      if(op.kind==='add-group'){
        const grp=clone(op.group||{});
        if(!grp.id||map.has(grp.id))throw Error('区域 ID 为空或已存在。');
        grp.label=grp.label||grp.id;
        for(const [key,val] of Object.entries({x:100,y:160,w:320,h:260}))if(!Object.hasOwn(grp,key))grp[key]=val;
        targetView.groups.push(grp);
        syncTop();validateImport(scene);
        scene.coordinates='manual';scene.editor_version=1;
        return scene;
      }
      if(op.kind==='update-props'){
        const kindMap={node:'nodes',edge:'edges',group:'groups'};
        const list=targetView[kindMap[op.targetKind]];
        if(!list)throw Error('未知属性目标类型。');
        const target=list.find(x=>x.id===op.id);
        if(!target)throw Error('目标对象不存在。');
        requireUnlocked([target],false);
        const allow=op.targetKind==='node'
          ?['label','meta','type','status','plane','group','layer','hop_domain','sla','rack_id','u_start','u_height','deployment','instrumented','pinned']
          :op.targetKind==='edge'
            ?['label','semantics','role','status','plane','direction','bandwidth_gbps','utilization_pct','latency_ms','loss_pct','distance_km','port_a','port_b','synthetic','cyclic']
            :['label','tag','note','plane','parent','dashed'];
        for(const [k,v] of Object.entries(op.patch||{})){
          if(!allow.includes(k))throw Error('不可修改属性：'+k);
          if(v===undefined||v==='')delete target[k];
          else target[k]=v;
        }
        syncTop();validateImport(scene);
        scene.editor_version=1;
        return scene;
      }
    }
    let deltas=new Map();
    const n=map.get(op.id),d={x:op.dx||0,y:op.dy||0};
    if(op.kind==='node'){
      if(!m.nodes.includes(n))throw Error('设备不存在。');
      deltas=moveNode(m,n,{x:n.x+d.x,y:n.y+d.y});
    }else if(op.kind==='group'){
      const group=m.groups.find(g=>g.id===op.id);if(!group)throw Error('区域不存在。');
      const ids=descendants(m,op.id),items=[...m.groups.filter(g=>ids.has(g.id)),...m.nodes.filter(n=>ids.has(n.group)),...m.junctions.filter(j=>ids.has(j.group)||contains(group,j)),...m.annotations.filter(a=>ids.has(a.group)||contains(group,a))];
      for(const r of m.rings){const members=m.nodes.filter(n=>r.members.includes(n.id));
        if(members.some(n=>items.includes(n))){if(!members.every(n=>items.includes(n)))throw Error('该区域只包含部分环成员，请移动完整环网。');requireUnlocked([r]);r.cx+=d.x;r.cy+=d.y;}}
      deltas=moveItems(m,items,d);
    }else if(op.kind==='ring'){
      const ring=m.rings.find(r=>r.id===op.id);if(!ring)throw Error('环网不存在。');deltas=moveRing(m,ring,d);
    }else if(op.kind==='ring-size'){
      const r=m.rings.find(r=>r.id===op.id);if(!r)throw Error('环网不存在。');
      const members=m.nodes.filter(n=>r.members.includes(n.id));requireUnlocked([r,...members]);
      const rx=r.rx+d.x,ry=r.ry+d.y;if(rx<100||ry<100)throw Error('环网半径过小，请保留设备间距。');
      members.forEach(n=>{const x=r.cx+(n.x-r.cx)*rx/r.rx,y=r.cy+(n.y-r.cy)*ry/r.ry;deltas.set(n.id,{x:x-n.x,y:y-n.y});n.x=x;n.y=y;});
      r.rx=rx;r.ry=ry;
      for(let i=0;i<members.length;i++)for(let j=i+1;j<members.length;j++)if(Scene.tooClose(members[i],members[j],m.style_preset,12))throw Error('缩放后环上设备过近，请放大环网。');
    }else if(op.kind==='junction'){
      const j=m.junctions.find(j=>j.id===op.id);if(!j)throw Error('接点不存在。');deltas=moveItems(m,[j],d);
    }else if(op.kind==='node-label'){
      if(!n)throw Error('设备不存在。');requireUnlocked([n],false);n.labelOffset=movePair(n.labelOffset||[0,0],d);
    }else if(op.kind==='annotation'){
      const a=m.annotations[op.index];if(!a)throw Error('说明不存在。');moveItems(m,[a],d);
    }else{
      let e=m.edges.find(e=>e.id===op.id);if(!e)throw Error('线路不存在。');
      if(op.kind!=='edge-label'&&e.base_edge)e=m.edges.find(b=>b.id===e.base_edge);
      requireUnlocked([e]);
      if(op.kind==='edge-label'){
        const p=e.labelAt?point(e.labelAt):edgeGeometry(e,m).at(.5);e.labelAt=[p.x+d.x,p.y+d.y-(e.labelAt?0:23)];
      }else{
        if(e.geometry==='ring')throw Error('环段必须沿共同骨架；请移动环上节点或整体环网。');
        const old=clone(e),oldModel=clone(m),geo=Scene.geometry(e,map,m.style_preset),s=geo.points[0],t=geo.points.at(-1);
        if(op.kind==='anchor'){
          const owner=map.get(e[op.end]);if(!owner||owner.w!=null||owner.kind==='junction')throw Error('此端点使用区域边界或真实接点，不能改为设备端口。');
          requireUnlocked([owner],false);e[op.end+'_anchor']={angle:op.angle};delete e[op.end+'_point'];delete e[op.end+'_offset'];
          if(e.geometry==='curve'&&e.controls){const changed=Scene.geometry(e,map,m.style_preset).points,idx=op.end==='source'?0:1,from=op.end==='source'?s:t,to=op.end==='source'?changed[0]:changed.at(-1);e.controls[idx]=movePair(e.controls[idx],{x:to.x-from.x,y:to.y-from.y});}
          else if(e.geometry!=='line')fitOrthogonal(e,{edge:old,model:oldModel},m);
        }else if(op.kind==='control'){
          if(e.geometry!=='curve')throw Error('只有曲线使用曲线控制点。');e.controls=clone(e.controls||[[geo.points[1].x,geo.points[1].y],[geo.points[2].x,geo.points[2].y]]);e.controls[op.index]=[op.x,op.y];
        }else if(op.kind==='route'){
          if(e.geometry==='line')throw Error('直线不含折点；请先选择圆角折线或曲线。');
          if(e.geometry==='curve')throw Error('请拖动曲线的两个控制点。');
          const axis=op.axis||((e.via||[]).length&&Math.abs(e.via[0][0]-s.x)<.01?'y':'x');
          e.via=axis==='x'?[[op.x,s.y],[op.x,t.y]]:[[s.x,op.y],[t.x,op.y]];
        }else if(op.kind==='geometry'){
          if(!['line','orthogonal','curve'].includes(op.geometry))throw Error('未知线路形状。');e.geometry=op.geometry;delete e.via;delete e.controls;
        }else if(op.kind==='reset-route'){
          delete e.via;delete e.controls;delete e.source_point;delete e.target_point;delete e.source_offset;delete e.target_offset;
        }else throw Error('不支持的编辑操作。');
      }
    }
    if(deltas.size)retarget(m,before,deltas);
    for(const e of m.edges)edgeGeometry(e,m);
    m.edit_validation={status:'draft',findings:['布局已修改，等待检查。']};
    scene.views[view].edit_validation=m.edit_validation;
    scene.coordinates='manual';scene.editor_version=1;
    return scene;
  }
  // Evaluate the subset used by the bundled contract. All references are local.
  // Cross-object invariants (bindings, racks, rings, etc.) remain in validateImport.
  function checkContract(value, rule=Schema, path='model'){
    if(rule.$ref)rule=rule.$ref.split('/').slice(1).reduce((obj,key)=>obj[key],Schema);
    const type=Array.isArray(value)?'array':value===null?'null':typeof value;
    if(rule.oneOf){
      // All current alternatives have disjoint JSON types.
      rule=rule.oneOf.find(alt=>alt.type===type);
      if(!rule)throw Error(path+' 类型不符合 Schema。');
    }
    if((rule.type && (rule.type==='integer'?!Number.isInteger(value):rule.type!==type))||
       (rule.enum&&!rule.enum.includes(value))||('const' in rule&&rule.const!==value)||
       (type==='number'&&(!Number.isFinite(value)||value<rule.minimum||value>rule.maximum||value<=rule.exclusiveMinimum))||
       (type==='string'&&((rule.maxLength!=null&&[...value].length>rule.maxLength)||(rule.pattern&&!new RegExp(rule.pattern,'u').test(value)))))
      throw Error(path+' 的值不符合 Schema。');
    if(type==='array'){
      if(value.length<rule.minItems||value.length>rule.maxItems)throw Error(path+' 数量不符合 Schema。');
      if(rule.items)value.forEach((item,i)=>checkContract(item,rule.items,path+'['+i+']'));
    }
    if(type==='object'){
      for(const key of rule.required||[])if(!Object.hasOwn(value,key))throw Error(path+' 缺少 '+key+'。');
      for(const key of Object.keys(value)){
        if(Object.hasOwn(rule.properties||{},key))checkContract(value[key],rule.properties[key],path+'.'+key);
        else if(rule.additionalProperties===false)throw Error(path+' 不允许字段 '+key+'。');
      }
    }
  }
  function validateImport(input){
    if(!input||input.schema_version!==2||!Array.isArray(input.nodes)||!Array.isArray(input.edges))throw Error('请选择 V2 场景 JSON；旧版模型请使用旧版编辑器。');
    const scene=clone(input),id=/^[A-Za-z0-9_.:-]{1,100}$/;
    let count=0;
    const visit=(v,key='',depth=0)=>{
      if(++count>100000||depth>24)throw Error('模型内容过大或嵌套过深。');
      if(typeof v==='number'&&(!Number.isFinite(v)||Math.abs(v)>100000))throw Error('模型包含无效坐标或数值。');
      if(['x','y','cx','cy','rx','ry','w','h','width','height','radius','channel_spacing','angle','phase','startAngle','state_at','slash_at','span_width','bundle_count','cluster_threshold','bus_threshold','latency_ms','distance_km','bandwidth_gbps','utilization_pct','loss_pct','u_start','u_height','u_total'].includes(key)&&typeof v!=='number')throw Error('坐标与尺寸必须是数值。');
      if(typeof v==='string'&&v.length>20000)throw Error('模型文本过长。');
      if(key==='icon_style'&&!['A','B'].includes(v))throw Error('模型包含未知图标风格。');
      if(/^icon_(ink|accent)_(light|dark)$/.test(key)&&(typeof v!=='string'||!/^#[0-9a-f]{6}$/i.test(v)))throw Error('图标颜色必须为六位十六进制值。');
      if(key==='icon_palette'&&!Scene.paletteIds.includes(v))throw Error('模型包含未知图标配色。');
      if(key==='style_preset'&&!Scene.presetIds.includes(v))throw Error('模型包含未知风格皮肤。');
      if(key==='routing_mode'&&!Scene.routingModes.includes(v))throw Error('模型包含未知走线模式。');
      if(key==='projection_mode'&&!Scene.projectionModes.includes(v))throw Error('模型包含未知投影视图模式。');
      if(key==='racks'&&!Array.isArray(v))throw Error('机柜列表必须是数组。');
      if(['layer','focus_layer','hop_domain','rack_id'].includes(key)&&(typeof v!=='string'||!v.trim()||v.length>200))throw Error('投影分层或机柜标识格式不正确。');
      if(key==='isa101_mode'&&typeof v!=='boolean')throw Error('ISA-101 开关必须是布尔值。');
      if(['latency_ms','distance_km'].includes(key)&&v<0)throw Error('时延与距离不能为负数。');
      if(key==='bandwidth_gbps'&&v<=0)throw Error('带宽 bandwidth_gbps 必须大于 0。');
      if(['utilization_pct','loss_pct'].includes(key)&&(v<0||v>100))throw Error('利用率与丢包率必须在 0–100 之间。');
      if(key==='u_total'&&(!Number.isInteger(v)||v<1||v>60))throw Error('机柜总高度 u_total 必须为 1–60 的整数。');
      if(key==='u_start'&&(!Number.isInteger(v)||v<1||v>60))throw Error('设备起始机位 u_start 必须为 1–60 的整数。');
      if(key==='u_height'&&(!Number.isInteger(v)||v<1||v>24))throw Error('设备高度 u_height 必须为 1–24 的整数。');
      if(['port_a','port_b'].includes(key)&&(typeof v!=='string'||v.length>64||!/^[A-Za-z0-9 _./:-]+$/.test(v)))throw Error('物理端口名称格式不正确。');
      if(['bus_threshold','cluster_threshold'].includes(key)&&(!Number.isInteger(v)||v<2))throw Error('阈值必须为至少 2 的整数。');
      if(['stacked_card','auto_cluster','anti_hairball','pinned','no_cluster','instrumented','cyclic','fault_cut'].includes(key)&&typeof v!=='boolean')throw Error('布尔开关字段格式不正确。');
      if(key==='relation'&&!['calls','contains','managed-by'].includes(v))throw Error('模型包含未知拓扑关系类型。');
      if(key==='synthetic'&&typeof v!=='boolean')throw Error('示例数据标记必须为布尔值。');
      if(key==='plane'&&!Scene.planeIds.includes(v))throw Error('模型包含未知语义平面。');
      if(key==='boundary_mode'&&!['straddle','cross-zone'].includes(v))throw Error('模型包含未知跨界锚点模式。');
      if(['labelAt','labelOffset','source_offset','target_offset','hop','normalRange'].includes(key)&&(!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite)))throw Error('位置偏移必须是两个数值。');
      if(['color','accent','fill'].includes(key)&&(typeof v!=='string'||!/^(?:[a-zA-Z][a-zA-Z0-9-]*|#[a-fA-F0-9]{3,8})$/.test(v)))throw Error('颜色必须是本地主题色名或十六进制颜色。');
      if(v&&typeof v==='object')for(const [k,value] of Object.entries(v)){
        if(['__proto__','prototype','constructor'].includes(k))throw Error('模型包含无效字段。');
        if(['dash','geometry','kind','semantics','type','status','role','presentation','source_anchor','target_anchor','plane','boundary_mode','style_preset','routing_mode','projection_mode','relation','rack_id'].includes(k)&&typeof value==='string'&&!/^[A-Za-z0-9 _.,:-]+$/.test(value))throw Error('模型样式字段格式不正确。');
        visit(value,k,depth+1);
      }
    };visit(input);
    if(!id.test(scene.id||''))throw Error('场景 ID 格式不正确。');
    if(scene.views&&Object.keys(scene.views).some(v=>!['overview','engineering'].includes(v)))throw Error('模型包含不支持的视图。');
    for(const view of ['overview',...(scene.views?.engineering?['engineering']:[])]){
      const m=Scene.resolve(scene,view),map=objects(m),items=[...m.nodes,...m.groups,...m.edges,...m.rings,...m.junctions];
      if(m.nodes.length>400||m.edges.length>2000||m.groups.length>100)throw Error('模型超出本地编辑器容量。');
      if(items.some(x=>!id.test(x.id||''))||new Set(items.map(x=>x.id)).size!==items.length)throw Error('模型 ID 缺失、重复或格式不正确。');
      for(const n of [...m.nodes,...m.groups,...m.junctions])if(!Number.isFinite(n.x)||!Number.isFinite(n.y))throw Error('对象位置不正确。');
      for(const g of m.groups)if(!(g.w>0&&g.h>0)||g.parent&&!m.groups.some(x=>x.id===g.parent))throw Error('区域边界或父区域不正确。');
      for(const n of m.nodes){
        if(n.group&&!m.groups.some(g=>g.id===n.group))throw Error('设备所属区域不存在。');
        if(n.deployment&&!['ha','stack','cluster','mlag'].includes(n.deployment))throw Error('未知组合标签。');
        if(n.span_groups&&(!Array.isArray(n.span_groups)||n.span_groups.some(gid=>!m.groups.some(g=>g.id===gid))))throw Error('跨区锚点引用了不存在的区域。');
        if(n.sparkline!=null){
          if(n.sparkline.normalRange && n.sparkline.normalRange[0]>n.sparkline.normalRange[1])throw Error('Sparkline 正常范围上下限不正确。');
          if(!Array.isArray(n.sparkline.values)||n.sparkline.values.length<2||n.sparkline.values.length>120||!n.sparkline.values.every(Number.isFinite))throw Error('Sparkline 必须是 2–120 个有限数值。');
        }
        if(n.kpis!=null){
          if(!Array.isArray(n.kpis)||n.kpis.length>12||n.kpis.some(k=>!k||typeof k.label!=='string'||!k.label.trim()||!(typeof k.value==='string'&&k.value.trim()||Number.isFinite(k.value))||(k.status&&!['normal','warning','alert','failure'].includes(k.status))))throw Error('节点 KPI 指标格式不正确。');
        }
      }
      for(const e of m.edges){
        if(e.source===e.target||!map.has(e.source)||!map.has(e.target)||!['line','orthogonal','curve','ring','octilinear'].includes(e.geometry))throw Error('线路端点或形状不正确。');
        if(e.presentation&&!['single','pipe','bands','dual','overlay','packets','slash-bundle','differential'].includes(e.presentation))throw Error('未知线路呈现语法。');
        if(e.bundle_count!=null&&(!Number.isInteger(e.bundle_count)||e.bundle_count<1||e.bundle_count>10000))throw Error('聚合束数量必须是正整数。');
        if(e.presentation==='slash-bundle' && e.members!=null && (!Array.isArray(e.members) || e.members.some(id=>typeof id!=='string'||!id.trim()) || new Set(e.members).size!==e.members.length))throw Error('聚合束成员必须是唯一的非空 ID。');
        if(e.slash_at!=null&&(e.slash_at<0.05||e.slash_at>0.95))throw Error('斜杠位置应在 0.05–0.95 之间。');
        if(e.hops!=null&&(!Array.isArray(e.hops)||e.hops.length>40||e.hops.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))))throw Error('跨桥弧坐标格式不正确。');
        if(e.base_edge&&!m.edges.some(b=>b.id===e.base_edge&&!b.base_edge&&b.source===e.source&&b.target===e.target))throw Error('业务流的基础线路引用不正确。');
        const maxVia=e.geometry==='octilinear'?4:2;
        for(const key of ['via','controls'])if(e[key]&&(!Array.isArray(e[key])||e[key].length>maxVia||e[key].some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))))throw Error('线路控制点不正确或超过两次转弯。');
        if(e.geometry==='curve'&&e.controls&&e.controls.length!==2)throw Error('曲线需要两个控制点。');
        const geo=edgeGeometry(e,m);
        if(e.geometry==='orthogonal')for(let i=1;i<geo.points.length;i++)if(Math.abs(geo.points[i].x-geo.points[i-1].x)>.002&&Math.abs(geo.points[i].y-geo.points[i-1].y)>.002)throw Error('圆角折线含斜向折段。');
      }
      const parents=new Map(m.groups.map(g=>[g.id,g.parent]));
      for(const g of m.groups){const seen=new Set();let p=g.id;while(p){if(seen.has(p))throw Error('区域不能循环嵌套。');seen.add(p);p=parents.get(p);}}
      if(m.racks.length||m.nodes.some(n=>n.rack_id)){
        if(m.racks.length>24)throw Error('机柜数量超出本地视图上限。');
        const rackIds=new Set();
        for(const r of m.racks){
          if(!r||!id.test(r.id||'')||rackIds.has(r.id))throw Error('机柜 ID 缺失、重复或格式不正确。');
          rackIds.add(r.id);
        }
        const rackLimits=new Map(m.racks.map(r=>[r.id,r.u_total||60]));
        const occupied=new Map();
        for(const n of m.nodes){
          if(rackIds.size&&n.rack_id&&!rackIds.has(n.rack_id))throw Error('设备引用了不存在的机柜 ID：'+n.rack_id);
          if(n.rack_id&&n.u_start!=null){
            const uH=n.u_height||1,lim=rackLimits.get(n.rack_id)||60;
            if(n.u_start+uH-1>lim)throw Error('设备 '+n.id+' 超出机柜 '+n.rack_id+' 的 '+lim+'U 高度范围。');
            const used=occupied.get(n.rack_id)||new Set();
            for(let u=n.u_start;u<n.u_start+uH;u++){
              if(used.has(u))throw Error('机柜 '+n.rack_id+' 的 '+u+'U 存在设备重叠。');
              used.add(u);
            }
            occupied.set(n.rack_id,used);
          }
        }
      }
      if(m.width!=null&&(!(m.width>=400)||m.width>6000)||m.height!=null&&(!(m.height>=300)||m.height>6000))throw Error('画布尺寸应在本地编辑范围内。');
    }
    if(scene.sequences!=null){
      if(!Array.isArray(scene.sequences)||scene.sequences.length>32)throw Error('时序流程 sequences 格式不正确或超出上限。');
      const baseEdgeIds=new Set(Scene.resolve(scene,'overview').edges.filter(e=>!e.base_edge).map(e=>e.id));
      const seqIds=new Set();
      for(const seq of scene.sequences){
        if(!seq||!id.test(seq.id||'')||seqIds.has(seq.id)||!Array.isArray(seq.steps)||!seq.steps.length||seq.steps.length>64)throw Error('时序流程条目或步骤格式不正确。');
        seqIds.add(seq.id);
        for(const st of seq.steps){
          if(!st||!baseEdgeIds.has(st.edge))throw Error('时序步骤引用了不存在的基础线路：'+(st?.edge||''));
          if(st.direction!=null&&!['forward','reverse'].includes(st.direction))throw Error('时序步骤方向必须为 forward 或 reverse。');
        }
      }
    }
    checkContract(scene);
    return scene;
  }
  function crossings(m){
    const segments=[],cells=new Map(),seen=new Set(),findings=new Set(),map=objects(m);
    for(const e of m.edges.filter(e=>!e.base_edge)){
      const geo=edgeGeometry(e,m),p=geo.kind==='ellipse-arc'||e.geometry==='curve'?Array.from({length:65},(_,i)=>geo.at(i/64)):geo.points;
      for(let i=1;i<p.length;i++)segments.push({e,a:p[i-1],b:p[i]});
    }
    const cross=(a,b)=>a.x*b.y-a.y*b.x;
    for(let i=0;i<segments.length;i++){
      const s=segments[i],{a,b}=s,loX=Math.floor(Math.min(a.x,b.x)/120),hiX=Math.floor(Math.max(a.x,b.x)/120),loY=Math.floor(Math.min(a.y,b.y)/120),hiY=Math.floor(Math.max(a.y,b.y)/120);
      for(let x=loX;x<=hiX;x++)for(let y=loY;y<=hiY;y++){
        const key=x+','+y,ids=cells.get(key)||[];
        for(const j of ids){
          if(seen.has(j+':'+i))continue;seen.add(j+':'+i);const t=segments[j];if(t.e.id===s.e.id)continue;
          const ab={x:b.x-a.x,y:b.y-a.y},cd={x:t.b.x-t.a.x,y:t.b.y-t.a.y},ac={x:t.a.x-a.x,y:t.a.y-a.y},den=cross(ab,cd);let hit=null;
          if(Math.abs(den)<1e-8){
            if(Math.abs(cross(ab,ac))>1e-6)continue;
            const axis=Math.abs(ab.x)>Math.abs(ab.y)?'x':'y',lo=Math.max(Math.min(a[axis],b[axis]),Math.min(t.a[axis],t.b[axis])),hi=Math.min(Math.max(a[axis],b[axis]),Math.max(t.a[axis],t.b[axis]));
            if(hi-lo>2)hit={overlap:true};
          }else{const u=cross(ac,cd)/den,v=cross(ac,ab)/den;if(u>=-1e-8&&u<=1+1e-8&&v>=-1e-8&&v<=1+1e-8)hit={x:a.x+u*ab.x,y:a.y+u*ab.y};}
          if(!hit)continue;
          const shared=[s.e.source,s.e.target].filter(id=>id===t.e.source||id===t.e.target);
          if(!hit.overlap&&shared.some(id=>{const n=map.get(id);return n&&(n.kind==='junction'?distance(hit,n)<2:Scene.clearance(hit,n,Scene.nodeFootprint(n,m.style_preset))<4);}))continue;
          if(!hit.overlap&&[...(s.e.gaps||[]),...(t.e.gaps||[])].some(p=>distance(hit,p)<6))continue;
          findings.add([s.e.id,t.e.id].sort().join(' / '));
        }
        ids.push(i);cells.set(key,ids);
      }
    }
    return [...findings];
  }
  return {clone,objects,materialize,apply,edgeGeometry,validateImport,crossings};
});
