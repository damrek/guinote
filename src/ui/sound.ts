/* ==========================================================================
   sound.ts · Sounds synthesized with WebAudio (no files, no dependencies)
   ==========================================================================
   Every cue is built from oscillators and filtered noise, and all of them go
   through a master gain followed by a limiter: one volume for the whole table,
   and overlapping cues can never clip. The gains inside each cue are relative
   peaks, so LEVEL scales the entire palette at once.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  /* Peak amplitude of a full-scale cue; the master volume scales it down. */
  const LEVEL = 0.55;

  class Sound {
    /* The master node: a gain in the normal path, the destination as a
       fallback when the limiter cannot be built. */
    declare enabled: boolean;
    declare ctx: AudioContext | null;
    declare master: (AudioNode & { gain?: AudioParam }) | null;
    declare noise: AudioBuffer | null;
    declare volume: number;

    constructor() {
      this.enabled = false;
      this.ctx = null;
      this.master = null;
      this.noise = null;
      this.volume = 0.7;
    }

    /**
     * The AudioContext is created only from a user gesture (the sound toggle or
     * the volume slider), which is what browsers require before audio can play.
     */
    setEnabled(on: boolean) {
      this.enabled = !!on;
      if (this.enabled) this.ensure();
    }

    /** User volume, 0-100, as stored in the options. */
    setVolume(value: number) {
      const clamped = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
      this.volume = clamped / 100;
      if (this.master && this.master.gain) {
        try {
          this.master.gain.value = this.volume;
        } catch (error) {
          /* No audio available: the table carries on as usual. */
        }
      }
    }

    ensure(): AudioContext | null {
      if (!this.ctx) {
        const Ctor = window.AudioContext || (window as any).webkitAudioContext;
        if (!Ctor) return null;
        try {
          this.ctx = new Ctor();
        } catch (error) {
          this.ctx = null;
          return null;
        }
        try {
          /* The limiter keeps simultaneous cues from clipping. */
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.value = -18;
          comp.knee.value = 24;
          comp.ratio.value = 8;
          comp.connect(this.ctx.destination);
          const gain = this.ctx.createGain();
          gain.gain.value = this.volume;
          gain.connect(comp);
          this.master = gain;
        } catch (error) {
          this.master = this.ctx.destination;
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        try {
          this.ctx.resume();
        } catch (error) {
          /* No audio available: the table carries on as usual. */
        }
      }
      return this.ctx;
    }

    /** One tone with an envelope to avoid clicks; `rel` scales the peak. */
    tone(options: Guinote.ToneOptions) {
      const ctx = this.ensure();
      if (!ctx || !this.master) return;
      const start = ctx.currentTime + (options.delay || 0);
      const rel = options.rel === undefined ? 0.6 : options.rel;
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = options.type || "sine";
        osc.frequency.setValueAtTime(options.freq, start);
        if (options.glideTo) {
          osc.frequency.exponentialRampToValueAtTime(
            options.glideTo,
            start + (options.glideTime || options.dur),
          );
        }
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(LEVEL * rel, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + options.dur);
        osc.connect(gain);
        gain.connect(this.master);
        osc.start(start);
        osc.stop(start + options.dur + 0.03);
      } catch (error) {
        /* Never let a sound break the game. */
      }
    }

    /** A short burst of filtered white noise. */
    burst(options: Guinote.BurstOptions) {
      const ctx = this.ensure();
      if (!ctx || !this.master) return;
      if (!this.noise) {
        this.noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const start = ctx.currentTime + (options.delay || 0);
      const rel = options.rel === undefined ? 0.6 : options.rel;
      try {
        const src = ctx.createBufferSource();
        src.buffer = this.noise;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = options.band || 1000;
        filter.Q.value = options.q === undefined ? 1 : options.q;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(LEVEL * rel, start + (options.attack || 0.004));
        gain.gain.exponentialRampToValueAtTime(0.0001, start + options.dur);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.master);
        src.start(start);
        src.stop(start + options.dur + 0.03);
      } catch (error) {
        /* Never let a sound break the game. */
      }
    }

    play(name: string) {
      if (!this.enabled) return;
      switch (name) {
        /* A card lands on the felt: a snap of noise over a low thump. */
        case "card":
          this.burst({ dur: 0.05, rel: 0.85, band: 1900, q: 0.9 });
          this.tone({ freq: 95, glideTo: 55, glideTime: 0.09, dur: 0.09, rel: 0.8 });
          break;
        /* The illegal card: a low double buzz. */
        case "invalid":
          this.tone({ freq: 130, dur: 0.06, type: "square", rel: 0.5 });
          this.tone({ freq: 123, dur: 0.07, type: "square", rel: 0.5, delay: 0.09 });
          break;
        /* A cante: two bell strikes, each with an octave partial. */
        case "declaration":
          [660, 990].forEach((freq, index) => {
            this.tone({ freq, dur: 0.26, rel: 0.6, delay: index * 0.1 });
            this.tone({ freq: freq * 2, dur: 0.18, rel: 0.15, delay: index * 0.1 });
          });
          break;
        case "trickUs":
          this.tone({ freq: 392, dur: 0.08, rel: 0.6 });
          this.tone({ freq: 587, dur: 0.12, rel: 0.6, delay: 0.07 });
          this.tone({ freq: 880, dur: 0.1, rel: 0.2, delay: 0.12 });
          break;
        case "trickThem":
          this.tone({ freq: 311, dur: 0.09, rel: 0.55, type: "triangle" });
          this.tone({ freq: 220, dur: 0.15, rel: 0.5, type: "triangle", delay: 0.08 });
          break;
        /* A stone lands on the scoreboard: a wooden clack and a warm note. */
        case "stone":
          this.burst({ dur: 0.05, rel: 0.7, band: 750, q: 2 });
          this.tone({ freq: 170, dur: 0.12, type: "triangle", rel: 0.55 });
          this.tone({ freq: 523, dur: 0.22, rel: 0.35, delay: 0.06 });
          break;
        case "win":
          [523, 659, 784, 1046].forEach((freq, index) => {
            this.tone({ freq, dur: 0.15, rel: 0.55, delay: index * 0.09 });
          });
          [523, 659, 784].forEach((freq) => {
            this.tone({ freq, dur: 0.5, rel: 0.3, delay: 0.36 });
          });
          this.burst({ dur: 0.5, rel: 0.12, band: 6000, q: 0.5, delay: 0.36, attack: 0.2 });
          break;
        case "lose":
          [392, 330, 262].forEach((freq, index) => {
            this.tone({ freq, dur: 0.18, rel: 0.5, delay: index * 0.11 });
          });
          this.tone({ freq: 131, dur: 0.4, rel: 0.4, delay: 0.33 });
          break;
        /* The riffle of a fresh deal. */
        case "deal":
          [0, 0.04, 0.075, 0.105, 0.13, 0.155, 0.175, 0.19].forEach((delay, index) => {
            this.burst({ dur: 0.035, rel: 0.5 - 0.03 * index, band: 2300, q: 1.2, delay });
          });
          break;
        /* It is your play: a soft two-note marimba. */
        case "turn":
          this.tone({ freq: 523, dur: 0.12, rel: 0.35 });
          this.tone({ freq: 659, dur: 0.16, rel: 0.35, delay: 0.09 });
          break;
        /* The deck is empty and the arrastre begins: a low swell, two knocks. */
        case "arrastre":
          this.tone({
            freq: 98,
            dur: 0.5,
            type: "sawtooth",
            rel: 0.3,
            glideTo: 82,
            glideTime: 0.5,
          });
          this.burst({ dur: 0.06, rel: 0.5, band: 320, q: 2, delay: 0.08 });
          this.burst({ dur: 0.06, rel: 0.5, band: 320, q: 2, delay: 0.2 });
          break;
        /* A chat line arrives from another seat. */
        case "chat":
          this.tone({ freq: 880, dur: 0.05, rel: 0.3 });
          this.tone({ freq: 1174, dur: 0.06, rel: 0.2, delay: 0.04 });
          break;
        default:
          break;
      }
    }

    /** Auditions a card, a won trick and a cante at the current volume. */
    playTest() {
      if (!this.enabled) return;
      this.play("card");
      window.setTimeout(() => this.play("trickUs"), 420);
      window.setTimeout(() => this.play("declaration"), 900);
    }
  }

  G.Sound = Sound;
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
