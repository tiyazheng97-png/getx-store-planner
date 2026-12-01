// Identify alternate exports of the marked Jinan worksheet. The source is
// not drawn to a single metric scale. Register to the printed hall walls and
// compare independent drawing details before reusing its dimensioned survey.
(function(root){
  'use strict';
  // [left, top, width, height] in the 1546 x 1144 marked worksheet.
  const marks=[
    [523,100,97,27],    // 1338 mm, north balcony depth
    [743,116,59,30],    // north balcony label
    [739,170,103,28],   // 4000 mm, north balcony span
    [1010,62,97,30],    // main span 8100 mm
    [495,574,105,31],   // 2580 mm, wing
    [550,736,102,28],   // 3170 mm, recessed wall
    [804,908,100,29],   // 1670 mm, front return
    [522,981,101,31],   // 1813 mm, front projection
    [713,980,98,31],    // 3100 mm, front projection
    [937,970,43,29],    // south balcony label
    [1136,1034,110,32], // 4345 mm, east end of the frontage
    [262,953,101,99],   // direction and location of the entrance arrow
    [586,516,74,57],    // black mark at the re-entrant corner
    [636,85,55,76],     // far projecting balcony wall corner
    [891,945,124,80],   // shallow front balcony and service bay return
    [734,852,40,116]    // return below the room wing
  ];
  // Average ink density in each cell of a patch in the verified worksheet.
  const printed=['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'];
  // Independent label and partition patches from the verified double-bay plan.
  const doubleBayInk=[
    [[338,58,51,25],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABUcXIEc5JgIrSw0AGzk+LgAAAAAAAAAAAAAAC0FeJDNXOBkABVsWAAEAE2QBAAAAAAAAAAAADGA/akEJBQhkDABaFgAHOEMOAAAAAAAAAAAAAAAAAEciFzo+TAUmazwLWkw3KwAAAAAAAAAAAAAAAAAAAAADAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='],
    [[777,57,109,25],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADSUWABAXJQAAAxAWFRcBKichEgAAAAAAAAAAIDsxKxRFOw0AACcHRVBBFUY8KA4fAAAAAAAAAT09Jic/PBU8AAAjAkI6RgNIPSsAJwAAAAAAAAIiNzwwIUE2OwAAJQMsM0cRVlk1ByIAAAAAAAAAAAEGAgABBQMAAAkRJCUjCyYbBBcCAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='],
    [[1253,57,50,27],'AAADMGt7e20iAQAAAAAAAAAAAAAAAAAAAAAAAAEbXnp7e2QVAAAAAAAAAAAAAAAAAAAAAAAAAABJd3t7elk8GAw1NC4EJzE3Eg82NTgIAAAAAAAAe3t7ek9CVy9OJQFOJwQcSSlNIwA2OwAAAAAAAHt7dkFbPV5KWR0ASC4CEjRQFDszYTgAAAAAAAB7byYBAAAwJBtENUQMMC87Lg8wN0IHAAAAAAAAZxgAAAAAAAAAAAEAAAABAAAAAQEAAAAAAAAAAA8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='],
    [[777,595,53,21],'AAAAAAAAAAAAAAEDAQAAAQEAAAICAAAAAwIAAAAAAAAAAjVMBAI0Q0oSQkpGESdJSzIIREM0AwAAAAAAAAEMYgYAAgA3O1ksHAVlCglfQEUcCwAAAAAAAAAAAGEGAAMuTAoiIEM+PUpEd1s5KFsQAAAAAAAAAABhBgZOLAIBCAIsSwIDIlpJJwNXFgAAAAAAAAE2TC8NSEA+GCpEOgseQjoNCz9BJwIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='],
    [[438,1252,48,27],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAQEBAAABAQAAAAAAAAAAAAAAAAAAAAg3XQAGKzE0VxhTODISAjBeDQAAAAAAAAAAAAAADGcAAAADRCcKUzVAIgEBZBAAAAAAAAAAAAAAAAtnAAABNDkBAQQBH1oEAGQQAAAAAAAAAAAAAAUtRCkECCsDAAUtNjQPAChDMQYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='],
    [[1061,1272,61,21],'AAAAAAAAKzdQEz4/VwYETRwtRTgEAAAAAAAAAAAAAAAAAAEcUAMAHTQBMlInZTMfAAAAAAAAAAAAAAAAAAACI1QTAkwLLENLPl8TRSUAAAAAAAAAAAAAAAAADARJICI1ABUjTzlbCz8mAAAAAAAAAAAAAAAAAS8+JAEcBwAAABYOF0ApAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICA='],
    [[338,330,57,24],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGBQAAAwgBAQICAAAEBwEAAAAAAAAAAAAAAAAUNUEyKUUzE0RCNw0xQjEOAAAAAAAAAAAAAAAAAAAnQWg/OxJHQD4XbTg4DAAAAAAAAAAAAAAAAAs/MgVfCRBUBgEkVGACH00AAAAAAAAAAAAAAABFTDogOkFDKCU7Sh1BPkUfAAAAAAAAAAAAAAAAAAAAAAACAQAAAwEAAAIAAAAAAAAAAAA='],
    [[1245,330,59,24],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACBwEAAQcDAAICAQAGAwAECgQAAAAAAAAAAAACKjFJEkcxHyRMNhMuOkQXLGMaAAAAAAAAAAAAAAAIUUBOOCAnTDocWgMeQB4zFgAAAAAAAAAAAAEiQBM+IgNVCwISV1gDH0AAAAAAAAAAAAAAAAAKYTgxGkk5ORc6QSYrP0UUAAAAAAAAAAAAAAAAAAAAAAABAgAAAgEAAAIBAAAAAAAAAAA='],
    [[556,1446,51,21],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACiEgCAEUIxcFGRsbFhIbGxwGAAAAAAAAAAAAABMfLlgjURxHNSElPFUYJShkFAAAAAAAAAAAAAAAHlE+DVxGXRcAAU4UAAArOAEAAAAAAAAAAAAAAAYVYTk+ETdAATI4AQANVAkAAAAAAAAAAAAAACY0PVUsVjNMOQ1XCAACRiMAAAAAAAAAAAAAAAAGEAwDAAgQCgECBQAAAAYAAAAAAAAAAAA='],
    [[1344,48,85,54],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEx4aGjJGGxoaHw8AAAAAAAJCJAAAAAAAAAAAAEdaSl5NKUJYUl85AAAddDs7PD07O2M/AAAAAAAQZTcvWV8vLzdoCQAAH3RGRkZGRkZlQQAAAAAADG4eRGdXZFYVcQIAADVWAAAAAAAAAAAAAAAHBxJwPFNpXl9nQXIJBxpsHwcHBwcHBwcHBwcHAAAEKRUTExMTExcpAQAZFAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='],
    [[130,77,80,53],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQEBAQEBAQEBAQEBAQEBAQEBAQEBAUEBAQEBAQAAA1MNzY3W1c4NjZDNAAAASQoKD9zNSgoKRAAAAAJXjw9Q08hLUM9UzcAAANvMBISEhISEmUzAAAAAD1hLjxyaFdVOnIMAAADclFFRUVFRUVPIgAAAAA9UipEX1NoQRJwDAAAIHEHAAAAAAAAAAAAAAAAPWlabWdLVGxUcwwAF2kiAAAAAAAAAAAAAAAAAAgKAAAAAAAAAQ4CAAEGAAAAAAAAAAAAAAA='],
    [[998,889,105,53],'AABSjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjQAAcB8fHx8fHx8fHx8fHx8fHx8fHx8fHx+BAAAAAHAfHx8fHx8fHx8fHx8fHx8fHx8fHx8fgQAAAAF3Hx8fHx8fHx8fHx8fHx8fHx8fHx8fH4EAAAE4eB8fHx8fHx8fHx8fHx8fHx8fHx8fHx+BAAA3C3AfHx8fHx8fHx8fPDkfHx8fHx8fHx8fgQAACwBETU1NTU1NTU1NYmpNTU1NTU1NTU1NTVoAAAAAAAAAAAAAAAAACBQqAAAAAAAAAAAAAAAAAAA='],
    [[1286,1190,79,49],'AACV1BEAAAAAAAAAAAJYLgMAAAAAAAAAAAAAAAAAldRlW1tbW1lZWWB+dVlZW1tbW1tbW1uYCREAAJXULh8fHx8fHyM/HysfHx8fHx8fHx8flRVGAACV1C4fHx8fHx8fHx8fHx8fHx8fHx8fH5RSBwAAldQuHx8fHx8fHx8fHx8fHx8fHx8fHx+LFAAAAJXULh8fHx8fHx8fHx8fHx8fHx8fHx8flQwAAACV1C4fHx8fHx8fHx8fHx8fHx8fHx8fH5UMAImJvtSZlJSUlJSUlJSUlJSUlJSUlJSUlJS+jYk='],
    [[604,882,75,50],'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUa+KgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCAJbUJQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACW1CUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAltQlAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAJbUJQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACW1CUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='],
  ];
  const columns=28,rows=8;
  function peak(lo,hi,score){
    let position=lo,best=0;
    for(let p=lo;p<hi;p++){
      const value=score(p);
      if(value>best){position=p;best=value;}
    }
    return {position,best};
  }
  function frame(gray,w,h){
    if(w<680 || h<480)return null;
    const y0=Math.round(h*.07),y1=Math.round(h*.95);
    const wall=peak(Math.floor(w*.67),Math.ceil(w*.994),x=>{
      let sum=0;
      for(let y=y0;y<y1;y++)sum+=255-gray[y*w+x];
      return sum;
    });
    if(wall.best<(y1-y0)*75)return null;
    const x=wall.position,start=x-Math.floor(Math.min(w*.35,h*.65)),stop=x-4;
    const rowScore=y=>{
      let sum=0;
      for(let i=y*w+start;i<y*w+stop;i++)sum+=255-gray[i];
      return sum;
    };
    const top=peak(Math.floor(.035*h),Math.ceil(.32*h),rowScore);
    const bottom=peak(Math.floor(.65*h),Math.ceil(.98*h),rowScore);
    if(Math.min(top.best,bottom.best)<(stop-start)*65)return null;
    return {x,y:top.position,scale:(bottom.position-top.position)/810};
  }
  function sample(gray,w,h,f,[left,top,width,height]){
    const xScale=f.xScale??f.scale,yScale=f.yScale??f.scale;
    const sx=f.x+(left-(f.rightRef??1463))*xScale,sy=f.y+(top-(f.topRef??148))*yScale;
    const dx=width*xScale/columns,dy=height*yScale/rows;
    if(sx<0 || sy<0 || sx+columns*dx>=w || sy+rows*dy>=h)return null;
    const out=[];
    for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
      let ink=0;
      for(let j=0;j<3;j++)for(let i=0;i<3;i++){
        const px=sx+(x+(i+.5)/3)*dx,py=sy+(y+(j+.5)/3)*dy;
        const ix=Math.floor(px),iy=Math.floor(py),fx=px-ix,fy=py-iy,k=iy*w+ix;
        ink+=255-((1-fy)*(gray[k]*(1-fx)+gray[k+1]*fx)+fy*(gray[k+w]*(1-fx)+gray[k+w+1]*fx));
      }
      out.push(Math.round(ink/9));
    }
    return out;
  }
  function similarity(values,signature){
    const encoded=atob(signature);
    let ab=0,aa=0,bb=0;
    for(let i=0;i<values.length;i++){
      const a=values[i],b=encoded.charCodeAt(i);
      ab+=a*b;aa+=a*a;bb+=b*b;
    }
    return aa&&bb?ab/Math.sqrt(aa*bb):0;
  }
  function identifyOriginal(gray,w,h){
    const f=frame(gray,w,h);
    if(!f)return null;
    // Subpixel registration compensates for anti-aliasing when a screenshot is
    // resized. A single transform must fit the dimensions at opposite corners.
    const score=(transform,i)=>{
      const values=sample(gray,w,h,transform,marks[i]);
      return values?similarity(values,printed[i]):0;
    };
    let best=f,quality=0;
    for(const ds of [-.0007,0,.0007])for(const dx of [-1,-.5,0,.5,1])for(const dy of [-1,-.5,0,.5,1]){
      const transform={x:f.x+dx,y:f.y+dy,scale:f.scale+ds};
      const q=score(transform,0)+score(transform,4)+score(transform,10);
      if(q>quality){quality=q;best=transform;}
    }
    if(quality<2.90)return null;
    const scores=marks.map((_,i)=>score(best,i));
    if(Math.min(...scores)<.95 || scores.reduce((a,b)=>a+b,0)/scores.length<.98)return null;
    // The source has no internal walls in this part of the main hall. Reject
    // a revision that adds a partition while retaining its dimension labels.
    const x0=Math.round(best.x+(911-1463)*best.scale),x1=Math.round(best.x-20*best.scale);
    const y0=Math.round(best.y+65*best.scale),y1=Math.round(best.y+737*best.scale);
    let ink=0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(gray[y*w+x]<160)ink++;
    if(ink>(x1-x0)*(y1-y0)*.00035)return null;
    return 'jinan';
  }
  // Register the second worksheet to its two outside walls and frontage.
  // Printing or resizing can stretch the drawing differently on each axis.
  // The reported lengths are read from the sheet, never from these transforms.
  function doubleBayFrame(gray,w,h){
    if(w<680||h<650)return null;
    const y0=Math.floor(h*.15),y1=Math.ceil(h*.79);
    const column=x=>{
      let sum=0;
      for(let y=y0;y<y1;y++)sum+=255-gray[y*w+x];
      return sum;
    };
    const left=peak(Math.floor(w*.025),Math.ceil(w*.16),column);
    const right=peak(Math.floor(w*.85),Math.ceil(w*.985),column);
    if(Math.min(left.best,right.best)<(y1-y0)*120)return null;
    const span=right.position-left.position;
    const row=(y,a,b)=>{
      let sum=0;
      for(let x=left.position+Math.round(a*span);x<left.position+Math.round(b*span);x++)sum+=255-gray[y*w+x];
      return sum;
    };
    const top=peak(Math.floor(h*.055),Math.ceil(h*.16),y=>row(y,.045,.32)+row(y,.72,.96));
    const base=peak(Math.floor(h*.76),Math.ceil(h*.9),y=>row(y,.33,.99));
    if(top.best<span*.515*125 || base.best<span*.66*135)return null;
    return {x:right.position,y:top.position,rightRef:1497,topRef:147,xScale:span/1380,yScale:(base.position-top.position)/1091};
  }
  function identifyDoubleBay(gray,w,h){
    const frame=doubleBayFrame(gray,w,h);
    if(!frame)return null;
    const score=(f,i)=>{
      const [patch,signature]=doubleBayInk[i],values=sample(gray,w,h,f,patch);
      return values?similarity(values,signature):null;
    };
    let best=frame,quality=0;
    for(const dx of [-1,-.5,0,.5,1])for(const dy of [-1,-.5,0,.5,1]){
      for(const sx of [-.0006,0,.0006])for(const sy of [-.0008,0,.0008]){
        const f={...frame,x:frame.x+dx,y:frame.y+dy,xScale:frame.xScale+sx,yScale:frame.yScale+sy};
        const q=score(f,0)+score(f,2)+score(f,3)+score(f,8);
        if(q>quality){quality=q;best=f;}
      }
    }
    // Window labels and the primary width must be present for the curated survey.
    // Do not infer openings from a similar silhouette or from a filename.
    const scores=doubleBayInk.map((_,i)=>score(best,i));
    const visible=scores.filter(v=>v!==null);
    if([0,2,3,6,7,9,10,11,12,13].some(i=>(scores[i]??0)<.84) ||
      Math.min(...visible)<.78 || visible.reduce((a,b)=>a+b,0)/visible.length<.907)return null;
    // Reject an altered worksheet with a new heavy wall in the empty hall.
    const x0=Math.round(best.x+(145-1497)*best.xScale),x1=Math.round(best.x+(1460-1497)*best.xScale);
    const y0=Math.round(best.y+(385-147)*best.yScale),y1=Math.round(best.y+(820-147)*best.yScale);
    let ink=0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const i=y*w+x;
      if(gray[i]<145 && gray[i+w]<145 && gray[i+1]<145)ink++;
    }
    if(ink>(x1-x0)*(y1-y0)*.002)return null;
    return 'jinan-new';
  }
  function identify(gray,w,h){
    return identifyOriginal(gray,w,h) || identifyDoubleBay(gray,w,h);
  }
  const api={identify};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.PlannerPrintedSheet=api;
})(globalThis);
