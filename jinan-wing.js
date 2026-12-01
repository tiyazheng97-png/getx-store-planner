// A checked circulation candidate for the measured four-single/one-double
// programme. The hall remains available to the regular row solver.
(function(root){
  'use strict';
  const node=typeof module!=='undefined' && module.exports;
  const fixtures=node?require('./jinan-asbuilt.js'):root.PlannerJinanAsBuilt;
  const motion=node?require('./chair-motion.js'):root.PlannerChairMotion;
  const doors=node?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
  const walk=node?require('./floor-walk.js'):root.PlannerFloorWalk;
  const close=(a,b)=>Math.abs(a-b)<1e-6;
  const rect=(x,y,w,d)=>({x,y,w,d});
  const zone=(kind,label,x,y,w,d)=>({kind,label,x,y,w,d});
  const hit=(a,b)=>Math.min(a.x+a.w,b.x+b.w)>Math.max(a.x,b.x)+1e-6 && Math.min(a.y+a.d,b.y+b.d)>Math.max(a.y,b.y)+1e-6;
  const ring=[[0,0],[4.05,0],[4.05,-1.813],[7.15,-1.813],[7.15,0],[12.15,0],[12.15,16.2],[4.05,16.2],[4.05,8.1],[0,8.1]];
  const stepped=[...ring.slice(0,7),[8.05,16.2],[8.05,17.538],[4.05,17.538],...ring.slice(8)];
  function supports(p){
    const s=p.survey,r=p.roomSpecs,counts=p.roomCounts,l=p.loungeSpec;
    const matches=points=>s?.outline?.length===points.length && s.outline.every((v,i)=>close(v.x,points[i][0])&&close(v.y,points[i][1]));
    if(s?.caseKey!=='jinan'||![ring,stepped].some(matches)||!Array.isArray(s.obstacles)||!Array.isArray(s.windows)||
       s.entrance?.edge!==0||!close(s.entrance.offset,.35)||!close(s.entrance.width,1.2))return false;
    const inStock=(role,qty,w,d)=>Array.isArray(p.equipment) && p.equipment.filter(item=>item.role===role).length===1 &&
      p.equipment.some(item=>item.role===role && item.qty===qty && close(item.w,w) && close(item.d,d) &&
        (role!=='seat'||item.diningChairType==='small'));
    return counts?.single===4 && counts.double===1 && counts.triple===0 && l?.size==='small' &&
      inStock('table',1,1.6,.4)&&inStock('seat',3,.37,.33)&&
      [l.height,r?.single?.height,r?.double?.height].every(h=>Number.isFinite(h) && h>=1.8 && h<=p.height)&&
      close(l.width,3)&&close(l.depth,2.3)&&close(l.doorClear,.5)&&p.encloseLounge &&
      close(r?.single?.width,1.5)&&close(r?.single?.depth,1.3)&&close(r?.single?.doorClear,.5)&&
      close(r?.double?.width,2)&&close(r?.double?.depth,1.8)&&close(r?.double?.doorClear,.5)&&
      close(p.aisleW,1.5)&&p.rowPassage<=1&&p.rowPassage>=.95&&(!p.loungeOffset)&&
      (!p.loungeSide||p.loungeSide==='auto'||p.loungeSide==='right');
  }

  // Check a pedestrian-sized route from the foyer to the outside handle of
  // every fully-open leaf. PrivateRoomFit independently checks the route
  // inside each room with its own chair stowed and the other chair occupied.
  function reachesDoors(plan){
    const entries=[...plan.roomDoors,...plan.loungeDoors];
    const leaves=entries.map(d=>{
      const l=doors.doorLeaves(d)[0];
      return [{x:l.x,y:l.y},{x:l.x+l.nx*l.radius,y:l.y+l.ny*l.radius}];
    });
    const goals=entries.map((d,i)=>{
      const l=doors.doorLeaves(d)[0],vertical=d.side==='east'||d.side==='west';
      const dx=vertical?l.nx:0,dy=vertical?0:l.ny;
      return {x:d.x+d.w/2+.30*dx+.035*l.dx,y:d.y+d.d/2+.30*dy+.035*l.dy};
    });
    const walls=plan.boxes.filter(b=>['partition','equipment','obstacle'].includes(b.kind));
    // Doors are the only holes in interior partitions. Restrict checks to
    // the public floor to prevent a route from cutting through a room.
    const rooms=plan.zones.filter(z=>z.kind==='room'||z.kind==='lounge');
    const solid=[...walls,...rooms,rect(4.32,2.20,8,20),rect(4.05,5.28,8,20)];
    const step=.08,cols=60,rows=105,visited=new Uint8Array(cols*rows);
    const point=id=>({x:(id%cols+.5)*step,y:(Math.floor(id/cols)+.5)*step});
    const start=4*cols+11,queue=[start];visited[start]=1;
    const found=new Set();
    for(let head=0;head<queue.length;head++){
      const id=queue[head],at=point(id),ix=id%cols,iy=Math.floor(id/cols);
      for(const [i,g] of goals.entries())if(!found.has(i) && Math.hypot(at.x-g.x,at.y-g.y)<.12 &&
        walk.canMove(at,g,plan.footprint,solid,leaves))found.add(i);
      if(found.size===goals.length)return true;
      for(const [ox,oy] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const x=ix+ox,y=iy+oy,next=y*cols+x;
        if(x<0||y<0||x>=cols||y>=rows||visited[next])continue;
        if(walk.canMove(at,point(next),plan.footprint,solid,leaves)){
          visited[next]=1;queue.push(next);
        }
      }
    }
    return false;
  }

  function addWingReserves(plan){
    const rooms=plan.zones.filter(z=>z.kind==='room');
    const edge=(z,a)=>z[a]+z[a==='x'?'w':'d'];
    const hull=rect(0,2.82,Math.max(...rooms.map(z=>edge(z,'x'))),8.10-2.82);
    let pieces=[hull];
    // Zone only leftover wing floor. Furniture and the actual paths already
    // carry their own zones. The corner column remains a physical obstacle.
    for(const z of plan.zones){
      pieces=pieces.flatMap(v=>{
        if(!hit(z,v))return [v];
        const x=Math.max(v.x,z.x),y=Math.max(v.y,z.y),r=Math.min(edge(v,'x'),edge(z,'x')),t=Math.min(edge(v,'y'),edge(z,'y'));
        return [rect(v.x,v.y,x-v.x,v.d),rect(r,v.y,edge(v,'x')-r,v.d),rect(x,v.y,r-x,y-v.y),rect(x,t,r-x,edge(v,'y')-t)]
          .filter(b=>b.w>1e-6 && b.d>1e-6);
      });
    }
    plan.zones.push(...pieces.map(b=>({...b,kind:'roomReserve',label:'包间区余量'})));
  }
  function build(p){
    if(!supports(p))return null;
    const s=p.survey,fp=s.outline.map(v=>({...v}));
    const area=fp.reduce((sum,a,i)=>{const b=fp[(i+1)%fp.length];return sum+a.x*b.y-b.x*a.y;},0)/2;
    const obstacleArea=s.obstacles.reduce((sum,b)=>sum+b.w*b.d,0);
    const entrance={edge:0,offset:.35,x:.35,y:0,x2:1.55,y2:0,w:1.2,side:'south'};
    const plan={ok:true,errors:[],warnings:[],footprint:fp,surveyed:true,area,usableArea:area-obstacleArea,obstacleArea,
      obstacles:s.obstacles.map(b=>({...b,h:b.h||p.height})),windows:s.windows.map(v=>({...v})),entrance,entrySide:'south',
      boxes:[],zones:[],roomDoors:[],loungeDoors:[],equipmentClearances:[],roomClearances:[],unplannedAreas:[],seatBlocks:[],
      seats:0,openSeats:0,roomSeats:0,rooms:0,roomCounts:{single:0,double:0,triple:0},loungeSide:'right',loungeOffset:0};
    plan.obstacles.forEach((b,i)=>plan.boxes.push({...b,z:0,kind:'obstacle',group:'obstacle-'+(i+1)}));
    // Flexible inputs which no longer fit simply fall back to other candidates.
    try{
      fixtures.frontLounge(plan,p,'west');
      fixtures.privateRoom(plan,p,1,0,2.82,'south');
      fixtures.privateRoom(plan,p,2,1.66,2.82,'south');
      fixtures.privateRoom(plan,p,3,0,4.28,'east',true);
      fixtures.privateRoom(plan,p,4,.22,6.14,'south');
      fixtures.privateRoom(plan,p,5,2.38,6.14,'south');
    }catch{return null;}
    const roomZones=plan.zones.filter(z=>z.kind==='room');
    const lounge=plan.zones.find(z=>z.kind==='lounge');
    if([...roomZones,lounge].some(z=>plan.obstacles.some(b=>hit(b,z))))return null;
    const hardware=plan.boxes.filter(b=>b.kind==='equipment');
    const partitions=plan.boxes.filter(b=>b.partitionFor==='lounge');
    for(const [i,b] of hardware.entries()){
      if(b.x<lounge.x-1e-6 || b.x+b.w>lounge.x+lounge.w+1e-6 || b.y<lounge.y-1e-6 ||
         b.y+b.d>lounge.y+lounge.d+1e-6 || partitions.some(w=>hit(b,w)))return null;
      for(const other of hardware.slice(0,i)){
        if(b.supportGroup===other.group || other.supportGroup===b.group)continue;
        if(hit(b,other) && Math.min(b.z+b.h,other.z+other.h)>Math.max(b.z,other.z)+1e-6)return null;
      }
    }
    // A new trial neither retains the booking archive's identifiers nor
    // claims that its translated doors are the as-built door positions.
    const rename=id=>id.replace(/^seat-SVIP/,'seat-room-').replace(/^SVIP/,'room-').replace('·','-');
    for(const b of plan.boxes){
      delete b.seatLabel;delete b.bookingId;
      b.group=rename(b.group);if(b.roomId)b.roomId=rename(b.roomId);
    }
    let single=0;
    for(const z of roomZones){
      z.roomId=rename(z.roomId);
      z.seatGroups=z.seatGroups.map(rename);
      z.label=z.capacity===2?'双人间 1':'单人间 '+(++single);
      for(const b of plan.boxes)if(b.group===z.roomId)b.name=z.label+'隔墙';
    }
    for(const block of plan.seatBlocks){block.roomId=rename(block.roomId);block.seatGroups=block.seatGroups.map(rename);}
    for(const d of plan.roomDoors)d.roomId=rename(d.roomId);
    const foyer=zone('aisle','门厅主通道',0,.70,4.05,1.5);
    const stem=zone('passage','房间门前通道',3.32,2.20,1,3.08);
    const rear=zone('passage','房间门前通道',2.05,4.28,1.27,1);
    plan.zones.push(zone('aisle','入口主通道',.2,0,1.5,.7),foyer,stem,rear);
    for(const d of plan.roomDoors){
      const sweep=doors.doorSweep(d)[0];
      plan.zones.push({...sweep,kind:'doorLanding',label:'包间外开门预留',roomId:d.roomId});
    }
    plan.zones.push({...doors.doorSweep(plan.loungeDoors[0])[0],kind:'doorLanding',label:'休息区外开门预留'});
    addWingReserves(plan);
    const obstacles=plan.boxes.filter(b=>['partition','equipment','obstacle'].includes(b.kind));
    if([foyer,stem,rear].some(z=>obstacles.some(b=>hit(b,z))))return null;
    if(!motion.audit(plan,p).clear||!reachesDoors(plan))return null;
    return {layout:plan,mainHall:rect(4.05,0,8.1,16.2),mainAisle:rect(4.05,.7,3.10,1.5),approaches:[stem,rear]};
  }
  const api={build,supports};
  if(node)module.exports=api;else root.PlannerJinanWing=api;
})(globalThis);
