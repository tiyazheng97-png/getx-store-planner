/* Procedural visual proxies. The layout owns the measured envelope, support height and
   operating side of every item. Detail inside each envelope is illustrative. */
(function (root) {
  'use strict';

  function build(THREE, layout, params = {}) {
    const lounge = new THREE.Group();
    lounge.name = '休息区家具与设备';
    const material = (color, roughness, metalness = 0) =>
      new THREE.MeshStandardMaterial({color, roughness, metalness, side:THREE.DoubleSide});
    const ivory = material(0xf4f2eb, .48), porcelain = material(0xf9f8f0, .28);
    const panel = material(0xe0e0d9, .55), seam = material(0x787c78, .65);
    const black = material(0x303337, .68), fabric = material(0x242628, .9);
    const oak = material(0xc4a382, .64), sage = material(0x889a8b, .92);
    const glass = material(0x263139, .22, .20), inset = material(0x121b20, .37);
    const steel = material(0xbcbfc0, .25, .62), darkSteel = material(0x515959, .35, .42);
    const cabinetFinishes={binRim:material(0xc1c5c6,.30,.62),binLid:material(0x83898b,.36,.52),binGap:material(0x292c2d,.76),
      cabinetDoor:material(0xe0e0d9,.55),cabinetHardware:material(0x666b6c,.38,.48)};
    cabinetFinishes.binRim.name='垃圾桶投口金属边框';cabinetFinishes.binLid.name='内嵌垃圾桶翻盖';cabinetFinishes.binGap.name='翻盖投缝';
    cabinetFinishes.cabinetDoor.name='窄柜单扇门板';cabinetFinishes.cabinetHardware.name='窄柜铰链与把手';
    const aqua = material(0x83c4cd, .3), red = material(0xa95347, .5);
    for(const [mat,name] of [[ivory,'Warm white laminate'],[porcelain,'Porcelain white'],[panel,'Cabinet door satin'],
      [seam,'Recess shadow'],[black,'Charcoal moulding'],[fabric,'Dining upholstery'],[oak,'Natural beech'],
      [sage,'Upholstered seat'],[glass,'Appliance glass'],[inset,'Appliance cavity'],[steel,'Brushed stainless'],
      [darkSteel,'Graphite steel'],[aqua,'Cool indicator'],[red,'Hot indicator']])mat.name=name;
    const block = new THREE.BoxGeometry(1, 1, 1);
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 24);
    const coneLeg = new THREE.CylinderGeometry(.83, 1, 1, 16);
    const rounded = new Map();

    // Thin rounded-rectangle panels with planar faces and a continuous curved rim.
    function slabGeometry(radius) {
      if (rounded.has(radius)) return rounded.get(radius);
      const path = new THREE.Shape(), k = .5-radius;
      path.moveTo(-k,-.5); path.lineTo(k,-.5); path.quadraticCurveTo(.5,-.5,.5,-k);
      path.lineTo(.5,k); path.quadraticCurveTo(.5,.5,k,.5);
      path.lineTo(-k,.5); path.quadraticCurveTo(-.5,.5,-.5,k);
      path.lineTo(-.5,-k); path.quadraticCurveTo(-.5,-.5,-k,-.5);
      const geo = new THREE.ExtrudeGeometry(path,{depth:1,bevelEnabled:false,curveSegments:6});
      geo.rotateX(-Math.PI/2); geo.translate(0,-.5,0);
      rounded.set(radius,geo);
      return geo;
    }
    function mesh(parent, geometry, mat, x, y, z, w=1, h=1, d=1) {
      const m = new THREE.Mesh(geometry,mat);
      m.position.set(x,y,z); m.scale.set(w,h,d);
      m.castShadow = true; m.receiveShadow = true; parent.add(m);
      return m;
    }
    const box = (g,m,x,y,z,w,h,d) => mesh(g,block,m,x,y,z,w,h,d);
    const slab = (g,m,x,y,z,w,h,d,r=.08) => mesh(g,slabGeometry(r),m,x,y,z,w,h,d);
    const column = (g,m,x,y,z,rx,h,rz=rx) => mesh(g,cyl,m,x,y,z,rx,h,rz);
    function rod(g, mat, p, q, radius, tapered=false) {
      const a=new THREE.Vector3(...p), b=new THREE.Vector3(...q), v=b.clone().sub(a);
      const m=mesh(g,tapered?coneLeg:cyl,mat,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,radius,v.length(),radius);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());
    }
    function surface(points, indices) {
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      geo.setIndex(indices); geo.computeVertexNormals(); return geo;
    }
    function revolve(profile, segments=40) {
      const points=[], indices=[];
      for (let j=0;j<profile.length;j++) {
        const [rad,y]=profile[j];
        for (let i=0;i<segments;i++) {
          const angle=2*Math.PI*i/segments;
          points.push(rad*Math.cos(angle),y,rad*Math.sin(angle));
          if (j>0) {
            const a=(j-1)*segments+i, b=(j-1)*segments+(i+1)%segments;
            indices.push(a,a+segments,b,b,a+segments,b+segments);
          }
        }
      }
      return surface(points,indices);
    }
    function seatShell(stool) {
      // Each section is [depth, centre height, half-width, rise at the sides].
      // The raised end faces the chair's approach, behind the seated customer.
      const sections=stool?
        [[-.49,.70,.34,.035],[-.43,.70,.45,.04],[-.23,.68,.48,.045],[.02,.67,.49,.07],[.22,.69,.48,.09],[.34,.76,.46,.065],[.40,.86,.42,.04],[.445,.97,.35,.015]]:
        [[-.49,.47,.36,.023],[-.43,.49,.47,.035],[-.22,.48,.49,.045],[.03,.47,.49,.055],[.23,.485,.47,.06],[.37,.50,.445,.045],[.425,.51,.35,.025]];
      const vertices=[], indices=[], slices=16, rowWidth=slices+1;
      const layer=sections.length*rowWidth, thick=stool?.024:.043;
      for(let s=0;s<2;s++) for(let j=0;j<sections.length;j++) {
        const [z,y,w,rise]=sections[j];
        for(let i=0;i<=slices;i++) {
          const u=i/slices*2-1, bend=Math.pow(Math.abs(u),2.6);
          const back=j/(sections.length-1);
          vertices.push(u*w,y+rise*bend-(s?thick:0),z-(back>.5?.13*bend*back:0)+(s?.022*back:0));
          const a=s*layer+j*rowWidth+i;
          if(i<slices && j<sections.length-1) {
            if (s) indices.push(a,a+1,a+rowWidth,a+1,a+rowWidth+1,a+rowWidth);
            else indices.push(a,a+rowWidth,a+1,a+1,a+rowWidth,a+rowWidth+1);
          }
        }
      }
      const border=[...Array.from({length:rowWidth},(_,i)=>i),
        ...sections.slice(1).map((_,j)=>(j+2)*rowWidth-1),
        ...Array.from({length:slices},(_,i)=>layer-2-i),
        ...sections.slice(1,-1).map((_,i)=>(sections.length-2-i)*rowWidth)];
      border.forEach((a,i)=>{const b=border[(i+1)%border.length];indices.push(a,b,a+layer,b,b+layer,a+layer);});
      return surface(vertices,indices);
    }
    const chairShell=seatShell(false), stoolShell=seatShell(true);
    function curvedBack() {
      const verts=[], idx=[], count=36, sides=12;
      for(let i=0;i<=count;i++) {
        const angle=(-.67+i/count*1.34)*Math.PI;
        const middle=Math.max(0,Math.cos(angle));
        for(let j=0;j<sides;j++) {
          const roll=2*Math.PI*j/sides;
          const radial=Math.cos(roll)*.051;
          verts.push(Math.sin(angle)*(.438+radial),.772+.139*middle+Math.sin(roll)*.089,
            -.012+Math.cos(angle)*(.448+radial));
          if(i<count) {
            const a=i*sides+j, b=i*sides+(j+1)%sides;
            idx.push(a,b,a+sides,b,b+sides,a+sides);
          }
        }
      }
      for(let j=1;j<sides-1;j++) {
        idx.push(0,j+1,j,count*sides,count*sides+j,count*sides+j+1);
      }
      return surface(verts,idx);
    }
    const diningBack=curvedBack();
    const trumpet=revolve([[.001,.01],[.38,.01],[.435,.023],[.444,.038],[.412,.05],[.30,.057],[.185,.077],[.108,.11],[.075,.17],[.061,.23],[.061,.54],[.072,.565],[.074,.60],[.13,.64]]);
    const ringProfile=Array.from({length:13},(_,i)=>[.275+.018*Math.cos(i*Math.PI/6),.345+.012*Math.sin(i*Math.PI/6)]);
    const footring=revolve(ringProfile);

    function chair(g, stool) {
      mesh(g,stool?stoolShell:chairShell,stool?porcelain:fabric,0,0,0);
      if (stool) {
        const pedestal=new THREE.Group();
        g.add(pedestal);
        const diameter=Math.min(g.scale.x,g.scale.z);
        if(!stoolShell.boundingBox)stoolShell.computeBoundingBox();
        const shellSize=stoolShell.boundingBox.getSize(new THREE.Vector3());
        pedestal.scale.set(diameter*shellSize.x/g.scale.x,1,diameter*shellSize.z/g.scale.z);
        mesh(pedestal,trumpet,steel,0,0,0);mesh(pedestal,footring,steel,0,0,0);
        rod(g,steel,[.02,.61,0],[.32,.61,.05],.012);
        slab(g,black,.33,.61,.05,.08,.026,.044);
        for (const x of [-.23,.23]) rod(pedestal,steel,[0,.355,0],[x,.345,-.14],.014);
        column(pedestal,black,0,.009,0,.414,.018);
      } else {
        mesh(g,diningBack,black,0,0,0);
        for(const x of [-1,1]) {
          rod(g,steel,[x*.29,.45,.24],[x*.34,.87,.26],.018);
          rod(g,steel,[x*.38,.49,-.153],[x*.405,.762,-.139],.015);
        }
        for (const x of [-1,1]) for (const z of [-1,1]) {
          rod(g,steel,[x*.414,.016,z*.425],[x*.266,.444,z*.245],.019,true);
          column(g,black,x*.414,.012,z*.425,.025,.024);
        }
        for (const x of [-.265,.265]) rod(g,darkSteel,[x,.427,-.25],[x,.427,.255],.023);
      }
    }
    function table(g, bar, coffee=false) {
      const topY=coffee?.92:.972, thick=2*(1-topY);
      slab(g,coffee?oak:ivory,0,topY,0,1,thick,1,coffee?.12:.08);
      if(!bar && !coffee)slab(g,oak,0,topY-thick*.42,0,.999,thick*.18,.999,.08);
      slab(g,coffee?darkSteel:panel,0,topY-thick*.62,0,.94,thick*.24,.92);
      if (bar) {
        for(const x of [-.41,.41]) {
          for(const z of [-.38,.38]) box(g,ivory,x,.474,z,.029,.948,.057);
          box(g,panel,x,.024,0,.029,.048,.811);
        }
        for(const z of [-.38,.38]) box(g,panel,0,.907,z,.85,.075,.057);
      } else {
        for(const x of [-1,1]) for (const z of [-1,1]) {
          rod(g,coffee?darkSteel:oak,[x*.43,.006,z*.425],[x*.385,topY-thick/2,z*.35],coffee?.022:.018,true);
        }
        box(g,coffee?oak:panel,0,topY-thick,0,.79,thick,.68);
      }
    }
    function cabinet(g, niche) {
      if (niche) {
        // The opening is centred horizontally, measured from the finished
        // floor and the cabinet front. Its full clear volume stays empty.
        const nw=Math.min(1,niche.w/g.scale.x), nh=Math.min(1,niche.h/g.scale.y);
        const nd=Math.min(1,niche.d/g.scale.z), sideWidth=(1-nw)/2;
        if (sideWidth>0) for(const sign of [-1,1]) {
          const side=new THREE.Group();
          side.position.x=sign*(nw+sideWidth)/2;
          side.scale.x=sideWidth;
          side.userData.width=g.scale.x*sideWidth;
          g.add(side); cabinet(side);
        }
        if (nh<1) {
          const top=Math.min(.076,1-nh);
          box(g,ivory,0,1-top/2,0,nw,top,1);
          if (1-nh>top) box(g,panel,0,(nh+1-top)/2,0,nw,1-nh-top,.985);
        }
        if (nd<1) box(g,panel,0,nh/2,-nd/2,nw,nh,1-nd);
        return;
      }
      box(g,darkSteel,0,.04,-.015,.94,.08,.90);
      box(g,seam,0,.505,-.015,.986,.855,.90);
      const count= g.userData.width>1.4 ? 4 : 2;
      for(let i=0;i<count;i++) {
        const x=(i+.5)/count-.5;
        box(g,panel,x,.50,.457,.982/count,.835,.06);
        box(g,seam,x,.895,.489,.70/count,.012,.012);
      }
      slab(g,ivory,0,.962,0,1,.076,1,.02);
    }
    function binCabinet(g,b,cross){
      const model=root.PlannerModel || (typeof require==='function'?require('./model-export.js'):null);
      g.updateWorldMatrix(true,false);
      for(const part of model.cabinetParts(b)){
        const p=g.worldToLocal(new THREE.Vector3(part.x+part.w/2,part.z+part.h/2,-part.y-part.d/2));
        const width=cross?part.d:part.w, depth=cross?part.w:part.d;
        const w=width/g.scale.x, h=part.h/g.scale.y, d=depth/g.scale.z;
        if(!part.part || part.part==='侧柜'){
          const section=new THREE.Group();
          section.position.set(p.x,p.y-h/2,p.z);section.scale.set(w,h,d);
          section.userData.width=width;g.add(section);cabinet(section);
          continue;
        }
        const mat=cabinetFinishes[part.material] || (part.part.endsWith('台面') || part.part==='上柜体'?ivory:panel);
        box(g,mat,p.x,p.y,p.z,w,h,d);
        if(part.part==='垃圾桶柜门'){
          // A recessed finger pull identifies the single access door beneath the hatch.
          box(g,seam,p.x,p.y+h*.43,p.z+d/2,w*.55,Math.min(.007,h*.02),.001);
        }
      }
    }
    function fridge(g) {
      box(g,darkSteel,0,.035,-.02,.88,.07,.83);
      slab(g,panel,0,.524,-.035,.98,.952,.92,.055);
      slab(g,ivory,0,.373,.428,.986,.636,.135,.065);
      slab(g,ivory,0,.849,.428,.986,.288,.135,.065);
      box(g,seam,-.21,.683,.492,.43,.017,.012);
      for(let i=0;i<6;i++)box(g,black,-.25+i*.098,.047,.423,.062,.014,.019);
      box(g,seam,.349,.375,.497,.017,.22,.004);
      box(g,steel,.31,.898,.498,.13,.019,.004);
    }
    function microwave(g) {
      for(const x of [-.36,.36]) for(const z of [-.34,.34]) column(g,black,x,.035,z,.053,.07);
      slab(g,panel,0,.533,-.012,1,.934,.966,.06);
      box(g,black,-.108,.532,.466,.744,.807,.038);
      box(g,glass,-.108,.531,.488,.62,.61,.018);
      box(g,seam,-.09,.32,.498,.41,.012,.003);
      box(g,panel,.366,.53,.468,.207,.81,.048);
      box(g,inset,.365,.775,.494,.139,.091,.011);
      for(let i=0;i<3;i++)box(g,aqua,.331+i*.026,.776,.499,.015,.026,.002);
      for(let i=0;i<6;i++)box(g,glass,-.35+i*.097,.534,.498,.004,.50,.001);
      for(const y of [.57,.318]) {
        const knob=column(g,steel,.362,y,.491,.059,.018);
        knob.rotation.x=Math.PI/2;
      }
      for(let i=0;i<7;i++) box(g,seam,.351,.999,-.30+i*.052,.174,.002,.012);
    }
    function printer(g) {
      slab(g,black,0,.046,0,.91,.092,.84);
      slab(g,panel,0,.35,-.025,.986,.57,.90,.07);
      slab(g,ivory,0,.51,-.045,1,.30,.89,.055);
      box(g,inset,0,.594,.399,.797,.147,.065);
      slab(g,panel,0,.532,.389,.73,.032,.212);
      slab(g,ivory,0,.778,-.042,.965,.185,.91,.045);
      slab(g,panel,0,.929,-.051,.939,.142,.88,.065);
      box(g,glass,-.326,.846,.424,.18,.068,.033);
      box(g,aqua,-.235,.85,.445,.022,.018,.005);
      box(g,seam,0,.288,.435,.785,.012,.008);
      slab(g,porcelain,0,.558,.405,.57,.007,.157,.007);
      for(let i=0;i<5;i++)box(g,seam,.481,.493,-.18+i*.046,.004,.103,.017);
    }
    function dispenser(g) {
      box(g,darkSteel,0,.025,0,.9,.05,.86);
      slab(g,ivory,0,.513,-.022,.974,.974,.944,.075);
      box(g,glass,0,.68,.443,.783,.466,.067);
      box(g,inset,0,.64,.481,.637,.250,.018);
      for(const [x,m] of [[-.156,red],[.156,aqua]]) {
        box(g,m,x,.817,.484,.083,.027,.015);
        column(g,steel,x,.73,.476,.023,.055);
      }
      slab(g,darkSteel,0,.499,.418,.70,.028,.155);
      for(let i=0;i<4;i++) box(g,seam,0,.512,.397+i*.021,.54,.002,.008);
      box(g,panel,0,.257,.459,.80,.43,.045);
      for(const [x,m] of [[-.05,red],[.05,aqua]])box(g,m,x,.893,.479,.029,.011,.006);
      box(g,seam,0,.457,.483,.36,.011,.005);
    }
    function shelf(g) {
      box(g,oak,0,.49,-.468,.94,.98,.064);
      for (const x of [-.467,.467]) box(g,oak,x,.5,0,.066,1,.99);
      for (const y of [.024,.335,.654,.976]) box(g,oak,0,y,0,.92,.048,1);
    }
    function sofa(g,kind) {
      if(kind==='sofa') {
        slab(g,darkSteel,0,.061,0,.885,.122,.87,.09);
        slab(g,sage,0,.356,0,.984,.51,.978,.095);
        slab(g,sage,0,.794,0,1,.412,1,.14);
      } else slab(g,sage,0,.5,0,1,1,1,.17);
    }

    // Canonical furniture front is +Z. Engine y increases north and is -Z here.
    const yaw={south:0, north:Math.PI, east:Math.PI/2, west:-Math.PI/2};
    const categoryFor = (b) => {
      const match=/^equipment-(\d+)-\d+$/.exec(b.group || '');
      return b.category || (match && params.equipment?.[Number(match[1])-1]?.category);
    };
    // A device remains selectable as one parent. Batch its fasteners, handles
    // and panels per finish; identical stools or dining chairs reuse buffers.
    const copies=new Map();
    function finishItem(group,key) {
      const batches=new Map();
      function collect(child,parentMatrix){
        child.updateMatrix();
        const matrix=new THREE.Matrix4().multiplyMatrices(parentMatrix,child.matrix);
        if(child.isMesh){
          const geometry=child.geometry,mat=child.material;
          if(!batches.has(mat))batches.set(mat,{p:[],n:[],i:[]});
          const batch=batches.get(mat),base=batch.p.length/3;
          const points=geometry.attributes.position,normals=geometry.attributes.normal;
          const normalMatrix=new THREE.Matrix3().getNormalMatrix(matrix),v=new THREE.Vector3();
          for(let i=0;i<points.count;i++){
            v.fromBufferAttribute(points,i).applyMatrix4(matrix);batch.p.push(v.x,v.y,v.z);
            v.fromBufferAttribute(normals,i).applyNormalMatrix(normalMatrix);batch.n.push(v.x,v.y,v.z);
          }
          if(geometry.index)for(const index of geometry.index.array)batch.i.push(base+index);
          else for(let i=0;i<points.count;i++)batch.i.push(base+i);
        }
        for(const sub of child.children)collect(sub,matrix);
      }
      for(const child of group.children)collect(child,new THREE.Matrix4());
      group.clear();
      const parts=[];
      for(const [mat,b] of batches){
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(b.p,3));
        geo.setAttribute('normal',new THREE.Float32BufferAttribute(b.n,3));
        geo.setIndex(b.i);geo.computeBoundingSphere();
        parts.push({geo,mat});
      }
      // Fit all finishes together so the visible seat has the measured outer dimensions.
      if(group.userData.role==='seat'){
        const bounds=new THREE.Box3();
        for(const {geo} of parts){geo.computeBoundingBox();bounds.union(geo.boundingBox);}
        const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
        for(const {geo} of parts){
          geo.translate(-center.x,-bounds.min.y,-center.z);
          geo.scale(1/size.x,1/size.y,1/size.z);
        }
      }
      copies.set(key,parts);
    }
    for (const b of layout.boxes || []) {
      const equipment=b.kind==='equipment';
      if (!equipment && !['sofa','sofaBack','sofaArm','table','shelf'].includes(b.kind)) continue;
      if(equipment && b.role==='seat' && !b.diningChairType && b.wheelDiameter>0)continue;
      const g=new THREE.Group();
      const side=b.front || (b.d>b.w && !equipment?'east':'south');
      const cross=side==='east'||side==='west';
      g.position.set(b.x+b.w/2,b.z,-b.y-b.d/2);
      g.rotation.y=yaw[side] || 0;
      g.scale.set(cross?b.d:b.w,b.h,cross?b.w:b.d);
      g.name=b.name || b.kind;
      g.userData={layoutGroup:b.group,layoutKind:b.kind,role:b.role,placement:b.placement,
        width:g.scale.x,supportGroup:b.supportGroup,visualProxy:true};
      if(b.wasteBin)g.userData.wasteBin=b.wasteBin;
      if(b.diningChairType)Object.assign(g.userData,{diningChairType:b.diningChairType,heightAdjustable:!!b.heightAdjustable,
        facing:b.facing,dimensionsMetres:{width:g.scale.x,depth:g.scale.z,height:g.scale.y}});
      lounge.add(g);
      const category=categoryFor(b),name=b.name || '';
      const key=JSON.stringify([b.kind,b.role,b.diningChairType,category,name,b.placement,g.scale.toArray(),b.niche,b.wasteBin && [b.front,b.wasteBin]]);
      if(!copies.has(key)){
        if(b.kind.startsWith('sofa'))sofa(g,b.kind);
        else if(b.kind==='shelf')shelf(g);
        else if(b.kind==='table')table(g,false,true);
        else if(b.role==='table')table(g,/吧|bar/i.test(name));
        else if(b.role==='seat')chair(g,b.diningChairType?b.diningChairType==='small':/凳|高脚|吧椅|stool/i.test(name));
        else if(b.wasteBin?.opening)binCabinet(g,b,cross);
        else if(b.placement==='counter' || category==='serviceCounter')cabinet(g,b.niche);
        else if(category==='microwave' || /微波|microwave/i.test(name))microwave(g);
        else if(category==='printer' || /打印|printer/i.test(name))printer(g);
        else if(category==='fridge' || /冰箱|冷藏|fridge|refrigerator/i.test(name))fridge(g);
        else if(category==='water' || /饮水|饮用水|净水|dispenser/i.test(name))dispenser(g);
        else slab(g,panel,0,.5,0,1,1,1,.03);
        finishItem(g,key);
      }
      for(const {geo,mat} of copies.get(key)){
        const part=new THREE.Mesh(geo,mat);part.name=mat.name;
        part.castShadow=part.receiveShadow=true;g.add(part);
      }
    }
    return lounge;
  }
  root.PlannerLoungeAssets = Object.freeze({build});
  if (typeof module !== 'undefined' && module.exports) module.exports=root.PlannerLoungeAssets;
})(typeof globalThis !== 'undefined' ? globalThis : window);
