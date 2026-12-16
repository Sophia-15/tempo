// Chess sounds via the Web Audio API.
// Piece moves use a recorded muted wooden move (public/sounds/move.mp3), varied in pitch and
// layered for captures and castling. Check and checkmate play the user's own samples
// (public/sounds/check.mp3, their soft-bite-check.mp3, and checkmate.mp3, their soft-chess-checkmate.mp3)
// with the move knock under them, so the piece still lands. Until a sample loads, a synthesized knock stands in: a short
// band-passed noise burst over a quick low "body" tone. Feedback sounds are woodblock taps.
// Puzzle reactions use the cue from the user's Tempo-Reactions kit (lib/reactions.ts), which the
// user asked for by name: a wood contact with a short interval on top.
import { reactionCue, type CueKind } from './reactions';

interface KnockOptions {
  /** Centre of the click's band, in Hz: higher sounds brighter and smaller. */
  freq: number;
  /** Peak level of the click. */
  gain: number;
  /** How long the click rings, in seconds. */
  decay: number;
  /** Pitch of the low body tone, in Hz. */
  body: number;
  bodyGain: number;
  delay?: number;
}

class SoundManager {
  private ctx: AudioContext | null = null;
  private out: AudioNode | null = null;
  private noise: AudioBuffer | null = null;
  private sample: AudioBuffer | null = null;
  private checkSample: AudioBuffer | null = null;
  private mateSample: AudioBuffer | null = null;
  public enabled = true;
  private cues = new Map<CueKind, AudioBuffer>();
  private cueData = new Map<CueKind, Float32Array>();

  constructor() {
    // Decode the move sample up front (an offline context needs no user gesture),
    // so even the first move of a session uses it.
    if (typeof window === 'undefined' || typeof OfflineAudioContext === 'undefined') return;
    const load = (url: string, set: (b: AudioBuffer) => void) => fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => new OfflineAudioContext(1, 1, 48000).decodeAudioData(data))
      .then(set)
      .catch(() => { /* keep the synthesized sound */ });
    load('/sounds/move.mp3', (b) => { this.sample = b; });
    load('/sounds/check.mp3', (b) => { this.checkSample = b; });
    load('/sounds/checkmate.mp3', (b) => { this.mateSample = b; });
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      // Gentle master chain: soften the top end and keep stacked sounds from clipping.
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 6000;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      const master = ctx.createGain();
      master.gain.value = 0.9;
      lowpass.connect(comp).connect(master).connect(ctx.destination);
      this.ctx = ctx;
      this.out = lowpass;

      const len = Math.floor(ctx.sampleRate * 0.25);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Wood on wood: a short filtered noise click plus a quick low thump. */
  private knock({ freq, gain, decay, body, bodyGain, delay = 0 }: KnockOptions) {
    const ctx = this.getContext();
    if (!ctx || !this.out || !this.noise) return;
    const t = ctx.currentTime + delay;
    // Small random variation so repeated moves don't sound mechanical.
    const vary = 1 + (Math.random() - 0.5) * 0.08;

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq * vary;
    band.Q.value = 1.6;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(band).connect(env).connect(this.out);
    src.start(t);
    src.stop(t + decay + 0.02);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(body * vary, t);
    osc.frequency.exponentialRampToValueAtTime(body * 0.7, t + 0.08);
    const benv = ctx.createGain();
    benv.gain.setValueAtTime(0.0001, t);
    benv.gain.exponentialRampToValueAtTime(bodyGain, t + 0.003);
    benv.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(benv).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  /**
   * A pitched woodblock tap: a ringing narrow band of noise plus a very short sine at the
   * same pitch. Still wood, but with a note, for ratings and game events.
   */
  private woodTap(freq: number, delay = 0, gain = 0.45) {
    const ctx = this.getContext();
    if (!ctx || !this.out || !this.noise) return;
    const t = ctx.currentTime + delay;

    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq;
    band.Q.value = 14;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain * 2.2, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    src.connect(band).connect(env).connect(this.out);
    src.start(t);
    src.stop(t + 0.14);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.04, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.03);
    const oenv = ctx.createGain();
    oenv.gain.setValueAtTime(0.0001, t);
    oenv.gain.exponentialRampToValueAtTime(gain * 0.22, t + 0.002);
    oenv.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(oenv).connect(this.out);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  /** The move sample; `rate` shifts its pitch, with a little random variation. Returns false if not loaded yet. */
  private thud(rate = 1, gain = 1, delay = 0): boolean {
    return this.playSample(this.sample, rate * (1 + (Math.random() - 0.5) * 0.06), gain, delay);
  }

  /** Plays a decoded sample. Returns false if it has not loaded yet. */
  private playSample(buffer: AudioBuffer | null, rate = 1, gain = 1, delay = 0): boolean {
    const ctx = this.getContext();
    if (!ctx || !this.out || !buffer) return false;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.out);
    src.start(ctx.currentTime + delay);
    return true;
  }

