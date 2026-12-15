/**
 * SantaShield · Animación de envoltura de regalo
 *
 * Una caja se arma desde su patrón plano, el papel la envuelve con pliegues de
 * verdad (bisagras en cada arista y esquinas metidas a 45° en los extremos), la
 * cinta la rodea y termina en un lazo, y el regalo sale por la derecha.
 * Todo se dibuja en un lienzo WebGL transparente que no recibe clics y se
 * elimina al terminar.
 *
 *   import { playGiftAnimation } from "./gift-animation.js";
 *   await playGiftAnimation();                    // ≈ 2,9 s
 *   await playGiftAnimation({ duration: 2400 });  // más rápida
 *
 * Opciones:
 *   duration              Duración total en ms (por defecto 2900).
 *   container             Nodo donde se inserta la capa (por defecto <body>).
 *   respectReducedMotion  true por defecto: con «reducir movimiento» el regalo
 *                         terminado solo aparece y se desvanece, sin desplazarse.
 *   holdAt                Solo para revisar: congela la escena en ese segundo
 *                         hasta llamar a cancelGiftAnimation().
 *
 * La promesa se resuelve al terminar, con texturas, geometrías, materiales y
 * contexto WebGL ya liberados. Si se llama mientras se reproduce, devuelve la
 * misma promesa. Usa window.THREE si la página ya lo cargó (mapa-vendor.js en la
 * app) y, si no, la copia local gift-assets/three.min.js (r160, licencia MIT).
 */

const BASE = 2.9; // duración de la coreografía, en segundos
const HALF = Math.PI / 2;
const DEG = Math.PI / 180;
const THREE_URL = new URL("./gift-assets/three.min.js", import.meta.url).href;

// Medidas en unidades de escena: la caja mide 1,4 × 0,92 × 1,12.
const W = 1.4;
const H = 0.92;
const D = 1.12;
const WALL = 0.022; // grosor del cartón
const P = 0.006; // separación entre capas de papel
const P2 = 0.004; // la solapa queda por encima de la tapa
const E = 0.52; // papel sobrante en cada extremo
const LAP = 0.2; // solapa delantera
const Wp = W + 2 * P;
const Hp = H + 2 * P;
const Dp = D + 2 * P;
const TILE = 0.62; // unidades de escena por repetición del estampado
const RW = 0.17; // ancho de la cinta
const RIB_TILE = 0.5;
const TOP = Hp + P2; // altura de la cara superior envuelta
const BAND_GAP = 0.0045;
const BOW_Y = TOP + BAND_GAP + 0.003 + 0.002;

// Línea de tiempo (segundos dentro de los 2,9 s base).
const TL = {
  enter: [0, 0.55],
  walls: [
    [0.14, 0.44],
    [0.18, 0.48],
    [0.22, 0.52],
    [0.26, 0.56],
  ],
  lid: [0.5, 0.72],
  hop: [0.6, 0.92],
  slide: [0.6, 0.92],
  squash: [0.92, 1.0],
  back: [0.95, 1.11],
  top: [1.04, 1.21],
  front: [1.09, 1.25],
  lap: [1.19, 1.31],
  sides: [1.3, 1.45],
  topFlaps: [1.41, 1.54],
  bottomFlaps: [1.49, 1.62],
  bandZ: [1.6, 1.88],
  bandX: [1.66, 1.94],
  knot: [1.9, 2.02],
  loops: [1.93, 2.15],
  tails: [1.98, 2.16],
  burst: 2.14,
  settle: [2.12, 2.34],
  antic: [2.3, 2.42],
  exit: [2.38, 2.9],
};

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const lerp = (a, b, k) => a + (b - a) * k;
const bump = (x) => Math.sin(Math.PI * clamp01(x));
const ease = {
  inOutCubic: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  inOutSine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
  inOutQuad: (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
  outCubic: (x) => 1 - Math.pow(1 - x, 3),
  outQuart: (x) => 1 - Math.pow(1 - x, 4),
  inCubic: (x) => x * x * x,
  inQuad: (x) => x * x,
  outBack: (x, s = 1.70158) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2),
};

let threeLoading = null;
let current = null;

function loadThree() {
  const ready = () => window.THREE && window.THREE.WebGLRenderer;
  if (ready()) return Promise.resolve(window.THREE);
  if (!threeLoading) {
    threeLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = THREE_URL;
      script.async = true;
      script.onload = () =>
        ready() ? resolve(window.THREE) : reject(new Error("Three.js no quedó disponible"));
      script.onerror = () => reject(new Error("No se pudo cargar " + THREE_URL));
      document.head.appendChild(script);
    }).catch((error) => {
      threeLoading = null;
      throw error;
    });
  }
  return threeLoading;
}

/**
 * Reproduce la animación de envoltura sobre la página.
 * @param {{duration?: number, container?: HTMLElement, respectReducedMotion?: boolean, holdAt?: number}} [options]
 * @returns {Promise<null | {frames: number, seconds: number, averageFrameMs: number, worstFrameMs: number}>}
 */
export function playGiftAnimation(options = {}) {
  if (current) return current.promise;
  const state = { cancelled: false, cancel: null };
  const promise = (async () => {
    let THREE;
    try {
      THREE = await loadThree();
    } catch (error) {
      console.warn("[gift-animation]", error.message);
      return null;
    }
    if (state.cancelled) return null;
    return run(THREE, options, state);
  })().finally(() => {
    if (current && current.promise === promise) current = null;
  });
  current = { promise, state };
  return promise;
}

/** Detiene la animación en curso y libera sus recursos. */
export function cancelGiftAnimation() {
  if (!current) return;
  current.state.cancelled = true;
  if (current.state.cancel) current.state.cancel();
}

if (typeof window !== "undefined") {
  window.playGiftAnimation = playGiftAnimation;
  window.cancelGiftAnimation = cancelGiftAnimation;
}

// ---------------------------------------------------------------------------
// Texturas generadas en lienzos 2D (sin archivos externos).

function makeCanvas(width, height = width) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function grain(ctx, width, height, amount, seed) {
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  let s = seed >>> 0;
  for (let i = 0; i < data.length; i += 4) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const n = ((s >>> 24) / 255 - 0.5) * amount;
    data[i] += n;
    data[i + 1] += n;
    data[i + 2] += n;
  }
  ctx.putImageData(image, 0, 0);
}

function star4(ctx, x, y, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 - HALF;
    const r = i % 2 ? inner : outer;
    ctx.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  ctx.closePath();
  ctx.fill();
}

