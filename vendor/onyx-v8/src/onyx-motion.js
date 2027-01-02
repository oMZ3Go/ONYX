// Playback for ONYX Fold. Source uses three 0.187.0.
import { AnimationMixer, AnimationClip, LoopOnce, LoopRepeat } from 'three';

const single = new Set(['Wave','HoodieChange','Present','Cheer','HoodUp','HoodDown']);
const stateMap = new Map([
  ['idle','Idle'], ['open','Wave'], ['listening','Waiting'], ['waiting','Waiting'],
  ['thinking','Thinking'], ['answering','Answering'], ['present','Present'], ['success','Cheer']
]);
const limit = x => Math.max(-1, Math.min(1, Number(x)||0));

export function createOnyxMotion(gltf, {invalidate=()=>{}, onState=()=>{}, paused=false}={}) {
  const model=gltf.scene, mixer=new AnimationMixer(model);
  const find=name=>model.getObjectByName(name);
  const hood=find('Hood'), fold=find('Fold'), face=find('Expressions');
  const garment=find('Hoodie'), arms=find('Arms');
  const shapes=face?.morphTargetInfluences;
  if(!hood || !fold || !garment || !arms || shapes?.length!==7)
    throw Error('Expected the ONYX Fold GLB');
  // Sample the hood separately. Returning to a chat loop must keep the hood on.
  const cap=new Map();
  const actions=new Map(gltf.animations.map(clip=>{
    const {name,duration,tracks}=clip;
    if(name==='HoodUp'||name==='HoodDown'){
      const h=tracks.find(t=>t.name===hood.name+'.morphTargetInfluences');
      const p=tracks.find(t=>t.name===fold.name+'.position');
      cap.set(name,{duration,hat:h.createInterpolant(),fold:p.createInterpolant()});
      clip=new AnimationClip(name,duration,tracks.filter(t=>t!==h&&t!==p));
    }
    return [name,mixer.clipAction(clip)];
  }));
  for(const node of [find('Bunny'),arms,garment,hood,face])node.frustumCulled=false;
  const fades=new Map();
  let active, name='', raised=false, pending=null, after='Idle', switchDesign=null, closed=false;
  let voice=null, gaze=null, saved=null, gx=0, gy=0, mouth=0, mixG=0, mixV=0;
  function applyHood(){
    const path=cap.get(name) || cap.get('HoodUp');
    const t=cap.has(name) ? active.time : raised ? path.duration : 0;
    const h=path.hat.evaluate(t);
    for(let i=0;i<h.length;i++)hood.morphTargetInfluences[i]=h[i];
    fold.position.fromArray(path.fold.evaluate(t));
    hood.visible=garment.visible && h.some(v=>v>.001);
    arms.visible=!garment.visible;
    arms.morphTargetInfluences[0]=Number(garment.visible);
  }
  // Restore exact mixer values before each update, including constant tracks.
  function restore(){
    if(!saved)return;
    shapes[0]=saved[0];shapes[1]=saved[1];shapes[4]=saved[2];saved=null;
  }
  function expression(dt){
    if(!gaze && voice===null && !mixG && !mixV)return;
    const a=1-Math.exp(-dt*15), b=1-Math.exp(-dt*28);
    if(gaze){gx+=(gaze[0]-gx)*a;gy+=(gaze[1]-gy)*a}
    if(voice!==null)mouth+=(voice-mouth)*b;
    mixG+=(Number(!!gaze&&!cap.has(name))-mixG)*a;
    mixV+=(Number(voice!==null&&name==='Answering')-mixV)*b;
    if(mixG<.001)mixG=0;
    if(mixV<.001)mixV=0;
    saved=[shapes[0],shapes[1],shapes[4]];
    const k=mixG*Math.max(0,1-shapes[2]-shapes[3]-shapes[6]);
    shapes[0]+=(gx-shapes[0])*k;shapes[1]+=(gy-shapes[1])*k;
    shapes[4]+=(mouth-shapes[4])*mixV;
  }
  function setGaze(x,y=0){gaze=x==null?null:[limit(x),limit(y)]}
  function setSpeechLevel(level){voice=level==null?null:Math.max(0,limit(level))}
  function notify(){onState({name,raised,paused});invalidate()}
  function swap(){
    const fn=switchDesign;switchDesign=null;
    if(fn)fn();
  }
  function start(next,{once=single.has(next),onSwap=null,fade=.265,entry=0,returnTo='Idle'}={}){
    const act=actions.get(next);
    if(!act || !actions.has(returnTo) || cap.has(returnTo))throw RangeError('Unknown ONYX action or invalid returnTo');
    if(next===name&&!active.paused){
      if(onSwap){
        if(active.time>=.72)onSwap();else switchDesign=onSwap;
      }
      after=returnTo;notify();return;
    }
    restore();swap();
    const previous=active;
    fades.delete(act);
    act.reset().setLoop(once?LoopOnce:LoopRepeat,once?1:Infinity);
    act.time=entry;
    act.clampWhenFinished=once;
    act.setEffectiveWeight(1).setEffectiveTimeScale(1).play();
    if(previous&&previous!==act){
      if(fade>0){
        previous.setEffectiveWeight(previous.getEffectiveWeight()).fadeOut(fade);
        act.fadeIn(fade);
        fades.set(previous,mixer.time+fade);
      }else previous.stop();
    }
    active=act;name=next;after=returnTo;switchDesign=onSwap;
    mixer.update(0);expression(0);applyHood();notify();
  }
  function peel(){
    // Match the hands at the rim if the user taps while the ears settle.
    const u=Math.min(1,Math.max(0,(active.time-2.9)/.95));
    start('HoodDown',{entry:.86*(1-u*u*(3-2*u)),fade:.24});
  }
  function setHood(value=true){
    if(closed)return;
    const target=!!value;
    if(target&&!garment.visible)return;
    paused=false;
    if(cap.has(name)){
      raised=target;active.paused=false;
      // After the tips have gone under, finish feeding them through and
      // use the opening seams. Never replay the tuck during a removal.
      if(name==='HoodUp'&&!target&&active.time>1.41){
        if(active.time>=2.83){peel();return}
        active.setEffectiveTimeScale(1);notify();return;
      }
      // Earlier than the tuck the exact reverse path is still clear.
      active.setEffectiveTimeScale(target===(name==='HoodUp')?1:-1);
      notify();return;
    }
    if(raised===target){notify();return}
    raised=target;
    start(raised?'HoodUp':'HoodDown');
  }
  function play(next='Idle',options={}){
    if(closed)return;
    if(!actions.has(next))throw RangeError('Unknown ONYX animation '+next);
    if(cap.has(next))return setHood(next==='HoodUp');
    paused=false;
    if(cap.has(name)){
      // Only the most recent request matters when the hands are busy.
      pending=[next,options];notify();return;
    }
    start(next,options);
  }
  function setState(state){
    if(!stateMap.has(state))throw RangeError('Unknown ONYX state '+state);
    if(paused||closed)return;
    play(stateMap.get(state),{returnTo:state==='open'?'Waiting':'Idle'});
  }
  function setPaused(v){if(!closed && paused!==!!v){paused=!!v;notify()}}
  function seek(progress){
    if(closed)return;
    paused=true;restore();
    for(const action of fades.keys())action.stop();
    fades.clear();
    active.stopFading();active.setEffectiveWeight(1);
    active.time=Math.min(active.getClip().duration-.000001,Math.max(0,limit(progress))*active.getClip().duration);
    if(switchDesign&&active.time>=.72)swap();
    mixer.update(0);expression(0);applyHood();notify();
  }
  function update(seconds){
    if(closed||paused)return;
    const dt=Math.max(0,seconds);
    restore();mixer.update(dt);
    for (const [action,end] of fades)if(mixer.time>=end){action.stop();fades.delete(action)}
    if(switchDesign&&active.time>=.72)swap();
    expression(dt);applyHood();
    if(name==='HoodUp'&&!raised&&active.time>=2.83){peel();return}
    if(active.paused&&active.clampWhenFinished){
      const [next,opts]=pending||[after,{}];pending=null;
      start(next,opts);
    }
  }
  function syncOutfit(){
    if(!garment.visible){
      raised=false;pending=null;
      if(cap.has(name)||name==='HoodieChange'){
        start('Idle',{fade:0});
      }
    }
    applyHood();notify();
  }
  function reset(){
    if(closed)return;
    restore();voice=gaze=null;mixV=mixG=mouth=gx=gy=0;
    mixer.stopAllAction();fades.clear();pending=null;switchDesign=null;raised=false;active=null;name='';
    start('Idle');
  }
  reset();
  return {play,setHood,update,setPaused,setState,setGaze,setSpeechLevel,reset,syncOutfit,seek,mixer,
    get progress(){return active.time/active.getClip().duration},
    get duration(){return active.getClip().duration},
    get paused(){return paused}, get name(){return name}, get raised(){return raised},
    dispose(){
      closed=true;pending=null;switchDesign=null;fades.clear();restore();
      mixer.stopAllAction();mixer.uncacheRoot(model);
    }
  };
}

