export const performanceModes = ["auto", "low", "balanced", "high"] as const;
export type PerformanceMode = (typeof performanceModes)[number];
export type PerformanceQuality = Exclude<PerformanceMode, "auto">;

export function readPerformanceMode(raw: string | null): PerformanceMode {
  return performanceModes.find((value) => value === raw) ?? "auto";
}

interface Signals {
  cores?: number;
  memory?: number;
  reduceMotion: boolean;
  saveData?: boolean;
  backdrop: boolean;
}

// Missing and rounded hints are common. Only accessibility, resource saving
// and lack of filter support constrain what real interaction samples can earn.
export function effectCeiling({ reduceMotion, saveData, backdrop }: Signals): PerformanceQuality {
  if (reduceMotion || saveData) return "low";
  return backdrop ? "high" : "balanced";
}

export function initialQuality(signals: Signals): PerformanceQuality {
  const { cores, memory } = signals;
  return effectCeiling(signals) === "low" || (cores && cores <= 2 && memory && memory <= 2)
    ? "low"
    : "balanced";
}

/**
 * Samples from active interactions only. A 24-frame window tolerates an
 * occasional stall. Two bad windows lower one level, three smooth ones raise
 * one. Cooldown discards old evidence so a reversal needs fresh samples.
 */
export function createPerformancePolicy(
  ceiling: PerformanceQuality,
  initial: PerformanceQuality = ceiling === "low" ? "low" : "balanced",
) {
  let quality = initial;
  let cooldown = 0;
  let reason =
    ceiling === "low"
      ? "user preference"
      : initial === "low"
        ? "limited CPU and memory hints"
        : "waiting for interaction";
  let streak = 0;
  let frames = 0;
  let slow = 0;
  let lateInputs = 0;
  // A single short repaint can contain many frames on a high-refresh display.
  let sampleTime = 0;
  let stableTime = 0;
  function reset() {
    frames = slow = lateInputs = streak = sampleTime = stableTime = 0;
  }
  return {
    get quality() {
      return quality;
    },
    get status() {
      return { quality, reason, ceiling, frames, slow, lateInputs, streak, cooldown };
    },
    reset,
    sample(now: number, interval: number, inputLag: number) {
      if (ceiling === "low" || now < cooldown) return quality;
      sampleTime += Math.min(interval, 26);
      if (interval > 26) slow++;
      if (inputLag > 50) lateInputs++;
      if (++frames < 24) return quality;
      if (slow >= 5 || lateInputs >= 3) streak = Math.min(0, streak) - 1;
      else if (slow <= 1 && lateInputs === 0) streak = Math.max(0, streak) + 1;
      else streak = 0;
      stableTime = streak > 0 ? stableTime + sampleTime : 0;
      frames = slow = lateInputs = sampleTime = 0;
      if (streak <= -2 && quality !== "low") quality = quality === "high" ? "balanced" : "low";
      else if (streak >= 3 && stableTime >= 720 && quality !== ceiling)
        quality = quality === "low" ? "balanced" : "high";
      else return quality;
      reason = streak < 0 ? "two slow interaction windows" : "sustained smooth interaction";
      cooldown = now + (streak < 0 ? 15_000 : 8_000);
      reset();
      return quality;
    },
  };
}
