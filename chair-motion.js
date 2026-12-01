// Dimensions and swept-floor tests shared by the row packers and final audit.
(function(root){
  'use strict';
  const defaults={chairPullback:.30,chairSideClearance:.08};
  const eps=.00001, round=v=>Math.round(v*1e6)/1e6;
  const directions={north:[0,1],south:[0,-1],east:[1,0],west:[-1,0]};
  const opposite={north:'south',south:'north',east:'west',west:'east'};
  const right=r=>r.x+r.w,top=r=>r.y+r.d;
  const overlaps=(a,b)=>Math.min(right(a),right(b))-Math.max(a.x,b.x)>eps &&
    Math.min(top(a),top(b))-Math.max(a.y,b.y)>eps;
  function cabinetDimensions(type, deskWidth, chairWidth, occupied, spec={}, deskDepth=0) {
    if(type==='V' && spec.boothWidth!=null){
      const thick=Math.min(.023,(spec.boothWidth-deskWidth)/2);
      return {thick,outer:spec.boothWidth,nose:Math.max(0,spec.boothDepth-deskDepth)};
    }
    const thick = Math.min(.023, deskWidth * .042);
    const outer = Math.max(deskWidth, chairWidth) + 2 * thick;
    const nose = spec.panelDepth!=null ? Math.max(0,spec.panelDepth-deskDepth) : type === 'V' ? Math.max(.08, occupied - .022) :
      type === 'B' ? Math.min(.40, occupied * .45) : 0;
    return {thick, outer, nose};
  }

  function dimensions(p,edge=Math.min(.023,p.deskW*.042)){
    const stroke=Number(p.chairPullback??defaults.chairPullback),lateral=Number(p.chairSideClearance??defaults.chairSideClearance);
    const occupied=Number(p.occupiedDepth??(Number(p.chairD)+.1));
    const hasDistrictJoints=p.layoutMode==='capacity' && (p.vipSeats>0 || p.windows?.length || p.survey?.windows?.length);
    const wheel=Number(p.wheelDiameter||0);
    const wheelOverhang=Math.max(0,(wheel-Number(p.chairD))/2);
    const cell=Math.max(Number(p.deskW),Math.max(wheel,Number(p.chairW))+2*lateral)+2*edge+(hasDistrictJoints ? .020 : 0);
    return {stroke,lateral,occupied,cell,depth:Number(p.deskD)+occupied+stroke+wheelOverhang};
  }
  function stationSpec(p,type){
    const spec=p.seatSpecs?.[type]||{};
    const deskW=spec.deskW??p.deskW,deskD=spec.deskD??p.deskD,deskH=spec.deskH??p.deskH;
    const occupied=(p.deskD+(p.occupiedDepth??p.chairD+.1))-deskD;
    const wheel=p.wheelDiameter||0,lateral=p.chairSideClearance??defaults.chairSideClearance;
    const chairClear=Math.max(p.chairW,wheel)+2*lateral;
    const cabinet=cabinetDimensions(type,deskW,chairClear,occupied,spec,deskD);
    const fixedDepth=deskD+cabinet.nose;
    const stowedDepth=Math.max(wheel,p.chairD,fixedDepth);
    const pulled=deskD+occupied+Math.max(0,(wheel-p.chairD)/2)+(p.chairPullback??defaults.chairPullback);
    const workingDepth=Math.max(pulled,fixedDepth);
    const depth=p.sharedChairLane?workingDepth:Math.max(workingDepth,stowedDepth+Math.max(0,(p.stowedPassage||0)-p.rowPassage));
    return {deskW,deskD,deskH,occupied,cell:cabinet.outer,depth,spec};
  }
  function openDimensions(p,edge){
    const dims=dimensions(p,edge);
    if(!p.seatSpecs)return dims;
    // Seed with the narrowest enabled desk. Refit individual contiguous banks
    // with their own widths after window and booth assignments are known.
    const types=['A','B','V'].filter(t=>p.openSeatTargets?.[t]!==0 && (t!=='V'||p.vipSeats>0||p.layoutMode==='store'));
    if(!types.length)return dims;
    const specs=types.map(t=>stationSpec(p,t));
    return {...dims,cell:Math.min(...specs.map(s=>s.cell)),depth:Math.max(...specs.map(s=>s.depth))};
  }
  function sweep(chair,stroke,lateral){
    const [fx,fy]=directions[chair.facing];
    const wheel=chair.wheelDiameter||0,w=Math.max(chair.w,wheel),d=Math.max(chair.d,wheel);
    chair={...chair,x:chair.x-(w-chair.w)/2,y:chair.y-(d-chair.d)/2,w,d};
    const dx=-fx*stroke,dy=-fy*stroke,sideX=Math.abs(fy)*lateral,sideY=Math.abs(fx)*lateral;
    const pulled={x:round(chair.x+dx),y:round(chair.y+dy),w:chair.w,d:chair.d};
    return {group:chair.group,facing:chair.facing,...(chair.roomId?{roomId:chair.roomId}:{}),...(chair.privateEntry?{privateEntry:true}:{}),x:round(Math.min(chair.x,pulled.x)-sideX),
      y:round(Math.min(chair.y,pulled.y)-sideY),w:round(chair.w+Math.abs(dx)+2*sideX),
      d:round(chair.d+Math.abs(dy)+2*sideY),pulled};
  }
  function rearLane(e,passage){
    const [fx,fy]=directions[e.facing];
    if(fx)return {x:fx>0?e.x-passage:right(e),y:e.y,w:passage,d:e.d};
    return {x:e.x,y:fy>0?e.y-passage:top(e),w:e.w,d:passage};
  }
  // North/east facing seats pull towards lower coordinates. The seat facing
  // the other way must be on that side to share the same rear aisle.
  function sharedRearStrip(a,fa,b,fb,passage){
    if(opposite[fa]!==fb)return null;
    const alongX=fa==='east'||fa==='west',positive=fa==='east'||fa==='north';
    const hi=positive?a:b,lo=positive?b:a;
    const axis=alongX?'x':'y',length=alongX?'w':'d',side=alongX?'y':'x',width=alongX?'d':'w';
    if(hi[axis]+hi[length]/2<=lo[axis]+lo[length]/2)return null;
    const end=lo[axis]+lo[length],gap=hi[axis]-end;
    // At twice the required rear passage each row has its own clear strip.
    if(gap>=2*passage-eps)return null;
    const start=Math.max(hi[side],lo[side]),span=Math.min(hi[side]+hi[width],lo[side]+lo[width])-start;
    if(span<=eps)return null;
    return {gap:round(gap),span,x:alongX?end:start,y:alongX?start:end,w:alongX?gap:span,d:alongX?span:gap};
  }
  function mixedRearAisles(envelopes,desks,fixed,passage){
    const windows=envelopes.filter(e=>desks.get(e.group)?.seatType==='A');
    const immersion=envelopes.filter(e=>desks.get(e.group)?.seatType==='B');
    let opposingPairs=0,exposedWindowSeats=0,minimumGap=null;
    for(const a of windows){
      let exposed=false;
      for(const b of immersion){
        const strip=sharedRearStrip(a,a.facing,b,b.facing,passage);
        if(!strip)continue;
        if(strip.gap>0){
          const horizontal=a.facing==='east'||a.facing==='west',axis=horizontal?'y':'x',width=horizontal?'d':'w';
          const blockers=fixed.filter(r=>overlaps(r,strip)).sort((l,r)=>l[axis]-r[axis]);
          let covered=strip[axis];
          for(const blocker of blockers){
            if(blocker[axis]>covered+eps)break;
            covered=Math.max(covered,blocker[axis]+blocker[width]);
          }
          if(covered>=strip[axis]+strip[width]-eps)continue;
        }
        exposed=true;opposingPairs++;
        minimumGap=minimumGap==null?strip.gap:Math.min(minimumGap,strip.gap);
      }
      if(exposed)exposedWindowSeats++;
    }
    return {windowSeats:windows.length,immersionSeats:immersion.length,exposedWindowSeats,opposingPairs,minimumGap,requiredGap:passage};
  }
  // Test every vertical slice between concave shell corners, including returns
  // that can enter the interior of a rectangle without containing its corners.
  function inside(rect,ring){
    const xs=[rect.x,...ring.map(p=>p.x).filter(x=>x>rect.x+eps && x<right(rect)-eps),right(rect)].sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i++){
      if(xs[i]-xs[i-1]<eps)continue;
      const mid=(xs[i]+xs[i-1])/2,ys=[];
      ring.forEach((a,j)=>{const b=ring[(j+1)%ring.length];
        if(mid>Math.min(a.x,b.x) && mid<Math.max(a.x,b.x))ys.push(a.y+(mid-a.x)*(b.y-a.y)/(b.x-a.x));
      });
      ys.sort((a,b)=>a-b);
      if(!ys.some((lo,j)=>j%2===0 && rect.y>=lo-eps && top(rect)<=ys[j+1]+eps))return false;
    }
    return true;
  }
  function cabinetPanels(desk,p,occupied,lateral){
    const type=desk.roomId?'R':desk.seatType;
    if(!directions[desk.facing] || type==='R')return [];
    const [fx,fy]=directions[desk.facing],v=fy!==0;
    const width=v?desk.w:desk.d,depth=v?desk.d:desk.w;
    const {outer,nose,thick}=cabinetDimensions(type||'V',width,Math.max(p.chairW,p.wheelDiameter||0)+2*lateral,occupied,desk,depth);
    const span=depth+nose;
    const x=desk.x+desk.w/2+(v?0:fx*depth/2),y=desk.y+desk.d/2+(v?fy*depth/2:0);
    return [-1,1].map(s=>{
      const side=s*(outer-thick)/2,midX=x+fy*side-fx*span/2,midY=y-fx*side-fy*span/2;
      const w=v?thick:span,d=v?span:thick;
      return {x:midX-w/2,y:midY-d/2,w,d,kind:'cabinetSide',group:desk.group};
    });
  }
  function audit(plan,p){
    const {stroke,lateral,occupied}=dimensions(p),passage=Number(p.rowPassage);
    const envelopes=plan.boxes.filter(b=>b.kind==='chair').map(b=>sweep(b,stroke,lateral));
    const desks=new Map(plan.boxes.filter(b=>b.kind==='desk').map(b=>[b.group,b]));
    const lanes=envelopes.map(e=>e.privateEntry?null:rearLane(e,passage));
    // Nest the wheelbase up to the desk back. The fixed desk or longer side
    // panel still bounds the usable aisle when the chair is tucked away.
    const parked=envelopes.map(e=>{
      const desk=desks.get(e.group);
      if(!desk || desk.roomId || !p.stowedPassage)return null;
      const [fx,fy]=directions[e.facing];
      const extent=fx?e.pulled.w:e.pulled.d,deskDepth=fx?desk.w:desk.d;
      const fromBack=Math.max(extent,deskDepth,desk.panelDepth||0,desk.boothDepth||0);
      const rear=fx===1?right(desk)-fromBack:fx===-1?desk.x+fromBack:fy===1?top(desk)-fromBack:desk.y+fromBack;
      return {...e,x:fx===1?rear:fx===-1?rear-extent:e.x,y:fy===1?rear:fy===-1?rear-extent:e.y,
        w:fx?extent:e.w,d:fy?extent:e.d};
    });
    const stowedLanes=parked.map(e=>e?rearLane(e,p.stowedPassage):null);
    const fixed=plan.boxes.filter(b=>['desk','partition','obstacle','equipment','sofa','shelf','table'].includes(b.kind));
    for(const b of plan.boxes)if(b.kind==='desk')fixed.push(...cabinetPanels(b,p,occupied,lateral));
    const reserved=plan.zones.filter(z=>['aisle','passage','lounge','doorLanding'].includes(z.kind)).concat(plan.equipmentClearances||[],plan.roomDoors||[],plan.loungeDoors||[]);
    const doorModel=typeof module!=='undefined' && module.exports?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
    const conflicts=[];
    function problem(e,kind,target){conflicts.push({group:e.group,kind,target});}
    for(const [i,e] of envelopes.entries()){
      const lane=lanes[i];
      if(!inside(e,plan.footprint))problem(e,'outside','户型边界');
      if(lane && !inside(lane,plan.footprint))problem(e,'passage','户型边界');
      for(const r of fixed){
        if(r.group===e.group && r.kind!=='cabinetSide')continue;
        if(overlaps(e,r))problem(e,'fixture',r.group);
        else if(lane && overlaps(lane,r))problem(e,'passage',r.group);
      }
      if(stowedLanes[i]){
        const aisle=stowedLanes[i];
        if(!inside(aisle,plan.footprint))problem(e,'stowed-passage','户型边界');
        for(const r of fixed)if(r.group!==e.group && overlaps(aisle,r))problem(e,'stowed-passage',r.group);
        for(let j=0;j<envelopes.length;j++)if(j!==i && overlaps(aisle,parked[j]||envelopes[j]))problem(e,'stowed-passage',envelopes[j].group);
      }
      for(const r of reserved)if(overlaps(e,r))problem(e,'reserved',r.label||r.kind||'门洞或设备操作区');
      for(let j=0;j<i;j++){
        const other=envelopes[j];
        if(overlaps(e,other))problem(e,'chair',other.group);
        else if(lane && overlaps(lane,other)||lanes[j] && overlaps(lanes[j],e))problem(e,'passage',other.group);
      }
    }
    const doors=[...(plan.roomDoors||[]),...(plan.loungeDoors||[]).filter(d=>d.swing==='outward')];
    const publicRoutes=plan.zones.filter(z=>z.kind==='aisle'||z.kind==='passage');
    for(const [index,door] of doors.entries()){
      if(door.type!=='single-swing')continue;
      const room=plan.zones.find(z=>z.roomId===door.roomId && z.kind==='room');
      const swing=doorModel.doorSweep(door)[0];
      const outward=door.swing==='outward',target=door.roomId||'休息区门';
      if(outward){
        if(!inside(swing,plan.footprint))conflicts.push({kind:'door',target,group:'户型边界'});
        for(const r of publicRoutes)if(doorModel.sweepHits(door,r))conflicts.push({kind:'door',target,group:r.label||'公共通道'});
        for(const other of doors.slice(0,index)){
          if(other.type==='single-swing' && doorModel.sweepHits(door,doorModel.doorSweep(other)[0]) &&
              doorModel.sweepHits(other,swing))conflicts.push({kind:'door',target,group:other.roomId||'休息区门'});
        }
        for(const [i,lane] of lanes.entries()){
          if(lane && doorModel.sweepHits(door,lane) || stowedLanes[i] && doorModel.sweepHits(door,stowedLanes[i]))
            problem(envelopes[i],'open-door',target);
        }
      }else if(!room || swing.x<room.x-eps || swing.y<room.y-eps || right(swing)>right(room)+eps || top(swing)>top(room)+eps){
        conflicts.push({kind:'door',target,group:'包间边界'});
      }
      for(const b of fixed.concat(envelopes))if(!(!outward && b.privateEntry && b.roomId===door.roomId && b.pulled) && doorModel.sweepHits(door,b))problem(b,'door',target);
      // Test the parked leaf including handle on both sides. A room door
      // uses its own entry manoeuvring space but never the net chair aisle.
      const [leaf]=doorModel.doorLeaves(door),pad=doorModel.leafThickness/2+doorModel.handleProjection;
      const x2=leaf.x+leaf.nx*leaf.radius,y2=leaf.y+leaf.ny*leaf.radius;
      const parked={x:Math.min(leaf.x,x2)-Math.abs(leaf.dx)*pad,y:Math.min(leaf.y,y2)-Math.abs(leaf.dy)*pad,
        w:Math.abs(x2-leaf.x)+2*Math.abs(leaf.dx)*pad,d:Math.abs(y2-leaf.y)+2*Math.abs(leaf.dy)*pad};
      for(const [i,lane] of lanes.entries())if(lane && overlaps(lane,parked))problem(envelopes[i],'open-door',door.roomId);
    }
    const crossZone=mixedRearAisles(envelopes,desks,fixed,passage);
    return {clear:!conflicts.length,stroke,lateral,passage,stowedPassage:p.stowedPassage||null,checkedSeats:envelopes.length,conflicts,envelopes,crossZone};
  }
  function certify(plan,p){
    if(!plan.ok)return;
    plan.chairAudit=audit(plan,p);
    if(!plan.chairAudit.clear){
      plan.ok=false;
      const c=plan.chairAudit.conflicts[0];
      if(c.kind==='door' || c.kind==='open-door')plan.errors.push('门扇开启时侵入边界、家具或通道，请调整门的位置、朝向或门前净空。');
      else if(c.kind==='stowed-passage')plan.errors.push('椅子收进桌下后，剩余通道不足 '+Math.round(p.stowedPassage*1000)+' mm。');
      else plan.errors.push('拉椅活动范围或拉出后的椅后净空存在冲突，当前排布未通过校验。');
    }else if(plan.chairAudit.crossZone.exposedWindowSeats){
      const report=plan.chairAudit.crossZone;
      plan.warnings.push(report.exposedWindowSeats+' 个观景席与沉浸席共用椅后通道，两侧同时拉椅后最窄 '+Math.round(report.minimumGap*1000)+' mm。');
    }
  }
  const api={dimensions,openDimensions,stationSpec,defaults,cabinetDimensions,sweep,sharedRearStrip,audit,certify};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.PlannerChairMotion=api;
})(globalThis);
