// Draws the raked-sand gardens behind `[data-garden]` sections: straight rake
// lines, broken around stones, with ripples slowly drifting outward from each
// stone. Each stone stands for a feed; the ripples are new posts arriving. The
// home garden's stone pulses, alternating orange and blue, and each pulse
// sends out one ring of its colour.

const RING = 9;
const FRAME_MS = 1000 / 30;
const RIPPLE_PERIOD_S = 8;
const POP_S = 1;
const POP_RISE_S = 0.12;
const POP_SWELL = 0.08;
const PULSE_RING_S = 5;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");

let palette = readPalette();

function readPalette() {
  const style = getComputedStyle(document.documentElement);
  const v = (name) => style.getPropertyValue(name).trim();
  return {
    line: v("--sand-line"),
    sunHighlight: v("--sun-highlight"),
    sun: v("--sun"),
    ember: v("--ember"),
    signal: v("--signal"),
    signalHighlight: v("--signal-highlight"),
    signalMid: v("--signal-mid"),
    signalDeep: v("--signal-deep"),
    stoneLight: v("--stone-light"),
    stoneDark: v("--stone-dark")
  };
}

function placeStones(kind, w, h) {
  if (kind === "page") {
    if (w < 560) {
      return [];
    }
    return [{ x: w - Math.max(70, w * 0.12), y: h * 0.5, r: 14, sun: true }];
  }

  // Home: one dark stone a little left of centre, with an ember ripple.
  const r = Math.max(18, Math.min(w, h) * 0.11);
  return [{ x: w * 0.38, y: h * 0.5, r, pulse: true }];
}

