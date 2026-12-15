// Modelo 3D holográfico en wireframe dorado/neón del trineo de SantaShield.
// Unifica la estética del trineo con el globo de puntos y el árbol de Merkle.
export function createSleigh(sharedRenderer) {
  const T = window.THREE,
    model = new T.Group(),
    scene = new T.Scene();
  const camera = new T.OrthographicCamera(-2.35, 2.35, 1.76, -1.76, 0.1, 40);
  camera.position.set(0, 0.22, 9.5);

  const goldBright = 0xffe49e,
    goldCore = 0xffca5c,
    goldSoft = 0xc99642,
    cyanNeon = 0x67f2dc,
    glassHull = 0x072030;

  const materials = new Map();
  function mat(color, opts = {}) {
    const key = [
      color,
      opts.emissive ?? 0,
      opts.emissiveIntensity ?? 1,
      opts.opacity ?? 1,
      opts.transparent ? 1 : 0,
    ].join(":");
    if (!materials.has(key)) {
      materials.set(
        key,
        new T.MeshPhongMaterial({
          color,
          shininess: opts.shininess ?? 95,
          specular: opts.specular ?? 0xfff3cf,
          emissive: opts.emissive ?? 0x000000,
          emissiveIntensity: opts.emissiveIntensity ?? 1,
          transparent: Boolean(opts.transparent),
          opacity: opts.opacity ?? 1,
          depthWrite: opts.depthWrite ?? !opts.transparent,
          side: opts.transparent ? T.DoubleSide : T.FrontSide,
        }),
      );
    }
    return materials.get(key);
  }

  function part(geometry, color, x, y, z, parent = model, opts = {}) {
    const mesh = new T.Mesh(geometry, mat(color, opts));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function wireEdges(geometry, color, opacity = 0.85, parent = model, x = 0, y = 0, z = 0) {
    const edges = new T.EdgesGeometry(geometry, 24);
    const lineMat = new T.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
    });
    const segs = new T.LineSegments(edges, lineMat);
    segs.position.set(x, y, z);
    parent.add(segs);
    return segs;
  }

  function rod(points, r, c, opts = {}) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => new T.Vector3(...p)),
    );
    const tube = new T.TubeGeometry(curve, points.length * 5, r, 7, false);
    const mesh = part(tube, c, 0, 0, 0, model, opts);
    mesh.userData.wirePoints = points;
    mesh.userData.wireColor = opts.fallbackColor || "#ffe08e";
    mesh.userData.wireWidth = Math.max(1.1, r * 36);
    return mesh;
  }

  const neonGold = {
    emissive: 0xffc24d,
    emissiveIntensity: 0.72,
    shininess: 120,
    fallbackColor: "#ffe08e",
  };
  const neonHot = {
    emissive: 0xffe4a0,
    emissiveIntensity: 0.9,
    shininess: 130,
    fallbackColor: "#fff1c2",
  };
  const neonCyan = {
    emissive: 0x3edec5,
    emissiveIntensity: 0.85,
    shininess: 110,
    fallbackColor: "#70f5df",
  };
  const glassOpts = {
    transparent: true,
    opacity: 0.24,
    emissive: 0x0d3d52,
    emissiveIntensity: 0.45,
    shininess: 80,
    depthWrite: false,
  };

  // Silueta aerodinámica del trineo en vidrio oscuro translúcido + contorno neón dorado.
  const side = new T.Shape();
  side.moveTo(-1.52, 0.96);
  side.bezierCurveTo(-0.56, 0.98, -0.74, -0.28, 0.68, 0.14);
  side.quadraticCurveTo(1.24, 0.54, 1.48, 0.24);
  side.quadraticCurveTo(1.5, -0.56, 0.92, -0.6);
  side.lineTo(-0.96, -0.6);
  side.quadraticCurveTo(-1.04, 0.48, -1.52, 0.96);

  const panelGeo = new T.ExtrudeGeometry(side, {
    depth: 0.04,
    bevelEnabled: false,
    curveSegments: 16,
  });

  const rimPoints = side.getPoints(18);
  for (const f of [-1, 1]) {
    const z = 0.6 * f;
    // Panel lateral holográfico muy sutil (da volumen sin verse plano/clipart).
    part(panelGeo, glassHull, 0, 0, z - 0.02, model, glassOpts);

    // Contorno principal en tubo neón dorado.
    rod(
      rimPoints.map((p) => [p.x, p.y, z]),
      0.036,
      goldBright,
      neonGold,
    );

    // Patín dorado luminoso con punta curvada hacia arriba.
    rod(
      [
        [-1.52, -0.84, z],
        [-1.32, -0.98, z],
        [-0.96, -0.99, z],
        [1.14, -0.99, z],
        [1.64, -0.88, z],
        [1.88, -0.56, z],
        [1.76, -0.35, z],
        [1.56, -0.46, z],
      ],
      0.04,
      goldBright,
      neonHot,
    );

    // Haz cian holográfico bajo el patín (estela criptográfica).
    rod(
      [
        [-1.18, -1.04, z],
        [0.08, -1.04, z],
        [1.26, -1.01, z],
      ],
      0.017,
      cyanNeon,
      neonCyan,
    );

    // Soportes curvos minimalistas entre el casco y el patín.
    for (const x of [-0.76, 0.06, 0.82]) {
      rod(
        [
          [x, -0.56, z],
          [x, -0.8, z],
          [x + 0.14, -0.99, z],
        ],
        0.026,
        goldCore,
        neonGold,
      );
    }

    // Línea de flujo interior dorada tenue.
    rod(
      [
        [-0.98, 0.24, z + f * 0.015],
        [-0.45, -0.26, z + f * 0.015],
        [0.52, -0.26, z + f * 0.015],
        [1.16, -0.08, z + f * 0.015],
      ],
      0.018,
      goldSoft,
      { ...neonGold, emissiveIntensity: 0.48 },
    );
  }

  // Travesaños wireframe que unen ambos costados del trineo.
  for (const [x, y] of [
    [-1.44, 0.88],
    [-0.92, -0.58],
    [0.06, -0.58],
    [0.92, -0.58],
    [1.38, 0.22],
    [-0.76, -0.98],
    [0.82, -0.98],
  ]) {
    rod(
      [
        [x, y, -0.6],
        [x, y, 0.6],
      ],
      0.022,
      goldCore,
      { ...neonGold, emissiveIntensity: 0.52 },
    );
  }

  // Plataforma base translúcida.
  const floorGeo = new T.BoxGeometry(1.94, 0.06, 1.18);
  part(floorGeo, glassHull, -0.02, -0.54, 0, model, glassOpts);
  wireEdges(floorGeo, goldCore, 0.55, model, -0.02, -0.54, 0);

  // Baliza luminosa frontal en la proa (faro dorado + anillo cian).
  const prow = new T.Group();
  prow.position.set(1.52, 0.24, 0);
  model.add(prow);
  part(new T.OctahedronGeometry(0.11, 0), 0xfff8dc, 0, 0, 0, prow, {
    emissive: 0xffd56e,
    emissiveIntensity: 1.15,
    shininess: 140,
  });
  const prowRing = part(
    new T.TorusGeometry(0.17, 0.016, 6, 20),
    cyanNeon,
    0,
    0,
    0,
    prow,
    neonCyan,
  );
  prowRing.rotation.y = Math.PI / 2;

  // 3 nodos de carga holográficos en wireframe (simbolizan los 3 envíos verificados).
  function holoParcel(x, y, z, w, h, edgeColor, angle) {
    const group = new T.Group();
    group.position.set(x, y, z);
    group.rotation.set(0, angle, angle * 0.35);
    model.add(group);
    const geo = new T.BoxGeometry(w, h, w);
    part(geo, glassHull, 0, 0, 0, group, {
      ...glassOpts,
      opacity: 0.32,
      emissive: edgeColor === cyanNeon ? 0x16686e : 0x5c4314,
      emissiveIntensity: 0.5,
    });
    wireEdges(geo, edgeColor, 0.92, group);
    // Núcleo luminoso interior sutil.
    part(new T.OctahedronGeometry(Math.min(w, h) * 0.16, 0), edgeColor, 0, 0, 0, group, {
      emissive: edgeColor,
      emissiveIntensity: 0.95,
    });
  }
  holoParcel(-0.56, 0.12, -0.1, 0.62, 0.78, goldBright, 0.18);
  holoParcel(0.14, -0.02, 0.16, 0.52, 0.58, cyanNeon, -0.2);
  holoParcel(0.62, -0.12, -0.16, 0.44, 0.46, goldCore, 0.14);

  // Iluminación limpia para resaltar bordes metálicos/neón sin saturar.
  const key = new T.DirectionalLight(0xfff4d6, 2.0);
  key.position.set(3.4, 5.8, 4.5);
  const rim = new T.DirectionalLight(0x78f0e0, 1.45);
  rim.position.set(-4.2, 3.0, -3.6);
  scene.add(
    model,
    key,
    rim,
    new T.HemisphereLight(0xdaf6ff, 0x0c2738, 1.15),
  );

  const OUT_W = 320,
    OUT_H = 240;
  let ownRenderer = null;
  try {
    const c = document.createElement("canvas");
    c.width = OUT_W;
    c.height = OUT_H;
    const gl = c.getContext("webgl2", {
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    if (gl) {
      ownRenderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        canvas: c,
        context: gl,
      });
      ownRenderer.setSize(OUT_W, OUT_H, false);
    }
  } catch {
    ownRenderer = null;
  }

  const views = new Map();
  const MAX_CACHE = 96;

  return function view(yaw) {
    const frame = Math.round(yaw * 56);
    if (views.has(frame)) return views.get(frame);
    model.rotation.set(0.24, frame / 56, 0.035, "YXZ");
    const out = document.createElement("canvas");
    out.width = OUT_W;
    out.height = OUT_H;
    const ctx = out.getContext("2d");

    const activeRenderer =
      ownRenderer && !ownRenderer.getContext().isContextLost()
        ? ownRenderer
        : sharedRenderer && !sharedRenderer.getContext().isContextLost()
          ? sharedRenderer
          : null;

    if (activeRenderer) {
      if (activeRenderer !== ownRenderer) {
        activeRenderer.setSize(OUT_W, OUT_H, false);
      }
      activeRenderer.render(scene, camera);
      ctx.drawImage(activeRenderer.domElement, 0, 0, OUT_W, OUT_H);
    } else {
      // Fallback 2D coherente en estética wireframe dorada/cian.
      model.updateMatrixWorld(true);
      ctx.save();
      ctx.setTransform(68, 0, 0, -68, OUT_W / 2, OUT_H * 0.56);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      model.traverse((obj) => {
        if (obj.userData?.wirePoints) {
          const pts = obj.userData.wirePoints.map((p) =>
            new T.Vector3(...p).applyMatrix4(obj.matrixWorld),
          );
          ctx.beginPath();
          pts.forEach((p, idx) =>
            idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y),
          );
          ctx.strokeStyle = obj.userData.wireColor || "#ffe08e";
          ctx.lineWidth = 0.032;
          ctx.stroke();
        } else if (obj.isLineSegments) {
          const pos = obj.geometry.attributes.position;
          ctx.beginPath();
          for (let i = 0; i < pos.count; i += 2) {
            const a = new T.Vector3()
              .fromBufferAttribute(pos, i)
              .applyMatrix4(obj.matrixWorld);
            const b = new T.Vector3()
              .fromBufferAttribute(pos, i + 1)
              .applyMatrix4(obj.matrixWorld);
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
          }
          ctx.strokeStyle = "#" + obj.material.color.getHexString();
          ctx.lineWidth = 0.024;
          ctx.stroke();
        }
      });
      ctx.restore();
    }

    if (views.size >= MAX_CACHE) {
      views.delete(views.keys().next().value);
    }
    views.set(frame, out);
    return out;
  };
}
