/**
 * effects.js — Modular RGB Effect Engine for Portronics Hydra 10
 * --------------------------------------------------------------
 * Provides precomputed physical key geometry, 50 algorithmically distinct
 * rainbow effects, and 20 curated non-rainbow color-themed effects.
 *
 * Works in both browser/Electron (window.HYDRA_EFFECTS) and Node (module.exports)
 * so offline unit/encoder tests can exercise every effect directly.
 */
((globalScope) => {
  'use strict';

  const TAU = Math.PI * 2;

  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function frac(v) {
    return v - Math.floor(v);
  }

  function posMod(v, m) {
    const r = v % m;
    return r < 0 ? r + m : r;
  }

  function hashNum(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  function triWave(v) {
    const u = frac(v);
    return u < 0.5 ? u * 2 : 2 - u * 2;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function hsvToRgbOut(h, s, v, brightnessScale, out) {
    h = ((h % 360) + 360) % 360;
    const vs = v * brightnessScale;
    const c = vs * s;
    const hp = h / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    const m = vs - c;
    let r, g, b;
    if (hp < 1) { r = c; g = x; b = 0; }
    else if (hp < 2) { r = x; g = c; b = 0; }
    else if (hp < 3) { r = 0; g = c; b = x; }
    else if (hp < 4) { r = 0; g = x; b = c; }
    else if (hp < 5) { r = x; g = 0; b = c; }
    else { r = c; g = 0; b = x; }
    out[0] = Math.round((r + m) * 255);
    out[1] = Math.round((g + m) * 255);
    out[2] = Math.round((b + m) * 255);
  }

  function hsvToRgbArr(h, s, v) {
    const tmp = [0, 0, 0];
    hsvToRgbOut(h, s, v, 1, tmp);
    return tmp;
  }

  function mixRgbOut(c1, c2, t, bk, out) {
    const k = clamp01(t);
    out[0] = Math.round((c1[0] + (c2[0] - c1[0]) * k) * bk);
    out[1] = Math.round((c1[1] + (c2[1] - c1[1]) * k) * bk);
    out[2] = Math.round((c1[2] + (c2[2] - c1[2]) * k) * bk);
  }

  function ramp3Out(c1, c2, c3, t, bk, out) {
    const k = clamp01(t);
    if (k < 0.5) mixRgbOut(c1, c2, k * 2, bk, out);
    else mixRgbOut(c2, c3, (k - 0.5) * 2, bk, out);
  }

  function ramp4Out(c1, c2, c3, c4, t, bk, out) {
    const k = clamp01(t) * 3;
    if (k < 1) mixRgbOut(c1, c2, k, bk, out);
    else if (k < 2) mixRgbOut(c2, c3, k - 1, bk, out);
    else mixRgbOut(c3, c4, k - 2, bk, out);
  }

  /**
   * Precompute physical geometry for each key in KEY_LAYOUT once at startup
   * so frame rendering performs zero layout allocations.
   */
  function buildKeyGeometry(keyLayout, totalW, rows) {
    const sorted = keyLayout.map((k, idx) => ({ k, idx })).sort((a, b) => {
      if (a.k.row !== b.k.row) return a.k.row - b.k.row;
      return (a.k.row % 2 === 0) ? (a.k.x - b.k.x) : (b.k.x - a.k.x);
    });
    const snakeMap = new Map();
    sorted.forEach((entry, sIdx) => snakeMap.set(entry.k.ledIndex, sIdx));

    return keyLayout.map((k, idx) => {
      const kx = (k.x + k.w * 0.5) / totalW;
      const ky = (k.row + 0.5) / rows;
      const cx = kx - 0.5;
      const cy = (ky - 0.5) * 0.52; // aspect-correct 17.5x5 board proportions
      const dist = Math.hypot(cx, cy);
      const angle = Math.atan2(cy, cx);
      const seed = hashNum(k.ledIndex * 13.37 + k.row * 7.11);
      return {
        key: k,
        idx,
        ledIndex: k.ledIndex,
        row: k.row,
        kx,
        ky,
        cx,
        cy,
        dist,
        angle,
        angleDeg: (angle * 180) / Math.PI,
        colGroup: Math.round(kx * 16),
        snakeIdx: snakeMap.get(k.ledIndex) || idx,
        seed,
      };
    });
  }

  // Shared temporary buffers for additive RGB blending inside effects
  const tmpA = [0, 0, 0];
  const tmpB = [0, 0, 0];

  // -----------------------------------------------------------------------
  // 50 Rainbow Effects (20 original + 30 new)
  // -----------------------------------------------------------------------
  const RAINBOW_EFFECT_DEFS = [
    // Original 20
    { id: 'aurora-borealis',   label: 'Aurora Borealis',   preview: 'pv-aurora-borealis',   category: 'rainbow' },
    { id: 'rainbow-vortex',    label: 'Rainbow Vortex',    preview: 'pv-rainbow-vortex',    category: 'rainbow' },
    { id: 'plasma-waves',      label: 'Plasma Waves',      preview: 'pv-plasma-waves',      category: 'rainbow' },
    { id: 'neon-snake',        label: 'Neon Snake',        preview: 'pv-neon-snake',        category: 'rainbow' },
    { id: 'spectral-rain',     label: 'Spectral Rain',     preview: 'pv-spectral-rain',     category: 'rainbow' },
    { id: 'rainbow-galaxy',    label: 'Rainbow Galaxy',    preview: 'pv-rainbow-galaxy',    category: 'rainbow' },
    { id: 'liquid-rainbow',    label: 'Liquid Rainbow',    preview: 'pv-liquid-rainbow',    category: 'rainbow' },
    { id: 'prism-explosion',   label: 'Prism Explosion',   preview: 'pv-prism-explosion',   category: 'rainbow' },
    { id: 'hyperspace',        label: 'Hyperspace',        preview: 'pv-hyperspace',        category: 'rainbow' },
    { id: 'rainbow-tornado',   label: 'Rainbow Tornado',   preview: 'pv-rainbow-tornado',   category: 'rainbow' },
    { id: 'meteor-shower',     label: 'Meteor Shower',     preview: 'pv-meteor-shower',     category: 'rainbow' },
    { id: 'chromatic-ripple',  label: 'Chromatic Ripple',  preview: 'pv-chromatic-ripple',  category: 'rainbow' },
    { id: 'solar-flare',       label: 'Solar Flare',       preview: 'pv-solar-flare',       category: 'rainbow' },
    { id: 'rainbow-dna',       label: 'Rainbow DNA',       preview: 'pv-rainbow-dna',       category: 'rainbow' },
    { id: 'infinity-wave',     label: 'Infinity Wave',     preview: 'pv-infinity-wave',     category: 'rainbow' },
    { id: 'cosmic-storm',      label: 'Cosmic Storm',      preview: 'pv-cosmic-storm',      category: 'rainbow' },
    { id: 'spectrum-scanner',  label: 'Spectrum Scanner',  preview: 'pv-spectrum-scanner',  category: 'rainbow' },
    { id: 'rainbow-waterfall', label: 'Rainbow Waterfall', preview: 'pv-rainbow-waterfall', category: 'rainbow' },
    { id: 'hypnotic-spiral',   label: 'Hypnotic Spiral',   preview: 'pv-hypnotic-spiral',   category: 'rainbow' },
    { id: 'chromatic-pulse',   label: 'Chromatic Pulse',   preview: 'pv-chromatic-pulse',   category: 'rainbow' },
    // 30 New Unique Rainbow Effects
    { id: 'prism-checker',     label: 'Prism Checker',     preview: 'pv-prism-checker',     category: 'rainbow' },
    { id: 'kaleidoscope',      label: 'Kaleidoscope',      preview: 'pv-kaleidoscope',      category: 'rainbow' },
    { id: 'orbital-rings',     label: 'Orbital Rings',     preview: 'pv-orbital-rings',     category: 'rainbow' },
    { id: 'prism-pendulum',    label: 'Prism Pendulum',    preview: 'pv-prism-pendulum',    category: 'rainbow' },
    { id: 'rainbow-radar',     label: 'Rainbow Radar',     preview: 'pv-rainbow-radar',     category: 'rainbow' },
    { id: 'chroma-fireworks',  label: 'Chroma Fireworks',  preview: 'pv-chroma-fireworks',  category: 'rainbow' },
    { id: 'spectrum-ecg',      label: 'Spectrum ECG',      preview: 'pv-spectrum-ecg',      category: 'rainbow' },
    { id: 'chromatic-gears',   label: 'Chromatic Gears',   preview: 'pv-chromatic-gears',   category: 'rainbow' },
    { id: 'prism-bounce',      label: 'Prism Bounce',      preview: 'pv-prism-bounce',      category: 'rainbow' },
    { id: 'spectrum-domino',   label: 'Spectrum Domino',   preview: 'pv-spectrum-domino',   category: 'rainbow' },
    { id: 'rainbow-blocks',    label: 'Rainbow Blocks',    preview: 'pv-rainbow-blocks',    category: 'rainbow' },
    { id: 'chroma-tunnel',     label: 'Chroma Tunnel',     preview: 'pv-chroma-tunnel',     category: 'rainbow' },
    { id: 'audio-equalizer',   label: 'Audio Equalizer',   preview: 'pv-audio-equalizer',   category: 'rainbow' },
    { id: 'dual-spotlights',   label: 'Dual Spotlights',   preview: 'pv-dual-spotlights',   category: 'rainbow' },
    { id: 'chromatic-mosaic',  label: 'Chromatic Mosaic',  preview: 'pv-chromatic-mosaic',  category: 'rainbow' },
    { id: 'prism-carousel',    label: 'Prism Carousel',    preview: 'pv-prism-carousel',    category: 'rainbow' },
    { id: 'rainbow-pinwheel',  label: 'Rainbow Pinwheel',  preview: 'pv-rainbow-pinwheel',  category: 'rainbow' },
    { id: 'spectrum-tide',     label: 'Spectrum Tide',     preview: 'pv-spectrum-tide',     category: 'rainbow' },
    { id: 'chroma-grid',       label: 'Chroma Grid',       preview: 'pv-chroma-grid',       category: 'rainbow' },
    { id: 'rainbow-rose',      label: 'Rainbow Rose',      preview: 'pv-rainbow-rose',      category: 'rainbow' },
    { id: 'spectral-confetti', label: 'Spectral Confetti', preview: 'pv-spectral-confetti', category: 'rainbow' },
    { id: 'boomerang-arc',     label: 'Boomerang Arc',     preview: 'pv-boomerang-arc',     category: 'rainbow' },
    { id: 'standing-waves',    label: 'Standing Waves',    preview: 'pv-standing-waves',    category: 'rainbow' },
    { id: 'chroma-quasar',     label: 'Chroma Quasar',     preview: 'pv-chroma-quasar',     category: 'rainbow' },
    { id: 'rainbow-clockwork', label: 'Rainbow Clockwork', preview: 'pv-rainbow-clockwork', category: 'rainbow' },
    { id: 'spectral-matrix',   label: 'Spectral Diamond',  preview: 'pv-spectral-matrix',   category: 'rainbow' },
    { id: 'chroma-ribbon',     label: 'Chroma Ribbon',     preview: 'pv-chroma-ribbon',     category: 'rainbow' },
    { id: 'rainbow-stardust',  label: 'Rainbow Stardust',  preview: 'pv-rainbow-stardust',  category: 'rainbow' },
    { id: 'newtons-cradle',    label: 'Newtons Cradle',    preview: 'pv-newtons-cradle',    category: 'rainbow' },
    { id: 'prism-hex',         label: 'Prism Hex',         preview: 'pv-prism-hex',         category: 'rainbow' },
  ];

  // -----------------------------------------------------------------------
  // 20 Non-Rainbow Curated Color-Theme Effects
  // -----------------------------------------------------------------------
  const THEME_EFFECT_DEFS = [
    { id: 'cyberpunk-city',   label: 'Cyberpunk 2077',   preview: 'pv-cyberpunk-city',   category: 'theme' },
    { id: 'matrix-rain',      label: 'Matrix Code',      preview: 'pv-matrix-rain',      category: 'theme' },
    { id: 'inferno-embers',   label: 'Inferno Embers',   preview: 'pv-inferno-embers',   category: 'theme' },
    { id: 'cryo-glacier',     label: 'Cryo Glacier',     preview: 'pv-cryo-glacier',     category: 'theme' },
    { id: 'synthwave-sunset', label: 'Synthwave Sunset', preview: 'pv-synthwave-sunset', category: 'theme' },
    { id: 'blood-moon',       label: 'Blood Moon',       preview: 'pv-blood-moon',       category: 'theme' },
    { id: 'toxic-surge',      label: 'Toxic Surge',      preview: 'pv-toxic-surge',      category: 'theme' },
    { id: 'abyssal-biolum',   label: 'Abyssal Biolume',  preview: 'pv-abyssal-biolum',   category: 'theme' },
    { id: 'molten-gold',      label: 'Liquid Gold',      preview: 'pv-molten-gold',      category: 'theme' },
    { id: 'void-amethyst',    label: 'Void Amethyst',    preview: 'pv-void-amethyst',    category: 'theme' },
    { id: 'sakura-breeze',    label: 'Midnight Sakura',  preview: 'pv-sakura-breeze',    category: 'theme' },
    { id: 'arctic-cobalt',    label: 'Cobalt Lightning', preview: 'pv-arctic-cobalt',    category: 'theme' },
    { id: 'emerald-aurora',   label: 'Emerald Mist',     preview: 'pv-emerald-aurora',   category: 'theme' },
    { id: 'candy-frost',      label: 'Cotton Candy',     preview: 'pv-candy-frost',      category: 'theme' },
    { id: 'reactor-core',     label: 'Reactor Core',     preview: 'pv-reactor-core',     category: 'theme' },
    { id: 'crimson-pulse',    label: 'Crimson ECG',      preview: 'pv-crimson-pulse',    category: 'theme' },
    { id: 'desert-mirage',    label: 'Dune Mirage',      preview: 'pv-desert-mirage',    category: 'theme' },
    { id: 'obsidian-ember',   label: 'Volcanic Magma',   preview: 'pv-obsidian-ember',   category: 'theme' },
    { id: 'starlight-velvet', label: 'Starlight Velvet', preview: 'pv-starlight-velvet', category: 'theme' },
    { id: 'vapor-mint',       label: 'Vapor Mint',       preview: 'pv-vapor-mint',       category: 'theme' },
  ];

  const EXTRA_EFFECT_DEFS = RAINBOW_EFFECT_DEFS.concat(THEME_EFFECT_DEFS);

  // Palette constants for non-rainbow themed effects
  const PAL = {
    CYBER_DARK:   [10, 6, 30],
    CYBER_CYAN:   [0, 245, 255],
    CYBER_PINK:   [255, 0, 128],
    MATRIX_BG:    [0, 18, 5],
    MATRIX_GREEN: [0, 255, 70],
    MATRIX_HEAD:  [205, 255, 220],
    INFERNO_DARK: [42, 4, 0],
    INFERNO_MID:  [255, 68, 0],
    INFERNO_SPARK:[255, 225, 110],
    CRYO_DEEP:    [5, 24, 58],
    CRYO_BLUE:    [14, 165, 233],
    CRYO_ICE:     [230, 248, 255],
    SYNTH_VIOLET: [58, 12, 163],
    SYNTH_PINK:   [255, 0, 110],
    SYNTH_GOLD:   [255, 190, 11],
    BLOOD_DARK:   [20, 2, 6],
    BLOOD_RED:    [210, 20, 30],
    BLOOD_RIM:    [255, 145, 145],
    TOXIC_DARK:   [8, 22, 4],
    TOXIC_LIME:   [132, 230, 22],
    TOXIC_GLOW:   [225, 255, 140],
    ABYSS_DARK:   [2, 8, 28],
    ABYSS_AQUA:   [6, 182, 212],
    ABYSS_MINT:   [74, 242, 188],
    GOLD_BRONZE:  [68, 30, 4],
    GOLD_MID:     [245, 168, 18],
    GOLD_SHINE:   [255, 245, 175],
    VOID_BG:      [10, 4, 24],
    VOID_PURPLE:  [139, 32, 225],
    VOID_ORCHID:  [244, 144, 255],
    SAKURA_NIGHT: [18, 16, 52],
    SAKURA_PINK:  [249, 152, 200],
    SAKURA_ROSE:  [255, 72, 130],
    COBALT_BG:    [8, 18, 42],
    COBALT_BLUE:  [37, 115, 255],
    COBALT_ARC:   [224, 242, 255],
    EMERALD_DARK: [2, 34, 24],
    EMERALD_JADE: [16, 185, 129],
    EMERALD_TEAL: [94, 245, 212],
    CANDY_PINK:   [255, 102, 185],
    CANDY_BLUE:   [88, 208, 255],
    CANDY_LAV:    [198, 168, 255],
    REACTOR_DARK: [6, 18, 38],
    REACTOR_BLUE: [14, 175, 255],
    REACTOR_AMBER:[255, 165, 20],
    CRIMSON_BG:   [30, 4, 8],
    CRIMSON_RED:  [245, 24, 58],
    CRIMSON_PEAK: [255, 195, 205],
    DUNE_DARK:    [85, 28, 8],
    DUNE_OCHRE:   [225, 125, 18],
    DUNE_IVORY:   [255, 232, 158],
    MAGMA_CRUST:  [18, 8, 6],
    MAGMA_LAVA:   [235, 48, 14],
    MAGMA_CORE:   [255, 224, 102],
    STAR_VELVET:  [8, 10, 32],
    STAR_WARM:    [255, 244, 214],
    STAR_COOL:    [168, 222, 255],
    VAPOR_DARK:   [10, 22, 34],
    VAPOR_MINT:   [52, 245, 180],
    VAPOR_INDIGO: [110, 95, 255],
  };

  // Each renderer writes into `out` ([r, g, b] 0..255) using:
  //   g: key geometry, s: time in seconds * speedFactor, dir: +1 or -1, bk: brightness 0..1
  const RENDERERS = {
    // -------------------------------------------------------------------
    // Original 20 Rainbow Effects
    // -------------------------------------------------------------------
    'aurora-borealis'(g, s, dir, bk, out) {
      const y1 = 0.5 + 0.30 * Math.sin(g.kx * 5.2 + dir * s * 1.1) + 0.16 * Math.cos(g.kx * 9.5 - dir * s * 0.7);
      const y2 = 0.5 + 0.28 * Math.cos(g.kx * 4.3 - dir * s * 0.9 + 1.2);
      const d1 = g.ky - y1;
      const d2 = g.ky - y2;
      const glow1 = Math.exp(-d1 * d1 * 18);
      const glow2 = Math.exp(-d2 * d2 * 14);
      const shimmer = 0.72 + 0.28 * Math.sin(g.kx * 18 - s * 2.3 + g.ky * 3.0);
      const v = clamp01(0.16 + (glow1 * 0.92 + glow2 * 0.65) * shimmer);
      const auroraPhase = 0.5 + 0.5 * Math.sin(g.kx * 3.8 + g.ky * 2.1 + dir * s * 0.65);
      const hue = 125 + auroraPhase * 205 + glow2 * 40;
      const sat = clamp01(0.95 - glow1 * 0.12);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'rainbow-vortex'(g, s, dir, bk, out) {
      const arm = 0.62 + 0.38 * Math.cos(3 * g.angle + g.dist * 11 - dir * s * 3.6);
      const hue = g.angleDeg + g.dist * 420 - dir * s * 115;
      hsvToRgbOut(hue, 0.96, arm, bk, out);
    },

    'plasma-waves'(g, s, dir, bk, out) {
      const w1 = Math.sin(g.kx * 7.5 + dir * s * 1.6);
      const w2 = Math.sin(g.ky * 6.5 - dir * s * 1.3);
      const w3 = Math.sin((g.kx + g.ky) * 5.8 + dir * s * 1.9);
      const w4 = Math.sin(g.dist * 15.0 - dir * s * 2.2);
      const sum = (w1 + w2 + w3 + w4) * 0.25;
      const hue = 180 + sum * 200 + s * 38;
      const v = 0.48 + 0.52 * (0.5 + 0.5 * Math.sin(sum * Math.PI));
      hsvToRgbOut(hue, 0.98, v, bk, out);
    },

    'neon-snake'(g, s, dir, bk, out) {
      const count = 68;
      const head = posMod(dir * s * 14.5, count);
      const trail = dir > 0
        ? posMod(head - g.snakeIdx, count)
        : posMod(g.snakeIdx - head, count);
      const len = 18;
      if (trail < len) {
        const u = trail / len;
        const v = Math.pow(1 - u, 1.35);
        const hue = s * 60 + u * 270;
        const sat = u < 0.08 ? 0.35 : 0.98;
        hsvToRgbOut(hue, sat, clamp01(0.18 + v * 0.82), bk, out);
      } else {
        const bgHue = g.kx * 200 + g.ky * 80 + s * 28;
        hsvToRgbOut(bgHue, 0.92, 0.12, bk, out);
      }
    },

    'spectral-rain'(g, s, dir, bk, out) {
      const col = g.colGroup;
      const colSpeed = 0.72 + hashNum(col + 11) * 0.72;
      const colPhase = hashNum(col + 37) * 5.0;
      const rawDrop = frac(s * 0.65 * colSpeed + colPhase) * 1.45;
      const dropY = dir > 0 ? rawDrop : (1.45 - rawDrop);
      const dy = dir > 0 ? (dropY - g.ky) : (g.ky - (dropY - 0.45));
      if (dy >= 0 && dy < 0.72) {
        const tail = Math.exp(-dy * 4.4);
        const hue = col * 24 + s * 34 + dy * 110;
        const sat = dy < 0.09 ? 0.42 : 0.98;
        hsvToRgbOut(hue, sat, clamp01(0.08 + tail * 0.92), bk, out);
      } else {
        hsvToRgbOut(col * 24 + s * 34, 0.9, 0.07, bk, out);
      }
    },

    'rainbow-galaxy'(g, s, dir, bk, out) {
      const logR = Math.log(g.dist + 0.12);
      const armWave = 0.5 + 0.5 * Math.cos(2 * g.angle - logR * 4.5 - dir * s * 2.2);
      const star = Math.pow(0.5 + 0.5 * Math.sin(s * (2.5 + g.seed * 3.5) + g.seed * 40), 6);
      const coreGlow = Math.exp(-g.dist * g.dist * 34);
      const hue = g.angleDeg + logR * 130 - dir * s * 46;
      const sat = clamp01(0.95 - coreGlow * 0.45 - star * 0.25);
      const v = clamp01(0.22 + armWave * 0.55 + coreGlow * 0.45 + star * 0.62);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'liquid-rainbow'(g, s, dir, bk, out) {
      const wx = g.kx + 0.24 * Math.sin(g.ky * 4.5 + dir * s * 1.4) + 0.10 * Math.cos(g.kx * 6.0 - s * 0.9);
      const wy = g.ky + 0.24 * Math.cos(g.kx * 4.0 - dir * s * 1.1) + 0.10 * Math.sin(g.ky * 5.5 + s * 1.2);
      const hue = wx * 280 + wy * 210 + s * 42;
      const caustic = Math.pow(0.5 + 0.5 * Math.sin(wx * 8.5 + wy * 7.0 - dir * s * 1.5), 2.2);
      const v = 0.42 + 0.58 * caustic;
      hsvToRgbOut(hue, 0.95, v, bk, out);
    },

    'prism-explosion'(g, s, dir, bk, out) {
      const period = 1.35;
      const cycle = Math.floor(s / period);
      const localT = (s - cycle * period) / period;
      const epicenters = [0.24, 0.50, 0.76];
      const ex = epicenters[posMod(cycle, 3)];
      const ey = 0.5;
      const d = Math.hypot(g.kx - ex, (g.ky - ey) * 0.52);
      const r0 = dir > 0 ? localT * 0.85 : (1 - localT) * 0.85;
      const ring = Math.exp(-Math.pow((d - r0) / 0.11, 2));
      const core = Math.exp(-d * d * 24) * Math.max(0, 1 - localT * 2.4);
      const v = clamp01(0.10 + ring * 0.90 + core * 0.75);
      const hue = d * 520 + cycle * 95 - s * 40;
      const sat = clamp01(0.98 - core * 0.55);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'hyperspace'(g, s, dir, bk, out) {
      const sector = Math.floor(((g.angle + Math.PI) / TAU) * 12) % 12;
      const off = hashNum(sector * 17 + 3);
      const u = frac(g.dist * 2.3 - dir * s * 1.9 + off);
      const streak = Math.pow(u, 3.0);
      const core = Math.exp(-g.dist * g.dist * 42) * 0.55;
      const v = clamp01(0.10 + streak * 0.90 + core);
      const hue = g.dist * 340 + sector * 30 + s * 60;
      const sat = clamp01(0.96 - streak * 0.28 - core * 0.4);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'rainbow-tornado'(g, s, dir, bk, out) {
      const fx = 0.5 + 0.30 * Math.sin(s * 0.95);
      const dx = g.kx - fx;
      const dy = (g.ky - 0.5) * 0.52;
      const lr = Math.hypot(dx, dy);
      const la = Math.atan2(dy, dx);
      const funnelW = 0.12 + (1 - g.ky) * 0.22;
      const wall = Math.exp(-Math.pow((lr - funnelW * 0.72) / 0.17, 2));
      const swirl = 0.55 + 0.45 * Math.cos(2 * la + g.ky * 7.5 - dir * s * 5.2);
      const v = clamp01(0.14 + wall * swirl * 0.86);
      const hue = (la * 180) / Math.PI + g.ky * 240 - dir * s * 130;
      hsvToRgbOut(hue, 0.97, v, bk, out);
    },

    'meteor-shower'(g, s, dir, bk, out) {
      const diag = g.kx * 0.86 + g.ky * 0.50;
      const perp = g.kx * 0.45 - g.ky * 0.85;
      let bestGlow = 0;
      let bestHue = 240;
      let bestHead = 0;
      for (let m = 0; m < 4; m++) {
        const spd = 0.52 + m * 0.11;
        const tCycle = s * spd + m * 0.27;
        const mIdx = Math.floor(tCycle);
        const u = tCycle - mIdx;
        const mPos = dir > 0 ? (-0.15 + u * 1.65) : (1.50 - u * 1.65);
        const mPerp = -0.58 + hashNum(mIdx * 19 + m * 7) * 0.85;
        const perpDist = Math.abs(perp - mPerp);
        const laneMask = Math.exp(-perpDist * perpDist * 14);
        const along = dir > 0 ? (mPos - diag) : (diag - mPos);
        if (along >= 0 && along < 0.58) {
          const glow = Math.exp(-along * 5.2) * laneMask;
          if (glow > bestGlow) {
            bestGlow = glow;
            bestHue = m * 85 + s * 45 + along * 240;
            bestHead = along < 0.065 ? (1 - along / 0.065) * laneMask : 0;
          }
        }
      }
      if (bestGlow > 0.03) {
        const sat = clamp01(0.98 - bestHead * 0.65);
        hsvToRgbOut(bestHue, sat, clamp01(0.09 + bestGlow * 0.91), bk, out);
      } else {
        hsvToRgbOut(255 + g.kx * 45 + s * 15, 0.85, 0.09, bk, out);
      }
    },

    'chromatic-ripple'(g, s, dir, bk, out) {
      const d1 = Math.hypot(g.kx - 0.24, (g.ky - 0.5) * 0.52);
      const d2 = Math.hypot(g.kx - 0.76, (g.ky - 0.5) * 0.52);
      const w1 = Math.sin(d1 * 20 - dir * s * 4.5);
      const w2 = Math.sin(d2 * 20 - dir * s * 4.5);
      const interf = (w1 + w2) * 0.5;
      const v = 0.24 + 0.76 * Math.pow(0.5 + 0.5 * interf, 1.3);
      const hue = (d1 - d2) * 260 + interf * 110 + s * 55;
      hsvToRgbOut(hue, 0.98, v, bk, out);
    },

    'solar-flare'(g, s, dir, bk, out) {
      const originX = dir > 0 ? 0.0 : 1.0;
      const rx = Math.abs(g.kx - originX);
      const flareWave = 0.5 + 0.5 * Math.sin(rx * 8.0 - s * 3.2 + Math.sin(g.ky * 6.0 + s * 1.7) * 1.4);
      const archY = 0.5 + 0.34 * Math.sin(rx * 5.5 - s * 2.2);
      const arch = Math.exp(-Math.pow(g.ky - archY, 2) * 8);
      const energy = clamp01((1 - rx * 0.45) * (0.42 + 0.58 * flareWave) + arch * 0.42);
      const hue = rx * 285 + arch * 55 - s * 36;
      const sat = clamp01(0.98 - (1 - rx) * arch * 0.25);
      hsvToRgbOut(hue, sat, clamp01(0.14 + energy * 0.86), bk, out);
    },

    'rainbow-dna'(g, s, dir, bk, out) {
      const phase = g.kx * 9.5 - dir * s * 3.0;
      const sinP = Math.sin(phase);
      const yA = 0.5 + 0.38 * sinP;
      const yB = 0.5 - 0.38 * sinP;
      const dA = g.ky - yA;
      const dB = g.ky - yB;
      const glowA = Math.exp(-dA * dA * 26);
      const glowB = Math.exp(-dB * dB * 26);
      const inBetween = g.ky >= Math.min(yA, yB) - 0.05 && g.ky <= Math.max(yA, yB) + 0.05;
      const rung = inBetween ? Math.pow(Math.abs(sinP), 4) * 0.58 : 0;

      const baseHue = g.kx * 260 + s * 52;
      hsvToRgbOut(baseHue, 0.98, glowA, bk, tmpA);
      hsvToRgbOut(baseHue + 180, 0.98, glowB, bk, tmpB);

      let r = Math.min(255, tmpA[0] + tmpB[0]);
      let gr = Math.min(255, tmpA[1] + tmpB[1]);
      let b = Math.min(255, tmpA[2] + tmpB[2]);

      if (rung > 0.02) {
        hsvToRgbOut(baseHue + 90, 0.72, rung, bk, tmpA);
        r = Math.min(255, r + tmpA[0]);
        gr = Math.min(255, gr + tmpA[1]);
        b = Math.min(255, b + tmpA[2]);
      }
      if (r + gr + b < 24 && bk > 0.05) {
        hsvToRgbOut(baseHue, 0.85, 0.08, bk, out);
      } else {
        out[0] = r; out[1] = gr; out[2] = b;
      }
    },

    'infinity-wave'(g, s, dir, bk, out) {
      const theta = dir * s * 1.95;
      let r = 0, gr = 0, b = 0;
      const baseHue = s * 55;
      for (let k = 0; k < 7; k++) {
        const th = theta - dir * k * 0.24;
        const ox = 0.5 + 0.42 * Math.sin(th);
        const oy = 0.5 + 0.38 * Math.sin(2 * th);
        const d2 = Math.pow(g.kx - ox, 2) + Math.pow((g.ky - oy) * 0.55, 2);
        const weight = Math.exp(-d2 * 36) * Math.pow(0.74, k);
        if (weight > 0.01) {
          hsvToRgbOut(baseHue + k * 38, k === 0 ? 0.55 : 0.98, weight, bk, tmpA);
          r = Math.min(255, r + tmpA[0]);
          gr = Math.min(255, gr + tmpA[1]);
          b = Math.min(255, b + tmpA[2]);
        }
      }
      if (r + gr + b < 28 && bk > 0.05) {
        hsvToRgbOut(baseHue + g.kx * 180, 0.9, 0.10, bk, out);
      } else {
        out[0] = r; out[1] = gr; out[2] = b;
      }
    },

    'cosmic-storm'(g, s, dir, bk, out) {
      const neb = 0.22 + 0.20 * Math.sin(g.kx * 5.0 + g.ky * 4.0 + dir * s * 0.9);
      const nebHue = 225 + 75 * Math.sin(g.kx * 3.5 - g.ky * 3.0 + s * 0.5);

      const period = 0.92;
      const boltId = Math.floor(s / period);
      const boltAge = (s - boltId * period) / period;
      const flash = Math.exp(-boltAge * 6.5);
      const boltY = 0.5 + 0.32 * Math.sin(g.kx * 13 + boltId * 2.7) + 0.14 * Math.cos(g.kx * 27 - boltId * 4.1);
      const bd = g.ky - boltY;
      const strike = flash * Math.exp(-bd * bd * 40);

      const boltHue = boltId * 115 + s * 42;
      const hue = strike > 0.18 ? boltHue : nebHue;
      const sat = clamp01(0.95 - strike * 0.65);
      const v = clamp01(neb + strike * 0.95);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'spectrum-scanner'(g, s, dir, bk, out) {
      const u = frac(s * 0.55);
      const sweep = u < 0.5 ? u * 2 : 2 - u * 2;
      const headX = dir > 0 ? sweep : 1 - sweep;
      const movingRight = dir > 0 ? (u < 0.5) : (u >= 0.5);
      const dx = g.kx - headX;
      const trailing = (movingRight && dx < 0) || (!movingRight && dx > 0);
      const beam = Math.exp(-dx * dx * (trailing ? 20 : 68));
      const scanRow = 0.80 + 0.20 * Math.cos((g.ky - 0.5) * 5.0 - dir * s * 4.0);
      const v = clamp01(0.08 + beam * scanRow * 0.92);
      const hue = s * 95 + g.kx * 150;
      const sat = clamp01(0.98 - (Math.abs(dx) < 0.045 ? 0.55 : 0));
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'rainbow-waterfall'(g, s, dir, bk, out) {
      const colVel = 0.85 + 0.30 * Math.sin(g.kx * 11.0);
      const flow = g.ky - dir * s * 0.95 * colVel;
      const ripple = 0.55 + 0.45 * Math.sin(flow * 14.0 + Math.cos(g.kx * 16.0) * 1.2);
      const mistEdge = dir > 0 ? clamp01((g.ky - 0.72) / 0.28) : clamp01((0.28 - g.ky) / 0.28);
      const mist = mistEdge * (0.5 + 0.5 * Math.sin(s * 8.0 + g.seed * 20));
      const v = clamp01(0.28 + ripple * 0.65 + mist * 0.25);
      const sat = clamp01(0.96 - mist * 0.48);
      const hue = flow * 260 + g.kx * 120 + s * 32;
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'hypnotic-spiral'(g, s, dir, bk, out) {
      const phase = g.angle * 2.0 + g.dist * 24.0 - dir * s * 5.0;
      const band = Math.max(0.08, Math.pow(0.5 + 0.5 * Math.sin(phase), 1.8));
      const hue = g.angleDeg + g.dist * 320 + s * 65;
      hsvToRgbOut(hue, 0.98, band, bk, out);
    },

    'chromatic-pulse'(g, s, dir, bk, out) {
      const beatRate = 0.85;
      const cycle = Math.floor(s * beatRate);
      const p = s * beatRate - cycle;
      const beat1 = Math.exp(-Math.pow((p - 0.12) / 0.08, 2));
      const beat2 = 0.75 * Math.exp(-Math.pow((p - 0.34) / 0.09, 2));
      const rWave = 0.5 + 0.5 * Math.cos(g.dist * 14.0 - dir * s * 4.5);
      const v = clamp01(0.22 + (beat1 + beat2) * 0.65 + rWave * 0.35);
      const hue = cycle * 55 + g.dist * 210 + s * 25;
      const sat = clamp01(0.98 - (beat1 + beat2) * 0.18);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    // -------------------------------------------------------------------
    // 30 New Unique Rainbow Effects (#21 - #50)
    // -------------------------------------------------------------------
    'prism-checker'(g, s, dir, bk, out) {
      const cellX = Math.floor(g.kx * 8);
      const parity = (cellX + g.row) & 1;
      const wave = 0.5 + 0.5 * Math.sin(s * 2.6 + (parity ? Math.PI : 0) + g.kx * 2.4);
      const hue = (parity ? 0 : 180) + g.kx * 180 + dir * s * 55;
      hsvToRgbOut(hue, 0.96, 0.20 + wave * 0.80, bk, out);
    },

    'kaleidoscope'(g, s, dir, bk, out) {
      const wedge = TAU / 6;
      const a = Math.abs(posMod(g.angle + dir * s * 0.7, wedge) - wedge * 0.5);
      const pat = 0.5 + 0.5 * Math.sin(a * 14 + g.dist * 22 - s * 3.2);
      const ring = 0.5 + 0.5 * Math.cos(g.dist * 18 + s * 2.0);
      const hue = a * 420 + g.dist * 290 - dir * s * 75;
      hsvToRgbOut(hue, 0.98, 0.24 + 0.76 * pat * ring, bk, out);
    },

    'orbital-rings'(g, s, dir, bk, out) {
      const a1 = g.angle + dir * s * 1.4;
      const a2 = g.angle - dir * s * 1.1;
      const r1 = 0.30 + 0.08 * Math.cos(2 * a1);
      const r2 = 0.24 + 0.12 * Math.sin(2 * a2 + 0.9);
      const glow1 = Math.exp(-Math.pow((g.dist - r1) / 0.075, 2));
      const glow2 = Math.exp(-Math.pow((g.dist - r2) / 0.075, 2));
      hsvToRgbOut(g.angleDeg + s * 70, 0.98, glow1, bk, tmpA);
      hsvToRgbOut(g.angleDeg + 150 - s * 55, 0.98, glow2, bk, tmpB);
      out[0] = Math.min(255, Math.max(Math.round(14 * bk), tmpA[0] + tmpB[0]));
      out[1] = Math.min(255, Math.max(Math.round(14 * bk), tmpA[1] + tmpB[1]));
      out[2] = Math.min(255, Math.max(Math.round(24 * bk), tmpA[2] + tmpB[2]));
    },

    'prism-pendulum'(g, s, dir, bk, out) {
      const freq = 1.6 + g.colGroup * 0.16;
      const yPend = 0.5 + 0.38 * Math.sin(dir * s * freq);
      const dy = g.ky - yPend;
      const glow = Math.exp(-dy * dy * 24);
      const hue = g.colGroup * 21 + s * 42 + Math.abs(dy) * 140;
      hsvToRgbOut(hue, 0.97, clamp01(0.14 + glow * 0.86), bk, out);
    },

    'rainbow-radar'(g, s, dir, bk, out) {
      const beamAngle = posMod(dir * s * 2.4, TAU);
      const delta = posMod(dir > 0 ? (beamAngle - g.angle) : (g.angle - beamAngle), TAU);
      const sweep = Math.exp(-delta * 1.4);
      const ring = 0.82 + 0.18 * Math.cos(g.dist * 26);
      const v = clamp01(0.10 + sweep * ring * 0.90);
      const hue = (beamAngle * 180) / Math.PI - delta * 65 + g.dist * 90;
      const sat = clamp01(0.98 - (delta < 0.2 ? 0.55 : 0));
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'chroma-fireworks'(g, s, dir, bk, out) {
      const period = 1.6;
      let bestV = 0.08;
      let bestHue = 220;
      let bestSat = 0.9;
      for (let f = 0; f < 2; f++) {
        const tLocal = s + f * (period * 0.5);
        const burstId = Math.floor(tLocal / period);
        const u = (tLocal - burstId * period) / period;
        const bx = 0.2 + hashNum(burstId * 13 + f * 31) * 0.6;
        const by = 0.26 + hashNum(burstId * 29 + f * 17) * 0.34;
        if (u < 0.28) {
          // Rising rocket phase
          const p = u / 0.28;
          const ry = dir > 0 ? (0.95 - p * (0.95 - by)) : (0.05 + p * (by - 0.05));
          const d = Math.hypot(g.kx - bx, (g.ky - ry) * 0.52);
          const rocket = Math.exp(-d * d * 95);
          if (rocket > bestV) {
            bestV = rocket;
            bestHue = burstId * 137 + f * 90;
            bestSat = 0.45;
          }
        } else {
          // Expanding sparkling burst with slight droop
          const bu = (u - 0.28) / 0.72;
          const rad = bu * 0.52;
          const droop = bu * bu * 0.14 * dir;
          const d = Math.hypot(g.kx - bx, (g.ky - (by + droop)) * 0.52);
          const shell = Math.exp(-Math.pow((d - rad) / 0.09, 2)) * (1 - bu * 0.85);
          const sparkle = 0.55 + 0.45 * Math.sin(g.seed * 45 + s * 18);
          const v = shell * sparkle;
          if (v > bestV) {
            bestV = v;
            bestHue = burstId * 137 + d * 420 + f * 90;
            bestSat = 0.96;
          }
        }
      }
      hsvToRgbOut(bestHue, bestSat, clamp01(bestV), bk, out);
    },

    'spectrum-ecg'(g, s, dir, bk, out) {
      const head = frac(dir * s * 0.62);
      const wrapDist = dir > 0 ? posMod(head - g.kx, 1) : posMod(g.kx - head, 1);
      const phase = frac(g.kx * 2.2 - dir * s * 0.2);
      // Cardiac P-QRS-T waveform
      const qrs = Math.exp(-Math.pow((phase - 0.50) / 0.045, 2)) * -0.40
                + Math.exp(-Math.pow((phase - 0.56) / 0.035, 2)) * 0.45
                + Math.exp(-Math.pow((phase - 0.64) / 0.06, 2)) * -0.14;
      const ecgY = 0.54 + qrs;
      const trace = Math.exp(-Math.pow((g.ky - ecgY) / 0.14, 2));
      const trail = Math.exp(-wrapDist * 3.4);
      const v = clamp01(0.08 + trace * trail * 0.92);
      const hue = g.kx * 280 + s * 65;
      const sat = clamp01(0.98 - (wrapDist < 0.05 ? 0.55 : 0));
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'chromatic-gears'(g, s, dir, bk, out) {
      const dL = Math.hypot(g.kx - 0.29, (g.ky - 0.5) * 0.52);
      const aL = Math.atan2((g.ky - 0.5) * 0.52, g.kx - 0.29);
      const dR = Math.hypot(g.kx - 0.71, (g.ky - 0.5) * 0.52);
      const aR = Math.atan2((g.ky - 0.5) * 0.52, g.kx - 0.71);
      const toothL = Math.exp(-Math.pow((dL - 0.21) / 0.08, 2)) * (0.55 + 0.45 * Math.cos(8 * aL - dir * s * 3.2));
      const toothR = Math.exp(-Math.pow((dR - 0.21) / 0.08, 2)) * (0.55 + 0.45 * Math.cos(8 * aR + dir * s * 3.2 + Math.PI / 8));
      const useL = toothL >= toothR;
      const v = clamp01(0.12 + Math.max(toothL, toothR) * 0.88);
      const hue = useL ? ((aL * 180) / Math.PI + s * 55) : ((aR * 180) / Math.PI + 180 - s * 55);
      hsvToRgbOut(hue, 0.97, v, bk, out);
    },

    'prism-bounce'(g, s, dir, bk, out) {
      const balls = [
        { fx: 0.43, fy: 0.67, px: 0.1, py: 0.3, h: 0 },
        { fx: 0.59, fy: 0.41, px: 0.4, py: 0.7, h: 120 },
        { fx: 0.31, fy: 0.53, px: 0.8, py: 0.2, h: 240 },
      ];
      let r = 0, gr = 0, b = 0;
      for (let i = 0; i < 3; i++) {
        const bl = balls[i];
        const bx = 0.08 + 0.84 * triWave(dir * s * bl.fx + bl.px);
        const by = 0.12 + 0.76 * triWave(s * bl.fy + bl.py);
        const d2 = Math.pow(g.kx - bx, 2) + Math.pow((g.ky - by) * 0.52, 2);
        const w = Math.exp(-d2 * 42);
        if (w > 0.02) {
          hsvToRgbOut(bl.h + s * 68, 0.96, w, bk, tmpA);
          r = Math.min(255, r + tmpA[0]);
          gr = Math.min(255, gr + tmpA[1]);
          b = Math.min(255, b + tmpA[2]);
        }
      }
      out[0] = Math.max(Math.round(10 * bk), r);
      out[1] = Math.max(Math.round(10 * bk), gr);
      out[2] = Math.max(Math.round(18 * bk), b);
    },

    'spectrum-domino'(g, s, dir, bk, out) {
      const period = 2.6;
      const u = frac(s / period);
      const waveHead = (dir > 0 ? u : 1 - u) * 76 - 4;
      const d = dir > 0 ? (waveHead - g.idx) : (g.idx - waveHead);
      let v = 0.10;
      let sat = 0.95;
      if (d >= 0 && d < 18) {
        v = 0.15 + 0.85 * Math.exp(-d * 0.22);
        if (d < 1.8) sat = 0.35;
      }
      const hue = g.idx * 8 + s * 50;
      hsvToRgbOut(hue, sat, clamp01(v), bk, out);
    },

    'rainbow-blocks'(g, s, dir, bk, out) {
      const lane = Math.floor(g.kx * 5);
      const colPhase = hashNum(lane * 17 + 5) * 3.0;
      const cycle = s * 0.75 + colPhase;
      const blockId = Math.floor(cycle);
      const u = cycle - blockId;
      const blockY = dir > 0 ? (u * 1.15 - 0.1) : (1.10 - u * 1.15);
      const dy = Math.abs(g.ky - blockY);
      const inBlock = dy < 0.19;
      const flash = (dir > 0 ? g.ky > 0.78 : g.ky < 0.22) && u > 0.76 ? 1 : 0;
      const hue = blockId * 77 + lane * 45 + s * 28;
      if (flash) {
        hsvToRgbOut(hue, 0.35, 1.0, bk, out);
      } else if (inBlock) {
        hsvToRgbOut(hue, 0.98, 0.95, bk, out);
      } else {
        hsvToRgbOut(lane * 55 + s * 20, 0.88, 0.11, bk, out);
      }
    },

    'chroma-tunnel'(g, s, dir, bk, out) {
      const boxDist = Math.max(Math.abs(g.cx) * 1.9, Math.abs(g.cy) * 3.1);
      const ring = 0.5 + 0.5 * Math.cos(boxDist * 22 - dir * s * 6.0);
      const v = 0.18 + 0.82 * Math.pow(ring, 1.5);
      const hue = boxDist * 360 - dir * s * 95;
      hsvToRgbOut(hue, 0.98, v, bk, out);
    },

    'audio-equalizer'(g, s, dir, bk, out) {
      const col = g.colGroup;
      const h1 = Math.sin(s * (2.8 + hashNum(col + 1) * 3.2) + col * 0.7);
      const h2 = Math.cos(s * (4.1 + hashNum(col + 9) * 2.5) - col * 1.1);
      const level = clamp01(0.25 + 0.75 * (0.5 + 0.25 * (h1 + h2)));
      const yFromBase = dir > 0 ? (1.0 - g.ky) : g.ky;
      const lit = yFromBase <= level;
      const peak = Math.abs(yFromBase - level) < 0.13;
      const hue = yFromBase * 240 + col * 18 + s * 35;
      if (peak) hsvToRgbOut(hue, 0.35, 1.0, bk, out);
      else if (lit) hsvToRgbOut(hue, 0.98, 0.90, bk, out);
      else hsvToRgbOut(col * 20 + s * 20, 0.85, 0.08, bk, out);
    },

    'dual-spotlights'(g, s, dir, bk, out) {
      const aim1 = 0.5 + 0.42 * Math.sin(dir * s * 1.35);
      const aim2 = 0.5 - 0.42 * Math.cos(dir * s * 1.15);
      const beam1 = Math.exp(-Math.pow((g.kx - (0.15 + aim1 * 0.7) * (0.4 + 0.6 * g.ky)) / 0.18, 2));
      const beam2 = Math.exp(-Math.pow((g.kx - (0.85 - aim2 * 0.7) * (0.4 + 0.6 * g.ky)) / 0.18, 2));
      hsvToRgbOut(s * 65 + g.ky * 80, 0.95, beam1, bk, tmpA);
      hsvToRgbOut(s * 65 + 180 + g.ky * 80, 0.95, beam2, bk, tmpB);
      out[0] = Math.min(255, Math.max(Math.round(10 * bk), tmpA[0] + tmpB[0]));
      out[1] = Math.min(255, Math.max(Math.round(10 * bk), tmpA[1] + tmpB[1]));
      out[2] = Math.min(255, Math.max(Math.round(16 * bk), tmpA[2] + tmpB[2]));
    },

    'chromatic-mosaic'(g, s, dir, bk, out) {
      let d1 = 99, d2 = 99, bestIdx = 0;
      for (let i = 0; i < 5; i++) {
        const sx = 0.5 + 0.40 * Math.sin(dir * s * (0.7 + i * 0.17) + i * 1.3);
        const sy = 0.5 + 0.36 * Math.cos(s * (0.9 + i * 0.13) + i * 2.1);
        const d = Math.hypot(g.kx - sx, (g.ky - sy) * 0.52);
        if (d < d1) { d2 = d1; d1 = d; bestIdx = i; }
        else if (d < d2) { d2 = d; }
      }
      const edge = Math.exp(-Math.pow((d2 - d1) / 0.045, 2));
      const hue = bestIdx * 72 + s * 42 + d1 * 120;
      const sat = clamp01(0.96 - edge * 0.55);
      const v = clamp01(0.45 + 0.55 * edge + (1 - d1) * 0.2);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'prism-carousel'(g, s, dir, bk, out) {
      const coord = g.kx * 3.0 + g.ky * 0.7 - dir * s * 0.9;
      const gloss = 0.35 + 0.65 * Math.pow(Math.sin(coord * Math.PI * 2), 2);
      const hue = coord * 180 + s * 25;
      hsvToRgbOut(hue, 0.96, gloss, bk, out);
    },

    'rainbow-pinwheel'(g, s, dir, bk, out) {
      const blades = Math.sin(4 * g.angle + 5.0 * g.dist - dir * s * 4.5);
      const v = 0.12 + 0.88 * smoothstep(-0.2, 0.75, blades);
      const hue = g.angleDeg * 2 + g.dist * 240 - dir * s * 80;
      hsvToRgbOut(hue, 0.98, v, bk, out);
    },

    'spectrum-tide'(g, s, dir, bk, out) {
      const tideLine = 0.5 + 0.38 * Math.sin(dir * s * 1.15) + 0.09 * Math.sin(g.ky * 8.0 + s * 2.5);
      const dist = g.kx - tideLine;
      const foam = Math.exp(-dist * dist * 55);
      const submerged = dist < 0 ? 0.65 : 0.16;
      const hue = (dist < 0 ? 185 : 275) + g.kx * 180 + s * 45;
      const sat = clamp01(0.96 - foam * 0.55);
      hsvToRgbOut(hue, sat, clamp01(submerged + foam * 0.85), bk, out);
    },

    'chroma-grid'(g, s, dir, bk, out) {
      const px = frac(dir * s * 0.75);
      const py = frac(s * 0.95);
      const lx = Math.exp(-Math.pow((g.kx - px) / 0.07, 2));
      const ly = Math.exp(-Math.pow((g.ky - py) / 0.16, 2));
      const cross = Math.min(1, lx * ly * 2.2);
      const v = clamp01(0.10 + Math.max(lx, ly) * 0.82 + cross * 0.35);
      const hue = (lx >= ly ? px : py) * 360 + s * 60;
      const sat = clamp01(0.97 - cross * 0.60);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'rainbow-rose'(g, s, dir, bk, out) {
      const a = g.angle - dir * s * 0.85;
      const rRose = 0.42 * Math.abs(Math.cos(2.5 * a));
      const petal = Math.exp(-Math.pow((g.dist - rRose) / 0.09, 2));
      const inner = Math.exp(-g.dist * g.dist * 32) * 0.5;
      const v = clamp01(0.12 + Math.max(petal, inner) * 0.88);
      const hue = (a * 180) / Math.PI + g.dist * 280 + s * 50;
      hsvToRgbOut(hue, 0.97, v, bk, out);
    },

    'spectral-confetti'(g, s, dir, bk, out) {
      const rate = 2.4;
      const slot = Math.floor(s * rate + g.seed * 12);
      const age = frac(s * rate + g.seed * 12);
      const active = hashNum(slot * 31 + g.idx * 7 + (dir > 0 ? 1 : 2)) > 0.64;
      const pop = active ? Math.exp(-age * 3.6) : 0;
      const v = clamp01(0.10 + pop * 0.90);
      const hue = hashNum(slot * 19 + g.idx * 13) * 360 + s * 35;
      const sat = clamp01(0.98 - (age < 0.12 && active ? 0.35 : 0));
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'boomerang-arc'(g, s, dir, bk, out) {
      const swing = Math.sin(dir * s * 1.9);
      const arcX = 0.5 + 0.38 * swing - 0.16 * Math.cos(g.ky * Math.PI) * Math.sign(swing || 1);
      const d = g.kx - arcX;
      const glow = Math.exp(-d * d * 32);
      const hue = g.ky * 210 + s * 85 + d * 160;
      hsvToRgbOut(hue, 0.97, clamp01(0.12 + glow * 0.88), bk, out);
    },

    'standing-waves'(g, s, dir, bk, out) {
      const m = 2 + Math.floor(frac(s * 0.12) * 3);
      const n = 3 + ((m + 1) % 3);
      const nodal = Math.cos(n * Math.PI * g.kx) * Math.cos(m * Math.PI * g.ky)
                  - Math.cos(m * Math.PI * g.kx) * Math.cos(n * Math.PI * g.ky);
      const amp = Math.sin(dir * s * 2.8) * nodal;
      const v = clamp01(0.20 + Math.abs(amp) * 0.90);
      const hue = (amp >= 0 ? 0 : 180) + g.kx * 180 + s * 48;
      hsvToRgbOut(hue, 0.96, v, bk, out);
    },

    'chroma-quasar'(g, s, dir, bk, out) {
      const core = Math.exp(-g.dist * g.dist * 38);
      const jet = Math.exp(-Math.pow((g.ky - 0.5) / 0.14, 2)) * (0.5 + 0.5 * Math.cos(g.kx * 14 - dir * s * 8.0));
      const disk = Math.exp(-Math.pow((g.dist - 0.24) / 0.08, 2)) * (0.55 + 0.45 * Math.sin(g.angle * 3 + s * 3));
      const v = clamp01(0.08 + Math.max(core, jet * 0.88, disk * 0.72));
      const hue = g.kx * 260 + g.angleDeg + s * 65;
      const sat = clamp01(0.96 - core * 0.65);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'rainbow-clockwork'(g, s, dir, bk, out) {
      const secA = posMod(dir * s * 1.6, TAU);
      const minA = posMod(dir * s * 0.35, TAU);
      const dSec = Math.abs(Math.atan2(Math.sin(g.angle - secA), Math.cos(g.angle - secA)));
      const dMin = Math.abs(Math.atan2(Math.sin(g.angle - minA), Math.cos(g.angle - minA)));
      const hand1 = Math.exp(-dSec * dSec * 18);
      const hand2 = Math.exp(-dMin * dMin * 10) * (g.dist < 0.34 ? 1 : 0.35);
      const ticks = g.dist > 0.33 ? 0.28 + 0.20 * Math.pow(Math.cos(6 * g.angle), 6) : 0.10;
      const v = clamp01(Math.max(ticks, hand1, hand2));
      const hue = g.angleDeg + s * 55 + (hand1 > hand2 ? 0 : 120);
      hsvToRgbOut(hue, 0.96, v, bk, out);
    },

    'spectral-matrix'(g, s, dir, bk, out) {
      const diamond = Math.abs(g.cx) + Math.abs(g.cy) * 1.75;
      const wave = 0.5 + 0.5 * Math.cos(diamond * 22 - dir * s * 5.2);
      const hue = diamond * 380 - dir * s * 90;
      hsvToRgbOut(hue, 0.98, 0.18 + wave * 0.82, bk, out);
    },

    'chroma-ribbon'(g, s, dir, bk, out) {
      const ribbonY = 0.5 + 0.35 * Math.sin(g.kx * 4.5 - dir * s * 2.4) * Math.cos(s * 0.65);
      const d = Math.abs(g.ky - ribbonY);
      const ribbon = Math.exp(-d * d * 24);
      const highlight = Math.exp(-d * d * 95) * 0.35;
      const hue = g.kx * 300 + s * 55;
      const sat = clamp01(0.98 - highlight);
      hsvToRgbOut(hue, sat, clamp01(0.10 + ribbon * 0.90), bk, out);
    },

    'rainbow-stardust'(g, s, dir, bk, out) {
      const cloud = 0.5 + 0.5 * Math.sin(g.kx * 4.2 + dir * s * 0.8) * Math.cos(g.ky * 3.8 - s * 0.6);
      const dust = Math.pow(0.5 + 0.5 * Math.sin(s * (3.2 + g.seed * 4.5) + g.seed * 50), 8);
      const v = clamp01(0.14 + cloud * 0.42 + dust * 0.80);
      const hue = g.kx * 240 + g.ky * 140 + s * 42 + dust * 60;
      const sat = clamp01(0.95 - dust * 0.5);
      hsvToRgbOut(hue, sat, v, bk, out);
    },

    'newtons-cradle'(g, s, dir, bk, out) {
      const cyc = triWave(s * 0.55); // 0 -> 1 -> 0
      const activeX = cyc < 0.5 ? (0.06 + (0.5 - cyc) * 0.72) : (0.94 - (cyc - 0.5) * 0.72);
      const swingX = dir > 0 ? activeX : (1 - activeX);
      const ball = Math.exp(-Math.pow((g.kx - swingX) / 0.09, 2));
      const midBeads = (g.kx > 0.36 && g.kx < 0.64)
        ? 0.25 + 0.25 * Math.exp(-Math.pow((cyc - 0.5) / 0.06, 2))
        : 0.08;
      const v = clamp01(Math.max(midBeads, ball));
      const hue = g.kx * 300 + s * 75;
      hsvToRgbOut(hue, 0.96, v, bk, out);
    },

    'prism-hex'(g, s, dir, bk, out) {
      const k = 10.5;
      const x = g.kx - dir * s * 0.22;
      const y = g.ky * 0.52;
      const w1 = Math.sin(x * k);
      const w2 = Math.sin((0.5 * x + 0.866 * y) * k);
      const w3 = Math.sin((-0.5 * x + 0.866 * y) * k);
      const hex = (w1 + w2 + w3) / 3;
      const v = 0.28 + 0.72 * Math.pow(0.5 + 0.5 * hex, 1.4);
      const hue = 180 + hex * 180 + g.kx * 120 + s * 48;
      hsvToRgbOut(hue, 0.97, v, bk, out);
    },

    // -------------------------------------------------------------------
    // 20 Non-Rainbow Curated Color-Theme Effects
    // -------------------------------------------------------------------
    'cyberpunk-city'(g, s, dir, bk, out) {
      const scanX = Math.exp(-Math.pow((g.kx - frac(dir * s * 0.48)) / 0.10, 2));
      const neonY = Math.exp(-Math.pow((g.ky - (0.5 + 0.35 * Math.sin(s * 1.4 + g.kx * 4))) / 0.16, 2));
      const flicker = hashNum(Math.floor(s * 8) + g.idx) > 0.93 ? 1.0 : 0.78;
      const t = clamp01((scanX * 0.7 + neonY * 0.6) * flicker);
      const mixRatio = 0.5 + 0.5 * Math.sin(g.kx * 5 - dir * s * 1.8);
      mixRgbOut(PAL.CYBER_CYAN, PAL.CYBER_PINK, mixRatio, 1, tmpA);
      mixRgbOut(PAL.CYBER_DARK, tmpA, 0.18 + t * 0.82, bk, out);
    },

    'matrix-rain'(g, s, dir, bk, out) {
      const col = g.colGroup;
      const colSpeed = 0.65 + hashNum(col + 5) * 0.8;
      const colPhase = hashNum(col + 23) * 6.0;
      const rawDrop = frac(s * 0.72 * colSpeed + colPhase) * 1.45;
      const dropY = dir > 0 ? rawDrop : (1.45 - rawDrop);
      const dy = dir > 0 ? (dropY - g.ky) : (g.ky - (dropY - 0.45));
      if (dy >= 0 && dy < 0.70) {
        const tail = Math.exp(-dy * 4.5);
        if (dy < 0.085) mixRgbOut(PAL.MATRIX_GREEN, PAL.MATRIX_HEAD, 1 - dy / 0.085, bk, out);
        else mixRgbOut(PAL.MATRIX_BG, PAL.MATRIX_GREEN, tail, bk, out);
      } else {
        const dim = 0.5 + 0.5 * Math.sin(s * 3 + g.seed * 20);
        mixRgbOut(PAL.MATRIX_BG, PAL.MATRIX_GREEN, 0.05 + dim * 0.07, bk, out);
      }
    },

    'inferno-embers'(g, s, dir, bk, out) {
      const rise = dir > 0 ? (1 - g.ky) : g.ky;
      const coal = Math.pow(1 - rise * 0.65, 1.4) * (0.55 + 0.45 * Math.sin(g.kx * 8 + s * 2.5));
      const spark = Math.pow(0.5 + 0.5 * Math.sin(g.ky * 12 + dir * s * 6.5 + g.seed * 35), 7);
      const heat = clamp01(coal * 0.82 + spark * 0.75);
      ramp3Out(PAL.INFERNO_DARK, PAL.INFERNO_MID, PAL.INFERNO_SPARK, heat, bk, out);
    },

    'cryo-glacier'(g, s, dir, bk, out) {
      const drift = 0.5 + 0.5 * Math.sin(g.kx * 6.2 - g.ky * 4.5 + dir * s * 1.1);
      const crack = Math.pow(0.5 + 0.5 * Math.cos(g.kx * 13 + g.ky * 11 - dir * s * 0.7), 6);
      ramp3Out(PAL.CRYO_DEEP, PAL.CRYO_BLUE, PAL.CRYO_ICE, clamp01(drift * 0.75 + crack * 0.55), bk, out);
    },

    'synthwave-sunset'(g, s, dir, bk, out) {
      const horizon = 0.52 + 0.08 * Math.sin(s * 1.3);
      const stripe = Math.sin((g.ky - dir * s * 0.25) * 28);
      if (g.ky < horizon) {
        const sun = Math.exp(-Math.pow((g.kx - 0.5) / 0.26, 2) - Math.pow((g.ky - 0.28) / 0.25, 2));
        const band = (0.5 + 0.5 * stripe) * 0.25;
        ramp3Out(PAL.SYNTH_PINK, PAL.SYNTH_GOLD, [255, 236, 170], clamp01(sun * 0.85 + band), bk, out);
      } else {
        const gridPulse = 0.5 + 0.5 * Math.cos(g.kx * 12 - dir * s * 2.2);
        mixRgbOut(PAL.SYNTH_VIOLET, PAL.SYNTH_PINK, 0.22 + gridPulse * 0.55, bk, out);
      }
    },

    'blood-moon'(g, s, dir, bk, out) {
      const moonX = 0.5 + 0.22 * Math.sin(dir * s * 0.7);
      const shadowX = moonX + 0.18 * Math.cos(dir * s * 0.9);
      const dMoon = Math.hypot(g.kx - moonX, (g.ky - 0.5) * 0.52);
      const dShad = Math.hypot(g.kx - shadowX, (g.ky - 0.5) * 0.52);
      const corona = Math.exp(-Math.pow((dMoon - 0.22) / 0.09, 2));
      const disc = dMoon < 0.22 ? clamp01((dShad - 0.11) / 0.12) : 0;
      const t = clamp01(Math.max(corona, disc * 0.85));
      ramp3Out(PAL.BLOOD_DARK, PAL.BLOOD_RED, PAL.BLOOD_RIM, t, bk, out);
    },

    'toxic-surge'(g, s, dir, bk, out) {
      const b1 = Math.sin(g.kx * 7 + dir * s * 2.2) * Math.cos(g.ky * 6 - s * 1.5);
      const b2 = Math.sin(g.dist * 16 - dir * s * 3.1);
      const t = clamp01(0.25 + (0.5 + 0.25 * (b1 + b2)) * 0.75);
      ramp3Out(PAL.TOXIC_DARK, PAL.TOXIC_LIME, PAL.TOXIC_GLOW, t, bk, out);
    },

    'abyssal-biolum'(g, s, dir, bk, out) {
      const driftX = 0.5 + 0.34 * Math.sin(dir * s * 0.85);
      const driftY = 0.5 + 0.25 * Math.cos(s * 0.65);
      const d = Math.hypot(g.kx - driftX, (g.ky - driftY) * 0.52);
      const pulse = Math.exp(-d * d * 14) * (0.6 + 0.4 * Math.sin(s * 2.8 - d * 14));
      const plankton = Math.pow(0.5 + 0.5 * Math.sin(s * 2.1 + g.seed * 30), 6) * 0.55;
      ramp3Out(PAL.ABYSS_DARK, PAL.ABYSS_AQUA, PAL.ABYSS_MINT, clamp01(Math.max(pulse, plankton)), bk, out);
    },

    'molten-gold'(g, s, dir, bk, out) {
      const sweep = 0.5 + 0.5 * Math.sin(g.kx * 7.5 + g.ky * 3.2 - dir * s * 2.3);
      const glint = Math.pow(sweep, 3.2);
      ramp3Out(PAL.GOLD_BRONZE, PAL.GOLD_MID, PAL.GOLD_SHINE, clamp01(0.18 + sweep * 0.52 + glint * 0.35), bk, out);
    },

    'void-amethyst'(g, s, dir, bk, out) {
      const facet = Math.abs(Math.sin(g.cx * 9 + dir * s * 1.4) + Math.cos(g.cy * 11 - s * 1.1)) * 0.5;
      const pulse = 0.5 + 0.5 * Math.cos(g.dist * 14 - dir * s * 2.5);
      ramp3Out(PAL.VOID_BG, PAL.VOID_PURPLE, PAL.VOID_ORCHID, clamp01(facet * 0.65 + pulse * 0.40), bk, out);
    },

    'sakura-breeze'(g, s, dir, bk, out) {
      const wind = g.kx * 0.9 - g.ky * 0.7 - dir * s * 0.65;
      const petal = Math.pow(0.5 + 0.5 * Math.sin(wind * 13 + g.seed * 18), 5);
      const gust = 0.5 + 0.5 * Math.sin(g.kx * 4 - dir * s * 1.3);
      ramp3Out(PAL.SAKURA_NIGHT, PAL.SAKURA_ROSE, PAL.SAKURA_PINK, clamp01(gust * 0.32 + petal * 0.78), bk, out);
    },

    'arctic-cobalt'(g, s, dir, bk, out) {
      const period = 1.1;
      const strikeId = Math.floor(s / period);
      const age = (s - strikeId * period) / period;
      const boltY = 0.5 + 0.34 * Math.sin(g.kx * 12 + strikeId * 3.1);
      const arc = Math.exp(-Math.pow((g.ky - boltY) / 0.12, 2)) * Math.exp(-age * 5.2);
      const surge = 0.25 + 0.25 * Math.sin(g.kx * 6 - dir * s * 2.0);
      ramp3Out(PAL.COBALT_BG, PAL.COBALT_BLUE, PAL.COBALT_ARC, clamp01(surge + arc * 0.95), bk, out);
    },

    'emerald-aurora'(g, s, dir, bk, out) {
      const wave = 0.5 + 0.5 * Math.sin(g.kx * 5.5 + Math.sin(g.ky * 5 + s) - dir * s * 1.7);
      const shimmer = 0.7 + 0.3 * Math.cos(g.ky * 9 - s * 2.4);
      ramp3Out(PAL.EMERALD_DARK, PAL.EMERALD_JADE, PAL.EMERALD_TEAL, clamp01(wave * shimmer), bk, out);
    },

    'candy-frost'(g, s, dir, bk, out) {
      const swirl = 0.5 + 0.5 * Math.sin(g.kx * 4.5 + g.ky * 3.5 - dir * s * 1.6);
      const highlight = 0.5 + 0.5 * Math.cos(g.dist * 10 + s * 1.9);
      ramp3Out(PAL.CANDY_PINK, PAL.CANDY_LAV, PAL.CANDY_BLUE, clamp01(swirl * 0.72 + highlight * 0.28), bk, out);
    },

    'reactor-core'(g, s, dir, bk, out) {
      const core = Math.exp(-g.dist * g.dist * 20) * (0.65 + 0.35 * Math.sin(s * 4.5));
      const rim = clamp01((g.dist - 0.26) / 0.24);
      const sweep = 0.5 + 0.5 * Math.cos(g.angle * 2 - dir * s * 3.8);
      if (core > rim * sweep) {
        mixRgbOut(PAL.REACTOR_DARK, PAL.REACTOR_BLUE, clamp01(0.2 + core), bk, out);
      } else {
        mixRgbOut(PAL.REACTOR_DARK, PAL.REACTOR_AMBER, clamp01(0.15 + rim * sweep * 0.85), bk, out);
      }
    },

    'crimson-pulse'(g, s, dir, bk, out) {
      const rate = 0.9;
      const p = frac(s * rate);
      const thump = Math.exp(-Math.pow((p - 0.14) / 0.08, 2)) + 0.7 * Math.exp(-Math.pow((p - 0.35) / 0.09, 2));
      const wave = Math.exp(-Math.pow((g.kx - frac(dir * s * 0.85)) / 0.14, 2));
      const t = clamp01(0.16 + thump * 0.52 + wave * 0.45);
      ramp3Out(PAL.CRIMSON_BG, PAL.CRIMSON_RED, PAL.CRIMSON_PEAK, t, bk, out);
    },

    'desert-mirage'(g, s, dir, bk, out) {
      const dune = 0.5 + 0.5 * Math.sin(g.kx * 5.2 + g.ky * 2.5 - dir * s * 1.4);
      const heat = 0.5 + 0.5 * Math.sin(g.ky * 14 + s * 4.5 + g.kx * 3);
      ramp3Out(PAL.DUNE_DARK, PAL.DUNE_OCHRE, PAL.DUNE_IVORY, clamp01(dune * 0.78 + heat * 0.22), bk, out);
    },

    'obsidian-ember'(g, s, dir, bk, out) {
      const vein1 = Math.abs(Math.sin(g.kx * 7.2 + Math.cos(g.ky * 6.5) - dir * s * 0.75));
      const vein2 = Math.abs(Math.cos(g.ky * 8.0 - Math.sin(g.kx * 5.5) + s * 0.55));
      const crack = Math.pow(1 - Math.min(vein1, vein2), 3.2);
      const pulse = 0.65 + 0.35 * Math.sin(s * 2.2 + g.dist * 6);
      ramp3Out(PAL.MAGMA_CRUST, PAL.MAGMA_LAVA, PAL.MAGMA_CORE, clamp01(crack * pulse * 1.15), bk, out);
    },

    'starlight-velvet'(g, s, dir, bk, out) {
      const twinkle = Math.pow(0.5 + 0.5 * Math.sin(s * (2.0 + g.seed * 4.0) + g.seed * 42 + dir * g.kx * 2), 8);
      const target = g.seed > 0.5 ? PAL.STAR_COOL : PAL.STAR_WARM;
      mixRgbOut(PAL.STAR_VELVET, target, clamp01(0.08 + twinkle * 0.92), bk, out);
    },

    'vapor-mint'(g, s, dir, bk, out) {
      const wave = 0.5 + 0.5 * Math.sin(g.kx * 5.8 - g.ky * 3.8 + dir * s * 2.1);
      const pulse = 0.5 + 0.5 * Math.cos(g.dist * 11 - s * 1.8);
      ramp3Out(PAL.VAPOR_DARK, PAL.VAPOR_INDIGO, PAL.VAPOR_MINT, clamp01(wave * 0.72 + pulse * 0.28), bk, out);
    },
  };

  const api = {
    RAINBOW_EFFECT_DEFS,
    THEME_EFFECT_DEFS,
    EXTRA_EFFECT_DEFS,
    RENDERERS,
    buildKeyGeometry,
    hsvToRgbOut,
    hsvToRgbArr,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (globalScope) {
    globalScope.HYDRA_EFFECTS = api;
  }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
