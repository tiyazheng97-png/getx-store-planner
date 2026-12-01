// An empty shell and an operating brief are the only inputs to a new design.
(function(root) {
  'use strict';
  const examples={
    jinan:{title:'济南原始开间',file:'jinan-shell.png',note:'左下入口，右侧和远端临窗。门窗净宽及柱截面待复测。'},
    'jinan-new':{title:'济南双窗户型',file:'jinan-new-shell.png',note:'主跨 12.596 m，两处凸窗、下部固定隔墙、A–E 柱位和卫生间均已录入。'},
    beijing:{title:'北京原始开间',file:'beijing-shell-preview.webp',note:'门窗和柱位含估算值。'}
  };
  const newJinanBrief={target:50,window:10,immersive:24,vip:8,single:3,double:1,triple:1};
  const round=n=>Math.round(n*1000)/1000;
  function pendingDoor(survey,result) {
    const outline=survey.outline,hint=result.entranceHint,doorWidth=1.2;
    const candidates=[];
    outline.forEach((a,edge)=>{
      const b=outline[(edge+1)%outline.length],length=Math.hypot(b.x-a.x,b.y-a.y);
      if(length<doorWidth)return;
      const dx=(b.x-a.x)/length,dy=(b.y-a.y)/length;
      let preferred=length/2;
      const raw=result.outline;
      if(edge===hint?.edge && hint.point && raw?.[edge]){
        const p=raw[edge],q=raw[(edge+1)%raw.length],x=q.x-p.x,y=q.y-p.y;
        preferred=length*((hint.point.x-p.x)*x+(hint.point.y-p.y)*y)/(x*x+y*y);
      }
      const blocked=survey.windows.filter(w=>w.edge===edge).map(w=>[w.offset,w.offset+w.w]);
      for(const o of survey.obstacles){
        const xs=[o.x,o.x+o.w],ys=[o.y,o.y+o.d];
        if(dx && a.y>=ys[0] && a.y<=ys[1])blocked.push(xs.map(x=>(x-a.x)*dx).sort((v,w)=>v-w));
        if(dy && a.x>=xs[0] && a.x<=xs[1])blocked.push(ys.map(y=>(y-a.y)*dy).sort((v,w)=>v-w));
      }
      let from=0;
      for(const [start,end] of [...blocked.sort((u,v)=>u[0]-v[0]),[length,length]]){
        const until=Math.min(length,start);
        if(until-from>=doorWidth){
          const offset=Math.max(from,Math.min(until-doorWidth,preferred-doorWidth/2));
          candidates.push({edge,offset:round(offset),width:doorWidth,hinted:edge===hint?.edge,bottom:dx>0,length,
            delta:Math.abs(offset+doorWidth/2-preferred)});
        }
        from=Math.max(from,end);
      }
    });
    candidates.sort((a,b)=>Number(b.hinted)-Number(a.hinted) || Number(b.bottom)-Number(a.bottom) || b.length-a.length || a.delta-b.delta);
    if(!candidates.length)throw Error('外墙上未找到可以暂设入口的连续净宽，请提供标有入口的原图。');
    const {edge,offset,width}=candidates[0];return {edge,offset,width};
  }
  function readShell(result,knownArea,name) {
    const shell=result.survey;
    const notes=[...new Set((result.warnings || []).filter(s=>typeof s==='string'))];
    if(!shell) {
      const points=result.outline;
      if(!Array.isArray(points)||points.length<4)throw Error('未能读出闭合的直角外框。请换一张正对纸面、外框更清晰的原图。');
      if(!(knownArea>=4 && knownArea<=1600))throw Error('轮廓已读出。请补充这张图的套内轮廓面积，系统会换算比例并继续排座。');
      throw Error('当前标注与轮廓未能建立有效比例，请核对图上尺寸或提供完整原图。');
    }
    const survey={...shell,name,windows:shell.windows||[],obstacles:shell.obstacles||[]};
    if(shell.note)notes.unshift(shell.note);
    if(!survey.entrance){
      survey.entrance=pendingDoor(survey,result);
      const inferredFromLabel=survey.entrance.edge===result.entranceHint?.edge;
      notes.push((inferredFromLabel?'按图中入口文字暂定位置，位于墙 ':'图中未读出入口，暂选外墙的空闲墙段试排，位于墙 ')+(survey.entrance.edge+1)+'。假设门洞宽 1.20 m，真实入口会影响可达席数。');
    }
    if(!survey.windows.length)notes.push('未识别的窗段不分配观景席。');
    survey.note=notes.join(' ');
    if(!PlannerSurveyEditor.isValid(survey,3))throw Error('识别出的墙边、开口或柱位无法组成有效开间。请提供完整清晰的正投影原图。');
    return survey;
  }
  const furnitureKeys=['deskW','deskD','deskH','chairW','chairD','chairH','occupiedDepth'];
  const engine=typeof module!=='undefined' && module.exports?require('./engine.js'):root.PlannerEngine;
  function betterLayout(candidate,current,params) {
    if(!current || candidate.ok!==current.ok)return !current || candidate.ok;
    if(!candidate.ok)return false;
    const requirements=engine.compareRequirements(candidate,current,params);
    if(requirements)return requirements>0;
    const target=params.seatTarget;
    if((candidate.seats>=target)!==(current.seats>=target))return candidate.seats>=target;
    if((candidate.seatMixSummary?.A?.target!=null || candidate.seatMixSummary?.B?.target!=null) &&
      candidate.seats<target && candidate.seats!==current.seats)return candidate.seats>current.seats;
    const a=candidate.districtScore??candidate.seats,b=current.districtScore??current.seats;
    const difference=a-b+engine.compareQuiet(candidate,current);
    return difference!==0?difference>0:candidate.seats>current.seats;
  }
  // Surveyed plans use the reference-style generator first (seconds instead of
  // minutes); the exhaustive engine remains the fallback.
  const styleLayout=typeof module!=='undefined' && module.exports?(()=>{try{return require('./style-layout.js');}catch(e){return null;}})():root.PlannerStyleLayout;
  function withStyle(generate){
    return input=>{
      if(input.survey && input.layoutEngine!=='classic' && styleLayout){
        try{const plan=styleLayout.generate(input);if(plan && plan.ok && plan.seats>0)return plan;}
        catch(error){if(typeof console!=='undefined')console.warn('style layout failed',error);}
      }
      return generate(input);
    };
  }
  function compare(params,desks,generate,onDesk=()=>{}) {
    generate=withStyle(generate);
    let best=null;
    const trials=[];
    for(const choice of desks) {
      let bestForDesk;
      const allowCompact=choice.allowCompact && params.roomCounts?.single>0 && params.roomSpecs?.single?.width==null;
      for(const mode of allowCompact?['standard','compact']:['standard']){
        onDesk(choice.name+(allowCompact?(mode==='compact'?' · 紧凑单人间':' · 标准单人间'):''));
        const sizes={singleRoomSizing:mode};
        for(const key of furnitureKeys)if((choice[key]??params[key])!=null)sizes[key]=choice[key]??params[key];
        const layout=generate({...params,...sizes});
        if(betterLayout(layout,bestForDesk?.layout,params))
          bestForDesk={sizes,layout,name:choice.name};
        // Style layouts size rooms themselves; a compact pass would repeat them.
        if(layout?.styleLayout)break;
      }
      const {layout,sizes}=bestForDesk;
      trials.push({sizes,name:choice.name,ok:layout.ok,seats:layout.seats,openSeats:layout.openSeats,roomSeats:layout.roomSeats,errors:layout.errors});
      // Existing furniture wins capacity ties. For a given desk the standard room wins ties.
      if(betterLayout(layout,best?.layout,params))best=bestForDesk;
    }
    return {...best,trials};
  }
  function solve(params,desks,onDesk,signal) {
    if(location.protocol==='file:' || typeof Worker!=='function')return (async()=>{
      const trials=[];let best=null;
      for(const desk of desks){
        onDesk(desk.name);
        await new Promise(resolve=>setTimeout(resolve,20));
        if(signal.aborted)throw new DOMException('已取消','AbortError');
        const run=compare(params,[desk],PlannerEngine.generate);
        trials.push(...run.trials);
        if(betterLayout(run.layout,best?.layout,params))best=run;
      }
      return {...best,trials};
    })();
    return new Promise((resolve,reject)=>{
      const worker=new Worker('auto-worker.js');
      const close=()=>{worker.terminate();signal.removeEventListener('abort',abort);};
      const abort=()=>{close();reject(new DOMException('已取消','AbortError'));};
      if(signal.aborted){abort();return;}
      signal.addEventListener('abort',abort,{once:true});
      worker.onerror=e=>{close();reject(Error(e.message || '排座计算未完成，请重新生成。'));};
      worker.onmessage=({data})=>{
        if(data.stage){onDesk(data.stage);return;}
        close();if(data.error)reject(Error(data.error));else resolve(data.result);
      };
      worker.postMessage({params,desks});
    });
  }
  async function recognize(source,knownArea,signal) {
    const {file,image}=source,photo=new Image();photo.src=image;await photo.decode();
    signal.throwIfAborted();
    if(location.protocol!=='file:'){
      const matched=PlannerSurveyPixels.matchDrawing(photo);
      if(matched)return matched;
    }
    if(await root.PlannerService.available('recognize',signal)){
      const headers={'Content-Type':file.type || 'application/octet-stream'};
      if(knownArea>0)headers['X-Floor-Area-M2']=String(knownArea);
      let response;
      try{response=await fetch(root.PlannerService.endpoint('recognize'),{method:'POST',body:file,headers,signal});}
      catch{signal.throwIfAborted();}
      if(response?.headers.get('content-type')?.includes('application/json') &&
         ![404,405,501,502,503,504].includes(response.status)){
        const result=await response.json();
        if(!response.ok)throw Error(result.error?.message || result.error || '图纸识别出错。');
        return result;
      }
    }
    signal.throwIfAborted();
    if(source.ocrTexts===undefined){
      try{source.ocrTexts=await root.PlannerBrowserOcr.recognize(photo,signal);}
      catch{signal.throwIfAborted();source.ocrTexts=null;}
    }
    signal.throwIfAborted();
    return PlannerSurveyPixels.read(photo,knownArea,source.ocrTexts);
  }
  function mount({onResult,onInvalidate}) {
    const $=id=>document.getElementById(id);
    const form=$('auto-design'), status=$('brief-status'), go=$('auto-generate');
    let source=null, controller=null, thumbUrl='', job=0, reflowTimer, reflowArmed=false, liveSubmit=false;
    const measurementIds={deskW:'desk-w',deskD:'desk-d',deskH:'desk-h',chairW:'chair-w',chairD:'chair-d',chairH:'chair-h',wheelDiameter:'wheel',total:'desk-total'};
    const sizesKey='getx-measured-furniture-v1';
    const measured=PlannerMeasurements.profile;
    const sizePanel=$('brief-desk-size');
    const restInventory=PlannerRestInventory.mount($('brief-rest-inventory'));
    const sizeField=key=>$('brief-'+measurementIds[key]);
    function validateDepth(){
      const total=sizeField('total'),left=total.valueAsNumber-sizeField('deskD').valueAsNumber;
      const narrow=left<sizeField('chairD').valueAsNumber,deep=left>4000;
      total.setCustomValidity(narrow?'就坐总进深至少要容下桌深和椅深。':deep?'桌沿到椅背的进深最大为 4000 mm。':'');
      return !narrow && !deep;
    }
    function getMeasurements(){
      const mm=Object.fromEntries(Object.keys(measurementIds).map(key=>[key,sizeField(key).valueAsNumber]));
      const {total,...furniture}=mm;
      return Object.fromEntries([...Object.entries(furniture),['occupiedDepth',total-mm.deskD]].filter(([,n])=>Number.isFinite(n)).map(([key,n])=>[key,n/1000]));
    }
    const roomCounts=()=>Object.fromEntries(['single','double','triple'].map(type=>[type,$('brief-'+type).valueAsNumber]));
    const roomEditor=PlannerRoomSpecs.mount($('brief-room-specs'),()=>({counts:roomCounts(),furniture:getMeasurements()}));
    const seatEditor=PlannerMeasurements.mountSeats($('brief-seat-specs'),getMeasurements);
    const loungeEditor=PlannerMeasurements.mountLounge($('brief-lounge-spec'));
    const diningSize=()=>restInventory.getDiningSize()||'small';
    $('brief-rest-inventory').addEventListener('dining-size-change',()=>loungeEditor.set(diningSize()));
    function setRoomSpecs(specs,counts) {
      if(counts)for(const [type,count] of Object.entries(counts))if($('brief-'+type))$('brief-'+type).value=count;
      roomEditor.set(specs);
    }
    function setFurniture(furniture){
      for(const key of Object.keys(measurementIds)){
        const value=key==='total'?furniture.deskD+(furniture.occupiedDepth??furniture.chairD+.1):furniture[key];
        if(Number.isFinite(value))sizeField(key).value=Math.round(value*1000);
        else if(key==='wheelDiameter')sizeField(key).value='';
      }
      if(Object.hasOwn(furniture,'seatSpecs'))seatEditor.set(furniture.seatSpecs);
      $('remember-status').textContent='';
      validateDepth();roomEditor.refresh();seatEditor.refresh();
    }
    function useMeasured(persist=false){
      setFurniture(measured);roomEditor.set(measured.roomSpecs);
      loungeEditor.set(diningSize(),PlannerMeasurements.defaultLounge(diningSize()));
      for(const [id,key] of [['main-aisle','aisleW'],['stowed-aisle','stowedPassage'],['row-aisle','rowPassage'],['chair-pull','chairPullback']])
        $('brief-'+id).value=Math.round(measured[key]*1000);
      restInventory.restoreMeasured(persist);
    }
    $('restore-measured').onclick=()=>{
      useMeasured(true);
      sizeField('deskW').dispatchEvent(new Event('input',{bubbles:true}));
      $('remember-status').textContent='已载入门店实测的桌椅、包间、休息区和通道参数。';
    };
    $('remember-sizes').onclick=()=>{
      validateDepth();
      for(const input of sizePanel.querySelectorAll('input'))if(!input.reportValidity())return;
      try {
        const dims=Object.fromEntries(Object.keys(measurementIds).map(key=>[key,sizeField(key).valueAsNumber]));
        localStorage.setItem(sizesKey,JSON.stringify({...dims,seatSpecs:seatEditor.read()}));
        $('remember-status').textContent='已记住，下次打开时使用。';
      }catch{$('remember-status').textContent='浏览器无法保存。本次仍可使用这组尺寸。';}
    };
    setFurniture(measured);roomEditor.set(measured.roomSpecs);loungeEditor.set(diningSize());
    try{
      const saved=JSON.parse(localStorage.getItem(sizesKey));
      if(saved && PlannerMeasurements.validSeats(saved.seatSpecs) && Object.keys(measurementIds).every(key=>key==='wheelDiameter' && saved[key]==null || Number.isFinite(saved[key]) && saved[key]>=Number(sizeField(key).min) && saved[key]<=Number(sizeField(key).max)) &&
        saved.total>=saved.deskD+saved.chairD && saved.total<=saved.deskD+4000){
        for(const key of Object.keys(measurementIds))sizeField(key).value=saved[key]??'';
        seatEditor.set(saved.seatSpecs);
        $('remember-status').textContent='已载入上次记住的尺寸。';
      }
    }catch{}
    validateDepth();roomEditor.refresh();
    const initialProgram=Object.fromEntries(Object.keys(newJinanBrief).map(id=>[id,$('brief-'+id).value]));
    const initialLounge=JSON.stringify(loungeEditor.read());
    const untouchedProgram=()=>Object.entries(initialProgram).every(([id,value])=>$('brief-'+id).value===value);
    const memo=$('source-note'),thumb=$('shell-thumb');
    function finishProgress(){
      delete form.dataset.generation;
      delete form.dataset.backgroundUpdate;
      form.removeAttribute('aria-busy');
    }
    function invalidate(){
      job++;clearTimeout(reflowTimer);controller?.abort();controller=null;
      finishProgress();
      go.disabled=!source;go.textContent='自动生成座位图';onInvalidate();
      status.textContent='';
    }
    form.addEventListener('cancel-generation',()=>{
      if(!controller)return;
      invalidate();
      status.textContent='本次生成已取消。';
    });
    function clearSource(){
      reflowArmed=false;
      if(thumbUrl)URL.revokeObjectURL(thumbUrl);thumbUrl='';source=null;
      thumb.hidden=true;thumb.removeAttribute('src');memo.textContent='';
      $('known-area').value='';$('known-area-field').hidden=true;
      $('shell-title').textContent='选择或拖入空开间图纸';$('shell-caption').textContent='PNG、JPG 或 WebP · 支持带尺寸的直角户型';
      invalidate();
    }
    function selectCase(city,asBuilt=false){
      const example=examples[city];
      if(!example)return;
      clearSource();$('shell-file').value='';source={city,asBuilt};
      thumb.src='references/'+example.file;thumb.hidden=false;
      $('shell-title').textContent=asBuilt?'济南实店 · 阶梯窗边界':example.title;
      $('shell-caption').textContent='点击更换图纸';
      memo.textContent=example.note;
      if(asBuilt)memo.textContent='按预约图计入远端四席所在的阶梯窗凸段。凸段可用深度待实测。';
      go.disabled=false;
    }
    function setJinanProgram(applyLounge=true){
      for(const [id,value] of Object.entries(newJinanBrief))$('brief-'+id).value=value;
      if(applyLounge){
        restInventory.setDiningSize('large',{persist:false});
        loungeEditor.set('large',PlannerMeasurements.defaultLounge('large'));
      }
      roomEditor.refresh();
    }
    function selectFile(file){
      clearSource();if(!file)return;
      if(!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>32*1024*1024){
        status.textContent='请选择 32 MB 内的 PNG、JPG 或 WebP 原始户型图。';return;
      }
      thumbUrl=URL.createObjectURL(file);source={file,image:thumbUrl};thumb.src=thumbUrl;thumb.hidden=false;
      $('shell-title').textContent=file.name;$('shell-caption').textContent='点击更换图纸';
      go.disabled=false;
      if(location.protocol==='file:')memo.textContent='双击“启动自动排座.command”可启用本机尺寸文字识别。';
    }
    $('shell-file').onchange=e=>selectFile(e.target.files[0]);
    const drop=$('shell-drop');
    drop.ondragover=e=>{e.preventDefault();drop.classList.add('is-dragging');};
    drop.ondragleave=()=>drop.classList.remove('is-dragging');
    drop.ondrop=e=>{e.preventDefault();drop.classList.remove('is-dragging');selectFile(e.dataTransfer.files[0]);};
    form.querySelectorAll('[data-shell]').forEach(b=>b.onclick=()=>{
      selectCase(b.dataset.shell);
      if(b.dataset.shell==='jinan-new')setJinanProgram();
    });
    const extraDevices=$('brief-extra-list');
    $('brief-add-device').onclick=()=>{
      const row=document.createElement('fieldset');row.className='brief-extra-device';
      for(const [key,title,defaultValue] of [['name','设备名称',''],['qty','数量',1],['w','宽（mm）',null],['d','深（mm）',null],['h','高（mm）',null],['clearance','前方净空（mm）',600]]){
        const field=document.createElement('label'), input=document.createElement('input');
        field.className='field';field.textContent=title;input.required=true;input.dataset.key=key;
        if(key==='name'){input.type='text';input.maxLength=50;}
        else{input.type='number';input.min=key==='clearance'?'0':key==='qty'?'1':'10';input.max=key==='qty'?'120':key==='clearance'?'6000':'40000';}
        if(defaultValue!=null)input.value=defaultValue;
        field.append(input);row.append(field);
      }
      const remove=document.createElement('button');remove.type='button';remove.className='reference-link';remove.textContent='移除此设备';
      remove.onclick=()=>{row.remove();invalidate();};row.append(remove);
      extraDevices.append(row);invalidate();row.querySelector('input').focus();
    };
    function readExtras(){
      return Array.from(extraDevices.children,row=>{
        const item={placement:'floor'};
        for(const input of row.querySelectorAll('input')){
          const key=input.dataset.key;item[key]=key==='name'?input.value.trim():input.valueAsNumber/(key==='qty'?1:1000);
        }
        return item;
      });
    }
    form.addEventListener('input',e=>{
      if(e.target.id==='shell-file')return;
      invalidate();
      const furnitureEdit=sizePanel.contains(e.target) || $('brief-room-specs').contains(e.target);
      if(furnitureEdit || ['brief-single','brief-double','brief-triple'].includes(e.target.id))roomEditor.refresh();
      if(sizePanel.contains(e.target)){$('remember-status').textContent='';validateDepth();seatEditor.refresh();}
      if(!furnitureEdit)reflowArmed=false;
      if(reflowArmed && furnitureEdit && source && form.checkValidity()){
        status.textContent='正在按新尺寸重排…';
        reflowTimer=setTimeout(()=>{liveSubmit=true;form.requestSubmit();liveSubmit=false;},700);
      }
    });
    form.onsubmit=async event=>{
      event.preventDefault();if(!source)return;
      invalidate();
      const automatic=liveSubmit,id=job,abort=new AbortController();controller=abort;
      const active=()=>id===job;
      const current=source;
      go.disabled=true;go.textContent='正在生成…';
      form.setAttribute('aria-busy','true');
      form.toggleAttribute('data-background-update',automatic);
      form.dataset.generation='read';
      try{
        let city=current.city,shell,image='';
        status.textContent='正在读取原始开间…';
        const m2=$('known-area').valueAsNumber;
        if(current.file && !city){
          if(!current.hash && root.crypto?.subtle){
            const digest=await crypto.subtle.digest('SHA-256',await current.file.arrayBuffer());
            current.hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
          }
          city=PlannerSurveyDrafts.identify(current.hash);
          if(!city){
            const cacheKey=Number.isFinite(m2)?String(m2):'drawing';
            const result=current.lastKey===cacheKey?current.last:await recognize(current,m2,abort.signal);
            if(!active())return;
            current.lastKey=cacheKey;current.last=result;
            city=result.source==='dimensionedDraft'?result.survey.caseKey:undefined;
            if(!city){
              if(!result.survey && result.outline?.length && !Number.isFinite(m2))$('known-area-field').hidden=false;
              shell=readShell(result,m2,current.file.name.replace(/\.[^.]+$/,'').slice(0,60));
            }
          }
          if(!active())return;
          if(city)memo.textContent='已匹配'+examples[city].title+'。'+examples[city].note;
          if(city==='jinan-new' && !current.programApplied && untouchedProgram()){
            current.programApplied=true;
            setJinanProgram(JSON.stringify(loungeEditor.read())===initialLounge);
            memo.textContent+=' 已载入实店席型数量，可在表单中调整。';
          }
          image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('无法读取图像。'));reader.readAsDataURL(current.file);});
        }
        if(city)shell=PlannerSurveyDrafts.build(city,{asBuilt:current.asBuilt});
        if(!active())return;
        const rooms=roomCounts(),roomSpecs=roomEditor.read();
        if(Object.values(rooms).reduce((n,v)=>n+v,0)>32)throw Error('包间总数最多 32 间。');
        const openSeatTargets={
          A:$('brief-window').value===''?null:$('brief-window').valueAsNumber,
          B:$('brief-immersive').value===''?null:$('brief-immersive').valueAsNumber,
          V:$('brief-vip').valueAsNumber
        };
        const inventory=[...restInventory.read(),...readExtras()];
        const desks=[{name:'自定义桌椅',...getMeasurements(),allowCompact:true}];
        if(desks.some(d=>d.occupiedDepth<0.25))throw Error('整套进深需要包含桌面和坐人空间，请核对指定尺寸。');
        const base=PlannerExamples.build('capacity150');
        const params={...base,...getMeasurements(),seatSpecs:seatEditor.read(),stowedPassage:$('brief-stowed-aisle').valueAsNumber/1000,loungeSpec:loungeEditor.read(),
          ...(Object.keys(roomSpecs).length?{roomSpecs}:{}),survey:shell,openSeatTargets,vipSeats:openSeatTargets.V,seatTarget:$('brief-target').valueAsNumber,roomCounts:rooms,roomCount:rooms.single,
          windows:shell.windows,encloseLounge:true,equipment:inventory,stationStyle:'mixed',aisleW:$('brief-main-aisle').valueAsNumber/1000,
          rowPassage:$('brief-row-aisle').valueAsNumber/1000,chairPullback:$('brief-chair-pull').valueAsNumber/1000,
          chairSideClearance:$('brief-chair-side').valueAsNumber/1000};
        form.dataset.generation='solve';
        const best=await solve(params,desks,name=>{if(active())status.textContent='正在计算'+name+'的隔断、通道与桌椅位置…';},abort.signal);
        if(!active())return;
        if(best.layout.ok){
          form.dataset.generation='render';
          // Give the browser a paint opportunity before constructing the meshes.
          if(!document.hidden)await new Promise(resolve=>{
            const timer=setTimeout(resolve,80);
            requestAnimationFrame(()=>{clearTimeout(timer);setTimeout(resolve,0);});
          });
          if(!active())return;
        }
        reflowArmed=true;
        onResult({...params,...best.sizes},image,{...best,automatic,measured:true});
        if(best.layout.ok){
          const missing=params.seatTarget-best.layout.seats;
          status.textContent=(automatic?'座位图已更新，':'已生成座位图，')+'共 '+best.layout.seats+' 席。'+
            (missing>0?'距目标还差 '+missing+' 席。':'已达到席位目标。');
        }else status.textContent=best.layout.errors?.[0] || '此次未找到满足房型、分区和通行要求的布局。';
      }catch(error){
        if(active()){
          status.textContent=error.message;
          if(!$('known-area-field').hidden&&!$('known-area').value)
            requestAnimationFrame(()=>{if(active())$('known-area').focus();});
        }
      }
      finally{if(active()){finishProgress();go.disabled=!source;go.textContent='自动生成座位图';controller=null;}}
    };
    return {cancel:invalidate,selectCase,setJinanProgram,setFurniture,setRoomSpecs,useMeasured,
      setDiningSize(size,spec){restInventory.setDiningSize(size,{persist:false});loungeEditor.set(diningSize(),spec);}};
  }
  const api={readShell,compare,mount};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.PlannerAutoDesign=api;
})(globalThis);
