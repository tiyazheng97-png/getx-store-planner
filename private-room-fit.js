// A private room has a single entrance and no public through aisle. Check each user's
// entry with their own chair tucked and other occupants seated, then all chairs pulled.
(function(root){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const motion=node?require('./chair-motion.js'):root.PlannerChairMotion;
  const doors=node?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
  const cache=new Map(),eps=.00001;
  const right=b=>b.x+b.w,top=b=>b.y+b.d;
  const overlaps=(a,b)=>Math.min(right(a),right(b))-Math.max(a.x,b.x)>eps&&Math.min(top(a),top(b))-Math.max(a.y,b.y)>eps;
  const inside=(a,w,d)=>a.x>=-eps&&a.y>=-eps&&right(a)<=w+eps&&top(a)<=d+eps;
  const directions={east:[1,0],west:[-1,0],north:[0,1]};

  function stations(n,w,d,settings,facing,offset,pitch) {
    const [fx,fy]=directions[facing],placed=[];
    const {deskW,deskD,chairW,chairD,occupiedDepth:occupied,wheelDiameter}=settings;
    const tuck=Math.max(0,Math.min(occupied-.035,occupied+deskD-Math.max(chairD,(wheelDiameter+chairD)/2)));
    for(let i=0;i<n;i++){
      const cross=offset+pitch*(i+.5),a=facing==='east'?w-deskD:facing==='west'?deskD:cross,b=fx?cross:d-deskD;
      const centred=(along,across,dist)=>({x:a+fx*dist-(fx?along:across)/2,y:b+fy*dist-(fy?along:across)/2,
        w:fx?along:across,d:fy?along:across});
      const desk=centred(deskD,deskW,deskD/2);
      const chair={...centred(chairD,chairW,chairD/2-occupied),facing,wheelDiameter};
      const envelope=motion.sweep(chair,settings.chairPullback,settings.chairSideClearance);
      if(!inside(envelope,w,d))return null;
      const seated=motion.sweep(chair,0,0).pulled;
      const tucked={...seated,x:seated.x+fx*tuck,y:seated.y+fy*tuck};
      if(placed.some(s=>overlaps(envelope,s.envelope)||overlaps(envelope,s.desk)||overlaps(s.envelope,desk)))return null;
      placed.push({a,b,facing,desk,chair,seated,tucked,envelope,tuck});
    }
    return placed;
  }

  // Flood a person-width route from the open leaf to within reach of the chair.
  // A grid cell and its connecting step must clear obstacles over their full width.
  function canApproach(w,d,door,fixtures,chair){
    const radius=.22,step=.08,gap=.008;
    const cols=Math.ceil(w/step),rows=Math.ceil(d/step),dx=w/cols,dy=d/rows;
    const seen=new Uint8Array(cols*rows),q=[];
    const point=(i,j)=>({x:(i+.5)*dx,y:(j+.5)*dy});
    const clear=(x,y)=>fixtures.every(o=>Math.hypot(Math.max(0,o.x-x,x-right(o)),Math.max(0,o.y-y,y-top(o)))>=radius+gap);
    const left=door.x+doors.jamb+(door.hinge==='left'?doors.leafThickness+doors.handleProjection:0);
    const clearWidth=door.w-doors.doorAllowance,entry=left+clearWidth/2;
    if(clearWidth<radius*2 || !clear(entry,0))return false;
    for(let i=0;i<cols;i++){
      const x=(i+.5)*dx;
      if(Math.abs(x-entry)>dx || x<radius || x>w-radius)continue;
      const j=Math.ceil(radius/dy-.5),y=(j+.5)*dy;
      if(!clear(entry,y/2)||!clear(entry,y)||!clear(x,y))continue;
      seen[j*cols+i]=1;q.push(j*cols+i);
    }
    const [fx,fy]=directions[chair.facing],t=chair.tucked;
    for(let cursor=0;cursor<q.length;cursor++){
      const cell=q[cursor],i=cell%cols,j=Math.floor(cell/cols),{x,y}=point(i,j);
      const behind=fx>0? t.x-x:fx<0?x-right(t):t.y-y;
      const lateral=fx?Math.abs(y-t.y-t.d/2):Math.abs(x-t.x-t.w/2);
      if(behind>=radius && behind<=radius+.16 && lateral<=(fx?t.d:t.w)/2)return true;
      for(const [di,dj] of [[0,1],[1,0],[-1,0],[0,-1]]){
        const ii=i+di,jj=j+dj;
        if(ii<0||jj<0||ii>=cols||jj>=rows)continue;
        const id=jj*cols+ii;if(seen[id])continue;
        const next=point(ii,jj);
        if(next.x<radius||next.y<radius||next.x>w-radius||next.y>d-radius)continue;
        if(clear(next.x,next.y)&&clear((x+next.x)/2,(y+next.y)/2)){seen[id]=1;q.push(id);}
      }
    }
    return false;
  }
  function solve(n,w,d,s,wall,doorW,fixedDoor,obstacles){
    if(w<doorW+.012 || d<doorW)return null;
    const rows=[],individual=[];
    for(const facing of ['west','east','north']){
      const span=facing==='north'?w:d;
      const cell=Math.max(s.deskW,Math.max(s.chairW,s.wheelDiameter)+2*s.chairSideClearance);
      if(n===2 && cell<=span){
        for(const offset of [0,(span-cell)/2,span-cell]){
          const placed=stations(1,w,d,s,facing,offset,cell);
          if(placed)individual.push(placed[0]);
        }
      }
      if(n*cell>span+eps)continue;
      for(const pitch of [span/n,cell])for(const offset of new Set([0,span-pitch*n,(span-pitch*n)/2])){
        const seats=stations(n,w,d,s,facing,offset,pitch);
        if(seats)rows.push(seats);
      }
    }
    for(const [i,a] of individual.entries())for(const b of individual.slice(i+1)){
      if(!overlaps(a.desk,b.desk)&&!overlaps(a.envelope,b.envelope)&&!overlaps(a.envelope,b.desk)&&!overlaps(b.envelope,a.desk))rows.push([a,b]);
    }
    for(const seats of rows){
      if(obstacles.some(r=>seats.some(o=>overlaps(r,o.desk)||overlaps(r,o.envelope))))continue;
      const left=.027,last=w-doorW-left;
      if(!fixedDoor && last<left)continue;
      const xs=new Set(fixedDoor?[fixedDoor.x]:[left,last,(left+last)/2]);
      if(!fixedDoor)for(let x=left+.08;x<last;x+=.08)xs.add(x);
      for(const x of xs)for(const hinge of ['left','right']){
        const door={x,y:-wall,w:doorW,d:wall,side:'south',height:2.12,swing:'outward',...fixedDoor,hinge};
        if(seats.some(o=>doors.sweepHits(door,o.desk)||doors.sweepHits(door,o.envelope)))continue;
        if(seats.every(target=>canApproach(w,d,door,obstacles.concat(seats.flatMap(o=>[o.desk,o===target?o.tucked:o.seated])),target)))
          return {seats,doorX:x,hinge};
      }
    }
    return null;
  }
  function fit(n,w,d,settings,wall,doorW,fixedDoor,obstacles=[]){
    const s={};for(const key of ['deskW','deskD','chairW','chairD','wheelDiameter','occupiedDepth','chairPullback','chairSideClearance'])
      s[key]=settings[key]??(key==='wheelDiameter'?0:undefined);
    const k=JSON.stringify([n,w,d,s,wall,doorW,fixedDoor,obstacles]);
    if(!cache.has(k)){
      if(cache.size>=128)cache.clear();
      cache.set(k,solve(n,w,d,s,wall,doorW,fixedDoor,obstacles));
    }
    return cache.get(k);
  }
  if(node)module.exports={fit};else root.PlannerPrivateRoomFit={fit};
})(globalThis);
