// Original, procedurally sequenced synth-pop for the in-game mall radio. No audio files or licensed music.
interface Track { title: string; bpm: number; chords: number[][]; roots: number[]; lead: (number | null)[]; swing?: number }

export const tracks: Track[] = [
  { title: 'Escalator Sunset', bpm: 108, chords: [[53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62], [57, 60, 64, 67]], roots: [41, 43, 40, 45],
    lead: [0, null, 2, null, 3, null, 2, 1, null, 0, null, 2, 3, null, 1, null] },
  { title: 'Food Court Romance', bpm: 96, chords: [[60, 64, 67, 71], [57, 60, 64, 67], [57, 60, 62, 65], [55, 59, 62, 65]], roots: [36, 45, 38, 43],
    lead: [3, null, null, 2, null, 1, null, null, 0, null, 1, null, 2, null, null, null] },
  { title: 'Neon Checkout', bpm: 122, chords: [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]], roots: [45, 41, 36, 43],
    lead: [0, 1, 2, 1, 0, 1, 2, 1, 0, 2, 1, 2, 0, 2, 1, 2] },
];

const freq = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const BARS_PER_TRACK = 16;
const MUSIC_LEVEL = 0.55;

export class MallRadio {
  playing = false;
  ducked = false;
  private ctx?: AudioContext;
  private master!: GainNode;
  private music!: GainNode;
  private tone!: BiquadFilterNode;
  private fx!: GainNode;
  private echo!: DelayNode;
  private analyser!: AnalyserNode;
  private noise!: AudioBuffer;
  private timer?: ReturnType<typeof setInterval>;
  private step = 0;
  private bar = 0;
  private track = 0;
  private nextTime = 0;
  private bins = new Uint8Array(32);

  get available() { return typeof window.AudioContext === 'function'; }
  get nowPlaying() { return tracks[this.track].title; }

  private setup() {
    if (this.ctx) return this.ctx;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 64;
    this.analyser.smoothingTimeConstant = 0.72;
    this.music = ctx.createGain();
    this.music.gain.value = MUSIC_LEVEL;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 18000;
    this.fx = ctx.createGain();
    this.fx.gain.value = 0.9;
    this.echo = ctx.createDelay(1);
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    this.echo.connect(feedback).connect(this.echo);
    this.echo.connect(this.music);
    this.music.connect(this.tone).connect(this.analyser);
    this.fx.connect(this.analyser);
    this.analyser.connect(this.master).connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  }

  async start() {
    if (!this.available || this.playing) return;
    const ctx = this.setup();
    this.playing = true;
    await ctx.resume().catch(() => undefined);
    this.nextTime = ctx.currentTime + 0.08;
    this.echo.delayTime.value = 60 / tracks[this.track].bpm * 0.75;
    this.timer = setInterval(() => this.schedule(), 30);
    this.schedule();
  }

  stop() {
    this.playing = false;
    this.ducked = false;
    clearInterval(this.timer);
    this.timer = undefined;
    void this.ctx?.suspend().catch(() => undefined);
  }

  /** Normalised 0–1 levels for `count` equalizer bands. */
  levels(count: number): number[] {
    if (!this.ctx || !this.playing) return Array(count).fill(0);
    this.analyser.getByteFrequencyData(this.bins);
    const usable = this.bins.length - 6;
    return Array.from({ length: count }, (_, i) => {
      const from = Math.floor(i * usable / count), to = Math.max(from + 1, Math.floor((i + 1) * usable / count));
      let peak = 0;
      for (let b = from; b < to; b++) peak = Math.max(peak, this.bins[b]);
      return peak / 255;
    });
  }

  /** Duck and muffle the music, then fire a record scratch and air-horn stinger. */
  interrupt() {
    if (!this.ctx || !this.playing) return;
    const t = this.ctx.currentTime;
    this.ducked = true;
    this.music.gain.cancelScheduledValues(t);
    this.music.gain.setTargetAtTime(0.1, t, 0.06);
    this.tone.frequency.cancelScheduledValues(t);
    this.tone.frequency.setTargetAtTime(700, t, 0.08);
    this.scratch(t);
    this.horn(t + 0.28);
  }

