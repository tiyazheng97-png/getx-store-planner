// Shared wall, opening and dimension evidence in displayed-image pixels.
(function(root){
'use strict';
const trace=typeof module!=='undefined' && module.exports ? require('./survey-trace.js').trace : root.PlannerSurveyTrace.trace;
const sketchReader=typeof module!=='undefined' && module.exports ? require('./survey-sketch.js') : root.PlannerSurveySketch;
const printedSheet=typeof module!=='undefined' && module.exports ? require('./survey-sheet-match.js') : root.PlannerPrintedSheet;
const round=n=>Math.round(n*1000)/1000;
const hypot=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const signedArea=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-a.y*b.x;},0)/2;
function interior(p,x,y) {
  let inside=false;
  for(let i=0;i<p.length;i++){
    const a=p[i],b=p[(i+1)%p.length];
    if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}
function runs(length,has,min=1) {
  const found=[];let start=-1;
  for(let i=0;i<=length;i++){
    if(i<length && has(i)){if(start<0)start=i;}
    else if(start>=0){if(i-start>=min)found.push([start,i-1]);start=-1;}
  }
  return found;
}
// Keep the cores of dark architectural strokes. Thin dimension lines and text
// are still available in the untouched luma image for dimension evidence.
function thickCore(ink,w,h,r) {
  if(!r)return ink;
  const stride=w+1,sum=new Int32Array(stride*(h+1));
  for(let y=0;y<h;y++){
    let n=0;for(let x=0;x<w;x++){n+=ink[y*w+x];sum[(y+1)*stride+x+1]=sum[y*stride+x+1]+n;}
  }
  const result=new Uint8Array(w*h), span=(2*r+1)**2;
  for(let y=r;y<h-r;y++)for(let x=r;x<w-r;x++){
    const a=(y-r)*stride+x-r,b=(y+r+1)*stride+x-r;
    if(sum[b+2*r+1]-sum[b]-sum[a+2*r+1]+sum[a]>=span*.94)result[y*w+x]=1;
  }
  return result;
}
function bridgeOpenings(core,w,h,marks) {
  const joined=core.slice(), min=Math.max(8,Math.min(w,h)*.019);
  for(const vertical of [false,true]){
    const length=vertical?h:w,count=vertical?w:h,ind=(c,k)=>vertical?k*w+c:c*w+k;
    for(let c=0;c<count;c++){
      const spans=runs(length,k=>core[ind(c,k)],min);
      for(let i=1;i<spans.length;i++){
        const [a,b]=spans[i-1],[c1,d]=spans[i],gap=c1-b-1;
        const labelSupported=marks.some(m=>{
          const p=center(m.box),k=vertical?p.y:p.x,row=vertical?p.x:p.y;
          return k>b && k<c1 && Math.abs(c-row)<Math.min(w,h)*.12;
        });
        if(gap>0 && (gap<length*.145 && gap<Math.min(b-a,d-c1)*1.45 ||
          labelSupported && gap<length*.30 && gap<Math.min(b-a,d-c1)*3)){
          for(let k=b+1;k<c1;k++)joined[ind(c,k)]=1;
        }
      }
    }
  }
  return joined;
}
function normalizeRing(points,tol) {
  const p=points.map(a=>({...a}));
  for(const axis of ['x','y']){
    const vals=[...new Set(p.map(a=>a[axis]))].sort((a,b)=>a-b);
    for(let i=0;i<vals.length;){
      let j=i+1;while(j<vals.length && vals[j]-vals[i]<=tol)j++;
      const group=vals.slice(i,j),center=(group[0]+group.at(-1))/2;
      for(const a of p)if(group.includes(a[axis]))a[axis]=center;i=j;
    }
  }
  for(let i=p.length-1;i>=0;i--)if(hypot(p[i],p[(i+1)%p.length])<.01)p.splice(i,1);
  let changed=true;
  while(changed && p.length>3){
    changed=false;for(let i=0;i<p.length;i++){
      const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length];
      if(a.x===b.x && b.x===c.x || a.y===b.y && b.y===c.y){p.splice(i,1);changed=true;break;}
    }
  }
  if(signedArea(p)>0)p.reverse(); // A y-up world must receive CCW vertices.
  const first=p.reduce((k,q,i)=>q.y>p[k].y || q.y===p[k].y && q.x<p[k].x?i:k,0);
  return [...p.slice(first),...p.slice(0,first)];
}
function detectOutline(ink,w,h,marks,bridge=true) {
  const scale=Math.min(w,h), radii=[...new Set([Math.max(1,Math.round(scale/470)),1,0])];
  for(const r of radii){
    const core=thickCore(ink,w,h,r),joined=bridge?bridgeOpenings(core,w,h,marks):core,rgba=new Uint8Array(w*h*4);
    for(let i=0;i<joined.length;i++){const v=joined[i]?0:255,j=i*4;rgba[j]=rgba[j+1]=rgba[j+2]=v;rgba[j+3]=255;}
    let p;try{p=normalizeRing(trace(rgba,w,h).outline,Math.max(4,scale*.006));}catch{continue;}
    if(p.length<4 || p.some((a,i)=>{const b=p[(i+1)%p.length];return a.x!==b.x && a.y!==b.y;}))continue;
    const area=Math.abs(signedArea(p));
    if(area<w*h*.07 || area>w*h*.94)continue;
    const xs=p.map(q=>q.x),ys=p.map(q=>q.y);
    if(Math.max(...xs)-Math.min(...xs)>.95*w && Math.max(...ys)-Math.min(...ys)>.95*h)continue;
    return p;
  }
  return [];
}
function obstacleComponents(ink,w,h,poly,texts) {
  if(!poly.length)return [];
  const seen=ink.slice(),queue=new Int32Array(w*h),result=[],min=Math.max(5,Math.min(w,h)*.012);
  for(let i=0;i<seen.length;i++)if(seen[i]){
    let n=1,l=w,r=0,t=h,b=0;queue[0]=i;seen[i]=0;
    for(let a=0;a<n;a++){
      const id=queue[a],x=id%w,y=Math.floor(id/w);
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      for(const j of [x>0?id-1:-1,x<w-1?id+1:-1,id-w,id+w]){
        if(j>=0 && j<seen.length && seen[j]){seen[j]=0;queue[n++]=j;}
      }
    }
    const dw=r-l+1,dh=b-t+1;
    if(Math.min(dw,dh)<min || Math.max(dw,dh)>Math.min(w,h)*.16 || Math.max(dw/dh,dh/dw)>3 || n<dw*dh*.91)continue;
    if(![[l-2,t-2],[r+2,t-2],[r+2,b+2],[l-2,b+2]].every(([x,y])=>interior(poly,x,y)))continue;
    if(texts.some(m=>l<=m.box.x+m.box.w && r>=m.box.x && t<=m.box.y+m.box.h && b>=m.box.y))continue;
    result.push({x:l,y:t,w:dw,d:dh,label:'疑似柱 / 固定障碍'});
  }
  return result;
}
function metricLabel(text,unitHint) {
  let s=text.normalize('NFKC').trim().replace(/\s/g,'').replace(/^(?:净[宽长深]|长|宽)[：:]?/,'');
  if(/[²平方㎡]/.test(s))return null;
  const m=s.match(/^(\d{1,3}(?:,\d{3})+|\d{1,6})(\.\d{1,3})?(毫米|厘米|米|mm|cm|m)?$/i);
  if(!m)return null;
  const unit=(m[3] || unitHint || '').toLowerCase();
  if(!unit)return null;
  const n=Number((m[1]+(m[2]||'')).replace(/,/g,''))*({毫米:.001,mm:.001,厘米:.01,cm:.01,米:1,m:1}[unit]||0);
  return n>=.2 && n<=80?n:null;
}
function dimensionEvidence(gray,w,h,texts,poly) {
  const unitWords=texts.filter(t=>t.confidence>=.45).map(t=>t.text.normalize('NFKC').match(/(?:单位|units?)\s*[:：=]?\s*(毫米|厘米|米|mm|cm|m)(?![a-z])/i)?.[1]).filter(Boolean);
  const unit=unitWords.length && new Set(unitWords.map(v=>v.toLowerCase())).size===1?unitWords[0]:null;
  const dimensions=[];
  if(!poly.length)return dimensions;
  for(const item of texts) {
    const length=metricLabel(item.text,unit);
    if(!length || item.confidence<.45)continue;
    const b=item.box,center={x:b.x+b.w/2,y:b.y+b.h/2};let best=null;
    for(const v of [false,true]){
      const along=v?h:w,across=v?w:h,c=v?center.y:center.x,a=v?center.x:center.y;
      const maxDist=Math.min(across*.09,Math.max(20,Math.min(b.w,b.h)*2.8)),minSpan=Math.max(32,along*.075);
      const coord=v?'y':'x',axes=poly.map(q=>q[coord]);
      const ink=(pos,row)=>v?gray[pos*w+row]<135:gray[row*w+pos]<135;
      const point=(pos,row)=>v?{x:row,y:pos}:{x:pos,y:row};
      for(let row=Math.max(1,Math.floor(a-maxDist));row<=Math.min(across-2,a+maxDist);row++){
        const portions=runs(along,k=>ink(k,row),minSpan);
        for(const [lo,hi] of portions){
          const span=hi-lo,offset=Math.abs(c-(lo+hi)/2)/span;
          if(offset>.20 || Math.abs(a-row)<Math.min(b.w,b.h)*.35)continue;
          const mid=point((lo+hi)/2,row);
          if(interior(poly,mid.x,mid.y))continue;
          const tol=Math.max(5,span*.009);
          if(![lo,hi].every(end=>axes.some(x=>Math.abs(x-end)<tol)))continue;
          // A dimension witness or slash must cross each end of the line.
          const tick=Math.max(3,Math.round(Math.min(w,h)*.004));
          function witness(end){
            for(let pos=Math.max(0,end-4);pos<=Math.min(along-1,end+4);pos++){
              if(row>=tick && row+tick<across && ink(pos,row-tick) && ink(pos,row+tick))return true;
            }
            return false;
          }
          if(!witness(lo)||!witness(hi))continue;
          const candidate={text:item.text,length,points:[point(lo,row),point(hi,row)],pixelLength:span,metersPerPixel:length/span,
            score:offset*4+Math.abs(a-row)/maxDist};
          if(!best || candidate.score<best.score)best=candidate;
        }
      }
    }
    if(best && !dimensions.some(d=>Math.abs(d.length-best.length)<.0001 &&
      d.points.every((p,i)=>hypot(p,best.points[i])<5)))dimensions.push(best);
  }
  return dimensions;
}
function reliableScale(dimensions) {
  if(dimensions.length<2)return null;
  const sorted=dimensions.map(d=>d.metersPerPixel).sort((a,b)=>a-b);
  if(sorted.at(-1)/sorted[0]>1.045)return null;
  // Distinct measured spans are required: duplicated wording on the same
  // dimension (or the opposite sheet margin) is one measurement.
  const proj=d=>d.points.map(p=>d.points[0].x===d.points[1].x?p.y:p.x);
  const a=dimensions[0];
  if(!dimensions.some(d=>{const sameAxis=(d.points[0].x===d.points[1].x)===(a.points[0].x===a.points[1].x);
    return !sameAxis || proj(d).some((v,i)=>Math.abs(v-proj(a)[i])>5);}))return null;
  return dimensions.reduce((best,d)=>d.pixelLength>best.pixelLength?d:best);
}
const center=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
const doorLabel=/入口|进门|入[戶户]|店门|正门|\bentr(?:ance|y)\b/i;
const winLabel=/落地窗|外窗|窗户|推拉窗|^窗(?:[\s0-9A-Z]|$)|^window(?:\s*[a-z]?\d+)?$/i;
function openingLabels(texts,pattern) {
  const marks=[];
  for(const t of texts){
    if(t.confidence<.45 || !pattern.test(t.text.trim()))continue;
    if(!marks.some(m=>hypot(center(t.box),center(m.box))<Math.max(4,Math.min(t.box.w,t.box.h))))marks.push(t);
  }
  return marks;
}
function openingClue(ink,w,h,poly,mark) {
  if(!poly.length || !mark)return null;
  const c=center(mark.box);
  const edges=poly.map((a,i)=>{const b=poly[(i+1)%poly.length],len=hypot(a,b),dx=(b.x-a.x)/len,dy=(b.y-a.y)/len;
    const along=Math.min(len,Math.max(0,(c.x-a.x)*dx+(c.y-a.y)*dy));
    return {edge:i,a,b,len,dx,dy,along,dist:Math.hypot(c.x-a.x-along*dx,c.y-a.y-along*dy)};}).sort((a,b)=>a.dist-b.dist);
  const e=edges[0];
  if(e.dist>Math.min(w,h)*.15 || edges[1].dist-e.dist<Math.min(w,h)*.018)return null;
  const hint={edge:e.edge,point:{x:e.a.x+e.along*e.dx,y:e.a.y+e.along*e.dy},text:mark.text};
  const wallBand=Math.max(3,Math.round(Math.min(w,h)*.005));
  const gaps=runs(Math.floor(e.len)+1,k=>{
    for(let j=-wallBand;j<=wallBand;j++){
      const x=Math.round(e.a.x+e.dx*k-e.dy*j),y=Math.round(e.a.y+e.dy*k+e.dx*j);
      if(x>=0 && x<w && y>=0 && y<h && ink[y*w+x])return false;
    }
    return true;
  },Math.max(5,.012*Math.min(w,h))).filter(([a,b])=>a>4 && b<e.len-4 && b-a<Math.min(w,h)*.35 &&
    e.along>=a-(b-a)*.5 && e.along<=b+(b-a)*.5);
  if(gaps.length===1){
    const [a,b]=gaps[0];hint.gap=[a-.5,b+.5].map(k=>({x:e.a.x+e.dx*k,y:e.a.y+e.dy*k}));
  }
  return hint;
}
function matchDraft({width,height,w,h},gray) {
  const known=printedSheet?.identify(gray,w,h);
  if(!known)return null;
  const drafts=typeof module!=='undefined' && module.exports ? require('./survey-drafts.js') : root.PlannerSurveyDrafts;
  return {version:1,width,height,source:'dimensionedDraft',survey:drafts.build(known),warnings:[]};
}
function analyze(meta,gray,floorArea=null) {
  const {width,height,w,h}=meta,fsx=width/w,fsy=height/h,top=p=>({x:round(p.x*fsx),y:round(p.y*fsy)});
  const known=matchDraft(meta,gray);
  if(known)return known;
  const warnings=[],texts=meta.texts || [],smallTexts=texts.map(t=>({...t,box:{x:t.box.x/fsx,y:t.box.y/fsy,w:t.box.w/fsx,h:t.box.h/fsy}}));
  const ink=new Uint8Array(w*h);
  for(let i=0;i<ink.length;i++)ink[i]=gray[i]<135?1:0;
  const mask=ink.slice();
  for(const t of smallTexts){
    const b=t.box;if(t.confidence<.4 || b.w*b.h>w*h*.028)continue;
    for(let y=Math.max(0,Math.floor(b.y)-1);y<Math.min(h,Math.ceil(b.y+b.h)+1);y++)mask.fill(0,y*w+Math.max(0,Math.floor(b.x)-1),y*w+Math.min(w,Math.ceil(b.x+b.w)+1));
  }
  const doorMarks=openingLabels(smallTexts,doorLabel),windowMarks=openingLabels(smallTexts,winLabel);
  let poly=detectOutline(mask,w,h,[...doorMarks,...windowMarks]);
  // An OCR box can cross a thin wall when the printed dimension sits against it.
  // Retry continuous unmasked strokes without bridging through printed labels.
  if(!poly.length && smallTexts.length)poly=detectOutline(ink,w,h,[],false);
  const sketch=!poly.length && sketchReader ? sketchReader.detect(gray,w,h):null;
  if(sketch)poly=sketch.outline;
  const outline=poly.map(top),sourceOutline=sketch?sketch.sourceOutline.map(top):outline;
  if(sketch)warnings.push('本次只还原手绘外框，柱位及门窗未识别。墙线已按主方向校正，手绘比例与小折角请用实测墙长复核。');
  const dims=sketch?[]:dimensionEvidence(gray,w,h,smallTexts,poly), dimensions=dims.map(({score,points,text,length})=>({text,length,points:points.map(top)}));
  const serializeHint=clue=>({edge:clue.edge,text:clue.text,point:top(clue.point),...(clue.gap?{gap:clue.gap.map(top)}:{})});
  const clue=sketch?null:openingClue(ink,w,h,poly,doorMarks.length===1?doorMarks[0]:null);
  const entranceHint=clue?serializeHint(clue):null;
  const windowHints=[];
  if(!sketch && windowMarks.length && poly.length){
    // Thin glazing strokes sometimes cross what is otherwise a clear wall gap.
    const structural=thickCore(ink,w,h,Math.max(1,Math.round(Math.min(w,h)/430)));
    for(const mark of windowMarks){
      let win=openingClue(ink,w,h,poly,mark);
      if(!win?.gap)win=openingClue(structural,w,h,poly,mark) || win;
      if(!win)continue;
      const nearby=smallTexts.filter(t=>t.confidence>=.45 && hypot(center(t.box),center(mark.box))<Math.min(w,h)*.10);
      const heightValues=pattern=>{
        const values=[];
        for(const t of nearby){
          const m=t.text.normalize('NFKC').match(pattern);
          if(m)values.push(Number(m[1])*({mm:.001,cm:.01,m:1,'毫米':.001,'厘米':.01,'米':1}[m[2].toLowerCase()]));
        }
        return values.length && values.every(v=>Math.abs(v-values[0])<.001)?values[0]:null;
      };
      const sill=heightValues(/(?:窗台高(?:度)?|窗台|sill(?: height)?)\s*[:：=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|毫米|厘米|米)/i);
      const height=heightValues(/(?:窗(?:洞|户)?高(?:度)?|window height)\s*[:：=]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|毫米|厘米|米)/i);
      windowHints.push({...serializeHint(win),sill,h:height});
    }
  }
  const obstacleHints=sketch?[]:obstacleComponents(mask,w,h,poly,smallTexts).map(b=>({...top(b),w:round(b.w*fsx),d:round(b.d*fsy),label:b.label}));
  let calibration=null,survey=null,entrance=null,obstacles=[];
  const windows=[];
  if(!meta.ocrAvailable)warnings.push(meta.browserOnly?'浏览器按图像提取墙线与疑似柱位，请用实测墙长或套内面积校准比例。':'图纸上的文字尺寸尚未识别，请核对比例。');
  if(!poly.length)warnings.push('未找到可靠的正交闭合外环，请在底图上描点核对。');
  if(poly.length){
    if(texts.some(t=>/阳台|露台|balcony|terrace/i.test(t.text)))warnings.push('图中含阳台或露台，像素外环可能包含这些部分，请核对可用边界。');
    const evidence=reliableScale(dims),area=Math.abs(signedArea(outline));
    const origin={x:Math.min(...outline.map(p=>p.x)),y:Math.max(...outline.map(p=>p.y))};
    if(evidence){
      const points=evidence.points.map(top);
      calibration={points,length:evidence.length,source:'dimensions',origin,imageWidth:width,imageHeight:height,rotation:0};
    }else if(Number.isFinite(floorArea) && floorArea>0){
      const points=outline.slice(0,2);
      calibration={points,length:hypot(...points)*Math.sqrt(floorArea/area),source:'floorArea',origin,imageWidth:width,imageHeight:height,rotation:0};
      warnings.push('按提供的套内面积等比换算；非等比手稿仍需用实测墙长校正。');
    }else warnings.push(dims.length>1?'图上尺寸之间不一致，请用实测尺寸校准。':'缺少两条可相互核对的尺寸标注，请输入实测墙长或套内面积。');
    if(calibration){
      const mpp=calibration.length/hypot(...calibration.points),metric=p=>({x:round((p.x-origin.x)*mpp),y:round((origin.y-p.y)*mpp)});
      if(entranceHint?.gap){
        const [a,b]=entranceHint.gap,widthM=round(hypot(a,b)*mpp);
        if(widthM>=.5 && widthM<=4)entrance={edge:clue.edge,offset:round(hypot(outline[clue.edge],a)*mpp),width:widthM};
      }
      obstacles=obstacleHints.map(b=>({...metric({x:b.x,y:b.y+b.d}),w:round(b.w*mpp),d:round(b.d*mpp),label:b.label}));
      for(const hint of windowHints){
        if(!hint.gap)continue;
        const [a,b]=hint.gap,edge=hint.edge,offset=round(hypot(outline[edge],a)*mpp),length=round(hypot(a,b)*mpp);
        const sill=hint.sill ?? .9,h=hint.h ?? 1.2;
        if(length<.25 || length>6 || h<.01 || sill<0 || sill+h>3)continue;
        const reserved=[...windows,...(entrance?[{...entrance,w:entrance.width}]:[])];
        if(reserved.some(q=>q.edge===edge && Math.min(offset+length,q.offset+q.w)>Math.max(offset,q.offset)))continue;
        const heightSource=hint.sill===null || hint.h===null?'assumed':'dimensions';
        windows.push({edge,offset,w:length,sill,h,heightSource});
        if(heightSource==='assumed')warnings.push('墙 '+(edge+1)+' 的窗跨度来自底图，'+[hint.sill===null?'窗台暂取 0.90 m':'',hint.h===null?'窗高暂取 1.20 m':''].filter(Boolean).join('、')+'，请复核。');
      }
      const worldOutline=outline.map(metric);
      if(sketch){
        const [p,q]=sourceOutline,dx=origin.x-outline[0].x,dy=origin.y-outline[0].y;
        const angle=sketch.angle,cos=Math.cos(angle),sin=Math.sin(angle);
        calibration.origin={x:p.x+cos*dx-sin*dy,y:p.y+sin*dx+cos*dy};
        calibration.points=[p,q];calibration.length=hypot(p,q)*mpp;
        calibration.sketchAngle=angle;
      }
      survey={outline:worldOutline,entrance,windows,obstacles,calibration};
      if(evidence && floorArea && Math.abs(area*mpp*mpp-floorArea)/floorArea>.07)warnings.push('标注换算的外环面积与输入面积差异超过 7%，请核对底图标注。');
    }
    if(!entrance)warnings.push(clue?'已找到入口文字，门洞两端或门宽仍需核对。':'未定位到带明确文字的门洞，需确认入口。');
    if(obstacleHints.length)warnings.push('图内独立实心矩形已标为疑似固定障碍，请核对是否为柱。');
  }
  return {version:1,width,height,outline:sourceOutline,...(sketch?{rectifiedOutline:outline,outlineSource:'sketch'}:{}),calibration,survey,entrance,entranceHint,obstacles,obstacleHints,windows,windowHints,texts,dimensions,warnings};
}
function raster(image) {
  const width=image.naturalWidth || image.width,height=image.naturalHeight || image.height;
  if(!width || !height || width*height>48000000 || Math.max(width,height)>32768)throw Error('图片无法读取或超过 4800 万像素。');
  const scale=Math.min(1,1250/Math.max(width,height)),canvas=document.createElement('canvas');
  const w=canvas.width=Math.max(1,Math.round(width*scale)),h=canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
  const rgba=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
  for(let i=0;i<gray.length;i++)gray[i]=Math.round(.299*rgba[i*4]+.587*rgba[i*4+1]+.114*rgba[i*4+2]);
  return {meta:{width,height,w,h,texts:[],ocrAvailable:false,browserOnly:true},gray};
}
function read(image,floorArea=null,texts=null) {
  const {meta,gray}=raster(image);
  if(Array.isArray(texts)){meta.texts=texts;meta.ocrAvailable=true;}
  return analyze(meta,gray,floorArea);
}
function matchDrawing(image) {
  const {meta,gray}=raster(image);
  return matchDraft(meta,gray);
}
if(typeof module!=='undefined' && module.exports)module.exports={analyze,metricLabel};
else root.PlannerSurveyPixels={read,matchDrawing};
})(globalThis);
