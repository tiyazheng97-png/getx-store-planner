// Suggest a closed rectilinear shell from long horizontal and vertical ink strokes.
// The measurements are made by the editor. This detector only proposes image pixels.
(function(root) {
  'use strict';
  const failure='没有找到可靠的闭合直角轮廓。可沿室内墙边逐点描绘，或直接填写实测坐标。';

  function strokeLines(data,w,h,vertical) {
    const across=vertical?h:w, down=vertical?w:h;
    const minLength=Math.max(12,Math.min(w,h)*.035), tolerance=Math.max(2,Math.round(Math.min(w,h)/420));
    const lines=[];
    for(let row=0;row<down;row++) {
      let start=-1,last=-1;
      function addSpan() {
        if(last-start<minLength)return;
        let group=lines.at(-1);
        if(!group || row-group.first>tolerance) {
          group={first:row,last:row,spans:[]};lines.push(group);
        }
        group.last=row;group.spans.push([start,last]);
      }
      for(let col=0;col<=across;col++) {
        const i=vertical?col*w+row:row*w+col;
        if(col<across && data[i]) { if(start<0)start=col;last=col; }
        else if(start>=0 && (col-last>1 || col===across)) { addSpan();start=-1; }
      }
    }
    return lines.map(g=>{
      const spans=[];
      for(const [a,b] of g.spans.sort((l,r)=>l[0]-r[0])) {
        const tail=spans.at(-1);
        if(tail && a<=tail[1]+tolerance)tail[1]=Math.max(tail[1],b);
        else spans.push([a,b]);
      }
      return {at:(g.first+g.last)/2,spans};
    });
  }
  function trace(rgba,w,h) {
    const ink=new Uint8Array(w*h);
    for(let i=0;i<ink.length;i++) {
      const j=i*4;
      ink[i]=rgba[j+3]>127 && rgba[j]*.25+rgba[j+1]*.60+rgba[j+2]*.15<126;
    }
    const axes=[strokeLines(ink,w,h,true),strokeLines(ink,w,h,false)];
    if(axes.some(a=>a.length<2 || a.length>140))throw Error(failure);
    // Sentinel cells make the exterior reachable even when a scan is cropped at a wall.
    const lines=axes.map((axis,i)=>[{at:-2,spans:[]},...axis,{at:(i?h:w)+2,spans:[]}]);
    const [xs,ys]=lines.map(list=>list.map(v=>v.at)), nx=xs.length-1,ny=ys.length-1;
    const n=nx*ny, outside=new Uint8Array(n), queue=[];
    const tol=Math.max(2.5,Math.min(w,h)*.004);
    function blocks(line,start,end) {return line.spans.some(([a,b])=>a<=start+tol && b>=end-tol);}
    function neighbours(id,throughWall,visit) {
      const x=id%nx,y=Math.floor(id/nx);
      if(x>0 && (throughWall||!blocks(lines[0][x],ys[y],ys[y+1])))visit(id-1);
      if(x+1<nx && (throughWall||!blocks(lines[0][x+1],ys[y],ys[y+1])))visit(id+1);
      if(y>0 && (throughWall||!blocks(lines[1][y],xs[x],xs[x+1])))visit(id-nx);
      if(y+1<ny && (throughWall||!blocks(lines[1][y+1],xs[x],xs[x+1])))visit(id+nx);
    }
    const push=id=>{if(!outside[id]){outside[id]=1;queue.push(id);}};
    push(0);
    for(let k=0;k<queue.length;k++)neighbours(queue[k],false,push);
    let largest=0,filled=[];
    for(let start=0;start<n;start++) {
      if(outside[start])continue;
      const group=[start];outside[start]=1;let area=0;
      for(let k=0;k<group.length;k++) {
        const id=group[k],x=id%nx,y=Math.floor(id/nx);
        area+=(xs[x+1]-xs[x])*(ys[y+1]-ys[y]);
        neighbours(id,true,j=>{if(!outside[j]){outside[j]=1;group.push(j);}});
      }
      if(area>largest){largest=area;filled=group;}
    }
    if(largest<w*h*.055)throw Error(failure);
    const inside=new Set(filled), next=new Map(),stride=nx+1;
    function link(a,b){if(next.has(a))throw Error(failure);next.set(a,b);}
    for(const id of filled) {
      const x=id%nx,y=Math.floor(id/nx),p=y*stride+x;
      if(!inside.has(id-nx))link(p,p+1);
      if(!inside.has(id+1))link(p+1,p+1+stride);
      if(!inside.has(id+nx))link(p+1+stride,p+stride);
      if(!inside.has(id-1))link(p+stride,p);
    }
    const first=next.keys().next().value, loop=[];
    let at=first;
    do {
      if(at==null || loop.length>next.size)throw Error(failure);
      loop.push(at);at=next.get(at);
    }while(at!==first);
    if(loop.length!==next.size)throw Error(failure);
    const outline=loop.filter((v,i)=>{
      const prev=loop[(i+loop.length-1)%loop.length],after=loop[(i+1)%loop.length];
      return Math.sign(v-prev)!==Math.sign(after-v) || Math.abs(v-prev)!==Math.abs(after-v);
    }).map(v=>({x:xs[v%stride],y:ys[Math.floor(v/stride)]}));
    if(outline.length<4 || outline.length>100)throw Error(failure);
    return {outline};
  }
  function detect(canvas) {
    if(!canvas.width || !canvas.height)throw Error(failure);
    const scale=Math.min(1,1300/Math.max(canvas.width,canvas.height));
    const work=document.createElement('canvas');
    work.width=Math.max(1,Math.round(canvas.width*scale));work.height=Math.max(1,Math.round(canvas.height*scale));
    const ctx=work.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(canvas,0,0,work.width,work.height);
    const {outline}=trace(ctx.getImageData(0,0,work.width,work.height).data,work.width,work.height);
    return {outline:outline.map(p=>({x:p.x*canvas.width/work.width,y:p.y*canvas.height/work.height}))};
  }
  root.PlannerSurveyTrace={detect,trace};
  if(typeof module!=='undefined' && module.exports)module.exports={trace};
})(globalThis);
