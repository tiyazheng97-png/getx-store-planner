/* Meter-based interactive showroom. Layout coordinates (x, y, z) become (x, z, -y). */
(function (root) {
  'use strict';

  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const defaultAzimuth = -.58;
  const defaultElevation = .68;

  // An area of four alternating 500 mm carpet tiles. Yarn direction, grain and
  // individual fibres stay anchored to the floor when the camera approaches it.
  function carpetTexture(T, doc, anisotropy) {
    const canvas = doc.createElement('canvas');
    const size = 384, tile = size / 2;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    let seed = 48699;
    function random() { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed / 4294967296; }
    const yarn = Array.from({length:size},()=>random()*10-5);
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const rotated = ((x>=tile) !== (y>=tile));
      const along = rotated ? x : y, cross = rotated ? y : x;
      const seam = x%tile===0 || y%tile===0;
      const v = 112 + (rotated ? 1.6 : -1.6) + yarn[cross] + 2.6*Math.sin(along*.42+cross) + (random()-.5)*28 - (seam ? 9 : 0);
      const i=4*(x+y*size);
      img.data[i]=v; img.data[i+1]=v+1; img.data[i+2]=v+3; img.data[i+3]=255;
    }
    ctx.putImageData(img,0,0);
    const map = new T.CanvasTexture(canvas);
    map.name='灰色混纺方块地毯 · 1 m';
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.anisotropy=Math.min(anisotropy,8);
    if ('colorSpace' in map) map.colorSpace=T.SRGBColorSpace;
    else if (T.sRGBEncoding!==undefined) map.encoding=T.sRGBEncoding;
    return map;
  }

  function createBuilding(T,layout,params,doc,anisotropy) {
    const building=new T.Group(); building.name='建筑与地面';
    const shell=new T.Group(); shell.name='外围护墙';
    const rooms=new T.Group(); rooms.name='单间隔墙';
    const walls=[];
    const standard=(color,roughness=1)=>new T.MeshStandardMaterial({color,roughness,metalness:0});
    const wallMat=standard(0xe8e8e6), indoorMat=standard(0xe0e1df), trim=standard(0x67696a), base=standard(0x898d90);
    const cube=new T.BoxGeometry(1,1,1);
    function box(parent,name,x,y,z,w,h,d,material) {
      const mesh=new T.Mesh(cube,material);
      mesh.name=name; mesh.position.set(x,y,z); mesh.scale.set(w,h,d);
      mesh.castShadow=true; mesh.receiveShadow=true; parent.add(mesh);
      return mesh;
    }
    const outline=new T.Shape();
    layout.footprint.forEach(({x,y},i)=>i ? outline.lineTo(x,y) : outline.moveTo(x,y));
    outline.closePath();
    const slabGeometry=new T.ExtrudeGeometry(outline,{depth:.105,bevelEnabled:false,steps:1});
    slabGeometry.rotateX(-Math.PI/2);
    const slab=new T.Mesh(slabGeometry,base);
    slab.name='楼板'; slab.position.y=-.107; slab.castShadow=true; slab.receiveShadow=true;
    building.add(slab);
    const carpet=carpetTexture(T,doc,anisotropy);
    const floorGeometry=new T.ShapeGeometry(outline);
    const pos=floorGeometry.getAttribute('position'), uv=floorGeometry.getAttribute('uv');
    for (let i=0;i<pos.count;i++) uv.setXY(i,pos.getX(i),pos.getY(i));
    floorGeometry.rotateX(-Math.PI/2);
    const floor=new T.Mesh(floorGeometry,new T.MeshStandardMaterial({map:carpet,bumpMap:carpet,bumpScale:.007,roughness:.97,metalness:0}));
    floor.name='方块地毯'; floor.receiveShadow=true; building.add(floor,shell,rooms);

    // Bake diffuse contact shading on the floor under the actual furniture footprints.
    const originX=Math.min(...layout.footprint.map(v=>v.x)),originY=Math.min(...layout.footprint.map(v=>v.y));
    const shadeCanvas=doc.createElement('canvas'), resolution=768/Math.max(params.width,params.depth);
    shadeCanvas.width=Math.ceil(params.width*resolution); shadeCanvas.height=Math.ceil(params.depth*resolution);
    const shade=shadeCanvas.getContext('2d');
    for (const b of layout.boxes) {
      if (!['chair','desk','sofa','equipment'].includes(b.kind) || b.z>0 && b.kind==='equipment') continue;
      shade.save();
      shade.translate((b.x+b.w/2-originX)*resolution,(originY+params.depth-b.y-b.d/2)*resolution);
      shade.scale((b.w*.59+.12)*resolution,(b.d*.61+.12)*resolution);
      const radial=shade.createRadialGradient(0,0,0,0,0,1);
      radial.addColorStop(0,'rgba(21,26,30,.34)');radial.addColorStop(.49,'rgba(21,26,30,.19)');radial.addColorStop(1,'rgba(21,26,30,0)');
      shade.fillStyle=radial;shade.fillRect(-1,-1,2,2);shade.restore();
    }
    const shadeMap=new T.CanvasTexture(shadeCanvas); shadeMap.colorSpace=T.SRGBColorSpace;
    const contactGeometry=floorGeometry.clone(), contactUV=contactGeometry.getAttribute('uv');
    for (let i=0;i<contactUV.count;i++) contactUV.setXY(i,(uv.getX(i)-originX)/params.width,(uv.getY(i)-originY)/params.depth);
    const shading=new T.Mesh(contactGeometry,new T.MeshBasicMaterial({map:shadeMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    shading.position.y=.0008;shading.name='家具落地阴影';shading.renderOrder=1;building.add(shading);

    function wall(parent,name,x,y,w,d,h,nx,ny,indoor) {
      if (w<=0 || d<=0) return;
      const group=new T.Group(); group.name=name; group.position.set(x+w/2,0,-y-d/2);
      box(group,'墙体',0,h/2,0,w,h,d,indoor ? indoorMat : wallMat);
      // Skirting is fitted to the internal face of each measured wall.
      const board=.012, bh=Math.min(.085,h);
      const horizontal=ny!==0;
      box(group,'踢脚线',horizontal ? 0 : -nx*(w/2+board/2),bh/2,horizontal ? ny*(d/2+board/2) : 0,
        horizontal?w:board,bh,horizontal?board:d,trim);
      parent.add(group);
      group.userData.sectionWall=true;
      walls.push({group,height:h,nx,nz:-ny,indoor,bounds:{x,y,w,d,z:0,h}});
      return group;
    }
    const fp=layout.footprint;
    const orientation=Math.sign(fp.reduce((sum,a,i)=>{const b=fp[(i+1)%fp.length];return sum+a.x*b.y-b.x*a.y;},0));
    const normal=fp.map((a,i)=>{const b=fp[(i+1)%fp.length];return [orientation*Math.sign(b.y-a.y),-orientation*Math.sign(b.x-a.x)];});
    const frame=standard(0x292e32,.52);
    const glass=new T.MeshStandardMaterial({color:0xb4d1d9,transparent:true,opacity:.19,roughness:.18,metalness:.05,depthWrite:false});
    fp.forEach((a,i)=>{
      const [nx,ny]=normal[i], group=new T.Group(), sectioned=new T.Group();
      group.name='外围护墙 '+(i+1); group.userData.fullWall=true;
      sectioned.name='墙体剖切'; sectioned.userData.cutOnly=true;
      shell.add(group,sectioned);
      for (const part of root.PlannerModel.wallSections(layout,i,params.height)) {
        const {kind,x,y,z,w,d,h}=part;
        const cx=x+w/2, cz=-y-d/2;
        const mesh=box(group,({shell:'白墙',frame:'黑色窗框',glass:'窗玻璃'})[kind],cx,z+h/2,cz,w,h,d,
          kind==='shell'?wallMat:kind==='glass'?glass:frame);
        // Keep the glazing legible along the cut edge of the booking-map view.
        if((layout.referenceCase || params.survey?.caseKey==='jinan-new') && kind==='frame')sectioned.add(mesh.clone());
        if (kind==='glass') {
          mesh.castShadow=false;
          const span=nx===0?w:d, count=Math.ceil(span/1.4);
          for(let j=1;j<count;j++) {
            const delta=span*(j/count-.5);
            const mullion=box(group,'窗竖梃',cx+(nx===0?delta:0),z+h/2,cz+(ny===0?delta:0),
              nx===0?.025:.036,h,ny===0?.025:.036,frame);
            if(layout.referenceCase || params.survey?.caseKey==='jinan-new')sectioned.add(mullion.clone());
          }
        }
        if (kind==='shell' && z<.001) {
          const bh=Math.min(h,.078), skim=.01;
          box(group,'踢脚线',cx-nx*(w+skim)/2,bh/2,cz+ny*(d+skim)/2,ny?w:skim,bh,nx?d:skim,trim);
        }
        if(z<.145) {
          const cutH=Math.min(h,.145-z);
          box(sectioned,'墙脚',cx,z+cutH/2,cz,w,cutH,d,kind==='shell'?wallMat:frame);
        }
      }
      const end=fp[(i+1)%fp.length];
      walls.push({group,sectioned,height:params.height,nx,nz:-ny,bounds:{x:Math.min(a.x,end.x)-.045,y:Math.min(a.y,end.y)-.045,
        w:Math.abs(a.x-end.x)+.09,d:Math.abs(a.y-end.y)+.09,z:0,h:params.height}});
    });
    const fixedMat=standard(0x787d81);
    for(const b of layout.boxes.filter(b=>b.kind==='obstacle')){
      if (b.fixtureKind==='partition'){
        const vertical=b.w<b.d;
        wall(rooms,b.label,b.x,b.y,b.w,b.d,b.h,vertical?1:0,vertical?0:1,true);
      }else{
        box(building,b.label || '固定墙柱',b.x+b.w/2,b.z+b.h/2,-b.y-b.d/2,b.w,b.h,b.d,fixedMat);
      }
    }
    if(!layout.obstacles?.length)fixedMat.dispose();
    const roomZones=layout.zones.filter(z=>z.kind==='room');
    const loungeZone=layout.zones.find(z=>z.kind==='lounge');
    for (const b of layout.boxes) if (b.kind==='partition') {
      const x=b.x+b.w/2, y=b.y+b.d/2;
      const room=b.partitionFor==='lounge'?loungeZone:roomZones.find(r=>x>=r.x-1e-6 && x<=r.x+r.w+1e-6 && y>=r.y-1e-6 && y<=r.y+r.d+1e-6);
      const nx=b.w<b.d ? Math.sign(x-(room ? room.x+room.w/2 : b.x)) || 1 : 0;
      const ny=nx===0 ? Math.sign(y-(room ? room.y+room.d/2 : b.y)) || 1 : 0;
      // Private room walls are partition segments with a real doorway in their geometry.
      const panel=wall(rooms,b.name || room?.label || '单间隔墙',b.x,b.y,b.w,b.d,b.h,nx,ny,true);
      if((b.partitionFor==='lounge'||b.separatesLounge) && panel){
        walls.at(-1).enclosure=true;
      }
    }
    const doorGroups=[];
    const hingedDoors=[...(layout.loungeDoors||[]),...(layout.roomDoors||[])].filter(d=>d.type==='single-swing');
    if(hingedDoors.length){
      const doorTrim=standard(0xeae7e0,.56),doorPanel=standard(0xdedbd5,.68),hardware=standard(0x929a9b,.30);
      for(const [index,d] of hingedDoors.entries()){
        const group=new T.Group();group.name=(d.roomId?'包间':'休息区')+root.PlannerModel.doorName(d);group.userData.sectionWall=true;rooms.add(group);
        const hinges=root.PlannerLoungeEnclosure.doorLeaves(d).map(leaf=>{
          const pivot=new T.Group();pivot.position.set(leaf.x,0,-leaf.y);
          pivot.name=d.swing==='outward'?'外开门扇':'内开门扇';pivot.userData.loungeHinge=leaf.dx*leaf.ny-leaf.dy*leaf.nx;group.add(pivot);
          return pivot;
        });
        for(const part of root.PlannerModel.loungeDoorParts(d)){
          const pivot=hinges[part.leaf],parent=pivot||group;
          const mesh=box(parent,part.name,part.x+part.w/2-(pivot?.position.x||0),part.z+part.h/2,
            -part.y-part.d/2-(pivot?.position.z||0),part.w,part.h,part.d,
            part.kind==='partition'?indoorMat:part.kind==='glass'?glass:part.kind==='hardware'?hardware:part.kind==='doorPanel'?doorPanel:doorTrim);
          if(part.kind==='glass')mesh.castShadow=false;
          if(pivot)mesh.userData.doorIndex=index;
        }
        doorGroups.push(hinges);
        walls.push({group,indoor:true,enclosure:!d.roomId,height:d.wallHeight,nx:0,nz:0,bounds:{...d,z:0,h:d.wallHeight}});
      }
    }
    const ceiling=root.PlannerInteriorFinish?.ceiling(T,layout,params.height,floorGeometry,params.loungeSpec);
    if(ceiling)building.add(ceiling);
    return {building,walls,rooms,shading,ceiling,doorGroups};
  }

  function resources(group) {
    const result=new Set();
    group?.traverse(obj=>{
      if (obj.geometry) result.add(obj.geometry);
      if (obj.isInstancedMesh) result.add(obj);
      if (!obj.material) return;
      for (const mat of [].concat(obj.material)) {
        result.add(mat);
        for (const v of Object.values(mat)) if (v?.isTexture) result.add(v);
      }
    });
    return result;
  }

  function mount(host) {
    const T=root.THREE;
    if (!T?.WebGLRenderer) throw new Error('三维引擎尚未加载。');
    const doc=host.ownerDocument;
    const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
    const canvas=renderer.domElement;
    canvas.style.cssText='width:100%;height:100%;display:block;touch-action:none;cursor:grab';
    canvas.tabIndex=0;
    canvas.setAttribute('aria-label','自习室三维布局，拖动环绕观察，滚轮缩放');
    renderer.setClearColor(0x090f1b);
    if ('outputColorSpace' in renderer) renderer.outputColorSpace=T.SRGBColorSpace;
    else if (T.sRGBEncoding!==undefined) renderer.outputEncoding=T.sRGBEncoding;
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=.98;
    renderer.shadowMap.enabled=true; renderer.shadowMap.type=T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate=false;
    renderer.localClippingEnabled=true;
    const scene=new T.Scene(); scene.background=new T.Color(0x090f1b);
    const environment=root.PlannerSceneReview?.daylight(T,renderer);
    if(environment)scene.environment=environment.texture;
    const camera=new T.PerspectiveCamera(37,1,.025,250);
    const hemi=new T.HemisphereLight(0xeaf1ff,0xb1a496,.95);
    const sun=new T.DirectionalLight(0xffeed8,2.20);
    sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); sun.shadow.bias=-.00018; sun.shadow.normalBias=.014;
    const fill=new T.DirectionalLight(0xcbdeff,.68);
    fill.position.set(-.65,1,.7);
    scene.add(hemi,sun,sun.target,fill);
    const ground=new T.Mesh(new T.PlaneGeometry(240,240),new T.MeshStandardMaterial({color:0x090f1b,envMapIntensity:0,roughness:1}));
    ground.rotation.x=-Math.PI/2; ground.position.y=-.111; ground.receiveShadow=true; scene.add(ground);
    const grid=new T.GridHelper(120,120,0x4172af,0x2b4972);
    grid.material.transparent=true;grid.material.opacity=.26;grid.material.depthWrite=false;
    scene.add(grid);
    const exteriorHaze=new T.Fog(0xd9e4f1,24,88);
    function indoorBackdrop(inside) {
      scene.background.setHex(inside ? 0xd9e4f1 : 0x090f1b);
      ground.material.color.setHex(inside ? 0xc4c9cc : 0x090f1b);
      grid.visible=!inside;
      scene.fog=inside ? exteriorHaze : null;
    }
    // Labels are screen-space annotations, independent of the exportable furniture geometry.
    const labels=doc.createElement('canvas'); labels.setAttribute('aria-hidden','true');
    labels.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    const oldPosition=host.style.position;
    if (getComputedStyle(host).position==='static') host.style.position='relative';
    host.append(canvas,labels);
    const ctx=labels.getContext('2d');
    let ceiling=null,model=null, wallList=[], seats=[], annotations=[], currentLayout=null, currentParams=null, currentStyle=null;
    let focusTypes=[],w=0,h=0,dpr=1,raf=0,dead=false,lost=false,showLabels=false,fitMode=true,sceneSize=10;
    const reducedMotion=()=>doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let pendingOrbit=null;
    let hotspots=[];
    let yaw=defaultAzimuth,elev=defaultElevation,dist=12;
    const target=new T.Vector3(), point=new T.Vector3(), lookingAt=new T.Vector3();
    let review=null,reviewCenter=null,reviewNames=[],shots=null,transition=null,orbitFov=37,detailShot=false;
    let studyGroup=null,focusedShot=null,curtainAnimation=null;
    let doorGroups=[],doorMotion=null,doorAmounts=[];
    const curtainAmounts=new Map();
    function publishFocus(shot){
      focusedShot=shot;
      host.dispatchEvent(new CustomEvent('planner-space-focus',{bubbles:true,detail:{scene:api,key:shot?.key,group:shot?.group,
        openness:curtainAmounts.get(shot?.group) ?? 1}}));
    }
    const smooth=t=>t*t*(3-2*t);
    const worldBounds=new T.Box3();
    let tourProgress=null,tourMode='tour',walk=null,assembly=null,hasPartitions=false;
    const overheadOnly={nx:0,ny:1,x:0,y:0,length:0,outside:0};
    const floorNavigation=root.PlannerFloorWalk;
    const floorRay=new T.Raycaster(),floorPlane=new T.Plane(new T.Vector3(0,1,0),0);
    const groundMarker=new T.Mesh(new T.RingGeometry(.13,.21,40),new T.MeshBasicMaterial({color:0x86b7ff,side:T.DoubleSide,depthWrite:false}));
    groundMarker.rotation.x=-Math.PI/2;groundMarker.visible=false;scene.add(groundMarker);
    let walkMode='',person=null,moving=null,walkBoxes=[],walkDoors=[];
    function sayWalk(message){
      host.dataset.floorWalk=walkMode;
      host.dispatchEvent(new CustomEvent('planner-floor-walk',{bubbles:true,detail:{mode:walkMode,message}}));
    }
    function exitFloorWalk(){
      if(!walkMode)return;
      walkMode='';person=null;moving=null;groundMarker.visible=false;
      indoorBackdrop(false);
      canvas.style.cursor='grab';delete host.dataset.eyeHeight;
      sayWalk();renderer.shadowMap.needsUpdate=true;requestFrame();
    }
    function pickFloor(){
      if(!floorNavigation||!model||dead||lost)return false;
      setTour(null);pendingOrbit=null;transition=null;
      walkMode='pick';groundMarker.visible=false;hotspots=[];
      canvas.style.cursor='crosshair';canvas.focus({preventScroll:true});sayWalk();requestFrame();return true;
    }
    function liveDoorSegments(){
      return walkDoors.flatMap(({leaves},i)=>leaves.map(leaf=>{
        const a=(doorAmounts[i]||0)*Math.PI/2;
        return [leaf,{x:leaf.x+leaf.radius*(leaf.dx*Math.cos(a)+leaf.nx*Math.sin(a)),
          y:leaf.y+leaf.radius*(leaf.dy*Math.cos(a)+leaf.ny*Math.sin(a))}];
      }));
    }
    function validPoint(p){
      if(!p || doorMotion)return false;
      const doors=liveDoorSegments();
      return person?floorNavigation.canMove(person,p,currentLayout.footprint,walkBoxes,doors):
        floorNavigation.canStand(p,currentLayout.footprint,walkBoxes,doors);
    }
    function pointRay(e){
      const rect=canvas.getBoundingClientRect();
      const pointer=new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
      floorRay.setFromCamera(pointer,camera);
    }
    function groundPoint(e){
      pointRay(e);
      const at=floorRay.ray.intersectPlane(floorPlane,new T.Vector3());
      if(!at)return null;
      const p={x:at.x,y:-at.z};
      if(!validPoint(p))return null;
      return p;
    }
    function tapWalkSurface(e){
      pointRay(e);
      const visible=[];model.traverseVisible(obj=>{if(obj.isMesh)visible.push(obj);});
      const hit=floorRay.intersectObjects(visible,false)[0];
      const door=hit?.object.userData.doorIndex;
      if(door!=null){
        moving=null;
        if(setLoungeDoor(getLoungeDoor(door)<.5,door))sayWalk('门扇已操作，点地面继续前行。');
        return;
      }
      if(hit && ['方块地毯','家具落地阴影'].includes(hit.object.name) && enterPoint({x:hit.point.x,y:-hit.point.z}))return;
      sayWalk(person?'请点选可直接到达的空地，点门扇可开关门。':'此处无法站立，请点选通道或空地。');
    }
    function enterPoint(p){
      if(!validPoint(p))return false;
      if(!person){
        const direction=camera.getWorldDirection(new T.Vector3());
        person={...p,heading:Math.atan2(direction.x,-direction.z),pitch:-.12};
        indoorBackdrop(true);
        walkMode='inside';host.dataset.eyeHeight=String(floorNavigation.eyeHeight);sayWalk();
      }else{
        moving=!reducedMotion()?{from:{x:person.x,y:person.y},to:p,start:performance.now(),
          duration:clamp(Math.hypot(p.x-person.x,p.y-person.y)*240,150,720)}:null;
        if(!moving){person.x=p.x;person.y=p.y;}
        sayWalk();
      }
      groundMarker.visible=false;renderer.shadowMap.needsUpdate=true;requestFrame();return true;
    }
    function walkKey(e){
      if(e.key==='Escape' && walkMode){e.preventDefault();exitFloorWalk();doc.getElementById('floor-walk-toggle')?.focus();return;}
      if(!walkMode||e.target!==canvas)return;
      if(walkMode==='pick'&&e.key==='Enter'){
        e.preventDefault();
        const start=walk&&Array.from({length:14},(_,i)=>({x:walk.x+walk.nx*(.32+.15*i),y:walk.y+walk.ny*(.32+.15*i)})).find(validPoint);
        if(start)enterPoint(start);else sayWalk('入口处空间不足，请点击室内空旷地面。');
        return;
      }
      if(!person)return;
      const key=e.key.toLowerCase();
      if(!['w','a','s','d','arrowleft','arrowright','arrowup','arrowdown'].includes(key))return;
      e.preventDefault();moving=null;
      if(key==='arrowleft'||key==='arrowright')person.heading+=(key==='arrowleft'?-.11:.11);
      else{
        const forward=['w','arrowup'].includes(key)?1:['s','arrowdown'].includes(key)?-1:0;
        const side=key==='a'?-1:key==='d'?1:0;
        const p={x:person.x+.22*(Math.sin(person.heading)*forward+Math.cos(person.heading)*side),
          y:person.y+.22*(Math.cos(person.heading)*forward-Math.sin(person.heading)*side)};
        if(validPoint(p))Object.assign(person,p);
      }
      requestFrame();
    }
    doc.addEventListener('keydown',walkKey);
    function setTour(value,mode='tour') {
      if (value==null) {
        if(tourProgress!==null) {
          tourProgress=null;tourMode='tour';assembly?.apply(null);canvas.style.touchAction='none';canvas.style.cursor='grab';
          renderer.shadowMap.needsUpdate=true;requestFrame();
          host.dispatchEvent(new CustomEvent('planner-space-tour-end',{bubbles:true,detail:api}));
        }
        return false;
      }
      if (!model || !root.PlannerSpaceTour || (mode==='tour' && !walk) || (mode==='review' && !root.PlannerSceneReview) || !Number.isFinite(value) || lost || dead) return false;
      pendingOrbit=null;
      exitFloorWalk();
      if(mode==='review' && !review)review=root.PlannerSceneReview.drawing(T,currentLayout,currentParams,root.PlannerStudyAssets,root.PlannerModel,currentStyle);
      if(tourProgress===null && focusedShot)publishFocus(null);
      transition=null;tourMode=mode;tourProgress=clamp(value,0,1);
      canvas.style.touchAction='pan-y';canvas.style.cursor=mode==='review'?'ew-resize':'default';
      requestFrame();return true;
    }
    function drawLabels(allFurnitureVisible,ink=0,onlyFocus=null) {
      hotspots=[];
      ctx.setTransform(dpr,0,0,dpr,0,0); ctx.clearRect(0,0,w,h); ctx.textAlign='center';ctx.textBaseline='middle';
      // Reserve the actual screen bounds of each badge. Landmarks occur first,
      // so toggling desk numbers never displaces an entrance or lounge marker.
      const bands=new Map(), gap=3;
      if(ink>.55 && tourProgress>.20){
        const reserved=[];
        ctx.font='600 13px system-ui, sans-serif';
        for(const s of reviewNames){
          point.set(s.x,s.y,s.z).project(camera);if(point.z<-1 || point.z>1)continue;
          const x=Math.round((point.x+1)*w/2),y=Math.round((1-point.y)*h/2),labelW=ctx.measureText(s.label).width+10;
          if(x<labelW/2+8 || x>w-labelW/2-8 || y<20 || y>h-18 || reserved.some(b=>Math.abs(x-b.x)<(labelW+b.w)/2+8 && Math.abs(y-b.y)<24))continue;
          reserved.push({x,y,w:labelW});ctx.fillStyle='rgba(246,242,231,.88)';ctx.fillRect(x-labelW/2,y-9,labelW,18);
          ctx.fillStyle='#373930';ctx.fillText(s.label,x,y+.5);
        }
        return;
      }
      for (const s of annotations) {
        if (!s.landmark && !showLabels) break;
        if(onlyFocus && s.focus!==onlyFocus)continue;
        if ((!s.landmark || s.forFurniture) && !allFurnitureVisible) continue;
        point.set(s.x,s.y,s.z).project(camera);
        if (point.z<-1 || point.z>1 || Math.abs(point.x)>1 || Math.abs(point.y)>1) continue;
        const sx=Math.round((point.x+1)*w/2),sy=Math.round((1-point.y)*h/2);
        ctx.font=s.landmark?'650 12px system-ui, sans-serif':'600 11px system-ui, sans-serif';
        const width=Math.ceil(ctx.measureText(s.label).width)+(s.landmark?12:8),height=s.landmark?20:17;
        const left=clamp(Math.round(sx+(s.landmark?(sx<w/2?-width-14:14):-width/2)),2,w-width-2);
        for (const shift of s.landmark ? [-22,22,-47] : [0]) {
          const top=clamp(Math.round(sy+shift-height/2),2,h-height-2);
          const bottom=top+height, right=left+width;
          const first=Math.floor((top-gap)/24),last=Math.floor((bottom+gap)/24);
          let overlap=false;
          for(let row=first;row<=last && !overlap;row++){
            overlap=bands.get(row)?.some(b=>left<b.right+gap && right>b.left-gap && top<b.bottom+gap && bottom>b.top-gap);
          }
          if (overlap) continue;
          const bounds={left,right,top,bottom};
          for(let row=first;row<=last;row++){
            if (!bands.has(row)) bands.set(row,[]);
            bands.get(row).push(bounds);
          }
          if (shift) {
            const rightward=left>sx;
            ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(sx+(rightward?9:-9),top+height/2);ctx.lineTo(rightward?left:right,top+height/2);
            ctx.strokeStyle='#80b2ff';ctx.lineWidth=1;ctx.stroke();
            ctx.beginPath();ctx.arc(sx,sy,2.6,0,Math.PI*2);ctx.fillStyle='#c2dcff';ctx.fill();
          }
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(left+.5,top+.5,width-1,height-1,4);
          else ctx.rect(left+.5,top+.5,width-1,height-1);
          ctx.fillStyle=s.landmark?'rgba(9,20,40,.94)':'rgba(15,29,54,.91)';ctx.fill();
          ctx.strokeStyle=s.landmark?'#5e90e1':'#547099';ctx.lineWidth=1;ctx.stroke();
          ctx.fillStyle='#e5eeff';ctx.fillText(s.label,left+width/2,top+height/2+.5);
          if(s.focus && tourProgress===null)hotspots.push({...bounds,focus:s.focus});
          break;
        }
      }
    }
    function render() {
      if (dead || lost || !model || w<=0 || h<=0) return;
      if(doorMotion){
        const a=doorMotion,t=clamp((performance.now()-a.start)/410,0,1);
        poseDoor(a.index,a.from+(a.to-a.from)*smooth(t));
        if(t===1)doorMotion=null;else requestFrame();
      }
      if(curtainAnimation){
        const a=curtainAnimation,t=clamp((performance.now()-a.start)/440,0,1),v=a.from+(a.to-a.from)*smooth(t);
        root.PlannerStudyAssets.setCurtain(studyGroup,a.id,v);curtainAmounts.set(a.id,v);
        renderer.shadowMap.needsUpdate=true;if(t>=1)curtainAnimation=null;else requestFrame();
      }
      if(pendingOrbit){
        const delta=Math.min(64,Math.max(8,performance.now()-pendingOrbit.last));
        const f=reducedMotion()?1:1-Math.exp(-delta/58);
        yaw+=(pendingOrbit.yaw-yaw)*f;dist+=(pendingOrbit.dist-dist)*f;
        pendingOrbit.last=performance.now();
        if(Math.abs(pendingOrbit.yaw-yaw)+Math.abs(pendingOrbit.dist-dist)<.0005){yaw=pendingOrbit.yaw;dist=pendingOrbit.dist;pendingOrbit=null;}
        else requestFrame();
      }
      let sx=Math.sin(yaw),sz=Math.cos(yaw),fov=orbitFov,far=250;
      const build=tourProgress!==null && tourMode==='build'
        ? root.PlannerSpaceTour.sequence(tourProgress,hasPartitions,!!walk) : null;
      const reviewing=tourProgress!==null && tourMode==='review';
      const ink=reviewing ? 1-smooth(clamp((tourProgress-.47)/.17,0,1)) : 0;
      const cameraProgress=build ? build.camera : reviewing ?
        (tourProgress<=.64 || !walk ? .43 : tourProgress<.82 ? .43+.39*smooth((tourProgress-.64)/.18) : tourProgress) : tourProgress;
      if(assembly?.apply(build))renderer.shadowMap.needsUpdate=true;
      if(person){
        if(moving){
          const t=clamp((performance.now()-moving.start)/moving.duration,0,1),f=smooth(t);
          person.x=moving.from.x+(moving.to.x-moving.from.x)*f;person.y=moving.from.y+(moving.to.y-moving.from.y)*f;
          if(t<1)requestFrame();else moving=null;
        }
        camera.position.set(person.x,floorNavigation.eyeHeight,-person.y);
        const co=Math.cos(person.pitch);
        lookingAt.set(person.x+Math.sin(person.heading)*co,floorNavigation.eyeHeight+Math.sin(person.pitch),-person.y-Math.cos(person.heading)*co);
        camera.lookAt(lookingAt);fov=67;
      }else if (tourProgress!==null) {
        const frame=reviewing?root.PlannerSceneReview.reviewFrame(tourProgress,worldBounds,camera.aspect,walk || overheadOnly,
          reviewCenter,root.PlannerSpaceTour.frame,!!walk):root.PlannerSpaceTour.frame(cameraProgress,worldBounds,camera.aspect,walk || overheadOnly);
        camera.position.set(...frame.eye);lookingAt.set(...frame.look);camera.lookAt(lookingAt);
        fov=frame.fov;far=Math.max(250,Math.hypot(...frame.eye.map((v,i)=>v-frame.look[i]))+sceneSize*3);
        const dx=frame.eye[0]-frame.look[0],dz=frame.eye[2]-frame.look[2],length=Math.hypot(dx,dz)||1;
        sx=dx/length;sz=dz/length;
      } else {
        const flat=dist*Math.cos(elev);
        camera.position.set(target.x+sx*flat,target.y+dist*Math.sin(elev),target.z+sz*flat);
        lookingAt.copy(target);
        if(transition){
          const t=clamp((performance.now()-transition.started)/730,0,1),f=smooth(t);
          camera.position.lerpVectors(transition.eye,camera.position,f);
          lookingAt.lerpVectors(transition.look,target,f);fov=transition.fov+(orbitFov-transition.fov)*f;
          if(t<1)requestFrame();else transition=null;
        }
        camera.lookAt(lookingAt);
      }
      if(camera.fov!==fov || camera.far!==far) {camera.fov=fov;camera.far=far;camera.updateProjectionMatrix();}
      camera.updateMatrixWorld();
      for (const a of wallList) {
        const near=a.nx*sx+a.nz*sz>.01;
        if(person){
          if(!a.group.visible || a.group.scale.y!==1)renderer.shadowMap.needsUpdate=true;
          a.group.visible=true;a.group.scale.y=1;if(a.sectioned)a.sectioned.visible=false;continue;
        }
        if (tourProgress!==null) {
          const raise=clamp(cameraProgress/.43,0,1), close=clamp((cameraProgress-.48)/.20,0,1);
          const fullHeight=build ? (a.indoor?build.partitions:1) : .025+.975*raise*raise*(3-2*raise);
          const fraction=near&&!a.enclosure?(.18+.82*close*close*(3-2*close)):1;
          const scale=Math.max(.025,fullHeight*fraction);
          if (!a.group.visible || a.group.scale.y!==scale) renderer.shadowMap.needsUpdate=true;
          a.group.visible=true;a.group.scale.y=scale;
          if (a.sectioned) a.sectioned.visible=false;
          continue;
        }
        if(a.enclosure){
          if(!a.group.visible || a.group.scale.y!==1)renderer.shadowMap.needsUpdate=true;
          a.group.visible=true;a.group.scale.y=1;continue;
        }
        if(detailShot && root.PlannerSceneReview){
          const eye=[camera.position.x,-camera.position.z,camera.position.y],look=[lookingAt.x,-lookingAt.z,lookingAt.y];
          const intervenes=root.PlannerSceneReview.boxHit(eye,look,a.bounds);
          const scale=intervenes&&!a.sectioned?Math.min(1,.38/a.height):1;
          const full=!intervenes || !a.sectioned;
          if(a.group.visible!==full || a.group.scale.y!==scale)renderer.shadowMap.needsUpdate=true;
          a.group.visible=full;a.group.scale.y=scale;if(a.sectioned)a.sectioned.visible=!full;
          continue;
        }
        if (a.sectioned) {
          if (a.group.visible===near || a.group.scale.y!==1) renderer.shadowMap.needsUpdate=true;
          a.group.scale.y=1;
          a.group.visible=!near; a.sectioned.visible=near;
          continue;
        }
        const visibleHeight=Math.min(a.height,a.indoor ? (near ? .32 : 1.48) : (near ? .16 : a.height));
        const scale=visibleHeight/a.height;
        if (a.group.scale.y!==scale) {a.group.scale.y=scale;renderer.shadowMap.needsUpdate=true;}
      }
      if(ceiling)ceiling.visible=camera.position.y<currentParams.height-.04 && (person!==null || detailShot || tourProgress!==null && cameraProgress>.72);
      if(ink<.999)renderer.render(scene,camera);
      if(ink>0)review.paint(renderer,camera,ink);
      const binDetail=detailShot && tourProgress===null && focusedShot?.key==='wasteBin';
      if(walkMode || detailShot && tourProgress===null && !showLabels && !binDetail){
        hotspots=[];
        ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
      }else drawLabels(!build || build.furniture===1,ink,binDetail?focusedShot.group:null);
    }
    function requestFrame() {
      if (dead || lost || raf) return;
      raf=requestAnimationFrame(()=>{raf=0;render();});
    }
    function fit() {
      if (worldBounds.isEmpty() || !w || !h) return;
      // Fit the box corners to both the horizontal and vertical perspective frusta.
      const halfY=Math.tan(T.MathUtils.degToRad(37/2)),halfX=halfY*camera.aspect;
      const sy=Math.sin(yaw),cy=Math.cos(yaw),se=Math.sin(elev),ce=Math.cos(elev);
      let distance=1;
      for (const x of [worldBounds.min.x,worldBounds.max.x]) for (const y of [worldBounds.min.y,worldBounds.max.y]) for (const z of [worldBounds.min.z,worldBounds.max.z]) {
        const dx=x-target.x,dy=y-target.y,dz=z-target.z, along=sy*dx+cy*dz;
        const toward=along*ce+dy*se, right=cy*dx-sy*dz, up=dy*ce-along*se;
        distance=Math.max(distance,toward+Math.abs(right)/halfX,toward+Math.abs(up)/halfY);
      }
      dist=distance*1.08;
    }
    function resize() {
      const width=host.clientWidth,height=host.clientHeight;
      const ratio=Math.min(root.devicePixelRatio||1,2);
      if (width===w && height===h && ratio===dpr) return;
      w=width;h=height;dpr=ratio;
      if (!w || !h || dead) return;
      renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);
      labels.width=Math.round(w*dpr);labels.height=Math.round(h*dpr);
      camera.aspect=w/h;camera.updateProjectionMatrix(); if (fitMode) fit();requestFrame();
    }
    function reset(animate=false) {
      if (!currentLayout) return;
      exitFloorWalk();
      const from=animate&&!reducedMotion()?{eye:camera.position.clone(),look:lookingAt.clone(),fov:camera.fov,started:performance.now()}:null;
      setTour(null);pendingOrbit=null;transition=from;orbitFov=37;detailShot=false;if(focusedShot)publishFocus(null);
      worldBounds.getCenter(target);target.y=Math.min(1.05,Number(currentParams.height)*.28);
      const bookingView=currentLayout.referenceCase==='jinan';
      const twoBays=currentParams.survey?.caseKey==='jinan-new';
      yaw=twoBays ? 1.9 : bookingView ? .30 : defaultAzimuth;
      elev=twoBays || bookingView ? .98 : defaultElevation;
      fitMode=true;fit();requestFrame();
    }
    function set(layout,params,style='mixed') {
      if (!layout?.ok) throw new Error('请先生成有效的布局。');
      if (!root.PlannerStudyAssets?.build || !root.PlannerLoungeAssets?.build) throw new Error('家具模型尚未加载。');
      if (layout===currentLayout && params===currentParams && style===currentStyle) {resize();requestFrame();return;}
      exitFloorWalk();
      const samePlan=layout===currentLayout;
      setTour(null);
      const next=new T.Group();next.name='得到 GetX 自习室';
      let architecture,nextAssembly,nextStudy;
      try {
        architecture=createBuilding(T,layout,params,doc,renderer.capabilities.getMaxAnisotropy());
        next.add(architecture.building);
        nextStudy=root.PlannerStudyAssets.build(T,layout,params,style);next.add(nextStudy);
        const lounge=root.PlannerLoungeAssets.build(T,layout,params);next.add(lounge);
        nextAssembly=root.PlannerSpaceTour?.assembly(T,layout,architecture.rooms,[nextStudy,lounge,architecture.shading]);
      } catch (e) {const keep=resources(model);resources(next).forEach(r=>{if (!keep.has(r)) r.dispose?.();});throw e;}
      if (model) {
        assembly?.dispose();
        scene.remove(model);const keep=resources(next);resources(model).forEach(r=>{if (!keep.has(r)) r.dispose?.();});
      }
      review?.dispose();review=null;shots=null;transition=null;studyGroup=nextStudy;curtainAnimation=null;curtainAmounts.clear();if(focusedShot)publishFocus(null);
      scene.add(next);model=next;ceiling=architecture.ceiling;wallList=architecture.walls;currentLayout=layout;currentParams=params;currentStyle=style;
      walkBoxes=layout.boxes.filter(box=>!['clearance','door','label'].includes(box.kind));
      const chairs=new Map(layout.boxes.filter(b=>b.kind==='chair').map(b=>[b.group,b]));
      for(const chair of layout.boxes.filter(b=>b.wheelDiameter>0 && (b.kind==='chair' || b.role==='seat' && !b.diningChairType))){
        const d=chair.wheelDiameter;
        walkBoxes.push({x:chair.x+(chair.w-d)/2,y:chair.y+(chair.d-d)/2,w:d,d,z:0,h:.14,kind:'chairBase'});
      }
      const ids=root.PlannerStudyAssets.identify(layout,style);
      for(const desk of layout.boxes.filter(b=>b.kind==='desk')){
        const chair=chairs.get(desk.group),type=ids.get(desk.group)?.style;
        if(chair && (['B','V'].includes(type) || type==='A' && desk.panelDepth))walkBoxes.push(root.PlannerStudyAssets.envelope(type,desk,chair));
      }
      walkDoors=[...(layout.loungeDoors||[]),...(layout.roomDoors||[])].filter(d=>d.type==='single-swing')
        .map(door=>({door,leaves:root.PlannerLoungeEnclosure.doorLeaves(door)}));
      doorGroups=architecture.doorGroups;doorAmounts=doorGroups.map(()=>0);doorMotion=null;
      reviewCenter=root.PlannerSceneReview?.reviewAnchor(layout);
      reviewNames=layout.zones.filter(z=>z.kind==='room' || z.kind==='lounge').map(z=>({x:z.x+z.w/2,y:.32,z:-z.y-z.d/2,label:z.kind==='lounge'?(layout.serviceOnly?'服务角':'休息区'):(z.label || '包间')}));
      const vip=layout.boxes.find(b=>b.kind==='desk' && b.seatType==='V');
      if(vip)reviewNames.push({x:vip.x+vip.w/2,y:1.2,z:-vip.y-vip.d/2,label:'VIP 拱帘席'});
      assembly=nextAssembly;hasPartitions=architecture.rooms.children.length>0;
      walk=root.PlannerSpaceTour?.entryWalk(layout) || null;
      const width=Number(params.width), depth=Number(params.depth),height=Number(params.height);
      const xmin=Math.min(...layout.footprint.map(v=>v.x)),ymin=Math.min(...layout.footprint.map(v=>v.y));
      worldBounds.set(new T.Vector3(xmin-.09,-.12,-ymin-depth-.09),new T.Vector3(xmin+width+.09,height,-ymin+.09));
      sceneSize=Math.max(width,depth,height);
      ground.position.x=xmin+width/2;ground.position.z=-ymin-depth/2;
      grid.position.set(ground.position.x,-.109,ground.position.z);
      // Let the measured glazing side determine the main light direction.
      let lightDirection=new T.Vector3(-.52,.88,.45);
      const glassSide=layout.windows?.slice().sort((a,b)=>b.w-a.w)[0];
      if(glassSide){
        const a=layout.footprint[glassSide.edge],b=layout.footprint[(glassSide.edge+1)%layout.footprint.length];
        const sign=Math.sign(layout.footprint.reduce((acc,p,i)=>{const q=layout.footprint[(i+1)%layout.footprint.length];return acc+p.x*q.y-q.x*p.y;},0));
        const nx=Math.sign(b.y-a.y)*sign,ny=-Math.sign(b.x-a.x)*sign;
        lightDirection.set(nx*.82+ny*.32,.93,-ny*.82+nx*.32);
      }
      sun.target.position.set(xmin+width/2,.1,-ymin-depth/2);
      sun.position.copy(sun.target.position).addScaledVector(lightDirection,sceneSize*1.7);
      const span=Math.hypot(width,depth)/2+height+1;
      Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.1,far:sceneSize*5+20});
      sun.shadow.camera.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;
      const seatInfo=root.PlannerStudyAssets.identify(layout,style);
      seats=layout.boxes.filter(b=>b.kind==='desk').map(b=>({x:b.x+b.w/2,y:b.z+b.h+.35,z:-b.y-b.d/2,...seatInfo.get(b.group),box:b}));
      const door=layout.entrance, lounge=layout.zones.find(v=>v.kind==='lounge');
      const serviceView=lounge && layout.boxes.some(b=>b.kind==='equipment' && b.placement==='counter') &&
        layout.boxes.some(b=>b.role==='table' || b.kind==='table');
      const binCabinets=layout.boxes.filter(b=>b.wasteBin?.opening);
      focusTypes=[...(lounge?['lounge']:[]),...(layout.loungeDoors?.length?['loungeDoor']:[]),...(serviceView?['service']:[]),...(binCabinets.length?['wasteBin']:[]),...new Set(seats.map(s=>s.style))];
      annotations=[];
      if (door) annotations.push({landmark:true,label:'入口',x:(door.x+(door.x2 ?? door.x+door.w))/2,y:.22,z:-(door.y+(door.y2 ?? door.y))/2});
      if (lounge) {
        annotations.push({landmark:true,focus:'lounge',forFurniture:true,label:layout.serviceOnly?'服务角':'休息区',x:lounge.x+lounge.w/2,y:1.05,z:-lounge.y-lounge.d/2});
      }
      for(const b of binCabinets){
        const lid=b.wasteBin.opening;
        annotations.push({landmark:true,focus:b.group+'-waste',forFurniture:true,label:'内嵌垃圾桶',
          x:lid.x+lid.w/2,y:b.z+b.h+.015,z:-(lid.y+lid.d/2)});
      }
      const names={A:'观景桌',B:'沉浸桌',V:'VIP 拱帘席',R:'包间'};
      for(const [style,label] of Object.entries(names)){
        const typeSeats=seats.filter(seat=>seat.style===style);
        if(!typeSeats.length)continue;
        const anchor=typeSeats[Math.floor(typeSeats.length/2)];
        annotations.push({landmark:true,forFurniture:true,focus:anchor.box.group,x:anchor.x,y:anchor.y+.45,z:anchor.z,label});
      }
      annotations.push(...seats);
      resize();if (!samePlan) reset();else requestFrame();
    }
    function startOrbit(){
      setTour(null);transition=null;fitMode=false;
      if(!pendingOrbit)pendingOrbit={yaw,dist,last:performance.now()};
      requestFrame();return pendingOrbit;
    }
    function zoom(factor) {
      if (!Number.isFinite(factor) || factor<=0) return;
      if(walkMode)return;
      const orbit=startOrbit();orbit.dist=clamp(orbit.dist/factor,.42,Math.max(30,sceneSize*7));
    }
    function turn(radians) {if(Number.isFinite(radians))startOrbit().yaw+=radians;}
    function focusType(type) {
      if(!model || !root.PlannerSceneReview)return false;
      exitFloorWalk();
      if(!shots)shots=root.PlannerSceneReview.viewpoints(currentLayout,seats,root.PlannerStudyAssets);
      const shot=shots.get(type);
      if(!shot)return false;
      const motion=doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const from={eye:camera.position.clone(),look:lookingAt.clone(),fov:camera.fov,started:performance.now()};
      setTour(null);pendingOrbit=null;transition=motion?null:from;
      target.set(...shot.look);point.set(...shot.eye).sub(target);
      dist=point.length();elev=Math.asin(point.y/dist);yaw=Math.atan2(point.x,point.z);
      const narrower=Math.min(1,Math.max(.55,camera.aspect/1.14));
      orbitFov=Math.min(shot.key==='V'?100:94,2*Math.atan(Math.tan(shot.fov*Math.PI/360)/narrower)*180/Math.PI);
      fitMode=false;detailShot=true;publishFocus(shot);requestFrame();return true;
    }
    function poseDoor(index,amount){
      for(const hinge of doorGroups[index])hinge.rotation.y=hinge.userData.loungeHinge*amount*Math.PI/2;
      doorAmounts[index]=amount;renderer.shadowMap.needsUpdate=true;
    }
    function setLoungeDoor(open,index=0){
      if(!doorGroups[index] || !Number.isFinite(Number(open)))return false;
      if(person){
        const r=floorNavigation.bodyRadius;
        if(root.PlannerLoungeEnclosure.sweepHits(walkDoors[index].door,{x:person.x-r,y:person.y-r,w:2*r,d:2*r})){
          sayWalk('当前位置在门扇开启范围内，请退后再开关门。');return false;
        }
      }
      const to=clamp(Number(open),0,1);
      if(doorMotion)poseDoor(doorMotion.index,doorMotion.to);
      if(doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches){doorMotion=null;poseDoor(index,to);}
      else doorMotion={index,from:doorAmounts[index],to,start:performance.now()};
      requestFrame();return true;
    }
    function getLoungeDoor(index=0){return doorMotion?.index===index?doorMotion.to:doorAmounts[index]??0;}
    function setCurtain(openness) {
      const focusedGroup=focusedShot?.key==='V'?focusedShot.group:null;
      if(!focusedGroup || !root.PlannerStudyAssets.setCurtain || !Number.isFinite(openness))return false;
      if(curtainAnimation && curtainAnimation.id!==focusedGroup){
        root.PlannerStudyAssets.setCurtain(studyGroup,curtainAnimation.id,curtainAnimation.to);
        curtainAmounts.set(curtainAnimation.id,curtainAnimation.to);
      }
      const amount=clamp(openness,0,1),from=curtainAmounts.get(focusedGroup) ?? 1;
      if(!root.PlannerStudyAssets.setCurtain(studyGroup,focusedGroup,from))return false;
      if(doc.defaultView.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
        root.PlannerStudyAssets.setCurtain(studyGroup,focusedGroup,amount);curtainAmounts.set(focusedGroup,amount);curtainAnimation=null;
      }else curtainAnimation={id:focusedGroup,from,to:amount,start:performance.now()};
      renderer.shadowMap.needsUpdate=true;requestFrame();return true;
    }
    function focus(area) {
      if(area)return focusType(area);
      return ['B','V','A','R'].some(focusType);
    }
    function pan(dx,dy) {
      if (!h) return;
      const perPixel=2*dist*Math.tan(T.MathUtils.degToRad(camera.fov/2))/h;
      const right=-dx*perPixel,away=dy*perPixel/Math.max(.28,Math.sin(elev));
      target.x+=right*Math.cos(yaw)-away*Math.sin(yaw);target.z-=right*Math.sin(yaw)+away*Math.cos(yaw);
      fitMode=false;requestFrame();
    }
    const pointers=new Map();
    function pair() {
      const [a,b]=pointers.values();
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,span:Math.hypot(a.x-b.x,a.y-b.y)};
    }
    function down(e) {
      if(walkMode){
        if(e.pointerType==='mouse' && e.button!==0 || pointers.size)return;
        e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId,{walk:true,tap:true,x:e.clientX,y:e.clientY,initialX:e.clientX,initialY:e.clientY});return;
      }
      if (tourProgress!==null && tourMode!=='review') return;
      if(tourProgress!==null && tourMode==='review'){
        if(e.pointerType==='mouse'&&e.button!==0)return;
        pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,review:true});canvas.setPointerCapture(e.pointerId);return;
      }
      transition=null;pendingOrbit=null;
      if (e.pointerType==='mouse' && ![0,1,2].includes(e.button)) return;
      e.preventDefault();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,initialX:e.clientX,initialY:e.clientY,pan:e.button!==0 || e.shiftKey,tap:pointers.size===0&&e.button===0});
      if(pointers.size>1)for(const active of pointers.values())active.tap=false;
      canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
    }
    function move(e) {
      const p=pointers.get(e.pointerId);
      if(!p && walkMode){
        const at=groundPoint(e);groundMarker.visible=!!at;if(at)groundMarker.position.set(at.x,.009,-at.y);
        canvas.style.cursor=at?'crosshair':'not-allowed';requestFrame();return;
      }
      if(!p){if(tourProgress===null)canvas.style.cursor=hotspot(e)?'pointer':'grab';return;}
      if(p.tap && Math.hypot(e.clientX-p.initialX,e.clientY-p.initialY)>5)p.tap=false;
      if(p.walk){
        if(!p.tap && person){
          moving=null;person.heading-=(e.clientX-p.x)*.005;
          person.pitch=clamp(person.pitch+(e.clientY-p.y)*.005,-1.26,1.26);
          groundMarker.visible=false;canvas.style.cursor='grabbing';requestFrame();
        }
        p.x=e.clientX;p.y=e.clientY;return;
      }
      if(p.review){
        const dx=e.clientX-p.x,dy=e.clientY-p.y;
        if(Math.abs(dx)>=Math.abs(dy)){p.x=e.clientX;p.y=e.clientY;scrollTour(-dx/Math.max(220,w*.74));}
        return;
      }
      const before=pointers.size===2 ? pair() : null;
      const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
      if (before) {
        const after=pair();if (before.span>4 && after.span>4) zoom(after.span/before.span);
        pan(after.x-before.x,after.y-before.y);
      } else if (pointers.size===1 && p.pan) pan(dx,dy);
      else if (pointers.size===1) {fitMode=false;yaw-=dx*.008;elev=clamp(elev+dy*.006,.11,Math.PI/2-.02);requestFrame();}
    }
    function hotspot(event){
      const rect=canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
      return hotspots.find(box=>x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom);
    }
    function up(e) {
      const p=pointers.get(e.pointerId);
      if(p?.walk){
        pointers.delete(e.pointerId);canvas.style.cursor='crosshair';
        if(e.type==='pointerup' && p.tap && walkMode)tapWalkSurface(e);
        return;
      }
      if(e.type==='pointerup' && p?.tap && !p.pan){const hit=hotspot(e);if(hit)focusType(hit.focus);}
      pointers.delete(e.pointerId);if(!pointers.size)canvas.style.cursor=tourMode==='review'&&tourProgress!==null?'ew-resize':'grab';
    }
    function scrollTour(delta){
      const event=new CustomEvent('planner-space-tour-scroll',{bubbles:true,cancelable:true,detail:{scene:api,delta}});
      return !host.dispatchEvent(event);
    }
    function wheel(e) {
      if(walkMode){e.preventDefault();return;}
      const dy=(Math.abs(e.deltaY)>=Math.abs(e.deltaX)?e.deltaY:e.deltaX)*(e.deltaMode===1?16:e.deltaMode===2?h:1);
      if(tourProgress!==null){if(tourMode==='review' && scrollTour(dy/1200))e.preventDefault();return;}
      e.preventDefault();zoom(Math.exp(clamp(-dy*.0018,-1.2,1.2)));
    }
    function cancelMenu(e){e.preventDefault();}
    function tourCapability(ready){host.dispatchEvent(new CustomEvent('planner-space-tour-capability',{bubbles:true,detail:{scene:api,ready}}));}
    function contextLost(e){e.preventDefault();lost=true;exitFloorWalk();setTour(null);tourCapability(false);}
    function contextRestored(){lost=false;renderer.shadowMap.needsUpdate=true;requestFrame();tourCapability(true);}
    const handlers=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['lostpointercapture',up],['contextmenu',cancelMenu],['wheel',wheel,{passive:false}],['webglcontextlost',contextLost],['webglcontextrestored',contextRestored]];
    for (const args of handlers) canvas.addEventListener(...args);
    const observer=typeof ResizeObserver==='function' ? new ResizeObserver(resize) : null;
    if(observer)observer.observe(host);else root.addEventListener('resize',resize);
    function setLabels(value){showLabels=Boolean(value);requestFrame();}
    function capture() {
      if (!model || lost || !w || !h) throw new Error('当前三维视图无法导出。');
      render();
      const copy=doc.createElement('canvas');copy.width=canvas.width;copy.height=canvas.height;
      const c=copy.getContext('2d');c.drawImage(canvas,0,0);c.drawImage(labels,0,0);return copy.toDataURL('image/png');
    }
    function getModel() {
      if (!model) return null;
      const full=model.clone(true);
      full.traverse(obj=>{assembly?.restoreExport(obj);if(obj.userData.interiorCeiling)obj.visible=false;if(obj.userData.sectionWall || obj.userData.fullWall) obj.scale.y=1; if(obj.userData.fullWall) obj.visible=true; if(obj.userData.cutOnly) obj.visible=false;});
      root.PlannerStudyAssets.restoreCurtains?.(full);
      full.traverse(o=>{if(o.userData.loungeHinge)o.rotation.y=0;});
      full.updateMatrixWorld(true);return full;
    }
    function dispose() {
      if (dead) return;dead=true;if(raf)cancelAnimationFrame(raf);
      assembly?.dispose();review?.dispose();environment?.dispose();
      if(observer)observer.disconnect();else root.removeEventListener('resize',resize);
      for(const args of handlers)canvas.removeEventListener(...args);
      doc.removeEventListener('keydown',walkKey);pointers.clear();resources(scene).forEach(r=>r.dispose?.());sun.shadow.dispose?.();renderer.dispose();renderer.forceContextLoss();
      canvas.remove();labels.remove();host.style.position=oldPosition;
    }
    const api={set,reset,zoom,turn,pickFloor,exitFloorWalk,floorWalkActive:()=>!!walkMode,focus,focusType,setCurtain,setLoungeDoor,getLoungeDoor,capture,resize,dispose,getModel,setLabels,setTour,getFocusTypes:()=>[...focusTypes],tourActive:()=>tourProgress!==null};
    resize();
    return api;
  }
  root.PlannerScene=Object.freeze({mount});
})(window);
