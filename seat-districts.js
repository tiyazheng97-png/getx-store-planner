// Finished footprints form a district when they touch, or face each other
// across one continuously walkable strip. A wall, room or missing part of the
// measured shell never becomes an invisible link between two remote banks.
(function(root){
  'use strict';
  const eps=.00005,fragmentCost=4.5;
  function chairMotion(){
    return typeof module!=='undefined'&&module.exports?require('./chair-motion.js'):root.PlannerChairMotion;
  }
  const names={A:'观景区',B:'沉浸区',V:'VIP 拱帘区',R:'独立包间区'};
  const right=r=>r.x+r.w,top=r=>r.y+r.d;
  const overlap=(a,b)=>Math.min(right(a),right(b))>Math.max(a.x,b.x)+eps && Math.min(top(a),top(b))>Math.max(a.y,b.y)+eps;
  const rect=({x,y,w,d})=>({x,y,w,d});
  function union(a,b){
    const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
    return {x,y,w:Math.max(right(a),right(b))-x,d:Math.max(top(a),top(b))-y};
  }
  function subtract(a,b){
    if(!overlap(a,b))return [a];
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),x2=Math.min(right(a),right(b)),y2=Math.min(top(a),top(b));
    return [{x:a.x,y:a.y,w:x-a.x,d:a.d},{x:x2,y:a.y,w:right(a)-x2,d:a.d},
      {x,y:a.y,w:x2-x,d:y-a.y},{x,y:y2,w:x2-x,d:top(a)-y2}].filter(r=>r.w>eps && r.d>eps);
  }
  function covers(space,r){
    let left=[r];
    for(const z of space){
      left=left.flatMap(piece=>subtract(piece,z));
      if(!left.length)return true;
    }
    return false;
  }
  function neighbours(a,b,lanes,distance){
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y);
    const w=Math.min(right(a),right(b))-x,d=Math.min(top(a),top(b))-y;
    if(w>=.20 && d>=-eps || d>=.20 && w>=-eps)return true;
    if(w>=.20 && d>=-distance-eps){
      const gap={x:x+w/2-.1,y:y+d,w:.2,d:-d};
      return covers(lanes,gap);
    }
    if(d>=.20 && w>=-distance-eps){
      const gap={x:x+w,y:y+d/2-.1,w:-w,d:.2};
      return covers(lanes,gap);
    }
    return false;
  }
  function components(blocks,lanes,distance){
    const unseen=new Set(blocks),parts=[];
    for(const start of blocks){
      if(!unseen.delete(start))continue;
      const part=[start];
      for(let i=0;i<part.length;i++){
        for(const b of unseen)if(neighbours(part[i],b,lanes,distance)){unseen.delete(b);part.push(b);}
      }
      parts.push(part);
    }
    const count=part=>part.reduce((sum,b)=>sum+b.seatGroups.length,0);
    return parts.sort((a,b)=>count(b)-count(a));
  }
  function roomWing(plan){
    const rooms=plan.zones.filter(z=>z.kind==='room');
    if(!rooms.length)return null;
    // Fixed rooms already have their own enclosing walls and verified
    // approaches. Their bounding rectangle may include unrelated open space.
    const built=rooms.filter(r=>!r.existing);
    if(!built.length)return {hull:null,rooms};
    const hull=built.reduce(union);
    const internal=plan.zones.filter(z=>z.kind==='passage' && ['单间走道','独立房间走道','房间门前通道'].includes(z.label));
    // If several room rows use a wing, everything between them must belong
    // to those rooms or their door corridors. No open workstation may enter.
    if(!covers([...rooms,...internal,...plan.zones.filter(z=>z.kind==='roomReserve'||z.kind==='doorLanding'&&z.roomId)],hull))return null;
    return {hull,rooms};
  }
  // Use the actual door segment, including on a recessed entrance wall.
  // A crosswise survey trunk has no bearing on which way faces into the store.
  function entranceFrame(plan){
    const e=plan.entrance;
    if(!e || !plan.footprint?.length)return null;
    const side=e.side||'south',x2=e.x2??e.x+e.w,y2=e.y2??e.y;
    const depthAt=(x,y)=>side==='north'?e.y-y:side==='east'?e.x-x:side==='west'?x-e.x:y-e.y;
    return {x:Math.min(e.x,x2),x2:Math.max(e.x,x2),y:Math.min(e.y,y2),y2:Math.max(e.y,y2),
      depthAt,depth:Math.max(...plan.footprint.map(p=>depthAt(p.x,p.y)))};
  }
  function quietZone(rects,frame,aisleWidth){
    if(!rects.length||!frame)return null;
    let doorDistance=Infinity,inwardDepth=Infinity;
    for(const r of rects){
      doorDistance=Math.min(doorDistance,Math.hypot(Math.max(0,r.x-frame.x2,frame.x-right(r)),Math.max(0,r.y-frame.y2,frame.y-top(r))));
      inwardDepth=Math.min(inwardDepth,frame.depthAt(r.x,r.y),frame.depthAt(right(r),top(r)));
    }
    // Treat the inner half as equally quiet. Within the entrance half, a
    // cabinet along the jamb is more intrusive than one laterally offset.
    const preferredDepth=Math.max(aisleWidth,frame.depth*.5);
    const depthShortfall=Math.max(0,1-inwardDepth/preferredDepth);
    const entranceConflict=inwardDepth<aisleWidth && doorDistance<2*aisleWidth;
    const penalty=6*Math.min(1.5,depthShortfall)+(entranceConflict?4:0);
    return {doorDistance:+doorDistance.toFixed(3),inwardDepth:+inwardDepth.toFixed(3),entranceConflict,penalty};
  }
  function quietPlacement(plan,p){
    const frame=entranceFrame(plan);
    const placement={rooms:quietZone(plan.zones.filter(z=>z.kind==='room'),frame,p.aisleW),
      vip:quietZone((plan.seatBlocks||[]).filter(z=>z.type==='V'),frame,p.aisleW)};
    const present=[placement.rooms,placement.vip].filter(Boolean);
    placement.penalty=present.reduce((sum,q)=>sum+q.penalty,0);
    placement.entranceConflicts=present.filter(q=>q.entranceConflict).length;
    return placement;
  }
  function roomPlacementCost(plan,aisleWidth){
    const frame=entranceFrame(plan);
    return rect=>quietZone([rect],frame,aisleWidth)?.penalty||0;
  }
  // Compare which end of which eligible bank can become the VIP district
  // without splitting the remaining immersion banks. Use the actual seat
  // envelopes here because banks can be only partially converted.
  function chooseBooths(plan,p,options){
    const {cell,depth}=chairMotion().openDimensions(p);
    const lanes=plan.zones.filter(z=>['passage','aisle'].includes(z.kind));
    const distance=Math.max(p.aisleW,p.rowPassage);
    const singles=plan.boxes.filter(d=>d.kind==='desk' && d.seatType==='B').map(d=>{
      const vertical=d.facing==='south'||d.facing==='north';
      const x=d.x+(vertical?(d.w-cell)/2:d.facing==='east'?d.w-depth:0);
      const y=d.y+(vertical?(d.facing==='north'?d.d-depth:0):(d.d-cell)/2);
      return {x,y,w:vertical?cell:depth,d:vertical?depth:cell,seatGroups:[d.group]};
    });
    const frame=entranceFrame(plan),byId=new Map(singles.map(s=>[s.seatGroups[0],s]));
    const boothPenalty=ids=>quietZone(ids.map(id=>byId.get(id)),frame,p.aisleW)?.penalty||0;
    if(singles.length>220){
      const cost=ids=>2*(p.vipSeats-ids.length)+boothPenalty(ids);
      return options.reduce((best,ids)=>cost(ids)<cost(best)?ids:best);
    }
    // Adjacency of these bays is independent of the proposed seat type.
    const links=singles.map(()=>[]);
    for(let i=0;i<singles.length;i++)for(let j=0;j<i;j++)if(neighbours(singles[i],singles[j],lanes,distance)){
      links[i].push(j);links[j].push(i);
    }
    function score(ids){
      const vip=new Set(ids),visited=new Set(),size=[];
      for(let i=0;i<singles.length;i++){
        if(visited.has(i)||vip.has(singles[i].seatGroups[0]))continue;
        const part=[i];visited.add(i);
        for(let j=0;j<part.length;j++)for(const other of links[part[j]]){
          if(visited.has(other)||vip.has(singles[other].seatGroups[0]))continue;
          part.push(other);visited.add(other);
        }
        size.push(part.length);
      }
      const orphanSeats=size.reduce((sum,n)=>sum+n,0)-Math.max(0,...size);
      return 2*(p.vipSeats-ids.length)+fragmentCost*Math.max(0,size.length-1)+.15*orphanSeats+boothPenalty(ids);
    }
    let best=options[0],cost=score(best);
    for(const ids of options.slice(1)){
      const next=score(ids);
      if(next<cost){best=ids;cost=next;}
    }
    return best;
  }
  // A district can span an aisle. An individual desk row must be a continuous
  // run of side-by-side, equally oriented finished workstations.
  function continuousRows(plan,p,cell,depth){
    const joint=.020,joinTolerance=.002;
    const {lateral,occupied}=chairMotion().openDimensions(p);
    const finishedWidth=p.seatSpecs?cell:chairMotion().cabinetDimensions('B',p.deskW,Math.max(p.chairW,p.wheelDiameter||0)+2*lateral,occupied).outer;
    const blocks=new Map();
    for(const b of plan.seatBlocks)for(const id of b.seatGroups)blocks.set(id,b);
    const lines=new Map(),obstacles=[
      ...plan.boxes.filter(b=>['partition','obstacle','equipment','table','sofa','shelf'].includes(b.kind)),
      ...plan.zones.filter(z=>['aisle','passage','lounge','room'].includes(z.kind)),
      ...(plan.obstacles||[])
    ];
    // Include a notch even if its return is narrower than a cabinet joint.
    const boundary=plan.footprint.map((a,i)=>{
      const b=plan.footprint[(i+1)%plan.footprint.length];
      return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),d:Math.abs(a.y-b.y)};
    });
    function shellCrosses(r){
      return boundary.some(b=>b.w===0
        ? b.x>r.x+eps && b.x<right(r)-eps && Math.min(top(b),top(r))>Math.max(b.y,r.y)+eps
        : b.y>r.y+eps && b.y<top(r)-eps && Math.min(right(b),right(r))>Math.max(b.x,r.x)+eps);
    }
    for(const desk of plan.boxes){
      if(desk.kind!=='desk'||desk.roomId)continue;
      const block=blocks.get(desk.group);
      if(block?.type==='R')continue;
      const spec=plan.directSeatFits?chairMotion().stationSpec(p,desk.seatType):null;
      const seatCell=spec?.cell??cell,seatDepth=spec?.depth??depth;
      const vertical=desk.facing==='north'||desk.facing==='south';
      const baseline=vertical?desk.y:desk.x,mid=vertical?desk.x+desk.w/2:desk.y+desk.d/2;
      const key=desk.facing+'/'+Math.round(baseline*10000);
      const body=vertical?{x:mid-seatCell/2,y:desk.facing==='north'?top(desk)-seatDepth:desk.y,w:seatCell,d:seatDepth}:
        {x:desk.facing==='east'?right(desk)-seatDepth:desk.x,y:mid-seatCell/2,w:seatDepth,d:seatCell};
      if(!lines.has(key))lines.set(key,[]);
      lines.get(key).push({desk,type:block?.type||desk.seatType||'B',body,mid,vertical,pitch:spec?.cell??finishedWidth});
    }
    const rows=[];
    for(const line of lines.values()){
      line.sort((a,b)=>a.mid-b.mid);
      let run;
      for(const item of line){
        const prev=run?.at(-1);
        let adjacent=false;
        const pitch=prev?item.mid-prev.mid:0;
        const expected=prev?(prev.pitch+item.pitch)/2:0;
        if(prev && pitch>=expected-joinTolerance && pitch<=expected+(plan.directSeatFits?0:joint)+joinTolerance){
          const a=prev.desk,b=item.desk;
          const seam=item.vertical?{x:right(a),y:item.body.y,w:b.x-right(a),d:item.body.d}:
            {x:item.body.x,y:top(a),w:item.body.w,d:b.y-top(a)};
          adjacent=!obstacles.some(r=>overlap(r,seam))&&!shellCrosses(seam);
        }
        if(!adjacent){run=[];rows.push(run);}
        run.push(item);
      }
    }
    return rows;
  }
  function segments(row){
    const result=[];
    for(const seat of row){
      const last=result.at(-1);
      if(last && last[0].type===seat.type)last.push(seat);
      else result.push([seat]);
    }
    return result;
  }
  function windowFrontage(plan){
    const ref=typeof module!=='undefined' && module.exports?require('./reference-layout.js'):root.PlannerReferenceLayout;
    return ref.wallIntervals(plan).filter(w=>w.isWindow);
  }
  // The back edge of the workstation must line up with the glazing. Legacy
  // parallel rows leave a 60 mm finishing allowance at the perimeter.
  function glazedBay(seat,windows){
    const b=seat.body,face=seat.desk.facing;
    const edge=face==='north'?top(b):face==='south'?b.y:face==='east'?right(b):b.x;
    const lo=seat.vertical?b.x:b.y,hi=seat.vertical?right(b):top(b);
    return windows.find(w=>w.facing===face && Math.abs(edge-w.fixed)<=.06+eps &&
      lo>=w.lo-eps && hi<=w.hi+eps);
  }
  function doorApproaches(plan,p){
    return [...(plan.roomDoors||[]),...(plan.loungeDoors||[])].map(d=>{
      // Include the door's landing plus one clear aisle directly outside.
      const reach=Math.max(p.aisleW,p.rowPassage)+(d.swing==='outward'?d.clearWidth||0:0);
      if(d.side==='east')return {x:right(d),y:d.y,w:reach,d:d.d};
      if(d.side==='west')return {x:d.x-reach,y:d.y,w:reach,d:d.d};
      if(d.side==='north')return {x:d.x,y:top(d),w:d.w,d:reach};
      return {x:d.x,y:d.y-reach,w:d.w,d:reach};
    });
  }
  // Two runs form one bank if they have real shared frontage. A narrow view
  // through an intersection or a corner contact is not an adjacent desk row.
  function adjoiningRows(a,b,lanes,main,cell,distance){
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y);
    const w=Math.min(right(a),right(b))-x,d=Math.min(top(a),top(b))-y;
    if(w<0 && d<0)return false;
    const alongX=w>d, shared=alongX?w:d,gap=alongX?-d:-w;
    const parallel=a.vertical===b.vertical,short=Math.min(a.run.length,b.run.length)<=3;
    const offsetEnds=parallel && alongX!==a.vertical && !short && a.run[0].desk.facing===b.run[0].desk.facing;
    const minimumFrontage=offsetEnds ? .4*cell : cell;
    if(shared<minimumFrontage-.022 || gap>distance+cell+eps)return false;
    if(gap<=eps)return true;
    if(!parallel && short)return false;
    const sideBySide=alongX===a.vertical;
    const alignedEnds=parallel && !sideBySide && a.run[0].desk.facing===b.run[0].desk.facing &&
      (offsetEnds || Math.abs(a.vertical?a.y-b.y:a.x-b.x)<=.022);
    if(parallel && !alignedEnds && (!sideBySide || shared<2*cell-.022))return false;
    const strip=alongX?{x,y:y+d,w,d:gap}:{x:x+w,y,w:gap,d};
    if(main.some(m=>overlap(m,strip))){
      if(!parallel)return false;
      // A small regular room may have two matching rows across its only
      // aisle. A short add-on across the main aisle from a long bank is remote.
      if(short && (a.run.length!==b.run.length ||
        Math.abs(alongX?a.x-b.x:a.y-b.y)>.022))return false;
    }
    return covers(lanes,strip);
  }
  function primaryBank(runs,plan,p,cell){
    if(runs.length<2)return runs;
    // Generic parallel-row study surfaces include the unoccupied finishing
    // allowance at each row end and between its desks and the chair aisle.
    const lanes=plan.zones.filter(z=>z.kind==='aisle'||z.kind==='passage'||p.layoutMode==='rows'&&z.kind==='study');
    const main=lanes.filter(z=>z.kind==='aisle');
    const bands=runs.map(run=>({...run.map(s=>s.body).reduce(union),run,vertical:run[0].vertical}));
    const unseen=new Set(bands);
    let winner=[],largest=0;
    for(const start of bands){
      if(!unseen.delete(start))continue;
      const connected=[start];
      for(const band of connected)for(const other of unseen){
        if(adjoiningRows(band,other,lanes,main,cell,Math.max(p.aisleW,p.rowPassage))){
          unseen.delete(other);connected.push(other);
        }
      }
      const count=connected.reduce((sum,b)=>sum+b.run.length,0);
      if(count>largest){largest=count;winner=connected.map(b=>b.run);}
    }
    return winner;
  }
  function districtBanks(type,runs,plan,p,cell){
    const primary=primaryBank(runs,plan,p,cell);
    if(!primary.length)return [];
    const banks=[primary],count=rows=>rows.reduce((n,r)=>n+r.length,0);
    if(type==='B' && plan.directSeatFits){
      // A complete island is a valid bank even when the main passage runs
      // between it and another island. Short unpaired infill is still removed.
      const kept=new Set(primary);
      const outside=runs.filter(r=>!kept.has(r) && r.length>=3);
      const rows=outside.map(run=>({run,body:run.map(s=>s.body).reduce(union)}));
      const facingPairs={north:'south',south:'north',east:'west',west:'east'};
      for(const a of rows){
        if(kept.has(a.run))continue;
        const lead=a.run[0],face=lead.desk.facing;
        const paired=rows.find(b=>{
          if(kept.has(b.run) || b.run[0].desk.facing!==facingPairs[face])return false;
          const positive=face==='north'||face==='east',vertical=lead.vertical;
          const seam=vertical?(positive?top(a.body)-b.body.y:top(b.body)-a.body.y):
            (positive?right(a.body)-b.body.x:right(b.body)-a.body.x);
          const frontage=vertical?Math.min(right(a.body),right(b.body))-Math.max(a.body.x,b.body.x):
            Math.min(top(a.body),top(b.body))-Math.max(a.body.y,b.body.y);
          return Math.abs(seam)<.002 && frontage>=3*cell-.002;
        });
        if(paired){banks.push([a.run,paired.run]);kept.add(a.run);kept.add(paired.run);}
      }
      return banks;
    }
    const target=p.openSeatTargets?.A??(p.seatSpecs||plan.directSeatFits?Infinity:null);
    if(type!=='A' || !(count(primary)<target))return banks;
    // Separate glazed facades can each support a real window row even when
    // the main study area lies between them. Keep one bank per additional
    // window wall; do not use detached pockets on the same wall to fill a quota.
    const used=new Set(primary.map(r=>r[0].glazing.edge)),walls=new Map();
    for(const r of runs){
      const edge=r[0].glazing.edge;
      if(used.has(edge))continue;
      if(!walls.has(edge))walls.set(edge,[]);
      walls.get(edge).push(r);
    }
    const extra=[...walls.values()].map(rows=>primaryBank(rows,plan,p,cell)).sort((a,b)=>count(b)-count(a));
    let placed=count(primary);
    for(const bank of extra){
      if(placed>=target)break;
      banks.push(bank);placed+=count(bank);
    }
    return banks;
  }
  function entrancePocket(run,approaches,enclosed,depth){
    if(run.length>3)return false;
    if(approaches.some(a=>run.some(s=>overlap(s.body,a))))return true;
    if(run[0].type!=='B')return false;
    // A detached short bank can end at the side wall of a private room
    // even when that room's door is on a return.
    return run.some(s=>{
      const d=s.desk, face=d.facing, positive=face==='north'||face==='east';
      const at=s.vertical?(positive?top(d):d.y):(positive?right(d):d.x);
      return enclosed.some(r=>{
        const edge=s.vertical?(positive?r.y:top(r)):(positive?r.x:right(r));
        const gap=(edge-at)*(positive?1:-1);
        const span=s.vertical?Math.min(right(d),right(r))-Math.max(d.x,r.x):Math.min(top(d),top(r))-Math.max(d.y,r.y);
        return gap>=-eps && gap<depth-eps && span>=(s.vertical?d.w:d.d)/2;
      });
    });
  }
  function keepOpenRows(plan,p,cell,depth,refit){
    const rows=continuousRows(plan,p,cell,depth);
    const byId=new Map(),removed=new Set(),windows=windowFrontage(plan);
    const approaches=doorApproaches(plan,p);
    const enclosed=plan.zones.filter(z=>z.kind==='room'||z.kind==='lounge');
    plan.openRows=[];
    const runs=[],districtParts={};
    for(const row of rows){
      for(const [i,s] of row.entries()){
        if(p.layoutMode==='capacity' && s.type==='V' && row[i-1]?.type!=='V' && row[i+1]?.type!=='V')s.type='B';
        if(s.type==='V')continue;
        s.glazing=glazedBay(s,windows);
        // Rows explicitly dedicated to immersion can still use the room's
        // perimeter. Otherwise reserve the complete continuous window run.
        s.type=s.glazing && p.stationStyle!=='B' && p.openSeatTargets?.A!==0 &&
          (!plan.directSeatFits || s.type==='A')?'A':'B';
      }
      const hasWindow=row.some((s,i)=>s.type==='A' && row[i+1]?.type==='A');
      for(const part of segments(row)){
        const type=part[0].type;
        if(part.length===1 || type==='B' && hasWindow || p.openSeatTargets?.[type]===0){
          for(const seat of part)removed.add(seat.desk.group);
        }else runs.push(part);
      }
    }
    function keepBanks(){
      const finished=runs.map(r=>r.filter(s=>!removed.has(s.desk.group))).filter(r=>r.length);
      for(const type of ['A','B']){
        const same=finished.filter(run=>run[0].type===type);
        const eligible=same.filter(run=>!entrancePocket(run,approaches,enclosed,depth));
        const banks=districtBanks(type,eligible,plan,p,cell);
        districtParts[type]=banks.map(rows=>rows.map(run=>rect(run.map(s=>s.body).reduce(union))));
        const keep=new Set(banks.flat());
        for(const run of same)if(!keep.has(run))for(const seat of run)removed.add(seat.desk.group);
      }
    }
    keepBanks();
    let trimmed=false;
    let headroom=Math.max(0,plan.seats-removed.size-p.seatTarget);
    for(const type of ['A','B']){
      const target=p.openSeatTargets?.[type];
      if(target==null || !headroom)continue;
      const same=runs.filter(part=>part[0].type===type && !removed.has(part[0].desk.group));
      const actual=same.reduce((sum,part)=>sum+part.length,0);
      let excess=Math.min(headroom,actual-target);
      if(excess<=0)continue;
      // Trim ends only while all remaining rows still form one bank. Deleting
      // a short connecting row can otherwise strand an entire wing.
      same.sort((a,b)=>a.length-b.length);
      for(const part of same){
        const limit=excess>=part.length?part.length:Math.min(excess,part.length-2);
        for(let take=limit;take>0;take--){
          if(part.length-take===1)continue;
          let accepted=false;
          for(const fromStart of [false,true]){
            const kept=fromStart?part.slice(take):part.slice(0,part.length-take);
            if(kept.length && entrancePocket(kept,approaches,enclosed,depth))continue;
            const rest=same.filter(run=>run!==part).map(run=>run.filter(s=>!removed.has(s.desk.group))).filter(run=>run.length);
            if(kept.length)rest.push(kept);
            if(districtBanks(type,rest,plan,p,cell).flat().length!==rest.length)continue;
            for(const s of fromStart?part.slice(0,take):part.slice(part.length-take))removed.add(s.desk.group);
            excess-=take;headroom-=take;trimmed=true;accepted=true;
            break;
          }
          if(accepted)break;
        }
        if(!excess)break;
      }
    }
    if(refit){
      const motion=chairMotion(),output={boxes:[]},originals=new Set(rows.flatMap(row=>row.map(s=>s.desk.group)));
      for(const part of runs){
        const seats=part.filter(s=>!removed.has(s.desk.group));
        if(!seats.length)continue;
        const {type,desk,vertical}=seats[0],spec=motion.stationSpec(p,type);
        const available=seats.at(-1).mid-seats[0].mid+cell;
        const count=Math.min(seats.length,Math.floor((available+eps)/spec.cell));
        const usable=count>=2?count:0;
        const start=seats[0].mid-cell/2+(available-usable*spec.cell)/2;
        const forward=desk.facing==='north'||desk.facing==='east'?1:-1;
        const back=vertical?(forward>0?top(desk):desk.y):(forward>0?right(desk):desk.x);
        const front=back-forward*spec.deskD;
        for(const [i,seat] of seats.entries()){
          if(i>=usable){removed.add(seat.desk.group);continue;}
          const mid=start+(i+.5)*spec.cell;
          const begin=output.boxes.length;
          refit(seat.desk.group,type,desk.facing,vertical?mid:front,vertical?front:mid,spec,output);
          seat.desk=output.boxes.slice(begin).find(b=>b.kind==='desk');
          if(vertical)Object.assign(seat.body,{x:mid-spec.cell/2,w:spec.cell});
          else Object.assign(seat.body,{y:mid-spec.cell/2,d:spec.cell});
        }
      }
      plan.boxes=plan.boxes.filter(b=>!originals.has(b.group)).concat(output.boxes);
    }
    if(trimmed || refit)keepBanks();
    for(const part of runs){
      const kept=part.filter(s=>!removed.has(s.desk.group));
      if(!kept.length)continue;
      plan.openRows.push({type:kept[0].type,facing:kept[0].desk.facing,seatGroups:kept.map(s=>s.desk.group)});
      for(const seat of kept)byId.set(seat.desk.group,seat);
    }
    const changed=plan.seatBlocks.filter(b=>b.type!=='R'&&(refit || b.seatGroups.some(id=>byId.get(id)?.type!==b.type)));
    if(!changed.length&&!removed.size)return districtParts;
    const changedSet=new Set(changed), kept=[];
    for(const b of plan.seatBlocks){
      if(!changedSet.has(b)){kept.push(b);continue;}
      const seats=b.seatGroups.map(id=>byId.get(id)).filter(Boolean);
      if(!refit && seats.length===b.seatGroups.length&&seats.every(s=>s.type===seats[0].type)){
        kept.push({...b,type:seats[0].type,wallEdge:seats[0].glazing?.edge});continue;
      }
      for(const row of plan.openRows){
        const group=row.seatGroups.filter(id=>b.seatGroups.includes(id));
        if(!group.length)continue;
        const area=group.map(id=>byId.get(id).body).reduce(union);
        kept.push({...area,type:row.type,rows:1,columns:group.length,seatGroups:group,
          ...(row.type==='A'?{wallEdge:byId.get(group[0]).glazing.edge}:{})});
      }
    }
    const untouched=kept.filter(b=>plan.seatBlocks.includes(b));
    const newBlocks=kept.filter(b=>!plan.seatBlocks.includes(b));
    // Trim affected reserved study surfaces as well as desks, so a removed
    // single-seat pocket cannot survive as a selectable cell or a study zone.
    plan.zones=plan.zones.flatMap(z=>{
      if(z.kind!=='study'||!changed.some(b=>overlap(z,b)))return [z];
      return untouched.filter(b=>overlap(b,z)).map(b=>{
        const x=Math.max(b.x,z.x),y=Math.max(b.y,z.y);
        return {...z,x,y,w:Math.min(right(b),right(z))-x,d:Math.min(top(b),top(z))-y};
      });
    }).concat(newBlocks.map(b=>({...rect(b),kind:'study',label:names[b.type]})));
    plan.seatBlocks=kept;
    plan.boxes=plan.boxes.filter(b=>!removed.has(b.group));
    for(const b of plan.boxes)if(b.seatType && byId.has(b.group))b.seatType=byId.get(b.group).type;
    plan.seats-=removed.size;plan.openSeats-=removed.size;
    if(removed.size)plan.warnings.push('有 '+removed.size+' 个位置因席型数量、临窗要求或分区连续性而留空。');
    if(!plan.seats){
      plan.ok=false;
      plan.errors.push(p.openSeatTargets?'无法同时满足所选席型和连续排座要求。':'剩余位置无法摆下两张连续同向的同类工位。');
    }
    return districtParts;
  }
  function markBoundaries(plan,p){
    const desks=plan.boxes.filter(b=>b.kind==='desk' && b.seatType && b.seatType!=='R');
    const directions={north:[0,1],south:[0,-1],east:[1,0],west:[-1,0]};
    const rows=new Map();
    const depth=Number(p.deskD)+Number(p.occupiedDepth??(Number(p.chairD)+.1));
    for(const desk of desks){
      const [fx,fy]=directions[desk.facing],vertical=Boolean(fy);
      const back=vertical?desk.y+(fy>0?desk.d:0):desk.x+(fx>0?desk.w:0);
      const mid=vertical?desk.x+desk.w/2:desk.y+desk.d/2;
      const key=desk.facing+'/'+Math.round(back*10000);
      if(!rows.has(key))rows.set(key,[]);
      rows.get(key).push({desk,mid,back,vertical,sign:fx+fy});
    }
    const {cell,lateral}=chairMotion().openDimensions(p);
    const furnitureWidth=Math.max(p.deskW,p.chairW+2*lateral)+2*Math.min(.023,p.deskW*.042);
    const thick=.020;
    const cabinets=desks.map(d=>{
      const vertical=d.facing==='south'||d.facing==='north';
      return {x:vertical?d.x+(d.w-furnitureWidth)/2:d.facing==='east'?d.x+d.w-depth:d.x,
        y:vertical?(d.facing==='north'?d.y+d.d-depth:d.y):d.y+(d.d-furnitureWidth)/2,
        w:vertical?furnitureWidth:depth,d:vertical?depth:furnitureWidth};
    });
    const dividers=[];
    for(const row of rows.values()){
      row.sort((a,b)=>a.mid-b.mid);
      for(let i=1;i<row.length;i++){
        const {desk,mid,back,sign,vertical}=row[i],other=row[i-1];
        if(desk.seatType===other.desk.seatType || Math.abs(mid-other.mid-cell)>.005)continue;
        const seam=(mid+other.mid)/2;
        const start=Math.min(back,back-sign*depth);
        const r=vertical?{x:seam-thick/2,y:start,w:thick,d:depth}:{x:start,y:seam-thick/2,w:depth,d:thick};
        // The end panel fits in the construction allowance between desktop
        // edges. End it at occupied-chair depth to keep the entire aisle open.
        if(cabinets.some(c=>overlap(r,c)))continue;
        const group='zone-divider-'+(dividers.length+1);
        dividers.push({...r,kind:'partition',partitionFor:'seat-district',name:'席区端隔板',group,z:0,h:Math.min(p.height,1.8),
          types:[other.desk.seatType,desk.seatType],seatGroups:[other.desk.group,desk.group]});
      }
    }
    plan.boxes.push(...dividers);
    return dividers.length;
  }
  function build(plan,p,refit){
    const rooms=plan.zones.filter(z=>z.kind==='room');
    const privateRooms=new Map(rooms.flatMap(r=>r.seatGroups.map(id=>[id,r])));
    const privateIds=new Set((plan.seatBlocks || []).filter(b=>b.type==='R').flatMap(b=>b.seatGroups));
    for(const desk of plan.boxes){
      if(desk.kind!=='desk'||!(desk.roomId||desk.seatType==='R'||privateIds.has(desk.group)))continue;
      const room=privateRooms.get(desk.group);
      if(!room || desk.roomId!==room.roomId || desk.x<room.x-eps || desk.y<room.y-eps ||
          right(desk)>right(room)+eps || top(desk)>top(room)+eps){
        plan.ok=false;plan.errors.push('包间工位超出其所属房间。');return;
      }
    }
    const wing=roomWing(plan);
    if(rooms.length && !wing){
      plan.ok=false;plan.errors.push('包间未能组成连续独立区，请调整包间数量或尺寸。');return;
    }
    const lanes=plan.zones.filter(z=>['passage','aisle'].includes(z.kind));
    const distance=Math.max(p.aisleW,p.rowPassage);
    let blocks=plan.seatBlocks || [];
    const districts=[];
    if(wing){
      const privateSpace=wing.hull?[wing.hull,...rooms]:rooms;
      if(blocks.some(b=>b.type!=='R' && privateSpace.some(r=>overlap(b,r)))){
        plan.ok=false;plan.errors.push('开放工位进入了独立包间区。');return;
      }
      const rects=rooms.map(rect);
      districts.push({type:'R',label:names.R,seatGroups:rooms.flatMap(r=>r.seatGroups),rects,components:1,parts:[rects]});
    }
    const {cell,depth}=chairMotion().openDimensions(p);
    const openParts=keepOpenRows(plan,p,cell,depth,refit);
    if(!plan.ok)return;
    blocks=plan.seatBlocks;
    for(const type of ['A','B','V']){
      const same=blocks.filter(b=>b.type===type);
      if(!same.length)continue;
      // The finished rows carry their actual grouping through to the export.
      const parts=type==='V'?components(same,lanes,distance).map(part=>part.map(rect)):openParts[type];
      districts.push({type,label:names[type],seatGroups:same.flatMap(b=>b.seatGroups),rects:parts.flat(),components:parts.length,parts});
    }
    plan.districts=districts;
    const fragmented=districts.filter(d=>d.components>1);
    if(fragmented.length)plan.warnings.push(fragmented.map(d=>d.label+'分 '+d.components+' 组').join('、')+'，各组已按实际席位位置标注。');
    // Weigh separate operating areas and physical end panels against capacity.
    let cost=markBoundaries(plan,p)*.75;
    for(const d of fragmented)if(d.type!=='A')cost+=fragmentCost*(d.components-1);
    const vip=districts.find(d=>d.type==='V')?.seatGroups.length || 0;
    if(p.vipSeats>0)cost+=Math.min(p.vipSeats,Math.max(0,p.vipSeats-vip))*1.5;
    if(plan.windows.length && !districts.some(d=>d.type==='A'))cost+=3;
    if(p.openSeatTargets){
      plan.seatMixSummary={};
      for(const type of ['A','B','V']){
        const target=p.openSeatTargets[type]??null;
        const actual=districts.find(d=>d.type===type)?.seatGroups.length||0;
        plan.seatMixSummary[type]={target,actual};
        if(target!=null && actual!==target){
          if(type!=='V')cost+=Math.abs(actual-target)*1.5;
          plan.warnings.push(names[type]+'预估 '+target+' 席，本次排入 '+actual+' 席。');
        }
      }
    }
    plan.districtScore=plan.seats-cost;
  }
  const api={build,roomWing,chooseBooths,neighbours,quietPlacement,roomPlacementCost};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.PlannerSeatDistricts=api;
})(globalThis);
