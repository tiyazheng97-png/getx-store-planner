/* The entrance walk is clipped to the clear, straight section of actual circulation. */
(function(root) {
  'use strict';
  const eps=1e-5;
  const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
  const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const mix=(a,b,t)=>a+(b-a)*t;
  const vectorMix=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
  const inward={south:[0,1],east:[-1,0],north:[0,-1],west:[1,0]};

  function entryWalk(layout) {
    const door=layout?.entrance;
    if (!door) return null;
    const [nx,ny]=inward[door.side || 'south'] || [];
    if (!Number.isFinite(nx)) return null;
    const tx=ny,ty=-nx;
    const mx=(door.x+(door.x2 ?? door.x+door.w))/2,my=(door.y+(door.y2 ?? door.y))/2;
    function span(r,dx,dy) {
      const a=(r.x-mx)*dx+(r.y-my)*dy,b=a+r.w*dx+r.d*dy;
      return [Math.min(a,b),Math.max(a,b)];
    }
    const boxes=(layout.zones || []).filter(r=>r.kind==='aisle' || r.kind==='passage').map(r=>({
      kind:r.kind,n:span(r,nx,ny),t:span(r,tx,ty)
    }));
    // A surveyed entrance can lead through a measured connector before reaching a
    // main aisle that runs across the door or starts beyond a column.
    const atDoor=boxes.filter(r=>r.n[0]<eps && r.n[1]>eps)
      .map(r=>[Math.max(-door.w/2,r.t[0]),Math.min(door.w/2,r.t[1])])
      .filter(([a,b])=>b>a+eps).sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]));
    if (!atDoor.length) return null;
    const [a,b]=atDoor[0],cross=(a+b)/2,radius=Math.min(.18,(b-a)*.3);
    const stages=boxes.filter(r=>r.t[0]<=cross-radius+eps && r.t[1]>=cross+radius-eps)
      .map(r=>r.n).sort((a,b)=>a[0]-b[0]);
    let limit=0;
    for (const [lo,hi] of stages) {
      if (lo>limit+eps) break;
      limit=Math.max(limit,hi);
    }
    for (const r of layout.boxes || []) {
      if (!['obstacle','partition','desk','chair','equipment','sofa','shelf','table'].includes(r.kind)) continue;
      const t=span(r,tx,ty), n=span(r,nx,ny);
      if (t[0]<cross+radius && t[1]>cross-radius && n[1]>0) limit=Math.min(limit,Math.max(0,n[0]));
    }
    if (limit<=eps) return null;
    const x=mx+tx*cross,y=my+ty*cross;
    // A re-entrant entrance can face another part of the measured envelope. Shorten the
    // exterior approach if the opposite wall is close instead of placing the eye through it.
    let outside=.38;
    const fp=layout.footprint || [];
    for (let i=0;i<fp.length;i++) {
      const p=fp[i],q=fp[(i+1)%fp.length];
      const ta=(p.x-x)*tx+(p.y-y)*ty,tb=(q.x-x)*tx+(q.y-y)*ty;
      const d=(p.x-x)*nx+(p.y-y)*ny;
      if (Math.min(ta,tb)<=0 && Math.max(ta,tb)>=0 && Math.abs((q.x-p.x)*nx+(q.y-p.y)*ny)<eps && d<-eps)
        outside=Math.min(outside,-d*.45);
    }
    return {x,y,nx,ny,outside,length:clamp(limit-Math.min(.23,limit*.4),0,6)};
  }

  function frame(t,bounds,aspect,walk) {
    const {min,max}=bounds;
    const cx=(min.x+max.x)/2,cz=(min.z+max.z)/2,eyeHeight=Math.min(1.58,max.y*.79);
    const scale=Math.max(max.x-min.x,max.z-min.z),mid=.43,approach=.68,threshold=.82;
    function overview(u) {
      const f=ease(u),fov=mix(6,37,f),pitch=mix(Math.PI/2-.00005,.67,f);
      const endYaw=Math.atan2(-walk.nx,walk.ny)-.43;
      const yaw=Math.atan2(Math.sin(endYaw),Math.cos(endYaw))*f;
      const sx=Math.sin(yaw),sz=Math.cos(yaw),co=Math.cos(pitch),si=Math.sin(pitch);
      const look=[cx,mix(0,Math.min(.95,max.y*.28),f),cz];
      const halfY=Math.tan(fov*Math.PI/360),halfX=halfY*aspect;
      let dist=1;
      for (const x of [min.x,max.x]) for (const y of [min.y,max.y]) for (const z of [min.z,max.z]) {
        const dx=x-look[0],dy=y-look[1],dz=z-look[2],along=sx*dx+sz*dz,toward=along*co+dy*si;
        dist=Math.max(dist,toward+Math.abs(sz*dx-sx*dz)/halfX,toward+Math.abs(dy*co-along*si)/halfY);
      }
      dist*=1.065;
      return {eye:[look[0]+sx*co*dist,look[1]+si*dist,look[2]+sz*co*dist],look,fov};
    }
    const at=(n,height)=>[walk.x+n*walk.nx,height,-walk.y-n*walk.ny];
    if (t<=mid) return overview(t/mid);
    const bird=overview(1), roof=Math.max(max.y+1.2,scale*.43),front=at(-walk.outside,roof);
    const ahead=Math.max(.4,walk.outside+Math.min(2.1,walk.length));
    const glance=at(-walk.outside+ahead,eyeHeight-.08);
    if (t<approach) {
      const u=ease((t-mid)/(approach-mid));
      return {eye:vectorMix(bird.eye,front,u),look:vectorMix(bird.look,glance,u),fov:mix(37,54,u)};
    }
    if (t<threshold) {
      const u=ease((t-approach)/(threshold-approach));
      return {eye:at(-walk.outside,mix(roof,eyeHeight,u)),look:glance,fov:mix(54,67,u)};
    }
    const n=mix(-walk.outside,walk.length,ease((t-threshold)/(1-threshold)));
    return {eye:at(n,eyeHeight),look:at(n+ahead,eyeHeight-.08),fov:67};
  }

  // After this point the manual tour leaves the assembled overview to walk inside.
  const overviewEnd=.73;
  function sequence(t,hasPartitions,canEnter=true) {
    const beginFurniture=hasPartitions ? .40 : .18,endFurniture=.68;
    const partitions=hasPartitions?ease((t-.14)/(beginFurniture-.14)):0;
    const furniture=ease((t-beginFurniture)/(endFurniture-beginFurniture));
    const camera=t<beginFurniture ? mix(.10,.43,ease(t/beginFurniture))
      : canEnter && t>overviewEnd ? mix(.43,1,(t-overviewEnd)/(1-overviewEnd)) : .43;
    const stage=t<.14?'原始户型':hasPartitions && t<beginFurniture?'新增隔断':
      t<beginFurniture?'原始户型':t<endFurniture?'桌椅与设备':t<=overviewEnd || !canEnter?'全店布局':'从入口入内';
    return {camera,partitions,furniture,stage};
  }

  // Keep the production materials and instance matrices intact. During assembly a
  // single world-space plane reveals complete rows from the entrance side of the
  // real footprint. Only the temporary materials used for this sweep are clipped.
  function assembly(T,layout,rooms,contents) {
    const [nx,ny]=inward[layout.entrance?.side || 'south'] || inward.south;
    const distances=layout.footprint.map(p=>nx*p.x+ny*p.y);
    const lo=Math.min(...distances)-.05,hi=Math.max(...distances)+.05;
    const plane=new T.Plane(new T.Vector3(-nx,0,ny),lo);
    const swapped=[],clones=new Map(),sourceOf=new Map();
    let clipped=false,previous=1,roomsVisible=true;
    rooms.userData.buildLayer='partitions';
    for(const group of contents)group.userData.buildLayer='furnishings';
    function prepare() {
      function clone(mat) {
        if (!clones.has(mat)) {
          const preview=mat.clone();preview.clippingPlanes=[plane];preview.clipShadows=true;
          clones.set(mat,preview);sourceOf.set(preview,mat);
        }
        return clones.get(mat);
      }
      for(const group of contents)group.traverse(obj=>{
        if(!obj.material)return;
        const original=obj.material;
        swapped.push({obj,original,preview:Array.isArray(original)?original.map(clone):clone(original)});
      });
    }
    function apply(state) {
      const f=state?.furniture ?? 1,showRooms=!state || state.partitions>0;
      if(f===previous && showRooms===roomsVisible)return false;
      const sweep=f>0 && f<1;
      if(sweep && !swapped.length)prepare();
      if(clipped!==sweep)for(const entry of swapped)entry.obj.material=sweep?entry.preview:entry.original;
      previous=f;clipped=sweep;roomsVisible=showRooms;rooms.visible=showRooms;
      for(const g of contents)g.visible=f>0;
      plane.constant=mix(lo,hi,f);return true;
    }
    function restoreExport(obj) {
      if(obj.userData.buildLayer)obj.visible=true;
      if(Array.isArray(obj.material))obj.material=obj.material.map(m=>sourceOf.get(m) || m);
      else if(sourceOf.has(obj.material))obj.material=sourceOf.get(obj.material);
    }
    return {apply,restoreExport,dispose(){apply(null);clones.forEach(m=>m.dispose());}};
  }

  function mount(host,getScene) {
    if (!host) return {setAvailable(){},review:()=>false,play:()=>false,pause(){},resume:()=>false,stop(){},destroy(){}};
    const doc=host.ownerDocument;
    function node(tag,cls,txt) {const v=doc.createElement(tag);if(cls)v.className=cls;if(txt)v.textContent=txt;return v;}
    function button(text,action) {const b=node('button','button light',text);b.type='button';b.onclick=action;return b;}
    const bar=node('div','space-tour-bar');
    const tools=node('div','space-review-tools');
    const wide=button('宽屏查看',()=>wideView(!expanded));
    wide.setAttribute('aria-expanded','false');
    const select=node('select','space-review-select');select.setAttribute('aria-label','选择实物近景');
    select.onchange=()=>{if(select.value){getScene()?.focusType(select.value);select.value='';}};
    const curtain=button('合上门帘',()=>{const next=curtain.dataset.open==='1'?0:1;if(getScene()?.setCurtain(next))curtainLabel(next);});
    curtain.classList.add('space-review-curtain');curtain.hidden=true;
    function curtainLabel(amount){const open=amount>=.5;curtain.dataset.open=open?'1':'0';curtain.textContent=open?'合上门帘':'拉开门帘';curtain.setAttribute('aria-pressed',String(!open));}
    function focusChange(event){if(event.detail.scene===getScene()){curtain.hidden=event.detail.key!=='V';curtainLabel(event.detail.openness);}}
    doc.addEventListener('planner-space-focus',focusChange);
    tools.append(select,curtain,wide);
    let expanded=false,priorFocus,priorScroll=0;
    const drawing=host.closest('.drawing');
    function wideView(enable){
      if(!drawing || expanded===enable)return;
      expanded=enable;drawing.classList.toggle('space-review-expanded',enable);
      doc.body.classList.toggle('space-review-open',enable);
      wide.setAttribute('aria-expanded',String(enable));wide.textContent=enable?'退出宽屏':'宽屏查看';
      if(enable){priorFocus=doc.activeElement;priorScroll=doc.defaultView.scrollY;wide.focus({preventScroll:true});}
      else {priorFocus?.focus?.({preventScroll:true});doc.defaultView.scrollTo({top:priorScroll,behavior:'instant'});}
      getScene()?.resize();
    }
    function wideKeys(e){
      if(!expanded)return;
      if(e.key==='Escape'){e.preventDefault();wideView(false);return;}
      if(e.key==='Tab'){
        const all=Array.from(drawing.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled),[tabindex="0"]')).filter(n=>n.getClientRects().length);
        if(!all.length)return;
        if(e.shiftKey && doc.activeElement===all[0]){e.preventDefault();all.at(-1).focus();}
        else if(!e.shiftKey && doc.activeElement===all.at(-1)){e.preventDefault();all[0].focus();}
      }
    }
    doc.addEventListener('keydown',wideKeys);

    bar.append(tools);
    const controls=node('div','space-tour-controls'),line=node('div','space-tour-line');
    const range=node('input','space-tour-range');range.type='range';range.min=0;range.max=100;range.step=1;
    range.setAttribute('aria-label','空间导览进度');
    const heading=node('strong'),readout=node('output','space-tour-readout');
    readout.setAttribute('aria-live','off');
    let choicesKey=null,current,available=false,canEnter=false,hasPartitions=false,mode=null;
    let value=0,animation=0,playing=false,lastFrame=null,scrub=0,scrubTarget=0;
    let automaticBuild=false;
    const sceneTime=t=>automaticBuild?t*overviewEnd:t;
    function progress(value) {
      const stage=mode==='build'?sequence(sceneTime(value),hasPartitions,canEnter).stage:
        mode==='review'?(value<.15?'全店剖面':value<.47?'局部建筑线稿':value<.64?'线稿转实景':value<.82 && canEnter?'面向入口':canEnter?'走进门店':'实景局部'):
        value===0?'平面俯视':value<.43?'墙体升起':value<.68?'全店至入口':value<.82?'入口视角':'步入室内';
      const n=Math.round(value*100),text=stage+' · '+n+'%';
      if(readout.textContent!==text){range.value=String(n);range.setAttribute('aria-valuetext',n+'%，'+stage);readout.textContent=text;}
    }
    function show() {
      controls.hidden=!mode;
      bar.classList.toggle('space-tour-secondary',!!mode);
      doc.getElementById('play-build')?.setAttribute('aria-expanded',String(mode==='build'));
      if(!mode)return;
      const building=mode==='build';heading.textContent=building?'布局生成过程':mode==='review'?'线稿漫游':'空间导览';
      range.setAttribute('aria-label',building?'布局生成进度':mode==='review'?'线稿漫游进度':'空间导览进度');
      hint.hidden=mode!=='review';
      playback.hidden=!building;exit.textContent=automaticBuild?'跳过动画':building?'退出演示':mode==='review'?'退出漫游':'退出导览';
      const stages=building?[['空户型',0],...(hasPartitions?[['新增隔断',.40]]:[]),['桌椅设备',.69],...(canEnter&&!automaticBuild?[['室内',1]]:[])]
        :mode==='review'?[['全店线稿',0],['审图近景',.42],['实景局部',.64],...(canEnter?[['入口',.82],['室内',1]]:[])]:[['俯视',0],['全店',.43],['入口',.82],['室内',1]];
      marks.replaceChildren(...stages.map(([name,t])=>button(name,()=>seek(automaticBuild?t/overviewEnd:t))));
      progress(value);playLabel();
    }
    function playLabel(){playback.textContent=playing?'暂停':value>=1?'重新播放':'继续播放';}
    function pause(){
      if(animation)doc.defaultView.cancelAnimationFrame(animation);
      animation=0;playing=false;playLabel();
    }
    function setValue(t) {
      if(!getScene()?.setTour(sceneTime(t),mode))return false;
      value=t;progress(t);return true;
    }
    function cancelScrub(){if(scrub)doc.defaultView.cancelAnimationFrame(scrub);scrub=0;scrubTarget=value;}
    function seek(t){cancelScrub();pause();setValue(t);playLabel();}
    function scrollReview(event){
      if(mode!=='review' || event.detail.scene!==getScene())return;
      const proposed=clamp((scrub?scrubTarget:value)+event.detail.delta,0,1);
      if(Math.abs(proposed-(scrub?scrubTarget:value))<.0001)return;
      event.preventDefault();
      if(doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches){seek(proposed);return;}
      scrubTarget=proposed;if(scrub)return;
      let last=doc.defaultView.performance.now();
      function tick(now){
        const delta=scrubTarget-value,k=1-Math.exp(-Math.max(12,now-last)/75);last=now;
        if(mode!=='review' || Math.abs(delta)<.0006){scrub=0;if(mode==='review')setValue(scrubTarget);return;}
        setValue(value+delta*k);scrub=doc.defaultView.requestAnimationFrame(tick);
      }
      scrub=doc.defaultView.requestAnimationFrame(tick);
    }
    doc.addEventListener('planner-space-tour-scroll',scrollReview);
    function advance(now){
      animation=0;
      if(!playing || !mode)return;
      const elapsed=lastFrame==null?0:Math.max(0,now-lastFrame);
      lastFrame=now;
      // On first use WebGL can spend a frame compiling materials. Keep the next build stage visible.
      const step=automaticBuild?Math.min(elapsed,200)/5100:elapsed/14000;
      const t=Math.min(1,value+step);
      if(!setValue(t)){stop();return;}
      if(t===1){
        if(automaticBuild)getScene().reset(true);
        else pause();
        return;
      }
      animation=doc.defaultView.requestAnimationFrame(advance);
    }
    function resume() {
      if(mode!=='build' || !available)return false;
      if(playing)return true;
      if(value>=1 && !setValue(0))return false;
      lastFrame=null;
      playing=true;playLabel();animation=doc.defaultView.requestAnimationFrame(advance);return true;
    }
    function start(kind,automatic=false){
      if(!available || kind==='tour' && !canEnter || !getScene()?.setTour(0,kind))return false;
      cancelScrub();pause();automaticBuild=automatic;mode=kind;value=0;show();return true;
    }
    function play(layout,options={}){
      if(options.automatic && doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return false;
      if(layout && layout!==current || !start('build',options.automatic===true))return false;
      return resume();
    }
    function review(){return start('review');}
    function stopped(){cancelScrub();pause();automaticBuild=false;mode=null;show();}
    function stop(){getScene()?.setTour(null);if(mode || playing)stopped();}
    const playback=button('暂停',()=>playing?pause():resume());
    const exit=button('退出演示',()=>{stop();doc.getElementById('play-build')?.focus();});
    line.append(heading,readout,playback,exit);
    const marks=node('div','space-tour-marks');
    range.oninput=()=>seek(range.valueAsNumber/100);
    const hint=node('span','space-review-hint','在画面内滚动或左右滑动，沿原路进退。');
    controls.append(line,range,marks,hint);
    controls.addEventListener('keydown',e=>{if(e.key==='Escape' && !expanded){e.preventDefault();exit.click();}});
    host.classList.add('space-tour');host.append(controls,bar);show();host.hidden=true;
    const onEnd=e=>{if(e.detail===getScene())stopped();};
    const onHidden=()=>{if(doc.hidden && playing){if(automaticBuild)stop();else pause();}};
    // Let the first orbit or zoom gesture take the model directly out of the reveal.
    const takeControl=event=>{if(automaticBuild && event.target.closest('#scene, #rotate'))stop();};
    drawing?.addEventListener('pointerdown',takeControl,true);
    drawing?.addEventListener('click',takeControl,true);
    drawing?.addEventListener('wheel',takeControl,{capture:true,passive:true});
    doc.addEventListener('planner-space-tour-end',onEnd);doc.addEventListener('visibilitychange',onHidden);
    const capability=e=>{if(e.detail.scene===getScene())host.hidden=!available || !e.detail.ready;};
    doc.addEventListener('planner-space-tour-capability',capability);
    return {play,review,pause,resume,stop,setAvailable(hasScene,layout) {
      const enabled=!!(hasScene && layout?.ok);available=enabled;
      if (!enabled || current!==layout)stop();
      if(current!==layout){canEnter=!!entryWalk(layout);hasPartitions=!!layout?.boxes?.some(b=>b.kind==='partition');}
      if(!enabled)wideView(false);
      const choices=enabled?getScene()?.getFocusTypes?.() || []:[];
      const key=choices.join('/');
      if(current!==layout || key!==choicesKey){
        choicesKey=key;
        const placeholder=node('option','', '选择实物近景');placeholder.value='';
        select.replaceChildren(placeholder);
        const styles=new Set(choices);
        const entries=[['lounge','休息与服务区'],['loungeDoor','休息区隔墙和门'],['service','设备柜与电器'],['wasteBin','内嵌垃圾桶'],['A','A · 观景桌'],['B','B · 沉浸桌'],['V','V · 拱帘席'],['R','包间内工位']];
        for(const [key,label] of entries)if(styles.has(key)){
          const opt=node('option','',label);opt.value=key;select.append(opt);
        }
        select.hidden=select.length<2;
      }
      current=layout;host.hidden=!enabled;
    },destroy(){wideView(false);drawing?.removeEventListener('pointerdown',takeControl,true);drawing?.removeEventListener('click',takeControl,true);drawing?.removeEventListener('wheel',takeControl,true);doc.removeEventListener('planner-space-focus',focusChange);doc.removeEventListener('planner-space-tour-scroll',scrollReview);doc.removeEventListener('keydown',wideKeys);doc.removeEventListener('planner-space-tour-end',onEnd);doc.removeEventListener('planner-space-tour-capability',capability);doc.removeEventListener('visibilitychange',onHidden);stop();host.replaceChildren();}};
  }
  const api={mount,entryWalk,frame,sequence,assembly};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.PlannerSpaceTour=Object.freeze(api);
})(typeof window==='undefined'?globalThis:window);
