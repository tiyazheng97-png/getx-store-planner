/* Architectural section drawing and camera positions derived from the generated plan, in metres. */
(function(root){
  'use strict';
  const direction={north:[0,1],south:[0,-1],east:[1,0],west:[-1,0]};
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const center=b=>[b.x+b.w/2,b.y+b.d/2];
  function contains(poly,x,y) {
    let inside=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const a=poly[i],b=poly[j];
      if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    }
    return inside;
  }
  function boxHit(a,b,r,pad=0) {
    let lo=.012,hi=.985;
    for(const [i,min,max] of [[0,r.x-pad,r.x+r.w+pad],[1,r.y-pad,r.y+r.d+pad],[2,(r.z||0)-pad,(r.z||0)+r.h+pad]]){
      const delta=b[i]-a[i];
      if(Math.abs(delta)<1e-7){if(a[i]<min || a[i]>max)return false;continue;}
      const t=(min-a[i])/delta,u=(max-a[i])/delta;
      lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));if(lo>hi)return false;
    }
    return true;
  }
  // Look down the real service aisle from its entrance end so both banks remain visible.
  function smallLoungeShot(inside,door,cabinet,stools,water){
    const alongX=['north','south'].includes(cabinet.front);
    const axis=alongX?'x':'y',cross=alongX?'y':'x',length=alongX?'w':'d',depth=alongX?'d':'w';
    const positive=['north','east'].includes(cabinet.front);
    const front=cabinet[cross]+(positive?cabinet[depth]:0);
    const backs=stools.map(b=>b[cross]+(positive?0:b[depth]));
    const nearest=positive?Math.min(...backs):Math.max(...backs);
    if((positive?1:-1)*(nearest-front)<=0)return null;
    const mid=(front+nearest)/2, low=inside[axis], high=low+inside[length];
    const doorAtEnd=door && (alongX?['east','west']:['north','south']).includes(door.side);
    const startLow=doorAtEnd?door[axis]<low+inside[length]/2:water[axis]+water[length]/2>low+inside[length]/2;
    const position=(f,height)=>{
      const v=startLow?low+f*inside[length]:high-f*inside[length];
      return alongX?[v,height,-mid]:[mid,height,-v];
    };
    return {key:'lounge',label:'休息区通道',score:0,eye:position(.035,Math.min(2.08,(door?.wallHeight||2.5)-.20)),look:position(.65,.66),fov:79};
  }
  function viewpoints(layout,seats,assets) {
    const obstacles=layout.boxes.filter(b=>['desk','chairBack','obstacle','partition','equipment','sofaBack','shelf'].includes(b.kind));
    const chairs=new Map(layout.boxes.filter(b=>b.kind==='chair').map(b=>[b.group,b]));
    const points=[],targets=new Map();
    for(const s of seats){
      const b=s.box,f=assets.seatFrame(b,chairs.get(b.group)),style=s.style;
      if((style==='V'||style==='B') && chairs.has(b.group)){
        const edge=assets.outline(style,b,chairs.get(b.group));
        for(let i=0;i<3;i++){
          const [a,c]=[edge[i],edge[i+1]];
          obstacles.push({x:Math.min(a[0],c[0])-.013,y:Math.min(a[1],c[1])-.013,w:Math.abs(a[0]-c[0])+.026,d:Math.abs(a[1]-c[1])+.026,z:0,h:style==='V'?(b.boothHeight??1.92):1.39,group:b.group});
        }
      }
      const y=Math.min(layout.height || 3,style==='V'?1.12:style==='B'?.88:.83);
      const into=style==='V'?.10:.12;
      points.push({key:style,group:b.group,label:s.label,subject:b.group,at:[f.x+f.fx*into,f.y+f.fy*into,y],front:[-f.fx,-f.fy],
        frontset:style==='V' && chairs.has(b.group)?Math.max(0,b.boothDepth!=null?b.boothDepth-f.depth:f.occupied-.022)+into:0,boothHeight:b.boothHeight,
        span:style==='V'?2.8:1.85,height:style==='V'?1.24:1.42,angle:style==='V'?.028:.26});
    }
    const lounge=layout.zones.find(z=>z.kind==='lounge');
    const table=layout.boxes.find(b=>b.kind==='table' || b.kind==='equipment' && b.role==='table');
    const inside=layout.loungeEnclosure?.inside, loungeDoor=layout.loungeDoors?.[0];
    const water=layout.boxes.find(b=>b.adjacentCounterGroup);
    const serviceCounter=water && layout.boxes.find(b=>b.group===water.adjacentCounterGroup);
    const cabinet=serviceCounter || layout.boxes.find(b=>b.kind==='equipment' && b.placement==='counter');
    const stools=layout.boxes.filter(b=>b.role==='seat' && b.diningChairType==='small');
    const aisleShot=inside && serviceCounter && stools.length && smallLoungeShot(inside,loungeDoor,serviceCounter,stools,water);
    if(lounge){
      const b=table || cabinet || lounge, [x,y]=center(b);
      if(aisleShot){
        aisleShot.group=b.group;
        for(const key of ['lounge',aisleShot.label,'休息桌椅',b.group])targets.set(key,aisleShot);
      }
      else points.push({key:'lounge',group:b.group,label:table?'休息桌椅':'休息与服务区',subject:b.group,
        at:[x,y,table?.82:cabinet?cabinet.h*.72:.75],front:direction[(cabinet || b).front] || [0,-1],span:clamp(Math.max(b.w,b.d)*1.17,2.8,5.6),height:1.55,angle:.35});
    }
    if(loungeDoor && direction[loungeDoor.side]){
      const [x,y]=center(loungeDoor);
      points.push({key:'loungeDoor',label:'休息区隔墙和门',at:[x,y,(loungeDoor.height || 2.1)*.5],
        front:direction[loungeDoor.side],span:3.1,height:1.45,angle:.1});
    }
    if(cabinet && table){
      const [x,y]=center(cabinet);
      points.push({key:'service',group:cabinet.group,label:'设备柜与电器',subject:cabinet.group,
        at:[x,y,cabinet.h*.83],front:direction[cabinet.front] || [0,-1],span:clamp(Math.max(cabinet.w,cabinet.d)*1.4,2.45,4.8),height:1.43,angle:.08});
    }
    for(const b of layout.boxes.filter(b=>b.wasteBin?.opening)){
      const [x,y]=center(b.wasteBin.opening);
      points.push({key:'wasteBin',group:b.group+'-waste',subject:b.group,label:'内嵌垃圾桶',
        at:[x,y,b.z+b.h*.84],front:direction[b.front],span:1.35,height:b.z+b.h+.9,angle:.22});
    }
    const perp=[...layout.zones.filter(z=>['passage','aisle','lounge','room'].includes(z.kind))];
    for(const p of points){
      const {at,front}=p,wide=p.key==='lounge'||p.key==='service',angles=p.key==='lounge'?[0,.4,-.4,.82,-.82,1.35,-1.35,Math.PI]:
        p.key==='loungeDoor'?[.28,-.28,0,.55,-.55,.8,-.8,1.02,-1.02]:[p.angle,-p.angle,0,.4,-.4,.63,-.63];
      let best;
      for(const angle of angles)for(const scale of [1,.84,.68,.54,.44,1.18]){
        const length=p.span*scale,co=Math.cos(angle),si=Math.sin(angle);
        const eye=[at[0]+length*(front[0]*co-front[1]*si),at[1]+length*(front[1]*co+front[0]*si),p.height];
        if(inside && (p.key==='service' || p.key==='wasteBin') && (eye[0]<inside.x+.06 || eye[1]<inside.y+.06 ||
            eye[0]>inside.x+inside.w-.06 || eye[1]>inside.y+inside.d-.06))continue;
        if(!contains(layout.footprint,eye[0],eye[1]))continue;
        if([.25,.5,.75].some(f=>!contains(layout.footprint,at[0]+(eye[0]-at[0])*f,at[1]+(eye[1]-at[1])*f)))continue;
        const clearance=perp.some(r=>eye[0]>r.x+.035 && eye[0]<r.x+r.w-.035 && eye[1]>r.y+.035 && eye[1]<r.y+r.d-.035);
        const blocked=obstacles.some(r=>r.group!==p.subject && boxHit(eye,at,r,.035));
        const inSolid=obstacles.some(r=>r.group!==p.subject && eye[0]>=r.x-.055 && eye[0]<=r.x+r.w+.055 && eye[1]>=r.y-.055 && eye[1]<=r.y+r.d+.055 && (r.z||0)<eye[2] && (r.z||0)+r.h+.08>eye[2]);
        if(inSolid || (p.key==='loungeDoor' && (!clearance || blocked)))continue;
        const angleCost=Math.abs(Math.abs(angle)-p.angle)*(p.key==='V'?18:p.key==='loungeDoor'?8:1.7);
        const score=(blocked?28:0)+(clearance?0:1.5)+Math.abs(scale-1)*3.8+angleCost;
        if(!best || score<best.score){
          let fov=clamp(2*Math.atan((wide?1.06:.97)/length)*180/Math.PI+10,45,76),lookHeight=at[2];
          if(p.key==='V'){
            // Frame the full opening at the near plane, from the threshold to the arched fascia.
            const near=Math.max(.38,length-p.frontset*Math.cos(angle));
            const upper=Math.atan2((p.boothHeight??2.08)+.10-eye[2],near),lower=Math.atan2(-.10-eye[2],near);
            lookHeight=eye[2]+Math.tan((upper+lower)/2)*length;
            fov=clamp((upper-lower)*180/Math.PI*1.04,46,99);
          }
          if(p.key==='loungeDoor')fov=clamp(2*Math.atan(((loungeDoor.height || 2.1)*.5+.23)/length)*180/Math.PI,47,90);
          best={score,label:p.label,group:p.group,key:p.key,eye:[eye[0],eye[2],-eye[1]],look:[at[0],lookHeight,-at[1]],fov};
        }
      }
      if(!best)continue;
      if(p.group)targets.set(p.group,best);targets.set(p.label,best);
      // Prefer a frontal view of an interior booth in a row when several have equally clear approaches.
      const neighbours=p.key==='V'?points.filter(q=>q!==p && q.key==='V' && q.front[0]===front[0] && q.front[1]===front[1] &&
        Math.abs((q.at[0]-at[0])*front[0]+(q.at[1]-at[1])*front[1])<.12 && Math.hypot(q.at[0]-at[0],q.at[1]-at[1])<1.55).length:0;
      best.score-=Math.min(2,neighbours)*.13;
      if(!targets.has(p.key)||best.score<targets.get(p.key).score)targets.set(p.key,best);
    }
    return targets;
  }

  function reviewAnchor(layout) {
    const desk=layout.boxes.filter(b=>b.kind==='desk'),rooms=layout.zones.filter(z=>z.kind==='room');
    const door=layout.loungeDoors?.[0] || layout.zones.find(z=>z.kind==='lounge') || rooms[0];
    const fallback=door || layout.zones[0];
    const mid=desk.length?desk.reduce((a,b)=>{const c=center(b);return [a[0]+c[0]/desk.length,a[1]+c[1]/desk.length];},[0,0]):
      fallback?center(fallback):[layout.footprint[0].x,layout.footprint[0].y];
    const focus=door?center(door):mid;
    if(rooms.length){
      const near=rooms.map(center).sort((a,b)=>Math.hypot(a[0]-focus[0],a[1]-focus[1])-Math.hypot(b[0]-focus[0],b[1]-focus[1]))[0];
      focus[0]=focus[0]*.70+near[0]*.30;focus[1]=focus[1]*.70+near[1]*.30;
    }
    const at=[focus[0]*.73+mid[0]*.27,focus[1]*.73+mid[1]*.27];
    return contains(layout.footprint,...at)?at:focus;
  }
  function reviewFrame(t,bounds,aspect,walk,anchor,frame,canEnter){
    const overview=frame(.28,bounds,aspect,walk),scale=Math.max(bounds.max.x-bounds.min.x,bounds.max.z-bounds.min.z);
    const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
    const smooth=x=>{const v=clamp(x,0,1);return v*v*(3-2*v);};
    const blend=(a,b,u)=>({eye:mix(a.eye,b.eye,u),look:mix(a.look,b.look,u),fov:a.fov+(b.fov-a.fov)*u});
    const yaw=Math.atan2(overview.eye[0]-overview.look[0],overview.eye[2]-overview.look[2])-.32;
    const distance=clamp(scale*.37,3.7,6.0)/Math.min(1,Math.max(.68,aspect));
    const close=(f)=>{
      const look=[anchor[0]+Math.cos(yaw)*.45*f,.45,-anchor[1]-Math.sin(yaw)*.45*f];
      const pitch=.67-.06*f,flat=Math.cos(pitch)*distance;
      return {eye:[look[0]+Math.sin(yaw)*flat,look[1]+Math.sin(pitch)*distance,look[2]+Math.cos(yaw)*flat],look,fov:47};
    };
    if(t<.39)return blend(overview,close(0),smooth(t/.39));
    if(t<.64 || !canEnter)return close(smooth((t-.39)/.25));
    if(t<.82)return blend(close(1),frame(.82,bounds,aspect,walk),smooth((t-.64)/.18));
    return frame(t,bounds,aspect,walk);
  }

  // Ink edges, dark wall cuts and paper fills are a viewing convention. This cached scene
  // uses the generated shell, real openings, actual furniture footprints and seat directions.
  function drawing(T,layout,params,study,model,style) {
    const scene=new T.Scene(),pos=[],colors=[],edges=[],thin=[];
    scene.background=new T.Color(0xf4f1e9);
    const pigments=new Map();
    const rgb=c=>{if(!pigments.has(c))pigments.set(c,new T.Color(c));return pigments.get(c);};
    const pt=(x,y,z)=>[x,z,-y];
    function quad(a,b,c,d,color){const ink=rgb(color);for(const p of [a,b,c,a,c,d]){pos.push(...p);colors.push(ink.r,ink.g,ink.b);}}
    function line(a,b,fine=false){(fine?thin:edges).push(...a,...b);}
    const cabinetTone={binRim:0xd8d6ca,binLid:0xa7a69e,binGap:0x4d4e49,cabinetDoor:0xe8e5dc,cabinetHardware:0x60625f};
    function solid(x,y,z,w,d,h,kind){
      if(w<=.0001||d<=.0001||h<=.0001)return;
      const cap=z+h,a=[pt(x,y,z),pt(x+w,y,z),pt(x+w,y+d,z),pt(x,y+d,z)],b=a.map(p=>[p[0],cap,p[2]]);
      const wall=kind==='wall',frame=kind==='frame',seat=kind==='chair',struct=wall||frame;
      for(let i=0;i<4;i++){const j=(i+1)%4;quad(a[i],a[j],b[j],b[i],cabinetTone[kind] ?? (i===0||i===3?(struct?0xdedbcf:0xe2dfd5):(struct?0xf8f5ed:0xefede4)));
        line(b[i],b[j],!struct);line(a[i],b[i],!struct);}
      quad(...b,cabinetTone[kind] ?? (wall?0x36372f:frame?0x6a6a60:seat?0xd9d8cc:0xf4f1e7));
    }
    function cushion(cx,cy,w,d,bottom,h,roundness=.65){
      const top=[],low=[],centre=pt(cx,cy,bottom+h);
      for(let i=0;i<20;i++){
        const a=Math.PI*2*i/20,co=Math.cos(a),si=Math.sin(a);
        const x=cx+Math.sign(co)*Math.abs(co)**roundness*w*.5,y=cy+Math.sign(si)*Math.abs(si)**roundness*d*.5;
        top.push(pt(x,y,bottom+h));low.push(pt(x,y,bottom));
      }
      for(let i=0;i<20;i++){
        const j=(i+1)%20;quad(low[i],low[j],top[j],top[i],0xd6d3c6);quad(centre,top[i],top[j],centre,0xf0eee4);line(top[i],top[j],true);
      }
    }
    function officeChair(b,back){
      const [cx,cy]=center(b),[fx,fy]=direction[b.facing] || direction.north;
      const w=fx?b.d:b.w,d=fx?b.w:b.d,local=(u,v,z)=>pt(cx+u*fy+v*fx,cy-u*fx+v*fy,z);
      const seat=b.z+b.h;const high=back?back.z+back.h:seat+w*.85;
      cushion(cx,cy,b.w*.95,b.d*.86,b.z,b.h);
      line(local(0,0,.09),local(0,0,b.z));
      const rx=b.wheelDiameter?b.wheelDiameter/2:w*.46,ry=b.wheelDiameter?b.wheelDiameter/2:d*.46;
      for(let k=0;k<5;k++){const a=Math.PI*(2*k/5+.18);line(local(0,0,.125),local(rx*Math.cos(a),ry*Math.sin(a),.055),true);}
      const profile=[[-.40,.18],[-.39,.55],[-.32,.78],[.32,.78],[.39,.55],[.40,.18],[.25,.10],[-.25,.10]];
      const backP=(u,h)=>local(u*w,-d*(.38+.08*h),seat+h*(high-seat));
      const loop=profile.map(([u,h])=>backP(u,h)),anchor=backP(0,.42);
      for(let k=0;k<loop.length;k++){const a=loop[k],q=loop[(k+1)%loop.length];quad(anchor,a,q,anchor,0xe5e1d5);line(a,q);}
      for(let j=1;j<=4;j++)line(backP(-.33,.17+j*.105),backP(.33,.17+j*.105),true);
      for(const side of [-1,1]){
        line(local(side*.45*w,-d*.24,seat+.14),local(side*.45*w,d*.19,seat+.14));line(local(side*.45*w,-d*.12,seat+.14),local(side*.33*w,-d*.06,seat),true);
      }
    }
    const fp=layout.footprint,shape=new T.Shape();
    fp.forEach((p,i)=>i?shape.lineTo(p.x,p.y):shape.moveTo(p.x,p.y));shape.closePath();
    const floor=new T.ShapeGeometry(shape);floor.rotateX(-Math.PI/2);
    const surface=new T.Mesh(floor,new T.MeshBasicMaterial({color:0xeae6db}));surface.position.y=-.012;scene.add(surface);
    // Clip the metric grid to the actual polygon, including measured re-entrant corners.
    for(const swap of [false,true]){
      const poly=fp.map(p=>swap?[p.y,p.x]:[p.x,p.y]);
      for(let n=Math.ceil(Math.min(...poly.map(p=>p[0])));n<Math.max(...poly.map(p=>p[0]));n++){
        const hits=[];
        poly.forEach((a,i)=>{const b=poly[(i+1)%poly.length];if((a[0]<=n&&b[0]>n)||(b[0]<=n&&a[0]>n))hits.push(a[1]+(n-a[0])*(b[1]-a[1])/(b[0]-a[0]));});
        hits.sort((a,b)=>a-b);for(let i=1;i<hits.length;i+=2)line(swap?pt(hits[i-1],n,.002):pt(n,hits[i-1],.002),swap?pt(hits[i],n,.002):pt(n,hits[i],.002),true);
      }
    }
    const cut=1.38;
    for(const door of [...(layout.loungeDoors||[]),...(layout.roomDoors||[])])for(const b of model.loungeDoorParts?.(door)||[]){
      const h=Math.min(b.h,cut-b.z);
      if(h<=0)continue;
      if(b.kind==='glass'){
        const x=b.x+b.w/2,y=b.y+b.d/2,vertical=b.d>b.w;
        line(pt(vertical?x:b.x,vertical?b.y:y,cut),pt(vertical?x:b.x+b.w,vertical?b.y+b.d:y,cut),true);
      }else solid(b.x,b.y,b.z,b.w,b.d,h,b.kind==='partition'?'wall':'frame');
    }
    for(let i=0;i<fp.length;i++)for(const b of model.wallSections(layout,i,params.height)){
      const h=Math.min(b.h,cut-b.z);
      if(b.kind!=='glass')solid(b.x,b.y,b.z,b.w,b.d,h,b.kind==='shell'?'wall':'frame');
      else if(h>0){const c=center(b);line(pt(c[0]-b.w*.5,c[1]-b.d*.5,cut-.003),pt(c[0]+b.w*.5,c[1]+b.d*.5,cut-.003),true);}
    }
    const chairs=new Map(layout.boxes.filter(b=>b.kind==='chair').map(b=>[b.group,b])),types=study.identify(layout,style);
    const backs=new Map(layout.boxes.filter(b=>b.kind==='chairBack').map(b=>[b.group,b]));
    for(const b of layout.boxes){
      if(b.kind==='partition'||b.kind==='obstacle'){solid(b.x,b.y,b.z,b.w,b.d,Math.min(b.h,cut-b.z),'wall');continue;}
      if(!['desk','deskLeg','chair','equipment','table','sofa','shelf'].includes(b.kind))continue;
      if(b.kind==='chair'){officeChair(b,backs.get(b.group));continue;}
      if(b.kind==='equipment' && (b.niche || b.wasteBin?.opening)){
        for(const part of model.cabinetParts(b))solid(part.x,part.y,part.z,part.w,part.d,Math.min(part.h,cut-part.z),part.material||b.kind);
        continue;
      }
      const [cx,cy]=center(b);
      if(b.role==='seat'){
        if(!b.diningChairType && b.wheelDiameter>0){
          const seat=Math.min(.47,b.h*.55);
          officeChair({...b,z:seat-.045,h:.045},{z:0,h:b.h});continue;
        }
        cushion(cx,cy,b.w,b.d,b.h*.69,b.h*.09,1);
        if(b.diningChairType==='large'){
          for(const i of [-1,1])for(const j of [-1,1]){
            const x=cx+i*b.w*.38,y=cy+j*b.d*.38;line(pt(x,y,.01),pt(x,y,b.h*.69));
          }
        }else{
          cushion(cx,cy,b.w*.70,b.d*.70,.018,.03,1);
          line(pt(cx,cy,.03),pt(cx,cy,b.h*.69));
        }
        continue;
      }
      if(b.role==='table' || b.kind==='table'){
        solid(b.x,b.y,b.z+b.h-.045,b.w,b.d,.045,'table');
        for(const i of [-1,1])for(const j of [-1,1]){
          const x=cx+i*b.w*.39,y=cy+j*b.d*.37;line(pt(x,y,.01),pt(x,y,b.z+b.h-.045));
        }
        continue;
      }
      solid(b.x,b.y,b.z,b.w,b.d,Math.min(b.h,cut-b.z),b.kind);
      const type=types.get(b.group)?.style;
      if(b.kind!=='desk'|| !['B','V'].includes(type)||!chairs.has(b.group))continue;
      const outline=study.outline(type,b,chairs.get(b.group)),height=type==='V'?1.26:1.03;
      for(let i=0;i<3;i++){const a=outline[i],c=outline[i+1];solid(Math.min(a[0],c[0])-.014,Math.min(a[1],c[1])-.014,.01,Math.abs(a[0]-c[0])+.028,Math.abs(a[1]-c[1])+.028,height,'screen');}
      if(type==='V')for(const [a,c] of study.curtainSegments(outline))line(pt(...a,height),pt(...c,height));
    }
    function geometry(coords){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(coords,3));return g;}
    const faces=geometry(pos);faces.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    scene.add(new T.Mesh(faces,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1,toneMapped:false})));
    for(const [coords,color,opacity] of [[thin,0x6f6b5f,.42],[edges,0x30322e,.95]]){
      scene.add(new T.LineSegments(geometry(coords),new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false,toneMapped:false})));
    }
    const target=new T.WebGLRenderTarget(1,1,{depthBuffer:true});
    const layer=new T.Scene(),screen=new T.OrthographicCamera(-1,1,1,-1,0,1);
    const overlay=new T.MeshBasicMaterial({map:target.texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
    layer.add(new T.Mesh(new T.PlaneGeometry(2,2),overlay));const size=new T.Vector2();
    function paint(renderer,camera,amount){
      if(amount<=0)return;
      if(amount>=.999){renderer.render(scene,camera);return;}
      renderer.getDrawingBufferSize(size);if(target.width!==size.x || target.height!==size.y)target.setSize(size.x,size.y);
      renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(null);
      overlay.opacity=amount;const clear=renderer.autoClear;renderer.autoClear=false;renderer.render(layer,screen);renderer.autoClear=clear;
    }
    return {paint,dispose(){for(const group of [scene,layer])group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});target.dispose();}};
  }

  // Broad window-shaped emitters give polished and brushed materials a readable reflection.
  // The environment and photographic lights belong to the viewer, outside the exported model.
  function daylight(T,renderer) {
    const room=new T.Scene();room.background=new T.Color(0x5c5d59);
    const planes=[];
    for(const [x,y,z,w,h,color,power] of [[-5,2,0,7,4,0xd7e7ff,2.4],[3,3,-4,4,3,0xffe3b6,2.1],[0,5,1,7,5,0xfff3df,1.25]]){
      const pane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(power),side:T.DoubleSide}));
      pane.position.set(x,y,z);pane.lookAt(0,0,0);planes.push(pane);room.add(pane);
    }
    const generator=new T.PMREMGenerator(renderer),map=generator.fromScene(room,.09,.1,20);
    generator.dispose();for(const p of planes){p.geometry.dispose();p.material.dispose();}
    return map;
  }
  const api={viewpoints,reviewAnchor,reviewFrame,boxHit,drawing,daylight};
  if(typeof module!=='undefined' && module.exports)module.exports=api;else root.PlannerSceneReview=Object.freeze(api);
})(typeof window==='undefined'?globalThis:window);