  restore() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.ducked = false;
    this.music.gain.cancelScheduledValues(t);
    this.music.gain.setTargetAtTime(MUSIC_LEVEL, t, 0.35);
    this.tone.frequency.cancelScheduledValues(t);
    this.tone.frequency.setTargetAtTime(18000, t, 0.4);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    // After a long pause (background tab, suspended context), resync instead of bursting notes.
    if (this.nextTime < ctx.currentTime - 0.25) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.14) {
      this.playStep(this.nextTime);
      const track = tracks[this.track];
      this.nextTime += 60 / track.bpm / 4;
      if (++this.step === 16) {
        this.step = 0;
        if (++this.bar >= BARS_PER_TRACK) {
          this.bar = 0;
          this.track = (this.track + 1) % tracks.length;
          this.echo.delayTime.setValueAtTime(60 / tracks[this.track].bpm * 0.75, this.nextTime);
          window.dispatchEvent(new CustomEvent('radio-track', { detail: this.nowPlaying }));
        }
      }
    }
  }

  private playStep(t: number) {
    const track = tracks[this.track];
    const chord = track.chords[this.bar % track.chords.length];
    const root = track.roots[this.bar % track.roots.length];
    const sixteenth = 60 / track.bpm / 4;
    const s = this.step;
    if (s === 0 || s === 8 || s === 10) this.kick(t);
    if (s === 4 || s === 12) this.snare(t);
    if (s % 2 === 0) this.hat(t, s % 4 === 2 ? 0.07 : 0.035);
    if (s % 2 === 0) this.voice('sawtooth', freq(root + (s % 4 === 2 ? 12 : 0)), t, sixteenth * 1.6, 0.13, 520, this.music);
    if (s === 0) chord.forEach((note, i) => {
      this.voice('sawtooth', freq(note) * (i % 2 ? 1.004 : 0.996), t, sixteenth * 15, 0.045, 1500, this.music, 0.25);
    });
    const degree = track.lead[s];
    if (degree !== null) {
      const note = chord[degree % chord.length] + 12;
      const node = this.voice('square', freq(note), t, sixteenth * 0.9, 0.05, 2600, this.music);
      node.connect(this.echo);
    }
  }

  private voice(type: OscillatorType, hz: number, t: number, length: number, level: number, cutoff: number, out: AudioNode, attack = 0.008) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = hz;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(length, attack + 0.02));
    osc.connect(filter).connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + length + 0.05);
    return gain;
  }

  private kick(t: number) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    gain.gain.setValueAtTime(0.55, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(gain).connect(this.music);
    osc.start(t);
    osc.stop(t + 0.26);
  }

  private noiseHit(t: number, type: BiquadFilterType, hz: number, level: number, length: number, out: AudioNode) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = hz;
    gain.gain.setValueAtTime(level, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(filter).connect(gain).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.02);
    return { src, filter };
  }

  private snare(t: number) {
    this.noiseHit(t, 'bandpass', 1900, 0.32, 0.18, this.music);
    this.voice('triangle', 190, t, 0.09, 0.12, 2000, this.music, 0.002);
  }

  private hat(t: number, level: number) { this.noiseHit(t, 'highpass', 7500, level, 0.05, this.music); }

  private scratch(t: number) {
    const { filter } = this.noiseHit(t, 'bandpass', 600, 0.6, 0.3, this.fx);
    filter.Q.value = 6;
    filter.frequency.setValueAtTime(400, t);
    filter.frequency.exponentialRampToValueAtTime(3200, t + 0.1);
    filter.frequency.exponentialRampToValueAtTime(300, t + 0.26);
  }

  private horn(t: number) {
    const ctx = this.ctx!;
    [0, 0.2, 0.4].forEach(offset => {
      const at = t + offset;
      const length = offset === 0.4 ? 0.7 : 0.16;
      [466, 470, 698].forEach(hz => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(hz * 0.94, at);
        osc.frequency.exponentialRampToValueAtTime(hz, at + 0.04);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.09, at + 0.015);
        gain.gain.setValueAtTime(0.09, at + length - 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        osc.connect(gain).connect(this.fx);
        osc.start(at);
        osc.stop(at + length + 0.02);
      });
    });
  }
}
