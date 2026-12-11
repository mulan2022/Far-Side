/**
 * Procedural Web Audio Horror Soundscape Engine for Sector B-09:
 * - Shared 28m metallic space-station cavern convolution reverb bus
 * - Proximity Depressurized haunting audio: continuous stereo-panned vacuum howl + elusive formant whispers
 * - Realistic steel-deck footsteps synced to walk / jog / crouch stealth movement
 * - Rare unpredictable distant space-station echoes (hull groans, phantom steps, pipe taps every 24–48s)
 * - Distance-attenuated, stereo-panned & vent-muffled Kimi Orb chirps (warm up close, faint & distant far away!)
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.masterGain = null;
    this.reverbSend = null;
    this.droneGain = null;
    this.noiseBuffer = null;

    // Continuous Depressurized proximity vacuum-howl nodes
    this.howlGain = null;
    this.howlPan = null;
    this.howlFilterA = null;
    this.howlFilterB = null;

    // Live spatial tracking state updated every frame from main.js
    this.kimiDist = 1.2;
    this.kimiPan = 0;
    this.kimiInVent = false;

    // Timers for elusive whispers & rare unpredictable station echoes
    this._whisperCooldown = 1.6;
    this._echoCooldown = 18 + Math.random() * 14;
    this._stepParity = 1;
  }

  ensureStarted() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this._initAudioGraph();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    if (!this.enabled) {
      this.enabled = true;
      const now = this.ctx.currentTime;
      if (this.masterGain) this.masterGain.gain.setTargetAtTime(1.0, now, 0.15);
      if (this.droneGain) this.droneGain.gain.setTargetAtTime(0.058, now, 0.45);
    }
  }

  toggle() {
    if (!this.ctx) {
      this.ensureStarted();
      return true;
    }
    this.enabled = !this.enabled;
    const now = this.ctx.currentTime;
    if (this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume();
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 1.0 : 0.0, now, 0.18);
    }
    if (this.droneGain) {
      this.droneGain.gain.setTargetAtTime(this.enabled ? 0.058 : 0.0, now, 0.3);
    }
    return this.enabled;
  }

  _initAudioGraph() {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.setValueAtTime(0.0, now);
    this.masterGain.connect(ctx.destination);

    // 1. Reusable 4-second soft pink-tinted noise buffer for wind howl, whispers & footsteps
    const sr = ctx.sampleRate;
    const len = sr * 4;
    const nBuf = ctx.createBuffer(1, len, sr);
    const nd = nBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      nd[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.6));
    }
    this.noiseBuffer = nBuf;

    // 2. Metallic 28m Space-Station Cathedral Convolution Reverb Bus
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.42;

    const irLen = Math.floor(sr * 2.4);
    const irBuf = ctx.createBuffer(2, irLen, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = irBuf.getChannelData(ch);
      for (let i = 0; i < irLen; i++) {
        const t = i / irLen;
        const decay = Math.pow(1 - t, 2.8);
        // Add subtle early steel bulkhead slapbacks around 38ms & 88ms
        let sample = (Math.random() * 2 - 1) * decay * 0.55;
        if (i === Math.floor(sr * (0.036 + ch * 0.005))) sample += 0.35;
        if (i === Math.floor(sr * (0.086 + ch * 0.008))) sample += 0.22;
        d[i] = sample;
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = irBuf;
    const revLowpass = ctx.createBiquadFilter();
    revLowpass.type = 'lowpass';
    revLowpass.frequency.value = 2100;

    this.reverbSend.connect(convolver);
    convolver.connect(revLowpass);
    revLowpass.connect(this.masterGain);

    this._startAmbientDrone();
    this._startVacuumHowlLayer();
  }

  _makePanner(panValue = 0) {
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, panValue));
      return p;
    }
    const g = this.ctx.createGain();
    g.pan = { value: 0, setTargetAtTime() {} };
    return g;
  }

  _startAmbientDrone() {
    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    this.droneGain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(36.5, now);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(55.0, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(118, now);

    this.droneGain.gain.setValueAtTime(0.0, now);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(this.droneGain);
    this.droneGain.connect(this.masterGain);

    osc1.start();
    osc2.start();
  }

  /**
   * Continuous cold vacuum-howl loop modulated in stereo & gain by proximity to the invisible Depressurized!
   */
  _startVacuumHowlLayer() {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    // Dual narrow resonant wind bands swept slowly by unsynced LFOs (chilling hull-breach vacuum howl!)
    const fA = ctx.createBiquadFilter();
    fA.type = 'bandpass';
    fA.frequency.setValueAtTime(340, now);
    fA.Q.value = 4.6;

    const fB = ctx.createBiquadFilter();
    fB.type = 'bandpass';
    fB.frequency.setValueAtTime(145, now);
    fB.Q.value = 3.2;

    const lfoA = ctx.createOscillator();
    const lfoAGain = ctx.createGain();
    lfoA.frequency.value = 0.16;
    lfoAGain.gain.value = 145;
    lfoA.connect(lfoAGain);
    lfoAGain.connect(fA.frequency);

    const lfoB = ctx.createOscillator();
    const lfoBGain = ctx.createGain();
    lfoB.frequency.value = 0.095;
    lfoBGain.gain.value = 48;
    lfoB.connect(lfoBGain);
    lfoBGain.connect(fB.frequency);

    this.howlGain = ctx.createGain();
    this.howlGain.gain.setValueAtTime(0.0, now);

    this.howlPan = this._makePanner(0);

    src.connect(fA);
    src.connect(fB);
    fA.connect(this.howlGain);
    fB.connect(this.howlGain);
    this.howlGain.connect(this.howlPan);
    this.howlPan.connect(this.masterGain);
    this.howlPan.connect(this.reverbSend);

    this.howlFilterA = fA;
    this.howlFilterB = fB;

    src.start(now);
    lfoA.start(now);
    lfoB.start(now);
  }

  /**
   * Per-frame spatial audio update called from main.js render loop:
   * - Smoothly scales Depressurized vacuum howl & elusive whispers by distance & stereo pan
   * - Updates live 3D Kimi distance/pan/vent state for distance-attenuated chirps
   * - Schedules rare unpredictable distant space-station echoes (every 24–48s)
   */
  updateSpatialAudio(dt, { creatureDist = 99, creaturePan = 0, creatureState = 'patrol', kimiDist = 1.2, kimiPan = 0, kimiInVent = false, paused = false } = {}) {
    this.kimiDist = kimiDist;
    this.kimiPan = kimiPan;
    this.kimiInVent = kimiInVent;

    if (!this.enabled || !this.ctx || paused) {
      if (this.howlGain && this.ctx) {
        this.howlGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.25);
      }
      return;
    }

    const now = this.ctx.currentTime;

    // 1. Depressurized Proximity Vacuum Howl ("呼啸声")
    // Silent past 10.5m; creeping cold draft at 5–9m; chilling howl below 4.5m!
    const rawProx = Math.max(0, Math.min(1, (10.5 - creatureDist) / 8.8));
    const prox = rawProx * rawProx;
    const aggroBoost =
      creatureState === 'windup' || creatureState === 'creeping'
        ? 1.55
        : creatureState === 'approach'
          ? 1.28
          : 1.0;

    if (this.howlGain) {
      const targetHowl = Math.min(0.22, prox * 0.135 * aggroBoost);
      this.howlGain.gain.setTargetAtTime(targetHowl, now, 0.22);
    }
    if (this.howlPan?.pan?.setTargetAtTime) {
      this.howlPan.pan.setTargetAtTime(Math.max(-0.88, Math.min(0.88, creaturePan)), now, 0.12);
    }
    if (this.howlFilterA) {
      this.howlFilterA.frequency.setTargetAtTime(280 + prox * 260, now, 0.35);
    }

    // 2. Elusive Ghostly Formant Whispers ("若有若无的窃窃私语声") when within 9.0m of Depressurized
    if (creatureDist < 9.0) {
      this._whisperCooldown -= dt;
      if (this._whisperCooldown <= 0) {
        const whisperStrength = Math.max(0.12, Math.min(1.0, (9.0 - creatureDist) / 7.2));
        this._playGhostlyWhisper(whisperStrength * aggroBoost, creaturePan);
        // Irregular eerie rhythm so it feels uncanny and alive, never mechanical
        this._whisperCooldown = (1.65 - whisperStrength * 0.75) + Math.random() * 2.4;
      }
    } else {
      this._whisperCooldown = Math.min(this._whisperCooldown, 1.4);
    }

    // 3. Rare Unpredictable Distant Space-Station Echoes (24–48s interval — sparse so it genuinely startles!)
    this._echoCooldown -= dt;
    if (this._echoCooldown <= 0) {
      this._playDistantStationEcho();
      this._echoCooldown = 24 + Math.random() * 24;
    }
  }

  /**
   * Synthesizes a hushed, breathy, multi-formant phantom whisper phrase drifting across stereo headphones!
   */
  _playGhostlyWhisper(strength, basePan = 0) {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const syllables = 3 + Math.floor(Math.random() * 3); // 3–5 eerie hushed syllables
    let cursor = now + 0.02;

    // Slight phantom stereo drift around the creature's actual direction
    const driftPan = Math.max(-0.92, Math.min(0.92, basePan + (Math.random() - 0.5) * 0.45));
    const panner = this._makePanner(driftPan);
    panner.connect(this.masterGain);
    panner.connect(this.reverbSend);

    // Classic whispered vocal-tract formant sets (unvoiced "shh / hhh / thh / sss" vowels)
    const formants = [
      [520, 1680, 2950],
      [680, 2100, 3300],
      [440, 1420, 2750],
      [600, 1920, 3150],
    ];

    for (let s = 0; s < syllables; s++) {
      const dur = 0.14 + Math.random() * 0.22;
      const gap = 0.04 + Math.random() * 0.13;
      const fSet = formants[Math.floor(Math.random() * formants.length)];

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const offset = Math.random() * 3.0;

      const env = ctx.createGain();
      const peak = Math.min(0.068, (0.014 + strength * 0.042) * (0.7 + Math.random() * 0.55));
      env.gain.setValueAtTime(0.0001, cursor);
      env.gain.linearRampToValueAtTime(peak, cursor + dur * 0.35);
      env.gain.exponentialRampToValueAtTime(0.0001, cursor + dur);

      // Parallel 3-formant vocal-tract resonator bank
      for (let i = 0; i < 3; i++) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(fSet[i] * (0.92 + Math.random() * 0.16), cursor);
        bp.frequency.exponentialRampToValueAtTime(fSet[i] * (0.88 + Math.random() * 0.22), cursor + dur);
        bp.Q.value = i === 0 ? 5.2 : i === 1 ? 7.0 : 8.5;

        const fGain = ctx.createGain();
        fGain.gain.value = i === 0 ? 0.65 : i === 1 ? 0.9 : 0.45;

        src.connect(bp);
        bp.connect(fGain);
        fGain.connect(env);
      }

      env.connect(panner);
      src.start(cursor, offset, dur + 0.02);
      cursor += dur + gap;
    }
  }

  /**
   * Protagonist metal-deck boot footsteps ('walk' | 'jog' | 'crouch') with subtle cathedral reverb!
   */
  playFootstep(mode = 'walk') {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const isCrouch = mode === 'crouch';
    const isJog = mode === 'jog';
    const vol = isCrouch ? 0.024 : isJog ? 0.072 : 0.046;
    const pitchJitter = 0.93 + Math.random() * 0.14;

    this._stepParity *= -1;
    const panner = this._makePanner(this._stepParity * 0.07);
    panner.connect(this.masterGain);

    // Subtle deck reverb tail (quiet when crouching, more resonant when jogging!)
    const revTap = ctx.createGain();
    revTap.gain.value = isCrouch ? 0.12 : isJog ? 0.36 : 0.24;
    panner.connect(revTap);
    revTap.connect(this.reverbSend);

    // 1. Low hollow steel deck boot thump
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime((isCrouch ? 92 : 124) * pitchJitter, now);
    thud.frequency.exponentialRampToValueAtTime(42 * pitchJitter, now + 0.075);
    thudGain.gain.setValueAtTime(vol * 0.9, now);
    thudGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.085);
    thud.connect(thudGain);
    thudGain.connect(panner);
    thud.start(now);
    thud.stop(now + 0.095);

    // 2. Crisp boot sole grit / metal grate scuff burst
    const scuff = ctx.createBufferSource();
    scuff.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = (isCrouch ? 1150 : 1950) * pitchJitter;
    bp.Q.value = 1.6;
    const sGain = ctx.createGain();
    sGain.gain.setValueAtTime(vol * 0.65, now);
    sGain.gain.exponentialRampToValueAtTime(0.0005, now + (isCrouch ? 0.04 : 0.055));
    scuff.connect(bp);
    bp.connect(sGain);
    sGain.connect(panner);
    scuff.start(now, Math.random() * 3.0, 0.07);

    // 3. Faint hollow metallic floor plate ring (skipped when crouching for stealth feel!)
    if (!isCrouch) {
      const ring = ctx.createOscillator();
      const rGain = ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(385 * pitchJitter, now);
      ring.frequency.exponentialRampToValueAtTime(340 * pitchJitter, now + 0.065);
      rGain.gain.setValueAtTime(vol * 0.18, now);
      rGain.gain.exponentialRampToValueAtTime(0.0004, now + 0.072);
      ring.connect(rGain);
      rGain.connect(panner);
      ring.start(now);
      ring.stop(now + 0.08);
    }
  }

  /**
   * Rare eerie distant space-station echoes (fires sparsely every 24–48s to keep tension razor-sharp!)
   */
  _playDistantStationEcho() {
    if (!this.enabled || !this.ctx || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const side = Math.random() < 0.5 ? -1 : 1;
    const pan = side * (0.68 + Math.random() * 0.25);

    const panner = this._makePanner(pan);
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.85;
    panner.connect(this.masterGain);
    panner.connect(wetGain);
    wetGain.connect(this.reverbSend);

    const kind = Math.floor(Math.random() * 3);

    if (kind === 0) {
      // Distant massive metallic hull groan bending slowly across the 28m vault
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modG = ctx.createGain();
      const filt = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      const baseF = 68 + Math.random() * 28;
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.linearRampToValueAtTime(baseF * 0.76, now + 1.85);

      mod.frequency.value = 3.2;
      modG.gain.value = 4.5;
      mod.connect(modG);
      modG.connect(osc.frequency);

      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(240, now);
      filt.Q.value = 5.5;

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);

      osc.connect(filt);
      filt.connect(gain);
      gain.connect(panner);
      osc.start(now);
      mod.start(now);
      osc.stop(now + 2.15);
      mod.stop(now + 2.15);
    } else if (kind === 1) {
      // Phantom distant hollow metal steps far down the dark hall (2–3 fading steps!)
      const count = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        const t0 = now + i * (0.46 + Math.random() * 0.08);
        const stepOsc = ctx.createOscillator();
        const stepGain = ctx.createGain();
        const stepFilt = ctx.createBiquadFilter();
        stepOsc.type = 'triangle';
        stepOsc.frequency.setValueAtTime(260 + Math.random() * 60, t0);
        stepOsc.frequency.exponentialRampToValueAtTime(85, t0 + 0.09);
        stepFilt.type = 'lowpass';
        stepFilt.frequency.value = 620;
        const amp = 0.024 * (1 - i * 0.25);
        stepGain.gain.setValueAtTime(amp, t0);
        stepGain.gain.exponentialRampToValueAtTime(0.0002, t0 + 0.12);
        stepOsc.connect(stepFilt);
        stepFilt.connect(stepGain);
        stepGain.connect(panner);
        stepOsc.start(t0);
        stepOsc.stop(t0 + 0.14);
      }
    } else {
      // Single cold distant metallic pipe tap with long echoing decay
      for (const [f, amp] of [
        [520, 0.022],
        [890, 0.014],
        [1410, 0.008],
      ]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * (0.94 + Math.random() * 0.12), now);
        gain.gain.setValueAtTime(amp, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
        osc.connect(gain);
        gain.connect(panner);
        osc.start(now);
        osc.stop(now + 0.52);
      }
    }
  }

  /**
   * Kimi Orb electronic voice chirps — comforting & crisp nearby, naturally attenuated,
   * stereo-panned & slightly muffled when Kimi rolls far away or climbs into the overhead vent!
   */
  playKimiChirp(mood, distOverride = null, panOverride = null) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const dist = typeof distOverride === 'number' ? distOverride : this.kimiDist;
    const panVal = typeof panOverride === 'number' ? panOverride : this.kimiPan;

    // Distance attenuation: full comforting volume <= 1.6m; fades gently down to ~14% across the 28m hall!
    const distScale = Math.max(0.14, Math.min(1.0, 1.0 / (1.0 + Math.max(0, dist - 1.6) * 0.28)));
    const ventMuffle = this.kimiInVent ? 0.78 : 1.0;
    const volScale = distScale * ventMuffle;

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    const panner = this._makePanner(panVal);

    // Air absorption & overhead vent muffling as distance increases
    filter.type = 'lowpass';
    const baseCut = this.kimiInVent ? 2400 : 6200;
    filter.frequency.setValueAtTime(Math.max(1150, baseCut * (0.35 + 0.65 * distScale)), now);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterGain);

    // Farther away or inside overhead duct -> slightly more cavern echo tail!
    const revAmt = Math.min(0.55, 0.08 + (1 - distScale) * 0.42 + (this.kimiInVent ? 0.14 : 0));
    const revTap = this.ctx.createGain();
    revTap.gain.value = revAmt;
    panner.connect(revTap);
    revTap.connect(this.reverbSend);

    if (mood === 'angry') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(250, now);
      osc.frequency.linearRampToValueAtTime(160, now + 0.16);
      gain.gain.setValueAtTime(0.068 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (mood === 'scared') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(410, now + 0.14);
      gain.gain.setValueAtTime(0.058 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.18);
    } else if (mood === 'alert') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(740, now + 0.08);
      gain.gain.setValueAtTime(0.068 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (mood === 'boot') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.25);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.44);
      gain.gain.setValueAtTime(0.068 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.54);
      osc.start(now);
      osc.stop(now + 0.56);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.11);
      gain.gain.setValueAtTime(0.054 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.16);
    }
  }

  playScanPing() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.08);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playClick() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.045);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playErrorBuzz() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.linearRampToValueAtTime(95, now + 0.28);
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  playSuccessChime() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [440, 554.37, 659.25];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.09);
      gain.gain.setValueAtTime(0.055, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.09 + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.28);
    });
  }

  playAirlockRumble() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(52, now);
    osc.frequency.linearRampToValueAtTime(34, now + 1.4);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.5);
    osc.connect(gain);
    gain.connect(this.masterGain);
    gain.connect(this.reverbSend);
    osc.start(now);
    osc.stop(now + 1.55);
  }

  /**
   * Fair local diegetic audio telegraphs for the invisible Depressurized creature
   */
  playCreatureCue(kind = 'drag') {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (kind === 'windup') {
      const bufLen = Math.floor(this.ctx.sampleRate * 0.65);
      const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;

      const band = this.ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.setValueAtTime(420, now);
      band.frequency.exponentialRampToValueAtTime(1200, now + 0.45);
      band.Q.value = 2.4;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.12, now + 0.14);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.64);
      noise.connect(band);
      band.connect(nGain);
      nGain.connect(this.masterGain);
      nGain.connect(this.reverbSend);
      noise.start(now);

      const sub = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(118, now);
      sub.frequency.exponentialRampToValueAtTime(46, now + 0.55);
      sGain.gain.setValueAtTime(0.12, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      sub.connect(sGain);
      sGain.connect(this.masterGain);
      sub.start(now);
      sub.stop(now + 0.6);
      return;
    }

    if (kind === 'pulse') {
      const distScale = Math.max(0.2, Math.min(1.0, 1.0 / (1.0 + Math.max(0, this.kimiDist - 1.6) * 0.25)));
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(560, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.24);
      gain.gain.setValueAtTime(0.055 * distScale, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
      osc.connect(gain);
      gain.connect(this.masterGain);
      gain.connect(this.reverbSend);
      osc.start(now);
      osc.stop(now + 0.36);
      return;
    }

    // Subtle low dragging scrape when player nears mid-bay
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(64, now);
    osc.frequency.linearRampToValueAtTime(48, now + 0.26);
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    gain.gain.setValueAtTime(0.042, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    gain.connect(this.reverbSend);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  /** Metallic hollow pipe clang when Kimi strikes the overhead vent lure valve */
  playVentClang() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const panner = this._makePanner(this.kimiPan);
    panner.connect(this.masterGain);
    panner.connect(this.reverbSend);

    const freqs = [312, 487, 742, 1180];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 0.55);
      gain.gain.setValueAtTime(0.075 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.62 - idx * 0.08);
      osc.connect(gain);
      gain.connect(panner);
      osc.start(now);
      osc.stop(now + 0.65);
    });
  }

  /** Satisfying industrial generator spool-up when East emergency power breaker flips ON */
  playPowerUp() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.72);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, now);
    filter.frequency.exponentialRampToValueAtTime(1200, now + 0.72);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.95);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    gain.connect(this.reverbSend);
    osc.start(now);
    osc.stop(now + 1.0);
  }
}
