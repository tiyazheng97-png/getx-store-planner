'use strict';
importScripts('chair-motion.js','seat-districts.js','booth-allocation.js','reference-layout.js','survey-infill.js','survey-engine.js','lounge-enclosure.js','private-room-fit.js','engine.js','style-layout.js','floor-walk.js','jinan-asbuilt.js','jinan-wing.js','jinan-hall-rows.js','auto-design.js');
self.onmessage = ({data}) => {
  try {
    const result = PlannerAutoDesign.compare(data.params,data.desks,PlannerEngine.generate,name=>self.postMessage({stage:name}));
    self.postMessage({result});
  } catch(error) { self.postMessage({error:error.message || '试排未能完成。'}); }
};
