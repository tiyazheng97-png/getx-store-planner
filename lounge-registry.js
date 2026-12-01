/* EquipmentEditor measures in metres internally. Product suggestions arrive in millimetres. */
(function (root) {
  'use strict';
  const storageKey='planner-rest-inventory-v1';
  function mount(container) {
    const doc=container.ownerDocument;
    const heading=text=>{
      const h=doc.createElement('h4'); h.textContent=text; return h;
    };
    const devicesHost=doc.createElement('div');
    const hardwareHost=doc.createElement('div');
    container.replaceChildren(heading('必备设施清单'),devicesHost,heading('休息区家具'),hardwareHost);
    const defaults=root.PlannerExamples.build('small').equipment;
    const hardware=row=>row.role==='table' || row.role==='seat' || row.category==='serviceCounter';
    let saved;
    try {saved=JSON.parse(root.localStorage.getItem(storageKey));} catch {}
    const usable=rows=>Array.isArray(rows) && rows.length<=40 && rows.every(row=>row && typeof row.name==='string');
    function changed() {
      try {root.localStorage.setItem(storageKey,JSON.stringify({hardware:furniture.get(),devices:devices.get()}));} catch {}
      container.dispatchEvent(new Event('input',{bubbles:true}));
    }
    const devices=root.EquipmentEditor.create(devicesHost,changed,'devices');
    const furniture=root.EquipmentEditor.create(hardwareHost,changed,'hardware');
    function measured(row,stock) {
      if(row.category==='serviceCounter')return {...row,w:2.1,d:.5,h:.8};
      if(row.role==='table' || row.role==='seat'){
        const model=stock.find(item=>item.role===row.role);
        const result={...row,w:model.w,d:model.d,h:model.h};
        if(row.role==='seat'){
          result.diningChairType=model.diningChairType;
          if(model.heightAdjustable)result.heightAdjustable=true;
          else delete result.heightAdjustable;
        }
        return result;
      }
      return row;
    }
    const cabinets=defaults.filter(hardware).map(row=>measured(row.category==='serviceCounter'?{...row,name:'休息区柜子'}:row,defaults));
    devices.set(usable(saved?.devices)?saved.devices:defaults.filter(row=>!hardware(row)));
    furniture.set(usable(saved?.hardware) && saved.hardware.length?saved.hardware:cabinets,{demo:true});
    return {getDiningSize:furniture.getDiningSize,setDiningSize:furniture.setDiningSize,restoreMeasured(persist=false){
      const stock=root.EquipmentEditor.preset(furniture.getDiningSize()||'small');
      furniture.set(furniture.get().map(row=>measured(row,stock)),{demo:true});
      if(persist)changed();
    },read() {
      const rows=[...furniture.get().filter(row=>row.qty!==0),...devices.get()];
      for(const row of rows) {
        if (!row.purchaseUrl) continue;
        let url;
        try {url=new URL(row.purchaseUrl);} catch {}
        if (!['https:','http:'].includes(url?.protocol)) throw new Error(row.name+'的购买链接需以 https:// 或 http:// 开头。');
      }
      const checked=root.PlannerEngine.validateEquipment(rows);
      if (!checked.ok) throw new Error(checked.errors[0]);
      return rows;
    }};
  }

  function productControl(grid,fields) {
    const doc=grid.ownerDocument;
    const line=doc.createElement('div'); line.className='equip-product-action equip-wide';
    const action=doc.createElement('button'); action.type='button'; action.className='button light'; action.textContent='识别商品规格';
    const status=doc.createElement('small'); status.setAttribute('role','status');
    const apply=doc.createElement('button'); apply.type='button'; apply.className='button light'; apply.textContent='采用识别结果'; apply.hidden=true;
    const link=fields.purchaseUrl;
    let suggested=null, request=null;
    const reset=()=>{
      request?.abort(); request=null; suggested=null; action.disabled=!link.value.trim(); apply.hidden=true; status.textContent='';
    };
    link.addEventListener('input',reset); fields.model.addEventListener('input',reset);
    reset();
    action.addEventListener('click',async()=>{
      reset();
      if (!link.checkValidity() || !/^https?:\/\//i.test(link.value)) {
        status.textContent='请填写完整的商品网址。'; return;
      }
      const current=new AbortController(); request=current;
      action.disabled=true; status.textContent='正在读取商品规格…';
      try {
        if(!await root.PlannerService.available('productSpec',current.signal)){
          if(request===current)status.textContent='当前版本支持登记购买链接，请手动填写商品尺寸。';
          return;
        }
        const res=await fetch(root.PlannerService.endpoint('product-spec'),{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({url:link.value.trim(),model:fields.model.value.trim()}),signal:current.signal});
        const result=await res.json();
        if (request!==current || !line.isConnected) return;
        if (!res.ok) throw new Error(result.error || '商品链接暂时无法读取，可手动填写。');
        suggested=result;
        const summary=[];
        if(result.name) summary.push(result.name);
        if(result.model) summary.push('型号 '+result.model);
        for (const [key,label] of [['w','宽'],['d','深'],['h','高']]) {
          if (Number.isFinite(result.mm?.[key])) summary.push(label+' '+result.mm[key]+' mm');
        }
        status.textContent=summary.join(' · ')+(Object.keys(result.mm||{}).length<3?'。未识别的尺寸请手动核对。':'');
        apply.hidden=false;
      } catch(err) {
        if (request===current) status.textContent=err instanceof SyntaxError || err instanceof TypeError?
          '暂时无法读取商品，可填写实测尺寸。':err.message;
      } finally {
        if (request===current) action.disabled=false;
      }
    });
    apply.addEventListener('click',()=>{
      if(!suggested) return;
      if(!fields.name.value.trim() && suggested.name) fields.name.value=suggested.name;
      if(!fields.model.value.trim() && suggested.model) fields.model.value=suggested.model;
      for(const key of ['w','d','h']) if (Number.isFinite(suggested.mm?.[key])) fields[key].value=suggested.mm[key];
      apply.hidden=true; status.textContent='已填入识别结果，请核对所购型号及尺寸。';
      fields.name.dispatchEvent(new Event('input',{bubbles:true}));
    });
    line.append(action,status,apply); grid.append(line);
  }
  root.PlannerRestInventory=Object.freeze({mount,productControl});
})(globalThis);
