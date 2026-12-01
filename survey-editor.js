/* Offline survey digitizer. Survey distances are metres. Image points retain native pixel coordinates. */
(function(root){
  'use strict';
  const ns='http://www.w3.org/2000/svg', eps=1e-7;
  const maxFileBytes=32*1024*1024, maxDataChars=4*Math.ceil(maxFileBytes/3)+128;
  const mm=n=>Math.round(n*1000)/1000;
  const px=n=>Math.round(n*100)/100;
  const same=(a,b)=>a && b && Math.abs(a.x-b.x)<eps && Math.abs(a.y-b.y)<eps;
  const validPoint=p=>p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const copy=o=>JSON.parse(JSON.stringify(o));
  const metre=n=>Number.isFinite(n)?String(mm(n)):'—';
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function elem(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
  function btn(txt,fn,cls=''){const b=elem('button','se-btn '+cls,txt);b.type='button';b.onclick=fn;return b;}
  function field(txt,control){const l=elem('label','se-field');l.append(elem('span','',txt),control);return l;}
  function num(value,onEdit,{min,step='any'}={}){
    const n=elem('input');n.type='number';n.step=step;if(min!=null)n.min=min;
    n.value=Number.isFinite(value)?value:'';n.oninput=()=>onEdit(n.valueAsNumber);return n;
  }
  function section(title,open=false){const s=elem('details','se-section');s.open=open;s.append(elem('summary','',title));return s;}
  function group(...nodes){const d=elem('div','se-actions');d.append(...nodes);return d;}
  function signedArea(points){
    if(!points.length)return 0;
    const origin=points[0];
    return points.reduce((sum,a,i)=>{const b=points[(i+1)%points.length];return sum+(a.x-origin.x)*(b.y-origin.y)-(b.x-origin.x)*(a.y-origin.y);},0)/2;
  }
  function outlineError(points,checkDirection=true) {
    if(points.length<4 || points.length>160)return '请录入 4–160 个内墙角点。';
    if(!points.every(p=>validPoint(p)&&Math.abs(p.x)<=1e8&&Math.abs(p.y)<=1e8))return '请补全所有顶点的 X、Y 坐标。';
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const width=Math.max(...xs)-Math.min(...xs),depth=Math.max(...ys)-Math.min(...ys);
    if(Math.min(width,depth)<2-eps || Math.max(width,depth)>40+eps)return '户型东西、南北包络尺寸须各为 2–40 m。';
    const len=points.length;
    for(let i=0;i<len;i++){
      const a=points[i],b=points[(i+1)%len],c=points[(i+2)%len];
      if(same(a,b))return '墙 '+(i+1)+' 的两个端点重合。';
      if(Math.abs(a.x-b.x)>eps && Math.abs(a.y-b.y)>eps)return '墙 '+(i+1)+' 须水平或垂直。请核对相邻两点的坐标。';
      if((b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y)<-eps)return '墙 '+(i+1)+' 与下一墙段折返重叠。';
      for(let j=i+2;j<len;j++){
        if(i===0 && j===len-1)continue;
        const d=points[j],e=points[(j+1)%len];
        const overlap=k=>Math.min(Math.max(a[k],b[k]),Math.max(d[k],e[k]))>=Math.max(Math.min(a[k],b[k]),Math.min(d[k],e[k]))-eps;
        if(overlap('x')&&overlap('y'))return '墙 '+(i+1)+' 与墙 '+(j+1)+' 相交或接触，请调整角点。';
      }
    }
    if(Math.abs(signedArea(points))<eps)return '轮廓没有围成面积。';
    if(checkDirection && signedArea(points)<0)return '当前轮廓为顺时针。可用“反转边序”转为逆时针并保留门窗位置。';
    return '';
  }
  function obstacleInside(o,points){
    const levels=[o.y,o.y+o.d,...points.map(p=>p.y).filter(y=>y>o.y+eps&&y<o.y+o.d-eps)].sort((a,b)=>a-b);
    for(let i=1;i<levels.length;i++){
      if(levels[i]-levels[i-1]<eps)continue;
      const y=(levels[i]+levels[i-1])/2;
      const crossings=points.flatMap((a,j)=>{const b=points[(j+1)%points.length];return y>Math.min(a.y,b.y)&&y<Math.max(a.y,b.y)?[a.x]:[];}).sort((a,b)=>a-b);
      if(!crossings.some((x,j)=>j%2===0 && o.x>=x-eps && o.x+o.w<=crossings[j+1]+eps))return false;
    }
    return true;
  }
  function normalizePoints(points){
    const result=points.map(p=>({x:Number.isFinite(p?.x)?mm(p.x):NaN,y:Number.isFinite(p?.y)?mm(p.y):NaN}));
    if(result.length>1 && same(result[0],result[result.length-1]))result.pop();
    return result;
  }
  function checkSurvey(s,height){
    const p=s.outline,problem=outlineError(p);if(problem)return problem;
    const spans=[];
    for(const [i,o] of [s.entrance,...s.windows].entries()){
      const name=i?'窗 '+i:'入口',w=i?o.w:o.width;
      const a=p[o.edge],b=p[(o.edge+1)%p.length];
      if(!Number.isInteger(o.edge)||!a)return '请为'+name+'选择墙边。';
      if(!Number.isFinite(o.offset)||o.offset<0 || !Number.isFinite(w)||w<=0||o.offset+w>distance(a,b)+eps)return name+'的距起点距离或洞宽超出所选墙边。';
      if(i && (!Number.isFinite(o.sill)||o.sill<0||!Number.isFinite(o.h)||o.h<.01||w<.01))return name+'须填写窗台高、洞高和洞宽。洞宽高至少 0.01 m。';
      if(i && Number.isFinite(height) && o.sill+o.h>height+eps)return name+'的窗顶超过净高。';
      if(spans.some(v=>v.edge===o.edge && v.start<o.offset+w-eps && v.end>o.offset+eps))return name+'与同一边上的其他门窗重叠。';
      spans.push({edge:o.edge,start:o.offset,end:o.offset+w});
    }
    if(s.windows.length>120||s.obstacles.length>96)return '最多可登记 120 扇窗和 96 个固定障碍。';
    for(const [i,o] of s.obstacles.entries()){
      const name='障碍 '+(i+1);
      if(![o.x,o.y,o.w,o.d].every(n=>Number.isFinite(n)&&Math.abs(n)<=1e8)||Math.min(o.w,o.d)<=0||(o.h!=null&&(!Number.isFinite(o.h)||o.h<=0)))return name+'须填写西南角坐标和正数宽深。';
      if(Number.isFinite(height) && o.h>height+eps)return name+'的高度超过净高。';
      if(!obstacleInside(o,p))return name+'跨出户型轮廓。';
      if(s.obstacles.slice(0,i).some(a=>a.x<o.x+o.w-eps&&a.x+a.w>o.x+eps&&a.y<o.y+o.d-eps&&a.y+a.d>o.y+eps))return name+'与另一固定障碍重叠。';
    }
    return '';
  }
  function isValid(s,height) {
    if(!s || !Array.isArray(s.outline) || !Array.isArray(s.obstacles) || !Array.isArray(s.windows) || !s.entrance ||
      s.outline.length>161 || s.obstacles.length>96 || s.windows.length>120 || !Array.from(s.outline).every(validPoint) ||
      [...s.obstacles,...s.windows].some(o=>!o || typeof o!=='object'))return false;
    const pts=s.outline.slice();
    if(pts.length>1 && same(pts[0],pts.at(-1)))pts.pop();
    return !checkSurvey({...s,outline:pts},height);
  }
  let active=null;
  function open(options={}) {
    if(active?.open){active.focus();return active;}
    const source=options.survey || {}, initial=source.outline || [];
    let points=normalizePoints(initial), entrance={edge:0,offset:0,width:1.5,...source.entrance};
    let windows=(source.windows || []).map(w=>({...w})), obstacles=(source.obstacles || []).map(o=>({...o}));
    let imageUrl='',photo=null,cal=null,savedCal=source.calibration?copy(source.calibration):null;
    let mode='pan',draft=[],candidate=null,marks=[],obstacleStart=null,view=null,drag=null,loadId=0,traceId=0;
    let loading=false, busy=false;
    const dialog=elem('dialog','se-dialog');active=dialog;dialog.id='survey-editor-dialog';
    dialog.setAttribute('aria-labelledby','se-title');
    const previous=document.activeElement;
    const head=elem('header','se-head'),title=elem('h2','','测绘户型');title.id='se-title';
    head.append(title,btn('关闭',()=>dialog.close()));const content=elem('div','se-body');
    const work=elem('div','se-work'),side=elem('div','se-side');
    const footer=elem('footer','se-foot'), message=elem('p','se-message');message.setAttribute('role','status');
    const apply=btn('应用此户型',submit,'se-primary');apply.id='se-apply';footer.append(message,apply);
    const nameInput=elem('input');nameInput.type='text';nameInput.maxLength=80;nameInput.value=String(options.name || '测绘户型').slice(0,80);
    const file=elem('input');file.type='file';file.accept='image/png,image/jpeg,image/webp,image/gif,image/bmp';file.hidden=true;
    const toolbar=elem('div','se-toolbar'), imageButton=btn('选择底图',()=>file.click());imageButton.id='se-load-file';
    const rotateImage=btn('右转底图',rotatePhoto);rotateImage.id='se-rotate-image';
    const clearImage=btn('移除底图',()=>{loadId++;traceId++;loading=false;busy=false;imageUrl='';photo=null;cal=null;savedCal=null;marks=[];resetMode();fit();refresh();say('已移除底图，已录入的米制坐标仍可编辑。');});
    toolbar.append(imageButton,file,rotateImage,clearImage);
    const stage=elem('div','se-stage'), svg=document.createElementNS(ns,'svg');svg.id='se-map';svg.setAttribute('aria-label','底图与测绘轮廓');stage.append(svg);
    const help=elem('p','se-help'),tools=elem('div','se-tools');
    const modes={};
    function modeButton(key,txt,fn){
      const b=btn(txt,fn || (()=>setMode(key)));b.id='se-mode-'+key;modes[key]=b;return b;
    }
    const pan=modeButton('pan','平移'),calibrate=modeButton('scale','标定两点'),trace=modeButton('draw','逐点描边');
    const block=modeButton('block','框选障碍'),detect=btn('识别轮廓候选',detectOutline);detect.id='se-detect';
    tools.append(pan,calibrate,trace,block,detect);
    const zoom=group(btn('−',()=>zoomAt(1.35)),btn('＋',()=>zoomAt(1/1.35)),btn('适配',()=>{fit();paint();}));
    zoom.classList.add('se-zoom');
    const taskbar=elem('div','se-taskbar'),closeDraft=btn('采用描边',()=>adopt(draft)),undo=btn('撤销一点',()=>{draft.pop();refresh();});
    const adoptCandidate=btn('采用候选轮廓',()=>adopt(candidate));adoptCandidate.id='se-adopt-candidate';
    const cancelDraft=btn('取消本次操作',()=>{resetMode();refresh();say('已返回查看模式。');});
    taskbar.append(undo,closeDraft,adoptCandidate,cancelDraft);
    work.append(toolbar,stage,zoom,tools,help,taskbar);
    const sImage=section('底图与比例',true),scaleLength=num(savedCal?.length ?? 1,()=>{} ,{min:.001});
    scaleLength.id='se-length';const ratioText=elem('p','se-note'), commitScale=btn('确认标尺',commitCalibration);commitScale.id='se-confirm-scale';
    const scaleBox=elem('div','se-scale');scaleBox.append(field('两点实际距离 (m)',scaleLength),commitScale);
    const anchorSelect=elem('select'),anchorField=field('将标尺起点对齐至',anchorSelect);anchorSelect.id='se-scale-anchor';
    const urlBox=section('使用已有底图地址');const urlInput=elem('input');urlInput.type='text';urlInput.placeholder='图片地址或本地 data URL';
    urlBox.append(field('底图地址',urlInput),btn('打开地址',()=>loadPicture(urlInput.value.trim())));
    sImage.append(scaleBox,anchorField,ratioText,urlBox);
    const sPoints=section('顶点坐标 · 米',true), pointBox=elem('div','se-coords');
    const addPoint=btn('新增顶点',()=>{changePoints([...points,{x:NaN,y:NaN}]);});
    const reverse=btn('反转边序',reverseEdges);
    sPoints.append(elem('p','se-note','X 向东，Y 向北。沿内墙逆时针录点；最后一点自动连回顶点 1。非等比手稿请逐点填写实测坐标。'),pointBox,group(addPoint,reverse));
    const lengthEdit=section('按墙长修正'), lengthGrid=elem('div','se-grid'), wallSelect=elem('select');
    wallSelect.id='se-length-edge';
    const wallLength=num(null,()=>{},{min:.001});wallLength.id='se-wall-length';
    wallSelect.onchange=showWallLength;
    const adjust=btn('按实测长度修正',adjustWall);adjust.id='se-adjust-wall';
    lengthGrid.append(field('测量墙边',wallSelect),field('实测长度 (m)',wallLength));
    lengthEdit.append(elem('p','se-note','固定所选墙的起点，平移终点处相邻的整段直墙。门窗沿原墙起点的偏移保持不变。'),lengthGrid,adjust);sPoints.append(lengthEdit);
    const sDoor=section('入口与窗洞 · 米',true),doorBox=elem('div'),winBox=elem('div');
    const addWindow=btn('新增窗洞',()=>{windows.push({edge:null,offset:0,w:1.2,sill:.9,h:1.2});refresh();});addWindow.id='se-add-window';
    sDoor.append(elem('p','se-note','墙 1 从顶点 1 指向顶点 2。入口及窗洞偏移沿所选墙的起点向终点量。'),doorBox,winBox,addWindow);
    const sBlock=section('柱与固定墙 · 米'),blockBox=elem('div');
    const addBlock=btn('新增禁布矩形',()=>{obstacles.push({x:NaN,y:NaN,w:NaN,d:NaN,label:'柱'});refresh();});
    sBlock.append(elem('p','se-note','填写矩形西南角 X / Y、东西宽及南北深。'),blockBox,addBlock);
    side.append(field('方案名称',nameInput),sImage,sPoints,sDoor,sBlock);
    content.append(work,side);dialog.append(head,content,footer);document.body.append(dialog);dialog.showModal();
    function say(text,error=false){message.textContent=text;message.classList.toggle('se-error',error);}
    function resetMode(){mode='pan';draft=[];candidate=null;obstacleStart=null;marks=cal?copy(cal.points):[];}
    function setMode(next){
      traceId++;busy=false;mode=next;obstacleStart=null;
      if(next==='scale'){marks=[];sImage.open=true;}
      else marks=cal?copy(cal.points):[];
      if(next==='draw')candidate=null;
      if(next==='draw' && !photo){sPoints.open=true;}
      refresh();
    }
    function checkedCal(c,img){
      return c && (c.sketchAngle==null || Number.isFinite(c.sketchAngle) && Math.abs(c.sketchAngle)<=Math.PI/4+.001) && (c.rotation==null || [0,1,2,3].includes(c.rotation)) && c.imageWidth===img.naturalWidth && c.imageHeight===img.naturalHeight && c.points?.length===2 &&
        c.points.every(validPoint) && distance(...c.points)>.01 && c.length>0 && Number.isFinite(c.length) && validPoint(c.origin);
    }
    async function loadPicture(raw,restore=false) {
      if(!raw){say('请选择底图文件或填写地址。',true);return;}
      if(raw.startsWith('data:') && raw.length>maxDataChars){say('底图文件超过 32 MB，请先缩小图片。',true);return;}
      let url;
      try {url=new URL(raw,document.baseURI);if(!['data:','blob:','file:','https:','http:'].includes(url.protocol) || (url.protocol==='data:'&&!/^data:image\//i.test(raw)))throw Error();}
      catch{say('请选择图片文件或填写有效的图片地址。',true);return;}
      const id=++loadId;traceId++;busy=false;loading=true;say('正在读取底图…');refresh();
      function read(cors) {
        return new Promise((resolve,reject)=>{const img=new Image();
          if(cors)img.crossOrigin='anonymous';
          img.onload=()=>resolve(img);img.onerror=reject;img.src=url.href;});
      }
      try{
        let img;
        if(['https:','http:'].includes(url.protocol) && url.origin!==location.origin){try{img=await read(true);}catch{img=await read(false);}}
        else img=await read(false);
        if(id!==loadId || !dialog.open)return;
        if(img.naturalWidth*img.naturalHeight>48e6 || Math.max(img.naturalWidth,img.naturalHeight)>32767){
          loading=false;refresh();say('底图解码尺寸过大，请缩至 4800 万像素以内，单边不超过 32767 像素。',true);return;
        }
        photo=img;imageUrl=raw;cal=restore && checkedCal(savedCal,img)?savedCal:null;
        marks=cal?copy(cal.points):[];savedCal=null;loading=false;resetMode();fit();refresh();
        say(cal?'已恢复底图及两点标尺。':'底图已打开，请点击“标定两点”，再填写实际距离。');
      }catch{if(id===loadId){loading=false;refresh();say('底图读取失败。请检查文件格式，或将图片下载到本机后选择文件。',true);}}
    }
    async function rotatePhoto(){
      if(!photo || loading)return;
      const old=photo, before={cal,marks,draft,candidate,obstacleStart,mode};
      const canvas=document.createElement('canvas');
      try{
        const scale=Math.min(1,8192/Math.max(old.naturalWidth,old.naturalHeight),Math.sqrt(12e6/(old.naturalWidth*old.naturalHeight)));
        canvas.width=Math.max(1,Math.round(old.naturalHeight*scale));canvas.height=Math.max(1,Math.round(old.naturalWidth*scale));
        const turn=p=>({x:(old.naturalHeight-p.y)*canvas.width/old.naturalHeight,y:p.x*canvas.height/old.naturalWidth});
        const ctx=canvas.getContext('2d');
        ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.translate(canvas.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(old,0,0,canvas.height,canvas.width);
        let url=canvas.toDataURL('image/png');if(url.length>maxDataChars)url=canvas.toDataURL('image/jpeg',.94);
        await loadPicture(url);
        if(!dialog.open || imageUrl!==url)return;
        if(before.cal){
          cal={...before.cal,points:before.cal.points.map(turn),origin:turn(before.cal.origin),rotation:((before.cal.rotation || 0)+1)%4,imageWidth:canvas.width,imageHeight:canvas.height};
        }
        marks=before.marks.map(turn);draft=before.draft.map(turn);candidate=before.candidate?.map(turn) || null;
        obstacleStart=before.obstacleStart?turn(before.obstacleStart):null;mode=before.mode;
        refresh();say('底图已顺时针旋转 90°。'+(scale<1?'已缩小超大底图并换算标尺。':'')+'已有米制坐标和门窗墙号已保留。');
      }catch{say('无法读取底图像素进行转正。请选用本机图片文件。',true);}
      finally{canvas.width=canvas.height=1;}
    }
    file.onchange=()=>{
      const f=file.files[0];if(!f)return;
      if(f.size>maxFileBytes){file.value='';say('底图文件超过 32 MB，请先缩小图片。',true);return;}
      const id=++loadId,reader=new FileReader();loading=true;refresh();
      reader.onload=()=>{if(id===loadId && dialog.open){loading=false;refresh();if(!options.name && nameInput.value==='测绘户型')nameInput.value=f.name.replace(/\.[^.]+$/,'');loadPicture(String(reader.result));}};
      reader.onerror=()=>{if(id===loadId){loading=false;refresh();say('无法读取所选文件。',true);}};
      reader.readAsDataURL(f);file.value='';
    };
    function commitCalibration() {
      const len=scaleLength.valueAsNumber;
      if(!photo || marks.length!==2 || distance(...marks)<1 || !(len>0) || !Number.isFinite(len)){say('请在底图上点击两个不同的端点，并填写正数实测距离。',true);return;}
      const origin=cal?.origin || {x:0,y:photo.naturalHeight};
      cal={points:copy(marks),length:len,origin,imageWidth:photo.naturalWidth,imageHeight:photo.naturalHeight,rotation:cal?.rotation || 0,...(cal?.sketchAngle?{sketchAngle:cal.sketchAngle}:{})};
      if(anchorSelect.value!==''){
        const p=points[Number(anchorSelect.value)];
        if(validPoint(p)){
          const v=rotateVector(p.x,-p.y,cal.rotation),scale=mpp();
          cal.origin={x:marks[0].x-v.x/scale,y:marks[0].y-v.y/scale};
        }
      }
      mode=candidate?'candidate':draft.length?'draw':'pan';obstacleStart=null;refresh();
      say(candidate?'标尺已确认，可以采用并编辑候选轮廓。':points.length?'已更新标尺，已有米制顶点与障碍数值已保留。':'标尺已确认。可描轮廓、识别候选或在右侧录入坐标。');
    }
    function mpp(){return cal?cal.length/distance(...cal.points):1/40;}
    function rotateVector(x,y,turn,skew=cal?.sketchAngle || 0){
      const angle=turn*Math.PI/2+skew,co=Math.cos(angle),si=Math.sin(angle);
      return {x:x*co-y*si,y:x*si+y*co};
    }
    function metricToMap(p){const scale=mpp(),origin=cal?.origin || {x:0,y:0},v=rotateVector(p.x,-p.y,cal?.rotation || 0);return {x:origin.x+v.x/scale,y:origin.y+v.y/scale};}
    function mapToMetric(p){const scale=mpp(),origin=cal?.origin || {x:0,y:0},v=rotateVector(p.x-origin.x,p.y-origin.y,(4-(cal?.rotation || 0))%4,-(cal?.sketchAngle || 0));return {x:mm(v.x*scale),y:mm(-v.y*scale)};}
    function fit() {
      if(photo){view={x:0,y:0,w:photo.naturalWidth,h:photo.naturalHeight};return;}
      const q=points.filter(validPoint).map(metricToMap);if(!q.length){view={x:-35,y:-380,w:530,h:420};return;}
      const xs=q.map(a=>a.x),ys=q.map(a=>a.y),dx=Math.max(80,Math.max(...xs)-Math.min(...xs)),dy=Math.max(80,Math.max(...ys)-Math.min(...ys));
      const gap=Math.max(dx,dy)*.09;view={x:Math.min(...xs)-gap,y:Math.min(...ys)-gap,w:dx+2*gap,h:dy+2*gap};
    }
    function mapPoint(e){const ct=svg.getScreenCTM();if(!ct)return null;const a=svg.createSVGPoint();a.x=e.clientX;a.y=e.clientY;return a.matrixTransform(ct.inverse());}
    function zoomAt(f,center){if(!view)return;const base=photo?Math.max(photo.naturalWidth,photo.naturalHeight):Math.max(500,...points.filter(validPoint).flatMap(p=>[Math.abs(p.x)*40,Math.abs(p.y)*40]).slice(0,320));
      if(view.w*f<Math.min(10,base/100) || view.w*f>base*100)return;
      const c=center || {x:view.x+view.w/2,y:view.y+view.h/2};view={x:c.x+(view.x-c.x)*f,y:c.y+(view.y-c.y)*f,w:view.w*f,h:view.h*f};paint();}
    function paint(){
      if(!view)fit();
      svg.setAttribute('viewBox',[view.x,view.y,view.w,view.h].join(' '));svg.replaceChildren();
      const unit=1/(svg.getScreenCTM()?.a || 1);
      function shape(tag,attrs,txt){const g=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))g.setAttribute(k,v);if(txt!=null)g.textContent=txt;svg.append(g);return g;}
      function line(a,b,color,width=2,dashed=false){shape('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:color,'vector-effect':'non-scaling-stroke','stroke-width':width,'stroke-dasharray':dashed?'5 4':''});}
      function dot(p,c,r=4){shape('circle',{cx:p.x,cy:p.y,r:r*unit,fill:c,stroke:'white','stroke-width':1,'vector-effect':'non-scaling-stroke'});}
      function label(p,text,color,dy=0){shape('text',{x:p.x,y:p.y+dy*unit,'font-size':11*unit,'font-weight':650,'text-anchor':'middle',fill:color,stroke:'white','stroke-width':3*unit,'paint-order':'stroke'},text);}
      if(photo)shape('image',{href:photo.src,x:0,y:0,width:photo.naturalWidth,height:photo.naturalHeight});
      const mapped=points.map(metricToMap);
      if((!photo || cal) && mapped.length && mapped.every(validPoint)){
        shape('polygon',{points:mapped.map(p=>p.x+','+p.y).join(' '),fill:'#599461','fill-opacity':.13,stroke:'#266a50','stroke-width':2,'vector-effect':'non-scaling-stroke'});
        for(const [i,a] of mapped.entries()){const b=mapped[(i+1)%mapped.length];dot(a,'#296b52',3);
          label(a,String(i+1),'#164c35',-6);if(distance(a,b)>45*unit)label({x:(a.x+b.x)/2,y:(a.y+b.y)/2},'墙 '+(i+1),'#355a4e',-4);}
        for(const [i,o] of [entrance,...windows].entries()){
          const a=mapped[o.edge],b=mapped[(o.edge+1)%mapped.length],w=i?o.w:o.width;if(!a||!b||!Number.isFinite(o.offset)||!Number.isFinite(w))continue;
          const len=distance(a,b);if(!len)continue;const dx=(b.x-a.x)/len/mpp(),dy=(b.y-a.y)/len/mpp();const start={x:a.x+o.offset*dx,y:a.y+o.offset*dy},end={x:start.x+w*dx,y:start.y+w*dy};
          line(start,end,i?'#397fbb':'#c87227',5);label({x:(start.x+end.x)/2,y:(start.y+end.y)/2},i?'窗 '+i:'入口',i?'#245d83':'#994e15',13);
        }
        for(const o of obstacles){if(![o.x,o.y,o.w,o.d].every(Number.isFinite) || o.w<=0||o.d<=0)continue;
          const a=metricToMap(o),b=metricToMap({x:o.x+o.w,y:o.y+o.d});shape('rect',{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y),fill:'#ad6f59','fill-opacity':.55,stroke:'#9b5443','vector-effect':'non-scaling-stroke'});}
      }
      const tracePoints=candidate || draft;
      if(tracePoints?.length){shape(candidate?'polygon':'polyline',{points:tracePoints.map(p=>p.x+','+p.y).join(' '),fill:candidate?'#bb8534':'none','fill-opacity':.14,stroke:'#b67716','stroke-width':2.5,'stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'});tracePoints.forEach(p=>dot(p,'#b67716',3));}
      if(mode==='scale' || cal){const anchors=mode==='scale'?marks:cal.points;if(anchors.length===2)line(anchors[0],anchors[1],'#815a98',2,true);anchors.forEach((p,i)=>{dot(p,'#815a98');label(p,'标尺 '+(i+1),'#684980',-7);});}
      if(obstacleStart)dot(obstacleStart,'#9b5443');
    }
    function edits() {return [entrance,...windows];}
    function edgeSelect(o) {
      const select=elem('select');select.append(new Option('选择墙边',''));
      for(const [i,a] of points.entries()){
        const b=points[(i+1)%points.length],len=validPoint(a)&&validPoint(b)?' · '+metre(distance(a,b))+' m':'';
        select.append(new Option('墙 '+(i+1)+' 〔'+(i+1)+' → '+((i+1)%points.length+1)+'〕'+len,String(i)));
      }
      select.value=Number.isInteger(o.edge)?String(o.edge):'';
      select.onchange=()=>{o.edge=select.value===''?null:Number(select.value);paint();};
      return select;
    }
    function numericField(o,k,label,optional=false){
      const input=num(o[k],n=>{if(optional && !Number.isFinite(n))delete o[k];else o[k]=n;paint();});
      input.dataset.key=k;return field(label,input);
    }
    function featureRows(){
      const doorGrid=elem('div','se-grid');
      const doorEdge=edgeSelect(entrance);doorEdge.id='se-door-edge';
      const de=field('入口所在墙',doorEdge);de.classList.add('se-wide');
      doorGrid.append(de,numericField(entrance,'offset','距墙起点 (m)'),numericField(entrance,'width','入口净宽 (m)'));
      doorBox.replaceChildren(doorGrid);winBox.replaceChildren();blockBox.replaceChildren();
      for(const [i,w] of windows.entries()){
        const row=elem('div','se-feature'), grid=elem('div','se-grid');
        const edge=field('所在墙',edgeSelect(w));edge.classList.add('se-wide');
        grid.append(edge,numericField(w,'offset','距起点 (m)'),numericField(w,'w','洞宽 (m)'),numericField(w,'sill','窗台高 (m)'),numericField(w,'h','洞高 (m)'));
        row.append(group(elem('strong','','窗 '+(i+1)),btn('删除',()=>{windows.splice(i,1);refresh();})),grid);winBox.append(row);
      }
      for(const [i,o] of obstacles.entries()){
        const row=elem('div','se-feature'),grid=elem('div','se-grid'),text=elem('input');
        text.maxLength=100;text.value=o.label || '';text.oninput=()=>{o.label=text.value;paint();};
        grid.append(field('名称',text),numericField(o,'h','高度 (m，可选)',true),numericField(o,'x','西南角 X'),numericField(o,'y','西南角 Y'),numericField(o,'w','东西宽'),numericField(o,'d','南北深'));
        row.append(group(elem('strong','','障碍 '+(i+1)),btn('删除',()=>{obstacles.splice(i,1);refresh();})),grid);blockBox.append(row);
      }
    }
    function pointRows(){
      const header=elem('div','se-point-row se-point-head');
      for(const t of ['顶点','X (m)','Y (m)',''])header.append(elem('span','',t));
      pointBox.replaceChildren(header);
      for(const [i,p] of points.entries()){
        const row=elem('div','se-point-row');row.append(elem('span','',String(i+1)));
        for(const k of ['x','y']) {
          const n=num(p[k],v=>{p[k]=v;paint();});n.dataset.axis=k;n.setAttribute('aria-label','顶点 '+(i+1)+' '+k.toUpperCase());
          n.onchange=()=>{featureRows();wallChoices();if(!photo&&points.every(validPoint)){fit();paint();}};
          row.append(n);
        }
        const remove=btn('×',()=>changePoints(points.filter((_,j)=>j!==i)));remove.setAttribute('aria-label','删除顶点 '+(i+1));row.append(remove);
        pointBox.append(row);
      }
    }
    function wallChoices(){
      const index=wallSelect.value;
      const anchor=anchorSelect.value;anchorSelect.replaceChildren(new Option('沿用坐标原点',''));
      points.forEach((p,i)=>{if(validPoint(p))anchorSelect.add(new Option('顶点 '+(i+1)+'  ('+metre(p.x)+', '+metre(p.y)+')',String(i)));});
      if(anchor!=='' && validPoint(points[Number(anchor)]))anchorSelect.value=anchor;
      anchorField.hidden=!photo || !points.length;
      wallSelect.replaceChildren();
      for(let i=0;i<points.length;i++)wallSelect.add(new Option('墙 '+(i+1)+' 〔'+(i+1)+' → '+((i+1)%points.length+1)+'〕',String(i)));
      if(index!=='' && Number(index)<points.length)wallSelect.value=index;
      showWallLength();adjust.disabled=points.length<4;
    }
    function showWallLength(){
      const i=Number(wallSelect.value),a=points[i],b=points[(i+1)%points.length];
      wallLength.value=validPoint(a)&&validPoint(b)?String(mm(distance(a,b))):'';
    }
    function adjustWall(){
      const issue=outlineError(points);if(issue){say(issue+' 请先核对顶点。',true);return;}
      const n=points.length,i=Number(wallSelect.value),first=(i+1)%n,corner=(i+2)%n;
      const a=points[i],b=points[first],horizontal=Math.abs(a.y-b.y)<eps;
      const axis=horizontal?'x':'y',target=wallLength.valueAsNumber;
      if(!Number.isFinite(target)||target<=0){say('请输入正数实测墙长。',true);return;}
      if(Math.abs(points[corner][axis]-b[axis])>eps){say('该终点位于同一直墙的分段处，不能平移相邻转角。请改选以转角结束的墙，或按米制顶点修改。',true);return;}
      const delta=Math.sign(b[axis]-a[axis])*(mm(target)-distance(a,b));
      const next=points.map(p=>({...p}));let j=first;
      // Collinear window-break vertices move with the straight wall at this corner.
      do{next[j][axis]=mm(points[j][axis]+delta);j=(j+1)%n;}while(j!==i && Math.abs(points[j][axis]-b[axis])<eps);
      const invalid=outlineError(next);
      if(invalid){say('未调整。'+invalid,true);return;}
      for(let k=0;k<n;k++){
        const to=(k+1)%n,old=points[to][axis]-points[k][axis],after=next[to][axis]-next[k][axis];
        if(old*after < -eps){say('未调整。修正会翻转相邻墙段，请按米制顶点修改。',true);return;}
      }
      for(const [k,o] of edits().entries()){
        if(!Number.isInteger(o.edge) || !next[o.edge])continue;
        const end=(o.edge+1)%n,old=distance(points[o.edge],points[end]),len=distance(next[o.edge],next[end]);
        if(len<old-eps && o.offset+(o.w ?? o.width)>len+eps){say('未调整。墙 '+(o.edge+1)+' 缩短后容不下'+(k?'窗 '+k:'入口')+'的偏移和洞宽。',true);return;}
      }
      for(const [k,o] of obstacles.entries()){
        if([o.x,o.y,o.w,o.d].every(Number.isFinite)&&o.w>0&&o.d>0&&obstacleInside(o,points)&&!obstacleInside(o,next)){say('未调整。修正会使障碍 '+(k+1)+' 跨出户型。',true);return;}
      }
      points=next;if(!photo)fit();refresh();say('墙 '+(i+1)+' 已从 '+metre(distance(a,b))+' m 修正为 '+metre(target)+' m。已核对轮廓和受影响的门窗、障碍。');
    }
    function refresh() {
      pointRows();featureRows();wallChoices();
      clearImage.hidden=!photo && !loading;detect.disabled=!photo || busy || loading;
      rotateImage.hidden=!photo;rotateImage.disabled=busy || loading;
      calibrate.disabled=!photo || loading;block.disabled=!!photo&&!cal;addPoint.disabled=points.length>=160;
      addWindow.disabled=windows.length>=120;addBlock.disabled=obstacles.length>=96;
      clearImage.title='保留已录入的米制坐标';closeDraft.hidden=!draft.length;undo.hidden=!draft.length;
      adoptCandidate.hidden=!candidate;adoptCandidate.disabled=!!photo&&!cal;closeDraft.disabled=draft.length<4 || (!!photo&&!cal);
      cancelDraft.hidden=mode==='pan'&&!candidate&&!draft.length;commitScale.disabled=!photo || marks.length!==2;
      apply.disabled=loading || (!!photo && !cal);
      const instructions={pan:photo?'拖动平移，滚轮缩放。':'按米录入顶点，或先选择底图。',scale:'在图上下两次点击，标出一段已知长度的两个端点。',draw:'沿净边逐点点击，相邻边会吸附为水平或垂直。末点需与起点同横或同纵。',block:'依次点击柱或固定墙矩形的两个对角。',candidate:'橙色虚线为识别候选，可采用后逐点修正。'};
      help.textContent=instructions[mode]+((candidate||draft.length)&&photo&&!cal?' 采用前请先标定实际长度。':'');
      ratioText.textContent=cal?'已标定 '+metre(cal.length)+' m，原图每像素约 '+Number((mpp()*1000).toFixed(2))+' mm。':'有底图时须先完成两点标尺；纯坐标录入可直接使用米。';
      for(const [k,b] of Object.entries(modes))b.setAttribute('aria-pressed',String(mode===k));
      reverse.disabled=points.length<3 || !points.every(validPoint);svg.dataset.mode=mode;
      paint();
    }
    function changePoints(next) {
      // Retain each opening on its physical directed segment. If that segment
      // disappears, require an explicit selection instead of silently reindexing it.
      const old=points;let detached=false;
      if(old.length>=3)for(const o of edits()){
        if(!Number.isInteger(o.edge) || !old[o.edge])continue;
        const a=old[o.edge],b=old[(o.edge+1)%old.length];
        const eq=(p,q)=>p===q||(validPoint(p)&&validPoint(q)&&same(p,q));
        const id=next.findIndex((v,j)=>eq(v,a)&&eq(next[(j+1)%next.length],b));
        if(id!==-1){o.edge=id;continue;}
        const rev=next.findIndex((v,j)=>eq(v,b)&&eq(next[(j+1)%next.length],a));
        if(rev!==-1 && Number.isFinite(o.offset) && Number.isFinite(o.w ?? o.width)){
          o.edge=rev;o.offset=mm(distance(a,b)-o.offset-(o.w ?? o.width));
        }else{o.edge=null;detached=true;}
      }
      points=next;if(!photo)fit();refresh();
      if(detached)say('轮廓已更改。原有门窗的墙段已变化，请重新指定标为“选择墙边”的项目。',true);
      return detached;
    }
    function reverseEdges(){
      if(points.length<3)return;
      const trouble=outlineError(points,false);if(trouble){say(trouble,true);return;}
      const ordered=[points[0],...points.slice(1).reverse()];
      changePoints(ordered);
      say('已反转边序并重算原墙上的门窗偏移，起始顶点保持原位。'+(signedArea(points)>0?'当前为逆时针。':'当前为顺时针。'));
    }
    function adopt(raw) {
      if(!raw || raw.length<4 || (photo&&!cal)){say('请先完成标尺和至少四个角点。',true);return;}
      let sourcePoints=raw.slice();
      if(same(sourcePoints[0],sourcePoints.at(-1)))sourcePoints.pop();
      if(sourcePoints.length<4 || sourcePoints.length>160 || !sourcePoints.every(validPoint)){say('候选轮廓须含 4–160 个有限坐标的角点。',true);return;}
      if(photo && !points.length){
        const coords=sourcePoints.map(mapToMetric);
        cal.origin=metricToMap({x:Math.min(...coords.map(p=>p.x)),y:Math.min(...coords.map(p=>p.y))});
      }
      let next=normalizePoints(sourcePoints.map(mapToMetric));
      if(mode!=='candidate' && raw===draft && Math.abs(next[0].x-next.at(-1).x)>eps && Math.abs(next[0].y-next.at(-1).y)>eps){say('末点与起点无法正交闭合，请继续添加角点。',true);return;}
      // A new image trace has no assigned edge numbers. Number it counterclockwise
      // before exposing it; changePoints preserves or detaches old measured openings.
      if(signedArea(next)<0)next=[next[0],...next.slice(1).reverse()];
      resetMode();const detached=changePoints(next);sPoints.open=true;
      if(!detached)say('已采用 '+next.length+' 个顶点，按逆时针编号。请核对坐标、入口及窗洞后应用。');
    }
    async function detectOutline(){
      if(!photo)return;
      if(typeof root.PlannerSurveyTrace?.detect!=='function'){say('当前版本没有加载轮廓识别模块，仍可逐点描边。',true);return;}
      const request=++traceId, img=photo;busy=true;detect.disabled=true;say('正在分析原图轮廓…');
      await new Promise(resolve=>setTimeout(resolve,0));
      const canvas=document.createElement('canvas');
      try {
        const scale=Math.min(1,2600/Math.max(img.naturalWidth,img.naturalHeight));
        canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
        canvas.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0,canvas.width,canvas.height);
        const result=await root.PlannerSurveyTrace.detect(canvas);
        if(!dialog.open || request!==traceId || img!==photo)return;
        if(!Array.isArray(result?.outline)||result.outline.length<4||result.outline.length>161||!result.outline.every(validPoint))throw Error('未找到可编辑的正交候选，请使用逐点描边。');
        candidate=result.outline.map(p=>({x:p.x*img.naturalWidth/canvas.width,y:p.y*img.naturalHeight/canvas.height}));draft=[];mode='candidate';busy=false;refresh();
        say(cal?'识别得到候选轮廓。请对照底图，确认后再采用。':'已得到轮廓候选。请先标定两点，再采用候选。');
      }catch(e){if(request===traceId){busy=false;refresh();say(e.name==='SecurityError'?'地址不允许读取像素。请选择本机图片文件进行识别。':e.message || '识别失败，请改为逐点描边。',true);}}
      finally{canvas.width=canvas.height=1;}
    }
    function acceptClick(raw){
      if(!raw)return;
      const p={x:px(raw.x),y:px(raw.y)};
      if(photo && (p.x<0||p.y<0||p.x>photo.naturalWidth||p.y>photo.naturalHeight)){say('请选择原图范围内的位置。',true);return;}
      if(mode==='scale'){
        if(marks.length===2)marks=[];
        marks.push(p);refresh();if(marks.length===2){scaleLength.focus({preventScroll:true});say('两个端点已标出，填写实测长度后点击“确认标尺”。');}
      }else if(mode==='draw'){
        if(draft.length>=160){say('最多支持 160 个顶点。',true);return;}
        const last=draft.at(-1),first=draft[0],snap=8/(svg.getScreenCTM()?.a || 1);
        if(last){
          if(Math.abs(p.x-last.x)>Math.abs(p.y-last.y)){p.y=last.y;if(Math.abs(p.x-first.x)<snap)p.x=first.x;}
          else{p.x=last.x;if(Math.abs(p.y-first.y)<snap)p.y=first.y;}
          if(same(p,last))return;
          if(draft.length>=4 && same(p,first)){adopt(draft);return;}
        }
        draft.push(p);refresh();
      }else if(mode==='block'){
        if(!obstacleStart){obstacleStart=p;paint();return;}
        const a=mapToMetric(obstacleStart),b=mapToMetric(p),w=mm(Math.abs(a.x-b.x)),d=mm(Math.abs(a.y-b.y));
        if(!w||!d){say('请选择不同横纵坐标的两个对角。',true);return;}
        obstacles.push({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w,d,label:'固定障碍'});sBlock.open=true;resetMode();refresh();say('已添加矩形，请核对其名称、位置与宽深。');
      }
    }
    svg.onpointerdown=e=>{
      if(e.button!==0 || drag)return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:{...view},scale:svg.getScreenCTM()?.a || 1,moved:false};
      svg.setPointerCapture?.(e.pointerId);
    };
    svg.onpointermove=e=>{
      if(!drag || e.pointerId!==drag.id)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>4)drag.moved=true;
      if(drag.moved){view={...drag.start,x:drag.start.x-dx/drag.scale,y:drag.start.y-dy/drag.scale};paint();}
    };
    svg.onpointerup=e=>{if(drag?.id!==e.pointerId)return;const clicked=!drag.moved;drag=null;if(clicked)acceptClick(mapPoint(e));};
    svg.onpointercancel=()=>{drag=null;};
    svg.addEventListener('wheel',e=>{e.preventDefault();zoomAt(e.deltaY>0?1.15:1/1.15,mapPoint(e));},{passive:false});
    async function submit(){
      if(loading || (photo&&!cal)){say('使用底图前请确认两点标尺。',true);return;}
      if(draft.length || candidate || obstacleStart || mode==='scale'){say('请先完成或取消当前描边、标尺或障碍操作。',true);return;}
      const data={...source,outline:normalizePoints(points),entrance:{...entrance},windows:windows.map(w=>({...w})),obstacles:obstacles.map(o=>({...o}))};
      const error=checkSurvey(data,options.height);if(error){say(error,true);return;}
      if(photo && cal)data.calibration=copy(cal);else delete data.calibration;
      try{
        apply.disabled=true;
        if(await options.onApply?.(data,imageUrl,nameInput.value.trim() || '测绘户型')===false){say('此户型尚未应用，请核对布局条件。',true);return;}
        dialog.close();
      }catch(e){say(e.message || '应用失败，请检查户型。',true);}
      finally{if(dialog.open)apply.disabled=false;}
    }
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{if(dialog.open)paint();}):null;observer?.observe(stage);
    dialog.addEventListener('close',()=>{traceId++;loadId++;observer?.disconnect();dialog.remove();active=null;previous?.focus?.({preventScroll:true});},{once:true});
    fit();refresh();
    if(options.imageUrl)loadPicture(String(options.imageUrl),true);
    else say('可选择底图，也可在右侧直接按米录入户型。');
    return dialog;
  }
  root.PlannerSurveyEditor=Object.freeze({open,isValid});
})(window);
