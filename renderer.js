/* Shared, metre-based plan and axonometric views. SVG remains self-contained on export. */
(function () {
  'use strict';

  const ink = '#334a3d';
  const dimensionInk = '#526f5e';
  const floor = {study:'#ede8d9', room:'#d0d9ba', lounge:'#e9cfac', aisle:'#b8d3c3', passage:'#e1e8da'};
  const materials = {
    desk:      ['#d9b383','#b58c61','#9c7754'],
    chair:     ['#69816f','#496653','#375342'],
    barStool:  ['#f3f1e8','#d5d4cf','#b9b9b6'],
    diningChair:['#414246','#343538','#252628'],
    chairLeg:  ['#596358','#4c564b','#3d493f'],
    deskLeg:   ['#8d826b','#766f5d','#635e51'],
    sofa:      ['#c9896c','#b57459','#965d48'],
    table:     ['#d4b48d','#b99b78','#a18364'],
    shelf:     ['#c7ae84','#aa926f','#978061'],
    equipment: ['#9cb7c1','#7898a4','#638491'],
    counter:   ['#dbc9a4','#bda982','#a08b69'],
    obstacle:  ['#777982','#646a71','#494d54'],
    partition: ['#a3b3a2','#c8d3c6','#afc0b0'],
    shell:     ['#698473','#d3ded0','#b5c8b9']
  };
  materials.chairBack = materials.chair;
  materials.sofaBack = materials.sofa;
  materials.sofaArm = materials.sofa;
  const r = n => Number(n.toFixed(3));
  const fmt = n => Number(n.toFixed(2)).toString();
  const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const points = ps => ps.map(([x,y]) => `${r(x)},${r(y)}`).join(' ');
  const poly = (ps,attrs) => `<polygon points="${points(ps)}" ${attrs}/>`;
  const line = (a,b,attrs) => `<path d="M${points([a])} L${points([b])}" fill="none" ${attrs}/>`;
  const label = (x,y,txt,attrs='') => `<text x="${r(x)}" y="${r(y)}" fill="${dimensionInk}" text-anchor="middle" ${attrs}>${escape(txt)}</text>`;
  const equipmentName = b => b.name || b.label || '设备';
  const seatPalette={
    A:{top:'#e1eee8',edge:'#5c8173',name:'观景席'},B:{top:'#dce6ed',edge:'#5d7685',name:'沉浸席'},
    V:{top:'#eadff1',edge:'#796086',name:'VIP 拱帘单座'},R:{top:'#f0e8d9',edge:'#817855',name:'包间内工位'}
  };
  const equipmentSize = b => equipmentName(b)+' · '+[b.w,b.d,b.h].map(n=>r(n*1000)).join(' × ')+' mm';
  function surface(b) {
    if (b.kind==='equipment') {
      if (b.placement==='counter') return materials.counter;
      if (b.role==='table') return materials.table;
      if (b.role==='seat') return ({small:materials.barStool,large:materials.diningChair})[b.diningChairType] || materials.chair;
    }
    return materials[b.kind] || materials.desk;
  }
  function marker(x,y,id,radius,title) {
    return `<g transform="translate(${r(x)} ${r(y)})"><title>${escape(title)}</title><circle r="${r(radius)}" fill="#244957" stroke="#fff" stroke-width=".8"/><text text-anchor="middle" y="${r(radius*.38)}" font-size="${r(radius*1.27)}" font-weight="650" fill="#fff">${id}</text></g>`;
  }
  function rectPoints(b,p,z=0) {
    return [[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.d],[b.x,b.y+b.d]].map(([x,y]) => p(x,y,z));
  }
  function extents(ps) {
    let x0=Infinity, y0=Infinity, x1=-Infinity, y1=-Infinity;
    for (const [x,y] of ps) { x0=Math.min(x,x0); y0=Math.min(y,y0); x1=Math.max(x,x1); y1=Math.max(y,y1); }
    return {x0,y0,x1,y1,w:x1-x0,h:y1-y0};
  }

  // Split the measured entrance out of its boundary segment in both views.
  function edgesOf(layout) {
    const edges = [];
    const door = layout.entrance;
    layout.footprint.forEach((a,i,fp) => {
      const b=fp[(i+1)%fp.length];
      if (door && i===(door.edge ?? 0)) {
        const ends=[{x:door.x,y:door.y},{x:door.x2 ?? door.x+door.w,y:door.y2 ?? door.y}];
        const distance=v=>Math.hypot(a.x-v.x,a.y-v.y);
        ends.sort((p,q)=>distance(p)-distance(q));
        if (distance(ends[0])>1e-6) edges.push([a,ends[0]]);
        if (Math.hypot(b.x-ends[1].x,b.y-ends[1].y)>1e-6) edges.push([ends[1],b]);
      } else { edges.push([a,b]); }
    });
    return edges;
  }

  function dimension(start,end,vertical=false) {
    const [x,y]=start, length=vertical ? end[1]-y : end[0]-x;
    const transf=`translate(${r(x)} ${r(y)})${vertical?' rotate(90)':''}`;
    return `<g transform="${transf}" stroke="${dimensionInk}" stroke-width="0.95"><path d="M0 -5v10 M${r(length)} -5v10 M0 0h${r(length)}" fill="none"/></g>`;
  }

  function districtDrawing(layout,project,w,h) {
    const fills=[],keys=[];
    const lounge=layout.zones.find(z=>z.kind==='lounge');
    const districts=[...(layout.districts || [])];
    if(lounge)districts.push({type:'L',label:layout.serviceOnly?'服务间':'休息区',rects:[lounge]});
    const labels={A:'观景区',B:'沉浸区',V:'VIP 拱帘区',R:'包间区'};
    for(const d of districts){
      if(!d.rects?.length)continue;
      const palette=seatPalette[d.type] || {top:'#f5dfc8',edge:'#965f33'};
      const name=d.label || labels[d.type];
      for(const rect of d.rects)fills.push(poly(rectPoints(rect,project),'fill="'+palette.top+'" stroke="'+palette.edge+'" stroke-width="1.25"'));
      const main=d.rects.reduce((a,b)=>a.w*a.d>b.w*b.d?a:b);
      const [x,y]=project(main.x+main.w*.84,main.y+main.d*.82);
      const count=d.seatGroups?.length;
      keys.push({x,y,color:palette.edge,title:name,count,components:d.components || 1});
      if(d.components>1){
        for(const [i,part] of d.parts.entries()){
          const rect=part.reduce((a,b)=>a.w*a.d>b.w*b.d?a:b);
          const [px,py]=project(rect.x+.12,rect.y+rect.d-.12);
          fills.push(label(px,py+8,d.type+'·'+(i+1),'font-size="8" style="text-anchor:start" font-weight="700"'));
        }
      }
    }
    // Stagger the labels outside the shell; a thin leader points to a real part of each area.
    keys.sort((a,b)=>a.y-b.y);
    let bottom=-16;
    for(const key of keys){key.position=Math.max(bottom+24,Math.min(h,key.y));bottom=key.position;}
    const overshoot=Math.max(0,bottom-h);
    const captions=keys.map(({x,y,color,title,count,components,position})=>{
      const baseline=position-overshoot, elbow=w+20, sx=w+30;
      return '<g pointer-events="none" data-zone-label="'+escape(title)+'"><path d="M'+points([[x,y],[elbow,baseline],[sx,baseline]]).replaceAll(' ',' L')+'" stroke="'+color+'" stroke-opacity=".75" stroke-width=".8" fill="none"/><circle cx="'+r(x)+'" cy="'+r(y)+'" r="2" fill="'+color+'"/>'+
        label(sx+4,baseline+4,title+(count==null?'':' · '+count+' 席')+(components>1?' / '+components+' 组':''),'style="text-anchor:start" font-size="11" font-weight="650"')+'</g>';
    }).join('');
    return {fills:fills.join(''),captions,hasKeys:keys.length>0};
  }
  function pulledChairs(audit,project,marks){
    if(!audit?.envelopes)return '';
    return '<g data-layer="pulled-chairs" pointer-events="none">'+audit.envelopes.map(e=>{
      const seat=marks?.get(e.group)?.label || e.group;
      return '<g data-chair-motion="'+escape(e.group)+'"><title>'+escape(seat+' 拉椅活动范围')+'</title>'+
        poly(rectPoints(e,project),'fill="#fff1dc" fill-opacity=".22" stroke="#9b481a" stroke-dasharray="2 1.5" stroke-width=".85"')+
        poly(rectPoints(e.pulled,project),'fill="#e89d53" fill-opacity=".54" stroke="#8d471b" stroke-width=".85"')+'</g>';
    }).join('')+'</g>';
  }
  function plan(layout,devices,seatMarks,detail) {
    const bounds=extents(layout.footprint.map(pt=>[pt.x,pt.y]));
    const s=Math.min(780/bounds.w,480/bounds.h);
    const p=(x,y) => [(x-bounds.x0)*s,(bounds.y1-y)*s];
    const fp=layout.footprint.map(v=>p(v.x,v.y));
    const {w,h}=extents(fp);
    const drawing=[poly(fp,'fill="#f0ecdf"')];
    if(layout.unplannedAreas?.length) {
      drawing.push('<defs><pattern id="unused-area" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M-1 1l2-2M0 7l7-7M6 8l2-2" stroke="#c4bba6" stroke-width="1"/></pattern></defs>');
      for(const part of layout.unplannedAreas)drawing.push(poly(rectPoints(part,p),'fill="url(#unused-area)"'));
    }
    for (const zone of layout.zones) {
      drawing.push(poly(rectPoints(zone,p),`fill="${floor[zone.kind]||'#eee9dd'}"`));
    }
    const districts=districtDrawing(layout,p,w,h);
    drawing.push(districts.fills);
    const rooms=new Map(layout.zones.filter(z=>z.kind==='room' && z.roomId).map(z=>[z.roomId,z]));
    for(const lane of layout.roomClearances || []) {
      const room=rooms.get(lane.roomId);
      if(!room)continue;
      const [cx,cy]=p(lane.x+lane.w/2,lane.y+lane.d/2);
      const vertical=lane.d>lane.w*1.25;
      const length=(vertical?lane.d:lane.w)*s, thickness=(vertical?lane.w:lane.d)*s;
      const size=Math.min(11,length/(room.label.length+.6),thickness*.65);
      drawing.push(`<g transform="translate(${r(cx)} ${r(cy)})${vertical?' rotate(-90)':''}">${label(0,size*.35,room.label,`font-size="${r(size)}" font-weight="650"`)}</g>`);
    }
    for (const c of layout.equipmentClearances || []) {
      drawing.push(poly(rectPoints(c,p),'fill="none" stroke="#557d8a" stroke-dasharray="3 3" stroke-width=".85"'));
    }
    // Centreline conveys the direction and extent of the reserved main circulation space.
    for (const z of layout.zones.filter(zone=>zone.kind==='aisle')) {
      const cx=z.x+z.w/2, cy=z.y+z.d/2;
      const horizontal=layout.obstacles ? z.w>z.d : ['east','west'].includes(layout.entrance?.side);
      const segment=horizontal ? [p(z.x+.18,cy),p(z.x+z.w-.18,cy)] : [p(cx,z.y+.18),p(cx,z.y+z.d-.18)];
      drawing.push(line(...segment,'stroke="#7b9f84" stroke-width="1.2" stroke-dasharray="5 5"'));
    }
    const seatAttributes=(mark,id)=>`data-seat-type="${mark.style}" data-seat-id="${escape(id)}"`;
    const boxes=layout.boxes.filter(b=>!['chairLeg','deskLeg'].includes(b.kind)).sort((a,b)=>(a.z+a.h)-(b.z+b.h));
    if (seatMarks) {
      const chairs=new Map(boxes.filter(b=>b.kind==='chair').map(b=>[b.group,b]));
      for (const desk of boxes.filter(b=>b.kind==='desk')) {
        const mark=seatMarks.get(desk.group);
        if(!mark || !chairs.has(desk.group))continue;
        const [a,b,c,d]=window.PlannerStudyAssets.outline(mark.style,desk,chairs.get(desk.group)).map(([x,y])=>p(x,y));
        const color=seatPalette[mark.style].edge;
        drawing.push(`<g ${seatAttributes(mark,desk.group)}><title>${escape(mark.label+' '+seatPalette[mark.style].name)}</title>`);
        if(mark.style!=='R'){
          const walls=[line(a,b,`stroke="${color}" stroke-width="${mark.style==='V'?2:1.1}"`),
            line(c,d,`stroke="${color}" stroke-width="${mark.style==='V'?2:1.1}"`)];
          if(mark.style!=='A')walls.push(line(b,c,`stroke="${color}" stroke-width="1.55"`));
          drawing.push(...walls);
        }
        if(mark.style==='V'){
          const len=Math.hypot(d[0]-a[0],d[1]-a[1]);
          const nx=(b[0]-a[0])/Math.hypot(b[0]-a[0],b[1]-a[1]),ny=(b[1]-a[1])/Math.hypot(b[0]-a[0],b[1]-a[1]);
          drawing.push(line(a,d,`stroke="${color}" stroke-width=".65" stroke-dasharray="2 2" opacity=".7"`));
          for(const [left,right] of window.PlannerStudyAssets.curtainSegments([a,b,c,d])){
            const crest=Math.min(2.6,len*.065),pts=[];
            for(let j=0;j<=8;j++)pts.push([left[0]+(right[0]-left[0])*j/8+nx*(j%2?crest:-crest/3),left[1]+(right[1]-left[1])*j/8+ny*(j%2?crest:-crest/3)]);
            drawing.push(`<polyline points="${pts.map(q=>q.map(r).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="1.65" stroke-linejoin="round"/>`);
          }
        }
        drawing.push('</g>');
      }
    }
    for (const b of boxes) {
      const mark=['chair','chairBack','desk'].includes(b.kind) && seatMarks?.get(b.group);
      if(mark)drawing.push(`<g ${seatAttributes(mark,b.group)}>`);
      const m=surface(b);
      const [x,y]=p(b.x,b.y+b.d);
      if(b.wheelDiameter>0 && (b.kind==='chair' || b.role==='seat' && !b.diningChairType)){
        const [cx,cy]=p(b.x+b.w/2,b.y+b.d/2);
        drawing.push(`<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(b.wheelDiameter*s/2)}" fill="none" stroke="#7d8797" stroke-width=".7"><title>轮脚直径 ${Math.round(b.wheelDiameter*1000)} mm</title></circle>`);
      }
      const radius=['chair','sofa','sofaArm','sofaBack'].includes(b.kind) ? Math.min(2.4,b.w*s/5,b.d*s/5) : .6;
      const border=b.kind==='partition' ? ink : mark && b.kind==='desk' ? seatPalette[mark.style].edge : m[2];
      const title=b.kind==='obstacle' ? '<title>'+escape(b.label || '固定禁布区')+'</title>' : b.kind==='equipment' ? '<title>'+escape(equipmentSize(b))+'</title>' : b.kind==='desk' ? '<title>桌面 '+fmt(b.w)+' × '+fmt(b.d)+' m</title>' : '';
      const loungeWall=b.partitionFor==='lounge'||b.separatesLounge;
      drawing.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(b.w*s)}" height="${r(b.d*s)}" rx="${r(radius)}" fill="${loungeWall?'#514236':mark && b.kind==='desk'?seatPalette[mark.style].top:m[0]}" stroke="${loungeWall?'#483c31':border}" stroke-width="${loungeWall?1.5:.85}">${loungeWall?'<title>休息区实体隔墙，高 '+fmt(b.h)+' m</title>':title}</rect>`);
      if (b.kind==='desk' && seatMarks?.has(b.group)) {
        drawing.push(label(x+b.w*s/2,y+b.d*s/2+3,seatMarks.get(b.group).label,`font-size="${r(Math.min(11,b.w*s/3,b.d*s*.6))}" font-weight="600"`));
      }
      if (b.kind==='equipment') {
        const badge=devices.get(equipmentName(b)).id;
        const size=Math.max(3,Math.min(6.5,b.d*s*.34,b.w*s*.34));
        drawing.push(marker(x+b.w*s/2,y+b.d*s/2,badge,size,equipmentSize(b)));
        if(b.wasteBin?.opening){
          const bin=b.wasteBin;
          drawing.push('<g><title>内嵌垃圾桶预留柜格 · 台面投口 '+Math.round(bin.openingWidth*1000)+' × '+Math.round(bin.openingDepth*1000)+' mm</title>',
            poly(rectPoints(bin.bay,p),'fill="none" stroke="#464e55" stroke-width=".8" stroke-dasharray="2 1"'),
            poly(rectPoints(bin.opening,p),'fill="#59636b" stroke="#c5cdd1" stroke-width="1.3"'),'</g>');
        }
      }
      if(mark)drawing.push('</g>');
    }
    for (const [a,b] of edgesOf(layout)) {
      drawing.push(line(p(a.x,a.y),p(b.x,b.y),`stroke="${ink}" stroke-width="${r(Math.max(2.8,Math.min(6,s*.115)))}" stroke-linecap="square"`));
    }
    for (const opening of layout.windows || []) {
      const a=layout.footprint[opening.edge], b=layout.footprint[(opening.edge+1)%layout.footprint.length];
      const dx=Math.sign(b.x-a.x), dy=Math.sign(b.y-a.y);
      const start=p(a.x+opening.offset*dx,a.y+opening.offset*dy);
      const end=p(a.x+(opening.offset+opening.w)*dx,a.y+(opening.offset+opening.w)*dy);
      drawing.push('<g><title>窗洞 '+fmt(opening.w)+' × '+fmt(opening.h)+' m · 窗台 '+fmt(opening.sill)+' m</title>'+
        line(start,end,'stroke="#c6e2e8" stroke-width="5"')+line(start,end,'stroke="#468192" stroke-width="1.2"')+'</g>');
    }
    for(const door of [...(layout.loungeDoors||[]),...(layout.roomDoors||[])].filter(d=>d.type==='single-swing')){
      const title=(door.roomId?'包间':layout.serviceOnly?'服务角':'休息区')+' · '+(door.swing==='outward'?'单扇外开玻璃门':'单扇内开玻璃门')+' · 净宽 '+fmt(door.clearWidth)+' m';
      const measured=window.PlannerModel || globalThis.PlannerModel;
      drawing.push(`<g data-door-type="single-swing" data-lounge-door="${!door.roomId}"><title>${escape(title)}</title>`);
      for(const l of measured?.loungeDoorLeaves?.(door) || []){
        const sweep=Array.from({length:13},(_,i)=>{
          const t=Math.PI*i/24;
          return p(l.x+l.radius*(l.dx*Math.cos(t)+l.nx*Math.sin(t)),l.y+l.radius*(l.dy*Math.cos(t)+l.ny*Math.sin(t)));
        });
        drawing.push(`<polyline points="${points(sweep)}" fill="none" stroke="#876746" stroke-width="1" stroke-dasharray="2 1.5"/>`,
          line(p(l.x,l.y),sweep.at(-1),'stroke="#714e30" stroke-width="2.2"'),line(p(l.x,l.y),sweep[0],'stroke="#68828a" stroke-width="1"'));
      }
      drawing.push('</g>');
    }
    if(detail==='chairs')drawing.push(pulledChairs(layout.chairAudit,p,seatMarks));
    const door=layout.entrance;
    if (door) {
      const [cx,cy]=p((door.x+(door.x2 ?? door.x+door.w))/2,(door.y+(door.y2 ?? door.y))/2);
      const angle={south:0,north:0,east:-90,west:-90}[door.side || 'south'];
      drawing.push(`<g transform="translate(${r(cx)} ${r(cy)}) rotate(${angle})">${dimension([-door.w*s/2,10],[door.w*s/2,10])}${label(0,28,(layout.obstacles?'入口洞宽 ':'入口 / 主过道 ')+fmt(door.w)+' m','font-size="12" font-weight="600"')}</g>`);
    }
    // The reference remains metric when an exported SVG is resized.
    const scaleMetres=[.1,.2,.5,1,2,5,10].filter(v=>v*s<=76).pop() || .1;
    const scaleWidth=scaleMetres*s;
    drawing.push(dimension([0,h+50],[scaleWidth,h+50]),label(scaleWidth/2,h+44,fmt(scaleMetres)+' m','font-size="11"'));
    drawing.push(dimension([0,-20],[w,-20]),dimension([-20,0],[-20,h],true),label(w/2,-27,fmt(bounds.w)+' m','font-size="15"'),
      `<g transform="translate(-28 ${r(h/2)}) rotate(-90)">${label(0,0,fmt(bounds.h)+' m','font-size="15"')}</g>`);
    drawing.push(districts.captions);
    return {body:drawing.join(''),bounds:{x0:-60,y0:-54,x1:w+(districts.hasKeys?166:62),y1:h+49}};
  }

  function axon(layout,angle,devices,seatMarks) {
    const t=angle*Math.PI/180, ca=Math.cos(t), sa=Math.sin(t);
    const incline=.62, vertical=Math.sqrt(1-incline*incline);
    const raw=(x,y,z=0) => [x*ca-y*sa,-(x*sa+y*ca)*incline-z*vertical];
    const bounds=extents(layout.footprint.map(v=>raw(v.x,v.y)));
    const s=Math.min(865/bounds.w,460/(bounds.h+1));
    const p=(x,y,z=0) => {const [a,b]=raw(x,y,z);return [(a-bounds.x0)*s,(b-bounds.y0)*s];};
    const fp=layout.footprint.map(v=>p(v.x,v.y));
    const boundsPoints=[...fp];
    const perimeter=edgesOf(layout);
    const measuredModel=window.PlannerModel || globalThis.PlannerModel;
    const plotBounds=extents(layout.footprint.map(v=>[v.x,v.y]));
    const ccw=layout.footprint.reduce((a,v,i,vs)=>{const n=vs[(i+1)%vs.length];return a+v.x*n.y-v.y*n.x;},0)>0 ? 1:-1;
    const nearest=(a,b)=>ccw*((b.y-a.y)*(-sa)-(b.x-a.x)*(-ca))>0;
    const out=[];
    // Ground shadow is a translucent silhouette of the exact plot.
    for (const [offset,opacity] of [[.22,.055],[.12,.08]]) {
      out.push(poly(fp.map(([x,y])=>[x+s*offset,y+s*(offset+.08)]),`fill="#3e5040" opacity="${opacity}"`));
    }
    layout.footprint.forEach((a,i,vs)=>{
      const b=vs[(i+1)%vs.length];
      if (nearest(a,b)) out.push(poly([p(a.x,a.y),p(b.x,b.y),p(b.x,b.y,-.13),p(a.x,a.y,-.13)],'fill="#92a391" stroke="#899d89" stroke-width="0.65"'));
    });
    out.push(poly(fp,'fill="#e9e5d7" stroke="#9fae99" stroke-width="1"'));
    for (const z of layout.zones) out.push(poly(rectPoints(z,p),`fill="${floor[z.kind]||'#e9e5d7'}"`));
    // Offset plank joints are projected in world space and clipped to the actual footprint.
    const origin=p(0,0);
    const matrix=[s*ca,-s*sa*incline,-s*sa,-s*ca*incline,...origin].map(r).join(' ');
    out.push(`<defs><pattern id="sp-floor-joints" width="2.8" height="0.64" patternUnits="userSpaceOnUse" patternTransform="matrix(${matrix})"><path d="M0 0H2.8 M0 .32H2.8 M.5 0v.32 M1.85 .32v.32" stroke="#9b896c" opacity=".25" stroke-width=".012" fill="none"/></pattern></defs>`,poly(fp,'fill="url(#sp-floor-joints)"'));

    const items=[];
    const assemblies=new Map();
    const piece=(b,wall=false) => {
      const depth=(b.x+b.w/2)*sa+(b.y+b.d/2)*ca;
      if (wall || !b.group) {
        items.push({parts:[{b,depth}], depth, wall, layer:b.layer || 0});
        return;
      }
      const family=b.kind.replace(/(Back|Leg|Arm)$/, '');
      const key=(b.supportGroup || b.group)+'/'+family;
      if (!assemblies.has(key)) assemblies.set(key,{parts:[],depth,wall:false,layer:0});
      const assembly=assemblies.get(key);
      if (b.kind===family && !b.supportGroup) assembly.depth=b.source?
        (b.source.x+b.source.w/2)*sa+(b.source.y+b.source.d/2)*ca:depth;
      assembly.parts.push({b,depth});
    };
    const addWall=(b) => {
      // Each strip paints only exterior faces so long walls sort correctly against nearby furniture.
      const alongX=b.w>=b.d, count=Math.max(1,Math.ceil(Math.max(b.w,b.d)/.58));
      for(let i=0;i<count;i++) {
        const part={...b};
        if(alongX) {part.w=b.w/count;part.x=b.x+i*part.w;}
        else {part.d=b.d/count;part.y=b.y+i*part.d;}
        part.hideX=alongX && (sa>=0 ? i>0 : i<count-1);
        part.hideY=!alongX && (ca>=0 ? i>0 : i<count-1);
        piece(part,true);
      }
    };
    if (measuredModel) for (const [edge,a] of layout.footprint.entries()) {
      const b=layout.footprint[(edge+1)%layout.footprint.length];
      const front=nearest(a,b), outside=a.x===b.x ? [plotBounds.x0,plotBounds.x1].includes(a.x) : [plotBounds.y0,plotBounds.y1].includes(a.y);
      const height=Math.max(.81,...(layout.windows || []).filter(w=>w.edge===edge).map(w=>w.sill+w.h));
      for (const box of measuredModel.wallSections(layout,edge,height)) {
        // The translucent frame remains visible above the cut-away foreground.
        if(front && box.kind==='shell') box.h=Math.min(box.h,.13-box.z);
        if(box.h<=0) continue;
        box.layer=outside?(front?1:-1):0;
        if(box.kind==='shell') addWall(box); else piece(box,true);
      }
    }
    if (!measuredModel) for (const [a,b] of perimeter) {
      const front=nearest(a,b), thick=.09;
      const box={x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),z:0,w:Math.abs(a.x-b.x),d:Math.abs(a.y-b.y),h:front ? .13 : .81,kind:'shell'};
      const outer=a.x===b.x ? [plotBounds.x0,plotBounds.x1].includes(a.x) : [plotBounds.y0,plotBounds.y1].includes(a.y);
      // Only an edge on a bounding plane is wholly in front of or behind the interior.
      if (outer) box.layer=front ? 1 : -1;
      // The perimeter sits outside the measured clear interior.
      if(box.w<1e-7) {box.w=thick;if(ccw*(b.y-a.y)<0)box.x-=thick;}
      if(box.d<1e-7) {box.d=thick;if(-ccw*(b.x-a.x)<0)box.y-=thick;}
      addWall(box);
    }
    if (seatMarks && window.PlannerStudyAssets) {
      const chairs=new Map(layout.boxes.filter(b=>b.kind==='chair').map(b=>[b.group,b]));
      for (const desk of layout.boxes.filter(b=>b.kind==='desk')) {
        const mark=seatMarks.get(desk.group);
        if (!mark || mark.style==='R' || !chairs.has(desk.group)) continue;
        const corners=window.PlannerStudyAssets.outline(mark.style,desk,chairs.get(desk.group));
        const cx=desk.x+desk.w/2, cy=desk.y+desk.d/2;
        const top=desk.z+desk.h;
        // Low cutaway panels keep a workstation's three closed sides readable in the simplified view.
        const rise={A:.18,B:.36,V:.52,R:.12}[mark.style];
        const thick=Math.min(.023,window.PlannerStudyAssets.seatFrame(desk).width*.042);
        for (let i=1;i<corners.length;i++) {
          const [x0,y0]=corners[i-1],[x1,y1]=corners[i];
          const horizontal=Math.abs(x1-x0)>Math.abs(y1-y0);
          addWall({kind:'housing',z:0,h:top+rise,x:Math.min(x0,x1)-(!horizontal && cx<x0 ? thick : 0),
            y:Math.min(y0,y1)-(horizontal && cy<y0 ? thick : 0),w:horizontal ? Math.abs(x1-x0) : thick,d:horizontal ? thick : Math.abs(y1-y0)});
        }
      }
    }
    for(const d of [...(layout.loungeDoors||[]),...(layout.roomDoors||[])])for(const b of measuredModel?.loungeDoorParts?.(d)||[])piece(b,true);
    for(const b of layout.boxes) {
      if (b.kind==='partition') addWall({...b,h:b.partitionFor==='lounge'||b.separatesLounge?b.h:Math.min(1.06,b.h)});
      else if ((b.niche || b.wasteBin?.opening) && measuredModel) {
        const parts=measuredModel.cabinetParts(b);
        parts.forEach((part,i)=>piece({...part,source:b,showBadge:i===0}));
      } else piece(b);
      if (['sofa','desk','chair','table','shelf'].includes(b.kind) || (b.kind==='equipment' && b.z===0)) {
        out.push(poly(rectPoints({...b,x:b.x+.055,y:b.y+.04},p),'fill="#394534" opacity=".105"'));
      }
    }
    // Keep table legs behind their tabletop and chair legs below their seat at every angle.
    items.push(...assemblies.values());
    items.sort((a,b)=>a.layer-b.layer || b.depth-a.depth);
    const cabinetFinishes={
      binRim:['#cfd3d5','#999fa3','#747c80'],binLid:['#aab2b6','#90999d','#737c80'],
      binGap:['#394247','#333b40','#272e32'],cabinetDoor:['#eeede8','#dedcd4','#c9c7c0'],
      cabinetHardware:['#92999c','#676e70','#52595a']
    };
    function paintBox(b,wall) {
      const finish=cabinetFinishes[b.material];
      const m=finish || (b.kind==='glass'?['#cce7f0','#c1e4ed','#b8dce8']:b.kind==='frame'?['#6d8a94','#79949a','#637f88']:
        ['doorTrim','doorPanel','hardware'].includes(b.kind)?['#dadbd6','#e4e3df','#c8c8c1']:b.kind==='housing'?['#f2f1ed','#deded6','#c7cbc3']:surface(b));
      if (b.kind==='equipment') out.push('<g><title>'+escape(finish?b.part:equipmentSize(b.source || b))+'</title>');
      if (b.kind==='glass') out.push('<g opacity=".35"><title>窗玻璃</title>');
      const bottom=rectPoints(b,p,b.z), top=rectPoints(b,p,b.z+b.h);
      const [i,j]=ca>=0?[0,1]:[2,3];
      const [k,l]=sa>=0?[3,0]:[1,2];
      const face=(verts,color) => poly(verts, `fill="${color}" stroke="${color}" stroke-width="${wall ? .7 : .48}" stroke-linejoin="round"`);
      if (!b.hideX) out.push(face([bottom[k],bottom[l],top[l],top[k]],m[2]));
      if (!b.hideY) out.push(face([bottom[i],bottom[j],top[j],top[i]],m[1]));
      out.push(face(top,m[0]));
      if (b.kind==='desk' && seatMarks?.has(b.group)) {
        const [x,y]=p(b.x+b.w/2,b.y+b.d/2,b.z+b.h);
        out.push(label(x,y+2,seatMarks.get(b.group).label,'font-size="8" font-weight="600"'));
      }
      if (b.kind==='glass') out.push('</g>');
      if (b.kind==='equipment' && b.showBadge!==false) {
        let position=p(b.x+b.w/2,b.y+b.d/2,b.z+b.h);
        if (b.placement==='counter' || b.placement==='undercounter') {
          // Keep the cabinet identifier visible on the wider facing side below the appliances.
          position=Math.abs(ca)*b.w>=Math.abs(sa)*b.d
            ? p(b.x+b.w/2,b.y+(ca>=0 ? 0 : b.d),b.z+b.h*.45)
            : p(b.x+(sa>=0 ? 0 : b.w),b.y+b.d/2,b.z+b.h*.45);
        }
        const size=Math.max(3,Math.min(6.5,b.d*s*.33,b.w*s*.33));
        out.push(marker(...position,devices.get(equipmentName(b)).id,size,equipmentSize(b.source || b)));
      }
      if (b.kind==='equipment') out.push('</g>');
      if (!wall && ['desk','table'].includes(b.kind)) {
        // A fine edge catches the light at the front of the tabletop.
        out.push(line(top[i],top[j], 'stroke="#f3d8ae" stroke-width="0.75"'));
      }
      for (const point of top) boundsPoints.push(point);
    }
    for (const item of items) {
      item.parts.sort((a,b)=>a.b.z-b.b.z || b.depth-a.depth);
      for (const part of item.parts) paintBox(part.b,item.wall);
    }
    const ext=extents(boundsPoints);
    return {body:out.join(''),bounds:{x0:ext.x0-24,y0:ext.y0-32,x1:ext.x1+28,y1:ext.y1+24}};
  }

  function draw(svg,layout,params,options={}) {
    if (!layout || !layout.ok || !layout.footprint.length) {svg.replaceChildren();return;}
    const iso=options.view==='3d';
    const devices=new Map();
    for (const b of layout.boxes) if (b.kind==='equipment') {
      const name=equipmentName(b);
      if (!devices.has(name)) devices.set(name,{id:devices.size+1,count:0});
      devices.get(name).count++;
    }
    const marks=options.seatMarks || window.PlannerStudyAssets?.identify(layout,params?.stationStyle);
    const drawing=iso ? axon(layout,Number.isFinite(options.angle)?options.angle:32,devices,marks) : plan(layout,devices,marks,options.planDetail);
    const b=drawing.bounds, width=Math.max(360,b.x1-b.x0), height=b.y1-b.y0;
    const swatches=[['study','开放工位'],['room','独立房间'],['lounge',layout.serviceOnly?'服务角':'休息区'],['aisle','主通道']].filter(([kind])=>layout.zones.some(z=>z.kind===kind));
    const legend=swatches.map(([key,name],i)=>`<g transform="translate(${r(i*82)} 0)"><rect x="0" y="-9.5" width="12" height="10" rx="2" fill="${floor[key]}" stroke="#899b87" stroke-width=".8"/>${label(18,0,name,'style="text-anchor:start" font-size="12.5"')}</g>`).join('');
    const x0=(b.x0+b.x1-width)/2, y1=b.y1+23;
    let deviceKey='', extraHeight=0;
    if (devices.size) {
      const columns=Math.max(1,Math.min(4,Math.floor((width-32)/140)));
      const colWidth=(width-32)/columns;
      const maxChars=Math.max(4,Math.floor((colWidth-43)/12));
      for (const [name,{id,count}] of devices) {
        const x=x0+32+((id-1)%columns)*colWidth, y=y1+23+Math.floor((id-1)/columns)*21;
        const chars=Array.from(name);
        const shortName=chars.length>maxChars ? chars.slice(0,maxChars-1).join('')+'…' : name;
        deviceKey+=marker(x,y-4,id,6.5,name)+label(x+12,y,shortName+' × '+count,'style="text-anchor:start" font-size="12"');
      }
      extraHeight=Math.ceil(devices.size/columns)*21+5;
      if (!iso && layout.equipmentClearances?.length) {
        const y=y1+extraHeight+17;
        deviceKey+=line([x0+25,y-4],[x0+47,y-4],'stroke="#557d8a" stroke-dasharray="3 3"')+label(x0+55,y,'设备前方预留净空','style="text-anchor:start" font-size="12"');
        extraHeight+=21;
      }
    }
    if(marks?.size && !iso){
      const counts={A:0,B:0,V:0,R:0};
      for(const mark of marks.values())counts[mark.style]++;
      const present=Object.keys(counts).filter(type=>counts[type]);
      const columns=Math.min(present.length,Math.max(1,Math.floor((width-24)/125)));
      present.forEach((type,index)=>{
        const col=index%columns, row=Math.floor(index/columns);
        const groupWidth=Math.min(columns,present.length-row*columns)*125;
        const x=x0+(width-groupWidth)/2+col*125, y=y1+extraHeight+22+21*row;
        const {top,edge,name}=seatPalette[type];
        deviceKey+=`<rect x="${r(x)}" y="${r(y-11)}" width="15" height="14" rx="2" fill="${top}" stroke="${edge}"/>`;
        deviceKey+=label(x+7.5,y,type,'font-size="10" font-weight="700"')+label(x+21,y,name+' '+counts[type]+' 席','style="text-anchor:start" font-size="11.5"');
      });
      extraHeight+=Math.ceil(present.length/columns)*21+4;
    }
    if(layout.loungeDoors?.length){
      const widths=layout.loungeDoors.map(d=>fmt(d.clearWidth)+' m').join('、');
      deviceKey+=label(x0+width/2,y1+extraHeight+17,(layout.serviceOnly?'服务角':'休息区')+' · 隔墙 / '+(layout.loungeDoors[0].swing==='outward'?'单扇外开玻璃门':'单扇内开玻璃门')+' · 净宽 '+widths,'font-size="12"');
      extraHeight+=20;
    }
    if(!iso && options.planDetail==='chairs' && layout.chairAudit){
      const a=layout.chairAudit;
      deviceKey+=label(x0+width/2,y1+extraHeight+20,'橙色为拉出后的椅位 · 虚线为活动范围 · 后拉 '+Math.round(a.stroke*1000)+' mm','font-size="12"');
      extraHeight+=23;
    }
    if(params?.survey){
      const detail=[layout.obstacles?.length?'深灰色为固定障碍':'',!iso && layout.unplannedAreas?.length?'斜线为本次未排区':''].filter(Boolean).join(' · ');
      deviceKey+=label(x0+width/2,y1+extraHeight+18,params.survey.name || '测绘户型','font-size="13" font-weight="650"');
      extraHeight+=21;
      if(detail){deviceKey+=label(x0+width/2,y1+extraHeight+18,detail,'font-size="12"');extraHeight+=21;}
    }
    if(layout.roomCounts && layout.rooms) {
      const c=layout.roomCounts;
      deviceKey+=label(x0+width/2,y1+extraHeight+20,'单人间 '+c.single+' 间 · 双人间 '+c.double+' 间 · 三人间 '+c.triple+' 间 · 房内 '+layout.roomSeats+' 席','font-size="12" font-weight="600"');
      extraHeight+=22;
    }
    if(layout.referenceCase==='jinan') {
      deviceKey+=label(x0+width/2,y1+extraHeight+19,'实店复原 · 76 席 · 75 个预约编号 · 排间距待实测','font-size="12" font-weight="650"');
      extraHeight+=21;
    }else if(params?.layoutMode==='capacity' && Number.isFinite(params.seatTarget)) {
      const short=Math.max(0,params.seatTarget-layout.seats);
      const result=short?'试排未达标，差 '+short+' 席':'试排达标';
      deviceKey+=label(x0+width/2,y1+extraHeight+19,'可售 '+layout.seats+' 席 · 目标 '+params.seatTarget+' 席 · '+result,'font-size="12" font-weight="650"');
      extraHeight+=21;
    }
    svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
    svg.setAttribute('viewBox',`${r(x0)} ${r(b.y0)} ${r(width)} ${r(height+38+extraHeight)}`);
    svg.setAttribute('width',String(r(width)));
    svg.setAttribute('height',String(r(height+38+extraHeight)));
    const title=iso?'门店空间三维轴测图':'门店空间平面布局图';
    svg.setAttribute('aria-label',title);
    svg.innerHTML=`<title>${title}</title><desc>${escape(params?.survey?.note || '')} ${params?.survey?'轮廓内面积':'户型净面积'} ${fmt(layout.area)} 平方米，开放工位 ${layout.openSeats} 席，独立房间 ${layout.rooms} 间，共 ${layout.roomSeats ?? layout.rooms} 个房内席位。${iso?'外墙与隔墙采用剖切视图。':'图中外轮廓标注单位为米。'}</desc><g font-family="Inter, PingFang SC, Microsoft YaHei, sans-serif">${drawing.body}<g transform="translate(${r((b.x0+b.x1-swatches.length*82+12)/2)} ${r(y1)})">${legend}</g>${deviceKey}</g>`;
  }

  window.PlannerRender={draw};
}());
