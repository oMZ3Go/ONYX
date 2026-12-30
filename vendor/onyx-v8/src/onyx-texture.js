// ONYX · shared atlas for the garment and movable hood on Mobile and Desktop.
// The original 1774 × 887 coordinate space is retained for each SVG.
// The companion Blender file uses these exact same UVs.
import { CanvasTexture, SRGBColorSpace, LinearMipmapLinearFilter } from 'three';

const encode = svg => typeof svg === 'string' ? svg : new XMLSerializer().serializeToString(svg);
const svgNS = 'http://www.w3.org/2000/svg';

function canvasOf(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas;
}

async function svgImage(svg, side, size) {
  const doc = new DOMParser().parseFromString(encode(svg), 'image/svg+xml');
  const root = doc.documentElement;
  if (root.namespaceURI !== svgNS || root.localName !== 'svg' || doc.querySelector('parsererror')) {
    throw new TypeError('Invalid ' + side + ' SVG');
  }
  const view = (root.getAttribute('viewBox') || '0 0 1774 887').trim().split(/[ ,\s]+/).map(Number);
  if (view.length !== 4 || !(view[2] > 0) || Math.abs(view[2] / view[3] - 2) > 0.001) {
    throw new Error('Expected the ONYX 2:1 template for ' + side);
  }
  if (root.querySelector('script,foreignObject')) throw new Error('Use self-contained SVG shapes and images.');
  for (const elem of root.querySelectorAll('image,use')) {
    const href = elem.getAttribute('href') || elem.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
    if (href && !/^(?:#|data:image\/)/i.test(href)) throw new Error('Embed the image in the SVG as data:image or use paths.');
  }
  root.setAttribute('viewBox',view.join(' '));
  root.setAttribute('width',size);
  root.setAttribute('height',size/2);
  root.style.width = size + 'px';
  root.style.height = size/2 + 'px';
  const blob = new Blob([encode(root)], { type:'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { img, fill:root.style.fill || root.getAttribute('fill') || '#222224' };
  } finally { URL.revokeObjectURL(url); }
}

async function renderSides(canvas, inputs, sides) {
  const size = canvas.width;
  const decoded = await Promise.all(sides.map(side=>svgImage(inputs[side], side, size)));
  const ctx = canvas.getContext('2d',{alpha:false});
  decoded.forEach(({img,fill},i)=>{
    const y = sides[i] === 'front' ? 0 : size/2;
    ctx.fillStyle = '#222224';
    ctx.fillStyle = fill;
    ctx.fillRect(0,y,size,size/2);
    ctx.drawImage(img,0,y,size,size/2);
  });
  // Reserved neutral texel area for outline, seams & hardware.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0,0,size/16,size/16);
  return canvas;
}

export async function makeOnyxAtlas({front, back, size = 1024}) {
  if (![512,1024,2048,4096].includes(size)) throw new RangeError('Atlas size must be 512, 1024, 2048 or 4096');
  return renderSides(canvasOf(size),{front,back},['front','back']);
}

// Accepts SVG strings or live SVGSVGElements. update({front}) only rasterizes
// that side. A single worker loop collapses bursts of editor DOM mutations.
// The existing texture is reused. No new GPU allocation per edit.
export async function bindOnyx(model, {front, back, size = 1024, observe = true,
  onChange = ()=>{}, onError = console.error, delay = 55} = {}) {
  const hoodie = model.getObjectByName('Hoodie');
  if (!hoodie?.isMesh || !hoodie.geometry.attributes.uv) throw new Error('Expected an ONYX GLB with Hoodie and UVs');
  const inputs = {front,back};
  const source = hoodie.material;
  const hood=model.getObjectByName('Hood');
  const arms=model.getObjectByName('Arms');
  const original=hood?.material;
  if (arms) arms.visible=false;
  if (hood) hood.visible=false;
  const base = await makeOnyxAtlas({front,back,size});
  const texture = new CanvasTexture(base);
  texture.name = 'ONYX • live design';
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.minFilter = LinearMipmapLinearFilter;
  const material = source.clone();
  material.map = texture;
  // Two maps share the existing garment draw. Keep the previous print only
  // while the wearer opens their arms. No per-frame SVG or canvas uploads.
  const prior={value:null}, fraction={value:1};
  material.onBeforeCompile=shader=>{
    shader.uniforms.onyxPrior=prior;
    shader.uniforms.onyxReveal=fraction;
    shader.fragmentShader='uniform sampler2D onyxPrior;\nuniform float onyxReveal;\n'+
      shader.fragmentShader.replace('#include <map_fragment>',`
        #ifdef USE_MAP
          vec4 fabric=texture2D(map,vMapUv);
          if (onyxReveal < 1.0) {
            vec3 before=texture2D(onyxPrior,vMapUv).rgb;
            vec3 c=mix(sqrt(before),sqrt(fabric.rgb),onyxReveal);
            fabric.rgb=c*c;
          }
          diffuseColor*=fabric;
        #endif
      `);
  };
  material.customProgramCacheKey=()=>'onyx-fabric-7';
  let startTime=0;
  function finishChange(){
    prior.value?.dispose();
    prior.value=null;
    fraction.value=1;
  }
  function beginChange(at=0){
    if(closed)return;
    finishChange();
    // Keep the extra texture at most 1024² even for a print-resolution export.
    const snapshot=canvasOf(Math.min(1024,size));
    snapshot.getContext('2d',{alpha:false}).drawImage(base,0,0,snapshot.width,snapshot.height);
    const old=new CanvasTexture(snapshot);
    old.flipY=false;old.colorSpace=SRGBColorSpace;
    prior.value=old;
    fraction.value=0;
    startTime=Math.max(15/30,at);
  }
  function reveal(seconds){
    if(!prior.value)return;
    if(seconds==null){finishChange();return}
    const t=Math.max(0,Math.min(1,(seconds-startTime)/.46));
    fraction.value=t*t*(3-2*t);
  }
  material.needsUpdate = true;
  hoodie.material = material;
  if (hood) hood.material = material;
  let closed = false, running = null, timer;
  const pending = new Set();
  const observers = {};
  async function flush() {
    while (pending.size && !closed) {
      const sides = Array.from(pending);
      pending.clear();
      await renderSides(base,inputs,sides);
      if (!closed && !pending.size) {
        texture.needsUpdate = true;
        onChange();
      }
    }
  }
  function refresh() {
    clearTimeout(timer);
    if (!running) running = flush().finally(()=>{ running = null; });
    return running;
  }
  function watch(side) {
    observers[side]?.disconnect();
    if (observe && inputs[side]?.nodeType === 1) {
      observers[side] = new MutationObserver(()=>{
        pending.add(side);
        clearTimeout(timer);
        timer = setTimeout(()=>refresh().catch(onError),delay);
      });
      observers[side].observe(inputs[side], {attributes:true,childList:true,characterData:true,subtree:true});
    }
  }
  watch('front'); watch('back');
  onChange();
  return {
    hoodie, texture, canvas:base, beginChange, reveal, finishChange,
    async update(changes = inputs) {
      if (closed) throw new Error('ONYX binding disposed');
      for (const side of ['front','back']) {
        if (changes[side] === undefined) continue;
        inputs[side] = changes[side];
        pending.add(side);
        watch(side);
      }
      await refresh();
    },
    setVisible(value) {
      hoodie.visible=!!value;
      if (hood) hood.visible=!!value && hood.morphTargetInfluences.some(x=>x>0);
      if (arms) {
        arms.visible=!value;
        arms.morphTargetInfluences[0]=Number(!!value);
      }
      onChange();
    },
    dispose() {
      closed = true; clearTimeout(timer);
      finishChange();
      Object.values(observers).forEach(o=>o.disconnect());
      hoodie.material = source;
      if(hood) hood.material=original;
      texture.dispose();
      material.dispose();
      onChange();
    }
  };
}
