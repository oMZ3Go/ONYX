// Browser ES module for the ONYX GLB. Requires three and WebGL 2.
// Mount into a sized element. The two SVGs are the source of truth.
import { Scene, OrthographicCamera, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bindOnyx } from './onyx-texture.js';

import { createOnyxMotion, onyxLoop } from './onyx-motion.js';

async function readTemplate(url,signal) {
  const request = await fetch(url,{signal});
  if (!request.ok) throw new Error('ONYX template: HTTP ' + request.status);
  return request.text();
}
// The prebuilt runtime is served from the same directory as the assets.
export async function mountRuntime(container, {
  front, back, logo=true, lite = innerWidth<=820 || matchMedia('(pointer:coarse)').matches ||
    navigator.hardwareConcurrency<=4 || navigator.deviceMemory<=4 || !!navigator.connection?.saveData,
  size = lite ? 512 : 1024, observe = true,
  baseURL = import.meta.url,
  modelURL = new URL(lite?'ONYX-Mobile.glb':'ONYX-Desktop.glb',baseURL),
  onError = console.error, onState=()=>{}, paused=matchMedia('(prefers-reduced-motion: reduce)').matches,
  fps, delay=64, pixelRatio = lite ? 1.35 : 1.65,
  framing='full', interactive=false, signal, label='ONYX'
} = {}) {
  const canvas=document.createElement('canvas');
  const context=canvas.getContext('webgl2',{alpha:true,antialias:!lite||navigator.hardwareConcurrency>2,powerPreference:'low-power'});
  if(!context)throw Error('WebGL 2 unavailable');
  const [buffer, a, b] = await Promise.all([
    fetch(modelURL,{signal}).then(r=>{if(!r.ok)throw Error('ONYX model HTTP '+r.status);return r.arrayBuffer()}),
    front ?? readTemplate(new URL(logo?'ONYX-Print.svg':'ONYX-Hoodie-Front.svg',baseURL),signal),
    back ?? readTemplate(new URL('ONYX-Hoodie-Back.svg',baseURL),signal)
  ]);
  const gltf=await new GLTFLoader().parseAsync(buffer,'');
  const model=gltf.scene, scene=new Scene();
  const camera = new OrthographicCamera(-1,1,1,-1,.1,65);
  const renderer = new WebGLRenderer({canvas,context,alpha:true});
  canvas.style.cssText = 'width:100%;height:100%;display:block;'+(interactive?'touch-action:pan-y;cursor:grab':'pointer-events:none');
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',label);
  scene.add(model);
  let angle=0, closed=false, drag=null, revision=0, preparing=false;
  let w=container.clientWidth, h=container.clientHeight;
  let budget=lite?420000:1400000, slow=0, dirtyView=true, lost=false;
  function fit(){
    w=container.clientWidth;h=container.clientHeight;dirtyView=true;invalidate();
  }
  function paint(dt) {
    if(closed)return;
    if (!w || !h || lost) return;
    if(lite && dt>0 && !motion.paused){
      slow=dt>Math.max(.057,1.42/(fps||30))?slow+1:Math.max(0,slow-1);
      if(slow>=10 && budget>165000){
        budget=Math.max(165000,budget*.68);
        dirtyView=true;slow=0;
      }
    }
    motion.update(dt);
    if(!preparing)design.reveal(motion.name==='HoodieChange'?motion.progress*motion.duration:null);
    if(dirtyView){
      const ratio = Math.min(window.devicePixelRatio || 1, pixelRatio, Math.sqrt(budget/(w*h)));
      const width=Math.max(1,Math.floor(w*ratio)),height=Math.max(1,Math.floor(h*ratio));
      if (canvas.width!==width || canvas.height!==height) renderer.setSize(width,height,false);
      const head=framing==='portrait';
      const instructor=framing==='guide';
      const center=instructor?3.98:head?4.65:3.36;
      const half = instructor?3.05:head?Math.max(2.46,2.08*h/w):Math.max(3.72,2.38*h/w);
      camera.top=half;camera.bottom=-half;camera.right=half*w/h;camera.left=-camera.right;
      camera.updateProjectionMatrix();
      camera.position.set(18*Math.sin(angle),center,18*Math.cos(angle));
      camera.lookAt(0,center,0);
      dirtyView=false;
    }
    renderer.render(scene,camera);
    return !motion.paused;
  }
  let design, motion, loop;
  function invalidate(){loop?.invalidate()}
  try {
    design = await bindOnyx(model,{front:a,back:b,size,observe,delay,onChange:invalidate,onError});
  } catch(e) { renderer.dispose(); throw e; }
  motion=createOnyxMotion(gltf,{invalidate,onState,paused});
  container.append(canvas);
  loop=onyxLoop(container,paint,{fps,motion});
  const resize = new ResizeObserver(fit);
  resize.observe(container);

  if(interactive){
    canvas.onpointerdown = e=>{
      if (!e.isPrimary) return;
      canvas.setPointerCapture(e.pointerId);
      drag={id:e.pointerId,x:e.clientX,angle};
      canvas.style.cursor='grabbing';
    };
    canvas.onpointermove = e=>{
      if (drag?.id===e.pointerId) {
        angle=drag.angle-(e.clientX-drag.x)*.012;
        dirtyView=true;invalidate();
      }
    };
    canvas.onlostpointercapture=()=>{drag=null;canvas.style.cursor='grab'};
  }
  function suspend(e){e.preventDefault();lost=true}
  function resume(){lost=false;fit()}
  canvas.addEventListener('webglcontextlost',suspend);
  canvas.addEventListener('webglcontextrestored',resume);
  paint(0);invalidate();
  return {
    model,renderer,design,motion,render:invalidate,mode:lite?'mobile':'desktop',
    setState:motion.setState,setSpeechLevel:motion.setSpeechLevel,setGaze:motion.setGaze,
    setFraming(value){if(value!==framing){framing=value;fit()}},
    play:motion.play,setHood:motion.setHood,setPaused:motion.setPaused,
    update(changes){
      revision++;preparing=false;design.finishChange();
      return design.update(changes);
    },
    setVisible(value){design.setVisible(value);motion.syncOutfit()},
    async changeHoodie(changes){
      const request=++revision;
      const changing=motion.name==='HoodieChange';
      const now=changing?motion.progress*motion.duration:0;
      preparing=!motion.paused&&design.hoodie.visible&&
        !['HoodUp','HoodDown'].includes(motion.name)&&now<motion.duration-.55;
      if(preparing)design.beginChange(now);
      else design.finishChange();
      try{await design.update(changes)}
      catch(error){
        if(request===revision){preparing=false;design.finishChange();invalidate()}
        throw error;
      }
      if(closed||request!==revision)return;
      preparing=false;
      if(!design.hoodie.visible){design.setVisible(true);motion.syncOutfit()}
      if(!motion.paused)motion.play('HoodieChange');
      else design.finishChange();
    },
    setAngle(degrees){ angle=degrees*Math.PI/180;dirtyView=true;invalidate(); },
    dispose(){
      if (closed) return;
      closed=true;loop.dispose();motion.dispose();
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost',suspend);
      canvas.removeEventListener('webglcontextrestored',resume);
      design.dispose();
      model.traverse(obj=>{
        if (!obj.isMesh) return;
        obj.geometry.dispose();
        obj.skeleton?.dispose();
        obj.material.map?.dispose();
        obj.material.dispose();
      });
      canvas.onpointerdown=canvas.onpointermove=canvas.onlostpointercapture=null;
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
  };
}
