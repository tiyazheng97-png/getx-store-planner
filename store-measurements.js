// The solver uses metres. Inputs in the planning workspace use millimetres.
(function(root) {
  'use strict';
  const profile={
    deskW:.8,deskD:.5,deskH:.75,chairW:.61,chairD:.5,chairH:1.17,wheelDiameter:.65,occupiedDepth:.7,
    chairPullback:.20,rowPassage:1,stowedPassage:1.55,aisleW:1.5,
    seatSpecs:{A:{panelDepth:.58},B:{panelDepth:.58},V:{deskW:.9,deskD:.5,deskH:.75,boothWidth:.92,boothDepth:1.12,boothHeight:2}},
    roomSpecs:{
      single:{width:1.5,depth:1.3,height:2.5,doorClear:.5,deskW:1.1,deskD:.5,deskH:.75,occupiedDepth:.7},
      double:{width:2,depth:1.8,height:2.5,doorClear:.5,deskW:.8,deskD:.6,deskH:.75,occupiedDepth:.6},
      triple:{doorClear:.5}
    },
    loungeSpec:{size:'small',width:3,depth:2.3,height:2.5,clearance:.6,doorClear:.5}
  };
  const ranges={deskW:['桌面宽',400,3000],deskD:['桌面深',300,2000],deskH:['桌面高',300,1500],
    panelDepth:['侧挡板进深',100,3000],boothWidth:['拱间外宽',400,4000],boothDepth:['拱间外深',300,4000],boothHeight:['拱间高度',800,4000],
    width:['室内净宽',300,40000],depth:['室内净深',300,40000],height:['隔墙高度',1800,8000],clearance:['活动动线净宽',300,4000],
    doorClear:['外开门净开口',450,1500]};
  const desk=['deskW','deskD','deskH'];
  const types={A:['观景桌',[...desk,'panelDepth']],B:['沉浸桌',[...desk,'panelDepth']],V:['VIP 拱帘席',[...desk,'boothWidth','boothDepth','boothHeight']]};
  const loungeKeys=['width','depth','height','clearance','doorClear'];
  function validValues(values,keys) {
    return values && typeof values==='object' && !Array.isArray(values) && Object.entries(values).every(([key,value])=>
      keys.includes(key) && Number.isFinite(value) && value>=ranges[key][1]/1000 && value<=ranges[key][2]/1000);
  }
  function validSeats(specs) {
    return specs==null || typeof specs==='object' && !Array.isArray(specs) && Object.entries(specs).every(([type,spec])=>
      Object.hasOwn(types,type) && validValues(spec,types[type][1]));
  }
  function validLounge(spec) {
    if(spec==null)return true;
    if(typeof spec!=='object'||Array.isArray(spec))return false;
    const {autoSize,size,...sizes}=spec;
    if(size!=null && size!=='small' && size!=='large')return false;
    if(autoSize!=null && typeof autoSize!=='boolean')return false;
    return validValues(sizes,loungeKeys) && Number.isFinite(sizes.height) && Number.isFinite(sizes.clearance) &&
      (autoSize ? sizes.width==null && sizes.depth==null : Number.isFinite(sizes.width) && Number.isFinite(sizes.depth));
  }
  function defaultLounge(size,current=profile.loungeSpec) {
    const {height,clearance,doorClear}={...profile.loungeSpec,...current};
    return size==='large'?{size,height,clearance,doorClear,autoSize:true}:{...profile.loungeSpec,height,clearance,doorClear};
  }
  function fields(host,title,keys,attribute,optional) {
    const group=document.createElement('details'),summary=document.createElement('summary'),grid=document.createElement('div');
    summary.textContent=title;group.append(summary,grid);grid.className='measured-dimensions';
    const inputs={};
    for(const key of keys) {
      const [label,min,max]=ranges[key],field=document.createElement('label'),input=document.createElement('input');
      field.className='field';field.textContent=label+'（mm）';input.type='number';input.min=min;input.max=max;input.step='any';
      input.setAttribute('aria-label',title+label+'（毫米）');input.dataset[attribute]=key;
      input.required=!optional;field.append(input);grid.append(field);inputs[key]=input;
    }
    host.append(group);
    group.addEventListener('invalid',()=>{group.open=true;},true);
    return {group,inputs,set(spec){for(const [k,input] of Object.entries(inputs))input.value=spec?.[k]==null?'':Math.round(spec[k]*1000);},
      read(){return Object.fromEntries(Object.entries(inputs).filter(([,i])=>i.value!=='').map(([k,i])=>[k,i.valueAsNumber/1000]));}};
  }
  function mountSeats(host,base) {
    const rows={};
    for(const [type,[title,keys]] of Object.entries(types)){
      rows[type]=fields(host,title,keys,'seatField',true);rows[type].group.dataset.seatType=type;
    }
    function refresh(){
      const common=base();
      for(const row of Object.values(rows))for(const key of desk)row.inputs[key].placeholder=Number.isFinite(common[key])?'沿用 '+Math.round(common[key]*1000):'沿用基础桌面';
    }
    return {refresh,set(spec){for(const [type,row] of Object.entries(rows))row.set(spec?.[type]);refresh();},
      read(){const specs={};for(const [type,row] of Object.entries(rows)){const s=row.read();if(Object.keys(s).length)specs[type]=s;}return specs;}};
  }
  function mountLounge(host) {
    const row=fields(host,'休息区尺寸',loungeKeys,'loungeField',false);
    const {width,depth}=row.inputs;
    let size;
    const last={};
    function refresh(){
      const flexible=size==='large';
      width.required=!flexible || depth.value!=='';
      depth.required=!flexible || width.value!=='';
      width.placeholder=depth.placeholder=flexible?'按桌椅和设备自动计算':'';
    }
    row.group.addEventListener('input',refresh);
    function read(){
      const spec={size,...row.read()};
      if(size==='large' && spec.width==null && spec.depth==null)spec.autoSize=true;
      return spec;
    }
    function set(next,spec){
      if(next!=='large')next='small';
      if(size===next && spec==null)return;
      const current=size?read():profile.loungeSpec;
      if(size && size!==next)last[size]=current;
      size=next;
      row.set(spec??last[next]??defaultLounge(next,current));
      row.group.querySelector('summary').textContent=(next==='large'?'大':'小')+'休息区尺寸';
      refresh();
    }
    return {read,set};
  }
  const api={profile,validSeats,validLounge,defaultLounge,mountSeats,mountLounge};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  else root.PlannerMeasurements=api;
})(globalThis);