// Rendering is demand-driven while paused. Suspend work outside the viewport.
export function onyxLoop(element, draw, {fps, motion}={}){
  let handle=0, last=null, next=0, visible=true, disposed=false, moving=false;
  // Only short garment gestures can use the higher refresh budget. Respect
  // an explicit fps limit, browser data saving, and sustained frame drops.
  const adaptive=fps==null && !navigator.connection?.saveData &&
    !(navigator.hardwareConcurrency<=2 || navigator.deviceMemory<=2);
  const base=Math.max(1,Math.min(fps||30,60));
  let misses=0, throttled=false, fast=false;
  function schedule(){
    if(!handle && visible && !document.hidden && !disposed)handle=requestAnimationFrame(tick);
  }
  function invalidate(){schedule()}
  function tick(now){
    handle=0;
    if(!visible||document.hidden||disposed)return;
    const boost=adaptive&&!throttled&&motion&&!motion.paused&&
      ['HoodUp','HoodDown','HoodieChange'].includes(motion.name);
    if(!!boost!==fast){fast=!!boost;next=now;misses=0}
    const period=1000/(fast?60:base);
    if(now+.8<next && moving){schedule();return}
    const elapsed=last==null?0:Math.min(.10,(now-last)/1000);
    if(fast){
      misses=elapsed>.028?misses+1:Math.max(0,misses-1);
      if(misses>=7)throttled=true;
    }
    last=now;next=Math.max(next+period,now+period*.4);
    if(!moving)next=now+period;
    moving=!!draw(elapsed);
    if(moving)schedule();else last=null;
  }
  function resume(){
    last=null;next=0;
    if(!visible||document.hidden){cancelAnimationFrame(handle);handle=0}
    else invalidate();
  }
  const seen=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resume()});
  seen.observe(element);document.addEventListener('visibilitychange',resume);
  return {invalidate,dispose(){
    disposed=true;cancelAnimationFrame(handle);seen.disconnect();document.removeEventListener('visibilitychange',resume);
  }};
}
