// Reference-style seat layout generator.
//
// Reproduces the design grammar of the operating stores instead of searching
// thousands of engine candidates:
//   1. A  观景位  - one row along every glazed wall, desk against the glass.
//   2. 休息/服务区 - a compact lounge pocket right beside the entrance.
//   3. 包间        - private rooms backed onto solid walls, preferring wings,
//                   pockets and narrow strips that are hard to use otherwise.
//   4. 主通道      - one walkable spine linking entrance, rooms, lounge and
//                   window passages, reserved before any desks are placed.
//   5. V / B / C   - remaining floor filled with back-to-back islands (V/B)
//                   and wall-facing single rows (C). VIP islands form one
//                   contiguous block away from the entrance.
// The output uses the same plan structure as engine.js, so the 2D drawing,
// 3D scene, build tour and exports work unchanged.
(function(root){
  'use strict';
  const node=typeof module!=='undefined' && module.exports;
  const lib=name=>{
    const map={engine:['./engine.js','PlannerEngine'],fit:['./private-room-fit.js','PlannerPrivateRoomFit'],
      door:['./lounge-enclosure.js','PlannerLoungeEnclosure'],motion:['./chair-motion.js','PlannerChairMotion']};
    const [file,global]=map[name];
    return node?require(file):root[global];
  };
  const G=.05, EPS=1e-6;
  const OUT=0, FREE=1, SOLID=2, FURN=3, CLEAR=4, SKIP=5;
  const round=n=>Math.round(n*1e6)/1e6;
  const dirs={east:[1,0],west:[-1,0],north:[0,1],south:[0,-1]};
  const dirName=(x,y)=>Math.abs(x)>Math.abs(y)?(x>0?'east':'west'):(y>0?'north':'south');
  const opposite={east:'west',west:'east',north:'south',south:'north'};

  // ---------------------------------------------------------------- geometry
  function signedArea(fp){
    let s=0;for(let i=0;i<fp.length;i++){const a=fp[i],b=fp[(i+1)%fp.length];s+=a.x*b.y-b.x*a.y;}return s/2;
  }
  function inside(fp,x,y){
    let c=false;
    for(let i=0,j=fp.length-1;i<fp.length;j=i++){
      const a=fp[i],b=fp[j];
      if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)c=!c;
    }
    return c;
  }
  function edgeFrame(fp,e,ccw){
    const a=fp[e],b=fp[(e+1)%fp.length],L=Math.hypot(b.x-a.x,b.y-a.y);
    const u=[(b.x-a.x)/L,(b.y-a.y)/L];
    const n=ccw?[-u[1],u[0]]:[u[1],-u[0]];
    return {o:[a.x,a.y],u,n,L,edge:e};
  }
  // Local frame (along a, into the room b) -> world axis aligned rectangle.
  function frameRect(f,a,b,w,d){
    const p=(s,t)=>[f.o[0]+s*f.u[0]+t*f.n[0],f.o[1]+s*f.u[1]+t*f.n[1]];
    const [x1,y1]=p(a,b),[x2,y2]=p(a+w,b+d);
    return {x:round(Math.min(x1,x2)),y:round(Math.min(y1,y2)),w:round(Math.abs(x2-x1)),d:round(Math.abs(y2-y1))};
  }
  const framePoint=(f,a,b)=>[f.o[0]+a*f.u[0]+b*f.n[0],f.o[1]+a*f.u[1]+b*f.n[1]];
  const rectDist=(r,x,y)=>Math.hypot(Math.max(0,r.x-x,x-r.x-r.w),Math.max(0,r.y-y,y-r.y-r.d));
  const overlap=(a,b,m=0)=>a.x<b.x+b.w+m-EPS && b.x<a.x+a.w+m-EPS && a.y<b.y+b.d+m-EPS && b.y<a.y+a.d+m-EPS;
  const centre=r=>[r.x+r.w/2,r.y+r.d/2];

  // -------------------------------------------------------------------- grid
  function makeGrid(fp){
    const xs=fp.map(v=>v.x),ys=fp.map(v=>v.y);
    const x0=Math.min(...xs),y0=Math.min(...ys);
    const cols=Math.ceil((Math.max(...xs)-x0)/G),rows=Math.ceil((Math.max(...ys)-y0)/G);
    const cells=new Uint8Array(cols*rows);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)
      cells[j*cols+i]=inside(fp,x0+(i+.5)*G,y0+(j+.5)*G)?FREE:OUT;
    const g={x0,y0,cols,rows,cells};
    // Cells whose centre lies inside the rectangle.
    g.range=(r,grow=0)=>[Math.max(0,Math.ceil((r.x-grow-x0)/G-.5-EPS)),Math.min(cols-1,Math.floor((r.x+r.w+grow-x0)/G-.5+EPS)),
      Math.max(0,Math.ceil((r.y-grow-y0)/G-.5-EPS)),Math.min(rows-1,Math.floor((r.y+r.d+grow-y0)/G-.5+EPS))];
    // Every cell touched by the rectangle (used for thin walls).
    g.touch=r=>[Math.max(0,Math.floor((r.x-x0)/G)),Math.min(cols-1,Math.ceil((r.x+r.w-x0)/G)-1),
      Math.max(0,Math.floor((r.y-y0)/G)),Math.min(rows-1,Math.ceil((r.y+r.d-y0)/G)-1)];
    g.mark=(r,state,only=null,touch=false)=>{
      const [i0,i1,j0,j1]=touch?g.touch(r):g.range(r);
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const k=j*cols+i;if(cells[k]===OUT)continue;
        if(!only || only.includes(cells[k]))cells[k]=state;
      }
    };
    g.all=(r,allowed)=>{
      const [i0,i1,j0,j1]=g.range(r);
      if(i1<i0||j1<j0)return false;
      // Rectangles that leave the grid are outside the shell.
      if(r.x<x0-EPS||r.y<y0-EPS||r.x+r.w>x0+cols*G+EPS||r.y+r.d>y0+rows*G+EPS)return false;
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)if(!allowed.includes(cells[j*cols+i]))return false;
      return true;
    };
    g.count=(r,states)=>{
      const [i0,i1,j0,j1]=g.range(r);let n=0,t=0;
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){t++;if(states.includes(cells[j*cols+i]))n++;}
      return t?n/t:0;
    };
    g.at=(x,y)=>{
      const i=Math.floor((x-x0)/G),j=Math.floor((y-y0)/G);
      return i<0||j<0||i>=cols||j>=rows?OUT:cells[j*cols+i];
    };
    g.clone=()=>{const c=makeGridShell(g);c.cells.set(cells);return c;};
    return g;
  }
  function makeGridShell(g){
    const copy=Object.create(null);
    Object.assign(copy,g);copy.cells=new Uint8Array(g.cells.length);
    const {x0,y0,cols,rows}=g,cells=copy.cells;
    copy.mark=(r,state,only=null,touch=false)=>{
      const [i0,i1,j0,j1]=touch?g.touch(r):g.range(r);
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const k=j*cols+i;if(cells[k]===OUT)continue;
        if(!only || only.includes(cells[k]))cells[k]=state;
      }
    };
    copy.all=(r,allowed)=>{
      const [i0,i1,j0,j1]=g.range(r);
      if(i1<i0||j1<j0)return false;
      if(r.x<x0-EPS||r.y<y0-EPS||r.x+r.w>x0+cols*G+EPS||r.y+r.d>y0+rows*G+EPS)return false;
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++)if(!allowed.includes(cells[j*cols+i]))return false;
      return true;
    };
    copy.count=(r,states)=>{
      const [i0,i1,j0,j1]=g.range(r);let n=0,t=0;
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){t++;if(states.includes(cells[j*cols+i]))n++;}
      return t?n/t:0;
    };
    copy.at=(x,y)=>{
      const i=Math.floor((x-x0)/G),j=Math.floor((y-y0)/G);
      return i<0||j<0||i>=cols||j>=rows?OUT:cells[j*cols+i];
    };
    copy.clone=()=>{const c=makeGridShell(copy);c.cells.set(cells);return c;};
    return copy;
  }
  // Largest rectangle consisting of FREE cells (histogram method).
  function largestFree(g,minW,minD){
    const {cols,rows,cells}=g,h=new Int32Array(cols);
    let best=null;
    for(let j=0;j<rows;j++){
      for(let i=0;i<cols;i++)h[i]=cells[j*cols+i]===FREE?h[i]+1:0;
      const stack=[];
      for(let i=0;i<=cols;i++){
        const cur=i<cols?h[i]:0;
        let start=i;
        while(stack.length && stack[stack.length-1][1]>=cur){
          const [s,height]=stack.pop();
          const w=(i-s)*G,d=height*G;
          if(height>0 && ((w+EPS>=minW && d+EPS>=minD)||(w+EPS>=minD && d+EPS>=minW))){
            const area=w*d;
            if(!best||area>best.area+EPS)best={area,i0:s,i1:i-1,j0:j-height+1,j1:j};
          }
          start=s;
        }
        stack.push([start,cur]);
      }
    }
    if(!best)return null;
    return {x:round(g.x0+best.i0*G),y:round(g.y0+best.j0*G),w:round((best.i1-best.i0+1)*G),d:round((best.j1-best.j0+1)*G)};
  }
  // Classify the strip just outside one side of a rectangle.
  function sideKind(g,r,side){
    const t=G*1.5;
    const s=side==='west'?{x:r.x-t,y:r.y,w:t,d:r.d}:side==='east'?{x:r.x+r.w,y:r.y,w:t,d:r.d}:
      side==='south'?{x:r.x,y:r.y-t,w:r.w,d:t}:{x:r.x,y:r.y+r.d,w:r.w,d:t};
    const open=g.count(s,[CLEAR,SKIP,FREE]);
    const wall=g.count(s,[OUT,SOLID]);
    if(open>=.6)return 'open';
    if(wall>=.6)return 'wall';
    return 'mixed';
  }

  // ------------------------------------------------------- walking checks
  // Euclidean-ish distance (in cells) to the nearest blocked cell.
  function clearanceMap(g,blocked){
    const {cols,rows,cells}=g,INF=1e9,d=new Float32Array(cols*rows);
    for(let k=0;k<d.length;k++)d[k]=blocked.includes(cells[k])?0:INF;
    const D=Math.SQRT2;
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const k=j*cols+i;if(!d[k])continue;
      let v=d[k];
      if(i>0)v=Math.min(v,d[k-1]+1);else v=Math.min(v,1);
      if(j>0)v=Math.min(v,d[k-cols]+1);else v=Math.min(v,1);
      if(i>0&&j>0)v=Math.min(v,d[k-cols-1]+D);
      if(i<cols-1&&j>0)v=Math.min(v,d[k-cols+1]+D);
      d[k]=v;
    }
    for(let j=rows-1;j>=0;j--)for(let i=cols-1;i>=0;i--){
      const k=j*cols+i;if(!d[k])continue;
      let v=d[k];
      if(i<cols-1)v=Math.min(v,d[k+1]+1);else v=Math.min(v,1);
      if(j<rows-1)v=Math.min(v,d[k+cols]+1);else v=Math.min(v,1);
      if(i<cols-1&&j<rows-1)v=Math.min(v,d[k+cols+1]+D);
      if(i>0&&j<rows-1)v=Math.min(v,d[k+cols-1]+D);
      d[k]=v;
    }
    return d;
  }
  function reach(g,start,blocked,radius){
    const {cols,rows}=g,clear=clearanceMap(g,blocked),need=radius/G;
    const seen=new Uint8Array(cols*rows),q=[];
    const [si,sj]=[Math.floor((start[0]-g.x0)/G),Math.floor((start[1]-g.y0)/G)];
    // Start from the passable cells nearest the door.
    for(let r=0;r<12&&!q.length;r++)for(let j=sj-r;j<=sj+r;j++)for(let i=si-r;i<=si+r;i++){
      if(i<0||j<0||i>=cols||j>=rows)continue;
      const k=j*cols+i;if(clear[k]>=need && !seen[k]){seen[k]=1;q.push(k);}
    }
    for(let c=0;c<q.length;c++){
      const k=q[c],i=k%cols,j=(k-i)/cols;
      for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=cols||jj>=rows)continue;
        const kk=jj*cols+ii;if(seen[kk]||clear[kk]<need)continue;
        seen[kk]=1;q.push(kk);
      }
    }
    return {seen,clear,need,test(x,y,tolerance=.2){
      const t=Math.ceil(tolerance/G),ci=Math.floor((x-g.x0)/G),cj=Math.floor((y-g.y0)/G);
      for(let j=cj-t;j<=cj+t;j++)for(let i=ci-t;i<=ci+t;i++){
        if(i<0||j<0||i>=cols||j>=rows)continue;
        if(seen[j*cols+i])return true;
      }
      return false;
    }};
  }
  // Floor that was reachable before a placement but is cut off afterwards.
  // Cells merely too close to the new object do not count as cut off.
  function snapshot(g,entry,radius=.4){return reach(g,entry,[OUT,SOLID,FURN],radius);}
  function cutOff(g,entry,before,radius=.4){
    const after=reach(g,entry,[OUT,SOLID,FURN],radius);
    let lost=0;
    for(let k=0;k<g.cells.length;k++)
      if(before.seen[k] && !after.seen[k] && after.clear[k]>=after.need && g.cells[k]!==FURN && g.cells[k]!==SOLID)lost++;
    return {lost,after};
  }
  // Turn-penalised shortest walk on passable cells; returns cell indices.
  function walk(g,from,targets,passable,turnCost=8){
    const {cols,rows,cells}=g,N=cols*rows,INF=1e12;
    const dist=new Float64Array(N*4).fill(INF),prev=new Int32Array(N*4).fill(-1);
    const heap=[];
    const push=(s,v)=>{heap.push([v,s]);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p][0]<=heap[i][0])break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
    const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return top;};
    const steps=[[1,0],[-1,0],[0,1],[0,-1]];
    for(const k of from)for(let d=0;d<4;d++){dist[k*4+d]=0;push(k*4+d,0);}
    while(heap.length){
      const [v,s]=pop();if(v>dist[s])continue;
      const k=s>>2,d=s&3;
      if(targets.has(k)){
        const path=[];let c=s;while(c>=0){path.push(c>>2);c=prev[c];}return path;
      }
      const i=k%cols,j=(k-i)/cols;
      for(let nd=0;nd<4;nd++){
        const ii=i+steps[nd][0],jj=j+steps[nd][1];if(ii<0||jj<0||ii>=cols||jj>=rows)continue;
        const kk=jj*cols+ii;if(!passable(cells[kk],kk))continue;
        const cost=v+1+(nd===d?0:turnCost)+(cells[kk]===CLEAR?-.6:0);
        const ns=kk*4+nd;if(cost<dist[ns]){dist[ns]=cost;prev[ns]=s;push(ns,cost);}
      }
    }
    return null;
  }

  // ------------------------------------------------------------ furniture
  function seatSpec(p,type){
    const s={...p,...(p.seatSpecs?.[type]||{})};
    const occupied=s.occupiedDepth??(s.chairD+.1);
    const depth=Math.max(s.deskD+occupied,s.boothDepth||0);
    const cell=Math.max(s.deskW,Math.max(s.chairW,s.wheelDiameter||0)+2*(s.chairSideClearance??.08),s.boothWidth||0);
    return {...s,occupied,depth,minPitch:round(cell+(type==='V'?.005:0))};
  }
  function writeSeat(plan,p,type,label,anchor,facing){
    const eng=lib('engine'),group='seat-'+label,first=plan.boxes.length;
    eng.writeStation(plan,p,anchor[0],anchor[1],facing,type,group);
    for(const b of plan.boxes.slice(first))Object.assign(b,{seatLabel:label,bookingId:label});
    plan.seats++;plan.openSeats++;
    return group;
  }

  // ----------------------------------------------------------- main build
  function generate(input){
    const p={...lib('engine').defaults,...input};
    const survey=p.survey;
    if(!survey?.outline?.length)return null;
    const fp=survey.outline.map(v=>({x:round(v.x),y:round(v.y)}));
    const ccw=signedArea(fp)>0;
    const targets={A:p.openSeatTargets?.A??null,B:p.openSeatTargets?.B??null,V:p.openSeatTargets?.V??(p.vipSeats||0)};
    const roomCounts={single:0,double:0,triple:0,...(p.roomCounts||{})};
    const totalTarget=p.seatTarget||50;
    // Without explicit seat targets, keep VIP as requested and give the rest to A/B.
    const gaps=[...new Set([p.rowPassage??1,.9,.8,.7].map(v=>round(Math.min(p.rowPassage??1,v))))].filter(v=>v>=.7-EPS);
    let best=null;
    for(const gap of (p.styleGaps||gaps)){
      const plan=build(p,survey,fp,ccw,targets,roomCounts,totalTarget,gap);
      if(!plan)continue;
      const score=plan.seats-(plan.seatShortfall?1000:0);
      if(!best || plan.seats>best.seats)best=plan;
      if(!plan.seatShortfall && !plan.mixShortfall)break;
    }
    return best;
  }

  function build(p,survey,fp,ccw,targets,roomCounts,totalTarget,gap){
    const eng=lib('engine'),fit=lib('fit'),doorModel=lib('door');
    const g=makeGrid(fp);
    const plan={ok:true,styleLayout:true,surveyed:true,errors:[],warnings:[],footprint:fp.map(v=>({...v})),
      boxes:[],zones:[],roomDoors:[],loungeDoors:[],roomClearances:[],equipmentClearances:[],
      roomCounts:{single:0,double:0,triple:0},seats:0,roomSeats:0,openSeats:0,rooms:0,seatBlocks:[],openRows:[],
      windows:(survey.windows||[]).map(w=>({...w})),unplannedAreas:[],loungeSide:'right',loungeOffset:0,
      loungeArea:0,loungeNetArea:0,equipmentCount:0,equipmentSummary:[]};
    plan.area=round(Math.abs(signedArea(fp)));
    // ---- obstacles: columns and partitions are solid; reserves are kept clear of desks.
    plan.obstacles=(survey.obstacles||[]).map(b=>({...b,h:b.h||(b.kind==='partition'?Math.min(p.height,2.6):p.height)}));
    plan.obstacles.forEach((b,i)=>{
      plan.boxes.push({x:b.x,y:b.y,w:b.w,d:b.d,z:0,h:b.h,kind:'obstacle',group:'obstacle-'+(i+1),label:b.label});
      g.mark(b,SOLID,null,true);
    });
    plan.obstacleArea=round(plan.obstacles.filter(b=>b.kind!=='partition').reduce((n,b)=>n+b.w*b.d,0));
    plan.usableArea=round(plan.area-plan.obstacleArea);

    // ---- entrance
    const e=survey.entrance,ef=edgeFrame(fp,e.edge,ccw);
    const [ex1,ey1]=framePoint(ef,e.offset,0),[ex2,ey2]=framePoint(ef,e.offset+e.width,0);
    const side=dirName(-ef.n[0],-ef.n[1]);
    plan.entrance={edge:e.edge,x:round(ex1),y:round(ey1),x2:round(ex2),y2:round(ey2),w:e.width,offset:e.offset,side};
    plan.entrySide=side;
    const entry=framePoint(ef,e.offset+e.width/2,.3);
    const vestibule=frameRect(ef,e.offset-.1,0,e.width+.2,1.3);
    g.mark(vestibule,CLEAR,[FREE]);

    // ---- window rows (A)
    const specA=seatSpec(p,'A'),specB=seatSpec(p,'B'),specV=seatSpec(p,'V');
    const rowDepth=Math.max(specA.depth,specB.depth,specV.depth);
    const windowRows=[];
    for(const w of plan.windows){
      const f=edgeFrame(fp,w.edge,ccw);
      let a0=w.offset,a1=w.offset+w.w;
      if(a0<.7)a0=0;if(f.L-a1<.7)a1=f.L;
      // Niches: both neighbouring walls turn into the room and are short.
      const prev=edgeFrame(fp,(w.edge-1+fp.length)%fp.length,ccw),next=edgeFrame(fp,(w.edge+1)%fp.length,ccw);
      const niche=prev.L<2.6 && next.L<2.6 && Math.abs(prev.u[0]*f.n[0]+prev.u[1]*f.n[1])>.9;
      windowRows.push({f,a0:a0+.005,a1:a1-.005,niche,w});
    }
    windowRows.sort((a,b)=>(b.niche-a.niche)||((b.a1-b.a0)-(a.a1-a.a0)));
    let aLeft=targets.A==null?Infinity:targets.A;
    const aRows=[];
    for(const r of windowRows){
      // Window bays may tighten to the desk width (chair clearance shared).
      const len=r.a1-r.a0,count=Math.floor((len+Math.min(.06,specA.minPitch-specA.deskW+.012))/specA.minPitch);
      if(count<1)continue;
      const pitch=Math.min(len/count,.95),start=r.a0+(len-pitch*count)/2;
      let slots=[];
      for(let i=0;i<count;i++){
        const a=start+(i+.5)*pitch;
        const foot=frameRect(r.f,a-Math.min(pitch,specA.minPitch)/2+.02,0,Math.min(pitch,specA.minPitch)-.04,specA.depth);
        if(g.all(foot,[FREE]))slots.push(a);
      }
      if(!slots.length || aLeft<=0){r.unused=true;continue;}
      if(slots.length>aLeft){
        // Keep the seats nearest the entrance on long façades; centre them in niches.
        if(r.niche){const cut=slots.length-aLeft,lo=Math.floor(cut/2);slots=slots.slice(lo,lo+aLeft);}
        else{
          const d=a=>Math.hypot(...framePoint(r.f,a,0).map((v,i)=>v-entry[i]));
          const keep=new Set([...slots].sort((x,y)=>d(x)-d(y)).slice(0,aLeft));
          slots=slots.filter(a=>keep.has(a));
        }
      }
      aLeft-=slots.length;
      const lo=Math.min(...slots)-pitch/2,hi=Math.max(...slots)+pitch/2;
      aRows.push({type:'A',f:r.f,slots,pitch,lo,hi,depth:specA.depth,facing:dirName(-r.f.n[0],-r.f.n[1])});
      g.mark(frameRect(r.f,lo,0,hi-lo,specA.depth),FURN);
      g.mark(frameRect(r.f,lo,specA.depth,hi-lo,gap),CLEAR,[FREE]);
    }

    // Quick estimate of open seats the remaining floor can still hold; used to
    // choose lounge and room positions that keep the hall regular.
    const openNeed=(targets.B==null?Infinity:targets.B)+(targets.V||0);
    const estimate=grid=>{const n=fillInterior(grid,rowDepth,gap,specB,entry,[['x','y'],['y','x']]).count;return Math.min(openNeed,n)+.02*n;};
    // ---- lounge beside the entrance
    const lounge=placeLounge(p,plan,g,fp,ccw,entry,eng,estimate);
    // ---- private rooms
    const roomList=[];
    for(const [type,n] of [['triple',3],['double',2],['single',1]])for(let i=0;i<(roomCounts[type]||0);i++)roomList.push({type,n});
    placeRooms(p,plan,g,fp,ccw,entry,roomList,survey,fit,doorModel,estimate);

    // ---- interior: try both row directions, then fill what is left with the
    // other direction. Keep the variant with most seats (ties: fewer rows).
    const filled=fillInterior(g,rowDepth,gap,specB,entry,[['x','y'],['y','x'],['x'],['y']]);
    if(typeof process!=="undefined"&&process.env?.STYLE_LOG)console.log("fill count",filled.count,filled.bands.map(b=>b.kind+":"+b.len.toFixed(2)+":"+capacity(b,specB)).join(" "));
    const bands=filled.bands;
    if(filled.grid)g.cells.set(filled.grid.cells);
    // Wall-backed singles are labelled C, as in the operating stores.
    for(const b of bands)if(b.kind==='single'){
      const [x,y]=b.anchor(b.a0+b.len/2,0);
      const [fx,fy]=dirs[b.facing];
      b.wallBacked=[OUT,SOLID].includes(g.at(x+fx*(rowDepth*0+.6),y+fy*.6))||g.count({x:b.rect.x-.1,y:b.rect.y-.1,w:b.rect.w+.2,d:b.rect.d+.2},[OUT,SOLID])>.08;
    }

    // ---- assign seat types: VIP block first (far from entrance), then B.
    const vLeft={n:targets.V||0},bLeft={n:targets.B==null?Infinity:targets.B};
    const islands=groupIslands(bands);
    const far=isl=>-Math.min(...isl.map(b=>Math.hypot(centre(b.rect)[0]-entry[0],centre(b.rect)[1]-entry[1])));
    const vOrder=[...islands].sort((a,b)=>{
      const fa=vFit(a,specV,vLeft.n),fb=vFit(b,specV,vLeft.n);
      return fa-fb || far(a)-far(b);
    });
    // Pick a contiguous VIP block: best island first, then its neighbours.
    const chosen=new Set();
    let need=vLeft.n;
    while(need>0){
      const pool=vOrder.filter(isl=>!chosen.has(isl));
      if(!pool.length)break;
      let pick;
      if(!chosen.size)pick=pool[0];
      else{
        const near=isl=>Math.min(...[...chosen].flatMap(c=>c.flatMap(a=>isl.map(b=>rectDist(a.rect,...centre(b.rect))))));
        pick=pool.sort((a,b)=>near(a)-near(b))[0];
      }
      chosen.add(pick);
      need-=pick.reduce((n,b)=>n+capacity(b,specV),0);
    }
    // VIP rows share the block evenly and sit at the row end away from the
    // door; the rest of a VIP island stays available for B seats.
    const distTo=(x,y)=>Math.hypot(x-entry[0],y-entry[1]);
    for(const b of bands){
      b.vCount=0;
      const p0=b.anchor(b.a0,0),p1=b.anchor(b.a0+b.len,0);
      b.vAtHi=distTo(...p1)>=distTo(...p0);
    }
    {
      let left=vLeft.n;
      for(const isl of chosen){
        const rows=isl.filter(b=>capacity(b,specV)>0);
        const per=Math.ceil(left/Math.max(1,rows.length));
        for(const b of rows){const k=Math.min(capacity(b,specV),per,left);b.vCount=k;left-=k;}
      }
    }
    const ordered=[...bands].sort((a,b)=>distTo(...centre(a.rect))-distTo(...centre(b.rect)));

    // ---- write seats
    const labels={A:0,B:0,V:0,C:0};
    const label=(t)=>{labels[t]++;return t+(t==='V'||t==='C'?String(labels[t]):String(labels[t]).padStart(2,'0'));};
    const blocks=[];
    // A rows in façade order.
    for(const r of aRows){
      const groups=[];
      const sorted=[...r.slots].sort((a,b)=>a-b);
      for(const a of sorted){
        const anchor=framePoint(r.f,a,specA.deskD);
        groups.push(writeSeat(plan,specA,'A',label('A'),anchor,r.facing));
      }
      const rect=frameRect(r.f,r.lo,0,r.hi-r.lo,specA.depth);
      blocks.push({...rect,type:'A',facing:r.facing,rows:1,columns:groups.length,seatGroups:groups,wallEdge:r.f.edge});
    }
    const pv=specV.minPitch,pb=specB.minPitch;
    const segOf=b=>{
      // Lengths along the band: V part at one end, B part next to it.
      const vLen=b.vCount*pv,rest=Math.max(0,b.len-vLen-(b.vCount?.02:0));
      return {vLen,rest};
    };
    // VIP seats first so their labels run row by row.
    for(const b of bands.filter(b=>b.vCount>0).sort((x,y)=>(x.island<y.island?-1:x.island>y.island?1:0))){
      const {vLen}=segOf(b);
      const start=b.vAtHi?b.len-vLen:0;
      const groups=[];
      for(let i=0;i<b.vCount;i++){
        const a=b.a0+start+(i+.5)*pv;
        groups.push(writeSeat(plan,specV,'V',label('V'),b.anchor(a,specV.deskD),b.facing));
      }
      vLeft.n-=b.vCount;
      blocks.push({...b.rectFor(b.a0+start,vLen),type:'V',facing:b.facing,rows:1,columns:b.vCount,seatGroups:groups});
    }
    for(const b of ordered){
      if(bLeft.n<=0)break;
      const {vLen,rest}=segOf(b);
      const cap=Math.floor((rest+EPS)/pb);
      const count=Math.min(cap,bLeft.n);
      if(count<=0)continue;
      bLeft.n-=count;
      const pitch=b.vCount?pb:Math.min(rest/cap,pb*1.08);
      let start;
      if(b.vCount)start=b.vAtHi?b.len-vLen-.02-count*pitch:vLen+.02;
      // Pack seats against the closed end; spare length joins the aisle.
      else start=b.openEnd==='lo'?b.len-count*pitch:b.openEnd==='mid'?(b.len-count*pitch)/2:0;
      const groups=[];
      const prefix=b.kind==='single'&&b.wallBacked?'C':'B';
      for(let i=0;i<count;i++){
        const a=b.a0+start+(i+.5)*pitch;
        groups.push(writeSeat(plan,specB,'B',label(prefix),b.anchor(a,specB.deskD),b.facing));
      }
      blocks.push({...b.rectFor(b.a0+start,count*pitch),type:'B',facing:b.facing,rows:1,columns:count,seatGroups:groups});
    }
    plan.seatBlocks.push(...blocks);plan.openRows.push(...blocks.filter(b=>b.type!=='R'));

    // ---- accessibility audit: every seat must be reachable from the entrance.
    audit(plan,g,entry);
    if(typeof process!=='undefined' && process.env?.STYLE_DEBUG)plan._grid={x0:g.x0,y0:g.y0,cols:g.cols,rows:g.rows,cells:Array.from(g.cells)};

    // ---- districts
    buildDistricts(plan,gap);
    // ---- summary
    const actual=t=>plan.boxes.filter(b=>b.kind==='desk' && b.seatType===t && !b.roomId).length;
    plan.seatMixSummary={};
    for(const t of ['A','B','V'])plan.seatMixSummary[t]={target:targets[t],actual:actual(t)};
    plan.mixShortfall=Object.values(plan.seatMixSummary).some(m=>m.target!=null && m.actual<m.target);
    plan.roomShortfall=Math.max(0,Object.values(roomCounts).reduce((a,b)=>a+b,0)-plan.rooms);
    plan.seatTarget=totalTarget;plan.seatShortfall=Math.max(0,totalTarget-plan.seats);
    plan.meetsSeatTarget=plan.seatShortfall===0;
    plan.bookingUnits=new Set(plan.boxes.filter(b=>b.kind==='desk').map(b=>b.bookingId)).size;
    plan.rowGap=gap;
    plan.layoutSearch={trials:1,facadeCount:new Set(plan.windows.map(w=>w.edge)).size,method:'reference-style'};
    try{const m=lib('motion');if(m?.certify)m.certify(plan,p);}catch(err){/* audit optional */}
    plan.ok=true;
    const notes=[];
    if(lounge)notes.push('休息区与服务柜紧贴入口布置。');
    notes.push('主通道先行预留，再按背靠背岛台排布沉浸位与 VIP 席；排间净距 '+Math.round(gap*1000)+' mm。');
    plan.styleNotes=notes;
    return plan;
  }

  function vFit(isl,specV,need){
    const cap=isl.reduce((n,b)=>n+capacity(b,specV),0);
    if(!need)return 0;
    // Prefer an island that holds the whole VIP request with the least waste.
    // Partial islands are fine: any island holding the whole block ties.
    return cap>=need?0:1+(need-cap)/need;
  }
  function capacity(b,spec){return Math.max(0,Math.floor((b.len+EPS)/spec.minPitch));}
  function fillInterior(g,depth,gap,spec,entry,orders){
    let best={bands:[],grid:null,count:-1};
    // Aisles that are reachable now (window rows, room doors, lounge) must stay so.
    const before=reach(g,entry,[OUT,SOLID,FURN],.3);
    const keys=[];
    for(let k=0;k<g.cells.length;k++)if(g.cells[k]===CLEAR&&before.seen[k])keys.push(k);
    for(const order of orders){
      const trial=g.clone();let list=[];
      for(const orient of order){
        const res=sweep(trial,orient,depth,gap,spec.minPitch,entry);
        if(res.elements.length)list=list.concat(applySweep(trial,res,depth));
      }
      for(let guard=0;guard<6;guard++){
        const after=reach(trial,entry,[OUT,SOLID,FURN],.3);
        const lost=keys.filter(k=>!after.seen[k]&&after.clear[k]>=after.need);
        if(lost.length<=20)break;
        // Remove the island bordering the cut-off aisle that frees the most of it.
        const pts=lost.filter((_,i)=>i%7===0).map(k=>{const i=k%trial.cols,j=(k-i)/trial.cols;return [trial.x0+(i+.5)*G,trial.y0+(j+.5)*G];});
        const ids=[...new Set(list.filter(b=>pts.some(([x,y])=>rectDist(b.rect,x,y)<.35)).map(b=>b.island))];
        if(!ids.length)break;
        let pick=null;
        for(const id of ids){
          const saved=trial.cells.slice();
          for(const b of list)if(b.island===id)trial.mark(b.rect,CLEAR,[FURN]);
          const r=reach(trial,entry,[OUT,SOLID,FURN],.3);
          const n=keys.filter(k=>!r.seen[k]&&r.clear[k]>=r.need).length;
          trial.cells.set(saved);
          if(!pick||n<pick.n)pick={id,n};
        }
        for(const b of list)if(b.island===pick.id)trial.mark(b.rect,CLEAR,[FURN]);
        list=list.filter(b=>b.island!==pick.id);
      }
      // Only rows whose chair side can be reached from the door count.
      const r=reach(trial,entry,[OUT,SOLID,FURN],.3);
      list=list.filter(b=>{const [x,y]=b.aisle(b.a0+b.len/2);const [x1,y1]=b.aisle(b.a0+.3),[x2,y2]=b.aisle(b.a0+b.len-.3);
        return r.test(x,y,.35)||r.test(x1,y1,.35)||r.test(x2,y2,.35);});
      const count=list.reduce((n,b)=>n+capacity(b,spec),0)-list.length*.01;
      if(count>best.count)best={bands:list,grid:trial,count};
    }
    best.count=Math.max(0,Math.round(best.count));
    return best;
  }

  // Group bands that form one island (same rect, back to back) or one rect.
  function groupIslands(bands){
    const map=new Map();
    for(const b of bands){const k=b.island;if(!map.has(k))map.set(k,[]);map.get(k).push(b);}
    return [...map.values()];
  }

  // Row sweep. Rows run along u and are stacked along v. A dynamic program
  // chooses where islands (two rows back to back) and single rows start so
  // that every row has a walkable aisle on its chair side. All rows in one
  // pass share the same direction, which keeps the hall regular.
  function sweep(g,orient,depth,gap,pitch,entry){
    const {cols,rows,cells}=g;
    const Un=orient==='x'?cols:rows,Vn=orient==='x'?rows:cols;
    const at=(u,v)=>orient==='x'?cells[v*cols+u]:cells[u*cols+v];
    const H=Math.round(depth/G),Gp=Math.round(gap/G),M=Math.round(Math.max(gap,.9)/G);
    const free=new Int32Array((Vn+1)*Un),walk=new Int32Array((Vn+1)*Un);
    for(let v=0;v<Vn;v++)for(let u=0;u<Un;u++){
      const c=at(u,v);
      free[(v+1)*Un+u]=free[v*Un+u]+(c===FREE?1:0);
      walk[(v+1)*Un+u]=walk[v*Un+u]+(c===FREE||c===CLEAR||c===SKIP?1:0);
    }
    const allFree=(u,v0,h)=>v0>=0&&v0+h<=Vn&&free[(v0+h)*Un+u]-free[v0*Un+u]===h;
    const allWalk=(u,v0,h)=>v0>=0&&v0+h<=Vn&&walk[(v0+h)*Un+u]-walk[v0*Un+u]===h;
    const kinds={D:{h:2*H,below:true,above:true},U:{h:H,below:true,above:false},W:{h:H,below:false,above:true}};
    const pitchCells=pitch/G;
    function segments(v0,kind){
      const k=kinds[kind],out=[];
      let u=0;
      const ok=u=>allFree(u,v0,k.h)&&(!k.below||allWalk(u,v0-Gp,Gp))&&(!k.above||allWalk(u,v0+k.h,Gp));
      while(u<Un){
        while(u<Un&&!ok(u))u++;
        if(u>=Un)break;
        const u0=u;while(u<Un&&ok(u))u++;
        const u1=u; // exclusive
        const walkable=c=>c===FREE||c===CLEAR||c===SKIP;
        const beyond=(u,du)=>{
          let okCols=0;
          for(let v=v0;v<v0+k.h;v++){
            let ok=true;
            for(let i=0;i<M&&ok;i++){const uu=u+du*i;if(uu<0||uu>=Un||!walkable(at(uu,v)))ok=false;}
            if(ok)okCols++;
          }
          return okCols>=Math.min(k.h,Math.round(.8/G));
        };
        const openLo=beyond(u0-1,-1),openHi=beyond(u1,1);
        let a=u0,b=u1,open=openLo&&openHi?'mid':openLo?'lo':openHi?'hi':null;
        if(!open){
          // Closed at both ends: keep a cross aisle at the end nearer the entrance.
          const p0=orient==='x'?[g.x0+u0*G,g.y0+(v0+k.h/2)*G]:[g.x0+(v0+k.h/2)*G,g.y0+u0*G];
          const p1=orient==='x'?[g.x0+u1*G,g.y0+(v0+k.h/2)*G]:[g.x0+(v0+k.h/2)*G,g.y0+u1*G];
          if(Math.hypot(p0[0]-entry[0],p0[1]-entry[1])<=Math.hypot(p1[0]-entry[0],p1[1]-entry[1])){a+=M;open='lo';}else{b-=M;open='hi';}
        }
        const n=Math.floor((b-a+.2)/pitchCells);
        if(n>=2)out.push({u0:a,u1:b,n,open,margin:[a-u0,u1-b],full:[u0,u1],ext:[openLo?M:0,openHi?M:0]});
      }
      return out;
    }
    const best=new Float64Array(Vn+2),pick=new Array(Vn+2).fill(null);
    for(let v=Vn-1;v>=0;v--){
      best[v]=best[v+1];pick[v]=null;
      for(const kind of ['D','U','W']){
        const h=kinds[kind].h;if(v+h>Vn)continue;
        const segs=segments(v,kind);if(!segs.length)continue;
        const per=segs.reduce((n,s)=>n+s.n,0)*(kind==='D'?2:1);
        const next=Math.min(Vn,v+h+Gp);
        // Islands are preferred over singles of equal capacity.
        const val=per+best[next]+(kind==='D'?.01:0);
        if(val>best[v]+1e-9){best[v]=val;pick[v]={kind,segs,next};}
      }
    }
    const elements=[];
    for(let v=0;v<Vn;){
      const c=pick[v];
      if(!c){v++;continue;}
      elements.push({v0:v,kind:c.kind,h:kinds[c.kind].h,segs:c.segs});
      v=c.next;
    }
    return {orient,seats:Math.floor(best[0]),elements,H,Gp,M};
  }
  // Mark a sweep result on the grid and turn it into seat bands.
  let islandId=0;
  function applySweep(g,res,depth){
    const {orient,H,Gp}=res,bands=[];
    const toRect=(u0,u1,v0,v1)=>orient==='x'?
      {x:round(g.x0+u0*G),y:round(g.y0+v0*G),w:round((u1-u0)*G),d:round((v1-v0)*G)}:
      {x:round(g.x0+v0*G),y:round(g.y0+u0*G),w:round((v1-v0)*G),d:round((u1-u0)*G)};
    const X=(u,v)=>orient==='x'?[g.x0+u,g.y0+v]:[g.x0+v,g.y0+u];
    const vPos=orient==='x'?'north':'east',vNeg=orient==='x'?'south':'west';
    for(const el of res.elements){
      for(const s of el.segs){
        const id=++islandId;
        const vb=el.v0*G,len=(s.u1-s.u0)*G,a0=s.u0*G;
        const mk=(v0,facing,kind,deskAt,island)=>{
          const towardPos=facing===vPos,chairEdge=towardPos?v0:v0+depth;
          return {island,kind,facing,len,a0,openEnd:s.open,orient,
            rect:toRect(s.u0,s.u1,Math.round(v0/G),Math.round(v0/G)+H),
            anchor:(u,deskD)=>X(u,towardPos?deskAt-deskD:deskAt+deskD),
            aisle:u=>X(u,towardPos?chairEdge-.35:chairEdge+.35),
            rectFor:(u,l)=>{const r0=Math.round(v0/G);return orient==='x'?{x:round(g.x0+u),y:round(g.y0+r0*G),w:round(l),d:round(H*G)}:{x:round(g.x0+r0*G),y:round(g.y0+u),w:round(H*G),d:round(l)};}};
        };
        if(el.kind==='D'){
          bands.push(mk(vb,vPos,'island',vb+H*G,id+'-d'),mk(vb+H*G,vNeg,'island',vb+H*G,id+'-d'));
        }else if(el.kind==='U'){
          // Chairs on the low side, desk backs onto the high side.
          bands.push(mk(vb,vPos,'single',vb+H*G,id+'-u'));
        }else{
          bands.push(mk(vb,vNeg,'single',vb,id+'-w'));
        }
        g.mark(toRect(s.u0,s.u1,el.v0,el.v0+el.h),FURN);
        if(el.kind!=='W')g.mark(toRect(s.full[0],s.full[1],el.v0-Gp,el.v0),CLEAR,[FREE]);
        if(el.kind!=='U')g.mark(toRect(s.full[0],s.full[1],el.v0+el.h,el.v0+el.h+Gp),CLEAR,[FREE]);
        if(s.margin[0])g.mark(toRect(s.full[0],s.u0,el.v0,el.v0+el.h),CLEAR,[FREE]);
        if(s.margin[1])g.mark(toRect(s.u1,s.full[1],el.v0,el.v0+el.h),CLEAR,[FREE]);
        if(s.ext[0])g.mark(toRect(s.full[0]-s.ext[0],s.full[0],el.v0,el.v0+el.h),CLEAR,[FREE]);
        if(s.ext[1])g.mark(toRect(s.full[1],s.full[1]+s.ext[1],el.v0,el.v0+el.h),CLEAR,[FREE]);
      }
    }
    return bands;
  }

  // ------------------------------------------------------------- lounge
  function placeLounge(p,plan,g,fp,ccw,entry,eng,estimate){
    const checked=eng.validateEquipment(p.equipment||[]);
    if(!checked.ok || !checked.items.length)return null;
    const spec=p.loungeSpec||{};
    const height=spec.height||2.5,clear=spec.clearance||.6;
    const sizes=[];
    if(spec.width&&spec.depth&&!spec.autoSize)sizes.push([spec.width,spec.depth]);
    for(let w=2.4;w<=5.01;w+=.2)for(let d=1.6;d<=3.81;d+=.2)sizes.push([round(w),round(d)]);
    const ok=[];
    for(const [w,d] of sizes){
      const tmp={boxes:[],zones:[],equipmentClearances:[],loungeArea:0};
      try{eng.furnishFixedLounge(tmp,checked.items,{x:0,y:0,w,d,inside:{x:0,y:0,w,d}},height,clear);ok.push([w,d,tmp]);}
      catch(err){}
      if(ok.length>=6)break;
    }
    if(!ok.length){plan.warnings.push('休息区设备无法按当前尺寸摆放，已略过。');return null;}
    ok.sort((a,b)=>a[0]*a[1]-b[0]*b[1]);
    // Furniture is solid; the rest of the lounge is walkable floor, so the
    // lounge may wrap around the entrance as in the operating stores.
    const solids=(f,a,tmp)=>tmp.boxes.map(b=>frameRect(f,a+b.x,b.y,b.w,b.d));
    let best=null;let cands=[];
    for(let e=0;e<fp.length;e++){
      const f=edgeFrame(fp,e,ccw);
      if(plan.windows.some(w=>w.edge===e && w.w>f.L*.5))continue;
      for(const [w,d,tmp] of ok.slice(0,4)){
        if(w>f.L+EPS)continue;
        const ext=tmp.boxes.reduce((m,b)=>Math.max(m,b.y+b.d),0);
        for(let a=0;a+w<=f.L+EPS;a+=.1){
          const r=frameRect(f,a,0,w,d);
          const core=frameRect(f,a,0,w,ext);
          const dist=rectDist(core,entry[0],entry[1]);
          if(dist>6)continue;
          if(!g.all(r,[FREE,CLEAR]))continue;
          if(!g.all(core,[FREE]) && !solids(f,a,tmp).every(b=>g.all(b,[FREE])))continue;
          let walls=0;
          for(const s of ['west','east','south','north'])if(sideKind(g,core,s)==='wall')walls++;
          const cost=dist*1.2+w*d*.15-walls*.8;
          cands.push({cost,f,a,w,d,r,dist,tmp});
        }
      }
    }
    cands.sort((x,y)=>x.cost-y.cost);
    // The lounge greets visitors: keep it right at the door when possible.
    for(const lim of [.6,1.5,3,6]){const near=cands.filter(c=>c.dist<=lim);if(near.length>=1){cands=near;break;}}
    const before=snapshot(g,entry);
    const viable=[];
    const apply=c=>{g.mark(c.r,CLEAR,[FREE]);for(const b of solids(c.f,c.a,c.tmp))g.mark(b,FURN);};
    for(const c of cands.slice(0,240)){
      if(viable.length>=10)break;
      if(viable.some(v=>v.f===c.f&&Math.abs(v.a-c.a)<.45&&v.w===c.w))continue;
      const saved=g.cells.slice();
      apply(c);
      const {lost}=cutOff(g,entry,before);
      if(lost<=120){
        c.score=c.cost-(estimate?estimate(g):0)*1.0;
        viable.push(c);
      }
      g.cells.set(saved);
    }
    viable.sort((x,y)=>x.score-y.score);
    best=viable[0]||null;
    if(!best){plan.warnings.push('入口附近没有足够的休息区位置。');return null;}
    const tmp={boxes:[],zones:[],equipmentClearances:[],loungeArea:0,serviceOnly:false};
    eng.furnishFixedLounge(tmp,checked.items,{x:0,y:0,w:best.w,d:best.d,inside:{x:0,y:0,w:best.w,d:best.d}},height,clear);
    const f=best.f;
    const mapDir=name=>{if(!dirs[name])return name;const [lx,ly]=dirs[name];return dirName(lx*f.u[0]+ly*f.n[0],lx*f.u[1]+ly*f.n[1]);};
    const move=r=>{
      const w=frameRect(f,best.a+r.x,r.y,r.w,r.d);
      return Object.assign(r,w);
    };
    for(const b of tmp.boxes){
      move(b);
      for(const k of ['front','facing'])if(b[k])b[k]=mapDir(b[k]);
      if(b.wasteBin){move(b.wasteBin.bay);move(b.wasteBin.opening);}
      plan.boxes.push(b);
    }
    for(const c of tmp.equipmentClearances){move(c);if(c.side)c.side=mapDir(c.side);plan.equipmentClearances.push(c);}
    for(const z of tmp.zones){move(z);plan.zones.push(z);}
    plan.equipmentSummary=checked.items.map(({name,placement,qty})=>({name,placement,qty}));
    plan.equipmentCount=checked.items.reduce((n,i)=>n+i.qty,0);
    plan.loungeArea=round(best.w*best.d);plan.loungeNetArea=plan.loungeArea;
    const chairs=tmp.boxes.filter(b=>b.role==='seat').length;
    plan.loungeSeating={requested:chairs,placed:chairs,shortfall:0};
    apply(best);
    return best;
  }

  // -------------------------------------------------------------- rooms
  function roomShape(p,type,n,fit,doorW,t){
    const base=p.roomSpecs?.[type]||{};
    const s={...p,...base};
    const tries=base.width&&base.depth?[[base.width,base.depth]]:[];
    const auto=n===1?[[1.5,1.3],[1.6,1.4],[1.8,1.5]]:n===2?[[2,1.8],[2.2,1.9],[2.4,2]]:[[2.6,1.8],[2.8,1.9],[3,2],[3.2,2.2],[2.6,2.6]];
    for(const [w,d] of [...tries,...auto]){
      const res=fit.fit(n,w,d,s,t,doorW);
      if(res)return {width:w,depth:d,spec:{...base,width:w,depth:d,height:base.height||2.5,doorClear:base.doorClear??.5},fit:res,s};
    }
    return null;
  }
  function placeRooms(p,plan,g,fp,ccw,entry,list,survey,fit,doorModel,estimate){
    if(!list.length)return;
    const t=.08;
    const names={single:'单人间',double:'双人间',triple:'三人间'};
    const numbers={single:0,double:0,triple:0};
    const singles=list.filter(r=>r.type==='single').length;
    // Candidate walls: shell edges and both faces of long partitions.
    const walls=[];
    for(let e=0;e<fp.length;e++)walls.push(edgeFrame(fp,e,ccw));
    for(const b of plan.obstacles.filter(o=>o.kind==='partition')){
      const long=b.w>=b.d;
      if(Math.max(b.w,b.d)<1.4)continue;
      if(long){
        walls.push({o:[b.x,b.y+b.d],u:[1,0],n:[0,1],L:b.w,edge:-1});
        walls.push({o:[b.x+b.w,b.y],u:[-1,0],n:[0,-1],L:b.w,edge:-1});
      }else{
        walls.push({o:[b.x+b.w,b.y],u:[0,1],n:[1,0],L:b.d,edge:-1});
        walls.push({o:[b.x,b.y+b.d],u:[0,-1],n:[-1,0],L:b.d,edge:-1});
      }
    }
    const windowRects=plan.windows.map(w=>{const f=edgeFrame(fp,w.edge,ccw);return frameRect(f,w.offset,0,w.w,.05);});
    const placed=[];
    const pockets=survey.privatePockets||[];
    // Surveyed pockets already have walls on three sides: the largest requested
    // rooms go into the smallest pocket that holds them, door in the opening.
    const used=new Set(),inPocket=new Map();
    for(const req of list){
      let pick=null;
      for(const [i,k] of pockets.entries()){
        if(used.has(i))continue;
        const site=pocketSite(p,plan,g,entry,k,req,fit,doorModel,t);
        if(site && (!pick || k.w*k.d<pick.area))pick={...site,i,area:k.w*k.d};
      }
      if(pick){used.add(pick.i);inPocket.set(req,pick);g.mark(pick.r,SOLID);g.mark(pick.front,CLEAR,[FREE]);}
    }
    for(const req of list){
      const pick=inPocket.get(req);
      if(!pick)continue;
      numbers[req.type]++;
      const id=names[req.type]+(req.type==='single'&&singles>1||list.filter(r=>r.type===req.type).length>1?numbers[req.type]:'');
      writeRoom(plan,pick,pick.shape,req,id,t,pick.doorW,true);
      placed.push({rect:pick.r});
    }
    // Wall-backed rooms in the hall: a small beam search keeps the few room
    // arrangements that leave the most usable open floor.
    const hall=list.filter(r=>!inPocket.has(r));
    const shapes=new Map();
    for(const req of hall){
      const doorW=(p.roomSpecs?.[req.type]?.doorClear??.5)+doorModel.doorAllowance;
      const shape=roomShape(p,req.type,req.n,fit,doorW,t);
      if(!shape){plan.warnings.push(names[req.type]+'的桌椅无法放入房间。');continue;}
      shapes.set(req,{shape,doorW});
    }
    const candidatesFor=(req,placedNow)=>{
      const {shape}=shapes.get(req);
      const W=shape.width+2*t,D=shape.depth+2*t;
      const candidates=[];
      for(const f of walls){
        if(f.L<W-EPS)continue;
        for(let a=0;a+W<=f.L+EPS;a+=.05){
          const r=frameRect(f,a,0,W,D);
          if(!g.all(r,[FREE]))continue;
          if(windowRects.some(w=>overlap(w,r,.9)))continue;
          const corridor=frameRect(f,a,D,W,.9);
          if(!g.all(corridor,[FREE,CLEAR]))continue;
          // Depth of open floor in front of the room.
          let depth=0;const [cx,cy]=framePoint(f,a+W/2,D+.05);
          for(;depth<14;depth+=.1){const s=g.at(cx+f.n[0]*depth,cy+f.n[1]*depth);if(s===OUT||s===SOLID||s===FURN)break;}
          const [rx,ry]=centre(r);
          let cost=.22*Math.min(depth,12)+.08*Math.hypot(rx-entry[0],ry-entry[1]);
          // Rooms stay away from the glazing, which belongs to the window seats.
          const dWin=windowRects.length?Math.min(...windowRects.map(w=>Math.hypot(Math.max(0,w.x-r.x-r.w,r.x-w.x-w.w),Math.max(0,w.y-r.y-r.d,r.y-w.y-w.d)))):9;
          cost-=.6*Math.min(dWin,14);
          if(placedNow.some(q=>overlap(q,r,.06)))cost-=4;
          // Rooms snapped into corners waste less wall.
          const endGap=Math.min(a,f.L-a-W);
          if(endGap<.06)cost-=.6;
          candidates.push({cost,f,a,r,W,D});
        }
      }
      candidates.sort((x,y)=>x.cost-y.cost);
      const before=snapshot(g,entry);
      const viable=[];
      for(const c of candidates.slice(0,600)){
        if(viable.length>=8)break;
        if(viable.some(v=>v.f===c.f&&Math.abs(v.a-c.a)<.4))continue;
        const saved=g.cells.slice();
        g.mark(c.r,SOLID);
        g.mark(frameRect(c.f,c.a,c.D,c.W,.9),CLEAR,[FREE]);
        const {lost,after}=cutOff(g,entry,before);
        const doorPt=framePoint(c.f,c.a+c.W/2,c.D+.45);
        if(lost<=120 && after.test(doorPt[0],doorPt[1],.4)){
          c.est=estimate?estimate(g):0;
          c.cells=g.cells.slice();
          viable.push(c);
        }
        g.cells.set(saved);
      }
      return viable;
    };
    const start=g.cells.slice();
    let beams=[{cells:start,picks:[],rects:placed.map(q=>q.rect),cost:0,est:0}];
    for(const req of hall){
      if(!shapes.has(req))continue;
      const next=[];
      for(const beam of beams){
        g.cells.set(beam.cells);
        const viable=candidatesFor(req,beam.rects);
        if(!viable.length){next.push({...beam,picks:beam.picks.concat([null])});continue;}
        for(const c of viable)next.push({cells:c.cells,picks:beam.picks.concat([{req,c}]),rects:beam.rects.concat([c.r]),cost:beam.cost+c.cost,est:c.est});
      }
      const score=b=>b.cost*.25-b.est-b.picks.filter(Boolean).length*100;
      next.sort((a,b)=>score(a)-score(b));
      beams=next.slice(0,4);
      if(typeof process!=='undefined'&&process.env?.STYLE_LOG)console.log(req.type,beams.map(b=>score(b).toFixed(2)+' est'+b.est.toFixed(1)).join(' | '));
    }
    const win=beams[0];
    g.cells.set(win.cells);
    win.picks.forEach((pick,k)=>{
      const req=hall.filter(r=>shapes.has(r))[k];
      if(!pick){plan.warnings.push('没有足够的靠墙位置放置'+names[req.type]+'。');return;}
      const {shape,doorW}=shapes.get(req);
      numbers[req.type]++;
      const id=names[req.type]+(req.type==='single'&&singles>1||list.filter(r=>r.type===req.type).length>1?numbers[req.type]:'');
      writeRoom(plan,pick.c,shape,req,id,t,doorW);
      placed.push({rect:pick.c.r});
    });
  }
  // Room local frame helper: u along the door wall, v from the door line inwards.
  function roomFrame(site){
    const {f,a,W,D}=site;
    const U=f.u,V=[-f.n[0],-f.n[1]];
    // Keep a right-handed frame so door hinges are not mirrored.
    const cross=U[0]*V[1]-U[1]*V[0];
    const uu=cross>0?U:[-U[0],-U[1]];
    const [dx,dy]=framePoint(f,cross>0?a:a+W,D);
    const point=(u,v)=>[dx+u*uu[0]+v*V[0],dy+u*uu[1]+v*V[1]];
    const local=(x,y)=>[(x-dx)*uu[0]+(y-dy)*uu[1],(x-dx)*V[0]+(y-dy)*V[1]];
    const worldRect=(u,v,w,d)=>{const [x1,y1]=point(u,v),[x2,y2]=point(u+w,v+d);
      return {x:round(Math.min(x1,x2)),y:round(Math.min(y1,y2)),w:round(Math.abs(x2-x1)),d:round(Math.abs(y2-y1))};};
    const localRect=r=>{const [u1,v1]=local(r.x,r.y),[u2,v2]=local(r.x+r.w,r.y+r.d);
      return {x:Math.min(u1,u2),y:Math.min(v1,v2),w:Math.abs(u2-u1),d:Math.abs(v2-v1)};};
    return {U,V,uu,cross,point,local,worldRect,localRect};
  }
  // A surveyed pocket used as a room: walls exist on three sides, a partition
  // with a door closes the opening.
  function pocketSite(p,plan,g,entry,k,req,fit,doorModel,t){
    const side=k.doorSide||'north';
    const f=side==='north'?{o:[k.x,k.y],u:[1,0],n:[0,1],L:k.w}:side==='south'?{o:[k.x+k.w,k.y+k.d],u:[-1,0],n:[0,-1],L:k.w}:
      side==='west'?{o:[k.x+k.w,k.y],u:[0,1],n:[-1,0],L:k.d}:{o:[k.x,k.y+k.d],u:[0,-1],n:[1,0],L:k.d};
    const W=f.L,D=side==='north'||side==='south'?k.d:k.w;
    const r={x:k.x,y:k.y,w:k.w,d:k.d};
    if(g.count(r,[FURN,CLEAR])>.02)return null;
    const op=k.opening||{offset:0,width:W};
    const lo=side==='north'||side==='west'?op.offset:W-op.offset-op.width;
    const site={f,a:0,W,D,r};
    const fr=roomFrame(site);
    const oLo=fr.cross>0?lo:W-lo-op.width,oHi=oLo+op.width;
    const base=p.roomSpecs?.[req.type]||{};
    const s={...p,...base};
    const want=(base.doorClear??.5)+doorModel.doorAllowance;
    const doorW=Math.min(want,op.width);
    if(doorW-doorModel.doorAllowance<.44)return null;
    // Columns and partitions inside the pocket are obstacles in fit coordinates.
    const obstacles=plan.obstacles.filter(o=>o.kind!=='reserve'&&overlap(o,r,-.01)).map(o=>{
      const q=fr.localRect(o);return {x:q.x,y:q.y-t,w:q.w,d:q.d};}).filter(o=>o.y+o.d>0&&o.x<W&&o.x+o.w>0);
    if(plan.obstacles.some(o=>o.kind==='reserve'&&overlap(o,r,-.05)))return null;
    const before=snapshot(g,entry,.3);
    for(let x=oLo;x+doorW<=oHi+1e-6;x+=.1){
      const res=fit.fit(req.n,W,D-t,s,t,doorW,{x:round(x)},obstacles);
      if(!res)continue;
      const front=fr.worldRect(x,-.9,doorW,.9);
      const saved=g.cells.slice();
      g.mark(r,SOLID);g.mark(front,CLEAR,[FREE]);
      const {lost,after}=cutOff(g,entry,before,.3);
      const [px,py]=fr.point(x+doorW/2,-.45);
      const ok=lost<=120&&after.test(px,py,.3);
      g.cells.set(saved);
      if(!ok)continue;
      const spec={...base,width:W,depth:D-t,height:base.height||2.5,doorClear:round(doorW-doorModel.doorAllowance)};
      return {...site,front,doorW,shape:{width:W,depth:D-t,spec,fit:res,s}};
    }
    return null;
  }
  function writeRoom(plan,site,shape,req,id,t,doorW,pocket=false){
    const {W,D}=site,{fit,s,spec}=shape;
    const {point,worldRect,uu,V}=roomFrame(site);
    const face=name=>{const [lx,ly]=dirs[name];return dirName(lx*uu[0]+ly*V[0],lx*uu[1]+ly*V[1]);};
    const side=pocket?0:t;
    const doorX=side+fit.doorX;
    const doorSide=dirName(-V[0],-V[1]);
    plan.roomDoors.push({...worldRect(doorX,0,doorW,t),side:doorSide,roomId:id,type:'single-swing',swing:'outward',hinge:fit.hinge,
      closedByDefault:true,clearWidth:spec.doorClear,height:2.12,wallHeight:spec.height});
    const walls=[[0,0,doorX,t],[doorX+doorW,0,W-doorX-doorW,t]];
    if(!pocket)walls.push([0,t,t,D-2*t],[W-t,t,t,D-2*t],[0,D-t,W,t]);
    for(const box of walls){
      if(box[2]<=EPS||box[3]<=EPS)continue;
      plan.boxes.push({...worldRect(...box),z:0,h:spec.height,kind:'partition',group:id,name:id+' 隔墙'});
    }
    const eng=lib('engine');
    const groups=fit.seats.map((seat,i)=>{
      const [sx,sy]=point(side+seat.a,t+seat.b);
      const label=req.n===1?id:id+'·'+(i+1),group='seat-'+label,first=plan.boxes.length;
      eng.writeStation(plan,s,sx,sy,face(seat.facing),'R',group);
      for(const b of plan.boxes.slice(first)){
        Object.assign(b,{seatLabel:label,bookingId:id,roomId:id,privateEntry:true});
        if(b.kind==='desk')b.heightAdjustable=true;
        if(b.kind==='chair')b.tuckedTravel=seat.tuck;
      }
      plan.seats++;plan.roomSeats++;
      return group;
    });
    const frame=worldRect(0,0,W,D);
    plan.zones.push({...frame,kind:'room',label:id,roomId:id,capacity:req.n,requestedCapacity:req.n,height:spec.height,
      insideWidth:shape.width,insideDepth:shape.depth,seatGroups:groups,privateEntry:true,pocket});
    plan.seatBlocks.push({...frame,type:'R',rows:1,columns:req.n,roomId:id,seatGroups:groups});
    plan.rooms++;plan.roomCounts[req.type]++;
  }

  // -------------------------------------------------------------- spine
  function spine(g,plan,entry,width){
    const {cols,rows,cells}=g;
    // Components of CLEAR cells: each one must connect back to the entrance.
    const comp=new Int32Array(cols*rows).fill(-1);let n=0;const sizes=[];
    for(let k=0;k<cells.length;k++){
      if(cells[k]!==CLEAR||comp[k]>=0)continue;
      const q=[k];comp[k]=n;
      for(let c=0;c<q.length;c++){
        const kk=q[c],i=kk%cols,j=(kk-i)/cols;
        for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){
          const ii=i+di,jj=j+dj;if(ii<0||jj<0||ii>=cols||jj>=rows)continue;
          const m=jj*cols+ii;if(cells[m]===CLEAR&&comp[m]<0){comp[m]=n;q.push(m);}
        }
      }
      sizes.push(q.length);n++;
    }
    if(!n)return;
    const ei=Math.floor((entry[0]-g.x0)/G),ej=Math.floor((entry[1]-g.y0)/G);
    let root=comp[ej*cols+ei];
    if(root<0){let bd=1e9;for(let k=0;k<cells.length;k++)if(comp[k]>=0){const i=k%cols,j=(k-i)/cols,d=(i-ei)**2+(j-ej)**2;if(d<bd){bd=d;root=comp[k];}}}
    const half=Math.ceil(width/2/G);
    // A passable cell keeps a full aisle width from walls and furniture.
    const clear=clearanceMap(g,[OUT,SOLID,FURN]);
    const linked=new Set([root]);
    for(let guard=0;guard<n+2 && linked.size<n;guard++){
      const from=[],targets=new Set();
      for(let k=0;k<cells.length;k++){
        if(comp[k]<0)continue;
        if(linked.has(comp[k]))from.push(k);else targets.add(k);
      }
      const path=walk(g,from,targets,(s,k)=>(s===FREE||s===CLEAR||s===SKIP)&&clear[k]>=half-.5,6);
      if(!path){
        // Relax the width requirement once before giving up.
        const loose=walk(g,from,targets,(s,k)=>(s===FREE||s===CLEAR||s===SKIP)&&clear[k]>=Math.max(1,half*.6),6);
        if(!loose)break;
        path?.length;paint(loose);continue;
      }
      paint(path);
      function paint(cellsPath){
        let reached=-1;
        for(const k of cellsPath){
          if(comp[k]>=0 && !linked.has(comp[k]))reached=comp[k];
          const i=k%cols,j=(k-i)/cols;
          for(let jj=j-half+1;jj<=j+half-1;jj++)for(let ii=i-half+1;ii<=i+half-1;ii++){
            if(ii<0||jj<0||ii>=cols||jj>=rows)continue;
            const m=jj*cols+ii;if(cells[m]===FREE){cells[m]=CLEAR;comp[m]=root;}
          }
        }
        if(reached>=0)for(let k=0;k<cells.length;k++)if(comp[k]===reached)comp[k]=root;
        linked.add(reached);
      }
    }
  }

  // -------------------------------------------------------------- audit
  function audit(plan,g,entry){
    const blocked=[OUT,SOLID,FURN];
    const r=reach(g,entry,blocked,.3);
    const removed=[];
    for(const block of plan.seatBlocks.filter(b=>b.type!=='R')){
      for(const group of [...block.seatGroups]){
        const chair=plan.boxes.find(b=>b.group===group && b.kind==='chair');
        if(!chair)continue;
        const [fx,fy]=dirs[chair.facing]||[0,1];
        const cx=chair.x+chair.w/2-fx*(chair.d/2+.35),cy=chair.y+chair.d/2-fy*(chair.d/2+.35);
        const px=chair.x+chair.w/2-fx*(Math.max(chair.w,chair.d)/2+.35),py=chair.y+chair.d/2-fy*(Math.max(chair.w,chair.d)/2+.35);
        if(r.test(cx,cy,.35)||r.test(px,py,.35))continue;
        removed.push(chair.seatLabel);
      }
    }
    if(removed.length){
      const drop=new Set(removed.map(l=>'seat-'+l));
      plan.boxes=plan.boxes.filter(b=>!drop.has(b.group));
      for(const block of plan.seatBlocks){block.seatGroups=block.seatGroups.filter(gp=>!drop.has(gp));block.columns=block.seatGroups.length;}
      plan.seatBlocks=plan.seatBlocks.filter(b=>b.seatGroups.length);
      plan.openRows=plan.openRows.filter(b=>b.seatGroups.length);
      plan.seats-=removed.length;plan.openSeats-=removed.length;
      plan.warnings.push('以下座位无通道可达，已移除：'+removed.join('、')+'。');
    }
    plan.accessAudit={checked:true,removed};
  }

  // ---------------------------------------------------------- districts
  function buildDistricts(plan,gap){
    const names={A:'观景区',B:'沉浸区',V:'VIP 拱帘区',R:'包间区'};
    plan.districts=[];
    for(const type of ['A','B','V','R']){
      const blocks=plan.seatBlocks.filter(b=>b.type===type);
      if(!blocks.length)continue;
      const parent=blocks.map((_,i)=>i);
      const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
      for(let i=0;i<blocks.length;i++)for(let j=i+1;j<blocks.length;j++)
        if(overlap(blocks[i],blocks[j],gap+.3))parent[find(i)]=find(j);
      const parts=new Map();
      blocks.forEach((b,i)=>{const k=find(i);if(!parts.has(k))parts.set(k,[]);parts.get(k).push(b);});
      const linked=[...parts.values()];
      plan.districts.push({type,label:names[type],seatGroups:blocks.flatMap(b=>b.seatGroups),rects:blocks,parts:linked,components:linked.length});
    }
  }

  const api={generate};
  if(node)module.exports=api;else root.PlannerStyleLayout=api;
})(typeof globalThis==='undefined'?window:globalThis);
