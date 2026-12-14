import { api } from "./client.js";
import { places } from "./geografia.js";
import { createStage } from "./escena.js";
const flows = [
  [
    "La carta del jurado",
    "Elige el regalo de Camila",
    "Su carta original dice «Bicicleta». ¿Qué regalo quieres que llegue a Santiago?",
    "Autorizar cambio",
  ],
  [
    "Cambio autorizado",
    "Un nuevo deseo en Santiago",
    "La carta y su referencia coinciden. Ahora el Grinch cambiará un regalo y borrará otra carta.",
    "Simular incidente",
  ],
  [
    "Incidente detectado",
    "Dos cartas en riesgo",
    "En Santiago apareció carbón. Falta la carta de Río de Janeiro. ¿Qué pasará si intentamos enviar las tres?",
    "Despachar los 3 pedidos",
  ],
  [
    "Despacho selectivo",
    "El trineo sigue su viaje",
    "Nicolás conserva su envío a Rosario. Los otros dos pedidos quedaron retenidos.",
    "Recuperar y verificar",
  ],
  [
    "Integridad restablecida",
    "Dos pedidos listos para salir",
    "Las cartas de Camila y Leonardo están íntegras. Reintenta el lote completo para comprobar que Nicolás no reciba un duplicado.",
    "Reintentar los 3 pedidos",
  ],
  [
    "Misión cumplida",
    "Tres envíos, cero duplicados",
    "Camila, Leonardo y Nicolás ya tienen sus regalos en camino. Los tres pedidos están marcados como enviados.",
    "Repetir ensayo",
  ],
];
const notes = [
  "Gestión valida cada cambio y lo guarda en ambas tablas en una transacción.",
  "Gestión actualizó ambas copias. La función de ensayo solo puede modificar dos pedidos de la tabla operativa.",
  "Ensayo altera el primer pedido y retira el segundo. Recuperación compara ambas tablas y detecta las diferencias.",
  "Gestión verifica cada pedido antes de marcarlo como enviado. Retiene los que presentan diferencias.",
  "Recuperación restaura las dos cartas afectadas y las verifica. Solo puede escribir en la tabla operativa.",
  "Gestión recibe los mismos tres identificadores. Solo procesa los que siguen listos para envío.",
];

