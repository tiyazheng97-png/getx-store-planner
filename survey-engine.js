// Survey coordinates are metres. The entrance edge defines local +x and its
// inward normal defines +y. Directed original edge indices are preserved.
(function(root) {
  'use strict';
  const motion=typeof module!=='undefined' && module.exports?require('./chair-motion.js'):root.PlannerChairMotion;
  const eps=1e-7, clean=v=>Math.round(v*1e6)/1e6;
  const near=(a,b)=>Math.abs(a-b)<=eps;
  const right=r=>r.x+r.w, top=r=>r.y+r.d;
  const finite=v=>Number.isFinite(v)&&Math.abs(v)<=1e8;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
  const sides=['south','east','north','west'];
  const pt=(x,y)=>({x:clean(x),y:clean(y)});
  const overlap=(a,b,c,d)=>Math.min(b,d)-Math.max(a,c);
  const samePoint=(a,b)=>near(a.x,b.x)&&near(a.y,b.y);
  const rectOverlap=(a,b)=>overlap(a.x,right(a),b.x,right(b))>eps && overlap(a.y,top(a),b.y,top(b))>eps;

  function validateRing(points) {
    const edges=points.map((a,i)=>{const b=points[(i+1)%points.length];return {a,b,
      xmin:Math.min(a.x,b.x),xmax:Math.max(a.x,b.x),ymin:Math.min(a.y,b.y),ymax:Math.max(a.y,b.y)};});
    for(const [i,e] of edges.entries()) {
      if(near(e.a.x,e.b.x)===near(e.a.y,e.b.y))return '轮廓含斜边或零长边，请将墙线水平或垂直对齐。';
      for(let j=0;j<i;j++) {
        const f=edges[j],dx=overlap(e.xmin,e.xmax,f.xmin,f.xmax),dy=overlap(e.ymin,e.ymax,f.ymin,f.ymax);
        const adjacent=j===i-1 || (i===edges.length-1 && j===0);
        if(dx>=-eps && dy>=-eps && (!adjacent || dx>eps || dy>eps))return '轮廓墙线交叉、回折或自接触，请提供单个简单闭合外环。';
      }
    }
    return '';
  }
  const extents=(points,key)=>[Math.min(...points.map(p=>p[key])),Math.max(...points.map(p=>p[key]))];
  function spansAt(points,y) {
    const cuts=[];
    points.forEach((a,i)=>{
      const b=points[(i+1)%points.length];
      if((a.y<y && y<b.y) || (b.y<y && y<a.y))cuts.push(a.x);
    });
    cuts.sort((a,b)=>a-b);
    const spans=[];
    for(let i=0;i<cuts.length;i+=2)spans.push([cuts[i],cuts[i+1]]);
    return spans;
  }
  function rectTransform(r,fn) {
    const a=fn(r.x,r.y),b=fn(right(r),top(r));
    return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:clean(Math.abs(a.x-b.x)),d:clean(Math.abs(a.y-b.y))};
  }

  // Partition the exact free space at every outline/obstacle event. Merge
  // unchanged intervals across events elsewhere on the floor.
  function freeCells(outline,obstacles) {
    const ys=[...new Set([...outline.map(p=>p.y),...obstacles.flatMap(o=>[o.y,clean(top(o))]),0])].sort((a,b)=>a-b);
    const cells=[];let previous=new Map();
    for(let i=1;i<ys.length;i++) {
      const y=ys[i-1],end=ys[i],mid=(y+end)/2;
      const spans=spansAt(outline,mid);
      const blockers=obstacles.filter(o=>o.y<mid&&mid<top(o)).sort((a,b)=>a.x-b.x);
      for(const o of blockers) {
        if(!spans.some(([a,b])=>o.x>=a-eps && right(o)<=b+eps))return {error:'障碍物“'+o.label+'”跨出实测轮廓。'};
      }
      const next=new Map();
      function put(lo,hi) {
        if(hi-lo<=eps)return;
        const key=clean(lo)+'/'+clean(hi);
        let cell=previous.get(key);
        if(cell)cell.d=clean(end-cell.y);
        else {cell={x:lo,y,w:clean(hi-lo),d:clean(end-y),cuts:[]};cells.push(cell);}
        next.set(key,cell);
      }
      for(const [lo,hi] of spans) {
        let x=lo;
        for(const o of blockers)if(o.x>=lo-eps && right(o)<=hi+eps){put(x,o.x);x=Math.max(x,right(o));}
        put(x,hi);
      }
      previous=next;
    }
    return {cells};
  }
  function route(cells,door,aisleW,preferred,sideEntry=false,trunkOnly=false) {
    const center=sideEntry?door.y-door.w/2:door.x+door.w/2;
    const root=cells.find(c=>c.w>=aisleW-eps && (sideEntry
      ? near(c.x,door.x) && c.y<=center+eps && top(c)>=center-eps && c.d>=aisleW-eps
      : near(c.y,door.y) && c.x<=center+eps && right(c)>=center-eps));
    if(!root)return {error:'实测入口内侧被障碍、凹角或窄段阻断，当前主道净宽无法起步。'};
    const doorway=sideEntry?clamp(center-aisleW/2,root.y,top(root)-aisleW):clamp(center-aisleW/2,root.x,right(root)-aisleW);
    const doorStart=sideEntry?door.y-door.w:door.x;
    if(overlap(doorway,doorway+aisleW,doorStart,doorStart+door.w)<Math.min(aisleW,door.w)-eps)
      return {error:'实测门洞内侧没有可接通主道的完整开口，请核对门旁障碍。'};
    const track=sideEntry?clamp(preferred??root.x,root.x,right(root)-aisleW):
      preferred==null || root.d<aisleW-eps?doorway:clamp(preferred,root.x,right(root)-aisleW);
    function turn(c,x,other,y) {
      if(Math.abs(x-other)>eps)c.cuts.push({side:other<x?'left':'right',lo:y,hi:y+aisleW,limit:other<x?other:other+aisleW});
    }
    if(sideEntry)turn(root,track,door.x,doorway);
    else turn(root,track,doorway,root.y);
    const active=[root],placed=new Map([[root,track]]),parents=new Map();
    for(let i=0;i<active.length;i++) {
      const a=active[i],ax=placed.get(a);
      const neighbors=[];
      for(const b of cells) {
        if(placed.has(b))continue;
        const ahead=near(top(a),b.y),behind=near(a.y,top(b));
        if(!ahead&&!behind)continue;
        const lo=Math.max(a.x,b.x),hi=Math.min(right(a),right(b));
        if(hi-lo<aisleW-eps)continue;
        let bx=clamp(preferred??ax,lo,hi-aisleW);
        if(a.d<aisleW-eps)bx=clamp(ax,lo,hi-aisleW);
        const shift=Math.abs(bx-ax);
        // Reserve a square-width turn on the parent's side before moving
        // laterally. Thin slices may still extend a straight passage.
        if(shift>eps && a.d<aisleW-eps)continue;
        neighbors.push({b,bx,shift,y:ahead?top(a)-aisleW:a.y});
      }
      neighbors.sort((a,b)=>a.shift-b.shift);
      for(const item of neighbors) {
        const {b,bx,shift,y}=item;
        placed.set(b,bx);active.push(b);
        parents.set(b,{a,ax,bx,y,shift});
      }
    }
    let routed=active;
    if(trunkOnly) {
      const keep=new Set([root]);
      for(let c of active)if(c.x<=preferred+eps && right(c)>=preferred+aisleW-eps) {
        while(c && !keep.has(c)){keep.add(c);c=parents.get(c)?.a;}
      }
      routed=active.filter(c=>keep.has(c));
    }
    const included=new Set(routed);
    for(const b of routed) {
      const link=parents.get(b);
      if(link?.shift>eps)turn(link.a,link.ax,link.bx,link.y);
    }
    const aisles=[],passages=[],bays=[];
    for(const c of routed) {
      const x=placed.get(c);
      aisles.push({x,y:c.y,w:aisleW,d:c.d});
      for(const side of ['left','right']) {
        const start=side==='left'?c.x:x+aisleW,end=side==='left'?x:right(c);
        if(end-start<=eps)continue;
        const cuts=c.cuts.filter(r=>r.side===side);
        const ys=[...new Set([c.y,top(c),...cuts.flatMap(r=>[r.lo,r.hi])].map(clean))].sort((a,b)=>a-b);
        for(let i=1;i<ys.length;i++) {
          const lo=ys[i-1],hi=ys[i],mid=(lo+hi)/2;
          const crossing=cuts.filter(r=>r.lo<mid && mid<r.hi);
          let left=start,right=end,axis=x;
          if(crossing.length) {
            const stop=side==='left'?Math.min(...crossing.map(r=>r.limit)):Math.max(...crossing.map(r=>r.limit));
            const from=side==='left'?stop:start,to=side==='left'?end:stop;
            passages.push({x:from,y:lo,w:to-from,d:hi-lo});
            if(side==='left'){right=stop;axis=stop;}else{left=stop;axis=stop-aisleW;}
          }
          if(right-left>eps)bays.push({side,x:clean(left),w:clean(right-left),front:lo,back:hi,aisleX:clean(axis)});
        }
      }
    }
    // A change on the opposite side of a corridor need not break a bank of
    // desks or a room. Join identical wings across that artificial slice.
    const bankMap=new Map(),joined=[];
    for(const b of bays.sort((a,b)=>a.front-b.front)) {
      const key=[b.side,b.x,b.w,b.aisleX].join('/'),previous=bankMap.get(key);
      if(previous && near(previous.back,b.front))previous.back=b.back;
      else {joined.push(b);bankMap.set(key,b);}
    }
    const aislesByX=new Map(),continuous=[];
    for(const r of aisles.sort((a,b)=>a.y-b.y)){
      const k=clean(r.x),last=aislesByX.get(k);
      if(last&&near(top(last),r.y))last.d=clean(top(r)-last.y);
      else {continuous.push(r);aislesByX.set(k,r);}
    }
    const unplanned=cells.filter(c=>!included.has(c)).map(({x,y,w,d})=>({x,y,w,d}));
    return {aisles:continuous,passages,bays:joined,unplanned,track};
  }
  // Across a small change in wall depth there can still be a long continuous
  // rectangular bank alongside the same aisle. Compare cropping its outer
  // edge with cutting every row at the wall event. Only true inside space is
  // ever assigned to the longer bank. Other route trials retain the recesses.
  function continuousBanks(route,params) {
    const p=Number(params.rowPassage),{depth,cell}=motion.openDimensions(params);
    if(![p,depth,cell].every(Number.isFinite) || p<.3 || depth<.3 || cell<.4)return null;
    const bins=new Map(),bays=[],residual=[];
    for(const b of route.bays) {
      const id=b.side+'/'+b.aisleX;
      if(!bins.has(id))bins.set(id,[]);
      bins.get(id).push(b);
    }
    const slots=(length,pitch)=>Math.max(0,Math.floor((length+eps)/pitch));
    function score(w,d) {
      let across=0,along=0;
      for(let n=1;n*depth+Math.ceil(n/2)*p<=d+eps;n++)across=n*slots(w,cell);
      for(let n=1;n*depth+Math.floor(n/2)*p<=w+eps;n++) {
        const full=slots(d,cell),cut=slots(d-p,cell);
        along=Math.max(along,n===1?full:(n-1)*cut+full);
      }
      // A room fits the same depth even when a short leftover cannot form a
      // useful separate desk bank. Keep that contiguous frontage available.
      return Math.max(across,along)+.025*w*d;
    }
    function partition(list) {
      const count=list.length,dp=Array(count+1).fill(-Infinity),prev=[],width=[];
      dp[0]=0;
      for(let i=0;i<count;i++) {
        let w=Infinity;
        for(let j=i;j<count;j++) {
          w=Math.min(w,list[j].w);
          const s=dp[i]+score(w,list[j].back-list[i].front);
          if(s>=dp[j+1]-eps){dp[j+1]=s;prev[j+1]=i;width[j+1]=w;}
        }
      }
      for(let j=count;j>0;) {
        const i=prev[j],b=list[i],w=width[j],x=b.side==='left'?b.aisleX-w:b.x;
        bays.push({...b,x:clean(x),w,back:list[j-1].back});
        for(const z of list.slice(i,j))if(z.w>w+eps)
          residual.push({x:z.side==='left'?z.x:x+w,y:z.front,w:z.w-w,d:z.back-z.front});
        j=i;
      }
    }
    for(const bin of bins.values()){
      const list=bin.sort((a,b)=>a.front-b.front);
      let i=0;
      for(let j=1;j<=list.length;j++)if(j===list.length||!near(list[j].front,list[j-1].back)){partition(list.slice(i,j));i=j;}
    }
    return residual.length?{...route,bays,unplanned:[...route.unplanned,...residual]}:null;
  }
  function intersectRanges(left,right) {
    const joined=[];
    for(const a of left)for(const b of right) {
      const lo=Math.max(a[0],b[0]),hi=Math.min(a[1],b[1]);if(hi>lo+eps)joined.push([lo,hi]);
    }
    return joined;
  }
  // Whole intervals of x for which every point of a finite-depth strip is
  // inside the measured floor and outside a structural exclusion.
  function clearStrip(frame,lo,hi) {
    const blocked=frame.blocks.concat(frame.fixedPockets||[]);
    const cuts=[...new Set([lo,hi,...frame.fp.map(v=>v.y),...blocked.flatMap(b=>[b.y,top(b)])]
      .filter(y=>y>=lo-eps&&y<=hi+eps))].sort((a,b)=>a-b);
    let intervals=null;
    for(let i=1;i<cuts.length;i++) {
      if(cuts[i]-cuts[i-1]<eps)continue;
      const mid=(cuts[i]+cuts[i-1])/2;let span=spansAt(frame.fp,mid);
      for(const o of blocked)if(o.y<mid&&top(o)>mid)span=span.flatMap(([a,b])=>{
        if(right(o)<=a+eps||o.x>=b-eps)return [[a,b]];
        return [[a,Math.min(b,o.x)],[Math.max(a,right(o)),b]].filter(v=>v[1]-v[0]>eps);
      });
      intervals=intervals===null?span:intersectRanges(intervals,span);
    }
    return intervals||[];
  }

  function faceRect(first, second, third) {
    const xs=[first.x,second.x,third.x],ys=[first.y,second.y,third.y];
    const x=Math.min(...xs),y=Math.min(...ys);
    return {x,y,w:clean(Math.max(...xs)-x),d:clean(Math.max(...ys)-y)};
  }

  // Split an exterior recess at the two returns that meet the main floor.
  // A face with glazing is kept available for the window desks.
  function roomPockets(frame) {
    const {fp,entrance,windows,area}=frame, pockets=[];
    for(let i=0;i<fp.length;i++){
      const a=fp[(i+fp.length-1)%fp.length],b=fp[i];
      const c=fp[(i+1)%fp.length],d=fp[(i+2)%fp.length];
      const horizontal=near(b.y,c.y);
      if(horizontal ? !near(a.y,d.y) : !near(a.x,d.x))continue;
      const region=faceRect(b,c,a), roomArea=region.w*region.d;
      if(Math.min(region.w,region.d)<1.45 || roomArea>Math.min(38,area*.37))continue;
      const mouth=horizontal?a.y:a.x;
      const side=horizontal?(mouth>b.y?'north':'south'):(mouth>b.x?'east':'west');
      const inward=horizontal?Math.sign(a.y-b.y):Math.sign(a.x-b.x);
      const opening=horizontal?
        {x:region.x+region.w/2,y:mouth+inward*.025}:{x:mouth+inward*.025,y:region.y+region.d/2};
      if(!spansAt(fp,opening.y).some(([left,stop])=>opening.x>left+eps && opening.x<stop-eps))continue;
      if(!clearStrip({fp,blocks:[]},region.y,top(region)).some(([left,stop])=>left<=region.x+eps && stop>=right(region)-eps))continue;
      if(windows.some(w=>[i,(i+1)%fp.length,(i+fp.length-1)%fp.length].includes(w.edge)))continue;
      const doorPoint=frame.turn!==frame.doorTurn?
        {x:entrance.x,y:entrance.y-entrance.w/2}:{x:entrance.x+entrance.w/2,y:entrance.y};
      if(doorPoint.x>=region.x-eps && doorPoint.x<=right(region)+eps && doorPoint.y>=region.y-eps && doorPoint.y<=top(region)+eps){
        // Keep the foyer in a larger entrance wing available for circulation.
        // A narrow entry niche is never a reasonable room site by itself.
        if(roomArea<12)continue;
      }
      pockets.push({...region,doorSide:side});
    }
    return pockets;
  }

  function roomPocketCost(frame,rect) {
    if(!frame?.roomPockets?.length)return 0;
    const area=rect.w*rect.d;
    if(area<=eps)return 0;
    const fraction=Math.max(...frame.roomPockets.map(p=>
      Math.max(0,overlap(rect.x,right(rect),p.x,right(p)))*
      Math.max(0,overlap(rect.y,top(rect),p.y,top(p)))/area));
    return 7 * (1 - fraction);
  }

  function enclosedPockets(frame,params) {
    const walls=frame.blocks.filter(b=>b.fixtureKind==='partition');
    if(!walls.length)return [];
    const node=typeof module!=='undefined'&&module.exports;
    const doors=node?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
    const known=doors.boundaries(frame.fp,walls,Math.min(params.height,1.8));
    const free=freeCells(frame.fp,walls);
    if(free.error)return [];
    const results=[];
    for(const {cuts,...room} of free.cells){
      const {x,y,w,d}=room;
      if(Math.min(w,d)<1.3 || w*d>Math.min(24,frame.area*.35))continue;
      const hasWindow=frame.windows.some(win=>{
        const a=frame.fp[win.edge],b=frame.fp[(win.edge+1)%frame.fp.length];
        if(!a||!b)return false;
        return near(a.x,b.x)
          ? (near(a.x,x)||near(a.x,right(room))) && overlap(y,top(room),Math.min(a.y,b.y),Math.max(a.y,b.y))>eps
          : (near(a.y,y)||near(a.y,top(room))) && overlap(x,right(room),Math.min(a.x,b.x),Math.max(a.x,b.x))>eps;
      });
      if(hasWindow)continue;
      const sideInfo=[['south',y,x,w],['east',right(room),y,d],['north',top(room),x,w],['west',x,y,d]];
      const openings=[];
      for(const [side,at,lo,span] of sideInfo){
        let gaps=[[lo,lo+span]];
        for(const closed of known[side])if(near(at,closed.at))
          gaps=gaps.flatMap(([a,b])=>[[a,Math.min(b,closed.lo)],[Math.max(a,closed.hi),b]].filter(([a,b])=>b-a>eps));
        for(const [a,b] of gaps)openings.push({side,offset:clean(a-lo),width:clean(b-a)});
      }
      if(openings.length!==1)continue;
      const [{side,offset,width}]=openings;
      // A single doorway may be narrower than a public aisle. A fully open
      // side is just a recess, so its furniture stays available to the trial.
      if(width<.45+doors.doorAllowance-eps || width>Math.min(w,d)-.16 || width>1.6)continue;
      const axis=side==='south'||side==='north'?'d':'w';
      const opposite=rect=>side==='south'?top(rect):side==='north'?rect.y:side==='west'?right(rect):rect.x;
      const dividing=walls.filter(b=>near(opposite(b),sideInfo.find(([s])=>s===side)[1]));
      const wall=dividing.length?Math.max(...dividing.map(b=>b[axis])):.08;
      results.push({...room,doorSide:side,opening:{offset,width,wall},label:'图纸隔墙包间'});
    }
    return results;
  }

  function transformPocket(p,transform,turn) {
    const r=rectTransform(p,transform), horizontal=p.doorSide==='south'||p.doorSide==='north';
    const x=horizontal?p.x+p.opening.offset:p.doorSide==='east'?right(p):p.x;
    const y=horizontal?p.doorSide==='north'?top(p):p.y:p.y+p.opening.offset;
    const a=transform(x,y),b=transform(x+(horizontal?p.opening.width:0),y+(horizontal?0:p.opening.width));
    const side=sides[(sides.indexOf(p.doorSide)-turn+4)%4];
    const width=Math.hypot(b.x-a.x,b.y-a.y),off=side==='south'||side==='north'?Math.min(a.x,b.x)-r.x:Math.min(a.y,b.y)-r.y;
    return {...p,...r,doorSide:side,opening:{...p.opening,offset:clean(off),width:clean(width)}};
  }

  function subtract(r,blocker){
    if(!rectOverlap(r,blocker))return [r];
    const lo=Math.max(r.x,blocker.x),hi=Math.min(right(r),right(blocker));
    const y=Math.max(r.y,blocker.y),stop=Math.min(top(r),top(blocker));
    return [{x:r.x,y:r.y,w:lo-r.x,d:r.d},{x:hi,y:r.y,w:right(r)-hi,d:r.d},
      {x:lo,y:r.y,w:hi-lo,d:y-r.y},{x:lo,y:stop,w:hi-lo,d:top(r)-stop}].filter(q=>q.w>eps&&q.d>eps);
  }

  function roomCoordinates(p) {
    const index=sides.indexOf(p.doorSide);
    const toRoom=[
      (x,y)=>pt(x-p.x,y-p.y),
      (x,y)=>pt(y-p.y,right(p)-x),
      (x,y)=>pt(right(p)-x,top(p)-y),
      (x,y)=>pt(top(p)-y,x-p.x)
    ][index];
    const toPlan=[
      (x,y)=>pt(p.x+x,p.y+y),
      (x,y)=>pt(right(p)-y,p.y+x),
      (x,y)=>pt(right(p)-x,top(p)-y),
      (x,y)=>pt(p.x+y,top(p)-x)
    ][index];
    return {toRoom,toPlan,index};
  }

  function externalApproach(frame,room,coords,door,p,privateBranch=false){
    const local=coords.toRoom,blocked=frame.blocks.concat(frame.fixedPockets.filter(r=>r!==room));
    const shell={fp:frame.fp.map(v=>local(v.x,v.y)),blocks:blocked.map(r=>rectTransform(r,local))};
    const laneWidth=privateBranch?Math.max(.60,door.w+.04):p.rowPassage;
    const openingY=privateBranch?door.y:door.y-door.w,near=openingY-laneWidth;
    const maxOffset=laneWidth-door.w;
    if(maxOffset < -eps)return;
    const lanes=[...frame.aisles,...frame.passages].map(r=>rectTransform(r,local));
    const directlyCovered=at=>lanes.some(l=>overlap(l.x,right(l),at.x,right(at))>=laneWidth-eps &&
      overlap(l.y,top(l),at.y,top(at))>=laneWidth-eps);
    const clear=r=>clearStrip(shell,r.y,top(r)).some(([a,b])=>a<=r.x+eps&&b>=right(r)-eps);
    const centers=[door.x-maxOffset/2,door.x,door.x-maxOffset];
    const choices=[],landing={x:door.x,y:door.y-door.w,w:door.w,d:door.w};
    if(!clear(landing))return;
    for(const x of new Set(centers)){
      const stem={x,y:near,w:laneWidth,d:openingY-near};
      if(!clear(stem))continue;
      if(directlyCovered(stem)){choices.push([stem]);continue;}
      for(const lane of lanes){
        if(lane.y>=openingY-eps || lane.w<laneWidth-eps || lane.d<laneWidth-eps)continue;
        const y=Math.min(near,top(lane)-laneWidth);
        const target=Math.min(Math.max(x,lane.x),right(lane)-laneWidth);
        const vertical={...stem,y,d:openingY-y};
        if(target<lane.x-eps || y<lane.y-eps || !clear(vertical))continue;
        const turn={x:Math.min(x,target),y,w:Math.abs(target-x)+laneWidth,d:laneWidth};
        if(!clear(turn))continue;
        choices.push(Math.abs(x-target)<eps?[vertical]:[vertical,turn]);
      }
    }
    const size=rects=>rects.reduce((n,r)=>n+r.w*r.d,0);
    const paths=choices.sort((a,b)=>size(a)-size(b))[0];
    return paths?{paths,landing,privateBranch}:null;
  }

  function reachesOpenDoor(frame,door,approach,coords,fill,doors){
    const node=typeof module!=='undefined'&&module.exports;
    const walk=node?require('./floor-walk.js'):root.PlannerFloorWalk;
    const leaf=doors.doorLeaves(door)[0];
    const parked=[[pt(leaf.x,leaf.y),pt(leaf.x+leaf.nx*leaf.radius,leaf.y+leaf.ny*leaf.radius)]];
    const [stem,turn]=approach.paths,mid=stem.x+stem.w/2;
    const y=stem.y+stem.w/2,goal=coords.toPlan(door.localX+door.localWidth/2,door.localY);
    const cross=turn?(near(turn.x,stem.x)?right(turn)-stem.w/2:turn.x+stem.w/2):mid;
    const line=[coords.toPlan(cross,y),coords.toPlan(mid,y),goal];
    return line.every((at,i)=>i===0?walk.canStand(at,frame.fp,frame.blocks.concat(fill),parked):
      walk.canMove(line[i-1],at,frame.fp,frame.blocks.concat(fill),parked));
  }

  function fixedRooms(frame,p,counts,furniture) {
    if(!frame?.fixedPockets?.length)return [];
    const node=typeof module!=='undefined'&&module.exports;
    const fitter=node?require('./private-room-fit.js'):root.PlannerPrivateRoomFit;
    const doors=node?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
    const types=['single','double','triple'];
    const remain={...counts},placed=[];
    pocketLoop:for(const pocket of frame.fixedPockets) {
      const coords=roomCoordinates(pocket),horizontal=coords.index%2===0;
      const w=horizontal?pocket.w:pocket.d,d=horizontal?pocket.d:pocket.w;
      const {offset,width:openingWidth,wall=.08}=pocket.opening;
      const minX=coords.index===2||coords.index===3?w-offset-openingWidth:offset;
      const inner=frame.blocks.filter(b=>rectOverlap(b,pocket)).map(b=>rectTransform(b,coords.toRoom));
      const turn=s=>sides[(sides.indexOf(s)+coords.index)%4];
      const world=r=>rectTransform(r,coords.toPlan);
      for(const type of [...types].reverse()){
        const n=types.indexOf(type)+1;
        if(!remain[type] || pocket.capacity && pocket.capacity!==n)continue;
        const {spec,settings,occupied,doorClear,roomHeight}=furniture[n];
        const sizeFits=(rw,rd)=>(spec.width??0)<=rw+eps && (spec.depth??0)<=rd+eps;
        const width=Math.min(openingWidth,doorClear+doors.doorAllowance);
        const clearWidth=clean(width-doors.doorAllowance);
        if(clearWidth<doorClear-eps || !sizeFits(w,d) && !sizeFits(d,w))continue;
        const slack=openingWidth-width,margin=slack>.06?.03:0;
        const doorOffsets=new Set([minX+slack/2,minX+margin,minX+slack-margin].map(clean));
        for(let inset=.25;inset<slack;inset+=.25)doorOffsets.add(clean(minX+inset));
        for(const x of doorOffsets){
          const door={x,y:-wall,w:width,d:wall,side:'south',swing:'outward',type:'single-swing',clearWidth,
            height:Math.min(2.12,roomHeight-.06),wallHeight:roomHeight,closedByDefault:true};
          const approach=externalApproach(frame,pocket,coords,door,p)||externalApproach(frame,pocket,coords,door,p,true);
          if(!approach)continue;
          const fit=fitter.fit(n,w,d,{...settings,occupiedDepth:occupied},wall,width,door,inner);
          if(!fit)continue;
          const placedDoor={...door,...world(door),side:pocket.doorSide,hinge:fit.hinge};
          const fill=[[minX,x],[right(door),minX+openingWidth]].filter(([a,b])=>b-a>eps)
            .map(([a,b])=>world({x:a,y:-wall,w:b-a,d:wall}));
          const tests=[...fill,...frame.blocks,...frame.aisles,...frame.passages];
          if(tests.some(r=>doors.sweepHits(placedDoor,r)))continue;
          if(approach.privateBranch && !reachesOpenDoor(frame,{...placedDoor,localX:x,localY:door.y,localWidth:width},approach,coords,fill,doors))continue;
          const result={pocket,type,n,door:placedDoor,fill,landing:world(approach.landing),
            seats:fit.seats.map(s=>({...s,...coords.toPlan(s.a,s.b),facing:turn(s.facing)})),
            access:approach.paths.map(world),privateBranch:approach.privateBranch};
          placed.push(result);remain[type]--;continue pocketLoop;
        }
      }
    }
    return placed;
  }

  function reserveRoomAccess(bays,access){
    for(const r of access){
      const pieces=bays.flatMap(b=>subtract({x:b.x,y:b.front,w:b.w,d:b.back-b.front},r)
        .map(q=>({...b,x:q.x,w:q.w,front:q.y,back:top(q)})));
      bays.splice(0,bays.length,...pieces);
    }
  }
  function endCap(frame,params,sign,depth) {
    if(frame.aisles.length!==1)return null;
    const aisle=frame.aisles[0],pass=Number(params.rowPassage),{cell}=motion.openDimensions(params);
    if(aisle.d<depth+2*pass+eps)return null;
    const end=sign>0?top(aisle):aisle.y,edge=clean(end-sign*depth);
    const y=Math.min(end,edge),stop=Math.max(end,edge),laneY=sign>0?edge-pass:edge;
    const cutY=sign>0?laneY:laneY+pass;
    const door=frame.entrance,sideDoor=frame.turn!==frame.doorTurn;
    const d0=sideDoor?door.y-door.w:door.y,d1=door.y;
    if(sign>0?d1>=cutY-eps:d0<=cutY+eps)return null;
    if(frame.passages.some(z=>sign>0?top(z)>cutY+eps:z.y<cutY-eps))return null;
    const lane=clearStrip(frame,laneY,laneY+pass).find(([a,b])=>a<=aisle.x+eps&&b>=right(aisle)-eps);
    if(!lane)return null;
    const tail=intersectRanges(clearStrip(frame,y,stop),[lane]).filter(([a,b])=>b-a>=cell-eps);
    if(!tail.length)return null;
    const caps=tail.map(([a,b])=>({x:a,y,w:b-a,d:depth,sign}));
    const hall=sign>0?{...aisle,d:clean(laneY+pass-aisle.y)}:{...aisle,y:laneY,d:clean(top(aisle)-laneY)};
    const passages=[...frame.passages];
    for(const [a,b] of [[lane[0],aisle.x],[right(aisle),lane[1]]])
      if(b-a>eps)passages.push({x:a,y:laneY,w:b-a,d:pass});
    const bays=frame.bays.map(b=>sign>0?{...b,back:Math.min(b.back,cutY)}:{...b,front:Math.max(b.front,cutY)})
      .filter(b=>b.back>b.front+eps);
    const unplanned=frame.unplanned.flatMap(z=>{
      const lo=sign>0?z.y:Math.max(z.y,cutY),hi=sign>0?Math.min(top(z),cutY):top(z);
      return hi>lo+eps?[{...z,y:lo,d:hi-lo}]:[];
    });
    // Any surplus beyond the rectangular terminal banks remains ordinary
    // unassigned floor. It is available for a later measured infill check.
    const gap=sign>0?[cutY,Math.max(...frame.fp.map(v=>v.y))]:[Math.min(...frame.fp.map(v=>v.y)),cutY];
    const ys=[...new Set([gap[0],gap[1],y,stop,laneY,laneY+pass,...frame.fp.map(v=>v.y),...frame.blocks.flatMap(o=>[o.y,top(o)])]
      .filter(v=>v>=gap[0]-eps&&v<=gap[1]+eps))].sort((a,b)=>a-b);
    const reserved=caps.concat(passages,hall);
    for(let i=1;i<ys.length;i++) {
      const a=ys[i-1],b=ys[i],mid=(a+b)/2;if(b-a<eps)continue;
      let intervals=clearStrip(frame,a,b);
      for(const r of reserved)if(r.y<mid&&top(r)>mid)intervals=intervals.flatMap(([lo,hi])=>[[lo,Math.min(hi,r.x)],[Math.max(lo,right(r)),hi]].filter(t=>t[1]-t[0]>eps));
      for(const [lo,hi] of intervals)unplanned.push({x:lo,y:a,w:hi-lo,d:b-a});
    }
    return {...frame,aisles:[hall],passages,bays,caps,unplanned};
  }
  function furnishCaps(frame,plan,p,cell,occupied,station,zone,reference) {
    const names=['east','north','west','south'];
    for(const cap of frame.caps||[]) {
      const north=cap.sign>0;
      const world=(x,y)=>north?pt(right(cap)-y,cap.y+x):pt(cap.x+y,top(cap)-x);
      const local=(x,y)=>north?pt(y-cap.y,right(cap)-x):pt(top(cap)-y,x-cap.x);
      const turn=f=>names[(names.indexOf(f)+(north?1:3))%4];
      const tmp={footprint:plan.footprint.map(v=>local(v.x,v.y)),windows:plan.windows,zones:[],seatBlocks:[]};
      reference.generate(tmp,{...p,layoutMode:'capacity',aisleX:0,aisleW:p.rowPassage},[{side:'right',x:0,w:cap.d,front:0,back:cap.w}],cell,occupied,
        (x,y,priv,f,type)=>{const a=world(x,y);return station(a.x,a.y,priv,turn(f),type);},
        (kind,label,x,y,w,d)=>{const r=rectTransform({x,y,w,d},world);zone(kind,label,r.x,r.y,r.w,r.d);});
      for(const b of tmp.seatBlocks)plan.seatBlocks.push({...b,...rectTransform(b,world)});
    }
  }
  function prepare(survey,params) {
    const err=error=>({error});
    if(!survey || !Array.isArray(survey.outline) || survey.outline.some(v=>!v||!finite(v.x)||!finite(v.y)))return err('实测轮廓需要以米为单位的有序坐标。');
    const outline=survey.outline.map(p=>pt(p.x,p.y));
    if(outline.length>1 && samePoint(outline[0],outline[outline.length-1]))outline.pop();
    if(outline.length<4 || outline.length>160)return err('实测外轮廓须有 4 至 160 个顶点。');
    const ringError=validateRing(outline);if(ringError)return err(ringError);
    const origin=outline[0];
    const area=outline.reduce((sum,v,i)=>{
      const n=outline[(i+1)%outline.length];
      return sum+((v.x-origin.x)*(n.y-origin.y)-(n.x-origin.x)*(v.y-origin.y))/2;
    },0);
    if(area<=eps)return err('请按逆时针顺序提供实测外轮廓，门窗墙号与该顺序一致。');
    const door=survey.entrance||{},edge=door.edge;
    if(!Number.isInteger(edge)||edge<0||edge>=outline.length||!finite(door.offset)||door.offset<0||!finite(door.width)||door.width<=eps)
      return err('实测入口须指定墙号、沿墙起距和正数洞口宽度。');
    const a=outline[edge],b=outline[(edge+1)%outline.length],dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
    if(door.offset+door.width>Math.hypot(b.x-a.x,b.y-a.y)+eps)return err('实测入口超出所在墙段。');
    const projection=(p)=>dx*p.x+dy*p.y,normal=(p)=>-dy*p.x+dx*p.y;
    const left=Math.min(...outline.map(projection)),base=normal(a);
    const local=(x,y)=>pt(dx*x+dy*y-left,-dy*x+dx*y-base);
    const world=(x,y)=>pt(dx*(x+left)-dy*(y+base),dy*(x+left)+dx*(y+base));
    const fp=outline.map(v=>local(v.x,v.y));
    const [minX,maxX]=extents(fp,'x'),[minY,maxY]=extents(fp,'y'),width=clean(maxX-minX),depth=clean(maxY-minY);
    if(width<2-eps || depth<2-eps || width>40+eps || depth>40+eps)return err('实测轮廓外包尺寸的两个方向均须在 2 至 40 m 内。');
    const obstacles=survey.obstacles??[];
    if(!Array.isArray(obstacles)||obstacles.length>96)return err('实测障碍物清单最多支持 96 个矩形。');
    const blocks=[];
    for(const [i,o] of obstacles.entries()) {
      if(!o||![o.x,o.y,o.w,o.d].every(finite)||o.w<=eps||o.d<=eps || (o.h!=null && (!finite(o.h)||o.h<=eps||o.h>params.height+eps)))return err('第 '+(i+1)+' 个障碍物须填写坐标和正数宽深，选填高度不能超过净高。');
      const r={...rectTransform(o,local),label:String(o.label||('障碍物 '+(i+1))).slice(0,100),h:o.h??params.height,
        ...(o.kind?{fixtureKind:o.kind}:{})};
      if(r.w<=eps || r.d<=eps || blocks.some(o=>overlap(o.x,right(o),r.x,right(r))>eps && overlap(o.y,top(o),r.y,top(r))>eps))return err('障碍物轮廓重叠或过小，请核对实测范围。');
      blocks.push(r);
    }
    const turn=dx===1?0:dy===1?1:dx===-1?2:3;
    const authored=survey.privatePockets??[];
    if(!Array.isArray(authored)||authored.length>24)return err('实测包间候选最多支持 24 处。');
    const fixedPockets=[];
    for(const p of authored){
      if(!p || ![p.x,p.y,p.w,p.d,p.opening?.offset,p.opening?.width].every(finite) ||
        p.w<=0 || p.d<=0 || !sides.includes(p.doorSide) || p.opening.width<=0 || p.opening.offset<0 ||
        p.opening.offset+p.opening.width>(['north','south'].includes(p.doorSide)?p.w:p.d)+eps)
        return err('实测包间候选的房间轮廓或开口位置无效。');
      fixedPockets.push(transformPocket({...p,label:String(p.label||'既有包间')},local,turn));
    }
    const entrance={x:clean(projection(a)-left+door.offset),y:0,w:door.width,edge,offset:door.offset};
    if(!Number.isFinite(Number(params.aisleW)) || params.aisleW<.6 || params.aisleW>4)return err('主过道宽须在 0.6 至 4 m 之间。');
    const aisleW=Number(params.aisleW);
    const data={outline,fp,entrance,width,depth,area:clean(area),blocks,fixedPockets,windows:survey.windows??[],world,turn,doorTurn:turn};
    if(!fixedPockets.length && params.layoutMode==='capacity')fixedPockets.push(...enclosedPockets(data,params));
    const free=freeCells(fp,blocks.concat(fixedPockets));if(free.error)return free;
    function trial(cells,entry,x,sideEntry,trunkOnly) {return route(cells.map(c=>({...c,cuts:[]})),entry,aisleW,x,sideEntry,trunkOnly);}
    const solution=trial(free.cells,entrance,null,false);if(solution.error)return solution;
    if(params.layoutMode==='capacity')data.roomPockets=[...fixedPockets,...roomPockets(data)];
    const first={...solution,...data},alternatives=[],seen=new Set();
    const signature=s=>[s.aisles,s.passages].map(rows=>rows.map(r=>[r.x,r.y,r.w,r.d].map(clean).join(',')).join('/')).join('|');
    seen.add(signature(first));
    const {depth:pitch,cell}=motion.openDimensions(params);
    function search(cells,frame,sideEntry) {
      const bodyCells=[...cells].sort((a,b)=>b.w*b.d-a.w*a.d).slice(0,4),preferred=new Set();
      for(const [i,c] of bodyCells.entries()) {
        const low=c.x,high=right(c)-aisleW;
        if(high<low)continue;
        for(const x of [low,high,(low+high)/2,low+pitch,high-pitch,low+2*pitch+Number(params.rowPassage),high-2*pitch-Number(params.rowPassage)])
          if(x>=low-eps && x<=high+eps)preferred.add(clean(x));
        if(i<2) {
          const distances=[.22+pitch+Number(params.rowPassage)];
          for(let n=1;n<=8;n++)distances.push(n*cell);
          for(const offset of distances)if(offset<=high-low+eps)for(const x of [low+offset,high-offset])preferred.add(clean(x));
        }
      }
      for(const x of preferred)for(const trunkOnly of [false,true]) {
        const s=trial(cells,frame.entrance,x,sideEntry,trunkOnly);
        if(s.error)continue;
        const id=(sideEntry?'cross/':'')+signature(s);
        if(seen.has(id))continue;
        seen.add(id);alternatives.push({...frame,...s});
      }
    }
    search(free.cells,data,false);
    // A front-to-back trunk is not always the best fit for an irregular
    // floor. Turn in from the measured doorway and try a crosswise main aisle.
    if(Number(params.loungeOffset)===0 && (params.loungeSide??'auto')==='auto') {
      const perpendicular=(x,y)=>pt(y-minY,width-x);
      const second={...data,turn:(turn+1)%4,width:depth,depth:width,
        fp:fp.map(p=>perpendicular(p.x,p.y)),blocks:blocks.map(r=>({...r,...rectTransform(r,perpendicular)})),
        entrance:{...entrance,...perpendicular(entrance.x,entrance.y)},
        fixedPockets:fixedPockets.map(r=>transformPocket(r,perpendicular,1)),
        world:(x,y)=>world(width-y,x+minY)};
      if(params.layoutMode==='capacity')second.roomPockets=[...second.fixedPockets,...roomPockets(second)];
      const split=freeCells(second.fp,second.blocks.concat(second.fixedPockets));
      if(!split.error)search(split.cells,second,true);
    }
    const extra=[first,...alternatives].map(r=>continuousBanks(r,params)).filter(Boolean);
    const all=alternatives.concat(extra);
    if(params.layoutMode==='capacity'&&pitch>=.3&&Number(params.rowPassage)>=.3) {
      const endOptions=[],seenCaps=new Set(),roomOptions=[];
      const hasRooms=params.roomCounts?Object.values(params.roomCounts).some(v=>Number(v)>0):Number(params.roomCount)>0;
      const roomDepth=.22+pitch+Number(params.rowPassage);
      const roomDepths=new Set(hasRooms?[roomDepth]:[]);
      for(const [type,spec] of Object.entries(params.roomSpecs||{})){
        if(!spec || !(params.roomCounts?.[type]>0 || type==='single' && !params.roomCounts && params.roomCount>0))continue;
        const settings={...params,...spec},occupancy=motion.dimensions(settings).depth;
        const depth=spec.depth??occupancy+Math.max(Number(params.rowPassage),1.041)+.06;
        for(const span of [depth,spec.width])if(Number.isFinite(span) && span>0 && span<=40)roomDepths.add(span+.16);
      }
      const spans=new Set([pitch,2*pitch+Number(params.rowPassage),2*cell,...roomDepths]);
      for(const r of [first,...alternatives])for(const sign of [1,-1])for(const d of spans) {
        const option=endCap(r,params,sign,d);
        if(!option)continue;
        const id=[r.turn,signature(option),JSON.stringify(option.caps)].join('|');if(seenCaps.has(id))continue;seenCaps.add(id);
        const served=option.bays.reduce((sum,b)=>sum+b.w*(b.back-b.front),0)+option.caps.reduce((sum,c)=>sum+c.w*c.d,0);
        endOptions.push({option,served});
        if(roomDepths.has(d))roomOptions.push({option,served});
      }
      endOptions.sort((a,b)=>b.served-a.served);
      all.push(...endOptions.slice(0,60).map(o=>o.option));
      roomOptions.sort((a,b)=>b.served-a.served);
      for(const {option} of roomOptions.slice(0,28))for(const capRooms of ['left','right'])all.push({...option,capRooms});
    }
    const large=area/(cell*pitch)>1200;
    const limit=params.layoutMode==='store'?(large?2:8):(large?12:Infinity);
    if(all.length<=limit)return {...first,alternatives:all};
    // Style mode compares a representative set of connected trunk layouts.
    // Bound the number of full furniture layouts on unusually dense floors.
    function estimate(r) {
      return r.bays.reduce((n,b)=>{
        const seats=Math.floor((b.back-b.front+eps)/cell),rows=Math.floor((b.w+Number(params.aisleW))/(pitch+Number(params.rowPassage)/2));
        return n+Math.max(0,seats*rows);
      },0);
    }
    const reduced=[];
    for(const frame of [turn,(turn+1)%4]) {
      const trials=all.filter(r=>r.turn===frame).map(r=>({r,score:estimate(r)})).sort((a,b)=>b.score-a.score);
      reduced.push(...trials.slice(0,Math.ceil(limit/2)).map(t=>t.r));
    }
    return {...first,alternatives:reduced};
  }
  function finish(plan,s) {
    const {world,turn}=s;
    const direction=f=>sides[(sides.indexOf(f)+turn)%4];
    const e=s.entrance;
    const a=s.outline[e.edge],b=s.outline[(e.edge+1)%s.outline.length],dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
    const start=pt(a.x+dx*e.offset,a.y+dy*e.offset),end=pt(start.x+dx*e.w,start.y+dy*e.w);
    plan.entrance={...start,x2:end.x,y2:end.y,edge:e.edge,offset:e.offset,w:e.w,side:sides[s.doorTurn]};
    plan.entrySide=sides[s.doorTurn];plan.surveyed=true;
    plan.footprint=s.outline.map(v=>({...v}));
    const lounge=plan.zones.find(v=>v.kind==='lounge');
    plan.loungeOffset=lounge?lounge.y:null;
    if(!lounge)plan.loungeSide=null;
    else if(turn!==s.doorTurn) {
      const l=rectTransform(lounge,world),x=l.x+l.w/2-start.x,y=l.y+l.d/2-start.y;
      plan.loungeSide=dx*x+dy*y<e.w/2?'left':'right';
      const lo=-dy*x+dx*y-(dx?l.d:l.w)/2;
      plan.loungeOffset=clean(lo);
    }
    const apply=v=>{
      Object.assign(v,rectTransform(v,world));
      for(const k of ['side','facing','front'])if(sides.includes(v[k]))v[k]=direction(v[k]);
      if(v.wasteBin){apply(v.wasteBin.bay);apply(v.wasteBin.opening);}
    };
    for(const list of [plan.boxes,plan.zones,plan.roomDoors,plan.roomClearances,plan.loungeDoors,plan.seatBlocks||[],plan.equipmentClearances])list.forEach(apply);
    if(plan.loungeEnclosure)apply(plan.loungeEnclosure.inside);
    plan.obstacles=s.blocks.map((o,i)=>{
      const r={...o,...rectTransform(o,world)};
      plan.boxes.push({...r,z:0,kind:'obstacle',group:'obstacle-'+(i+1),name:r.label});
      return r;
    });
    plan.obstacleArea=clean(s.blocks.reduce((a,r)=>a+r.w*r.d,0));
    plan.usableArea=clean(s.area-plan.obstacleArea);
    plan.unplannedAreas=s.unplanned.map(r=>rectTransform(r,world));
    if(s.unplanned.length) {
      const area=plan.unplannedAreas.reduce((n,r)=>n+r.w*r.d,0);
      plan.warnings.push('有 '+area.toFixed(2)+' m² 边角净空未接入本次家具排布，已保留空置。');
    }
    if(e.w+eps<s.aisles[0].w)plan.warnings.push('实测入口洞宽 '+e.w.toFixed(2)+' m，小于室内主过道宽 '+s.aisles[0].w.toFixed(2)+' m。');
  }
  const api={prepare,finish,furnishCaps,roomPocketCost,fixedRooms,reserveRoomAccess};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.PlannerSurveyEngine=api;
})(typeof globalThis==='undefined'?window:globalThis);
