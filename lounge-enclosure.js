// Finished clear room dimensions and the wall reserve are separate. All
// coordinates are in the entrance-relative frame until the plan is rotated.
(function(root){
  'use strict';
  const eps=1e-7,round=n=>Math.round(n*1e6)/1e6,thickness=.08;
  // Each open leaf occupies its hinge/rail thickness at the reveal.
  const leafThickness=.032,jamb=.022,handleProjection=.045;
  const doorAllowance=leafThickness+2*jamb+handleProjection;
  const sides=['west','east','south','north'];
  const right=r=>r.x+r.w,top=r=>r.y+r.d;
  const upright=s=>s==='west'||s==='east';
  const fixed=(r,s)=>s==='west'?r.x:s==='east'?right(r):s==='south'?r.y:top(r);
  const band=(r,s)=>upright(s)?[r.y,top(r)]:[r.x,right(r)];
  function minus(ranges,lo,hi) {
    if(hi<=lo+eps)return ranges;
    return ranges.flatMap(([a,b])=>[[a,Math.min(b,lo)],[Math.max(a,hi),b]].filter(v=>v[1]>v[0]+eps));
  }
  function boundaries(footprint,fixedBlocks,height) {
    const edges={west:[],east:[],south:[],north:[]};
    footprint.forEach((a,i)=>{
      const b=footprint[(i+1)%footprint.length],dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
      const s=dx===1?'south':dx===-1?'north':dy===1?'east':'west';
      const u=upright(s),lo=u?Math.min(a.y,b.y):Math.min(a.x,b.x),hi=u?Math.max(a.y,b.y):Math.max(a.x,b.x);
      edges[s].push({at:u?a.x:a.y,lo,hi});
    });
    for(const b of fixedBlocks||[])if(b.h>=height-eps)addBlock(edges,b);
    return edges;
  }
  function addBlock(edges,b) {
    for(const [s,at] of [['west',right(b)],['east',b.x],['south',top(b)],['north',b.y]]) {
      const [lo,hi]=band(b,s);
      edges[s].push({at,lo,hi});
    }
  }
  function missing(edges,r,s) {
    const at=fixed(r,s);
    let runs=[band(r,s)];
    for(const e of edges[s])if(Math.abs(e.at-at)<eps)runs=minus(runs,e.lo,e.hi);
    return runs;
  }
  function frames(edges,bay,minW,minD,target,offset,flexible,strict=false) {
    const results=[],seen=new Set();
    const anchors=flexible?['near','low','high']:['fixed'];
    for(const anchor of anchors) {
      const pad={west:0,east:0,north:0,south:0};
      // Start with the tightest clear cell. A newly exposed edge adds a wall
      // reserve. This monotone construction also handles partial facade edges.
      for(let i=0;i<=4;i++) {
        const w0=minW+pad.west+pad.east,d0=minD+pad.south+pad.north;
        if(w0>bay.w+eps)break;
        const w=Math.min(bay.w,Math.max(w0,target/d0)),d=Math.max(d0,target/w);
        if(strict&&w*d>target+eps)break;
        let start=offset;
        if(anchor==='low')start=bay.front;
        if(anchor==='high')start=bay.back-d;
        if(anchor==='near')start=Math.min(bay.back-d,Math.max(bay.front,offset));
        if(start<bay.front-eps||start+d>bay.back+eps)break;
        const r={x:round(bay.side==='left'?bay.x:bay.x+bay.w-w),y:round(start),w:round(w),d:round(d)};
        let grew=false;
        for(const s of sides)if(!pad[s]&&missing(edges,r,s).length){pad[s]=thickness;grew=true;}
        if(grew)continue;
        const inside={x:round(r.x+pad.west),y:round(r.y+pad.south),w:round(r.w-pad.west-pad.east),d:round(r.d-pad.south-pad.north)};
        const key=[r.x,r.y,r.w,r.d].join('/');
        if(!seen.has(key)){seen.add(key);results.push({...r,start:r.y,inside});}
        break;
      }
    }
    return results;
  }
  function passages(pack,rotated,width,frame) {
    if(rotated)return [[frame.inside.y,frame.inside.y+width]];
    const spans=[];
    for(const r of pack.rows) {
      if(r.front>0){const y=r.flip?r.y-r.front:r.y+r.d;spans.push([y,y+r.front]);}
      if(r.back>0){const y=r.flip?r.y+r.d:r.y-r.back;spans.push([y,y+r.back]);}
    }
    // Keep the measured bounds of the service lane. Its centre is preferred,
    // but the hinge can move along the lane when furniture blocks the sweep.
    return merge(spans).map(([a,b])=>{
      const y=frame.inside.y+(a+b-width)/2;
      return [y,y+width,frame.inside.y+a,frame.inside.y+b];
    });
  }
  function merge(list) {
    const out=[];
    for(const [a,b] of [...list].sort((l,r)=>l[0]-r[0])) {
      if(out.length && a<=out.at(-1)[1]+eps)out.at(-1)[1]=Math.max(out.at(-1)[1],b);
      else out.push([a,b]);
    }
    return out;
  }
  function difference(a,b) {
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),x2=Math.min(right(a),right(b)),y2=Math.min(top(a),top(b));
    if(x2<=x+eps||y2<=y+eps)return [a];
    return [{x:a.x,y:a.y,w:x-a.x,d:a.d},{x:x2,y:a.y,w:right(a)-x2,d:a.d},{x,y:a.y,w:x2-x,d:y-a.y},{x,y:y2,w:x2-x,d:top(a)-y2}].filter(r=>r.w>eps&&r.d>eps);
  }
  function doorLeaves(door){
    const vertical=upright(door.side),span=vertical?door.d:door.w;
    const normal={west:[1,0],east:[-1,0],south:[0,1],north:[0,-1]}[door.side];
    const hand=door.hinge==='left'?-1:1;
    const tx=hand*normal[1],ty=-hand*normal[0];
    const axisInset=jamb+leafThickness/2;
    const recess=handleProjection+leafThickness/2+.002-(vertical?door.w:door.d)/2;
    return [{x:door.x+door.w/2+tx*(span/2-axisInset)+normal[0]*recess,
      y:door.y+door.d/2+ty*(span/2-axisInset)+normal[1]*recess,
      dx:-tx,dy:-ty,nx:normal[0]*(door.swing==='outward'?-1:1),ny:normal[1]*(door.swing==='outward'?-1:1),radius:span-axisInset-jamb-.002}];
  }
  function doorSweep(door){
    return doorLeaves(door).map(l=>{
      const xs=[l.x,l.x+l.dx*l.radius,l.x+l.nx*l.radius],ys=[l.y,l.y+l.dy*l.radius,l.y+l.ny*l.radius];
      return {x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),d:Math.max(...ys)-Math.min(...ys)};
    });
  }
  // The rotating plank sweeps a quarter disk. The handle traces its own
  // shorter radius; using a full square wrongly rejects a workable mirror.
  function sweepHits(door,r){
    if((r.z||0)>=door.height-eps)return false;
    const [l]=doorLeaves(door),cx=r.x+r.w/2-l.x,cy=r.y+r.d/2-l.y;
    const u=cx*l.dx+cy*l.dy,v=cx*l.nx+cy*l.ny;
    const hu=(Math.abs(l.dx)*r.w+Math.abs(l.dy)*r.d)/2,hv=(Math.abs(l.nx)*r.w+Math.abs(l.ny)*r.d)/2;
    function clippedDisk(radius,minU,minV){
      const x=Math.max(0,u-hu+eps),y=Math.max(0,v-hv+eps);
      return u+hu>minU+eps&&v+hv>minV+eps&&x*x+y*y<radius*radius-eps;
    }
    return clippedDisk(Math.hypot(l.radius,leafThickness/2),-leafThickness/2,-leafThickness/2) ||
      clippedDisk(Math.hypot(l.radius-.075,leafThickness/2+handleProjection),0,-leafThickness/2-handleProjection);
  }
  function build(plan,edges,frame,doorSide,openings,height) {
    const known=Object.fromEntries(sides.map(s=>[s,[...edges[s]]]));
    for(const b of plan.boxes)if(b.kind==='partition'&&b.h>=height-eps){
      addBlock(known,b);
      for(const [s,at] of [['west',right(b)],['east',b.x],['south',top(b)],['north',b.y]]){
        const [a,c]=band(frame,s),[d,f]=band(b,s);
        if(Math.abs(fixed(frame,s)-at)<eps&&Math.min(c,f)>Math.max(a,d)+eps)b.separatesLounge=true;
      }
    }
    const walls=[];
    const overlap=(a,b)=>Math.min(right(a),right(b))>Math.max(a.x,b.x)+1e-5&&Math.min(top(a),top(b))>Math.max(a.y,b.y)+1e-5;
    const paths=plan.zones.filter(z=>z.kind==='aisle'||z.kind==='passage'||z.kind==='doorLanding');
    const at=fixed(frame,doorSide),outer=doorSide==='east'?z=>z.x<=at+eps&&right(z)>at+eps:z=>right(z)>=at-eps&&z.x<at-eps;
    const blockedDoor='休息区门洞无法按完整净宽接入公共通道，请调整设备排向或服务区位置。';
    const blockedSwing='休息区单扇门左右换边后仍不能向内开启，请调整服务区设备或入口位置。';
    function roomForSwing(door){
      if(door.swing==='outward'){
        const landing=paths.filter(z=>z.kind==='doorLanding' && !z.roomId);
        return doorSweep(door).every(sweep=>landing.some(z=>sweep.x>=z.x-thickness-eps && right(sweep)<=right(z)+thickness+eps &&
          sweep.y>=z.y-eps && top(sweep)<=top(z)+eps)) && !plan.boxes.some(b=>sweepHits(door,b));
      }
      return doorSweep(door).every(sweep=>sweep.x>=frame.x-eps&&sweep.y>=frame.inside.y-eps&&right(sweep)<=right(frame)+eps&&top(sweep)<=top(frame.inside)+eps)
        && !plan.boxes.some(b=>sweepHits(door,b));
    }
    for(const s of sides) {
      let intervals=missing(known,frame,s);
      if(s===doorSide)for(const [lo,hi,laneStart=lo,laneEnd=hi] of openings) {
        const span=frame.doorClear==null?round(hi-lo):round(frame.doorClear+doorAllowance);
        const starts=new Set([lo,laneStart,laneEnd-span]);
        for(const b of plan.boxes)for(const edge of [b.y,top(b)])for(const y of [edge,edge-span]){
          if(y>=laneStart-eps&&y+span<=laneEnd+eps)starts.add(y);
        }
        let found,connected=false;
        for(const y of [...starts].sort((a,b)=>Math.abs(a-lo)-Math.abs(b-lo))){
          if(y<laneStart-eps||y+span>laneEnd+eps)continue;
          const door={side:s,x:round(s==='west'?frame.x:right(frame)-thickness),y:round(y),
            w:thickness,d:span,type:'single-swing',swing:frame.landingDepth?'outward':'inward',hinge:'right',closedByDefault:true,
            height:round(Math.min(2.12,height-.06)),wallHeight:height,clearWidth:round(span-doorAllowance)};
          let closed=[[door.y,top(door)]];
          for(const z of paths)if(outer(z))closed=minus(closed,z.y,top(z));
          if(closed.some(([a,b])=>b-a>1e-5)||plan.boxes.some(b=>overlap(b,door))||
            !intervals.some(([a,b])=>door.y>=a-eps&&top(door)<=b+eps))continue;
          connected=true;
          if(!roomForSwing(door))door.hinge='left';
          if(roomForSwing(door)){found=door;break;}
        }
        if(!found)return connected?(frame.landingDepth?'休息区外开门无法避开家具或公共过道。':blockedSwing):blockedDoor;
        intervals=minus(intervals,found.y,top(found));plan.loungeDoors.push(found);
      }
      for(const [a,b] of intervals) {
        const r=upright(s)?{x:s==='west'?frame.x:right(frame)-thickness,y:a,w:thickness,d:b-a}:
          {x:a,y:s==='south'?frame.y:top(frame)-thickness,w:b-a,d:thickness};
        let parts=[r];
        // Either wall can close a corner. Emit a single solid there.
        for(const placed of walls)parts=parts.flatMap(piece=>difference(piece,placed));
        walls.push(...parts);
      }
    }
    if(plan.loungeDoors.some(d=>walls.some(w=>sweepHits(d,w))))return frame.landingDepth?'休息区外开门碰到隔墙，请调整门位。':blockedSwing;
    const protectedAreas=[...plan.equipmentClearances,...plan.roomDoors,...plan.roomClearances,...plan.loungeDoors,
      ...paths,...plan.boxes];
    if(walls.some(w=>protectedAreas.some(b=>overlap(w,b))))return '休息区实体隔墙会侵入家具、门洞或通行净空，请调整服务区的位置与尺寸。';
    for(const r of walls)plan.boxes.push({x:round(r.x),y:round(r.y),w:round(r.w),d:round(r.d),z:0,h:height,
      kind:'partition',group:'lounge-partition',partitionFor:'lounge',name:'休息区隔墙'});
    plan.loungeNetArea=round(frame.inside.w*frame.inside.d);
    plan.loungeEnclosure={wallThickness:thickness,wallHeight:height,inside:{...frame.inside},
      openingWidth:Math.min(...plan.loungeDoors.map(door=>door.clearWidth))};
    return '';
  }
  const api={boundaries,frames,passages,build,doorLeaves,doorSweep,sweepHits,leafThickness,jamb,handleProjection,doorAllowance};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.PlannerLoungeEnclosure=api;
})(globalThis);
