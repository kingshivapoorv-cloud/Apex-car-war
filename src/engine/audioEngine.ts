// Apex Warlord Combat + Deep V12 Audio Engine (Web Audio API)
// Keeps a deep low-passed throaty V12 growl (zero high-pitched siren whine)
// + crisp sci-fi laser pews, heavy railgun bass boom, enemy laser charge whine,
// shield impact ping, fiery explosion sub-bass drops, and core-pickup chimes.

export interface AudioUpdateParams {
  rpm: number; // 0..1
  speedKmh: number;
  throttle: number; // 0..1
  nitroActive: boolean;
  driftIntensity: number; // 0..1
  muted: boolean;
  active: boolean;
}

function makeWaveShaperCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

class WarlordAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private subTriOsc: OscillatorNode | null = null;
  private subSineOsc: OscillatorNode | null = null;
  private subFilter: BiquadFilterNode | null = null;
  private subGain: GainNode | null = null;

  private snarlOscA: OscillatorNode | null = null;
  private snarlOscB: OscillatorNode | null = null;
  private snarlLowpass: BiquadFilterNode | null = null;
  private snarlGain: GainNode | null = null;

  private screechSource: AudioBufferSourceNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  private boostSource: AudioBufferSourceNode | null = null;
  private boostGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private initialized = false;
  private lastLaserTime = 0;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0.0;
      master.connect(ctx.destination);
      this.masterGain = master;

      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = noiseBuf;

      // Deep low-passed V12 fundamental (42..145 Hz chest growl)
      const subFilter = ctx.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.value = 185;
      subFilter.Q.value = 1.2;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.24;
      subFilter.connect(subGain);
      subGain.connect(master);

      const subTri = ctx.createOscillator();
      subTri.type = 'triangle';
      subTri.frequency.value = 46;
      subTri.connect(subFilter);

      const subSine = ctx.createOscillator();
      subSine.type = 'sine';
      subSine.frequency.value = 42;
      const sineTrim = ctx.createGain();
      sineTrim.gain.value = 0.85;
      subSine.connect(sineTrim);
      sineTrim.connect(subFilter);

      subTri.start();
      subSine.start();
      this.subTriOsc = subTri;
      this.subSineOsc = subSine;
      this.subFilter = subFilter;
      this.subGain = subGain;

      // Warm low-passed exhaust rumble (capped < 900 Hz so zero shrill whine)
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeWaveShaperCurve(22);
      shaper.oversample = '2x';

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 420;
      lowpass.Q.value = 1.1;

      const snarlGain = ctx.createGain();
      snarlGain.gain.value = 0.06;

      const snarlA = ctx.createOscillator();
      snarlA.type = 'sawtooth';
      snarlA.frequency.value = 92;
      snarlA.detune.value = -10;

      const snarlB = ctx.createOscillator();
      snarlB.type = 'sawtooth';
      snarlB.frequency.value = 138;
      snarlB.detune.value = 9;

      snarlA.connect(shaper);
      snarlB.connect(shaper);
      shaper.connect(lowpass);
      lowpass.connect(snarlGain);
      snarlGain.connect(master);

      snarlA.start();
      snarlB.start();
      this.snarlOscA = snarlA;
      this.snarlOscB = snarlB;
      this.snarlLowpass = lowpass;
      this.snarlGain = snarlGain;

      // Tire drift screech
      const screech = ctx.createBufferSource();
      screech.buffer = noiseBuf;
      screech.loop = true;
      const sFilter = ctx.createBiquadFilter();
      sFilter.type = 'bandpass';
      sFilter.frequency.value = 1380;
      sFilter.Q.value = 5.4;
      const sGain = ctx.createGain();
      sGain.gain.value = 0;
      screech.connect(sFilter);
      sFilter.connect(sGain);
      sGain.connect(master);
      screech.start();
      this.screechSource = screech;
      this.screechFilter = sFilter;
      this.screechGain = sGain;

      // Shield boost jet whoosh
      const boost = ctx.createBufferSource();
      boost.buffer = noiseBuf;
      boost.loop = true;
      const bFilter = ctx.createBiquadFilter();
      bFilter.type = 'bandpass';
      bFilter.frequency.value = 340;
      bFilter.Q.value = 0.7;
      const bGain = ctx.createGain();
      bGain.gain.value = 0;
      boost.connect(bFilter);
      bFilter.connect(bGain);
      bGain.connect(master);
      boost.start();
      this.boostSource = boost;
      this.boostGain = bGain;

      this.initialized = true;
    } catch {
      // Web Audio unavailable
    }
  }

  public update(params: AudioUpdateParams): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const targetMaster = params.muted || !params.active ? 0 : 0.28;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.08);
    if (params.muted || !params.active) return;

    const r = Math.max(0, Math.min(1, params.rpm));
    const thr = Math.max(0, Math.min(1, params.throttle));

    const subFreq = 44 + r * 98;
    this.subTriOsc?.frequency.setTargetAtTime(subFreq, now, 0.04);
    this.subSineOsc?.frequency.setTargetAtTime(subFreq * 0.85, now, 0.04);
    this.subFilter?.frequency.setTargetAtTime(140 + r * 180 + thr * 70, now, 0.05);
    this.subGain?.gain.setTargetAtTime(0.18 + thr * 0.14 + r * 0.08, now, 0.05);

    this.snarlOscA?.frequency.setTargetAtTime(subFreq * 1.9, now, 0.04);
    this.snarlOscB?.frequency.setTargetAtTime(subFreq * 2.85, now, 0.04);
    this.snarlLowpass?.frequency.setTargetAtTime(240 + r * 420 + thr * 220, now, 0.05);
    this.snarlGain?.gain.setTargetAtTime(0.045 + thr * 0.08 + r * 0.06, now, 0.05);

    const sc = Math.max(0, Math.min(1, params.driftIntensity));
    this.screechFilter?.frequency.setTargetAtTime(1250 + sc * 420, now, 0.045);
    this.screechGain?.gain.setTargetAtTime(sc * 0.12, now, 0.045);
    this.boostGain?.gain.setTargetAtTime(params.nitroActive ? 0.16 : 0, now, 0.05);
  }

  public playLaserPew(isPlayer = true): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    if (now - this.lastLaserTime < 0.045) return;
    this.lastLaserTime = now;

    const osc = this.ctx.createOscillator();
    osc.type = isPlayer ? 'sawtooth' : 'square';
    const startF = isPlayer ? 920 + Math.random() * 140 : 540 + Math.random() * 90;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(isPlayer ? 170 : 120, now + 0.09);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isPlayer ? 2400 : 1200;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isPlayer ? 0.11 : 0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playHeavyRailbeam(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;

    // Deep sub-bass railgun cannon boom
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.42);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.42);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.48);

    // Energy crackle burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, now);
    bp.Q.value = 1.4;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.26);
  }

  public playEnemyChargeWhine(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.68);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.095, now + 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  public playShieldPing(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playExplosion(isBoss = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const dur = isBoss ? 0.95 : 0.48;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isBoss ? 92 : 112, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + dur);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(isBoss ? 0.55 : 0.36, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + dur);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + dur + 0.02);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(isBoss ? 920 : 1200, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + dur);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(isBoss ? 0.38 : 0.25, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  public playCorePickup(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    [660, 990].forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.11, now + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.16);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.18);
    });
  }

  public playLevelUp(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    [440, 554, 659, 880].forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.055);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, now + idx * 0.055);
      g.gain.linearRampToValueAtTime(0.16, now + idx * 0.055 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.36);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.38);
    });
  }

  public playGuardrailHit(strength: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const s = Math.max(0.15, Math.min(1, strength));
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(105, now);
    thump.frequency.exponentialRampToValueAtTime(32, now + 0.14);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.32 * s, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.18);
  }

  public dispose(): void {
    try {
      this.screechSource?.stop();
      this.boostSource?.stop();
      this.subTriOsc?.stop();
      this.subSineOsc?.stop();
      this.snarlOscA?.stop();
      this.snarlOscB?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}

export const audioEngine = new WarlordAudioEngine();