function drawGarden(garden, t) {
  const canvas = garden.canvas;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) {
    return;
  }

  if (
    canvas.width !== Math.round(w * dpr) ||
    canvas.height !== Math.round(h * dpr)
  ) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    garden.stones = null;
  }

  if (!garden.stones) {
    garden.stones = placeStones(garden.kind, w, h);
    garden.rings = garden.kind === "page" ? 3 : 5;
  }

  const { stones, rings } = garden;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.line;

  // Rake lines, broken where they would cross a stone's ripples.
  const drift = t * 0.05;
  for (let y = 8; y < h; y += RING) {
    ctx.beginPath();
    let drawing = false;
    for (let x = 0; x <= w; x += 3) {
      const inside = stones.some(
        (st) => Math.hypot(x - st.x, y - st.y) < st.r + RING * rings + 4
      );
      if (inside) {
        drawing = false;
        continue;
      }
      const yy = y + Math.sin(x / 140 + y / 60 + drift) * 1.2;
      if (drawing) {
        ctx.lineTo(x, yy);
      } else {
        ctx.moveTo(x, yy);
        drawing = true;
      }
    }
    ctx.stroke();
  }

  // Ripples drift outward; the innermost fades in as the outermost fades out.
  const phase = (t / RIPPLE_PERIOD_S) % 1;
  for (const st of stones) {
    for (let k = 0; k < rings; k++) {
      let alpha = 1;
      if (k === 0) {
        alpha = phase;
      } else if (k === rings - 1) {
        alpha = 1 - phase;
      }
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r + RING * (k + phase) + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;

  // Pulsing stones alternate: one cycle orange, the next blue. Each pulse
  // makes the stone pop with colour for about a second, and sends out one ring
  // of the same colour that spreads and fades over PULSE_RING_S. With reduced
  // motion the stone simply stays orange.
  const blue = Math.floor(t / RIPPLE_PERIOD_S) % 2 === 1;
  const glow = reducedMotion.matches ? 1 : popGlow(phase * RIPPLE_PERIOD_S);
  const spread = Math.min(1, (phase * RIPPLE_PERIOD_S) / PULSE_RING_S);
  for (const st of stones.filter((s) => s.pulse && spread < 1)) {
    const reach = RING * rings + 30;
    ctx.globalAlpha = 0.9 * (1 - spread);
    ctx.strokeStyle = blue ? palette.signal : palette.ember;
    ctx.beginPath();
    ctx.arc(st.x, st.y, st.r + 4 + reach * spread, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (const st of stones) {
    if (st.sun) {
      fillStone(ctx, st, [palette.sunHighlight, palette.sun, palette.ember]);
    } else {
      fillStone(ctx, st, [palette.stoneLight, palette.stoneDark]);
      if (st.pulse && glow > 0) {
        ctx.globalAlpha = glow;
        fillStone(
          ctx,
          { ...st, r: st.r * (1 + POP_SWELL * glow) },
          blue
            ? [palette.signalHighlight, palette.signalMid, palette.signalDeep]
            : [palette.sunHighlight, palette.sun, palette.ember]
        );
        ctx.globalAlpha = 1;
      }
    }
  }
}

// How lit a pulsing stone is, `s` seconds into its cycle: up fast, then back
// to grey by POP_S.
function popGlow(s) {
  if (s < POP_RISE_S) {
    return s / POP_RISE_S;
  }
  return Math.pow(Math.max(0, 1 - (s - POP_RISE_S) / (POP_S - POP_RISE_S)), 2);
}

// Fills a stone with a radial gradient lit from the upper left. With three
// colours the middle one sits at 70%.
function fillStone(ctx, st, colors) {
  const g = ctx.createRadialGradient(
    st.x - st.r * 0.3,
    st.y - st.r * 0.4,
    st.r * 0.1,
    st.x,
    st.y,
    st.r
  );
  g.addColorStop(0, colors[0]);
  if (colors.length === 3) {
    g.addColorStop(0.7, colors[1]);
  }
  g.addColorStop(1, colors[colors.length - 1]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(st.x, st.y, st.r, st.r * 0.92, -0.3, 0, Math.PI * 2);
  ctx.fill();
}

// Counts the home page's "loading garden" label and bar up from 0% to 100%.
// Without script, or with reduced motion, both simply show 100%.
const LOADER_MS = 2500;

function runLoader() {
  const pct = document.querySelector("[data-loader-pct]");
  const fill = document.querySelector("[data-loader-fill]");
  if (!pct || !fill || reducedMotion.matches) {
    return;
  }

  const show = (p) => {
    pct.textContent = String(p);
    fill.style.width = `${p}%`;
  };
  show(0);

  const start = performance.now();
  const step = (ts) => {
    const t = Math.min(1, (ts - start) / LOADER_MS);
    const eased = 1 - Math.pow(1 - t, 3);
    show(Math.round(eased * 100));
    if (t < 1) {
      requestAnimationFrame(step);
    }
  };
  requestAnimationFrame(step);
}

document.addEventListener("DOMContentLoaded", runLoader);

document.addEventListener("DOMContentLoaded", () => {
  const gardens = [...document.querySelectorAll("[data-garden]")].map((el) => ({
    el,
    kind: el.dataset.garden,
    canvas: el.querySelector("canvas"),
    visible: true,
    stones: null,
    rings: 6
  }));
  if (gardens.length === 0) {
    return;
  }

  const start = performance.now();
  const now = () =>
    reducedMotion.matches ? 0 : (performance.now() - start) / 1000;
  const drawAll = () => gardens.forEach((g) => drawGarden(g, now()));

  let last = 0;
  const tick = (ts) => {
    if (reducedMotion.matches) {
      return;
    }
    if (ts - last >= FRAME_MS) {
      last = ts;
      gardens.filter((g) => g.visible).forEach((g) => drawGarden(g, now()));
    }
    requestAnimationFrame(tick);
  };

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const garden = gardens.find((g) => g.el === entry.target);
      garden.visible = entry.isIntersecting;
    }
  });
  gardens.forEach((g) => observer.observe(g.el));

  const resizeObserver = new ResizeObserver(() => {
    gardens.forEach((g) => (g.stones = null));
    drawAll();
  });
  gardens.forEach((g) => resizeObserver.observe(g.el));

  darkScheme.addEventListener("change", () => {
    palette = readPalette();
    drawAll();
  });
  reducedMotion.addEventListener("change", () => {
    drawAll();
    if (!reducedMotion.matches) {
      requestAnimationFrame(tick);
    }
  });

  document.fonts?.ready.then(() => {
    gardens.forEach((g) => (g.stones = null));
    drawAll();
  });

  drawAll();
  requestAnimationFrame(tick);
});