export function createMission({
  trial,
  session,
  execute,
  simulation,
  openCargo,
}) {
  const root = document.getElementById("ss-atlas");
  const q = (s) => root.querySelector(s);
  const tickets = [...document.querySelectorAll(".ticket")];

  const input = q("#ss-present"),
    select = q("#ss-place"),
    error = q("[role=alert]");
  const cities = places.map(([name, country, , x, y]) => [
    name,
    country,
    0,
    x,
    y,
  ]);
  const cityIndex = new Map(places.map((c, i) => [c[2], i]));
  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  let step = 0,
    orders,
    issues,
    atlas,
    locations = [],
    available = false,
    ready = [];
  function focus(index) {
    const dest = cities[index]?.[2] ? index : -1;
    select.value = String(dest);
    tickets.forEach((button, i) =>
      button.setAttribute(
        "aria-pressed",
        String(dest >= 0 && locations[i] === dest),
      ),
    );
    atlas.select(dest);
    updateCargoLabel();
  }
  function visit(i) {
    if (atlas) focus(i);
  }
  function showDetails() {
    const expanded = q("#ss-infra").hidden;
    q("#ss-infra").hidden = !expanded;
    q("#ss-demo").hidden = expanded;
    q(".aws").setAttribute("aria-expanded", String(expanded));
    q(".aws span").textContent = expanded ? "Ver lote" : "Ver AWS";
  }
  q(".aws").onclick = q(".back").onclick = showDetails;
  q(".home").onclick = () => visit(-1);
  select.onchange = () => visit(Number(select.value));
  tickets.forEach((el, i) => (el.onclick = () => visit(locations[i])));
  // La fase se reconstruye desde los pedidos. Recargar la página no envía ni restablece datos.
  function phase() {
    const [a, b, c] = trial.map(
      (id) => issues.get(id)?.expected || orders.get(id),
    );
    if (
      !a ||
      !b ||
      !c ||
      issues.has(trial[2]) ||
      a.ciudad !== "Santiago" ||
      b.ciudad !== "Rio de Janeiro" ||
      c.ciudad !== "Rosario" ||
      locations.some((i) => i < 0)
    )
      return -1;
    if (
      issues.size &&
      (issues.size !== 2 ||
        issues.get(trial[0])?.type !== "modified" ||
        orders.get(trial[0])?.regalo !== "Carbón" ||
        issues.get(trial[1])?.type !== "missing")
    )
      return -1;
    const sent = (r) => r.estado_entrega === "Enviado";
    const ready = (r) => r.estado_entrega === "Listo para envio";
    if ([a, b, c].every(sent)) return issues.size ? -1 : 5;
    if (!ready(a) || !ready(b) || (!ready(c) && !sent(c))) return -1;
    if (issues.has(trial[0]) || issues.has(trial[1])) return sent(c) ? 3 : 2;
    if (sent(c)) return 4;
    return a.regalo === "Bicicleta" ? 0 : 1;
  }
  function renderTickets() {
    tickets.forEach((el, k) => {
      const id = trial[k],
        row = orders.get(id),
        issue = issues.get(id),
        base = issue?.expected || row;
      const sent = row?.estado_entrega === "Enviado";
      el.dataset.code = issue ? "held" : "ok";
      el.querySelector(".row b").textContent =
        base?.nombre === "Nicolas"
          ? "Nicolás"
          : base?.nombre || "Sin referencia";
      el.querySelector(".town").textContent =
        cities[locations[k]]?.[0] || base?.ciudad || "Sin destino";
      el.querySelector(".object").textContent = row?.regalo || "Carta ausente";
      el.querySelector(".ticket-state").textContent = issue
        ? (step === 3 ? "Retenido · " : "Autorizado · ") +
          (base?.regalo || "Revisar")
        : sent
          ? "Enviado"
          : step === 1 && k === 0
            ? "Cambio autorizado"
            : base?.estado_entrega === "Listo para envio"
              ? "Listo para envío"
              : base?.estado_entrega || "Revisar";
    });
  }
  function sync(current, differences, audit) {
    const previous = atlas && Number(select.value);
    const previousStep = step;
    orders = current;
    issues = differences;
    ready = audit.ready;
    const reference = new Map(orders);
    for (const issue of audit.issues)
      if (issue.expected) reference.set(issue.id, issue.expected);
    for (const city of cities) city[2] = 0;
    const rows = Array.from(reference, ([id, row]) => {
      const city = cityIndex.get(row.ciudad) ?? -1;
      if (city !== -1) cities[city][2]++;
      return { id, city, alert: issues.has(id) };
    }).sort((a, b) => a.id.localeCompare(b.id));
    locations = trial.map((id) => rows.find((r) => r.id === id)?.city ?? -1);
    step = phase();
    available = step >= 0;
    const active = cities.filter((c) => c[2]);
    const countries = new Set(active.map((c) => c[1]));
    select.replaceChildren(new Option("Lote de ensayo", "-1"));
    for (const country of countries) {
      const group = document.createElement("optgroup");
      group.label = country;
      cities.forEach((c, i) => {
        if (c[1] === country && c[2])
          group.append(new Option(c[0] + " · " + c[2], String(i)));
      });
      select.append(group);
    }
    q(".dest label").textContent =
      countries.size + " países · " + active.length + " ciudades";
    const pending = cargo(-1);
    const sent = trial.filter(
      (id) => orders.get(id)?.estado_entrega === "Enviado",
    );
    const partial =
      !available &&
      !issues.size &&
      sent.length > 0 &&
      pending.length > 0 &&
      pending.length + sent.length === trial.length;
    const [caption, title, text, action] =
      flows[step] ||
      (partial
        ? [
            "Despacho parcial · Lote de ensayo",
            pending.length === 1
              ? "Queda un regalo por enviar"
              : "Quedan dos regalos por enviar",
            (sent.length === 1
              ? "Ya salió el pedido de "
              : "Ya salieron los pedidos de ") +
              sent.map((id) => orders.get(id).nombre).join(" y ") +
              ". Revisa la carga del trineo para completar el lote.",
            "Reiniciar lote de ensayo",
          ]
        : [
            "Revisión necesaria",
            "El lote de ensayo cambió",
            "Puedes seguir despachando desde el trineo o reiniciar los tres pedidos para volver al ensayo guiado.",
            "Reiniciar lote de ensayo",
          ]);
    q(".step").textContent =
      (available ? "0" + (step + 1) + " / 06 · " : "") + caption;
    q(".summary h2").textContent = title;
    q(".summary p").textContent = text;
    q(".next span").textContent = action;
    q(".edit").hidden = !session.admin || step !== 0;
    q(".next").hidden = !session.admin;
    q("#pending-cargo").hidden = !partial;
    q(".next").classList.toggle("secondary", partial);
    error.hidden = true;
    q("#mission-ops").hidden = session.admin || partial;
    if (!session.admin && !partial) {
      q(".step").textContent = "Operación del taller";
      q(".summary h2").textContent = "Control de entregas";
      q(".summary p").textContent =
        "Selecciona un destino y abre la carga del trineo para revisar los pedidos listos.";
    }
    q("#ss-function").textContent =
      notes[step] ||
      "Gestión verifica las cartas seleccionadas y omite las que ya salieron del taller.";
    q(".count b").textContent = fmt(audit.matching);
    q(".count span").textContent = " / " + fmt(audit.expected);
    const tree = audit.merkle;
    q("#verification").textContent =
      "Verificación " +
      new Date().toLocaleTimeString("es-EC") +
      " · " +
      issues.size +
      (issues.size === 1 ? " diferencia" : " diferencias") +
      (tree
        ? " · Estrella " +
          tree.root.slice(0, 8) +
          (tree.match ? " = " : " ≠ ") +
          tree.expectedRoot.slice(0, 8) +
          (tree.match ? " (raíces coinciden)" : " (raíces difieren)")
        : " · Estrella: verificación pendiente");
    q("canvas.sky").setAttribute(
      "aria-label",
      audit.matching +
        " cartas íntegras, " +
        issues.size +
        " diferencias. Globo con " +
        active.length +
        " destinos.",
    );
    renderTickets();
    atlas ??= createStage(q(".stage"), cities, visit);
    atlas.sync(rows, trial, step, audit.merkle);
    focus(
      previous != null && previousStep === step
        ? previous
        : step === 1 || step === 4
          ? locations[0]
          : step === 3
            ? locations[2]
            : -1,
    );
  }
  function run(change) {
    const label = [
      "Guardando regalo…",
      "Simulando incidente…",
      "Despachando…",
      "Recuperando…",
      "Reintentando…",
      "Restableciendo…",
    ][step];
    error.hidden = true;
    execute(label, change, step);
  }
  q(".next").onclick = () => {
    if (!session.admin) return;
    const [id] = trial;
    switch (step) {
      case 0: {
        const regalo = input.value.trim();
        if (
          !regalo ||
          ["bicicleta", "carbón", "carbon"].includes(regalo.toLowerCase())
        ) {
          error.textContent = "Elige un regalo distinto de bicicleta y carbón.";
          error.hidden = false;
          input.focus();
          return;
        }
        return run(() =>
          api("/orders/" + id, "PUT", { ...orders.get(id), regalo }),
        );
      }
      case 1:
        return simulation(false);
      case 2:
      case 4:
        return run(() => api("/dispatch", "POST", { ids: trial }));
      case 3:
        return run(() =>
          api("/recover", "POST", {
            ids: trial.slice(0, 2).filter((id) => issues.has(id)),
          }),
        );
      case -1:
      case 5:
        return simulation(true);
    }
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) q(".next").click();
  };

  function cargo(index) {
    return ready.filter((id) => {
      if (index === -1) return trial.includes(id);
      const order = issues.get(id)?.expected || orders.get(id);
      return cityIndex.get(order?.ciudad) === index;
    });
  }
  function updateCargoLabel() {
    const index = Number(select.value);
    const total = cargo(index).filter((id) => !issues.has(id)).length;
    q("#sleigh span").textContent = "Ver carga · " + total;
    q("#sleigh").setAttribute(
      "aria-label",
      "Ver carga del trineo · " +
        (cities[index]?.[0] || "Lote de ensayo") +
        " · " +
        total +
        " para enviar",
    );
  }
  function showCargo() {
    const routes = [
      { index: -1, name: "Lote de ensayo" },
      ...cities.flatMap(([name, , count], index) =>
        count ? [{ index, name }] : [],
      ),
    ];
    openCargo({ routes, index: Number(select.value), cargo, focus });
  }
  q("#sleigh").onclick = showCargo;
  q("#pending-cargo").onclick = () => {
    focus(-1);
    showCargo();
  };
  async function fly(sent) {
    const stops = new Map();
    for (const id of sent) {
      const order = orders.get(id);
      const index = cityIndex.get(order?.ciudad);
      if (
        index != null &&
        !issues.has(id) &&
        order.estado_entrega === "Enviado"
      )
        stops.set(index, id);
    }
    // El informe conserva el detalle del lote completo, incluso en rutas largas.
    for (const [index, id] of [...stops].slice(0, 3)) {
      focus(index);
      if (!(await atlas.fly(index, id))) break;
    }
  }
  return { sync, fly };
}
