(function(root) {
  'use strict';
  const roomTypes={single:'单人间',double:'双人间',triple:'三人间'};
  const dimensions={
    width:['室内净宽',1,40000],depth:['室内净深',1,40000],height:['隔墙高度',1800,8000],doorClear:['单扇门净宽',450,1500],
    deskW:['桌面宽',400,3000],deskD:['桌面深',300,2000],deskH:['桌面高',300,1500],
    chairW:['椅宽',250,1500],chairD:['椅深',250,1500],chairH:['含头枕椅高',300,1600],
    total:['就坐总进深',550,6000]
  };
  const inMM=n=>Number((n*1000).toFixed(3));
  const metres=n=>Number((n/1000).toFixed(6));
  function valid(specs) {
    if(specs===undefined) return true;
    const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
    if(!record(specs)) return false;
    return Object.entries(specs).every(([type,spec])=>Object.hasOwn(roomTypes,type) && record(spec) && Object.entries(spec).every(([key,value])=>{
      if(!Number.isFinite(value))return false;
      if(key==='occupiedDepth')return value>=.25 && value<=4;
      if(key==='total' || !Object.hasOwn(dimensions,key))return false;
      const [,min,max]=dimensions[key]; return value>=min/1000 && value<=max/1000;
    }));
  }
  function mount(host,context) {
    const groups={};
    const doc=host.ownerDocument;
    const make=(tag,text)=>{
      const el=doc.createElement(tag); if(text!==undefined)el.textContent=text; return el;
    };
    const note=make('p','净宽、净深均量到隔墙内侧。填齐包间宽、深、高后会比较桌排朝向和门扇开启空间。房间尺寸留空时自动计算，家具尺寸留空时沿用自习区。');
    note.className='brief-memo';
    host.append(note);
    for(const [type,name] of Object.entries(roomTypes)) {
      const group=make('details'); group.dataset.roomType=type;
      const summary=make('summary',name+'尺寸');
      group.append(summary); host.append(group);
      const fields={};
      for(const keys of [['width','depth','height','doorClear'],['deskW','deskD','deskH'],['chairW','chairD','chairH'],['total']]) {
        const line=make('div'); line.className='furniture-row'; group.append(line);
        for(const key of keys) {
          const [label,min,max]=dimensions[key];
          const field=make('label',label+'（mm）'); field.className='field';
          const input=make('input'); input.type='number'; input.step='any'; input.min=min; input.max=max;
          input.dataset.roomField=key; input.setAttribute('aria-label',name+label+'（毫米）');
          fields[key]=input; field.append(input); line.append(field);
        }
      }
      const clear=make('button','恢复自动尺寸'); clear.type='button'; clear.className='reference-link';
      clear.addEventListener('click',()=>{
        for(const field of Object.values(fields))field.value='';
        fields.width.dispatchEvent(new Event('input',{bubbles:true}));
      });
      group.append(clear);
      groups[type]={group,fields,summary,name};
    }
    function refresh() {
      const {furniture,counts}=context();
      host.hidden=!Object.values(counts).some(n=>n>0);
      for(const [type,{group,fields,summary,name}] of Object.entries(groups)) {
        const used=counts[type]>0;
        const deskD=Number.isFinite(fields.deskD.valueAsNumber)?fields.deskD.valueAsNumber:inMM(furniture.deskD);
        const shared=furniture.wheelDiameter>0;
        fields.chairW.parentElement.parentElement.hidden=shared;
        const chairD=!shared&&Number.isFinite(fields.chairD.valueAsNumber)?fields.chairD.valueAsNumber:inMM(furniture.chairD);
        const occupied=furniture.occupiedDepth ?? (furniture.chairD+.1);
        const baseTotal=(shared?inMM(furniture.deskD):deskD)+inMM(occupied);
        const total=fields.total.valueAsNumber || baseTotal;
        const any=Object.values(fields).some(input=>input.value!=='');
        summary.textContent=name+'尺寸'+(used && any?' · 已自定义':'');
        group.hidden=!used;
        for(const [key,input] of Object.entries(fields)) {
          input.disabled=!used || shared&&key.startsWith('chair');
          const fallback=key==='total'?baseTotal:inMM(furniture[key]);
          input.placeholder=key==='doorClear'?(fields.height.value?'实测暂取 500':'默认 860'):key==='height'?'门店净高':['width','depth'].includes(key)?'自动计算':Number.isFinite(fallback)?'沿用 '+fallback:'沿用自习区';
        }
        const available=total-deskD;
        fields.total.setCustomValidity(used && (available<chairD-.001 || available>4000.001)?name+'的就坐总进深需包含桌面和椅深，桌前沿至椅背最多 4000 mm。':'');
        if(!fields.total.validity.valid)group.open=true;
      }
    }
    function read() {
      refresh();
      const {furniture}=context(), result={};
      for(const [type,{fields}] of Object.entries(groups)) {
        const spec={};
        for(const [key,input] of Object.entries(fields))if(input.value!=='' && !(furniture.wheelDiameter>0 && key.startsWith('chair'))) {
          if(key==='total')spec.occupiedDepth=metres(input.valueAsNumber-(fields.deskD.valueAsNumber || inMM(furniture.deskD)));
          else spec[key]=metres(input.valueAsNumber);
        }
        if(Object.keys(spec).length)result[type]=spec;
      }
      return result;
    }
    function set(specs={}) {
      const {furniture}=context();
      for(const [type,{fields}] of Object.entries(groups)) {
        const spec=specs?.[type]||{};
        for(const [key,input] of Object.entries(fields)) {
          const value=key==='total'?(Number.isFinite(spec.occupiedDepth)?spec.occupiedDepth+(spec.deskD??furniture.deskD):null):spec[key];
          input.value=Number.isFinite(value)?inMM(value):'';
        }
      }
      refresh();
    }
    host.addEventListener('invalid',event=>{const details=event.target.closest('details'); if(details)details.open=true;},true);
    refresh();
    return {read,set,refresh};
  }
  root.PlannerRoomSpecs={mount,valid};
})(globalThis);
