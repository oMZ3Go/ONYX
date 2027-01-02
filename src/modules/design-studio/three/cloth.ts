import { DoubleSide, ShaderMaterial, Vector4, Vector3 } from "three";
import { clothSide, isDetached, region, type Chart } from "./mapping";

// Matte diffuse fabric in display space. The print and dye receive the
// identical lighting exactly once. The repeating knit has no access to ink UV.
export function cloth(name: string) {
  const cut = region(name as Chart);
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: {
      propOpacity: { value: 1 },
      prop: { value: name === "hanger" },
      dye: { value: new Vector3() },
      ink: { value: null },
      printed: { value: false },
      hood: { value: 1 },
      body: { value: name === "front" || name === "back" },
      detached: { value: isDetached(name) },
      printable: { value: !!clothSide(name) },
      box: { value: new Vector4(cut.x, cut.y, cut.width, cut.height) },
    },
    vertexShader: `
 attribute vec2 detail;
 attribute vec2 seam;
 varying vec2 chart;
 varying vec2 sewing;
 varying vec2 finish;
 varying vec3 local;
 varying vec3 N;
 varying vec3 eye;
 void main(){
  sewing=seam;chart=uv;finish=detail;local=position;
  N=normalMatrix*normal;
  vec4 p=modelViewMatrix*vec4(position,1.);
  eye=-p.xyz;
  gl_Position=projectionMatrix*p;
 }`,
    fragmentShader: `
 varying vec2 chart;
 varying vec2 sewing;
 varying vec2 finish;
 varying vec3 local;
 varying vec3 N;
 varying vec3 eye;
 uniform sampler2D ink;
 uniform bool printed,body,detached,printable;
 uniform vec4 box;
 uniform vec3 dye;
 uniform bool prop;
 uniform float propOpacity;
 uniform float hood;
 float noiseAt(vec3 p){
   vec3 q=fract(p*.1031);q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
 }
 void main(){
  vec3 n=normalize(N)*(gl_FrontFacing?1.:-1.);
  vec3 v=normalize(eye);
  float grazing=pow(1.-clamp(dot(n,v),0.,1.),3.);
  vec2 tex=(chart-box.xy)/box.zw;
  bool exterior=printable&&gl_FrontFacing;
  vec4 color=printed&&exterior?texture2D(ink,tex,-.32):vec4(0.);
  vec3 base=prop?vec3(.32,.36,.4):mix(dye,color.rgb,color.a);
  // Projected pattern footprint, in chart units per framebuffer pixel.
  float span=max(length(dFdx(chart)),length(dFdy(chart)));
  float density=1./max(span,.01);
  float detail=smoothstep(.26,1.37,density);
  float grain=0.,rib=0.;
  if(exterior&&detail>.002){
    vec2 weave=vec2(chart.x*.85+chart.y*.17,chart.y*.94);
    grain=detail*(noiseAt(vec3(floor(weave),.1))-.5);
    float thread=(abs(chart.x-887.)>650.?chart.y:chart.x)*1.35;
    rib=sin(thread)*finish.y*(1.-smoothstep(1.2,3.8,fwidth(thread)));
    if(density>1.2){
       float loop=sin(weave.y*3.1+sin(thread))*cos(thread*1.7);
       grain+=.4*loop*smoothstep(1.2,3.,density);
    }
  }
  // Diffuse softboxes in camera space. Fabric and printed ink share the key.
  float key=dot(n,normalize(vec3(.75,.72,.69)));
  float fill=dot(n,normalize(vec3(-.84,.13,.52)));
  float rim=max(0.,dot(n,normalize(vec3(-.67,.85,-.54))));
  float shade=.50+.55*max(0.,key+.10)+.17*max(0.,fill+.06)+.043*n.y;
  float ao=finish.x;
  if(printable&&!gl_FrontFacing){
    float depth=min(408.-local.y,local.y+490.);
    ao*=mix(.78,.45,smoothstep(40.,255.,depth));
  }
  if(body&&gl_FrontFacing){
    float h=440.-local.y;
    float dx=abs(local.x);
    float d=h-(local.z<0.?303.-.0068*dx*dx:181.-.0024*dx*dx);
    ao*=1.-hood*.32*(1.-smoothstep(-12.,39.,d))*(1.-smoothstep(90.,148.,dx));
    float inner=1.-smoothstep(222.,298.,dx);
    ao*=1.-.2*inner*smoothstep(176.,225.,dx)*(1.-smoothstep(18.,106.,abs(local.z)))*(1.-smoothstep(378.,580.,h));
  }
  // Cross-light reveals the nap on dark cotton without lifting the diffuse black point.
  float dark=1.-smoothstep(.06,.25,max(max(base.r,base.g),base.b));
  float sheen=max(0.,dot(n,normalize(vec3(-.81,.64,.13))));
  float fuzz=.065*grazing+.11*rim*rim+.008*max(0.,key);
  fuzz+=dark*(.081*sheen*sheen+.064*max(0.,key-.68)+.019*finish.y);
  fuzz+=prop?.09*sheen:0.;
  vec3 light=base*(shade+.075*grain+.05*rib)+vec3(fuzz+.013*grain+.008*dark*rib);
  // A pressed channel, raised welt and fine intermittent topstitch.
  // Filter in screen space. The pattern stays attached when cloth moves.
  float footprint=max(.25,fwidth(sewing.x));
  float threadWidth=fwidth(sewing.y);
  if(exterior && sewing.x<12.){
    float d=sewing.x;
    float softness=min(3.,.52*footprint);
    float groove=1.-smoothstep(.2,1.9+softness,d);
    float welt=1.-smoothstep(.0,2.1+softness,abs(d-3.1));
    float yarn=1.-smoothstep(.0,.7+softness,abs(d-5.3));
    float stitch=mix(.58,smoothstep(-.82,.1,cos(1.46*sewing.y)),1.-smoothstep(1.,2.8,threadWidth));
    float visibility=(1.-smoothstep(2.,6.,footprint))*(1.-.91*color.a);
    light*=1.+visibility*(-.22*groove+.047*welt-.063*yarn);
    light+=visibility*(.011+.029*dark)*(welt*.74+yarn*stitch*(1.3-softness*.32));
  }
  // A soft shoulder keeps highlights below display white without clipping yarn.
  vec3 radiance=light*ao;
  // Light from above falls off under the arm and around the turned seams.
  float cotton=smoothstep(.89,.96,min(min(base.r,base.g),base.b));
  radiance*=1.-cotton*(.045*smoothstep(.035,.48,abs(n.x))+.055*max(0.,-n.y));
  // A bright fold should retain its modelling across the shoulders.
  radiance-=smoothstep(.86,.97,base)*(.055*(1.-abs(dot(n,v)))+.044*smoothstep(.75,.98,key));
  // Reflectance from opaque print is independent of the cloth dye.
  float paper=smoothstep(.77,.99,min(min(color.r,color.g),color.b))*color.a;
  radiance+=paper*.09*ao;
  vec3 bright=max(vec3(0.),radiance-.934);
  vec3 result=min(radiance,vec3(.934))+.066*(1.-exp(-bright/.066));
  gl_FragColor=vec4(result,prop?propOpacity:detached?hood:1.);
 }`,
  });
}
export const colors = {
  black: [0.051, 0.051, 0.052],
  blue: [0.149, 0.333, 0.518],
  white: [0.96, 0.956, 0.946],
};
