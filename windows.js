/* Window measurements refer to the interior face of the wall, in metres. */
(function (root) {
  'use strict';
  const wallNames = {
    rect:['南墙（自西向东）','东墙（自南向北）','北墙（自东向西）','西墙（自北向南）'],
    l:['南墙（自西向东）','东墙（自南向北）','缺口横墙（自东向西）','缺口竖墙（自南向北）','北墙（自东向西）','西墙（自北向南）']
  };
  function create(container,onChange) {
    const list=document.createElement('div');
    const add=document.createElement('button');
    add.type='button'; add.className='button light'; add.textContent='＋ 添加窗洞';
    const hint=document.createElement('p');
    hint.className='equip-hint'; hint.textContent='沿所选墙的标注方向，从墙角量到窗洞起点。窗台高从完成地面起量。';
    container.append(list,add,hint);
    let shape='rect';
    function row(record={}) {
      const card=document.createElement('div'); card.className='window-row';
      const select=document.createElement('select');
      function field(label,control,wide=false) {
        const wrapper=document.createElement('label');
        wrapper.className='equip-field'+(wide?' equip-wide':'');
        wrapper.append(document.createTextNode(label),control); card.append(wrapper);
      }
      field('所在墙',select,true);
      function setWall(shapeKey,value) {
        select.replaceChildren(...wallNames[shapeKey].map((name,i)=>new Option(name,String(i))));
        select.value=value == null ? '0' : String(value);
      }
      setWall(shape,record.edge);
      const inputs={};
      for (const [key,label] of [['offset','起点距墙角 (m)'],['w','窗洞宽 (m)'],['sill','窗台高 (m)'],['h','窗洞高 (m)']]) {
        const input=document.createElement('input'); input.type='number'; input.step='any';
        input.min=['offset','sill'].includes(key)?'0':'0.01'; input.placeholder='待测';
        if (record[key]!=null) input.value=record[key];
        inputs[key]=input; field(label,input);
      }
      const remove=document.createElement('button'); remove.type='button'; remove.className='button light'; remove.textContent='移除这扇窗';
      remove.onclick=()=>{ card.remove(); onChange(); }; card.append(remove);
      card.read=()=>({edge:select.value===''?NaN:Number(select.value),...Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.valueAsNumber]))});
      card.relabel=(next)=>{
        const name=select.selectedOptions[0]?.text;
        const index=wallNames[next].indexOf(name);
        setWall(next,index);
      };
      list.append(card);
    }
    add.onclick=()=>{row();onChange();};
    return {get:()=>Array.from(list.children,card=>card.read()),set:records=>{list.replaceChildren();records.forEach(row);},
      setShape(next){if (shape===next) return; for (const card of list.children) card.relabel(next); shape=next;}};
  }
  root.PlannerWindows={create};
})(window);
