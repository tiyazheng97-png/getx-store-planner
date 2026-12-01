/* GetX study furniture. Model space uses metres, +Y up and +Z towards the sitter. */
(function (root) {
  'use strict';

  const {cabinetDimensions}=typeof module!=='undefined' && module.exports?require('./chair-motion.js'):root.PlannerChairMotion;

  const directions={north:[0,1],east:[1,0],south:[0,-1],west:[-1,0]};
  const curtainFractions=[.35,.22];
  // Origin at the centre of the desk edge facing the sitter. In model space +Z is behind the chair.
  function seatFrame(desk,chair) {
    const [fx,fy]=directions[desk.facing] || directions.north;
    const width=fx ? desk.d : desk.w, depth=fx ? desk.w : desk.d;
    const x=desk.x+(desk.w-fx*depth)/2, y=desk.y+(desk.d-fy*depth)/2;
    const frame={fx,fy,x,y,width,depth,yaw:Math.atan2(-fx,fy)};
    if (chair) {
      frame.chairW=fx ? chair.d : chair.w;
      frame.clearChairW=Math.max(frame.chairW,chair.wheelDiameter||0)+2*(desk.chairSideClearance||0);
      frame.chairD=fx ? chair.w : chair.d;
      frame.occupied=(x-chair.x-chair.w/2)*fx+(y-chair.y-chair.d/2)*fy+frame.chairD/2;
    }
    return frame;
  }
  // Clockwise from the sitter's left-front corner to the back wall and back to the right-front corner.
  function outline(type,desk,chair) {
    const f=seatFrame(desk,chair);
    const {outer,nose}=cabinetDimensions(type,f.width,f.clearChairW,f.occupied,desk,f.depth);
    const half=outer/2;
    return [[-half,nose],[-half,-f.depth],[half,-f.depth],[half,nose]].map(([u,z])=>
      [f.x+f.fy*u-f.fx*z,f.y-f.fx*u-f.fy*z]);
  }
  function envelope(type,desk,chair) {
    const p=outline(type,desk,chair);
    const xs=p.map(v=>v[0]),ys=p.map(v=>v[1]);
    const x=Math.min(...xs),y=Math.min(...ys);
    return {x,y,w:Math.max(...xs)-x,d:Math.max(...ys)-y};
  }
  function curtainSegments(corners) {
    const left=corners[0],right=corners[3];
    const at=f=>[left[0]+(right[0]-left[0])*f,left[1]+(right[1]-left[1])*f];
    return [[left,at(curtainFractions[0])],[at(1-curtainFractions[1]),right]];
  }

  function identify(layout, style = 'mixed') {
    const result = new Map();
    if (!layout || !layout.ok) return result;
    const rooms = layout.zones.filter(zone => zone.kind === 'room');
    const entry = directions[layout.entrance?.side] || directions.south;
    const desks = layout.boxes.filter(box => box.kind === 'desk').map(box => {
      const cx=box.x+box.w/2,cy=box.y+box.d/2;
      const privateDesk = rooms.some(room => cx >= room.x && cx <= room.x + room.w &&
        cy >= room.y && cy <= room.y + room.d);
      return {box, row:Math.round((-cx*entry[0]-cy*entry[1])*1000), across:-cx*entry[1]+cy*entry[0],privateDesk};
    });
    // Previously saved layouts derive their style and seat order from horizontal rows.
    // Measured layouts already have a seat type and stable seat groups in placement order.
    if (!desks.every(d=>['A','B','V','R'].includes(d.box.seatType))) {
      desks.sort((a,b)=>a.row-b.row || a.across-b.across || a.box.group.localeCompare(b.box.group));
    }
    const planned=new Map();
    for(const block of layout.seatBlocks || [])for(const group of block.seatGroups)planned.set(group,block.type);
    const counts = {A:0, B:0, V:0, R:0};
    for (const {box,privateDesk} of desks) {
      const type = ['A','B','V','R'].includes(box.seatType) ? box.seatType :
        privateDesk ? 'R' : planned.get(box.group) || (['A','B','V'].includes(style) ? style : 'B');
      counts[type]++;
      const label = box.seatLabel || type + String(counts[type]).padStart(2,'0');
      result.set(box.group, {style:type,label,facing:box.facing || 'north',...(box.bookingId && {bookingId:box.bookingId})});
    }
    return result;
  }

  const curtainsBySeat=new WeakMap(),chairsBySeat=new WeakMap();
  function tuck(mesh,rest,amount){
    const x=rest.x+rest.dx*amount,z=rest.z+rest.dz*amount;
    if(mesh.isInstancedMesh){
      const m=mesh.instanceMatrix.array,i=rest.index*16;
      m[i+12]=x;m[i+14]=z;mesh.instanceMatrix.needsUpdate=true;
    }else{mesh.position.x=x;mesh.position.z=z;}
  }
  function setCurtain(group,seatId,openness){
    const parts=curtainsBySeat.get(group)?.get(seatId);
    if(!parts || !Number.isFinite(openness))return false;
    const amount=1-Math.max(0,Math.min(1,openness));
    for(const mesh of parts)mesh.morphTargetInfluences[0]=amount;
    for(const {mesh,rest} of chairsBySeat.get(group)?.get(seatId) || [])tuck(mesh,rest,amount);
    return true;
  }
  function restoreCurtains(exportModel){
    exportModel?.traverse(mesh=>{
      if(mesh.userData.curtainSeat && mesh.morphTargetInfluences)mesh.morphTargetInfluences[0]=0;
      for(const rest of mesh.userData.tuckedChair || [])tuck(mesh,rest,0);
    });
  }
  // The frame and the five-star base have different measured dimensions. The
  // narrow lift column joins them halfway below the seat, clear of the arms and feet.
  function fitChairMeasurements(parts,w,d,seatH,wheelDiameter){
    const split=seatH*.5;
    let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity,radius=0;
    for(const {g} of parts){
      const p=g.getAttribute('position');
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),z=p.getZ(i);
        if(p.getY(i)<split){radius=Math.max(radius,Math.hypot(x,z));continue;}
        x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);
      }
    }
    if(!(radius>0 && x1>x0 && z1>z0))return;
    const foot=wheelDiameter/(2*radius),sx=w/(x1-x0),sz=d/(z1-z0),cx=(x0+x1)/2,cz=(z0+z1)/2;
    for(const {g} of parts){
      const p=g.getAttribute('position'),n=g.getAttribute('normal');
      for(let i=0;i<p.count;i++){
        const base=p.getY(i)<split,kx=base?foot:sx,kz=base?foot:sz;
        p.setX(i,(p.getX(i)-(base?0:cx))*kx);
        p.setZ(i,(p.getZ(i)-(base?0:cz))*kz);
        const nx=n.getX(i)/kx,ny=n.getY(i),nz=n.getZ(i)/kz,length=Math.hypot(nx,ny,nz)||1;
        n.setXYZ(i,nx/length,ny/length,nz/length);
      }
      g.computeBoundingBox();g.computeBoundingSphere();
    }
  }
  function build(T, layout, params, style = 'mixed') {
    const group = new T.Group();
    group.name = '自习桌椅';
    const curtainSeats=new Map(),chairSeats=new Map();
    curtainsBySeat.set(group,curtainSeats);chairsBySeat.set(group,chairSeats);
    if (!layout || !layout.ok) return group;
    const { boxes } = layout;
    const seatInfo = identify(layout,style);
    const bySeat = new Map();
    for (const b of boxes) {
      if (b.kind !== 'desk' && b.kind !== 'chair' && b.kind !== 'chairBack') continue;
      if (!bySeat.has(b.group)) bySeat.set(b.group, {});
      bySeat.get(b.group)[b.kind] = b;
    }
    const legacySwivelChairs=boxes.filter(b=>b.kind==='equipment' && b.role==='seat' && !b.diningChairType && b.wheelDiameter>0);
    if(!bySeat.size && !legacySwivelChairs.length)return group;
    const largeFloor = bySeat.size > 120;
    const materials = {};
    const material = (key, color, roughness, metalness = 0, options = {}) => {
      materials[key] = new T.MeshStandardMaterial({color, roughness, metalness, ...options});
      materials[key].name = key;
    };
    material('Porcelain laminate', 0xf5f4ee, .46);
    material('ABS edge', 0xe5e3d9, .42);
    material('Housing white', 0xdad8ce, .4);
    material('Salt chair frame', 0xd0d1c9, .45);
    material('Alloy', 0x8f918f, .31, .58);
    material('Graphite', 0x303435, .62);
    material('Lumbar webbing', 0xaf3440, .9, 0, {side:T.DoubleSide});
    material('Linen curtain', 0xf4f1eb, .92, 0, {side:T.DoubleSide});
    material('Curtain hem', 0xe0ded8, .92, 0, {side:T.DoubleSide});
    material('VIP arch reveal', 0xd2d2cc, .55);
    material('Cabinet interior', 0xe4e2db, .67);
    material('Work light diffuser', 0xfff5dd, .46, 0, {emissive:0xffe1b2,emissiveIntensity:.72});
    material('LED diffuser', 0xfffff4, .27, 0, {emissive:0xffe9bc,emissiveIntensity:.24});
    material('Ivory engraving', 0xf8f6ee, .75);
    // A woven diffuse map gives the mesh a consistent scale from every camera distance.
    const pixels = new Uint8Array(64*64*4);
    for (let y=0;y<64;y++) for (let x=0;x<64;x++) {
      const ix=(y*64+x)*4, odd=((x>>2)+(y>>2))%2;
      const thread=(odd?x:y)%4, cross=(odd?y:x)%4;
      const shade=[195,239,220,153][thread]-(cross===3?26:0);
      pixels.set([shade,shade,Math.max(0,shade-3),255],ix);
    }
    const weave = new T.DataTexture(pixels,64,64);
    weave.name='Woven back and seat';
    weave.wrapS=weave.wrapT=T.RepeatWrapping;
    weave.magFilter=T.LinearFilter;
    weave.generateMipmaps=true;
    if (T.LinearMipmapLinearFilter) weave.minFilter=T.LinearMipmapLinearFilter;
    if (T.SRGBColorSpace) weave.colorSpace=T.SRGBColorSpace;
    weave.needsUpdate=true;
    materials['Lumbar webbing'].map=weave;
    material('Stone grey mesh', 0xb3b4ae, .91, 0, {map:weave,side:T.DoubleSide});

    const porcelain='Porcelain laminate', trim='ABS edge', frame='Salt chair frame', black='Graphite', alloy='Alloy';
    const fabric='Stone grey mesh', red='Lumbar webbing', light='LED diffuser';
    const vertex=(x,y,z)=>new T.Vector3(x,y,z);
    const copy=(v)=>vertex(v[0],v[1],v[2]);
    const up=vertex(0,1,0);
    const quad=(ix,a,b,c,d)=>ix.push(a,b,d,b,c,d);
    const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
    const halfPI=Math.PI/2;

    function raw(pos,idx,uv) {
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(uv || new Array(pos.length/3*2).fill(0),2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    }
    function surface(nu,nv,point,uvScale=1) {
      const p=[], f=[], uv=[];
      for(let j=0;j<=nv;j++) for(let i=0;i<=nu;i++) {
        const u=i/nu,v=j/nv;
        p.push(...point(u,v)); uv.push(u*uvScale,v*uvScale);
        if(i<nu && j<nv) {
          const a=j*(nu+1)+i;
          quad(f,a,a+1,a+nu+2,a+nu+1);
        }
      }
      return raw(p,f,uv);
    }
    // A template merges its finished geometry per material before it is instanced.
    function collector() {
      const batches=new Map();
      function add(mat,g) {
        if (!batches.has(mat)) batches.set(mat,{p:[],n:[],uv:[],i:[]});
        const b=batches.get(mat), base=b.p.length/3;
        const a=g.getAttribute('position'), n=g.getAttribute('normal'), uv=g.getAttribute('uv');
        const target=g.morphAttributes.position?.[0],normals=g.morphAttributes.normal?.[0];
        if(target && !b.mp){b.mp=b.p.slice();b.mn=b.n.slice();}
        for(let i=0;i<a.count;i++) {
          b.p.push(a.getX(i),a.getY(i),a.getZ(i));
          b.n.push(n.getX(i),n.getY(i),n.getZ(i));
          b.uv.push(uv?uv.getX(i):0,uv?uv.getY(i):0);
          if(b.mp){
            const p2=target||a,n2=normals||n;
            b.mp.push(p2.getX(i),p2.getY(i),p2.getZ(i));b.mn.push(n2.getX(i),n2.getY(i),n2.getZ(i));
          }
        }
        if(g.index) for(let i=0;i<g.index.count;i++) b.i.push(base+g.index.getX(i));
        else for(let i=0;i<a.count;i++) b.i.push(base+i);
        g.dispose();
      }
      function finish() {
        return Array.from(batches,([mat,b])=>{
          const g=new T.BufferGeometry();
          g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
          g.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));
          g.setAttribute('uv',new T.Float32BufferAttribute(b.uv,2));
          g.setIndex(b.i);
          if(b.mp){
            g.morphAttributes.position=[new T.Float32BufferAttribute(b.mp,3)];
            g.morphAttributes.position[0].name='Closed';
            g.morphAttributes.normal=[new T.Float32BufferAttribute(b.mn,3)];
          }
          g.computeBoundingBox(); g.computeBoundingSphere();
          return {mat,g};
        });
      }
      return {add,finish};
    }
    function box(c,mat,x,y,z,w,h,d) {
      const g=new T.BoxGeometry(w,h,d);
      g.translate(x,y,z); c.add(mat,g);
    }
    function cylinder(c,mat,a,b,r1,r2,n=10) {
      const from=copy(a),to=copy(b),dir=to.clone().sub(from);
      const g=new T.CylinderGeometry(r2,r1,dir.length(),n);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,dir.normalize()));
      const p=from.add(to).multiplyScalar(.5);
      g.translate(p.x,p.y,p.z); c.add(mat,g);
    }
    function ellipsoid(c,mat,x,y,z,w,h,d) {
      const g=new T.SphereGeometry(1,14,8);
      g.scale(w/2,h/2,d/2); g.translate(x,y,z); c.add(mat,g);
    }
    function roundRect(w,h,r) {
      const s = new T.Shape(), l=-w/2, b=-h/2, a=w/2,t=h/2;
      r=clamp(r,0,Math.min(w,h)/2);
      s.moveTo(l+r,b);s.lineTo(a-r,b);s.quadraticCurveTo(a,b,a,b+r);
      s.lineTo(a,t-r);s.quadraticCurveTo(a,t,a-r,t);s.lineTo(l+r,t);
      s.quadraticCurveTo(l,t,l,t-r);s.lineTo(l,b+r);s.quadraticCurveTo(l,b,l+r,b);
      s.closePath();return s;
    }
    function sheet(c,mat,s,thick,axis,x,y,z) {
      const g=new T.ExtrudeGeometry(s,{depth:thick,bevelEnabled:false,curveSegments:7});
      g.translate(0,0,-thick/2);
      if(axis==='top') g.rotateX(-halfPI);
      if(axis==='side') g.rotateY(-halfPI);
      g.translate(x,y,z); c.add(mat,g);
    }
    function slab(c,mat,w,d,t,x,y,z,r=.012) {
      sheet(c,mat,roundRect(w,d,r),t,'top',x,y,z);
    }
    // Smooth variable-section tubes for the chair's molded wishbone and base.
    // The projected world-up vector controls the flatter side of each spoke.
    function sweep(c,mat,points,vertical,side,segments=8) {
      const path=[];
      const subdivisions=largeFloor?2:4;
      const coords=points.map(copy);
      for(let i=0;i+1<coords.length;i++) {
        const a=coords[Math.max(0,i-1)],b=coords[i],d=coords[i+1],e=coords[Math.min(coords.length-1,i+2)];
        for(let j=0;j<subdivisions;j++) {
          const t=j/subdivisions,t2=t*t,t3=t2*t;
          const v=vertex(0,0,0);
          for(const k of ['x','y','z']) v[k]=.5*((2*b[k])+(-a[k]+d[k])*t+(2*a[k]-5*b[k]+4*d[k]-e[k])*t2+(-a[k]+3*b[k]-3*d[k]+e[k])*t3);
          path.push(v);
        }
      }
      path.push(coords[coords.length-1]);
      const pos=[],ind=[];
      for(let i=0;i<path.length;i++) {
        const t=path[Math.min(i+1,path.length-1)].clone().sub(path[Math.max(0,i-1)]).normalize();
        const ref=Math.abs(t.y)>.9?vertex(0,0,1):up;
        const lateral=ref.clone().cross(t).normalize(),normal=t.clone().cross(lateral).normalize();
        const ratio=i/(path.length-1), rv=typeof vertical==='function'?vertical(ratio):vertical,rs=typeof side==='function'?side(ratio):side;
        for(let j=0;j<segments;j++) {
          const angle=j*2*Math.PI/segments;
          const q=path[i].clone().addScaledVector(normal,Math.cos(angle)*rv).addScaledVector(lateral,Math.sin(angle)*rs);
          pos.push(q.x,q.y,q.z);
          if(i+1<path.length) {
            const a=i*segments+j,b=i*segments+(j+1)%segments;
            quad(ind,a,a+segments,b+segments,b);
          }
        }
      }
      for(let j=1;j<segments-1;j++) {
        ind.push(0,j,j+1);
        const off=(path.length-1)*segments;
        ind.push(off,off+j+1,off+j);
      }
      c.add(mat,raw(pos,ind));
    }
    // A rounded outline in physical units, traversed counter-clockwise.
    function rimPoints(w,h,r) {
      const points=[];
      const centers=[[w/2-r,h/2-r],[-w/2+r,h/2-r],[-w/2+r,-h/2+r],[w/2-r,-h/2+r]];
      centers.forEach(([cx,cy],i)=>{
        for(let j=0;j<=5;j++) {
          const a=(i+j/5)*halfPI;
          points.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);
        }
      });
      // Long straight edges also curve out of the XY plane on the finished shell.
      const sampled=[];
      for(let i=0;i<points.length;i++) {
        const a=points[i], b=points[(i+1)%points.length];
        const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(Math.max(w,h)/(largeFloor?8:12))));
        for(let j=0;j<steps;j++) sampled.push([a[0]+(b[0]-a[0])*j/steps,a[1]+(b[1]-a[1])*j/steps]);
      }
      return sampled;
    }
    // Row by row across a rounded rectangle. A regular interior grid prevents
    // diagonal creases in the highlights of the mesh back and the cushion.
    function fabricPatch(c,w,h,r,point,normal,uvRepeat) {
      const pos=[], norms=[], uv=[], indices=[], columns=largeFloor?12:18, rows=largeFloor?9:14;
      for(let j=0;j<=rows;j++) {
        const v=j/rows, dy=(v-.5)*h;
        const cut=Math.max(0,Math.abs(dy)-h/2+r);
        const half=w/2-r+Math.sqrt(Math.max(0,r*r-cut*cut));
        for(let i=0;i<=columns;i++) {
          const x=(2*i/columns-1)*half;
          pos.push(...point(x,dy));
          const n=normal(x,dy).normalize();
          norms.push(n.x,n.y,n.z);
          uv.push((.5+x/w)*uvRepeat,(.5+dy/h)*uvRepeat*h/w);
          const a=j*(columns+1)+i;
          if(i<columns && j<rows) quad(indices,a,a+1,a+columns+2,a+columns+1);
        }
      }
      const geometry=raw(pos,indices,uv);
      geometry.setAttribute('normal',new T.Float32BufferAttribute(norms,3));
      c.add(fabric,geometry);
    }
    function seatCushion(c,w,d,seatH,t) {
      const r=Math.min(w,d)*.20;
      const crown=(x,z)=>seatH-t*(.05+.25*(2*x/w)**4+.28*(2*z/d)**6+.08*(1-(2*x/w)**2));
      fabricPatch(c,w,d,r,(x,v)=>[x,crown(x,-v),-v],(x,v)=>{
        const z=-v, dd=.0001;
        return vertex((crown(x-dd,z)-crown(x+dd,z))/(2*dd),1,(crown(x,z-dd)-crown(x,z+dd))/(2*dd));
      },3.8);
      // The rolled front and lower seam follow the cushion outline.
      const ring=rimPoints(w,d,r),p=[],ix=[],uv=[],n=ring.length;
      const bands=[[.94,.80],[.99,.64],[1,.27],[1,0]];
      for(const [k,[scale,drop]] of bands.entries()) ring.forEach(([x,z],j)=>{
        p.push(x*scale,crown(x,z)-drop*t,z*scale);
        uv.push((j/n)*10,k*.13);
        if(k+1<bands.length) {const a=k*n+j,b=k*n+(j+1)%n;quad(ix,a,a+n,b+n,b);}
      });
      for(let j=1;j<n-1;j++) ix.push(0,j,j+1);
      c.add(fabric,raw(p,ix,uv));
    }
    function meshBack(c,w,h,y,z,curve,rim) {
      const r=Math.min(w,h)*.22,ring=rimPoints(w,h,r),n=ring.length;
      function point(x,dy) {
        const v=dy/h+.5;
        return [x,y+dy,z+curve*(.25*Math.sin(v*Math.PI)-1.25*(2*x/w)**2+.18*v)];
      }
      fabricPatch(c,w,h,r,point,(x,dy)=>{
        const v=dy/h+.5;
        return vertex(10*curve*x/(w*w),-curve*(.25*Math.PI*Math.cos(v*Math.PI)+.18)/h,1);
      },3.8);
      // A narrow molded perimeter, separate from the tensioned mesh.
      const edgeP=[],edgeI=[],seg=largeFloor?6:8;
      for(let i=0;i<n;i++) {
        const [x,dy]=ring[i],before=ring[(i+n-1)%n],after=ring[(i+1)%n];
        const nx=after[1]-before[1],ny=before[0]-after[0],len=Math.hypot(nx,ny);
        for(let j=0;j<seg;j++) {
          const a=j*2*Math.PI/seg;
          const q=point(x+rim*nx/len*Math.cos(a),dy+rim*ny/len*Math.cos(a));
          edgeP.push(q[0],q[1],q[2]+rim*Math.sin(a)*.8);
          const k=i*seg+j,b=i*seg+(j+1)%seg,next=((i+1)%n)*seg;
          quad(edgeI,k,next+j,next+(j+1)%seg,b);
        }
      }
      c.add(frame,raw(edgeP,edgeI));
    }

    function lumbarBand(c,w,d,seatH,remaining,unit) {
      // A broad tensioned strip follows the lower back, with a narrow rolled hem.
      const position=(u,v)=>{
        const a=2*u-1, halfHeight=Math.min(.030*unit,.08*remaining);
        const middle=seatH+remaining*(.115+.105*a**4);
        return [a*w*.34,middle+(2*v-1)*halfHeight*(1-.13*a*a),
          d*(.472-.135*a*a)-.004*unit*(2*v-1)**2];
      };
      c.add(red,surface(26,5,position,4));
      for(const v of [0,1]) {
        const edge=[];
        for(let i=0;i<=6;i++) edge.push(position(i/6,v));
        sweep(c,red,edge,.0028*unit,.0022*unit,6);
      }
    }
    function armPad(c,x,y,z,w,h,d) {
      // Soft radius on the plan corners and the top/bottom edge.
      const g=new T.SphereGeometry(1,20,12), a=g.getAttribute('position');
      const power=n=>Math.sign(n)*Math.abs(n)**.65;
      for(let i=0;i<a.count;i++) {
        a.setXYZ(i,power(a.getX(i))*w/2,power(a.getY(i))*h/2,power(a.getZ(i))*d/2);
      }
      g.computeVertexNormals();g.translate(x,y,z);c.add(frame,g);
    }
    function chairModel(w,d,h,seatH) {
      const c=collector(), remaining=h-seatH, chassis=Math.min(w,d), unit=Math.min(chassis/.56,h/1.08);
      const casterY=.034*unit, hubY=.14*unit, shoulderY=seatH+.38*remaining;
      // Five sweeping cast-nylon feet with a fork and twin rubber wheels.
      for(let i=0;i<5;i++) {
        const a=i*2*Math.PI/5+.27,dx=Math.cos(a),dz=Math.sin(a),r=chassis*.43;
        const pt=(k,yy)=>[dx*r*k,yy,dz*r*k];
        sweep(c,frame,[pt(.02,hubY),pt(.25,hubY+.004*unit),pt(.68,hubY*.72),pt(1,casterY*1.85)],t=>unit*(.022-.008*t),t=>unit*(.038-.019*t));
        cylinder(c,black,pt(1,casterY*.93),pt(1,casterY*1.97),.014*unit,.012*unit);
        const sx=-dz,sz=dx;
        for(const s of [-1,1]) {
          const wheel=(off)=>[dx*r+sx*off*unit,casterY,dz*r+sz*off*unit];
          cylinder(c,black,wheel(s*.012-.007),wheel(s*.012+.007),casterY*.96,casterY*.96,12);
        }
      }
      cylinder(c,black,[0,hubY*.86,0],[0,seatH*.69,0],.032*unit,.028*unit);
      cylinder(c,alloy,[0,seatH*.64,0],[0,seatH*.85,0],.021*unit,.021*unit);
      ellipsoid(c,black,0,seatH*.85,0,w*.56,unit*.068,d*.48);
      seatCushion(c,w*.86,d*.83,seatH,.065*unit);

      const mainH=remaining*.69,base=seatH+.085*remaining,bz=d*.40,rim=Math.min(w*.025,.015*unit);
      meshBack(c,w*.80,mainH,base+mainH/2,bz,d*.107,rim);
      const headH=remaining*.17,headY=h-headH/2-rim;
      meshBack(c,w*.58,headH,headY,d*.405,d*.095,rim*.92);
      sweep(c,frame,[[0,seatH+.69*remaining,d*.44],[0,seatH+.78*remaining,d*.445],[0,headY-headH*.12,d*.45]],.019*unit,.022*unit);
      // The outer yoke and contrasting red lumbar sling are visible from the aisle.
      const yoke=[[0,seatH-.084*unit,d*.30],[.20*w,seatH-.07*unit,d*.38],[.39*w,seatH+.095*remaining,d*.36],[.40*w,shoulderY,d*.33],[.31*w,shoulderY+.015*unit,d*.37],[0,shoulderY+.026*unit,d*.45]];
      for(const s of [-1,1]) {
        sweep(c,frame,yoke.map(([x,yy,zz])=>[x*s,yy,zz]),.024*unit,.025*unit);
        sweep(c,frame,[[s*w*.32,seatH-.045*unit,d*.01],[s*w*.43,seatH-.015*unit,d*.02],[s*w*.45,seatH+.29*remaining,d*.01]],.018*unit,.021*unit);
        armPad(c,s*w*.440,seatH+.30*remaining,d*.012,w*.115,.032*unit,d*.35);
        // The fork runs from the central mount to the ends of the shoulder rail.
        sweep(c,frame,[[0,seatH+.04*remaining,d*.45],[s*w*.055,seatH+.12*remaining,d*.46],
          [s*w*.18,seatH+.26*remaining,d*.435],[s*w*.29,shoulderY,d*.38]],
          t=>unit*(.016-.005*t),t=>unit*(.023-.009*t));
      }
      lumbarBand(c,w,d,seatH,remaining,unit);
      sweep(c,frame,[[0,seatH*.78,d*.085],[0,seatH*.76,d*.31],[0,seatH+.085*remaining,d*.44],[0,seatH+.16*remaining,d*.455]],.027*unit,.044*unit);
      return c.finish();
    }
    function outlet(c,w,h,z) {
      const scale=Math.min(w/.95,h/.65,1);
      const width=.132*scale, height=.066*scale,x=w*.20,yy=h+.095*scale;
      sheet(c,'Housing white',roundRect(width,height,.006*scale),.006*scale,'front',x,yy,z);
      // Two universal socket faces including angled earth contacts.
      for(const side of [-1,1]) {
        const mid=x+side*width*.235;
        for(const s of [-1,1]) {
          const g=new T.BoxGeometry(.0035*scale,.010*scale,.001);
          g.rotateZ(s*.34); g.translate(mid+s*.009*scale,yy-.006*scale,z+.0038*scale); c.add(black,g);
          box(c,black,mid+s*.010*scale,yy+.011*scale,z+.004*scale,.003*scale,.008*scale,.001);
        }
        box(c,black,mid,yy+.002*scale,z+.0043*scale,.003*scale,.008*scale,.001);
      }
    }
    function lamp(c,w,d,h,freeHeight,sideMounted=false) {
      const height=Math.min(.40,freeHeight*.82),scale=Math.min(w/.85,d/.52,1);
      const x=w*(sideMounted?-.34:.08),z=-d*.76, y=h+height;
      slab(c,'Housing white',.15*scale,.10*scale,.014*scale,x,h+.007*scale,z,.026*scale);
      cylinder(c,porcelain,[x,h+.011*scale,z],[x,y,z],.009*scale,.008*scale);
      const bar=Math.min(.56,w*.65);
      const arm=x+(sideMounted?bar*.45:0);
      slab(c,porcelain,bar,.038*scale,.018*scale,arm,y,z,.008*scale);
      slab(c,light,bar*.92,.025*scale,.003*scale,arm,y-.009*scale,z,.006*scale);
      cylinder(c,alloy,[x+.044*scale,h+.013*scale,z],[x+.044*scale,h+.015*scale,z],.007*scale,.007*scale);
    }
    function curtains(c,w,frontZ,topH) {
      const hem=.036,drop=topH-hem-.015,track=frontZ-.036;
      for(const side of [-1,1]){
        const spread=w*curtainFractions[side<0?0:1],edge=side*w*.493,folds=side<0?6:4;
        const closedWidth=Math.abs(edge+w*.012)-.003;
        const depth=Math.min(.026,w*.030);
        const pleat=(u,v,closed)=>{
          const wave=2*Math.PI*(folds*u+.045*Math.sin(Math.PI*v)*Math.sin(2*Math.PI*u));
          const cascade=closed?1:.85+.15*(1-v)**1.7;
          return [edge-side*(.004+(closed?closedWidth:spread)*u*cascade),
            hem+drop*v+.012*(1-v)**7*(.5+.5*Math.cos(wave)),
            track+depth*(closed?.62:.93)*Math.sin(wave)+depth*.21*Math.sin(Math.PI*v)+(closed?.022*u:0)];
        };
        const addMorph=(material,make)=>{
          const open=make(false),closed=make(true);
          open.morphAttributes.position=[closed.getAttribute('position')];
          open.morphAttributes.normal=[closed.getAttribute('normal')];
          c.add(material,open);closed.dispose();
        };
        addMorph('Linen curtain',closed=>surface(folds*9,12,(u,v)=>pleat(u,v,closed)));
        addMorph('Curtain hem',closed=>surface(folds*9,1,(u,v)=>{
          const p=pleat(u,.02+.008*v,closed);p[2]+=.0012;return p;
        }));
        for(let k=0;k<=folds;k++){
          addMorph('Curtain hem',closed=>{
            const [x,y,z]=pleat(k/folds,1,closed),g=new T.BoxGeometry(.008,topH-y,.004);
            g.translate(x,(y+topH)/2,z);return g;
          });
        }
      }
      box(c,'Alloy',0,topH,track,w*.99,.014,.022);
    }
    function archShape(half,openHalf,base,spring,apex,top) {
      // One continuous solid fascia. Two cubic quadrants describe a true
      // elliptical intrados; the opening reaches the floor at both jambs.
      const s=new T.Shape(),rise=apex-spring,k=.55228475;
      s.moveTo(-half,base);s.lineTo(-openHalf,base);s.lineTo(-openHalf,spring);
      s.bezierCurveTo(-openHalf,spring+k*rise,-k*openHalf,apex,0,apex);
      s.bezierCurveTo(k*openHalf,apex,openHalf,spring+k*rise,openHalf,spring);
      s.lineTo(openHalf,base);s.lineTo(half,base);s.lineTo(half,top);s.lineTo(-half,top);s.closePath();
      return s;
    }
    function upperCabinet(c,w,d,h,ceiling,wallFront) {
      const depth=Math.min(d*.44,.36),thick=Math.min(.018,w*.024),back=-d+thick;
      const bottom=h+Math.min(.60,(ceiling-h)*.48);
      const high=Math.min(.33,ceiling-bottom-.035);
      if(high<.065)return;
      const inner=w-.006,front=back+depth,mid=bottom+high/2;
      box(c,'Cabinet interior',0,mid,back+thick/2,inner,high,thick);
      for(const side of [-1,1])box(c,porcelain,side*(inner-thick)/2,mid,back+depth/2,thick,high,depth);
      for(const y of [bottom, bottom+high-thick])slab(c,porcelain,inner,depth,thick,0,y+thick/2,back+depth/2,.003);
      const divider=-inner*.04;
      box(c,porcelain,divider,mid,back+depth/2,thick,high-2*thick,depth);
      const width=inner*.46-thick*1.8,center=-inner/2+thick+width/2;
      box(c,'VIP arch reveal',center,mid,front-.014,width+.005,high-thick*.3,.014);
      box(c,porcelain,center,mid,front-.002,width,high-thick*.55,.012);
      const lockX=divider-Math.min(.035,width*.13),lockY=mid+high*.06;
      cylinder(c,alloy,[lockX,lockY,front+.004],[lockX,lockY,front+.009],.009,.009,10);
      box(c,black,lockX,lockY,front+.0095,.0025,.007,.001);
      const ledLength=inner*.91;
      box(c,trim,0,bottom-.009,front-.013,ledLength,.018,.029);
      const diffuser=new T.BoxGeometry(ledLength*.985,.009,.019);
      diffuser.rotateX(-.55);diffuser.translate(0,bottom-.016,front-.001);
      c.add('Work light diffuser',diffuser);
      // A baked wall wash represents the reflected task light without a
      // separate shadow-casting point light for every cabin in a large store.
      if(!materials['Reflected task light']){
        const size=64,data=new Uint8Array(size*size*4);
        for(let y=0;y<size;y++)for(let x=0;x<size;x++){
          const u=(x+.5)/size,v=(y+.5)/size;
          const light=(1-Math.exp(-12*Math.min(u,1-u)))*(.10+.9*Math.exp(-2.0*(1-v)**2));
          const value=Math.round(255*light);data.set([value,value,value,255],(y*size+x)*4);
        }
        const glow=new T.DataTexture(data,size,size);glow.name='Under-cabinet light falloff';
        glow.magFilter=glow.minFilter=T.LinearFilter;glow.needsUpdate=true;
        material('Reflected task light',0xf0eee7,.65,0,{emissive:0xffdb9f,emissiveIntensity:.39,emissiveMap:glow});
      }
      c.add('Reflected task light',surface(1,1,(u,v)=>[(u-.5)*(inner-.003),h+.004+(bottom-h-.009)*v,wallFront+.001]));

    }
    function cabinetModel(type,w,d,h,profile,ceiling,desk) {
      const c=collector();
      const {thick,outer,nose}=profile;
      const free=Math.max(.06,ceiling-h-.025);
      const topT=Math.min(.035,h*.06);
      // The top of the laminate matches the desk height in the engine.
      slab(c,trim,w,d,topT-.002,0,h-(topT+.002)/2,-d/2,.006);
      slab(c,porcelain,w-.001,d-.001,.002,0,h-.001,-d/2,.005);
      const rear=-d+thick/2;
      let label;
      if(type==='V') {
        const frontZ=nose, height=desk.boothHeight ?? Math.min(ceiling-.012,Math.max(h+.74,2.08));
        const span=frontZ+d,width=outer,half=width/2,fasciaT=Math.min(.048,width*.055);
        const openHalf=half-thick,apex=height-Math.min(.082,height*.055);
        const spring=apex-Math.min(width*.32,height*.20), backZ=-d+thick/2;
        box(c,porcelain,0,height/2,backZ,width,height,thick);
        for(const s of [-1,1])box(c,porcelain,s*(half-thick/2),height/2,(frontZ-d)/2,thick,height,span);
        sheet(c,'VIP arch reveal',archShape(half,openHalf-.006,0,spring-.004,apex-.006,height),
          fasciaT,'front',0,0,frontZ-fasciaT*.84);
        sheet(c,porcelain,archShape(half,openHalf,0,spring,apex,height),fasciaT*.55,'front',0,0,frontZ-fasciaT*.30);
        const canopy=Math.min(span*.38,d*.77);
        slab(c,porcelain,width,canopy,thick,0,height-thick/2,-d+canopy/2);
        box(c,trim,0,height-.021,frontZ-.079,width-.03,.042,.080);
        curtains(c,openHalf*2,frontZ,height-.046);
        upperCabinet(c,w,d,h,height,backZ+thick/2);
        outlet(c,w,h,backZ+thick/2+.004);
        const pw=Math.min(.146,w*.20);
        label={axis:'front',x:-half+pw*.64,y:height-.048,z:frontZ-.0003,width:pw,height:Math.min(.058,height*.030),ink:black};
      } else if(type==='R'){
        // The room walls provide privacy. An open-legged writing desk keeps
        // the separate room from looking like another nested panelled booth.
        const rail=Math.min(.035,w*.045,d*.07),leg=Math.min(.045,w*.075,d*.12),under=h-topT;
        if(desk.heightAdjustable){
          for(const side of [-1,1]){
            const x=side*(w/2-.10),mid=-d/2;
            slab(c,trim,.07,d*.83,.028,x,.014,mid);
            box(c,'Housing white',x,under*.34,mid,.07,under*.68,.085);
            box(c,alloy,x,under*.82,mid,.054,under*.36,.068);
          }
          box(c,trim,0,under-rail/2,-d/2,w-.15,rail,rail);
        }else{
          for(const sx of [-1,1])for(const sz of [-1,1]){
            const x=sx*(w/2-leg*.74),z=-d/2+sz*(d/2-leg*.74);
            box(c,'Housing white',x,under/2,z,leg,under,leg);
          }
          box(c,trim,0,under-rail/2,-d+rail,w-leg*2,rail,rail);
        }
        const pw=Math.min(.13,w*.20),ph=Math.min(.066,h*.12),x=-w*.29,z=-d*.77;
        box(c,black,x,h+ph/2,z,pw,ph,.012);
        label={axis:'front',x,y:h+ph/2,z:z+.0066,width:pw*.86,height:ph*.66,ink:'Ivory engraving'};
        lamp(c,w,d,h,free);
      } else {
        const high=type==='B';
        const panelRise=high ? .57 : desk.panelDepth ? .29 : .145;
        const rise=Math.min(free,panelRise), maxY=h+rise;
        const line=new T.Shape();
        line.moveTo(-d,0);line.lineTo(nose,0);
        if(high) {
          // Tall at the bookshelf, the end panel slopes down towards the aisle.
          line.lineTo(nose,h+rise*.39);
          line.lineTo(-d*.56,maxY); line.lineTo(-d,maxY);
        } else {
          const topFront=h+rise*.46,rad=Math.min(.065,d*.13,rise*.35);
          line.lineTo(nose,topFront-rad);
          line.quadraticCurveTo(nose,topFront,nose-rad,topFront);
          line.lineTo(-d*.56,maxY-rad*.2);
          line.quadraticCurveTo(-d*.66,maxY,-d*.72,maxY);
          line.lineTo(-d,maxY);
        }
        line.closePath();
        for(const s of [-1,1]) sheet(c,porcelain,line,thick,'side',s*(outer/2-thick/2),0,0);
        const backLow=high?h*.21:h-topT-.07, backTop=high?maxY:h+rise*.72;
        box(c,porcelain,0,(backTop+backLow)/2,rear,outer-2*thick,backTop-backLow,thick);
        if(high)outlet(c,w,h,rear+thick/2+.004);
        if(high) {
          const shelfY=h+rise*.63,sd=d*.38,shelfT=Math.min(.027,rise*.09);
          slab(c,porcelain,outer-2*thick,sd,shelfT,0,shelfY,-d+sd/2,.004);
          const nosing=rise*.11;
          box(c,trim,0,shelfY-nosing/2,-d+sd-.013,outer-2*thick,nosing,.016);
          slab(c,light,w*.85,.014,.003,0,shelfY-nosing*.35,-d+sd*.79);
        } else {
          lamp(c,w,d,h,free,desk.panelDepth>0);
        }
        const ph=Math.min(.063,rise*.23), pw=Math.min(.127,d*.31);
        if(high || desk.panelDepth>0) {
          const xx=-outer/2+thick+.002, yy=maxY-ph*.69, zz=-d*.72;
          box(c,black,xx,yy,zz,.003,ph,pw);
          label={axis:'side',x:xx+.0017,y:yy,z:zz,width:pw*.86,height:ph*.68,ink:'Ivory engraving'};
        } else {
          const xx=-w*.32,yy=backTop-ph*.75,zz=rear+thick/2+.002;
          box(c,black,xx,yy,zz,pw,ph,.0025);
          label={axis:'front',x:xx,y:yy,z:zz+.0016,width:pw*.86,height:ph*.68,ink:'Ivory engraving'};
        }
      }
      return {parts:c.finish(),label};
    }
    const glyphs={
      '0':[[[.2,0],[.78,0],[1,.16],[1,.83],[.78,1],[.2,1],[0,.83],[0,.16],[.2,0]]],
      '1':[[[.18,.79],[.52,1],[.52,0]],[[.17,0],[.87,0]]],
      '2':[[[0,.76],[.17,.96],[.74,1],[1,.82],[.97,.64],[0,.06],[0,0],[1,0]]],
      '3':[[[.03,.9],[.24,1],[.78,.98],[1,.81],[.94,.64],[.58,.52],[.29,.5],[.7,.49],[.99,.34],[.98,.16],[.78,0],[.24,0],[0,.1]]],
      '4':[[[.78,0],[.78,1],[.65,.99],[0,.31],[1,.31]]],
      '5':[[[.96,1],[.09,1],[.03,.52],[.65,.54],[.98,.37],[.98,.15],[.73,0],[.2,0],[.02,.13]]],
      '6':[[[.91,.94],[.63,1],[.18,.87],[0,.57],[.01,.21],[.21,0],[.74,0],[1,.16],[1,.39],[.77,.56],[.29,.56],[.04,.42]]],
      '7':[[[0,1],[1,1],[.37,0]]],
      '8':[[[.23,.49],[0,.66],[0,.85],[.2,1],[.78,1],[1,.84],[1,.66],[.77,.49],[.23,.49],[0,.33],[0,.15],[.23,0],[.78,0],[1,.15],[1,.33],[.77,.49]]],
      '9':[[[.07,.05],[.42,0],[.78,.1],[1,.44],[.98,.8],[.75,1],[.25,1],[0,.84],[0,.63],[.23,.47],[.72,.47],[.97,.62]]],
      A:[[[0,0],[.45,1],[.55,1],[1,0]],[[.22,.4],[.78,.4]]],
      B:[[[0,0],[0,1],[.66,1],[.91,.88],[.93,.73],[.77,.55],[.1,.53],[.73,.53],[1,.38],[1,.18],[.77,0],[0,0]]],
      S:[[[.97,.89],[.74,1],[.22,.98],[.02,.79],[.08,.6],[.81,.41],[.98,.23],[.87,.05],[.23,0],[0,.13]]],
      I:[[[.1,1],[.9,1]],[[.5,1],[.5,0]],[[.1,0],[.9,0]]],
      P:[[[0,0],[0,1],[.72,1],[.98,.85],[.98,.66],[.73,.51],[0,.51]]],
      '·':[[[.46,.5],[.53,.5]]],
      V:[[[0,1],[.46,0],[.54,0],[1,1]]],
      R:[[[0,0],[0,1],[.69,1],[.96,.86],[.96,.66],[.71,.51],[.08,.51]],[[.56,.51],[1,0]]]
    };
    const inscriptions=new Map();
    function lettering(sign,str,origin,frame) {
      if(!inscriptions.has(sign.ink)) inscriptions.set(sign.ink,{p:[],i:[]});
      const {p,i}=inscriptions.get(sign.ink),advance=Math.min(sign.width/str.length,sign.height*.78);
      const cw=advance*.78,ch=sign.height,first=-advance*str.length/2+advance*.10;
      const add=(x,y)=>{
        const lx=sign.x+(sign.axis==='side'?0:x), lz=sign.z-(sign.axis==='side'?x:0);
        p.push(origin[0]+frame.fy*lx-frame.fx*lz,origin[1]+sign.y+y,origin[2]+frame.fx*lx+frame.fy*lz);
      };
      Array.from(str).forEach((char,j)=>{
        for(const stroke of glyphs[char] || []) for(let k=1;k<stroke.length;k++) {
          const a=stroke[k-1],b=stroke[k],x=first+j*advance+a[0]*cw,y=(a[1]-.5)*ch;
          const dx=(b[0]-a[0])*cw,dy=(b[1]-a[1])*ch,len=Math.hypot(dx,dy);
          if(len<1e-9) continue;
          const pad=ch*.048,ex=dx/len*pad*.62,ey=dy/len*pad*.62,nx=-dy/len*pad,ny=dx/len*pad;
          const v=p.length/3;
          add(x-ex-nx,y-ey-ny);add(x+dx+ex-nx,y+dy+ey-ny);
          add(x+dx+ex+nx,y+dy+ey+ny);add(x-ex+nx,y-ey+ny);quad(i,v,v+1,v+2,v+3);
        }
      });
    }
    const templates=new Map();
    const blender=root.PlannerBlenderAssets?.create(T,root.PlannerBlenderStation,materials);
    function quietChair(parts) {
      return parts.map(({mat,g})=>{
        const finish=/Silver mesh|Stone grey mesh/.test(mat)?'mesh':/Red lumbar|Lumbar webbing/.test(mat)?'support':/Edge binding/.test(mat)?'binding':null;
        if(!finish)return {mat,g};
        const key='VIP chair / '+({mesh:'Pale grey weave',support:'Ivory lumbar support',binding:'Fog grey binding'})[finish];
        if(!materials[key]){
          const m=materials[mat].clone();m.name=key;materials[key]=m;
          if(finish==='mesh'){
            const old=m.map,src=old?.image?.data;
            if(src){
              const data=new Uint8Array(src.length);
              for(let i=0;i<src.length;i+=4){
                const thread=Math.min(238,Math.round(133+src[i]*.47));
                data.set([thread,thread,Math.max(0,thread-3),src[i+3]],i);
              }
              const tex=new T.DataTexture(data,old.image.width,old.image.height);
              tex.name='VIP grey chair weave';tex.wrapS=old.wrapS;tex.wrapT=old.wrapT;
              tex.magFilter=old.magFilter;tex.minFilter=old.minFilter;tex.generateMipmaps=true;tex.colorSpace=T.SRGBColorSpace;
              tex.repeat.copy(old.repeat);tex.needsUpdate=true;m.map=tex;
            }
            m.color.setHex(0xf7f7f2);
          }else{m.color.setHex(finish==='support'?0xe7e7df:0xb7bbb7);m.map=null;}
        }
        return {mat:key,g};
      });
    }
    function placement(key,make,at,id,yaw,shift) {
      if(!templates.has(key)) templates.set(key,{...make(),instances:[]});
      const entry=templates.get(key);entry.instances.push({at,id,yaw,shift});return entry;
    }
    function placeChair(id,chair,width,depth,height,seatH,yaw,shift,legacyVip=false){
      const wheel=Number(chair.wheelDiameter)||0;
      const key=(legacyVip?'chair/V/':'chair/')+[width,depth,height,seatH,wheel].map(v=>v.toFixed(5)).join('/');
      placement(key,()=>{
        // Fit the frame and the caster track separately on the same mesh.
        const w=wheel ? .61 : width,d=wheel ? .60 : depth;
        const parts=blender?.chair(w,d,height,seatH)?.parts || chairModel(w,d,height,seatH);
        if(wheel)fitChairMeasurements(parts,width,depth,seatH,wheel);
        return {parts:legacyVip?quietChair(parts):parts};
      },[chair.x+chair.w/2,0,-(chair.y+chair.d/2)],id,yaw,shift);
    }
    for(const [id,{desk,chair,chairBack}] of bySeat) {
      if(!desk || !chair || !chairBack) continue;
      const frame=seatFrame(desk,chair), seatH=chair.z+chair.h, height=chairBack.z+chairBack.h;
      const {style:type,label}=seatInfo.get(id);
      const {width,depth,chairW,clearChairW,chairD,occupied,yaw}=frame, ceiling=Number(params.height)||3;
      const deskH=desk.z+desk.h,at=[frame.x,0,-frame.y];
      const profile=cabinetDimensions(type,width,clearChairW,occupied,desk,depth);
      const key=[type,width,depth,deskH,profile.outer,profile.nose,profile.thick,desk.panelDepth,desk.boothHeight,desk.heightAdjustable,ceiling]
        .map(v=>typeof v==='number'?v.toFixed(5):v).join('/');
      const authored=type==='B' ? blender : null;
      const model=placement(key,()=>{
        if (authored) {
          const station=authored.desk(width,depth,deskH,profile.outer,profile.nose,ceiling,desk.panelDepth!=null);
          if (station) return station;
        }
        return cabinetModel(type,width,depth,deskH,profile,ceiling,desk);
      },at,id,yaw);
      lettering(model.label,label,at,frame);
      const wheelDiameter=Number(chair.wheelDiameter)||0,legacyVip=type==='V'&&!wheelDiameter;
      // A mobile chair rolls into the space in front of its back-casters before
      // the drawn curtain crosses it. The desk, shell and planning block stay fixed.
      const tuckAmount=desk.boothDepth
        ? Math.max(0,occupied+Math.max(0,wheelDiameter-chairD)/2-profile.nose+.09)
        : Math.min(.115,Math.max(.04,occupied-chairD+.04));
      const shift=type==='V'?[frame.fx*tuckAmount,-frame.fy*tuckAmount]:null;
      placeChair(id,chair,chairW,chairD,height,seatH,yaw,shift,legacyVip);
    }
    for(const chair of legacySwivelChairs){
      const frame=seatFrame(chair);
      placeChair(chair.group,chair,frame.width,frame.depth,chair.h,Math.min(.47,chair.h*.55),frame.yaw);
    }
    function recordTuck(mesh,{at,id,shift},index){
      if(!shift)return;
      const rest={index,x:at[0],z:at[2],dx:shift[0],dz:shift[1]};
      (mesh.userData.tuckedChair ||= []).push(rest);
      if(!chairSeats.has(id))chairSeats.set(id,[]);
      chairSeats.get(id).push({mesh,rest});
    }
    for(const [key,entry] of templates) {
      const {parts,instances}=entry;
      for(const {mat,g} of parts) {
        const name=key.split('/')[0]+' / '+mat;
        const moves=Boolean(g.morphAttributes.position?.length);
        if(T.InstancedMesh && instances.length>1 && !moves) {
          const mesh=new T.InstancedMesh(g,materials[mat],instances.length),transform=new T.Group();
          instances.forEach(({at,yaw},i)=>{
            transform.position.set(...at);transform.rotation.y=yaw;transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);
          });
          mesh.instanceMatrix.needsUpdate=true;
          mesh.name=name;mesh.userData.seatIds=instances.map(v=>v.id);
          instances.forEach((instance,i)=>recordTuck(mesh,instance,i));
          mesh.castShadow=mesh.receiveShadow=true;
          mesh.computeBoundingBox?.();mesh.computeBoundingSphere?.();
          group.add(mesh);
        } else {
          // Covers one-off parts and the legacy mini-program's reduced THREE build.
          for(const instance of instances) {
            const {at,id,yaw}=instance;
            const mesh=new T.Mesh(g,materials[mat]);mesh.position.set(...at);mesh.rotation.y=yaw;
            mesh.name=id+' / '+name;mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);recordTuck(mesh,instance,0);
            if(moves){
              mesh.userData.curtainSeat=id;
              if(!curtainSeats.has(id))curtainSeats.set(id,[]);
              curtainSeats.get(id).push(mesh);
            }
          }
        }
      }
    }
    for(const [mat,{p,i}] of inscriptions) {
      const markings=new T.Mesh(raw(p,i),materials[mat]);
      markings.name='工位编号 / '+mat;
      group.add(markings);
    }
    // Only allocated resources that the scene references survive this build.
    const used=new Set(group.children.map(child=>child.material));
    Object.values(materials).forEach(m=>{ if(!used.has(m)) m.dispose(); });
    if (![...used].some(m=>m.map===weave)) weave.dispose();
    return group;
  }
  root.PlannerStudyAssets=Object.freeze({build,identify,envelope,outline,curtainSegments,seatFrame,setCurtain,restoreCurtains});
  if(typeof module!=='undefined' && module.exports)module.exports=root.PlannerStudyAssets;
})(typeof window==='undefined'?globalThis:window);
