(function(){
  'use strict';
  const data=JSON.parse(document.querySelector('#design-data').textContent), scenes=data.scenes, assets=data.assets;
  // Save the fonts once in the document, while exposing them to standalone exports.
  Object.defineProperty(assets,'fontCss',{value:document.querySelector('#topo-fonts').textContent,enumerable:false});
  const q=s=>document.querySelector(s), drawing=q('#drawing'), reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const savedState=data.viewState||{};
  const params=new URLSearchParams(location.hash.slice(1)||new URLSearchParams({
    ...(savedState.scene?{scene:savedState.scene}:{}),
    ...(savedState.view?{view:savedState.view}:{}),
    ...(savedState.theme?{theme:savedState.theme}:{}),
    ...(savedState.flow?{flow:savedState.flow}:{}),
    ...(savedState.compare?{compare:'1'}:{}),
    ...(savedState.preset?{preset:savedState.preset}:{}),
    ...(savedState.projection?{projection:savedState.projection}:{}),
    ...(savedState.focusLayer?{focusLayer:savedState.focusLayer}:{}),
    ...(savedState.isa101?{isa101:'1'}:{}),
    ...(savedState.routing?{routing:savedState.routing}:{}),
    ...(savedState.cluster!=null?{cluster:savedState.cluster?'1':'0'}:{}),
    ...(savedState.planeMode?{planeMode:savedState.planeMode}:{}),
    ...(savedState.sliceMode?{slice:savedState.sliceMode}:{}),
    ...(savedState.sliceAnchor?{anchor:savedState.sliceAnchor}:{}),
    ...(savedState.sliceTarget?{target:savedState.sliceTarget}:{}),
    ...(savedState.sequenceId?{seq:savedState.sequenceId}:{}),
    ...(savedState.stepIndex?{step:String(savedState.stepIndex)}:{}),
    ...(savedState.scopeId?{scope:savedState.scopeId}:{}),
    ...(savedState.zoom?{zoom:String(savedState.zoom)}:{}),
    ...(savedState.minimap?{minimap:'1'}:{}),
    ...(savedState.drawer?{drawer:'1'}:{}),
    ...(Array.isArray(savedState.hiddenPlanes)&&savedState.hiddenPlanes.length?{hidePlanes:savedState.hiddenPlanes.join(',')}:{}),
    ...(Array.isArray(savedState.expandedClusters)&&savedState.expandedClusters.length?{expandClusters:savedState.expandedClusters.join(',')}:{})
  }).toString()),initial=new Map(scenes.map(s=>[s.id,TopologyEdit.clone(s)]));
  let editor=null, workbench=null;
  const initScene=scenes.find(s=>s.id===params.get('scene'))||scenes[0];
  const initHidden=new Set((params.get('hidePlanes')||'').split(',').filter(id=>TopologyScene.planeIds?.includes(id)));
  const initExpanded=new Set((params.get('expandClusters')||'').split(',').filter(Boolean));
  const state={
    scene:initScene,
    theme:params.get('theme')==='dark'?'dark':'light',
    view:params.get('view')==='engineering'?'engineering':'overview',
    compare:params.get('compare')==='1',
    flow:initScene.default_flow||'all',
    playing:false,
    zoom:1,
    hiddenPlanes:initHidden,
    expandedClusters:initExpanded,
    planeMode:params.get('planeMode')==='dim'?'dim':'hide',
    focusLayer:params.get('focusLayer')||''
  };
  const requestedPreset=params.get('preset');
  if(TopologyScene.presetIds.includes(requestedPreset)){
    if(requestedPreset==='precision-disc')delete state.scene.style_preset;
    else state.scene.style_preset=requestedPreset;
  }
  const requestedProjection=params.get('projection');
  if(TopologyScene.projectionModes?.includes(requestedProjection)){
    if(requestedProjection==='topology')delete state.scene.projection_mode;
    else state.scene.projection_mode=requestedProjection;
  }
  const requestedRouting=params.get('routing');
  if(TopologyScene.routingModes?.includes(requestedRouting)){
    if(requestedRouting==='curated')delete state.scene.routing_mode;
    else state.scene.routing_mode=requestedRouting;
  }
  if(params.get('cluster')==='0')state.scene.auto_cluster=false;
  if(params.get('cluster')==='1')state.scene.auto_cluster=true;
  if(params.get('isa101')==='0')delete state.scene.isa101_mode;
  if(params.get('isa101')==='1')state.scene.isa101_mode=true;
  const requestedFlow=params.get('flow');
  if(requestedFlow==='all'||state.scene.flows?.some(f=>f.id===requestedFlow))state.flow=requestedFlow;
  const notify=message=>{q('#toast').textContent=message;clearTimeout(notify.timer);notify.timer=setTimeout(()=>q('#toast').textContent='',3500)};
  const activePreset=()=>state.scene.style_preset||TopologyScene.stylePresets?.default||'precision-disc';
  const activeProjection=()=>state.scene.projection_mode||'topology';
  const activeIsa101=()=>!!state.scene.isa101_mode;
  const activeRouting=()=>state.scene.routing_mode||'curated';
  const activeCluster=()=>state.scene.auto_cluster!=null?!!state.scene.auto_cluster:!!TopologyScene.stylePresets?.presets?.[activePreset()]?.autoCluster;
  function stopMotion(){drawing.querySelectorAll('svg.topology-v2').forEach(svg=>{svg.pauseAnimations?.();svg.classList.remove('is-playing')});state.playing=false;q('#play').textContent='播放业务流';q('#motion-status').textContent='静态呈现';}
  function renderOpts(theme,extra={}){
    return {
      assets,theme,view:state.view,flow:state.flow,
      stylePreset:activePreset(),
      projectionMode:activeProjection(),
      focusLayer:state.focusLayer||undefined,
      isa101:activeIsa101(),
      routingMode:activeRouting(),
      autoCluster:activeCluster(),
      expandedClusters:[...state.expandedClusters],
      hiddenPlanes:[...state.hiddenPlanes],
      keepNode:!extra.exportSafe && workbench?.state.sliceMode!=='none' ? workbench?.state.sliceAnchor : '',
      planeMode:state.planeMode,
      ...extra
    };
  }
  function staticSvg(){return TopologyScene.render(state.scene,renderOpts(state.theme,{motion:false,exportSafe:true,prefix:'export-'+state.scene.id+'-'+state.view+'-'+state.theme}))}
  function download(name,type,content){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  function updateHash(){
    const p=new URLSearchParams({scene:state.scene.id,view:state.view,theme:state.theme,flow:state.flow});
    if(state.compare)p.set('compare','1');
    if(activePreset()!=='precision-disc'||initial.get(state.scene.id)?.style_preset)p.set('preset',activePreset());
    if(activeProjection()!=='topology'||initial.get(state.scene.id)?.projection_mode)p.set('projection',activeProjection());
    if(state.focusLayer&&activeProjection()==='exploded-25d')p.set('focusLayer',state.focusLayer);
    if(activeIsa101()||initial.get(state.scene.id)?.isa101_mode)p.set('isa101',activeIsa101()?'1':'0');
    if(activeRouting()!=='curated'||initial.get(state.scene.id)?.routing_mode)p.set('routing',activeRouting());
    if(state.scene.auto_cluster!=null||initial.get(state.scene.id)?.auto_cluster!=null)p.set('cluster',activeCluster()?'1':'0');
    if(state.hiddenPlanes.size)p.set('hidePlanes',[...state.hiddenPlanes].join(','));
    if(state.expandedClusters.size)p.set('expandClusters',[...state.expandedClusters].join(','));
    if(state.planeMode!=='hide')p.set('planeMode',state.planeMode);
    workbench?.encodeHash(p);
    history.replaceState(null,'','#'+p);
    if(q('#wb-snapshot-url'))q('#wb-snapshot-url').textContent=location.href;
  }
  function renderPlaneBar(){
    const bar=q('#plane-bar');if(!bar)return;
    const planes=TopologyScene.detectPlanes?TopologyScene.detectPlanes(state.scene,state.view):[];
    for(const id of state.hiddenPlanes)if(!planes.includes(id))state.hiddenPlanes.delete(id);
    bar.hidden=!planes.length;
    bar.replaceChildren();
    if(!planes.length)return;
    const title=document.createElement('span');title.className='plane-bar-label';title.textContent='平面图层';bar.append(title);
    for(const id of planes){
      const meta=TopologyScene.PLANE_META?.[id]||{shortLabel:id};
      const hidden=state.hiddenPlanes.has(id);
      const btn=document.createElement('button');
      btn.type='button';btn.className='plane-chip'+(hidden?' is-off':'');
      btn.dataset.planeToggle=id;btn.setAttribute('aria-pressed',String(!hidden));
      btn.textContent=meta.shortLabel||id;
      btn.title=(hidden?'显示 ':'隐藏/淡化 ')+(meta.label||id);
      bar.append(btn);
    }
    if(planes.includes('control')){
      const ctrlBtn=document.createElement('button');
      ctrlBtn.type='button';ctrlBtn.className='plane-action';ctrlBtn.dataset.planeAction='toggle-control';
      const ctrlOff=state.hiddenPlanes.has('control');
      ctrlBtn.textContent=ctrlOff?'显示控制面':'隐藏控制面';
      bar.append(ctrlBtn);
    }
    const modeBtn=document.createElement('button');
    modeBtn.type='button';modeBtn.className='plane-action';modeBtn.dataset.planeAction='toggle-mode';
    modeBtn.textContent=state.planeMode==='hide'?'模式：隐藏':'模式：淡化';
    modeBtn.title='切换被关闭平面的表现方式：完全隐藏或 14% 淡化留影';
    bar.append(modeBtn);
    if(state.hiddenPlanes.size){
      const resetBtn=document.createElement('button');
      resetBtn.type='button';resetBtn.className='plane-action';resetBtn.dataset.planeAction='show-all';
      resetBtn.textContent='全部显示';
      bar.append(resetBtn);
    }
  }
  q('#plane-bar')?.addEventListener('click',event=>{
    const chip=event.target.closest('[data-plane-toggle]');
    if(chip){
      const id=chip.dataset.planeToggle;
      if(state.hiddenPlanes.has(id))state.hiddenPlanes.delete(id);else state.hiddenPlanes.add(id);
      render({preserveZoom:true});return;
    }
    const act=event.target.closest('[data-plane-action]');
    if(!act)return;
    const action=act.dataset.planeAction;
    if(action==='toggle-control'){
      if(state.hiddenPlanes.has('control'))state.hiddenPlanes.delete('control');else state.hiddenPlanes.add('control');
      render({preserveZoom:true});
    }else if(action==='toggle-mode'){
      state.planeMode=state.planeMode==='hide'?'dim':'hide';
      render({preserveZoom:true});
    }else if(action==='show-all'){
      state.hiddenPlanes.clear();
      render({preserveZoom:true});
    }
  });
  // Magnify the rendered keys, including custom dashes and theme colours.
  function showLegend(open){
    const panel=q('#legend-detail'),toggle=q('#legend-toggle');
    const labels=drawing.querySelectorAll('svg.topology-v2 .legend-text');
    toggle.hidden=!labels.length;
    panel.hidden=!open||toggle.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    panel.replaceChildren();
    if(panel.hidden)return;
    const groups=state.compare?drawing.querySelectorAll('svg.topology-v2'):[drawing.querySelector('svg.topology-v2')];
    for(const svg of groups){
      const row=document.createElement('div');
      row.dataset.theme=svg.dataset.theme;
      if(state.compare)row.append(svg.dataset.themeFallback?'深色请求 · 仅浅色':svg.dataset.theme==='dark'?'深色':'浅色');
      for(const label of svg.querySelectorAll('.legend-text')){
        const key=label.previousElementSibling;
        if(!key)continue;
        const item=document.createElement('span'),icon=document.createElementNS(svg.namespaceURI,'svg');
        const x=Number(label.getAttribute('x')),y=Number(label.getAttribute('y'));
        icon.setAttribute('viewBox',[x-46,y-16,40,24].join(' '));
        icon.setAttribute('aria-hidden','true');
        icon.append(key.cloneNode(true));
        item.append(icon,label.textContent);
        row.append(item);
      }
      panel.append(row);
    }
  }
  q('#legend-toggle').addEventListener('click',()=>showLegend(q('#legend-detail').hidden));
  function render(options={}){
    stopMotion();
    document.body.dataset.theme=state.theme;
    if(!state.scene.views?.[state.view])state.view='overview';
    q('#scene-name').textContent=state.scene.name;q('#scene-description').textContent=state.scene.subtitle;
    q('#scene-counter').textContent=(state.scene.number||String(scenes.indexOf(state.scene)+1).padStart(2,'0'))+' / '+(state.scene.id==='connections'?'CONNECTIONS':state.scene.composition_example?'MIXED STUDY':String(scenes.filter(s=>!s.composition_example&&s.id!=='connections').length).padStart(2,'0')+' COMPOSITIONS');
    q('#scene-eyebrow').textContent=state.scene.id==='connections'?'LINE LANGUAGE / SIX EXPRESSIONS':(state.scene.stage==='visual-specimen'?'COMPOSITION STUDY / ':'NETWORK TOPOLOGY / ')+state.scene.family;
    document.querySelectorAll('.scene-tab').forEach(b=>{b.classList.toggle('active',b.dataset.scene===state.scene.id);b.setAttribute('aria-current',b.dataset.scene===state.scene.id?'page':'false')});
    q('#view-controls').hidden=!state.scene.views?.engineering;
    document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(state.view===b.dataset.view)));
    const select=q('#flow-filter');select.hidden=!state.scene.flows;
    select.replaceChildren(new Option('所有业务（比较）','all'),...(state.scene.flows||[]).map(f=>new Option(f.label,f.id)));select.value=state.flow;
    const presetSelect=q('#style-preset');if(presetSelect)presetSelect.value=activePreset();
    const projSelect=q('#projection-mode');if(projSelect)projSelect.value=activeProjection();
    const inProj=activeProjection()!=='topology';
    const routeSelect=q('#routing-mode');if(routeSelect){routeSelect.value=activeRouting();routeSelect.disabled=inProj;}
    const clusterBtn=q('#cluster-toggle');if(clusterBtn){clusterBtn.setAttribute('aria-pressed',String(activeCluster()));clusterBtn.disabled=inProj;}
    const isaBtn=q('#isa101-toggle');if(isaBtn)isaBtn.setAttribute('aria-pressed',String(activeIsa101()));
    renderPlaneBar();
    const themes=state.compare?['light','dark']:[state.theme];
    drawing.classList.toggle('compare',state.compare);
    const fallback=TopologyScene.stylePresets.presets[activePreset()].lightOnly;
    drawing.innerHTML=themes.map(theme=>{
      const {palette,fallbackFromDark}=TopologyV3Presets.resolvePalette(activePreset(),theme,TopologyScene.PALETTES,{isa101:activeIsa101()});
      const label=fallbackFromDark?'DARK / 深色请求 · 孔版仅浅色，已回退':theme==='light'?'LIGHT / 浅色':'DARK / 深色';
      const svg=TopologyScene.render(state.scene,renderOpts(theme,{embedFonts:false,prefix:'book-'+state.scene.id+'-'+state.view+'-'+theme}));
      return state.compare?`<div class="compare-frame" style="--diagram:${palette.paper};--muted:${palette.muted}"><div class="frame-label">${label}</div>${svg}</div>`:svg;
    }).join('');
    showLegend(!q('#legend-detail').hidden);
    const scope=[state.view==='overview'?'方案总览':'工程详图',state.theme==='light'?'浅色':fallback?'浅色（孔版仅浅色）':'深色',
      select.hidden?'':select.selectedOptions[0]?.textContent].filter(Boolean).join(' · ');
    for(const format of ['svg','png'])q('#export-'+format).title='导出静态 '+format.toUpperCase()+' · '+scope+'（含细线对比度补偿）';
    q('#theme').textContent=state.theme==='light'?'深色主题':'浅色主题';q('#compare').setAttribute('aria-pressed',String(state.compare));
    q('#icon-palette').value=state.scene.icon_palette||TopologyScene.iconPalettes.default;
    editor?.syncIconControls('scene',state.scene);
    q('#read').textContent=state.scene.read||'';q('#meaning').textContent=state.scene.meaning||'';q('#focus').textContent=state.scene.focus||'';
    const diagram=drawing.querySelector('svg.topology-v2');
    if(activeProjection()==='exploded-25d')state.focusLayer=diagram.dataset.focusLayer||'';
    const ids=new Set([...diagram.querySelectorAll('.connection')].flatMap(e=>e.dataset.memberEdges?.split(',')||[e.dataset.edgeId]));
    const actions=q('#cluster-actions');
    actions.replaceChildren();
    for(const [id,label,count] of JSON.parse(diagram.dataset.expandedGroups||'[]')){
      const button=document.createElement('button');
      button.type='button';button.className='plane-chip';button.dataset.collapseCluster=id;
      button.textContent='收起 '+label+' ('+count+')';
      button.onclick=()=>{editor.cancelGesture();state.expandedClusters.delete(id);render({preserveZoom:true});};
      actions.append(button);
    }
    actions.hidden=!actions.childElementCount;
    hideManaged();
    drawing.querySelectorAll('[data-managed-by]').forEach(n=>n.setAttribute('tabindex','0'));
    const baseEdges=TopologyScene.resolve(state.scene,state.view).edges.filter(e=>ids.has(e.id)&&!e.flow);
    const shownNodes=diagram.querySelectorAll('.nodes>.node,.exploded-node').length;
    q('#counts').textContent=`${shownNodes} 个显示对象 · ${baseEdges.length} 个基础关系`;
    q('#play').disabled=!drawing.querySelector('animateMotion')||reduced.matches;
    q('#motion-note').textContent=reduced.matches?'系统已启用减少动态效果':'';
    if(!options.preserveZoom)state.zoom=1;applyZoom(false);workbench?.afterRender();updateHash();editor?.afterRender();
  }
  function applyZoom(refreshMap=true){
    drawing.classList.toggle('zoomed',state.zoom>1);
    const lod=window.TopologyV3Analysis?window.TopologyV3Analysis.lodLevelForZoom(state.zoom):'standard';
    drawing.querySelectorAll('svg.topology-v2').forEach(svg=>{
      svg.style.width=state.zoom!==1?Math.round(svg.viewBox.baseVal.width*state.zoom)+'px':'';
      svg.dataset.lod=lod;
    });
    q('#zoom-label').textContent=state.zoom===1?'适应画布':Math.round(state.zoom*100)+'%';
    if(refreshMap)workbench?.renderMiniMap();
  }
  function selectScene(id){state.scene=scenes.find(s=>s.id===id)||scenes[0];state.flow=state.scene.default_flow||'all';state.view='overview';state.hiddenPlanes.clear();state.expandedClusters.clear();state.focusLayer='';state.planeMode='hide';workbench?.resetScene();render();}
  q('#scene-nav').addEventListener('click',event=>{const button=event.target.closest('[data-scene]');if(button)selectScene(button.dataset.scene)});
  function clearChordHighlight(){drawing.querySelectorAll('svg.topology-v2').forEach(svg=>{svg.classList.remove('chord-active');svg.querySelectorAll('.is-chord-focus').forEach(el=>el.classList.remove('is-chord-focus'));});}
  function highlightChord(event){
    const node=event.target.closest?.('[data-chord-node]');
    if(!node)return;
    const svg=node.closest('svg.topology-v2'),nid=node.dataset.chordNode;
    if(!svg||!nid)return;
    clearChordHighlight();
    svg.classList.add('chord-active');
    node.classList.add('is-chord-focus');
    svg.querySelectorAll('.chord-ribbon').forEach(r=>{
      if(r.dataset.source===nid||r.dataset.target===nid)r.classList.add('is-chord-focus');
    });
  }
  function hideManaged(){q('#managed-hint')?.remove();}
  function showManaged(event){
    const node=event.target.closest?.('[data-managed-by]');
    if(!node)return;
    hideManaged();
    const hint=document.createElement('div');
    hint.id='managed-hint';hint.role='tooltip';
    const names=new Map(TopologyScene.resolve(state.scene,state.view).nodes.map(n=>[n.id,n.label]));
    const namesText=node.dataset.managedBy.split(',').map(id=>names.has(id)?names.get(id)+' ('+id+')':id).join('、');
    hint.textContent=(node.dataset.clusterId?'成员托管于 ':'托管于 ')+namesText;
    drawing.append(hint);
    const rect=node.getBoundingClientRect();
    hint.style.left=Math.max(6,Math.min(innerWidth-hint.offsetWidth-6,rect.left+(rect.width-hint.offsetWidth)/2))+'px';
    hint.style.top=(rect.top>hint.offsetHeight+12?rect.top-hint.offsetHeight-8:rect.bottom+8)+'px';
  }
  for(const type of ['pointerover','focusin'])drawing.addEventListener(type,e=>{showManaged(e);highlightChord(e);});
  for(const type of ['pointerout','focusout'])drawing.addEventListener(type,e=>{hideManaged();if(e.target.closest?.('[data-chord-node]'))clearChordHighlight();});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){hideManaged();clearChordHighlight();}
    if(drawing.contains(event.target)&&!editor?.enabled&&event.target.matches('.cluster-card,[data-exploded-layer]')&&['Enter',' '].includes(event.key)){
      event.preventDefault();event.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    }
  });
  drawing.addEventListener('click',event=>{
    if(editor?.enabled)return;
    const layerEl=event.target.closest?.('[data-exploded-layer],[data-layer-id]');
    if(layerEl&&activeProjection()==='exploded-25d'){
      const lid=layerEl.dataset.explodedLayer||layerEl.dataset.layerId;
      if(lid&&lid!==state.focusLayer){
        const keyboard=document.activeElement===layerEl;
        const selector=layerEl.matches('.exploded-callout')?'.exploded-callout':'.exploded-layer';
        const theme=layerEl.closest('.topology-v2').dataset.theme;
        state.focusLayer=lid;
        render({preserveZoom:true});
        if(keyboard)drawing.querySelector(`svg[data-theme="${theme}"] ${selector}.is-focus`)?.focus({preventScroll:true});
      }
      return;
    }
    const card=event.target.closest?.('.cluster-card');
    if(!card)return;
    const cid=card.dataset.clusterId;
    if(!cid)return;
    state.expandedClusters.add(cid);
    render({preserveZoom:true});
    q('#cluster-actions button')?.focus({preventScroll:true});
  });
  q('#theme').addEventListener('click',()=>{
    state.theme=state.theme==='light'?'dark':'light';
    if(state.theme==='dark'&&activePreset()==='risograph-duotone')notify('孔版印刷双专色仅限浅色纸底，画布已自动保持浅色。');
    render({preserveZoom:true});
  });
  q('#icon-palette').addEventListener('change',event=>editor.setPalette(event.target.value));
  q('#style-preset')?.addEventListener('change',event=>{
    const preset=event.target.value;
    state.expandedClusters.clear();
    editor.setStylePreset(preset);
    if(state.theme==='dark'&&preset==='risograph-duotone')notify('孔版印刷双专色仅限浅色纸底，画布已自动保持浅色。');
  });
  q('#projection-mode')?.addEventListener('change',event=>{
    editor.setProjectionMode(event.target.value);
  });
  q('#routing-mode')?.addEventListener('change',event=>editor.setRoutingMode(event.target.value));
  q('#cluster-toggle')?.addEventListener('click',()=>{
    state.expandedClusters.clear();
    editor.setAutoCluster(!activeCluster());
  });
  q('#isa101-toggle')?.addEventListener('click',()=>editor.setIsa101(!activeIsa101()));
  q('#compare').addEventListener('click',()=>{state.compare=!state.compare;render()});
  q('#view-controls').addEventListener('click',event=>{const button=event.target.closest('[data-view]');if(button){state.view=button.dataset.view;render()}});
  q('#flow-filter').addEventListener('change',event=>{state.flow=event.target.value;render()});
  q('#zoom-out')?.addEventListener('click',()=>{state.zoom=Math.max(0.35,Math.round((state.zoom===1?0.75:state.zoom-.15)*100)/100);applyZoom();updateHash();});
  q('#zoom-in').addEventListener('click',()=>{state.zoom=Math.min(1.75,Math.round((state.zoom===1?1.1:state.zoom+.15)*100)/100);applyZoom();updateHash();});
  q('#zoom-fit').addEventListener('click',()=>{state.zoom=1;applyZoom();updateHash();});
  q('#fullscreen').addEventListener('click',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await drawing.requestFullscreen()}catch{notify('可以使用“放大”查看线路细节。')}});
  q('#play').addEventListener('click',()=>{
    if(state.playing){stopMotion();return}if(reduced.matches)return;
    drawing.querySelectorAll('svg.topology-v2').forEach(svg=>{svg.classList.add('is-playing');svg.unpauseAnimations?.();svg.querySelectorAll('animateMotion').forEach(a=>a.beginElement?.())});
    state.playing=true;q('#play').textContent='暂停 / 静态';q('#motion-status').textContent='演示播放 · 速度不代表实际流量';
  });
  q('#export-svg').addEventListener('click',()=>{download(state.scene.id+'-'+state.view+'-'+state.theme+'.svg','image/svg+xml;charset=utf-8',staticSvg());notify('已生成当前视图的静态 SVG（含导出防丢边补偿）。')});
  q('#export-json').addEventListener('click',()=>{editor.check();download(state.scene.id+'-model.json','application/json;charset=utf-8',JSON.stringify(state.scene,null,2));notify('已生成含当前修改的模型 JSON。')});
  q('#save-html').addEventListener('click',()=>{
    editor.cancelGesture();editor.check();
    const copy=document.documentElement.cloneNode(true),viewState={
      scene:state.scene.id,view:state.view,theme:state.theme,flow:state.flow,
      ...(state.compare?{compare:true}:{}),
      ...(activePreset()!=='precision-disc'?{preset:activePreset()}:{}),
      ...(activeProjection()!=='topology'?{projection:activeProjection()}:{}),
      ...(state.focusLayer&&activeProjection()==='exploded-25d'?{focusLayer:state.focusLayer}:{}),
      ...(activeIsa101()?{isa101:true}:{}),
      ...(activeRouting()!=='curated'?{routing:activeRouting()}:{}),
      ...(state.scene.auto_cluster!=null?{cluster:activeCluster()}:{}),
      ...(state.hiddenPlanes.size?{hiddenPlanes:[...state.hiddenPlanes]}:{}),
      ...(state.expandedClusters.size?{expandedClusters:[...state.expandedClusters]}:{}),
      ...(state.planeMode!=='hide'?{planeMode:state.planeMode}:{}),
      ...(workbench?workbench.viewState():{})
    };
    const bundle=JSON.stringify({scenes,assets,viewState}).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    copy.querySelector('#design-data').textContent=bundle;copy.querySelector('#drawing').replaceChildren();copy.querySelector('#toast').textContent='';
    copy.querySelector('#legend-detail').replaceChildren();
    copy.querySelector('#cluster-actions').replaceChildren();
    copy.querySelector('#plane-bar')?.replaceChildren();
    copy.querySelector('#c4-breadcrumbs')?.replaceChildren();
    copy.querySelector('#c4-breadcrumbs').hidden=true;
    copy.querySelector('#wb-minimap')?.remove();
    const wbDrawerCopy=copy.querySelector('#workbench-drawer');if(wbDrawerCopy){wbDrawerCopy.hidden=true;wbDrawerCopy.querySelector('#wb-body')?.replaceChildren();}
    copy.querySelector('#canvas-stage')?.classList.remove('has-drawer');
    copy.querySelector('#editor-tools').hidden=true;
    copy.querySelector('#editor-hint').hidden=true;
    copy.querySelector('#editor-selection').replaceChildren();
    copy.querySelector('#related-edges').replaceChildren();
    copy.querySelector('#import-json').removeAttribute('value');
    download(state.scene.id+'-editable.html','text/html;charset=utf-8','<!doctype html>\n'+copy.outerHTML);
    notify('已生成可编辑 HTML；保存文件后，重新打开可继续编辑。');
  });
  q('#import-model').addEventListener('click',()=>q('#import-json').click());
  q('#import-json').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    try{
      if(file.size>5*1024*1024)throw Error('模型文件超过 5MB，请选择较小的 V2/V3 场景 JSON。');
      const model=TopologyEdit.validateImport(JSON.parse(await file.text())),index=scenes.findIndex(s=>s.id===model.id);
      // Resolve every view before changing the workbook or its undo history.
      for(const view of ['overview',...(model.views?.engineering?['engineering']:[])]){
        TopologyScene.render(model,{assets,view,theme:state.theme,motion:false,embedFonts:false});
      }
      editor.cancelGesture();
      if(index<0){scenes.push(model);initial.set(model.id,TopologyEdit.clone(model));
        const button=document.createElement('button');button.className='scene-tab';button.dataset.scene=model.id;
        const label=document.createElement('span');label.className='nav-title';label.textContent=model.family||model.name||model.id;button.append(label);q('#scene-nav').append(button);
      }else{
        scenes[index]=model;
        const tab=[...document.querySelectorAll('.scene-tab')].find(b=>b.dataset.scene===model.id);
        tab.querySelector('.nav-title').textContent=model.family||model.name||model.id;
        if(tab.querySelector('small'))tab.querySelector('small').textContent=model.name||model.id;
      }
      state.scene=model;state.focusLayer='';state.view='overview';state.flow=model.default_flow||'all';state.hiddenPlanes.clear();state.planeMode='hide';workbench?.resetScene();initial.set(model.id,TopologyEdit.clone(model));editor.loaded();render();notify('已导入模型，可点击“编辑”继续修改。');
    }catch(error){notify('导入失败：'+error.message)}finally{event.target.value='';}
  });
  q('#export-png').addEventListener('click',async()=>{
    const filename=state.scene.id+'-'+state.view+'-'+state.theme+'.png';
    const svg=staticSvg(),image=new Image(),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
    await document.fonts.ready;
    image.onload=()=>{try{const c=document.createElement('canvas');c.width=image.naturalWidth;c.height=image.naturalHeight;c.getContext('2d').drawImage(image,0,0,c.width,c.height);c.toBlob(blob=>{if(blob){download(filename,'image/png',blob);notify('已生成当前视图的静态 PNG（含导出防丢边补偿）。')}else notify('PNG 生成失败，请先导出 SVG。')},'image/png')}catch(error){notify('PNG 生成失败：'+error.message)}finally{URL.revokeObjectURL(url)}};
    image.onerror=()=>{URL.revokeObjectURL(url);notify('PNG 图形加载失败，请导出 SVG。')};image.src=url;
  });
  reduced.addEventListener?.('change',render);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMotion()});
  editor=TopologyEditor.create({drawing,scene:()=>state.scene,view:()=>state.view,theme:()=>state.theme,assets,
    replace:scene=>{const index=scenes.findIndex(s=>s.id===scene.id);scenes[index]=scene;state.scene=scene;},
    filtered:()=>state.hiddenPlanes.size>0||state.flow!=='all'||activeRouting()!=='curated'||activeCluster()||activeProjection()!=='topology',
    filterKey:()=>[state.flow,state.planeMode,activeRouting(),activeCluster(),activeProjection(),state.focusLayer,...state.hiddenPlanes,...state.expandedClusters].join(','),
    setView:view=>{state.view=view;},singleView:()=>{state.compare=false;},
    restoreInitial:()=>{const scene=TopologyEdit.clone(initial.get(state.scene.id));scenes[scenes.findIndex(s=>s.id===scene.id)]=scene;state.scene=scene;},
    render:()=>render({preserveZoom:true}),notify});
  workbench=window.TopologyWorkbench?window.TopologyWorkbench.create({drawing,state,assets,initial,params,editor,notify,download,updateHash,render}):null;
  window.sampleBook={state,scenes,assets,render,selectScene,staticSvg,editor,workbench};
  render({preserveZoom:state.zoom!==1});
})();
