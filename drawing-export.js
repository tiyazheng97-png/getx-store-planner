/* ASCII DXF R12, in millimetres. The southwest interior corner is the origin. */
(function (root) {
  'use strict';
  const layers={FIXED:8,WALL:7,WINDOW:4,DOOR:5,ROOM:8,ROOM_BUFFER:8,STUDY:3,LOUNGE:2,AISLE:5,DESK:7,CHAIR:8,EQUIP:6,BIN:8,CLEAR:4,NOTE:7};
  function dxf(layout,marks) {
    const file=[];
    const pair=(code,value)=>file.push(String(code),String(value));
    const mm=n=>Number((n*1000).toFixed(3));
    function line(layer,x1,y1,x2,y2) {
      if (Math.abs(x1-x2)+Math.abs(y1-y2)<1e-7) return;
      pair(0,'LINE'); pair(8,layer); pair(10,mm(x1)); pair(20,mm(y1)); pair(30,0);
      pair(11,mm(x2)); pair(21,mm(y2)); pair(31,0);
    }
    function rect(layer,b) {
      line(layer,b.x,b.y,b.x+b.w,b.y); line(layer,b.x+b.w,b.y,b.x+b.w,b.y+b.d);
      line(layer,b.x+b.w,b.y+b.d,b.x,b.y+b.d); line(layer,b.x,b.y+b.d,b.x,b.y);
    }
    function textAt(x,y,text,size=.12) {
      pair(0,'TEXT');pair(8,'NOTE');pair(10,mm(x));pair(20,mm(y));pair(30,0);pair(40,mm(size));pair(1,text);
    }
    for (const [code,value] of [[0,'SECTION'],[2,'HEADER'],[9,'$ACADVER'],[1,'AC1009'],[0,'ENDSEC'],[0,'SECTION'],[2,'TABLES'],[0,'TABLE'],[2,'LTYPE'],[70,1],[0,'LTYPE'],[2,'CONTINUOUS'],[70,0],[3,'Solid line'],[72,65],[73,0],[40,0],[0,'ENDTAB'],[0,'TABLE'],[2,'LAYER'],[70,Object.keys(layers).length+1]]) pair(code,value);
    for (const [name,color] of Object.entries({'0':7,...layers})) {
      pair(0,'LAYER');pair(2,name);pair(70,0);pair(62,color);pair(6,'CONTINUOUS');
    }
    for (const [code,value] of [[0,'ENDTAB'],[0,'ENDSEC'],[0,'SECTION'],[2,'BLOCKS'],[0,'ENDSEC'],[0,'SECTION'],[2,'ENTITIES']]) pair(code,value);
    layout.footprint.forEach((a,i,fp)=>{
      const b=fp[(i+1)%fp.length], dx=Math.sign(b.x-a.x), dy=Math.sign(b.y-a.y);
      const along=(layer,start,end)=>line(layer,a.x+dx*start,a.y+dy*start,a.x+dx*end,a.y+dy*end);
      const openings=(layout.windows || []).filter(w=>w.edge===i).map(w=>({...w,window:true}));
      const door=layout.entrance;
      if (door && i===(door.edge ?? 0)) {
        const alongDoor=(x,y)=>(x-a.x)*dx+(y-a.y)*dy;
        const start=alongDoor(door.x,door.y), end=alongDoor(door.x2 ?? door.x+door.w,door.y2 ?? door.y);
        openings.push({offset:Math.min(start,end),w:Math.abs(end-start)});
      }
      let cursor=0;
      for (const o of openings.sort((left,right)=>left.offset-right.offset)) {
        along('WALL',cursor,o.offset);
        if (o.window) along('WINDOW',o.offset,o.offset+o.w);
        cursor=o.offset+o.w;
      }
      along('WALL',cursor,Math.hypot(a.x-b.x,a.y-b.y));
    });
    for (const z of layout.zones) rect(({room:'ROOM',roomReserve:'ROOM_BUFFER',study:'STUDY',aisle:'AISLE',passage:'AISLE',doorLanding:'CLEAR',lounge:'LOUNGE'})[z.kind],z);
    for (const c of layout.equipmentClearances) rect('CLEAR',c);
    for (const d of [...(layout.loungeDoors||[]),...(layout.roomDoors||[])].filter(v=>v.type==='single-swing')) {
      const model=root.PlannerModel || (typeof require==='function'?require('./model-export.js'):null);
      for(const l of model?.loungeDoorLeaves(d)||[]){
        line('DOOR',l.x,l.y,l.x+l.radius*l.nx,l.y+l.radius*l.ny);
        const angle=(dx,dy)=>(Math.atan2(dy,dx)*180/Math.PI+360)%360;
        let start=angle(l.dx,l.dy),end=angle(l.nx,l.ny);
        if(l.dx*l.ny-l.dy*l.nx<0)[start,end]=[end,start];
        pair(0,'ARC');pair(8,'DOOR');pair(10,mm(l.x));pair(20,mm(l.y));pair(30,0);pair(40,mm(l.radius));pair(50,start);pair(51,end);
      }
      const swing=d.swing==='outward'?'OUTSWING':'INSWING';
      textAt(d.x+d.w/2,d.y+d.d/2,(d.roomId?'ROOM ENTRY ':layout.serviceOnly?'SERVICE ENTRY ':'LOUNGE ENTRY ')+mm(d.clearWidth)+' mm CLEAR / SINGLE '+swing,.10);
    }
    const chairs=new Map(layout.boxes.filter(b=>b.kind==='chair').map(b=>[b.group,b]));
    for (const b of layout.boxes) {
      const layer=({obstacle:'FIXED',desk:'DESK',chair:'CHAIR',partition:'WALL',equipment:'EQUIP',table:'EQUIP',sofa:'EQUIP',shelf:'EQUIP'})[b.kind];
      if (!layer) continue;
      rect(layer,b);
      if(b.wasteBin?.opening){
        const {bay,opening}=b.wasteBin;
        rect('BIN',bay);rect('BIN',opening);
        textAt(opening.x,opening.y+opening.d*.4,'WASTE',Math.min(.06,opening.w/4,opening.d/2));
      }
      if(b.wheelDiameter>0 && (b.kind==='chair' || b.role==='seat' && !b.diningChairType)){
        pair(0,'CIRCLE');pair(8,'CHAIR');pair(10,mm(b.x+b.w/2));pair(20,mm(b.y+b.d/2));pair(30,0);pair(40,mm(b.wheelDiameter/2));
      }
      if (b.kind==='desk') {
        const mark=marks.get(b.group), outline=PlannerStudyAssets.outline(mark.style,b,chairs.get(b.group));
        for (let i=1;i<outline.length;i++) line('DESK',...outline[i-1],...outline[i]);
        if (mark.style==='V') {
          for (const [left,right] of PlannerStudyAssets.curtainSegments(outline)) line('DESK',...left,...right);
        }
        textAt(b.x+b.w/2-.10,b.y+b.d/2-.04,mark.label);
      }
      if (b.kind==='equipment') textAt(b.x+.01,b.y+b.d*.25,b.group.replace('equipment-','E'),Math.min(.09,b.d*.25));
    }
    const xs=layout.footprint.map(v=>v.x),ys=layout.footprint.map(v=>v.y);
    const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    line('NOTE',x0,y0-.4,x1,y0-.4);line('NOTE',x0-.35,y0,x0-.35,y1);
    for (const x of [x0,x1]) line('NOTE',x,y0-.49,x,y0-.31);
    for (const y of [y0,y1]) line('NOTE',x0-.44,y,x0-.26,y);
    textAt((x0+x1)/2,y0-.64,mm(x1-x0)+' mm');
    textAt(x0-.33,(y0+y1)/2,mm(y1-y0)+' mm');
    textAt(x0,y0-1.08,'GetX / layout study / mm / +Y up',.15);
    pair(0,'ENDSEC'); pair(0,'EOF');
    return file.join('\r\n')+'\r\n';
  }
  function inventory(layout,marks) {
    const rows=[['编号','品项','位置说明','数量','西南角 X (mm)','西南角 Y (mm)','底高 (mm)','东西向占宽 (mm)','南北向占深 (mm)','高度 (mm)','关联支撑柜','轮脚直径 (mm)','侧板进深 (mm)','拱门外宽 (mm)','拱门外深 (mm)','拱门外高 (mm)','餐椅款式','餐椅规格（宽 × 深 × 高，mm）','落座朝向 / 设备操作面']];
    const asMm=n=>Number((n*1000).toFixed(2));
    const placement={floor:'落地',counter:'落地设备柜',countertop:'柜面',undercounter:'柜下'};
    const backs=new Map(layout.boxes.filter(b=>b.kind==='chairBack').map(b=>[b.group,b]));
    const roomNames=new Map(layout.zones.filter(z=>z.roomId).map(z=>[z.roomId,z.label]));
    for (const b of layout.boxes) {
      let id=b.group,name=b.name,location='',z=b.z,h=b.h,orientation='';
      if (b.kind==='desk' || b.kind==='chair') {
        const mark=marks.get(b.group); id=mark.label;
        location=roomNames.get(b.roomId) || (mark.style==='R'?'独立房间':'开放自习区');
        name=b.kind==='desk'?'自习桌':'自习椅';
        orientation=mark.facing || 'north';
        z=0; h=b.kind==='desk'?b.z+b.h:backs.get(b.group).z+backs.get(b.group).h;
      } else if (b.kind==='equipment') {
        id=id.replace('equipment-','E');location=placement[b.placement];orientation=b.facing||b.front;
      } else if (['table','sofa','shelf'].includes(b.kind)) {
        name=({table:'茶几',sofa:'休息座',shelf:'书架'})[b.kind];location='休息区';
        if (b.kind==='sofa') h=Math.max(h,...layout.boxes.filter(p=>p.group===b.group && p.kind==='sofaBack').map(p=>p.z+p.h));
      } else continue;
      const direction=({north:'北',east:'东',south:'南',west:'西'})[orientation] || '';
      const measured=[b.diningChairType?null:b.wheelDiameter,b.panelDepth,b.boothWidth,b.boothDepth,b.boothHeight].map(v=>v>0?asMm(v):'');
      const dining=({small:'小休息区升降高脚椅',large:'大休息区围背餐椅'})[b.diningChairType] || '';
      const cross=b.front==='east'||b.front==='west';
      const size=dining?[cross?b.d:b.w,cross?b.w:b.d,h].map(asMm).join(' × '):'';
      rows.push([id,name,location,1,...[b.x,b.y,z,b.w,b.d,h].map(asMm),b.supportGroup?.replace('equipment-','E') || '',...measured,dining,size,direction]);
      if(b.wasteBin?.bay){
        const {bay,openingWidth,openingDepth}=b.wasteBin;
        rows.push([id+'-W','内嵌垃圾桶预留柜格','柜内，台面投口 '+asMm(openingWidth)+' × '+asMm(openingDepth)+' mm',
          1,...[bay.x,bay.y,b.z,bay.w,bay.d,b.h].map(asMm),id,'','','','','','','',direction]);
      }
    }
    function cell(value) {
      const text=String(value);
      const safe=typeof value==='string' && /^[\s]*[=+@\-]/.test(text)?"'"+text:text;
      return '"'+safe.replace(/"/g,'""')+'"';
    }
    return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
  }
  root.PlannerDrawingExport={dxf,inventory};
})(window);
