/* ==========================================================================
   ui/options.ts · Persisted preferences: defaults, reading, saving, applying
   ==========================================================================
   The stored strings are frozen: they live in `guinote.options` and in the
   `data-*` attributes that styles.css targets, so renaming one would drop
   every saved setting. The identifiers on the left are the English names the
   code uses; `accepts()` is the only validator.
   ========================================================================== */
(function (G: typeof Guinote) {
  "use strict";

  const OPTIONS_KEY = "guinote.options";

  const FONT_SIZES = { small: "pequena", normal: "normal", large: "grande", huge: "muy-grande" };
  const CARD_SIZES = { normal: "normal", large: "grande", huge: "muy-grande" };
  const ANIMATION_SPEEDS = {
    slow: "lenta",
    normal: "normal",
    fast: "rapida",
    veryFast: "muy-rapida",
  };
  const ANIMATION_TIME = {
    [ANIMATION_SPEEDS.slow]: 1.4,
    [ANIMATION_SPEEDS.normal]: 1,
    [ANIMATION_SPEEDS.fast]: 0.7,
    [ANIMATION_SPEEDS.veryFast]: 0.45,
  };
  const AI_LEVELS = { easy: "facil", normal: "normal", expert: "experto" };
  const VARIANTS = G.Game.VARIANTS as Guinote.VariantMap & Record<string, Guinote.Variant>;
  /* Only integers 0-100 are accepted; the UI clamps before saving. */
  const DEFAULT_VOLUME = 70;

  const ALLOWED: Record<Guinote.OptionsField, Record<string, string>> = {
    fontSize: FONT_SIZES,
    cardSize: CARD_SIZES,
    animationSpeed: ANIMATION_SPEEDS,
    aiLevel: AI_LEVELS,
    variant: VARIANTS,
  };

  /** Is `value` one of the frozen strings accepted for that option? */
  function accepts(field: Guinote.OptionsField, value: unknown): boolean {
    const values: Record<string, string> = ALLOWED[field];
    return !!values && Object.keys(values).some((key) => values[key] === value);
  }

  function prefersReducedMotion(): boolean {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (error) {
      return false;
    }
  }

  function defaults(): Guinote.OptionsData {
    return {
      fontSize: FONT_SIZES.normal,
      cardSize: CARD_SIZES.normal,
      animations: !prefersReducedMotion(),
      animationSpeed: ANIMATION_SPEEDS.normal,
      aiLevel: AI_LEVELS.normal as Guinote.AiLevel,
      variant: VARIANTS.standard,
      matchTarget: 5,
      handOrder: "left",
      sound: false,
      soundVolume: DEFAULT_VOLUME,
      coach: false,
      seed: null,
    };
  }

  /** Saved preferences merged over the defaults; anything invalid is ignored. */
  function read(): Guinote.OptionsData {
    const options = defaults();
    try {
      const raw = window.localStorage.getItem(OPTIONS_KEY);
      if (!raw) return options;
      const saved = JSON.parse(raw) || {};
      if (accepts("fontSize", saved.fontSize)) options.fontSize = saved.fontSize;
      if (accepts("cardSize", saved.cardSize)) options.cardSize = saved.cardSize;
      if (typeof saved.animations === "boolean") options.animations = saved.animations;
      if (accepts("animationSpeed", saved.animationSpeed)) {
        options.animationSpeed = saved.animationSpeed;
      }
      if (Number.isInteger(saved.seed) && saved.seed >= 0) options.seed = saved.seed;
      if (accepts("aiLevel", saved.aiLevel)) options.aiLevel = saved.aiLevel;
      if (accepts("variant", saved.variant)) options.variant = saved.variant;
      if (saved.matchTarget != null) {
        options.matchTarget = G.Game.matchTargetOf(saved.matchTarget);
      }
      if (saved.handOrder === "left" || saved.handOrder === "right") {
        options.handOrder = saved.handOrder;
      }
      if (typeof saved.sound === "boolean") options.sound = saved.sound;
      if (
        Number.isInteger(saved.soundVolume) &&
        saved.soundVolume >= 0 &&
        saved.soundVolume <= 100
      ) {
        options.soundVolume = saved.soundVolume;
      }
      if (typeof saved.coach === "boolean") options.coach = saved.coach;
    } catch (error) {
      /* localStorage may be unavailable (for example, in some file:// contexts). */
    }
    return options;
  }

  function save(options: Guinote.OptionsData): void {
    try {
      window.localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
    } catch (error) {
      /* Without storage the settings last as long as the tab. */
    }
  }

  /** Mirrors the preferences into the attributes that drive the stylesheet. */
  function applyDocument(options: Guinote.OptionsData): void {
    const root = document.documentElement;
    root.dataset.fontSize = options.fontSize;
    root.dataset.cardSize = options.cardSize;
    root.dataset.animSpeed = options.animationSpeed;
  }

  function animationTime(options: Guinote.OptionsData): number {
    return ANIMATION_TIME[options.animationSpeed] || 1;
  }

  G.Options = {
    accepts,
    defaults,
    read,
    save,
    applyDocument,
    animationTime,
  };
})((window.Guinote = window.Guinote || ({} as typeof Guinote)));
