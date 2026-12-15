import { createMission } from "./mision.js";
import { init, login, logout, api } from "./client.js";

const $ = (id) => document.getElementById(id);
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );
const number = (n) => n.toLocaleString("es-EC");
const countLabel = (n, singular, plural = singular + "s") =>
  number(n) + " " + (n === 1 ? singular : plural);
const normalize = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const message = (err) =>
  err instanceof TypeError
    ? "No se pudo conectar con el taller. Revisa tu conexión."
    : err.message;
const icons = {
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>',
  collapse: '<path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8C10 1 4 1 5 5q0 3 7 3C14 1 20 1 19 5q0 3-7 3Z"/>',
  shield: '<path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5Zm-4 10 3 3 5-6"/>',
  truck:
    '<path d="M3 17V5h11v12H9m5-9h4l4 5v4h-1m-5 0h-2m2-4h5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18.5" cy="18" r="2.5"/>',
  exit: '<path d="M10 3H4v18h6M10 12h11m-5-5 5 5-5 5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  box: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm9 5-9 5-9-5m9 5v10M7.5 4.5l9 5"/>',
  star: '<path d="M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1-1-4M18 19l-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  list: '<path d="M5 5h14v16H5zM9 3h6v4H9zm0 9h6m-6 4h4"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  right: '<path d="M3 12h18m-7-7 7 7-7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  close: '<path d="M5 5l14 14M5 19 19 5"/>',
  refresh:
    '<path d="M20 10a8.5 8.5 0 0 0-15-4L3 9m0-5v5h5M4 14a8.5 8.5 0 0 0 15 4l2-3m0 5v-5h-5"/>',
  edit: '<path d="m4 16 13-13 4 4-13 13-5 1zm10-10 4 4"/>',
  eye: '<path d="M2 12q10-15 20 0-10 15-20 0Z"/><circle cx="12" cy="12" r="3"/>',
  hidden: '<path d="m3 3 18 18M9 5q7-2 13 7l-3 4M5 8l-3 4q6 9 13 7"/>',
  alarm: '<path d="m12 3 10 17H2ZM12 9v4m0 3v.2"/>',
  demo: '<path d="M8 3h8m-6 0v6L4 19q-1 2 1 2h14q2 0 1-2L14 9V3M7 14h10"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  play: '<path d="M7 5.5v13l11-6.5Z"/>',
  center: '<circle cx="12" cy="12" r="5.5"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/>',
};
const icon = (name) =>
  `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
document.querySelectorAll("[data-icon]").forEach((node) => {
  node.innerHTML = icon(node.dataset.icon);
});

const statuses = [
  ["", "Todas", "all", "list"],
  ["Pendiente", "Pendiente", "pending", "clock"],
  ["En preparacion", "En preparación", "packing", "box"],
  ["Listo para envio", "Listo para envío", "ready", "gift"],
  ["Enviado", "Enviado", "shipped", "truck"],
  ["Entregado", "Entregado", "delivered", "check"],
];
const labels = {
  id_solicitud: "Código",
  nombre: "Nombre",
  apellido: "Apellido",
  edad: "Edad",
  pais: "País",
  ciudad: "Ciudad",
  regalo: "Regalo",
  cantidad: "Cantidad",
  fecha_solicitud: "Fecha de solicitud",
  estado_entrega: "Estado",
  revision: "Revisión",
};
const incident = {
  modified: "Modificado",
  missing: "Eliminado",
  unexpected: "Sin referencia",
};
const titles = {
  mision: "Misión 3D",
  solicitudes: "Solicitudes",
  despacho: "Despacho de regalos",
  integridad: "Control de integridad",
};
const trial = ["NAV-0001", "NAV-0013", "NAV-0014"];
const pageSize = 10;
const batchLimit = 20;
const typeOrder = { modified: 0, missing: 1, unexpected: 2 };
const groupTitles = {
  modified: "Modificados",
  missing: "Eliminados",
  unexpected: "Sin referencia",
};
let mission,
  session,
  section,
  audit,
  byId,
  issues,
  data,
  stamp,
  toastTimer,
  checkedIn;
let locked = false;
const chosen = new Set();
const filter = { page: 1, state: "", country: "", search: "", check: "" };
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ease = "cubic-bezier(0.23, 1, 0.32, 1)";

// El historial vive en este navegador: sirve como evidencia de la demostración,
// no como registro de auditoría del servidor.
const store = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* Navegación privada o almacenamiento lleno: se omite el historial. */
    }
  },
};
const historyKey = "santashield.historial";
const signatureKey = "santashield.firma";
const kindLabels = {
  detected: "Incidente detectado",
  simulated: "Sabotaje simulado",
  recovered: "Registros recuperados",
  reset: "Lote de ensayo reiniciado",
  dispatched: "Lote despachado",
};
function remember(kind, text) {
  const list = store.get(historyKey, []);
  list.unshift({ at: new Date().toISOString(), kind, text });
  store.set(historyKey, list.slice(0, 30));
}
function breakdown(list) {
  const count = (type) => list.filter((issue) => issue.type === type).length;
  return [
    [count("modified"), "modificado"],
    [count("missing"), "eliminado"],
    [count("unexpected"), "sin referencia", "sin referencia"],
  ]
    .filter(([n]) => n)
    .map(([n, one, many]) => countLabel(n, one, many))
    .join(" · ");
}

// Las cifras cuentan desde su valor anterior solo cuando cambian.
const shownValues = new Map();
function countUp(root) {
  root.querySelectorAll("[data-count]").forEach((node) => {
    const to = Number(node.dataset.count);
    const from = shownValues.get(node.dataset.key) ?? 0;
    shownValues.set(node.dataset.key, to);
    if (from === to || calm.matches) {
      node.textContent = number(to);
      return;
    }
    const begin = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - begin) / 700);
      node.textContent = number(
        Math.round(from + (to - from) * (1 - (1 - t) ** 3)),
      );
      if (t < 1) requestAnimationFrame(tick);
    };
    node.textContent = number(from);
    requestAnimationFrame(tick);
  });
}
const counter = (key, value) =>
  `<span data-count="${value}" data-key="${key}">${number(value)}</span>`;

function notify(text, tone = "ok") {
  clearTimeout(toastTimer);
  const toast = $("toast");
  toast.className = "toast " + tone;
  toast.innerHTML = icon(tone === "ok" ? "check" : "alarm") + escape(text);
  toast.hidden = false;
  toastTimer = setTimeout(() => {
    toast.classList.add("leaving");
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 200);
  }, 4500);
}
function setProgress(text, fraction) {
  $("progress").textContent = text;
  const bar = $("busy-bar");
  bar.hidden = fraction === undefined;
  if (fraction !== undefined)
    bar.firstElementChild.style.width = Math.round(fraction * 100) + "%";
}

// Tras cualquier escritura se consultan ambas tablas de nuevo. Si falla la
// consulta, no se ofrece el conjunto anterior como si se hubiera verificado.
async function run(text, operation) {
  if (locked) return;
  locked = true;
  setProgress(text);
  $("busy").hidden = false;
  $("warning").hidden = true;
  $("app").inert = true;
  const dlg = $("dialog");
  dlg.querySelectorAll("button").forEach((btn) => {
    btn.disabled = true;
  });
  try {
    await operation();
  } catch (err) {
    if (dlg.open) {
      $("form-error").textContent = message(err);
      $("form-error").hidden = false;
      $("form-error").scrollIntoView({ block: "nearest" });
    } else {
      $("warning").innerHTML =
        escape(message(err)) +
        ' <button data-action="refresh">Volver a verificar</button>';
      $("warning").hidden = false;
      $("warning").scrollIntoView({ block: "center" });
    }
  } finally {
    dlg.querySelectorAll("button").forEach((btn) => {
      btn.disabled = false;
    });
    $("app").inert = false;
    $("busy").hidden = true;
    locked = false;
  }
}

const clock = (date) =>
  date.toLocaleTimeString("es-EC", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

async function load() {
  const began = performance.now();
  const [rows, review] = await Promise.all([
    api("/orders"),
    api("/audit"),
  ]).catch((error) => {
    $("work").hidden = true;
    $("health").textContent = "Verificación pendiente";
    $("status-pill").className = "status-pill";
    $("status-text").textContent = "Sin verificar";
    audit = null;
    $("ss-atlas").hidden = true;
    $("issue-count").hidden = true;
    $("nav-ready").textContent = $("nav-orders").textContent = "";
    chosen.clear();
    renderBatchBar();
    throw error;
  });
  checkedIn = Math.round(performance.now() - began);
  audit = review;
  data = rows.orders;
  byId = new Map(data.map((row) => [row.id_solicitud, row]));
  issues = new Map(audit.issues.map((issue) => [issue.id, issue]));
  stamp = clock(new Date());
  const count = issues.size;
  $("issue-count").hidden = !count;
  $("issue-count").textContent = number(count);
  $("status-pill").className = "status-pill " + (count ? "alert" : "ok");
  $("status-text").textContent = count
    ? countLabel(count, "diferencia")
    : `${number(audit.matching)} / ${number(audit.expected)} íntegras`;
  $("status-pill").title = count
    ? breakdown(audit.issues) + " · Ver integridad"
    : "Integridad verificada a las " + stamp;
  $("health").classList.toggle("alert", !!count);
  $("health").innerHTML = icon("clock") + "Verificado a las " + stamp;
  trackIncidents();
  trackChanges();
  $("nav-ready").textContent = number(audit.ready.length);
  $("nav-orders").textContent = number(data.length);
  $("ss-atlas").hidden = false;
  mission.sync(byId, issues, audit);
  $("work").hidden = section === "mision";
  chosen.clear();
  render();
}

// Registra en el historial las diferencias que no estaban en la verificación anterior.
function trackIncidents() {
  const keys = audit.issues.map((issue) => issue.type + ":" + issue.id);
  const before = new Set(store.get(signatureKey, []));
  const fresh = audit.issues.filter(
    (issue) => !before.has(issue.type + ":" + issue.id),
  );
  if (fresh.length)
    remember(
      "detected",
      breakdown(fresh) +
        " · " +
        fresh
          .slice(0, 6)
          .map((issue) => issue.id)
          .join(", ") +
        (fresh.length > 6 ? "…" : ""),
    );
  store.set(signatureKey, keys);
}

function setupSection() {
  section = Object.hasOwn(titles, location.hash.slice(1))
    ? location.hash.slice(1)
    : "mision";
  document.querySelectorAll("nav a").forEach((link) => {
    if (link.hash === "#" + section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  $("heading").textContent = titles[section];
  $("desk").classList.toggle("compact", section !== "mision");
  $("work").hidden = section === "mision" || !audit;
  document.title = titles[section] + " · SantaShield";
  $("report").hidden = true;
  Object.assign(filter, {
    page: 1,
    state: "",
    country: "",
    search: "",
    check: "",
  });
  chosen.clear();
  renderBatchBar();
}

function sectionRows() {
  if (section === "integridad")
    return [...audit.issues].sort(
      (a, b) =>
        typeOrder[a.type] - typeOrder[b.type] || a.id.localeCompare(b.id),
    );
  if (section === "despacho") {
    // Un registro borrado debe seguir en la lista de despacho.
    return audit.ready.map(
      (id) => issues.get(id)?.expected || byId.get(id) || { id_solicitud: id },
    );
  }
  return data;
}

function options(list, current) {
  return list
    .map(
      ([id, label]) =>
        `<option value="${escape(id)}" ${id === current ? "selected" : ""}>${escape(label)}</option>`,
    )
    .join("");
}
function action(key, text, ico = "", cls = "") {
  return `<button type="button" data-action="${key}" class="${cls}">${ico ? icon(ico) : ""}${text}</button>`;
}
function iconAction(key, name, ico, id = "") {
  return `<button type="button" class="icon" data-action="${key}" data-id="${escape(id)}" title="${escape(name)}" aria-label="${escape(name)}">${icon(ico)}</button>`;
}
function selectable(row) {
  return (
    section === "despacho" ||
    (section === "integridad" && session.admin && row.type !== "unexpected")
  );
}
// Motivo por el que un pedido listo quedaría retenido.
function heldReason(issue) {
  if (issue.type === "missing") return "Eliminado de la tabla operativa";
  if (issue.type === "unexpected") return "Sin versión autorizada";
  const names = issue.fields.map(fieldName);
  return names.length
    ? names.join(", ") + (names.length > 1 ? " alterados" : " alterado")
    : "Diferencia con la referencia";
}
function checkFilter(rows) {
  const bad = rows.filter((row) => issues.has(rowId(row))).length;
  const chip = (id, label, n) =>
    `<button type="button" data-action="check" data-id="${id}" aria-pressed="${filter.check === id}">${label}<span>${number(n)}</span></button>`;
  return `<div class="segmented" role="group" aria-label="Filtrar por integridad">${
    chip("", "Todos", rows.length) +
    chip("ok", "Coinciden", rows.length - bad) +
    chip("issue", "Se retendrán", bad)
  }</div>`;
}
function render() {
  if (!audit || section === "mision") return;
  const orders = section === "solicitudes",
    dispatch = section === "despacho";
  const rows = sectionRows();
  const countries = [
    ...new Set(rows.map((row) => row.pais).filter(Boolean)),
  ].sort();
  if (!countries.includes(filter.country)) filter.country = "";
  $("stats").hidden = !orders;
  if (orders) {
    $("stats").innerHTML = statuses
      .map(([id, label, kind, symbol]) => {
        const count = id
          ? data.filter((row) => row.estado_entrega === id).length
          : data.length;
        return `<button class="metric" data-action="filter" data-id="${id}" aria-pressed="${filter.state === id}">
        <span class="tile ${kind}">${icon(symbol)}</span>
        <span><small>${label}</small><strong>${counter("metric-" + kind, count)}</strong></span></button>`;
      })
      .join("");
    countUp($("stats"));
  }
  renderBoard();
  renderDetail();
  renderDispatchBoard();
  renderHistory();
  sceneNote();
  let heading, buttons;
  if (orders) {
    heading = `<div><h2>Cartas recibidas</h2>
      <p>Toca una fila para editarla. Cada cambio guardado se autoriza también en la referencia.</p></div>`;
    buttons = action("create", "Nueva solicitud", "plus", "primary");
  } else if (dispatch) {
    heading = `<div><h2>Pedidos listos para envío</h2>
      <p>Elige hasta ${batchLimit} pedidos. Cada uno se vuelve a comprobar contra la referencia al despachar.</p></div>`;
    buttons =
      action("trial", "Lote de ensayo", "star") +
      action("send", "Despachar", "truck", "primary");
  } else {
    heading = `<div><h2>Diferencias encontradas</h2>
      <p>Valor autorizado en la referencia protegida frente al valor actual de la tabla operativa.</p></div>`;
    buttons = action("refresh", "Verificar", "refresh");
    if (session.admin)
      buttons +=
        action("demo", "Simular incidente", "demo") +
        (rows.some(selectable)
          ? action("recover", "Recuperar", "shield", "primary")
          : "");
  }
  const filters = `<div class="filters">
    <label class="search">${icon("search")}<input type="search" id="search" aria-label="Buscar solicitudes" placeholder="${orders || dispatch ? "Buscar por código, nombre o regalo" : "Buscar por código o tipo de incidente"}" value="${escape(filter.search)}"></label>
    ${dispatch ? checkFilter(rows) : ""}
    ${orders || dispatch ? `<select id="country" aria-label="Filtrar por país">${options([["", "Todos los países"], ...countries.map((c) => [c, c])], filter.country)}</select>` : ""}
    ${rows.some(selectable) ? '<span class="group push" id="selection"></span>' : '<span class="subtle push" id="results"></span>'}
    </div>`;
  $("toolbar").innerHTML =
    `<div class="tools">${heading}<div class="group">${buttons}</div></div>${orders || rows.length ? filters : ""}${section === "integridad" && session.admin ? '<div class="group subtle">Lote de ensayo · ' + trial.join(" / ") + " " + action("reset", "Reiniciar lote de ensayo", "", "link") + "</div>" : ""}`;
  renderRows();
}

// Tablero de Integridad: estado del incidente, cifras de verificación y respaldo.
function renderBoard() {
  const board = $("integrity-board");
  board.hidden = section !== "integridad";
  if (board.hidden) return;
  const list = audit.issues;
  const count = (type) => list.filter((issue) => issue.type === type).length;
  const recoverable = list.length - count("unexpected");
  const ratio = audit.expected ? audit.matching / audit.expected : 1;
  const state = list.length
    ? `<div class="state alert">
        <span class="state-icon">${icon("alarm")}</span>
        <div class="state-copy"><small>Incidente detectado</small>
          <h2>${countLabel(list.length, "registro afectado", "registros afectados")}</h2>
          <p>${escape(breakdown(list))}. La referencia protegida conserva la última versión autorizada de cada pedido.</p>
          <div class="meter alert" role="img" aria-label="${Math.floor(ratio * 1000) / 10} % coincide"><span style="width:${ratio * 100}%"></span></div>
          <p class="state-meta">${number(audit.matching)} de ${number(audit.expected)} cartas coinciden con la referencia</p></div>
        ${
          session.admin && recoverable
            ? action(
                "restore-all",
                "Restaurar " + number(recoverable),
                "shield",
                "primary",
              )
            : ""
        }
      </div>`
    : `<div class="state ok">
        <span class="state-icon">${icon("check")}</span>
        <div class="state-copy"><small>Sistema íntegro</small>
          <h2>${counter("state-ok", audit.matching)} / ${number(audit.expected)} coinciden</h2>
          <p>Cada registro activo de la tabla operativa es idéntico a su versión autorizada en la referencia.</p>
          <div class="meter" role="img" aria-label="100 % coincide"><span style="width:100%"></span></div></div>
      </div>`;
  board.innerHTML = `${state}
    ${incidentFlow()}`;
  countUp(board);
}

// Pruebas debajo de la tabla: árbol de Merkle, registro antes / después y servicios.
function renderDetail() {
  const detail = $("integrity-detail");
  detail.hidden = section !== "integridad";
  if (detail.hidden) return;
  const services = session.local
    ? ["Ensayo local", "Lambda (mismos manejadores)", "DynamoDB en memoria ×2"]
    : [
        "Cognito",
        "API Gateway",
        "Lambda ×2",
        "DynamoDB operativa",
        "DynamoDB referencia",
      ];
  detail.innerHTML = `${merklePanel(audit.merkle)}
    ${changeLog()}
    <div class="services"><small>Comparación completa en ${number(checkedIn)} ms · PITR activo en la referencia (35 días) · Respondieron</small>
      ${services.map((name) => `<span class="service">${escape(name)}</span>`).join("")}
    </div>`;
  verifyRoutes(detail, audit.merkle);
}

function sceneNote() {
  const note = $("scene-note");
  const held = audit.ready.filter((id) => issues.has(id)).length;
  const tree = audit.merkle;
  // Evitar repetir estadísticas que ya aparecen justo debajo en las tarjetas.
  if (section === "solicitudes" || (section === "despacho" && !held)) {
    note.hidden = true;
    note.textContent = "";
    return;
  }
  note.hidden = false;
  const text =
    section === "despacho"
      ? `${countLabel(held, "pedido listo se retendría", "pedidos listos se retendrían")}`
      : !tree
        ? "Verificación de Merkle pendiente"
        : tree.match
          ? "Estrella dorada · raíces de Merkle coinciden"
          : `Estrella roja · ${countLabel(tree.different.length, "carta no coincide", "cartas no coinciden")}`;
  const [first, ...rest] = text.split(" · ");
  note.innerHTML =
    escape(first) +
    (rest.length ? `<span class="note-more"> · ${escape(rest.join(" · "))}</span>` : "");
  const alert =
    (section === "integridad" && !!tree && !tree.match) ||
    (section === "despacho" && held > 0);
  note.className = alert ? "scene-note alert" : "scene-note";
}

// Registro antes / después: guarda en este navegador el valor autorizado y el
// valor alterado de cada carta afectada, y la hora en que se restauró.
const changeKey = "santashield.registro";
const show = (value) =>
  value === null || value === undefined || value === "" ? "—" : String(value);
function describe(row) {
  if (!row) return "—";
  return [
    [row.nombre, row.apellido].filter(Boolean).join(" "),
    row.regalo && row.regalo + (row.cantidad ? " ×" + row.cantidad : ""),
    row.estado_entrega && (stateNames.get(row.estado_entrega) || row.estado_entrega),
  ]
    .filter(Boolean)
    .join(" · ");
}
const stateNames = new Map(statuses.map(([key, name]) => [key, name]));
function trackChanges() {
  const now = new Date().toISOString();
  const log = store.get(changeKey, []);
  const open = new Set(
    log.filter((entry) => !entry.restoredAt).map((e) => e.type + ":" + e.id),
  );
  const routes = new Map((audit.merkle?.routes || []).map((r) => [r.id, r]));
  const current = new Set();
  const fresh = [];
  for (const issue of audit.issues) {
    const key = issue.type + ":" + issue.id;
    current.add(key);
    if (open.has(key)) continue;
    const route = routes.get(issue.id);
    const fields =
      issue.type === "modified"
        ? issue.fields.map((field) => ({
            field,
            before: show(issue.expected?.[field]),
            after: show(issue.actual?.[field]),
          }))
        : [
            {
              field: "registro",
              before: describe(issue.expected),
              after:
                issue.type === "missing"
                  ? "Eliminado de la tabla operativa"
                  : describe(issue.actual),
            },
          ];
    fresh.push({
      id: issue.id,
      type: issue.type,
      name: describe(issue.expected || issue.actual).split(" · ")[0],
      fields,
      detectedAt: now,
      leafBefore: route?.expectedLeaf || null,
      leafAfter: route?.leaf || null,
      rootAfter: audit.merkle?.root || null,
      rootExpected: audit.merkle?.expectedRoot || null,
      compared: audit.merkle?.compared ?? null,
    });
  }
  for (const entry of log)
    if (!entry.restoredAt && !current.has(entry.type + ":" + entry.id))
      entry.restoredAt = now;
  store.set(changeKey, [...fresh, ...log].slice(0, 40));
}
function changeLog() {
  const log = store.get(changeKey, []);
  if (!log.length) return "";
  const openCount = log.filter((entry) => !entry.restoredAt).length;
  const rows = log
    .slice(0, 10)
    .flatMap((entry) =>
      entry.fields.map(
        (change) => `<tr class="${entry.restoredAt ? "restored" : "open"}">
        <td class="mono">${clock(new Date(entry.detectedAt))}</td>
        <td><b class="mono">${escape(entry.id)}</b><small>${escape(entry.name || "")}</small></td>
        <td>${escape(labels[change.field] || (change.field === "registro" ? "Registro completo" : change.field))}</td>
        <td class="before">${escape(change.before)}</td>
        <td class="after">${escape(change.after)}</td>
        <td>${
          entry.restoredAt
            ? `<span class="log-ok">${icon("check")}Restaurado ${clock(new Date(entry.restoredAt))}</span>`
            : `<span class="log-open">${icon("alarm")}Pendiente</span>`
        }</td>
      </tr>`,
      ),
    )
    .join("");
  return `<details class="fold change-log"${openCount ? " open" : ""}>
    <summary><span class="fold-title">Registro antes / después</span><span class="fold-meta">${countLabel(log.length, "cambio", "cambios")}</span></summary>
    <div class="fold-body">
      <div class="log-table"><table>
        <thead><tr><th>Detectado</th><th>Carta</th><th>Campo</th><th>Antes</th><th>Después</th><th>Estado</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </div>
  </details>`;
}

// Recorrido animado del incidente: de la carta autorizada a su recuperación.
let flowPlayed = "";
function incidentFlow() {
  const log = store.get(changeKey, []);
  const active = audit.issues.length > 0;
  const latest = log.length ? log.filter((e) => e.detectedAt === log[0].detectedAt) : [];
  const restored =
    !active &&
    latest.length > 0 &&
    latest.every((e) => e.restoredAt) &&
    Date.now() - new Date(latest[0].restoredAt).getTime() < 60 * 60 * 1000;
  if (!active && !restored) return "";
  const group = active ? log.filter((e) => !e.restoredAt) : latest;
  const tree = audit.merkle;
  const first = group[0] || {};
  const detected = first.detectedAt ? new Date(first.detectedAt) : null;
  const fixed = restored ? new Date(latest[0].restoredAt) : null;
  const at = (date) => (date ? `<time class="flow-time">${clock(date)}</time>` : "");
  const hash = (hex) => (hex ? escape(hex.slice(0, 8)) : "—");
  const modified = group.filter((e) => e.type === "modified");
  const missing = group.filter((e) => e.type === "missing");
  const odd = group.filter((e) => e.type === "unexpected");
  const lost = (e) => e.fields[0] || { field: "", before: "", after: "" };
  // Fichas visuales de cada paso, con los datos reales del registro.
  const giftChip = (label) => `<span class="fx gift">🎁 ${escape(label)}</span>`;
  const coalChip = (label) => `<span class="fx coal">${escape(label)}</span>`;
  const arrow = '<span class="fx-arrow">→</span>';
  const authorized = modified.length
    ? modified.map((e) => `<span class="fx-row"><b class="fx-id">${escape(e.id)}</b>${giftChip(lost(e).before)}</span>`).join("")
    : `<span class="fx-row">${giftChip("Versión autorizada")}</span>`;
  const sabotage = [
    ...modified.map(
      (e) =>
        `<span class="fx-row"><b class="fx-id">${escape(e.id)}</b>${giftChip(lost(e).before)}${arrow}${coalChip(lost(e).after)}</span>`,
    ),
    ...missing.map((e) => `<span class="fx-row"><b class="fx-id">${escape(e.id)}</b><span class="fx torn">✉ Eliminada</span></span>`),
    ...odd.map((e) => `<span class="fx-row"><b class="fx-id">${escape(e.id)}</b><span class="fx torn">Sin referencia</span></span>`),
  ].join("");
  const ref = first.rootExpected || tree?.expectedRoot;
  const ops = active ? tree?.root : first.rootAfter;
  const stars = `<span class="fx-row"><span class="fx star ok">★ ${hash(ref)}</span><span class="fx-arrow">≠</span><span class="fx star bad">★ ${hash(ops)}</span></span>
    ${restored ? `<span class="fx-row"><span class="fx star ok">★ ${hash(tree?.root)}</span><span class="fx-arrow">=</span><span class="fx star ok">★ ${hash(tree?.expectedRoot)}</span></span>` : ""}`;
  const shipped = store
    .get(historyKey, [])
    .filter((entry) => entry.kind === "dispatched" && detected && new Date(entry.at) >= detected && (!fixed || new Date(entry.at) <= fixed))
    .pop();
  const boxes =
    group
      .map((e) => `<span class="fx box held" title="Retenida">🔒 ${escape(e.id)}</span>`)
      .join("") + '<span class="fx box ok">✓ El resto sale</span>';
  const recovery = restored
    ? modified
        .map((e) => `<span class="fx-row">${coalChip(lost(e).after)}${arrow}${giftChip(lost(e).before)}</span>`)
        .concat(missing.map((e) => `<span class="fx-row"><span class="fx torn">✉ ${escape(e.id)}</span>${arrow}${giftChip("Restaurada")}</span>`))
        .join("")
    : '<span class="fx-row"><span class="fx wait">Pendiente de restaurar</span></span>';
  const steps = [
    ["gift", "Carta autorizada", "Referencia protegida", authorized, "ok", ""],
    ["box", "Tabla operativa", "La copia que usa el taller", `<span class="fx-row"><span class="fx table">${number(audit.expected)} cartas</span></span>`, "ok", ""],
    ["alarm", "Sabotaje", "Alguien alteró la tabla operativa", sabotage, restored ? "done-bad" : "bad", at(detected)],
    ["star", "Detección", tree ? `Merkle · ${countLabel(first.compared ?? tree.compared, "nodo comparado", "nodos comparados")}` : "Comparación con la referencia", stars, active ? "bad" : "ok", at(detected)],
    ["truck", "Despacho", shipped ? escape(shipped.text) : "Las alteradas no salen", boxes, "ok", shipped ? at(new Date(shipped.at)) : ""],
    ["shield", "Recuperación", restored ? "Restaurado desde la referencia" : "Usa Restaurar arriba", recovery, restored ? "ok" : "wait", at(fixed)],
  ];
  const seconds = fixed && detected ? Math.max(0, Math.round((fixed - detected) / 1000)) : 0;
  const lasted = seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
  const summary = restored
    ? `Resuelto en ${lasted} · ${countLabel(group.length, "carta afectada", "cartas afectadas")} · 0 pérdidas`
    : `En curso desde las ${detected ? clock(detected) : stamp} · ${countLabel(group.length, "carta afectada", "cartas afectadas")}`;
  const bodyHtml = `<section class="incident-flow ${active ? "alert" : "ok"} static" aria-label="Recorrido del incidente">
    <div class="flow-head"><div><small>Recorrido del incidente</small>
      <h3>${active ? "Así se alteraron las cartas" : "Incidente resuelto de principio a fin"}</h3>
      <p class="flow-summary ${active ? "bad" : "ok"}">${summary}</p></div>
      <button type="button" class="flow-replay" ${calm.matches ? "hidden" : ""}>${icon("refresh")}Repetir recorrido</button></div>
    <ol>${steps
      .map(
        ([ico, title, text, viz, tone, time], i) => `<li class="${tone}" style="--i:${i}">
        <span class="flow-dot">${icon(ico)}</span>
        <b>${title}</b>${time}<p>${text}</p><div class="fx-box">${viz}</div></li>`,
      )
      .join("")}<span class="flow-token" aria-hidden="true"></span></ol>
  </section>`;
  if (active) return bodyHtml;
  return `<details class="fold">
    <summary><span class="fold-title">Recorrido del último incidente</span><span class="fold-meta">${summary}</span></summary>
    <div class="fold-body">${bodyHtml}</div>
  </details>`;
}
// Repetir recorrido: vuelve a reproducir la animación sin simular otro incidente.
document.addEventListener("click", (event) => {
  const button = event.target.closest?.(".flow-replay");
  if (!button) return;
  const flow = button.closest(".incident-flow");
  flow.classList.remove("play", "static");
  void flow.offsetWidth;
  flow.classList.add("play");
});

// Árbol de Merkle (docs/propuesta-santashield.md): la estrella es la raíz.
const shortHash = (hex) => hex.slice(0, 10) + "…" + hex.slice(-6);
function merklePanel(tree) {
  if (!tree)
    return `<section class="merkle pending"><div class="merkle-head"><span class="merkle-star">★</span>
      <div><small>Árbol de Merkle · estrella</small><h3>Verificación pendiente</h3>
      <p>El servidor todavía no publica las raíces. La comparación campo a campo sigue activa.</p></div></div></section>`;
  const routes = tree.routes
    .map((route) => {
      const same = route.leaf === route.expectedLeaf;
      return `<li class="${same ? "ok" : "bad"}" data-route="${escape(route.id)}">
        <b>${escape(route.id)}</b>
        <span>hoja ${number(route.slot + 1)} · rama ${route.branch + 1} de 8</span>
        <span>${same ? "Hoja igual a la autorizada" : "Hoja distinta de la autorizada"}</span>
        <span class="proof">Comprobando ruta de ${tree.depth} huellas…</span>
      </li>`;
    })
    .join("");
  return `<section class="merkle ${tree.match ? "ok" : "alert"}">
    <div class="merkle-head"><span class="merkle-star">★</span>
      <div><small>Árbol de Merkle · estrella</small>
        <h3>${tree.match ? "Las dos raíces coinciden" : "Las raíces difieren"}</h3>
        <p>${number(tree.leaves)} hojas · ${tree.depth} niveles · ${escape(tree.algorithm)}</p></div></div>
    <dl class="merkle-roots">
      <div><dt>Raíz operativa</dt><dd class="mono" title="${tree.root}">${shortHash(tree.root)}</dd></div>
      <div><dt>Raíz autorizada</dt><dd class="mono" title="${tree.expectedRoot}">${shortHash(tree.expectedRoot)}</dd></div>
    </dl>
    <p class="merkle-walk">${
      tree.match
        ? "Con raíces iguales no hace falta descender: un solo nodo comparado."
        : `Se descendió solo por las ramas distintas: ${number(tree.compared)} nodos comparados de ${number(tree.leaves * 2 - 1)}. Ramas afectadas: ${tree.branches.map((b) => b + 1).join(", ")} de 8. Cartas: ${tree.different.map(escape).join(", ")}.`
    }</p>
    <details class="fold fold-sub"${tree.match ? "" : " open"}>
      <summary><span class="fold-title">Pruebas por hoja</span><span class="fold-meta">${countLabel(tree.routes.length, "carta verificada", "cartas verificadas")} en el navegador</span></summary>
      <div class="fold-body"><ul class="merkle-routes">${routes}</ul></div>
    </details>
  </section>`;
}
async function digest(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}
const fromHex = (hex) => Uint8Array.from(hex.match(/../g), (b) => parseInt(b, 16));
const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
async function climb(leafHex, slot, path) {
  let current = fromHex(leafHex),
    index = slot;
  for (const siblingHex of path) {
    const sibling = fromHex(siblingHex);
    const pair = index & 1 ? [sibling, current] : [current, sibling];
    const joined = new Uint8Array(65);
    joined[0] = 1; // Prefijo 0x01 de nodo interno.
    joined.set(pair[0], 1);
    joined.set(pair[1], 33);
    current = await digest(joined);
    index >>= 1;
  }
  return toHex(current);
}
// Recalcula en el navegador cada ruta hasta la estrella: no depende de confiar en el panel.
async function verifyRoutes(board, tree) {
  if (!tree || !crypto?.subtle) return;
  for (const route of tree.routes) {
    const node = board.querySelector(`[data-route="${CSS.escape(route.id)}"] .proof`);
    if (!node) continue;
    try {
      const [ops, ref] = await Promise.all([
        climb(route.leaf, route.slot, route.path),
        climb(route.expectedLeaf, route.slot, route.expectedPath),
      ]);
      const ok = ops === tree.root && ref === tree.expectedRoot;
      node.textContent = ok
        ? `✓ Ruta de ${tree.depth} huellas recalculada en este navegador`
        : "✗ La ruta no reproduce la raíz";
      node.classList.toggle("bad", !ok);
    } catch {
      node.textContent = "No se pudo comprobar la ruta en este navegador";
    }
  }
}

// Tablero de Despacho: resumen compacto de verificación y envíos.
function renderDispatchBoard() {
  const board = $("dispatch-board");
  board.hidden = section !== "despacho";
  if (board.hidden) return;
  const ready = audit.ready;
  const held = ready.filter((id) => issues.has(id));
  const count = (state) =>
    data.filter((row) => row.estado_entrega === state).length;
  board.innerHTML = `<div class="cards">
      <article class="card">
        <small>Pasan la verificación</small>
        <strong class="good">${counter("ready-ok", ready.length - held.length)}<span class="of"> / ${number(ready.length)}</span></strong>
        <div class="meter ${held.length ? "alert" : ""}"><span style="width:${ready.length ? ((ready.length - held.length) / ready.length) * 100 : 100}%"></span></div>
      </article>
      <article class="card">
        <small>Se retendrían</small>
        <strong class="${held.length ? "bad" : ""}">${counter("ready-held", held.length)}</strong>
        <p>${held.length ? escape(held.slice(0, 4).join(", ") + (held.length > 4 ? "…" : "")) : "Sin diferencias"}</p>
      </article>
      <article class="card">
        <small>Enviados · Entregados</small>
        <strong>${counter("sent", count("Enviado"))}<span class="of"> · ${number(count("Entregado"))}</span></strong>
      </article>
    </div>
    ${
      held.length
        ? `<div class="notice alert">${icon("alarm")}<p><b>${countLabel(held.length, "pedido listo no coincide", "pedidos listos no coinciden")} con la referencia.</b> Si entran en un lote, quedarán retenidos y el resto saldrá con normalidad.</p>${action("inspect", "Ver en Integridad", "shield")}</div>`
        : ""
    }`;
  countUp(board);
}

function renderHistory() {
  const block = $("history");
  const dispatch = section === "despacho";
  const list = store
    .get(historyKey, [])
    .filter((entry) => !dispatch || entry.kind === "dispatched");
  block.hidden = (!dispatch && section !== "integridad") || (dispatch && !list.length);
  if (block.hidden) return;
  const when = (iso) => {
    const date = new Date(iso);
    return (
      date.toLocaleDateString("es-EC", { day: "2-digit", month: "short" }) +
      " · " +
      clock(date)
    );
  };
  const label = dispatch ? "Últimos despachos" : "Historial de incidentes";
  const meta = list.length
    ? countLabel(list.length, "evento", "eventos")
    : "Sin eventos";
  block.innerHTML = `<details class="fold fold-panel">
    <summary><span class="fold-title">${label}</span><span class="fold-meta">${meta}</span></summary>
    <div class="fold-body">
      ${list.length && !dispatch ? `<div class="fold-actions">${action("clear-history", "Limpiar historial", "", "link")}</div>` : ""}
      ${
        list.length
          ? `<ol class="timeline">${list
              .map(
                (
                  entry,
                ) => `<li class="${escape(entry.kind)}"><span class="mark" aria-hidden="true"></span>
                <div><div class="entry-head"><b>${escape(kindLabels[entry.kind] || entry.kind)}</b><time datetime="${escape(entry.at)}">${escape(when(entry.at))}</time></div>
                <p>${escape(entry.text)}</p></div></li>`,
              )
              .join("")}</ol>`
          : `<p class="history-empty">Todavía no hay incidentes registrados. Usa Simular incidente para generar uno.</p>`
      }
    </div>
  </details>`;
}

function rowId(row) {
  return row.id_solicitud ?? row.id;
}
function currentRows() {
  const query = normalize(filter.search.trim());
  const filtered = sectionRows().filter((row) => {
    if (filter.state && row.estado_entrega !== filter.state) return false;
    if (filter.country && row.pais !== filter.country) return false;
    if (filter.check && issues.has(rowId(row)) !== (filter.check === "issue"))
      return false;
    if (!query) return true;
    return normalize(
      [
        rowId(row),
        row.nombre,
        row.apellido,
        row.regalo,
        row.pais,
        row.ciudad,
        incident[row.type],
      ].join(" "),
    ).includes(query);
  });
  const total = filtered.length,
    pages = Math.ceil(total / pageSize) || 1;
  filter.page = Math.max(1, Math.min(filter.page, pages));
  const start = (filter.page - 1) * pageSize;
  return {
    rows: filtered.slice(start, start + pageSize),
    filtered,
    total,
    pages,
    start,
  };
}
function pill(text, kind) {
  return `<span class="status ${kind}">${escape(text)}</span>`;
}
function checkCell(id, available = true) {
  return `<td class="check">${available ? `<input type="checkbox" data-id="${escape(id)}" aria-label="Seleccionar ${escape(id)}" ${chosen.has(id) ? "checked" : ""}>` : ""}</td>`;
}
const display = (value) =>
  value === undefined || value === null || value === ""
    ? "Sin dato"
    : String(value);
const fieldName = (field) =>
  Object.hasOwn(labels, field) ? labels[field] : field;
const statusName = (value) =>
  statuses.find(([name]) => name === value)?.[1] ?? value;
function summary(row) {
  return row
    ? `${display(row.nombre)} ${display(row.apellido)} · ${display(row.regalo)} × ${display(row.cantidad)} · ${statusName(row.estado_entrega)}`
    : "Sin registro";
}
function lines(values, tone = "") {
  return values
    .map(
      (value) =>
        `<div class="line ${tone}" title="${escape(value)}">${escape(value)}</div>`,
    )
    .join("");
}
// Cada campo cambiado ocupa una línea, alineada entre las tres columnas.
function issueCells(row) {
  let fields, before, after;
  if (row.type === "modified") {
    fields = row.fields.map(fieldName);
    before = lines(
      row.fields.map((f) => display(row.expected?.[f])),
      "good",
    );
    after = lines(
      row.fields.map((f) => display(row.actual?.[f])),
      "bad",
    );
  } else {
    fields = ["Registro completo"];
    before =
      row.type === "missing"
        ? lines([summary(row.expected)], "good wrap")
        : lines(["Sin versión autorizada"], "muted");
    after =
      row.type === "missing"
        ? lines(["Eliminado de la tabla operativa"], "bad")
        : lines([summary(row.actual)], "bad wrap");
  }
  return `<td class="lines" data-label="Campo">${lines(fields, "field")}</td>
    <td class="lines" data-label="Valor original (referencia)">${before}</td>
    <td class="lines" data-label="Valor actual (operativa)">${after}</td>`;
}
function renderRow(row) {
  const id = rowId(row),
    issue = issues.get(id);
  const code = `<td class="id">${escape(id)}</td>`;
  const open = `<tr class="${issue ? "problem" : chosen.has(id) ? "selected" : ""}">`;
  if (section === "integridad") {
    const note =
      row.type === "unexpected"
        ? "<small>Requiere revisión manual</small>"
        : "";
    return (
      open +
      (session.admin ? checkCell(id, selectable(row)) : "") +
      code +
      `<td data-label="Incidente">${pill(incident[row.type], row.type === "modified" ? "warn" : "alarm")}${note}</td>${issueCells(row)}</tr>`
    );
  }
  const dispatch = section === "despacho";
  const status = statuses.find(([name]) => name === row.estado_entrega);
  const label = issue
    ? dispatch
      ? pill("Se retendrá", "alarm") +
        `<small>${escape(heldReason(issue))}</small>`
      : pill(incident[issue.type], "alarm")
    : dispatch
      ? pill("Coincide", "ready")
      : pill(status?.[1] || "Sin estado", status?.[2] || "alarm");
  const editable = !issue && row.estado_entrega !== "Entregado";
  const actionButton = issue
    ? iconAction("inspect", "Ver diferencia de " + id, "alarm")
    : iconAction(
        "edit",
        (editable ? "Editar " : "Ver ") + id,
        editable ? "edit" : "eye",
        id,
      );
  return (
    open +
    (dispatch ? checkCell(id) : "") +
    code +
    `
    <td class="name" data-label="Destinatario">${escape(row.nombre)} ${escape(row.apellido)}</td>
    <td data-label="Destino">${escape(row.ciudad)}, ${escape(row.pais)}</td>
    <td data-label="Regalo">${escape(row.regalo)} ${row.cantidad > 1 ? " × " + escape(row.cantidad) : ""}</td>
    <td data-label="${dispatch ? "Integridad" : "Estado"}">${label}</td>
    ${dispatch ? "" : `<td class="edit">${actionButton}</td>`}</tr>`
  );
}
// Barra fija con la previsión del lote: qué saldría y qué quedaría retenido.
function renderBatchBar() {
  const bar = $("batch-bar");
  const show = section === "despacho" && chosen.size > 0;
  bar.hidden = !show;
  document.body.classList.toggle("has-bar", show);
  if (!show) return;
  const ids = [...chosen];
  const held = ids.filter((id) => issues.has(id)).length;
  bar.innerHTML = `<div class="batch-copy"><b>${countLabel(ids.length, "pedido seleccionado", "pedidos seleccionados")}</b>
      <span class="good">${icon("check")}${number(ids.length - held)} saldrían</span>
      ${held ? `<span class="bad">${icon("alarm")}${number(held)} se retendrían</span>` : ""}</div>
    <div class="group">${action("unselect", "Limpiar", "", "link")}${action("send", "Despachar " + number(ids.length), "truck", "primary")}</div>`;
}
// En Integridad, las filas se agrupan por tipo de incidente.
function body(rows, filtered, columns) {
  let previous;
  return rows
    .map((row) => {
      let head = "";
      if (section === "integridad" && row.type !== previous) {
        previous = row.type;
        const n = filtered.filter((item) => item.type === row.type).length;
        head = `<tr class="group-row ${row.type}"><th colspan="${columns}" scope="rowgroup">${groupTitles[row.type]} · ${number(n)}</th></tr>`;
      }
      return head + renderRow(row);
    })
    .join("");
}
function renderRows() {
  const { rows, filtered, total, pages, start } = currentRows();
  const orders = section === "solicitudes",
    dispatch = section === "despacho";
  const check = !orders && (dispatch || session.admin);
  const pageIds = rows.filter(selectable).map(rowId);
  const all = pageIds.length && pageIds.every((id) => chosen.has(id));
  const empty = sectionRows().length === 0;
  if ($("selection")) {
    $("selection").innerHTML =
      `<span class="subtle">${countLabel(chosen.size, "seleccionado")} · máximo ${batchLimit} por lote</span>
      ${pageIds.length ? action("page", all ? "Quitar página" : "Seleccionar página", "", "link") : ""}
      ${chosen.size ? action("unselect", "Limpiar", "", "link") : ""}`;
  }
  renderBatchBar();
  if ($("results"))
    $("results").textContent =
      number(total) + (total === 1 ? " resultado" : " resultados");
  const confirm = document.querySelector(
    '[data-action="send"],[data-action="recover"]',
  );
  if (confirm) {
    confirm.disabled = chosen.size === 0;
    if (chosen.size)
      confirm.innerHTML =
        (dispatch
          ? icon("truck") + "Despachar"
          : icon("shield") + "Recuperar") +
        " (" +
        chosen.size +
        ")";
    else
      confirm.innerHTML = dispatch
        ? icon("truck") + "Despachar"
        : icon("shield") + "Recuperar";
  }
  if (!total) {
    const healthy = empty && section === "integridad";
    if (healthy) {
      $("listing").innerHTML =
        `<div class="empty-ok"><span class="ok-badge">${icon("check")}</span><div><b>Sin diferencias</b><p>Los ${number(audit.expected)} registros activos coinciden campo por campo con la referencia protegida.</p></div></div>`;
    } else {
      const name =
        empty && dispatch ? "Sin solicitudes listas para envío" : "Sin resultados";
      const help =
        empty && dispatch
          ? "En Solicitudes, cambia un pedido a Listo para envío."
          : "Prueba con otro código, destinatario o país.";
      $("listing").innerHTML =
        `<div class="empty"><span class="tile all">${icon(dispatch ? "truck" : "search")}</span><h3>${name}</h3><p>${help}</p>
        ${!empty ? action("clear", "Limpiar filtros") : ""}</div>`;
    }
  } else {
    const headers =
      section === "integridad"
        ? [
            "Código",
            "Incidente",
            "Campo",
            "Valor original (referencia)",
            "Valor actual (operativa)",
          ]
        : [
            "Código",
            "Destinatario",
            "Destino",
            dispatch ? "Regalo autorizado" : "Regalo",
            dispatch ? "Integridad" : "Estado",
          ];
    $("listing").innerHTML = `<table aria-label="${titles[section]}"><thead><tr>
      ${check ? '<th aria-label="Seleccionar"></th>' : ""}
      ${headers.map((header) => '<th scope="col">' + header + "</th>").join("")}
      ${orders ? '<th aria-label="Acciones"></th>' : ""}</tr></thead><tbody>${body(rows, filtered, headers.length + (check ? 1 : 0) + (orders ? 1 : 0))}</tbody></table>`;
  }
  $("pages").hidden = !total;
  $("pages").innerHTML =
    `<span>${number(start + 1)}–${number(start + rows.length)} de ${number(total)}</span>
    <div class="group"><button data-action="prev" aria-label="Página anterior" ${filter.page <= 1 ? "disabled" : ""}>${icon("back")}</button>
    Página ${filter.page} de ${pages}<button data-action="next" aria-label="Página siguiente" ${filter.page >= pages ? "disabled" : ""}>${icon("next")}</button></div>`;
}

const dialog = $("dialog");
dialog.addEventListener("cancel", (event) => {
  if (locked) event.preventDefault();
});
function modal(
  title,
  body,
  button,
  save,
  { danger = false, custom = "", wide = false } = {},
) {
  dialog.className = wide ? "" : "confirm";
  dialog.innerHTML = `<form id="dialog-form">
    <div class="row"><h2 id="dialog-title">${escape(title)}</h2>${iconAction("close", "Cerrar", "close")}</div>
    ${body}<div role="alert" id="form-error" class="error" hidden></div>
    <div class="actions">${custom}${action("close", button ? "Cancelar" : "Cerrar")}
    ${button ? `<button type="submit" class="${danger ? "solid-danger" : "primary"}">${button}</button>` : ""}</div>
  </form>`;
  $("dialog-form").onsubmit = (event) => {
    event.preventDefault();
    if (save) save(event.currentTarget);
  };
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function resetFilters() {
  Object.assign(filter, {
    page: 1,
    search: "",
    country: "",
    state: "",
    check: "",
  });
}

function editOrder(original) {
  const sent = original?.estado_entrega === "Enviado";
  const done = original?.estado_entrega === "Entregado";
  const closed = sent || done;
  const id = original?.id_solicitud || audit.nextId || "";
  const today = new Date();
  const localDay = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const row = original || {
    id_solicitud: id,
    cantidad: 1,
    fecha_solicitud: localDay,
    estado_entrega: "Pendiente",
  };
  const input = (key, attrs = 'maxlength="100"') => `<label>${labels[key]}
      <input name="${key}" required ${attrs} value="${escape(row[key])}" ${closed || (original && key === "id_solicitud") ? "readonly" : ""}></label>`;
  const stateList = closed ? statuses.slice(4) : statuses.slice(1, 4);
  const explanation = done
    ? "El pedido se entregó. Solo puedes consultar sus datos."
    : sent
      ? "Este pedido ya se envió. Confirma la entrega únicamente cuando llegue a su destino."
      : "Los cambios se guardan en la tabla operativa y en la referencia.";
  const form = `<p>${explanation}</p>
    <div class="form-grid">
    ${input("id_solicitud", 'pattern="NAV-[0-9]{4,8}" title="NAV- y de 4 a 8 dígitos" maxlength="12"')}
    ${input("fecha_solicitud", 'type="date" max="9999-12-31"')}
    ${input("nombre")}${input("apellido")}
    ${input("edad", 'type="number" min="0" max="120"')}${input("pais")}
    ${input("ciudad")}${input("regalo", 'maxlength="200"')}
    ${input("cantidad", 'type="number" min="1" max="999"')}
    <label>Estado<select name="estado_entrega" ${closed ? "disabled" : ""}>${options(stateList, row.estado_entrega)}</select></label>
    </div>`;
  const title = original
    ? (closed ? "Solicitud " : "Editar ") + id
    : "Nueva solicitud";
  const submit = done
    ? ""
    : sent
      ? "Confirmar entrega"
      : original
        ? "Guardar cambios"
        : "Crear solicitud";
  modal(
    title,
    form,
    submit,
    (element) => {
      const body = Object.fromEntries(new FormData(element));
      if (original) body.revision = original.revision;
      if (sent) body.estado_entrega = "Entregado";
      body.edad = Number(body.edad);
      body.cantidad = Number(body.cantidad);
      run("Guardando solicitud…", async () => {
        const saved = await api(
          original ? "/orders/" + encodeURIComponent(id) : "/orders",
          original ? "PUT" : "POST",
          body,
        );
        dialog.close();
        if (!original) {
          resetFilters();
          filter.search = saved.order.id_solicitud;
        }
        await load();
        notify(
          saved.order.id_solicitud +
            (sent ? " · Entrega confirmada" : " · Solicitud guardada"),
        );
        // detalles.js anima el estado guardado solo después de que el servidor lo confirma.
        window.dispatchEvent(
          new CustomEvent("santashield:carta", {
            detail: {
              order: saved.order,
              nueva: !original,
              antes: original?.estado_entrega || null,
            },
          }),
        );
      });
    },
    {
      wide: true,
      custom:
        original && !closed
          ? action("delete", "Eliminar", "trash", "danger")
          : "",
    },
  );
  const remove = dialog.querySelector('[data-action="delete"]');
  if (remove)
    remove.onclick = () => {
      modal(
        "Eliminar " + id,
        "<p>Se retirará la solicitud de la tabla operativa y se guardará una cancelación en la referencia. La recuperación no la volverá a crear.</p>" +
          (trial.includes(id)
            ? '<p class="error">Esta cancelación dejará inutilizable el lote de ensayo. Para practicar un borrado recuperable, cancela esta acción y usa Simular incidente en Integridad.</p>'
            : ""),
        "Eliminar solicitud",
        () =>
          run("Cancelando solicitud…", async () => {
            await api("/orders/" + encodeURIComponent(id), "DELETE", {
              revision: original.revision,
            });
            dialog.close();
            await load();
            notify("Solicitud eliminada y cancelación registrada.");
          }),
        { danger: true },
      );
    };
}

function report(title, detail, warn = false) {
  const block = $("report");
  block.classList.toggle("warn", warn);
  block.hidden = false;
  block.innerHTML = `<div class="row"><h3>${escape(title)}</h3>${iconAction("dismiss", "Cerrar resultado", "close")}</div>${detail}`;
  if (section !== "mision") block.scrollIntoView({ block: "nearest" });
}
function listIds(label, ids) {
  return ids.length
    ? `<p><b>${label}</b> · ${ids.map(escape).join(", ")}</p>`
    : "";
}
function confirmBatch(dispatch, ids = Array.from(chosen)) {
  if (!ids.length || ids.length > batchLimit) return;
  if (!dispatch) {
    confirmRecovery(ids, "Recuperar solicitudes");
    return;
  }
  const held = ids.filter((id) => issues.has(id));
  const going = ids.filter((id) => !issues.has(id));
  const preview = `<div class="forecast">
      <div class="good"><small>Saldrían · ${number(going.length)}</small><p>${going.length ? going.map(escape).join(", ") : "Ninguno"}</p></div>
      ${
        held.length
          ? `<div class="bad"><small>Se retendrían · ${number(held.length)}</small><ul>${held
              .map(
                (id) =>
                  `<li><b>${escape(id)}</b> · ${escape(heldReason(issues.get(id)))}</li>`,
              )
              .join("")}</ul></div>`
          : ""
      }
    </div>
    <p class="fine">Previsión según la verificación de las ${stamp}. Al confirmar, el servidor vuelve a comprobar cada pedido contra la referencia.</p>`;
  modal("Despachar lote", preview, "Confirmar despacho", () =>
    run("Verificando y despachando el lote…", async () => {
      const { sent, held, skipped } = await api("/dispatch", "POST", { ids });
      dialog.close();
      resetFilters();
      await load();
      void animateDispatch(sent, held);
      const column = (tone, title, items) =>
        `<div class="${tone}"><small>${title}</small><strong>${number(items.length)}</strong>${
          items.length ? `<ul>${items.join("")}</ul>` : ""
        }</div>`;
      if (section !== "mision") {
        report(
          `Despacho · ${countLabel(sent.length, "enviado")} · ${countLabel(held.length, "retenido")}`,
          `<div class="outcome">
              ${column(
                "good",
                "Enviados",
                sent.map((id) => `<li><b>${escape(id)}</b></li>`),
              )}
              ${column(
                "bad",
                "Retenidos",
                held.map(
                  (h) => `<li><b>${escape(h.id)}</b> · ${escape(h.reason)}</li>`,
                ),
              )}
              ${column(
                "",
                "Omitidos",
                skipped.map(
                  (id) => `<li><b>${escape(id)}</b> · ya no estaba listo</li>`,
                ),
              )}
            </div>` +
            (held.length
              ? `<div class="group">${action("inspect", "Revisar integridad", "shield")}</div>`
              : ""),
          held.length > 0,
        );
      }
      remember(
        "dispatched",
        [
          sent.length &&
            `${countLabel(sent.length, "enviado")} (${sent.join(", ")})`,
          held.length &&
            `${countLabel(held.length, "retenido")} (${held.map((h) => h.id).join(", ")})`,
          skipped.length && `${countLabel(skipped.length, "omitido")}`,
        ]
          .filter(Boolean)
          .join(" · "),
      );
      renderHistory();
      if (section !== "mision") {
        notify(
          countLabel(sent.length, "pedido enviado", "pedidos enviados") +
            (held.length ? " · " + countLabel(held.length, "retenido") : ""),
          held.length ? "warn" : "ok",
        );
      }
    }),
  );
}

function confirmRecovery(ids, title) {
  modal(
    title,
    `<p>Se volverá a leer la referencia protegida y se restaurarán solo los pedidos que aún tengan diferencias. Después se verificará el conjunto completo.</p>${listIds(ids.length === 1 ? "Registro" : "Registros", ids)}`,
    "Restaurar " + countLabel(ids.length, "registro"),
    () => recoverIds(ids),
  );
}

// Restaura en lotes de 20 (límite de la API) y luego compara las dos tablas completas.
function recoverIds(ids) {
  run("Recuperando registros…", async () => {
    const start = performance.now();
    const chunks = [];
    for (let i = 0; i < ids.length; i += batchLimit)
      chunks.push(ids.slice(i, i + batchLimit));
    const steps = chunks.length + 1;
    const result = { repaired: [], skipped: [], conflicts: [] };
    for (const [index, chunk] of chunks.entries()) {
      setProgress(
        `Restaurando desde la referencia · ${number(Math.min(ids.length, (index + 1) * batchLimit))} de ${number(ids.length)}`,
        (index + 0.5) / steps,
      );
      const partial = await api("/recover", "POST", { ids: chunk });
      for (const key of Object.keys(result)) result[key].push(...partial[key]);
    }
    dialog.close();
    setProgress(
      `Verificando ${number(audit.expected)} registros contra la referencia…`,
      chunks.length / steps,
    );
    resetFilters();
    await load();
    setProgress("Verificación completa", 1);
    const { repaired, skipped, conflicts } = result;
    const elapsed = ((performance.now() - start) / 1000).toLocaleString(
      "es-EC",
      { maximumFractionDigits: 2 },
    );
    const evidence = repaired
      .map((id) => {
        const row = byId.get(id);
        if (!row || issues.has(id)) return "";
        return `<li><b>${escape(id)}</b> · ${escape(row.nombre)} ${escape(row.apellido)} · ${escape(row.regalo)} × ${escape(row.cantidad)} · Revisión ${escape(row.revision)}</li>`;
      })
      .join("");
    const clean = issues.size === 0;
    report(
      `Recuperación · ${countLabel(repaired.length, "reparado")} · ${countLabel(conflicts.length, "conflicto")}`,
      `<p class="verdict ${clean ? "ok" : "alert"}">${icon(clean ? "check" : "alarm")}${number(audit.matching)} / ${number(audit.expected)} coinciden con la referencia</p>` +
        (evidence ? "<ul>" + evidence + "</ul>" : "") +
        listIds("Sin cambios", skipped) +
        listIds("Revisar otra vez", conflicts) +
        `<p>Recuperación y verificación en ${elapsed} s · ${countLabel(issues.size, "diferencia pendiente", "diferencias pendientes")}.</p>` +
        (audit.ready.length
          ? `<div class="group">${action("dispatch", "Ir al despacho", "truck")}</div>`
          : ""),
      !clean,
    );
    if (repaired.length)
      remember(
        "recovered",
        `${countLabel(repaired.length, "registro restaurado", "registros restaurados")} (${repaired.join(", ")}) en ${elapsed} s · ${number(audit.matching)} / ${number(audit.expected)} coinciden`,
      );
    renderHistory();
    notify(
      clean
        ? `${countLabel(repaired.length, "registro restaurado", "registros restaurados")} · integridad confirmada`
        : countLabel(
            issues.size,
            "diferencia pendiente",
            "diferencias pendientes",
          ),
      clean ? "ok" : "warn",
    );
  });
}

function simulation(reset) {
  const explanation = reset
    ? "Restablecer NAV-0001, NAV-0013 y NAV-0014 en ambas tablas a sus valores de inicio del concurso. Se perderán los cambios de estos tres pedidos."
    : "En la tabla operativa de prueba, el regalo de NAV-0001 cambiará a carbón y NAV-0013 desaparecerá. La referencia quedará intacta.";
  modal(
    reset ? "Reiniciar lote de ensayo" : "Simular incidente",
    `<p>${explanation}</p>`,
    reset ? "Restablecer los tres pedidos" : "Simular incidente",
    () =>
      run("Actualizando lote de ensayo…", async () => {
        await api(reset ? "/practice-reset" : "/demo", "POST");
        remember(
          reset ? "reset" : "simulated",
          reset
            ? "NAV-0001, NAV-0013 y NAV-0014 vuelven a sus valores de inicio en ambas tablas"
            : "Ataque del Grinch en la tabla operativa: regalo de NAV-0001 cambiado a carbón y NAV-0013 eliminado",
        );
        dialog.close();
        resetFilters();
        $("report").hidden = true;
        await load();
        if (section === "mision") return;
        if (reset) {
          report(
            "Lote de ensayo reiniciado",
            "<p>Se restauraron los tres pedidos de prueba en ambas tablas.</p>",
          );
          notify("Lote de ensayo reiniciado");
        } else {
          report(
            "Incidente simulado",
            `<p>Comprueba el despacho del lote de ensayo antes de recuperar los datos.</p>
          <div class="group">${action("trial-link", "Probar despacho", "truck", "primary")}</div>`,
            true,
          );
          notify(
            "Incidente simulado · " + countLabel(issues.size, "diferencia"),
            "warn",
          );
        }
      }),
    { danger: true },
  );
}
function chooseTrial() {
  resetFilters();
  chosen.clear();
  trial
    .filter((id) => audit.ready.includes(id))
    .forEach((id) => chosen.add(id));
  render();
  const unavailable = trial.filter((id) => !chosen.has(id));
  report(
    "Lote de ensayo",
    listIds("Seleccionados", [...chosen]) +
      listIds("Fuera del estado Listo para envío", unavailable),
    unavailable.length > 0,
  );
}

function onAction(target) {
  const { action: key, id } = target.dataset;
  if (locked) return;
  switch (key) {
    case "refresh":
      $("report").hidden = true;
      run("Verificando registros…", load);
      break;
    case "dismiss":
      $("report").hidden = true;
      break;
    case "close":
      dialog.close();
      break;
    case "create":
      editOrder();
      break;
    case "edit":
      editOrder(byId.get(id));
      break;
    case "filter":
      filter.state = id;
      filter.page = 1;
      render();
      break;
    case "clear":
      resetFilters();
      render();
      break;
    case "check":
      filter.check = id;
      filter.page = 1;
      render();
      break;
    case "prev":
    case "next":
      filter.page += key === "next" ? 1 : -1;
      renderRows();
      $("toolbar").scrollIntoView({ block: "start" });
      break;
    case "unselect":
      chosen.clear();
      renderRows();
      break;
    case "page": {
      const ids = currentRows().rows.filter(selectable).map(rowId);
      if (ids.every((i) => chosen.has(i))) ids.forEach((i) => chosen.delete(i));
      else if (new Set([...chosen, ...ids]).size > batchLimit)
        notify(
          `Puedes seleccionar hasta ${batchLimit} pedidos por lote.`,
          "warn",
        );
      else ids.forEach((i) => chosen.add(i));
      renderRows();
      break;
    }
    case "send":
      confirmBatch(true);
      break;
    case "recover":
      confirmBatch(false);
      break;
    case "restore-all":
      confirmRecovery(
        audit.issues
          .filter((issue) => issue.type !== "unexpected")
          .map((issue) => issue.id),
        "Restaurar registros afectados",
      );
      break;
    case "clear-history":
      store.set(historyKey, []);
      renderHistory();
      break;
    case "demo":
      simulation(false);
      break;
    case "reset":
      simulation(true);
      break;
    case "inspect":
      location.hash = "integridad";
      break;
    case "dispatch":
      location.hash = "despacho";
      break;
    case "trial":
      chooseTrial();
      break;
    case "trial-link":
      history.pushState(null, "", "#despacho");
      setupSection();
      chooseTrial();
      break;
  }
}
document.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (button) onAction(button);
});
$("toolbar").addEventListener("input", (event) => {
  const field = event.target;
  if (field.id !== "search" && field.id !== "country") return;
  filter[field.id] = field.value;
  filter.page = 1;
  renderRows();
});
$("listing").addEventListener("change", (event) => {
  const input = event.target;
  if (input.type !== "checkbox") return;
  if (input.checked && chosen.size >= batchLimit)
    notify(`Puedes seleccionar hasta ${batchLimit} pedidos por lote.`, "warn");
  else if (input.checked) chosen.add(input.dataset.id);
  else chosen.delete(input.dataset.id);
  const index = [...$("listing").querySelectorAll("input")].indexOf(input);
  renderRows();
  $("listing").querySelectorAll("input")[index]?.focus({ preventScroll: true });
});

$("reveal").innerHTML = icon("eye");
$("reveal").onclick = () => {
  const pwd = $("login").elements.password,
    reveal = pwd.type === "password";
  pwd.type = reveal ? "text" : "password";
  $("reveal").setAttribute(
    "aria-label",
    reveal ? "Ocultar contraseña" : "Mostrar contraseña",
  );
  $("reveal").innerHTML = icon(reveal ? "hidden" : "eye");
};
$("login").onsubmit = async (event) => {
  event.preventDefault();
  const form = event.currentTarget,
    submit = form.querySelector("[type=submit]");
  $("login-error").hidden = true;
  submit.disabled = true;
  submit.textContent = "Ingresando…";
  try {
    await login(form.elements.username.value, form.elements.password.value);
    location.reload();
  } catch (err) {
    $("login-error").textContent = message(err);
    $("login-error").hidden = false;
    submit.disabled = false;
    submit.innerHTML = "Entrar al taller " + icon("right");
  }
};
$("logout").onclick = async () => {
  $("logout").disabled = true;
  try {
    await logout();
  } finally {
    location.reload();
  }
};

function setupAccountMenu() {
  const trigger = $("account-trigger");
  const menu = $("account-menu");
  if (!trigger || !menu) return;
  const nativePopover = Object.hasOwn(HTMLElement.prototype, "popover");
  const anchorSupported = CSS.supports("position-area", "block-end");

  function positionFallback() {
    if (anchorSupported) return;
    const tr = trigger.getBoundingClientRect();
    const mr = menu.getBoundingClientRect();
    const gap = 8;
    const left = Math.max(
      12,
      Math.min(tr.right - mr.width, window.innerWidth - mr.width - 12),
    );
    const below = tr.bottom + gap;
    const top =
      below + mr.height <= window.innerHeight - 12
        ? below
        : Math.max(12, tr.top - mr.height - gap);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
  }

  if (nativePopover) {
    menu.addEventListener("toggle", (event) => {
      const open = event.newState === "open";
      trigger.setAttribute("aria-expanded", String(open));
      if (open) positionFallback();
    });
  } else {
    let open = false;
    const setOpen = (next) => {
      open = next;
      menu.classList.toggle(":popover-open", open);
      trigger.setAttribute("aria-expanded", String(open));
      if (open) positionFallback();
    };
    trigger.addEventListener("click", (e) => {
      e.stopPropagation();
      setOpen(!open);
    });
    document.addEventListener("click", (e) => {
      if (open && !menu.contains(e.target) && e.target !== trigger) setOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (open && e.key === "Escape") {
        setOpen(false);
        trigger.focus();
      }
    });
  }
}

function closeAccountMenu() {
  const menu = $("account-menu");
  if (!menu) return;
  try {
    if (typeof menu.hidePopover === "function" && menu.matches(":popover-open")) {
      menu.hidePopover();
    } else {
      menu.classList.remove(":popover-open");
      $("account-trigger")?.setAttribute("aria-expanded", "false");
    }
  } catch {}
}

function setupFullscreen() {
  const button = $("full");
  button.hidden = !document.fullscreenEnabled;
  const syncLabel = () => {
    const active = !!document.fullscreenElement;
    const text = active ? "Salir de pantalla completa" : "Pantalla completa";
    button.setAttribute("aria-label", text);
    const label = button.querySelector(".menu-label");
    if (label) label.textContent = text;
    const ico = button.querySelector("[data-icon]");
    if (ico) ico.innerHTML = icon(active ? "collapse" : "expand");
  };
  button.onclick = async () => {
    closeAccountMenu();
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      notify("El navegador no permitió la pantalla completa.", "warn");
    }
  };
  document.addEventListener("fullscreenchange", syncLabel);
  syncLabel();
  const menu = $("account-menu");
  const hr = menu?.querySelector("hr");
  const actions = menu?.querySelector(".account-actions");
  if (hr && actions) {
    const anyVisible = [...actions.children].some((el) => !el.hidden);
    hr.hidden = actions.hidden = !anyVisible;
  }
}

// Motivo concreto de una retención, tomado de la última verificación.
function heldDetail(entry) {
  const issue = issues.get(entry.id);
  if (issue?.type === "modified" && issue.fields?.length) {
    const field = issue.fields[0];
    return `${labels[field] || field}: ${show(issue.expected?.[field])} → ${show(issue.actual?.[field])}`;
  }
  if (issue?.type === "missing") return "Carta eliminada de la tabla operativa";
  return entry.reason || "Diferencia con la referencia";
}
async function animateDispatch(sent, held = []) {
  if (!sent.length && !held.length) return;
  if (section === "mision") {
    window.scrollTo(0, 0);
    $("report").hidden = true;
    void mission.playDispatch(sent, held);
    return;
  }
  const items = [
    ...sent.map((id) => ({ id, ok: true })),
    ...held.map((entry) => ({ id: entry.id, ok: false, reason: heldDetail(entry) })),
  ].sort((a, b) => a.id.localeCompare(b.id));
  try {
    // El servidor ya decidió qué salió y qué se retuvo: la animación solo lo muestra.
    await window.SantaShieldControl?.(items);
  } catch {
    // Sin animación, el despacho y su informe siguen igual.
  }
  if (sent.length && $("ss-atlas").getBoundingClientRect().bottom > 0) {
    // La navegación sigue disponible durante el vuelo.
    void mission.playDispatch(sent, held);
  }
}

function executeMission(label, change, step) {
  run(label, async () => {
    $("report").hidden = true;
    const result = await change();
    if (step === 3) remember("recovered", trial.slice(0, 2).join(", "));
    if (result?.sent)
      remember(
        "dispatched",
        countLabel(result.sent.length, "enviado") +
          " · " +
          result.sent.join(", "),
      );
    await load();
    if (result && (result.sent || result.held))
      void animateDispatch(result.sent || [], result.held || []);
  });
}

function openCargo({ routes, index, cargo, focus }) {
  const options = routes
    .map(
      (route) =>
        `<option value="${route.index}" ${route.index === index ? "selected" : ""}>${escape(route.name)}</option>`,
    )
    .join("");
  modal(
    "Carga del trineo",
    `
  <label class="cargo-route">Destino<select id="cargo-city">${options}</select></label>
  <div class="row cargo-totals" aria-live="polite" id="cargo-count"></div>
  <div id="cargo-list"></div>
  <p class="fine">Hasta ${batchLimit} pedidos por viaje. Los retenidos se revisan en <a href="#integridad">Integridad</a>.</p>`,
    "Revisar despacho",
    (form) => {
      const ids = new FormData(form).getAll("cargo");
      if (ids.length && ids.length <= batchLimit) confirmBatch(true, ids);
    },
    { wide: true },
  );
  dialog.querySelector(".fine a").onclick = () => dialog.close();
  const list = $("cargo-list");
  const submit = dialog.querySelector('[type="submit"]');
  function show(dest) {
    const ids = cargo(dest);
    const held = ids.filter((id) => issues.has(id)).length;
    list.innerHTML =
      ids
        .map((id) => {
          const issue = issues.get(id);
          const row = issue?.expected || byId.get(id);
          return `<label class="parcel">
       <input type="checkbox" name="cargo" value="${escape(id)}" ${issue ? "disabled" : ""}/>
       <span><b>${escape(row?.nombre)} · ${escape(row?.ciudad)}</b><small>${escape(id)} · ${escape(row?.regalo)} × ${escape(row?.cantidad)}</small></span>
       ${issue ? `<strong>${escape(heldReason(issue))}</strong>` : ""}
     </label>`;
        })
        .join("") || "<p>No hay pedidos pendientes para este destino.</p>";
    list.scrollTop = 0;
    function count() {
      const total = list.querySelectorAll(":checked").length;
      $("cargo-count").textContent = [
        countLabel(ids.length - held, "disponible"),
        countLabel(held, "retenido"),
        countLabel(total, "seleccionado"),
      ].join(" · ");
      submit.disabled = !total || total > batchLimit;
      submit.textContent = total
        ? "Revisar despacho (" + total + ")"
        : "Revisar despacho";
      list.querySelectorAll("input:not(:checked)").forEach((input) => {
        input.disabled = issues.has(input.value) || total >= batchLimit;
      });
    }
    list.onchange = count;
    count();
  }
  $("cargo-city").onchange = (event) => {
    const dest = Number(event.target.value);
    focus(dest);
    show(dest);
  };
  show(index);
}

async function start() {
  try {
    session = await init();
  } catch (err) {
    $("loading").textContent = message(err);
    const retry = document.createElement("button");
    retry.textContent = "Reintentar";
    retry.onclick = () => location.reload();
    $("loading").append(retry);
    return;
  }
  $("loading").hidden = true;
  if (!session) {
    $("access").hidden = false;
    return;
  }
  $("app").hidden = false;
  $("username").textContent = session.user;
  $("role").textContent = session.admin ? "Administrador" : "Operador";
  $("avatar").textContent = session.user.slice(0, 2).toUpperCase();
  $("logout").hidden = session.local;
  mission = createMission({
    trial,
    session,
    execute: executeMission,
    simulation,
    openCargo,
  });
  setupAccountMenu();
  setupFullscreen();
  setupSection();
  window.addEventListener("hashchange", () => {
    if (dialog.open) dialog.close();
    setupSection();
    render();
    window.scrollTo(0, 0);
    if (!calm.matches)
      $("work").animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 220, easing: ease },
      );
  });
  await run("Consultando solicitudes…", load);
}
start();
