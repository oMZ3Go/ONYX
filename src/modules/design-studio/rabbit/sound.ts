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
