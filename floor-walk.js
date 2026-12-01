(function(root){
  'use strict';
  const bodyRadius=.22;
  const eyeHeight=1.60;
  function distanceToSegment(p,a,b){
    const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy;
    const u=length?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/length)):0;
    return Math.hypot(p.x-a.x-u*dx,p.y-a.y-u*dy);
  }
  function canStand(point,outline,boxes,doors=[]){
    if(!Number.isFinite(point?.x)||!Number.isFinite(point?.y)||!outline?.length)return false;
    let inside=false;
    for(let i=0;i<outline.length;i++){
      const a=outline[i],b=outline[(i+1)%outline.length];
      if(distanceToSegment(point,a,b)<bodyRadius)return false;
      if((a.y>point.y)!==(b.y>point.y) && point.x<a.x+(point.y-a.y)*(b.x-a.x)/(b.y-a.y))inside=!inside;
    }
    if(!inside)return false;
    for(const box of boxes){
      if((box.z||0)>eyeHeight+.15)continue;
      const dx=Math.max(box.x-point.x,0,point.x-box.x-box.w),dy=Math.max(box.y-point.y,0,point.y-box.y-box.d);
      if(Math.hypot(dx,dy)<bodyRadius)return false;
    }
    return !doors.some(([a,b])=>distanceToSegment(point,a,b)<bodyRadius+.035);
  }
  function canMove(from,to,outline,boxes,doors){
    const steps=Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.y-from.y)/.08));
    for(let i=1;i<=steps;i++){
      if(!canStand({x:from.x+(to.x-from.x)*i/steps,y:from.y+(to.y-from.y)*i/steps},outline,boxes,doors))return false;
    }
    return true;
  }
  const api={eyeHeight,bodyRadius,canStand,canMove};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.PlannerFloorWalk=api;
})(typeof window==='undefined'?globalThis:window);
