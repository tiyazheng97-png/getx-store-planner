/* Read dimension labels on the visitor's device. The language models load on demand. */
(function(root){
  'use strict';
  const assets = new URL('vendor/ocr/', document.currentScript.src);
  let loading;
  function loadEngine() {
    if (!loading) loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('tesseract.min.js', assets).href;
      script.onload = () => resolve(root.Tesseract);
      script.onerror = () => { loading = null; reject(new Error('识图组件未能加载')); };
      document.head.append(script);
    });
    return loading;
  }
  async function recognize(image, signal) {
    if (location.protocol === 'file:' || typeof Worker !== 'function' || typeof WebAssembly === 'undefined') return null;
    signal?.throwIfAborted();
    let worker, finished = false, rejectJob;
    const interrupted = new Promise((_, reject) => { rejectJob = reject; });
    const cancel = () => rejectJob(new DOMException('已取消', 'AbortError'));
    const timeout = setTimeout(() => rejectJob(new Error('识图超时')), 65000);
    signal?.addEventListener('abort', cancel, {once:true});
    async function run() {
      const tess = await loadEngine();
      if (finished) return null;
      worker = await tess.createWorker(['chi_sim','eng'], tess.OEM.LSTM_ONLY, {
        workerPath:new URL('worker.min.js', assets).href,
        corePath:new URL('tesseract-core-lstm.wasm.js', assets).href,
        langPath:assets.href, workerBlobURL:false, cacheMethod:'none', errorHandler:rejectJob
      });
      if (finished) { await worker.terminate(); return null; }
      const scale = Math.min(1, 2300 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      await worker.setParameters({tessedit_pageseg_mode:tess.PSM.SPARSE_TEXT});
      const {data} = await worker.recognize(canvas, {}, {blocks:true, text:false});
      const lines = [];
      for (const block of data.blocks || []) for (const paragraph of block.paragraphs) for (const line of paragraph.lines) {
        const {x0,y0,x1,y1} = line.bbox;
        const text = line.text.trim();
        if (text) lines.push({text, confidence:line.confidence/100, box:{
          x:x0/scale, y:y0/scale, w:(x1-x0)/scale, h:(y1-y0)/scale
        }});
      }
      return lines;
    }
    try { return await Promise.race([run(), interrupted]); }
    finally {
      finished = true; clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
      await worker?.terminate();
    }
  }
  root.PlannerBrowserOcr = {recognize};
})(globalThis);