// Estampado retrofuturista: retícula art déco, estrellas de cuatro puntas,
// destellos de ocho rayos y pequeñas órbitas. Repite sin costuras cada 512 px.
function drawMotif(ctx, size, gold) {
  const step = 128;
  ctx.save();
  ctx.strokeStyle = gold;
  ctx.fillStyle = gold;
  ctx.lineCap = "round";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let k = -size; k <= 2 * size; k += step) {
    ctx.moveTo(k, 0);
    ctx.lineTo(k + size, size);
    ctx.moveTo(k, size);
    ctx.lineTo(k + size, 0);
  }
  ctx.stroke();
  const cells = size / 64;
  for (let m = -1; m <= cells + 1; m++) {
    for (let n = -1; n <= cells + 1; n++) {
      const x = m * 64;
      const y = n * 64;
      const mm = ((m % 2) + 2) % 2;
      const nn = ((n % 2) + 2) % 2;
      if ((mm + nn) % 2 === 0) {
        if (mm === 0) star4(ctx, x, y, 14, 3.2);
        else {
          ctx.beginPath();
          ctx.arc(x, y, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mm === 0) {
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let r = 0; r < 8; r++) {
          const angle = (r * Math.PI) / 4;
          const long = r % 2 ? 6 : 10;
          ctx.moveTo(x + Math.cos(angle) * 3, y + Math.sin(angle) * 3);
          ctx.lineTo(x + Math.cos(angle) * long, y + Math.sin(angle) * long);
        }
        ctx.stroke();
      } else {
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x, y, 6.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function createTextures(T, renderer, keep) {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const repeat = (texture, srgb) => {
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = aniso;
    if (srgb) texture.colorSpace = T.SRGBColorSpace;
    return keep(texture);
  };

  // Papel: cara exterior verde bosque con oro, mapa de rugosidad/metal aparte.
  const S = 512;
  const color = makeCanvas(S);
  const c = color.getContext("2d");
  const base = c.createLinearGradient(0, 0, S, S);
  base.addColorStop(0, "#1e4b39");
  base.addColorStop(0.5, "#193f30");
  base.addColorStop(1, "#1e4b39");
  c.fillStyle = base;
  c.fillRect(0, 0, S, S);
  grain(c, S, S, 9, 11);
  drawMotif(c, S, "#d9b55f");
  const orm = makeCanvas(S);
  const o = orm.getContext("2d");
  o.fillStyle = "rgb(0,188,0)"; // rugosidad 0,74 · sin metal
  o.fillRect(0, 0, S, S);
  drawMotif(o, S, "rgb(0,66,255)"); // oro: rugosidad 0,26 · metal
  const paper = repeat(new T.CanvasTexture(color), true);
  const paperOrm = repeat(new T.CanvasTexture(orm), false);

  // Reverso marfil con la cuadrícula de corte del papel de regalo.
  const B = 256;
  const back = makeCanvas(B);
  const b = back.getContext("2d");
  b.fillStyle = "#efe6d2";
  b.fillRect(0, 0, B, B);
  grain(b, B, B, 7, 5);
  for (let i = 0; i <= B; i += 32) {
    const major = i % 128 === 0;
    b.strokeStyle = major ? "rgba(166,128,68,0.42)" : "rgba(172,142,92,0.24)";
    b.lineWidth = major ? 1.6 : 1;
    b.beginPath();
    b.moveTo(i + 0.5, 0);
    b.lineTo(i + 0.5, B);
    b.moveTo(0, i + 0.5);
    b.lineTo(B, i + 0.5);
    b.stroke();
  }
  const paperBack = repeat(new T.CanvasTexture(back), true);

  // Cinta: raso rojo con ribetes dorados (v recorre el ancho).
  const ribbonColor = makeCanvas(4, 128);
  const ribbonOrm = makeCanvas(4, 128);
  const rc = ribbonColor.getContext("2d");
  const ro = ribbonOrm.getContext("2d");
  for (let y = 0; y < 128; y++) {
    const v = (y + 0.5) / 128;
    const edge = v < 0.075 || v > 0.925;
    const seam = !edge && (v < 0.095 || v > 0.905);
    rc.fillStyle = edge ? "#e0bb62" : seam ? "#5c0614" : y % 4 === 0 ? "#a8122c" : "#9e0f27";
    rc.fillRect(0, y, 4, 1);
    ro.fillStyle = edge ? "rgb(0,72,255)" : "rgb(0,108,0)";
    ro.fillRect(0, y, 4, 1);
  }
  const ribbon = keep(new T.CanvasTexture(ribbonColor));
  ribbon.colorSpace = T.SRGBColorSpace;
  ribbon.wrapS = T.RepeatWrapping;
  const ribbonMetal = keep(new T.CanvasTexture(ribbonOrm));
  ribbonMetal.wrapS = T.RepeatWrapping;

  // Destello de cuatro puntas.
  const spark = makeCanvas(128);
  const sp = spark.getContext("2d");
  const glow = sp.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, "rgba(255,252,240,1)");
  glow.addColorStop(0.16, "rgba(255,224,156,0.85)");
  glow.addColorStop(0.42, "rgba(232,182,84,0.2)");
  glow.addColorStop(1, "rgba(232,182,84,0)");
  sp.fillStyle = glow;
  sp.fillRect(0, 0, 128, 128);
  sp.globalCompositeOperation = "lighter";
  sp.fillStyle = "rgba(255,240,205,0.95)";
  star4(sp, 64, 64, 62, 4.5);
  const sparkle = keep(new T.CanvasTexture(spark));
  sparkle.colorSpace = T.SRGBColorSpace;

  // Estela de velocidad: transparente a la izquierda, dorada junto al regalo.
  const streakCanvas = makeCanvas(256, 32);
  const st = streakCanvas.getContext("2d");
  const along = st.createLinearGradient(0, 0, 256, 0);
  along.addColorStop(0, "rgba(255,210,130,0)");
  along.addColorStop(0.7, "rgba(255,214,140,0.55)");
  along.addColorStop(1, "rgba(255,246,222,1)");
  st.fillStyle = along;
  st.fillRect(0, 0, 256, 32);
  st.globalCompositeOperation = "destination-in";
  const across = st.createLinearGradient(0, 0, 0, 32);
  across.addColorStop(0, "rgba(0,0,0,0)");
  across.addColorStop(0.5, "rgba(0,0,0,1)");
  across.addColorStop(1, "rgba(0,0,0,0)");
  st.fillStyle = across;
  st.fillRect(0, 0, 256, 32);
  const streak = keep(new T.CanvasTexture(streakCanvas));
  streak.colorSpace = T.SRGBColorSpace;

  // Halo bajo el regalo.
  const haloCanvas = makeCanvas(128);
  const ha = haloCanvas.getContext("2d");
  const halo = ha.createRadialGradient(64, 64, 0, 64, 64, 64);
  halo.addColorStop(0, "rgba(255,226,160,0.9)");
  halo.addColorStop(0.55, "rgba(230,184,90,0.28)");
  halo.addColorStop(1, "rgba(230,184,90,0)");
  ha.fillStyle = halo;
  ha.fillRect(0, 0, 128, 128);
  const haloTexture = keep(new T.CanvasTexture(haloCanvas));
  haloTexture.colorSpace = T.SRGBColorSpace;

  return { paper, paperOrm, paperBack, ribbon, ribbonMetal, sparkle, streak, halo: haloTexture };
}

// Entorno de estudio para los reflejos del oro y el raso (no se ve de fondo).
function createEnvironment(T, renderer) {
  const pmrem = new T.PMREMGenerator(renderer);
  const env = new T.Scene();
  const sky = new T.SphereGeometry(20, 32, 16);
  const colors = [];
  const pos = sky.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = pos.getY(i) / 20;
    const top = Math.max(0, k);
    const low = Math.max(0, -k);
    colors.push(
      0.42 + 0.55 * top - 0.4 * low,
      0.4 + 0.5 * top - 0.34 * low,
      0.34 + 0.42 * top - 0.3 * low,
    );
  }
  sky.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const skyMaterial = new T.MeshBasicMaterial({ side: T.BackSide, vertexColors: true });
  env.add(new T.Mesh(sky, skyMaterial));
  const plane = new T.PlaneGeometry(1, 1);
  const lights = [];
  const softbox = (hex, power, w, h, x, y, z) => {
    const material = new T.MeshBasicMaterial({ color: hex, side: T.DoubleSide });
    material.color.multiplyScalar(power);
    const mesh = new T.Mesh(plane, material);
    mesh.scale.set(w, h, 1);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
    lights.push(material);
  };
  softbox("#fff1dc", 7, 9, 6, -6, 9, 6);
  softbox("#ffd27a", 5, 3, 11, 9, 3, -6);
  softbox("#f2fff6", 2.2, 11, 2.5, 4, 1.4, 9);
  const target = pmrem.fromScene(env, 0.035);
  sky.dispose();
  skyMaterial.dispose();
  plane.dispose();
  lights.forEach((m) => m.dispose());
  pmrem.dispose();
  return target;
}

// ---------------------------------------------------------------------------
// Geometrías.

// Polígono convexo del papel en coordenadas de la hoja plana (x, z).
// Las UV salen de esas coordenadas, así el estampado sigue continuo al plegar.
function sheetPolygon(T, poly, origin) {
  const n = poly.length;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  poly.forEach(([x, z], i) => {
    position.set([x - origin.x, -origin.y, z - origin.z], i * 3);
    normal.set([0, -1, 0], i * 3);
    uv.set([x / TILE + 0.5, z / TILE + 0.5], i * 2);
  });
  const index = [];
  for (let i = 1; i < n - 1; i++) index.push(0, i, i + 1);
  const [x0, z0] = poly[0];
  const [x1, z1] = poly[1];
  const [x2, z2] = poly[2];
  // La cara delantera (estampado) mira hacia −y mientras la hoja está plana.
  if ((z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0) > 0) {
    for (let i = 0; i < index.length; i += 3) {
      const swap = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = swap;
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

// Tira de cinta a partir de muestras {p, n, w, width, s}. cols = 3 permite la
// muesca en V al final de las colas.
function stripGeometry(T, samples, cols = 2, notch = 0) {
  const n = samples.length;
  const position = new Float32Array(n * cols * 3);
  const normal = new Float32Array(n * cols * 3);
  const uv = new Float32Array(n * cols * 2);
  const point = new T.Vector3();
  const tangent = new T.Vector3();
  for (let i = 0; i < n; i++) {
    const sample = samples[i];
    for (let c = 0; c < cols; c++) {
      const f = c / (cols - 1) - 0.5;
      point.copy(sample.p).addScaledVector(sample.w, f * sample.width);
      if (notch && cols === 3 && c === 1 && i === n - 1) {
        tangent.subVectors(sample.p, samples[i - 1].p).normalize();
        point.addScaledVector(tangent, -notch);
      }
      const k = i * cols + c;
      position.set([point.x, point.y, point.z], k * 3);
      normal.set([sample.n.x, sample.n.y, sample.n.z], k * 3);
      uv.set([sample.s / RIB_TILE, f + 0.5], k * 2);
    }
  }
  const index = [];
  for (let i = 0; i < n - 1; i++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = i * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      index.push(a, d, b, b, d, e);
    }
  }
  const va = new T.Vector3().fromArray(position, index[0] * 3);
  const vb = new T.Vector3().fromArray(position, index[1] * 3);
  const vc = new T.Vector3().fromArray(position, index[2] * 3);
  const face = new T.Vector3().subVectors(vb, va).cross(new T.Vector3().subVectors(vc, va));
  if (face.dot(samples[0].n) < 0) {
    for (let i = 0; i < index.length; i += 3) {
      const swap = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = swap;
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new T.BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.userData.perSegment = 6 * (cols - 1);
  geometry.userData.segments = n - 1;
  geometry.userData.points = samples.map((sample) => sample.p);
  return geometry;
}

// Media vuelta de cinta alrededor de un rectángulo de esquinas redondeadas:
// desde el centro de abajo, sube por un lado y llega al centro de arriba.
function roundedHalf(aMax, b0, b1, rc, ds) {
  const parts = [
    ["L", 0, b0, aMax - rc, b0, 0, -1],
    ["A", aMax - rc, b0 + rc, rc, -HALF, 0],
    ["L", aMax, b0 + rc, aMax, b1 - rc, 1, 0],
    ["A", aMax - rc, b1 - rc, rc, 0, HALF],
    ["L", aMax - rc, b1, 0, b1, 0, 1],
  ];
  const lengths = parts.map((p) =>
    p[0] === "L" ? Math.hypot(p[3] - p[1], p[4] - p[2]) : p[3] * (p[5] - p[4]),
  );
  const total = lengths.reduce((x, y) => x + y, 0);
  const count = Math.max(2, Math.ceil(total / ds));
  const out = [];
  for (let i = 0; i <= count; i++) {
    const s = (total * i) / count;
    let rest = s;
    let j = 0;
    while (j < parts.length - 1 && rest > lengths[j]) {
      rest -= lengths[j];
      j++;
    }
    const p = parts[j];
    const k = lengths[j] ? Math.min(1, rest / lengths[j]) : 0;
    if (p[0] === "L") {
      out.push({ a: lerp(p[1], p[3], k), b: lerp(p[2], p[4], k), na: p[5], nb: p[6], s });
    } else {
      const angle = lerp(p[4], p[5], k);
      out.push({
        a: p[1] + p[3] * Math.cos(angle),
        b: p[2] + p[3] * Math.sin(angle),
        na: Math.cos(angle),
        nb: Math.sin(angle),
        s,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------

function run(T, options, state) {
  return new Promise((resolve) => {
    const reduced =
      options.respectReducedMotion !== false &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let hold = Number.isFinite(options.holdAt)
      ? Math.min(Math.max(options.holdAt, 0), BASE)
      : null;
    const requested = Number(options.duration);
    const scale = Math.max(0.4, (requested > 0 ? requested / 1000 : BASE) / BASE);
    const host = options.container || document.body;

    let renderer;
    try {
      renderer = new T.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch (error) {
      console.warn("[gift-animation] WebGL no disponible:", error.message);
      resolve(null);
      return;
    }

    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    const geo = (g) => (geometries.add(g), g);
    const mat = (m) => (materials.add(m), m);
    const keep = (x) => (textures.add(x), x);

    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;

    const overlay = document.createElement("div");
    overlay.className = "gift-anim-overlay";
    overlay.setAttribute("aria-hidden", "true");
    Object.assign(overlay.style, {
      position: "fixed",
      inset: "0",
      pointerEvents: "none",
      zIndex: "2147483000",
      overflow: "hidden",
      visibility: "hidden",
    });
    const canvas = renderer.domElement;
    Object.assign(canvas.style, {
      display: "block",
      width: "100%",
      height: "100%",
      pointerEvents: "none",
    });
    overlay.appendChild(canvas);
    host.appendChild(overlay);

    const tx = createTextures(T, renderer, keep);
    const envTarget = createEnvironment(T, renderer);

    const scene = new T.Scene();
    scene.environment = envTarget.texture;
    const camera = new T.PerspectiveCamera(30, 1, 1, 60);
    const travel = new T.Group();
    const spin = new T.Group();
    scene.add(travel);
    travel.add(spin);

    // Luces: principal cálida con sombra, contraluz dorado y relleno frío.
    scene.add(new T.HemisphereLight(0xfff4e6, 0x12382a, 0.85));
    const key = new T.DirectionalLight(0xfff0dc, 2.7);
    key.position.set(-2.4, 6.2, 3.8);
    key.target.position.set(0, 0.3, -0.4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -3.3, right: 3.3, top: 3.3, bottom: -3.3, near: 0.5, far: 16 });
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    const rim = new T.DirectionalLight(0xffd48a, 1.7);
    rim.position.set(3.2, 2.6, -4.2);
    const fill = new T.DirectionalLight(0xe6fff3, 0.45);
    fill.position.set(2.6, 1.2, 5);
    travel.add(key, key.target, rim, rim.target, fill, fill.target);

    // Suelo invisible que solo recibe la sombra.
    const shadowMat = mat(new T.ShadowMaterial({ opacity: 0, depthWrite: false }));
    const ground = new T.Mesh(geo(new T.PlaneGeometry(9, 9)), shadowMat);
    ground.rotation.x = -HALF;
    ground.position.y = -0.002;
    ground.receiveShadow = true;
    travel.add(ground);

    const additive = (params) =>
      mat(
        new T.MeshBasicMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: T.AdditiveBlending,
          side: T.DoubleSide,
          ...params,
        }),
      );

    const haloMat = additive({ map: tx.halo, color: 0xe8bf62 });
    const halo = new T.Mesh(geo(new T.CircleGeometry(1.25, 48)), haloMat);
    halo.rotation.x = -HALF;
    halo.position.y = 0.004;
    travel.add(halo);
    const ringGeo = geo(new T.RingGeometry(0.97, 1, 128));
    const ripples = [0, 1].map(() => {
      const ring = new T.Mesh(ringGeo, additive({ color: 0xf2cf7c }));
      ring.rotation.x = -HALF;
      ring.position.y = 0.006;
      travel.add(ring);
      return ring;
    });

    // Estelas doradas de velocidad (entrada y salida).
    const streakGeo = geo(new T.PlaneGeometry(1, 1).translate(-0.5, 0, 0));
    const streaks = [
      { y: 0.3, h: 0.035, k: 1 },
      { y: 0.64, h: 0.02, k: 0.8 },
      { y: 0.45, h: 0.34, k: 0.3 },
    ].map((spec) => {
      const mesh = new T.Mesh(streakGeo, additive({ map: tx.streak, color: 0xffffff }));
      mesh.position.set(-0.8, spec.y, 0.25);
      mesh.userData = spec;
      travel.add(mesh);
      return mesh;
    });

    // ---- Caja de cartón que se arma desde su patrón plano ------------------
    const boxGroup = new T.Group();
    spin.add(boxGroup);
    const edgeMat = mat(
      new T.LineBasicMaterial({
        color: 0xffd98a,
        transparent: true,
        opacity: 0.9,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const panels = [];
    const edgeLines = [];
    const panel = (parent, geometry, start) => {
      const material = mat(
        new T.MeshStandardMaterial({
          color: 0xf3ead8,
          roughness: 0.84,
          metalness: 0,
          transparent: true,
          opacity: 0.12,
          emissive: 0xe2b65a,
          emissiveIntensity: 0.9,
          envMapIntensity: 0.55,
        }),
      );
      const mesh = new T.Mesh(geo(geometry), material);
      mesh.castShadow = true;
      const edges = new T.LineSegments(geo(new T.EdgesGeometry(geometry)), edgeMat);
      parent.add(mesh, edges);
      edgeLines.push(edges);
      panels.push({ material, start });
      return mesh;
    };
    const hinge = (parent, x, y, z, axis, open, span) => {
      const group = new T.Group();
      group.position.set(x, y, z);
      group.userData = { axis, open, span };
      parent.add(group);
      return group;
    };
    const wallH = H - WALL;
    panel(
      boxGroup,
      new T.BoxGeometry(W - 2 * WALL, WALL, D - 2 * WALL).translate(0, WALL / 2, 0),
      0.08,
    );
    const boxHinges = [
      hinge(boxGroup, 0, 0, D / 2, "x", HALF, TL.walls[0]),
      hinge(boxGroup, -W / 2, 0, 0, "z", HALF, TL.walls[1]),
      hinge(boxGroup, W / 2, 0, 0, "z", -HALF, TL.walls[2]),
      hinge(boxGroup, 0, 0, -D / 2, "x", -HALF, TL.walls[3]),
    ];
    panel(boxHinges[0], new T.BoxGeometry(W, wallH, WALL).translate(0, wallH / 2, -WALL / 2), TL.walls[0][0]);
    panel(boxHinges[1], new T.BoxGeometry(WALL, wallH, D - 2 * WALL).translate(WALL / 2, wallH / 2, 0), TL.walls[1][0]);
    panel(boxHinges[2], new T.BoxGeometry(WALL, wallH, D - 2 * WALL).translate(-WALL / 2, wallH / 2, 0), TL.walls[2][0]);
    panel(boxHinges[3], new T.BoxGeometry(W, wallH, WALL).translate(0, wallH / 2, WALL / 2), TL.walls[3][0]);
    const lid = hinge(boxHinges[3], 0, wallH, 0, "x", -HALF, TL.lid);
    panel(lid, new T.BoxGeometry(W, WALL, D).translate(0, WALL / 2, D / 2), TL.lid[0] - 0.12);
    boxHinges.push(lid);

    // ---- Papel: hoja con bisagras en cada arista ---------------------------
    const paperMat = mat(
      new T.MeshStandardMaterial({
        map: tx.paper,
        roughnessMap: tx.paperOrm,
        metalnessMap: tx.paperOrm,
        roughness: 1,
        metalness: 1,
        envMapIntensity: 1.05,
      }),
    );
    paperMat.shadowSide = T.DoubleSide;
    const paperBackMat = mat(
      new T.MeshStandardMaterial({
        map: tx.paperBack,
        roughness: 0.94,
        metalness: 0,
        side: T.BackSide,
        envMapIntensity: 0.45,
      }),
    );
    const paperRoot = new T.Group();
    paperRoot.userData.hinge = new T.Vector3();
    spin.add(paperRoot);
    const folds = [];
    const fold = (parent, h, axis, angle, span, delay = 0) => {
      const group = new T.Group();
      group.position.copy(h).sub(parent.userData.hinge);
      group.userData = {
        hinge: h.clone(),
        axis: axis.clone().normalize(),
        angle,
        a: span[0] + delay,
        b: span[1] + delay,
      };
      parent.add(group);
      folds.push(group);
      return group;
    };
    const sheet = (group, poly) => {
      const geometry = geo(sheetPolygon(T, poly, group.userData.hinge));
      const front = new T.Mesh(geometry, paperMat);
      front.castShadow = true;
      group.add(front, new T.Mesh(geometry, paperBackMat));
    };
    const rect = (x0, z0, x1, z1) => [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ];
    const X = new T.Vector3(1, 0, 0);
    const Z = new T.Vector3(0, 0, 1);
    const v3 = (x, y, z) => new T.Vector3(x, y, z);

    const zF0 = Dp / 2;
    const zF1 = Dp / 2 + Hp + P2;
    const zB0 = -Dp / 2 - Hp;
    const zB1 = -Dp / 2;
    const zT0 = zB0 - Dp;
    const xF = Wp / 2;
    const xT = Wp / 2 + P;
    const xB = Wp / 2 + 2 * P;

    sheet(paperRoot, rect(-xB, -Dp / 2, xB, Dp / 2));
    const front = fold(paperRoot, v3(0, 0, zF0), X, -HALF, TL.front);
    sheet(front, rect(-xF, zF0, xF, zF1));
    const lap = fold(front, v3(0, 0, zF1), X, -HALF, TL.lap);
    sheet(lap, rect(-xF + 0.02, zF1, xF - 0.02, zF1 + LAP));
    const backFold = fold(paperRoot, v3(0, 0, zB1), X, HALF, TL.back);
    sheet(backFold, rect(-xF, zB0, xF, zB1));
    const topFold = fold(backFold, v3(0, 0, zB0), X, HALF, TL.top);
    sheet(topFold, rect(-xT, zT0, xT, zB0));

    // Esquina que se mete por debajo a 45° al empujar los costados.
    const corner = (parent, C, A, Bp, delay) => {
      const lift = 0.0022;
      const h = v3(C[0], lift / 2, C[1]);
      const axis = v3(Bp[0] - C[0], 0, Bp[1] - C[1]).normalize();
      const probe = v3((A[0] + Bp[0]) / 2 - C[0], 0, (A[1] + Bp[1]) / 2 - C[1]).applyAxisAngle(axis, HALF);
      const group = fold(parent, h, axis, probe.y > 0 ? Math.PI : -Math.PI, TL.sides, delay);
      sheet(group, [C, A, Bp]);
    };
    for (const s of [-1, 1]) {
      const delay = s > 0 ? 0.018 : 0;
      const fs = fold(front, v3(s * xF, 0, zF0), Z, s * HALF, TL.sides, delay);
      sheet(fs, rect(s * xF, zF0, s * (xF + E), zF0 + Hp));
      const bs = fold(backFold, v3(s * xF, 0, zB1), Z, s * HALF, TL.sides, delay);
      sheet(bs, rect(s * xF, zB0, s * (xF + E), zB1));
      const t0 = s * xT;
      const t1 = s * (xT + E);
      const tf = fold(topFold, v3(t0, 0, zT0), Z, s * HALF, TL.topFlaps, delay);
      sheet(tf, [
        [t0, zT0],
        [t1, zT0 + E],
        [t1, zB0 - E],
        [t0, zB0],
      ]);
      corner(tf, [t0, zT0], [t1, zT0], [t1, zT0 + E], delay);
      corner(tf, [t0, zB0], [t1, zB0], [t1, zB0 - E], delay);
      const b0 = s * xB;
      const b1 = s * (xB + E);
      const bf = fold(paperRoot, v3(b0, 0, -Dp / 2), Z, s * HALF, TL.bottomFlaps, delay);
      sheet(bf, [
        [b0, -Dp / 2],
        [b1, -Dp / 2 + E],
        [b1, Dp / 2 - E],
        [b0, Dp / 2],
      ]);
      corner(bf, [b0, -Dp / 2], [b1, -Dp / 2], [b1, -Dp / 2 + E], delay);
      corner(bf, [b0, Dp / 2], [b1, Dp / 2], [b1, Dp / 2 - E], delay);
    }

    // Hoja flexible que entra deslizándose antes de plegarse (misma textura).
    const flatW = 2 * (xT + E);
    const flatZ0 = zT0;
    const flatZ1 = zF1 + LAP;
    const flatGeo = geo(
      new T.PlaneGeometry(flatW, flatZ1 - flatZ0, 40, 64)
        .rotateX(HALF)
        .translate(0, 0, (flatZ0 + flatZ1) / 2),
    );
    {
      const p = flatGeo.attributes.position;
      const uv = flatGeo.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / TILE + 0.5, p.getZ(i) / TILE + 0.5);
    }
    const flatBase = Float32Array.from(flatGeo.attributes.position.array);
    const flatSheet = new T.Group();
    const flatFront = new T.Mesh(flatGeo, paperMat);
    flatFront.castShadow = true;
    const flatBack = new T.Mesh(flatGeo, paperBackMat);
    flatFront.frustumCulled = flatBack.frustumCulled = false;
    flatSheet.add(flatFront, flatBack);
    spin.add(flatSheet);
    const deformSheet = (q, t) => {
      const amp = 0.22 * Math.pow(1 - q, 1.6);
      const arr = flatGeo.attributes.position.array;
      const half = flatW / 2;
      for (let i = 0; i < arr.length; i += 3) {
        const x = flatBase[i];
        const z = flatBase[i + 2];
        const lead = clamp01((x + half) / flatW);
        const wave = 0.5 + 0.5 * Math.sin(6.5 * x + 0.9 * z - 24 * t);
        arr[i + 1] = amp * (0.5 * wave * (0.35 + 0.65 * lead) + 0.65 * lead * lead * lead);
      }
      flatGeo.attributes.position.needsUpdate = true;
      flatGeo.computeVertexNormals();
    };

    // ---- Cinta --------------------------------------------------------------
    const ribbonMat = mat(
      new T.MeshPhysicalMaterial({
        map: tx.ribbon,
        roughnessMap: tx.ribbonMetal,
        metalnessMap: tx.ribbonMetal,
        roughness: 1,
        metalness: 1,
        sheen: 0.35,
        sheenRoughness: 0.4,
        sheenColor: 0xff5a6e,
        side: T.DoubleSide,
        envMapIntensity: 0.8,
      }),
    );
    const ribbonGroup = new T.Group();
    spin.add(ribbonGroup);
    const band = (axis, sigma, aMax, b0, b1) =>
      roundedHalf(aMax, b0, b1, 0.014, 0.008).map(({ a, b, na, nb, s }) => ({
        p: axis === "z" ? v3(0, b, sigma * a) : v3(sigma * a, b, 0),
        n: axis === "z" ? v3(0, nb, sigma * na) : v3(sigma * na, nb, 0),
        w: axis === "z" ? X : Z,
        width: RW,
        s,
      }));
    const halves = [];
    const addHalf = (samples, span) => {
      const geometry = geo(stripGeometry(T, samples));
      const mesh = new T.Mesh(geometry, ribbonMat);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      ribbonGroup.add(mesh);
      halves.push({ mesh, span });
    };
    for (const sigma of [1, -1]) {
      addHalf(band("z", sigma, Dp / 2 + BAND_GAP, -BAND_GAP, TOP + BAND_GAP), TL.bandZ);
      addHalf(
        band("x", -sigma, xB + BAND_GAP + 0.002, -BAND_GAP - 0.003, TOP + BAND_GAP + 0.003),
        TL.bandX,
      );
    }

    // ---- Lazo: nudo, dos lazadas y dos colas con muesca en V ----------------
    const bow = new T.Group();
    spin.add(bow);
    const knotCenter = v3(0, BOW_Y + 0.046, 0);
    const knot = new T.Group();
    knot.position.copy(knotCenter);
    bow.add(knot);
    {
      const samples = [];
      for (let i = 0; i <= 64; i++) {
        const th = (i / 64) * Math.PI * 2;
        samples.push({
          p: v3(0, 0.047 * Math.sin(th), 0.068 * Math.cos(th)),
          n: v3(0, Math.sin(th) / 0.047, Math.cos(th) / 0.068).normalize(),
          w: X,
          width: 0.13,
          s: th * 0.06,
        });
      }
      knot.add(new T.Mesh(geo(stripGeometry(T, samples)), ribbonMat));
      const core = new T.Mesh(
        geo(new T.SphereGeometry(1, 20, 14)),
        mat(new T.MeshStandardMaterial({ color: 0x7d0b1f, roughness: 0.5 })),
      );
      core.scale.set(0.062, 0.043, 0.064);
      knot.add(core);
    }
    const loops = [-1, 1].map((s) => {
      const pivot = new T.Group();
      pivot.position.copy(knotCenter).add(v3(s * 0.012, -0.004, 0));
      bow.add(pivot);
      // a: eje largo de la lazada; b: hacia la cámara (la lazada es un tubo
      // aplastado y se ve la cara de la cinta, no el canto).
      const beta = 0.44;
      const lean = 0.2;
      const a = v3(s * Math.cos(beta), Math.sin(beta), 0).applyAxisAngle(X, -lean);
      const b = v3(0, 0, 1).applyAxisAngle(X, -lean);
      const across = new T.Vector3().crossVectors(a, b).normalize();
      const L = 0.4;
      const half = 0.1;
      const center = a.clone().multiplyScalar(L * 0.5);
      const points = [];
      const N = 96;
      for (let i = 0; i <= N; i++) {
        const th = (i / N) * Math.PI * 2;
        const along = (1 - Math.cos(th)) / 2;
        const thick = Math.sin(th) * half * (0.35 + 0.65 * Math.pow(along, 0.7));
        points.push(a.clone().multiplyScalar(L * along).addScaledVector(b, thick));
      }
      let length = 0;
      const samples = points.map((p, i) => {
        const prev = points[Math.max(0, i - 1)];
        const next = points[Math.min(N, i + 1)];
        if (i > 0) length += p.distanceTo(prev);
        const tangent = new T.Vector3().subVectors(next, prev).normalize();
        const n = new T.Vector3().crossVectors(tangent, across).normalize();
        if (n.dot(new T.Vector3().subVectors(p, center)) < 0) n.negate();
        const th = (i / N) * Math.PI * 2;
        return { p, n, w: across, width: RW * (0.5 + 0.62 * Math.sin(th / 2)), s: length };
      });
      const mesh = new T.Mesh(geo(stripGeometry(T, samples)), ribbonMat);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      pivot.add(mesh);
      return { pivot, mesh, s };
    });
    const tails = [-1, 1].map((s) => {
      const dir = v3(s * 0.6, 0, 0.8).normalize();
      const side = v3(-dir.z, 0, dir.x);
      const up = v3(0, 1, 0);
      const N = 44;
      const points = [];
      for (let i = 0; i <= N; i++) {
        const k = i / N;
        const p = dir.clone().multiplyScalar(0.03 + 0.5 * k);
        p.addScaledVector(side, 0.045 * Math.sin(Math.PI * 1.3 * k) * s);
        p.y = BOW_Y + 0.0045 + 0.03 * Math.pow(1 - k, 2.4);
        points.push(p);
      }
      let length = 0;
      const samples = points.map((p, i) => {
        const prev = points[Math.max(0, i - 1)];
        const next = points[Math.min(N, i + 1)];
        if (i > 0) length += p.distanceTo(prev);
        const tangent = new T.Vector3().subVectors(next, prev).normalize();
        return {
          p,
          n: up,
          w: new T.Vector3().crossVectors(up, tangent).normalize(),
          width: RW * 0.92,
          s: length,
        };
      });
      const mesh = new T.Mesh(geo(stripGeometry(T, samples, 3, 0.055)), ribbonMat);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      bow.add(mesh);
      return mesh;
    });

    // ---- Destellos ----------------------------------------------------------
    const random = (() => {
      let seed = (Math.random() * 2 ** 32) >>> 0;
      return () => {
        seed = (seed + 0x6d2b79f5) >>> 0;
        let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
      };
    })();
    const sprite = (parent, color) => {
      const material = mat(
        new T.SpriteMaterial({
          map: tx.sparkle,
          color,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          opacity: 0,
        }),
      );
      const item = new T.Sprite(material);
      item.visible = false;
      parent.add(item);
      return item;
    };
    const glints = halves.map(() => sprite(spin, 0xffe6b0));
    const burst = Array.from({ length: 14 }, () => {
      const angle = random() * Math.PI * 2;
      const lift = 0.15 + random() * 0.85;
      const dir = v3(Math.cos(angle) * (1 - lift * 0.5), lift, Math.sin(angle) * (1 - lift * 0.5)).normalize();
      return {
        item: sprite(travel, random() > 0.35 ? 0xffe2a0 : 0xfff6e6),
        dir,
        reach: 0.28 + random() * 0.42,
        delay: random() * 0.08,
        life: 0.32 + random() * 0.12,
        size: 0.08 + random() * 0.11,
        spin: (random() - 0.5) * 3,
      };
    });
    const trail = Array.from({ length: 18 }, (_, i) => ({
      item: sprite(scene, i % 3 ? 0xffd98a : 0xfff4dc),
      at: TL.exit[0] + 0.06 + i * 0.026,
      offset: v3(-0.4 + random() * 0.5, 0.12 + random() * 0.8, -0.35 + random() * 0.7),
      life: 0.36 + random() * 0.16,
      size: 0.05 + random() * 0.09,
    }));

    // ---- Encuadre adaptable ---------------------------------------------------
    const view = { dist: 9, halfW: 6, xIn: -10, xOut: 10, slide: 9 };
    const target = v3(0, 0.46, -0.1);
    const layout = () => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const aspect = w / h;
      const tanHalf = Math.tan((camera.fov * DEG) / 2);
      const portrait = aspect < 1;
      const byHeight = 1.62 / ((portrait ? 0.27 : 0.34) * 2 * tanHalf);
      const byWidth = 1.78 / ((portrait ? 0.56 : 0.4) * 2 * tanHalf * aspect);
      view.dist = Math.max(byHeight, byWidth);
      view.halfW = view.dist * tanHalf * aspect;
      view.xIn = -(view.halfW + 3.6);
      view.xOut = view.halfW + 2.8;
      view.slide = (view.halfW + 3.8) / 0.82;
      camera.aspect = aspect;
      camera.near = view.dist * 0.25;
      camera.far = view.dist * 3.5;
      camera.updateProjectionMatrix();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(Math.max(0.75, Math.min(dpr, Math.sqrt(4.2e6 / (w * h)))));
      renderer.setSize(w, h, false);
    };
    layout();

    const travelAt = (t, still) => {
      if (still) return { x: 0, y: 0 };
      let x = lerp(view.xIn, 0, ease.outQuart(seg(t, ...TL.enter)));
      x -= 0.12 * bump(seg(t, ...TL.antic));
      const q = seg(t, ...TL.exit);
      x += view.xOut * ease.inCubic(q);
      const y = 0.62 * ease.inQuad(q) - 0.03 * bump(seg(t, ...TL.antic));
      return { x, y };
    };

    // ---- Pose en el instante t (función pura del tiempo) --------------------
    const pose = (t, still = false) => {
      const at = travelAt(t, still);
      travel.position.set(at.x, at.y, 0);
      const exit = still ? 0 : seg(t, ...TL.exit);
      travel.rotation.z = -0.12 * ease.inQuad(exit);
      spin.rotation.y =
        (24 +
          16 * ease.inOutSine(seg(t, 0.4, 1.5)) -
          46 * ease.inOutCubic(seg(t, 1.5, 2.15)) -
          28 * ease.inCubic(exit)) *
        DEG;
      spin.scale.setScalar(1 + (still ? 0 : 0.035 * bump(seg(t, ...TL.settle))));
      const elev = (30 - 8 * ease.inOutSine(seg(t, 0.3, 2.1))) * DEG;
      camera.position.set(
        target.x,
        target.y + Math.sin(elev) * view.dist,
        target.z + Math.cos(elev) * view.dist,
      );
      camera.lookAt(target);

      // Caja: paneles que se levantan y se materializan.
      for (const group of boxHinges) {
        const { axis, open, span: w } = group.userData;
        group.rotation[axis] = open * (1 - ease.inOutCubic(seg(t, w[0], w[1])));
      }
      for (const { material, start } of panels) {
        const m = seg(t, start, start + 0.26);
        material.opacity = 0.12 + 0.88 * ease.inOutSine(m);
        material.emissiveIntensity = 0.9 * (1 - m);
        material.depthWrite = m > 0.6;
      }
      edgeMat.opacity = 0.9 * (1 - seg(t, 0.48, 0.86));
      edgeMat.depthTest = t > 0.45;
      for (const line of edgeLines) line.visible = edgeMat.opacity > 0.01;
      boxGroup.position.y = P + 0.34 * Math.sin(Math.PI * seg(t, ...TL.hop));
      boxGroup.scale.y = 1 - 0.04 * bump(seg(t, ...TL.squash));
      shadowMat.opacity = 0.3 * seg(t, 0.35, 0.65) * (1 - seg(t, TL.exit[0], TL.exit[0] + 0.22));

      // Papel: entra flexible y luego se pliega.
      const slide = seg(t, ...TL.slide);
      flatSheet.visible = t >= TL.slide[0] && t < TL.slide[1];
      if (flatSheet.visible) {
        flatSheet.position.x = -view.slide * (1 - ease.outCubic(slide));
        deformSheet(slide, t);
      }
      paperRoot.visible = t >= TL.slide[1];
      for (const group of folds) {
        const { axis, angle, a, b } = group.userData;
        group.quaternion.setFromAxisAngle(axis, angle * ease.inOutCubic(seg(t, a, b)));
      }

      // Cinta que crece desde abajo y se cruza arriba.
      ribbonGroup.visible = t >= TL.bandZ[0];
      halves.forEach(({ mesh, span: w }, i) => {
        const g = mesh.geometry.userData;
        const q = ease.inOutQuad(seg(t, w[0], w[1]));
        const visible = Math.floor(g.segments * q);
        mesh.geometry.setDrawRange(0, g.perSegment * visible);
        const glint = glints[i];
        glint.visible = !still && q > 0 && q < 1;
        if (glint.visible) {
          glint.position.copy(g.points[visible]);
          glint.material.opacity = 0.9 * bump(q);
          glint.scale.setScalar(0.16 + 0.05 * Math.sin(t * 40 + i));
        }
      });

      // Lazo.
      bow.visible = t >= TL.knot[0];
      knot.scale.setScalar(Math.max(0.001, ease.outBack(seg(t, ...TL.knot), 2.2)));
      const lq = seg(t, ...TL.loops);
      for (const loop of loops) {
        loop.pivot.scale.setScalar(Math.max(0.001, lerp(0.2, 1, ease.outBack(lq, 1.6))));
        loop.pivot.rotation.z = loop.s * -0.9 * (1 - ease.outCubic(lq));
        const g = loop.mesh.geometry.userData;
        const reveal = ease.outCubic(seg(t, TL.loops[0], TL.loops[0] + 0.15));
        loop.mesh.geometry.setDrawRange(0, g.perSegment * Math.floor(g.segments * reveal));
      }
      const tq = ease.outCubic(seg(t, ...TL.tails));
      for (const tail of tails) {
        const g = tail.geometry.userData;
        tail.geometry.setDrawRange(0, g.perSegment * Math.floor(g.segments * tq));
      }

      // Destellos del lazo terminado.
      const bowTop = BOW_Y + 0.12;
      for (const b of burst) {
        const age = t - TL.burst - b.delay;
        const k = age / b.life;
        b.item.visible = !still && k > 0 && k < 1;
        if (!b.item.visible) continue;
        b.item.position.copy(b.dir).multiplyScalar(b.reach * ease.outCubic(k));
        b.item.position.y += bowTop;
        b.item.scale.setScalar(b.size * Math.sin(Math.PI * k) * 1.6);
        b.item.material.opacity = Math.sin(Math.PI * k);
        b.item.material.rotation = b.spin * k;
      }
      for (const p of trail) {
        const age = t - p.at;
        const k = age / p.life;
        p.item.visible = !still && k > 0 && k < 1;
        if (!p.item.visible) continue;
        const origin = travelAt(p.at, false);
        p.item.position.set(
          origin.x + p.offset.x - 0.3 * age,
          origin.y + p.offset.y - 0.12 * age,
          p.offset.z,
        );
        p.item.scale.setScalar(p.size * (1 - k));
        p.item.material.opacity = 0.9 * (1 - k);
      }

      // Halo, ondas en el suelo y estelas de velocidad.
      haloMat.opacity = still ? 0.18 : 0.2 * seg(t, 0.92, 1.12) * (1 - seg(t, TL.exit[0], TL.exit[0] + 0.2));
      const ringPulse = (ring, a, b, size) => {
        const q = seg(t, a, b);
        ring.visible = !still && q > 0 && q < 1;
        ring.scale.setScalar(size * lerp(0.55, 1.35, ease.outCubic(q)));
        ring.material.opacity = 0.65 * Math.pow(1 - q, 1.5);
      };
      ringPulse(ripples[0], 0.92, 1.36, 1.15);
      ringPulse(ripples[1], TL.burst, TL.burst + 0.46, 1.0);
      const v = still ? 0 : Math.abs((travelAt(t + 0.008).x - travelAt(t - 0.008).x) / 0.016);
      for (const mesh of streaks) {
        const { h, k } = mesh.userData;
        const length = Math.min(5.5, v * 0.11);
        mesh.visible = length > 0.05;
        mesh.scale.set(length, h, 1);
        mesh.position.x = t < 1 ? -1.5 : -0.78;
        mesh.material.opacity = Math.min(0.9, v / 16) * k;
      }
    };

    // ---- Ciclo de vida --------------------------------------------------------
    let raf = 0;
    let done = false;
    let safety = 0;
    let started = null;
    let last = 0;
    let frames = 0;
    let worst = 0;
    const onResize = () => layout();

    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      clearTimeout(safety);
      window.removeEventListener("resize", onResize);
      const seconds = started === null ? 0 : (performance.now() - started) / 1000;
      scene.traverse((object) => {
        if (object.isMesh || object.isLine || object.isSprite) {
          if (object.geometry) geometries.add(object.geometry);
          const list = Array.isArray(object.material) ? object.material : [object.material];
          list.forEach((m) => m && materials.add(m));
        }
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((x) => x.dispose());
      envTarget.dispose();
      scene.clear();
      renderer.renderLists.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      overlay.remove();
      if (options.debug) delete window.__giftDebug;
      resolve({
        frames,
        seconds,
        averageFrameMs: frames > 1 ? (seconds * 1000) / frames : 0,
        worstFrameMs: worst,
      });
    };
    state.cancel = finish;

    const frame = (now) => {
      if (done) return;
      if (started === null) {
        started = now;
        last = now;
        overlay.style.visibility = "visible";
      }
      const elapsed = (now - started) / 1000;
      if (frames > 0) worst = Math.max(worst, now - last);
      last = now;
      frames++;
      if (reduced && hold === null) {
        const k = elapsed / 1.4;
        pose(2.3, true);
        overlay.style.opacity = String(Math.sin(Math.PI * clamp01(k)));
        renderer.render(scene, camera);
        if (k >= 1) return finish();
      } else {
        const t = hold === null ? Math.min(BASE, elapsed / scale) : hold;
        pose(t);
        renderer.render(scene, camera);
        if (hold === null && t >= BASE) return finish();
      }
      raf = requestAnimationFrame(frame);
    };

    const begin = async () => {
      // Compilar sombreadores antes de empezar para que el primer fotograma no tropiece.
      const hidden = [];
      scene.traverse((object) => {
        if (!object.visible) {
          hidden.push(object);
          object.visible = true;
        }
      });
      try {
        if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
        else renderer.compile(scene, camera);
      } catch {
        // Si falla la compilación anticipada se compila en el primer fotograma.
      }
      // Un dibujo con todo visible sube geometrías y texturas a la GPU antes de empezar.
      renderer.render(scene, camera);
      hidden.forEach((object) => (object.visible = false));
      if (done) return;
      pose(1.7);
      renderer.render(scene, camera);
      pose(0);
      window.addEventListener("resize", onResize);
      safety = setTimeout(finish, (hold === null ? BASE * scale + 4 : 3600) * 1000);
      if (options.debug) {
        window.__giftDebug = {
          scene,
          camera,
          renderer,
          setTime: (seconds) => (hold = Math.min(Math.max(Number(seconds) || 0, 0), BASE)),
        };
      }
      raf = requestAnimationFrame(frame);
    };
    begin();
  });
}
