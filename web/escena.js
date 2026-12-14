import { world } from "./geografia.js";
import { createSleigh } from "./trineo.js";
const T = window.THREE,
  D = window.d3;
const countries = window.topojson.feature(world, world.objects.features);
export function createStage(stage, cities, visit) {
  const canvas = stage.querySelector("canvas"),
    ctx = canvas.getContext("2d");
  const background = document.createElement("canvas"),
    foreground = document.createElement("canvas");
  for (const layer of [background, foreground]) {
    layer.className = "layer";
    layer.setAttribute("aria-hidden", "true");
    stage.prepend(layer);
  }
  const bg = background.getContext("2d"),
    fg = foreground.getContext("2d");

  let dest = -1,
    spin = 0,
    lon = -56,
    lat = 2,
    focusIds = [],
    step = 0;
  let W, H, pixel, cx, cy, R, tx, base, height, small, sky, projection;
  let compact,
    sledX,
    sledY,
    sledSize,
    flightIndex = -1,
    lampById;
  const settings = { stars: true, light: "#ffcf78", showRoute: true };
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
  const lamps = [],
    twigs = [],
    ribbons = [],
    ornaments = [];
  let codes = [],
    danger = new Set(),
    affected = new Set(),
    // Estrella = raíz del árbol de Merkle: ok (coinciden), alert (difieren) o pending.
    starState = "pending";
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
        k,
      });
    }
    bulbs.geometry.dispose();
    bulbs.geometry = new T.BufferGeometry().setFromPoints(
      lamps.map((l) => l.p),
    );
  }
  const radius = (v) =>
    0.018 + 0.385 * v + 0.042 * Math.sin((v * 8.3 - 0.24) * pi * 2) * v;
  for (let layer = 0; layer < 17; layer++) {
    const v = 0.047 + layer * 0.055,
      n = 12 + Math.floor(v * 30);
    for (let j = 0; j < n; j++) {
      let a = ((j + 0.4 * rnd()) * 2 * pi) / n + layer * 0.47,
        r = radius(v) * (0.89 + 0.13 * rnd()),
        b = 1 - v;
      const p = vec(0.15 * r, a, b + 0.055),
        tip = vec(r, a, b - 0.018 - rnd() * 0.025),
        side = vec(r * 0.76, a + 0.24, b + 0.004);
      twigs.push({ p, tip, side, c: Math.floor(rnd() * 4) });
      for (let i = 0; i < 9; i++) {
        const q1 = p.clone().lerp(tip, i / 10),
          q2 = vec(
            r * (0.42 + 0.071 * i),
            a + (rnd() - 0.5) * 0.42,
            b + 0.04 - i * 0.01 + rnd() * 0.028,
          );
        twigs.push({ p: q1, tip: q2, c: Math.floor(rnd() * 5) });
      }
    }
  }
  for (let i = 0; i <= 420; i++) {
    const v = 0.052 + (0.89 * i) / 420;
    ribbons.push(vec(radius(v) + 0.015, v * 2 * pi * 5.5 + 0.7, 1 - v));
  }
  for (let i = 0; i < 52; i++) {
    const v = Math.sqrt((i + 0.6) / 52) * 0.921;
    ornaments.push({
      p: vec(radius(v) + 0.012, 2.39996 * i, 1 - v),
      red: i % 3 !== 0,
    });
  }

  const bulbs = new T.Points(
    new T.BufferGeometry(),
    new T.PointsMaterial({ color: 0xffe3ad, size: 1.8 }),
  );
  tree.add(bulbs);
  const routePath = new T.CubicBezierCurve3();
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
  function skyArt() {
    seed = 7452;
    sky = newCanvas(W * pixel, H * pixel);
    const c = sky.getContext("2d");
    c.scale(pixel, pixel);
    const skyGradient = c.createLinearGradient(0, 0, 0, H);
    ["#061522", "#0a2437", "#105063", "#112c3c", "#061825"].forEach((v, i) =>
      skyGradient.addColorStop([0, 0.4, 0.78, 0.89, 1][i], v),
    );
    c.fillStyle = skyGradient;
    c.fillRect(0, 0, W, H);
    glow(c, tx, H * 0.55, H * 0.71, "#107c65", 0.49);
    glow(c, cx, cy, R * 1.42, "#148cc3", 0.42);
    if (settings.stars)
      for (let i = 0; i < W * 0.41; i++) {
        let x = rnd() * W,
          y = rnd() * H * 0.87,
          r = 0.3 + rnd() ** 3 * 1;
        disc(c, x, y, r, "#d1f6ff", 0.23 + rnd() * 0.6);
        if (i % 24 === 0) {
          glow(c, x, y, 5, "#aff4ff", 0.5);
          line(c, x - 3, y, x + 3, y, "#bcecf999", 0.65);
          line(c, x, y - 3, x, y + 3, "#bcecf999", 0.65);
        }
      }
    for (let k = 0; k < 3; k++) {
      const peaks = [];
      for (let i = 0; i <= 12; i++)
        peaks.push(H * (0.665 + 0.082 * k + rnd() * 0.15));
      c.fillStyle = ["#1b4a59", "#103344", "#092334"][k];
      c.beginPath();
      c.moveTo(0, H);
      for (let i = 0; i <= W; i += 2) {
        let f = (i / W) * 11.99,
          j = Math.floor(f);
        c.lineTo(i, peaks[j] + (peaks[j + 1] - peaks[j]) * (f - j) + rnd() * 3);
      }
      c.lineTo(W, H);
      c.fill();
    }
    for (let i = 0; i < W * 0.16; i++) {
      const x = rnd() * W,
        y = H * (0.87 + rnd() * 0.11),
        h = (0.04 + 0.15 * rnd()) * H * (0.55 + 0.6 * Math.abs(x / W - 0.5));
      c.fillStyle = i % 2 ? "#071d2b" : "#0b2835";
      for (let j = 0; j < 4; j++) {
        c.beginPath();
        c.moveTo(x, y - h + j * h * 0.18);
        c.lineTo(x + h * (0.085 + j * 0.036), y - h * 0.52 + j * h * 0.18);
        c.lineTo(x - h * (0.085 + j * 0.036), y - h * 0.52 + j * h * 0.18);
        c.fill();
      }
    }
    const g = c.createLinearGradient(0, H * 0.84, 0, H);
    g.addColorStop(0, "#05162600");
    g.addColorStop(1, "#061825");
    c.fillStyle = g;
    c.fillRect(0, H * 0.84, W, H * 0.16);
    const y = base + height * 0.023;
    c.save();
    c.translate(tx, y);
    c.scale(1, 0.12);
    glow(c, 0, 0, height * 0.69, "#77efd7", 0.3);
    c.restore();
    for (let j = 0; j < 3; j++)
      ellipse(
        c,
        tx,
        y,
        height * (0.38 + 0.085 * j),
        height * (0.041 + j * 0.013),
        ["#7bdccdac", "#65c7c454", "#95dad830"][j],
        0.9,
      );
  }

  function paintMap(c, project, width, globe) {
    const path = D.geoPath(project, c),
      scale = width / (globe ? 380 : 1320);
    c.fillStyle = "#0a304d";
    c.fillRect(0, 0, c.canvas.width, c.canvas.height);
    c.beginPath();
    path(D.geoGraticule().step([15, 15])());
    c.strokeStyle = "#72cce447";
    c.lineWidth = scale * 0.68;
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
      c.fillStyle = active.has(id) ? "#187772" : "#19526a";
      c.fill();
      c.save();
      c.clip();
      const b = path.bounds(f),
        dist = scale * 3.35;
      c.fillStyle = active.has(id) ? "#7ceac5ac" : "#66c7d684";
      for (let x = Math.floor(b[0][0] / dist) * dist; x < b[1][0]; x += dist)
        for (let y = Math.floor(b[0][1] / dist) * dist; y < b[1][1]; y += dist)
          c.fillRect(x, y, 1.35 * scale, 1.35 * scale);
      c.restore();
      c.strokeStyle = active.has(id) ? "#87e9d6bb" : "#74b6c491";
      c.lineWidth = scale * 0.72;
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
        new T.SphereGeometry(1, 112, 80),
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
  } catch (err) {
    readyGL = false;
  }
  let cachedEarth = "",
    mapBuffer;
  function globeArt() {
    let key = [lon, lat, R, pixel, readyGL].join(":");
    if (cachedEarth === key) return;
    const n = Math.ceil(2 * R * pixel);
    projection = D.geoOrthographic()
      .rotate([-lon, -lat])
      .translate([cx, cy])
      .scale(R);
    earth.rotation.set(lat * rad, -pi / 2 - lon * rad, 0, "XYZ");
    earth.updateMatrixWorld(true);
    mapBuffer = newCanvas(n, n);
    const c = mapBuffer.getContext("2d");
    c.beginPath();
    c.arc(n / 2, n / 2, n / 2, 0, pi * 2);
    c.clip();
    if (readyGL) {
      if (renderer.domElement.width !== n) renderer.setSize(n, n, false);
      renderer.render(scene, earthCamera);
      c.drawImage(renderer.domElement, 0, 0);
    } else {
      const ortho = D.geoOrthographic()
        .rotate([-lon, -lat])
        .translate([n / 2, n / 2])
        .scale(n / 2)
        .precision(0.3);
      paintMap(c, ortho, n, true);
    }
    const g = c.createRadialGradient(
      n * 0.32,
      n * 0.22,
      0,
      n * 0.45,
      n * 0.42,
      n * 0.61,
    );
    g.addColorStop(0, "#56f2e431");
    g.addColorStop(0.55, "#12486b0a");
    g.addColorStop(1, "#021125ce");
    c.fillStyle = g;
    c.fillRect(0, 0, n, n);
    const g2 = c.createRadialGradient(
      n * 0.5,
      n * 0.5,
      n * 0.39,
      n * 0.5,
      n * 0.5,
      n * 0.5,
    );
    g2.addColorStop(0, "#41ecff00");
    g2.addColorStop(0.8, "#50d6fa23");
    g2.addColorStop(1, "#a1effcb5");
    c.fillStyle = g2;
    c.fillRect(0, 0, n, n);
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
  function drawEarth() {
    globeArt();
    glow(ctx, cx, cy, R * 1.29, "#21b9e6", 0.32);
    ctx.save();
    ctx.shadowColor = "#53d6f0";
    ctx.shadowBlur = 19;
    ctx.drawImage(mapBuffer, cx - R, cy - R, 2 * R, 2 * R);
    ctx.restore();
    ellipse(ctx, cx, cy, R, R, "#94e4f8cc", 1.05);
    ellipse(ctx, cx, cy, R + 5, R + 5, "#9ddfff42", 0.7);
    for (let i = 0; i < 120; i++) {
      let a = (i * pi) / 60;
      let x = Math.cos(a),
        y = Math.sin(a),
        r = R + (i % 5 ? 9 : 13);
      line(
        ctx,
        cx + x * (R + 6),
        cy + y * (R + 6),
        cx + x * r,
        cy + y * r,
        "#adeafe59",
        0.8,
      );
    }
    for (const [i, p] of cityVectors.entries()) {
      const view = p.clone().applyMatrix4(earth.matrixWorld);
      if (view.z < 0.015 || !cities[i][2]) {
        citiesXY[i] = null;
        continue;
      }
      const xy = projection([cities[i][3], cities[i][4]]);
      citiesXY[i] = xy;
      const [x, y] = xy;
      const issue = affected.has(i);
      const col = issue
        ? "#ff6857"
        : focusIds.includes(i)
          ? "#ffda8a"
          : "#b0ffea";
      glow(ctx, x, y, issue ? 14 : 6, col, issue ? 0.9 : 0.54);
      disc(ctx, x, y, issue ? 3 : Math.max(1.05, R * 0.009), col);
      if (issue) ellipse(ctx, x, y, 5.5, 5.5, col);
    }
  }
  const starColors = {
    ok: ["#ffaf43", "#ffe18d", "#ffcb5f", "#fff6c8", "#ffeaa9"],
    alert: ["#ff5027", "#ff9a7a", "#e8492f", "#ffd9cc", "#ffb4a0"],
    pending: ["#7fa6b3", "#cfe3ea", "#9fbcc6", "#eef6f8", "#d6e6eb"],
  };
  function star(x, y, r) {
    const [halo, core, edge, face, ray] = starColors[starState] || starColors.ok;
    glow(ctx, x, y, r * 3.5, halo, 0.44);
    glow(ctx, x, y, r * 1.7, core, 0.96);
    for (let i = 0; i < 10; i++) {
      const a = (i * pi) / 5 - pi / 2,
        b = a + pi / 5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(
        x + Math.cos(a) * r * (i % 2 ? 0.43 : 1),
        y + Math.sin(a) * r * (i % 2 ? 0.43 : 1),
      );
      ctx.lineTo(
        x + Math.cos(b) * r * (i % 2 ? 1 : 0.43),
        y + Math.sin(b) * r * (i % 2 ? 1 : 0.43),
      );
      ctx.closePath();
      ctx.fillStyle = i % 2 ? edge : face;
      ctx.fill();
    }
    line(ctx, x - 2 * r, y, x + 2 * r, y, ray + "80", 0.8);
    line(ctx, x, y - 2 * r, x, y + 2 * r, ray + "76", 0.7);
  }
  const lampScreen = [],
    brushes = new Map(),
    mv = new T.Matrix4(),
    pt = new T.Vector3();
  function light(x, y, r, col, alpha) {
    if (!brushes.has(col)) {
      const c = newCanvas(48, 48),
        b = c.getContext("2d");
      glow(b, 24, 24, 24, col, 0.33);
      glow(b, 24, 24, 12, col, 0.81);
      disc(b, 24, 24, 5.2, col);
      disc(b, 24, 24, 2.6, "#fff9e0");
      brushes.set(col, c);
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(brushes.get(col), x - r * 4, y - r * 4, r * 8, r * 8);
    ctx.globalAlpha = 1;
  }
  function drawTree() {
    tree.rotation.y = spin;
    tree.position.set(tx, H - base, 0);
    tree.scale.setScalar(height);
    tree.updateMatrixWorld(true);
    mv.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ).multiply(bulbs.matrixWorld);
    const point = (p) => {
      const v = pt.copy(p).applyMatrix4(mv);
      return {
        x: ((v.x + 1) * W) / 2,
        y: ((1 - v.y) * H) / 2,
        z: -v.z * 2500 + 500.05,
      };
    };
    const front = ["#0b534b", "#0e6356", "#166959", "#1d7567", "#329785"],
      back = ["#062c37", "#083c3c", "#073839", "#0a4941", "#0c504a"];
    const vtx = bulbs.geometry.getAttribute("position");
    ctx.lineCap = "round";
    const parts = twigs
      .map((o) => ({
        a: point(o.p),
        b: point(o.tip),
        s: o.side && point(o.side),
        c: o.c,
      }))
      .sort((a, b) => a.b.z - b.b.z);
    for (const p of parts) {
      ctx.beginPath();
      ctx.moveTo(p.a.x, p.a.y);
      ctx.lineTo(p.b.x, p.b.y);
      const col = (p.b.z > 0 ? front : back)[p.c];
      if (p.s) {
        ctx.lineTo(p.s.x, p.s.y);
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.fill();
      } else {
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(0.63, height * 0.004);
        ctx.stroke();
      }
    }
    let prev;
    for (const p of ribbons) {
      const a = point(p);
      if (prev && a.z > 0 && prev.z > 0) {
        line(ctx, prev.x, prev.y, a.x, a.y, "#eeb66852", height * 0.008);
        line(ctx, prev.x, prev.y, a.x, a.y, "#ffdb91b2", 0.85);
      }
      prev = a;
    }
    const tmp = new T.Vector3();
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i],
        p = point(tmp.fromBufferAttribute(vtx, i));
      lampScreen[i] = p;
      const highlight = dest === l.city;
      const issue = danger.has(i);
      const color = issue
        ? "#ff3f32"
        : highlight
          ? "#ffd966"
          : [settings.light, "#65ffd2", "#c7efff"][l.col];
      const r = Math.max(0.64, height * 0.0048) * l.size;
      light(
        p.x,
        p.y,
        r * (highlight ? 1.75 : 1),
        color,
        (p.z < 0 && !highlight ? 0.28 : 0.94) *
          (dest < 0 || highlight || issue ? 1 : 0.34),
      );
    }
    for (const o of ornaments) {
      const p = point(o.p);
      if (p.z < 0) continue;
      const r = Math.max(1.8, height * 0.012);
      const g = ctx.createRadialGradient(
        p.x - r * 0.36,
        p.y - r * 0.5,
        0,
        p.x,
        p.y,
        r,
      );
      g.addColorStop(0, "#fff8cb");
      g.addColorStop(0.34, o.red ? "#fb7357" : "#ffd05d");
      g.addColorStop(1, o.red ? "#96152a" : "#ae6914");
      disc(ctx, p.x, p.y, r, g);
    }
    star(tx, base - height * 1.03, Math.max(10, height * 0.057));
    for (const i of danger) {
      const p = lampScreen[i],
        r = clamp(height * 0.028, 5, 9);
      glow(ctx, p.x, p.y, r * 2.8, "#ff5027", 1);
      disc(ctx, p.x, p.y, r, "#9e2715");
      ellipse(ctx, p.x, p.y, r, r, "#ffe8b8", 1.2);
      line(ctx, p.x - r * 0.45, p.y, p.x + r * 0.45, p.y, "#fff4e1", 1.6);
      if (i === codes[0])
        line(ctx, p.x, p.y - r * 0.45, p.x, p.y + r * 0.45, "#fff4e1", 1.6);
    }
  }
  function connector(id) {
    const k = focusIds.indexOf(id),
      pos = citiesXY[id],
      issue = flightIndex < 0 && affected.has(id);
    if (!pos || !settings.showRoute) return;
    const s =
      lampScreen[
        flightIndex >= 0
          ? flightIndex
          : k >= 0
            ? codes[k]
            : lamps.findIndex((l) => l.city === id)
      ];
    if (!s) return;
    const col = issue
      ? "#ff9270"
      : flightIndex >= 0 || step === 5 || (k === 2 && step >= 3)
        ? "#8effc5"
        : "#ffdc8e";
    const [x, y] = pos;
    const ay = Math.max(
      compact ? 12 : small ? 72 : 61,
      Math.min(s.y, y) - height * 0.35,
    );
    routePath.v0.set(s.x, s.y, 0);
    routePath.v1.set(s.x + (x - s.x) * 0.37, ay, 0);
    routePath.v2.set(x - 0.17 * (x - s.x), ay - height * 0.08, 0);
    routePath.v3.set(x, y, 0);
    routePath.needsUpdate = true;
    const verts = routePath.getPoints(75);
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
    ctx.strokeStyle = col + "46";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.setLineDash(issue ? [4, 5] : [2, 3]);
    ctx.lineWidth = 1.55;
    ctx.strokeStyle = col;
    ctx.stroke();
    ctx.restore();
    routeVisible = true;
    if (compact) return;
    for (const [xx, yy] of [
      [s.x, s.y],
      [x, y],
    ]) {
      glow(ctx, xx, yy, 13, col, 0.72);
      disc(ctx, xx, yy, 4.2, "#061c28");
      disc(ctx, xx, yy, 2.7, col);
      ellipse(ctx, xx, yy, 7.3, 7.3, col, 1.1);
    }
    const name = cities[id][0],
      label = dest === -1 ? name : name + " · " + cities[id][2];
    ctx.font = "600 " + (small ? 11 : 13) + "px Segoe UI, sans-serif";
    const tw = ctx.measureText(label).width + 20,
      th = small ? 23 : 26;
    const left = clamp(x + 12, W * 0.47, W - tw - 7),
      top = clamp(y + 12, small ? 74 : 55, H - th - 39);
    line(ctx, x + 3, y + 3, left + tw * 0.25, top + th * 0.5, col, 1);
    ctx.beginPath();
    ctx.roundRect(left, top, tw, th, 6);
    ctx.fillStyle = "#082434f5";
    ctx.fill();
    ctx.strokeStyle = col + "ad";
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.textBaseline = "middle";
    ctx.fillStyle = col;
    ctx.fillText(label, left + 10, top + th / 2 + 0.5);
  }
  function redraw() {
    if (!sky) return;
    ctx.setTransform(pixel, 0, 0, pixel, 0, 0);
    ctx.clearRect(0, 0, W, H);
    routeVisible = false;
    drawEarth();
    drawTree();
    connector(dest >= 0 ? dest : focusIds[step === 3 ? 2 : 0]);
  }
  function resize() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    if (!W || !H) return;
    pixel = clamp(window.devicePixelRatio || 1, W > 1500 ? 1 : 1.5, 2.3);
    canvas.width = Math.ceil(W * pixel);
    canvas.height = Math.ceil(H * pixel);
    for (const l of [background, foreground]) {
      l.width = canvas.width;
      l.height = canvas.height;
    }
    small = W <= 550;
    tx = W * 0.234;
    cx = W * 0.731;
    R = Math.min(W * 0.212, H * (small ? 0.304 : 0.361));
    cy = small ? H * 0.56 : H * 0.537;
    base = H * (small ? 0.832 : 0.866);
    height = Math.min(W * 0.436, H * (small ? 0.565 : 0.672));
    if (small) base = cy + height * 0.51;
    compact = stage.closest("#desk").classList.contains("compact");
    if (compact) {
      tx = W * (small ? 0.57 : 0.53);
      cx = W * 0.885;
      cy = H * 0.5;
      R = Math.min(W * 0.105, H * 0.4);
      height = Math.min(W * 0.22, H * 0.69);
      base = H * 0.5 + height * 0.52;
    }
    sledX = W * (compact ? 0.706 : 0.462);
    sledY = H * (compact ? 0.45 : 0.52);
    sledSize = compact
      ? clamp(W * 0.11, 44, H * 0.6)
      : clamp(W * 0.146, 59, Math.min(245, H * 0.46));
    stage.style.setProperty("--sled-size", sledSize + "px");
    stage.style.setProperty("--sled-x", sledX + "px");
    stage.style.setProperty("--sled-y", sledY + "px");
    camera.left = 0;
    camera.right = W;
    camera.top = H;
    camera.bottom = 0;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    skyArt();
    redraw();
    paint(performance.now());
  }
  let tween;
  function center(fly = true) {
    cancelAnimationFrame(tween);
    const id = dest >= 0 ? dest : focusIds[step === 3 ? 2 : 0],
      c = cities[id];
    let nextLon = dest === -1 ? -56 : c[3] + 6,
      nextLat = dest === -1 ? 2 : c[4] * 0.63;
    let sa = spin,
      so = lon,
      sl = lat;
    const delta = (to, from, mod) =>
      ((((to - from) % mod) + 1.5 * mod) % mod) - 0.5 * mod;
    const turn =
      dest === -1
        ? 0
        : (() => {
            const index = focusIds.indexOf(id);
            const p =
              lamps[
                flightIndex >= 0
                  ? flightIndex
                  : index < 0
                    ? lamps.findIndex((l) => l.city === dest)
                    : codes[index]
              ].p;
            return -Math.atan2(p.x, p.z) + 0.33;
          })();
    const start = performance.now(),
      instant =
        !fly || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function frame(now) {
      const t = instant ? 1 : clamp((now - start) / 820, 0, 1),
        a = 1 - (1 - clamp(t * 1.4, 0, 1)) ** 3;
      lon = so + delta(nextLon, so, 360) * a;
      lat = sl + (nextLat - sl) * a;
      spin = sa + delta(turn, sa, pi * 2) * a;
      redraw();
      if (t < 1) tween = requestAnimationFrame(frame);
    }
    frame(start);
  }
  let drag;
  canvas.onpointerdown = (e) => {
    if (flightStart !== null) return;
    const r = canvas.getBoundingClientRect();
    cancelAnimationFrame(tween);
    canvas.setPointerCapture(e.pointerId);
    drag = {
      x: e.clientX,
      y: e.clientY,
      globe: e.clientX - r.left > W * 0.47,
      lon,
      lat,
      spin,
    };
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (drag.globe) {
      lon = drag.lon - (dx / R) * 55;
      lat = clamp(drag.lat + (dy / R) * 44, -76, 76);
    } else spin = drag.spin + (dx / height) * 3.6;
    redraw();
  };
  canvas.onpointerup = (e) => {
    if (!drag) return;
    const r = canvas.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) {
      let best = drag.globe ? 17 : 11,
        id = -1;
      if (drag.globe)
        citiesXY.forEach((p, i) => {
          if (!p) return;
          const d = Math.hypot(x - p[0], y - p[1]);
          if (d < best) {
            best = d;
            id = i;
          }
        });
      else
        lampScreen.forEach((p, i) => {
          const d = Math.hypot(x - p.x, y - p.y);
          if (d < best) {
            best = d;
            id = lamps[i].city;
          }
        });
      if (id >= 0) visit(id);
    }
    drag = null;
  };
  canvas.onpointercancel = canvas.onlostpointercapture = () => {
    drag = null;
  };

  // La aurora, el mapa y el vehículo tienen distintas frecuencias de actualización.
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const sleigh = createSleigh(readyGL ? renderer : null);
  const curtain = newCanvas(510, 172),
    bands = curtain.getContext("2d");
  let routeVisible = false,
    alarm = 0,
    last = 0,
    flightStart = null,
    animated = false;
  const status = stage.querySelector(".flight");
  function aurora(seconds) {
    const target = Number(danger.size > 0);
    alarm = reduced.matches ? target : alarm + (target - alarm) * 0.15;
    bands.clearRect(0, 0, 510, 172);
    bands.globalCompositeOperation = "lighter";
    const mix = (a, b) => Math.round(a + (b - a) * alarm);
    const green = mix(251, 42),
      blue = mix(156, 46);
    for (let j = 0; j < 2; j++) {
      const rgb = j
        ? [mix(61, 251), mix(163, 46), mix(255, 130)]
        : [mix(28, 255), green, blue];
      const fade = bands.createLinearGradient(0, -105, 0, 8);
      for (const [offset, a] of [
        [0, 0],
        [0.65, 0.18],
        [0.9, 0.66],
        [0.94, 0.85],
        [1, 0],
      ])
        fade.addColorStop(offset, "rgba(" + rgb.join(",") + "," + a + ")");
      for (let i = 0; i < 510; i++) {
        const u = i / 510,
          wind = seconds * 0.45 + j * 0.69;
        const wave =
          Math.sin(10 * u + wind) +
          0.6 * Math.sin(16 * u - wind * 0.68) +
          0.19 * Math.sin(32 * u + wind * 1.5);
        const y = 85 + j * 24 + wave * 18;
        bands.setTransform(
          1,
          0,
          -0.16 + 0.14 * Math.cos(13 * u + wind),
          1,
          i,
          y,
        );
        bands.globalAlpha =
          (0.43 +
            0.16 * Math.sin(17 * u + wind) +
            0.13 * Math.sin(i * 1.8) +
            0.085 * Math.sin(i * 0.53)) *
          (j ? 0.75 : 1);
        bands.fillStyle = fade;
        bands.fillRect(0, -105, 1.6, 113);
      }
    }
    bands.resetTransform();
    bg.setTransform(pixel, 0, 0, pixel, 0, 0);
    bg.drawImage(sky, 0, 0, W, H);
    bg.save();
    bg.globalCompositeOperation = "screen";
    bg.drawImage(curtain, 0, 0, W, H * 0.74);
    bg.restore();
  }
  function paint(now) {
    if (!sky) return;
    const clock = reduced.matches ? 0 : now * 0.001;
    aurora(clock);
    fg.setTransform(pixel, 0, 0, pixel, 0, 0);
    fg.clearRect(0, 0, W, H);
    const progress =
      flightStart === null ? -1 : clamp((now - flightStart) / 2900, 0, 1);
    const flying = progress >= 0 && routeVisible && !reduced.matches;
    const t = flying ? progress * progress * (3 - 2 * progress) : 0;
    const size = sledSize * (1 - 0.45 * t);
    const p = flying
      ? routePath.getPointAt(t)
      : { x: sledX, y: sledY + Math.sin(clock * 1.6) * 4 };
    const angle = flying
      ? routePath.getTangentAt(t).angleTo(new T.Vector3(1, 0, 0)) *
        Math.sign(routePath.getTangentAt(t).y)
      : 0;
    if (flying) {
      for (let i = 1; i <= 29; i++) {
        const u = t - i * 0.004;
        if (u <= 0) break;
        const spark = routePath.getPointAt(u);
        disc(
          fg,
          spark.x,
          spark.y + Math.sin(i * 3 + clock * 5) * i * 0.34,
          1.7 - i * 0.045,
          "#ffe290",
          1 - i / 30,
        );
      }
    }
    const sprite = sleigh(0.49 + 0.23 * Math.sin(clock * 1.05) + t * 0.26);
    fg.save();
    fg.translate(p.x, p.y);
    fg.rotate(0.47 * angle - 0.07);
    glow(fg, 0, 0, size * 0.77, "#ffdb89", 0.16);
    fg.drawImage(sprite, -size / 2, -size * 0.39, size, (size * 210) / 282);
    fg.restore();
  }
  function tick(now) {
    if (now - last >= 1000 / 30) {
      paint(now);
      last = now;
    }
    if (!reduced.matches) requestAnimationFrame(tick);
    else animated = false;
  }
  function refreshMotion() {
    paint(performance.now());
    if (!animated && !reduced.matches) {
      animated = true;
      requestAnimationFrame(tick);
    }
  }
  reduced.addEventListener("change", refreshMotion);
  const observer = new ResizeObserver(resize);
  let mounted = false;
  return {
    sync(rows, trial, phase, tree) {
      step = phase;
      starState = !tree ? "pending" : tree.match ? "ok" : "alert";
      lampById = new Map(rows.map(({ id }, index) => [id, index]));
      danger = new Set(rows.flatMap((r, i) => (r.alert ? [i] : [])));
      affected = new Set(rows.filter((r) => r.alert).map((r) => r.city));
      focusIds = trial.map((id) => rows.find((r) => r.id === id)?.city ?? -1);
      setLights(rows, trial);
      lampScreen.length = rows.length;
      if (!mounted) {
        mounted = true;
        observer.observe(stage);
        resize();
      }
      stage.classList.toggle("incident", danger.size > 0);
      refreshMotion();
    },
    select(id) {
      dest = id;
      flightIndex = -1;
      flightStart = null;
      stage.classList.remove("flying");
      status.textContent = danger.size ? "Incidente detectado" : "";
      center();
    },
    async fly(id, orderId) {
      const index = lampById.get(orderId);
      if (id < 0 || index == null || danger.has(index)) return;
      flightIndex = index;
      dest = id;
      center(false);
      stage.classList.add("flying");
      status.textContent = "En ruta a " + cities[id][0];
      const started = performance.now();
      flightStart = started;
      await new Promise((resolve) =>
        setTimeout(resolve, reduced.matches ? 150 : 3000),
      );
      if (flightStart !== started) return false;
      flightStart = null;
      stage.classList.remove("flying");
      status.textContent = "Despachado a " + cities[id][0];
      refreshMotion();
      return true;
    },
  };
}
