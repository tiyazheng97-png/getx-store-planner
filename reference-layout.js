/* Layout for one store floor. Each wing uses x from its main aisle outwards
   and y from its entrance end towards its rear. Lengths are in metres. */
(function(root) {
  'use strict';
  const eps=1e-7;
  const rect=(x,y,w,d)=>({x,y,w,d});
  const right=r=>r.x+r.w, top=r=>r.y+r.d;
  const overlap=(a,b)=>a.x<right(b)-eps && b.x<right(a)-eps && a.y<top(b)-eps && b.y<top(a)-eps;
  const bounded=(r,w,d,inner=0)=>r.x>=inner-eps && r.y>=-eps && right(r)<=w+eps && top(r)<=d+eps;
  // A floor can contain thousands of small desks. During candidate search,
  // check only nearby occupied rectangles instead of scanning every bank.
  function spatialIndex(step) {
    const cells = new Map();
    function visit(r, fn) {
      const x0=Math.floor(r.x/step),x1=Math.floor((right(r)-eps)/step);
      const y0=Math.floor(r.y/step),y1=Math.floor((top(r)-eps)/step);
      for(let i=x0;i<=x1;i++) for(let j=y0;j<=y1;j++) if(fn((i+100)*256+j)) return true;
      return false;
    }
    return {add(r) {
      visit(r,k=>{let list=cells.get(k);if(!list){list=[];cells.set(k,list);}list.push(r);});
    }, blocked(r) {
      return visit(r,k=>cells.get(k)?.some(o=>overlap(o,r)));
    }};
  }
  const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
  const area=r=>r.w*r.d;
  const intersection=(a,b)=>rect(Math.max(a.x,b.x),Math.max(a.y,b.y),
    Math.min(right(a),right(b))-Math.max(a.x,b.x),Math.min(top(a),top(b))-Math.max(a.y,b.y));
  const vectors={east:[1,0],west:[-1,0],north:[0,1],south:[0,-1]};
  const opposite={east:'west',west:'east',north:'south',south:'north'};
  const motion=typeof module!=='undefined'&&module.exports?require('./chair-motion.js'):root.PlannerChairMotion;
  const vertical=f=>f==='north'||f==='south';
  function subtract(r,other) {
    if (!overlap(r,other)) return [r];
    const cut=intersection(r,other);
    return [
      rect(r.x,r.y,r.w,cut.y-r.y), rect(r.x,top(cut),r.w,top(r)-top(cut)),
      rect(r.x,cut.y,cut.x-r.x,cut.d),rect(right(cut),cut.y,right(r)-right(cut),cut.d)
    ].filter(piece=>piece.w>eps&&piece.d>eps);
  }

  function wallIntervals(plan) {
    const intervals=[];
    plan.footprint.forEach((a,i)=>{
      const b=plan.footprint[(i+1)%plan.footprint.length];
      const dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
      const length=Math.hypot(b.x-a.x,b.y-a.y);
      const facing=dx===1?'south':dx===-1?'north':dy===1?'east':'west';
      function add(begin,end,isWindow) {
        if(end-begin<=eps)return;
        const start=dx?a.x+dx*begin:a.y+dy*begin, stop=dx?a.x+dx*end:a.y+dy*end;
        intervals.push({facing,fixed:dx?a.y:a.x,lo:Math.min(start,stop),hi:Math.max(start,stop),isWindow,edge:i});
      }
      let end=0;
      for(const win of plan.windows.filter(w=>w.edge===i).sort((a,b)=>a.offset-b.offset)) {
        add(end,win.offset,false);add(win.offset,win.offset+win.w,true);end=win.offset+win.w;
      }
      add(end,length,false);
    });
    return intervals;
  }

  function wingFor(bay,params,intervals) {
    const left=bay.x<params.aisleX+eps && bay.x+bay.w<=params.aisleX+eps;
    const inner=left?bay.x+bay.w:bay.x,sign=left?-1:1,w=bay.w,d=bay.back-bay.front;
    const toWorld=(x,y)=>[inner+sign*x,bay.front+y];
    const face=f=>left && !vertical(f)?opposite[f]:f;
    const walls=[];
    for(const wall of intervals) {
      const f=face(wall.facing), alongX=vertical(f);
      const fixed=alongX?wall.fixed-bay.front:(wall.fixed-inner)*sign;
      const side=f==='north'?d:f==='east'?w:0;
      if(Math.abs(fixed-side)>eps) continue;
      // Inner x=0 is the open edge of this wing, including at a notch.
      if(f==='west') continue;
      const a=alongX?(wall.lo-inner)*sign:wall.lo-bay.front;
      const b=alongX?(wall.hi-inner)*sign:wall.hi-bay.front;
      const lo=Math.max(0,Math.min(a,b)),hi=Math.min(alongX?w:d,Math.max(a,b));
      if(hi>lo+eps) walls.push({f,lo,hi,edge:wall.edge,isWindow:wall.isWindow});
    }
    return {w,d,walls,face,toWorld,rect(r){
      const [x,y]=toWorld(left?right(r):r.x,r.y);
      return rect(x,y,r.w,r.d);
    }};
  }
  function createBlock(r,f,n,type,paired,edge) {
    return {r,f,n,type,paired,edge,capacity:n*(paired?2:1)};
  }
  function exposedFrontage(glass,desks,spec){
    let length=0;
    for(const b of desks){
      const f=b.paired?opposite[glass.f]:b.f;
      if(b.type!=='B'||vertical(b.f)!==vertical(glass.f))continue;
      const strip=motion.sharedRearStrip(glass.r,glass.f,b.r,f,spec.p);
      if(strip)length+=strip.span;
    }
    return Math.min(glass.n,length/spec.cell);
  }
  function nearWindow(r,wing,distance) {
    return wing.walls.some(glass=>{
      if(!glass.isWindow)return false;
      const gap=glass.f==='north'?wing.d-top(r):glass.f==='south'?r.y:wing.w-right(r);
      const lo=vertical(glass.f)?r.x:r.y, hi=vertical(glass.f)?right(r):top(r);
      return gap<distance-eps && hi>glass.lo+eps && lo<glass.hi-eps;
    });
  }
  function perimeterCandidates(wing,spec,type,vip) {
    const blocks=[];
    for(const wall of wing.walls.filter(w=>w.isWindow===(type==='A'))) {
      const span=wall.hi-wall.lo,cap=Math.min(type==='V'?(vip?8:3):spec.windowOnly?Infinity:12,Math.floor((span+eps)/spec.cell));
      for(let n=cap;n>=2;n--) {
        const len=n*spec.cell, max=wall.hi-len;
        const starts=new Set([wall.lo,max,(wall.lo+max)/2]);
        for(let x=wall.lo;x<=max+eps;x+=len) starts.add(Math.min(x,max));
        for(const t of starts) {
          const r=vertical(wall.f)?rect(t,wall.f==='north'?wing.d-spec.depth:0,len,spec.depth):
            rect(wing.w-spec.depth,t,spec.depth,len);
          if(!bounded(r,wing.w,wing.d))continue;
          // At a corner the side of a full-height booth can obscure an adjoining
          // window even though the booth back itself is against a solid wall.
          const blocksGlass=type==='V' && nearWindow(r,wing,Math.min(.6,spec.p));
          if(!blocksGlass) blocks.push(createBlock(r,wall.f,n,type,false,wall.edge));
        }
      }
    }
    blocks.sort((a,b)=>b.n-a.n || (type==='V'?(Number(b.f!=='south')-Number(a.f!=='south')):0) ||
      top(b.r)-top(a.r) || a.r.x-b.r.x);
    return blocks;
  }

  // Candidate anchors include edges already reserved for rooms, peripheral desks
  // and their approaches. Short banks are available when a three-seat bank fails.
  function anchors(limit,size,step,padding,obstacles,axis) {
    const max=limit-size;
    if(max < -eps)return [];
    const set=new Set();
    function add(v){if(v>=-eps && v<=max+eps) set.add(Math.round(clamp(v,0,Math.max(0,max))*1e6)/1e6);}
    add(0);add(max);add(max/2);add(padding);add(max-padding);
    for(let v=0;v<=max+eps;v+=step) { add(v);add(max-v);add(v+padding); }
    for(const r of obstacles) {
      const lo=r[axis], hi=lo+(axis==='x'?r.w:r.d);
      add(hi);add(hi+padding);add(lo-size);add(lo-size-padding);
    }
    return [...set];
  }
  function interiorCandidates(wing,spec,paired,state,booths=false) {
    const all=[], ob=state.blocks.map(b=>b.r).concat(state.paths);
    for(const f of paired?['north','east']:['north','south','east','west']) {
      const alongX=vertical(f);
      for(const n of booths?[4,3,2]:[3,2]) {
        const len=n*spec.cell, dep=spec.depth*(paired?2:1);
        const w=alongX?len:dep,d=alongX?dep:len;
        const xs=anchors(wing.w,w,w+spec.p,spec.p,ob,'x');
        const ys=anchors(wing.d,d,d+spec.p,spec.p,ob,'y');
        for(const x of xs) for(const y of ys) {
          const r=rect(x,y,w,d);
          if (state.occupied.blocked(r) || state.reserved.blocked(r)) continue;
          // A central booth bank keeps a passage-width setback on the outer
          // edges and protects the depth needed by desks at measured windows.
          if(booths && (wing.w-right(r)<spec.p-eps || r.y<spec.p-eps ||
            wing.d-top(r)<spec.p-eps || nearWindow(r,wing,spec.depth+spec.p)))continue;
          all.push(createBlock(r,f,n,booths?'V':'B',paired));
        }
      }
    }
    // Keep side edges and rear windows available. Start the islands by the main
    // aisle, leaving room for the next island at the other end of the wing.
    const distanceToMiddle=r=>Math.abs(r.x+r.w/2-wing.w/2)+Math.abs(r.y+r.d/2-wing.d/2);
    all.sort((a,b)=>b.n-a.n || (booths?distanceToMiddle(a.r)-distanceToMiddle(b.r):0) || a.r.x-b.r.x ||
      Math.min(a.r.y,wing.d-top(a.r))-Math.min(b.r.y,wing.d-top(b.r)) ||
      (Number(vertical(b.f))-Number(vertical(a.f))) || a.r.y-b.r.y);
    return all;
  }

  function approaches(b,spec) {
    const {r}=b,p=spec.p;
    function lane(f) {
      if(f==='north') return rect(r.x,r.y-p,r.w,p);
      if(f==='south') return rect(r.x,top(r),r.w,p);
      if(f==='east') return rect(r.x-p,r.y,p,r.d);
      return rect(right(r),r.y,p,r.d);
    }
    return b.paired?[lane(b.f),lane(opposite[b.f])]:[lane(b.f)];
  }
  function portal(a,b,p) {
    const r=intersection(a,b);
    return (r.w>=p-eps && r.d>=-eps) || (r.d>=p-eps && r.w>=-eps);
  }

  // Every new lane either reaches the aisle directly or joins a previously
  // connected lane along a portal wide enough for the configured passage.
  function getRoutes(b,wing,spec,state) {
    const {r}=b,p=spec.p;
    if (!bounded(r,wing.w,wing.d) || state.occupied.blocked(r) || state.reserved.blocked(r)) return null;
    const lanes=approaches(b,spec), accepted=[];
    for(const lane of lanes) {
      if(!bounded(lane,wing.w,wing.d,-spec.aisleW) || state.occupied.blocked(lane))return null;
      const routes=state.paths.concat(accepted);
      const connects=lane.x<=eps || routes.some(other=>portal(lane,other,p));
      if(connects) { accepted.push(lane);continue; }
      const candidates=[];
      if(vertical(b.f)) candidates.push(rect(0,lane.y,right(lane),p));
      else {
        // If the island itself lies between the chair and the main aisle,
        // its outer chair lane can turn around either end of the bank.
        for(const y of [lane.y,top(lane)-p,lane.y-p,top(lane),...routes.map(a=>a.y)]) {
          const cross=rect(0,y,right(lane),p);
          if(portal(lane,cross,p)) candidates.push(cross);
        }
      }
      const usable=candidates.filter(c=>bounded(c,wing.w,wing.d) && !overlap(c,r) && !state.occupied.blocked(c));
      if(!usable.length)return null;
      function newArea(c){return area(c)-routes.reduce((sum,a)=>{const i=intersection(a,c);return sum+Math.max(0,i.w)*Math.max(0,i.d);},0);}
      usable.sort((a,b)=>newArea(a)-newArea(b));
      accepted.push(lane,usable[0]);
    }
    if(b.type==='V' && b.paired) {
      // Full-height cabinets cannot be walked through. Reserve a continuous
      // end passage between the two outward-facing rows in addition to both
      // operating aisles. It may share an existing passage or the main aisle.
      const ends=vertical(b.f)
        ? [rect(r.x-p,r.y-p,p,r.d+2*p),rect(right(r),r.y-p,p,r.d+2*p)]
        : [rect(r.x-p,r.y-p,r.w+2*p,p),rect(r.x-p,top(r),r.w+2*p,p)];
      const turn=ends.find(e=>bounded(e,wing.w,wing.d,-spec.aisleW) && !state.occupied.blocked(e));
      if(!turn)return null;
      accepted.push(turn);
    }
    return accepted;
  }
  function pack(wing,spec,order,vip,pre) {
    const step=Math.max(1,spec.cell,spec.p);
    const state={blocks:[],paths:[],occupied:spatialIndex(step),reserved:spatialIndex(step)};
    const bounds=rect(0,0,wing.w,wing.d);
    for(const phase of order) {
      const list=phase==='A'||phase==='V'?pre[phase]:interiorCandidates(wing,spec,['pair','onePair','booths'].includes(phase),state,phase==='booths');
      if(spec.quietCost && (phase==='booths'||phase==='V')){
        const value=new Map(list.map(b=>[b,b.capacity-spec.quietCost(wing.rect(b.r))]));
        list.sort((a,b)=>value.get(b)-value.get(a));
      }
      const windows=state.blocks.filter(b=>b.type==='A');
      if(windows.length && ['pair','onePair','single'].includes(phase)){
        const penalty=new Map(list.map(b=>[b,windows.reduce((sum,w)=>sum+exposedFrontage(w,[b],spec),0)]));
        list.sort((a,b)=>penalty.get(a)-penalty.get(b));
      }
      let vRuns=0;
      for(const block of list) {
        if(phase==='onePair' && block.n<2)continue;
        const paths=getRoutes(block,wing,spec,state);
        if(!paths)continue;
        state.blocks.push(block);state.occupied.add(block.r);
        for(const path of paths) {
          const clipped=intersection(path,bounds);
          if(clipped.w>eps && clipped.d>eps) {state.paths.push(clipped);state.reserved.add(clipped);}
        }
        // Select one coherent central bank in this wing before offering the
        // remaining unconstrained space to B islands and perimeter seats.
        if(phase==='booths' || phase==='onePair' || (phase==='V' && ++vRuns>=(vip?3:1)))break;
      }
    }
    return state;
  }
  function counts(blocks,spec) {
    const result={A:0,B:0,V:0,pairs:0,booths:0,bIslands:0,opposed:0};
    for(const b of blocks) {
      result[b.type]+=b.capacity;
      if(b.type==='A')result.opposed+=exposedFrontage(b,blocks,spec);
      if(b.paired && b.type==='B')result.pairs+=b.capacity;
      if(b.paired && b.type==='V')result.booths+=b.capacity;
      if(b.paired && b.type==='B' && b.n>=2)result.bIslands++;
    }
    return result;
  }
  function score(c,vip) {
    // A measured window and a usable facing pair are design features in their
    // own right. A few extra isolated seats should not erase either pattern.
    return 1.5*(c.A+c.B+c.V) + Math.min(14,c.A)*2.15 + c.pairs*.5 - c.opposed*1.5 +
      (c.A?15:0)+(c.pairs?8:0)+(c.V?9:0) + Math.min(vip?24:4,c.V)*(vip?3.5:.65) +
      (vip && c.booths ? 10+Math.min(8,c.booths)+(c.pairs?8:0) : 0);
  }
  function groupSeats(b,spec) {
    const points=[],v=vertical(b.f), r=b.r;
    const lines=b.paired?[b.f,opposite[b.f]]:[b.f];
    for(const f of lines) for(let i=0;i<b.n;i++) {
      const t=(i+.5)*spec.cell;
      const x=v?r.x+t:b.paired?r.x+r.w/2:f==='east'?right(r):r.x;
      const y=!v?r.y+t:b.paired?r.y+r.d/2:f==='north'?top(r):r.y;
      points.push({x,y,f});
    }
    return points;
  }
  // Compare continuous banks at either end of each wing. The remaining
  // rectangle stays adjacent to the main aisle. Keep measured window frontage
  // and enough clear space for a two-by-two island wherever possible.
  function roomBanks(plan,params,bays,roomW,roomD,cell,depth,roomCost) {
    const target=params.roomCount, p=params.rowPassage, bankD=roomD+p;
    const intervals=wallIntervals(plan);
    function resources(bay) {
      const wing=wingFor(bay,params,intervals);
      let windowSeats=0,frontage=0;
      for(const wall of wing.walls.filter(w=>w.isWindow)) {
        const normal=vertical(wall.f)?wing.d:wing.w;
        const clearance=vertical(wall.f)?p:Math.max(0,p-params.aisleW);
        if(normal<depth+clearance-eps)continue;
        const span=wall.hi-wall.lo;
        windowSeats+=Math.floor((span+eps)/cell);
        frontage+=span;
      }
      const bands=(v,pitch)=>Math.max(0,Math.floor((v+eps)/pitch));
      const across=bands(wing.w,2*cell)*bands(wing.d-p,2*depth+p);
      const along=bands(wing.w+Math.min(p,params.aisleW)-p,2*depth+p)*bands(wing.d,2*cell+p);
      return {windowSeats,frontage,islands:Math.max(across,along)};
    }
    let dp=new Map([[0,{cost:0,banks:[]}]]);
    for(const bay of bays) {
      const capacity=Math.floor((bay.w+eps)/roomW);
      const max=capacity*Math.floor((bay.back-bay.front+eps)/bankD);
      const before=resources(bay), options=[{count:0,cost:0,bay,near:false}];
      for(let n=1;n<=Math.min(max,target);n++) {
        const used=Math.ceil(n/capacity)*bankD;
        for(const near of [false,true]) {
          const after=resources({...bay,front:bay.front+(near?used:0),back:bay.back-(near?0:used)});
          const wing={x:bay.x,y:near?bay.front:bay.back-used,w:bay.w,d:used};
          const cost=(before.windowSeats-after.windowSeats)*25+(before.frontage-after.frontage)*.7+
            (before.islands-after.islands)*2.5+used*bay.w*.12+(roomCost?.(wing)||0);
          options.push({count:n,cost,bay,near});
        }
      }
      const next=new Map();
      for(const [already,state] of dp) for(const opt of options) {
        const n=already+opt.count,cost=state.cost+opt.cost;
        if(n<=target && (!next.has(n) || cost<next.get(n).cost-eps)) {
          next.set(n,{cost,banks:opt.count?[...state.banks,opt]:state.banks});
        }
      }
      dp=next;
    }
    const usable=Math.max(...dp.keys());
    return dp.get(usable).banks;
  }
  // A dense bank alternates the direction of consecutive rows. A back-to-back
  // seam costs no aisle; two occupied chair backs can share one full passage.
  function bankProfile(rows,firstUp,spec,creditLow=0,creditHigh=0) {
    const solids=[],lanes=[];
    let pos=0;
    const lastUp=rows%2 ? firstUp : !firstUp;
    const lane=(width,low=false,high=false)=>{
      if(width>eps)lanes.push({lo:pos,size:width,low,high});
      pos+=width;
    };
    if(firstUp)lane(Math.max(0,spec.p-creditLow),true);
    for(let i=0;i<rows;i++) {
      const up=i%2 ? !firstUp : firstUp;
      solids.push({lo:pos,up});
      pos+=spec.depth;
      if(!up && i+1<rows)lane(spec.p);
    }
    if(!lastUp)lane(Math.max(0,spec.p-creditHigh),false,true);
    return {solids,lanes,size:pos,firstUp,lastUp};
  }
  const seatsAlong=(length,cell)=>Math.max(0,Math.floor((length+eps)/cell));
  function profiles(length,spec,low,high,all=false) {
    const result=[];
    for (const up of [false,true]) {
      const fits=[];
      for(let n=1;n<=seatsAlong(length,spec.depth);n++) {
        const b=bankProfile(n,up,spec,low,high);
        if(b.size>length+eps)break;
        fits.push(b);
      }
      if(all)result.push(...fits);
      else if(fits.length)result.push(fits[fits.length-1]);
    }
    return result;
  }
  function emptyFit() {return {runs:[],paths:[],seats:0};}
  function addRun(fit,x,y,tangent,f,spec) {
    const n=seatsAlong(tangent,spec.cell);
    if(n<2)return;
    fit.runs.push({x,y,tangent,f,n});
    fit.seats+=n;
  }
  function joined(a,b) {
    return {runs:a.runs.concat(b.runs),paths:a.paths.concat(b.paths),seats:a.seats+b.seats};
  }

  // If a row borrows an existing passage at the far end, align its rear
  // with that passage. Any slack at the other borrowed end stays walkable.
  function layAcross(width,y0,y1,bank,low,high,spec,alignHigh=false) {
    const fit=emptyFit(),slack=Math.max(0,y1-y0-bank.size);
    const offset=(!bank.lastUp && high>0) || alignHigh ? slack : 0;
    const y=y0+offset;
    for(const row of bank.solids)addRun(fit,0,y+row.lo,width,row.up?'north':'south',spec);
    for(const l of bank.lanes)fit.paths.push(rect(0,y+l.lo,width,l.size));
    if(offset>eps && bank.firstUp && low>0)fit.paths.push(rect(0,y0,width,offset));
    if(slack-offset>eps && !bank.lastUp && high>0)fit.paths.push(rect(0,y+bank.size,width,slack-offset));
    return fit;
  }
  function externalCross(plan,wing,spec) {
    const b=wing.rect(rect(0,0,wing.w,wing.d)),result={low:0,high:0};
    for(const z of plan.zones) {
      if(z.kind!=='passage' || z.x>b.x+eps || right(z)<right(b)-eps)continue;
      if(Math.abs(top(z)-b.y)<eps)result.low=Math.max(result.low,Math.min(spec.p,z.d));
      if(Math.abs(z.y-top(b))<eps)result.high=Math.max(result.high,Math.min(spec.p,z.d));
    }
    return result;
  }

  // All vertical chair lanes run the length of this region. Only rows crossed
  // by their connector lose seats. In particular, the last row beyond that
  // junction may use the whole length. A lone aisle-facing row needs no cut.
  function layAlong(x0,y0,y1,bank,spec,connectors,allowedExternal,windowSlack) {
    const fit=emptyFit(),length=y1-y0;
    const innerCredit=x0<=eps;
    let reach=0;
    for(const lane of bank.lanes) {
      fit.paths.push(rect(x0+lane.lo,y0,lane.size,length));
      if(!(innerCredit && lane.low))reach=Math.max(reach,lane.lo);
    }
    if(!allowedExternal && !connectors.length && (!innerCredit || reach>eps))return null;
    let cut=null;
    if(!allowedExternal && reach>eps) {
      let best=-1;
      for(const y of connectors) {
        if(y<y0-eps || y+spec.p>y1+eps)continue;
        const before=seatsAlong(y-y0,spec.cell),after=seatsAlong(y1-y-spec.p,spec.cell);
        const count=(before>=2?before:0)+(after>=2?after:0);
        if(count>best){best=count;cut=y;}
      }
      if(cut===null)return null;
      fit.paths.push(rect(x0,cut,reach,spec.p));
    }
    for(const [index,row] of bank.solids.entries()) {
      const facing=row.up?'east':'west';
      let x=x0+row.lo;
      // Float the last window-facing row out to the actual glazing. The
      // extra space is added behind occupied chairs, widening their aisle.
      if(windowSlack>eps && index===bank.solids.length-1) {
        fit.paths.push(rect(x,y0,windowSlack,length));
        x+=windowSlack;
      }
      if(cut!==null && row.lo<reach-eps) {
        addRun(fit,x,y0,cut-y0,facing,spec);
        addRun(fit,x,cut+spec.p,y1-cut-spec.p,facing,spec);
      } else addRun(fit,x,y0,length,facing,spec);
    }
    return fit;
  }
  // Score candidate rows by contiguous pairs before allocating booths and
  // resolving the final wall frontage in the full store coordinate system.
  function windowRow(glass) {
    const n=glass.length;
    if(n<2 || !glass.some(Boolean))return glass.map(()=>null);
    const scores=[Array(n+1).fill(-Infinity),Array(n+1).fill(-Infinity)];
    const steps=[Array(n+1),Array(n+1)];
    scores[0][0]=scores[1][0]=0;
    for(let i=2;i<=n;i++){
      for(const type of [0,1]){
        if(type && !glass[i-1])continue;
        const extend=scores[type][i-1]+type;
        const start=type && !glass[i-2]?-Infinity:scores[1-type][i-2]+2*type;
        scores[type][i]=Math.max(start,extend);steps[type][i]=extend>=start?1:2;
      }
    }
    let i=n,type=Number(scores[1][n]>scores[0][n]);
    const chosen=Array(n).fill(null);
    while(i>0){
      const step=steps[type][i];
      if(type)for(let j=i-step;j<i;j++)chosen[j]=glass[j];
      i-=step;if(step===2)type=1-type;
    }
    return chosen;
  }
  // Choose seat alignment within each run after fixing capacity. Classify a
  // desk as a window seat only when its entire occupied bay faces real glazing.
  function materializeCapacity(fit,wing,spec) {
    const blocks=[];
    let windows=0;
    for(const run of fit.runs) {
      const {f,n}=run, alongX=vertical(f),start=alongX?run.x:run.y;
      const back=alongX?run.y+(f==='north'?spec.depth:0):run.x+(f==='east'?spec.depth:0);
      const bound=f==='north'?wing.d:f==='east'?wing.w:0;
      const matches=Math.abs(back-bound)<eps?wing.walls.filter(w=>w.f===f && w.isWindow):[];
      const slack=Math.max(0,run.tangent-n*spec.cell),offsets=new Set([0,slack]);
      for(const wall of matches)for(const edge of [wall.lo,wall.hi]) {
        const pos=edge-start;
        const rem=pos-Math.floor(pos/spec.cell)*spec.cell;
        if(rem<=slack+eps)offsets.add(clamp(rem,0,slack));
      }
      const getWindow=(j,shift)=>matches.find(w=>start+shift+j*spec.cell>=w.lo-eps && start+shift+(j+1)*spec.cell<=w.hi+eps);
      let first=0,best=-1,selected;
      for(const shift of offsets) {
        const windows=matches.length?windowRow(Array.from({length:n},(_,j)=>getWindow(j,shift))):[];
        const count=windows.filter(Boolean).length;
        if(count>best){best=count;first=shift;selected=windows;}
      }
      windows+=best;
      for(let j=0;j<n;) {
        const wall=selected[j];
        let end=j+1;
        while(end<n && selected[end]===wall)end++;
        const t=start+first+j*spec.cell,len=(end-j)*spec.cell;
        const r=alongX?rect(t,run.y,len,spec.depth):rect(run.x,t,spec.depth,len);
        blocks.push(createBlock(r,f,end-j,wall?'A':'B',false,wall?.edge));
        j=end;
      }
    }
    // Expose aligned opposing rows as true double-sided desk islands. Their
    // positions do not change when the strips are merged for drawing/export.
    const key=(axis,back,start,n)=>[axis,Math.round(back*1e6),Math.round(start*1e6),n].join('/');
    const seams=new Map(),output=[];
    for(const b of blocks) {
      const v=vertical(b.f),r=b.r;
      const back=b.f==='north'?top(r):b.f==='south'?r.y:b.f==='east'?right(r):r.x;
      const id=key(v,back,v?r.x:r.y,b.n), mate=seams.get(id);
      if(b.type==='B' && mate && mate.f===opposite[b.f]) {
        const x=Math.min(mate.r.x,r.x),y=Math.min(mate.r.y,r.y);
        mate.r=rect(x,y,v?r.w:r.w*2,v?r.d*2:r.d);
        mate.paired=true;mate.capacity=2*mate.n;mate.f=v?'north':'east';
        seams.delete(id);
      } else {
        if(b.type==='B')seams.set(id,b);
        output.push(b);
      }
    }
    return {blocks:output,paths:fit.paths,windows,seats:fit.seats};
  }
  function capacityWing(plan,wing,spec) {
    const {w,d}=wing,outer=externalCross(plan,wing,spec),p=spec.p;
    let best={blocks:[],paths:[],windows:0,seats:0};
    let bestScore=0;
    const frontage=Math.min(spec.windowTarget,wing.walls.reduce((sum,w)=>sum+(w.isWindow?Math.floor((w.hi-w.lo+eps)/spec.cell):0),0));
    const windowWeight=Number.isFinite(spec.windowTarget)?3:1;
    // With window seating disabled a long perimeter bank remains usable for
    // immersion desks; there is no reason to split it into shorter rows.
    const glazingFit=n=>spec.windowTarget>0 && Number.isFinite(spec.windowTarget)?-Math.abs(n-spec.windowTarget):n;
    if(spec.windowOnly && frontage && !spec.vipSeats){
      const windows=perimeterCandidates(wing,spec,'A',false);
      const state=pack(wing,spec,['A'],false,{A:windows});
      const seats=state.blocks.reduce((sum,b)=>sum+b.capacity,0);
      best={...state,seats,windows:seats};
    }
    function consider(fit) {
      if(!fit || !fit.seats || !spec.windowOnly && fit.seats+windowWeight*frontage<bestScore-eps)return;
      const state=materializeCapacity(fit,wing,spec);
      if(spec.windowOnly){
        if(state.windows>best.windows || state.windows===best.windows && state.seats>best.seats)best=state;
        return;
      }
      // An explicit window target competes with ordinary capacity. An
      // automatically assigned window place earns its bonus for an independent approach.
      const glass=state.blocks.filter(b=>b.type==='A');
      const exposed=spec.windowTarget===0?0:glass.reduce((sum,w)=>sum+exposedFrontage(w,state.blocks,spec),0);
      const score=state.seats+windowWeight*Math.min(spec.windowTarget,state.windows)-Math.min(spec.windowTarget,exposed);
      if(score>bestScore+eps || Math.abs(score-bestScore)<=eps &&
          (glazingFit(state.windows)>glazingFit(best.windows) || glazingFit(state.windows)===glazingFit(best.windows) && state.seats>best.seats)){
        best=state;bestScore=score;
      }
    }
    function alongOptions(x,y0,y1,low,high,connectors,add) {
      const credit=x<=eps?Math.min(p,spec.aisleW):0;
      const glass=wing.walls.some(s=>s.f==='east' && s.isWindow && s.hi>y0+eps && s.lo<y1-eps);
      // An extra outer lane may require a new cross-passage through the
      // inner rows. A short region can keep more desks with fewer rows.
      for(const b of profiles(w-x,spec,credit,0,true)) {
        const slack=glass && b.lastUp?Math.max(0,w-x-b.size):0;
        const fit=layAlong(x,y0,y1,b,spec,connectors,low>=p-eps || high>=p-eps,slack);
        if(fit)add(fit);
      }
    }
    for(const b of profiles(d,spec,outer.low,outer.high)) {
      consider(layAcross(w,0,d,b,outer.low,outer.high,spec));
      consider(layAcross(w,0,d,b,outer.low,outer.high,spec,true));
    }
    alongOptions(0,0,d,outer.low,outer.high,[0,d-p],consider);
    // Mixed lengthwise zones. A full transverse passage at the join also
    // serves as the connector for every rotated lane in the second zone.
    for(const fromHigh of [false,true]) {
      const low=fromHigh?0:outer.low,high=fromHigh?outer.high:0;
      for(const b of profiles(d,spec,low,high,true)) {
        const y0=fromHigh?d-b.size:0,y1=y0+b.size;
        const h=layAcross(w,y0,y1,b,low,high,spec);
        const a=fromHigh?0:y1,z=fromHigh?y0:d;
        if(z-a<spec.cell-eps || !h.seats)continue;
        const seam=fromHigh?b.firstUp:!b.lastUp;
        alongOptions(0,a,z,fromHigh?outer.low:seam?p:0,fromHigh?(seam?p:0):outer.high,
          [a,z-p],v=>consider(joined(h,v)));
      }
    }
    // Across-the-wing splits. Open a cross-connection into the outer vertical
    // bank from an actual transverse aisle, preserving its full clear width.
    for(let n=2;n*spec.cell+spec.depth<=w+eps;n++) {
      const x=n*spec.cell;
      for(const b of profiles(d,spec,outer.low,outer.high)) {
        const h=layAcross(x,0,d,b,outer.low,outer.high,spec);
        const joins=h.paths.filter(path=>path.d>=p-eps).map(path=>path.y);
        alongOptions(x,0,d,outer.low,outer.high,joins,v=>consider(joined(h,v)));
      }
    }
    return best;
  }
  function generate(plan,params,bays,cell,depth,workstation,zone,quietCost) {
    const targets=params.openSeatTargets;
    const spec={cell,depth,p:params.rowPassage,aisleW:params.aisleW,quietCost,
      windowTarget:targets?.A??Infinity,windowOnly:targets?.B===0 && targets.A!==0,vipSeats:params.vipSeats};
    const vip=params.layoutPriority==='vip';
    const intervals=wallIntervals(plan),wings=bays.filter(b=>b.w>eps&&b.back-b.front>eps).map(b=>wingFor(b,params,intervals));
    let best=[];
    if(params.layoutMode==='capacity') {
      best=wings.map(wing=>capacityWing(plan,wing,spec));
    } else {
      const options=wings.map(wing=>{
        const pre={A:perimeterCandidates(wing,spec,'A',vip),V:perimeterCandidates(wing,spec,'V',vip)};
        const orders=[['A','V','pair','single'],['A','pair','V','single'],['pair','A','V','single'],['V','pair','A','single']];
        if(vip) orders.push(['A','booths','pair','V','single'],['A','booths','V','pair','single'],
          ['booths','A','V','pair','single'],['A','onePair','booths','pair','V','single']);
        const solutions=[];
        const seen=new Set();
        for(const full of orders) {
          const order=full.filter(phase=>!pre[phase] || pre[phase].length);
          if(seen.has(order.join()))continue;
          seen.add(order.join());
          const s=pack(wing,spec,order,vip,pre), c=counts(s.blocks,spec);
          if(!solutions.some(v=>Object.keys(c).every(key=>v.c[key]===c[key])))solutions.push({s,c});
        }
        return solutions;
      });
      const canKeepWindows=options.some(solutions=>solutions.some(o=>o.c.A));
      const canKeepBIsland=options.some(solutions=>solutions.some(o=>o.c.bIslands));
      let bestScore=-Infinity;
      function choose(i,selected,counts) {
        if(i===wings.length) {
          // Adding a full-height interior bank must not displace every available
          // window seat or the last viable immersion island. Use wall booths on
          // a tighter floor when these uses cannot coexist.
          if(counts.booths && ((canKeepWindows && !counts.A) || (canKeepBIsland && !counts.bIslands)))return;
          const value=score(counts,vip);
          if(value>bestScore){bestScore=value;best=[...selected];}
          return;
        }
        for(const sol of options[i])choose(i+1,[...selected,sol.s],{A:counts.A+sol.c.A,B:counts.B+sol.c.B,V:counts.V+sol.c.V,pairs:counts.pairs+sol.c.pairs,booths:counts.booths+sol.c.booths,bIslands:counts.bIslands+sol.c.bIslands,opposed:counts.opposed+sol.c.opposed});
      }
      choose(0,[],{A:0,B:0,V:0,pairs:0,booths:0,bIslands:0,opposed:0});
    }
    plan.seatBlocks=plan.seatBlocks||[];
    for(const [i,s] of best.entries()) {
      const wing=wings[i];
      for(const b of s.blocks) {
        const world=wing.rect(b.r), groups=[];
        for(const item of groupSeats(b,spec)) {
          const face=wing.face(item.f),[fx,fy]=vectors[face],[bx,by]=wing.toWorld(item.x,item.y);
          groups.push(workstation(bx-fx*params.deskD,by-fy*params.deskD,false,face,b.type));
        }
        const data={...world,type:b.type,rows:b.paired?2:1,columns:b.n,seatGroups:groups};
        if(b.edge!==undefined)data.wallEdge=b.edge;
        plan.seatBlocks.push(data);
        zone('study',b.type==='A'?'临窗工位':b.type==='V'?(b.paired?'双排帘厢岛':'靠墙帘厢'):b.paired?'对坐自习岛':'开放自习组',world.x,world.y,world.w,world.d);
      }
      // Rectangular lanes can be shared. Emit their disjoint union so floor
      // area, exported outlines and downstream collision checks stay consistent.
      const emitted=[];
      for(const path of s.paths) {
        let pieces=[path];
        for(const other of emitted) pieces=pieces.flatMap(piece=>subtract(piece,other));
        emitted.push(...pieces);
      }
      for(const p of emitted) {const r=wing.rect(p);zone('passage','座后通道',r.x,r.y,r.w,r.d);}
    }
  }
  const api=Object.freeze({generate,roomBanks,windowRow,wallIntervals});
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.PlannerReferenceLayout=api;
})(typeof globalThis==='undefined'?window:globalThis);
