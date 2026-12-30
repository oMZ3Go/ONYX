// The page sweep and the supplied logo have independent drawing surfaces.
export function pagePaint(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  let seed = 119;
  const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bristles = Array.from({ length: 3 }, () => Array.from({ length: 220 }, () => noise()));
  const flecks = Array.from({ length: 28 }, () => [noise(), noise(), noise()] as const);
  return (progress: number) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight,
      scale = Math.min(devicePixelRatio, 2, 2600 / Math.max(w, h));
    const width = Math.ceil(w * scale),
      height = Math.ceil(h * scale);
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = getComputedStyle(canvas).color;
    if (progress >= 1) {
      ctx.fillRect(0, 0, w, h);
      return;
    }
    const reach = Math.min(w * 0.24, 220);
    bristles.forEach((tips, i) => {
      const p = Math.min(1, Math.max(0, (progress - i * 0.235) / 0.53));
      if (!p) return;
      ctx.save();
      if (i === 1) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      const edge = (w + 2 * reach) * (1 - (1 - p) ** 1.45) - reach;
      const top = (i / 3 - 0.13) * h,
        thick = h * 0.59;
      ctx.beginPath();
      ctx.moveTo(-2, top + 0.075 * h);
      tips.forEach((n, j) => {
        const t = j / (tips.length - 1);
        ctx.lineTo(
          edge + reach * (0.32 * Math.sin(Math.PI * t) + 0.12 * Math.sin(20 * t) - n * n * 0.42),
          top + thick * t,
        );
      });
      ctx.lineTo(-2, top + thick + 0.075 * h);
      ctx.closePath();
      ctx.fill();
      for (const [x, y, r] of flecks) {
        ctx.beginPath();
        ctx.ellipse(
          edge + reach * (0.32 + x * 0.55),
          top + thick * y,
          1 + 5 * r,
          0.6 + 1.6 * r,
          -0.14,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
    });
  };
}
