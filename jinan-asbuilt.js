// Jinan booking-map reconstruction. Seat identities and row membership come
// from the booking map; the diagram is not a dimensioned furniture drawing.
(function(root){
  'use strict';
  const node=typeof module!=='undefined' && module.exports;
  const engine=node?require('./engine.js'):root.PlannerEngine;
  const measurements=node?require('./store-measurements.js'):root.PlannerMeasurements;
  const motion=node?require('./chair-motion.js'):root.PlannerChairMotion;
  const doorModel=node?require('./lounge-enclosure.js'):root.PlannerLoungeEnclosure;
  const roomFit=node?require('./private-room-fit.js'):root.PlannerPrivateRoomFit;
  const program=Object.freeze({seatTarget:76,openSeatTargets:Object.freeze({A:18,B:22,V:30}),
    roomCounts:Object.freeze({single:4,double:1,triple:0})});
  const rect=(x,y,w,d)=>({x,y,w,d});
  const area=outline=>Math.abs(outline.reduce((s,a,i)=>{
    const b=outline[(i+1)%outline.length];return s+a.x*b.y-a.y*b.x;
  },0))/2;
  const round=n=>Math.round(n*1e6)/1e6;

  function station(plan,p,x,y,facing,type,seatLabel,bookingId,roomId,tuckedTravel){
    const group='seat-'+seatLabel,first=plan.boxes.length;
    engine.writeStation(plan,p,x,y,facing,type,group);
    for(const b of plan.boxes.slice(first)){
      Object.assign(b,{seatLabel,bookingId});
      if(roomId)Object.assign(b,{roomId,privateEntry:true});
      if(roomId && b.kind==='desk')b.heightAdjustable=true;
      if(roomId && b.kind==='chair')b.tuckedTravel=tuckedTravel;
    }
    plan.seats++;
    if(roomId)plan.roomSeats++;else plan.openSeats++;
    return group;
  }

  // "back" is the desktop edge farthest from the sitter. Shared backs make
  // each pair of central rows an island. Each row is numbered west to east
  // (or south to north along the east glazing), exactly as on the booking map.
  function row(plan,p,type,start,count,facing,left,back,pitch,wallEdge){
    const settings={...p,...p.seatSpecs[type]};
    const east=facing==='east',north=facing==='north',cells=[];
    for(let i=0;i<count;i++){
      const across=left+(i+.5)*pitch;
      const id=type+(type==='V'?String(start+i):String(start+i).padStart(2,'0'));
      cells.push(station(plan,settings,east?back-settings.deskD:across,east?across:back+(north?-1:1)*settings.deskD,
        facing,type,id,id));
    }
    const depth=Math.max(settings.deskD+settings.occupiedDepth,settings.boothDepth||0);
    const bounds=east?rect(back-depth,left,depth,count*pitch):rect(left,north?back-depth:back,count*pitch,depth);
    const block={...bounds,type,facing,rows:1,columns:count,seatGroups:cells};
    if(wallEdge!=null)block.wallEdge=wallEdge;
    plan.seatBlocks.push(block);plan.openRows.push(block);
  }
  function partition(plan,group,r,height,role){
    plan.boxes.push({...r,z:0,h:height,kind:'partition',group,
      ...(role==='lounge'?{partitionFor:'lounge',name:'休息区隔墙'}:{name:group+' 隔墙'})});
  }
  // Fit each room in door-local coordinates, then rotate the whole assembly
  // so that the two banks of doors address the interior branch of the wing.
  function privateRoom(plan,p,number,x,y,side,mirror=false){
    const id='SVIP'+number,n=number===4?2:1;
    const spec=p.roomSpecs[n===2?'double':'single'],s={...p,...spec},t=.08;
    const span=spec.width+2*t,depth=spec.depth+2*t,doorW=spec.doorClear+doorModel.doorAllowance;
    const fit=roomFit.fit(n,spec.width,spec.depth,s,t,doorW);
    if(!fit)throw Error(id+' 的桌椅无法放入登记尺寸。');
    const east=side==='east';
    const point=(u,v)=>{
      const along=mirror?span-u:u;
      return side==='south'?[x+along,y+v]:east?[x+depth-v,y+along]:[x+v,y+span-along];
    };
    function worldRect(u,v,w,d){
      const [a,b]=point(u,v),[c,e]=point(u+w,v+d);
      return rect(Math.min(a,c),Math.min(b,e),Math.abs(a-c),Math.abs(b-e));
    }
    const face=side==='south'?{west:'west',east:'east',north:'north'}:east?{west:'south',east:'north',north:'west'}:{west:'north',east:'south',north:'east'};
    if(mirror)[face.west,face.east]=[face.east,face.west];
    const doorX=t+fit.doorX;
    plan.roomDoors.push({...worldRect(doorX,0,doorW,t),side,roomId:id,type:'single-swing',swing:'outward',hinge:mirror?(fit.hinge==='left'?'right':'left'):fit.hinge,
      closedByDefault:true,clearWidth:spec.doorClear,height:2.12,wallHeight:spec.height});
    for(const box of [[0,0,doorX,t],[doorX+doorW,0,span-doorX-doorW,t],[0,t,t,depth-2*t],
      [span-t,t,t,depth-2*t],[0,depth-t,span,t]])partition(plan,id,worldRect(...box),spec.height);
    const seatGroups=fit.seats.map((seat,i)=>{
      const [sx,sy]=point(t+seat.a,t+seat.b);
      return station(plan,s,sx,sy,face[seat.facing],'R',n===1?id:id+'·'+(i+1),id,id,seat.tuck);
    });
    const frame=worldRect(0,0,span,depth);
    plan.zones.push({...frame,kind:'room',label:id,roomId:id,capacity:n,requestedCapacity:n,height:spec.height,
      insideWidth:spec.width,insideDepth:spec.depth,seatGroups,privateEntry:true});
    plan.seatBlocks.push({...frame,type:'R',rows:1,columns:n,roomId:id,seatGroups});
    plan.rooms++;plan.roomCounts[n===2?'double':'single']++;
  }

  function frontLounge(plan,p,doorSide='north'){
    const s=p.loungeSpec,t=doorSide==='west'?.06:.08;
    // The 3.10 m frontage is visible on the shell. The 2.30 m net lounge
    // extends slightly into the hall, as the 1.813 m projection alone is shallow.
    const westDoor=doorSide==='west';
    // With a west opening, set the bay back enough for the entire leaf and
    // its jambs to open onto the lobby, beyond the exterior return at y=0.
    const start=westDoor?Math.max(-1.813,s.doorClear+doorModel.doorAllowance+.015-s.depth): -1.813;
    const frame={...rect(4.05,start,3.10,s.depth+t),inside:rect(4.10,start,s.width,s.depth)};
    const checked=engine.validateEquipment(p.equipment);
    if(!checked.ok)throw Error(checked.errors.join(' '));
    engine.furnishFixedLounge(plan,checked.items,frame,s.height,s.clearance);
    plan.equipmentSummary=checked.items.map(({name,placement,qty})=>({name,placement,qty}));
    plan.equipmentCount=checked.items.reduce((n,item)=>n+item.qty,0);
    const dining=plan.boxes.filter(b=>b.role==='seat'||b.role==='table');
    const eastEdge=frame.inside.x+frame.inside.w;
    const shift=eastEdge-Math.max(...dining.map(b=>b.x+b.w));
    for(const b of dining)b.x+=shift;
    for(const r of plan.equipmentClearances)if(dining.some(b=>b.group===r.group))r.x+=shift;
    const chairs=dining.filter(b=>b.role==='seat').length;
    plan.loungeSeating={requested:3,placed:chairs,shortfall:3-chairs};
    const north=frame.inside.y+frame.inside.d;
    const span=s.doorClear+doorModel.doorAllowance;
    const opening=westDoor?rect(frame.x,.007,.05,span):rect(frame.x+.1,north,span,t);
    const door={...opening,side:doorSide,type:'single-swing',
      swing:'outward',hinge:'right',height:2.12,wallHeight:s.height,clearWidth:s.doorClear,closedByDefault:true};
    plan.loungeDoors.push(door);
    if(westDoor){
      partition(plan,'lounge-partition',rect(frame.x,north,frame.w,t),s.height,'lounge');
      partition(plan,'lounge-partition',rect(frame.x,0,.05,door.y),s.height,'lounge');
      partition(plan,'lounge-partition',rect(frame.x,door.y+door.d,.05,north-door.y-door.d),s.height,'lounge');
      partition(plan,'lounge-partition',rect(frame.x,start-t,frame.w,t),s.height,'lounge');
    }else{
      partition(plan,'lounge-partition',rect(frame.x,north,door.x-frame.x,t),s.height,'lounge');
      partition(plan,'lounge-partition',rect(door.x+door.w,north,frame.x+frame.w-door.x-door.w,t),s.height,'lounge');
      partition(plan,'lounge-partition',rect(frame.x,0,.05,north),s.height,'lounge');
    }
    partition(plan,'lounge-partition',rect(frame.x+frame.w-.05,0,.05,north),s.height,'lounge');
    plan.loungeNetArea=round(s.width*s.depth);
    plan.loungeEnclosure={wallThickness:t,wallHeight:s.height,inside:frame.inside,openingWidth:door.clearWidth};
  }

  function build(survey=root.PlannerSurveyDrafts.build('jinan',{asBuilt:true})){
    if(survey.caseKey!=='jinan' || !survey.outline.some(v=>Math.abs(v.y-17.538)<1e-5))
      throw Error('济南实店复原需要配套的阶梯窗户型。');
    const footprint=survey.outline.map(v=>({...v})),ys=footprint.map(v=>v.y);
    const base=root.PlannerExamples.build('small');
    const p={...base,...structuredClone(measurements.profile),...structuredClone(program),roomCount:5,vipSeats:30,
      layoutMode:'capacity',stationStyle:'mixed',entrySide:'south',loungeSide:'auto',loungeOffset:0,
      loungeTarget:0,measuredFurniture:true,encloseLounge:true,survey,
      width:12.15,depth:round(Math.max(...ys)-Math.min(...ys)),windows:survey.windows};
    const counter=p.equipment.find(b=>b.category==='serviceCounter');
    Object.assign(counter,{w:2.1,d:.5,h:.8});
    const e=survey.entrance,a=footprint[e.edge];
    const entrance={edge:e.edge,x:a.x+e.offset,y:a.y,x2:a.x+e.offset+e.width,y2:a.y,w:e.width,offset:e.offset,side:'south'};
    const plan={ok:true,referenceCase:'jinan',surveyed:true,errors:[],warnings:[],footprint,entrance,entrySide:'south',
      area:round(area(footprint)),boxes:[],zones:[],roomDoors:[],loungeDoors:[],roomClearances:[],equipmentClearances:[],
      roomCounts:{single:0,double:0,triple:0},seats:0,roomSeats:0,openSeats:0,rooms:0,seatBlocks:[],openRows:[],
      obstacles:survey.obstacles.map(b=>({...b,h:b.h||p.height})),windows:survey.windows.map(b=>({...b})),
      loungeSide:'right',loungeOffset:0,unplannedAreas:[]};
    plan.obstacleArea=round(plan.obstacles.reduce((n,b)=>n+b.w*b.d,0));plan.usableArea=round(plan.area-plan.obstacleArea);
    plan.obstacles.forEach((b,i)=>plan.boxes.push({...b,z:0,kind:'obstacle',group:'obstacle-'+(i+1)}));
    frontLounge(plan,p);

    // The left-hand private wing has three rooms down one side and two
    // across the branch. The operating store confirmed that SVIP4 seats two.
    privateRoom(plan,p,1,2.53,5.89,'west');
    privateRoom(plan,p,2,.04,5.89,'east');
    privateRoom(plan,p,3,.04,4.23,'east');
    privateRoom(plan,p,4,.04,2.07,'east');
    privateRoom(plan,p,5,2.53,2.07,'west');

    row(plan,p,'A',1,14,'east',.47,12.15,.95,5);
    row(plan,p,'A',15,4,'north',4.27,17.538,.89,8);
    row(plan,p,'V',1,6,'south',4.86,.59,.925);
    row(plan,p,'B',1,5,'north',5.18,4.06,.864);
    row(plan,p,'B',6,5,'south',5.18,4.06,.864);
    row(plan,p,'B',11,6,'north',5.18,7.12,.864);
    row(plan,p,'B',17,6,'south',5.18,7.12,.864);
    row(plan,p,'V',7,5,'north',5.30,10.18,.925);
    row(plan,p,'V',12,5,'south',5.30,10.18,.925);
    row(plan,p,'V',17,5,'north',5.30,13.25,.925);
    row(plan,p,'V',22,5,'south',5.30,13.25,.925);
    row(plan,p,'V',27,4,'north',8.11,16.20,.925);
    const banks=type=>plan.seatBlocks.filter(b=>b.type===type);
    const vip=banks('V');
    const parts={A:banks('A').map(b=>[b]),B:[banks('B')],V:[vip.slice(0,1),vip.slice(1)],R:[banks('R')]};
    plan.districts=Object.entries(parts).map(([type,linked])=>({
      type,seatGroups:linked.flat().flatMap(b=>b.seatGroups),rects:linked.flat(),parts:linked,components:linked.length
    }));
    plan.seatTarget=p.seatTarget;plan.seatShortfall=Math.max(0,p.seatTarget-plan.seats);
    plan.meetsSeatTarget=plan.seats>=p.seatTarget;
    plan.bookingUnits=new Set(plan.boxes.filter(b=>b.kind==='desk').map(b=>b.bookingId)).size;
    const audit=motion.audit(plan,p);
    const labels=new Map(plan.boxes.filter(b=>b.kind==='desk').map(b=>[b.group,b.seatLabel]));
    const affected=new Set(audit.conflicts.flatMap(c=>[labels.get(c.group),labels.get(c.target)].filter(Boolean)));
    plan.referenceAudit={clear:audit.clear,checkedSeats:audit.checkedSeats,conflictCount:audit.conflicts.length,
      conflictKinds:[...new Set(audit.conflicts.map(c=>c.kind))],affectedSeatLabels:[...affected],crossZone:audit.crossZone};
    // One identifiable pair lets staff compare the scaled reconstruction
    // with a tape measurement at the two desks in the operating store.
    const pair=['B06','B11'];
    const [firstChair,secondChair]=pair.map(label=>audit.envelopes.find(e=>labels.get(e.group)===label));
    const aisle=motion.sharedRearStrip(firstChair,firstChair.facing,secondChair,secondChair.facing,p.rowPassage);
    if(aisle)plan.referenceAudit.samplePassage={seats:pair,pulledGap:aisle.gap,target:p.rowPassage};
    plan.warnings.push('座号、排次和包间人数按实店核对。桌排间距、门位和休息区设备位置按图估算。');
    if(!audit.clear)plan.warnings.push('按当前复原坐标校核，部分排间净宽或活动范围未满足所填要求。');
    return {params:p,layout:plan};
  }
  const api={build,program,privateRoom,frontLounge};
  if(node)module.exports=api;else root.PlannerJinanAsBuilt=api;
})(globalThis);
