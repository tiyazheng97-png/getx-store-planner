/* Editable demonstrations of the relationships visible in the store references.
   Shells, window locations and unmeasured products use illustrative dimensions. */
(function (root) {
  'use strict';
  const profiles={
    capacity120:{width:8,depth:15,aisleX:1.35,roomCount:0,entrySide:'south',loungeSide:'auto',loungeOffset:0,
      description:'120 m² 狭长基础店，南侧偏门距西墙 1.35 m，入口附近设三人吧台及服务柜。',glazing:[[1,.6,13.8]]},
    capacity120center:{width:10,depth:12,aisleX:2.8,roomCount:0,entrySide:'south',loungeSide:'auto',loungeOffset:0,
      description:'同为 120 m²，改用 10 × 12 m 轮廓，门边距西墙 2.8 m。可与 8 × 15 m 样板比较。',glazing:[[1,.6,10.8]]},
    capacity135:{width:13.5,depth:10,aisleX:3,roomCount:0,entrySide:'south',loungeSide:'auto',loungeOffset:0,
      description:'135 m² 宽厅，东窗观景位，南侧入口边距西墙 3 m，入口设三人吧台。',glazing:[[1,.6,8.8]]},
    capacity150:{width:10,depth:15,aisleX:2.8,roomCount:3,roomCounts:{single:1,double:1,triple:1},entrySide:'south',loungeSide:'auto',loungeOffset:0,
      description:'150 m² 带包间店，三种包间各一间，入口设三人吧台。展示 900 × 600 mm 窄桌试配，整套进深暂取 1300 mm，采购前需实测。',glazing:[[1,.6,13.8]]},
    large:{width:16,depth:15,aisleX:4.8,roomCount:3,entrySide:'south',loungeSide:'left',loungeOffset:0,
      description:'从南门进来，左手是六人休息桌与服务柜，主厅向东侧窗面展开。',
      glazing:[[1,.55,13.6]]},
    small:{width:16,depth:10,aisleX:3.2,roomCount:0,entrySide:'west',loungeSide:'left',loungeOffset:4,
      description:'西侧进门，沿主过道走 4 m 到三人吧台。南窗留给观景桌。',
      glazing:[[0,.5,14.8]]},
    niche:{shape:'l',width:15,depth:18,cutW:4.5,cutD:5.6,aisleX:4.5,roomCount:0,entrySide:'south',loungeSide:'right',loungeOffset:12.4,
      description:'休息长桌放在 L 形转折后的侧翼，沿南北主过道可直接抵达。',
      glazing:[[1,.45,11.35],[4,.4,3.4]]},
    service:{width:14.5,depth:15.2,aisleX:3.8,roomCount:0,entrySide:'north',loungeSide:'right',loungeOffset:0,
      layoutPriority:'vip',description:'北门旁集中打印、冷藏和饮水设备，保留整面墙排 VIP 独立桌。',
      glazing:[[1,1.1,8.4]]}
  };
  // The back-of-desk to occupied chair-back dimension is deskD + occupiedDepth.
  // Both alternatives are procurement studies. All three keep the same chair envelope.
  const combinations=[
    {name:'现款',deskW:1.2,deskD:.8,occupiedDepth:1},
    {name:'备选宽桌',deskW:1,deskD:.65,occupiedDepth:.85},
    {name:'备选窄桌',deskW:.9,deskD:.6,occupiedDepth:.7}
  ];
  const stockChair={chairW:.61,chairD:.60,chairH:1.16};
  const shortFurniture={name:'备选短进深桌椅',deskW:.8,deskD:.55,deskH:.75,chairW:.55,chairD:.52,chairH:1.10,occupiedDepth:.57};
  function build(key) {
    const profile=profiles[key];
    const capacity=key.startsWith('capacity');
    const small=capacity||key==='small'||key==='service';
    const equipment=EquipmentEditor.preset(small?'small':'large').filter(item=>key!=='service'||!item.role);
    const byName=Object.fromEntries(equipment.map(row=>[row.name,row]));
    for (const item of equipment) item.clearance=0;
    Object.assign(byName['设备柜'],{niche:{w:.52,d:.49,h:.73}});
    Object.assign(byName['冰箱'],{placement:'undercounter',w:.47,d:.46,h:.65,clearance:.65});
    Object.assign(byName['饮水机'],{w:.32,d:.35,h:1.03,clearance:.6});
    Object.assign(byName['微波炉'],{w:.46,d:.37,h:.28});
    Object.assign(byName['打印机'],{w:.44,d:.35,h:.22});
    const {glazing,...dimensions}=profile;
    return {...PlannerEngine.defaults,layoutMode:capacity?'capacity':'store',layoutPriority:'balanced',...dimensions,
      ...stockChair,deskW:1.2,deskD:.8,occupiedDepth:1,rowPassage:1.2,aisleW:1.5,
      ...(key==='capacity150' ? {deskW:combinations[2].deskW,deskD:combinations[2].deskD,occupiedDepth:combinations[2].occupiedDepth} : {}),
      loungeTarget:0,equipment,windows:glazing.map(([edge,offset,w])=>({edge,offset,w,sill:.73,h:1.68}))};
  }
  root.PlannerExamples={build,combinations,stockChair,shortFurniture};
})(window);
