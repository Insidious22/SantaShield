// Tres niveles superiores del árbol binario. Cada estrella agrupa un octavo de las hojas.
function point(level, i) {
  const n = 2 ** level;
  return [400 + ((i + .5) / n - .5) * [0, 448, 632, 784][level], [51, 119, 193, 286][level]];
}

function groups(branches, level, i) {
  return branches.filter(b => Math.floor(b / 2 ** (3 - level)) === i);
}

export function treeView(tree, matching, total) {
  const damaged = tree.branches;
  let edges = "", nodes = "";
  for (let level = 1; level <= 3; level++) {
    for (let i = 0; i < 2 ** level; i++) {
      const [x, y] = point(level, i);
      const [px, py] = point(level - 1, Math.floor(i / 2));
      const branches = groups([0,1,2,3,4,5,6,7], level, i);
      const bad = groups(damaged, level, i).length;
      const attrs = `class="limb ${bad ? "broken" : ""}" data-branches="${branches.join(" ")}" style="--depth:${level}"`;
      const d = `M${x} ${y} C${x} ${y-54} ${px} ${py+54} ${px} ${py}`;
      edges += `<g ${attrs}><path class="wire" d="${d}"/><path class="pulse" pathLength="1" d="${d}"/></g>`;
      const routes = tree.routes.filter(r => r.branch === i && r.leaf !== r.expectedLeaf);
      const missing = routes.filter(r => r.missing).length;
      nodes += `<g ${attrs} transform="translate(${x} ${y})">
        <circle class="halo" r="${level === 3 ? 32 : 17}"/>
        ${level < 3 ? '<circle class="knot" r="7"/><circle fill="#fff" r="3"/>' :
          `<g><title>Rama ${i+1} · hojas ${i*tree.leaves/8+1} a ${(i+1)*tree.leaves/8}</title>
          ${bad && missing === routes.length ? '<circle r="17" stroke="currentColor" fill="none" stroke-dasharray="4 3" stroke-width="2"/>' :
          '<path class="knot" d="M0-25 5-5 25 0 5 5 0 25-5 5-25 0-5-5Z"/><circle r="4" fill="white"/>'}</g>
          <text y="55" text-anchor="middle">${bad ? "× " + routes.length : "R" + (i + 1)}</text>`}
        </g>`;
    }
  }
  const snow = Array.from({length:100},(_,i)=>`<circle cx="${i*157%800}" cy="${i*i*73%347}" r="${i%4===0?1.3:.7}" opacity="${.16+(i%7)*.08}"/>`).join("");
  return `<div class="canopy ${tree.match ? "" : "breach"}">
    <div class="canopy-label">Árbol de Merkle <span>${tree.match ? "Raíces iguales" : "Raíces distintas"}</span></div>
    <svg viewBox="0 0 800 358" role="img" aria-label="Árbol de Merkle. ${damaged.length} de ocho ramas con diferencias.">
      <g fill="#a4fff0">${snow}</g>${edges}${nodes}
      <g transform="translate(400 51)" class="root-star">
        <circle r="39" class="halo"/><path fill="currentColor" d="M0-31 8-10 31-9 13 5 19 28 0 15-19 28-13 5-31-9-8-10Z"/>
        <path fill="#fff7" d="M0-31 0 0-31-9-8-10Z M0 0 19 28 0 15Z"/>
      </g>
    </svg>
    <div class="tree-caption"><b>${matching.toLocaleString("es-EC")} de ${total.toLocaleString("es-EC")} coinciden</b><span>8 ramas · ${tree.leaves/8} hojas por rama</span></div>
  </div>`;
}
