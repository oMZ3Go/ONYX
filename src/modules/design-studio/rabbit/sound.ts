// Original one-shot effects. Store no samples and respect the existing mute preference.
let audio: AudioContext | undefined;
let playing: GainNode | undefined;
let generation = 0;
function enabled() {
  try {
    return localStorage.getItem("onyx-rabbit-sound-v1") !== "off";
  } catch {
    return true;
  }
}
export function unlockRabbitAudio() {
  if (!enabled() || document.hidden || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
  } catch {
    /* Web Audio unavailable */
  }
}

function cue(ctx: AudioContext, enter: boolean) {
  const at = ctx.currentTime,
    duration = enter ? 0.168 : 0.21;
  if (playing) {
    playing.gain.cancelScheduledValues(at);
    playing.gain.setTargetAtTime(0, at, 0.001);
  }
  const start = at + 0.007;
  const output = ctx.createGain(),
    tone = ctx.createOscillator(),
    breath = ctx.createBufferSource(),
    air = ctx.createBiquadFilter(),
    body = ctx.createGain();
  playing = output;
  const samples = ctx.createBuffer(1, Math.ceil(duration * ctx.sampleRate), ctx.sampleRate);
  const x = samples.getChannelData(0);
  for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
  breath.buffer = samples;
  air.type = "bandpass";
  air.Q.value = 1.1;
  air.frequency.setValueAtTime(enter ? 1100 : 3500, start);
  air.frequency.exponentialRampToValueAtTime(enter ? 3400 : 750, start + duration);
  tone.frequency.setValueAtTime(enter ? 392 : 865, start);
  tone.frequency.exponentialRampToValueAtTime(enter ? 925 : 330, start + duration * 0.69);
  body.gain.value = enter ? 0.79 : 0.28;
  output.gain.setValueAtTime(0, start);
  output.gain.linearRampToValueAtTime(enter ? 0.26 : 0.23, start + (enter ? 0.009 : 0.038));
  output.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  tone.connect(body).connect(output);
  breath.connect(air).connect(output);
  output.connect(ctx.destination);
  tone.onended = () => {
    if (playing === output) playing = undefined;
    for (const node of [tone, body, air, breath, output]) node.disconnect();
  };
  tone.start(start);
  breath.start(start);
  tone.stop(start + duration);
  breath.stop(start + duration);
}
export function rabbitFeedback(enter: boolean) {
  const ctx = audio,
    id = ++generation,
    now = performance.now();
  if (!ctx || document.hidden || !enabled()) return;
  void ctx
    .resume()
    .then(() => {
      if (
        id === generation &&
        ctx.state === "running" &&
        !document.hidden &&
        enabled() &&
        performance.now() - now < 400
      )
        cue(ctx, enter);
    })
    .catch(() => {});
}

let pop: AudioBuffer | undefined;
export function soundOn() {
  return enabled();
}
export function changeSound(value: boolean) {
  try {
    localStorage.setItem("onyx-rabbit-sound-v1", value ? "on" : "off");
  } catch {
    /* Session only */
  }
  if (value) unlockRabbitAudio();
  else if (audio && playing) playing.gain.setTargetAtTime(0, audio.currentTime, 0.004);
}
// A single original, non-musical 124 ms pressure pulse and filtered air tail.
export function stepSound(complete = false) {
  const ctx = audio;
  if (!ctx || ctx.state !== "running" || document.hidden || !enabled() || playing) return;
  if (!pop) {
    pop = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.124), ctx.sampleRate);
    const data = pop.getChannelData(0);
    let air = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      air = air * 0.72 + (Math.random() - 0.5) * 0.28;
      data[i] =
        (1 - Math.exp(-t * 630)) *
        (0.095 * Math.exp(-t * 56) * Math.sin(2 * Math.PI * t * (600 - 1950 * t)) +
          0.05 * Math.exp(-t * 31) * air) *
        (1 - t / 0.124);
    }
  }
  const source = ctx.createBufferSource(),
    gain = ctx.createGain();
  playing = gain;
  source.buffer = pop;
  if (complete) {
    source.playbackRate.value = 1.24;
    gain.gain.value = 0.9;
  }
  source.connect(gain);
  gain.connect(ctx.destination);
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    if (playing === gain) playing = undefined;
  };
  source.start();
}
