// Primitivas vectoriales holográficas en estilo wireframe/neón dorado para la
// secuencia de despacho de Misión 3D: Papá Noel, envoltura del regalo y escudo SHA-256.

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));

function strokeNeon(ctx, drawPath, color, width, alpha = 1, glowWidth = 3.2) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Halo neón sutil (mismo lenguaje que los tubos dorados del trineo).
  ctx.globalAlpha = alpha * 0.28;
  ctx.strokeStyle = color;
  ctx.lineWidth = width * glowWidth;
  ctx.beginPath();
  drawPath(ctx);
  ctx.stroke();
  // Trazo principal nítido.
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

/**
 * Dibuja una silueta minimalista de Papá Noel en wireframe neón dorado con
 * relleno de vidrio oscuro translúcido para integrarse con el trineo y el globo.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x - Centro horizontal
 * @param {number} y - Base (pies) de la figura
 * @param {number} scale - Altura de referencia en px (ej. 64–96)
 * @param {object} opts - { alpha, gesture (0..1), clock }
 */
export function drawWireframeSanta(ctx, x, y, scale, opts = {}) {
  const alpha = clamp(opts.alpha ?? 1, 0, 1);
  if (alpha <= 0.005 || scale <= 2) return;
  const gesture = clamp(opts.gesture ?? 0, 0, 1);
  const clock = opts.clock ?? 0;

  ctx.save();
  ctx.translate(x, y);
  const s = scale / 100;
  ctx.scale(s, s);

  const gold = "#ffe08e";
  const goldSoft = "#f2bf60";
  const cyan = "#67f2dc";

  // Silueta translúcida de vidrio oscuro para dar volumen 3D sutil sin relleno plano.
  ctx.save();
  ctx.globalAlpha = alpha * 0.22;
  ctx.fillStyle = "#061c2c";
  ctx.beginPath();
  ctx.moveTo(-21, -2);
  ctx.bezierCurveTo(-24, -24, -21, -46, -13, -58);
  ctx.quadraticCurveTo(-5, -62, 2, -62);
  ctx.quadraticCurveTo(10, -61, 16, -54);
  ctx.bezierCurveTo(22, -41, 22, -20, 19, -2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Base holográfica sutil bajo los pies.
  ctx.save();
  ctx.globalAlpha = alpha * 0.34;
  ctx.strokeStyle = cyan;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 4.2, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // Contorno principal del abrigo/capa con caída limpia.
  strokeNeon(
    ctx,
    (c) => {
      c.moveTo(-21, -3);
      c.bezierCurveTo(-24, -24, -21, -46, -13, -58);
      c.lineTo(-10, -60);
      c.moveTo(14, -55);
      c.bezierCurveTo(21, -41, 22, -20, 19, -3);
      // Dobladillo inferior curvo.
      c.moveTo(-21, -3);
      c.quadraticCurveTo(-1, 2, 19, -3);
      // Línea central vertical del abrigo.
      c.moveTo(2, -48);
      c.lineTo(3, -1);
    },
    gold,
    1.65,
    alpha,
  );

  // Cinturón wireframe con hebilla luminosa cian (vínculo estético con el globo).
  strokeNeon(
    ctx,
    (c) => {
      c.moveTo(-20, -28);
      c.quadraticCurveTo(0, -24, 19, -28);
    },
    goldSoft,
    1.35,
    alpha * 0.88,
  );
  strokeNeon(
    ctx,
    (c) => {
      c.rect(-2.5, -31.5, 9, 7);
    },
    cyan,
    1.4,
    alpha * 0.95,
    2.6,
  );

  // Brazo derecho extendido hacia el árbol durante la envoltura.
  const lift = gesture * 16;
  const reach = 24 + gesture * 12;
  strokeNeon(
    ctx,
    (c) => {
      c.moveTo(13, -52);
      c.quadraticCurveTo(21, -44 - lift * 0.45, reach, -41 - lift);
    },
    gold,
    1.6,
    alpha,
  );
  // Nodo luminoso en la mano al envolver/validar.
  if (gesture > 0.05) {
    const hx = reach;
    const hy = -41 - lift;
    const pulse = 0.7 + 0.3 * Math.sin(clock * 9);
    const g = ctx.createRadialGradient(hx, hy, 0, hx, hy, 11);
    g.addColorStop(0, "rgba(255, 232, 158, 0.85)");
    g.addColorStop(0.45, "rgba(103, 242, 220, 0.38)");
    g.addColorStop(1, "rgba(103, 242, 220, 0)");
    ctx.save();
    ctx.globalAlpha = alpha * gesture * pulse;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(hx, hy, 11, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Silueta de barba geométrica limpia + perfil de cabeza.
  strokeNeon(
    ctx,
    (c) => {
      // Barba estilizada en V suave.
      c.moveTo(-9, -68);
      c.quadraticCurveTo(-11, -54, 1, -47);
      c.quadraticCurveTo(13, -54, 11, -68);
      // Bigote minimalista.
      c.moveTo(-6, -63);
      c.quadraticCurveTo(1, -66, 9, -63);
    },
    gold,
    1.45,
    alpha * 0.95,
  );

  // Gorro clásico de Santa en trazo neón dorado + pompón luminoso.
  strokeNeon(
    ctx,
    (c) => {
      // Borde del gorro.
      c.moveTo(-12, -73);
      c.quadraticCurveTo(0, -77, 13, -72);
      // Cono curvado hacia atrás.
      c.moveTo(-11, -74);
      c.bezierCurveTo(-10, -93, 6, -98, 13, -84);
      c.quadraticCurveTo(17, -79, 21, -83);
      c.moveTo(12, -73);
      c.quadraticCurveTo(12, -84, 5, -90);
    },
    gold,
    1.65,
    alpha,
  );

  // Pompón luminoso en la punta del gorro.
  const px = 22.5,
    py = -82.5;
  ctx.save();
  ctx.globalAlpha = alpha;
  const pg = ctx.createRadialGradient(px, py, 0, px, py, 8.5);
  pg.addColorStop(0, "#fff8db");
  pg.addColorStop(0.45, "rgba(255, 224, 142, 0.7)");
  pg.addColorStop(1, "rgba(255, 224, 142, 0)");
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(px, py, 8.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff7d6";
  ctx.beginPath();
  ctx.arc(px, py, 2.6, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Saco wireframe ligero a la espalda.
  strokeNeon(
    ctx,
    (c) => {
      c.moveTo(-14, -55);
      c.bezierCurveTo(-29, -56, -34, -36, -24, -27);
      c.quadraticCurveTo(-19, -24, -17, -29);
    },
    goldSoft,
    1.25,
    alpha * 0.72,
    2.4,
  );

  ctx.restore();
}

/**
 * Dibuja la caja de regalo wireframe en perspectiva isométrica cerrándose,
 * con partículas de convergencia y estado válido (dorado/cian) o retenido (rojo).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} size - Radio aproximado en px (ej. 14..22)
 * @param {object} opts - { alpha, closeProgress (0..1), pulse (0..1), tone: "gold" | "cyan" | "red", gather (0..1) }
 */
export function drawWireframeGift(ctx, x, y, size, opts = {}) {
  const alpha = clamp(opts.alpha ?? 1, 0, 1);
  if (alpha <= 0.005 || size <= 1) return;
  const closeP = clamp(opts.closeProgress ?? 1, 0, 1);
  const pulse = clamp(opts.pulse ?? 0, 0, 1);
  const gather = clamp(opts.gather ?? 0, 0, 1);
  const tone = opts.tone || "gold";

  const mainCol =
    tone === "red" ? "#ff725c" : tone === "cyan" ? "#6cf2dc" : "#ffe08e";
  const accentCol =
    tone === "red" ? "#ffb3a4" : tone === "cyan" ? "#ffe39a" : "#6cf2dc";

  ctx.save();
  ctx.translate(x, y);

  // Partículas convergiendo para materializar la caja wireframe.
  if (gather > 0 && gather < 1) {
    const inv = 1 - gather;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + gather * 1.9;
      const dist = size * (0.45 + 2.35 * inv * inv);
      const px = Math.cos(a) * dist;
      const py = Math.sin(a) * dist * 0.72;
      ctx.globalAlpha = alpha * Math.sin(gather * Math.PI) * 0.85;
      ctx.fillStyle = i % 3 === 0 ? accentCol : mainCol;
      ctx.beginPath();
      ctx.arc(px, py, 1.35 + inv * 0.9, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const s = size * (0.65 + 0.35 * Math.min(1, closeP * 1.4) + pulse * 0.12);
  const w = s * 0.92;
  const h = s * 0.52;
  const bodyH = s * 0.88;
  const lidLift = (1 - closeP) * s * 0.65;

  // Halo suave detrás del paquete.
  const haloR = s * (1.75 + pulse * 0.9);
  const hg = ctx.createRadialGradient(0, 0, 0, 0, 0, haloR);
  hg.addColorStop(0, mainCol);
  hg.addColorStop(1, mainCol + "00");
  ctx.globalAlpha = alpha * (0.24 + pulse * 0.34);
  ctx.fillStyle = hg;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Relleno translúcido oscuro del cubo.
  ctx.save();
  ctx.globalAlpha = alpha * 0.28;
  ctx.fillStyle = tone === "red" ? "#3b1416" : "#072030";
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.2);
  ctx.lineTo(w, h * 0.35);
  ctx.lineTo(w, h * 0.35 + bodyH);
  ctx.lineTo(0, h * 0.9 + bodyH);
  ctx.lineTo(-w, h * 0.35 + bodyH);
  ctx.lineTo(-w, h * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Aristas del cuerpo del cubo isométrico.
  strokeNeon(
    ctx,
    (c) => {
      c.moveTo(-w, h * 0.35);
      c.lineTo(-w, h * 0.35 + bodyH);
      c.lineTo(0, h * 0.9 + bodyH);
      c.lineTo(w, h * 0.35 + bodyH);
      c.lineTo(w, h * 0.35);
      c.moveTo(0, h * 0.9);
      c.lineTo(0, h * 0.9 + bodyH);
      // Cara superior de la caja.
      c.moveTo(0, -h * 0.2);
      c.lineTo(w, h * 0.35);
      c.lineTo(0, h * 0.9);
      c.lineTo(-w, h * 0.35);
      c.closePath();
    },
    mainCol,
    1.4,
    alpha,
  );

  // Tapa que desciende y se cierra sobre el paquete + cinta cruzada.
  const ly = -lidLift;
  strokeNeon(
    ctx,
    (c) => {
      c.moveTo(0, -h * 0.24 + ly);
      c.lineTo(w * 1.07, h * 0.34 + ly);
      c.lineTo(0, h * 0.92 + ly);
      c.lineTo(-w * 1.07, h * 0.34 + ly);
      c.closePath();
      // Cinta cruzada sobre la tapa.
      c.moveTo(-w * 0.52, h * 0.05 + ly);
      c.lineTo(w * 0.52, h * 0.63 + ly);
      c.moveTo(w * 0.52, h * 0.05 + ly);
      c.lineTo(-w * 0.52, h * 0.63 + ly);
      // Lazo minimalista superior.
      c.moveTo(0, h * 0.34 + ly);
      c.quadraticCurveTo(-w * 0.36, -h * 0.45 + ly, -w * 0.14, h * 0.18 + ly);
      c.moveTo(0, h * 0.34 + ly);
      c.quadraticCurveTo(w * 0.36, -h * 0.45 + ly, w * 0.14, h * 0.18 + ly);
    },
    accentCol,
    1.3,
    alpha * (0.65 + 0.35 * closeP),
    2.6,
  );

  // Anillo de pulso breve al sellar / validar SHA-256.
  if (pulse > 0.02) {
    ctx.save();
    ctx.globalAlpha = alpha * (1 - pulse) * 0.75;
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, bodyH * 0.3, s * (0.9 + pulse * 1.45), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Dibuja un escudo hexagonal criptográfico rojo contenido sobre el árbol cuando
 * la validación SHA-256 retiene uno o más pedidos alterados/ausentes.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 * @param {number} progress - 0..1
 */
export function drawIntegrityShield(ctx, x, y, radius, progress) {
  const p = clamp(progress, 0, 1);
  if (p <= 0 || p >= 1) return;
  const env = Math.sin(p * Math.PI);
  const r = radius * (0.86 + 0.24 * Math.sin(p * Math.PI * 0.8));

  ctx.save();
  ctx.translate(x, y);

  // Resplandor rojo contenido (sin invadir toda la escena).
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.55);
  g.addColorStop(0, "rgba(255, 92, 72, 0.32)");
  g.addColorStop(0.65, "rgba(255, 92, 72, 0.12)");
  g.addColorStop(1, "rgba(255, 92, 72, 0)");
  ctx.globalAlpha = env;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.55, 0, TAU);
  ctx.fill();

  // Escudo hexagonal geométrico.
  strokeNeon(
    ctx,
    (c) => {
      c.moveTo(0, -r);
      c.lineTo(r * 0.86, -r * 0.56);
      c.lineTo(r * 0.86, r * 0.18);
      c.quadraticCurveTo(r * 0.62, r * 0.76, 0, r * 1.04);
      c.quadraticCurveTo(-r * 0.62, r * 0.76, -r * 0.86, r * 0.18);
      c.lineTo(-r * 0.86, -r * 0.56);
      c.closePath();
    },
    "#ff7660",
    1.7,
    env * 0.95,
    3.0,
  );

  // Anillo expansivo sutil alrededor del escudo.
  ctx.globalAlpha = env * (1 - p * 0.65) * 0.55;
  ctx.strokeStyle = "#ff9d88";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(0, 0, r * (1.05 + p * 0.55), 0, TAU);
  ctx.stroke();

  ctx.restore();
}
