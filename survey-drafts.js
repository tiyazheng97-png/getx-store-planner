// Metric studies of the supplied sketches. Unconfirmed openings and fixed-service
// reservations remain visible in both the project and the exports as assumptions.
(function(root){
  'use strict';
  // Match the supplied drawings by their bytes. A filename, booking map, or
  // other floor plan bearing the same store name must not select a template.
  const originals=new Map([
    ['6c3ed5296ffaf8f68be0d2bb90f6b1cc136a233f2c30efcd28db5a5cdbbda03f','jinan'],
    ['d0e316001d58a6f23d72e075b216aa48c32dee991c8bdce1df68b339e66737a4','jinan'],
    ['57df862b7b6b81b7ac2c5abaedd1d7acde14dd6d00b516818a1e660ebe082e87','jinan-new'],
    ['f95dcae0f2bf25908ac3482911692bc72a55414691f074ffd01347042d50f526','beijing'],
    ['f00edab3abca4667954b770e8af5c5a5c04a93d34f94492552820d6b75cb27b4','beijing']
  ]);
  // Coordinates are metres. The front wall of the main hall is y=0.
  // The lower 1670 mm return is inside the entrance/room wing in the
  // operating plan. Following it as the exterior used to cut off the lobby.
  const jinanFront=[[0,0],[4.05,0],[4.05,-1.813],[7.15,-1.813],[7.15,0],[12.15,0],[12.15,16.2]];
  const jinanWing=[[4.05,8.1],[0,8.1]];
  const partition=(x,y,w,d,label)=>({x,y,w,d,label,kind:'partition'});
  const column=(x,y,w,d,id)=>({x,y,w,d,label:'柱 '+id,kind:'column'});
  const front=1.743, bayLine=10.156;
  const drafts={
    jinan:{
      name:'济南店 · 原始开间',
      note:'主厅按 8.10 × 16.20 m、左翼按宽 4.05 m 建模。红箭头指向左下入口，实店图显示左翼包间和入口旁的休息区。前部 3.10 × 1.813 m 凸段按休息区一侧接入。图中两处标作阳台的面积未计入室内试排。入口门框位置及 1.20 m 洞宽、窗段端点和转角黑块的柱截面仍为估值。',
      points:[...jinanFront,[4.05,16.2],...jinanWing],
      entrance:{edge:0,offset:.35,width:1.2},
      glazing:[[5,.4,15.4],[6,.20,3.8],[6,4.25,3.7]],
      obstacles:[{x:3.55,y:7.6,w:.5,d:.5,label:'转角黑块 · 按柱暂估'}]
    },
    'jinan-new':{
      name:'济南双窗店 · 实测户型',
      note:'主跨 12.596 m。北侧两个窗凸段分别宽 4.512 m、4.039 m，深 1.518 m、1.540 m，保留 2.656 m、2.650 m 通口。入口在西南。户型保留图示隔墙、A–E 柱和实店卫生间，卫生间范围、未注尺寸的墙段及柱边按图比例估算，窗高、墙厚与入口净宽待复测。',
      points:[[0,front],[2.282,front],[2.282,0],[6.159,0],[6.159,front],[12.596,front],
        [12.596,11.696],[8.557,11.696],[8.557,bayLine],[4.512,bayLine],[4.512,11.674],[0,11.674]],
      entrance:{edge:0,offset:.428,width:.976},
      glazing:[[6,.015,4.009],[10,.015,4.482]],
      obstacles:[
        partition(0,bayLine-.045,.931,.09,'西窗凸段西侧墙垛'),
        partition(3.587,bayLine-.045,4.512-3.587,.09,'西窗凸段东侧墙垛'),
        partition(8.557,bayLine-.045,.694,.09,'东窗凸段西侧墙垛'),
        partition(11.901,bayLine-.045,12.596-11.901,.09,'东窗凸段东侧墙垛'),
        partition(4.033,front-.045,6.159-4.033,.045,'南凸段北墙'),
        partition(4.41,front,.09,3.1,'卫生间组团西墙'),
        partition(4.50,4.753,1.703,.09,'卫生间组团北墙西段'),
        partition(6.522,4.753,.395,.09,'卫生间组团北墙东段'),
        partition(6.917,front,.09,3.1,'卫生间组团东墙'),
        partition(8.143,4.88,3.308,.09,'东南包间口袋北墙'),
        partition(12.045,4.88,.551,.09,'东南包间口袋东侧墙垛'),
        partition(10.663,front,.09,4.88-front,'东南包间口袋分隔墙'),
        column(4.50,front,.566,.315,'A'),
        column(2.282,0,.574,.317,'B'),
        column(5.811,0,.348,.472,'C'),
        column(8.143,4.536,.790,.344,'D'),
        column(10.753,front,.581,.371,'E'),
        {x:5.066,y:front,w:1.851,d:3.01,h:.03,label:'卫生间及服务区 · 范围待复测',kind:'reserve'}
      ],
      privatePockets:[
        {x:2.282,y:0,w:3.877,d:front,doorSide:'north',opening:{offset:0,width:1.751},label:'南凸段'},
        {x:8.143,y:front,w:2.52,d:3.137,doorSide:'west',opening:{offset:0,width:2.793},label:'东南内凹间西侧'},
        {x:10.753,y:front,w:1.843,d:3.137,doorSide:'north',opening:{offset:.698,width:.594},label:'东南内凹间东侧'}
      ]
    },
    beijing:{
      name:'北京店 · 原始开间',
      note:'按转正手稿读数建模，主跨取 12.596 m，上侧两凸段取 4.512 m、4.039 m，下侧凸段暂取 3.87 × 1.743 m。按空开间读取，仅将下侧两处柱形标记暂作固定障碍。入口、窗段和柱截面为试排假设。现场图纸比例有差异，草案面积和席数仅用于试排。',
      points:[[0,1.743],[3.137,1.743],[3.137,0],[7.007,0],[7.007,1.743],[12.596,1.743],
        [12.596,11.693],[8.557,11.693],[8.557,10.153],[4.512,10.153],[4.512,11.671],[0,11.671]],
      entrance:{edge:0,offset:.7,width:1.2},
      glazing:[[6,.2,3.6],[8,.2,3.6],[10,.2,4.1]],
      obstacles:[{x:3.137,y:0,w:.564,d:.342,label:'左下柱位 · 待复测'},{x:6.657,y:0,w:.35,d:.466,label:'右下柱位 · 待复测'}]
    }
  };
  function build(key,{asBuilt=false}={}){
    const d=drafts[key];
    const stepped=key==='jinan' && asBuilt;
    const points=stepped?[...jinanFront,[8.05,16.2],[8.05,17.538],[4.05,17.538],...jinanWing]:d.points;
    const glazing=stepped?[[5,.4,15.4],[6,.20,3.8],[8,.15,3.7]]:d.glazing;
    const note=stepped?'按实店座位图复原左翼包间、入口旁休息区与远端阶梯窗。远端四个观景位画在原图标为阳台的 4.00 × 1.338 m 凸段。原图与实店图的开间用途存在差异，门窗端点、柱截面和可通行净宽待实测。':d.note;
    return {caseKey:key,name:stepped?'济南店 · 实店阶梯窗开间':d.name,note,outline:points.map(([x,y])=>({x,y})),entrance:{...d.entrance},
      obstacles:d.obstacles.map(v=>({...v})),windows:glazing.map(([edge,offset,w])=>({edge,offset,w,sill:.75,h:1.65})),
      ...(d.privatePockets?{privatePockets:d.privatePockets.map(p=>({...p,opening:{...p.opening}}))}:{})};
  }
  root.PlannerSurveyDrafts={build,identify:hash=>originals.get(hash)};
  if(typeof module!=='undefined'&&module.exports)module.exports=root.PlannerSurveyDrafts;
})(globalThis);
