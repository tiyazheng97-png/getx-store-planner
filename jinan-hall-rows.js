// A transverse bank can meet a continuous window row side-on. The west wing
// supplies its actual approach rectangles; each bank ends before those routes.
(function(root){
  'use strict';
  const node=typeof module!=='undefined' && module.exports;
  const motion=node?require('./chair-motion.js'):root.PlannerChairMotion;
  const districts=node?require('./seat-districts.js'):root.PlannerSeatDistricts;
  const eps=.00001;
  const rect=(x,y,w,d)=>({x,y,w,d});
  const right=r=>r.x+r.w,top=r=>r.y+r.d;
  const overlap=(a,b)=>Math.min(right(a),right(b))>Math.max(a.x,b.x)+eps && Math.min(top(a),top(b))>Math.max(a.y,b.y)+eps;
  const labels={A:'观景区',B:'沉浸区',V:'VIP 拱帘区',R:'独立包间区'};
  const route=(r,label,kind='passage')=>({...r,label,kind});

  function dimensions(p,type){
    const station=motion.stationSpec({...p,sharedChairLane:true},type);
    return {...station,pulled:station.depth,
      stowed:Math.max(p.wheelDiameter||0,p.chairD,station.deskD,station.spec.panelDepth||0,station.spec.boothDepth||0)};
  }
  function verticalWindow(plan){
    const east=Math.max(...plan.footprint.map(v=>v.x));
    return plan.windows.map(w=>{
      const a=plan.footprint[w.edge],b=plan.footprint[(w.edge+1)%plan.footprint.length];
      if(a.x!==east || b.x!==east || b.y<=a.y)return null;
      return {edge:w.edge,x:east,y:a.y+w.offset,length:w.w,wallStart:a.y,wallEnd:b.y};
    }).filter(Boolean).sort((a,b)=>b.length-a.length)[0];
  }
  function writeRow(plan,p,row,engine){
    const {type,back,low,count,facing,m,edge}=row;
    const east=facing==='east',north=facing==='north',seatGroups=[];
    const settings={...p,...m.spec,deskW:m.deskW,deskD:m.deskD,deskH:m.deskH,occupiedDepth:m.occupied};
    const body=east?rect(back-m.pulled,low,m.pulled,count*m.cell):
      rect(low,north?back-m.pulled:back,count*m.cell,m.pulled);
    for(let i=0;i<count;i++){
      const mid=low+(i+.5)*m.cell,group='hall-'+(++plan.openSeats);
      engine.writeStation(plan,settings,east?back-m.deskD:mid,east?mid:back+(north?-m.deskD:m.deskD),facing,type,group);
      seatGroups.push(group);
    }
    const block={...body,type,facing,columns:count,rows:1,seatGroups};
    if(edge!=null)block.wallEdge=edge;
    plan.seatBlocks.push(block);plan.openRows.push({type,facing,seatGroups});
    plan.seats+=count;
    return block;
  }

  function build(p,wing,engine){
    if(!wing || !p.seatSpecs || !p.openSeatTargets)return null;
    const {layout:base,mainHall:hall,mainAisle:cross}=wing;
    const window=verticalWindow(base);
    if(!window || !hall || !cross || !(cross.d>0))return null;
    const sizes=Object.fromEntries(['A','B','V'].map(t=>[t,dimensions(p,t)]));
    const {A,B,V}=sizes,targets=p.openSeatTargets;
    if(![targets.A,targets.B,targets.V].every(n=>Number.isInteger(n) && n>=2))return null;
    // Check the glazing against both desktop ends. Adjacent side panels may
    // land just past a mullion while the whole desktop still faces glass.
    const nA=Math.min(targets.A,1+Math.floor((window.length-A.deskW+eps)/A.cell),
      Math.floor((window.wallEnd-window.wallStart+eps)/A.cell));
    if(nA<2)return null;
    const rear=window.x-A.pulled;
    const rowEnd=Math.min(rear-p.rowPassage,window.x-A.stowed-p.stowedPassage);
    // The path beside the east window links every cross aisle. Extend the
    // entrance aisle until it actually meets that path.
    const crossEnd=Math.max(cross.x,hall.x);
    if(right(cross)<crossEnd-eps || cross.y<0 || rear<=crossEnd || top(cross)>=top(hall))return null;
    const extension=route(rect(cross.x,cross.y,rear-cross.x,cross.d),'入口主通道','aisle');
    const eastLane=route(rect(rowEnd,cross.y,rear-rowEnd,top(hall)-cross.y),'窗边通道');
    const reserved=[...base.zones,...base.obstacles,...base.equipmentClearances];
    const first=top(cross)+Math.max(B.pulled,V.pulled);
    const step=Math.max(2*Math.max(B.pulled,V.pulled)+p.rowPassage,2*Math.max(B.stowed,V.stowed)+p.stowedPassage);
    const pairs=Math.floor((top(hall)-first+eps)/step)+1;
    if(pairs<=0)return null;
    const low=Math.max(window.wallStart,Math.min(window.wallEnd-nA*A.cell,window.y+(window.length-nA*A.cell)/2));
    const inset=(A.cell-A.deskW)/2;
    if(low+inset<window.y-eps || low+nA*A.cell-inset>window.y+window.length+eps)return null;
    const windowRow={type:'A',facing:'east',m:A,edge:window.edge,back:window.x,low,count:nA};
    let best;
    // Vary the transition between the immersion banks and the quieter VIP
    // banks, then choose by seat count and the requested type mix.
    for(let firstVip=1;firstVip<2*pairs;firstVip++){
      const rows=[windowRow],lanes=[],counts={A:nA,B:0,V:0};
      for(let i=0;i<2*pairs;i++){
        const type=i<firstVip?'B':'V',m=sizes[type],north=i%2===0;
        const back=first+Math.floor(i/2)*step;
        const y=north?back-m.pulled:back;
        if(y+m.pulled>top(hall)+eps)continue;
        const body=rect(hall.x,y,rowEnd-hall.x,m.pulled);
        const start=reserved.reduce((x,r)=>overlap(body,r)?Math.max(x,right(r)):x,hall.x);
        const count=Math.min(targets[type]-counts[type],Math.floor((rowEnd-start+eps)/m.cell));
        if(count<4)continue;
        counts[type]+=count;
        rows.push({type,m,back,low:rowEnd-count*m.cell,count,facing:north?'north':'south'});
        const laneY=north?y-p.rowPassage:y+m.pulled;
        lanes.push(route(rect(start,laneY,rowEnd-start,p.rowPassage),'排间通道'));
      }
      if(!counts.B || !counts.V)continue;
      const seats=counts.A+counts.B+counts.V+base.roomSeats;
      const mismatch=Math.max(...['A','B','V'].map(t=>(targets[t]-counts[t])/targets[t]));
      if(best && (seats<best.seats || seats===best.seats && mismatch>=best.mismatch))continue;
      const plan=structuredClone(base);
      plan.openRows=[];
      plan.zones.push(extension);
      plan.zones.push(eastLane);
      for(const lane of lanes){
        if(!plan.zones.some(old=>old.x===lane.x && Math.abs(old.y-lane.y)<eps && old.w===lane.w && old.d===lane.d))
          plan.zones.push(lane);
      }
      // Routed lanes must remain clear of every wall, appliance and room
      // footprint even at a bay end where no chair is present.
      const newRoutes=[extension,eastLane,...lanes].filter(Boolean);
      const fences=[...plan.obstacles,...plan.zones.filter(z=>['lounge','room'].includes(z.kind))];
      if(fences.some(r=>newRoutes.some(l=>overlap(r,l))))continue;
      const blocks=rows.map(row=>writeRow(plan,p,row,engine));
      if(blocks.some(b=>fences.some(r=>overlap(b,r)) || newRoutes.some(r=>overlap(b,r))))continue;
      plan.districts=['A','B','V','R'].map(type=>{
        const same=(type==='R'?plan.seatBlocks:blocks).filter(b=>b.type===type);
        const rects=same.map(({x,y,w,d})=>rect(x,y,w,d));
        return {type,label:labels[type],seatGroups:same.flatMap(b=>b.seatGroups),rects,parts:[rects],components:1};
      });
      plan.seatMixSummary=Object.fromEntries(['A','B','V'].map(t=>[t,{actual:counts[t],target:targets[t]}]));
      plan.seatTarget=p.seatTarget;plan.seatShortfall=Math.max(0,p.seatTarget-plan.seats);
      plan.meetsSeatTarget=!plan.seatShortfall;
      plan.quietPlacement=districts.quietPlacement(plan,p);
      motion.certify(plan,p);
      if(plan.ok)best={plan,seats,mismatch};
    }
    return best?.plan || null;
  }
  const api={build};
  if(node)module.exports=api;else root.PlannerJinanHallRows=api;
})(globalThis);
