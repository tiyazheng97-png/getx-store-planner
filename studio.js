(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const form=byId('auto-design');
  form.addEventListener('invalid',event=>{
    for(let node=event.target;node && node!==form;node=node.parentElement){
      if(node.tagName==='DETAILS')node.open=true;
    }
  },true);
  const footer=form.querySelector('.brief-footer');
  byId('auto-generate').setAttribute('form','auto-design');
  document.querySelector('.top-actions').append(footer);
  const progress = byId('generation-progress');
  const phases = ['read', 'solve', 'render'];
  const descriptions = ['读取图纸轮廓与标尺…', '计算隔断、通道净宽与桌椅位置…', '绘制当前方案…'];
  // Light follows each branch toward the active phase. Only the loading dialog draws frames.
  const traces = byId('generation-traces');
  const pen = traces.getContext('2d');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const branches = [[-161,-38],[-112,-51],[-77,-23],[-148,5],[-118,44],[-57,31],
                    [66,-38],[124,-42],[169,-13],[108,8],[148,42],[64,48]];
  let traceFrame = 0;
  function drawTraces(time) {
    traceFrame = 0;
    if (!pen || !progress.open) return;
    const w = traces.clientWidth, h = traces.clientHeight;
    const scale = Math.min(devicePixelRatio || 1, 2);
    if (traces.width !== Math.round(w * scale) || traces.height !== Math.round(h * scale)) {
      traces.width = Math.round(w * scale);
      traces.height = Math.round(h * scale);
    }
    const unit = Math.min(w / 385, 1.14) * scale;
    pen.setTransform(1,0,0,1,0,0);
    pen.clearRect(0,0,traces.width,traces.height);
    pen.setTransform(unit,0,0,unit,traces.width / 2,traces.height * .55);
    const phase = phases.indexOf(form.dataset.generation);
    branches.forEach(([x,y], i) => {
      const bend = Math.sign(x) * 29;
      const active = i % 3 === phase;
      pen.beginPath();
      pen.moveTo(0,0);
      pen.quadraticCurveTo(bend,0,x,y);
      pen.strokeStyle = active ? '#79a8efad' : '#526e975e';
      pen.lineWidth = active ? 1.05 : .65;
      pen.stroke();
      pen.beginPath();
      pen.arc(x,y,active ? 2.7 : 1.65,0,2*Math.PI);
      pen.fillStyle = active ? '#b4d4ff' : '#758db3';
      pen.fill();
      if (!active) return;
      const pos = 1 - ((time / 1900 + i * .174) % 1);
      const px = 2 * (1-pos) * pos * bend + pos*pos*x;
      const py = pos*pos*y;
      pen.beginPath();
      pen.arc(px,py,1.8,0,2*Math.PI);
      pen.fillStyle = '#e4f0ff';
      pen.shadowBlur = 7;
      pen.shadowColor = '#68a2ff';
      pen.fill();
      pen.shadowBlur = 0;
    });
    if (!reduceMotion.matches) traceFrame = requestAnimationFrame(drawTraces);
  }
  function updateTraces() {
    cancelAnimationFrame(traceFrame);
    drawTraces(performance.now());
  }
  reduceMotion.addEventListener('change',updateTraces);
  function syncProgress() {
    const index = phases.indexOf(form.dataset.generation);
    if (index < 0 || form.hasAttribute('data-background-update')) {
      if (progress.open) progress.close();
      cancelAnimationFrame(traceFrame);
      return;
    }
    if (!progress.open) progress.showModal();
    const items = progress.querySelectorAll('.generation-track li');
    items.forEach((item, step) => {
      item.toggleAttribute('data-complete', step < index);
      if (step === index) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    byId('generation-phase').textContent = descriptions[index];
    updateTraces();
  }
  new MutationObserver(syncProgress).observe(form, {attributes: true, attributeFilter: ['data-generation']});
  byId('cancel-generation').onclick = () => form.dispatchEvent(new Event('cancel-generation'));
  progress.addEventListener('cancel', event => {
    event.preventDefault();
    byId('cancel-generation').click();
  });
  syncProgress();
  const sourceTitle=byId('shell-title'),thumb=byId('shell-thumb'),state=byId('studio-file-state');
  function fileState(){
    const picked=!thumb.hidden && !!thumb.getAttribute('src');
    state.lastElementChild.textContent=picked?sourceTitle.textContent:'待导入户型';
    state.toggleAttribute('data-ready',picked);
  }
  const fileObserver=new MutationObserver(fileState);fileObserver.observe(sourceTitle,{childList:true,subtree:true,characterData:true});
  fileObserver.observe(thumb,{attributes:true,attributeFilter:['hidden','src']});fileState();
  function number(id){return byId(id)?.valueAsNumber;}
  function metrics(){
    byId('studio-target').textContent=Number.isFinite(number('brief-target'))?String(number('brief-target')):'—';
    const rooms=['single','double','triple'].map((type,i)=>number('brief-'+type)*(i+1));
    byId('studio-private').textContent=rooms.every(Number.isFinite)?String(rooms.reduce((a,b)=>a+b,0)):'—';
    const aisle=number('brief-main-aisle');
    byId('studio-aisle').textContent=Number.isFinite(aisle)?(aisle/1000).toLocaleString('zh-CN',{maximumFractionDigits:3}):'—';
  }
  form.addEventListener('input',metrics);metrics();
  const overview=document.querySelector('.capacity-overview');
  const gauge=document.createElement('div');
  gauge.className='studio-gauge';gauge.hidden=true;gauge.setAttribute('role','img');
  gauge.append(document.createElement('span'));overview.prepend(gauge);
  function updateGauge(){
    if(overview.dataset.state==='reference'){gauge.hidden=true;return;}
    const total=Number(byId('total-seats').textContent);
    const target=Number(byId('target-detail').textContent.match(/\d+/)?.[0]);
    if(!Number.isFinite(total) || !(target>0)){gauge.hidden=true;return;}
    const percent=Math.round(total/target*100);
    gauge.style.setProperty('--filled',Math.min(100,percent)+'%');
    gauge.firstElementChild.textContent=percent+'%';
    gauge.setAttribute('aria-label','已达到席位目标的 '+percent+'%');
    gauge.hidden=false;
  }
  const metricChanges=new MutationObserver(updateGauge);
  for(const id of ['total-seats','target-detail'])metricChanges.observe(byId(id),{childList:true,subtree:true,characterData:true});
  updateGauge();
  const navBrief=byId('studio-brief-nav'),navResult=byId('studio-result-nav');
  function nav(){
    const result=document.body.dataset.plannerView==='result';
    navBrief.toggleAttribute('aria-current',!result);navResult.toggleAttribute('aria-current',result);
    (result?navResult:navBrief).setAttribute('aria-current','page');

  }
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-open-brief]') && byId('studio-result-nav').disabled===false)
      byId('brief-status').textContent='';
  });
  new MutationObserver(nav).observe(document.body,{attributes:true,attributeFilter:['data-planner-view']});nav();
})();
