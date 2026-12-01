// Open workstations use the measured cabinet-and-occupied-chair footprint.
// A row is admitted only with a full chair aisle connected to a known path.
(function(root) {
  'use strict';
  const motion=typeof module!=='undefined' && module.exports?require('./chair-motion.js'):root.PlannerChairMotion;
  const reference=typeof module!=='undefined' && module.exports?require('./reference-layout.js'):root.PlannerReferenceLayout;
  const eps=1e-6, round=x=>Math.round(x*1e6)/1e6;
  const directions={north:[0,1],east:[1,0],south:[0,-1],west:[-1,0]};
  const bearings=Object.keys(directions);
  function bearingsFromDoor(plan){
    const at=bearings.indexOf(plan.entrance.side);
    return bearings.slice(at).concat(bearings.slice(0,at));
  }
  const right=r=>r.x+r.w,top=r=>r.y+r.d;
  const cross=(a,b)=>Math.min(a[1],b[1])-Math.max(a[0],b[0]);
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const isLane=z=>z.kind==='aisle'||z.kind==='passage';
  const overlaps=(a,b)=>Math.min(right(a),right(b))>Math.max(a.x,b.x)+eps&&Math.min(top(a),top(b))>Math.max(a.y,b.y)+eps;
  function subtract(a,b) {
    if(!overlaps(a,b))return [a];
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y),x2=Math.min(right(a),right(b)),y2=Math.min(top(a),top(b));
    return [{x:a.x,y:a.y,w:x-a.x,d:a.d},{x:x2,y:a.y,w:right(a)-x2,d:a.d},
      {x,y:a.y,w:x2-x,d:y-a.y},{x,y:y2,w:x2-x,d:top(a)-y2}].filter(r=>r.w>eps&&r.d>eps);
  }
  function remainder(r,occupied) {
    let pieces=[r];
    for(const o of occupied){if(!pieces.length)break;pieces=pieces.flatMap(a=>subtract(a,o));}
    return pieces;
  }
  function directionalSpace(plan,solids,lanes,facing) {
    const [fx,fy]=directions[facing],tx=fy,ty=-fx;
    const project=(x,y)=>[tx*x+ty*y,fx*x+fy*y];
    const ring=plan.footprint.map(v=>project(v.x,v.y));
    const transform=r=>{
      const a=project(r.x,r.y),b=project(right(r),top(r));
      return {t:[Math.min(a[0],b[0]),Math.max(a[0],b[0])],n:[Math.min(a[1],b[1]),Math.max(a[1],b[1])]};
    };
    const world=(a,b,c,d)=>{
      const x=a*tx+c*fx,y=a*ty+c*fy,x2=b*tx+d*fx,y2=b*ty+d*fy;
      return {x:round(Math.min(x,x2)),y:round(Math.min(y,y2)),w:round(Math.abs(x2-x)),d:round(Math.abs(y2-y))};
    };
    const barriers=solids.map(transform),corridors=lanes.map(transform),all=barriers.concat(corridors);
    // The outline is orthogonal. Between consecutive tangent events the
    // complete normal cross section is constant, including any reentrant edge.
    function free(lo,hi,blocks) {
      const relevant=blocks.filter(b=>cross(b.n,[lo,hi])>eps);
      const cuts=[...new Set([...ring.map(v=>v[0]),...relevant.flatMap(r=>r.t)])].sort((a,b)=>a-b),result=[];
      for(let i=1;i<cuts.length;i++) {
        const a=cuts[i-1],b=cuts[i];if(b-a<=eps)continue;
        const mid=(a+b)/2;
        if(relevant.some(r=>r.t[0]<mid&&mid<r.t[1]))continue;
        const ns=[];
        for(const [k,v] of ring.entries()) {
          const q=ring[(k+1)%ring.length];
          if((v[0]<mid&&mid<q[0])||(q[0]<mid&&mid<v[0]))ns.push(v[1]);
        }
        ns.sort((a,b)=>a-b);
        if(!ns.some((n,k)=>k%2===0&&n<=lo+eps&&ns[k+1]>=hi-eps))continue;
        if(result.length&&Math.abs(result.at(-1)[1]-a)<eps)result.at(-1)[1]=b;
        else result.push([a,b]);
      }
      return result;
    }
    return {fx,fy,tx,ty,ring,barriers,corridors,all,free,world};
  }

  function candidates(plan,spec,solids,lanes,detailed,facings=bearingsFromDoor(plan)) {
    const {depth,cell,pass}=spec,poses=[];
    for(const facing of facings) {
      const s=directionalSpace(plan,solids,lanes,facing);
      const anchors=new Set(s.corridors.map(r=>round(r.n[1])));
      if(detailed) {
        const events=new Set([...s.ring.map(v=>v[1]),...s.all.flatMap(r=>r.n)]);
        for(const v of events)for(const at of [v,v-depth,v+pass,v-depth*2,v+pass+depth])anchors.add(round(at));
      }
      const min=Math.min(...s.ring.map(v=>v[1])),max=Math.max(...s.ring.map(v=>v[1]));
      const seen=new Set();
      for(const n of anchors) {
        if(n-pass<min-eps||n+depth>max+eps)continue;
        const connections=s.corridors.filter(r=>cross(r.n,[n-pass,n])>=-eps);
        if(!connections.length)continue;
        const space=s.free(n,n+depth,s.all);
        if(!space.length)continue;
        const paths=s.free(n-pass,n,s.barriers);
        for(const path of paths)for(const lane of connections) {
          const lo=Math.max(path[0],lane.t[0]),hi=Math.min(path[1],lane.t[1]);
          const lateral=cross(lane.n,[n-pass,n])>=pass-eps;
          if(hi-lo<(lateral?-eps:pass-eps))continue;
          for(const part of space) {
            const a=Math.max(part[0],path[0]),b=Math.min(part[1],path[1]),count=Math.floor((b-a+eps)/cell);
            if(count<2)continue;
            const nearest=clamp((lo+hi-count*cell)/2,a,b-count*cell);
            for(const first of new Set(detailed?[nearest,a,b-count*cell]:[nearest])) {
              const key=[n,round(first),count,round(lo),round(hi),lateral].join('/');
              if(seen.has(key))continue;seen.add(key);
              const row=[];
              for(let i=0;i<count;i++) {
                const t=first+(i+.5)*cell,left=t-cell/2,right=t+cell/2;
                // A perpendicular approach can join along either side of the
                // strip with a passage-wide portal. End-on joins share the full
                // normal width already, so only their tangent endpoint is needed.
                const portal=lateral?clamp(t,lo,hi):clamp(t-pass/2,lo,hi-pass);
                const a0=Math.min(left,portal),a1=Math.max(right,portal+(lateral?0:pass));
                const front=n+depth-spec.deskD;
                row.push({facing,x:t*s.tx+front*s.fx,y:t*s.ty+front*s.fy,body:s.world(left,right,n,n+depth),
                  strip:s.world(a0,a1,n-pass,n),cost:Math.max(0,a1-a0-Math.max(0,cross([a0,a1],lane.t)))});
              }
              poses.push({row,count,cost:round(Math.max(...row.map(seat=>seat.cost)))});
            }
          }
        }
      }
    }
    return poses;
  }
  function pack(poses,lanes,preferRows) {
    const moves=[],extra=[],access=[];
    const order=[...poses].sort((a,b)=>preferRows?b.count-a.count||a.cost-b.cost:a.cost-b.cost||b.count-a.count);
    for(const {row} of order) {
      let run=[];
      function placeRun() {
        if(run.length>=2)for(const pose of run){
          extra.push(pose.body);moves.push(pose);
          access.push(...remainder(pose.strip,lanes.concat(access)));
        }
        run=[];
      }
      for(const pose of row){
        if(extra.some(b=>overlaps(b,pose.body)||overlaps(b,pose.strip))||access.some(r=>overlaps(r,pose.body)))placeRun();
        else run.push(pose);
      }
      placeRun();
    }
    return {moves,access};
  }
  function furnish(plan,p,solids,lanes,allowedFacings,measured=null) {
    const spec={...(measured||motion.openDimensions(p)),deskD:measured?.deskD??Number(p.deskD),pass:Number(p.rowPassage)};
    const detailed=plan.area<=450&&plan.seats<=220;
    const result={moves:[],access:[]};
    for(let pass=0;pass<(detailed?3:1);pass++) {
      const poses=candidates(plan,spec,solids,lanes,detailed,allowedFacings);
      if(!poses.length)break;
      const near=pack(poses,lanes,false),rows=detailed?pack(poses,lanes,true):near;
      const best=rows.moves.length>near.moves.length?rows:near;
      if(!best.moves.length)break;
      result.moves.push(...best.moves);result.access.push(...best.access);
      solids=solids.concat(best.moves.map(o=>o.body));lanes=lanes.concat(best.access);
    }
    return result;
  }
  // Align successive chair aisles through the whole open hall. Cut each row
  // against measured walls, retained furniture and independent rooms, rather
  // than ending the entire row when a recess changes the hall's outer depth.
  function parallelRows(plan,p,solids,lanes,facings=bearingsFromDoor(plan)) {
    const {depth,cell}=motion.openDimensions(p),pass=Number(p.rowPassage),pitch=2*depth+pass;
    let best={moves:[],access:[]};
    for(const facing of facings) {
      const s=directionalSpace(plan,solids,lanes,facing),opposite=bearings[(bearings.indexOf(facing)+2)%4];
      const edges=new Set([...s.ring.map(v=>v[1]),...s.all.flatMap(r=>r.n)]);
      const min=Math.min(...s.ring.map(v=>v[1])),max=Math.max(...s.ring.map(v=>v[1]));
      const phases=new Set();
      for(const v of edges)for(const step of [0,pass,-depth,pass+depth])phases.add(round(((v-step-min)%pitch+pitch)%pitch));
      const rowCache=new Map();
      function one(k) {
        const key=round(k);if(rowCache.has(key))return rowCache.get(key);
        const out={moves:[],access:[]};
        const paths=s.free(k,k+pass,s.barriers);
        const zones=[s.free(k-depth,k,s.all),s.free(k+pass,k+pass+depth,s.all)];
        for(const path of paths) {
          const portals=[];
          for(const lane of s.corridors) {
            const n=cross(lane.n,[k,k+pass]),lo=Math.max(path[0],lane.t[0]),hi=Math.min(path[1],lane.t[1]);
            if(n>=pass-eps && hi>=lo-eps)portals.push({lo,hi,w:0});
            else if(n>=-eps && hi-lo>=pass-eps)portals.push({lo,hi,w:pass});
          }
          if(!portals.length)continue;
          for(const [side,spans] of zones.entries())for(const z of spans) {
            const a=Math.max(z[0],path[0]),b=Math.min(z[1],path[1]),n=Math.floor((b-a+eps)/cell);
            if(n<2)continue;
            const t0=a,t1=a+n*cell,m=(t0+t1)/2;
            const links=portals.map(v=>{const u=clamp(m-v.w/2,v.lo,v.hi-v.w);return [Math.min(u,t0),Math.max(u+v.w,t1)];});
            links.sort((l,r)=>(l[1]-l[0])-(r[1]-r[0]));
            out.access.push(s.world(links[0][0],links[0][1],k,k+pass));
            const f=side?facing:opposite,bodyLo=side?k+pass:k-depth,bodyHi=side?k+pass+depth:k;
            const front=side?bodyHi-p.deskD:bodyLo+p.deskD;
            for(let i=0;i<n;i++) {
              const t=t0+(i+.5)*cell;
              out.moves.push({facing:f,x:t*s.tx+front*s.fx,y:t*s.ty+front*s.fy,body:s.world(t-cell/2,t+cell/2,bodyLo,bodyHi)});
            }
          }
        }
        rowCache.set(key,out);return out;
      }
      for(const phase of phases) {
        const moves=[],access=[];
        for(let k=min+phase-pitch;k<=max+eps;k+=pitch) {
          if(k<min-eps || k+pass>max+eps)continue;
          const r=one(k);
          moves.push(...r.moves);access.push(...r.access);
        }
        if(moves.length>best.moves.length)best={moves,access};
      }
    }
    const unique=[];
    for(const r of best.access)unique.push(...remainder(r,lanes.concat(unique)));
    return {moves:best.moves,access:unique};
  }
  function install(plan,p,station,result) {
    const glass=(plan.windows||[]).map(win=>{
      const a=plan.footprint[win.edge],b=plan.footprint[(win.edge+1)%plan.footprint.length],dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
      return {x:a.x+dx*win.offset,y:a.y+dy*win.offset,dx,dy,w:win.w,edge:win.edge};
    });
    function frontage(pose) {
      const {body,facing}=pose,[fx,fy]=directions[facing],deskD=pose.type?motion.stationSpec(p,pose.type).deskD:p.deskD;
      const bx=pose.x+fx*deskD,by=pose.y+fy*deskD;
      const half=(fx?body.d:body.w)/2;
      return glass.find(w=>w.dy===fx&&-w.dx===fy&&Math.abs((bx-w.x)*fx+(by-w.y)*fy)<eps&&
        (bx-w.x)*w.dx+(by-w.y)*w.dy>=half-eps&&(bx-w.x)*w.dx+(by-w.y)*w.dy<=w.w-half+eps);
    }
    const lines=new Map(),cell=motion.openDimensions(p).cell;
    for(const pose of result.moves){
      const alongX=directions[pose.facing][1]!==0;
      const key=[pose.facing,Math.round((alongX?pose.y:pose.x)*10000),pose.type].join('/');
      if(!lines.has(key))lines.set(key,[]);
      lines.get(key).push({pose,t:alongX?pose.x:pose.y});
    }
    for(const line of lines.values()){
      line.sort((a,b)=>a.t-b.t);
      const pitch=line[0].pose.type?motion.stationSpec(p,line[0].pose.type).cell:cell;
      for(let i=0;i<line.length;){
        let j=i+1;
        while(j<line.length && Math.abs(line[j].t-line[j-1].t-pitch)<1e-5)j++;
        const run=line.slice(i,j),windows=reference.windowRow(run.map(item=>frontage(item.pose)));
        for(let k=0;k<run.length;){
          const win=windows[k],type=run[k].pose.type || (win?'A':'B'),ids=[],first=run[k].pose.body;
          let last=first;
          do{
            const {pose}=run[k++];ids.push(station(pose.x,pose.y,false,pose.facing,type));last=pose.body;
          }while(k<run.length && windows[k]===win);
          const body={x:first.x,y:first.y,w:right(last)-first.x,d:top(last)-first.y};
          const block={...body,type,rows:1,columns:ids.length,seatGroups:ids};
          if(win && type==='A')block.wallEdge=win.edge;
          const label={A:'临窗工位',B:'沉浸桌',V:'VIP 拱帘席'}[type];
          plan.seatBlocks.push(block);plan.zones.push({...body,kind:'study',label});
        }
        i=j;
      }
    }
    for(const r of result.access)plan.zones.push({...r,kind:'passage',label:'椅后通道'});
    const taken=result.moves.map(p=>p.body).concat(result.access);
    if(taken.length&&plan.unplannedAreas?.length) {
      plan.unplannedAreas=plan.unplannedAreas.flatMap(r=>remainder(r,taken));
      plan.warnings=plan.warnings.filter(w=>!w.includes('边角净空未接入本次家具排布'));
      const area=plan.unplannedAreas.reduce((n,r)=>n+r.w*r.d,0);
      if(area>.005)plan.warnings.push('有 '+area.toFixed(2)+' m² 边角净空未接入本次家具排布，已保留空置。');
    }
  }
  // Find true rectangular work areas running alongside a connected corridor.
  // Reuse the measured double-row packing algorithm inside each such area.
  function solidBanks(plan,p,solids,lanes) {
    const {depth,cell}=motion.openDimensions(p),deskD=Number(p.deskD),occupied=depth-deskD,pass=Number(p.rowPassage);
    const fits=[],seen=new Set(),cache=p.bankCache;
    function fill(width,length) {
      const key=[round(width),round(length)].join('/');
      if(cache.has(key))return cache.get(key);
      const moves=[],access=[],fp=[{x:0,y:0},{x:width,y:0},{x:width,y:length},{x:0,y:length}];
      reference.generate({footprint:fp,windows:[],zones:[],seatBlocks:[]},{layoutMode:'capacity',aisleW:pass,aisleX:0,rowPassage:pass,deskD},
        [{side:'right',x:0,w:width,front:0,back:length}],cell,depth,(x,y,unused,f)=>{
          const [fx,fy]=directions[f],x1=x-occupied*fx-Math.abs(fy)*cell/2,y1=y-occupied*fy-Math.abs(fx)*cell/2;
          const x2=x+deskD*fx+Math.abs(fy)*cell/2,y2=y+deskD*fy+Math.abs(fx)*cell/2;
          moves.push({x,y,f,body:{x:Math.min(x1,x2),y:Math.min(y1,y2),w:Math.abs(x2-x1),d:Math.abs(y2-y1)}});
          return moves.length;
        },(kind,label,x,y,w,d)=>{if(kind==='passage')access.push({x,y,w,d});});
      const template={moves,access};cache.set(key,template);return template;
    }
    for(const f of bearingsFromDoor(plan)) {
      const s=directionalSpace(plan,solids,lanes,f);
      const ends=new Set([...s.ring.map(v=>v[1]),...s.all.flatMap(r=>r.n)]);
      for(const lane of s.corridors) {
        if(lane.n[1]-lane.n[0]<pass-eps)continue;
        const n=lane.n[1];
        for(const q of ends) {
          const w=q-n;if(w<Math.min(cell,depth)-eps)continue;
          for(const t of s.free(n,q,s.all)) {
            const lo=Math.max(t[0],lane.t[0]),hi=Math.min(t[1],lane.t[1]),d=hi-lo;
            if(d<Math.min(cell,depth)-eps)continue;
            const bounds=s.world(lo,hi,n,q),id=[f,bounds.x,bounds.y,bounds.w,bounds.d].join('/');
            if(seen.has(id))continue;seen.add(id);
            const tpl=fill(w,d);
            if(tpl.moves.length)fits.push({s,lo,n,bounds,tpl,count:tpl.moves.length,area:w*d});
          }
        }
      }
    }
    let best={moves:[],access:[]};
    for(const dense of [false,true]) {
      fits.sort((a,b)=>dense?round(b.count/b.area-a.count/a.area)||b.count-a.count:b.count-a.count||round(a.area-b.area));
      const chosen=[];
      for(const opt of fits)if(!chosen.some(b=>overlaps(b.bounds,opt.bounds)))chosen.push(opt);
      const moves=[],access=[];
      for(const {s,lo,n,tpl} of chosen) {
        const rect=r=>s.world(lo+r.y,lo+r.y+r.d,n+r.x,n+r.x+r.w);
        for(const item of tpl.moves) {
          const [dx,dy]=directions[item.f],fx=dx*s.fx+dy*s.tx,fy=dx*s.fy+dy*s.ty;
          const facing=fx>0?'east':fx<0?'west':fy>0?'north':'south';
          moves.push({facing,x:(lo+item.y)*s.tx+(n+item.x)*s.fx,y:(lo+item.y)*s.ty+(n+item.x)*s.fy,body:rect(item.body)});
        }
        access.push(...tpl.access.map(rect));
      }
      if(moves.length>best.moves.length)best={moves,access};
    }
    return best;
  }
  function openHall(plan,p,clear,lanes) {
    function region(barriers) {
      const cross=parallelRows(plan,p,barriers,lanes),banks=solidBanks(plan,p,barriers,lanes);
      const strips=banks.moves.length>cross.moves.length?banks:cross;
      const leftover=furnish(plan,p,barriers.concat(strips.moves.map(v=>v.body)),lanes.concat(strips.access));
      return {moves:strips.moves.concat(leftover.moves),access:strips.access.concat(leftover.access)};
    }
    let best=region(clear);
    const axis=lanes.filter(r=>r.kind==='aisle').sort((a,b)=>Math.max(b.w,b.d)-Math.max(a.w,a.d))[0];
    if(!axis)return best;
    const xs=plan.footprint.map(v=>v.x),ys=plan.footprint.map(v=>v.y);
    const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,d=Math.max(...ys)-y;
    const horizontal=axis.w>=axis.d,k=horizontal?axis.y+axis.d/2:axis.x+axis.w/2;
    const halves=horizontal?[{x,y,w,d:k-y},{x,y:k,w,d:y+d-k}]:[{x,y,w:k-x,d},{x:k,y,w:x+w-k,d}];
    if(halves.some(r=>r.w<eps||r.d<eps))return best;
    const left=region(clear.concat(remainder(halves[1],lanes)));
    const right=region(clear.concat(remainder(halves[0],lanes)));
    if(left.moves.length+right.moves.length>best.moves.length) {
      const access=[...left.access];
      for(const r of right.access)access.push(...remainder(r,access));
      best={moves:left.moves.concat(right.moves),access};
    }
    return best;
  }
  function fixedHallZones(plan){
    return plan.zones.filter(z=>z.kind!=='study' &&
      !(z.kind==='passage'&&['座后通道','椅后通道','横向走道'].includes(z.label)));
  }
  function replaceOpen(plan,p,station,zones,result){
    const privateSeats=plan.boxes.filter(b=>b.kind==='desk' && b.roomId);
    const ids=new Map(privateSeats.map((b,i)=>[b.group,'seat-'+(i+1)]));
    const oldOpen=new Set(plan.boxes.filter(b=>b.kind==='desk' && !b.roomId).map(b=>b.group));
    plan.boxes=plan.boxes.filter(b=>!oldOpen.has(b.group));
    for(const b of plan.boxes)if(ids.has(b.group))b.group=ids.get(b.group);
    plan.seatBlocks=plan.seatBlocks.filter(b=>b.type==='R');
    for(const item of [...plan.seatBlocks,...zones])if(item.seatGroups)item.seatGroups=item.seatGroups.map(id=>ids.get(id)??id);
    plan.seats=privateSeats.length;plan.openSeats=0;plan.zones=zones;
    install(plan,p,station,result);
  }
  function windowBank(plan,spec,solids,lanes,windows){
    let bank=[],bestCost=Infinity,edge;
    const windowFacings=bearingsFromDoor(plan).filter(face=>windows.some(w=>w.facing===face));
    for(const candidate of candidates(plan,spec,solids,lanes,true,windowFacings)){
      const face=candidate.row[0].facing,alongX=face==='north'||face==='south';
      for(const window of windows){
        if(window.facing!==face)continue;
        const row=candidate.row.filter(({body:b})=>{
          const back=face==='north'?top(b):face==='south'?b.y:face==='east'?right(b):b.x;
          return Math.abs(back-window.fixed)<eps && (alongX?b.x:b.y)>=window.lo-eps && (alongX?right(b):top(b))<=window.hi+eps;
        });
        if(row.length<2)continue;
        const cost=Math.max(...row.map(pose=>pose.cost));
        if(row.length>bank.length || row.length===bank.length && cost<bestCost){bank=row;bestCost=cost;edge=window.edge;}
      }
    }
    if(!bank.length)return null;
    return {edge,...pack([{row:bank,count:bank.length,cost:bestCost}],lanes,false)};
  }
  // Reserve chair aisles as each real glazed facade is furnished, including
  // the turning corner between perpendicular windows. The main hall faces
  // sideways to the longest viewing row.
  function windowHall(plan,p,station,moreWindows=false){
    let windows=reference.wallIntervals(plan).filter(w=>w.isWindow);
    if(!windows.length || p.openSeatTargets?.A===0)return false;
    const zones=fixedHallZones(plan),lanes=zones.filter(isLane);
    const solids=[...zones.filter(z=>!isLane(z)),...plan.obstacles,...plan.equipmentClearances];
    const spec={...motion.openDimensions(p),deskD:p.deskD,pass:p.rowPassage};
    const bank=windowBank(plan,spec,solids,lanes,windows);
    if(!bank)return false;
    const moves=[...bank.moves],access=[...bank.access];
    let latest=bank;
    while(moreWindows){
      windows=windows.filter(w=>w.edge!==latest.edge);
      latest=windowBank(plan,spec,solids.concat(moves.map(s=>s.body)),lanes.concat(access),windows);
      if(!latest)break;
      moves.push(...latest.moves);access.push(...latest.access);
    }
    const sideways=bearingsFromDoor(plan).filter(face=>Boolean(directions[face][0])!==Boolean(directions[bank.moves[0].facing][0]));
    const fixed=solids.concat(moves.map(s=>s.body)),paths=lanes.concat(access);
    let rest={moves:[],access:[]};
    if(p.openSeatTargets?.B!==0 || p.vipSeats>0){
      rest=furnish(plan,p,fixed,paths,sideways);
      const banks=parallelRows(plan,p,fixed,paths,sideways);
      if(banks.moves.length>rest.moves.length)rest=banks;
    }
    replaceOpen(plan,p,station,zones,{moves:moves.concat(rest.moves),access:access.concat(rest.access)});
    return true;
  }
  function clipping([lo,hi], [a,b]) {
    const first=Math.max(lo,a),last=Math.min(hi,b);
    return last-first>eps?[first,last]:null;
  }
  function approach(s,path,span,lo,hi) {
    const middle=(span[0]+span[1])/2,pass=hi-lo;
    let best;
    for(const lane of s.corridors){
      const [a,b]=[Math.max(path[0],lane.t[0]),Math.min(path[1],lane.t[1])];
      const width=cross(lane.n,[lo,hi]);
      if(width< -eps || b<a-eps)continue;
      const across=width>=pass-eps?0:pass;
      if(b-a<across-eps)continue;
      const portal=clamp(middle-across/2,a,b-across);
      const c=Math.min(span[0],portal),d=Math.max(span[1],portal+across);
      if(!best || d-c<best.length)best={length:d-c,rect:s.world(c,d,lo,hi)};
    }
    return best?.rect;
  }
  function windowApproaches(s,path,span,lo,hi) {
    const direct=approach(s,path,span,lo,hi);
    if(direct)return [direct];
    // A projecting window often meets the hall through a single opening.
    // Join its rear strip to an existing aisle using a clear rectangular
    // branch and turn. The jambs still cut the row and the window access.
    const pass=hi-lo,middle=(span[0]+span[1])/2;
    const levels=new Set([lo,...s.corridors.flatMap(l=>[l.n[0]+pass,l.n[1]]),
      ...s.barriers.map(b=>b.n[0])]);
    let winner,cost=Infinity;
    for(const turn of [...levels].filter(n=>n<=lo+eps).sort((a,b)=>b-a)){
      const entries=s.free(turn,hi,s.barriers),crossings=s.free(turn-pass,turn,s.barriers);
      for(const clear of entries)for(const crossPath of crossings){
        const bend=clipping(clear,crossPath),portal=bend&&clipping(bend,path);
        if(!portal || portal[1]-portal[0]<pass-eps)continue;
        const through=clamp(middle-pass/2,portal[0],portal[1]-pass);
        const link=approach(s,crossPath,[through,through+pass],turn-pass,turn);
        if(!link)continue;
        const width=Math.max(span[1],through+pass)-Math.min(span[0],through);
        const score=width*pass+(lo-turn)*pass+link.w*link.d;
        if(score>=cost)continue;
        cost=score;winner=[link];
        if(lo-turn>eps)winner.push(s.world(through,through+pass,turn,lo));
        winner.push(s.world(Math.min(span[0],through),Math.max(span[1],through+pass),lo,hi));
      }
    }
    return winner;
  }
  function buildRow(s,type,spec,first,count,low,high,reverse=false) {
    const facing = bearings.find(f=>directions[f][0]===s.fx && directions[f][1]===s.fy);
    const face = reverse?bearings[(bearings.indexOf(facing)+2)%4]:facing;
    const front=reverse?low+spec.deskD:high-spec.deskD;
    const moves=[];
    for(let column=0;column<count;column++){
      const start=first+column*spec.cell,middle=start+spec.cell/2;
      moves.push({type,facing:face,x:middle*s.tx+front*s.fx,y:middle*s.ty+front*s.fy,
        body:s.world(start,start+spec.cell,low,high)});
    }
    return moves;
  }
  function fitGlazing(plan,p,solids,lanes) {
    const moves=[],access=[],type='A';
    if(p.openSeatTargets?.A===0 || p.stationStyle==='B')return {moves,access};
    const spec=motion.stationSpec(p,type),{depth,cell}=spec,pass=p.rowPassage;
    const glazing=reference.wallIntervals(plan).filter(w=>w.isWindow).sort((a,b)=>(b.hi-b.lo)-(a.hi-a.lo));
    for(const w of glazing){
      const s=directionalSpace(plan,solids.concat(moves.map(v=>v.body)),lanes.concat(access),w.facing);
      const far=w.fixed*(s.fx+s.fy),rear=far-depth;
      const tr=s.tx+s.ty>0?[w.lo,w.hi]:[-w.hi,-w.lo];
      let best;
      for(const path of s.free(rear-pass,rear,s.barriers)){
        for(const area of s.free(rear,far,s.all)){
          const available=clipping(path,area);
          const span=available&&clipping(available,tr);
          if(!span)continue;
          const count=Math.floor((span[1]-span[0]+eps)/cell);
          if(count<2 || count< (best?.count||0))continue;
          const first=(span[0]+span[1]-count*cell)/2;
          const lanes=windowApproaches(s,path,[first,first+count*cell],rear-pass,rear);
          if(!lanes)continue;
          const passageArea=lanes.reduce((total,r)=>total+r.w*r.d,0);
          if(!best || count>best.count || passageArea<best.area)best={count,first,lanes,area:passageArea};
        }
      }
      if(best){
        moves.push(...buildRow(s,type,spec,best.first,best.count,rear,far));
        for(const lane of best.lanes)access.push(...remainder(lane,lanes.concat(access)));
      }
    }
    return {moves,access};
  }
  function islandOffers(s,p,type,spec){
    const {cell,depth}=spec,pass=p.rowPassage,pitch=2*depth+pass;
    const normals=s.ring.map(v=>v[1]),min=Math.min(...normals),max=Math.max(...normals);
    const edges=[...new Set(normals.concat(s.all.flatMap(r=>r.n)))];
    const anchors=new Set();
    for(const e of edges)for(const origin of [e-depth-pass,e+depth+pass,e-depth,e+depth]){
      for(let n=origin+Math.ceil((min+depth+pass-origin-eps)/pitch)*pitch;
          n<=max-depth-pass+eps;n+=pitch)anchors.add(round(n));
    }
    const offers=[];
    for(const n of anchors){
      const start=n-depth,end=n+depth;
      const near=s.free(start-pass,start,s.barriers),far=s.free(end,end+pass,s.barriers);
      const bodies=s.free(start,end,s.all);
      for(const a of near)for(const b of far)for(const c of bodies){
        const available=clipping(a,b),span=available&&clipping(available,c);
        if(!span)continue;
        const maxCount=Math.floor((span[1]-span[0]+eps)/cell);
        if(maxCount<2)continue;
        // Use the full span to select two reachable portals. A shorter row
        // stays within the same certified strips when it is used for VIP quota.
        const reach1=approach(s,a,span,start-pass,start),reach2=approach(s,b,span,end,end+pass);
        if(reach1 && reach2)offers.push({s,type,spec,n,start,end:end+pass,span,maxCount,access:[reach1,reach2]});
      }
    }
    return offers;
  }
  function packIslands(offers,wanted,p,preferVip){
    offers.sort((a,b)=>a.end-b.end);
    // In one orientation the row bodies are one-dimensional intervals.
    // A state reserves the occupied depth and one rear strip, which adjoining
    // islands may share. Track booth pairs separately from total workstations.
    const states=[new Map([[0,{total:0,banks:[]}]])];
    const frame=planDepthFrame(p);
    for(const [i,offer] of offers.entries()){
      const current=new Map(states[i]);
      let prev=i;
      while(prev && offers[prev-1].end>offer.start+eps)prev--;
      const booth=offer.type==='V';
      for(const [used,prevPlan] of states[prev]){
        const limit=booth?Math.min(offer.maxCount,wanted-used):offer.maxCount;
        const first=booth?2:limit;
        for(let count=first;count<=limit;count++){
          const v=used+(booth?count:0),total=prevPlan.total+2*count;
          const currentPlan=current.get(v);
          const mid=(offer.span[0]+offer.span[1])/2;
          const [x,y]=[mid*offer.s.tx+offer.n*offer.s.fx,mid*offer.s.ty+offer.n*offer.s.fy];
          const quiet=(prevPlan.quiet||0)+(booth?count*frame(x,y):0);
          if(!currentPlan || total>currentPlan.total || total===currentPlan.total && quiet>currentPlan.quiet)
            current.set(v,{total,quiet,banks:prevPlan.banks.concat({offer,count})});
        }
      }
      states.push(current);
    }
    let best={total:0,quiet:0,banks:[]},bestScore=0,vipPairs=0;
    for(const [vip,result] of states.at(-1)){
      const score=result.total+vip*(preferVip?3:1);
      if(score>bestScore || score===bestScore && result.quiet>best.quiet){bestScore=score;best=result;vipPairs=vip;}
    }
    return {...best,score:bestScore,vipPairs};
  }
  function planDepthFrame(p){
    const [nx,ny]=directions[p.entrance.side];
    return (x,y)=>-nx*x-ny*y;
  }
  function islandHall(plan,p,station,order='sideways'){
    if(p.layoutMode!=='capacity' || (!p.seatSpecs && !p.openSeatTargets?.V) || !plan.entrance ||
      p.openSeatTargets?.B===0 && p.openSeatTargets?.A===0 && !p.vipSeats)return false;
    const zones=fixedHallZones(plan),lanes=zones.filter(isLane);
    const solids=[...zones.filter(z=>!isLane(z)),...plan.obstacles,...plan.equipmentClearances];
    const glazed=fitGlazing(plan,p,solids,lanes);
    const clear=solids.concat(glazed.moves.map(v=>v.body)),routes=lanes.concat(glazed.access);
    const wanted=Math.min(150,Math.floor(Number(p.vipSeats||0)/2));
    const types=['B','V'].filter(t=>p.openSeatTargets?.[t]!==0 && (t!=='V'||wanted>=2));
    const facings=bearingsFromDoor(plan).slice(0,2);
    const facade=glazed.moves[0]?.facing;
    if(facade){
      const sameAxis=f=>Boolean(directions[f][0])===Boolean(directions[facade][0]);
      facings.sort((a,b)=>(order==='sideways'?1:-1)*(Number(sameAxis(a))-Number(sameAxis(b))));
    }
    function findBanks(solids,lanes,wanted){
      let winner={banks:[],score:0,vipPairs:0};
      for(const facing of facings){
        const s=directionalSpace(plan,solids,lanes,facing);
        const offers=types.flatMap(type=>islandOffers(s,p,type,motion.stationSpec(p,type)));
        const result=packIslands(offers,wanted,plan,order==='parallel');
        if(result.score>winner.score)winner=result;
        // Keep the perpendicular proposal for the mixed-zone comparison.
        if(winner.banks.length && order==='sideways' && facade)break;
      }
      return winner;
    }
    const result={moves:glazed.moves,access:glazed.access};
    function addBanks(banks){
      for(const {offer,count} of banks){
        const {s,type,spec,n,span,access}=offer;
        const first=(span[0]+span[1]-count*spec.cell)/2;
        result.moves.push(...buildRow(s,type,spec,first,count,n-spec.depth,n),
          ...buildRow(s,type,spec,first,count,n,n+spec.depth,true));
        for(const strip of access)result.access.push(...remainder(strip,lanes.concat(result.access)));
      }
    }
    const winner=findBanks(clear,routes,wanted);
    addBanks(winner.banks);
    if(winner.banks.length){
      // The first pass works across the whole hall in one orientation. A
      // corridor or column can leave another independent strip at the same
      // depth. Pack it against the real reserved rows and chair approaches.
      const remaining=Math.max(0,wanted-winner.vipPairs);
      const extra=findBanks(solids.concat(result.moves.map(m=>m.body)),lanes.concat(result.access),remaining);
      addBanks(extra.banks);
    }
    if(p.openSeatTargets?.B!==0){
      const sideways=facade?bearingsFromDoor(plan).filter(f=>Boolean(directions[f][0])!==Boolean(directions[facade][0])):undefined;
      const immersion=motion.stationSpec(p,'B');
      const extra=furnish(plan,p,solids.concat(result.moves.map(m=>m.body)),lanes.concat(result.access),sideways,immersion);
      result.moves.push(...extra.moves.map(seat=>({...seat,type:'B'})));
      result.access.push(...extra.access);
    }
    if(!result.moves.length)return false;
    replaceOpen(plan,p,station,zones,result);
    plan.directSeatFits=true;
    return true;
  }
  function addSeats(plan,p,station) {
    p={...p,bankCache:new Map()};
    const solids=[...plan.zones.filter(z=>!isLane(z)),...plan.obstacles,...plan.equipmentClearances];
    const result=furnish(plan,p,solids,plan.zones.filter(isLane));
    if(plan.area<=300 && plan.openSeats<=110) {
      const fixedZones=fixedHallZones(plan);
      const clear=[...fixedZones.filter(z=>!isLane(z)),...plan.obstacles,...plan.equipmentClearances];
      const lanes=fixedZones.filter(isLane);
      const fresh=openHall(plan,p,clear,lanes);
      if(fresh.moves.length>plan.openSeats+result.moves.length) {
        replaceOpen(plan,p,station,fixedZones,fresh);return;
      }
    }
    install(plan,p,station,result);
  }
  const api={addSeats,windowHall,islandHall};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.PlannerSurveyInfill=api;
})(globalThis);
