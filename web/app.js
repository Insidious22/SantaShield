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
  missing: "Ausente",
  unexpected: "Sin referencia",
};
const titles = {
  solicitudes: "Centro de operaciones",
  despacho: "Despacho de regalos",
  integridad: "Control de integridad",
};
const trial = ["NAV-0001", "NAV-0013", "NAV-0014"];
const pageSize = 10;
let session, section, audit, byId, issues, data, stamp, toastTimer;
let locked = false;
const chosen = new Set();
const filter = { page: 1, state: "", country: "", search: "" };

function notify(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
  }, 4500);
}

// Tras cualquier escritura se consultan ambas tablas de nuevo. Si falla la
// consulta, no se ofrece el conjunto anterior como si se hubiera verificado.
async function run(text, operation) {
  if (locked) return;
  locked = true;
  $("progress").textContent = text;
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

async function load() {
  const [rows, review] = await Promise.all([
    api("/orders"),
    api("/audit"),
  ]).catch((error) => {
    $("work").hidden = true;
    $("health").textContent = "Verificación pendiente";
    audit = null;
    throw error;
  });
  audit = review;
  data = rows.orders;
  byId = new Map(data.map((row) => [row.id_solicitud, row]));
  issues = new Map(audit.issues.map((issue) => [issue.id, issue]));
  stamp = new Date().toLocaleTimeString("es-EC", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const count = issues.size;
  $("issue-count").hidden = !count;
  $("issue-count").textContent = number(count);
  $("health").classList.toggle("alert", !!count);
  const label = count
    ? number(count) + (count === 1 ? " diferencia" : " diferencias")
    : "Sin diferencias";
  $("health").innerHTML =
    icon(count ? "alarm" : "shield") + label + " · Verificado a las " + stamp;
  $("work").hidden = false;
  chosen.clear();
  render();
}

function setupSection() {
  section = Object.hasOwn(titles, location.hash.slice(1))
    ? location.hash.slice(1)
    : "solicitudes";
  document.querySelectorAll("nav a").forEach((link) => {
    if (link.hash === "#" + section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  $("heading").textContent = titles[section];
  document.title = titles[section] + " · SantaShield";
  $("report").hidden = true;
  Object.assign(filter, { page: 1, state: "", country: "", search: "" });
  chosen.clear();
}

function sectionRows() {
  if (section === "integridad") return audit.issues;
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
function render() {
  if (!audit) return;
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
        <span><small>${label}</small><strong>${number(count)}</strong></span></button>`;
      })
      .join("");
  }
  let heading, buttons;
  if (orders) {
    heading = "<h2>Solicitudes</h2>";
    buttons = action("create", "Nueva solicitud", "plus", "primary");
  } else if (dispatch) {
    heading = `<div><h2>Listos para envío · ${number(rows.length)}</h2>
      <p>El lote se arma desde la referencia. Se retienen los pedidos con diferencias.</p></div>`;
    buttons =
      action("trial", "Lote de ensayo", "star") +
      action("send", "Despachar", "truck", "primary");
  } else {
    heading = `<div><h2>Verificación de registros</h2>
      <p>${number(audit.matching)} de ${number(audit.expected)} coinciden con la referencia · ${number(audit.total)} en la tabla operativa</p></div>`;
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
    ${orders || dispatch ? `<select id="country" aria-label="Filtrar por país">${options([["", "Todos los países"], ...countries.map((c) => [c, c])], filter.country)}</select>` : ""}
    ${rows.some(selectable) ? '<span class="group push" id="selection"></span>' : '<span class="subtle push" id="results"></span>'}
    </div>`;
  $("toolbar").innerHTML =
    `<div class="tools">${heading}<div class="group">${buttons}</div></div>${orders || rows.length ? filters : ""}${section === "integridad" && session.admin ? '<div class="group subtle">Lote de ensayo · ' + trial.join(" / ") + " " + action("reset", "Reiniciar lote de ensayo", "", "link") + "</div>" : ""}`;
  renderRows();
}

function rowId(row) {
  return row.id_solicitud ?? row.id;
}
function currentRows() {
  const query = normalize(filter.search.trim());
  const filtered = sectionRows().filter((row) => {
    if (filter.state && row.estado_entrega !== filter.state) return false;
    if (filter.country && row.pais !== filter.country) return false;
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
  return { rows: filtered.slice(start, start + pageSize), total, pages, start };
}
function pill(text, kind) {
  return `<span class="status ${kind}">${escape(text)}</span>`;
}
function checkCell(id, available = true) {
  return `<td class="check">${available ? `<input type="checkbox" data-id="${escape(id)}" aria-label="Seleccionar ${escape(id)}" ${chosen.has(id) ? "checked" : ""}>` : ""}</td>`;
}
function diffCell(row, key) {
  const current = row[key];
  const partial = row.type === "modified";
  const entries = partial
    ? row.fields
    : ["nombre", "apellido", "regalo", "estado_entrega"];
  const value = current
    ? entries
        .map(
          (
            field,
          ) => `<div><small>${escape(Object.hasOwn(labels, field) ? labels[field] : field)}</small>
    <b>${escape(current[field] ?? "Sin dato")}</b></div>`,
        )
        .join("")
    : "Sin registro";
  return `<td class="comparison" data-label="${key === "actual" ? "Operativa" : "Referencia"}"><div class="diff ${key === "actual" ? "bad" : "good"}">${value}</div></td>`;
}
function renderRow(row) {
  const id = rowId(row),
    issue = issues.get(id);
  const code = `<td class="id">${escape(id)}</td>`;
  const open = `<tr class="${issue ? "problem" : chosen.has(id) ? "selected" : ""}">`;
  if (section === "integridad") {
    const kind = row.type === "unexpected" ? "Requiere revisión manual" : "";
    return (
      open +
      (session.admin ? checkCell(id, selectable(row)) : "") +
      code +
      `<td>${pill(incident[row.type], "alarm")}<small>${kind}</small></td>${diffCell(row, "actual")}${diffCell(row, "expected")}</tr>`
    );
  }
  const dispatch = section === "despacho";
  const status = statuses.find(([name]) => name === row.estado_entrega);
  const label = issue
    ? pill(incident[issue.type], "alarm")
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
function renderRows() {
  const { rows, total, pages, start } = currentRows();
  const orders = section === "solicitudes",
    dispatch = section === "despacho";
  const check = !orders && (dispatch || session.admin);
  const pageIds = rows.filter(selectable).map(rowId);
  const all = pageIds.length && pageIds.every((id) => chosen.has(id));
  const empty = sectionRows().length === 0;
  if ($("selection")) {
    $("selection").innerHTML =
      `<span class="subtle">${chosen.size} de 20 seleccionados</span>
      ${pageIds.length ? action("page", all ? "Quitar página" : "Seleccionar página", "", "link") : ""}
      ${chosen.size ? action("unselect", "Limpiar", "", "link") : ""}`;
  }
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
    const name = healthy
      ? "Sin diferencias"
      : empty && dispatch
        ? "Sin solicitudes listas para envío"
        : "Sin resultados";
    const help = healthy
      ? "Los registros activos se compararon campo por campo con la referencia protegida."
      : empty && dispatch
        ? "En Solicitudes, cambia un pedido a Listo para envío."
        : "Prueba con otro código, destinatario o país.";
    $("listing").innerHTML =
      `<div class="empty"><span class="tile all">${icon(healthy ? "shield" : dispatch ? "truck" : "search")}</span><h3>${name}</h3><p>${help}</p>
      ${!empty ? action("clear", "Limpiar filtros") : ""}</div>`;
  } else {
    const headers =
      section === "integridad"
        ? ["Código", "Incidente", "Tabla operativa", "Referencia protegida"]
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
      ${orders ? '<th aria-label="Acciones"></th>' : ""}</tr></thead><tbody>${rows.map(renderRow).join("")}</tbody></table>`;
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
  Object.assign(filter, { page: 1, search: "", country: "", state: "" });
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
  block.scrollIntoView({ block: "nearest" });
}
function listIds(label, ids) {
  return ids.length
    ? `<p><b>${label}</b> · ${ids.map(escape).join(", ")}</p>`
    : "";
}
function confirmBatch(dispatch) {
  const ids = Array.from(chosen);
  if (!ids.length || ids.length > 20) return;
  const explanation = dispatch
    ? "Se marcarán como enviados los pedidos válidos. Los que tengan diferencias quedarán retenidos."
    : "Se volverá a consultar la referencia y se restaurarán solo los pedidos seleccionados que aún tengan diferencias.";
  modal(
    dispatch ? "Despachar lote" : "Recuperar solicitudes",
    `<p>${explanation}</p>${listIds("Selección", ids)}`,
    dispatch ? "Confirmar despacho" : "Confirmar recuperación",
    () =>
      run(
        dispatch ? "Validando el lote…" : "Recuperando registros…",
        async () => {
          const start = performance.now();
          const result = await api(
            dispatch ? "/dispatch" : "/recover",
            "POST",
            { ids },
          );
          dialog.close();
          resetFilters();
          await load();
          if (dispatch) {
            const { sent, held, skipped } = result;
            const reasons = held
              .map(
                (h) => `<li><b>${escape(h.id)}</b> · ${escape(h.reason)}</li>`,
              )
              .join("");
            report(
              `Despacho · ${countLabel(sent.length, "enviado")} · ${countLabel(held.length, "retenido")} · ${countLabel(skipped.length, "omitido")}`,
              listIds(sent.length === 1 ? "Enviado" : "Enviados", sent) +
                listIds(
                  skipped.length === 1 ? "Omitido" : "Omitidos",
                  skipped,
                ) +
                (held.length
                  ? `<ul>${reasons}</ul><div class="group">${action("inspect", "Revisar integridad", "shield")}</div>`
                  : ""),
              held.length > 0,
            );
          } else {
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
            report(
              `Recuperación · ${countLabel(repaired.length, "reparado")} · ${countLabel(conflicts.length, "conflicto")}`,
              (evidence ? "<ul>" + evidence + "</ul>" : "") +
                listIds("Sin cambios", skipped) +
                listIds("Revisar otra vez", conflicts) +
                `<p>Recuperación y verificación en ${elapsed} s · ${countLabel(audit.matching, "registro coincidente", "registros coincidentes")} · ${countLabel(issues.size, "diferencia pendiente", "diferencias pendientes")}.</p>` +
                (audit.ready.length
                  ? `<div class="group">${action("dispatch", "Ir al despacho", "truck")}</div>`
                  : ""),
              issues.size > 0,
            );
          }
        },
      ),
  );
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
        dialog.close();
        resetFilters();
        await load();
        if (reset) {
          report(
            "Lote de ensayo reiniciado",
            "<p>Se restauraron los tres pedidos de prueba en ambas tablas.</p>",
          );
        } else {
          report(
            "Incidente simulado",
            `<p>Comprueba el despacho del lote de ensayo antes de recuperar los datos.</p>
          <div class="group">${action("trial-link", "Probar despacho", "truck", "primary")}</div>`,
            true,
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
      else if (new Set([...chosen, ...ids]).size > 20)
        notify("Puedes seleccionar hasta 20 pedidos por lote.");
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
  if (input.checked && chosen.size >= 20)
    notify("Puedes seleccionar hasta 20 pedidos por lote.");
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
  setupSection();
  window.addEventListener("hashchange", () => {
    if (dialog.open) dialog.close();
    setupSection();
    render();
    window.scrollTo(0, 0);
  });
  await run("Consultando solicitudes…", load);
}
start();
