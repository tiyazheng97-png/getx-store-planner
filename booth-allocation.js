// Fit curtained booths into the reserved occupied bays of a capacity layout.
// Every booth opens directly to an existing chair-back passage.
(function(root) {
  'use strict';
  const motion=typeof module!=='undefined' && module.exports?require('./chair-motion.js'):root.PlannerChairMotion;
  const eps=.001;
  const direction={north:[0,1],south:[0,-1],east:[1,0],west:[-1,0]};
  const overlaps=(a,b)=>a.x<b.x+b.w-eps && b.x<a.x+a.w-eps && a.y<b.y+b.d-eps && b.y<a.y+a.d-eps;
  const contains=(a,b)=>a.x<=b.x+eps && a.y<=b.y+eps && a.x+a.w>=b.x+b.w-eps && a.y+a.d>=b.y+b.d-eps;
  const equalRect=(a,b)=>['x','y','w','d'].every(key=>Math.abs(a[key]-b[key])<eps);
  function bounds(a,b) {
    const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
    return {x,y,w:Math.max(a.x+a.w,b.x+b.w)-x,d:Math.max(a.y+a.d,b.y+b.d)-y};
  }
  function bay(desk,p) {
    const [fx,fy]=direction[desk.facing];
    const vertical=fy!==0,{cell:width,depth}=motion.openDimensions(p);
    const backX=desk.x+(desk.w+fx*p.deskD)/2,backY=desk.y+(desk.d+fy*p.deskD)/2;
    const cross=vertical?backX:backY;
    const box=(width,near,length)=>{
      const a=(vertical?backY:backX)-(fx+fy)*near,b=a-(fx+fy)*length;
      return vertical?{x:cross-width/2,y:Math.min(a,b),w:width,d:length}:
        {x:Math.min(a,b),y:cross-width/2,w:length,d:width};
    };
    return {body:box(width,0,depth),approach:box(Math.min(.75,width-.10),depth,p.rowPassage),
      back:box(width-.08,-.10,.12),cross,width};
  }
  function wallBand(plan,edge,start,end,pad) {
    const a=plan.footprint[edge],b=plan.footprint[(edge+1)%plan.footprint.length];
    const dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
    return {x:Math.min(a.x+dx*start,a.x+dx*end)-pad,y:Math.min(a.y+dy*start,a.y+dy*end)-pad,
      w:Math.abs(dx)*(end-start)+2*pad,d:Math.abs(dy)*(end-start)+2*pad};
  }
  function allocateRun(plan,p,wanted,choose,connected,wholeBank=false) {
    const desks=new Map(plan.boxes.filter(b=>b.kind==='desk').map(b=>[b.group,b]));
    const glazing=plan.windows.map(w=>wallBand(plan,w.edge,w.offset,w.offset+w.w,.15));
    const walls=plan.footprint.map((a,i)=>{
      const b=plan.footprint[(i+1)%plan.footprint.length];
      return wallBand(plan,i,0,Math.hypot(a.x-b.x,a.y-b.y),.025);
    });
    const lanes=plan.zones.filter(z=>z.kind==='aisle' || z.kind==='passage');
    const lines=new Map(),groups=new Map();
    for(const block of plan.seatBlocks || []) {
      if(block.type!=='B')continue;
      const rows=new Map();
      for(const group of block.seatGroups) {
        const desk=desks.get(group),seat=bay(desk,p),rowKey=desk.facing;
        const eligible=seat.width>=.75 && contains(block,seat.body) &&
          lanes.some(lane=>contains(lane,seat.approach)) && !glazing.some(w=>overlaps(w,seat.body));
        if(!rows.has(rowKey))rows.set(rowKey,[]);
        const item={...seat,group,eligible,wall:walls.some(w=>overlaps(w,seat.back))};
        rows.get(rowKey).push(item);
        // A source block can end in the middle of a physical row. Keep
        // ineligible neighbours too: they will remain immersion desks.
        const baseline=desk.facing==='north'||desk.facing==='south'?desk.y:desk.x;
        const key=desk.facing+'/'+Math.round(baseline*1000);
        if(!lines.has(key))lines.set(key,[]);
        lines.get(key).push(item);
      }
      for(const seats of rows.values())seats.sort((a,b)=>a.cross-b.cross);
      groups.set(block,rows);
    }
    const offers=[];
    const vipPitch=p.seatSpecs?motion.stationSpec(p,'V').cell:motion.openDimensions(p).cell;
    const basePitch=motion.openDimensions(p).cell;
    // A wider curtained booth may need more seed bays than the final number of seats.
    const seedLimit=Math.ceil((wanted*vipPitch-eps)/basePitch);
    const fitted=n=>Math.min(n,Math.floor((n*basePitch+eps)/vipPitch));
    for(const seats of lines.values()){
      seats.sort((a,b)=>a.cross-b.cross);
      for(let start=0;start<seats.length;){
        let end=start+1;
        while(end<seats.length && Math.abs(seats[end].cross-seats[end-1].cross-(seats[end].width+seats[end-1].width)/2)<=eps)end++;
        for(let i=start;i<end;){
          if(!seats[i].eligible){i++;continue;}
          let j=i+1;while(j<end && seats[j].eligible)j++;
          // Keep a pair at both ends wherever B desks remain. Try shorter
          // booth runs if fulfilling the exact quota would strand one desk.
          for(let count=Math.min(seedLimit,j-i);count>=2;count--){
            if(fitted(count)<2 || fitted(count)>wanted)continue;
            const fits=[];
            for(let at=i;at+count<=j;at++){
              if(at-start!==1 && end-at-count!==1)fits.push(at);
            }
            if(!fits.length)continue;
            for(const at of new Set([fits[0],fits.at(-1)])){
              offers.push({ids:seats.slice(at,at+count).map(v=>v.group),wall:seats[at].wall,full:count===end-start,length:end-start});
            }
            break;
          }
          i=j;
        }
        start=end;
      }
    }
    offers.sort((a,b)=>b.ids.length-a.ids.length || Number(b.full)-Number(a.full) || Number(b.wall)-Number(a.wall) || a.length-b.length);
    const options=offers.filter(v=>!wholeBank || v.full && fitted(v.ids.length)>=4)
      .map(v=>v.ids).filter(ids=>!connected || ids.some(id=>connected(bay(desks.get(id),p).body)));
    if(!options.length)return 0;
    const selected=new Set(choose && options.length>1?choose(options):options[0] || []);
    for(const box of plan.boxes)if(selected.has(box.group))box.seatType='V';
    const updated=[];
    for(const block of plan.seatBlocks || []) {
      if(!block.seatGroups.some(id=>selected.has(id))){updated.push(block);continue;}
      const rowBlocks=[];
      for(const seats of groups.get(block).values()) {
        let strip;
        for(const seat of seats) {
          const type=selected.has(seat.group)?'V':'B';
          if(!strip || type!==strip.type) {
            strip={...seat.body,type,columns:0,rows:1,seatGroups:[]};
            rowBlocks.push(strip);
          }else Object.assign(strip,bounds(strip,seat.body));
          strip.columns++;strip.seatGroups.push(seat.group);
        }
      }
      updated.push(...rowBlocks);
      const zone=plan.zones.find(z=>z.kind==='study' && equalRect(z,block));
      if(zone)plan.zones.splice(plan.zones.indexOf(zone),1,...rowBlocks.map(({x,y,w,d,type})=>
        ({x,y,w,d,kind:'study',label:type==='V'?'VIP 拱帘席':'沉浸桌'})));
    }
    plan.seatBlocks=updated;
    return fitted(selected.size);
  }
  function allocate(plan,p,choose,wholeBanks=false){
    const wanted=p.vipSeats;
    if(!Number.isInteger(wanted) || wanted<1 || p.layoutMode!=='capacity' || !plan.ok)return;
    let placed=allocateRun(plan,p,wanted,choose);
    if(p.openSeatTargets && placed>=2){
      const districts=typeof module!=='undefined'&&module.exports?require('./seat-districts.js'):root.PlannerSeatDistricts;
      const lanes=plan.zones.filter(z=>z.kind==='aisle'||z.kind==='passage');
      while(placed+2<=wanted){
        const neighbours=plan.boxes.filter(b=>b.kind==='desk'&&b.seatType==='V').map(b=>bay(b,p).body);
        let next=allocateRun(plan,p,wanted-placed,choose,body=>neighbours.some(n=>
          districts.neighbours(body,n,lanes,Math.max(p.aisleW,p.rowPassage))));
        // A large explicit booth program may occupy another complete bank
        // (e.g. six curtain booths at the end of a hall). It cannot consume
        // a stray pair, a three-seat pocket or just the end of an unrelated row.
        if(!next && wholeBanks && wanted-placed>=4 && p.openSeatTargets.V===wanted)
          next=allocateRun(plan,p,wanted-placed,choose,null,true);
        if(!next)break;
        placed+=next;
      }
    }
    if(placed<wanted)plan.warnings.push('VIP 拱帘席意向 '+wanted+' 席，本次可布置 '+placed+' 席。拱门需朝向连续的椅后通道、与窗洞错开，并连续成排。');
    return placed;
  }
  if(typeof module!=='undefined' && module.exports)module.exports={allocate};
  else root.PlannerBooths={allocate};
})(globalThis);
