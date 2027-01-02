import {
  CanvasTexture,
  Mesh,
  PerspectiveCamera,
  Matrix4,
  Scene,
  WebGLRenderer,
  type BufferGeometry,
  type ShaderMaterial,
} from "three";
import { silhouette } from "./outline";
import { framing } from "./framing";
import { drape } from "./deform";
import { surfaceInput } from "./surface-input";
import type { CameraMemory, Pose } from "./view-menu";
import { geometry } from "./geometry";
import { cloth, colors } from "./cloth";
import { charts, isDetached, pickInk, region, renderChart, type Chart } from "./mapping";
import { ProjectPaint } from "../projects/project-paint";
import { captureProject } from "../projects/project-types";
import { activeResources } from "../projects/active-resources";
import type { EditorController } from "../editor/controller";
import type { Side } from "../types";
import { isHood } from "../editor/hood-view";
import { vectorRegistration } from "../editor/garment-parts";

export type CameraAction = Side | "fit" | "pan" | "in" | "out";
export type Viewer = Awaited<ReturnType<typeof mount>>;
export async function mount(
  canvas: HTMLCanvasElement,
  controller: EditorController,
  initial: Side,
  quality: string,
  select: ((side: Side, id: string | null, additive?: boolean) => void) | undefined,
  failure: () => void,
  signal: AbortSignal,
  memory: CameraMemory,
  interaction: () => {
    hand?: boolean;
    onCanvasTap?: () => void;
    guides: { outline: boolean; smart: boolean; rotation: boolean };
    pause: () => void;
  },
) {
  const { parts, keys } = await geometry(signal);
  const clothPose = drape(parts, keys, memory);
  const fitRadius = framing(parts, keys);
  signal.throwIfAborted();
  const page = canvas.closest<HTMLElement>(".ds-page");
  const limited =
    navigator.hardwareConcurrency <= 4 ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
  let low = quality === "low" || limited;
  const scene = new Scene(),
    cam = new PerspectiveCamera(28, 1, 20, 6000);
  const context = canvas.getContext("webgl2", {
    antialias: !low,
    alpha: true,
    powerPreference: "low-power",
  });
  if (!context) throw Error("WebGL2 unavailable");
  const device = new WebGLRenderer({
    context,
    canvas,
    antialias: !low,
    alpha: true,
    powerPreference: "low-power",
  });
  const outline = silhouette(device, scene, cam);
  const meshes = new Map<string, Mesh<BufferGeometry, ShaderMaterial>>();
  const textures = new Map<string, CanvasTexture>();
  const cache = new Map<string, string>();
  for (const [name, g] of parts) {
    const mesh = new Mesh(g, cloth(name));
    mesh.name = name;
    meshes.set(name, mesh);
    scene.add(mesh);
  }
  let width = 1,
    height = 1,
    frame = 0,
    zoom = memory.zoom ?? 1,
    pitch = memory.pitch ?? 0.045,
    yaw = memory.yaw ?? (initial === "front" ? 0 : Math.PI);
  let destination = yaw,
    goalPitch = pitch,
    panX = memory.panX ?? 0,
    panY = memory.panY ?? 0;
  let fieldWidth = 1,
    fieldHeight = 1,
    offsetX = 0,
    offsetY = 0,
    usableWidth = 1,
    usableHeight = 1;
  const resolution = () => (zoom > 2.65 ? 2 : zoom > 1.3 ? 1.5 : 1);
  let textureLevel = resolution(),
    settle = 0;
  const review = !!canvas.closest(".ds-review-window");
  const stage = canvas.closest(".ds-canvas")?.querySelector<HTMLElement>(".ds-stage");
  const bottom = canvas.closest(".ds-canvas")?.querySelector<HTMLElement>(".ds-canvas-bottom");
  // Project the posed cloth into the clear frame only during navigation.
  // Choose the closest admissible translation of any cloth sample. Independent
  // x/y bounds alone also admit the empty corners beside a raised sleeve.
  const projected = new Matrix4(),
    local = new Matrix4();
  function constrain() {
    if (!cam.view || review) return;
    const inset = Math.min(43, fieldWidth * 0.16, fieldHeight * 0.16);
    const dx = fieldWidth / 2 - inset,
      dy = fieldHeight / 2 - inset;
    if (Math.abs(panX) <= dx && Math.abs(panY) <= dy) return;
    const scale = (zoom * 1.58 * usableHeight) / (height * cam.zoom);
    projected.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    let distance = Infinity,
      cx = 0,
      cy = 0;
    for (const mesh of meshes.values()) {
      if (!mesh.visible || mesh.name === "hanger") continue;
      const m = local.multiplyMatrices(projected, mesh.matrixWorld).elements;
      const a = mesh.geometry.attributes.position!.array;
      for (let i = 0; i < a.length; i += 9) {
        const x = a[i]!,
          y = a[i + 1]!,
          z = a[i + 2]!;
        const w = m[3] * x + m[7] * y + m[11] * z + m[15];
        const u =
          panX +
          scale * (((m[0] * x + m[4] * y + m[8] * z + m[12]) * width) / (2 * w) + cam.view.offsetX);
        const v =
          panY +
          scale *
            (cam.view.offsetY - ((m[1] * x + m[5] * y + m[9] * z + m[13]) * height) / (2 * w));
        const ex = u - Math.max(-dx, Math.min(dx, u)),
          ey = v - Math.max(-dy, Math.min(dy, v));
        const d = ex * ex + ey * ey;
        if (!d) return;
        if (d < distance) {
          distance = d;
          cx = ex;
          cy = ey;
        }
      }
    }
    panX -= cx;
    panY -= cy;
  }
  function sharpen() {
    window.clearTimeout(settle);
    settle = window.setTimeout(() => {
      if (signal.aborted) return;
      memory.updated?.(Math.round(zoom * 100));
      const next = resolution();
      if (textureLevel !== next) {
        textureLevel = next;
        void update().catch(failure);
      }
    }, 130);
  }
  let target = controller.getSnapshot().hoodView === "hidden" ? 0 : 1,
    hood = target;
  let still = false,
    activePose: Pose = "relaxed",
    playingClip = false;
  let previous = 0,
    wasFrozen = false;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => motion.matches || document.documentElement.dataset.motionPaused === "true";
  function invalidate() {
    if (!frame && !signal.aborted && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function draw(now: number) {
    frame = 0;
    if (document.hidden) return;
    flushPinch();
    const dt = previous ? Math.min(125, now - previous) : 16;
    previous = now;
    const frozen = !!input?.frozen || !!(pickJob && !pickJob.signal.aborted);
    const instant = reduced() || frozen;
    pitch =
      instant || Math.abs(goalPitch - pitch) < 0.0008
        ? goalPitch
        : pitch + (goalPitch - pitch) * (1 - Math.exp(-dt / 38));
    yaw =
      instant || Math.abs(yaw - destination) < 0.003
        ? destination
        : yaw + (destination - yaw) * (1 - Math.exp(-dt / 38));
    hood = reduced()
      ? target
      : hood + Math.sign(target - hood) * Math.min(Math.abs(target - hood), dt / 230);
    const eased = hood * hood * (3 - 2 * hood);
    const moving = clothPose.apply(wasFrozen ? 0 : dt, frozen || still, reduced());
    wasFrozen = frozen;
    const { weights, rack } = clothPose;
    const support = meshes.get("hanger")!;
    support.visible = rack > 0.01;
    support.material.transparent = rack < 1;
    const outlined = interaction().guides.outline;
    support.material.uniforms.propOpacity!.value = rack * (outlined ? 0.25 : 1);
    for (const [name, m] of meshes) {
      m.material.uniforms.hood!.value = eased;
      if (isDetached(name)) {
        m.visible = hood > 0;
        m.scale.y = 0.035 + 0.965 * eased;
        m.position.y = 290 * (1 - m.scale.y);
        m.scale.z = 0.75 + 0.25 * eased;
        m.material.transparent = hood !== 1;
        m.material.depthWrite = hood === 1;
      }
    }
    const radius =
      (fitRadius(pitch, fieldWidth / fieldHeight, weights) * 1.58 * usableHeight) / fieldHeight;
    cam.zoom = (zoom * 1.58 * usableHeight) / height;
    cam.setViewOffset(width, height, -offsetX - panX, -offsetY - panY, width, height);
    const far = Math.max(6000, Math.ceil(radius) + 1400);
    if (cam.far !== far) {
      cam.far = far;
      cam.updateProjectionMatrix();
    }
    const center = -52 + 49 * rack;
    cam.position.set(
      Math.sin(yaw) * Math.cos(pitch) * radius,
      Math.sin(pitch) * radius + center,
      Math.cos(yaw) * Math.cos(pitch) * radius,
    );
    cam.lookAt(0, center, 0);
    cam.updateMatrixWorld();
    scene.updateMatrixWorld();
    input?.preview();
    if (outlined) {
      const light = page?.dataset.theme === "light";
      const white = controller.getSnapshot().project.garment.color === "white";
      outline.draw(
        review ? (white ? 0x123349 : 0xdaf2ff) : light ? 0x183c49 : 0x93cbd6,
        light ? 2.6 : 1.35,
        !low,
      );
    } else device.render(scene, cam);
    if (moving || pitch !== goalPitch || yaw !== destination || hood !== target) invalidate();
  }
  // Paint across the entire studio. Only the optical centre and fit frame
  // depend on the docks. Review keeps its own bounded product window.
  const host = canvas.parentElement!;
  const workspace = host.closest<HTMLElement>(".ds-canvas");
  const layout = workspace?.closest<HTMLElement>(".ds-layout");
  function resize() {
    let centerX = 0,
      centerY = 0;
    if (workspace && layout && page) {
      const outer = layout.getBoundingClientRect(),
        inner = workspace.getBoundingClientRect();
      const panels = Array.from(layout.querySelectorAll<HTMLElement>(".ds-panel-host"))
        .filter((el) => el.offsetWidth)
        .map((el) => el.getBoundingClientRect());
      const left = Math.max(
        outer.left,
        ...panels.filter((b) => b.right <= inner.left + 0.5).map((b) => b.right),
      );
      const right = Math.min(
        outer.right,
        ...panels.filter((b) => b.left >= inner.right - 0.5).map((b) => b.left),
      );
      const full = page.getBoundingClientRect();
      host.style.inset = [
        full.top - inner.top,
        inner.right - full.right,
        inner.bottom - full.bottom,
        full.left - inner.left,
      ]
        .map((n) => n + "px")
        .join(" ");
      usableWidth = Math.max(1, right - left);
      usableHeight = Math.max(1, outer.height);
      centerX = (left + right - full.left - full.right) / 2;
      centerY = (outer.top + outer.bottom - full.top - full.bottom) / 2;
    }
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    if (review) {
      usableWidth = width;
      usableHeight = height;
    }
    const clearance = review ? 56 : Math.min(usableHeight * 0.32, bottom?.offsetHeight ?? 50);
    const inset = review
      ? Math.min(usableWidth * 0.24, 64)
      : Math.min(60, (usableWidth - (stage?.clientWidth ?? usableWidth)) / 2);
    fieldWidth = Math.max(1, usableWidth - 2 * Math.max(0, inset));
    fieldHeight = Math.max(1, usableHeight - clearance - 8);
    offsetX = centerX;
    offsetY = review ? 20 : centerY - clearance / 2 + 4;
    host.style.setProperty("--model-x", offsetX + "px");
    host.style.setProperty("--model-y", offsetY + "px");
    cam.aspect = width / height;
    cam.updateProjectionMatrix();
    const max = low ? 1.3 : quality === "high" ? 2 : 1.55;
    const dpr = Math.min(
      Math.max(1, devicePixelRatio),
      max,
      Math.sqrt((low ? 1200000 : 2600000) / (width * height)),
    );
    device.setPixelRatio(dpr);
    device.setSize(width, height, false);
    invalidate();
  }
  const observer = new ResizeObserver(resize);
  const preferences = new MutationObserver(() => {
    quality = page?.dataset.performance ?? quality;
    low = quality === "low" || limited;
    resize();
    void update().catch(failure);
  });
  if (page)
    preferences.observe(page, {
      attributes: true,
      attributeFilter: ["data-performance", "data-theme", "data-layout", "data-focus", "dir"],
    });
  observer.observe(canvas);
  if (workspace) observer.observe(workspace);
  if (layout) {
    observer.observe(layout);
    for (const el of layout.querySelectorAll(".ds-panel-host")) observer.observe(el);
    preferences.observe(layout, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-side", "data-edge", "data-preset", "data-rail"],
    });
  }
  if (stage) observer.observe(stage);
  if (bottom) observer.observe(bottom);
  resize();
  let painter: ProjectPaint | undefined, pickJob: AbortController | undefined;
  let generation = 0,
    painting = false;
  const disposeTexture = (map?: CanvasTexture) => {
    if (!map) return;
    map.dispose();
    map.image.width = map.image.height = 0;
  };
  const teardown = () => {
    Object.assign(memory, { zoom, pitch, yaw, panX, panY });
    delete memory.action;
    clearTimeout(settle);
    painter?.dispose();
    pickJob?.abort();
    preferences.disconnect();
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const mesh of meshes.values()) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    textures.forEach(disposeTexture);
    textures.clear();
    scene.clear();
    outline.dispose();
    device.dispose();
    if (!context?.isContextLost()) device.forceContextLoss();
  };
  signal.addEventListener("abort", teardown, { once: true });
  // Keep the decoded originals alive for this viewer only. Collapse input
  // received during a decode into the latest frame without ever publishing
  // obsolete paint over Undo, a canceled drag or a new document.
  async function update() {
    generation++;
    pickJob?.abort();
    invalidate();
    if (painting) return;
    painting = true;
    try {
      while (!signal.aborted) {
        const epoch = generation;
        try {
          await paintFrame(epoch);
        } catch (e) {
          if (epoch === generation && !signal.aborted) throw e;
        }
        if (epoch === generation) break;
      }
    } finally {
      painting = false;
    }
  }
  async function paintFrame(epoch: number) {
    const state = controller.getSnapshot();
    const { hoodView, activeSide: side, transient, transientText } = state;
    let project = state.project;
    if (Object.keys(transient).length) {
      const doc = project.sides[side],
        objectsById = { ...doc.objectsById };
      for (const [id, transform] of Object.entries(transient)) {
        const object = transientText[id] ?? objectsById[id];
        if (object) objectsById[id] = { ...object, transform };
      }
      project = { ...project, sides: { ...project.sides, [side]: { ...doc, objectsById } } };
    }
    target = hoodView === "hidden" ? 0 : 1;
    meshes.forEach((m) =>
      m.material.uniforms.dye!.value.fromArray(colors[project.garment.color ?? "black"]),
    );
    invalidate();
    const content = captureProject(controller, activeResources(), project);
    if (painter) painter.update(content);
    else painter = new ProjectPaint(content, signal);
    const paint = painter;
    const scale = Math.min(
      device.capabilities.maxTextureSize / 1774,
      low
        ? Math.min(textureLevel, 1.5)
        : quality === "high"
          ? Math.min(2.25, 1.5 * textureLevel)
          : Math.min(2, 1.25 * textureLevel),
    );
    const wrapped = Object.values(project.sides).some((s) =>
      s.layerOrder.some((id) => s.objectsById[id]?.seamWrap),
    );
    for (const chart of Object.keys(charts) as Chart[]) {
      const side = charts[chart],
        doc = project.sides[side];
      const relevant = doc.layerOrder
        .map((id) => doc.objectsById[id]!)
        .filter((o) => {
          if (!o.visible) return false;
          if (project.garment.registration !== vectorRegistration || !o.garmentPart) return true;
          return isHood(o.garmentPart) === (chart === "hood" || chart === "rim");
        });
      const material = meshes.get(chart)!.material;
      if (!relevant.length && !wrapped) {
        material.uniforms.printed!.value = false;
        material.uniforms.ink!.value = null;
        disposeTexture(textures.get(chart));
        textures.delete(chart);
        cache.delete(chart);
        continue;
      }
      const key = JSON.stringify([
        scale,
        project.id,
        project.garment.registration,
        relevant,
        project.assets,
        project.fonts,
        wrapped ? [project.revision, transient, transientText] : 0,
      ]);
      if (cache.get(chart) === key) continue;
      const area = region(chart),
        plane = document.createElement("canvas");
      plane.width = Math.round(area.width * scale);
      plane.height = Math.round(area.height * scale);
      const ctx = plane.getContext("2d")!;
      ctx.scale(plane.width / area.width, plane.height / area.height);
      ctx.translate(-area.x, -area.y);
      await renderChart(ctx, paint, content, chart);
      if (epoch !== generation || signal.aborted) {
        plane.width = plane.height = 0;
        return;
      }
      let map = textures.get(chart);
      if (!map || map.image.width !== plane.width || map.image.height !== plane.height) {
        disposeTexture(map);
        map = new CanvasTexture(plane);
        textures.set(chart, map);
      } else {
        map.image.width = map.image.height = 0;
        map.image = plane;
        map.needsUpdate = true;
      }
      map.flipY = false;
      map.anisotropy = Math.min(low ? 2 : 8, device.capabilities.getMaxAnisotropy());
      material.uniforms.ink!.value = map;
      material.uniforms.printed!.value = true;
      cache.set(chart, key);
      invalidate();
    }
    invalidate();
  }
  async function pick(samples: { chart: Chart; x: number; y: number }[], additive: boolean) {
    if (!select || hood !== target) return;
    pickJob?.abort();
    const job = (pickJob = new AbortController());
    const side = controller.getSnapshot().activeSide,
      epoch = controller.actionEpoch;
    const hit = samples[0];
    const item = hit
      ? await pickInk(
          captureProject(controller, activeResources()),
          hit.chart,
          hit.x,
          hit.y,
          job.signal,
          samples,
        ).catch(() => null)
      : null;
    if (!job.signal.aborted && !signal.aborted && epoch === controller.actionEpoch) {
      select(item?.side ?? side, item?.id ?? null, additive);
      interaction().onCanvasTap?.();
    }
    if (job === pickJob) {
      pickJob = undefined;
      invalidate();
    }
  }
  const input = select
    ? surfaceInput(canvas, controller, meshes, cam, pick, invalidate, signal, interaction)
    : undefined;
  function magnify(factor: number, x = 0, y = 0) {
    const previous = zoom;
    zoom = Math.min(6, Math.max(0.6, zoom * factor));
    const ratio = zoom / previous;
    panX = x - (x - panX) * ratio;
    panY = y - (y - panY) * ratio;
    constrain();
    sharpen();
    invalidate();
  }
  function action(kind: CameraAction) {
    if (input?.frozen) return;
    if (kind === "in" || kind === "out") return magnify(kind === "in" ? 1.25 : 0.8);
    if (kind === "pan") {
      pan(54, -14, performance.now());
      clothPose.cloth.release();
      publish();
      return;
    }
    if (kind === "fit") {
      zoom = 1;
      sharpen();
      memory.updated?.(100);
    }
    goalPitch = 0.045;
    panX = panY = 0;
    const angle = (kind === "fit" ? initial : kind) === "front" ? 0 : Math.PI;
    destination = angle + Math.round((yaw - angle) / (2 * Math.PI)) * Math.PI * 2;
    publish();
    invalidate();
  }
  function publish() {
    canvas.dataset.camera = JSON.stringify([panX, panY, destination, goalPitch, zoom]);
  }
  memory.action = action;
  let lastTurn = 0;
  let space = false;
  function clearSpace() {
    space = false;
    delete host.dataset.space;
  }
  function pan(dx: number, dy: number, time: number) {
    const oldX = panX,
      oldY = panY;
    panX += dx;
    panY += dy;
    constrain();
    if (!reduced() && (panX !== oldX || panY !== oldY)) {
      const scale = zoom * fieldHeight;
      still = false;
      clothPose.cloth.translate(
        (panX - oldX) / scale,
        (panY - oldY) / scale,
        yaw,
        pitch,
        time - lastTurn,
      );
    }
    lastTurn = time;
    invalidate();
  }
  // Touch move events arrive separately. Sum centroid travel for the entire
  // frame so equal, opposite finger movements only zoom the camera.
  let pinchX = 0,
    pinchY = 0,
    pinchTime = 0;
  function flushPinch() {
    if (!pinchTime) return;
    const scale = zoom * fieldHeight;
    if (!reduced() && Math.hypot(pinchX, pinchY) > 0.3) {
      still = false;
      clothPose.cloth.translate(pinchX / scale, pinchY / scale, yaw, pitch, pinchTime - lastTurn);
    }
    lastTurn = pinchTime;
    pinchX = pinchY = pinchTime = 0;
  }
  let orbit = false;
  let panning = false;
  let origin: { x: number; y: number } | null = null;
  host.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  const pointers = new Map<number, { x: number; y: number }>();
  const distance = () => {
    const [a, b] = Array.from(pointers.values());
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  function stop() {
    input?.finish();
    for (const id of pointers.keys())
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
    pinchX = pinchY = pinchTime = 0;
    clothPose.cloth.release();
    clearSpace();
    delete host.dataset.drag;
    panning = false;
  }
  host.addEventListener(
    "pointerdown",
    (e) => {
      const button = (e.target as Element).closest<HTMLElement>("[data-grip]");
      if (e.button > 2 || (!button && e.target !== canvas) || pointers.has(e.pointerId)) return;
      e.preventDefault();
      pickJob?.abort();
      canvas.dataset.pointerFocus = "true";
      if (!pointers.size) {
        lastTurn = e.timeStamp;
        origin = { x: e.clientX, y: e.clientY };
        orbit = e.button === 2 || e.pointerType === "touch";
        panning = !orbit && (space || !!interaction().hand || e.button === 1);
        host.dataset.drag = orbit ? "orbit" : "pan";
        destination = yaw;
        goalPitch = pitch;
      }
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size > 1) {
        origin = null;
        input?.finish();
      } else if (!panning && e.button === 0 && hood === target) {
        const grip = input?.down(
          e,
          button?.dataset.grip as "move" | "rotate" | "resize" | undefined,
        );
        if (grip) {
          host.dataset.drag = grip;
          interaction().pause();
        }
      }
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      if (pointers.size === 1 && input?.move(e)) {
        if (input.frozen) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        return;
      }
      const x = e.clientX,
        y = e.clientY;
      if (origin && Math.hypot(x - origin.x, y - origin.y) < (e.pointerType === "touch" ? 7 : 3))
        return;
      origin = null;
      const before = distance();
      pointers.set(e.pointerId, { x, y });
      if (before > 0) {
        const [a, b] = Array.from(pointers.values());
        const rect = canvas.getBoundingClientRect();
        const dx = (x - p.x) * 0.5,
          dy = (y - p.y) * 0.5;
        pinchX += dx;
        pinchY += dy;
        pinchTime = e.timeStamp;
        panX += dx;
        panY += dy;
        magnify(
          distance() / before,
          (a!.x + b!.x - width) / 2 - rect.left - offsetX,
          (a!.y + b!.y - height) / 2 - rect.top - offsetY,
        );
      } else if (!orbit) {
        pan(x - p.x, y - p.y, e.timeStamp);
      } else {
        const delta = ((p.x - x) * 5) / Math.min(usableWidth, usableHeight);
        const change =
          Math.max(-1.5, Math.min(1.5, goalPitch + ((y - p.y) * 3) / usableHeight)) - goalPitch;
        destination += delta;
        goalPitch += change;
        if (!reduced()) {
          still = false;
          clothPose.cloth.turn(delta, change, yaw, e.timeStamp - lastTurn);
        }
        lastTurn = e.timeStamp;
        invalidate();
      }
    },
    { signal },
  );
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"] as const)
    canvas.addEventListener(
      type,
      (e) => {
        if (!pointers.delete(e.pointerId)) return;
        if (type === "pointerup") {
          if (input?.frozen) input.move(e);
          publish();
        }
        input?.finish(type === "pointerup");
        flushPinch();
        if (!pointers.size) {
          delete host.dataset.drag;
          clothPose.cloth.release();
        }
      },
      { signal },
    );
  canvas.addEventListener(
    "blur",
    () => {
      delete canvas.dataset.pointerFocus;
    },
    { signal },
  );
  canvas.addEventListener(
    "keydown",
    () => {
      delete canvas.dataset.pointerFocus;
    },
    { signal },
  );
  window.addEventListener("blur", stop, { signal });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") stop();
      if (
        e.code !== "Space" ||
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        host.inert ||
        host.dataset.state !== "ready"
      )
        return;
      if (
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable ||
          e.target.closest(
            "button,a,input,select,textarea,[role=button],[role=menuitem],[role=textbox]",
          ))
      )
        return;
      if (document.activeElement !== canvas && !host.matches(":hover")) return;
      e.preventDefault();
      space = true;
      host.dataset.space = "true";
    },
    { signal },
  );
  window.addEventListener(
    "keyup",
    (event) => {
      if (event.code === "Space") clearSpace();
    },
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        stop();
        cancelAnimationFrame(frame);
        frame = 0;
      } else {
        previous = 0;
        invalidate();
      }
    },
    { signal },
  );
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (!input?.frozen) {
        const b = canvas.getBoundingClientRect();
        magnify(
          Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.028 : 0.0016)),
          e.clientX - b.left - width / 2 - offsetX,
          e.clientY - b.top - height / 2 - offsetY,
        );
      }
    },
    { passive: false, signal },
  );
  canvas.addEventListener(
    "keydown",
    (e) => {
      if (input?.frozen) return;
      switch (e.key) {
        case "ArrowLeft":
          destination -= Math.PI / 8;
          publish();
          break;
        case "ArrowRight":
          destination += Math.PI / 8;
          publish();
          break;
        case "ArrowUp":
          goalPitch = Math.min(1.5, goalPitch + 0.12);
          break;
        case "ArrowDown":
          goalPitch = Math.max(-1.5, goalPitch - 0.12);
          break;
        case "Home":
        case "0":
          action("fit");
          break;
        case "+":
        case "=":
          action("in");
          break;
        case "-":
          action("out");
          break;
        default:
          return;
      }
      e.stopPropagation();
      e.preventDefault();
      invalidate();
    },
    { signal },
  );
  let last = controller.getSnapshot();
  const unsubscribe = controller.subscribe(() => {
    const current = controller.getSnapshot();
    if (input?.stale) stop();
    const paint =
      current.project !== last.project ||
      current.transient !== last.transient ||
      current.transientText !== last.transientText ||
      current.hoodView !== last.hoodView;
    if (last.selection !== current.selection || last.activeSide !== current.activeSide)
      invalidate();
    last = current;
    if (paint) void update().catch(failure);
  });
  signal.addEventListener("abort", unsubscribe, { once: true });
  await update();
  signal.throwIfAborted();
  // Publish only a painted texture generation. This also guarantees a valid
  // frame with reduced motion and a synchronous cache hit.
  if (!document.hidden) {
    cancelAnimationFrame(frame);
    draw(performance.now());
  }
  function pose(key: Pose, playing: boolean, physics: boolean) {
    if (playing && canvas.dataset.motion !== key) previous = 0;
    // Pause both the baked blend and any live spring displacement together.
    // A new orbit can still excite the cloth over that fixed pose.
    still = key === activePose && !playing && playingClip && physics && clothPose.cloth.active;
    activePose = key;
    playingClip = playing;
    clothPose.cloth.enable(physics);
    clothPose.pose(key, playing);
    canvas.dataset.motion = playing ? key : "still";
    if (!playing) canvas.dataset.pausedAt = String(clothPose.phase);
    invalidate();
  }
  function pause() {
    // Selection must stop the very frame used for the pointer's ray.
    if (canvas.dataset.motion !== "still") {
      still = true;
      canvas.dataset.motion = "still";
    }
  }
  return { action, pose, pause, invalidate };
}
