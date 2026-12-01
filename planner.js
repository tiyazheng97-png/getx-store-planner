'use strict';

(() => {
  const $ = id => document.getElementById(id);
  const defaults = PlannerEngine.defaults;
  const templateKey = 'getx-store-layout-templates-v1';
  const icons = {
    library: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="m16 5 3-1 3 15-3 1z"/>',
    export: '<path d="M12 3v12m-4-4 4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    settings: '<path d="M3 7h6m4 0h8M3 17h11m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
    generate: '<path d="M4 3v7h7M20 21v-7h-7M5 10a8 8 0 0 1 14-4M19 14a8 8 0 0 1-14 4"/>',
    plan: '<path d="M3 3h18v18H3zM3 12h8V3m0 9v4m0 3v2"/>',
    cube: '<path d="m12 2 9 5v10l-9 5-9-5V7zm0 10 9-5m-9 5L3 7m9 5v10"/>',
    save: '<path d="M6 4h12v17l-6-4-6 4z"/>'
  };
  for (const icon of document.querySelectorAll('[data-icon]')) {
    icon.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24">' + icons[icon.dataset.icon] + '</svg>';
  }
  const shellFields = [
    ['shape', '户型轮廓', {rect:'矩形', l:'L 形 · 东北角缺口'}],
    ['width', '东西净宽', 2, 40], ['depth', '南北进深', 2, 40], ['height', '室内净高', 1.8, 8],
    ['entrySide', '入口所在外墙', {south:'南墙',east:'东墙',north:'北墙',west:'西墙'}],
    ['aisleW', '主过道净宽', 0.6, 4], ['aisleX', '沿入口墙至通道左边线', 0, 40],
    ['cutW', '缺口宽', 0.01, 39.99], ['cutD', '缺口深', 0.01, 39.99]
  ];
  const furnitureFields = [
    ['deskW', '基础桌面宽', 0.4, 3], ['deskD', '基础桌面深', 0.3, 2], ['deskH', '基础桌面高', 0.3, 1.5],
    ['chairW', '椅子宽', 0.25, 1.5], ['chairD', '椅子深', 0.25, 1.5], ['chairH', '椅子总高', 0.3, 1.6],
    ['wheelDiameter','脚轮最大跨距',.25,1.8],['occupiedDepth','就坐总进深（桌面远沿至椅背）',0.25,4],
    ['stowedPassage','收椅后的通道净宽',.3,4],['rowPassage','拉椅后的通道净宽',0.3,4],
    ['chairPullback','起身时向后拉椅',0.05,1.2], ['chairSideClearance','椅子每侧活动余量',0,0.5]
  ];
  const zoneFields = [
    ['layoutMode', '工位排法', {capacity:'容量优先试排',store:'按实店格局分区排布',rows:'同向行列'}],
    ['seatTarget','可售席位目标（席）',50,1000],
    ['vipSeats','VIP 拱帘席意向（席）',0,1000],
    ['layoutPriority', '席型偏好', {balanced:'均衡 · 临窗、沉浸与独立桌',vip:'VIP 优先 · 靠墙或双排帘厢'}],
    ['singleRoomSizing','单人间净宽',{standard:'标准单人间',compact:'紧凑单人间 · 门扇避开通道'}],
    ['loungeSide', '休息区在主过道哪一侧', {auto:'按可用空间选侧',left:'进门左手侧',right:'进门右手侧'}],
    ['loungeOffset', '入口墙至休息区近边 (m)',0,40],
    ['loungeType', '休息区类型', {social:'会客休息区', quiet:'安静阅读区'}],
    ['loungeTarget', '休息区面积 (m²)', 0, 1600], ['roomCount','单人间',0,32],
    ['roomDouble','双人间',0,32], ['roomTriple','三人间',0,32]
  ];
  const fields = [...shellFields,...furnitureFields,...zoneFields];
  const standardFields = [...furnitureFields,...zoneFields.filter(([key])=>!['loungeSide','loungeOffset'].includes(key))];
  const millimetres = new Set(furnitureFields.map(([key]) => key));
  const sizeKeys=['deskW','deskD','deskH','chairW','chairD','chairH','occupiedDepth'];
  const optionalMeasures=new Set(['wheelDiameter','stowedPassage']);
  const roomFields={roomCount:'single',roomDouble:'double',roomTriple:'triple'};
  const isIntegral=key=>key==='seatTarget' || key==='vipSeats' || Object.hasOwn(roomFields,key);
  const roomFieldGroup=document.createElement('fieldset');
  roomFieldGroup.className='room-fields';
  roomFieldGroup.append(element('legend','','独立房间数量（间）'));
  let legacyRoomInput=true;
  function fieldValue(values,key) {
    if(Object.hasOwn(roomFields,key) && values.roomCounts) return values.roomCounts[roomFields[key]] ?? 0;
    if(key==='roomDouble' || key==='roomTriple')return 0;
    return values[key] ?? defaults[key];
  }
  function populate(rows,values) {
    legacyRoomInput=values.roomCounts==null;
    openSeatTargets=values.openSeatTargets || null;
    encloseLounge=values.encloseLounge===true;
    currentLoungeSpec=values.loungeSpec?{...values.loungeSpec}:null;
    for(const [key] of rows) writeValue(key,fieldValue(values,key));
    resultSeatSpecs.set(values.seatSpecs);
    resultRooms.set(values.roomSpecs);
    intake.setFurniture({...values,seatSpecs:values.seatSpecs});
    intake.setRoomSpecs(values.roomSpecs,resultRoomContext().counts);
    const dining=EquipmentEditor.normalizeDining(values.equipment??[]).find(row=>row.diningChairType);
    if(dining)intake.setDiningSize(dining.diningChairType,currentLoungeSpec);
  }
  function writeValue(key, value) {
    if (key==='occupiedDepth' && value!=null) {
      $(key).value=Number((value*1000+Number($('deskD').value)).toFixed(3));
      return;
    }
    $(key).value = value == null ? '' : millimetres.has(key) ? Number((value * 1000).toFixed(3)) : value;
  }
  function element(tag, cls, content) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (content !== undefined) el.textContent = content;
    return el;
  }
  for (const [id, rows] of [['shell-fields', shellFields], ['furniture-fields', furnitureFields], ['zone-fields', zoneFields]]) {
    for (const [key, label, range, max] of rows) {
      const dropdown = typeof range === 'object';
      const wrapper = element('label', dropdown || key === 'aisleX' ? 'field wide' : 'field');
      wrapper.append(element('span','',label));
      const input = element(dropdown ? 'select' : 'input');
      if (dropdown) {
        for (const [value, text] of Object.entries(range)) input.add(new Option(text, value));
      } else {
        input.type = 'number'; input.step = isIntegral(key) ? '1' : 'any';
        const scale = millimetres.has(key) ? 1000 : 1;
        input.min = range * scale; input.max = max * scale; input.required = key !== 'occupiedDepth' && !optionalMeasures.has(key);
        if (key === 'occupiedDepth') { input.max=6000; input.placeholder = '如 1800，含桌深'; }
      }
      input.id = key;
      wrapper.append(input);
      if(Object.hasOwn(roomFields,key)){if(!roomFieldGroup.parentElement)$(id).append(roomFieldGroup);roomFieldGroup.append(wrapper);}
      else if(sizeKeys.includes(key) || key==='wheelDiameter')$('result-furniture-fields').append(wrapper);
      else $(id).append(wrapper);
      writeValue(key,fieldValue(defaults,key));
    }
  }
  function resultRoomContext() {
    const furniture=Object.fromEntries(sizeKeys.map(key=>[key,$(key).valueAsNumber/1000]));
    furniture.occupiedDepth=$('occupiedDepth').value===''?null:furniture.occupiedDepth-furniture.deskD;
    const counts=Object.fromEntries(Object.entries(roomFields).map(([id,type])=>[type,$(id).valueAsNumber]));
    return {counts,furniture};
  }
  const resultRooms=PlannerRoomSpecs.mount($('result-room-specs'),resultRoomContext);
  const resultSeatSpecs=PlannerMeasurements.mountSeats($('result-seat-specs'),()=>resultRoomContext().furniture);
  let survey=null, surveyImage='',currentLoungeSpec=null;
  const surveyShell=['shape','width','depth','entrySide','aisleX','cutW','cutD'];
  function showCuts() {
    windows.setShape($('shape').value);
    const side=$('entrySide').value;
    const from={south:'西南角向东',east:'东南角向北',north:'东北角向西',west:'西北角向南'};
    $('aisleX').parentElement.firstChild.textContent='从'+from[side]+'量至通道近边 (m)';
    for (const option of $('entrySide').options) option.disabled=$('shape').value==='l' && option.value!=='south';
    $('vipSeats').parentElement.hidden=$('layoutMode').value!=='capacity';
    $('layoutPriority').parentElement.hidden=$('layoutMode').value!=='store';
    for (const key of ['cutW','cutD']) {
      $(key).parentElement.hidden = $('shape').value !== 'l';
      $(key).disabled = $('shape').value !== 'l';
    }
    for(const key of surveyShell) {
      const inapplicable=Boolean(survey) || (['cutW','cutD'].includes(key) && $('shape').value!=='l');
      $(key).parentElement.hidden=inapplicable;
      $(key).disabled=inapplicable;
    }
    $('window-editor').closest('details').hidden=Boolean(survey);
    $('survey-current').hidden=!survey;
    $('survey-lounge-field').hidden=!survey;
    $('loungeOffset').parentElement.firstChild.textContent=survey?'沿进门方向的休息区偏移（m，0 自动）':'入口墙至休息区近边 (m)';
    if(survey) {
      $('survey-name').textContent=survey.name;
      $('survey-meta').textContent=survey.outline.length+' 段外墙 · '+survey.windows.length+' 处窗洞 · '+survey.obstacles.length+' 处禁布区';
    }
  }
  function readParams() {
    const params = {};
    for (const [key] of fields) {
      const input = $(key);
      if(optionalMeasures.has(key) && input.value==='')continue;
      if (input.tagName === 'SELECT') params[key] = input.value;
      else if (input.disabled) params[key] = defaults[key];
      else if (key === 'occupiedDepth' && input.value === '' && !input.validity.badInput) params[key] = null;
      else if (key==='occupiedDepth') params[key]=Number((input.valueAsNumber/1000-params.deskD).toFixed(6));
      else params[key] = input.valueAsNumber / (millimetres.has(key) ? 1000 : 1);
    }
    const roomSpecs=resultRooms.read();
    const seatSpecs=resultSeatSpecs.read();
    if(Object.keys(seatSpecs).length)params.seatSpecs=seatSpecs;
    if(currentLoungeSpec)params.loungeSpec={...currentLoungeSpec};
    if(Object.keys(roomSpecs).length)params.roomSpecs=roomSpecs;
    if(encloseLounge)params.encloseLounge=true;
    if(openSeatTargets)params.openSeatTargets={...openSeatTargets,V:params.vipSeats};
    params.equipment = equipment.get();
    params.windows = survey ? survey.windows : windows.get();
    if(survey) {
      const xs=survey.outline.map(p=>p.x), ys=survey.outline.map(p=>p.y);
      const a=survey.outline[survey.entrance.edge], b=survey.outline[(survey.entrance.edge+1)%xs.length];
      params.survey=survey;
      if($('survey-lounge-limit').value)params.maxLoungeDistance=Number($('survey-lounge-limit').value);
      params.width=Math.max(...xs)-Math.min(...xs);
      params.depth=Math.max(...ys)-Math.min(...ys);
      params.entrySide=b.x>a.x?'south':b.x<a.x?'north':b.y>a.y?'east':'west';
    }
    if(measuredKey===deskKey(params))params.measuredFurniture=true;
    params.stationStyle = $('station-style').value;
    if(!legacyRoomInput || params.layoutMode==='capacity' || params.roomDouble || params.roomTriple) {
      params.roomCounts={single:params.roomCount,double:params.roomDouble,triple:params.roomTriple};
    }
    delete params.roomDouble;
    delete params.roomTriple;
    return params;
  }
  let layout, params, dirty = false, view = '3d', angle = 32;
  let timer, openSeatTargets=null, encloseLounge=false, shenyang = false, scene, sceneUnavailable=false, source='capacity150';
  let highlight='',pickedSeat='',measuredKey='',planDetail='districts';
  let seatMarks=new Map();
  const seatNames={A:'观景桌',B:'沉浸桌',V:'VIP 拱帘席',R:'包间内座位'};
  const seatDetails={A:'临窗低桌，沿窗面布置。',B:'独立侧隔板与上柜，椅后进入。',V:'一人一拱门，帘后设桌椅和上柜。',R:'房内工位按单人间、双人间、三人间分别计席。'};
  const equipment = EquipmentEditor.create($('equipment-editor'), schedule);
  $('equipment-editor').addEventListener('dining-size-change',event=>{
    if(event.detail.size){
      currentLoungeSpec=PlannerMeasurements.defaultLounge(event.detail.size,currentLoungeSpec);
      intake.setDiningSize(event.detail.size,currentLoungeSpec);
    }
  });
  const windows = PlannerWindows.create($('window-editor'), schedule);
  const fmt = num => Number(num.toFixed(2)).toString();
  const tour=PlannerSpaceTour.mount($('space-tour'),()=>scene);
  function viewer() {
    if (!scene && !sceneUnavailable) {
      try { scene=PlannerScene.mount($('scene')); }
      catch (error) { sceneUnavailable=true; console.warn('三维视图不可用',error); }
    }
    return scene;
  }
  function activeModel() {
    const current=viewer();
    if (current) {
      current.set(layout,params,params.stationStyle);
      current.setLabels($('seat-labels').checked);
    }
    return current;
  }
  function draw() {
    const valid = layout.ok;
    const asBuilt=layout.referenceCase==='jinan';
    $('result-title').textContent=asBuilt?'济南店 · 实店座位复原':survey?survey.name+' · 座位设计图':'座位设计图';
    $('result-furniture').hidden=asBuilt;
    $('jinan-comparison').hidden=!['jinan','jinan-new'].includes(survey?.caseKey);
    $('jinan-cad-link').hidden=survey?.caseKey!=='jinan-new';
    if(survey?.caseKey==='jinan'){
      $('jinan-comparison-caption').textContent=asBuilt?'桌排和座号按预约图复原，排间距为估算。':'济南实店有 76 席，当前结果按所填尺寸和通道要求试排。';
      const link=$('jinan-comparison-link');
      link.textContent=asBuilt?'按同一户型与实测净距试排':'查看实店座号分布';
      link.href=asBuilt?'?example=jinan&layout=trial&boundary=store&furniture=measured&lounge=small':'?example=jinan&layout=asbuilt';
    }else if(survey?.caseKey==='jinan-new'){
      $('jinan-comparison-caption').textContent='实店有 50 席。A 席 10、沉浸桌 18、同尺寸侧进桌 6、VIP 8、包间 8。';
      const link=$('jinan-comparison-link');
      link.textContent='查看实店排布图';
      link.href='references/jinan-new-booking.png';
    }
    seatMarks=valid?PlannerStudyAssets.identify(layout,params.stationStyle):new Map();
    const wantScene=valid && view==='3d';
    $('scene').hidden=!wantScene;
    const real=wantScene && activeModel();
    $('scene').hidden=!real;
    if(!real)scene?.exitFloorWalk();
    $('floor-walk-toggle').hidden=!real;
    tour.setAvailable(!!real,layout);
    $('play-build').hidden=!valid; $('play-build').disabled=!real;
    $('plot').toggleAttribute('hidden',!valid || !!real);
    $('invalid').hidden = valid;
    $('rotate').hidden = !wantScene;
    $('scene-options').hidden = !real;
    $('station-style').parentElement.hidden=params.layoutMode!=='rows';
    for (const id of ['zoom-in','zoom-out','reset-view','close-up','lounge-focus']) $(id).hidden=!real;
    if (valid) {
      if (real) { real.resize(); $('lounge-focus').hidden=!layout.loungeArea; }
      else PlannerRender.draw($('plot'), layout, params, {view, angle, seatMarks,planDetail});
      const dimension=survey?.caseKey==='jinan-new'?n=>Number(n.toFixed(3)):fmt;
      $('plot-tag').textContent = asBuilt?'实店复原 · 75 个预约编号 · 76 席':(survey?survey.name:shenyang?'沈阳试排':source==='custom'?'当前方案':'演示户型') + '  /  ' + dimension(params.width) + ' × ' + dimension(params.depth) + ' m' + (params.layoutMode==='capacity'?'  /  '+targetLabel(layout,params.seatTarget):'');
    } else {
      $('plot').replaceChildren();
      $('invalid').querySelector('ul').replaceChildren(...layout.errors.map(msg => element('li','',msg)));
      $('plot-tag').textContent = '请调整参数';
    }
    const showPlan=valid && view==='plan';
    $('plan-inspection').hidden=!showPlan;
    $('chair-mode').disabled=!layout.chairAudit?.checkedSeats;
    $('chair-mode').setAttribute('aria-pressed',String(planDetail==='chairs'));
    $('district-mode').setAttribute('aria-pressed',String(planDetail==='districts'));
    const rows=valid?layout.openRows:[];
    $('inspection-caption').textContent=planDetail==='chairs' && layout.chairAudit ?
      '虚线为同时起身的活动范围，橙色为拉出后的椅位。后拉 '+Math.round(layout.chairAudit.stroke*1000)+' mm，每侧预留 '+Math.round(layout.chairAudit.lateral*1000)+' mm。':
      rows?.length ? '开放席共 '+rows.length+' 排，最短一排 '+Math.min(...rows.map(row=>row.seatGroups.length))+' 席。点座号可查看同排邻座。':
      '按席型查看布置范围，点座号可查看对应工位。';
    const enclosure=valid && layout.loungeEnclosure;
    $('partition-review').hidden=!enclosure;
    $('partition-focus').hidden=sceneUnavailable;
    if(!real || !enclosure)$('partition-operate').hidden=true;
    if(enclosure){
      const door=layout.loungeDoors?.[0];
      const entrance=door?.type==='single-swing'?'单扇'+(door.swing==='outward'?'外开':'内开')+'门净宽 ':'入口净宽 ';
      $('partition-spec').textContent='休息区隔墙高 '+fmt(enclosure.wallHeight)+' m，'+entrance+fmt(door?.clearWidth??enclosure.openingWidth)+' m';
    }
    const mix=$('seat-mix');
    mix.hidden=!valid;
    if(valid) {
      const counts={A:0,B:0,V:0,R:0};
      for(const mark of seatMarks.values())counts[mark.style]++;
      if(!counts[highlight])highlight='';
      mix.replaceChildren(...Object.entries(seatNames).map(([type,name])=>{
        const tag=element('button','seat-key seat-key-'+type);
        tag.type='button';tag.disabled=!counts[type];tag.dataset.type=type;
        tag.setAttribute('aria-pressed',String(type===highlight));
        tag.append(element('b','',type),document.createTextNode(name+' '+counts[type]+' 席'));
        tag.onclick=()=>{
          pickedSeat='';highlight=highlight===type?'':type;
          // Keep the clicked legend button in place for keyboard users.
          for(const b of mix.children)b.setAttribute('aria-pressed',String(b.dataset.type===highlight));
          showSeatDetail();
          if(real && highlight)real.focusType?.(highlight);
        };
        return tag;
      }));
    }else highlight='';
    showSeatDetail();
    $('view-caption').textContent = dirty ? '参数已修改，预览待重新生成' : !valid ? '当前方案未生成' : real ? '拖动旋转 · 双指平移和缩放 · 鼠标右键平移' : view === '3d' ? '浏览器未启用 WebGL，当前显示简化轴测图' : (survey?'平面布置 · 上方为测绘 Y 轴正向 · 单位 m':'平面布置 · 上北下南 · 长度单位 m');
    for (const tab of document.querySelectorAll('[data-view]')) tab.setAttribute('aria-pressed',String(view === tab.dataset.view));
    $('download').disabled = $('save').disabled = !valid || dirty;
  }
  for(const [id,mode] of [['district-mode','districts'],['chair-mode','chairs']])$(id).onclick=()=>{
    planDetail=mode;draw();
  };
  $('partition-focus').onclick=()=>{
    view='3d';draw();
    if(scene?.focusType('loungeDoor'))document.querySelector('.stage').scrollIntoView({block:'center'});
    else $('status').textContent='可在平面图查看休息区的隔墙与门位置。';
  };
  function doorButton(open){
    const b=$('partition-operate');b.dataset.open=String(open);
    b.textContent=open?'关闭休息区门':'打开休息区门';b.setAttribute('aria-pressed',String(open));
  }
  document.addEventListener('planner-space-focus',e=>{
    if(e.detail.scene!==scene)return;
    $('partition-operate').hidden=e.detail.key!=='loungeDoor';
    if(e.detail.key==='loungeDoor')doorButton((scene.getLoungeDoor?.() || 0)>.5);
  });
  $('partition-operate').onclick=()=>{
    const open=$('partition-operate').dataset.open!=='true';
    if(scene?.setLoungeDoor?.(open?1:0))doorButton(open);
  };
  function showSeatDetail(){
    if(seatMarks.get(pickedSeat)?.style!==highlight)pickedSeat='';
    const plot=$('plot');
    plot.dataset.highlight=highlight;
    for(const mark of plot.querySelectorAll('[data-picked]'))mark.removeAttribute('data-picked');
    if(pickedSeat)for(const mark of plot.querySelectorAll('[data-seat-id]'))if(mark.dataset.seatId===pickedSeat)mark.dataset.picked='';
    $('seat-detail').hidden=!highlight;
    if(!highlight)return;
    const select=$('seat-number');
    select.replaceChildren(new Option('全部'+seatNames[highlight],''));
    for(const [id,mark] of seatMarks)if(mark.style===highlight)select.add(new Option(mark.label,id));
    select.value=pickedSeat;
    const row=pickedSeat && layout.openRows?.find(row=>row.seatGroups.includes(pickedSeat));
    if(row){
      const ids=row.seatGroups,i=ids.indexOf(pickedSeat);
      const adjacent=[ids[i-1],ids[i+1]].filter(Boolean).map(id=>seatMarks.get(id).label);
      $('seat-detail-text').textContent=seatMarks.get(pickedSeat).label+' · 本排 '+ids.length+' 席 · 邻座 '+adjacent.join('、');
    }else $('seat-detail-text').textContent=seatNames[highlight]+' · '+seatDetails[highlight];
    $('seat-type-focus').hidden=sceneUnavailable || view==='3d';
  }
  function aimAtSeat(){
    if(!scene?.focusType?.(pickedSeat || highlight))$('status').textContent='该位置缺少无遮挡的近景，可旋转全店模型查看。';
  }
  $('seat-number').onchange=()=>{
    pickedSeat=$('seat-number').value;showSeatDetail();
    if(view==='3d')aimAtSeat();
  };
  $('plot').addEventListener('click',e=>{
    const id=e.target.closest('[data-seat-id]')?.dataset.seatId,mark=seatMarks.get(id);
    if(!mark || view!=='plan')return;
    highlight=mark.style;pickedSeat=id;
    for(const b of $('seat-mix').children)b.setAttribute('aria-pressed',String(b.dataset.type===highlight));
    showSeatDetail();
  });
  $('seat-type-focus').onclick=()=>{
    if(!highlight)return;
    view='3d';draw();aimAtSeat();
    document.querySelector('.stage').scrollIntoView({block:'center'});
  };
  function targetLabel(result,target) {
    return result.seats===target?'试排达标':result.seats>target?'试排达标 · 超出 '+(result.seats-target)+' 席':'试排未达标 · 差 '+(target-result.seats)+' 席';
  }
  function deskKey(v) {return sizeKeys.map(key=>v[key]==null?'':Math.round(v[key]*1e5)).join('/');}
  function deskDepth(v) {return Math.round(1000*(v.deskD+(v.occupiedDepth ?? (v.chairD+.1))));}
  function generate(precomputed) {
    highlight='';pickedSeat='';
    clearTimeout(timer);
    params = readParams();
    const usesInventory = params.equipment.length > 0;
    $('loungeType').parentElement.hidden = usesInventory;
    $('loungeTarget').parentElement.querySelector('span').textContent = usesInventory ? '休息区面积下限 (m²，0 为自动)' : '休息区面积 (m²)';
    const depth=$('occupiedDepth');
    $('chairPullback').min=params.wheelDiameter?'200':'50';
    depth.setCustomValidity(depth.value!=='' && params.occupiedDepth<params.chairD?'就坐总进深至少应容下桌深和椅深。':'');
    const errors = fields.filter(([key]) => !$(key).disabled && !$(key).validity.valid).map(([key,label]) => {
      const input = $(key);
      if (input.validity.customError)return input.validationMessage;
      if (input.validity.valueMissing) return '请补充' + label + (millimetres.has(key) ? '（毫米）。' : '。');
      return label + '请填写 ' + input.min + ' 至 ' + input.max + (millimetres.has(key) ? ' 毫米' : isIntegral(key) ? ' 的整数' : ' 之间的数值');
    });
    for(const input of $('result-size-form').querySelectorAll('.room-specs input:invalid')) {
      if(!input.disabled)errors.push(input.getAttribute('aria-label')+'：'+input.validationMessage);
    }
    if (shenyang) {
      for (const [category,label] of [['serviceCounter','服务柜'],['water','饮水机'],['fridge','冰箱'],['microwave','微波炉'],['printer','打印机']]) {
        if (!params.equipment.some(row => (row.category === category || row.name === label) && row.qty >= 1)) errors.push('沈阳店须保留' + label + '至少 1 件。');
      }
    }
    layout = errors.length ? {ok:false, errors, warnings:[]} : (precomputed ?? PlannerEngine.generate(params));
    dirty = false; draw();
    const loungeName=layout.serviceOnly?'服务角':'休息区';
    $('lounge-focus').textContent=loungeName;
    $('lounge').parentElement.querySelector('span').textContent=loungeName+(layout.loungeNetArea!=null?'净面积':'面积');
    for (const [id, value] of [['area',layout.area],['total-seats',layout.seats], ['seats',layout.openSeats], ['rooms',layout.rooms],['room-seats',layout.roomSeats ?? layout.rooms], ['lounge',layout.loungeNetArea??layout.loungeArea]]) {
      $(id).textContent = layout.ok ? fmt(value) : '—';
    }
    const asBuilt=layout.referenceCase==='jinan';
    $('total-seats').parentElement.previousElementSibling.textContent=asBuilt?'实店总席':'可售总席';
    $('target-status').textContent=asBuilt?'75 个预约编号':layout.ok?targetLabel(layout,params.seatTarget):'等待有效试排';
    $('target-status').closest('section').dataset.state=asBuilt?'reference':layout.ok && layout.seats<params.seatTarget?'short':'';
    $('target-detail').textContent=asBuilt?'SVIP4 可坐两人':Number.isFinite(params.seatTarget)?'目标 '+params.seatTarget+' 席':'请填写可售总席位目标';
    $('area').parentElement.querySelector('span').textContent=survey?'轮廓内面积':'户型净面积';
    const notes=[];
    if(asBuilt){
      notes.push('A01–A14 沿右窗，A15–A18 沿远端窗。中部沉浸桌分四排，每排依次为 5、5、6、6 席。');
      notes.push('左翼设五间包间，SVIP4 内的两席共用一个预约号。休息区的餐椅单独计数。');
      const sample=layout.referenceAudit?.samplePassage;
      if(sample)notes.push(sample.seats.join(' 与 ')+' 共用一条过道。按图估算，两把椅子各后拉 '+Math.round(params.chairPullback*100)+' cm 后，轮脚间约剩 '+Math.round(sample.pulledGap*100)+' cm。此处排距待实测。');
      notes.push(survey.note);
    }else if(layout.ok){
      if(layout.layoutSearch && layout.seatShortfall>0)notes.push('比较 '+layout.layoutSearch.trials+' 个户型布置候选后，仍差 '+layout.seatShortfall+' 席。通道净宽和拉椅距离按输入值验算。');
      const roomDims=customRoomMeasurements().map(room=>
        ['单人间','双人间','三人间'][room.requestedCapacity-1]+' '+room.clearWidthMm+' × '+room.clearDepthMm+' mm');
      if(roomDims.length)notes.push([...new Set(roomDims)].join('，')+'（房内净宽 × 净深）。');
      if(layout.zones.some(z=>z.kind==='room' && z.privateEntry && z.capacity>0))notes.push('紧凑包间按进出时收起本席椅子试排。外开门前的空地用于开门。');
      for(const room of layout.unverifiedRooms || [])notes.push(room.label+' '+room.count+' 间待核实，未计入可售席。'+room.reason);
      if(layout.roomShortfall?.length){
        const labels={single:'单人间',double:'双人间',triple:'三人间'};
        notes.push('包间仍待核对 '+layout.roomShortfall.map(r=>labels[r.type]+r.count+' 间').join('、')+'。可售总席只计入通过门扇和进出检查的包间。');
      }
      if(layout.roomCounts?.triple && !params.roomSpecs?.triple?.width)notes.push('三人间尚无门店实测尺寸，本方案采用推算值。');
      const rest=layout.loungeSeating;
      if(rest?.shortfall)notes.push('休息区申请 '+rest.requested+' 把餐椅，当前排入 '+rest.placed+' 把，差 '+rest.shortfall+' 把。');
      else if(rest?.placed){
        const stools=layout.boxes.filter(b=>b.diningChairType==='small' && b.role==='seat').length;
        const dining=layout.boxes.filter(b=>b.diningChairType==='large' && b.role==='seat').length;
        const counts=[stools && stools+' 把升降高脚椅',dining && dining+' 把餐椅'].filter(Boolean);
        if(counts.length)notes.push('休息区配有 '+counts.join('、')+'，休息座位单独计数。');
      }
      if(params.loungeSpec?.autoSize)notes.push('休息区净尺寸按桌椅、设备和活动通道推算。');
      const deficits=Object.entries(layout.seatMixSummary || {}).filter(([,m])=>m.target!=null && m.actual<m.target);
      if(deficits.length) notes.push(deficits.map(([type,m])=>seatNames[type]+'少 '+(m.target-m.actual)+' 席').join('，')+'。');
      if(survey?.caseKey==='jinan-new' && (layout.seatMixSummary?.A?.actual??0)<10 && params.openSeatTargets?.A!==0){
        notes.push('两处窗凸段的通口分别为 2.656 m、2.650 m。窗洞两端有固定墙垛，逐席核对拉椅后的椅后通道，通道受墙垛阻挡的位置留空。');
      }
      for(const [key,label] of [['vip','VIP 区'],['rooms','包间区']]){
        const placement=layout.quietPlacement?.[key];
        if(placement?.entranceConflict)notes.push('本方案的'+label+'靠近入口，最近边距门洞 '+placement.doorDistance.toFixed(2)+' m。');
      }
      const shared=layout.chairAudit?.crossZone;
      if(shared?.exposedWindowSeats && Number.isFinite(shared.minimumGap)){
        notes.push('有 '+shared.exposedWindowSeats+' 个观景席与沉浸席共用椅后通道。两侧同时拉椅后，最窄净距约 '+shared.minimumGap.toFixed(2)+' m。');
      }
      if(survey?.caseKey==='beijing')notes.push('北京样板按手绘尺寸试排。入口、窗段和柱位仍需现场复核。');
      else if(survey?.note)notes.push(survey.note);
    }
    $('notes').replaceChildren(...notes.map(msg=>element('li','',msg)));
    $('result-notes').hidden=!notes.length;
    const editStatus=$('size-feedback');
    editStatus.removeAttribute('data-calculating');
    editStatus.textContent=layout.ok?'修改尺寸后自动重排。':layout.errors[0] || '请检查桌椅尺寸。';
    if(hasAutoResult && sizeKeys.every(k=>Number.isFinite(params[k])) && !errors.length) {
      intake.setFurniture({...params,seatSpecs:params.seatSpecs});intake.setRoomSpecs(params.roomSpecs,resultRoomContext().counts);
    }
    return layout.ok;
  }
  function markEdited() {
    if (survey) return;
    if (!shenyang) {source='custom'; $('project').value=source; $('store-context').textContent='当前编辑方案。尺寸变更后会重新排桌并统计席位。';}
  }
  function schedule(event) {
    resultSeatSpecs.refresh();
    if(event?.target && Object.hasOwn(roomFields,event.target.id))legacyRoomInput=false;
    markEdited();
    showCuts(); dirty = true; $('save').disabled = $('download').disabled = true;
    $('size-feedback').textContent='正在按新尺寸排座…';
    $('size-feedback').setAttribute('data-calculating','');
    $('view-caption').textContent = '正在按新尺寸试排';
    $('status').textContent = '';
    clearTimeout(timer);
    timer = setTimeout(()=>{
      if(event?.target && sizeKeys.includes(event.target.id))measuredKey=deskKey(readParams());
      generate();
    },320);
  }
  $('shenyang').onclick = () => {
    survey=null;surveyImage='';
    shenyang=true;openSeatTargets=null;encloseLounge=false; source='custom'; $('project').value=source;
    legacyRoomInput=false;currentLoungeSpec=null;resultSeatSpecs.set();
    for (const [key,v] of Object.entries({width:null,depth:null,aisleX:null,shape:'rect',height:3,aisleW:1.5,entrySide:'south',layoutMode:'capacity',layoutPriority:'balanced',loungeSide:'auto',loungeOffset:0,
      deskW:1.2,deskD:0.8,deskH:0.75,chairW:null,chairD:null,chairH:null,wheelDiameter:null,stowedPassage:null,occupiedDepth:1,rowPassage:1.2,roomCount:0,roomDouble:0,roomTriple:0,seatTarget:50,loungeTarget:0})) writeValue(key,v);
    resultRooms.set({});intake.setRoomSpecs({},resultRoomContext().counts);
    showCuts(); windows.set([]); equipment.set(EquipmentEditor.preset('small'));
    $('store-context').textContent = '沈阳 · 基础型 / 小休息区，登记 120 m²。入口暂显示南墙，请按实测选择，并补齐各边、窗位、西昊椅及设备尺寸。';
    $('equipment-editor').closest('details').open = true;
    generate(); $('status').textContent = '已载入采集值。桌椅总进深 1800 mm 中，桌深 800 mm、坐人侧占用 1000 mm。';
  };
  $('params').addEventListener('submit', event => {
    event.preventDefault();
    const valid = generate();
    if(valid && view==='3d')tour.play(layout,{automatic:true});
    $('status').textContent = valid ? '布局已更新。' : '请根据预览区提示调整参数。';
    if (matchMedia('(max-width:700px)').matches || !valid) document.querySelector('.drawing').scrollIntoView({block:'start'});
  });
  $('params').addEventListener('input', schedule);
  $('result-size-form').addEventListener('input',schedule);
  $('result-size-form').onsubmit=event=>{event.preventDefault();measuredKey=deskKey(readParams());generate();};
  for (const tab of document.querySelectorAll('[data-view]')) tab.onclick = () => { tour.stop();view=tab.dataset.view;draw();scene?.reset(true); };
  const walkToggle=$('floor-walk-toggle'),walkHint=$('floor-walk-hint');
  walkToggle.onclick=()=>{if(scene?.floorWalkActive())scene.exitFloorWalk();else scene?.pickFloor();};
  document.addEventListener('planner-floor-walk',event=>{
    const {mode,message}=event.detail;
    walkToggle.textContent=mode==='inside'?'退出室内':mode==='pick'?'取消选点':'进入室内';
    walkToggle.setAttribute('aria-pressed',String(!!mode));
    walkHint.hidden=!mode;
    walkHint.textContent=message || (mode==='inside'?'拖动环顾，点地面前行，点门扇开关门 · 视线高度 1.60 m':'点击空旷地面进入，或按 Enter 从入口进入');
    walkToggle.closest('.stage').toggleAttribute('data-walking',!!mode);
  });
  document.addEventListener('planner-space-tour-capability',event=>{
    if(event.detail.scene===scene)walkToggle.hidden=!event.detail.ready || !layout?.ok;
  });
  $('turn-left').onclick = () => { if (scene) scene.turn(-Math.PI/12); else { angle-=90; draw(); } };
  $('turn-right').onclick = () => { if (scene) scene.turn(Math.PI/12); else { angle+=90; draw(); } };
  $('zoom-in').onclick=()=>scene?.zoom(1.25);
  $('zoom-out').onclick=()=>scene?.zoom(.8);
  $('close-up').onclick=()=>scene?.focus();
  $('reset-view').onclick=()=>scene?.reset(true);
  $('lounge-focus').onclick=()=>scene?.focus('lounge');
  $('seat-labels').onchange=()=>scene?.setLabels($('seat-labels').checked);
  $('station-style').onchange=()=>generate();
  function download(file, type, contents) {
    const url = URL.createObjectURL(new Blob([contents], {type}));
    const link = element('a'); link.href = url; link.download = file;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function exportName(filename) {
    if(layout.referenceCase==='jinan')return filename.replace('GetX-','GetX-济南实店76席复原-');
    return params.layoutMode==='capacity' ? filename.replace('GetX-','GetX-'+layout.seats+'席-目标'+params.seatTarget+'-'+(layout.seats<params.seatTarget?'试排未达标':'已达标')+'-') : filename;
  }
  const embeddedRaster=value=>typeof value==='string' && /^data:image\/(?:png|jpeg|webp|gif|bmp);base64,/i.test(value);
  function projectFile() {
    const data={format:'getx-store-plan',version:2,shenyang,params};
    if(layout.referenceCase)data.referenceCase=layout.referenceCase;
    if(layout.ok)data.result=exportResult();
    if(survey && embeddedRaster(surveyImage))data.surveyImage=surveyImage;
    return data;
  }
  function exportSummary() {
    if(layout.referenceCase==='jinan')return '济南实店复原，共 76 席、75 个预约编号。SVIP4 为双人间。桌排位置按图复原，距离为估算。';
    return '可售 '+layout.seats+' 席，开放 '+layout.openSeats+' 席、房内 '+(layout.roomSeats ?? layout.rooms)+' 席。目标 '+params.seatTarget+' 席，'+targetLabel(layout,params.seatTarget)+'。'+(params.layoutMode==='capacity'?'桌面 '+Math.round(params.deskW*1000)+' × '+Math.round(params.deskD*1000)+' mm，整套 '+deskDepth(params)+' mm。':'');
  }
  function customRoomMeasurements() {
    if(!params.roomSpecs)return [];
    return layout.zones.filter(zone=>zone.kind==='room' &&
      params.roomSpecs[['single','double','triple'][(zone.requestedCapacity??zone.capacity)-1]] &&
      Number.isFinite(zone.insideWidth) && Number.isFinite(zone.insideDepth))
      .map(zone=>({roomId:zone.roomId,capacity:zone.capacity,requestedCapacity:zone.requestedCapacity??zone.capacity,
        clearWidthMm:Math.round(zone.insideWidth*1000),clearDepthMm:Math.round(zone.insideDepth*1000),
        ...(Number.isFinite(zone.height)?{heightMm:Math.round(zone.height*1000)}:{})}));
  }
  function exportResult() {
    const result={bookingUnits:layout.openSeats+layout.rooms,seats:layout.seats,openSeats:layout.openSeats,roomSeats:layout.roomSeats ?? layout.rooms,
      roomCounts:layout.roomCounts,seatTarget:params.seatTarget,seatShortfall:Math.max(0,params.seatTarget-layout.seats)};
    if(layout.referenceCase){
      result.referenceCase=layout.referenceCase;
      result.geometrySource='按原图和预约图复原，排间距待实测。';
      result.seatRegister=Array.from(seatMarks.values(),mark=>({seat:mark.label,booking:mark.bookingId}));
      result.referenceAudit=layout.referenceAudit;
    }
    if(params.layoutMode==='capacity') {
      result.deskModel={name:'当前桌椅',deskWidthMm:Math.round(params.deskW*1000),
        deskDepthMm:Math.round(params.deskD*1000),deskHeightMm:Math.round(params.deskH*1000),chairWidthMm:Math.round(params.chairW*1000),
        chairDepthMm:Math.round(params.chairD*1000),chairHeightMm:Math.round(params.chairH*1000),totalDepthMm:deskDepth(params)};
    }
    const privateDimensions=customRoomMeasurements();
    if(privateDimensions.length)result.roomDimensions=privateDimensions;
    if(layout.unverifiedRooms?.length)result.unverifiedRooms=layout.unverifiedRooms;
    if(layout.roomShortfall?.length)result.roomShortfall=layout.roomShortfall;
    if(layout.layoutSearch)result.layoutSearch=layout.layoutSearch;
    if(params.seatSpecs)result.seatSpecifications=params.seatSpecs;
    if(params.wheelDiameter)result.deskModel={...result.deskModel,wheelDiameterMm:Math.round(params.wheelDiameter*1000)};
    if(layout.seatMixSummary)result.seatMixSummary=layout.seatMixSummary;
    result.seatTypes={A:0,B:0,V:0,R:0};
    for(const mark of PlannerStudyAssets.identify(layout,params.stationStyle).values())result.seatTypes[mark.style]++;
    result.lounge={area:layout.loungeArea,netArea:layout.loungeNetArea,enclosure:layout.loungeEnclosure,doors:layout.loungeDoors || []};
    const binCabinets=layout.boxes.filter(b=>b.wasteBin?.opening);
    if(binCabinets.length)result.lounge.wasteBins=binCabinets.map(b=>({cabinet:b.group,...b.wasteBin}));
    if(layout.loungeSeating)result.lounge.seating=layout.loungeSeating;
    if(layout.chairAudit){
      const a=layout.chairAudit;
      result.chairAudit={checkedSeats:a.checkedSeats,clear:a.clear,pullbackMm:Math.round(a.stroke*1000),
        ...(params.stowedPassage?{stowedPassageMm:Math.round(params.stowedPassage*1000)}:{}),
        eachSideMm:Math.round(a.lateral*1000),passageMm:Math.round(a.passage*1000),conflicts:a.conflicts};
      if(a.crossZone){
        const {exposedWindowSeats,opposingPairs,minimumGap}=a.crossZone;
        result.chairAudit.crossZone={exposedWindowSeats,opposingPairs,
          minimumGapMm:minimumGap==null?null:Math.round(minimumGap*1000)};
      }
    }
    if(layout.quietPlacement){
      result.quietPlacement={};
      for(const type of ['rooms','vip']){
        const placement=layout.quietPlacement[type];
        if(placement)result.quietPlacement[type]={nearestDoorDistanceMm:Math.round(placement.doorDistance*1000),
          inwardDepthMm:Math.round(placement.inwardDepth*1000)};
      }
    }
    if(layout.districts)result.districts=layout.districts;
    if(layout.openRows)result.openRows=layout.openRows.map(({type,facing,seatGroups})=>({
      type,facing,seats:seatGroups.map(id=>seatMarks.get(id).label)
    }));
    result.roomDoors=layout.roomDoors || [];
    return result;
  }
  function downloadView() {
    if (!layout.ok || dirty) return;
    if (view==='3d' && scene) {
      const link=element('a'); link.href=scene.capture(); link.download=exportName('GetX-门店透视图.png');
      document.body.append(link);link.click();link.remove();return;
    }
    const svg = $('plot').cloneNode(true);
    const desc=svg.querySelector('desc'); if(desc)desc.textContent=exportSummary()+' '+desc.textContent;
    for(const g of svg.querySelectorAll('[data-picked]'))g.removeAttribute('data-picked');
    svg.removeAttribute('data-highlight'); svg.removeAttribute('id'); svg.removeAttribute('hidden'); svg.removeAttribute('class');
    const bounds = $('plot').viewBox.baseVal;
    svg.setAttribute('width', '1200'); svg.setAttribute('height', String(Math.round(1200 * bounds.height / bounds.width)));
    const filename = 'GetX-' + fmt(params.width) + 'x' + fmt(params.depth) + '-' + (view === '3d' ? '轴测图' : '平面图') + '.svg';
    download(exportName(filename),'image/svg+xml;charset=utf-8', new XMLSerializer().serializeToString(svg));
    $('status').textContent = '已导出当前视图的 SVG 图纸。';
  }
  const modal = $('modal'), body = $('modal-body');
  modal.setAttribute('aria-labelledby','modal-title');
  function openModal(title) {
    $('modal-title').textContent = title; body.replaceChildren();
    if (!modal.open) modal.showModal();
  }
  $('close').onclick = () => modal.close();
  function button(label, cls, click) {
    const el = element('button','button ' + cls,label); el.type='button'; el.onclick=click; return el;
  }
  $('download').onclick = () => {
    if (!layout.ok || dirty) return;
    openModal('下载当前方案');
    body.append(element('p','modal-copy export-summary',exportSummary()));
    const choices = [
      [view === '3d' && scene ? '当前三维画面' : view==='plan' ? '当前平面图' : '当前轴测图', view === '3d' && scene ? 'PNG 图片，保留当前视角。' : 'SVG 矢量图，可缩放或打印。', downloadView],
      ['CAD 布置图','DXF，坐标单位为毫米。分层保存墙、窗、设备、工位和通道。',()=>{
        download(exportName('GetX-平面布置-毫米.dxf'),'application/dxf',PlannerDrawingExport.dxf(layout,PlannerStudyAssets.identify(layout,params.stationStyle)));
      }],
      ['桌椅与设备明细','CSV，可用 Excel 打开。含座号、尺寸、安装位置和柜体关联，使用当前户型的米制坐标原点。',()=>{
        download(exportName('GetX-摆放明细-毫米.csv'),'text/csv;charset=utf-8',PlannerDrawingExport.inventory(layout,PlannerStudyAssets.identify(layout,params.stationStyle)));
      }],
      [layout.referenceCase?'实店复原档案':'可继续编辑的方案',layout.referenceCase?'JSON，包含实店座号与预约编号，可重新打开复原模型。':'JSON，保存本店户型、窗洞、设备和试排参数。用「打开已保存的方案」恢复。',()=>{
        download(exportName('GetX-空间方案.json'),'application/json',JSON.stringify(projectFile(),null,2));
      }],
      ['尺寸三维模型', '轻量 glTF，按米保留家具尺寸、摆放位置和分区。', () => {
        const model = PlannerModel.build(layout,params);
        model.nodes[0].extras.capacityResult=exportResult();
        download(exportName('GetX-' + fmt(params.width) + 'x' + fmt(params.depth) + '-空间模型.gltf'),'model/gltf+json',JSON.stringify(model));
        $('status').textContent = '已导出三维模型，可用支持 glTF 的建模软件打开。';
      }]
    ];
    if (!sceneUnavailable && viewer()) choices.splice(1,0,['实物风格三维模型','GLB，含完整墙体、窗洞、桌椅和材质，可在三维软件中继续查看。',async()=>{
      const obj=activeModel().getModel(), name=exportName('GetX-'+fmt(params.width)+'x'+fmt(params.depth)+'-实物风格.glb');
      obj.userData.capacityResult=exportResult();
      $('status').textContent='正在打包三维模型…';
      try {
        const data=await new GetXGLTFExporter().parseAsync(obj,{binary:true,onlyVisible:true,maxTextureSize:1024});
        download(name,'model/gltf-binary',data); $('status').textContent='已导出实物风格三维模型。';
      } catch (error) { console.warn(error); $('status').textContent='三维模型导出失败，可重试或导出尺寸模型。'; }
    }]);
    for (const [title, description, action] of choices) {
      const row = element('div','template-row'), info = element('div');
      info.append(element('strong','',title),element('small','',description));
      row.append(info,button('下载','light',() => { action(); modal.close(); })); body.append(row);
    }
  };
  function modalError(message) {
    let el = body.querySelector('.modal-error');
    if (!el) { el = element('p','modal-error'); el.setAttribute('role','alert'); body.append(el); }
    el.textContent = message;
  }
  function optionsOnly(values) {
    const settings = Object.fromEntries(standardFields.filter(([key])=>key!=='roomDouble' && key!=='roomTriple').map(([key]) => [key,fieldValue(values,key)]));
    if(values.roomSpecs)settings.roomSpecs=structuredClone(values.roomSpecs);
    if(values.seatSpecs)settings.seatSpecs=structuredClone(values.seatSpecs);
    if(values.loungeSpec)settings.loungeSpec={...values.loungeSpec};
    if(values.encloseLounge===true)settings.encloseLounge=true;
    if(values.openSeatTargets)settings.openSeatTargets={...values.openSeatTargets};
    if(values.roomCounts)settings.roomCounts=Object.fromEntries(Object.entries(roomFields).map(([id,type])=>[type,fieldValue(values,id)]));
    settings.stationStyle=values.stationStyle ?? 'B';
    settings.equipment = (values.equipment ?? []).map(row => {
      const copy = {name:row.name,w:row.w,d:row.d,h:row.h,qty:row.qty,clearance:row.clearance,placement:row.placement};
      if (row.model)copy.model=row.model;
      if (row.purchaseUrl)copy.purchaseUrl=row.purchaseUrl;
      if (row.role) copy.role = row.role;
      if (row.role==='seat' && row.diningChairType) {
        copy.diningChairType=row.diningChairType;
        if(row.heightAdjustable===true)copy.heightAdjustable=true;
      }
      if (row.category) copy.category = row.category;
      if (row.niche) copy.niche = {w:row.niche.w,d:row.niche.d,h:row.niche.h};
      const wasteBin=EquipmentEditor.wasteBinFor(row);
      if(wasteBin!==undefined)copy.wasteBin=wasteBin;
      return copy;
    });
    return settings;
  }
  function validTemplate(record) {
    if (!record || typeof record.name !== 'string' || !record.name.trim() || record.name.length > 60 ||
        !record.values || typeof record.values !== 'object') return false;
    if (record.values.stationStyle !== undefined && !['A','B','V','mixed'].includes(record.values.stationStyle)) return false;
    if (record.values.equipment !== undefined && (!Array.isArray(record.values.equipment) ||
        !PlannerEngine.validateEquipment(record.values.equipment).ok)) return false;
    if(!PlannerRoomSpecs.valid(record.values.roomSpecs))return false;
    if(!PlannerMeasurements.validSeats(record.values.seatSpecs) || !PlannerMeasurements.validLounge(record.values.loungeSpec))return false;
    const targets=record.values.openSeatTargets;
    if(targets!=null && (typeof targets!=='object' || Array.isArray(targets) || ['A','B','V'].some(k=>targets[k]!=null && (!Number.isInteger(targets[k]) || targets[k]<0 || targets[k]>1000))))return false;
    const counts=record.values.roomCounts;
    if(counts!=null && (typeof counts!=='object' || Array.isArray(counts) ||
      Object.keys(roomFields).reduce((sum,id)=>sum+fieldValue(record.values,id),0)>32))return false;
    return standardFields.every(([key,,range,max]) => {
        const v = Object.hasOwn(roomFields,key)?fieldValue(record.values,key):record.values[key];
        if(optionalMeasures.has(key) && v==null)return true;
        if (['layoutMode','layoutPriority','seatTarget','vipSeats','singleRoomSizing','chairPullback','chairSideClearance'].includes(key) && v===undefined) return true;
        if ((key === 'occupiedDepth' && v == null) || (key === 'rowPassage' && v === undefined)) return true;
        if (typeof range === 'object') return Object.hasOwn(range, v) && typeof v === 'string';
        return Number.isFinite(v) && v >= range && v <= max && (!isIntegral(key) || Number.isInteger(v));
      });
  }
  function templates() {
    const data = JSON.parse(localStorage.getItem(templateKey) || '[]');
    if (!Array.isArray(data) || !data.every(validTemplate)) throw new Error('本机模板数据无法读取。');
    return data.map(r => ({name:r.name,values:optionsOnly(r.values)}));
  }
  function addRecords(records) {
    const list = templates();
    for (const record of records) {
      const normalized = optionsOnly(record.values);
      if (!list.some(item => item.name === record.name && JSON.stringify(item.values) === JSON.stringify(normalized))) {
        list.push({name:record.name,values:normalized});
      }
    }
    localStorage.setItem(templateKey, JSON.stringify(list));
  }
  $('save').onclick = () => {
    if (!layout.ok || dirty) return;
    openModal('保存为门店模板');
    body.append(element('p','modal-copy','保存自习桌椅、设备尺寸和数量、椅后通道与功能区参数。给不同采购型号起不同名称，方便在同一户型切换试排。'));
    const form = element('form'), label = element('label','field','模板名称');
    const input = element('input'); input.required = true; input.maxLength = 60;
    input.value = (params.equipment.length ? '设备清单' : $('loungeType').selectedOptions[0].text) + ' · 桌宽 ' + fmt(params.deskW * 1000) + ' mm';
    label.append(input); form.append(label);
    const actions = element('div','modal-body-actions');
    const save = element('button','button primary','保存到本机'); save.type='submit';
    actions.append(save); form.append(actions); body.append(form);
    form.onsubmit = event => {
      event.preventDefault(); const name = input.value.trim();
      if (!name) { modalError('请填写模板名称。'); return; }
      try { addRecords([{name,values:optionsOnly(params)}]); modal.close(); $('status').textContent = '模板已保存，可在模板库中复用或导出备份。'; }
      catch { modalError('本机存储不可用。可先下载此模板文件。'); if (!body.querySelector('.backup')) body.append(button('下载模板文件','light backup',() => exportTemplates([{name,values:optionsOnly(params)}]))); }
    };
    input.select();
  };
  function exportTemplates(records) {
    download('GetX-门店模板.json','application/json',JSON.stringify({format:'getx-store-templates',version:3,templates:records},null,2));
  }
  function openLibrary() {
    openModal('门店模板库');
    body.append(element('p','modal-copy','选择模板后，系统会用当前户型和过道位置重新计算布局。模板保存在当前浏览器，可导出到其他设备。'));
    let saved = [], storageError = false;
    try { saved = templates(); } catch { storageError = true; }
    const presets = [
      {name:'示例 · 会客休息区',values:optionsOnly({...defaults,loungeType:'social',loungeTarget:12})},
      {name:'示例 · 安静阅读区',values:optionsOnly({...defaults,loungeType:'quiet',loungeTarget:9})}
    ];
    for (const {name,values} of [...saved,...presets]) {
      const row = element('div','template-row'), info = element('div');
      const detail = values.equipment.length ? values.equipment.length + ' 种设备 / 家具' : (values.loungeType === 'quiet' ? '安静阅读' : '会客休息');
      const counts=values.roomCounts || {single:values.roomCount,double:0,triple:0};
      info.append(element('strong','',name),element('small','',detail + ' · 桌宽 ' + fmt(values.deskW*1000) + ' mm · 单人间 '+counts.single+' / 双人间 '+counts.double+' / 三人间 '+counts.triple));
      row.append(info,button('套用','light',() => {
        markEdited();populate(standardFields,values);
        showCuts();
        $('station-style').value=values.stationStyle;
        equipment.set(values.equipment);
        const ok = generate(); modal.close(); $('status').textContent = ok ? '已按当前门店户型套用“' + name + '”。' : '模板参数与当前户型不匹配，请调整后生成。';
      })); body.append(row);
    }
    const actions = element('div','file-actions'), file = element('input');
    file.type = 'file'; file.accept = '.json,application/json'; file.hidden=true;
    file.onchange = async () => {
      const selected = file.files[0]; if (!selected) return;
      try {
        if (selected.size > 1e6) throw new Error();
        const data = JSON.parse(await selected.text());
        if (data.format !== 'getx-store-templates' || ![1,2,3].includes(data.version) || !Array.isArray(data.templates) || data.templates.length < 1 || !data.templates.every(validTemplate)) throw new Error();
        try { addRecords(data.templates); } catch { modalError('无法写入本机模板库，请检查浏览器存储设置。'); return; }
        openLibrary(); $('status').textContent='已导入门店模板。';
      } catch { modalError('请选择从本工具导出的有效模板 JSON 文件（最大 1 MB）。'); }
      finally { file.value=''; }
    };
    actions.append(file,button('导入模板','light',() => file.click()));
    if (saved.length) actions.append(button('导出我的模板','light',() => exportTemplates(saved)));
    body.append(actions); if (storageError) modalError('本机模板库当前无法读取。');
  }
  $('library').onclick = openLibrary;
  $('open-project').onclick=()=>$('project-file').click();
  $('project-file').onchange=async event=>{
    const file=event.target.files[0];
    if (!file) return;
    try {
      if (file.size>64e6) throw new Error();
      const record=JSON.parse(await file.text()), p=record.params;
      if (record.format==='getx-floor-survey' && record.version===1) {
        if(!PlannerSurveyEditor.isValid(record.survey,$('height').valueAsNumber))throw new Error();
        applySurvey(record.survey,embeddedRaster(record.surveyImage)?record.surveyImage:'',record.survey.name);
        return;
      }
      if(record.format==='getx-store-plan' && record.version===2 && record.referenceCase==='jinan'){
        openJinanReference();
        return;
      }
      if (record.format!=='getx-store-plan' || ![1,2].includes(record.version) || !p || !validTemplate({name:'方案',values:p}) ||
          !Array.isArray(p.windows) || !Array.isArray(p.equipment) ||
          (p.survey ? !PlannerSurveyEditor.isValid(p.survey,p.height) : !PlannerEngine.generate(p).ok)) throw new Error();
      survey=p.survey?{...p.survey,name:String(p.survey.name || '测绘户型').slice(0,80),windows:p.survey.windows || [],obstacles:p.survey.obstacles || []}:null;
      $('survey-lounge-limit').value=p.maxLoungeDistance==null?'':String(p.maxLoungeDistance);
      surveyImage=survey && embeddedRaster(record.surveyImage)?record.surveyImage:'';
      shenyang=!survey && record.shenyang===true; source='custom';  $('project').value=source;
      measuredKey=p.measuredFurniture?deskKey(p):'';populate(fields,p);
      $('station-style').value=p.stationStyle || 'B';
      equipment.set(p.equipment); showCuts(); windows.set(survey?[]:p.windows);
      $('store-context').textContent=(shenyang?'沈阳试排 · ':'')+'已打开 '+file.name;
      generate(); scene?.reset(); $('status').textContent='方案已恢复，可调整参数或继续查看三维模型。';
    } catch { $('status').textContent='无法读取此方案。请选择从本工具导出的有效空间方案 JSON 文件（最大 64 MB）。'; }
    finally { event.target.value=''; }
  };
  function loadExample(key) {
    survey=null;surveyImage='';
    const project=key==='basic' ? {...defaults,roomCount:0,layoutMode:'store'} : PlannerExamples.build(key);
    measuredKey='';populate(fields,project);
    source=key; shenyang=false;  $('project').value=key;
    $('station-style').value=key==='basic'?'B':'mixed';
    equipment.set(project.equipment,{demo:key!=='basic'}); showCuts(); windows.set(project.windows??[]);
    $('store-context').textContent=key==='basic'?'空白窗表，可按新店实测录入窗洞和家具清单。':project.description+' 轮廓和窗位采用演示尺寸。';
    $('status').textContent='';
    generate(); scene?.reset();
  }
  function applySurvey(data,imageUrl,name) {
    survey={...data,name:String(name || '测绘户型').slice(0,80),windows:data.windows || [],obstacles:data.obstacles || []};
    surveyImage=imageUrl || '';
    shenyang=false;source='custom';$('project').value=source;
    $('store-context').textContent=survey.note || '按本户型试排。可在下方修改桌椅、房间数量和设备。';
    showCuts();view='3d';
    const valid=generate();
    $('status').textContent=valid?'已按户型和设备清单生成布局。':'已载入户型，请查看预览区的尺寸提示。';
  }
  function editSurvey(options) {
    PlannerSurveyEditor.open({...options,height:$('height').valueAsNumber,onApply:applySurvey});
  }
  $('import-survey').onclick=()=>editSurvey({});
  $('edit-survey').onclick=()=>editSurvey({survey,imageUrl:surveyImage,name:survey.name});
  $('save-survey').onclick=()=>{
    const data={format:'getx-floor-survey',version:1,survey};
    if(embeddedRaster(surveyImage))data.surveyImage=surveyImage;
    download('GetX-户型草案.json','application/json',JSON.stringify(data,null,2));
  };
  async function useCaseSource(options){
    if(options.caseKey==='jinan-new')return editSurvey(options);
    const city=options.name.startsWith('济南')?'jinan':'beijing';
    try {
      if(!window.PlannerSurveyImages?.[city])await new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='references/'+city+'-source.js';
        script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
      editSurvey({...options,imageUrl:window.PlannerSurveyImages[city]});
    }catch {editSurvey(options);}
  }
  PlannerSurveyCases.mount($('survey-cases'),useCaseSource,key=>{
    intake.selectCase(key);
    if(key==='jinan-new')intake.setJinanProgram();
    $('auto-design').requestSubmit();
  });
  $('project').onchange=()=>loadExample($('project').value);
  let hasAutoResult=false, initialView='', pendingBuild=null;
  const workspace=$('planner-workspace'), advanced=$('show-advanced');
  function presentResult(){
    const stage=document.querySelector('.drawing');
    (view==='3d'?stage:workspace).scrollIntoView({block:'start'});
    if(pendingBuild && pendingBuild===layout && view==='3d')tour.play(layout,{automatic:true});
    pendingBuild=null;
  }
  function workspaceMode(detail,visible) {
    if(!visible)scene?.exitFloorWalk();
    workspace.hidden=!visible;
    document.body.dataset.plannerView=visible?'result':'brief';
    for(const nav of document.querySelectorAll('[data-open-result]'))nav.disabled=!hasAutoResult;
    document.dispatchEvent(new CustomEvent('planner-view-change',{detail:{view:document.body.dataset.plannerView}}));
    workspace.classList.toggle('auto-only',!detail);
    advanced.setAttribute('aria-expanded',String(detail));
    advanced.textContent=detail?'收起详细规划工具':'打开详细规划工具';
    $('library').hidden=!detail;
    $('download').hidden=!visible;
  }
  function displayResult(input,image,best) {
      clearTimeout(timer);
      survey=input.survey;surveyImage=image;
      source='custom';shenyang=false;$('project').value=source;
      measuredKey=best.measured?deskKey(input):'';populate(fields,input);
      $('station-style').value='mixed';
      $('survey-lounge-limit').value=String(input.maxLoungeDistance || '');
      equipment.set(input.equipment,{demo:true});windows.set([]);
      $('store-context').textContent=survey.note;
      const first=initialView;initialView='';
      showCuts();view=['chairs','plan'].includes(first)?'plan':'3d';
      // A background recalculation keeps the active measurement field on screen.
      hasAutoResult=true;workspaceMode(false,!best.automatic);
      $('result-title').textContent=survey.name+' · 座位设计图';
      const valid=generate(best.layout);
      pendingBuild=valid && view==='3d' && !['door','lounge','service','waste-bin'].includes(first) && !sceneUnavailable?layout:null;
      if(!best.automatic)presentResult();
      if(first==='door' && valid && !sceneUnavailable && layout.loungeDoors?.length)$('partition-focus').click();
      if(first==='lounge' && valid && !sceneUnavailable)scene?.focus('lounge');
      if(first==='service' && valid && !sceneUnavailable && !scene?.focus('service'))scene?.focus('lounge');
      if(first==='waste-bin' && valid && !sceneUnavailable && !scene?.focus('wasteBin'))scene?.focus('lounge');
  }
  const intake=PlannerAutoDesign.mount({
    onInvalidate(){
      hasAutoResult=false;
      pendingBuild=null;
      workspaceMode(false,false);
      tour.stop?.();
    },
    onResult:displayResult
  });
  function setJinanBrief(){
    const {seatTarget,openSeatTargets,roomCounts}=PlannerJinanAsBuilt.program;
    const values={target:seatTarget,window:openSeatTargets.A,immersive:openSeatTargets.B,vip:openSeatTargets.V,...roomCounts};
    for(const [id,value] of Object.entries(values))$('brief-'+id).value=value;
    $('brief-target').dispatchEvent(new Event('input',{bubbles:true}));
  }
  function openJinanReference(){
    intake.selectCase('jinan',true);
    setJinanBrief();
    const shell=PlannerSurveyDrafts.build('jinan',{asBuilt:true});
    const {params,layout}=PlannerJinanAsBuilt.build(shell);
    displayResult(params,'',{layout,measured:true});
  }
  advanced.onclick=()=>{
    const open=advanced.getAttribute('aria-expanded')!=='true';
    if(open && !hasAutoResult) {
      intake.cancel();
      workspaceMode(true,true);
      if(!layout)loadExample('capacity150');
    }else workspaceMode(open,open||hasAutoResult);
    if(open && pendingBuild)presentResult();
    else if(open)workspace.scrollIntoView({block:'start'});
  };
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-open-brief]')){
      tour.stop();workspaceMode(false,false);window.scrollTo({top:0,behavior:'instant'});
    }else if(event.target.closest('[data-open-result]') && hasAutoResult){
      workspaceMode(false,true);scene?.resize();presentResult();
    }
  });
  $('play-build').onclick=()=>{
    view='3d';draw();
    if(scene && !sceneUnavailable)tour.play(layout);
    else $('status').textContent='当前浏览器仅支持简化轴测图。动态建模需要 WebGL。';
  };
  workspaceMode(false,false);
  const link=new URLSearchParams(location.search);
  const example=link.get('example');
  if(example==='jinan' && link.get('layout')==='asbuilt'){
    initialView=link.get('view') || '';
    openJinanReference();
  }else if(['jinan','jinan-new','beijing'].includes(example)){
    intake.selectCase(example,example==='jinan' && link.get('boundary')==='store');
    if(example==='jinan' && link.get('layout')==='trial')setJinanBrief();
    if(example==='jinan-new')intake.setJinanProgram();
    const dining=link.get('lounge');
    if(dining==='large'||dining==='small')intake.setDiningSize(dining);
    // Use the furniture linked with the sample even if the viewer saved another chair.
    if(link.get('furniture')==='short')intake.setFurniture(PlannerExamples.shortFurniture);
    if(link.get('furniture')==='measured')intake.useMeasured();
    initialView=link.get('view');
    planDetail=link.get('view')==='chairs'?'chairs':'districts';
    $('auto-design').requestSubmit();
  }

})();
