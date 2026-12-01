/* ==========================================================================
   sound.js · Sonidos sintetizados con WebAudio (sin archivos ni dependencias)
   ========================================================================== */
(function (G) {
  "use strict";

  class Sound {
    constructor() {
      this.enabled = false;
      this.ctx = null;
    }

    /**
     * El AudioContext solo se crea con un gesto del usuario (el interruptor),
     * que es lo que exigen los navegadores para poder sonar.
     */
    setEnabled(on) {
      this.enabled = !!on;
      if (this.enabled) this.ensure();
    }

    ensure() {
      if (!this.ctx) {
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        try {
          this.ctx = new Ctor();
        } catch (error) {
          this.ctx = null;
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        try {
          this.ctx.resume();
        } catch (error) {
          /* Sin audio disponible: la mesa sigue igual. */
        }
      }
      return this.ctx;
    }

    /** Una nota corta con envolvente para evitar chasquidos. */
    note(frequency, duration, type, volume, delay) {
      const ctx = this.ensure();
      if (!ctx) return;
      const start = ctx.currentTime + (delay || 0);
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type || "sine";
        osc.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(volume || 0.06, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.03);
      } catch (error) {
        /* Nunca romper la partida por un sonido. */
      }
    }

    play(name) {
      if (!this.enabled) return;
      switch (name) {
        case "card":
          this.note(260, 0.06, "triangle", 0.05);
          break;
        case "invalid":
          this.note(140, 0.16, "sawtooth", 0.045);
          break;
        case "cante":
          this.note(660, 0.1, "sine", 0.06);
          this.note(990, 0.16, "sine", 0.05, 0.09);
          break;
        case "trickUs":
          this.note(520, 0.09, "sine", 0.06);
          this.note(780, 0.12, "sine", 0.05, 0.08);
          break;
        case "trickThem":
          this.note(330, 0.1, "sine", 0.05);
          this.note(220, 0.14, "sine", 0.045, 0.08);
          break;
        case "win":
          [523, 659, 784, 1046].forEach((freq, index) => {
            this.note(freq, 0.16, "sine", 0.06, index * 0.1);
          });
          break;
        case "lose":
          [392, 330, 262].forEach((freq, index) => {
            this.note(freq, 0.2, "sine", 0.05, index * 0.12);
          });
          break;
        default:
          break;
      }
    }
  }

  G.Sound = Sound;
})(window.Guinote = window.Guinote || {});