  playMove() {
    if (this.thud(1, 2.6)) return;
    this.knock({ freq: 1500, gain: 0.55, decay: 0.05, body: 200, bodyGain: 0.28 });
  }

  playCapture() {
    // Two pieces meeting: a firmer, slightly brighter thud with the taken piece knocked aside.
    if (this.thud(1.1, 3) && this.thud(0.86, 1.7, 0.03)) return;
    this.knock({ freq: 2100, gain: 0.6, decay: 0.06, body: 240, bodyGain: 0.3 });
    this.knock({ freq: 1200, gain: 0.45, decay: 0.07, body: 170, bodyGain: 0.25, delay: 0.022 });
  }

  playCastle() {
    if (this.thud(1, 2.4) && this.thud(0.94, 2, 0.11)) return;
    this.knock({ freq: 1500, gain: 0.5, decay: 0.05, body: 200, bodyGain: 0.26 });
    this.knock({ freq: 1350, gain: 0.45, decay: 0.05, body: 185, bodyGain: 0.24, delay: 0.1 });
  }

  playCheck() {
    // The piece lands, with the check sample on top (both recorded about 14 dB apart, hence the gains).
    if (!this.thud(1.06, 2.7)) this.knock({ freq: 2400, gain: 0.6, decay: 0.05, body: 230, bodyGain: 0.28 });
    if (!this.playSample(this.checkSample, 1, 5)) this.woodTap(1180, 0.05, 0.4);
  }

  /** The mating move. Its sample ends in two knocks of its own, so it also stands for the game's end. */
  playCheckmate() {
    if (!this.thud(1.06, 2.7)) this.knock({ freq: 2400, gain: 0.6, decay: 0.05, body: 230, bodyGain: 0.28 });
    if (this.playSample(this.mateSample, 1, 4.6)) return;
    this.woodTap(1180, 0.05, 0.4);
    this.playGameEnd(0.2);
  }

  playPromote() {
    this.playMove();
    this.woodTap(880, 0.07, 0.38);
    this.woodTap(1175, 0.15, 0.4);
  }

  playBrilliant() {
    this.woodTap(880, 0, 0.36);
    this.woodTap(1047, 0.09, 0.38);
    this.woodTap(1319, 0.18, 0.42);
  }

  playError() {
    // Low and dull: two soft thuds going down.
    this.knock({ freq: 700, gain: 0.5, decay: 0.08, body: 150, bodyGain: 0.32 });
    this.knock({ freq: 560, gain: 0.45, decay: 0.09, body: 120, bodyGain: 0.3, delay: 0.13 });
  }

  playSuccess() {
    this.woodTap(988, 0, 0.38);
    this.woodTap(1319, 0.1, 0.42);
  }

  /**
   * Work out the reaction sounds ahead of time, a little at a time, so the first one does not
   * cost a frame when the move lands (each is ~30k samples of sines).
   */
  warmReactions() {
    const kinds: CueKind[] = ['correct', 'win', 'incorrect'];
    const next = () => {
      const k = kinds.shift();
      if (!k) return;
      if (!this.cueData.has(k)) this.cueData.set(k, reactionCue(k));
      window.setTimeout(next, 30);
    };
    window.setTimeout(next, 200);
  }

  /** The kit's landing sound for a puzzle move. */
  playReaction(kind: CueKind) {
    const ctx = this.getContext();
    if (!ctx || !this.out) return;
    let buf = this.cues.get(kind);
    if (!buf) {
      let data = this.cueData.get(kind);
      if (!data) { data = reactionCue(kind); this.cueData.set(kind, data); }
      buf = ctx.createBuffer(1, data.length, 44100);
      buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      this.cues.set(kind, buf);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.out);
    src.start();
  }

  playGameEnd(delay = 0) {
    this.woodTap(659, delay, 0.36);
    this.woodTap(784, delay + 0.14, 0.38);
    this.woodTap(988, delay + 0.28, 0.4);
    this.knock({ freq: 1200, gain: 0.45, decay: 0.08, body: 160, bodyGain: 0.3, delay: delay + 0.46 });
  }
}

export const sound = new SoundManager();

/** Play the right knock for a chess.js move. */
export function playMoveSound(m: { san: string; flags: string } | null | undefined) {
  if (!m) return;
  if (m.san.includes("#")) sound.playCheckmate();
  else if (m.san.includes("+")) sound.playCheck();
  else if (m.flags.includes("p")) sound.playPromote();
  else if (m.flags.includes("k") || m.flags.includes("q")) sound.playCastle();
  else if (m.flags.includes("c") || m.flags.includes("e")) sound.playCapture();
  else sound.playMove();
}
