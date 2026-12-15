import { world } from "./geografia.js";
import { createSleigh } from "./trineo.js";
import {
  drawWireframeSanta,
  drawWireframeGift,
  drawIntegrityShield,
} from "./santa.js";

const T = window.THREE,
  D = window.d3;
const countries = window.topojson.feature(world, world.objects.features);

export function createStage(stage, cities, visit) {
  const canvas = stage.querySelector("canvas"),
    ctx = canvas.getContext("2d");

  // Capas separadas para evitar repintar el cielo estático en cada fotograma:
  // .layer-sky (estática, z:-3) -> .layer-aurora (mix-blend-mode:screen, z:-2)
  // -> canvas.sky (globo + árbol + ruta, z:-1) -> .layer-fx (60fps nieve/trineo/datos, z:0)
  const skyLayer = document.createElement("canvas"),
    auroraLayer = document.createElement("canvas"),
    foreground = document.createElement("canvas");
  skyLayer.className = "layer layer-sky";
  auroraLayer.className = "layer layer-aurora";
  foreground.className = "layer layer-fx";
  for (const layer of [skyLayer, auroraLayer, foreground]) {
    layer.setAttribute("aria-hidden", "true");
  }
  stage.prepend(skyLayer, auroraLayer, foreground);

  const skyCtx = skyLayer.getContext("2d"),
    auCtx = auroraLayer.getContext("2d"),
    fg = foreground.getContext("2d");

  // Aurora renderizada en buffer compacto y suavizada por la GPU al escalar.
  const AU_W = 240,
    AU_H = 128;
  auroraLayer.width = AU_W;
  auroraLayer.height = AU_H;

  let dest = -1,
    spin = 0,
    lon = -56,
    lat = 2,
    focusIds = [],
    step = 0;
  let W = 0,
    H = 0,
    pixel = 1,
    cx = 0,
    cy = 0,
    R = 100,
    tx = 0,
    base = 0,
    height = 100,
    small = false,
    projection = null;
  let compact = false,
    sledX = 0,
    sledY = 0,
    sledSize = 100;

  // Inercia táctil al soltar el arrastre del globo o del árbol.
  let velSpin = 0,
    velLon = 0,
    velLat = 0;

  const settings = { stars: true, light: "#ecc978", showRoute: true };
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b)),
    pi = Math.PI,
    rad = pi / 180;

  let seed = 5267;
  const rnd = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;

  const scene = new T.Scene(),
    tree = new T.Group(),
    earth = new T.Group();
  scene.add(tree, earth);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
  camera.position.z = 2000;

  function vec(r, a, h) {
    return new T.Vector3(r * Math.sin(a), h, r * Math.cos(a));
  }
  const radius = (v) =>
    0.018 + 0.385 * v + 0.042 * Math.sin((v * 8.3 - 0.24) * pi * 2) * v;

  const lamps = [],
    twigs = [],
    ribbons = [],
    merkleNodes = [],
    cityStars = [],
    treeMotes = [];
  let defects = new Map(), previousDefects = new Map(), highlightOrder = -1, effect = null;
  const cityStarByCity = new Map();
  let codes = [],
    danger = new Set(),
    affected = new Set(),
    // Estrella = raíz del árbol de Merkle: ok (coinciden), alert (difieren) o pending.
    starState = "pending",
    scanStart = -10000;

  // Estructura de árbol binario de Merkle incrustada en 3D dentro del árbol navideño.
  {
    const levels = [
      [{ v: 0.03, a: 0 }],
      [
        { v: 0.24, a: -0.75 },
        { v: 0.24, a: 0.75 },
      ],
      [
        { v: 0.48, a: -1.15 },
        { v: 0.48, a: -0.35 },
        { v: 0.48, a: 0.35 },
        { v: 0.48, a: 1.15 },
      ],
      [
        { v: 0.74, a: -1.45 },
        { v: 0.74, a: -0.88 },
        { v: 0.74, a: -0.52 },
        { v: 0.74, a: -0.14 },
        { v: 0.74, a: 0.14 },
        { v: 0.74, a: 0.52 },
        { v: 0.74, a: 0.88 },
        { v: 0.74, a: 1.45 },
      ],
    ];
    levels.forEach((level, depth) => {
      for (const {v, a} of level) {
        const p = vec(radius(v) * (depth === 0 ? 0.1 : 0.86), a, 1 - v);
        merkleNodes.push({p, depth, v});
      }
    });
  }

  function setLights(rows, trial) {
    codes = trial.map((id) => rows.findIndex((row) => row.id === id));
    lamps.length = 0;
    seed = 5267;
    for (let i = 0; i < rows.length; i++) {
      let v = Math.sqrt((i + 0.4) / rows.length) * 0.969,
        a = i * 2.39996 + 0.12 * rnd();
      const k = codes.indexOf(i);
      if (k !== -1) {
        v = [0.41, 0.66, 0.82][k];
        a = [0.52, -0.4, 0.32][k];
      }
      const p = vec(radius(v) + 0.008 + 0.013 * rnd(), a, 1 - v);
      lamps.push({
        p,
        city: rows[i].city,
        size: 0.64 + 0.84 * rnd(),
        col: rnd() < 0.41 ? 0 : rnd() < 0.84 ? 1 : 2,
        phase: rnd() * pi * 2,
        speed: 1.4 + rnd() * 2.4,
        k,
      });
    }
    bulbs.geometry.dispose();
    bulbs.geometry = new T.BufferGeometry().setFromPoints(
      lamps.map((l) => l.p),
    );

    // Una estrella seleccionable visible en el árbol por cada destino activo del globo.
    cityStars.length = 0;
    cityStarByCity.clear();
    const activeCities = [];
    for (let i = 0; i < cities.length; i++) {
      if (cities[i][2] > 0) activeCities.push(i);
    }
    const trialPos = [
      { v: 0.39, a: 0.42 },
      { v: 0.62, a: -0.46 },
      { v: 0.79, a: 0.24 },
    ];
    const others = activeCities.filter((c) => !focusIds.includes(c));
    focusIds.forEach((cityId, k) => {
      if (cityId < 0 || !cities[cityId]?.[2] || cityStarByCity.has(cityId)) return;
      const { v, a } = trialPos[k] || { v: 0.5, a: 0 };
      const star = {
        city: cityId,
        p: vec(radius(v) + 0.024, a, 1 - v),
        trialIndex: k,
        phase: k * 1.7 + 0.5,
      };
      cityStars.push(star);
      cityStarByCity.set(cityId, star);
    });
    const goldenAngle = 2.3999632;
    others.forEach((cityId, idx) => {
      const frac = (idx + 0.5) / Math.max(1, others.length);
      const v = 0.14 + Math.sqrt(frac) * 0.77;
      // Evita solaparse con los ángulos frontales reservados al lote de ensayo.
      const a = (idx + 3) * goldenAngle + 0.65;
      const star = {
        city: cityId,
        p: vec(radius(v) + 0.022, a, 1 - v),
        trialIndex: -1,
        phase: (idx * 0.73) % (pi * 2),
      };
      cityStars.push(star);
      cityStarByCity.set(cityId, star);
    });
  }

  // Ramas del árbol: densidad optimizada y rica en profundidad.
  for (let layer = 0; layer < 16; layer++) {
    const v = 0.048 + layer * 0.058,
      n = 11 + Math.floor(v * 26);
    for (let j = 0; j < n; j++) {
      const a = ((j + 0.4 * rnd()) * 2 * pi) / n + layer * 0.47,
        r = radius(v) * (0.89 + 0.13 * rnd()),
        b = 1 - v;
      const p = vec(0.15 * r, a, b + 0.055),
        tip = vec(r, a, b - 0.018 - rnd() * 0.025),
        side = vec(r * 0.76, a + 0.24, b + 0.004);
      twigs.push({ p, tip, side, c: Math.floor(rnd() * 4) });
      for (let i = 0; i < 7; i++) {
        const q1 = p.clone().lerp(tip, i / 8),
          q2 = vec(
            r * (0.42 + 0.088 * i),
            a + (rnd() - 0.5) * 0.42,
            b + 0.04 - i * 0.011 + rnd() * 0.028,
          );
        twigs.push({ p: q1, tip: q2, side: null, c: Math.floor(rnd() * 5) });
      }
    }
  }
  // Buffers reutilizables (cero asignaciones por fotograma al girar el árbol).
  const twigProjected = twigs.map((o) => ({
    ax: 0,
    ay: 0,
    bx: 0,
    by: 0,
    bz: 0,
    sx: 0,
    sy: 0,
    hasSide: Boolean(o.side),
    c: o.c,
  }));

  for (let i = 0; i <= 360; i++) {
    const v = 0.052 + (0.89 * i) / 360;
    ribbons.push(vec(radius(v) + 0.015, v * 2 * pi * 5.5 + 0.7, 1 - v));
  }
  const ribbonScreen = ribbons.map(() => ({ x: 0, y: 0, z: 0 }));

  const bulbs = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({ color: 0xffe3ad, size: 1.8 }),
  );
  tree.add(bulbs);

  const routePath = new T.CubicBezierCurve3();
  const ROUTE_N = 84;
  const routeSamples = Array.from({ length: ROUTE_N + 1 }, () => ({
    x: 0,
    y: 0,
    angle: 0,
  }));
  let routeColor = "#ffdc8e",
    routeIssue = false,
    routeTarget = null;

  function newCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  function disc(c, x, y, r, col, alpha = 1) {
    c.globalAlpha = alpha;
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, 2 * pi);
    c.fill();
    c.globalAlpha = 1;
  }
  function glow(c, x, y, r, color, opacity) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, color + "00");
    disc(c, x, y, r, g, opacity);
  }
  function line(c, x, y, a, b, col, l = 1) {
    c.beginPath();
    c.strokeStyle = col;
    c.lineWidth = l;
    c.moveTo(x, y);
    c.lineTo(a, b);
    c.stroke();
  }
  function ellipse(c, x, y, rx, ry, col, l = 1) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 2 * pi);
    c.strokeStyle = col;
    c.lineWidth = l;
    c.stroke();
  }
  // Estrella holográfica nítida de 4 puntas para vincular árbol y globo.
  function drawMicroStar(c, x, y, r, col, alpha = 1, ringed = false) {
    if (alpha <= 0.01) return;
    c.save();
    glow(c, x, y, r * 2.4, col, alpha * 0.36);
    c.globalAlpha = alpha;
    c.fillStyle = col;
    c.beginPath();
    const inner = r * 0.28;
    c.moveTo(x, y - r);
    c.lineTo(x + inner, y - inner);
    c.lineTo(x + r, y);
    c.lineTo(x + inner, y + inner);
    c.lineTo(x, y + r);
    c.lineTo(x - inner, y + inner);
    c.lineTo(x - r, y);
    c.lineTo(x - inner, y - inner);
    c.closePath();
    c.fill();
    disc(c, x, y, Math.max(0.9, r * 0.28), "#fffef6", alpha * 0.9);
    if (ringed) {
      c.globalAlpha = alpha * 0.85;
      ellipse(c, x, y, r * 1.65, r * 1.65, col, 1.05);
    }
    c.restore();
  }

  // Sprites pre-renderizados: luces, esferas navideñas y copos de nieve.
  const brushes = new Map();
  function getBrush(col) {
    let c = brushes.get(col);
    if (!c) {
      c = newCanvas(48, 48);
      const b = c.getContext("2d");
      glow(b, 24, 24, 20, col, 0.16);
      glow(b, 24, 24, 9.5, col, 0.56);
      disc(b, 24, 24, 3.6, col);
      disc(b, 24, 24, 1.7, "#fffdf2");
      brushes.set(col, c);
    }
    return c;
  }
  function light(targetCtx, x, y, r, col, alpha) {
    targetCtx.globalAlpha = alpha;
    targetCtx.drawImage(getBrush(col), x - r * 4, y - r * 4, r * 8, r * 8);
    targetCtx.globalAlpha = 1;
  }

  const snowSprite = (() => {
    const c = newCanvas(24, 24),
      b = c.getContext("2d");
    const g = b.createRadialGradient(12, 12, 0, 12, 12, 12);
    g.addColorStop(0, "rgba(240,252,255,0.95)");
    g.addColorStop(0.45, "rgba(214,244,255,0.55)");
    g.addColorStop(1, "rgba(214,244,255,0)");
    disc(b, 12, 12, 12, g);
    return c;
  })();

  // Partículas de nieve realistas (3 planos de profundidad) y estrellas titilantes.
  const snowflakes = [];
  const twinkleStars = [];
  let shootingStar = null,
    nextMeteor = 4.5;

  function initParticles() {
    seed = 9182;
    snowflakes.length = 0;
    const totalSnow = compact ? 0 : 20;
    for (let i = 0; i < totalSnow; i++) {
      const layer = i < totalSnow * 0.58 ? 0 : i < totalSnow * 0.9 ? 1 : 2;
      snowflakes.push({
        x: rnd() * W,
        y: rnd() * H,
        r:
          layer === 0
            ? 1.0 + rnd() * 0.8
            : layer === 1
              ? 1.6 + rnd() * 1.0
              : 2.5 + rnd() * 1.4,
        vy:
          layer === 0
            ? 7 + rnd() * 6
            : layer === 1
              ? 13 + rnd() * 9
              : 20 + rnd() * 12,
        vx: (layer === 0 ? -2.5 : layer === 1 ? -5 : -8) - rnd() * 3,
        sway: 0.5 + rnd() * 0.9,
        phase: rnd() * pi * 2,
        alpha:
          layer === 0
            ? 0.12 + rnd() * 0.12
            : layer === 1
              ? 0.2 + rnd() * 0.14
              : 0.1 + rnd() * 0.1,
      });
    }

    twinkleStars.length = 0;
    const totalTwinkle = compact ? 0 : 10;
    for (let i = 0; i < totalTwinkle; i++) {
      twinkleStars.push({
        x: rnd() * W,
        y: rnd() * H * 0.48,
        r: 0.65 + rnd() * 0.9,
        phase: rnd() * pi * 2,
        speed: 0.7 + rnd() * 1.2,
        cross: i % 5 === 0,
      });
    }

    // 13 partículas pequeñas de baja opacidad flotando suavemente hacia arriba alrededor del árbol.
    treeMotes.length = 0;
    const totalMotes = compact ? 0 : 13;
    for (let i = 0; i < totalMotes; i++) {
      const band = rnd();
      treeMotes.push({
        dx: (rnd() - 0.5) * height * (0.28 + 0.56 * band),
        y: base - height * (0.04 + rnd() * 0.98),
        vy: -(7 + rnd() * 9),
        r: 0.9 + rnd() * 0.85,
        phase: rnd() * pi * 2,
        sway: 0.6 + rnd() * 0.9,
        alpha: 0.14 + rnd() * 0.16,
        col: i % 3 === 0 ? "#6deed8" : "#ffe296",
      });
    }
  }

  // Cielo estático (solo se dibuja en resize): cielo ártico oscuro, estrellas sutiles y horizonte limpio.
  let skyReady = false;
  function skyArt() {
    seed = 7452;
    skyCtx.setTransform(pixel, 0, 0, pixel, 0, 0);
    skyCtx.clearRect(0, 0, W, H);

    const skyGradient = skyCtx.createLinearGradient(0, 0, 0, H);
    [
      [0, "#020810"],
      [0.36, "#04111c"],
      [0.72, "#061b29"],
      [0.88, "#04121e"],
      [1, "#020912"],
    ].forEach(([stop, color]) => skyGradient.addColorStop(stop, color));
    skyCtx.fillStyle = skyGradient;
    skyCtx.fillRect(0, 0, W, H);

    // Resplandores contenidos: protagonista el globo, árbol discreto.
    glow(skyCtx, tx, base - height * 0.45, height * 0.95, "#0b524a", 0.14);
    glow(skyCtx, cx, cy, R * 1.42, "#117bb0", 0.23);

    // Campo estelar sutil para dar profundidad sin competir con los datos.
    if (settings.stars) {
      const count = Math.min(165, Math.floor(W * 0.14));
      for (let i = 0; i < count; i++) {
        const x = rnd() * W,
          y = rnd() * H * 0.76,
          r = 0.28 + rnd() ** 3 * 0.85;
        disc(skyCtx, x, y, r, "#c6ecfa", 0.09 + rnd() * 0.28);
      }
    }

    // Cordilleras polares muy oscuras para potenciar el espacio negativo.
    for (let k = 0; k < 3; k++) {
      const peaks = [];
      for (let i = 0; i <= 14; i++)
        peaks.push(H * (0.72 + 0.072 * k + rnd() * 0.11));
      skyCtx.fillStyle = ["#0a1e2a", "#061520", "#030d16"][k];
      skyCtx.beginPath();
      skyCtx.moveTo(0, H);
      for (let i = 0; i <= W; i += 3) {
        const f = (i / W) * 13.99,
          j = Math.floor(f),
          u = f - j;
        const smooth = u * u * (3 - 2 * u);
        skyCtx.lineTo(
          i,
          peaks[j] + (peaks[j + 1] - peaks[j]) * smooth + (rnd() - 0.5) * 1.1,
        );
      }
      skyCtx.lineTo(W, H);
      skyCtx.fill();

      if (k === 0) {
        skyCtx.strokeStyle = "rgba(130, 210, 215, 0.07)";
        skyCtx.lineWidth = 1;
        skyCtx.stroke();
      }
    }

    // Siluetas tenues de abetos en la base.
    const pineCount = Math.min(120, Math.floor(W * 0.09));
    for (let i = 0; i < pineCount; i++) {
      const x = rnd() * W,
        y = H * (0.9 + rnd() * 0.09),
        h = (0.035 + 0.11 * rnd()) * H * (0.55 + 0.55 * Math.abs(x / W - 0.5));
      skyCtx.fillStyle = i % 2 ? "#030c14" : "#05131e";
      for (let j = 0; j < 4; j++) {
        skyCtx.beginPath();
        skyCtx.moveTo(x, y - h + j * h * 0.18);
        skyCtx.lineTo(
          x + h * (0.08 + j * 0.032),
          y - h * 0.52 + j * h * 0.18,
        );
        skyCtx.lineTo(
          x - h * (0.08 + j * 0.032),
          y - h * 0.52 + j * h * 0.18,
        );
        skyCtx.fill();
      }
    }

    // Degradado inferior hacia el borde oscuro.
    const g = skyCtx.createLinearGradient(0, H * 0.78, 0, H);
    g.addColorStop(0, "#02091200");
    g.addColorStop(1, "#020912e8");
    skyCtx.fillStyle = g;
    skyCtx.fillRect(0, H * 0.78, W, H * 0.22);

    // Base holográfica discreta del árbol.
    const y = base + height * 0.024;
    skyCtx.save();
    skyCtx.translate(tx, y);
    skyCtx.scale(1, 0.125);
    glow(skyCtx, 0, 0, height * 0.58, "#5cd8c4", 0.14);
    skyCtx.restore();
    for (let j = 0; j < 3; j++) {
      ellipse(
        skyCtx,
        tx,
        y,
        height * (0.35 + 0.08 * j),
        height * (0.038 + j * 0.012),
        ["#68c9c048", "#5bb8ba24", "#84ced214"][j],
        0.8,
      );
    }
    skyReady = true;
  }

  function paintMap(c, project, width, globe) {
    const path = D.geoPath(project, c),
      scale = width / (globe ? 380 : 1320);
    c.fillStyle = "#051b2f";
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.beginPath();
    path(D.geoGraticule().step([15, 15])());
    c.strokeStyle = "#62c6e226";
    c.lineWidth = scale * 0.6;
    c.stroke();
    const active = new Set([
      "MEX",
      "ECU",
      "COL",
      "BOL",
      "BRA",
      "FRA",
      "ESP",
      "VEN",
      "PER",
      "ARG",
      "URY",
      "CHL",
    ]);
    for (const f of countries.features) {
      const id = f.properties.id;
      c.beginPath();
      path(f);
      c.fillStyle = active.has(id) ? "#105e5d" : "#0d3247";
      c.fill();
      c.save();
      c.clip();
      const b = path.bounds(f),
        dist = scale * 3.25;
      c.fillStyle = active.has(id) ? "#82f5d6c8" : "#5bb8ce62";
      for (let x = Math.floor(b[0][0] / dist) * dist; x < b[1][0]; x += dist)
        for (let y = Math.floor(b[0][1] / dist) * dist; y < b[1][1]; y += dist)
          c.fillRect(x, y, 1.3 * scale, 1.3 * scale);
      c.restore();
      c.strokeStyle = active.has(id) ? "#8af2dec4" : "#5ea1b568";
      c.lineWidth = scale * 0.68;
      c.stroke();
    }
  }

  let renderer,
    sphere,
    threeMap,
    earthCamera,
    readyGL = false;
  try {
    const glcanvas = newCanvas(1, 1),
      gl = glcanvas.getContext("webgl2", {
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: true,
      });
    if (gl) {
      renderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        canvas: glcanvas,
        context: gl,
      });
      const atlas = newCanvas(2048, 1024);
      paintMap(
        atlas.getContext("2d"),
        D.geoEquirectangular()
          .scale(atlas.width / (2 * pi))
          .translate([1024, 512])
          .precision(0.12),
        atlas.width,
        false,
      );
      threeMap = new T.CanvasTexture(atlas);
      threeMap.colorSpace = T.SRGBColorSpace;
      threeMap.anisotropy = Math.min(
        4,
        renderer.capabilities.getMaxAnisotropy(),
      );
      sphere = new T.Mesh(
        new T.SphereGeometry(1, 96, 68),
        new T.MeshBasicMaterial({ map: threeMap }),
      );
      earth.add(sphere);
      earthCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
      earthCamera.position.z = 3;
      sphere.layers.set(1);
      earthCamera.layers.set(1);
      readyGL = true;
      glcanvas.addEventListener("webglcontextlost", () => {
        readyGL = false;
        redraw();
      });
    }
  } catch {
    readyGL = false;
  }

  // Buffer persistente para el globo + capa de sombreado atmosférico pre-calculada.
  let cachedEarth = "",
    mapBuffer = newCanvas(2, 2),
    mapCtx = mapBuffer.getContext("2d"),
    shadeBuffer = newCanvas(2, 2),
    shadeSize = 0;

  function ensureGlobeShade(n) {
    if (shadeSize === n) return;
    shadeSize = n;
    shadeBuffer.width = n;
    shadeBuffer.height = n;
    const c = shadeBuffer.getContext("2d");
    c.clearRect(0, 0, n, n);
    c.beginPath();
    c.arc(n / 2, n / 2, n / 2, 0, pi * 2);
    c.clip();
    // Sombreado esférico día/noche + dispersión Fresnel realista.
    const g = c.createRadialGradient(
      n * 0.3,
      n * 0.22,
      0,
      n * 0.46,
      n * 0.44,
      n * 0.62,
    );
    g.addColorStop(0, "#66f5e82d");
    g.addColorStop(0.54, "#12486b0d");
    g.addColorStop(1, "#020e20d4");
    c.fillStyle = g;
    c.fillRect(0, 0, n, n);

    const g2 = c.createRadialGradient(
      n * 0.5,
      n * 0.5,
      n * 0.37,
      n * 0.5,
      n * 0.5,
      n * 0.5,
    );
    g2.addColorStop(0, "#41ecff00");
    g2.addColorStop(0.76, "#50d6fa26");
    g2.addColorStop(1, "#a6f2ffbf");
    c.fillStyle = g2;
    c.fillRect(0, 0, n, n);
  }

  function globeArt() {
    const key = [
      Math.round(lon * 20),
      Math.round(lat * 20),
      Math.round(R),
      pixel,
      readyGL,
    ].join(":");
    if (cachedEarth === key) return;
    const n = Math.max(2, Math.ceil(2 * R * pixel));
    projection = D.geoOrthographic()
      .rotate([-lon, -lat])
      .translate([cx, cy])
      .scale(R);
    earth.rotation.set(lat * rad, -pi / 2 - lon * rad, 0, "XYZ");
    earth.updateMatrixWorld(true);

    if (mapBuffer.width !== n) {
      mapBuffer.width = n;
      mapBuffer.height = n;
    }
    ensureGlobeShade(n);

    mapCtx.save();
    mapCtx.clearRect(0, 0, n, n);
    mapCtx.beginPath();
    mapCtx.arc(n / 2, n / 2, n / 2, 0, pi * 2);
    mapCtx.clip();
    if (readyGL) {
      if (renderer.domElement.width !== n) renderer.setSize(n, n, false);
      renderer.render(scene, earthCamera);
      mapCtx.drawImage(renderer.domElement, 0, 0);
    } else {
      const ortho = D.geoOrthographic()
        .rotate([-lon, -lat])
        .translate([n / 2, n / 2])
        .scale(n / 2)
        .precision(0.35);
      paintMap(mapCtx, ortho, n, true);
    }
    mapCtx.drawImage(shadeBuffer, 0, 0);
    mapCtx.restore();
    cachedEarth = key;
  }

  const cityVectors = cities.map(
    (c) =>
      new T.Vector3(
        Math.cos(c[4] * rad) * Math.cos(c[3] * rad),
        Math.sin(c[4] * rad),
        -Math.cos(c[4] * rad) * Math.sin(c[3] * rad),
      ),
  );
  const citiesXY = [];
  const cityScratch = new T.Vector3();

  function drawEarth() {
    globeArt();
    // Atmósfera exterior refinada para destacar el globo sobre el fondo oscuro.
    glow(ctx, cx, cy, R * 1.28, "#18a8db", 0.24);
    glow(ctx, cx, cy, R * 1.07, "#76e4ff", 0.18);
    ctx.drawImage(mapBuffer, cx - R, cy - R, 2 * R, 2 * R);
    ellipse(ctx, cx, cy, R, R, "#9ae6f8c4", 1.1);
    ellipse(ctx, cx, cy, R + 5, R + 5, "#94daf830", 0.7);

    // Anillo de coordenadas orbitales en un solo trazo agrupado.
    ctx.beginPath();
    for (let i = 0; i < 96; i++) {
      const a = (i * pi) / 48,
        x = Math.cos(a),
        y = Math.sin(a),
        r = R + (i % 4 ? 8.5 : 12.5);
      ctx.moveTo(cx + x * (R + 6), cy + y * (R + 6));
      ctx.lineTo(cx + x * r, cy + y * r);
    }
    ctx.strokeStyle = "#a2e6fa3d";
    ctx.lineWidth = 0.75;
    ctx.stroke();

    for (let i = 0; i < cityVectors.length; i++) {
      cityScratch.copy(cityVectors[i]).applyMatrix4(earth.matrixWorld);
      if (cityScratch.z < 0.015 || !cities[i][2]) {
        citiesXY[i] = null;
        continue;
      }
      const xy = projection([cities[i][3], cities[i][4]]);
      citiesXY[i] = xy;
      const [x, y] = xy;
      const issue = affected.has(i);
      const isTrial = focusIds.includes(i);
      const activeCity = dest >= 0 ? dest : focusIds[step === 3 ? 2 : 0];
      const selected = i === activeCity;
      const col = issue
        ? "#ff6857"
        : isTrial || selected
          ? "#ffdc84"
          : "#8ef4dc";
      const starR = issue
        ? 4.6
        : selected
          ? 4.6
          : isTrial
            ? 3.9
            : Math.max(2.6, R * 0.017);
      drawMicroStar(ctx, x, y, starR, col, issue || selected ? 0.96 : 0.82, issue);
    }
  }

  const starColors = {
    ok: ["#f0b450", "#ffe08c", "#f2c15d", "#fff6d4", "#ffe7a3"],
    alert: ["#ff5027", "#ff9a7a", "#e8492f", "#ffd9cc", "#ffb4a0"],
    pending: ["#7fa6b3", "#cfe3ea", "#9fbcc6", "#eef6f8", "#d6e6eb"],
  };
  function drawStarShape(targetCtx, x, y, r, pulse = 1, state = starState) {
    const [halo, core, edge, face, ray] = starColors[state] || starColors.ok;
    glow(targetCtx, x, y, r * (2.3 + 0.3 * pulse), halo, 0.22 + 0.08 * pulse);
    glow(targetCtx, x, y, r * 1.35, core, 0.65);
    for (let i = 0; i < 10; i++) {
      const a = (i * pi) / 5 - pi / 2,
        b = a + pi / 5;
      targetCtx.beginPath();
      targetCtx.moveTo(x, y);
      targetCtx.lineTo(
        x + Math.cos(a) * r * (i % 2 ? 0.43 : 1),
        y + Math.sin(a) * r * (i % 2 ? 0.43 : 1),
      );
      targetCtx.lineTo(
        x + Math.cos(b) * r * (i % 2 ? 1 : 0.43),
        y + Math.sin(b) * r * (i % 2 ? 1 : 0.43),
      );
      targetCtx.closePath();
      targetCtx.fillStyle = i % 2 ? edge : face;
      targetCtx.fill();
    }
    const rayLen = r * (1.45 + 0.25 * pulse);
    line(targetCtx, x - rayLen, y, x + rayLen, y, ray + "62", 0.75);
    line(targetCtx, x, y - rayLen, x, y + rayLen, ray + "58", 0.7);
  }

  const lampScreen = [],
    merkleScreen = [],
    cityStarScreen = [],
    mv = new T.Matrix4(),
    pt = new T.Vector3(),
    tmpVec = new T.Vector3();

  function projectTreePoint(p, out) {
    const v = pt.copy(p).applyMatrix4(mv);
    out.x = ((v.x + 1) * W) / 2;
    out.y = ((1 - v.y) * H) / 2;
    out.z = -v.z * 2500 - 500.05;
    return out;
  }

  const frontColors = ["#073335", "#093e3e", "#0d4745", "#11514d", "#1a645d"],
    backColors = ["#041b22", "#052328", "#052127", "#062a2c", "#083133"];

  function drawTree() {
    tree.rotation.y = spin;
    tree.position.set(tx, H - base, 0);
    tree.scale.setScalar(height);
    tree.updateMatrixWorld(true);
    mv.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ).multiply(bulbs.matrixWorld);

    // Proyectar todas las ramas sin crear objetos temporales.
    for (let i = 0; i < twigs.length; i++) {
      const o = twigs[i],
        d = twigProjected[i];
      let v = pt.copy(o.p).applyMatrix4(mv);
      d.ax = ((v.x + 1) * W) / 2;
      d.ay = ((1 - v.y) * H) / 2;
      v = pt.copy(o.tip).applyMatrix4(mv);
      d.bx = ((v.x + 1) * W) / 2;
      d.by = ((1 - v.y) * H) / 2;
      d.bz = -v.z * 2500 - 500.05;
      if (o.side) {
        v = pt.copy(o.side).applyMatrix4(mv);
        d.sx = ((v.x + 1) * W) / 2;
        d.sy = ((1 - v.y) * H) / 2;
      }
    }

    // Dibujo agrupado del follaje en baja saturación y opacidad para armonizar con el globo.
    ctx.save();
    ctx.globalAlpha = 0.54;
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(0.65, height * 0.0038);
    for (let pass = 0; pass < 2; pass++) {
      const isFront = pass === 1;
      const palette = isFront ? frontColors : backColors;
      for (let c = 0; c < 5; c++) {
        let hasFill = false,
          hasStroke = false;
        ctx.fillStyle = palette[c];
        ctx.strokeStyle = palette[c];

        // Triángulos de ramas principales.
        ctx.beginPath();
        for (let i = 0; i < twigProjected.length; i++) {
          const p = twigProjected[i];
          if (!p.hasSide || p.c !== c || p.bz > 0 !== isFront) continue;
          ctx.moveTo(p.ax, p.ay);
          ctx.lineTo(p.bx, p.by);
          ctx.lineTo(p.sx, p.sy);
          ctx.closePath();
          hasFill = true;
        }
        if (hasFill) ctx.fill();

        // Agujas finas.
        ctx.beginPath();
        for (let i = 0; i < twigProjected.length; i++) {
          const p = twigProjected[i];
          if (p.hasSide || p.c !== c || p.bz > 0 !== isFront) continue;
          ctx.moveTo(p.ax, p.ay);
          ctx.lineTo(p.bx, p.by);
          hasStroke = true;
        }
        if (hasStroke) ctx.stroke();
      }
    }
    ctx.restore();

    merkleScreen.length = merkleNodes.length;
    for (let i = 0; i < merkleNodes.length; i++) {
      const n = merkleNodes[i];
      const out = merkleScreen[i] || (merkleScreen[i] = { x: 0, y: 0, z: 0, v: n.v });
      projectTreePoint(n.p, out);
      out.v = n.v;
    }

    // Hélice dorada fina (proyectada en buffer reutilizable para el flujo continuo en 60 FPS).
    ctx.save();
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i < ribbons.length; i++) {
      const rp = ribbonScreen[i];
      projectTreePoint(ribbons[i], rp);
      if (rp.z > 0) {
        if (!penDown) {
          ctx.moveTo(rp.x, rp.y);
          penDown = true;
        } else {
          ctx.lineTo(rp.x, rp.y);
        }
      } else {
        penDown = false;
      }
    }
    ctx.strokeStyle = "#e8bf6f28";
    ctx.lineWidth = height * 0.0055;
    ctx.stroke();
    ctx.strokeStyle = "#ffe4a672";
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.restore();

    // 1.000 puntos luminosos de fondo (ambiente sutil en cian + dorado suave).
    const vtx = bulbs.geometry.getAttribute("position");
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      const p = lampScreen[i] || (lampScreen[i] = { x: 0, y: 0, z: 0 });
      projectTreePoint(tmpVec.fromBufferAttribute(vtx, i), p);
      const highlight = dest === l.city;
      const issue = danger.has(i);
      const color = issue
        ? "#ff5a48"
        : highlight
          ? "#ffe07d"
          : [settings.light, "#55dcc9", "#98d8f0"][l.col];
      const r = Math.max(0.5, height * 0.0036) * l.size;
      light(
        ctx,
        p.x,
        p.y,
        r * (highlight ? 1.45 : 0.92),
        color,
        (p.z < 0 && !highlight ? 0.12 : 0.44) *
          (dest < 0 || highlight || issue ? 1 : 0.28),
      );
    }

    // Todas las estrellas de destino vinculadas 1-a-1 con las ciudades del globo (sin símbolos + / -).
    const activeCity = dest >= 0 ? dest : focusIds[step === 3 ? 2 : 0];
    cityStarScreen.length = cityStars.length;
    for (let i = 0; i < cityStars.length; i++) {
      const st = cityStars[i];
      const out =
        cityStarScreen[i] ||
        (cityStarScreen[i] = { x: 0, y: 0, z: 0, city: st.city, trialIndex: st.trialIndex });
      projectTreePoint(st.p, out);
      out.city = st.city;
      out.trialIndex = st.trialIndex;
      const front = out.z > -0.02;
      const isIssue = affected.has(st.city);
      const isSelected = st.city === activeCity;
      const isTrial = st.trialIndex >= 0;
      const col = isIssue
        ? "#ff6955"
        : isSelected || isTrial
          ? "#ffe088"
          : "#8ef5e0";
      const r = isIssue
        ? clamp(height * 0.022, 4.4, 6.2)
        : isSelected
          ? clamp(height * 0.022, 4.4, 6.0)
          : isTrial
            ? clamp(height * 0.018, 3.7, 5.0)
            : clamp(height * 0.015, 2.9, 4.0);
      const alpha = front
        ? isSelected || isIssue
          ? 0.96
          : dest >= 0 && !isSelected
            ? 0.56
            : 0.86
        : 0.2;
      drawMicroStar(ctx, out.x, out.y, r, col, alpha, front && isIssue);
    }
  }

  function cityOriginScreen(cityId) {
    const idx = cityStars.findIndex((s) => s.city === cityId);
    if (idx >= 0 && cityStarScreen[idx]) return cityStarScreen[idx];
    const k = focusIds.indexOf(cityId);
    if (k >= 0 && lampScreen[codes[k]]) return lampScreen[codes[k]];
    return lampScreen[lamps.findIndex((l) => l.city === cityId)] || null;
  }

  function connector(id) {
    const k = focusIds.indexOf(id),
      pos = citiesXY[id],
      issue = !dispatchSeq?.hasSent && affected.has(id);
    routeTarget = null;
    if (!pos || !settings.showRoute) return;
    const s = cityOriginScreen(id);
    if (!s) return;

    const col = issue
      ? "#ff9270"
      : dispatchSeq?.hasSent || step === 5 || (k === 2 && step >= 3)
        ? "#8effc5"
        : "#ffdc8e";
    routeColor = col;
    routeIssue = issue;

    const [x, y] = pos;
    routeTarget = { x, y, sx: s.x, sy: s.y, col, issue, city: id };
    const ay = Math.max(
      compact ? 12 : small ? 72 : 58,
      Math.min(s.y, y) - height * 0.36,
    );
    routePath.v0.set(s.x, s.y, 0);
    routePath.v1.set(s.x + (x - s.x) * 0.37, ay, 0);
    routePath.v2.set(x - 0.17 * (x - s.x), ay - height * 0.08, 0);
    routePath.v3.set(x, y, 0);
    routePath.needsUpdate = true;

    // Pre-muestrear la curva una sola vez para leerla en O(1) a 60 FPS.
    for (let i = 0; i <= ROUTE_N; i++) {
      const u = i / ROUTE_N;
      const p = routePath.getPointAt(u);
      routeSamples[i].x = p.x;
      routeSamples[i].y = p.y;
    }
    for (let i = 0; i <= ROUTE_N; i++) {
      const prev = routeSamples[Math.max(0, i - 1)],
        next = routeSamples[Math.min(ROUTE_N, i + 1)];
      routeSamples[i].angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    }

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= ROUTE_N; i++) {
      if (i === 0) ctx.moveTo(routeSamples[i].x, routeSamples[i].y);
      else ctx.lineTo(routeSamples[i].x, routeSamples[i].y);
    }
    // Durante el despegue, la base se atenúa para destacar la estela progresiva detrás del trineo.
    const flyingNow = Boolean(dispatchSeq?.hasSent && dispatchSeq.elapsed >= 1.48);
    ctx.strokeStyle = col + (flyingNow ? "14" : "30");
    ctx.lineWidth = 4.6;
    ctx.stroke();
    ctx.setLineDash(issue ? [4, 6] : [3, 4]);
    ctx.lineWidth = flyingNow ? 1.15 : 1.65;
    ctx.strokeStyle = col + (flyingNow ? "45" : "e6");
    ctx.stroke();
    ctx.restore();
    routeVisible = true;
    if (compact) return;

    for (const [xx, yy] of [
      [s.x, s.y],
      [x, y],
    ]) {
      glow(ctx, xx, yy, 13, col, 0.6);
      disc(ctx, xx, yy, 3.8, "#051722");
      disc(ctx, xx, yy, 2.4, col);
      ellipse(ctx, xx, yy, 7.2, 7.2, col, 1.1);
    }
    const name = cities[id][0],
      label = dest === -1 ? name : name + " · " + cities[id][2];
    ctx.font = "600 " + (small ? 11 : 12.5) + "px Segoe UI, system-ui, sans-serif";
    const tw = ctx.measureText(label).width + 20,
      th = small ? 22 : 25;
    const left = clamp(x + 12, W * 0.45, W - tw - 12),
      top = clamp(y + 12, small ? 68 : 54, usableH - th - 14);
    line(ctx, x + 3, y + 3, left + tw * 0.25, top + th * 0.5, col + "bb", 1);
    ctx.beginPath();
    ctx.roundRect(left, top, tw, th, 7);
    ctx.fillStyle = "#051622ee";
    ctx.fill();
    ctx.strokeStyle = col + "88";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textBaseline = "middle";
    ctx.fillStyle = col;
    ctx.fillText(label, left + 10, top + th / 2 + 0.5);
  }

  function sampleRoute(u, out) {
    const f = clamp(u, 0, 1) * ROUTE_N;
    const i = Math.min(ROUTE_N - 1, Math.floor(f));
    const t = f - i;
    const a = routeSamples[i],
      b = routeSamples[i + 1];
    out.x = a.x + (b.x - a.x) * t;
    out.y = a.y + (b.y - a.y) * t;
    out.angle = a.angle + (b.angle - a.angle) * t;
    return out;
  }

  function redraw() {
    if (!skyReady) return;
    ctx.setTransform(pixel, 0, 0, pixel, 0, 0);
    ctx.clearRect(0, 0, W, H);
    routeVisible = false;
    drawEarth();
    drawTree();
    connector(dest >= 0 ? dest : focusIds[step === 3 ? 2 : 0]);
  }

  let usableH = 300,
    lastDockH = -1,
    lastSledVarX = -1,
    lastSledVarY = -1;

  function syncSleighAnchor(x, y) {
    if (
      Math.abs(x - lastSledVarX) > 0.6 ||
      Math.abs(y - lastSledVarY) > 0.6
    ) {
      lastSledVarX = x;
      lastSledVarY = y;
      stage.style.setProperty("--sled-x", x.toFixed(1) + "px");
      stage.style.setProperty("--sled-y", y.toFixed(1) + "px");
    }
  }

  function resize() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    if (!W || !H) return;
    // Sin sobremuestreo innecesario en pantallas 1x; nítido hasta 2x en Retina/HiDPI.
    pixel = clamp(window.devicePixelRatio || 1, 1, 2);
    canvas.width = Math.ceil(W * pixel);
    canvas.height = Math.ceil(H * pixel);
    skyLayer.width = canvas.width;
    skyLayer.height = canvas.height;
    foreground.width = canvas.width;
    foreground.height = canvas.height;

    compact = stage.closest("#desk").classList.contains("compact");
    if (compact && dispatchSeq) {
      setStatusPill(dispatchSeq.summaryText, dispatchSeq.summaryTone);
      cancelSequence();
    }
    small = W <= 640;

    // En escritorio (dock flotante), reservamos el espacio real del dock inferior para que el globo
    // y el árbol respiren centrados arriba sin solaparse nunca con la UI del jurado.
    const dockEl = !compact
      ? stage.parentElement?.querySelector(".deck:not([hidden])")
      : null;
    const dockFloating =
      Boolean(dockEl) && getComputedStyle(dockEl).position === "absolute";
    const dockReserve = dockFloating ? dockEl.offsetHeight + 28 : 0;
    lastDockH = dockReserve;
    usableH = Math.max(220, H - dockReserve);

    // Globo holográfico como protagonista; árbol más discreto a la izquierda.
    tx = W * (small ? 0.22 : 0.235);
    cx = W * (small ? 0.69 : 0.625);
    R = Math.min(W * (small ? 0.235 : 0.228), usableH * (small ? 0.36 : 0.415));
    cy = usableH * (small ? 0.54 : 0.505);
    height = Math.min(W * (small ? 0.43 : 0.38), usableH * (small ? 0.66 : 0.77));
    base = cy + height * 0.46;

    if (compact) {
      tx = W * (small ? 0.57 : 0.54);
      cx = W * 0.885;
      cy = H * 0.5;
      R = Math.min(W * 0.105, H * 0.4);
      height = Math.min(W * 0.2, H * 0.64);
      base = H * 0.5 + height * 0.5;
      usableH = H;
    }
    sledX = W * (compact ? 0.706 : 0.425);
    sledY = compact ? H * 0.38 : cy - R * 0.12;
    sledSize = compact
      ? clamp(W * 0.105, 44, H * 0.58)
      : clamp(W * 0.088, 56, Math.min(118, usableH * 0.25));
    stage.style.setProperty("--sled-size", sledSize + "px");
    lastSledVarX = lastSledVarY = -1;
    syncSleighAnchor(sledX, sledY);
    camera.left = 0;
    camera.right = W;
    camera.top = H;
    camera.bottom = 0;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    initParticles();
    skyArt();
    redraw();
    paint(performance.now(), 0.016);
  }

  let tween;
  function center(fly = true) {
    cancelAnimationFrame(tween);
    velSpin = velLon = velLat = 0;
    const id = dest >= 0 ? dest : focusIds[step === 3 ? 2 : 0],
      c = cities[id];
    if (!c) return;
    const nextLon = dest === -1 ? -56 : c[3] + 6,
      nextLat = dest === -1 ? 2 : c[4] * 0.63;
    const sa = spin,
      so = lon,
      sl = lat;
    const delta = (to, from, mod) =>
      ((((to - from) % mod) + 1.5 * mod) % mod) - 0.5 * mod;
    const turn =
      dest === -1
        ? 0
        : (() => {
            const star = cityStarByCity.get(id);
            if (star) return -Math.atan2(star.p.x, star.p.z) + 0.28;
            const index = focusIds.indexOf(id);
            const targetLamp =
              lamps[
                index < 0 ? lamps.findIndex((l) => l.city === dest) : codes[index]
              ];
            if (!targetLamp) return 0;
            return -Math.atan2(targetLamp.p.x, targetLamp.p.z) + 0.33;
          })();
    const start = performance.now(),
      instant = !fly || reduced.matches || userPaused;
    function frame(now) {
      const t = instant ? 1 : clamp((now - start) / 700, 0, 1),
        a = 1 - (1 - t) ** 3;
      lon = so + delta(nextLon, so, 360) * a;
      lat = sl + (nextLat - sl) * a;
      spin = sa + delta(turn, sa, pi * 2) * a;
      redraw();
      if (userPaused || reduced.matches) paint(now, 0);
      if (t < 1) tween = requestAnimationFrame(frame);
    }
    frame(start);
  }

  const moveHint = stage.querySelector(".move");
  let moveFaded = false;
  function fadeMoveHint() {
    if (moveFaded || !moveHint) return;
    moveFaded = true;
    moveHint.classList.add("faded");
  }
  setTimeout(fadeMoveHint, 5200);

  // Detección precisa de estrellas visibles (solo estrellas frontales del árbol o ciudades del globo).
  let hoverTarget = null;
  function pickStar(x, y) {
    let best = Infinity;
    let found = null;
    for (let i = 0; i < citiesXY.length; i++) {
      const p = citiesXY[i];
      if (!p) continue;
      const d = Math.hypot(x - p[0], y - p[1]);
      if (d <= 13 && d < best) {
        best = d;
        found = { city: i, source: "globe", x: p[0], y: p[1] };
      }
    }
    for (let i = 0; i < cityStarScreen.length; i++) {
      const p = cityStarScreen[i];
      if (!p || p.z <= -0.02) continue;
      const d = Math.hypot(x - p.x, y - p.y);
      if (d <= 12 && d < best) {
        best = d;
        found = { city: p.city, source: "tree", x: p.x, y: p.y };
      }
    }
    return found;
  }

  let drag;
  canvas.onpointerdown = (e) => {
    fadeMoveHint();
    if (dispatchSeq) return;
    const r = canvas.getBoundingClientRect();
    cancelAnimationFrame(tween);
    velSpin = velLon = velLat = 0;
    canvas.setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: performance.now(),
      globe: e.clientX - r.left > W * 0.4,
      lon,
      lat,
      spin,
    };
  };
  canvas.onpointermove = (e) => {
    const r = canvas.getBoundingClientRect();
    if (!drag) {
      if (compact || dispatchSeq) {
        if (hoverTarget) {
          hoverTarget = null;
          canvas.classList.remove("can-pick");
        }
        return;
      }
      const next = pickStar(e.clientX - r.left, e.clientY - r.top);
      const changed =
        next?.city !== hoverTarget?.city ||
        next?.source !== hoverTarget?.source;
      hoverTarget = next;
      canvas.classList.toggle("can-pick", Boolean(next));
      if (changed && (userPaused || reduced.matches)) {
        paint(performance.now(), 0);
      }
      return;
    }
    hoverTarget = null;
    canvas.classList.remove("can-pick");
    const now = performance.now();
    const dt = Math.max(0.008, (now - drag.lastT) / 1000);
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    const stepX = e.clientX - drag.lastX,
      stepY = e.clientY - drag.lastY;
    if (drag.globe) {
      lon = drag.lon - (dx / R) * 55;
      lat = clamp(drag.lat + (dy / R) * 44, -76, 76);
      velLon = clamp((-stepX / R) * 55 / dt, -140, 140) * 0.45;
      velLat = clamp((stepY / R) * 44 / dt, -90, 90) * 0.45;
    } else {
      spin = drag.spin + (dx / height) * 3.6;
      velSpin = clamp(((stepX / height) * 3.6) / dt, -6, 6) * 0.5;
    }
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
    drag.lastT = now;
    redraw();
    if (userPaused || reduced.matches) paint(now, 0);
  };
  canvas.onpointerup = (e) => {
    if (!drag) return;
    const r = canvas.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) {
      velSpin = velLon = velLat = 0;
      const hit = pickStar(x, y);
      if (hit) visit(hit.city);
    } else if (performance.now() - drag.lastT > 80) {
      velSpin = velLon = velLat = 0;
    }
    drag = null;
  };
  canvas.onpointerleave = () => {
    if (hoverTarget) {
      hoverTarget = null;
      canvas.classList.remove("can-pick");
      if (userPaused || reduced.matches) paint(performance.now(), 0);
    }
  };
  canvas.onpointercancel = canvas.onlostpointercapture = () => {
    drag = null;
  };

  // Aurora volumétrica suave en buffer compacto (se mezcla en GPU con mix-blend-mode:screen).
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const sleigh = createSleigh(readyGL ? renderer : null);
  let routeVisible = false,
    alarm = 0,
    lastNow = 0,
    animClock = 0,
    spiralPhase = 0,
    dispatchSeq = null,
    rafId = 0,
    visible = true,
    userPaused = false;
  const arrivalBursts = [];
  const status = stage.querySelector(".flight");
  const routePt = { x: 0, y: 0, angle: 0 };

  function setStatusPill(text, tone = "") {
    if (!status) return;
    status.textContent = text || "";
    status.classList.toggle("is-ok", tone === "ok");
    status.classList.toggle("is-alert", tone === "alert");
  }

  function cancelSequence() {
    if (!dispatchSeq) return;
    const prev = dispatchSeq;
    dispatchSeq = null;
    stage.classList.remove("flying");
    if (!prev.resolved) {
      prev.resolved = true;
      prev.resolve(false);
    }
  }

  function drawAurora(seconds, dt) {
    const target = Number(danger.size > 0);
    alarm =
      reduced.matches || userPaused
        ? target
        : alarm + (target - alarm) * clamp(dt * 4.5, 0, 1);

    auCtx.clearRect(0, 0, AU_W, AU_H);
    auCtx.globalCompositeOperation = "lighter";

    const mix = (a, b) => Math.round(a + (b - a) * alarm);
    const layers = [
      {
        rgb: [mix(24, 255), mix(246, 56), mix(168, 52)],
        speed: 0.34,
        baseY: AU_H * 0.56,
        amp: 14,
        alpha: 0.68,
      },
      {
        rgb: [mix(52, 245), mix(186, 54), mix(255, 134)],
        speed: -0.24,
        baseY: AU_H * 0.68,
        amp: 11,
        alpha: 0.48,
      },
      {
        rgb: [mix(124, 255), mix(118, 128), mix(255, 76)],
        speed: 0.19,
        baseY: AU_H * 0.44,
        amp: 9,
        alpha: 0.28,
      },
    ];

    const stepX = 2.4;
    for (let j = 0; j < layers.length; j++) {
      const L = layers[j];
      const grad = auCtx.createLinearGradient(0, -82, 0, 10);
      const rgb = L.rgb.join(",");
      grad.addColorStop(0, `rgba(${rgb},0)`);
      grad.addColorStop(0.58, `rgba(${rgb},0.16)`);
      grad.addColorStop(0.86, `rgba(${rgb},0.62)`);
      grad.addColorStop(0.94, `rgba(${rgb},0.84)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      auCtx.fillStyle = grad;

      const wind = seconds * L.speed + j * 1.4;
      for (let x = 0; x < AU_W; x += stepX) {
        const u = x / AU_W;
        const wave =
          Math.sin(7.5 * u + wind) +
          0.55 * Math.sin(13.2 * u - wind * 0.72) +
          0.2 * Math.sin(24 * u + wind * 1.35);
        const y = L.baseY + wave * L.amp;
        const skew = -0.15 + 0.13 * Math.cos(9 * u + wind);
        const shimmer =
          0.42 +
          0.24 * Math.sin(15 * u + wind * 1.1) +
          0.18 * Math.sin(x * 0.55 - seconds * 0.9);
        auCtx.setTransform(1, 0, skew, 1, x, y);
        auCtx.globalAlpha = clamp(shimmer, 0.08, 0.92) * L.alpha;
        auCtx.fillRect(0, -82, stepX + 1.1, 92);
      }
    }
    auCtx.resetTransform();
    auCtx.globalAlpha = 1;
    auCtx.globalCompositeOperation = "source-over";
  }

  const easeOutCubic = (x) => 1 - (1 - clamp(x, 0, 1)) ** 3;
  const easeInOutCubic = (x) => {
    const t = clamp(x, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  };
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function drawSecondaryArc(sx, sy, tx2, ty2, progress, col) {
    const ay = Math.max(
      small ? 68 : 52,
      Math.min(sy, ty2) - height * 0.32,
    );
    const c1x = sx + (tx2 - sx) * 0.37,
      c1y = ay;
    const c2x = tx2 - 0.17 * (tx2 - sx),
      c2y = ay - height * 0.08;
    const evalPt = (u) => {
      const m = 1 - u;
      return {
        x: m * m * m * sx + 3 * m * m * u * c1x + 3 * m * u * u * c2x + u * u * u * tx2,
        y: m * m * m * sy + 3 * m * m * u * c1y + 3 * m * u * u * c2y + u * u * u * ty2,
      };
    };
    const steps = 42;
    const maxStep = Math.floor(progress * steps);
    fg.save();
    fg.beginPath();
    for (let i = 0; i <= maxStep; i++) {
      const p = evalPt(i / steps);
      if (i === 0) fg.moveTo(p.x, p.y);
      else fg.lineTo(p.x, p.y);
    }
    const endP = evalPt(progress);
    if (maxStep === 0) {
      const p0 = evalPt(0);
      fg.moveTo(p0.x, p0.y);
    }
    fg.lineTo(endP.x, endP.y);
    fg.strokeStyle = col;
    fg.globalAlpha = 0.25;
    fg.lineWidth = 4;
    fg.stroke();
    fg.globalAlpha = 0.85;
    fg.setLineDash([3, 4]);
    fg.lineWidth = 1.45;
    fg.stroke();
    fg.setLineDash([]);
    // Cometa dorado en la punta que se desvanece al tocar la ciudad.
    const fade = progress > 0.7 ? 1 - ((progress - 0.7) / 0.3) ** 2 : 1;
    if (fade > 0.02) {
      glow(fg, endP.x, endP.y, 10 * (0.4 + 0.6 * fade), col, fade * 0.8);
      disc(fg, endP.x, endP.y, 2.6 * (0.3 + 0.7 * fade), "#fffdf4", fade);
    }
    fg.restore();
  }

  // Cada solicitud conserva su luz en el árbol, incluso cuando falta en la operativa.
  function drawIntegrity(now, still) {
    if (compact || merkleScreen.length < 15) return;
    const age = effect && !still ? now - effect.start : Infinity;
    const moving = age < 3200;
    const phase = still ? 0 : animClock;
    const visibleStars = moving ? new Map([...defects, ...effect.stars]) : defects;
    fg.save();
    fg.lineCap = "round";
    for (const [id, star] of visibleStars) {
      const {index, branch, type} = star;
      const p = lampScreen[index];
      if (!p) continue;
      const focus = id === highlightOrder;
      const active = moving && effect.stars.has(id);
      const repair = active && effect.repair;
      const progress = active ? (repair ? age / 1250 : (age - 1670) / 1050) : 1;
      const pulse = .5 + .5 * Math.sin(phase * 4 + index);
      const color = focus || repair ? "#ffde86" : "#ff604e";
      const size = clamp(height * .029, 6, 17) * (focus ? 1.35 : 1);
      if (progress < 0) {
        drawMicroStar(fg, p.x, p.y, size, "#d6fff6", .95);
        continue;
      }
      // Los nodos de la rama destellan brevemente sin dibujar aristas sobre el pino.
      if (active && progress < 1) {
        const nodes = [p, merkleScreen[3 + (branch >> 1)], merkleScreen[1 + (branch >> 2)],
          {x: tx, y: base - height * 1.03}];
        for (let i = 0; i < nodes.length; i++) {
          const t = progress * 4 - (repair ? 3 - i : i);
          if (t <= 0 || t >= 1) continue;
          const intensity = Math.sin(t * pi);
          const {x, y} = nodes[i];
          drawMicroStar(fg, x, y, size * intensity, color, intensity);
        }
      }
      const burst = active ? clamp((age-(repair?1250:1680))/650,0,1) : 0;
      if (type === "missing" && !(repair && progress >= 1)) {
        disc(fg,p.x,p.y,size*.75,"#030f18",.96);
        fg.setLineDash([3,3]);
        ellipse(fg,p.x,p.y,size,size,color,1.6);
        fg.setLineDash([]);
      } else {
        drawMicroStar(fg,p.x,p.y,size*(.88+pulse*.28),color,1,true);
      }
      if (burst>0 && burst<1) for(let k=0;k<20;k++){
        const r=size*burst*(1.4+k%4*.64), angle=k*2.4;
        disc(fg,p.x+Math.cos(angle)*r,p.y+Math.sin(angle)*r+burst*burst*12,1.8,repair?"#ffe798":"#b8ff6c",1-burst);
      }
    }
    fg.restore();
  }

  function paint(now, dt) {
    if (!skyReady) return;
    const still = reduced.matches || userPaused;
    const stepDt = still ? 0 : dt;
    animClock += stepDt;
    const clock = animClock;

    // Avance de la secuencia de despacho en 4 fases (100% pausable y cancelable).
    const seq = dispatchSeq;
    let spiralBoost = 0;
    let treeGlowBoost = 0;
    if (seq) {
      seq.elapsed += stepDt;
      const el = seq.elapsed;
      // Reacción luminosa del árbol cuando llega Papá Noel (0.45s – 1.45s).
      if (el < 1.55) {
        const rise = smoothstep(0.42, 0.82, el);
        const fall = 1 - smoothstep(1.18, 1.55, el);
        const react = rise * fall;
        spiralBoost = react * 1.65;
        treeGlowBoost = react * 0.38;
      }
      if (seq.hasSent && el >= 1.48 && !seq.takeoffRedrawn) {
        seq.takeoffRedrawn = true;
        redraw();
      }
    }
    spiralPhase = (spiralPhase + stepDt * (0.24 + spiralBoost * 0.34)) % 1;

    // Física de inercia al soltar el giro del árbol o del globo.
    if (!drag && !still && (Math.abs(velSpin) > 0.002 || Math.abs(velLon) > 0.02 || Math.abs(velLat) > 0.02)) {
      const damp = Math.exp(-5.5 * stepDt);
      spin += velSpin * stepDt;
      lon += velLon * stepDt;
      lat = clamp(lat + velLat * stepDt, -76, 76);
      velSpin *= damp;
      velLon *= damp;
      velLat *= damp;
      if (Math.abs(velSpin) < 0.002) velSpin = 0;
      if (Math.abs(velLon) < 0.02) velLon = 0;
      if (Math.abs(velLat) < 0.02) velLat = 0;
      redraw();
    }

    drawAurora(clock, stepDt);

    fg.setTransform(pixel, 0, 0, pixel, 0, 0);
    fg.clearRect(0, 0, W, H);

    // 1. Estrellas titilantes sutiles y estrella fugaz ocasional.
    if (settings.stars) {
      for (let i = 0; i < twinkleStars.length; i++) {
        const s = twinkleStars[i];
        const tw = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(clock * s.speed + s.phase));
        disc(fg, s.x, s.y, s.r, "#d4f3fc", tw * 0.46);
        if (s.cross && tw > 0.78) {
          const arm = s.r * 2.6;
          fg.strokeStyle = `rgba(198, 242, 252, ${(tw - 0.62) * 0.6})`;
          fg.lineWidth = 0.65;
          fg.beginPath();
          fg.moveTo(s.x - arm, s.y);
          fg.lineTo(s.x + arm, s.y);
          fg.moveTo(s.x, s.y - arm);
          fg.lineTo(s.x, s.y + arm);
          fg.stroke();
        }
      }
      if (!compact && !still) {
        if (!shootingStar && clock > nextMeteor) {
          shootingStar = {
            x: W * (0.15 + Math.random() * 0.65),
            y: H * (0.05 + Math.random() * 0.22),
            vx: 290 + Math.random() * 140,
            vy: 95 + Math.random() * 55,
            life: 0,
            max: 0.75 + Math.random() * 0.35,
          };
          nextMeteor = clock + 9 + Math.random() * 8;
        }
        if (shootingStar) {
          shootingStar.life += stepDt;
          const p = shootingStar.life / shootingStar.max;
          if (p >= 1) {
            shootingStar = null;
          } else {
            const x = shootingStar.x + shootingStar.vx * shootingStar.life;
            const y = shootingStar.y + shootingStar.vy * shootingStar.life;
            const a = Math.sin(p * pi);
            const tail = 46;
            const g = fg.createLinearGradient(
              x,
              y,
              x - (shootingStar.vx / 320) * tail,
              y - (shootingStar.vy / 320) * tail,
            );
            g.addColorStop(0, `rgba(255, 248, 224, ${a * 0.65})`);
            g.addColorStop(1, "rgba(130, 220, 198, 0)");
            fg.strokeStyle = g;
            fg.lineWidth = 1.3;
            fg.beginPath();
            fg.moveTo(x, y);
            fg.lineTo(
              x - (shootingStar.vx / 320) * tail,
              y - (shootingStar.vy / 320) * tail,
            );
            fg.stroke();
          }
        }
      }
    }

    // 2. Anillo de telemetría rotatorio sutil bajo el árbol.
    const baseY = base + height * 0.024;
    if (!compact) {
      fg.save();
      fg.translate(tx, baseY);
      fg.scale(1, 0.115);
      const ringR = height * 0.39;
      fg.rotate(clock * 0.22);
      fg.strokeStyle =
        danger.size > 0
          ? "rgba(255, 128, 102, 0.38)"
          : `rgba(116, 228, 206, ${(0.22 + treeGlowBoost * 0.24).toFixed(3)})`;
      fg.lineWidth = 1.25;
      fg.setLineDash([12, 18, 4, 14]);
      fg.beginPath();
      fg.arc(0, 0, ringR, 0, pi * 2);
      fg.stroke();
      fg.setLineDash([]);
      fg.restore();
    }

    // 3. Vida continua y sutil en el árbol en reposo (sin exceso de bloom):
    //    a) Flujo ascendente constante recorriendo la espiral de abajo hacia arriba.
    if (!compact && ribbonScreen.length) {
      const totalR = ribbonScreen.length - 1;
      const streamCount = 3;
      const segSpan = 30;
      const flowCol = starState === "alert" ? "#ff9b82" : "#ffe49c";
      const flowHalo = starState === "alert" ? "#ff6850" : "#6cf2dc";
      fg.save();
      fg.lineCap = "round";
      for (let s = 0; s < streamCount; s++) {
        // i = totalR es la base, i = 0 es la cima -> avanza de abajo hacia arriba.
        const headFrac = 1 - ((spiralPhase + s / streamCount) % 1);
        const headIdx = headFrac * totalR;
        for (let k = 0; k < segSpan; k++) {
          const i0 = Math.floor(headIdx + k);
          const i1 = i0 + 1;
          if (i0 < 0 || i1 > totalR) continue;
          const p0 = ribbonScreen[i0];
          const p1 = ribbonScreen[i1];
          if (p0.z <= 0 || p1.z <= 0) continue;
          const tailFade = 1 - k / segSpan;
          const env = Math.sin(tailFade * pi * 0.85) * tailFade;
          const alpha = env * (0.52 + treeGlowBoost * 0.72);
          fg.globalAlpha = clamp(alpha * 0.35, 0, 0.55);
          fg.strokeStyle = flowHalo;
          fg.lineWidth = 3.2 + treeGlowBoost * 1.8;
          fg.beginPath();
          fg.moveTo(p0.x, p0.y);
          fg.lineTo(p1.x, p1.y);
          fg.stroke();
          fg.globalAlpha = clamp(alpha, 0, 0.92);
          fg.strokeStyle = flowCol;
          fg.lineWidth = 1.25 + treeGlowBoost * 0.55;
          fg.stroke();
        }
        const tipI = clamp(Math.round(headIdx), 0, totalR);
        const tip = ribbonScreen[tipI];
        if (tip && tip.z > 0) {
          disc(
            fg,
            tip.x,
            tip.y,
            1.65 + treeGlowBoost * 0.9,
            "#fff9e0",
            0.78 + treeGlowBoost * 0.2,
          );
        }
      }
      fg.restore();
    }

    //    b) 13 partículas pequeñas de baja opacidad flotando suavemente hacia arriba alrededor del árbol.
    if (!compact && treeMotes.length) {
      const topLimit = base - height * 1.08;
      for (let i = 0; i < treeMotes.length; i++) {
        const m = treeMotes[i];
        m.y += m.vy * stepDt;
        if (m.y < topLimit) {
          m.y = base + height * 0.01;
        }
        const hFrac = clamp((base - m.y) / Math.max(1, height * 1.08), 0, 1);
        const fade = Math.sin(hFrac * pi);
        const mx = tx + m.dx * (1 - hFrac * 0.55) + Math.sin(clock * m.sway + m.phase) * 5;
        const a = m.alpha * fade * (1 + treeGlowBoost * 0.65);
        disc(fg, mx, m.y, m.r, m.col, clamp(a, 0, 0.55));
      }
    }

    //    c) Destellos discretos en las luces + pulso minimalista en estrellas con alerta (sin + / -).
    if (!compact && lamps.length) {
      const stride = Math.max(1, Math.floor(lamps.length / 24));
      for (let i = 0; i < lamps.length; i += stride) {
        const p = lampScreen[i];
        if (!p || p.z < 0) continue;
        const l = lamps[i];
        const pulse = 0.5 + 0.5 * Math.sin(clock * l.speed * 0.6 + l.phase);
        if (pulse < 0.65) continue;
        const issue = danger.has(i);
        const col = issue
          ? "#ff5545"
          : [settings.light, "#5ee0cc", "#a6def5"][l.col];
        const r = Math.max(0.68, height * 0.0042) * l.size * (0.9 + 0.24 * pulse);
        light(fg, p.x, p.y, r, col, (pulse - 0.62) * (0.58 + treeGlowBoost * 0.45));
      }
      // Pulso minimalista en los nodos de destino afectados (sin círculos con símbolos + / -).
      for (let i = 0; i < cityStarScreen.length; i++) {
        const cs = cityStarScreen[i];
        if (!cs || cs.z <= -0.02 || !affected.has(cs.city)) continue;
        const rp = (clock * 0.6 + i * 0.3) % 1;
        fg.save();
        fg.globalAlpha = (1 - rp) * 0.52;
        ellipse(fg, cs.x, cs.y, 4.5 + rp * 9.5, 4.5 + rp * 9.5, "#ff6855", 1.1);
        fg.restore();
      }
    }

    // Onda de escaneo criptográfico subiendo desde las hojas hasta la Estrella (raíz Merkle).
    const scanAge = (now - scanStart) / 1150;
    const scanning = !still && scanAge >= 0 && scanAge <= 1;
    const scanV = 1 - scanAge;
    for (let i = 0; i < merkleScreen.length; i++) {
      const n = merkleScreen[i];
      if (!n || n.z < -40) continue;
      const waveBoost = scanning
        ? Math.max(0, 1 - Math.abs(n.v - scanV) * 5.2)
        : 0;
      const idleGlow = 0.22 + 0.18 * Math.sin(clock * 2.1 + i * 0.9);
      const col = "#74e8d2";
      const r = 1.55 + waveBoost * 2.4;
      disc(fg, n.x, n.y, r, col, Math.min(1, idleGlow + waveBoost * 0.65));
      if (waveBoost > 0.25) {
        glow(fg, n.x, n.y, r * 3.8, col, waveBoost * 0.55);
      }
    }
    if (scanning) {
      const sy = base - height * (1 - scanV);
      const sr = Math.max(10, radius(scanV) * height * 1.02);
      const scanCol = starState === "alert" ? "#ff775c" : "#74edd4";
      fg.save();
      fg.globalAlpha = Math.sin(scanAge * pi) * 0.62;
      ellipse(fg, tx, sy, sr, sr * 0.15, scanCol, 1.5);
      fg.restore();
    }

    drawIntegrity(now, still);
    // Estrella raíz del árbol de Merkle con parpadeo respiratorio suave (dorada o roja en alerta).
    const starX = tx,
      starY = base - height * 1.03,
      starR = Math.max(8, height * 0.047);
    const starPulse = 0.5 + 0.5 * Math.sin(clock * 2.15);
    const scanFlare = scanning && scanAge > 0.72 ? (scanAge - 0.72) / 0.28 : 0;
    drawStarShape(
      fg,
      starX,
      starY,
      starR * (1 + 0.055 * starPulse + 0.06 * scanFlare + treeGlowBoost * 0.14),
      starPulse + scanFlare + treeGlowBoost * 0.5,
      !still && effect && !effect.repair && now - effect.start < 2700 ? "ok" : starState,
    );
    if (!compact) {
      fg.save();
      fg.translate(starX, starY);
      fg.rotate(-clock * 0.38);
      fg.strokeStyle =
        starState === "alert"
          ? "rgba(255, 130, 100, 0.42)"
          : "rgba(255, 226, 150, 0.26)";
      fg.lineWidth = 0.85;
      fg.setLineDash([3, 6]);
      fg.beginPath();
      fg.arc(0, 0, starR * (1.42 + 0.06 * starPulse), 0, pi * 2);
      fg.stroke();
      fg.setLineDash([]);
      fg.restore();
    }

    // 4. Vista previa interactiva al pasar el puntero por cualquier estrella (árbol o globo).
    if (hoverTarget && !compact && !seq) {
      const hCity = hoverTarget.city;
      const gPos = citiesXY[hCity];
      const tPos = cityOriginScreen(hCity);
      const isAlert = affected.has(hCity);
      const hCol = isAlert ? "#ff7d66" : "#fff0b8";
      if (tPos) {
        const frontTree = tPos.z > -0.02;
        drawMicroStar(
          fg,
          tPos.x,
          tPos.y,
          frontTree ? 6.2 : 4.4,
          hCol,
          frontTree ? 0.98 : 0.45,
          frontTree,
        );
      }
      if (gPos) {
        drawMicroStar(fg, gPos[0], gPos[1], 6.4, hCol, 0.98, true);
      }
      // Arco fantasma de vista previa entre la estrella del árbol y su punto en el globo.
      if (tPos && gPos && routeTarget?.city !== hCity) {
        const sx = tPos.x,
          sy = tPos.y,
          gx = gPos[0],
          gy = gPos[1];
        const ay = Math.max(small ? 68 : 54, Math.min(sy, gy) - height * 0.3);
        fg.save();
        fg.beginPath();
        fg.moveTo(sx, sy);
        fg.bezierCurveTo(
          sx + (gx - sx) * 0.37,
          ay,
          gx - 0.17 * (gx - sx),
          ay - height * 0.06,
          gx,
          gy,
        );
        fg.setLineDash([3, 5]);
        fg.strokeStyle = isAlert ? "rgba(255, 130, 108, 0.45)" : "rgba(145, 232, 204, 0.42)";
        fg.lineWidth = 1.25;
        fg.stroke();
        fg.restore();
      }
      // Etiqueta flotante limpia sobre la estrella señalada.
      const info = cities[hCity];
      if (info) {
        const tipText = `${info[0]} · ${info[2]} ${info[2] === 1 ? "carta" : "cartas"}`;
        fg.save();
        fg.font = "600 12px Segoe UI, system-ui, sans-serif";
        const tw = fg.measureText(tipText).width + 18;
        const th = 24;
        const ax = hoverTarget.x;
        const ay = hoverTarget.y;
        const lx = clamp(ax - tw / 2, 12, W - tw - 12);
        const ly = clamp(ay - th - 14, 12, usableH - th - 12);
        fg.beginPath();
        fg.roundRect(lx, ly, tw, th, 7);
        fg.fillStyle = "rgba(5, 18, 28, 0.92)";
        fg.fill();
        fg.strokeStyle = isAlert
          ? "rgba(255, 130, 108, 0.65)"
          : "rgba(255, 224, 142, 0.55)";
        fg.lineWidth = 1;
        fg.stroke();
        fg.textBaseline = "middle";
        fg.fillStyle = "#f2f8f7";
        fg.fillText(tipText, lx + 9, ly + th / 2 + 0.5);
        fg.restore();
      }
    }

    // 5. Paquetes de datos en reposo sobre la ruta (desactivados durante vuelo activo).
    if (routeVisible && routeTarget && !compact && !seq) {
      const pCount = 2;
      const packetSpeed = routeIssue ? 0.14 : 0.22;
      for (let i = 0; i < pCount; i++) {
        const u = (clock * packetSpeed + i / pCount) % 1;
        sampleRoute(u, routePt);
        const alpha = Math.sin(u * pi);
        glow(fg, routePt.x, routePt.y, 7.5, routeColor, alpha * 0.52);
        disc(fg, routePt.x, routePt.y, 1.9, "#ffffff", alpha * 0.82);
        for (let k = 1; k <= 2; k++) {
          const tu = u - k * 0.013;
          if (tu <= 0) break;
          sampleRoute(tu, routePt);
          disc(fg, routePt.x, routePt.y, 1.5 - k * 0.35, routeColor, alpha * (0.38 - k * 0.14));
        }
      }
      const ringT = (clock * 0.45) % 1;
      fg.save();
      fg.globalAlpha = (1 - ringT) * 0.4;
      ellipse(
        fg,
        routeTarget.x,
        routeTarget.y,
        5 + ringT * 14,
        5 + ringT * 14,
        routeColor,
        1.05,
      );
      fg.restore();
    }

    // 6. Secuencia animada de despacho en 4 fases (0.0s – 3.3s) + trineo wireframe dorado.
    let sledPx,
      sledPy,
      sledAngle,
      sledScaleMult = 1,
      sledAlpha = 1,
      sledGlowBoost = 0,
      isFlyingNow = false,
      flightT = 0;

    if (seq && !compact) {
      const el = seq.elapsed;
      const santaTargetX = Math.max(46, tx - height * 0.45);
      const santaY = base - height * 0.03;
      const santaH = clamp(height * 0.37, 56, 86);
      const wrapX = (santaTargetX + tx) * 0.54;
      const wrapY = base - height * 0.38;

      if (seq.hasSent && el > 1.32 && el < 1.56) {
        sledGlowBoost = Math.sin(((el - 1.32) / 0.24) * pi) * 0.48;
      }

      // Posición objetivo del trineo durante Fases 1 y 2 (se acerca suavemente al árbol para recoger).
      if (seq.hasSent && routeVisible) {
        if (el < 1.5) {
          const pull = easeInOutCubic((el - 0.85) / 0.5);
          const u = 0.45 * (1 - pull) + 0.05 * pull;
          sampleRoute(u, routePt);
          const bob = Math.sin(clock * 1.6) * 2.5 * (1 - pull * 0.7);
          sledPx = routePt.x;
          sledPy = routePt.y - 6 + bob;
          sledAngle = clamp(routePt.angle * 0.55, -0.35, 0.35);
        } else if (el < 3.3) {
          // Fase 3 (1.5s – 2.5s) y Fase 4 (2.5s – 3.3s): despegue, estela progresiva y fade-out desde t > 0.7.
          isFlyingNow = true;
          const raw = clamp((el - 1.5) / 1.8, 0, 1);
          // Curva suave continua: alcanza exactamente t = 0.70 en 2.5s (raw = 0.556) y t = 1.0 en 3.3s.
          flightT = 1 - (1 - raw) ** 1.48;
          const u = 0.05 + 0.95 * flightT;
          sampleRoute(u, routePt);
          sledPx = routePt.x;
          sledPy = routePt.y;
          sledAngle = routePt.angle;

          // Estela punteada progresiva iluminándose detrás del trineo.
          const maxI = Math.floor(u * ROUTE_N);
          fg.save();
          fg.beginPath();
          for (let i = 0; i <= maxI; i++) {
            if (i === 0) fg.moveTo(routeSamples[i].x, routeSamples[i].y);
            else fg.lineTo(routeSamples[i].x, routeSamples[i].y);
          }
          fg.lineTo(sledPx, sledPy);
          fg.strokeStyle = "rgba(255, 224, 142, 0.28)";
          fg.lineWidth = 4.6;
          fg.stroke();
          fg.setLineDash([3, 4]);
          fg.strokeStyle = "#ffe396";
          fg.lineWidth = 1.85;
          fg.stroke();
          fg.setLineDash([]);
          fg.restore();

          // Chispas doradas/cian siguiendo inmediatamente al trineo.
          const trailAlpha = flightT > 0.7 ? 1 - ((flightT - 0.7) / 0.3) ** 2 : 1;
          for (let i = 1; i <= 22; i++) {
            const tu = u - i * 0.0055;
            if (tu <= 0) break;
            sampleRoute(tu, routePt);
            const fade = (1 - i / 23) * trailAlpha;
            const wobble = Math.sin(i * 2.3 + clock * 8) * i * 0.22;
            const col = i % 4 === 0 ? "#6ef2dc" : "#ffe290";
            disc(fg, routePt.x, routePt.y + wobble, 2.0 - i * 0.06, col, fade * 0.85);
          }

          // Destinos secundarios simultáneos si el lote despacha a más de 1 ciudad.
          for (let sIdx = 1; sIdx < seq.sentStops.length; sIdx++) {
            const extraCity = seq.sentStops[sIdx].city;
            const g2 = citiesXY[extraCity];
            const o2 = cityOriginScreen(extraCity);
            if (g2 && o2) {
              drawSecondaryArc(o2.x, o2.y, g2[0], g2[1], flightT, "#ffe08e");
            }
          }

          // Fase 4 (t > 0.7): reducción progresiva de escala (1.0 -> 0.15) y opacidad (1.0 -> 0.0).
          if (flightT > 0.7) {
            const approach = clamp((flightT - 0.7) / 0.3, 0, 1);
            sledScaleMult = 1.0 - 0.85 * (approach * approach);
            sledAlpha = 1.0 - approach * approach * approach;
          }
        } else {
          // Llegada a coordenadas exactas en 3.3s -> onda expansiva + píldora resumen.
          if (!seq.ripped) {
            seq.ripped = true;
            if (routeTarget) {
              arrivalBursts.push({ x: routeTarget.x, y: routeTarget.y, age: 0, col: "#8effc5" });
            }
            for (let sIdx = 1; sIdx < seq.sentStops.length; sIdx++) {
              const g2 = citiesXY[seq.sentStops[sIdx].city];
              if (g2) arrivalBursts.push({ x: g2[0], y: g2[1], age: 0, col: "#ffe08e" });
            }
            setStatusPill(seq.summaryText, seq.summaryTone);
          }
          // Desvanecimiento suave de retorno del trineo en reposo tras la onda.
          sampleRoute(0.45, routePt);
          sledPx = routePt.x;
          sledPy = routePt.y - 6;
          sledAngle = clamp(routePt.angle * 0.55, -0.35, 0.35);
          sledAlpha = smoothstep(3.55, 3.95, el);
          if (el >= 3.98) {
            dispatchSeq = null;
            stage.classList.remove("flying");
            redraw();
            if (!seq.resolved) {
              seq.resolved = true;
              seq.resolve(true);
            }
          }
        }
      } else {
        // Caso sin envíos válidos (todos retenidos): el trineo NO despega y se destaca el bloqueo.
        if (routeVisible) {
          sampleRoute(0.45, routePt);
          sledPx = routePt.x;
          sledPy = routePt.y - 6 + Math.sin(clock * 1.45) * 2.5;
          sledAngle = clamp(routePt.angle * 0.55, -0.35, 0.35);
        } else {
          sledPx = sledX;
          sledPy = sledY;
          sledAngle = 0;
        }
        if (el >= 2.15 && !seq.ripped) {
          seq.ripped = true;
          setStatusPill(seq.summaryText, seq.summaryTone);
        }
        if (el >= 2.8) {
          dispatchSeq = null;
          stage.classList.remove("flying");
          redraw();
          if (!seq.resolved) {
            seq.resolved = true;
            seq.resolve(true);
          }
        }
      }

      // Fase 1 (0.0s – 0.8s) y salida suave (1.22s – 1.58s): silueta wireframe de Papá Noel.
      if (el < 1.62) {
        let sx, sa, gesture = 0;
        if (el < 0.8) {
          const p1 = easeOutCubic(el / 0.8);
          sx = -46 + (santaTargetX + 46) * p1;
          sa = clamp(el / 0.25, 0, 1);
        } else if (el < 1.22) {
          sx = santaTargetX;
          sa = 1;
          gesture = Math.sin(((el - 0.8) / 0.42) * pi);
        } else {
          const out = easeInOutCubic((el - 1.22) / 0.38);
          sx = santaTargetX - out * 34;
          sa = 1 - out;
        }
        drawWireframeSanta(fg, sx, santaY, santaH, {
          alpha: sa,
          gesture,
          clock,
        });
      }

      // Fase 2 (0.8s – 1.5s): envoltura wireframe del regalo y validación visual SHA-256.
      if (el >= 0.78 && el <= 1.55) {
        if (seq.hasSent) {
          if (el < 1.12) {
            const wP = clamp((el - 0.8) / 0.32, 0, 1);
            const pulse = wP > 0.72 ? (wP - 0.72) / 0.28 : 0;
            drawWireframeGift(fg, wrapX, wrapY, 15, {
              alpha: clamp(wP * 2.4, 0, 1),
              closeProgress: easeOutCubic(wP),
              gather: wP,
              pulse,
              tone: "gold",
            });
          } else {
            // Paquete íntegro: destello dorado/cian y ascenso suave hacia el trineo.
            const asc = easeInOutCubic((el - 1.12) / 0.36);
            const targetX = sledPx ?? wrapX + 60;
            const targetY = (sledPy ?? wrapY - 60) - 4;
            const gx = wrapX + (targetX - wrapX) * asc;
            const gy = wrapY + (targetY - wrapY) * asc - Math.sin(asc * pi) * 26;
            const fadeOut = asc > 0.75 ? 1 - (asc - 0.75) / 0.25 : 1;
            drawWireframeGift(fg, gx, gy, 15 * (1 - asc * 0.45), {
              alpha: fadeOut,
              closeProgress: 1,
              pulse: asc < 0.35 ? 1 - asc / 0.35 : 0,
              tone: asc < 0.25 ? "cyan" : "gold",
            });
          }
        }
      }

      // Validación SHA-256 para pedidos retenidos: pulso/escudo rojo contenido sobre el árbol.
      if (seq.hasHeld) {
        const shieldStart = 1.0;
        const shieldDur = seq.hasSent ? 0.68 : 1.55;
        if (el >= shieldStart && el <= shieldStart + shieldDur) {
          const sp = (el - shieldStart) / shieldDur;
          drawIntegrityShield(
            fg,
            tx,
            base - height * 0.5,
            clamp(height * 0.21, 30, 52),
            sp,
          );
          // Paquete alterado bloqueado antes de poder subir al trineo.
          if (sp < 0.72) {
            const bp = sp / 0.72;
            const rise = Math.sin(Math.min(1, bp * 1.4) * pi * 0.5);
            const bx = tx + height * 0.06;
            const by = base - height * 0.46 - rise * 18;
            drawWireframeGift(fg, bx, by, 12.5, {
              alpha: (1 - bp) * 0.92,
              closeProgress: 1,
              pulse: bp < 0.4 ? bp / 0.4 : 0,
              tone: "red",
            });
          }
        }
      }
    } else if (compact) {
      sledPx = sledX;
      sledPy = sledY;
      sledAngle = 0;
    } else if (routeVisible) {
      sampleRoute(0.45, routePt);
      const bob = still ? 0 : Math.sin(clock * 1.45) * 3.2;
      sledPx = routePt.x;
      sledPy = routePt.y - 6 + bob;
      sledAngle =
        clamp(routePt.angle * 0.55, -0.35, 0.35) +
        (still ? 0 : Math.cos(clock * 1.45) * 0.025);
      syncSleighAnchor(routePt.x, routePt.y - 4);
    } else {
      sledPx = sledX + Math.sin(clock * 0.65) * 2.0;
      sledPy = sledY + Math.sin(clock * 1.45) * 3.5;
      sledAngle = Math.cos(clock * 1.45) * 0.03;
      syncSleighAnchor(sledX, sledY);
    }

    if (!isFlyingNow && !still && !compact && sledAlpha > 0.2) {
      // Sutil estela de partículas doradas/cian bajo el trineo en reposo.
      for (let i = 0; i < 5; i++) {
        const m = (clock * 0.52 + i / 5) % 1;
        const mx = sledPx - sledSize * (0.28 + m * 0.34);
        const my = sledPy + sledSize * 0.16 + Math.sin(m * pi * 2 + i) * 3.5;
        disc(
          fg,
          mx,
          my,
          1.3 * (1 - m),
          i % 2 ? "#ffe39a" : "#6ef2da",
          (1 - m) * 0.42 * sledAlpha,
        );
      }
    }

    const drawSize = sledSize * sledScaleMult;
    if (sledAlpha > 0.01 && drawSize > 2) {
      const yaw = compact
        ? 0.52
        : 0.46 + 0.12 * Math.sin(clock * 0.75) + flightT * 0.28;
      const sprite = sleigh(yaw);
      fg.save();
      fg.globalAlpha = clamp(sledAlpha, 0, 1);
      fg.translate(sledPx, sledPy);
      fg.rotate(isFlyingNow ? 0.52 * sledAngle - 0.03 : sledAngle - 0.03);
      glow(
        fg,
        drawSize * 0.12,
        0,
        drawSize * (0.62 + sledGlowBoost * 0.35),
        routeIssue && !isFlyingNow ? "#ff886b" : "#ffda84",
        (0.22 + sledGlowBoost * 0.32) * sledAlpha,
      );
      fg.drawImage(
        sprite,
        -drawSize / 2,
        -drawSize * 0.39,
        drawSize,
        (drawSize * 240) / 320,
      );
      fg.restore();
    }

    // Ondas expansivas (ripple) luminosas al desaparecer el trineo sobre el destino.
    for (let i = arrivalBursts.length - 1; i >= 0; i--) {
      const burst = arrivalBursts[i];
      burst.age += stepDt;
      const b = burst.age / 0.95;
      if (b >= 1) {
        arrivalBursts.splice(i, 1);
      } else {
        const ease = 1 - (1 - b) ** 3;
        fg.save();
        fg.globalAlpha = (1 - b) * 0.92;
        ellipse(fg, burst.x, burst.y, 5 + ease * 44, 5 + ease * 44, burst.col, 2.0);
        fg.globalAlpha = (1 - b) * 0.72;
        ellipse(fg, burst.x, burst.y, 3 + ease * 27, 3 + ease * 27, "#ffe49c", 1.3);
        fg.globalAlpha = (1 - b) * 0.5;
        ellipse(fg, burst.x, burst.y, 2 + ease * 14, 2 + ease * 14, "#ffffff", 1.0);
        fg.restore();
      }
    }

    // 7. Nieve realista en primer plano con viento polar y paralaje.
    if (!compact) {
      const gust = Math.sin(clock * 0.45) * 14 + (isFlyingNow ? -32 : 0);
      for (let i = 0; i < snowflakes.length; i++) {
        const f = snowflakes[i];
        f.y += f.vy * stepDt;
        f.x += (f.vx + gust * (f.r / 4) + Math.sin(clock * f.sway + f.phase) * 10) * stepDt;
        if (f.y > H + 8) {
          f.y = -8;
          f.x = ((f.x % W) + W) % W;
        }
        if (f.x < -10) f.x += W + 20;
        else if (f.x > W + 10) f.x -= W + 20;
        fg.globalAlpha = f.alpha;
        const d = f.r * 2.6;
        fg.drawImage(snowSprite, f.x - d / 2, f.y - d / 2, d, d);
      }
      fg.globalAlpha = 1;
    }
  }

  function tick(now) {
    rafId = 0;
    if (!visible || document.hidden || reduced.matches || userPaused) return;
    const dt = lastNow ? clamp((now - lastNow) / 1000, 0.001, 0.05) : 0.016;
    lastNow = now;
    paint(now, dt);
    rafId = requestAnimationFrame(tick);
  }

  function refreshMotion() {
    const now = performance.now();
    lastNow = now;
    const shouldRun = visible && !document.hidden && !reduced.matches && !userPaused;
    paint(now, shouldRun ? 0.016 : 0);
    if (shouldRun && !rafId) {
      rafId = requestAnimationFrame(tick);
    } else if (!shouldRun && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  reduced.addEventListener("change", refreshMotion);
  document.addEventListener("visibilitychange", refreshMotion);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      refreshMotion();
    },
    { threshold: 0.02 },
  );
  const resizeObserver = new ResizeObserver(resize);

  let mounted = false;
  return {
    highlight(branch) {
      highlightOrder = branch;
      if (mounted) refreshMotion();
    },
    impact(routes, repair) {
      if (!routes.length || reduced.matches || userPaused || compact) return;
      stage.scrollIntoView({block:"nearest",behavior:"instant"});
      cancelAnimationFrame(tween);
      spin = velSpin = 0;
      resize();
      redraw();
      const targets = repair ? previousDefects : defects;
      const stars = new Map(routes.filter(r=>targets.has(r.id)).map(r=>[r.id, targets.get(r.id)]));
      effect = {stars, repair, start:performance.now()};
      scanStart = effect.start + (repair ? 0 : 1640);
      if (!repair && merkleScreen.length >= 15) {
        const rect = canvas.getBoundingClientRect();
        window.SantaShieldSabotaje?.([...stars.values()].map(({index})=>{
          const p = lampScreen[index];
          return {getBoundingClientRect:()=>({left:rect.left+p.x, top:rect.top+p.y, width:0, height:0})};
        }));
      }
      refreshMotion();
    },
    sync(rows, trial, phase, treeMeta, issues) {
      effect = null;
      highlightOrder = -1;
      previousDefects = defects;
      defects = new Map();
      for (const route of treeMeta?.routes || []) {
        const issue = issues.get(route.id);
        if (issue) defects.set(route.id, {type:issue.type, branch:route.branch,
          index:rows.findIndex(row=>row.id===route.id)});
      }
      step = phase;
      starState = !treeMeta ? "pending" : treeMeta.match ? "ok" : "alert";
      danger = new Set(rows.flatMap((r, i) => (r.alert ? [i] : [])));
      affected = new Set(rows.filter((r) => r.alert).map((r) => r.city));
      focusIds = trial.map((id) => rows.find((r) => r.id === id)?.city ?? -1);
      setLights(rows, trial);
      lampScreen.length = rows.length;
      scanStart = performance.now();
      if (!mounted) {
        mounted = true;
        resizeObserver.observe(stage);
        intersectionObserver.observe(stage);
        const deckNodes = stage.parentElement?.querySelectorAll(".deck");
        deckNodes?.forEach((d) => resizeObserver.observe(d));
        resize();
      } else {
        const dockEl = !compact
          ? stage.parentElement?.querySelector(".deck:not([hidden])")
          : null;
        const dockReserve =
          dockEl && getComputedStyle(dockEl).position === "absolute"
            ? dockEl.offsetHeight + 28
            : 0;
        if (Math.abs(dockReserve - lastDockH) > 8) resize();
        else redraw();
      }
      stage.classList.toggle("incident", danger.size > 0);
      stage.parentElement?.classList.toggle("is-incident", danger.size > 0);
      refreshMotion();
    },
    select(id) {
      cancelSequence();
      dest = id;
      setStatusPill("");
      center();
    },
    setPaused(paused) {
      userPaused = Boolean(paused);
      if (userPaused) cancelAnimationFrame(tween);
      stage.classList.toggle("paused", userPaused);
      refreshMotion();
    },
    isPaused() {
      return userPaused;
    },
    dispatch({
      sentStops = [],
      heldCities = [],
      summaryText = "",
      summaryTone = "ok",
    }) {
      cancelSequence();
      arrivalBursts.length = 0;
      hoverTarget = null;
      canvas.classList.remove("can-pick");

      const hasSent = sentStops.length > 0;
      const hasHeld = heldCities.length > 0;
      const primaryCity = hasSent
        ? sentStops[0].city
        : hasHeld
          ? heldCities[0]
          : dest;
      if (primaryCity >= 0) {
        dest = primaryCity;
      }

      if (reduced.matches || compact) {
        center(false);
        setStatusPill(summaryText, summaryTone);
        redraw();
        return Promise.resolve(true);
      }

      if (userPaused) {
        userPaused = false;
        stage.classList.remove("paused");
      }

      stage.classList.add("flying");
      setStatusPill(
        hasSent
          ? "En ruta a " + (cities[sentStops[0].city]?.[0] || "destino")
          : summaryTone === "ok"
            ? summaryText
            : "Verificando integridad SHA-256…",
        hasSent ? "" : summaryTone === "ok" ? "ok" : "alert",
      );

      return new Promise((resolve) => {
        dispatchSeq = {
          elapsed: 0,
          sentStops,
          heldCities,
          hasSent,
          hasHeld,
          summaryText,
          summaryTone,
          takeoffRedrawn: false,
          ripped: false,
          resolved: false,
          resolve,
        };
        center(true);
        refreshMotion();
      });
    },
  };
}
