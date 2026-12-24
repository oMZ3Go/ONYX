import { expect, it } from "vitest";
import {
  createPerformancePolicy,
  effectCeiling,
  initialQuality,
  readPerformanceMode,
} from "./performance-policy";

it("recovers unknown preferences and accepts all four modes", () => {
  for (const raw of ["high", "balanced", "low", "auto"]) expect(readPerformanceMode(raw)).toBe(raw);
  for (const raw of [null, "", "turbo", "HIGH"]) expect(readPerformanceMode(raw)).toBe("auto");
});

it("requires multiple capabilities and respects reduced motion and resource hints", () => {
  const device = { cores: 8, memory: 8, backdrop: true, reduceMotion: false };
  expect(effectCeiling(device)).toBe("high");
  for (const restriction of [{ reduceMotion: true }, { saveData: true }])
    expect(effectCeiling({ ...device, ...restriction })).toBe("low");
  expect(effectCeiling({ ...device, backdrop: false })).toBe("balanced");
  for (const hints of [
    { cores: undefined },
    { memory: undefined },
    { cores: undefined, memory: undefined },
    { cores: 2 },
    { memory: 2 },
  ]) {
    expect(effectCeiling({ ...device, ...hints })).toBe("high");
    expect(initialQuality({ ...device, ...hints })).toBe("balanced");
  }
  expect(initialQuality({ ...device, cores: 2, memory: 2 })).toBe("low");
});

it("requires sustained evidence for adaptations and fresh evidence after cooldown", () => {
  const policy = createPerformancePolicy("high");
  let now = 0;
  const run = (frames: number, ms: number, lag = 0) => {
    for (let n = 0; n < frames; n++) policy.sample((now += ms), ms, lag);
    return policy.quality;
  };
  expect(policy.quality).toBe("balanced");
  expect(run(24, 35)).toBe("balanced");
  expect(run(71, 16)).toBe("balanced");
  expect(run(1, 16)).toBe("high");
  expect(run(120, 45)).toBe("high");
  now += 20_000;
  expect(run(47, 45)).toBe("high");
  expect(run(1, 45)).toBe("balanced");
  now += 20_000;
  expect(run(48, 16, 110)).toBe("low");
  now += 20_000;
  expect(run(96, 16)).toBe("balanced");
});

it("discards background-window samples and caps recovery without backdrop support", () => {
  const policy = createPerformancePolicy("balanced");
  for (let i = 1; i < 48; i++) policy.sample(i * 35, 35, 0);
  policy.reset();
  policy.sample(50000, 50, 0);
  expect(policy.quality).toBe("balanced");
  for (let i = 1; i <= 144; i++) policy.sample(50000 + i * 16, 16, 0);
  expect(policy.quality).toBe("balanced");
});

it("recovers from conservative hints and tolerates isolated stalls", () => {
  const p = createPerformancePolicy("high", "low");
  for (let i = 1; i <= 72; i++) p.sample(i * 17, i === 1 ? 180 : 17, 0);
  expect(p.quality).toBe("balanced");
  expect(p.status.reason).toContain("smooth");
  for (let i = 1; i <= 72; i++) p.sample(22000 + i * 17, 17, 0);
  expect(p.quality).toBe("high");
  for (let i = 1; i <= 120; i++) p.sample(24000 + i * 32, 32, 0);
  expect(p.quality).toBe("high");
});

it("waits for more than one burst on a high refresh display", () => {
  const policy = createPerformancePolicy("high");
  for (let i = 1; i <= 96; i++) policy.sample(i * 6, 6, 0);
  expect(policy.quality).toBe("balanced");
  for (let i = 97; i <= 120; i++) policy.sample(i * 6, 6, 0);
  expect(policy.quality).toBe("high");
});
