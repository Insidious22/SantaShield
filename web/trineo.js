// Modelo propio. El eje X apunta hacia el destino, Y hacia arriba y Z al observador.
export function createSleigh(renderer) {
  const T = window.THREE,
    model = new T.Group(),
    scene = new T.Scene();
  const camera = new T.OrthographicCamera(-2.35, 2.35, 1.75, -1.75, 0.1, 40);
  camera.position.set(0, 0.2, 9);
  const gold = 0xffbe45,
    trim = 0xffe996,
    red = 0xd62136;
  const materials = new Map();
  function part(geometry, color, x, y, z, parent = model) {
    if (!materials.has(color))
      materials.set(
        color,
        new T.MeshPhongMaterial({ color, shininess: 50, specular: 0x564433 }),
      );
    const mesh = new T.Mesh(geometry, materials.get(color));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function box(x, y, z, w, h, d, c, parent) {
    return part(new T.BoxGeometry(w, h, d), c, x, y, z, parent);
  }
  function rod(points, r, c) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => new T.Vector3(...p)),
    );
    part(new T.TubeGeometry(curve, points.length * 3, r, 6, false), c, 0, 0, 0);
  }
  const side = new T.Shape();
  side.moveTo(-1.55, 1.03);
  side.bezierCurveTo(-0.55, 1.05, -0.77, -0.34, 0.71, 0.14);
  side.quadraticCurveTo(1.27, 0.58, 1.51, 0.28);
  side.quadraticCurveTo(1.54, -0.6, 0.94, -0.64);
  side.lineTo(-0.98, -0.64);
  side.quadraticCurveTo(-1.07, 0.51, -1.55, 1.03);
  const panel = new T.ExtrudeGeometry(side, {
    depth: 0.09,
    bevelThickness: 0.025,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 10,
  });
  for (const f of [-1, 1]) {
    const z = 0.67 * f;
    part(panel, red, 0, 0, z - 0.045);
    rod(
      side.getPoints(12).map((p) => [p.x, p.y, z]),
      0.052,
      gold,
    );
    rod(
      [
        [-1.54, -0.91, z],
        [-1.36, -1.03, z],
        [-1, -1.04, z],
        [1.18, -1.04, z],
        [1.66, -0.95, z],
        [1.9, -0.63, z],
        [1.77, -0.42, z],
        [1.57, -0.54, z],
      ],
      0.058,
      trim,
    );
    for (const x of [-0.8, 0.85])
      rod(
        [
          [x, -0.54, z],
          [x, -0.83, z],
          [x + 0.16, -1.04, z],
        ],
        0.052,
        gold,
      );
    rod(
      [
        [-1.08, 0.34, z],
        [-0.77, -0.09, z],
        [-0.27, -0.35, z],
        [0.66, -0.31, z],
        [1.23, -0.12, z],
      ],
      0.032,
      trim,
    );
    for (const x of [-0.7, -0.23, 0.23, 0.7])
      part(new T.OctahedronGeometry(0.067), trim, x, -0.46, z + f * 0.068);
  }
  box(0, -0.52, 0, 2.21, 0.2, 1.35, 0x8b1324);
  box(-1.02, 0.18, 0, 0.16, 1.44, 1.32, 0xa71329).rotation.z = 0.33;
  box(1.16, -0.19, 0, 0.24, 0.72, 1.3, red).rotation.z = -0.35;
  box(1.26, 0.15, 0, 0.29, 0.09, 1.38, gold);
  function parcel(x, y, z, w, h, color, ribbon, angle) {
    const group = new T.Group();
    model.add(group);
    group.position.set(x, y, z);
    group.rotation.set(0, angle, angle * 0.55);
    box(0, 0, 0, w, h, w, color, group);
    box(0, h * 0.43, 0, w + 0.05, h * 0.17, w + 0.05, color, group);
    box(0, 0.008, 0, w * 0.16, h + 0.05, w + 0.065, ribbon, group);
    box(0, 0.008, 0, w + 0.064, h + 0.05, w * 0.16, ribbon, group);
    for (const k of [-1, 1]) {
      const loop = part(
        new T.TorusGeometry(w * 0.16, 0.028, 5, 12),
        ribbon,
        k * w * 0.13,
        h * 0.5 + w * 0.1,
        0,
        group,
      );
      loop.scale.y = 0.58;
      loop.rotation.z = k * 0.5;
    }
  }
  parcel(-0.58, 0.63, -0.1, 0.93, 1.32, 0x13977d, gold, 0.19);
  parcel(0.19, 0.36, 0.14, 0.77, 0.96, 0xeb3948, trim, -0.24);
  parcel(0.73, 0.22, -0.23, 0.65, 0.74, 0xf89525, 0xfff3bf, 0.15);
  const key = new T.DirectionalLight(0xfff3d6, 2.25);
  key.position.set(3, 6, 4);
  const rim = new T.DirectionalLight(0xffcc83, 1.8);
  rim.position.set(-4, 3, -4);
  scene.add(model, key, rim, new T.HemisphereLight(0xfff7ef, 0xf8afac, 1.65));
  // Se reutiliza el contexto del globo. Las poses en caché evitan renderizar WebGL en cada fotograma.
  const views = new Map();
  return function view(yaw) {
    const frame = Math.round(yaw * 22);
    if (views.has(frame)) return views.get(frame);
    model.rotation.set(0.28, frame / 22, 0.045, "YXZ");
    const out = document.createElement("canvas");
    out.width = 282;
    out.height = 210;
    const ctx = out.getContext("2d");
    if (renderer && !renderer.getContext().isContextLost()) {
      renderer.setSize(out.width, out.height, false);
      renderer.render(scene, camera);
      ctx.drawImage(renderer.domElement, 0, 0);
    } else {
      // Proyección del mismo modelo para equipos sin aceleración WebGL.
      model.updateMatrixWorld(true);
      const faces = [];
      model.traverse((m) => {
        if (!m.isMesh) return;
        const {
          index,
          attributes: { position },
        } = m.geometry;
        const v = Array.from({ length: position.count }, (_, i) =>
          new T.Vector3()
            .fromBufferAttribute(position, i)
            .applyMatrix4(m.matrixWorld),
        );
        const at = (i) => v[index ? index.getX(i) : i];
        for (let i = 0; i < (index?.count ?? v.length); i += 3) {
          const a = at(i),
            b = at(i + 1),
            c = at(i + 2);
          const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
          if (normal.z <= 0) continue;
          faces.push({
            a,
            b,
            c,
            depth: a.z + b.z + c.z,
            color: m.material.color
              .clone()
              .multiplyScalar(0.63 + 0.55 * normal.y + 0.3 * normal.z)
              .getStyle(),
          });
        }
      });
      ctx.setTransform(60, 0, 0, -60, 141, 117);
      ctx.lineWidth = 0.01;
      for (const f of faces.sort((a, b) => a.depth - b.depth)) {
        ctx.fillStyle = ctx.strokeStyle = f.color;
        ctx.beginPath();
        ctx.moveTo(f.a.x, f.a.y);
        ctx.lineTo(f.b.x, f.b.y);
        ctx.lineTo(f.c.x, f.c.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
    views.set(frame, out);
    return out;
  };
}
