// Site entry point. Copy this file alongside the runtime, poster, two GLBs and SVGs.
function near(element, signal) {
  return new Promise((resolve,reject)=>{
    const io=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)return;
      cleanup();resolve();
    },{rootMargin:'96px'});
    const cancel=()=>{cleanup();reject(signal.reason || new DOMException('Aborted','AbortError'))};
    function cleanup(){io.disconnect();signal?.removeEventListener('abort',cancel)}
    signal?.addEventListener('abort',cancel,{once:true});
    io.observe(element);
  });
}

export async function mountOnyx(host, options={}){
  if(!host?.append)throw TypeError('Expected an ONYX container');
  const {signal, lazy=true, poster=true, label='ONYX', onError=console.error}=options;
  const baseURL=new URL(options.baseURL||'./',import.meta.url);
  const picture=new Image();
  picture.alt=label;
  picture.style.cssText='display:block;width:100%;height:100%;object-fit:contain;pointer-events:none';
  function check(){
    if(signal?.aborted)throw signal.reason || new DOMException('Aborted','AbortError');
  }
  check();
  if(poster){
    const fallback=options.framing==='portrait'?'ONYX-Avatar.webp':'ONYX-Poster.webp';
    picture.src=new URL(poster===true?fallback:poster,baseURL);
    host.append(picture);
  }
  let api;
  function cleanup(){
    signal?.removeEventListener('abort',cleanup);
    picture.remove();
  }
  try{
    if(lazy&&'IntersectionObserver' in window)await near(host,signal);
    check();
    const {mountRuntime}=await import('./onyx-runtime.js');
    check();
    api=await mountRuntime(host,{...options,baseURL});
    check();
    picture.remove();
    const dispose=api.dispose;
    api.dispose=()=>{cleanup();signal?.removeEventListener('abort',api.dispose);dispose()};
    signal?.addEventListener('abort',api.dispose,{once:true});
    return api;
  }catch(e){
    api?.dispose();
    if(signal?.aborted||!poster){cleanup();throw e}
    // Leave the poster up. The surrounding chat remains usable without WebGL.
    signal?.addEventListener('abort',cleanup,{once:true});
    onError(e);
    const noop=()=>{};
    return {mode:'poster',dispose:cleanup,render:noop,play:noop,setState:noop,setPaused:noop,
      setSpeechLevel:noop,setGaze:noop,setAngle:noop,setFraming:noop,setHood:noop,
      setVisible:noop,changeHoodie:async()=>{},update:async()=>{}};
  }
}

// For a chat panel. Load only when first opened. Keep the latest state while loading.
export function createOnyxChat(host, options={}) {
  const controller=new AbortController();
  let view=null, loading=null, visible=false, state='open', resume=false;
  const disposed=()=>controller.signal.aborted;
  function apply(){
    if(!view||!visible||disposed())return;
    if(resume){view.setPaused(false);resume=false}
    if(state!=='answering')view.setSpeechLevel(null);
    view.setState(state);
  }
  function open(){
    if(disposed())return Promise.resolve(null);
    if(!visible){visible=true;state='open';apply()}
    if(!loading)loading=mountOnyx(host,{
      framing:'portrait', ...options, signal:controller.signal
    }).then(api=>{
      if(disposed())return null;
      view=api;
      if(visible)apply();else close();
      return api;
    }).catch(error=>{
      loading=null;
      if(!disposed())throw error;
      return null;
    });
    return loading;
  }
  function close(){
    visible=false;
    if(!view||disposed())return;
    view.setSpeechLevel(null);view.setGaze(null);
    if(view.motion&&!view.motion.paused){resume=true;view.setPaused(true)}
  }
  function dispose(){
    options.signal?.removeEventListener('abort',dispose);
    controller.abort();view=null;loading=null;
  }
  if(options.signal?.aborted)dispose();
  else options.signal?.addEventListener('abort',dispose,{once:true});
  return {
    open,close,dispose,
    setState(next){
      if(!visible)return;
      if(state===next && next!=='present' && next!=='success')return;
      state=next;apply();
    },
    setSpeechLevel(level){if(visible)view?.setSpeechLevel(level)},
    setGaze(x,y){if(visible)view?.setGaze(x,y)},
    get view(){return view}
  };
}
