/* Build a self-contained glTF scene in metres, with +Y up and north along -Z. */
(function (root) {
  'use strict';

  const wallThickness = 0.09;
  const doorName=d=>d.swing==='outward'?'单扇外开玻璃门':'单扇内开玻璃门';
  const slabThickness = 0.12;
  const round = n => Math.round(n * 1e6) / 1e6;
  const palette = {
    floor: ['地板', '#e9e5d7'], study: ['工位地面', '#ede8d9'], room: ['单间地面', '#d0d9ba'],
    doorLanding:['门前退让区','#e1e8da'],roomReserve:['包间预留区','#d0d9ba'],
    lounge: ['休息区地面', '#e9cfac'], aisle: ['主过道地面', '#b8d3c3'], passage: ['横向走道地面', '#e1e8da'],
    obstacle: ['固定墙柱或禁布区', '#727781'], shell: ['外墙', '#cedaca'], partition: ['隔墙', '#c8d3c6'], desk: ['木桌台面', '#d9b383'],
    deskLeg: ['桌腿', '#8d826b'], chair: ['座椅', '#69816f'], chairLeg: ['椅腿', '#596358'],
    sofa: ['沙发', '#c9896c'], table: ['茶几', '#d4b48d'], shelf: ['书架', '#c7ae84'],
    equipment: ['设备', '#9cb7c1'], counter: ['设备柜', '#dbc9a4'],
    binRim:['垃圾桶投口不锈钢边框','#b9c0c2'],binLid:['垃圾桶不锈钢翻盖','#a9afb0'],binGap:['垃圾桶翻盖暗缝','#34383a'],
    cabinetDoor:['窄柜单开门板','#e8e5dc'],cabinetHardware:['柜门五金','#71777a'],
    diningChair:['围背软包餐椅','#252628'],barStool:['升降高脚椅','#f7f5ee'],
    glass: ['窗玻璃', '#9dcdd9'], frame: ['窗框', '#6b7c80'], doorTrim:['暖白铝框','#eeeae1'], doorPanel:['浅灰白护板','#e0ddd7'], hardware:['门锁五金','#9da2a3']
  };

  function geometry() {
    // Each face owns four vertices to preserve its flat normal at the box edges.
    const faces = [
      [[1,0,0],  [[1,0,0],[1,1,0],[1,1,1],[1,0,1]]],
      [[-1,0,0], [[0,0,1],[0,1,1],[0,1,0],[0,0,0]]],
      [[0,1,0],  [[0,1,0],[0,1,1],[1,1,1],[1,1,0]]],
      [[0,-1,0], [[0,0,1],[0,0,0],[1,0,0],[1,0,1]]],
      [[0,0,1],  [[0,0,1],[1,0,1],[1,1,1],[0,1,1]]],
      [[0,0,-1], [[1,0,0],[0,0,0],[0,1,0],[1,1,0]]]
    ];
    const positions = [], normals = [], indices = [];
    for (const [normal, corners] of faces) {
      const first = positions.length / 3;
      for (const vertex of corners) { positions.push(...vertex); normals.push(...normal); }
      indices.push(first,first+1,first+2,first,first+2,first+3);
    }
    const indexStart = 4 * (positions.length + normals.length);
    const bytes = new Uint8Array(indexStart + indices.length * 2);
    const data = new DataView(bytes.buffer);
    positions.concat(normals).forEach((n,i) => data.setFloat32(i*4,n,true));
    indices.forEach((n,i) => data.setUint16(indexStart+i*2,n,true));
    return {
      buffers: [{byteLength: bytes.length, uri: 'data:application/octet-stream;base64,' + btoa(String.fromCharCode(...bytes))}],
      bufferViews: [
        {buffer:0,byteOffset:0,byteLength:positions.length*4,target:34962},
        {buffer:0,byteOffset:positions.length*4,byteLength:normals.length*4,target:34962},
        {buffer:0,byteOffset:indexStart,byteLength:indices.length*2,target:34963}
      ],
      accessors: [
        {bufferView:0,componentType:5126,count:24,type:'VEC3',min:[0,0,0],max:[1,1,1]},
        {bufferView:1,componentType:5126,count:24,type:'VEC3'},
        {bufferView:2,componentType:5123,count:36,type:'SCALAR'}
      ]
    };
  }

  function linearColor(hex) {
    return [1,3,5].map(i => {
      const s = parseInt(hex.slice(i,i+2),16)/255;
      return round(s<=0.04045 ? s/12.92 : ((s+.055)/1.055)**2.4);
    }).concat(1);
  }

  // Slice the orthogonal footprint into disjoint slabs and give each zone a material.
  // This preserves the notch as empty space and places the walking surface at exactly 0 m.
  function floorTiles(layout, add) {
    const ys = new Set(layout.footprint.map(v=>v.y));
    for (const z of layout.zones) { ys.add(z.y); ys.add(round(z.y+z.d)); }
    const levels = [...ys].sort((a,b)=>a-b);
    for (let j=0;j+1<levels.length;j++) {
      const y = levels[j], d = levels[j+1]-y, mid = y+d/2;
      const intersections = [];
      layout.footprint.forEach((a,i,points) => {
        const b=points[(i+1)%points.length];
        if (a.x===b.x && mid>Math.min(a.y,b.y) && mid<Math.max(a.y,b.y)) intersections.push(a.x);
      });
      intersections.sort((a,b)=>a-b);
      const zones=layout.zones.filter(z=>mid>=z.y && mid<round(z.y+z.d));
      for (let i=0;i<intersections.length;i+=2) {
        const left=intersections[i], right=intersections[i+1];
        const xs=new Set([left,right]);
        for (const z of zones) {
          for (const x of [z.x,round(z.x+z.w)]) if (x>left && x<right) xs.add(x);
        }
        const cuts=[...xs].sort((a,b)=>a-b);
        for (let k=0;k+1<cuts.length;k++) {
          const x=cuts[k], w=cuts[k+1]-x, sample=x+w/2;
          const zone=zones.find(z=>sample>=z.x && sample<round(z.x+z.w));
          add(zone?.kind || 'floor', zone?.label || '地板', {x,y,z:-slabThickness,w,d,h:slabThickness});
        }
      }
    }
  }

  // Distances along an edge are measured from the ordered footprint vertex.
  // The solids sit outside the finished interior, including at an L-shaped notch.
  function wallSections(layout, edge, height) {
    const fp=layout.footprint, count=fp.length, a=fp[edge], b=fp[(edge+1)%count];
    const prev=fp[(edge+count-1)%count], next=fp[(edge+2)%count];
    const dx=Math.sign(b.x-a.x), dy=Math.sign(b.y-a.y), length=Math.hypot(b.x-a.x,b.y-a.y);
    const t=wallThickness;
    const ccw=Math.sign(fp.reduce((sum,v,i)=>{const n=fp[(i+1)%count];return sum+v.x*n.y-v.y*n.x;},0));
    const nx=dy*ccw, ny=-dx*ccw;
    const first=dx ? dx*ccw*Math.sign(a.y-prev.y)*t : 0;
    const last=length+(dx ? dx*ccw*Math.sign(next.y-b.y)*t : 0);
    const sections=[];
    function strip(kind,from,to,z,h,thickness=t,opening) {
      if (kind==='shell') {from=Math.max(first,from); to=Math.min(last,to);}
      if (to-from<1e-7 || h<1e-7) return;
      const mid=(t-thickness)/2;
      const x=Math.min(a.x+dx*from,a.x+dx*to)+nx*mid+Math.min(0,nx)*thickness;
      const y=Math.min(a.y+dy*from,a.y+dy*to)+ny*mid+Math.min(0,ny)*thickness;
      sections.push({kind,x,y,z,w:dx?to-from:thickness,d:dy?to-from:thickness,h,edge,opening});
    }
    const gaps=(layout.windows || []).filter(v=>v.edge===edge).map(window=>({at:window.offset,w:window.w,window}));
    const entry=layout.entrance;
    if (entry && (entry.edge ?? 0)===edge) {
      // Offsets advance along the world footprint, including westward north
      // walls and southward west walls. Older plans have a south entrance.
      const at=entry.offset ?? ((entry.x-a.x)*dx+(entry.y-a.y)*dy);
      gaps.push({at,w:entry.w});
    }
    let cursor=first;
    for (const {at,w,window} of gaps.sort((l,r)=>l.at-r.at)) {
      strip('shell',cursor,at,0,height);
      if (window) {
        const {sill,h}=window, head=sill+h;
        strip('shell',at,at+w,0,sill);
        strip('shell',at,at+w,head,height-head);
        const rim=Math.min(.026,w/6,h/6);
        strip('frame',at,at+rim,sill,h,.042,window);
        strip('frame',at+w-rim,at+w,sill,h,.042,window);
        strip('frame',at+rim,at+w-rim,sill,rim,.042,window);
        strip('frame',at+rim,at+w-rim,head-rim,rim,.042,window);
        strip('glass',at+rim,at+w-rim,sill+rim,h-2*rim,.009,window);
      }
      cursor=at+w;
    }
    strip('shell',cursor,last,0,height);
    if (!dy) return sections;
    // At a re-entrant corner the vertical wall owns the shared corner volume.
    // A window reaching that corner in the adjoining horizontal edge still
    // needs its measured opening through this small block of the vertical wall.
    let solids=sections;
    for (const o of layout.windows || []) {
      if (o.edge!==(edge+count-1)%count && o.edge!==(edge+1)%count) continue;
      const v=fp[o.edge], end=fp[(o.edge+1)%count], dir=Math.sign(end.x-v.x);
      if (!dir) continue;
      const cut={x:v.x+dir*o.offset+Math.min(dir,0)*o.w,y:v.y+Math.min(-dir*ccw,0)*t,z:o.sill,w:o.w,d:t,h:o.h};
      solids=solids.flatMap(s=>s.kind==='shell' ? subtract(s,cut) : [s]);
    }
    return solids;
  }

  function subtract(box,cut) {
    const remaining={...box},result=[],axes=[['x','w'],['y','d'],['z','h']];
    for (const [axis,size] of axes) {
      const a=remaining[axis], b=a+remaining[size];
      const lo=Math.max(a,cut[axis]), hi=Math.min(b,cut[axis]+cut[size]);
      if (hi-lo<1e-7) return [box];
      if (lo-a>1e-7) result.push({...remaining,[size]:lo-a});
      if (b-hi>1e-7) result.push({...remaining,[axis]:hi,[size]:b-hi});
      remaining[axis]=lo; remaining[size]=hi-lo;
    }
    return result;
  }

  // A niche is centred in the front elevation, from the floor upwards.
  // Subtract its volume before exporting or drawing the supported appliance.
  function cabinetNicheParts(b) {
    if (!b.niche) return [b];
    const acrossX=b.front==='south'||b.front==='north';
    const width=acrossX?b.w:b.d, depth=acrossX?b.d:b.w;
    const n=b.niche, side=(width-n.w)/2, parts=[];
    function add(label,u,v,z,w,d,h) {
      if (w<1e-7 || d<1e-7 || h<1e-7) return;
      const inward=b.front==='north'||b.front==='east' ? depth-v-d : v;
      parts.push({...b,x:b.x+(acrossX?u:inward),y:b.y+(acrossX?inward:u),z:b.z+z,
        w:acrossX?w:d,d:acrossX?d:w,h,part:label});
    }
    add('侧柜',0,0,0,side,depth,b.h);
    add('侧柜',side+n.w,0,0,side,depth,b.h);
    add('后背板',side,n.d,0,n.w,depth-n.d,n.h);
    add('上柜体',side,0,n.h,n.w,depth,b.h-n.h);
    return parts;
  }

  function cabinetParts(b) {
    const body=cabinetNicheParts(b),bin=b.wasteBin;
    if(!bin?.bay || !bin.opening)return body;
    const {bay,opening}=bin,cut={...bay,z:b.z,h:b.h};
    const acrossX=b.front==='north'||b.front==='south';
    const axis=acrossX?'x':'y',span=acrossX?'w':'d',mid=b[axis]+b[span]/2;
    const lowBin=bay[axis]+bay[span]/2<mid;
    const width=acrossX?bay.w:bay.d,depth=acrossX?bay.d:bay.w;
    const panel=Math.min(.018,width/8,depth/8,b.h/8),seam=panel/6,underTop=b.h-panel;
    const parts=[];
    function cabinetPanel(part,section,u,v,z,w,d,h,material){
      const inward=b.front==='north'||b.front==='east'?depth-v-d:v;
      const box={...b,part,x:section.x+(acrossX?u:inward),y:section.y+(acrossX?inward:u),z:b.z+z,
        w:acrossX?w:d,d:acrossX?d:w,h};
      if(material)box.material=material;
      parts.push(box);
      return box;
    }
    // Only the side between the measured bin bay and the centred niche gets
    // this single leaf. Removing an entire side leaves no residual section.
    for(const section of body.flatMap(piece=>subtract(piece,cut))){
      if(section.part!=='侧柜' || (section[axis]+section[span]/2<mid)!==lowBin){
        parts.push(section);
        continue;
      }
      const w=section[span],t=Math.min(panel,w/8),reveal=t/6;
      const projection=Math.min(.018,depth/12),behindDoor=projection+t;
      cabinetPanel('窄柜台面',section,0,0,underTop,w,depth,panel);
      cabinetPanel('窄柜柜体',section,0,behindDoor,0,t,depth-behindDoor,underTop);
      cabinetPanel('窄柜柜体',section,w-t,behindDoor,0,t,depth-behindDoor,underTop);
      cabinetPanel('窄柜柜体',section,t,depth-t,0,w-2*t,t,underTop);
      cabinetPanel('窄柜柜体',section,t,behindDoor,0,w-2*t,depth-behindDoor-t,t);
      const base=t+reveal,doorHeight=underTop-base-reveal;
      const leaf=cabinetPanel('窄柜门',section,reveal,projection,base,w-2*reveal,t,doorHeight,'cabinetDoor');
      leaf.hingeSide=acrossX?(lowBin?'west':'east'):(lowBin?'south':'north');
      const hingeW=Math.min(.009,w*.045),hingeH=Math.min(.05,doorHeight*.12);
      const hingeAt=lowBin?reveal:w-reveal-hingeW;
      for(const level of [.2,.8]){
        cabinetPanel('窄柜门铰链',section,hingeAt,projection/2,base+doorHeight*level-hingeH/2,
          hingeW,projection/2,hingeH,'cabinetHardware');
      }
      const pullW=Math.min(.014,w*.06),pullH=Math.min(.115,doorHeight*.24),inset=Math.min(.038,w*.16);
      cabinetPanel('窄柜门把手',section,lowBin?w-inset-pullW:inset,0,base+doorHeight*.66-pullH/2,
        pullW,projection,pullH,'cabinetHardware');
    }
    cabinetPanel('垃圾桶柜格侧板',bay,0,0,0,panel,depth,underTop);
    cabinetPanel('垃圾桶柜格侧板',bay,width-panel,0,0,panel,depth,underTop);
    cabinetPanel('垃圾桶柜格背板',bay,panel,depth-panel,0,width-2*panel,panel,underTop);
    cabinetPanel('垃圾桶柜格底板',bay,panel,0,0,width-2*panel,depth-panel,panel);
    cabinetPanel('垃圾桶柜门',bay,panel+seam,0,panel+seam,width-2*(panel+seam),panel,underTop-panel-2*seam);
    const top={...b,...bay,z:b.z+underTop,h:panel,part:'垃圾桶柜格台面'};
    parts.push(...subtract(top,{...opening,z:top.z,h:panel}));

    const inset=(r,t)=>({x:r.x+t,y:r.y+t,w:r.w-2*t,d:r.d-2*t});
    const frame=Math.min(.012,opening.w/10,opening.d/10);
    const gap=Math.min(.004,opening.w/30,opening.d/30),metal=Math.min(.005,panel/2);
    const z=b.z+b.h-metal,inner=inset(opening,frame),lid=inset(inner,gap);
    function ring(part,material,outer,hole,h){
      const strip={...b,...outer,z,h,part,material};
      parts.push(...subtract(strip,{...hole,z,h}));
    }
    ring('垃圾桶投口边框','binRim',opening,inner,metal);
    ring('垃圾桶翻盖暗缝','binGap',inner,lid,metal*.42);
    parts.push({...b,...lid,z,h:metal*.76,part:'垃圾桶翻盖',material:'binLid'});
    return parts;
  }

  function build(layout,params) {
    if (!layout?.ok || !Number.isFinite(Number(params?.height)) || Number(params.height)<=0) {
      throw new Error('请先生成有效布局，并填写门店净高。');
    }
    const scene = {
      asset:{version:'2.0',generator:'GetX 门店空间规划'}, scene:0,
      scenes:[{name:'自习室空间方案',nodes:[0]}],
      nodes:[{name:'自习室',children:[],extras:{areaSquareMetres:layout.area,openSeats:layout.openSeats,privateRooms:layout.rooms,
        privateSeats:layout.roomSeats ?? layout.rooms,privateRoomCounts:layout.roomCounts,loungeAreaSquareMetres:layout.loungeArea}}],
      materials:[],meshes:[],...geometry()
    };
    const meshByMaterial=new Map(), byGroup=new Map();
    function group(key,name,parent) {
      if (byGroup.has(key)) return byGroup.get(key);
      const index=scene.nodes.push({name,children:[]})-1;
      scene.nodes[parent].children.push(index);
      byGroup.set(key,index);
      return index;
    }
    function add(parent,kind,name,b) {
      let key=kind==='sofaArm' || kind==='sofaBack' ? 'sofa' : kind==='chairBack' ? 'chair' : kind;
      if (kind==='equipment') {
        if (b.placement==='counter') key=b.material || 'counter';
        else if (b.role==='table') key='table';
        else if (b.role==='seat') key=({small:'barStool',large:'diningChair'})[b.diningChairType] || 'chair';
      }
      if (!meshByMaterial.has(key)) {
        const [label,hex]=palette[key];
        const baseColorFactor=linearColor(hex);
        const mat={name:label,pbrMetallicRoughness:{baseColorFactor,metallicFactor:0,roughnessFactor:.85}};
        if (key==='glass') {
          baseColorFactor[3]=.24; mat.alphaMode='BLEND'; mat.doubleSided=true;
          mat.pbrMetallicRoughness.roughnessFactor=.2;
        }
        if(key==='binRim'||key==='binLid'||key==='cabinetHardware'){
          mat.pbrMetallicRoughness.metallicFactor=.82;
          mat.pbrMetallicRoughness.roughnessFactor=key==='binRim'?.32:.44;
        }
        const material=scene.materials.push(mat)-1;
        const mesh=scene.meshes.push({name:label,primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material,mode:4}]})-1;
        meshByMaterial.set(key,mesh);
      }
      const node={name,mesh:meshByMaterial.get(key),translation:[b.x,b.z,-b.y-b.d].map(round),scale:[b.w,b.h,b.d].map(round)};
      if (kind==='equipment') node.extras={kind,group:b.group,placement:b.placement,role:b.role,category:b.category,supportGroup:b.supportGroup,front:b.front,niche:b.niche};
      if(b.part && kind==='equipment')node.extras.part=b.part;
      if(b.hingeSide)node.extras.hingeSide=b.hingeSide;
      if(b.diningChairType){
        const cross=b.front==='east'||b.front==='west';
        Object.assign(node.extras,{diningChairType:b.diningChairType,facing:b.facing,heightAdjustable:!!b.heightAdjustable,
          dimensionsMetres:{width:cross?b.d:b.w,depth:cross?b.w:b.d,height:b.h}});
      }else if(b.wheelDiameter)node.extras={...node.extras,wheelDiameterMetres:b.wheelDiameter,facing:b.facing};
      if (b.opening) node.extras={kind,opening:b.opening};
      const index=scene.nodes.push(node)-1;
      scene.nodes[parent].children.push(index);
    }
    const floorGroup=group('floor','地板与功能区',0);
    floorTiles(layout,(kind,name,b)=>add(floorGroup,kind,name,b));
    const walls=group('walls','外围护墙',0);
    const wallNames={shell:'外墙',frame:'窗框',glass:'窗玻璃'};
    layout.footprint.forEach((_,edge)=>{
      for (const b of wallSections(layout,edge,Number(params.height))) add(walls,b.kind,wallNames[b.kind],b);
    });
    const furnishings=group('fixtures','家具与室内隔墙',0);
    const doors=[...(layout.loungeDoors||[]),...(layout.roomDoors||[])].filter(d=>d.type==='single-swing');
    for(const [i,d] of doors.entries()){
      const door=group('door-'+i,(d.roomId?'包间':'休息区')+doorName(d)+' '+(i+1),furnishings);
      scene.nodes[door].extras={type:d.type,swing:d.swing,hinge:d.hinge,clearWidth:d.clearWidth,closed:true};
      for(const part of loungeDoorParts(d))add(door,part.kind,part.name,part);
    }
    const rooms=new Map();
    for(const zone of layout.zones.filter(z=>z.kind==='room' && z.roomId)) {
      const index=group('room/'+zone.roomId,zone.label,furnishings);
      scene.nodes[index].extras={roomId:zone.roomId,capacity:zone.capacity,seatGroups:zone.seatGroups,
        insideWidthMetres:zone.insideWidth,insideDepthMetres:zone.insideDepth,heightMetres:zone.height};
      rooms.set(zone.roomId,index);
    }
    const partNames={desk:'桌面',deskLeg:'桌腿',chair:'椅面',chairBack:'椅背',chairLeg:'椅腿',sofa:'沙发座',sofaBack:'沙发靠背',sofaArm:'沙发扶手',table:'茶几',shelf:'书架',partition:'隔墙'};
    const chairs=new Map(layout.boxes.filter(b=>b.kind==='chair').map(b=>[b.group,b]));
    for (const b of layout.boxes) {
      const name=b.partitionFor==='lounge' ? (b.name || '休息区隔墙') : ['obstacle','equipment'].includes(b.kind) ? (b.name || b.label || '设备') : b.group.replace(/^seat-/, '工位 ').replace(/^room-/, '单间 ').replace(/^lounge-/, '休息区组合 ');
      const room=rooms.get(b.roomId || b.group);
      const parent=room!==undefined && b.kind==='partition' ? room : group('fixture/'+b.group,name,room ?? furnishings);
      if(b.wasteBin?.bay)scene.nodes[parent].extras={...scene.nodes[parent].extras,wasteBin:b.wasteBin};
      if(b.kind==='desk' && (b.panelDepth || b.boothDepth)){
        const study=typeof module!=='undefined'&&module.exports?require('./study-assets.js'):root.PlannerStudyAssets;
        const corners=study.outline(b.seatType,b,chairs.get(b.group));
        const height=b.boothHeight || b.z+b.h+(b.seatType==='B' ? .57 : .29);
        const thickness=b.boothWidth?Math.min(.023,(b.boothWidth-study.seatFrame(b).width)/2):.023;
        const bounds=study.envelope(b.seatType,b,chairs.get(b.group));
        for(const [from,to] of [[0,1],[1,2],[2,3]]){
          const a=corners[from],e=corners[to],w=Math.abs(e[0]-a[0]),d=Math.abs(e[1]-a[1]);
          const x=Math.min(Math.min(a[0],e[0]),bounds.x+bounds.w-thickness);
          const y=Math.min(Math.min(a[1],e[1]),bounds.y+bounds.d-thickness);
          add(parent,'desk',from===1?'背板':'侧板',{x,y,z:0,w:w||thickness,d:d||thickness,h:height});
        }
        scene.nodes[parent].extras={seatType:b.seatType,panelDepthMetres:b.panelDepth,boothWidthMetres:b.boothWidth,
          boothDepthMetres:b.boothDepth,boothHeightMetres:b.boothHeight};
      }
      for (const part of cabinetParts(b)) {
        const label=['obstacle','equipment'].includes(b.kind) ? name+(part.part?' · '+part.part:'') : partNames[b.kind];
        add(parent,b.kind,label,part);
      }
    }
    return scene;
  }

  // The drawing, WebGL model and fallback glTF use these same closed solids.
  // Leaf parts rotate around their real jamb hinges, not their own centres.
  function loungeDoorParts(door){
    if(door.type!=='single-swing')return [];
    const enclosure=typeof module!=='undefined'&&module.exports?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
    const parts=[{kind:'partition',name:'门上实墙',x:door.x,y:door.y,w:door.w,d:door.d,z:door.height,h:door.wallHeight-door.height}];
    const [leaf]=loungeDoorLeaves(door);
    const radial=leaf.radius,rail=.05,base=.45,t=enclosure.leafThickness,trim=enclosure.jamb,h=door.height-.012;
    function piece(kind,name,offset,length,z,height,thick,normal=0,moving=true){
      const cx=leaf.x+leaf.dx*(offset+length/2)+leaf.nx*normal,cy=leaf.y+leaf.dy*(offset+length/2)+leaf.ny*normal;
      const w=leaf.dx?length:thick,d=leaf.dy?length:thick;
      parts.push({...(moving?{leaf:0}:{}),kind,name,x:cx-w/2,y:cy-d/2,w,d,z,h:height});
    }
    const edge=-t/2+.002,glassWidth=radial-edge-2*rail;
    piece('doorTrim','铰链侧门套',-t/2-trim,trim,0,door.height,t,0,false);
    piece('doorTrim','锁边门套',radial+.002,trim,0,door.height,t,0,false);
    piece('doorTrim','上门套',edge,radial-edge,door.height-.014,.014,t,0,false);
    piece('doorTrim','铰链侧门框',edge,rail,.006,h-.012,t);
    piece('doorTrim','锁侧门框',radial-rail,rail,.006,h-.012,t);
    piece('doorTrim','门扇上框',edge+rail,glassWidth,h-rail-.006,rail,t);
    piece('doorPanel','单扇门下护板',edge+rail,glassWidth,.006,base,t-.002);
    piece('glass',door.roomId?'包间门玻璃':'休息区门玻璃',edge+rail,glassWidth,base+.006,h-rail-base-.012,.010);
    piece('doorTrim','防撞横档',edge+rail,glassWidth,.9,.027,t-.002);
    piece('hardware','杠杆锁座',radial-.095,.038,.94,.13,.015,-(t+.015)/2);
    piece('hardware','门把手轴',radial-.095,.034,1.02,.027,enclosure.handleProjection,-(t+enclosure.handleProjection)/2);
    piece('hardware','水平门把手',radial-.207,.145,1.02,.027,.012,-(t/2+enclosure.handleProjection-.006));
    return parts;
  }

  function loungeDoorLeaves(door){
    const e=typeof module!=='undefined'&&module.exports?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
    return door.type==='single-swing'?e.doorLeaves(door):[];
  }
  root.PlannerModel=Object.freeze({build,wallSections,cabinetParts,loungeDoorParts,loungeDoorLeaves,doorName});
  if (typeof module!=='undefined' && module.exports) module.exports=root.PlannerModel;
})(typeof globalThis==='undefined' ? window : globalThis);
