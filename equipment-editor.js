/* Equipment form values are shown in millimetres. PlannerEngine consumes metres. */
(function (root) {
  'use strict';

  const placements = {floor:'独立落地',counter:'落地支撑柜',countertop:'放在柜面',undercounter:'装入柜下开口'};
  const dimensions = [['w','宽'],['d','深'],['h','高']];
  const estimatedBin=Object.freeze({bayWidth:.45,openingWidth:.30,openingDepth:.25});
  const binDimensions=[['bayWidth','垃圾桶柜格宽'],['openingWidth','台面投口宽'],['openingDepth','台面投口深']];
  function wasteBinFor(row) {
    if(row.placement!=='counter')return;
    const spec=row.wasteBin;
    if(spec===undefined)return row.category==='serviceCounter'?{...estimatedBin}:undefined;
    if(spec===null || spec===false)return null;
    return Object.fromEntries(binDimensions.map(([key])=>[key,spec[key]]));
  }
  const isFurniture=row=>row.placement==='floor' && (row.role==='table' || row.role==='seat');
  const dining={
    small:{chair:{w:.37,d:.33,h:.72},table:{w:1.6,d:.4,h:.9},qty:3},
    large:{chair:{w:.45,d:.45,h:.75},table:{w:2,d:1,h:.8},qty:6}
  };
  function normalizeDining(rows) {
    const tables=rows.filter(r=>r.role==='table');
    function matches(row,w,d,h){return row.w===w && row.d===d && row.h===h;}
    function sizeOf(row) {
      if(row.diningChairType==='small' || row.diningChairType==='large')return row.diningChairType;
      if(/高脚|吧凳/.test(row.name) || matches(row,.37,.33,.72) || matches(row,.43,.43,.89))return 'small';
      if(/大休息|休息椅/.test(row.name) || matches(row,.45,.45,.75) || matches(row,.49,.48,.76))return 'large';
      if(tables.length===1){
        const t=tables[0];
        if(/吧桌/.test(t.name) || t.w===1.6 && t.d<=.5)return 'small';
        if(/大长桌/.test(t.name) || t.w===2 && t.d===1)return 'large';
      }
      if(matches(row,.61,.5,1.17))return row.qty===6?'large':'small';
    }
    return rows.map(row=>{
      if(row.role!=='seat')return row;
      const size=sizeOf(row);
      if(!size)return row;
      const oldSample=['高脚凳','休息椅','休息区餐椅'].includes(row.name) &&
        (matches(row,.43,.43,.89) || matches(row,.49,.48,.76));
      const legacy=!row.diningChairType && (matches(row,.61,.5,1.17) || oldSample || dimensions.every(([key])=>row[key]==null));
      const updated={...row,...(legacy?dining[size].chair:{}),diningChairType:size};
      if(size==='small')updated.heightAdjustable=true;
      else delete updated.heightAdjustable;
      delete updated.wheelDiameter;
      return updated;
    });
  }
  function preset(size) {
    if (size !== 'small' && size !== 'large') throw new Error('未知的服务区清单。');
    const small = size === 'small';
    // Missing measurements remain blank, including clearances without a field measurement.
    const row = (name,placement,w=null,d=null,h=null,qty=1) => ({name,placement,w,d,h,qty,clearance:null});
    return [
      {...row('设备柜','counter',small ? 2 : 2.5,.5,small ? .9 : .95),category:'serviceCounter',wasteBin:{...estimatedBin}},
      {...row(small?'吧桌':'休息桌','floor'),...dining[size].table,role:'table',clearance:0},
      {...row(small?'高脚椅':'休息椅','floor'),...dining[size].chair,qty:dining[size].qty,role:'seat',
        diningChairType:size,...(small?{heightAdjustable:true}:{}),clearance:0},
      {...row('饮水机','floor'),category:'water'}, {...row('冰箱','floor'),category:'fridge'},
      {...row('微波炉','countertop'),category:'microwave'}, {...row('打印机','countertop'),category:'printer'}
    ];
  }

  function create(container,onChange=()=>{},section=null) {
    const doc=container.ownerDocument;
    const el=(tag,cls,txt) => {
      const node=doc.createElement(tag);
      if (cls) node.className=cls;
      if (txt!==undefined) node.textContent=txt;
      return node;
    };
    function button(text,cls,action) {
      const btn=el('button','button light '+cls,text);
      btn.type='button';
      btn.addEventListener('click',action);
      return btn;
    }
    const editor=el('div','equip-editor');
    const tools=el('div','equip-tools');
    const list=el('div','equip-list');
    const cards=[];
    // Only alternatives for the current project are cached. Devices stay in their
    // original controls while table and chair rows are exchanged.
    const furnitureByCombo=new Map();
    let activeCombo='',demo=false;
    const comboField=el('label','equip-field','休息区桌椅组合');
    const combo=el('select');
    combo.ariaLabel='休息区桌椅组合';
    const choices=[
      ['','选择组合'],['small','小休息区 · 吧桌与 3 把升降高脚椅'],['large','大休息区 · 长桌与 6 把餐椅'],
      ...(section==='hardware'?[]:[['service','仅保留服务设备']]),['custom','自定义桌椅']
    ];
    for(const [key,label] of choices) {
      const option=el('option','',label); option.value=key;
      option.disabled=key===''; option.hidden=key==='custom';
      combo.append(option);
    }
    comboField.append(combo);
    function stock(size) {
      return demo && root.PlannerExamples ? root.PlannerExamples.build(size).equipment : preset(size);
    }
    function inferCombo(rows) {
      const furniture=rows.filter(isFurniture);
      if (!furniture.length) return rows.length?'service':'';
      const typed=furniture.find(r=>r.role==='seat' && r.diningChairType);
      if(typed)return typed.diningChairType;
      if (furniture.some(r=>/高脚|吧桌|吧凳/.test(r.name))) return 'small';
      if (furniture.some(r=>/休息桌|休息椅|大长桌|餐桌/.test(r.name))) return 'large';
      return 'custom';
    }
    function showCombo() {
      combo.querySelector('option[value="custom"]').hidden=activeCombo!=='custom' && !furnitureByCombo.has('custom');
      combo.value=activeCombo;
    }

    function appendRow(item,open=false) {
      const card=el('details','equip-row');
      card.open=open;
      const header=el('summary','equip-row-head');
      const title=el('span','equip-row-title');
      const meta=el('span','equip-row-meta');
      header.append(title,meta);
      const grid=el('div','equip-grid');
      const controls={};
      function field(key,label,control,wide=false) {
        const holder=el('label','equip-field'+(wide ? ' equip-wide' : ''));
        holder.append(el('span','',label),control);
        controls[key]=control;
        grid.append(holder);
        return holder;
      }
      function number(key,caption,metres,value=item[key]) {
        const control=el('input');
        control.type='number';
        control.step=metres ? 'any' : '1';
        control.min=key==='clearance' || (section==='hardware' && key==='qty') ? '0' : (metres ? '10' : '1');
        control.max=key==='clearance' ? '6000' : (metres ? '40000' : '120');
        control.placeholder='待补';
        if (value!==null && value!==undefined && value!=='' && Number.isFinite(Number(value))) {
          control.value=String(metres ? Number((Number(value)*1000).toFixed(6)) : Number(value));
        }
        return field(key,caption,control);
      }
      function select(key,caption,values,value) {
        const control=el('select');
        for (const [val,txt] of Object.entries(values)) {
          const option=el('option','',txt); option.value=val; control.append(option);
        }
        control.value=value;
        return field(key,caption,control);
      }
      const name=el('input'); name.type='text'; name.value=item.name || ''; name.placeholder='如 微波炉';
      field('name','设备名称',name,true);
      if (section==='devices' || item.model || item.purchaseUrl) {
        const model=el('input'); model.maxLength=150; model.value=item.model || '';
        field('model','设备型号',model,true);
        const url=el('input'); url.type='url'; url.maxLength=2048; url.placeholder='https://'; url.value=item.purchaseUrl || '';
        field('purchaseUrl','购买链接',url,true);
        if (section==='devices') root.PlannerRestInventory.productControl(grid,controls);
      }
      select('placement','摆放方式',placements,item.placement ?? 'floor');
      number('qty','数量',false);
      const useField=select('role','落地用途',{device:'设备或其他家具',table:'休息桌',seat:'配套椅凳'},item.role ?? 'device');
      useField.classList.add('equip-wide');
      for (const [key,caption] of dimensions) number(key,caption+' (mm)',true);
      number('clearance','前方净空 (mm)',true);
      const nicheMode=select('nicheMode','柜下居中开口',{none:'无开口',measured:'有实测开口'},item.niche?'measured':'none');
      nicheMode.classList.add('equip-wide');
      const nicheFields=dimensions.map(([key,caption])=>number('niche'+key,'开口净'+caption+' (mm)',true,item.niche?.[key]));
      const bin=wasteBinFor(item);
      const binMode=select('binMode','内嵌垃圾桶柜格',{enabled:'预留柜格及台面投口',disabled:'关闭'},bin?'enabled':'disabled');
      binMode.classList.add('equip-wide');
      const binNote=el('small','equip-wide equip-hint','默认暂估柜格宽 450 mm、台面投口 300 × 250 mm，可按实测修改。');
      grid.append(binNote);
      const binFields=binDimensions.map(([key,caption])=>number(key,caption+' (mm)',true,(bin||estimatedBin)[key]));
      let binModeEdited=false;
      controls.binMode.addEventListener('input',()=>{binModeEdited=true;});
      function read() {
        const numberValue=(key,scale=1)=>controls[key].value.trim()==='' ? NaN : Number(controls[key].value)/scale;
        const row={name:name.value.trim(),placement:controls.placement.value,qty:numberValue('qty')};
        for (const key of ['w','d','h','clearance']) row[key]=numberValue(key,1000);
        for (const key of ['model','purchaseUrl']) if (controls[key]?.value.trim()) row[key]=controls[key].value.trim();
        if (row.placement==='floor' && ['table','seat'].includes(controls.role.value)) row.role=controls.role.value;
        if(row.role==='seat' && item.diningChairType){
          row.diningChairType=item.diningChairType;
          if(item.diningChairType==='small')row.heightAdjustable=true;
        }
        if (row.placement==='counter' && controls.nicheMode.value==='measured') {
          row.niche=Object.fromEntries(dimensions.map(([key])=>[key,numberValue('niche'+key,1000)]));
        }
        if(row.placement==='counter'){
          if(controls.binMode.value==='enabled')row.wasteBin=Object.fromEntries(binDimensions.map(([key])=>[key,numberValue(key,1000)]));
          else if(bin!==undefined || binModeEdited || item.category==='serviceCounter')row.wasteBin=null;
        }
        if (['serviceCounter','water','fridge','microwave','printer'].includes(item.category)) row.category=item.category;
        return row;
      }
      function refresh() {
        const row=read();
        title.textContent=row.name || '新设备';
        const missing=dimensions.filter(([key])=>!Number.isFinite(row[key]) || row[key]<.01 || row[key]>40).map(([,caption])=>caption);
        if (!Number.isFinite(row.clearance) || row.clearance<0 || row.clearance>6) missing.push('净空');
        if (!Number.isInteger(row.qty) || row.qty<1 || row.qty>120) missing.push('数量');
        if (row.niche) for (const [key,caption] of dimensions) {
          if (!Number.isFinite(row.niche[key]) || row.niche[key]<.01 || row.niche[key]>40) missing.push('开口净'+caption);
        }
        if(row.wasteBin)for(const [key,caption] of binDimensions){
          if(!Number.isFinite(row.wasteBin[key]) || row.wasteBin[key]<.01 || row.wasteBin[key]>40)missing.push(caption);
        }
        const quantity=Number.isInteger(row.qty) && row.qty>0 ? ' × '+row.qty : '';
        meta.textContent=section==='hardware' && row.qty===0 ? '未配置' : missing.length ? '待补'+missing.join('、') :
          (section || row.diningChairType ? [row.w,row.d,row.h].map(n=>Math.round(n*1000)).join(' × ')+' mm' : placements[row.placement])+quantity+(row.heightAdjustable?' · 可升降':'')+(row.wasteBin?' · 内嵌垃圾桶':'');
        useField.hidden=!!section || row.placement!=='floor';
        nicheMode.hidden=row.placement!=='counter';
        nicheFields.forEach(field=>{field.hidden=!row.niche;});
        binMode.hidden=row.placement!=='counter';
        binNote.hidden=!row.wasteBin;
        binFields.forEach((field,index)=>{
          field.hidden=!row.wasteBin;
          controls[binDimensions[index][0]].disabled=!row.wasteBin;
        });
      }
      const entry={card,read};
      const remove=button('移除此项','equip-remove',()=>{
        const index=cards.indexOf(entry);
        cards.splice(index,1);
        card.remove();
        if (!cards.length) {activeCombo='';showCombo();}
        (cards[index]?.card.querySelector('summary') || addButton).focus();
        refreshTools();
        onChange();
      });
      card.append(header,grid); if(section!=='hardware')card.append(remove); list.append(card); cards.push(entry);
      // Text entry and selections bubble input. Keep focus in the control during edits.
      card.addEventListener('input',()=>{
        refresh();
        if ((!activeCombo || activeCombo==='service') && isFurniture(read())) {activeCombo='custom';showCombo();}
        refreshTools();onChange();
      });
      refresh();
      return name;
    }
    function get() { return cards.map(card=>card.read()); }
    function set(rows=[],options={}) {
      furnitureByCombo.clear(); demo=options.demo===true;
      list.replaceChildren(); cards.length=0;
      if (Array.isArray(rows)) for (const row of normalizeDining(rows)) appendRow(row);
      activeCombo=inferCombo(get());showCombo();refreshTools();
    }
    function switchCombo(next,persist=true) {
      if (activeCombo===next) return;
      if (activeCombo && activeCombo!=='service') furnitureByCombo.set(activeCombo,get().filter(isFurniture));
      // Keep unsaved input, open details and relative order of non-furniture rows.
      for(let i=cards.length-1;i>=0;i--) {
        if (!isFurniture(cards[i].read())) continue;
        cards[i].card.remove();cards.splice(i,1);
      }
      const replacement=next==='service' ? [] : (furnitureByCombo.get(next) ?? stock(next).filter(isFurniture));
      replacement.forEach(row=>appendRow(row));
      // An empty inventory uses the legacy sofa lounge. When a service-only
      // setup is explicitly chosen from an empty list, seed its service rows.
      if (next==='service' && cards.length===0) stock(activeCombo==='large'?'large':'small').filter(r=>!isFurniture(r)).forEach(row=>appendRow(row));
      activeCombo=next;showCombo();refreshTools();
      container.dispatchEvent(new CustomEvent('dining-size-change',{detail:{size:getDiningSize()},bubbles:true}));
      if(persist)onChange();
    }
    combo.addEventListener('change',()=>switchCombo(combo.value));
    const missingService=()=>{
      const existing=get().filter(r=>!isFurniture(r));
      const desired=preset(activeCombo==='large'?'large':'small').filter(r=>!isFurniture(r));
      return desired.filter(r=>!existing.some(e=>e.category===r.category || e.name===r.name ||
        (r.category==='serviceCounter' && e.placement==='counter')));
    };
    const addService=button('补齐标准服务设备','equip-preset',()=>{
      const missing=new Set(missingService().map(r=>r.category));
      for (const row of stock(activeCombo==='large'?'large':'small')) if(missing.has(row.category)) appendRow(row);
      if(!activeCombo) {activeCombo='service';showCombo();}
      refreshTools();onChange();
    });
    function refreshTools() {
      addService.disabled=missingService().length===0;
      hint.textContent=demo ? '餐椅已按门店尺寸预填。切换组合会保留已填写的桌椅和服务设备。'
        : '柜体预设尺寸为估算值。请实测桌椅、设备及所需净空。柜下安装须填写支撑柜开口的净宽、净深和净高。';
    }
    tools.append(addService);
    const addButton=button(section==='devices'?'添加必备设施':'＋ 添加设备或家具','equip-add',()=>{
      const field=appendRow({placement:'floor',qty:1,clearance:section==='devices'?.6:null},true);
      field.focus();onChange();
    });
    const hint=el('p','equip-hint');
    if (section) {
      if(section==='hardware')editor.append(comboField);
      editor.append(list);
      if (section==='devices') editor.append(addButton);
    } else editor.append(comboField,tools,hint,list,addButton);
    container.replaceChildren(editor);
    showCombo();refreshTools();
    function getDiningSize(){return activeCombo==='small' || activeCombo==='large'?activeCombo:null;}
    function setDiningSize(size,{persist=true}={}){if(size==='small'||size==='large')switchCombo(size,persist);}
    return {get,set,getDiningSize,setDiningSize};
  }

  root.EquipmentEditor=Object.freeze({create,preset,normalizeDining,wasteBinFor});
})(typeof globalThis==='undefined' ? window : globalThis);
