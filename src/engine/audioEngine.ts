// Apex Warlord — Gritty Layered Web Audio Combat Synthesizer (Sprint 2)
// ZERO primitive single-oscillator beeps, ZERO Atari pew-pew sweeps, ZERO shrill sirens.
// Built from pre-generated white + pink noise buffers, BiquadFilters, WaveShaper saturation,
// and exponential pitch envelopes for visceral mechanical & elemental weight.

export interface AudioUpdateParams {
  rpm: number; // 0..1
  speedKmh: number;
  throttle: number; // 0..1
  nitroActive: boolean;
  driftIntensity: number; // 0..1
  muted: boolean;
  active: boolean;
}

function makeSoftClipCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function buildWhiteNoise(ctx: AudioContext, seconds = 2): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

// Paul Kellet pink-noise approximation for fat explosive whooshes & rumble tails
function buildPinkNoise(ctx: AudioContext, seconds = 2): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.075;
    b6 = w * 0.115926;
  }
  return buf;
}

class WarlordAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private whiteBuf: AudioBuffer | null = null;
  private pinkBuf: AudioBuffer | null = null;
  private clipCurve: Float32Array<ArrayBuffer> | null = null;

  // V12 deep low-passed sub-rumble + soft-clipped mid growl
  private subOsc: OscillatorNode | null = null;
  private subFilter: BiquadFilterNode | null = null;
  private subGain: GainNode | null = null;
  private growlA: OscillatorNode | null = null;
  private growlB: OscillatorNode | null = null;
  private growlFilter: BiquadFilterNode | null = null;
  private growlGain: GainNode | null = null;

  // Tire screech + boost whoosh
  private screechSrc: AudioBufferSourceNode | null = null;
  private screechGain: GainNode | null = null;
  private boostSrc: AudioBufferSourceNode | null = null;
  private boostGain: GainNode | null = null;

  // Continuous Thermal Laser crackle hum + sizzling sear
  private laserHumOsc: OscillatorNode | null = null;
  private laserHumGain: GainNode | null = null;
  private laserSearSrc: AudioBufferSourceNode | null = null;
  private laserSearFilter: BiquadFilterNode | null = null;
  private laserSearGain: GainNode | null = null;

  // Continuous metal rim-grind spark stream
  private rimGrindSrc: AudioBufferSourceNode | null = null;
  private rimGrindGain: GainNode | null = null;

  private initialized = false;
  private lastVulcanAt = 0;
  private lastHitTickAt = 0;
  private lastPopAt = 0;
  private prevThrottle = 0;
  private lastShatterAt = 0;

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
      master.gain.value = 0;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 4;
      master.connect(comp);
      comp.connect(ctx.destination);
      this.masterGain = master;

      this.whiteBuf = buildWhiteNoise(ctx, 2.0);
      this.pinkBuf = buildPinkNoise(ctx, 2.2);
      this.clipCurve = makeSoftClipCurve(28);

      // ── ENGINE: Subtle low-volume V12 bass purr (never loud or sweeping) ──
      const subFilter = ctx.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.value = 115;
      subFilter.Q.value = 0.85;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.08;
      subFilter.connect(subGain);
      subGain.connect(master);

      const subOsc = ctx.createOscillator();
      subOsc.type = 'triangle';
      subOsc.frequency.value = 40;
      subOsc.connect(subFilter);
      subOsc.start();
      this.subOsc = subOsc;
      this.subFilter = subFilter;
      this.subGain = subGain;

      // Very gentle low-passed harmonic warmth (kept <= 0.025 gain so ZERO rubbery drone)
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.clipCurve;
      shaper.oversample = '2x';
      const growlFilter = ctx.createBiquadFilter();
      growlFilter.type = 'lowpass';
      growlFilter.frequency.value = 190;
      growlFilter.Q.value = 0.8;
      const growlGain = ctx.createGain();
      growlGain.gain.value = 0.012;

      const growlA = ctx.createOscillator();
      growlA.type = 'sawtooth';
      growlA.frequency.value = 60;
      growlA.detune.value = -8;
      const growlB = ctx.createOscillator();
      growlB.type = 'sawtooth';
      growlB.frequency.value = 90;
      growlB.detune.value = 8;

      growlA.connect(shaper);
      growlB.connect(shaper);
      shaper.connect(growlFilter);
      growlFilter.connect(growlGain);
      growlGain.connect(master);
      growlA.start();
      growlB.start();
      this.growlA = growlA;
      this.growlB = growlB;
      this.growlFilter = growlFilter;
      this.growlGain = growlGain;

      // Tire drift screech (filtered pink noise)
      const sc = ctx.createBufferSource();
      sc.buffer = this.pinkBuf;
      sc.loop = true;
      const scFilter = ctx.createBiquadFilter();
      scFilter.type = 'bandpass';
      scFilter.frequency.value = 1320;
      scFilter.Q.value = 4.5;
      const scGain = ctx.createGain();
      scGain.gain.value = 0;
      sc.connect(scFilter);
      scFilter.connect(scGain);
      scGain.connect(master);
      sc.start();
      this.screechSrc = sc;
      this.screechGain = scGain;

      // Boost jet whoosh
      const bo = ctx.createBufferSource();
      bo.buffer = this.pinkBuf;
      bo.loop = true;
      const boFilter = ctx.createBiquadFilter();
      boFilter.type = 'bandpass';
      boFilter.frequency.value = 280;
      boFilter.Q.value = 0.65;
      const boGain = ctx.createGain();
      boGain.gain.value = 0;
      bo.connect(boFilter);
      boFilter.connect(boGain);
      boGain.connect(master);
      bo.start();
      this.boostSrc = bo;
      this.boostGain = boGain;

      // Thermal Laser continuous distorted plasma hum + high-frequency sizzling sear
      const lhShaper = ctx.createWaveShaper();
      lhShaper.curve = makeSoftClipCurve(55);
      const lhFilter = ctx.createBiquadFilter();
      lhFilter.type = 'bandpass';
      lhFilter.frequency.value = 240;
      lhFilter.Q.value = 1.8;
      const lhGain = ctx.createGain();
      lhGain.gain.value = 0;
      const lhOsc = ctx.createOscillator();
      lhOsc.type = 'sawtooth';
      lhOsc.frequency.value = 78;
      lhOsc.connect(lhShaper);
      lhShaper.connect(lhFilter);
      lhFilter.connect(lhGain);
      lhGain.connect(master);
      lhOsc.start();
      this.laserHumOsc = lhOsc;
      this.laserHumGain = lhGain;

      const ls = ctx.createBufferSource();
      ls.buffer = this.whiteBuf;
      ls.loop = true;
      const lsFilter = ctx.createBiquadFilter();
      lsFilter.type = 'bandpass';
      lsFilter.frequency.value = 4200;
      lsFilter.Q.value = 1.4;
      const lsGain = ctx.createGain();
      lsGain.gain.value = 0;
      ls.connect(lsFilter);
      lsFilter.connect(lsGain);
      lsGain.connect(master);
      ls.start();
      this.laserSearSrc = ls;
      this.laserSearFilter = lsFilter;
      this.laserSearGain = lsGain;

      // Bare metal rim-grind spark bed
      const rg = ctx.createBufferSource();
      rg.buffer = this.whiteBuf;
      rg.loop = true;
      const rgFilter = ctx.createBiquadFilter();
      rgFilter.type = 'highpass';
      rgFilter.frequency.value = 2900;
      const rgGain = ctx.createGain();
      rgGain.gain.value = 0;
      rg.connect(rgFilter);
      rgFilter.connect(rgGain);
      rgGain.connect(master);
      rg.start();
      this.rimGrindSrc = rg;
      this.rimGrindGain = rgGain;

      this.initialized = true;
    } catch {
      // Web Audio unavailable
    }
  }

  public update(params: AudioUpdateParams): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const targetMaster = params.muted || !params.active ? 0 : 0.32;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.06);
    if (params.muted || !params.active) return;

    const r = Math.max(0, Math.min(1, params.rpm));
    const thr = Math.max(0, Math.min(1, params.throttle));

    // Subtle muted V12 bass purr strictly 40..88 Hz, gain <= 0.14
    const subFreq = 40 + r * 48;
    this.subOsc?.frequency.setTargetAtTime(subFreq, now, 0.08);
    this.subFilter?.frequency.setTargetAtTime(95 + r * 55 + thr * 25, now, 0.08);
    this.subGain?.gain.setTargetAtTime(0.065 + thr * 0.055 + r * 0.025, now, 0.08);

    this.growlA?.frequency.setTargetAtTime(subFreq * 1.5, now, 0.08);
    this.growlB?.frequency.setTargetAtTime(subFreq * 2.0, now, 0.08);
    this.growlFilter?.frequency.setTargetAtTime(140 + r * 110 + thr * 45, now, 0.08);
    this.growlGain?.gain.setTargetAtTime(0.008 + thr * 0.015 + r * 0.008, now, 0.08);

    // Exhaust overrun pop when lifting throttle at high RPM
    if (this.prevThrottle > 0.65 && thr < 0.2 && r > 0.55 && now - this.lastPopAt > 0.22) {
      this.lastPopAt = now;
      this.playExhaustPop();
    }
    this.prevThrottle = thr;

    this.screechGain?.gain.setTargetAtTime(Math.max(0, Math.min(1, params.driftIntensity)) * 0.11, now, 0.04);
    this.boostGain?.gain.setTargetAtTime(params.nitroActive ? 0.16 : 0, now, 0.05);
  }

  private playExhaustPop(): void {
    if (!this.ctx || !this.masterGain || !this.pinkBuf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.exponentialRampToValueAtTime(110, now + 0.075);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.09);
  }

  // SLOT 1 — VULCAN: 110 Hz -> 40 Hz mechanical bass thump + bandpass gunfire crack
  public playVulcanShot(isEnemy = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    if (!isEnemy && now - this.lastVulcanAt < 0.052) return;
    if (!isEnemy) this.lastVulcanAt = now;

    const vol = isEnemy ? 0.42 : 1.0;

    // Punchy mechanical bass thump (110 Hz -> 40 Hz)
    const kick = this.ctx.createOscillator();
    kick.type = 'triangle';
    kick.frequency.setValueAtTime(isEnemy ? 98 : 112 + Math.random() * 14, now);
    kick.frequency.exponentialRampToValueAtTime(40, now + 0.068);
    const kg = this.ctx.createGain();
    kg.gain.setValueAtTime(0.28 * vol, now);
    kg.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    kick.connect(kg);
    kg.connect(this.masterGain);
    kick.start(now);
    kick.stop(now + 0.078);

    // Metallic bandpass gunfire crack
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (isEnemy ? 980 : 1620) + Math.random() * 280;
    bp.Q.value = 1.9;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.18 * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    crack.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.055);
  }

  // SLOT 2 — MISSILE: High-pressure filtered pink-noise launch whoosh
  public playMissileLaunch(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.pinkBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(1650, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(520, now + 0.42);
    bp.Q.value = 0.85;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.36, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.48);

    // Ignition thump
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(115, now);
    thump.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.28, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.19);
  }

  // Massive 38 Hz sub-bass chest-thump detonation + crumbling rumble tail
  public playExplosion(heavy = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.pinkBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const dur = heavy ? 1.15 : 0.68;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(heavy ? 68 : 82, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + dur * 0.65);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(heavy ? 0.58 : 0.44, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.72);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + dur * 0.75);

    const rumble = this.ctx.createBufferSource();
    rumble.buffer = this.pinkBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(heavy ? 980 : 760, now);
    lp.frequency.exponentialRampToValueAtTime(85, now + dur);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(heavy ? 0.48 : 0.34, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + dur);
    rumble.connect(lp);
    lp.connect(rg);
    rg.connect(this.masterGain);
    rumble.start(now);
    rumble.stop(now + dur + 0.04);
  }

  // SLOT 3 — THERMAL LASER: Aggressive distorted plasma hum + sizzling contact sear
  public updateThermalLaser(active: boolean, hittingSurface: boolean): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const humT = active ? 0.19 : 0;
    const searT = active && hittingSurface ? 0.21 : active ? 0.05 : 0;
    this.laserHumGain?.gain.setTargetAtTime(humT, now, 0.03);
    this.laserHumOsc?.frequency.setTargetAtTime(hittingSurface ? 94 + Math.random() * 14 : 74, now, 0.025);
    this.laserSearFilter?.frequency.setTargetAtTime(hittingSurface ? 4800 + Math.random() * 900 : 2800, now, 0.03);
    this.laserSearGain?.gain.setTargetAtTime(searT, now, 0.025);
  }

  // SLOT 4 — ELECTRIC SHOCK: Heavy 60 Hz transformer buzz + whip-crack lightning snap
  public playShockArc(isChain = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const vol = isChain ? 0.55 : 1.0;

    // 60 Hz distorted transformer buzz
    const buzz = this.ctx.createOscillator();
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(60, now);
    buzz.frequency.linearRampToValueAtTime(52, now + 0.24);
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.clipCurve;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 620;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.28 * vol, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    buzz.connect(shaper);
    shaper.connect(lp);
    lp.connect(bg);
    bg.connect(this.masterGain);
    buzz.start(now);
    buzz.stop(now + 0.28);

    // Whip-crack lightning snap
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.whiteBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3400, now);
    hp.frequency.exponentialRampToValueAtTime(900, now + 0.12);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.32 * vol, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    snap.connect(hp);
    hp.connect(sg);
    sg.connect(this.masterGain);
    snap.start(now);
    snap.stop(now + 0.14);
  }

  // Descending electrical power-down groan during building blackouts
  public playBuildingBlackout(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.85);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, now);
    lp.frequency.exponentialRampToValueAtTime(80, now + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.92);
  }

  // Deep groaning steel & concrete fracture roar during Stage 1 structural tilt
  public playBuildingGroan(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.pinkBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.95);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.1);
  }

  // Colossal sub-bass concrete collapse & rumble crash
  public playBuildingCollapse(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.pinkBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const rumble = this.ctx.createBufferSource();
    rumble.buffer = this.pinkBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(640, now);
    lp.frequency.exponentialRampToValueAtTime(58, now + 1.65);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.55, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 1.75);
    rumble.connect(lp);
    lp.connect(rg);
    rg.connect(this.masterGain);
    rumble.start(now);
    rumble.stop(now + 1.8);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(54, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 1.35);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.62, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 1.5);
  }

  // Metallic hydraulic ram CLUNK when robotic reload arm locks a rocket pair into tubes
  public playReloadClunk(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(240, now);
    thud.frequency.exponentialRampToValueAtTime(72, now + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thud.connect(g);
    g.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.11);

    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2600;
    bp.Q.value = 1.6;
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.09, now + 0.03);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    hiss.connect(bp);
    bp.connect(hg);
    hg.connect(this.masterGain);
    hiss.start(now + 0.03);
    hiss.stop(now + 0.18);
  }

  // Multi-grain high-frequency tinkling glass shatter
  public playGlassShatter(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    if (now - this.lastShatterAt < 0.1) return;
    this.lastShatterAt = now;

    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.032 + Math.random() * 0.018;
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3400 + Math.random() * 4200;
      bp.Q.value = 6.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.08);
    }
  }

  // Sharp rubber tire blowout pop
  public playTireBurst(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.pinkBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const pop = this.ctx.createBufferSource();
    pop.buffer = this.pinkBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, now);
    bp.frequency.exponentialRampToValueAtTime(160, now + 0.18);
    bp.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    pop.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    pop.start(now);
    pop.stop(now + 0.22);
  }

  // Scraping metal rim grind intensity (0..1)
  public updateRimGrind(intensity: number): void {
    if (!this.initialized || !this.ctx) return;
    this.rimGrindGain?.gain.setTargetAtTime(Math.max(0, Math.min(1, intensity)) * 0.11, this.ctx.currentTime, 0.05);
  }

  // Crisp 18 ms high-mid hit-marker tick on every landed hit
  public playHitMarker(isCrit = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHitTickAt < 0.035) return;
    this.lastHitTickAt = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = isCrit ? 3200 : 2100;
    bp.Q.value = 5.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isCrit ? 0.22 : 0.13, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.019);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.022);
  }

  public playGuardrailHit(strength: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.pinkBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const s = Math.max(0.15, Math.min(1, strength));
    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(98, now);
    thump.frequency.exponentialRampToValueAtTime(30, now + 0.15);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.32 * s, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.18);

    const scrape = this.ctx.createBufferSource();
    scrape.buffer = this.pinkBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.16 * s, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    scrape.connect(bp);
    bp.connect(sg);
    sg.connect(this.masterGain);
    scrape.start(now);
    scrape.stop(now + 0.2);
  }

  public playCorePickup(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const th = this.ctx.createOscillator();
    th.type = 'triangle';
    th.frequency.setValueAtTime(320, now);
    th.frequency.exponentialRampToValueAtTime(640, now + 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    th.connect(g);
    g.connect(this.masterGain);
    th.start(now);
    th.stop(now + 0.15);
  }

  public playEnemyTelegraph(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.65);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 880;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  // Mechanical weapon bay deploy servo whir + heavy steel lock clunk
  public playWeaponDeploy(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;

    const servo = this.ctx.createOscillator();
    servo.type = 'sawtooth';
    servo.frequency.setValueAtTime(160, now);
    servo.frequency.exponentialRampToValueAtTime(340, now + 0.16);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 540;
    lp.Q.value = 2.0;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.09, now + 0.04);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    servo.connect(lp);
    lp.connect(sg);
    sg.connect(this.masterGain);
    servo.start(now);
    servo.stop(now + 0.22);

    // Metallic clunk latch at end of servo travel
    const t = now + 0.15;
    const clunk = this.ctx.createOscillator();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(185, t);
    clunk.frequency.exponentialRampToValueAtTime(52, t + 0.065);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.24, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    clunk.connect(cg);
    cg.connect(this.masterGain);
    clunk.start(t);
    clunk.stop(t + 0.08);
  }

  // Rising plasma rail-cannon power-up whine
  public playLaserPowerUp(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.31);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  // Soft metallic brass shell clatter on Vulcan fire
  public playBrassShell(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime + 0.04 + Math.random() * 0.05;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 5800 + Math.random() * 1400;
    bp.Q.value = 8.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.03);
  }

  // Heavy metallic crunch when enemy hits player armor HP
  public playPlayerArmorHit(heavy = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.pinkBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;

    const thump = this.ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(heavy ? 128 : 148, now);
    thump.frequency.exponentialRampToValueAtTime(34, now + 0.14);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(heavy ? 0.38 : 0.25, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.17);

    const crunch = this.ctx.createBufferSource();
    crunch.buffer = this.pinkBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 1.2;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(heavy ? 0.28 : 0.18, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    crunch.connect(bp);
    bp.connect(cg);
    cg.connect(this.masterGain);
    crunch.start(now);
    crunch.stop(now + 0.12);
  }

  // Crisp cyan shield deflection ping
  public playShieldAbsorb(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(840 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.085);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  // Shattering alarm when player shield drops to 0
  public playShieldBreak(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const drop = this.ctx.createOscillator();
    drop.type = 'sawtooth';
    drop.frequency.setValueAtTime(680, now);
    drop.frequency.exponentialRampToValueAtTime(95, now + 0.34);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    const dg = this.ctx.createGain();
    dg.gain.setValueAtTime(0.24, now);
    dg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    drop.connect(lp);
    lp.connect(dg);
    dg.connect(this.masterGain);
    drop.start(now);
    drop.stop(now + 0.4);

    const glass = this.ctx.createBufferSource();
    glass.buffer = this.whiteBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const gg = this.ctx.createGain();
    gg.gain.setValueAtTime(0.18, now);
    gg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    glass.connect(hp);
    hp.connect(gg);
    gg.connect(this.masterGain);
    glass.start(now);
    glass.stop(now + 0.24);
  }

  private lastBeatStep = -1;

  // Punchy 130 BPM multi-layered dark-cyber action score (ZERO monotonous 1-note heartbeat!)
  // Rhythmic bassline + industrial kick/snare + crisp metallic hi-hat + slow-mo low-pass dip
  public updateCinematicScore(t: number, timeScale: number, muted: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || muted) return;
    if (this.masterGain.gain.value < 0.01) return;
    // 130 BPM = 2.1667 beats/sec -> 16th-note grid = 4.3333 eighth-notes/sec
    const stepIdx = Math.floor(t * 4.3333);
    if (stepIdx === this.lastBeatStep) return;
    this.lastBeatStep = stepIdx;

    const now = this.ctx.currentTime;
    const step16 = ((stepIdx % 16) + 16) % 16;
    const bar = Math.floor(stepIdx / 16) % 4;
    const slowMo = timeScale < 0.7;

    // Act 2 dynamic mix: 60-79s tight tension pulse, 79-96s quiet repair bed, 96-120s full 130 BPM combat
    const inRepairCalm = t >= 79.0 && t < 95.0;
    const inTension = t >= 60.0 && t < 79.0;
    const mixGain = inRepairCalm ? 0.35 : inTension ? 0.72 : 1.0;

    // 4-bar minor driving synth-bass progression (D1, F1, C1, Bb0 / A0)
    const bassRoots = [36.71, 43.65, 32.7, 29.14];
    const rootHz = bassRoots[bar];
    const arpFreq = step16 % 4 === 2 ? rootHz * 2 : step16 === 14 ? rootHz * 1.5 : rootHz;

    // Driving dark-cyber bassline on pulsing eighth-notes
    if (step16 % 2 === 0 || step16 === 11 || step16 === 15) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(arpFreq, now);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(slowMo || inRepairCalm ? 140 : step16 % 4 === 0 ? 520 : 340, now);
      lp.frequency.exponentialRampToValueAtTime(slowMo ? 70 : 120, now + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime((slowMo ? 0.09 : 0.12) * mixGain, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    // Subtle plasma welding crackle pulses during Shot 9B (84..91.5s)
    if (this.whiteBuf && t >= 84.0 && t < 91.5 && step16 % 2 === 0) {
      const sp = this.ctx.createBufferSource();
      sp.buffer = this.whiteBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3800 + Math.random() * 2400;
      bp.Q.value = 3.2;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.09, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      sp.connect(bp);
      bp.connect(sg);
      sg.connect(this.masterGain);
      sp.start(now);
      sp.stop(now + 0.1);
    }

    // Punchy industrial kick on steps 0, 4, 8, 12 (and syncopated 10)
    if (step16 === 0 || step16 === 4 || step16 === 8 || step16 === 10 || step16 === 12) {
      const kick = this.ctx.createOscillator();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(slowMo ? 95 : 138, now);
      kick.frequency.exponentialRampToValueAtTime(34, now + 0.13);
      const kg = this.ctx.createGain();
      kg.gain.setValueAtTime(slowMo ? 0.16 : 0.24, now);
      kg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      kick.connect(kg);
      kg.connect(this.masterGain);
      kick.start(now);
      kick.stop(now + 0.19);
    }

    // Crisp industrial snare/clap on backbeats 4 and 12
    if (this.whiteBuf && !slowMo && (step16 === 4 || step16 === 12)) {
      const snare = this.ctx.createBufferSource();
      snare.buffer = this.whiteBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1850;
      bp.Q.value = 1.1;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.11, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      snare.connect(bp);
      bp.connect(sg);
      sg.connect(this.masterGain);
      snare.start(now);
      snare.stop(now + 0.13);
    }

    // Tight metallic hi-hat ticks on off-steps
    if (this.whiteBuf && !slowMo && step16 % 2 === 1) {
      const hat = this.ctx.createBufferSource();
      hat.buffer = this.whiteBuf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6200;
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.032, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
      hat.connect(hp);
      hp.connect(hg);
      hg.connect(this.masterGain);
      hat.start(now);
      hat.stop(now + 0.045);
    }
  }

  // Massive orchestral-synth brass hits & combat foley cues synced to ACT 1 & ACT 2 shots
  public playCinematicHit(
    kind:
      | 'smash'
      | 'railgun'
      | 'shield_break'
      | 'morph'
      | 'distant_boom'
      | 'servo'
      | 'weld'
      | 'restore_chime'
      | 'v12_rev'
      | 'lightning'
  ): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;

    if (kind === 'smash' || kind === 'railgun') {
      [36.71, 55.0, 73.42].forEach((freq, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * (kind === 'railgun' ? 1.12 : 1.0), now);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 1.15);
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(kind === 'railgun' ? 1800 : 1200, now);
        lp.frequency.exponentialRampToValueAtTime(160, now + 1.15);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(idx === 0 ? 0.22 : 0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
        osc.connect(lp);
        lp.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 1.3);
      });
      this.playExplosion(true);
    } else if (kind === 'distant_boom') {
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(62, now);
      sub.frequency.exponentialRampToValueAtTime(28, now + 0.55);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      sub.connect(g);
      g.connect(this.masterGain);
      sub.start(now);
      sub.stop(now + 0.62);
    } else if (kind === 'morph' || kind === 'servo') {
      const osc = this.ctx.createOscillator();
      osc.type = kind === 'servo' ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(kind === 'servo' ? 240 : 320, now);
      osc.frequency.exponentialRampToValueAtTime(kind === 'servo' ? 680 : 980, now + 0.24);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = kind === 'servo' ? 920 : 1200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (kind === 'weld') {
      this.playShockArc(true);
    } else if (kind === 'restore_chime') {
      [523.25, 659.25, 783.99, 1046.5].forEach((hz, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const t0 = now + idx * 0.08;
        const o = this.ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(hz, t0);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
        o.connect(g);
        g.connect(this.masterGain);
        o.start(t0);
        o.stop(t0 + 0.48);
      });
    } else if (kind === 'v12_rev') {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(68, now);
      o.frequency.exponentialRampToValueAtTime(210, now + 0.48);
      o.frequency.exponentialRampToValueAtTime(92, now + 0.9);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(920, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      o.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      o.start(now);
      o.stop(now + 0.98);
    } else if (kind === 'lightning') {
      this.playShockArc(false);
    } else {
      this.playExplosion(false);
      if (this.whiteBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.whiteBuf;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 3400;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        src.connect(hp);
        hp.connect(g);
        g.connect(this.masterGain);
        src.start(now);
        src.stop(now + 0.38);
      }
    }
  }

  public playShieldPing(): void {
    this.playShieldAbsorb();
  }

  public playPortalCrack(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.whiteBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const snap = this.ctx.createBufferSource();
    snap.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.34);
    bp.Q.value = 1.6;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.32, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    snap.connect(bp);
    bp.connect(sg);
    sg.connect(this.masterGain);
    snap.start(now);
    snap.stop(now + 0.4);

    const rise = this.ctx.createOscillator();
    rise.type = 'sawtooth';
    rise.frequency.setValueAtTime(92, now);
    rise.frequency.exponentialRampToValueAtTime(420, now + 0.42);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1200;
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.14, now);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    rise.connect(lp);
    lp.connect(rg);
    rg.connect(this.masterGain);
    rise.start(now);
    rise.stop(now + 0.48);
  }

  public playPortalBreachWhoosh(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.pinkBuf) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.55, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.6);

    const whoosh = this.ctx.createBufferSource();
    whoosh.buffer = this.pinkBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(1800, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(140, now + 0.56);
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.42, now);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    whoosh.connect(bp);
    bp.connect(wg);
    wg.connect(this.masterGain);
    whoosh.start(now);
    whoosh.stop(now + 0.6);
  }

  public playRepairScan(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playHatchClunk(): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    if (this.masterGain.gain.value < 0.01) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(160, now);
    o.frequency.exponentialRampToValueAtTime(46, now + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.1);
  }

  public getRecordingAudioStream(): MediaStream | null {
    try {
      if (!this.ctx || !this.masterGain) return null;
      const dest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(dest);
      return dest.stream;
    } catch {
      return null;
    }
  }

  public dispose(): void {
    try {
      this.screechSrc?.stop();
      this.boostSrc?.stop();
      this.subOsc?.stop();
      this.growlA?.stop();
      this.growlB?.stop();
      this.laserHumOsc?.stop();
      this.laserSearSrc?.stop();
      this.rimGrindSrc?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}

export const audioEngine = new WarlordAudioEngine();
