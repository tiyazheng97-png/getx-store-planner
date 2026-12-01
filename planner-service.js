// Static hosting and the recognition service serve the same front end.
(function(root){
  'use strict';
  function endpoint(name) {
    const configured=document.querySelector('meta[name="planner-api-base"]')?.content || 'api/';
    const base=new URL(configured.endsWith('/')?configured:configured+'/',document.baseURI);
    return new URL(name,base).href;
  }
  async function available(capability,signal) {
    if(location.protocol==='file:')return false;
    signal?.throwIfAborted();
    const probe=new AbortController(),abort=()=>probe.abort();
    signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,6000);
    try {
      const response=await fetch(endpoint('health'),{headers:{Accept:'application/json'},signal:probe.signal});
      if(!response.ok || !response.headers.get('content-type')?.includes('application/json'))return false;
      const health=await response.json();
      if(health.ok!==true || health.service!=='planner-survey-recognition')return false;
      return health.capabilities?.[capability] ?? (capability==='recognize'?health.native===true:health.version>=2);
    }catch{
      signal?.throwIfAborted();
      return false;
    }finally{
      clearTimeout(timer);signal?.removeEventListener('abort',abort);
    }
  }
  root.PlannerService=Object.freeze({available,endpoint});
})(globalThis);
