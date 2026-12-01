/* Store plan JPEGs and percentage anchors match the mini program's seat-model-layout data. */
(function (root) {
  'use strict';
  const stores=[
    {name:'济南 · 印象城店',image:'jinan-yinxiangcheng',w:1290,h:1505,
      note:'休息区和服务区紧邻入口；向里经过横向排列的独立工位后，两侧分布成组桌位。',
      points:[['入口',34.419,15.855,'left'],['休息区',40.637,21.295],['服务区',37.938,27.865,'left']]},
    {name:'威海 · 山大威海校区店',image:'weihai-shanda',w:1290,h:2580,
      note:'上下两组自习空间分别设有入口。休息区沿上方工位区的外侧布置，两组空间中央都留给成组桌位。',
      points:[['入口',33.193,43.758,'left'],['入口',27.979,53.047],['休息区',33.068,32.455,'left']]},
    {name:'武汉 · 街道口店',image:'wuhan-jiedaokou',w:1290,h:1505,
      note:'服务区靠近入口，休息桌位于入口的另一侧；深入自习区后，中央的桌岛与沿墙工位之间形成纵向通道。',
      points:[['入口',28.15,33.739,'left'],['休息区',70.64,35.649],['服务区',45.791,25.654]]},
    {name:'淄博 · 大润发店',image:'zibo-darunfa',w:1080,h:1890,
      note:'打印、冰箱和微波炉集中在入口一角。中部布置成排桌岛，边墙沿线保留给独立工位。',
      points:[['入口',8.295,85.187,'above'],['服务区',21.387,87.414]]},
    {name:'淄博 · 润德大厦店',image:'zibo-runde',w:1080,h:1620,
      note:'图内两处空间各有入口。上方主区的就餐、轻声背诵区和饮水点都靠外侧，避开中央桌岛。',
      points:[['入口',27.944,37.823,'left'],['打印机',27.864,34.583],['休息区',20.304,50.448,'above'],['饮水机',25.821,54.743],['入口',5.936,70.634],['饮水机',32.361,66.694]]},
    {name:'吉林 · 东北电力大学店',image:'jilin-dongbeidianli',w:1290,h:1650,
      note:'从图下方的入口沿公共空间向里走，休息区位于独立工位之前；沿窗工位分布在入口一端的外侧。',
      points:[['入口',46.511,92.095],['休息区',33.556,62.819,'left']]},
    {name:'北京 · 苏州街店',image:'001',w:1290,h:1505,
      note:'休息区与入口同处图左下方，包间位于入口一侧；向内进入主区后，中央桌位与沿边工位分开排列。',
      points:[['入口',16.229811220221702,71.87791980773727],['休息区',20.271514561662663,79.98600422296444]]}
  ];
  const assetBase=new URL('reference-stores/',document.currentScript?.src || document.baseURI);
  let dialog,select,menu,image,canvas,stage,caption,pins,zoom,heading,lastFocus,current=0;
  function el(tag,cls,content) {
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(content)n.textContent=content;
    return n;
  }
  function button(txt,cls,action) {
    const n=el('button',cls,txt);n.type='button';n.addEventListener('click',action);return n;
  }
  function enlarged(on) {
    stage.classList.toggle('ref-enlarged',on);zoom.setAttribute('aria-pressed',String(on));
    zoom.textContent=on?'适应窗口':'放大查看';stage.scrollTo(0,0);
  }
  function show(index) {
    const store=stores[index];current=index;
    enlarged(false);select.value=String(index);
    [...menu.children].forEach((btn,i)=>btn.setAttribute('aria-pressed',String(index===i)));
    heading.textContent=store.name;caption.textContent=store.note;
    image.width=store.w;image.height=store.h;image.src=new URL('store-'+store.image+'.jpg',assetBase).href;
    image.alt=store.name+'预约格局示意图';
    canvas.style.setProperty('--ref-ratio',String(store.w/store.h));
    pins.replaceChildren();
    for(const [name,x,y,align='right'] of store.points) {
      const pin=el('span','ref-pin ref-pin-'+align);
      pin.dataset.kind=name==='入口'?'entry':name==='休息区'?'lounge':'service';
      pin.style.left=x+'%';pin.style.top=y+'%';pin.append(el('span','ref-pin-text',name));pins.append(pin);
    }
  }
  function init() {
    dialog=el('dialog','store-reference-dialog');dialog.setAttribute('aria-labelledby','store-reference-title');
    const header=el('div','ref-head');
    const title=el('h2','','实店格局对照');title.id='store-reference-title';
    const close=button('关闭','button light',()=>dialog.close());header.append(title,close);
    const content=el('div','ref-content'), nav=el('div','ref-nav');
    const label=el('label','ref-select-label','选择门店'); select=el('select','ref-select');select.id='ref-store-selection';label.htmlFor=select.id;
    select.addEventListener('change',()=>show(Number(select.value)));
    menu=el('div','ref-menu');menu.setAttribute('aria-label','实店门店');menu.setAttribute('role','group');
    for(const [i,store] of stores.entries()) {
      const option=el('option','',store.name);option.value=String(i);select.append(option);
      menu.append(button(store.name,'ref-store',()=>show(i)));
    }
    nav.append(label,select,menu);
    const main=el('div','ref-main'), bar=el('div','ref-figure-head');
    heading=el('h3');zoom=button('放大查看','button light ref-zoom',()=>enlarged(!stage.classList.contains('ref-enlarged')));bar.append(heading,zoom);
    stage=el('div','ref-stage');canvas=el('div','ref-canvas');image=el('img');pins=el('div','ref-pins');
    canvas.append(image,pins);stage.append(canvas);
    caption=el('p','ref-observation');caption.setAttribute('aria-live','polite');
    main.append(bar,stage,caption,el('p','ref-source','图源为对应门店的小程序预约示意图。'));
    content.append(nav,main);dialog.append(header,content);document.body.append(dialog);
    dialog.addEventListener('click',event=>{if(event.target===dialog){const b=dialog.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)dialog.close();}});
    dialog.addEventListener('close',()=>lastFocus?.focus());
  }
  function open() {
    if(!dialog)init();
    if(dialog.open)return;
    lastFocus=document.activeElement;dialog.showModal();show(current);
  }
  root.PlannerStoreReferences=Object.freeze({open});
})(window);
