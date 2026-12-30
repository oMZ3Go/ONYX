import type { AnimationItem } from "lottie-web";
import source from "./onyx-loader.json";

export const frames = { start: 0, hold: 180, exit: 240, end: 330 } as const;
export type Palette = { navy: string; petrol: string; steel: string; blue: string; logo: string };
export const palettes: Record<"dark" | "light" | "main", Palette> = {
  main: { navy: "#1A3651", petrol: "#3C647B", steel: "#648CA7", blue: "#8AA9BA", logo: "#A8D2E6" },
  dark: { navy: "#1A3651", petrol: "#3C647B", steel: "#648CA7", blue: "#8AA9BA", logo: "#8AA9BA" },
  light: { navy: "#1A3651", petrol: "#3C647B", steel: "#648CA7", blue: "#8AA9BA", logo: "#1A3651" },
};
const roles: Record<string, keyof Palette> = {
  "26,54,81": "navy",
  "60,100,123": "petrol",
  "100,140,167": "steel",
  "138,169,186": "blue",
};
function rgb(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error("Expected #RRGGBB");
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}
export function animationData(palette: Palette) {
  type Layer = {
    ind: number;
    ty: number;
    parent?: number;
    ks: { a?: { a: number; k: number[] }; p?: { a: number; k: number[] } };
    w?: number;
    h?: number;
    ip: number;
    op: number;
    st: number;
  };
  const data = structuredClone(source) as unknown as {
    layers: Layer[];
    assets: { layers?: Layer[]; p?: string }[];
  };
  // Lottie clears its shared matte buffers through the current composition clip.
  // Fractional clip edges leave horizontal alpha seams. Translate children and
  // anchors equally so the clip expands on all four sides without moving paint.
  const pad = 3072;
  for (const comp of [data, ...data.assets]) {
    if (!comp.layers) continue;
    const parent = Math.max(...comp.layers.map((layer) => layer.ind)) + 1;
    for (const layer of comp.layers) {
      if (layer.ty === 0) {
        const [x = 0, y = 0] = layer.ks.a?.k ?? [];
        layer.ks.a = { a: 0, k: [x + pad, y + pad] };
        layer.w = layer.w! + 2 * pad;
        layer.h = layer.h! + 2 * pad;
      }
      if (comp !== data && layer.parent === undefined) layer.parent = parent;
    }
    if (comp !== data)
      comp.layers.push({
        ind: parent,
        ty: 3,
        ks: { p: { a: 0, k: [pad, pad] } },
        ip: 0,
        op: 331,
        st: 0,
      });
  }
  function walk(node: unknown, asset = "") {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((v) => walk(v, asset));
      return;
    }
    const n = node as {
      id?: string;
      ty?: string;
      c?: { a: number; k: number[] };
      layers?: {
        tt?: number;
        td?: number;
        tp?: number;
        ind: number;
        refId?: string;
        w: number;
        h: number;
      }[];
    };
    // This export has sparse indices. The adjacent alpha matte is not ind - 1.
    n.layers?.forEach((layer, i, layers) => {
      const prior = layers[i - 1];
      if (layer.tt && prior?.td) layer.tp = prior.ind;
    });
    const id = typeof n.id === "string" ? n.id : asset;
    if (n.ty === "fl" && n.c?.a === 0 && Array.isArray(n.c.k)) {
      const role =
        roles[
          n.c.k
            .slice(0, 3)
            .map((v: number) => Math.round(v * 255))
            .join(",")
        ];
      if (role)
        n.c.k = [
          ...rgb(id === "97" && role === "blue" ? palette.logo : palette[role]),
          ...n.c.k.slice(3),
        ];
    }
    Object.values(n).forEach((v) => walk(v, id));
  }
  walk(data);
  return data;
}

export async function makePlayer(
  host: HTMLDivElement,
  mode: keyof typeof palettes,
  signal: AbortSignal,
) {
  const { default: lottie } = await import("lottie-web/build/player/lottie_light_canvas.min.js");
  signal.throwIfAborted();
  const lite =
    navigator.hardwareConcurrency <= 4 ||
    (navigator as Navigator & { deviceMemory?: number }).deviceMemory! <= 4 ||
    localStorage.getItem("onyx-studio-performance-v1") === "low";
  const data = animationData(palettes[mode]);
  await Promise.all(
    data.assets
      .filter((a) => a.p)
      .map((a) => {
        const img = new Image();
        img.src = a.p!;
        return img.decode();
      }),
  );
  signal.throwIfAborted();
  const surface = document.createElement("div");
  host.replaceChildren(surface);
  let width = 0;
  let last = -1;
  function fit() {
    const css = host.getBoundingClientRect().width;
    const pixels = Math.min(lite ? 1440 : 1920, Math.ceil((css * devicePixelRatio) / 16) * 16);
    if (!pixels) return;
    width = pixels;
    surface.style.width = width + "px";
    surface.style.height = (width * 9) / 16 + "px";
    surface.style.transformOrigin = "0 0";
    surface.style.transform = "scale(" + css / width + ")";
  }
  fit();
  const item: AnimationItem = lottie.loadAnimation({
    container: surface,
    renderer: "canvas",
    loop: false,
    autoplay: false,
    animationData: data,
    rendererSettings: {
      dpr: 1,
      preserveAspectRatio: "xMidYMid meet",
    },
  });
  let failed = false;
  item.setSubframe(false);
  item.addEventListener("error", () => {
    failed = true;
  });
  const resize = new ResizeObserver(() => {
    const before = width;
    fit();
    if (width !== before && item.isLoaded) {
      item.resize();
      item.goToAndStop(Math.max(0, last), true);
    }
  });
  resize.observe(host);
  signal.addEventListener(
    "abort",
    () => {
      resize.disconnect();
      item.destroy();
      surface.remove();
    },
    { once: true },
  );
  if (!item.isLoaded)
    await new Promise<void>((resolve, reject) => {
      item.addEventListener("DOMLoaded", () => resolve());
      item.addEventListener("data_failed", () => reject(Error("Animation data")));
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  item.goToAndStop(0, true);
  // Absolute seek keeps the supplied hold and exit indices independent of
  // playSegments' relative cursor. Do not redraw a static hold.
  return (frame: number) => {
    const next = Math.floor(frame);
    if (next !== last) item.goToAndStop((last = next), true);
    if (failed) throw Error("Animation rendering");
  };
}
