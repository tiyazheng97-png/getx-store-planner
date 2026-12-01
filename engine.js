(function (root) {
  'use strict';
  const motion=typeof module!=='undefined' && module.exports?require('./chair-motion.js'):root.PlannerChairMotion;

  // Metres. The southwest floor corner is (0, 0), and z increases upwards.
  const defaults = Object.freeze({
    width: 12, depth: 9, height: 3, shape: 'rect', cutW: 3, cutD: 2,
    entrySide:'south', loungeSide:'auto', loungeOffset:0, aisleX: 5.4, aisleW: 1.2,
    layoutMode:'rows',layoutPriority:'balanced',seatTarget:50,vipSeats:0,singleRoomSizing:'standard',
    deskW: 1.2, deskD: 0.65, deskH: 0.75,
    chairW: 0.5, chairD: 0.5, chairH: 0.82, ...motion.defaults,
    roomCount: 2, loungeType: 'social', loungeTarget: 12,
    equipment: Object.freeze([]), rowPassage: 0.9, occupiedDepth: null
  });
  const ranges = {
    width: ['门店面宽', 2, 40], depth: ['门店进深', 2, 40], height: ['净高', 1.8, 8],
    rowPassage: ['椅后横向净宽', 0.3, 4], aisleX: ['过道左边距', 0, 40], aisleW: ['主过道宽', 0.6, 4],
    deskW: ['桌宽', 0.4, 3], deskD: ['桌深', 0.3, 2], deskH: ['桌高', 0.3, 1.5],
    chairPullback:['拉椅行程',.05,1.2],chairSideClearance:['椅侧活动余量',0,.5],
    chairW: ['椅宽', 0.25, 1.5], chairD: ['椅深', 0.25, 1.5], chairH: ['椅高', 0.3, 1.6],
    roomCount: ['单间数', 0, 32], loungeTarget: ['休息区面积', 0, 1600],
    loungeOffset:['入口至休息区距离',0,40]
  };
  // Prototype design assumptions: a transverse passage behind each row,
  // and an additional gap between the chair footprint and the desk.
  const wall = 0.08, edge = 0.06;
  const eps = 1e-8;
  const fits = (available, required) => available + eps >= required;
  const countFit = (available, pitch) => Math.max(0, Math.floor((available + eps) / pitch));
  const clean = n => Math.round(n * 1e6) / 1e6;

  const numeric = v => typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
  const entrySides=['south','east','north','west'];

  // Plan in entrance-relative coordinates. In that space x follows the entrance
  // wall from the person's left to right and +y points into the store.
  function toWorld(plan,turn,width,depth) {
    function point(x,y) {
      switch (turn) {
        case 1: return {x:clean(width-y),y:clean(x)};
        case 2: return {x:clean(width-x),y:clean(depth-y)};
        case 3: return {x:clean(y),y:clean(depth-x)};
        default: return {x:clean(x),y:clean(y)};
      }
    }
    const e=plan.entrance;
    const begin=point(e.x,e.y), end=point(e.x+e.w,e.y);
    plan.entrance={...begin,x2:end.x,y2:end.y,w:e.w,offset:e.x,side:entrySides[turn],edge:turn};
    plan.entrySide=entrySides[turn];
    const lounge=plan.zones.find(z=>z.kind==='lounge');
    plan.loungeSide=lounge ? (lounge.x+lounge.w/2<=e.x ? 'left' : 'right') : null;
    plan.loungeOffset=lounge ? lounge.y : null;
    if (!turn) return;

    const direction=side=>entrySides[(entrySides.indexOf(side)+turn)%4];
    function transform(r) {
      const a=point(r.x,r.y), b=point(r.x+r.w,r.y+r.d);
      r.x=Math.min(a.x,b.x); r.y=Math.min(a.y,b.y);
      r.w=clean(Math.abs(a.x-b.x)); r.d=clean(Math.abs(a.y-b.y));
      for (const key of ['front','facing','side']) if (entrySides.includes(r[key])) r[key]=direction(r[key]);
      if (Number.isInteger(r.wallEdge)) r.wallEdge=(r.wallEdge+turn)%4;
      if(r.wasteBin){transform(r.wasteBin.bay);transform(r.wasteBin.opening);}
    }
    for (const collection of [plan.boxes,plan.zones,plan.equipmentClearances,plan.roomDoors,plan.roomClearances,plan.loungeDoors,plan.seatBlocks || []]) collection.forEach(transform);
    if(plan.loungeEnclosure)transform(plan.loungeEnclosure.inside);
    const fp=plan.footprint.map(p=>point(p.x,p.y));
    // Keep original world wall indices and offsets for measured windows and exports.
    plan.footprint=fp.slice(4-turn).concat(fp.slice(0,4-turn));
    plan.windows.forEach(w=>{w.edge=(w.edge+turn)%4;});
  }

  function measuredWindows(rows, plan, height) {
    plan.windows = [];
    if (!Array.isArray(rows) || rows.length > 120) return '一个户型最多可登记 120 个窗洞。';
    for (const [i, input] of rows.entries()) {
      const label = '第 ' + (i + 1) + ' 扇窗';
      const {edge, offset, w, sill, h} = input || {};
      const a = plan.footprint[edge], b = plan.footprint[(edge + 1) % plan.footprint.length];
      if (!Number.isInteger(edge) || !a || ![offset,w,sill,h].every(Number.isFinite) || offset < 0 || sill < 0 || w < .01 || h < .01) return label + '须填写所在墙、起点距墙角、洞口宽高和窗台高。';
      const length = Math.hypot(b.x-a.x,b.y-a.y);
      if (!fits(length,offset+w) || !fits(height,sill+h)) return label + '超出所在墙范围，请核对墙长、净高和洞口尺寸。';
      const door = plan.entrance;
      const doorOffset=door.offset??door.x;
      if (edge === (door.edge??0) && offset < doorOffset+door.w-eps && offset+w > doorOffset+eps) return label + '与入口门洞重叠。';
      if (plan.windows.some(v=>v.edge===edge && offset < v.offset+v.w-eps && offset+w > v.offset+eps)) return label + '与同一面墙上的另一扇窗占用相同墙段。';
      plan.windows.push({edge,offset,w,sill,h});
    }
    return '';
  }

  function validateEquipment(rows) {
    const errors = [], items = [];
    if (!Array.isArray(rows) || rows.length > 40) return {ok:false, errors:['设备清单须为数组，最多支持 40 种。'], items};
    let total = 0;
    for (const [index, row] of rows.entries()) {
      if (!row || typeof row !== 'object') {
        errors.push('第 ' + (index + 1) + ' 项设备格式有误。');
        continue;
      }
      const name = typeof row.name === 'string' ? row.name.trim() : '';
      const label = name || ('第 ' + (index + 1) + ' 项设备');
      if (!name) errors.push(label + '须填写名称。');
      if (!['floor','counter','countertop','undercounter'].includes(row.placement)) errors.push(label + '须选择摆放方式。');
      const item = {name, placement:row.placement};
      if (['serviceCounter','water','fridge','microwave','printer'].includes(row.category)) item.category=row.category;
      if (row.role != null) {
        if (!['device','table','seat'].includes(row.role)) errors.push(label + '的用途无效。');
        else if (row.placement === 'floor') item.role = row.role;
      }
      if(item.role==='seat' && ['small','large'].includes(row.diningChairType)){
        item.diningChairType=row.diningChairType;
        if(row.diningChairType==='small')item.heightAdjustable=true;
      }
      const invalid = [];
      for (const [key, text, min, max] of [
        ['w','宽',0.01,40],['d','深',0.01,40],['h','高',0.01,40],['clearance','前方净空',0,6],['qty','数量',1,120]
      ]) {
        const n = numeric(row[key]);
        item[key] = n;
        if (!Number.isFinite(n) || n < min || n > max || (key === 'qty' && !Number.isInteger(n))) invalid.push(text);
      }
      if (invalid.length) errors.push(label + '须补全或修正' + invalid.join('、') + '（尺寸 0.01–40 m，净空 0–6 m，数量 1–120 件整数）。');
      if (row.niche != null) {
        if (row.placement !== 'counter') errors.push(label + '须选择落地支撑柜才能设置柜下开口。');
        const n={w:numeric(row.niche.w), d:numeric(row.niche.d), h:numeric(row.niche.h)};
        if (Object.values(n).some(v=>!Number.isFinite(v) || v<0.01 || v>40)) {
          errors.push(label + '须填写柜下开口的实测净宽、净深和净高。');
        } else if (!fits(item.w,n.w) || !fits(item.d,n.d) || n.h>=item.h) {
          errors.push(label + '开口不能超出柜体宽深，净高须低于柜体总高以保留台面。');
        } else item.niche=n;
      }
      if(row.wasteBin===null || row.wasteBin===false)item.wasteBin=null;
      else if(row.wasteBin!==undefined){
        const bin={bayWidth:numeric(row.wasteBin?.bayWidth),openingWidth:numeric(row.wasteBin?.openingWidth),openingDepth:numeric(row.wasteBin?.openingDepth)};
        if(row.placement!=='counter')errors.push(label+'须选择落地支撑柜才能设置嵌入式垃圾桶。');
        else if(Object.values(bin).some(v=>!Number.isFinite(v)||v<.01||v>40))
          errors.push(label+'须填写垃圾桶柜格宽度和台面投放口的宽、深。');
        else if(!fits(item.w,bin.bayWidth)||!fits(bin.bayWidth,bin.openingWidth)||!fits(item.d,bin.openingDepth))
          errors.push(label+'的垃圾桶柜格须位于柜内，投放口须放得进柜格和台面。');
        else if(item.niche && !fits((item.w-item.niche.w)/2,bin.bayWidth))
          errors.push(label+'居中的柜下开口两侧空间不足以容纳独立垃圾桶柜格，请调整柜体、开口或柜格宽度。');
        else item.wasteBin=bin;
      }
      total += item.qty;
      items.push(item);
    }
    if (total > 120) errors.push('设备总量超过 120 件。');
    return {ok:errors.length === 0, errors, items};
  }

  // Each module has a fixed operating face. Countertop appliances share their
  // supporting counter's approach and occupy a non-overlapping strip on its top.
  function floorDispenser(unit){
    return unit.placement==='floor' && (unit.category==='water'||!unit.category&&/饮水机/.test(unit.name));
  }
  function inventoryModules(items, height, passage, smallLounge) {
    const units = items.flatMap((item, i) => Array.from({length:item.qty}, (_, j) => ({
      ...item, group:'equipment-' + (i+1) + '-' + (j+1), x:0, y:0, z:0, front:'north'
    })));
    // The whole bin bay stays free for opening its lid and emptying the bin.
    const counters = units.filter(u => u.placement === 'counter').map(u => ({u, used:u.wasteBin?.bayWidth??0, supported:[]}));
    // A floor dispenser in the small lounge occupies a cabinet end and faces
    // the same service aisle. Keep the pair together throughout bank packing.
    const dispensers=smallLounge?units.filter(floorDispenser):[];
    const service=counters.filter(({u})=>u.category==='serviceCounter'||!u.category&&/服务柜|设备柜|储物柜|休息区柜/.test(u.name));
    if(!service.length && counters.length===1)service.push(counters[0]);
    if(dispensers.length && !service.length)return {error:'小休息区的落地饮水机需要紧邻服务柜，请在休息区家具中登记服务柜。'};
    if(dispensers.length>2*service.length)return {error:'小休息区的服务柜两端不足以紧邻全部落地饮水机，请调整柜子或饮水机数量。'};
    for(const [i,water] of dispensers.entries())(service[i%service.length].water??=[]).push(water);
    const appliances = units.filter(u => u.placement === 'countertop').sort((a,b) => b.d-a.d || b.w-a.w);
    for (const u of units) if (!fits(height,u.h)) return {error:u.name + '高度超过门店净高。'};
    for (const u of appliances) {
      const usable = counters.filter(({u:c,used}) =>
        fits(c.w-used,u.w) && fits(c.d,u.d) && fits(height,c.h+u.h)
      ).sort((a,b) => (a.u.w-a.used) - (b.u.w-b.used));
      if (!usable.length) return {error:u.name + (counters.some(c=>c.u.wasteBin)?'在预留垃圾桶柜格后没有合适的台面空间。':'在当前柜面排布中放不下。')+'请核对支撑柜数量、可用台面宽深和叠放总高，或改为独立落地。'};
      const c = usable[0];
      c.supported.push({...u, x:c.used, y:c.u.d-u.d, z:c.u.h, supportGroup:c.u.group});
      c.used += u.w;
    }
    // Assign one clear opening per appliance. An augmenting path permits an
    // earlier, smaller device to move when a later one needs that particular bay.
    const openings=counters.filter(c=>c.u.niche);
    const assignments=new Map();
    function assign(device,visited) {
      for (const counter of openings) {
        const n=counter.u.niche;
        if (visited.has(counter) || !fits(n.w,device.w) || !fits(n.d,device.d) || !fits(n.h,device.h)) continue;
        visited.add(counter);
        const other=assignments.get(counter);
        if (other && !assign(other,visited)) continue;
        assignments.set(counter,device);
        return true;
      }
      return false;
    }
    for (const u of units.filter(unit=>unit.placement==='undercounter')) {
      if (!assign(u,new Set())) return {error:u.name + '没有可用且尺寸合适的柜下开口，请核对实测净宽、净深、净高及数量（每个开口一台）。'};
    }
    for (const [counter,device] of assignments) {
      const c=counter.u;
      counter.supported.push({...device, x:(c.w-device.w)/2, y:c.d-device.d, z:0, supportGroup:c.group});
    }

    const modules = [];
    function simple(u, supported = []) {
      const front = Math.max(passage,u.clearance,...supported.map(a=>a.clearance));
      modules.push({w:u.w,d:u.d,front,back:0,usage:u.placement,parts:[u,...supported]});
    }
    for(const {u,supported,water} of counters){
      if(!water){simple(u,supported);continue;}
      const d=Math.max(u.d,...water.map(v=>v.d)),w=u.w+water.reduce((sum,v)=>sum+v.w,0);
      const front=Math.max(passage,u.clearance,...supported.map(v=>v.clearance),...water.map(v=>v.clearance));
      function sideParts(left,right){
        const x=left?.w??0;
        const parts=[u,...supported].map(v=>({...v,x:v.x+x,y:v.y+d-u.d}));
        if(left)parts.push({...left,x:0,y:d-left.d,adjacentCounterGroup:u.group});
        if(right)parts.push({...right,x:x+u.w,y:d-right.d,adjacentCounterGroup:u.group});
        return parts;
      }
      modules.push({w,d,front,back:0,usage:'counter',parts:sideParts(water[0],water[1]),otherEnd:sideParts(water[1],water[0])});
    }
    const floor = units.filter(u=>u.placement==='floor');
    floor.filter(u=>!['table','seat'].includes(u.role) && !dispensers.includes(u)).forEach(u=>simple(u));
    const seats = floor.filter(u=>u.role==='seat');
    const tables=floor.filter(u=>u.role==='table');
    for (const table of tables) {
      const banks = [[],[]], widths = [0,0];
      for (let i = 0; i < seats.length;) {
        const seat=seats[i];
        // Bar stools line one long edge. Dining chairs share both long edges.
        const sides=seat.diningChairType==='small'?[0]:[0,1];
        if(seat.diningChairType==='large' && banks[1].length<banks[0].length)sides.reverse();
        const bank=sides.find(side=>fits(table.w-widths[side],seat.w));
        if(bank==null){i++;continue;}
        banks[bank].push(seat);widths[bank]+=seat.w;seats.splice(i,1);
      }
      // Unlabelled furniture from saved custom projects keeps its original seating arrangement.
      const specifiedDining=banks.some(bank=>bank.some(s=>s.diningChairType));
      if(banks[1].length && !specifiedDining){
        while(banks[0].length>banks[1].length+1){
          const i=banks[0].findIndex(s=>fits(table.w-widths[1],s.w));
          if(i<0)break;
          const [s]=banks[0].splice(i,1);banks[1].push(s);widths[0]-=s.w;widths[1]+=s.w;
        }
      }
      const depths = banks.map(b=>Math.max(0,...b.map(s=>s.d)));
      const doubleSided = banks[1].length > 0;
      const seatedTable=specifiedDining && !table.clearance;
      const sideLane = doubleSided ? Math.max(passage,table.clearance) : 0;
      const d = depths[0]+table.d+depths[1];
      const parts = [{...table,y:depths[0],front:doubleSided?'east':'north',seatedTable}];
      for (const [i,bank] of banks.entries()) {
        const gap = (table.w-widths[i]) / (bank.length+1);
        let x=gap;
        for (const s of bank) {
          parts.push({...s,x,y:i===0?depths[0]-s.d:depths[0]+table.d,front:i===0?'south':'north'});
          x += s.w+gap;
        }
      }
      const dining={
        usage:'table',w:table.w+sideLane,d,parts,
        front:seatedTable && !doubleSided?0:Math.max(passage,doubleSided?0:table.clearance,...banks[1].map(s=>s.clearance)),
        back:banks[0].length?Math.max(passage,...banks[0].map(s=>s.clearance)):0
      };
      if(!doubleSided&&banks[0].length) {
        // A single bank of stools can face a wall bar. Its chair backs open
        // onto the common service lane; the adjacent clear end independently
        // serves the table at its full specified operating clearance.
        dining.wallBar={usage:'table',w:table.w+(seatedTable?0:Math.max(passage,table.clearance)),d,
          front:dining.back,back:0,parts:parts.map(u=>({...u,y:d-u.y-u.d,front:u===parts[0]?'east':'north'}))};
      }
      modules.push(dining);
    }
    // Seats with a specified table arrangement must fit at their table to count.
    if(seats.some(s=>s.diningChairType))return {modules,unplacedDining:true};
    seats.forEach(u=>simple(u));
    return {modules, looseSeats:seats.length && floor.some(u=>u.role==='table') ? seats.length : 0};
  }

  // Two facing banks share one uninterrupted service aisle. Counter rows and
  // dining rows are paired when both exist. Each lane runs through to an edge.
  function packBanks(modules, span) {
    if (modules.some(m=>!fits(span,m.w))) return null;
    const rows = [];
    for (const role of ['counter','table','other']) {
      const list = modules.filter(m=>role==='other' ? !['counter','table'].includes(m.usage) : m.usage===role)
        .sort((a,b)=>b.w-a.w);
      for (const m of list) {
        let row;
        for (const candidate of rows) {
          if (role!=='other' && candidate.role!==role) continue;
          if (fits(span-candidate.w,m.w) && (!row || candidate.w>row.w)) row=candidate;
        }
        if (!row) { row={role,w:0,d:0,front:0,back:0,entries:[]}; rows.push(row); }
        row.entries.push({m,x:row.w});
        row.w+=m.w; row.d=Math.max(row.d,m.d);
        row.front=Math.max(row.front,m.front); row.back=Math.max(row.back,m.back);
      }
    }
    const counters=rows.filter(r=>r.role==='counter'), tables=rows.filter(r=>r.role==='table');
    const ordered=[];
    while(counters.length && tables.length) ordered.push(counters.shift(),tables.shift());
    ordered.push(...counters,...tables,...rows.filter(r=>r.role==='other'));
    let d=0;
    for (let i=0; i<ordered.length; i+=2) {
      const a=ordered[i], b=ordered[i+1];
      d+=a.back; a.y=d; a.flip=false; d+=a.d+Math.max(a.front,b?.front||0);
      if (b) { b.y=d; b.flip=true; d+=b.d+b.back; }
    }
    return {w:Math.max(...rows.map(r=>r.w)),d,rows:ordered};
  }

  // Face the bar towards the cabinet and allocate spare room depth to the
  // common aisle. The cabinet back and the outer table edge then meet the walls.
  function wallAlignedPack(pack,frame,rotated){
    if(pack.rows.length!==2)return pack;
    const [counter,table]=pack.rows;
    if(counter.role!=='counter' || table.role!=='table' || !table.flip || table.back ||
        !table.entries.some(({m})=>m.parts.some(u=>u.diningChairType==='small')))return pack;
    const depth=rotated?frame.inside.w:frame.inside.d,extra=depth-pack.d;
    if(extra<=eps)return pack;
    return {...pack,d:depth,rows:[{...counter,front:counter.front+extra},{...table,y:table.y+extra,front:table.front+extra}]};
  }

  function loungeModule() {
    return typeof module!=='undefined'&&module.exports?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
  }
  function loungeFrames(edges,bay,minW,minD,p,flexible,strict=false){
    const spec=p.loungeSpec;
    if(!spec)return loungeModule().frames(edges,bay,minW,minD,p.loungeTarget,p.loungeOffset,flexible,strict);
    const reserve=(spec.doorClear??.50)+loungeModule().doorAllowance;
    const choices=[];
    const sizes=spec.autoSize ? [[minW,minD]] : [[spec.width,spec.depth],[spec.depth,spec.width]];
    for(const [w,d] of sizes){
      if(minW>w+eps||minD>d+eps)continue;
      for(const f of loungeModule().frames(edges,bay,w,d,spec.autoSize?p.loungeTarget:0,p.loungeOffset,flexible)){
        if(f.w+reserve<=bay.w+eps)choices.push({...f,doorClear:spec.doorClear??.50,landingDepth:reserve});
      }
    }
    return choices;
  }
  function chooseEquipmentLounge(inventory, wings, p, roomW, roomD, passage, retainsRooms, search,edges) {
    if(search?.loungeChoices) {
      const saved=search.loungeChoices[search.index];
      if(!saved)return null;
      const bay=saved.sourceIndices?{...saved.bay,sources:saved.sourceIndices.map(i=>wings[i])}:wings[saved.bayIndex];
      return {...saved,bay};
    }
    const options=[];
    const {modules}=inventory;
    const packs=[modules];
    if(modules.some(m=>m.wallBar)){
      const wallSide=modules.map(m=>m.wallBar||m);
      // Open the stools onto the service-counter aisle when the two layouts fit equally.
      if(modules.some(m=>m.wallBar && m.parts.some(part=>part.diningChairType==='small')))packs.unshift(wallSide);
      else packs.push(wallSide);
    }
    const candidates=[...wings];
    if(search&&p.survey) {
      // A counter or lounge table may straddle several measured wall events.
      // Borrow only the common, unobstructed depth along the same aisle.
      const sides=new Map();
      for(const b of wings) {
        const id=b.side+'/'+b.aisleX;
        if(!sides.has(id))sides.set(id,[]);
        sides.get(id).push(b);
      }
      for(const list of sides.values()) {
        list.sort((a,b)=>a.front-b.front);
        for(let i=0;i<list.length;i++) {
          const first=list[i];let w=first.w;
          for(let j=i+1;j<list.length&&Math.abs(list[j-1].back-list[j].front)<eps;j++) {
            w=Math.min(w,list[j].w);
            candidates.push({...first,x:first.side==='left'?first.aisleX-w:first.x,w,back:list[j].back,sources:list.slice(i,j+1)});
          }
        }
      }
    }
    for (const bay of loungeBays(candidates,p)) {
      const flexible=flexibleLounge(p);
      const available=bay.back-(flexible?bay.front:p.loungeOffset);
      for (const units of packs)for (const rotated of [false,true]) {
        const widest=Math.max(...units.map(m=>m.w));
        const maxSpan=rotated?available-passage:bay.w;
        const spans=new Set([maxSpan,widest]),packSizes=new Set();
        for (let w=widest;w<maxSpan;w+=0.25) spans.add(w);
        for (const span of spans) {
          if (span>maxSpan+eps) continue;
          const pack=packBanks(units,span);
          if (!pack) continue;
          // In a rotated bank each serving lane terminates at the south cross
          // passage, which connects them all laterally to the main entrance.
          const minW=rotated?pack.d:pack.w, minD=rotated?pack.w+passage:pack.d;
          if (!fits(bay.w,minW) || !fits(available,minD)) continue;
          const dimensions=clean(minW)+'/'+clean(minD);
          if(packSizes.has(dimensions))continue;
          packSizes.add(dimensions);
          for(const frame of loungeFrames(edges,bay,minW,minD,p,flexible)) {
            const {w,d,start}=frame;
            if(bay.sources && (start>=bay.sources[0].back-eps || start+d<=bay.sources.at(-1).front+eps))continue;
            const roomCapacity=wings.reduce((sum,b)=>{
              const pitch=roomD+passage;
              const rows=bay===b ? countFit(start-b.front,pitch)+countFit(b.back-start-d,pitch) : countFit(b.back-b.front,pitch);
              return sum+countFit(b.w,roomW)*rows;
            },0);
            options.push({bay,w,d,start,frame,pack:wallAlignedPack(pack,frame,rotated),rotated,area:clean(w*d),reserved:clean(bay.w*d),shortage:Math.max(0,p.roomCount-roomCapacity)});
          }
        }
      }
    }
    options.sort((a,b)=>a.shortage-b.shortage || a.area-b.area || a.reserved-b.reserved || Math.abs(a.start)-Math.abs(b.start) || a.d-b.d);
    if (search) {
      // Identical bank footprints recur at consecutive trial spans. Test different
      // footprints on each allowed side, with the actual open and private seats fitted.
      const seen=new Set(), alternatives=[];
      for (const option of options) {
        const key=[option.bay.side,option.bay.x,option.bay.front,option.bay.back,option.start,option.rotated,clean(option.w),clean(option.d)].join('/');
        if (seen.has(key)) continue;
        seen.add(key);
        alternatives.push(option);
      }
      search.count=alternatives.length;
      search.loungeChoices=alternatives.map(option=>option.bay.sources
        ? {...option,bay:{...option.bay,sources:null},sourceIndices:option.bay.sources.map(b=>wings.indexOf(b))}
        : {...option,bayIndex:wings.indexOf(option.bay),bay:null});
      return alternatives[search.index];
    }
    return options.find(retainsRooms) || options[0];
  }

  function loungeBays(bays,p) {
    return bays.filter(b=>b.w>eps && (flexibleLounge(p) || (p.loungeOffset>=b.front-eps && p.loungeOffset<b.back-eps))
      && (p.loungeSide==='auto' || p.loungeSide===b.side));
  }
  function flexibleLounge(p){
    return p.loungeOffset===0 && (p.survey || p.layoutMode==='capacity' && p.loungeSide==='auto');
  }

  function faceWasteBayToDispenser(plan){
    const dispensers=plan.boxes.filter(floorDispenser);
    if(!dispensers.length)return;
    const centerDistance=(a,b)=>Math.hypot(a.x+a.w/2-b.x-b.w/2,a.y+a.d/2-b.y-b.d/2);
    for(const cabinet of plan.boxes.filter(b=>b.wasteBin)){
      const linked=dispensers.filter(w=>w.adjacentCounterGroup===cabinet.group);
      const candidates=linked.length?linked:dispensers;
      const widthwise=cabinet.front==='north'||cabinet.front==='south';
      const axis=widthwise?'x':'y',span=widthwise?'w':'d';
      const mirrored=r=>clean(2*cabinet[axis]+cabinet[span]-r[axis]-r[span]);
      const {bay,opening}=cabinet.wasteBin,other={...bay,[axis]:mirrored(bay)};
      const distance=r=>Math.min(...candidates.map(w=>centerDistance(r,w)));
      if(distance(other)+eps>=distance(bay))continue;
      // Reflect the whole top arrangement together. The fridge stays in its centred niche.
      const top=plan.boxes.filter(b=>b.supportGroup===cabinet.group&&b.placement==='countertop');
      const groups=new Set(top.map(b=>b.group));
      for(const r of [bay,opening,...top,...plan.equipmentClearances.filter(c=>groups.has(c.group))])r[axis]=mirrored(r);
    }
  }

  function placeEquipmentLounge(plan,choice,passage,zone,freeBays,operationPassage) {
    const {bay,w,d,frame,pack,rotated}=choice;
    const left=bay.side==='left',loungeX=frame.x;
    zone('lounge',plan.serviceOnly?'服务角':'休息区',loungeX,frame.y,w,d);
    // Any strip between the lounge and the main aisle serves as its entry.
    const gap=bay.w-w, gapX=left?loungeX+w:bay.x;
    if (gap>eps && !freeBays && !frame.landingDepth) zone('passage','休息区入口',gapX,bay.front,gap,d);
    if (gap>eps && (freeBays || frame.landingDepth)) {
      // Keep a direct connection from every service lane to the main aisle.
      // The intervening strips touch that same aisle, so they can host study desks.
      const lanes=loungeModule().passages(pack,rotated,passage,frame).map(([a,b])=>[a-frame.y,b-frame.y]);
      let end=0;
      for (const [start,stop] of lanes) {
        if (freeBays && start>end+eps) freeBays.push({...bay,x:gapX,w:gap,front:bay.front+end,back:bay.front+start});
        const lo=Math.max(start,end);
        if (stop>lo+eps){
          const land=frame.landingDepth||0;
          if(land)zone('doorLanding','休息区门前退让区',left?gapX:gapX+gap-land,bay.front+lo,land,stop-lo);
          if(gap-land>eps)zone('passage','休息区入口',left?gapX+land:gapX,bay.front+lo,gap-land,stop-lo);
        }
        end=Math.max(end,stop);
      }
      if (freeBays && d>end+eps) freeBays.push({...bay,x:gapX,w:gap,front:bay.front+end,back:bay.front+d});
    }
    const offsetX=(frame.inside.w-(rotated?pack.d:pack.w))/2;
    const offsetY=rotated?passage:0;
    const sides={north:'east',east:'north',south:'west',west:'south'};
    function rect(x,y,rw,rd) {
      const ox=frame.inside.x+offsetX, oy=frame.inside.y+offsetY;
      return rotated ? {x:clean(ox+y),y:clean(oy+x),w:clean(rd),d:clean(rw)} :
        {x:clean(ox+x),y:clean(oy+y),w:clean(rw),d:clean(rd)};
    }
    for (const row of pack.rows) {
      for (const {m,x} of row.entries) {
        const y=row.y+(row.flip?0:row.d-m.d);
        // Both cabinet-end variants have the same measured footprint and
        // clear approach. Place the dispenser at the end farther from the entry.
        const parts=m.otherEnd && (rotated || !left)?m.otherEnd:m.parts;
        for (const u of parts) {
          let facing=u.front;
          if (row.flip) facing=({north:'south',south:'north'})[facing]||facing;
          const side=rotated?sides[facing]:facing;
          const px=x+u.x,py=y+(row.flip?m.d-u.y-u.d:u.y);
          const g=rect(px,py,u.w,u.d);
          const b={...g,z:clean(u.z),h:clean(u.h),kind:'equipment',group:u.group,name:u.name,placement:u.placement,front:side};
          if(u.role==='seat'){
            b.facing=({north:'south',south:'north',east:'west',west:'east'})[side];
            if(u.diningChairType)b.diningChairType=u.diningChairType;
            if(u.heightAdjustable)b.heightAdjustable=true;
          }
          if (u.role) b.role=u.role;
          if (u.category) b.category=u.category;
          if (u.niche) b.niche={...u.niche};
          if(u.wasteBin){
            const {bayWidth,openingWidth,openingDepth}=u.wasteBin;
            b.wasteBin={...u.wasteBin,bay:rect(px,py,bayWidth,u.d),
              opening:rect(px+(bayWidth-openingWidth)/2,py+(u.d-openingDepth)/2,openingWidth,openingDepth)};
          }
          if (u.supportGroup) b.supportGroup=u.supportGroup;
          if (u.adjacentCounterGroup) b.adjacentCounterGroup=u.adjacentCounterGroup;
          plan.boxes.push(b);
          if(u.seatedTable)continue;
          const c=Math.max(operationPassage,u.clearance);
          const clearance={...g,group:u.group,side};
          if (side==='east' || side==='west') {
            clearance.x=clean(side==='east'?g.x+g.w:g.x-c); clearance.w=c;
          } else {
            clearance.y=clean(side==='north'?g.y+g.d:g.y-c); clearance.d=c;
          }
          plan.equipmentClearances.push(clearance);
        }
      }
    }
    faceWasteBayToDispenser(plan);
    bay.front+=d;
    plan.loungeArea=clean(w*d);
  }

  const roomTypes=['single','double','triple'];
  const roomNames=['单人间','双人间','三人间'];

  // Each strip has a door-side passage that runs straight to the main aisle.
  // Rooms in a strip share its depth but keep their own widths. Turning a
  // desk row 90 degrees also turns its internal access lane along the desks.
  function allocateRoomStrips(bays, counts, shapes, passage, beamWidth=1) {
    const requests=[];
    for (let n=3;n>0;n--) for(let i=0;i<counts[roomTypes[n-1]];i++) requests.push(n);
    let states=[{banks:bays.map(()=>({depth:0,rows:[]})),cost:0}];
    for(const capacity of requests) {
      const candidates=[];
      for(const state of states) for(const [i,bay] of bays.entries()) {
        const bank=state.banks[i];
        // A private wing occupies one uninterrupted bay alongside one corridor.
        if(!bank.rows.length && state.banks.some(b=>b.rows.length))continue;
        for(const shape of shapes[capacity]) {
          if(!fits(bay.w,shape.w))continue;
          for(let j=0;j<=bank.rows.length;j++) {
            const row=bank.rows[j];
            const width=(row?.w || 0)+shape.w, depth=Math.max(row?.d || 0,shape.d);
            const growth=row?depth-row.d:depth+passage;
            if(!fits(bay.w,width) || !fits(bay.back-bay.front,bank.depth+growth))continue;
            const rows=bank.rows.slice();
            rows[j]={w:width,d:depth,rooms:[...(row?.rooms || []),shape]};
            const banks=state.banks.slice();
            banks[i]={depth:bank.depth+growth,rows};
            candidates.push({banks,cost:state.cost+bay.w*growth});
          }
        }
      }
      if(!candidates.length)return null;
      candidates.sort((a,b)=>a.cost-b.cost);
      states=[];
      const seen=new Set();
      for(const c of candidates) {
        const key=c.banks.map(bank=>bank.rows.map(row=>clean(row.w)+','+clean(row.d)).sort().join(';')).join('|');
        if(seen.has(key))continue;
        states.push(c);
        if(states.length===beamWidth)break;
        seen.add(key);
      }
    }
    return states[0].banks;
  }

  function boxWriter(plan) {
    return function box(kind, group, x, y, z, w, d, h) {
      plan.boxes.push({ kind, group, x: clean(x), y: clean(y), z: clean(z), w: clean(w), d: clean(d), h: clean(h) });
    };
  }
  function stationWriter(plan,p,occupied,box,scoreOnly=false,typed=false) {
    function fourLegs(kind, group, x, y, w, d, h, size) {
      for (const dx of [0.025, w - size - 0.025]) {
        for (const dy of [0.025, d - size - 0.025]) {
          box(kind, group, x + dx, y + dy, 0, size, size, h);
        }
      }
    }
    return function workstation(centerX, deskY, privateSeat, facing='north', seatType=privateSeat?'R':'B',existingGroup) {
      const first = plan.boxes.length;
      const group = existingGroup || 'seat-' + (++plan.seats);
      // Candidate geometry is reserved using complete occupied seat blocks.
      // Build the individual 3D legs, back and tops for the winning survey
      // only; they cannot change the dimensions or score of a candidate.
      if(scoreOnly) {if(!privateSeat)plan.openSeats++;return group;}
      const x = centerX - p.deskW / 2;
      const chairX = centerX - p.chairW / 2;
      const chairY = deskY - occupied;
      const seatH = Math.min(0.47, p.chairH * 0.55);
      const topThickness = 0.045;
      box('desk', group, x, deskY, p.deskH - topThickness, p.deskW, p.deskD, topThickness);
      fourLegs('deskLeg', group, x, deskY, p.deskW, p.deskD, p.deskH - topThickness, 0.05);
      box('chair', group, chairX, chairY, seatH - 0.045, p.chairW, p.chairD, 0.045);
      box('chairBack', group, chairX, chairY, seatH, p.chairW, 0.055, p.chairH - seatH);
      fourLegs('chairLeg', group, chairX, chairY, p.chairW, p.chairD, seatH - 0.045, 0.035);
      // Rotate every component about the centre of the desk's front edge.
      // Legacy rows still declare their direction for non-south entrances.
      for (let i=first;i<plan.boxes.length;i++) {
          const b=plan.boxes[i], dx=b.x-centerX, dy=b.y-deskY, w=b.w, d=b.d;
          if (facing === 'east') Object.assign(b,{x:clean(centerX+dy),y:clean(deskY-dx-w),w:d,d:w});
          if (facing === 'west') Object.assign(b,{x:clean(centerX-dy-d),y:clean(deskY+dx),w:d,d:w});
          if (facing === 'south') Object.assign(b,{x:clean(centerX-dx-w),y:clean(deskY-dy-d)});
          b.facing=facing;
          if(b.kind==='chair' && p.wheelDiameter)b.wheelDiameter=p.wheelDiameter;
          if(b.kind==='desk'){
            b.chairSideClearance=p.chairSideClearance;
            if(p.wheelDiameter)b.wheelDiameter=p.wheelDiameter;
            if(existingGroup || typed)for(const key of ['panelDepth','boothWidth','boothDepth','boothHeight']){
              if(p.seatSpecs?.[seatType]?.[key]!=null)b[key]=p.seatSpecs[seatType][key];
            }
          }
          if (p.layoutMode !== 'rows') b.seatType=seatType;
      }
      if (!privateSeat && !existingGroup) plan.openSeats++;
      return group;
    };
  }
  function writeMeasuredOpenStations(plan,p) {
    const box=boxWriter(plan),writers={};
    for(const type of ['A','B','V']){
      const station=motion.stationSpec(p,type);
      writers[type]=stationWriter(plan,{...p,...station},station.occupied,box,false,true);
    }
    return (x,y,privateSeat,facing,type)=>writers[type](x,y,privateSeat,facing,type);
  }
  function surveyModule() {
    return typeof module!=='undefined' && module.exports ? require('./survey-engine.js') : root.PlannerSurveyEngine;
  }
  function districtModule(){
    return typeof module!=='undefined' && module.exports ? require('./seat-districts.js') : root.PlannerSeatDistricts;
  }
  function generateCandidate(input,search,survey) {
    const p = Object.assign({}, defaults, input);
    p.singleRoomSizing??='standard';
    if(p.loungeSpec){
      p.encloseLounge=true;
      if(input.loungeTarget==null)p.loungeTarget=0;
    }
    const plan = {
      ok: false, errors: [], warnings: [], footprint: [], boxes: [], zones: [],
      seats: 0, rooms: 0, openSeats: 0, area: 0, loungeArea: 0, entrance: null,
      roomCounts:{single:0,double:0,triple:0},roomSeats:0,roomDoors:[],roomClearances:[],loungeDoors:[],loungeNetArea:0,
      equipmentCount: 0, equipmentSummary: [], equipmentClearances: []
    };
    const error = message => { plan.errors.push(message); return plan; };
    if(survey?.error)return error(survey.error);
    if(survey)Object.assign(p,{shape:'rect',width:survey.width,depth:survey.depth,aisleX:survey.track,entrySide:'south',windows:survey.windows});
    const typedRooms=p.roomCounts!=null;
    const roomCounts={single:numeric(p.roomCount),double:0,triple:0};
    if(typedRooms) {
      const counts=p.roomCounts;
      if(typeof counts!=='object' || Array.isArray(counts)) return error('房间数量须按单人间、双人间、三人间填写。');
      for(const [i,type] of roomTypes.entries()) {
        const n=Object.hasOwn(counts,type)?numeric(counts[type]):0;
        if(!Number.isInteger(n) || n<0 || n>32) return error(roomNames[i]+'数量须为 0 至 32 的整数。');
        roomCounts[type]=n;
      }
      p.roomCount=Object.values(roomCounts).reduce((a,b)=>a+b,0);
      if(p.roomCount>32) return error('单人间、双人间和三人间合计最多 32 间。');
    }
    const limits = { ...ranges };
    if (p.shape === 'l') {
      limits.cutW = ['缺角宽', 0.01, 39.99];
      limits.cutD = ['缺角深', 0.01, 39.99];
    }
    for (const [key, [label, min, max]] of Object.entries(limits)) {
      const v = p[key];
      const n = typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
      if (!Number.isFinite(n) || n < min || n > max) {
        plan.errors.push(label + '须在 ' + min + ' 至 ' + max + ' 之间。');
      }
      p[key] = n;
    }
    const inventory = validateEquipment(p.equipment);
    plan.errors.push(...inventory.errors);
    const passage = p.rowPassage;
    const occupied = p.occupiedDepth == null ? p.chairD + 0.1 : numeric(p.occupiedDepth);
    if (!Number.isFinite(occupied) || !fits(occupied,p.chairD) || occupied > 4) plan.errors.push('桌沿至就坐椅背的进深须大于等于椅深，且不超过 4 m。');
    if (Math.max(p.deskH,p.chairH) > p.height) plan.errors.push('桌椅高度超过门店净高。');
    if (!['rect', 'l'].includes(p.shape)) plan.errors.push('请选择矩形或 L 形户型。');
    const capacity=p.layoutMode==='capacity';
    if (!['capacity','store','rows'].includes(p.layoutMode)) plan.errors.push('请选择有效的排座方式。');
    if (!Number.isInteger(p.seatTarget) || p.seatTarget<50 || p.seatTarget>1000) plan.errors.push('可售席位目标须为 50 至 1000 的整数。');
    if(p.openSeatTargets!=null && (typeof p.openSeatTargets!=='object' || Array.isArray(p.openSeatTargets) ||
      ['A','B','V'].some(k=>p.openSeatTargets[k]!=null && (!Number.isInteger(p.openSeatTargets[k])||p.openSeatTargets[k]<0||p.openSeatTargets[k]>1000))))
      plan.errors.push('各席型预估数量须为 0 至 1000 的整数。');
    if (!['balanced','vip'].includes(p.layoutPriority)) plan.errors.push('请选择均衡或 VIP 优先的席型偏好。');
    if (!['standard','compact'].includes(p.singleRoomSizing))plan.errors.push('单人间尺度须选择标准或紧凑试排。');
    const turn=entrySides.indexOf(p.entrySide);
    if (turn<0) plan.errors.push('请选择入口所在的南、东、北或西墙。');
    if (turn>0 && p.shape==='l') plan.errors.push('东北缺角 L 形户型当前支持南墙入口。请使用南墙入口或改为矩形。');
    if (!['auto','left','right'].includes(p.loungeSide)) plan.errors.push('请选择自动、进门左侧或进门右侧布置休息区。');
    if (!['social', 'quiet'].includes(p.loungeType)) plan.errors.push('请选择会客休息或安静阅读类型。');
    if (!Number.isInteger(p.roomCount)) plan.errors.push('单间数须为整数。');
    if (plan.errors.length) return plan;

    const worldWidth=p.width,worldDepth=p.depth;
    if (turn%2) {p.width=worldDepth; p.depth=worldWidth;}
    if (turn && Array.isArray(p.windows)) {
      p.windows=p.windows.map(w=>Number.isInteger(w?.edge) && w.edge>=0 && w.edge<4 ? {...w,edge:(w.edge-turn+4)%4} : w);
    }
    const { width, depth, height, aisleX, aisleW } = p;
    const rightEdge = aisleX + aisleW;
    if (!fits(width, rightEdge)) return error('主过道超出入口所在墙的范围，请减小进门左边距或过道宽。');
    if ((p.encloseLounge || p.loungeTarget>0 || inventory.items.length) && p.loungeOffset>=depth-eps) return error('休息区起点已到达或超过主过道末端，请减小入口至休息区的距离。');
    const isL = p.shape === 'l';
    if (isL && (p.cutW >= width || p.cutD >= depth)) return error('缺角宽和缺角深须小于门店面宽和进深。');
    if (isL && !fits(width - p.cutW, rightEdge)) return error('右后方缺角截断了主过道，请将过道向左移动或减小缺角宽。');
    const northWidth = isL ? width - p.cutW : width;
    const stepY = isL ? depth - p.cutD : depth;
    plan.footprint = (isL
      ? [[0, 0], [width, 0], [width, stepY], [northWidth, stepY], [northWidth, depth], [0, depth]]
      : [[0, 0], [width, 0], [width, depth], [0, depth]]
    ).map(([x, y]) => ({ x: clean(x), y: clean(y) }));
    plan.area = clean(width * depth - (isL ? p.cutW * p.cutD : 0));
    if(survey){plan.footprint=survey.fp.map(v=>({...v}));plan.area=survey.area;}
    if (!fits(plan.area, p.loungeTarget)) return error('目标休息区面积超过户型净面积。');
    plan.entrance = survey ? {...survey.entrance} : { x: clean(aisleX), y: 0, w: clean(aisleW) };
    const localDoor=survey && survey.turn!==survey.doorTurn
      ? {...plan.entrance,side:'west',x2:plan.entrance.x,y2:plan.entrance.y-plan.entrance.w} : plan.entrance;
    const quietRoomCost=p.layoutMode==='rows'?()=>0:districtModule().roomPlacementCost({entrance:localDoor,footprint:plan.footprint},p.aisleW);
    const roomCost=r=>quietRoomCost(r)+surveyModule().roomPocketCost(survey,r);
    const windowError = measuredWindows(p.windows ?? [], plan, height);
    if (windowError) return error(windowError);
    const spec=p.loungeSpec;
    const validRoomSize=!spec || (spec.autoSize===true ? spec.width==null && spec.depth==null :
      [spec.width,spec.depth].every(v=>Number.isFinite(v)&&v>0&&v<=40));
    if(spec && (!validRoomSize || (spec.autoSize!=null && typeof spec.autoSize!=='boolean') ||
      !Number.isFinite(spec.height)||spec.height<1.8||spec.height>height||!Number.isFinite(spec.clearance)||spec.clearance<.3||spec.clearance>4 ||
      (spec.doorClear!=null && (!Number.isFinite(spec.doorClear)||spec.doorClear<.45||spec.doorClear>1.5))))return error('请核对休息区净宽、净深、隔墙高度、门净宽及活动净宽。');
    if(spec && !spec.autoSize && p.loungeTarget>spec.width*spec.depth+eps)return error('指定的休息区净尺寸小于所要求的休息区面积。');
    const smallLounge=spec?.size?spec.size==='small':inventory.items.some(u=>u.diningChairType==='small');
    const wallH=height,loungeHeight=spec?.height??height,operationPass=Math.max(smallLounge ? .6 : 0,spec?.clearance??Math.max(.86,passage));
    const servicePass=spec?Math.max(operationPass,(spec.doorClear??.50)+loungeModule().doorAllowance):operationPass+loungeModule().doorAllowance;
    const enclosureEdges=loungeModule().boundaries(plan.footprint,survey?.blocks,loungeHeight);
    let enclosure=null;

    const box=boxWriter(plan);
    function zone(kind, label, x, y, w, d) {
      const result={kind,label,x:clean(x),y:clean(y),w:clean(w),d:clean(d)};
      plan.zones.push(result);
      return result;
    }
    const workstation=stationWriter(plan,p,occupied,box,search?.scoreOnly);

    if(survey) {
      for(const r of survey.aisles)zone('aisle','实测户型主道',r.x,r.y,r.w,r.d);
      for(const r of survey.passages)zone('passage','实测户型转弯通道',r.x,r.y,r.w,r.d);
    } else zone('aisle', '主过道', aisleX, 0, aisleW, depth);
    const left = { side:'left',x: 0, w: aisleX, front: 0, back: depth };
    const right = { side:'right',x: rightEdge, w: width - rightEdge, front: 0, back: stepY };
    const bays = survey ? survey.bays.map(b=>({...b})) : isL
      ? [{ side:'right',x: rightEdge, w: northWidth - rightEdge, front: stepY, back: depth }, right, left]
      : [right, left];

    function reserveLoungeStart(bay,start) {
      // Keep the space ahead of the lounge available while reserving the main aisle end to end.
      if (start-bay.front>eps) bays.push({...bay,back:start});
      bay.front=start;
    }

    // Keep a continuous clear aisle along the face of every sofa. The low
    // table or bookcase sits beside a seat, outside that access strip.
    function lounge(frame,side,rotated,moduleLength) {
      const r=frame.inside,social=p.loungeType==='social',seat=social?1.55:.76;
      const length=rotated?r.w:r.d,count=p.encloseLounge && !inventory.items.length?0:countFit(length,moduleLength),pitch=count?length/count:0;
      for(let i=0;i<count;i++) {
        const start=i*pitch+(pitch-moduleLength)/2+.04,group='lounge-'+(i+1);
        function part(kind,dx,dy,z,w,d,h) {
          if(rotated)box(kind,group,r.x+start+dx,r.y+r.d-dy-d,z,w,d,h);
          else box(kind,group,side==='left'?r.x+dy:r.x+r.w-dy-d,r.y+start+dx,z,d,w,h);
        }
        part('sofa',0,0,0,seat,.70,.42);
        part('sofaBack',0,0,.42,seat,.1,.38);
        part('sofaArm',0,.10,.42,.08,.60,.16);
        part('sofaArm',seat-.08,.10,.42,.08,.60,.16);
        if(social)part('table',seat+.12,.06,0,.84,.40,.39);
        else part('shelf',seat+.12,0,0,.76,.28,1.1);
      }
      plan.loungeArea=clean(frame.w*frame.d);
      zone('lounge',social?'会客休息区':'安静阅读区',frame.x,frame.y,frame.w,frame.d);
      const at=rotated?r.y:r.y+(r.d-servicePass)/2;
      enclosure={frame,side:side==='left'?'east':'west',openings:[[at,at+servicePass]]};
    }

    const {cell:cellW,depth:workingD}=motion.openDimensions(p,capacity?Math.min(.023,p.deskW*.042):edge);
    const {cell:openCell}=motion.openDimensions(p);
    const defaultDoorClear=.86, defaultDoorW=defaultDoorClear+loungeModule().doorAllowance;
    // The 90° leaf parks beside the hinge wall. Keep the latch-side handle
    // clear of both that wall and the usable aisle in the fully open position.
    const doorOffset=.027, parkedLeaf=.13;
    const roomEntryDepth=defaultDoorW+.06;
    // The compact study reserves the swing as well as the fully open clear width.
    // Keep a full passage-width square behind the occupied chair as well as
    // the furniture envelope and the original 90 mm margin on each side.
    const rowEdge=p.occupiedDepth==null?edge:0;
    const privateApproach=Math.max(passage,roomEntryDepth)+edge;
    const specKeys=['deskW','deskD','deskH','chairW','chairD','chairH','occupiedDepth'];
    const furniture=[null],roomShapes=[[]];
    if(p.roomSpecs!=null && (typeof p.roomSpecs!=='object'||Array.isArray(p.roomSpecs)))
      return error('包间尺寸需要按房型填写。');
    const usesRoomSpecs=roomTypes.some(t=>roomCounts[t]>0 && Object.keys(p.roomSpecs?.[t]||{}).length);
    for(const [i,type] of roomTypes.entries()){
      const n=i+1, label=roomNames[i], spec=roomCounts[type]>0?p.roomSpecs?.[type]||{}:{};
      if(typeof spec!=='object'||Array.isArray(spec))return error(label+'的尺寸格式无效。');
      const settings={...p};
      for(const key of specKeys){
        if(spec[key]==null || p.wheelDiameter>0 && ['chairW','chairD','chairH'].includes(key))continue;
        const [title,min,max]=key==='occupiedDepth'?['桌沿至就坐椅背',.25,4]:ranges[key];
        if(!Number.isFinite(spec[key])||spec[key]<min||spec[key]>max)return error(label+'的'+title+'应为 '+min+' 至 '+max+' m。');
        settings[key]=spec[key];
      }
      if(p.wheelDiameter>0&&p.occupiedDepth!=null&&spec.occupiedDepth==null)
        settings.occupiedDepth=p.deskD+p.occupiedDepth-settings.deskD;
      for(const [key,title] of [['width','净宽'],['depth','净深']]){
        if(spec[key]!=null && (!Number.isFinite(spec[key])||spec[key]<=0||spec[key]>40))
          return error(label+title+'应为大于 0 且不超过 40 m 的数值。');
      }
      const roomHeight=spec.height??height,doorClear=spec.doorClear??(spec.height!=null?.50:defaultDoorClear),doorW=doorClear+loungeModule().doorAllowance;
      if(!Number.isFinite(roomHeight)||roomHeight<1.8||roomHeight>height)return error(label+'隔墙高度须在 1.8 m 与店铺净高之间。');
      if(!Number.isFinite(doorClear)||doorClear<.45||doorClear>1.5)return error(label+'门净宽须在 0.45 至 1.5 m 之间。');
      const geometry=motion.dimensions(settings,capacity?Math.min(.023,settings.deskW*.042):edge);
      if(!fits(geometry.occupied,settings.chairD))return error(label+'坐姿时的椅后占地小于椅深，请核对就坐总进深。');
      if(Math.max(settings.deskH,settings.chairH)>roomHeight)return error(label+'桌椅高度超过房间净高。');
      furniture.push({spec,settings,occupied:geometry.occupied,roomHeight,doorClear,doorW,workingD:geometry.depth,station:stationWriter(plan,settings,geometry.occupied,box,search?.scoreOnly)});
      const minimumWidth=Math.max(n*geometry.cell+.18,passage+parkedLeaf,doorW+doorOffset);
      const defaultWidth=n===1 && p.singleRoomSizing==='compact'?minimumWidth:Math.max(1.75,minimumWidth);
      const width=spec.width??defaultWidth,shapes=[];
      const unitWidth=motion.cabinetDimensions('R',settings.deskW,settings.chairW+2*geometry.lateral,geometry.occupied).outer;
      const frontWidth=Math.max(n*unitWidth+parkedLeaf,passage+parkedLeaf,doorW+doorOffset);
      const orientations=n>1 || spec.width!=null || spec.depth!=null?[false,true]:[false];
      const measured=spec.height!=null && spec.width!=null && spec.depth!=null;
      const outward=measured||spec.doorClear!=null;furniture[n].outward=outward;
      const fitted={};
      if(measured){
        const fitter=typeof module!=='undefined'&&module.exports?require('./private-room-fit.js'):root.PlannerPrivateRoomFit;
        settings.occupiedDepth=geometry.occupied;
        for(const turned of orientations){
          const w=turned?spec.depth:spec.width,d=turned?spec.width:spec.depth;
          const compact=fitter.fit(n,w,d,settings,wall,doorW);
          if(compact){fitted[turned]=compact;shapes.push({n,w:w+2*wall,d:d+2*wall+doorW,turned});}
        }
        furniture[n].fitted=fitted;
        if(!shapes.length){
          for(const turned of orientations){
            const w=turned?spec.depth:spec.width,d=turned?spec.width:spec.depth;
            if(w>=doorW+2*doorOffset && d>=doorW)shapes.push({n,w:w+2*wall,d:d+2*wall+doorW,turned});
          }
          if(!shapes.length)return error(label+'净尺寸不足以安装并打开所选单扇门。');
          furniture[n].unverified=true;
          (plan.unverifiedRooms??=[]).push({type,label,count:roomCounts[type],reason:'按 '+Math.round(doorClear*1000)+' mm 净宽外开门试排，门扇、进出路径与桌椅活动空间未能同时满足。'});
        }
      }
      for(const turned of measured?[]:orientations){
        const minDepth=geometry.depth+(turned?edge+Math.max(passage+parkedLeaf,doorW+doorOffset):Math.max(privateApproach,doorW+.06+edge));
        const depth=spec.depth??minDepth;
        // Net dimensions always refer to the desk-row and chair-pull axes.
        // The optional side door needs its parked leaf alongside the row.
        const minWidth=turned?Math.max(n*unitWidth,passage,roomEntryDepth):frontWidth;
        if(!fits(width,minWidth)||!fits(depth,minDepth))continue;
        shapes.push({n,w:2*wall+(turned?depth:width),d:2*wall+(turned?width:depth)+(outward?doorW:0),turned});
      }
      if(!shapes.length){
        const minD=geometry.depth+privateApproach;
        return error(label+'净尺寸放不下该房型的桌椅、拉椅空间和'+(outward?'外开门入口':'内开门')+'。按当前设置，正向布置至少需要净宽 '+
          Math.ceil(frontWidth*1000)+' mm、净深 '+Math.ceil(minD*1000)+' mm。');
      }
      roomShapes.push(shapes);
    }
    const roomW=roomShapes[1][0].w,roomD=roomShapes[1][0].d;
    const singleInside=roomW-2*wall;
    let askedRoomCount=p.roomCount;
    const fixedRooms=surveyModule().fixedRooms(survey,p,roomCounts,furniture);
    const usedPockets=new Set(fixedRooms.map(room=>room.pocket));
    const reservedAccess=[];
    plan.seatBlocks=[];
    const numberedRooms={single:0,double:0,triple:0};
    let placedRoomCount=0;
    for(const assignment of fixedRooms){
      const {pocket,type,n,door,fill,landing,seats,access,privateBranch}=assignment;
      const {roomHeight,station,spec}=furniture[n];
      const roomId='room-'+(++placedRoomCount),seatGroups=[];
      const room=zone('room',roomNames[n-1]+' '+(++numberedRooms[type]),pocket.x,pocket.y,pocket.w,pocket.d);
      Object.assign(room,{roomId,height:roomHeight,capacity:n,requestedCapacity:n,seatGroups,existing:true,privateEntry:true,
        insideWidth:pocket.w,insideDepth:pocket.d});
      plan.roomDoors.push({...door,roomId});
      for(const r of fill)box('partition',roomId,r.x,r.y,0,r.w,r.d,roomHeight);
      zone('doorLanding','既有包间门前退让区',landing.x,landing.y,landing.w,landing.d).roomId=roomId;
      for(const r of access){
        const entry=zone(privateBranch?'doorLanding':'passage',privateBranch?'包间专用进出区':'既有包间入口',r.x,r.y,r.w,r.d);
        if(privateBranch)entry.roomId=roomId;
      }
      reservedAccess.push(landing,...access);
      for(const s of seats){
        const first=plan.boxes.length;
        seatGroups.push(station(s.x,s.y,true,s.facing,'R'));
        for(const part of plan.boxes.slice(first)){
          part.roomId=roomId;
          part.privateEntry=true;
          if(part.kind==='chair')part.tuckedTravel=s.tuck;
          if(spec.height!=null && n<=2 && part.kind==='desk')part.heightAdjustable=true;
        }
      }
      plan.seatBlocks.push({...pocket,type:'R',rows:1,columns:n,seatGroups,roomId});
      plan.roomSeats+=n;plan.rooms++;plan.roomCounts[type]++;roomCounts[type]--;p.roomCount--;
    }
    if(survey?.fixedPockets?.length){
      for(const pocket of survey.fixedPockets)if(!usedPockets.has(pocket))
        zone('roomReserve',pocket.label+' · 保留',pocket.x,pocket.y,pocket.w,pocket.d).existing=true;
      surveyModule().reserveRoomAccess(bays,reservedAccess);
      if(plan.unverifiedRooms){
        plan.unverifiedRooms=plan.unverifiedRooms.map(r=>({...r,count:roomCounts[r.type]})).filter(r=>r.count);
      }
      if(fixedRooms.length)plan.warnings.push('复用 '+fixedRooms.length+' 处既有包间位置，按原墙线和开口核对进出与桌椅活动。');
      if(fixedRooms.some(room=>room.privateBranch))
        plan.warnings.push('包间专用进出区按门完全开启时核对，仅供该房间出入，公共通道净宽另行保留。');
    }
    if(search?.existingRoomsOnly){
      const shortfall=roomTypes.filter(type=>roomCounts[type]>0)
        .map(type=>({type,count:roomCounts[type]}));
      for(const type of roomTypes)roomCounts[type]=0;
      p.roomCount=0;
      askedRoomCount=placedRoomCount;
      delete plan.unverifiedRooms;
      if(shortfall.length){
        plan.roomShortfall=shortfall;
        plan.warnings.push('保留已有隔墙与通道后，未能验证：'+shortfall.map(r=>roomNames[roomTypes.indexOf(r.type)]+r.count+' 间').join('、')+'。本次只计入已通过门洞与拉椅检查的包间席。');
      }
    }
    const hasSharedRooms=roomCounts.double>0 || roomCounts.triple>0 || usesRoomSpecs && p.roomCount>0;
    plan.singleRoomSizing=p.singleRoomSizing;
    const roomFitCache=new Map();
    function retainsRooms({bay,d,start=p.loungeOffset}) {
      if(!hasSharedRooms)return true;
      const key=[bays.indexOf(bay),clean(start),clean(d)].join('/');
      if(!roomFitCache.has(key)) {
        const remaining=bays.filter(b=>b!==bay);
        if(start>bay.front+eps)remaining.push({...bay,back:start});
        remaining.push({...bay,front:start+d});
        const canFit=allocateRoomStrips(remaining,roomCounts,roomShapes,passage) ||
          allocateRoomStrips(remaining,roomCounts,roomShapes,passage,16);
        roomFitCache.set(key,Boolean(canFit));
      }
      return roomFitCache.get(key);
    }

    if (inventory.items.length) {
      plan.serviceOnly=!inventory.items.some(row=>row.role==='seat' || row.role==='table');
      const items=inventory.items;
      const specifiedDining=items.some(row=>row.diningChairType);
      const requestedRestSeats=items.reduce((n,row)=>n+(row.role==='seat'?row.qty:0),0);
      let remaining=requestedRestSeats,usedItems,inventoryPlan,choice;
      for(;remaining>=0;remaining--){
        let keep=remaining;
        usedItems=items.flatMap(row=>{
          if(row.role!=='seat')return [row];
          const qty=Math.min(row.qty,keep);keep-=qty;
          return qty?[{...row,qty}]:[];
        });
        if(!usedItems.length)break;
        inventoryPlan=inventoryModules(usedItems,loungeHeight,servicePass,smallLounge);
        if(inventoryPlan.error)return error(inventoryPlan.error);
        if(inventoryPlan.unplacedDining)continue;
        // Cached search choices all use the maximum fitting rest-seat count.
        if(search?.loungeChoices?.length&&search.loungeChoices[0].restSeats!==remaining)continue;
        if(search&&!search.loungeChoices?.length)delete search.loungeChoices;
        choice=chooseEquipmentLounge(inventoryPlan,bays,p,roomW,roomD,servicePass,retainsRooms,search,enclosureEdges);
        if(choice){
          if(search?.loungeChoices)for(const saved of search.loungeChoices)saved.restSeats=remaining;
          break;
        }
        if(!specifiedDining||search?.loungeChoices?.length)break;
      }
      if(!choice && smallLounge && items.some(floorDispenser)){
        return error('小休息区无法同时容纳同侧相邻的服务柜和落地饮水机、餐桌及 '+Math.round(operationPass*1000)+' mm 活动通道，请核对休息区净尺寸及设备清单。');
      }
      if (!choice) return error((p.loungeSide==='auto'?'入口两侧均':'指定的进门'+(p.loungeSide==='left'?'左侧':'右侧'))+'无法同时容纳设备清单、支撑家具、休息区隔墙及通行净空，请调整休息区位置、目标面积或设备尺寸。');
      if(specifiedDining&&requestedRestSeats){
        plan.loungeSeating={requested:requestedRestSeats,placed:remaining,shortfall:requestedRestSeats-remaining};
        if(remaining<requestedRestSeats)plan.warnings.push('休息区要求 '+requestedRestSeats+' 把餐椅，按餐桌边长、餐椅尺寸和活动通道可布置 '+remaining+' 把，差 '+(requestedRestSeats-remaining)+' 把。');
      }
      if(choice.bay.sources) {
        const stop=choice.start+choice.d;
        for(const source of choice.bay.sources) {
          const lo=Math.max(source.front,choice.start),hi=Math.min(source.back,stop);
          if(hi<=lo+eps)continue;
          bays.splice(bays.indexOf(source),1);
          if(lo>source.front+eps)bays.push({...source,back:lo});
          if(hi<source.back-eps)bays.push({...source,front:hi});
        }
        choice.bay={...choice.bay,front:choice.start,back:stop};
      } else reserveLoungeStart(choice.bay,choice.start);
      plan.loungeSide=choice.bay.side;
      placeEquipmentLounge(plan,choice,servicePass,zone,capacity?bays:null,operationPass);
      enclosure={frame:choice.frame,side:choice.bay.side==='left'?'east':'west',
        openings:loungeModule().passages(choice.pack,choice.rotated,servicePass,choice.frame)};
      plan.equipmentSummary = usedItems.map(({name,placement,qty})=>({name,placement,qty}));
      plan.equipmentCount = usedItems.reduce((sum,item)=>sum+item.qty,0);
      if (inventoryPlan.looseSeats) plan.warnings.push(inventoryPlan.looseSeats + ' 把椅凳超出桌边长度，已按独立家具布置。');
      if (p.loungeTarget > 0 && plan.loungeArea > p.loungeTarget + 0.000001) plan.warnings.push('为容纳清单和取用净空，休息区已扩至 ' + plan.loungeArea.toFixed(2) + ' m²。');
    } else if (p.loungeTarget > 0 || p.encloseLounge) {
      const social = p.loungeType === 'social';
      const moduleLength=p.encloseLounge?servicePass+.16:social?2.59:1.72;
      const cross=p.encloseLounge?servicePass+.16:.70+servicePass;
      const options=[];
      for(const bay of loungeBays(survey?bays:[left,...bays.filter(b=>b!==left)],p))for(const rotated of [false,true]) {
        const flexible=flexibleLounge(p);
        for(const frame of loungeFrames(enclosureEdges,bay,rotated?moduleLength:cross,rotated?cross:moduleLength,p,flexible,!p.encloseLounge)) {
          options.push({bay,w:frame.w,d:frame.d,start:frame.start,frame,rotated,entryArea:(bay.w-frame.w)*frame.d});
        }
      }
      // Stable order breaks ties in favor of the entrance-left bay.
      options.sort((a, b) => clean(a.entryArea) - clean(b.entryArea));
      if (options.length) {
        if(search)search.count=options.length;
        const { bay, w, d, start, frame, rotated } = search?options[search.index]:(options.find(retainsRooms) || options[0]);
        reserveLoungeStart(bay,start);
        const gap = bay.w - w;
        plan.loungeSide=bay.side;
        const x = bay.side==='left' ? bay.x : bay.x + gap;
        lounge(frame,bay.side,rotated,moduleLength);
        if (gap > eps) {
          const land=frame.landingDepth||0,leftSide=bay.side==='left',gx=leftSide?x+w:bay.x;
          if(land)zone('doorLanding','休息区门前退让区',leftSide?gx:gx+gap-land,bay.front,land,d);
          if(gap-land>eps)zone('passage','休息区入口',leftSide?gx+land:gx,bay.front,gap-land,d);
        }
        bay.front += d;
      }
      if (!plan.loungeArea) return error((p.loungeSide==='auto'?'入口两侧都':'所选入口一侧')+'放不下所选面积和类型的休息区，请调整休息区位置、目标面积或过道位置。');
    }

    const reference = p.layoutMode !== 'rows'
      ? (typeof module !== 'undefined' && module.exports ? require('./reference-layout.js') : root.PlannerReferenceLayout)
      : null;
    function privateRoom(x,y,w,d,n=1,turned=false) {
      const roomId='room-'+(++placedRoomCount),type=roomTypes[n-1];
      const {spec,settings,workingD,station,doorClear,doorW,roomHeight,fitted,unverified,outward}=furniture[n];
      const compact=fitted?.[turned];if(!unverified)plan.rooms++;
      if(outward){
        const lock=turned?spec.depth:spec.width;
        const landingWidth=lock!=null?lock+2*wall:w;
        zone('doorLanding','包间门前退让区',x,y,landingWidth,doorW).roomId=roomId;
        y+=doorW;d-=doorW;
      }
      const slotW=w,slotD=d,lockW=turned?spec.depth:spec.width,lockD=turned?spec.width:spec.depth;
      if(lockW!=null)w=lockW+2*wall;
      if(lockD!=null)d=lockD+2*wall;
      // Keep any recess behind a shallower room separate from both its net
      // area and the adjacent desk banks. These strips rotate with the room.
      if(slotW-w>eps)zone('roomReserve','包间区余量',x+w,y,slotW-w,slotD);
      if(slotD-d>eps)zone('roomReserve','包间区余量',x,y+d,w,slotD-d);
      const number=++numberedRooms[type],seatGroups=[];if(!unverified)plan.roomCounts[type]++;
      const room=zone('room',roomNames[n-1]+' '+number+(unverified?'（待核）':''),x,y,w,d);
      Object.assign(room,{roomId,height:roomHeight,capacity:unverified?0:n,seatGroups,requestedCapacity:n});
      if(compact)room.privateEntry=true;
      Object.assign(room,{insideWidth:clean((turned?d:w)-2*wall),insideDepth:clean((turned?w:d)-2*wall)});
      const innerW=w-2*wall, innerD=d-2*wall;
      const laneW=turned?innerW-edge-workingD:innerW;
      const laneD=turned?innerD:innerD-edge-workingD;
      const doorX=x+wall+(compact?.doorX??doorOffset);
      plan.roomDoors.push({roomId,side:'south',x:clean(doorX),y:clean(y),w:clean(doorW),d:wall,
        type:'single-swing',swing:outward?'outward':'inward',hinge:compact?.hinge??'left',closedByDefault:true,
        height:clean(Math.min(2.12,roomHeight-.06)),wallHeight:roomHeight,clearWidth:doorClear});
      if(!compact&&!unverified)plan.roomClearances.push({roomId,x:clean(x+wall+parkedLeaf),y:clean(y+wall),w:clean(laneW-parkedLeaf),d:clean(laneD)});
      box('partition',roomId,x,y,0,doorX-x,wall,roomHeight);
      box('partition',roomId,doorX+doorW,y,0,x+w-doorX-doorW,wall,roomHeight);
      box('partition',roomId,x,y+wall,0,wall,innerD,roomHeight);
      box('partition',roomId,x+w-wall,y+wall,0,wall,innerD,roomHeight);
      box('partition',roomId,x,y+d-wall,0,w,wall,roomHeight);
      if(unverified)return;
      const start=plan.boxes.length;
      for(let i=0;i<n;i++) {
        const entry=compact?.seats[i];
        const fx=entry?x+wall+entry.a:turned?x+w-wall-edge-settings.deskD:x+wall+parkedLeaf+(i+.5)*(innerW-parkedLeaf)/n;
        const fy=entry?y+wall+entry.b:turned?y+wall+(i+.5)*innerD/n:y+d-wall-edge-settings.deskD;
        seatGroups.push(station(fx,fy,true,entry?.facing??(turned?'east':'north'),'R'));
      }
      for(let i=start;i<plan.boxes.length;i++){
        const part=plan.boxes[i];part.roomId=roomId;
        if(compact){part.privateEntry=true;if(part.kind==='chair')part.tuckedTravel=compact.seats[seatGroups.indexOf(part.group)].tuck;}
        if(spec.height!=null && n<=2 && part.kind==='desk')part.heightAdjustable=true;
      }
      plan.roomSeats+=n;
      if(plan.seatBlocks)plan.seatBlocks.push({type:'R',rows:1,columns:n,seatGroups,roomId,x,y,w,d});
    }
    function openRow(x, deskY, widthAvailable) {
      const n = countFit(widthAvailable, openCell);
      if (n<2) return;
      const pitch=openCell;
      x+=(widthAvailable-n*pitch)/2;
      const windows=!reference && plan.windows.filter(win=>{
        const a=plan.footprint[win.edge],b=plan.footprint[(win.edge+1)%plan.footprint.length];
        return a && b && b.x<a.x && Math.abs(a.y-b.y)<eps && Math.abs(a.y-deskY-p.deskD)<=rowEdge+.001;
      });
      let strip;
      for (let i=0;i<n;i++){
        const mid=x+(i+.5)*pitch,id=workstation(mid,deskY,false);
        if(reference)continue;
        const atWindow=windows.some(win=>{
          const hi=plan.footprint[win.edge].x-win.offset;
          return mid+openCell/2<=hi+eps && mid-openCell/2>=hi-win.w-eps;
        });
        const type=p.stationStyle==='V'?'V':atWindow && p.stationStyle!=='B'?'A':'B';
        if(!strip || strip.type!==type){
          strip={x:clean(x+i*pitch),y:clean(deskY-occupied-p.chairPullback),d:workingD,w:0,
            type,rows:1,columns:0,seatGroups:[]};
          plan.seatBlocks.push(strip);
        }
        strip.columns++;strip.w=clean(strip.columns*pitch);strip.seatGroups.push(id);
      }
    }

    // An aisle-facing bank can use the main aisle for door access. Its internal
    // chair passage is still inside the partition; every room has its own doorway.
    function aisleRoomBank() {
      const choices=[];
      for (const bay of bays) {
        const shapes=[];
        for (const [i,type] of roomTypes.entries()) {
          if (!roomCounts[type]) continue;
          const shape=roomShapes[i+1].filter(s=>fits(bay.w,s.d)).sort((a,b)=>a.w-b.w)[0];
          if (!shape) break;
          for(let j=0;j<roomCounts[type];j++) shapes.push(shape);
        }
        const length=shapes.reduce((a,s)=>a+s.w,0);
        if (shapes.length===p.roomCount && fits(bay.back-bay.front,length))for(const near of [false,true]){
          const y=near?bay.front:bay.back-length;
          const penalty=roomCost({x:bay.x,y,w:bay.w,d:length});
          choices.push({bay,shapes,length,near,cost:penalty+.08*bay.w*length});
        }
      }
      choices.sort((a,b)=>a.cost-b.cost);
      const choice=choices[0];
      if (!choice) return false;
      placeAisleRooms(choice);
      return true;
    }
    function placeAisleRooms({bay,length,shapes,near}) {
      const right=bay.side==='right';
      let start=near?bay.front:bay.back-length;
      for (const s of shapes) {
        const lists=[plan.boxes,plan.zones,plan.roomDoors,plan.roomClearances,plan.seatBlocks];
        const offsets=lists.map(list=>list.length);
        privateRoom(0,0,s.w,bay.w,s.n,s.turned);
        for (const [i,list] of lists.entries()) for (let j=offsets[i];j<list.length;j++) {
          const r=list[j], {x,y,w,d}=r;
          r.x=clean(right?bay.x+y:bay.x+bay.w-y-d);
          r.y=clean(right?start+s.w-x-w:start+x);
          r.w=d; r.d=w;
          for (const key of ['facing','side']) if (entrySides.includes(r[key]))
            r[key]=entrySides[(entrySides.indexOf(r[key])+(right?3:1))%4];
        }
        start+=s.w;
      }
      if(near)bay.front+=length;
      else bay.back-=length;
    }
    function placeEndRooms({bay,shapes,roomDepth,near,external,length}) {
      const used=shapes.reduce((sum,s)=>sum+s.w,0),spare=bay.w-used;
      const y=near?bay.front:bay.back-roomDepth;
      const flip=near?!external:external;
      let x=bay.x+(bay.side==='right'?spare:0);
      for(const s of shapes) {
        const lists=[plan.boxes,plan.zones,plan.roomDoors,plan.roomClearances,plan.seatBlocks];
        const offsets=lists.map(l=>l.length);
        privateRoom(x,y,s.w,roomDepth,s.n,s.turned);
        if(flip)for(const [i,list] of lists.entries())for(let j=offsets[i];j<list.length;j++) {
          const r=list[j];
          r.x=clean(2*x+s.w-r.x-r.w);r.y=clean(2*y+roomDepth-r.y-r.d);
          for(const key of ['facing','side'])if(entrySides.includes(r[key]))r[key]=entrySides[(entrySides.indexOf(r[key])+2)%4];
        }
        x+=s.w;
      }
      if(!external)zone('passage','房间门前通道',bay.x,near?y+roomDepth:y-passage,bay.w,passage);
      if(spare>eps)bays.push({...bay,x:bay.side==='left'?x:bay.x,w:spare,front:y,back:y+roomDepth});
      if(near)bay.front+=length;else bay.back-=length;
    }
    // Compare both ends and both orientations of each single room wing.
    // Never distribute the demand across independent wings to gain seats.
    function bestRoomWing() {
      const demand=roomTypes.map(t=>roomCounts[t]),options=[];
      for(const bay of bays) {
        const shape=roomShapes.slice(1).map(list=>list.filter(s=>fits(bay.w,s.d)).sort((a,b)=>a.w-b.w)[0]);
        const cache=search.seatCounts;
        function remain(front,back,base=bay) {
          const low=externalLane(base,front,true),high=externalLane(base,back,false);
          const key=[survey?.turn,base.x,base.aisleX,base.side,clean(base.w),clean(front),clean(back),low,high].join('/');
          if(!cache.has(key)) {
            let n=0;
            reference.generate({footprint:plan.footprint,windows:plan.windows,zones:plan.zones,seatBlocks:[]},
              {...p,aisleX:base.aisleX},[{...base,front,back}],cellW,workingD,()=>++n,()=>{});
            cache.set(key,n);
          }
          return cache.get(key);
        }
        function externalLane(base,y,before) {
          let clear=0;
          for(const z of plan.zones)if(z.kind==='passage' && z.x<=base.x+eps && z.x+z.w>=base.x+base.w-eps &&
            Math.abs(y-(before?z.y+z.d:z.y))<eps)clear=Math.max(clear,Math.min(z.d,passage));
          return clean(clear);
        }
        const shapes=demand.flatMap((n,i)=>Array(n).fill(shape[i]));
        if(shapes.every(Boolean)) {
          const length=shapes.reduce((sum,s)=>sum+s.w,0);
          if(fits(bay.back-bay.front,length)) {
            const rear=remain(bay.front,bay.back-length),front=remain(bay.front+length,bay.back);
            for(const near of [false,true]){
              const loss=remain(bay.front,bay.back)-(near?front:rear);
              const y=near?bay.front:bay.back-length;
              options.push({bay,shapes,length,near,cost:loss+roomCost({x:bay.x,y,w:bay.w,d:length})+.0001*bay.w*length});
            }
          }
        }
        const across=demand.flatMap((n,i)=>Array(n).fill(roomShapes[i+1][0]));
        const used=across.reduce((sum,s)=>sum+s.w,0),rd=Math.max(...across.map(s=>s.d)),spare=bay.w-used;
        if(spare< -eps || rd>bay.back-bay.front+eps)continue;
        for(const near of [false,true]) {
          const external=externalLane(bay,near?bay.front:bay.back,near)>=passage-eps,length=rd+(external?0:passage);
          if(length>bay.back-bay.front+eps)continue;
          const y=near?bay.front:bay.back-rd;
          const outer=remain(bay.front+(near?length:0),bay.back-(near?0:length));
          const extra=spare>eps?remain(y,y+rd,{...bay,x:bay.side==='left'?bay.x+used:bay.x,w:spare}):0;
          const cost=remain(bay.front,bay.back)-outer-extra+.0001*(used*rd+(external?0:bay.w*passage));
          const x=bay.side==='left'?bay.x:bay.x+spare;
          options.push({bay,shapes:across,length,near,external,roomDepth:rd,cost:cost+roomCost({x,y,w:used,d:rd})});
        }
      }
      const best=options.sort((a,b)=>a.cost-b.cost)[0];
      if(!best)return false;
      if(best.roomDepth)placeEndRooms(best);else placeAisleRooms(best);
      return true;
    }

    // Each bank has its own passage across to the main aisle. In the store
    // layout compare both ends of all wings before reserving any room area.
    let capSeats=survey?.caps?.filter(c=>!reservedAccess.some(r=>r.x<c.x+c.w-eps && c.x<r.x+r.w-eps && r.y<c.y+c.d-eps && c.y<r.y+r.d-eps));
    const inCap=p.roomCount>0 && survey?.capRooms;
    if(inCap) {
      const choices=[];
      for(const cap of capSeats) {
        const shapes=roomTypes.flatMap((t,i)=>Array(roomCounts[t]).fill(roomShapes[i+1].filter(s=>s.d<=cap.d+eps).sort((a,b)=>a.w-b.w)[0]));
        if(shapes.some(s=>!s))continue;
        const w=shapes.reduce((n,s)=>n+s.w,0);
        if(w<=cap.w+eps)choices.push({cap,shapes,w});
      }
      const capCost=o=>roomCost({x:inCap==='left'?o.cap.x:o.cap.x+o.cap.w-o.w,y:o.cap.y,w:o.w,d:o.cap.d})+.1*(o.cap.w-o.w);
      const best=choices.sort((a,b)=>capCost(a)-capCost(b))[0];
      if(!best)return error('末端横通道旁的净空不足以容纳所选包间。');
      const {cap,shapes,w}=best,left=inCap==='left',x=left?cap.x:cap.x+cap.w-w;
      const slot={x,w,front:cap.y,back:cap.y+cap.d,side:'right'};
      placeEndRooms({bay:slot,shapes,roomDepth:cap.d,near:cap.sign>0,external:true,length:cap.d});
      capSeats=capSeats.filter(c=>c!==cap);
      if(cap.w-w>eps)capSeats=capSeats.concat({...cap,x:left?cap.x+w:cap.x,w:cap.w-w});
    }
    const direct=!inCap && search?.direct && p.roomCount>0;
    if (direct && !(search.direct==='wing'?bestRoomWing():aisleRoomBank())) return error('沿主过道直接开门的隔间排不下此房型组合。');
    if (!inCap && !direct && hasSharedRooms) {
      const banks=allocateRoomStrips(bays,roomCounts,roomShapes,passage) ||
        allocateRoomStrips(bays,roomCounts,roomShapes,passage,16);
      if(!banks) return error('保留主过道、房门与椅后通行空间后，当前格局未能放下所选组合：'+
        roomTypes.map((t,i)=>roomNames[i]+roomCounts[t]+'间').join('、')+'。请调整位置、桌椅尺寸或房间数量。');
      const spareBays=[];
      for(const [i,bank] of banks.entries()) {
        if(!bank.rows.length)continue;
        const bay=bays[i], count=bank.rows.length;
        // The window-aware end selection uses the actual consumed depth.
        const near=reference?.roomBanks(plan,{...p,roomCount:count},[bay],bay.w,bank.depth/count-passage,cellW,workingD,roomCost)[0]?.near;
        for(const row of bank.rows) {
          const y=near?bay.front+passage:bay.back-row.d;
          zone('passage','独立房间走道',bay.x,y-passage,bay.w,passage);
          const spareW=bay.w-row.w, useSpare=count===1 && fits(spareW,cellW);
          const expandable=row.rooms.filter(s=>(s.turned?furniture[s.n].spec.depth:furniture[s.n].spec.width)==null);
          const extra=useSpare||!expandable.length?0:spareW/expandable.length;
          let x=bay.x+(bay.side==='right' && useSpare?spareW:0);
          for(const shape of row.rooms) {
            const w=shape.w+(expandable.includes(shape)?extra:0);
            privateRoom(x,y,w,row.d,shape.n,shape.turned);
            x+=w;
          }
          if(!useSpare && !expandable.length && spareW>eps)zone('roomReserve','包间区余量',x,y,spareW,row.d);
          if(useSpare)spareBays.push({...bay,x:bay.side==='left'?x:bay.x,w:spareW,front:y,back:y+row.d});
          if(near)bay.front+=row.d+passage;
          else bay.back-=row.d+passage;
        }
      }
      bays.push(...spareBays);
    }
    const singleWings=bays.filter(bay=>countFit(bay.w,roomW)*countFit(bay.back-bay.front,roomD+passage)>=p.roomCount);
    const roomAssignments=inCap || direct || hasSharedRooms ? [] : reference && p.roomCount
      ? singleWings.map(bay=>reference.roomBanks(plan,p,[bay],roomW,roomD,cellW,workingD,roomCost)[0])
        .filter(Boolean).sort((a,b)=>a.cost-b.cost).slice(0,1)
      : singleWings.slice(0,1).map(bay=>({bay,near:false,count:p.roomCount}));
    for (const assignment of roomAssignments) {
      const {bay,near}=assignment;
      let demand=assignment.count;
      const capacity = countFit(bay.w, roomW);
      if (!capacity) continue;
      while (demand && placedRoomCount < askedRoomCount && fits(bay.back - bay.front, roomD + passage)) {
        const booked = Math.min(capacity, demand, askedRoomCount - placedRoomCount);
        const pitch = bay.w / (assignment.count>capacity ? booked : capacity);
        const roomY = near ? bay.front + passage : bay.back - roomD;
        zone('passage', '单间走道', bay.x, roomY - passage, bay.w, passage);
        for (let i = 0; i < booked; i++) privateRoom(bay.x + i * pitch, roomY, pitch,roomD);
        if (assignment.count<=capacity && booked < capacity) {
          const spareX = bay.x + booked * pitch, spareW = bay.w - booked * pitch;
          zone('study', '开放自习区', spareX, roomY, spareW, roomD);
          // Keep the chairs close to their transverse aisle.
          const before=plan.seats;
          openRow(spareX, roomY + rowEdge + occupied + p.chairPullback, spareW);
          if (reference && plan.seats>before) {
            const seatGroups=Array.from({length:plan.seats-before},(_,i)=>'seat-'+(before+i+1));
            plan.seatBlocks.push({type:'B',rows:1,columns:seatGroups.length,seatGroups,x:spareX,y:roomY,w:spareW,d:roomD});
          }
        }
        demand-=booked;
        if (near) bay.front+=roomD+passage;
        else bay.back-=roomD+passage;
      }
    }
    if(usesRoomSpecs && placedRoomCount>fixedRooms.length){
      // A room wing may have a stepped rear wall. Protect only recesses
      // between rooms; release the outside remainder for surveyed infill.
      const rooms=plan.zones.filter(z=>z.kind==='room' && !z.existing);
      const x=Math.min(...rooms.map(r=>r.x)),y=Math.min(...rooms.map(r=>r.y));
      const right=Math.max(...rooms.map(r=>r.x+r.w)),top=Math.max(...rooms.map(r=>r.y+r.d));
      plan.zones=plan.zones.filter(z=>{
        if(z.kind!=='roomReserve' || z.existing)return true;
        const x2=Math.min(right,z.x+z.w),y2=Math.min(top,z.y+z.d);
        z.x=Math.max(z.x,x);z.y=Math.max(z.y,y);z.w=clean(x2-z.x);z.d=clean(y2-z.y);
        return z.w>eps && z.d>eps;
      });
    }
    if (placedRoomCount < askedRoomCount) {
      return error('按当前排布规则和尺寸可布置 ' + plan.rooms + ' 间单间，请减少目标间数或调整参数。');
    }

    if (reference && survey) {
      for(const bay of bays)reference.generate(plan,{...p,aisleX:bay.aisleX},[bay],openCell,workingD,workstation,zone,roomCost);
      if(capSeats)surveyModule().furnishCaps({...survey,caps:capSeats},plan,p,openCell,workingD,workstation,zone,reference);
    } else if(reference)reference.generate(plan,p,bays,openCell,workingD,workstation,zone,roomCost);
    const rowD = passage + workingD + 2 * rowEdge;
    for (const bay of reference ? [] : bays) {
      if (!fits(bay.w, openCell)) continue;
      const rows = countFit(bay.back - bay.front, rowD);
      if (!rows) continue;
      const pitch = (bay.back - bay.front) / rows;
      for (let i = 0; i < rows; i++) {
        const y = bay.front + i * pitch;
        zone('passage', '横向走道', bay.x, y, bay.w, pitch - workingD - 2 * rowEdge);
        const start = y + pitch - workingD - 2 * rowEdge;
        zone('study', '开放自习区', bay.x, start, bay.w, workingD + 2 * rowEdge);
        openRow(bay.x, y + pitch - rowEdge - p.deskD, bay.w);
      }
    }
    if (!plan.seats) return error('保留通道后没有空间布置至少两张连续同向的开放工位，请调整桌椅、过道或休息区尺寸。');
    if(enclosure) {
      const conflict=loungeModule().build(plan,enclosureEdges,enclosure.frame,enclosure.side,enclosure.openings,loungeHeight);
      if(conflict)return error(conflict);
    }
    if (!plan.openSeats) plan.warnings.push('可用工位均位于独立单间。');
    if(!usesRoomSpecs&&p.singleRoomSizing==='compact'&&plan.roomCounts.single)plan.warnings.push('紧凑单人间按净宽至少 '+
      singleInside.toFixed(3)+' m、净深至少 '+(workingD+privateApproach).toFixed(3)+
      ' m 试排，单扇门向室内开启，开启至 90° 后净宽 0.86 m。');
    if(survey){
      plan.pocketRoomCount=plan.zones.filter(z=>z.kind==='room' && z.capacity>0 &&
        (z.existing || survey.roomPockets?.length && surveyModule().roomPocketCost(survey,z)<.05)).length;
      surveyModule().finish(plan,survey);
      const lounge=plan.zones.find(z=>z.kind==='lounge');
      if(lounge){
        const e=plan.entrance,cx=(e.x+e.x2)/2,cy=(e.y+e.y2)/2;
        plan.loungeEntryDistance=clean(Math.hypot(Math.max(0,lounge.x-cx,cx-lounge.x-lounge.w),Math.max(0,lounge.y-cy,cy-lounge.y-lounge.d)));
        if(p.maxLoungeDistance!=null && (!Number.isFinite(p.maxLoungeDistance) || plan.loungeEntryDistance>p.maxLoungeDistance+eps))
          return error('试排位置超出休息区距入口的限制，当前候选未能满足要求。');
      }
    }
    else toWorld(plan,turn,worldWidth,worldDepth);
    if(survey && p.loungeOffset===0 && plan.loungeArea>0 && Math.abs(plan.loungeOffset)>.05) {
      plan.warnings.push('休息区或服务角沿已连通通道选址，近边相对入口墙的垂直投影为 '+
        plan.loungeOffset.toFixed(2)+' m。');
    }
    plan.ok = true;
    return plan;
  }

  // Positive means the first layout better satisfies the measured brief.
  // Dining chairs are counted independently of saleable workstations.
  function windowSeatCount(plan) {
    return plan.seatMixSummary?.A?.actual ?? plan.districts?.find(d=>d.type==='A')?.seatGroups.length ??
      plan.seatBlocks?.reduce((n,b)=>n+(b.type==='A' && b.columns>=2 ? b.seatGroups.length : 0),0) ?? 0;
  }

  function compareRequirements(a,b,p) {
    const compareDining=a.loungeSeating!=null && b.loungeSeating!=null;
    const left=a.chairAudit?.crossZone,right=b.chairAudit?.crossZone;
    const target=p.seatTarget??defaults.seatTarget;
    const meets=a.seats>=target;
    if(compareDining && a.loungeSeating.shortfall!==b.loungeSeating.shortfall &&
        p.equipment?.some(row=>row.role==='seat' && row.diningChairType)){
      return b.loungeSeating.shortfall-a.loungeSeating.shortfall;
    }
    // Preserve an independently reachable glazed row when the program allows A seats.
    // A larger result with no A seats cannot compensate for dropping the whole district.
    if(p.openSeatTargets?.A!==0 && (a.districts || b.districts)){
      const leftHasWindow=windowSeatCount(a)>0,rightHasWindow=windowSeatCount(b)>0;
      if(leftHasWindow!==rightHasWindow)return leftHasWindow?1:-1;
    }
    if(!p.seatSpecs && !compareDining && !(left && right))return 0;
    if(meets!==(b.seats>=target))return meets?1:-1;
    if(compareDining){
      const difference=b.loungeSeating.shortfall-a.loungeSeating.shortfall;
      if(difference)return difference;
    }
    if(a.seats===b.seats && a.seatMixSummary && b.seatMixSummary){
      const omitted=plan=>Object.values(plan.seatMixSummary).filter(s=>s.target>0 && s.actual===0).length;
      const difference=omitted(b)-omitted(a);
      if(difference)return difference;
    }
    if(a.seats===b.seats && left?.windowSeats && right?.windowSeats && left.immersionSeats && right.immersionSeats){
      const separate=Number(left.exposedWindowSeats===0)-Number(right.exposedWindowSeats===0);
      if(separate)return separate;
    }
    if(meets && p.seatSpecs && a.seatMixSummary && b.seatMixSummary){
      const mismatch=plan=>Object.values(plan.seatMixSummary).reduce((sum,s)=>sum+(s.target==null?0:Math.abs(s.actual-s.target)),0);
      const difference=mismatch(b)-mismatch(a);
      if(difference)return difference;
    }
    if(left && right && p.openSeatTargets?.A!==0 && p.openSeatTargets?.B!==0){
      const both=s=>Boolean(s.windowSeats && s.immersionSeats);
      if(both(left)!==both(right))return both(left)?1:-1;
    }
    if(left?.windowSeats && right?.windowSeats && left.immersionSeats && right.immersionSeats &&
        (meets || a.seats===b.seats)){
      const share=s=>s.exposedWindowSeats/s.windowSeats;
      return share(right)-share(left);
    }
    return 0;
  }

  function solve(input,sharedChairLane=false,existingRoomsOnly=false) {
    if(input.seatSpecs && typeof input.seatSpecs==='object' && !Array.isArray(input.seatSpecs) &&
      !Object.keys(input.seatSpecs).length)input={...input,seatSpecs:null};
    if(sharedChairLane)input={...input,sharedChairLane:true};
    if(input.openSeatTargets?.V!=null)input={...input,vipSeats:input.openSeatTargets.V};
    const measured={...defaults,...input};
    const valid=(x,min,max)=>Number.isFinite(x) && x>=min && x<=max;
    let measurementError='';
    if(input.wheelDiameter && measured.chairPullback<.20)measurementError='实测工位起身时需至少后拉 200 mm。';
    if(input.wheelDiameter!=null && !valid(input.wheelDiameter,.1,2))measurementError='请核对椅轮直径。';
    if(input.stowedPassage!=null && !valid(input.stowedPassage,.3,4))measurementError='请核对收椅后通道净宽。';
    if(input.seatSpecs!=null){
      if(typeof input.seatSpecs!=='object' || Array.isArray(input.seatSpecs))measurementError='请按席型填写实测尺寸。';
      for(const [type,spec] of Object.entries(input.seatSpecs)){
        if(!['A','B','V'].includes(type) || !spec || typeof spec!=='object'){measurementError='席型尺寸格式无效。';break;}
        if(input.openSeatTargets?.[type]===0)continue;
        const m=motion.stationSpec(measured,type),name={A:'观景桌',B:'沉浸桌',V:'VIP 席'}[type];
        if(!valid(m.deskW,.4,3)||!valid(m.deskD,.3,2)||!valid(m.deskH,.3,measured.height)||m.occupied+eps<measured.chairD)
          measurementError=name+'的桌椅尺寸与就坐进深不匹配。';
        if(spec.panelDepth!=null && !valid(spec.panelDepth,.1,4))measurementError=name+'挡板进深无效。';
        if(type==='V' && ['boothWidth','boothDepth','boothHeight'].some(k=>spec[k]!=null)){
          const minWidth=Math.max(m.deskW,Math.max(measured.chairW,measured.wheelDiameter||0)+2*measured.chairSideClearance);
          if(!valid(spec.boothWidth,minWidth+.002,4)||!valid(spec.boothDepth,m.deskD,4)||!valid(spec.boothHeight,m.deskH,measured.height))
            measurementError='VIP 拱门外廓须容纳桌面、轮脚及活动余量，高度须在门店净高内。';
        }
      }
    }
    if(measurementError)return generateCandidate(input,null,{error:measurementError});
    const survey=input.survey==null ? null : surveyModule().prepare(input.survey,measured);
    const capacity=input.layoutMode==='capacity';
    const seatCounts=new Map();
    const withRooms=input.roomCounts
        ? roomTypes.some(t=>input.roomCounts[t]>0) : (input.roomCount??defaults.roomCount)>0;
    let best,winner;
    const p={...defaults,...input};
    const districts=districtModule();
    function prepareDistricts(candidate){
      if(!candidate.ok)return candidate;
      // Final seat types may change while forming a continuous glazed bank or
      // placing VIP compartments. Build measured furniture only after this step.
      const refit=p.seatSpecs && !candidate.directSeatFits?(id,type,facing,x,y,settings,out)=>{
        stationWriter(out,{...p,...settings},settings.occupied,boxWriter(out))(x,y,false,facing,type,id);
      }:null;
      function finish(plan){
        districts.build(plan,p,refit);
        motion.certify(plan,p);
        if(plan.ok)plan.quietPlacement=districts.quietPlacement(plan,p);
        return plan;
      }
      if(candidate.directSeatFits || !(p.vipSeats>0 && capacity))return finish(candidate);
      const booths=typeof module!=='undefined' && module.exports ? require('./booth-allocation.js') : root.PlannerBooths;
      const alternate=p.openSeatTargets?.V>=8?structuredClone(candidate):null;
      const count=booths.allocate(candidate,p,options=>districts.chooseBooths(candidate,p,options));
      finish(candidate);
      if(alternate && count+4<=p.vipSeats){
        const expanded=booths.allocate(alternate,p,options=>districts.chooseBooths(alternate,p,options),true);
        if(expanded>count && better(finish(alternate),candidate))return alternate;
      }
      return candidate;
    }
    const viable=new Map(),families=new Map(),finalists=survey?.area<=300 ? 18 : 8;
    function better(candidate,current) {
      if(!current)return true;
      if(!candidate.ok)return false;
      if(current.ok && capacity){
        const requirements=compareRequirements(candidate,current,p);
        if(requirements)return requirements>0;
      }
      if(current.ok && capacity && candidate.districtScore!=null && current.districtScore!=null){
        if((candidate.seats>=p.seatTarget)!==(current.seats>=p.seatTarget))return candidate.seats>=p.seatTarget;
        if(survey && candidate.seats<p.seatTarget && candidate.seats!==current.seats)
          return candidate.seats>current.seats;
        const difference=candidate.districtScore-current.districtScore+compareQuiet(candidate,current);
        if(Math.abs(difference)>eps)return difference>0;
      }
      if(current.ok && p.layoutMode==='store'){
        const difference=candidate.seats-current.seats+compareQuiet(candidate,current);
        if(Math.abs(difference)>eps)return difference>0;
      }
      if(!current.ok || candidate.seats!==current.seats)return !current.ok||candidate.seats>current.seats;
      if(Math.abs(candidate.loungeArea-current.loungeArea)>eps)return candidate.loungeArea<current.loungeArea;
      return survey && Math.abs(candidate.loungeOffset)<Math.abs(current.loungeOffset)-eps;
    }
    function consider(candidate,search,layout) {
      if(!search?.scoreOnly)candidate=prepareDistricts(candidate);
      else if(candidate.ok)candidate.quietPlacement=districts.quietPlacement(candidate,p);
      const choice=search?.scoreOnly&&candidate.ok?{layout,index:search.index,direct:search.direct}:null;
      if(better(candidate,best)) {
        best=candidate;
        winner=choice;
      }
      if(!choice||finalists<=1)return;
      const score={ok:true,seats:candidate.seats,loungeSeating:candidate.loungeSeating,
        loungeArea:candidate.loungeArea,loungeOffset:candidate.loungeOffset,quietPlacement:candidate.quietPlacement};
      if(score.quietPlacement.rooms){
        const saved=families.get('quietRooms');
        if(!saved || score.seats-saved.score.seats+compareQuiet(score,saved.score)>eps)
          families.set('quietRooms',{choice,score});
      }
      // Retain a true window row in the shortlist even when its raw capacity
      // is lower. A larger windowless estimate cannot replace that program.
      if(candidate.seatBlocks.some(b=>b.type==='A' && b.columns>=2)){
        if(!families.has('glazed') || better(score,families.get('glazed').score))families.set('glazed',{choice,score});
      }
      if(p.openSeatTargets?.A!==0 && candidate.windows.length){
        const match=Math.min(windowSeatCount(candidate),p.openSeatTargets?.A??Infinity);
        const saved=families.get('windowTarget');
        const requirements=saved?compareRequirements(score,saved.score,p):0;
        if(!saved || requirements>0 || requirements===0 && (match>saved.match || match===saved.match && better(score,saved.score)))
          families.set('windowTarget',{choice,match,score});
      }
      if(candidate.seats<best.seats-7 && !(p.seatSpecs || candidate.loungeSeating))return;
      const family=layout.capRooms?'terminalRooms':layout.caps?'terminal':'through';
      if(!families.has(family)||better(candidate,families.get(family).score))
        families.set(family,{choice,score});
      const key=candidate.zones.filter(z=>['room','lounge','aisle'].includes(z.kind))
        .map(z=>[z.kind,z.x,z.y,z.w,z.d].join('/')).sort().join('|');
      const s=viable.get(key);
      if(!s||better(candidate,s.score))viable.set(key,{choice,score});
    }
    for(const layout of [survey,...(survey?.alternatives||[])]) {
      const search=capacity?{index:0,count:1,seatCounts,existingRoomsOnly,scoreOnly:Boolean(survey&&!survey.error)}:null;
      const evaluate=()=>consider(generateCandidate(input,search,layout),search,layout);
      evaluate();
      if(!search || survey?.error)continue;
      for (let index=0;index<search.count;index++) {
        search.index=index;
        search.direct=false;
        if (index>0)evaluate();
        if (withRooms && !existingRoomsOnly && !layout?.capRooms) {search.direct=true;evaluate();}
        if (withRooms && !existingRoomsOnly && survey && !layout?.capRooms && (input.roomCounts?Object.values(input.roomCounts).reduce((n,q)=>n+Number(q),0):input.roomCount??defaults.roomCount)<=8) {
          search.direct='wing';evaluate();
        }
      }
    }
    if(winner) {
      const p={...defaults,...input},occupied=Number(p.occupiedDepth??(Number(p.chairD)+.1));
      const fill=typeof module!=='undefined' && module.exports ? require('./survey-infill.js') : root.PlannerSurveyInfill;
      const next=[...viable.values()].sort((a,b)=>compareRequirements(b.score,a.score,p)||
        b.score.seats-a.score.seats+compareQuiet(b.score,a.score)||a.score.loungeArea-b.score.loungeArea);
      const choiceKey=c=>[c.layout.turn,c.layout.track,c.index,c.direct,c.layout.capRooms,
        ...[c.layout.aisles,c.layout.passages,c.layout.bays,c.layout.caps].map(rows=>JSON.stringify(rows))].join('|');
      const seen=new Set();
      function accept(c){
        const key=choiceKey(c);
        if(seen.has(key))return false;
        seen.add(key);return true;
      }
      const choices=[winner,...[...families.values()].map(v=>v.choice),...next.map(v=>v.choice)].filter(accept).slice(0,finalists);
      seen.clear();choices.forEach(accept);
      // Small changes to a lounge offset can dominate the raw shortlist while
      // using the very same aisle. Also furnish representatives of other aisle
      // positions before concluding that no glazed or more efficient bank fits.
      if(survey.area<=300 && survey.windows.length){
        const pitch=motion.openDimensions(p).cell;
        const tracks=choices.map(c=>c.layout);
        for(const {choice} of next){
          const layout=choice.layout;
          if(tracks.some(t=>t.turn===layout.turn && Math.abs(t.track-layout.track)<.8*pitch))continue;
          if(!accept(choice))continue;
          tracks.push(layout);choices.push(choice);
          if(choices.length>=2*finalists)break;
        }
      }
      best=null;
      let tested=0;
      function furnishChoice(c) {
        tested++;
        const candidate=generateCandidate(input,{seatCounts,index:c.index,direct:c.direct,count:1,existingRoomsOnly},c.layout);
        // Also consider the regular banks before filling leftover pockets.
        // A detached chair at the far end of a service passage may make the
        // floor count larger while splitting what was one immersion district.
        if(candidate.ok && candidate.footprint.length && candidate.area<=300){
          const bankPlan=prepareDistricts(structuredClone(candidate));
          if(better(bankPlan,best))best=bankPlan;
          if(candidate.windows.length && candidate.openSeats<=110 && p.openSeatTargets?.A!==0){
            const multiFacade=new Set(candidate.windows.map(w=>w.edge)).size>1;
            for(const moreWindows of multiFacade?[true,false]:[false]){
              const sidePlan=structuredClone(candidate);
              const station=stationWriter(sidePlan,p,occupied,boxWriter(sidePlan));
              if(fill.windowHall(sidePlan,p,station,moreWindows)){
                const side=prepareDistricts(sidePlan);
                if(better(side,best))best=side;
              }
            }
          }
          if(fill.islandHall && candidate.openSeats<=110 && tested<=finalists){
            for(const direction of ['sideways','parallel']){
              const island=structuredClone(candidate);
              if(fill.islandHall(island,p,writeMeasuredOpenStations(island,p),direction)){
                const finished=prepareDistricts(island);
                if(better(finished,best))best=finished;
              }
            }
          }
        }
        if(candidate.ok)fill.addSeats(candidate,p,stationWriter(candidate,p,occupied,boxWriter(candidate)));
        const filled=prepareDistricts(candidate);
        if(better(filled,best))best=filled;
      }
      choices.forEach(furnishChoice);
      if(survey.area<=300){
        const needsRetry=()=>!best?.ok || best.seats<p.seatTarget ||
          (p.openSeatTargets?.A!==0 && survey.windows.length && windowSeatCount(best)<(p.openSeatTargets?.A??1)) ||
          best.chairAudit?.crossZone?.exposedWindowSeats;
        for(const {choice} of next){
          if(!needsRetry() || tested>=2*finalists+12)break;
          if(accept(choice))furnishChoice(choice);
        }
      }
      if(best?.ok)best.layoutSearch={trials:tested,facadeCount:new Set(survey.windows.map(w=>w.edge)).size};
    }
    if (best.ok) {
      best.seatTarget=input.seatTarget??defaults.seatTarget;
      best.seatShortfall=Math.max(0,best.seatTarget-best.seats);
      best.meetsSeatTarget=best.seatShortfall===0;
      if (capacity && best.seatShortfall) {
        const p={...defaults,...input};
        const {cell:stationWidth,depth:stationDepth}=motion.openDimensions(p);
        const aisleArea=best.zones.filter(z=>z.kind==='aisle').reduce((sum,z)=>sum+z.w*z.d,0);
        const area=(best.usableArea??best.area)-aisleArea-best.loungeArea;
        // This is an optimistic bound for this program's non-overlapping footprints.
        // Branch aisles, room walls, imperfect pitch and corner losses are still free.
        const bound=countFit(area,stationWidth*stationDepth);
        if (bound<best.seatTarget) best.warnings.push('按当前工位外宽和整套进深，扣除主过道及休息区后有 '+area.toFixed(2)+
          ' m² 可用。即使暂不扣除其他通道和隔墙，按面积最多容纳 '+bound+' 席。');
      }
    }
    // Try a shared rear aisle in the same shell. Opposing chairs may jointly
    // free the desired tucked width. The final two-state audit decides which
    // rows actually work, including aisles terminating at walls and doors.
    if(!sharedChairLane && capacity && input.seatSpecs && p.stowedPassage>p.rowPassage &&
        motion.openDimensions(p).depth>motion.openDimensions({...p,sharedChairLane:true}).depth+eps){
      const shared=solve(input,true,existingRoomsOnly);
      if(better(shared,best))best=shared;
    }
    return best;
  }

  function generate(input={}) {
    const standard=solve(input);
    if(input.layoutMode==='capacity' && input.survey?.caseKey==='jinan-new' &&
       input.survey.privatePockets?.length && input.roomCounts &&
       roomTypes.some(type=>input.roomCounts[type]>0) &&
       (!standard.ok || standard.seatShortfall || standard.pocketRoomCount<standard.rooms)){
      const partial=solve(input,false,true);
      if(partial.ok && (!standard.ok || standard.pocketRoomCount<standard.rooms ||
        (input.openSeatTargets?.A!==0 && windowSeatCount(partial)>windowSeatCount(standard) && partial.seats>=standard.seats)))
        return partial;
    }
    if(!standard.ok || input.layoutMode!=='capacity' || input.survey?.caseKey!=='jinan' ||
       input.stationStyle!=='mixed' || !input.seatSpecs || !input.stowedPassage)return standard;
    const p={...defaults,...input};
    const wingModule=typeof module!=='undefined' && module.exports?require('./jinan-wing.js'):root.PlannerJinanWing;
    const wing=wingModule?.build(p);
    if(!wing || wing.layout.loungeNetArea+eps<p.loungeTarget)return standard;
    const lounge=wing.layout.zones.find(z=>z.kind==='lounge'),e=wing.layout.entrance;
    const entryX=(e.x+e.x2)/2,entryY=(e.y+e.y2)/2;
    wing.layout.loungeEntryDistance=Math.hypot(Math.max(0,lounge.x-entryX,entryX-lounge.x-lounge.w),
      Math.max(0,lounge.y-entryY,entryY-lounge.y-lounge.d));
    if(p.maxLoungeDistance!=null && wing.layout.loungeEntryDistance>p.maxLoungeDistance+eps)return standard;
    const rows=typeof module!=='undefined' && module.exports?require('./jinan-hall-rows.js'):root.PlannerJinanHallRows;
    const transverse=rows?.build(p,wing,api);
    if(!transverse)return standard;
    if(transverse.seats!==standard.seats)return transverse.seats>standard.seats?transverse:standard;
    return compareRequirements(transverse,standard,p)>0?transverse:standard;
  }
  function compareQuiet(a,b){
    let difference=0;
    for(const type of ['rooms','vip']){
      const left=a.quietPlacement?.[type],right=b.quietPlacement?.[type];
      if(left && right)difference+=right.penalty-left.penalty;
    }
    return difference;
  }
  // The operating-store reconstruction supplies station anchors and a surveyed
  // lounge frame, while sharing the furniture geometry with generated layouts.
  function writeStation(plan,p,x,y,facing,type,group) {
    stationWriter(plan,p,p.occupiedDepth,boxWriter(plan))(x,y,type==='R',facing,type,group);
  }
  function furnishFixedLounge(plan,items,frame,height,clearance) {
    const inventory=inventoryModules(items,height,clearance,true);
    if(inventory.error||inventory.unplacedDining)throw Error(inventory.error||'餐椅无法沿桌边放置。');
    const pack=packBanks(inventory.modules.map(m=>m.wallBar||m),frame.inside.w);
    if(!pack || !fits(frame.inside.d,pack.d))throw Error('设备和休息桌椅超出休息区尺寸。');
    const bay={x:frame.x,front:frame.y,w:frame.w,side:'left'};
    const choice={bay,w:frame.w,d:frame.d,frame,rotated:false,pack:wallAlignedPack(pack,frame,false)};
    placeEquipmentLounge(plan,choice,clearance,(kind,label,x,y,w,d)=>plan.zones.push({kind,label,x,y,w,d}),null,clearance);
  }
  const api = Object.freeze({ defaults, generate, validateEquipment, compareRequirements, compareQuiet, writeStation, furnishFixedLounge });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PlannerEngine = api;
})(typeof globalThis === 'undefined' ? window : globalThis);
