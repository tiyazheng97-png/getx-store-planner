/* Blender's evaluated meshes, expressed in the planner's +Y up, +Z towards the sitter frame. */
(function (root) {
  'use strict';
  const decoded = new WeakMap();
  const pendingImages = new Set();

  function bytes(value) {
    const binary = atob(value);
    const array = new Uint8Array(binary.length);
    for (let i=0; i<array.length; i++) array[i]=binary.charCodeAt(i);
    return array;
  }

  function source(data, kind) {
    if (!data || !Array.isArray(data[kind]) || !data[kind].length) return null;
    if (!decoded.has(data)) decoded.set(data, {});
    const cache=decoded.get(data);
    if (kind in cache) return cache[kind];
    try {
      const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
      const parts=data[kind].map(part=>{
        const p=new Float32Array(bytes(part.positions).buffer);
        const n=new Float32Array(bytes(part.normals).buffer);
        const i=new Uint32Array(bytes(part.indices).buffer);
        const uv=part.uv ? new Float32Array(bytes(part.uv).buffer) : null;
        if (!p.length || p.length%3 || n.length!==p.length || !i.length || i.length%3 ||
          (uv && uv.length!==p.length/3*2) || i.some(index=>index>=p.length/3) ||
          !p.every(Number.isFinite) || !n.every(Number.isFinite) || (uv && !uv.every(Number.isFinite))) {
          throw Error('Invalid Blender vertex data');
        }
        for (let j=0; j<p.length; j+=3) for (let a=0; a<3; a++) {
          min[a]=Math.min(min[a],p[j+a]); max[a]=Math.max(max[a],p[j+a]);
        }
        return {part,p,n,i,uv};
      });
      cache[kind]=max.every((value,index)=>value>min[index]) ? {min,max,parts} : null;
    } catch {
      cache[kind]=null;
    }
    return cache[kind];
  }

  // A two-slope scale preserves the height of the worktop and the chair seat independently.
  const split=(pivot,target,below,above)=>({
    value:x=>target+(x-pivot)*(x<=pivot?below:above),
    slope:x=>x<=pivot?below:above
  });
  const linear=(origin,target,slope)=>split(origin,target,slope,slope);

  function create(T, data, materials) {
    if (!data) return null;
    const textures=new Map();
    function texture(part) {
      if (!part.texture) return null;
      const entry=data.textures?.[part.texture];
      if (!entry) return null;
      const repeat=part.repeat || [1,1], key=JSON.stringify([part.texture,repeat]);
      if (textures.has(key)) return textures.get(key);
      let map;
      if (entry.rgba && entry.width>0 && entry.height>0) {
        let pixels=bytes(entry.rgba);
        const stride=entry.width*4;
        if (pixels.length!==entry.height*stride) return null;
        if (entry.flipY) {
          const flipped=new Uint8Array(pixels.length);
          for (let y=0; y<entry.height; y++) flipped.set(pixels.subarray(y*stride,(y+1)*stride),(entry.height-y-1)*stride);
          pixels=flipped;
        }
        map=new T.DataTexture(pixels,entry.width,entry.height);
      } else {
        const png=typeof entry==='string' ? entry : entry.png;
        if (!png || !root.document) return null;
        const uri=png.startsWith('data:')?png:'data:image/png;base64,'+png;
        let settle;
        const pending=new Promise(resolve=>{settle=resolve;});
        pendingImages.add(pending);
        function finished() {
          pendingImages.delete(pending); settle();
          root.dispatchEvent(new Event('planner-blender-texture'));
        }
        map=new T.TextureLoader().load(uri,finished,undefined,()=>{
          Object.values(materials).forEach(m=>{if (m.map===map) {m.map=null; m.needsUpdate=true;}});
          map.dispose(); finished();
        });
      }
      map.name=part.texture;
      map.wrapS=map.wrapT=T.RepeatWrapping; map.repeat.set(...repeat);
      map.magFilter=T.LinearFilter; map.minFilter=T.LinearMipmapLinearFilter; map.generateMipmaps=true;
      map.colorSpace=T.SRGBColorSpace;
      if (map.isDataTexture) map.needsUpdate=true;
      textures.set(key,map);
      return map;
    }
    function material(kind,part) {
      const key='Blender '+kind+' / '+part.name;
      if (!materials[key]) {
        const [red,green,blue]=part.color || [.7,.7,.7];
        const m=new T.MeshStandardMaterial({
          color:new T.Color().setRGB(red,green,blue),
          roughness:part.roughness??.65, metalness:part.metalness??0,
          side:part.doubleSided?T.DoubleSide:T.FrontSide, alphaTest:part.alphaTest??0
        });
        m.name=key; m.map=texture(part);
        if (Array.isArray(part.emissive)) m.emissive.setRGB(...part.emissive);
        if (Number.isFinite(part.emissiveIntensity)) m.emissiveIntensity=part.emissiveIntensity;
        materials[key]=m;
      }
      return key;
    }
    function fit(kind,model,axes) {
      return model.parts.map(({part,p,n,i,uv})=>{
        const positions=new Float32Array(p.length), normals=new Float32Array(n.length);
        for (let j=0; j<p.length; j+=3) {
          for (let a=0; a<3; a++) {
            positions[j+a]=axes[a].value(p[j+a]);
            normals[j+a]=n[j+a]/axes[a].slope(p[j+a]);
          }
          const length=Math.hypot(normals[j],normals[j+1],normals[j+2]) || 1;
          for (let a=0; a<3; a++) normals[j+a]/=length;
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.BufferAttribute(positions,3));
        g.setAttribute('normal',new T.BufferAttribute(normals,3));
        g.setIndex(new T.BufferAttribute(i,1));
        if (uv) g.setAttribute('uv',new T.BufferAttribute(uv,2));
        return {mat:material(kind,part),g};
      });
    }
    function chair(w,d,h,seatH) {
      const model=source(data,'chair');
      if (!model) return null;
      const {min,max}=model;
      const seat=data.chairReference?.seatHeight;
      const vertical=seat>min[1] && seat<max[1] && h>seatH && seatH>0
        ? split(seat,seatH,seatH/(seat-min[1]),(h-seatH)/(max[1]-seat))
        : linear(min[1],0,h/(max[1]-min[1]));
      const axes=[linear((min[0]+max[0])/2,0,w/(max[0]-min[0])),vertical,
        linear((min[2]+max[2])/2,0,d/(max[2]-min[2]))];
      return {parts:fit('chair',model,axes)};
    }
    function desk(w,d,h,outer,nose,ceiling,measuredPanel=false) {
      const model=source(data,'desk');
      if (!model) return null;
      const {min,max}=model, ref=data.deskReference || {}, sign=data.labelAnchor;
      if (!sign || !['side','front'].includes(sign.axis) ||
          ![sign.x,sign.y,sign.z,sign.width,sign.height].every(Number.isFinite)) return null;
      const rw=ref.width || 1.2, rd=ref.depth || .8, top=ref.top || .75;
      const half=rw/2, extent=Math.max(-min[0],max[0]);
      const inner=w/rw, outside=extent>half+.0001 ? (outer-w)/(2*(extent-half)) : inner;
      const ax={value:x=>Math.abs(x)<=half ? x*inner : Math.sign(x)*(w/2+(Math.abs(x)-half)*outside),
        slope:x=>Math.abs(x)<=half?inner:outside};
      const rise=Math.max(.001,max[1]-top);
      const ay=split(top,h,h/top,Math.max(.001,Math.min(1,(ceiling-h-.025)/rise)));
      const front=ref.front ?? rd/2, sourceBack=Math.min(front-rd,min[2]);
      const depthScale=d/(front-sourceBack);
      if(measuredPanel && (max[2]<=front+.0001 || nose<=0))return null;
      const frontScale=max[2]>front+.0001 ? nose/(max[2]-front) : depthScale;
      const az=split(front,0,depthScale,measuredPanel?frontScale:Math.min(depthScale,frontScale));
      const labelAxis=sign.axis==='side'?az:ax, centre=sign.axis==='side'?sign.z:sign.x;
      const label={axis:sign.axis,x:ax.value(sign.x),y:ay.value(sign.y),z:az.value(sign.z),
        width:labelAxis.value(centre+sign.width/2)-labelAxis.value(centre-sign.width/2),
        height:ay.value(sign.y+sign.height/2)-ay.value(sign.y-sign.height/2),ink:'Ivory engraving'};
      return {parts:fit('desk',model,[ax,ay,az]),label};
    }
    return {desk,chair};
  }
  root.PlannerBlenderAssets=Object.freeze({create,ready:()=>Promise.all([...pendingImages])});
})(typeof window==='undefined'?globalThis:window);
