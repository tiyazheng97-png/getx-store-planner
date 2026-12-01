/* Source drawings and booking screens supplied for the store cases. */
(function (root) {
  'use strict';
  const base=new URL('references/',document.currentScript?.src || document.baseURI);
  const url=file=>new URL(file,base).href;
  const stores=[
    {
      key:'jinan',name:'济南店',total:'75 个预约编号 · 共 76 席',
      shell:'jinan-shell.png',shellCaption:'原始图标注了侧翼、两处阳台及 8100 mm 等尺寸。',
      layout:'jinan-layout.webp',layoutPreview:'jinan-layout-detail.webp',
      planCaption:'预约页面局部。入口和休息区位于图下侧，左翼有 5 个 SVIP 编号。',
      units:[['观景桌','A01–A18','18'],['沉浸桌','B01–B22','22'],['VIP 独立桌','V1–V30','30'],['包间','SVIP1–SVIP5','5']],
      count:'开放区 70 席，5 间包间共 6 席。其中 SVIP4 有两席，共用一个预约编号。',
      arrangement:'从入口经过休息区进入主厅，左侧支路通往包间。观景桌沿右侧和远端的窗布置，中部的沉浸桌与独立桌分排，相邻桌排之间留出横向通道。',
      survey:'原始图左侧内角画有一处黑块。开始测绘时，先用现场复核过的尺寸标定，再确认黑块的性质、外包尺寸、阳台可用边界和门洞净宽。'
    },
    {
      key:'jinan-new',name:'济南双窗店',total:'实店 50 席 · 47 个预约单位',
      shell:'jinan-new-shell.png',shellCaption:'主跨 12.596 m，保留北侧两个凸窗、南侧隔墙、A–E 柱位和西南入口。',
      layout:'jinan-new-booking.png',
      planCaption:'窗位各有五席。休息区靠入口，包间与自习区之间有隔墙。',
      units:[['观景桌','A01–A10','10'],['沉浸桌','B01–B18','18'],['同尺寸侧进桌','C1–C6','6'],['VIP 拱帘席','V1–V8','8'],['包间','五间合计','8']],
      count:'开放席 42 个，三间单人间、一间双人间、一间三人间共 8 席。休息区的六把餐椅另计。',
      arrangement:'窗洞内沿外窗排观景席，沉浸桌与拱帘席在中央成组布置。原有隔墙、卫生间和柱位纳入试排。',
      survey:'图中部分墙长、框线和卫生间范围为估算。核对窗洞两端的椅后路线和各包间净开口。'
    },
    {
      key:'beijing',name:'北京店',total:'47 个预约单位 · 满配 50 人',
      shell:'beijing-shell.webp',shellPreview:'beijing-shell-preview.webp',
      shellCaption:'手绘原始户型，缩略图已按文字方向转正。纸面中部长尺寸标为 12.596 m。',
      layout:'beijing-layout.webp',layoutPreview:'beijing-layout-detail.webp',
      planCaption:'预约页面局部。入口旁是休息长桌、服务区与卫生间，五间包间沿左侧分布。',
      units:[['观景桌','A01–A10','10'],['沉浸桌','B01–B18','18'],['侧进桌','C1–C6','6'],['VIP 独立桌','V1–V8','8']],
      count:'42 个开放席加 5 间包间，共 47 个预约单位。3 间单人间、1 间双人间和 1 间三人间合计可坐 8 人，全部坐满时共 50 人。',
      arrangement:'图中键盘区靠休息长桌，静音区在另一端。V1–V8 之间的背板形成分区，两边各有通道。观景桌沿窗排列，包间的门朝向厅内。',
      survey:'手绘图记录了外墙转折和若干局部尺寸。复用平面关系时应补测每个内角、局部突出物及门窗净宽。'
    }
  ];

  function el(tag,cls,text) {
    const node=document.createElement(tag);
    if (cls) node.className=cls;
    if (text) node.textContent=text;
    return node;
  }
  function button(text,cls,action) {
    const node=el('button',cls,text);node.type='button';node.addEventListener('click',action);return node;
  }
  function mount(container,onUse,onTrial) {
    if (!container) return;
    const dialog=el('dialog','survey-cases-dialog');
    dialog.setAttribute('aria-label','实店户型与排布');
    const header=el('div','survey-cases-head'), title=el('h2',null,'实店户型与排布');
    const close=button('关闭','button light',()=>dialog.close());
    header.append(title,close);
    const body=el('div','survey-cases-body');
    const nav=el('div','survey-cases-nav');nav.setAttribute('role','group');nav.setAttribute('aria-label','选择实店');
    const navButtons=stores.map((store,i)=>button(store.name,'survey-cases-store',()=>show(i)));
    nav.append(...navButtons);
    const content=el('div','survey-cases-content');body.append(nav,content);
    const viewer=el('div','survey-cases-viewer');viewer.hidden=true;
    const viewerBar=el('div','survey-cases-figure-bar');
    const back=button('返回对照','button light',closeImage);
    const zoom=button('按原尺寸查看','button light',()=>setZoom(!scroll.classList.contains('at-source-size')));
    viewerBar.append(back,zoom);
    const scroll=el('div','survey-cases-source'),full=el('img');scroll.tabIndex=0;scroll.append(full);viewer.append(viewerBar,scroll);
    dialog.append(header,body,viewer);document.body.append(dialog);
    let index=0, opener;
    function setZoom(on) {
      scroll.classList.toggle('at-source-size',on);scroll.scrollTo(0,0);
      zoom.textContent=on?'适应窗口':'按原尺寸查看';zoom.setAttribute('aria-pressed',String(on));
    }
    function openImage(key,origin) {
      const store=stores[index],caption=key==='shell'?'原始户型图':'完整预约截图';
      opener=origin;body.hidden=true;viewer.hidden=false;
      title.textContent=store.name+' · '+caption;full.alt=title.textContent;
      full.src=url(store[key]);scroll.setAttribute('aria-label',full.alt);setZoom(false);back.focus();
    }
    function closeImage() {
      viewer.hidden=true;body.hidden=false;title.textContent='实店户型与排布';
      if (opener?.isConnected) opener.focus();
    }
    function figure(store,key,heading,caption) {
      const f=el('figure','survey-cases-figure'),h=el('h3',null,heading);
      const img=el('img');img.alt=store.name+' · '+heading;img.src=url(store[key+'Preview'] || store[key]);
      const trigger=button('','survey-cases-picture',()=>openImage(key,trigger));
      trigger.setAttribute('aria-label','查看'+store.name+heading+'原图');
      trigger.append(img,el('span','survey-cases-enlarge','查看原图'));
      f.append(h,trigger,el('figcaption',null,caption));return f;
    }
    function note(heading,text) {
      const group=el('section','survey-cases-observation');group.append(el('h3',null,heading),el('p',null,text));return group;
    }
    function show(i) {
      index=i;const store=stores[i];
      navButtons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
      const headline=el('div','survey-cases-headline');headline.append(el('h3',null,store.name),el('strong',null,store.total));
      const pair=el('div','survey-cases-pair');
      pair.append(figure(store,'shell','原始户型',store.shellCaption),figure(store,'layout','实际排布',store.planCaption));
      const unitTitle=el('h3',null,'按图中编号核对'), units=el('dl','survey-cases-units');
      for(const [name,range,count] of store.units) {
        const item=el('div');item.append(el('dt',null,name+' · '+range),el('dd',null,count));units.append(item);
      }
      const counts=el('section','survey-cases-counts');counts.append(unitTitle,units,el('p',null,store.count));
      const notes=el('div','survey-cases-notes');notes.append(note('隔断与动线',store.arrangement),note('现场复核',store.survey));
      const actions=el('div','survey-cases-actions');
      if (typeof onUse==='function') actions.append(button('使用原图测绘','button light',()=>{
        dialog.close();onUse({caseKey:store.key,name:store.name,imageUrl:url(store.shell)});
      }));
      if (typeof onTrial==='function') actions.append(button('使用空开间设计','button primary',()=>{
        dialog.close();onTrial(store.key);
      }));
      content.replaceChildren(headline,pair,counts,notes,actions);
    }
    const launch=button('查看实店案例','button light survey-cases-launch',()=>{
      viewer.hidden=true;body.hidden=false;title.textContent='实店户型与排布';show(index);
      if (!dialog.open) dialog.showModal();
      navButtons[index].focus();
    });
    container.append(launch);
    dialog.addEventListener('cancel',event=>{if(!viewer.hidden){event.preventDefault();closeImage();}});
    return {destroy(){dialog.remove();launch.remove();}};
  }
  root.PlannerSurveyCases=Object.freeze({mount});
})(window);
