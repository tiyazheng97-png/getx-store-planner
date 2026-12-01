// Rectify an enclosed ink boundary on a photographed, roughly orthogonal sketch.
// All decisions below operate on pixels. No floor area is inferred from a photo.
(function(root){
'use strict';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+(a.x*b.y-a.y*b.x)/2;},0);
function bounds(p){
  const xs=p.map(a=>a.x),ys=p.map(a=>a.y);
  return {l:Math.min(...xs),r:Math.max(...xs),t:Math.min(...ys),b:Math.max(...ys)};
}
function sumTable(a,w,h){
  const s=new Int32Array((w+1)*(h+1));
  for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++){n+=a[y*w+x];s[(y+1)*(w+1)+x+1]=n+s[y*(w+1)+x+1];}}
  return s;
}
function squareSums(a,w,h,r,apply) {
  const s=sumTable(a,w,h),result=new Uint8Array(w*h);
  for(let y=0;y<h;y++){
    const lo=Math.max(0,y-r),hi=Math.min(h,y+r+1),top=lo*(w+1),bottom=hi*(w+1);
    for(let x=0;x<w;x++){
      const l=Math.max(0,x-r),u=Math.min(w,x+r+1);
      result[y*w+x]=apply(s[bottom+u]-s[bottom+l]-s[top+u]+s[top+l],(u-l)*(hi-lo),y*w+x);
    }
  }
  return result;
}
const dilate=(a,w,h,r)=>squareSums(a,w,h,r,n=>Number(n>0));
const erode=(a,w,h,r)=>squareSums(a,w,h,r,(n,max)=>Number(n===max));
function groups(a,w,h,foreground,keep) {
  const seen=new Uint8Array(a.length),queue=new Int32Array(a.length);
  for(let i=0;i<a.length;i++){
    if(seen[i] || a[i]!==foreground)continue;
    queue[0]=i;seen[i]=1;let n=1,exterior=false;
    for(let k=0;k<n;k++){
      const j=queue[k],x=j%w;
      if(!x || x===w-1 || j<w || j>=w*(h-1))exterior=true;
      if(x>0 && !seen[j-1] && a[j-1]===foreground){seen[j-1]=1;queue[n++]=j-1;}
      if(x<w-1 && !seen[j+1] && a[j+1]===foreground){seen[j+1]=1;queue[n++]=j+1;}
      if(j>=w && !seen[j-w] && a[j-w]===foreground){seen[j-w]=1;queue[n++]=j-w;}
      if(j<w*(h-1) && !seen[j+w] && a[j+w]===foreground){seen[j+w]=1;queue[n++]=j+w;}
    }
    keep(queue,n,exterior);
  }
}
function contour(mask,w,h) {
  const start=mask.indexOf(1);
  if(start<0)return [];
  let x=start%w,y=Math.floor(start/w),d=0;const sx=x,sy=y,p=[];
  const dx=[1,0,-1,0],dy=[0,1,0,-1];
  const rights=[[0,0],[-1,0],[-1,-1],[0,-1]];
  const lefts=[[0,-1],[0,0],[-1,0],[-1,-1]];
  const isOn=(x,y)=>x>=0 && x<w && y>=0 && y<h && mask[y*w+x];
  do{
    p.push({x,y});x+=dx[d];y+=dy[d];
    let next=-1;
    for(const n of [(d+1)%4,d,(d+3)%4]){
      if(isOn(x+rights[n][0],y+rights[n][1]) && !isOn(x+lefts[n][0],y+lefts[n][1])){next=n;break;}
    }
    if(next<0 || p.length>w*h)return [];
    d=next;
  }while(x!==sx || y!==sy || d!==0);
  return p;
}
function simplified(ring,epsilon) {
  const keep=new Set([0]),n=ring.length;
  let far=1;
  for(let i=1;i<n;i++)if(distance(ring[0],ring[i])>distance(ring[0],ring[far]))far=i;
  keep.add(far);
  const stack=[[0,far],[far,n]];
  while(stack.length){
    const [lo,hi]=stack.pop(),a=ring[lo],b=ring[hi%n],dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
    let at=-1,best=epsilon;
    for(let i=lo+1;i<hi;i++){
      const q=ring[i],t=len?Math.max(0,Math.min(1,((q.x-a.x)*dx+(q.y-a.y)*dy)/len)):0;
      const gap=Math.hypot(q.x-a.x-t*dx,q.y-a.y-t*dy);
      if(gap>best){best=gap;at=i;}
    }
    if(at>=0){keep.add(at);stack.push([lo,at],[at,hi]);}
  }
  return [...keep].sort((a,b)=>a-b).map(i=>ring[i]);
}
function rotate(p,c,a) {
  const x=p.x-c.x,y=p.y-c.y,co=Math.cos(a),si=Math.sin(a);
  return {x:c.x+x*co-y*si,y:c.y+x*si+y*co};
}
function fit(ring,ink,w,h) {
  if(ring.length<30)return null;
  const box=bounds(ring),span=Math.min(box.r-box.l,box.b-box.t);
  if(span<Math.min(w,h)*.17 || box.r-box.l>w*.94 && box.b-box.t>h*.94)return null;
  const p=simplified(ring,Math.max(4,span*.040));
  if(p.length<4 || p.length>60)return null;
  const c={x:(box.l+box.r)/2,y:(box.t+box.b)/2};let xx=0,yy=0;
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length],len=distance(a,b),dir=Math.atan2(b.y-a.y,b.x-a.x);
    xx+=len*Math.cos(4*dir);yy+=len*Math.sin(4*dir);
  }
  const angle=Math.atan2(yy,xx)/4,flat=p.map(a=>rotate(a,c,-angle)),segments=[];
  let diagonalLength=0,perimeter=0;
  for(let i=0;i<flat.length;i++){
    const a=flat[i],b=flat[(i+1)%flat.length],dx=b.x-a.x,dy=b.y-a.y,len=distance(a,b),horizontal=Math.abs(dx)>=Math.abs(dy);
    perimeter+=len;
    if(Math.min(Math.abs(dx),Math.abs(dy))/len>Math.sin(Math.PI/7)){
      if(len>span*.115)return null;
      diagonalLength+=len;
      continue;
    }
    const key=horizontal?(dx>0?'E':'W'):(dy>0?'S':'N'),v=horizontal?(a.y+b.y)/2:(a.x+b.x)/2;
    const last=segments.at(-1);
    if(last?.key===key){last.sum+=v*len;last.length+=len;}
    else segments.push({key,horizontal,sum:v*len,length:len});
  }
  if(diagonalLength>perimeter*.068)return null;
  if(segments.length>1 && segments[0].key===segments.at(-1).key){
    const last=segments.pop();segments[0].sum+=last.sum;segments[0].length+=last.length;
  }
  if(segments.length<4 || segments.length>36)return null;
  const outline=[];
  for(let i=0;i<segments.length;i++){
    const s=segments[i],t=segments[(i+1)%segments.length];
    if(s.horizontal===t.horizontal || s.length<span*.035)return null;
    const hv=s.horizontal?s:t,v=s.horizontal?t:s;
    outline.push({x:v.sum/v.length,y:hv.sum/hv.length});
  }
  for(let i=0;i<outline.length;i++){
    const a=outline[i],b=outline[(i+1)%outline.length];
    if(distance(a,b)<span*.034)return null;
    for(let j=i+2;j<outline.length;j++){
      if(i===0 && j===outline.length-1)continue;
      const u=outline[j],v=outline[(j+1)%outline.length];
      if(Math.max(Math.min(a.x,b.x),Math.min(u.x,v.x))<=Math.min(Math.max(a.x,b.x),Math.max(u.x,v.x)) &&
        Math.max(Math.min(a.y,b.y),Math.min(u.y,v.y))<=Math.min(Math.max(a.y,b.y),Math.max(u.y,v.y)))return null;
    }
  }
  if(area(outline)>0)outline.reverse();
  const first=outline.reduce((k,q,i)=>q.y>outline[k].y || q.y===outline[k].y && q.x<outline[k].x?i:k,0);
  const sorted=[...outline.slice(first),...outline.slice(0,first)];
  const source=sorted.map(a=>rotate(a,c,angle));
  const reference=Math.abs(area(p)),fitted=Math.abs(area(sorted));
  if(reference<w*h*.075 || reference>w*h*.79 || Math.abs(fitted/reference-1)>.095)return null;
  // Verify every fitted side against actual pen marks in the ORIGINAL raster.
  const band=Math.max(3,Math.min(15,Math.ceil(span*.027)));let hit=0,total=0;
  for(let i=0;i<source.length;i++){
    const a=source[i],b=source[(i+1)%source.length],len=distance(a,b),dx=(b.x-a.x)/len,dy=(b.y-a.y)/len;
    let side=0,n=0;
    for(let k=Math.min(3,len/4);k<len;k+=3){
      let supported=false;
      for(let offset=-band;offset<=band;offset++){
        const x=Math.round(a.x+dx*k-dy*offset),y=Math.round(a.y+dy*k+dx*offset);
        if(x>=0 && y>=0 && x<w && y<h && ink[y*w+x]){supported=true;break;}
      }
      n++;if(supported)side++;
    }
    if(side/n<.70)return null;
    hit+=side;total+=n;
  }
  if(hit/total<.89)return null;
  return {outline:sorted,source,angle,coverage:hit/total,area:fitted};
}
function candidate(contrast,w,h,threshold) {
  const ink=Uint8Array.from(contrast,v=>Number(v>=threshold));
  // One-pixel pen breaks may be bridged, but large unobserved wall gaps stay open.
  const sealed=dilate(ink,w,h,1),rooms=new Uint8Array(w*h);
  groups(sealed,w,h,0,(q,n,exterior)=>{
    if(!exterior && n>w*h*.005 && n<w*h*.82)for(let k=0;k<n;k++)rooms[q[k]]=1;
  });
  if(!rooms.includes(1))return null;
  const radius=Math.max(3,Math.round(Math.min(w,h)*.013));
  const joined=erode(dilate(rooms,w,h,radius),w,h,radius),mask=new Uint8Array(w*h);
  let top=0,next=0;
  groups(joined,w,h,1,(q,n,exterior)=>{
    if(exterior || n<w*h*.07)return;
    if(n>top){next=top;top=n;mask.fill(0);for(let k=0;k<n;k++)mask[q[k]]=1;}
    else next=Math.max(next,n);
  });
  if(!top || next>top*.56)return null;
  return fit(contour(mask,w,h),ink,w,h);
}
function detect(gray,width,height) {
  const scale=Math.min(1,760/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
  if(Math.min(w,h)<80)return null;
  const small=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const sx=(x+.5)*width/w-.5,sy=(y+.5)*height/h-.5;
    const l=Math.max(0,Math.floor(sx)),t=Math.max(0,Math.floor(sy)),r=Math.min(width-1,l+1),b=Math.min(height-1,t+1),fx=sx-l,fy=sy-t;
    small[y*w+x]=Math.round((gray[t*width+l]*(1-fx)+gray[t*width+r]*fx)*(1-fy)+(gray[b*width+l]*(1-fx)+gray[b*width+r]*fx)*fy);
  }
  const contrast=squareSums(small,w,h,Math.max(5,Math.round(Math.min(w,h)*.012)),(sum,n,i)=>Math.max(0,Math.round(sum/n-small[i])));
  const candidates=[40,55,30,68].map(t=>candidate(contrast,w,h,t)).filter(Boolean);
  for(const a of candidates){
    const corroborated=candidates.some(b=>{
      if(a===b || a.outline.length!==b.outline.length || Math.abs(a.area/b.area-1)>.075)return false;
      // Start corner can shift for sloping sheets. Compare cyclic vertex order.
      const error=Math.sqrt(a.area)*.06;
      return b.source.some((q,j)=>a.source.every((p,i)=>distance(p,b.source[(i+j)%b.source.length])<error));
    });
    if(corroborated){
      const full=p=>({x:p.x*width/w,y:p.y*height/h});
      return {outline:a.outline.map(full),sourceOutline:a.source.map(full),angle:a.angle,coverage:a.coverage};
    }
  }
  return null;
}
if(typeof module!=='undefined' && module.exports)module.exports={detect};
else root.PlannerSurveySketch={detect};
})(globalThis);
