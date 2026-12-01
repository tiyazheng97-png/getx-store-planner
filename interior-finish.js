// Visible underside of the ceiling for eye-level inspection.
(function(root){
  'use strict';
  function ceiling(T,layout,height,floor,loungeSpec) {
    const group=new T.Group();group.name='室内天花与灯盘';
    const surface=new T.Mesh(floor.clone(),new T.MeshStandardMaterial({
      color:0xe6e4df,side:T.BackSide,roughness:.94,emissive:0xc0c2c6,emissiveIntensity:.25
    }));
    surface.name='天花内表面';surface.position.y=height;group.add(surface);
    const frame=new T.MeshStandardMaterial({color:0xd1d4d0,side:T.BackSide,roughness:.52});
    const panel=new T.MeshStandardMaterial({color:0xf8f7ea,side:T.BackSide,emissive:0xfff1d7,emissiveIntensity:.72});
    const xy=new T.PlaneGeometry(1,1);xy.rotateX(-Math.PI/2);
    const lower=[];
    function lightAt(x,y,h,w,d){
      for(const [mat,inset,drop] of [[frame,0,.015],[panel,.04,.019]]){
        const lamp=new T.Mesh(xy,mat);lamp.scale.set(w-inset,1,d-inset);lamp.position.set(x,h-drop,-y);
        lamp.name='嵌入灯盘';group.add(lamp);
      }
    }
    for(const zone of layout.zones){
      const h=zone.kind==='room'?zone.height:zone.kind==='lounge'?loungeSpec?.height:null;
      if(!(h>0 && h<height-.001))continue;
      const soffit=new T.Mesh(xy,surface.material);
      const x=zone.x+zone.w/2,y=zone.y+zone.d/2;
      soffit.name=zone.kind==='room'?'包间天花':'休息区天花';
      soffit.scale.set(zone.w,1,zone.d);soffit.position.set(x,h,-y);group.add(soffit);
      lightAt(x,y,h,Math.min(1.2,zone.w*.64),Math.min(.6,zone.d*.6));
      lower.push(zone);
    }
    const fp=layout.footprint;
    function inside(x,y){
      let hit=false;
      for(let i=0;i<fp.length;i++){
        const a=fp[i],b=fp[(i+1)%fp.length];
        if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)hit=!hit;
      }
      return hit;
    }
    const xs=fp.map(p=>p.x),ys=fp.map(p=>p.y);
    for(let x=Math.min(...xs)+1.4;x<Math.max(...xs);x+=3.1){
      for(let y=Math.min(...ys)+1.35;y<Math.max(...ys);y+=3.0){
        if(![-.62,.62].every(dx=>[-.33,.33].every(dy=>inside(x+dx,y+dy))))continue;
        if(lower.some(z=>x+.6>z.x&&x-.6<z.x+z.w&&y+.3>z.y&&y-.3<z.y+z.d))continue;
        lightAt(x,y,height,1.20,.60);
      }
    }
    group.visible=false;group.userData.interiorCeiling=true;
    return group;
  }
  root.PlannerInteriorFinish={ceiling};
})(globalThis);
