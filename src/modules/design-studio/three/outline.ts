import {
  Matrix4,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
  type Camera,
} from "three";

// The depth-tested garment supplies its silhouette. Work in pixels after
// deformation and printing so no UV boundaries, stitches or ink can leak in.
export function silhouette(device: WebGLRenderer, scene: Scene, cam: Camera) {
  const size = new Vector2(),
    step = new Vector2(),
    color = new Vector3();
  const target = new WebGLRenderTarget(1, 1);
  const pass = new Scene(),
    ortho = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: {
        image: { value: target.texture },
        offset: { value: step },
        stroke: { value: color },
      },
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
      varying vec2 v;
      uniform sampler2D image;
      uniform vec2 offset;
      uniform vec3 stroke;
      // Graphite is tagged below the cloth range, with no extra mask texture.
      float cloth(vec2 uv){return smoothstep(.36,.82,texture2D(image,uv).a);}
      void main(){
        vec4 p=texture2D(image,v);
        // The guide belongs outside the fabric. An inward stroke would
        // erase thin prints near a cuff or a foreshortened shoulder.
        if(p.a>=.995){gl_FragColor=p;return;}
        vec2 u=vec2(offset.x,0.),w=vec2(0.,offset.y);
        float a=cloth(v+u), b=cloth(v-u), c=cloth(v+w), d=cloth(v-w);
        float inside=smoothstep(.36,.82,p.a);
        float edge=(1.-inside)*max(max(a,b),max(c,d));
        if(p.a>0.&&p.a<.3)p.a=min(1.,p.a*4.);
        gl_FragColor=mix(p,vec4(stroke,1.),smoothstep(.04,.99,edge)*.92);
      }`,
    }),
  );
  pass.add(quad);
  const clip = new Matrix4(),
    world = new Matrix4();
  // Keep the full render target, MSAA and screen coordinates. The final
  // five-tap outline filter only needs fragments near the projected cloth.
  function composite(radius: number) {
    let l = 1,
      r = -1,
      b = 1,
      t = -1;
    clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    for (const mesh of scene.children) {
      if (!mesh.visible || !(mesh instanceof Mesh)) continue;
      const m = world.multiplyMatrices(clip, mesh.matrixWorld).elements;
      const a = mesh.geometry.attributes.position.array as Float32Array;
      for (let i = 0; i < a.length; i += 3) {
        const x = a[i]!,
          y = a[i + 1]!,
          z = a[i + 2]!;
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        if (w <= 0) {
          device.render(pass, ortho);
          return;
        }
        const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
        const v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
        l = Math.min(l, u);
        r = Math.max(r, u);
        b = Math.min(b, v);
        t = Math.max(t, v);
      }
    }
    const pixel = device.getPixelRatio(),
      margin = (radius + 3) / pixel;
    const w = size.x / (2 * pixel),
      h = size.y / (2 * pixel);
    const x = Math.max(0, Math.floor(w * (1 + l) - margin)),
      y = Math.max(0, Math.floor(h * (1 + b) - margin));
    const dx = Math.min(2 * w, Math.ceil(w * (1 + r) + margin)) - x,
      dy = Math.min(2 * h, Math.ceil(h * (1 + t) + margin)) - y;
    if (dx * dy > 3.5 * w * h) {
      device.render(pass, ortho);
      return;
    }
    device.clear();
    if (dx <= 0 || dy <= 0) return;
    device.autoClear = false;
    device.setScissor(x, y, dx, dy);
    device.setScissorTest(true);
    try {
      device.render(pass, ortho);
    } finally {
      device.setScissorTest(false);
      device.autoClear = true;
    }
  }
  return {
    draw(hex: number, width: number, aa: boolean) {
      device.getDrawingBufferSize(size);
      const samples = aa ? 2 : 0;
      if (target.samples !== samples) {
        target.dispose();
        target.samples = samples;
      }
      target.setSize(size.x, size.y);
      color.set((hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
      const radius = width * device.getPixelRatio();
      step.set(radius / size.x, radius / size.y);
      device.setRenderTarget(target);
      device.render(scene, cam);
      device.setRenderTarget(null);
      composite(radius);
    },
    dispose() {
      target.dispose();
      quad.geometry.dispose();
      quad.material.dispose();
    },
  };
}
