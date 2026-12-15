// Detalles visuales sobre la interfaz que ya pinta app.js. Solo observa el
// DOM y añade efectos; no cambia datos ni flujo.

// Celebración: chispas al guardar, entregar, enviar o restaurar.
(() => {
  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
  const colors = ["#ffda8a", "#ffffff", "#91e8cc", "#ffad96", "#60c6f2"];

  function burst(x, y, count = 12) {
    if (quiet.matches) return;
    const frag = document.createDocumentFragment();
    const bits = [];
    for (let i = 0; i < count; i++) {
      const bit = document.createElement("span");
      bit.className = "spark-bit " + ["dot", "star", "strip"][i % 3];
      bit.style.left = x + "px";
      bit.style.top = y + "px";
      bit.style.background = colors[i % colors.length];
      frag.appendChild(bit);
      bits.push(bit);
    }
    document.body.appendChild(frag);
    for (let i = 0; i < bits.length; i++) {
      const bit = bits[i];
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const distance = 80 + Math.random() * 110;
      const dx = Math.cos(angle) * distance;
      const dy = Math.sin(angle) * distance - 30;
      const spin = (Math.random() - 0.5) * 540;
      bit
        .animate(
          [
            { transform: "translate(-50%, -50%) scale(0.4)", opacity: 1 },
            {
              transform: `translate(calc(-50% + ${dx * 0.75}px), calc(-50% + ${dy * 0.75}px)) scale(1.1) rotate(${spin / 2}deg)`,
              opacity: 1,
              offset: 0.55,
            },
            {
              transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 70}px)) scale(0.6) rotate(${spin}deg)`,
              opacity: 0,
            },
          ],
          {
            duration: 950 + Math.random() * 450,
            easing: "cubic-bezier(0.23, 1, 0.32, 1)",
          },
        )
        .finished.then(() => bit.remove(), () => bit.remove());
    }
  }

  const start = () => {
    const toast = document.getElementById("toast");
    if (!toast) return;
    let last = "";
    new MutationObserver(() => {
      if (toast.hidden) {
        last = "";
        return;
      }
      if (toast.classList.contains("leaving")) return;
      const text = toast.textContent;
      if (text === last) return;
      last = text;
      if (
        toast.classList.contains("ok") &&
        /guardada|entrega confirmada|enviad|restaurad/i.test(text)
      ) {
        requestAnimationFrame(() => {
          const r = toast.getBoundingClientRect();
          burst(r.left + r.width / 2, r.top + r.height / 2 - 10);
        });
      }
    }).observe(toast, {
      attributes: true,
      childList: true,
      attributeFilter: ["hidden", "class"],
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();

// Toda la fila responde al clic: abre el pedido (lápiz u ojo) o, si la fila
// solo tiene casilla, la marca. Reutiliza los mismos botones de app.js.
(() => {
  const start = () => {
    const listing = document.getElementById("listing");
    if (!listing) return;
    listing.addEventListener("click", (event) => {
      if (event.target.closest("button, a, input, label, select, textarea")) return;
      if (String(window.getSelection?.() || "").trim()) return;
      const row = event.target.closest("tbody tr");
      if (!row || row.classList.contains("group-row")) return;
      const target =
        row.querySelector("td.edit button:not(:disabled)") ||
        row.querySelector('td.check input[type="checkbox"]:not(:disabled)');
      target?.click();
    });
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();

// Sabotaje: al confirmar "Simular incidente", un saboteador verde original
// rompe una carta y lanza carbón. Solo decora; no bloquea clics ni cambia datos.
(() => {
  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
  const canPopover = typeof HTMLElement.prototype.showPopover === "function";
  let stage = null;
  let playing = false;

  const letter = `<svg viewBox="0 0 48 34"><rect x="1" y="1" width="46" height="32" rx="3" fill="#fff6e3" stroke="#d9c39a" stroke-width="2"/><path d="M2 3 24 20 46 3" fill="none" stroke="#d9c39a" stroke-width="2"/><circle cx="24" cy="20" r="5" fill="#d8413a"/></svg>`;

  function build() {
    stage = document.createElement("div");
    stage.className = "saboteur-stage";
    stage.setAttribute("aria-hidden", "true");
    if (canPopover) stage.popover = "manual";
    stage.innerHTML = `
      <div class="sab-vignette"></div>
      <div class="sab-impact"><span></span><span></span><span></span></div>
      <div class="sab">
        <div class="sab-bubble">¡Je, je, je!</div>
        <svg class="sab-body" viewBox="0 0 160 210">
          <path d="M118 152q24-12 26-40" fill="none" stroke="#2f6b2a" stroke-width="17" stroke-linecap="round"/>
          <path d="M30 212q-2-72 50-84 52 12 50 84Z" fill="#2f6b2a"/>
          <path d="M80 128q52 12 50 84H98q2-50-18-84Z" fill="#245722"/>
          <path d="M96 146l12 42-15 3-8-41Z" fill="#7b3fa0"/>
          <path d="M98 160l9-2m-5 14 9-2" stroke="#f08a3c" stroke-width="4"/>
          <path d="M46 134q34 20 68 0l2 13q-36 20-72 0Z" fill="#7b3fa0"/>
          <path d="M60 141l3 13m15-9 1 14m15-14-1 14m14-18-4 13" stroke="#f08a3c" stroke-width="5"/>
          <path d="M40 80 4 58l34 40Z" fill="#6fae3a"/>
          <path d="M120 80l36-22-34 40Z" fill="#6fae3a"/>
          <ellipse cx="80" cy="90" rx="44" ry="41" fill="#7cbf43"/>
          <path d="M80 131q38-4 43-40-7 33-43 40Z" fill="#5f9e33"/>
          <path d="M53 74l21 8m33-8-21 8" stroke="#1d3a12" stroke-width="6" stroke-linecap="round"/>
          <path d="M54 88q10-9 20 2-10 6-20-2Zm52 0q-10-9-20 2 10 6 20-2Z" fill="#fff"/>
          <circle cx="68" cy="89" r="3.6" fill="#1b1b1b"/>
          <circle cx="92" cy="89" r="3.6" fill="#1b1b1b"/>
          <ellipse cx="80" cy="101" rx="6" ry="4" fill="#5f9e33"/>
          <path d="M55 108q25 22 50 0-25 10-50 0Z" fill="#3a1414"/>
          <path d="M65 111l4 6 4-5Zm22 1 4 5 4-6Z" fill="#fff"/>
          <path d="M38 72q2-42 42-44 40 2 42 44-42-12-84 0Z" fill="#3b2a4d"/>
          <path d="M36 68q44-14 88 0v10q-44-14-88 0Z" fill="#5a4372"/>
          <circle cx="80" cy="27" r="9" fill="#e8e2f0"/>
          <circle cx="144" cy="108" r="10" fill="#7cbf43"/>
        </svg>
        <div class="sab-item sab-letter">${letter}</div>
        <div class="sab-item sab-half sab-half-l">${letter}</div>
        <div class="sab-item sab-half sab-half-r">${letter}</div>
        <div class="sab-item sab-puff"></div>
        <div class="sab-item sab-coal"><svg viewBox="0 0 40 34"><path d="M6 20 3 11l9-8 12 1 11 6 2 12-8 9-14 1Z" fill="#232527"/><path d="M12 6l11 1 9 5-6 4-11-3Z" fill="#3b3f43"/><path d="M17 22q4-5 8 0-4 3-8 0Z" fill="#ff7a2f"/></svg></div>
      </div>`;
    document.body.appendChild(stage);
  }

  function play(targets = []) {
    if (playing || quiet.matches) return;
    playing = true;
    if (!stage) build();
    stage.classList.add("on");
    if (canPopover) {
      try {
        // Si el diálogo modal sigue abierto, el popover queda por encima de él.
        if (stage.matches(":popover-open")) stage.hidePopover();
        stage.showPopover();
      } catch {}
    }
    const $ = (selector) => stage.querySelector(selector);
    const total = 2400;
    const opts = (extra = {}) => ({ duration: total, fill: "both", easing: "linear", ...extra });

    // Punto de impacto: centro de la pantalla, algo por encima de la mitad.
    const coal = $(".sab-coal");
    // Mide la mano con el personaje ya asomado, no escondido bajo la pantalla.
    const body = $(".sab");
    body.style.transform = "none";
    const from = coal.getBoundingClientRect();
    body.style.transform = "";
    const points = Array.isArray(targets) ? targets.filter(Boolean).map(el => el.getBoundingClientRect()) : [];
    const x = points.length ? points[0].left + points[0].width / 2 : window.innerWidth / 2;
    const y = points.length ? points[0].top + points[0].height / 2 : window.innerHeight * .4;
    const tx = x - (from.left + from.width / 2);
    coal.style.filter = points.length ? "drop-shadow(0 0 12px #9bff48)" : "";
    const ty = y - (from.top + from.height / 2);
    const impact = $(".sab-impact");
    impact.style.left = x + "px";
    impact.style.top = y + "px";

    const ease = "cubic-bezier(0.23, 1, 0.32, 1)";
    const anims = [
      $(".sab").animate(
        [
          { transform: "translateX(-180%) rotate(-10deg)", offset: 0 },
          { transform: "translateY(0) rotate(-3deg)", offset: 0.15, easing: ease },
          { transform: "translateY(0) rotate(2deg)", offset: 0.4 },
          { transform: "translateY(0) rotate(-2deg)", offset: 0.55 },
          { transform: "translateY(-4%) rotate(4deg)", offset: 0.7 },
          { transform: "translateY(0) rotate(-4deg)", offset: 0.76 },
          { transform: "translateY(-4%) rotate(4deg)", offset: 0.82 },
          { transform: "translateY(0) rotate(0deg)", offset: 0.88 },
          { transform: "translateX(-180%) rotate(8deg)", offset: 1 },
        ],
        opts(),
      ),
      $(".sab-letter").animate(
        [
          { opacity: 0, transform: "scale(.4)", offset: 0.08 },
          { opacity: 1, transform: "scale(1) rotate(-8deg)", offset: 0.14 },
          { opacity: 1, transform: "scale(1) rotate(6deg)", offset: 0.3 },
          { opacity: 0, transform: "scale(1)", offset: 0.31 },
        ],
        opts(),
      ),
      ...[
        [".sab-half-l", -46, -30],
        [".sab-half-r", 40, -36],
      ].map(([sel, dx, rot]) =>
        $(sel).animate(
          [
            { opacity: 0, transform: "none", offset: 0.3 },
            { opacity: 1, transform: "none", offset: 0.31 },
            {
              opacity: 0,
              transform: `translate(${dx}px, 34px) rotate(${rot}deg)`,
              offset: 0.48,
              easing: ease,
            },
          ],
          opts(),
        ),
      ),
      $(".sab-puff").animate(
        [
          { opacity: 0, transform: "scale(.3)", offset: 0.44 },
          { opacity: 0.85, transform: "scale(1.1)", offset: 0.48 },
          { opacity: 0, transform: "scale(1.8)", offset: 0.58 },
        ],
        opts(),
      ),
      coal.animate(
        [
          { opacity: 0, transform: "scale(0)", offset: 0.46 },
          { opacity: 1, transform: "scale(1.15)", offset: 0.5 },
          { opacity: 1, transform: "translate(0, 6px) scale(1)", offset: 0.56 },
          {
            opacity: 1,
            transform: `translate(${tx * 0.5}px, ${ty * 0.5 - 140}px) rotate(260deg) scale(1.3)`,
            offset: 0.64,
          },
          {
            opacity: 1,
            transform: `translate(${tx}px, ${ty}px) rotate(540deg) scale(1.5)`,
            offset: 0.71,
          },
          { opacity: 0, transform: `translate(${tx}px, ${ty}px) scale(2.4)`, offset: 0.74 },
        ],
        opts(),
      ),
      impact.animate(
        [
          { opacity: 0, transform: "translate(-50%, -50%) scale(.2)", offset: 0.7 },
          { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: 0.74, easing: ease },
          { opacity: 0, transform: "translate(-50%, -50%) scale(1.6)", offset: 0.92 },
        ],
        opts(),
      ),
      $(".sab-vignette").animate(
        [
          { opacity: 0, offset: 0.68 },
          { opacity: 1, offset: 0.74 },
          { opacity: 0, offset: 0.96 },
        ],
        opts(),
      ),
      $(".sab-bubble").animate(
        [
          { opacity: 0, transform: "translate(-50%, 8px) scale(.6)", offset: 0.66 },
          { opacity: 1, transform: "translate(-50%, 0) scale(1)", offset: 0.72, easing: ease },
          { opacity: 1, transform: "translate(-50%, 0) scale(1)", offset: 0.86 },
          { opacity: 0, transform: "translate(-50%, -6px) scale(.9)", offset: 0.92 },
        ],
        opts(),
      ),
    ];
    const sparks = [];
    for (const rect of points) {
      for (let k = 0; k < 9; k++) {
        const spark = document.createElement("i");
        spark.className = "sab-spark";
        stage.append(spark);
        sparks.push(spark);
        const dx = rect.left + rect.width / 2;
        const dy = rect.top + rect.height / 2;
        const startX = from.left + from.width / 2;
        const startY = from.top + from.height / 2;
        anims.push(spark.animate([
          {transform: `translate(${startX}px,${startY}px)`, opacity: 0},
          {transform: `translate(${(startX+dx)/2}px,${(startY+dy)/2-115+k*2}px)`, opacity: 1, offset:.45},
          {transform: `translate(${dx}px,${dy}px)`, opacity: 1, offset:.82},
          {transform: `translate(${dx+Math.sin(k*3)*38}px,${dy+Math.cos(k*3)*38}px) scale(.1)`, opacity:0}
        ], opts({delay:1170+k*17,duration:650})));
      }
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(safety);
      sparks.forEach(s => s.remove());
      anims.forEach((a) => a.cancel());
      stage.classList.remove("on");
      if (canPopover) {
        try {
          stage.hidePopover();
        } catch {}
      }
      playing = false;
    };
    // Si el navegador frena las animaciones (pestaña oculta), se cierra igual.
    const safety = setTimeout(finish, total + 400);
    Promise.allSettled(anims.map((a) => a.finished)).then(finish);
  }

  window.SantaShieldSabotaje = play;
})();

// La carta a Santa: al guardar una solicitud, la carta se escribe, se cierra en
// un sobre y vuela hasta el árbol de la cabecera. Solo se lanza cuando el
// servidor ya confirmó el guardado (evento santashield:carta de app.js).
(() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let busy = false;
  const ease = "cubic-bezier(0.23, 1, 0.32, 1)";
  const text = (value) => (value === null || value === undefined ? "" : String(value));

  function el(tag, cls, content) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function treePoint() {
    const stage = document.querySelector("#ss-atlas .stage");
    if (!stage) return null;
    const r = stage.getBoundingClientRect();
    if (r.bottom < 40 || r.top > innerHeight) return null;
    const isCompact = Boolean(stage.closest("#desk.compact"));
    return {
      x:
        r.left +
        r.width * (isCompact ? (r.width <= 550 ? 0.57 : 0.53) : 0.234),
      y: r.top + r.height * 0.5,
    };
  }

  async function play({ order, nueva }) {
    if (calm.matches || busy || !order) return;
    busy = true;
    const finish = () => {
      layer.remove();
      busy = false;
    };
    const layer = el("div", "carta-layer");
    layer.setAttribute("aria-hidden", "true");
    const letter = el("div", "carta");
    const paper = el("div", "carta-papel");
    const gift =
      text(order.regalo) + (Number(order.cantidad) > 1 ? " ×" + order.cantidad : "");
    const lines = [
      el("p", "carta-saludo", "Querido Santa:"),
      el("p", "", nueva ? "Este año me porté bien y quiero" : "Cambié mi carta. Ahora quiero"),
      el("p", "carta-regalo", gift || "un regalo sorpresa"),
      el(
        "p",
        "carta-firma",
        "— " + [text(order.nombre), text(order.ciudad)].filter(Boolean).join(", "),
      ),
    ];
    lines.forEach((line, i) => {
      line.style.setProperty("--i", i);
      paper.append(line);
    });
    paper.append(el("span", "carta-id", text(order.id_solicitud)));
    const envelope = el("div", "carta-sobre");
    envelope.append(el("span", "carta-solapa"), el("span", "carta-lacre", "★"));
    letter.append(envelope, paper);
    const stamp = el("div", "carta-recibida", "Recibida en el Polo Norte");
    const ring = el("div", "carta-anillo");
    layer.append(letter, ring, stamp);
    document.body.append(layer);
    const safety = setTimeout(finish, 7000);

    try {
      // 1. Aparece la carta y se escribe línea a línea.
      await letter.animate(
        [
          { opacity: 0, transform: "translate(-50%, -40%) scale(0.86) rotate(-3deg)" },
          { opacity: 1, transform: "translate(-50%, -50%) scale(1) rotate(-1.5deg)" },
        ],
        { duration: 420, easing: ease, fill: "forwards" },
      ).finished;
      await Promise.all(
        lines.map(
          (line, i) =>
            line.animate(
              [
                { clipPath: "inset(0 100% 0 0)", opacity: 0.3 },
                { clipPath: "inset(0 0 0 0)", opacity: 1 },
              ],
              { duration: 300, delay: i * 190, easing: "ease-out", fill: "forwards" },
            ).finished,
        ),
      );
      if (!treePoint()) window.scrollTo({ top: 0, behavior: "smooth" });
      await new Promise((r) => setTimeout(r, 420));

      // 2. La carta entra en el sobre y se sella.
      paper.animate(
        [
          { transform: "translateY(0) scale(1)", opacity: 1 },
          { transform: "translateY(26%) scale(0.92, 0.4)", opacity: 0 },
        ],
        { duration: 380, easing: "ease-in", fill: "forwards" },
      );
      await envelope.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 260,
        delay: 120,
        fill: "forwards",
      }).finished;
      envelope
        .querySelector(".carta-solapa")
        .animate([{ transform: "rotateX(180deg)" }, { transform: "rotateX(0deg)" }], {
          duration: 260,
          easing: ease,
          fill: "forwards",
        });
      await envelope
        .querySelector(".carta-lacre")
        .animate(
          [
            { transform: "translate(-50%, -50%) scale(0)", opacity: 0 },
            { transform: "translate(-50%, -50%) scale(1.25)", opacity: 1, offset: 0.7 },
            { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
          ],
          { duration: 300, delay: 180, easing: ease, fill: "forwards" },
        ).finished;

      // 3. El sobre vuela hasta el árbol.
      const target = treePoint() || { x: innerWidth / 2, y: 90 };
      const box = letter.getBoundingClientRect();
      const dx = target.x - (box.left + box.width / 2);
      const dy = target.y - (box.top + box.height / 2);
      await letter.animate(
        [
          { transform: "translate(-50%, -50%) scale(1) rotate(-1.5deg)", opacity: 1 },
          {
            transform: `translate(calc(-50% + ${dx * 0.45}px), calc(-50% + ${dy * 0.35 - 90}px)) scale(0.55) rotate(8deg)`,
            opacity: 1,
            offset: 0.5,
          },
          {
            transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.08) rotate(18deg)`,
            opacity: 0.2,
          },
        ],
        { duration: 820, easing: "cubic-bezier(0.55, 0, 0.45, 1)", fill: "forwards" },
      ).finished;

      // 4. El árbol la recibe.
      ring.style.left = stamp.style.left = target.x + "px";
      ring.style.top = target.y + "px";
      stamp.style.top = target.y + 34 + "px";
      ring.animate(
        [
          { transform: "translate(-50%, -50%) scale(0.2)", opacity: 1 },
          { transform: "translate(-50%, -50%) scale(2.6)", opacity: 0 },
        ],
        { duration: 700, easing: "ease-out", fill: "forwards" },
      );
      await stamp.animate(
        [
          { opacity: 0, transform: "translate(-50%, 6px) scale(0.9)" },
          { opacity: 1, transform: "translate(-50%, 0) scale(1)", offset: 0.2 },
          { opacity: 1, transform: "translate(-50%, 0) scale(1)", offset: 0.8 },
          { opacity: 0, transform: "translate(-50%, -4px) scale(1)" },
        ],
        { duration: 1500, easing: "ease-out", fill: "forwards" },
      ).finished;
    } catch {
      // Una animación cancelada no debe dejar la capa en pantalla.
    }
    clearTimeout(safety);
    finish();
  }

  window.SantaShieldCarta = play;
})();

// Control de regalos: antes del vuelo del trineo, cada pedido del lote cruza
// el arco de SantaShield. Los que coinciden con la referencia suben al trineo;
// los alterados reciben el sello RETENIDO y caen como carbón. Solo se lanza con
// la respuesta real del servidor (app.js → animateDispatch).
(() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const ease = "cubic-bezier(0.23, 1, 0.32, 1)";
  const shield =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5Zm-4 10 3 3 5-6"/></svg>';
  const el = (tag, cls, content) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function control(items) {
    if (calm.matches || !items?.length) return;
    const shown = items.slice(0, 6);
    const extra = items.length - shown.length;
    const layer = el("div", "control-layer");
    layer.setAttribute("aria-hidden", "true");
    const card = el("div", "control-card");
    const head = el("div", "control-head");
    head.append(
      el("small", "", "Control de regalos"),
      el("b", "", "El servidor compara cada pedido con la referencia"),
    );
    const track = el("div", "control-track");
    const belt = el("div", "control-belt");
    const gate = el("div", "control-gate");
    gate.innerHTML = shield + '<span class="control-beam"></span>';
    const sled = el("div", "control-sled", "🛷");
    track.append(belt, gate, sled);
    const reasons = el("ul", "control-reasons");
    const result = el("p", "control-result");
    card.append(head, track, reasons, result);
    layer.append(card);
    document.body.append(layer);
    const safety = setTimeout(() => layer.remove(), 9000 + shown.length * 500);
    try {
      await card.animate(
        [
          { opacity: 0, transform: "translate(-50%, -46%) scale(0.96)" },
          { opacity: 1, transform: "translate(-50%, -50%) scale(1)" },
        ],
        { duration: 320, easing: ease, fill: "forwards" },
      ).finished;
      const width = track.clientWidth;
      const size = width < 420 ? 38 : 48;
      const start = -size;
      const gateX = width / 2 - size / 2;
      const end = width - size - 8;
      let fallen = 0;
      const runs = shown.map(async (item, i) => {
        const box = el("div", "control-box" + (item.ok ? "" : " bad"));
        box.append(el("span", "control-code", item.id));
        box.style.width = box.style.height = size + "px";
        track.append(box);
        await wait(i * 320);
        await box.animate(
          [{ transform: `translateX(${start}px)` }, { transform: `translateX(${gateX}px)` }],
          { duration: 460, easing: "cubic-bezier(0.33, 0, 0.2, 1)", fill: "forwards" },
        ).finished;
        gate.classList.remove("ok", "bad");
        void gate.offsetWidth;
        gate.classList.add(item.ok ? "ok" : "bad");
        if (item.ok) {
          box.classList.add("pass");
          await box.animate(
            [
              { transform: `translateX(${gateX}px)`, opacity: 1 },
              { transform: `translateX(${end}px) translateY(-6px) scale(0.7)`, opacity: 0.15 },
            ],
            { duration: 420, delay: 110, easing: "ease-in", fill: "forwards" },
          ).finished;
          sled.animate(
            [{ transform: "translateY(-50%) scale(1)" }, { transform: "translateY(-50%) scale(1.2)" }, { transform: "translateY(-50%) scale(1)" }],
            { duration: 220, easing: ease },
          );
        } else {
          box.classList.add("held");
          // Cada retenido cae a la izquierda del arco, sin taparse con el anterior.
          const dropX = gateX - 18 - fallen * (size + 10);
          fallen += 1;
          box.append(el("span", "control-stamp", "RETENIDO"));
          const line = el("li");
          line.append(el("b", "", item.id), document.createTextNode(" · " + item.reason));
          reasons.append(line);
          line.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], {
            duration: 220,
            fill: "forwards",
          });
          await box.animate(
            [
              { transform: `translateX(${gateX}px)` },
              { transform: `translateX(${gateX}px) translateY(-8px) rotate(-6deg)`, offset: 0.3 },
              { transform: `translateX(${dropX}px) translateY(${size + 10}px) rotate(${fallen % 2 ? 14 : -10}deg)` },
            ],
            { duration: 480, delay: 150, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" },
          ).finished;
        }
      });
      await Promise.all(runs);
      const ok = items.filter((item) => item.ok).length;
      const bad = items.length - ok;
      result.textContent =
        `${ok} ${ok === 1 ? "sale" : "salen"} en el trineo · ${bad} ${bad === 1 ? "retenido" : "retenidos"}` +
        (extra > 0 ? ` · ${extra} más en el informe` : "");
      result.classList.toggle("bad", bad > 0);
      result.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: "forwards" });
      await wait(reasons.children.length ? 950 : 620);
      await card.animate([{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, -54%) scale(0.98)" }], {
        duration: 280,
        easing: "ease-in",
        fill: "forwards",
      }).finished;
    } catch {
      // Si algo falla, el despacho sigue: solo se pierde la animación.
    }
    clearTimeout(safety);
    layer.remove();
  }

  window.SantaShieldControl = control;
})();

// Una escena por estado guardado: Pendiente es la carta; En preparación, el
// taller envuelve el regalo; Listo para envío, el regalo etiquetado sube al
// trineo; Entregado, llega a la puerta de su casa.
(() => {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const ease = "cubic-bezier(0.23, 1, 0.32, 1)";
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const text = (v) => (v === null || v === undefined ? "" : String(v));
  let busy = false;
  const el = (tag, cls, content) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const anim = (node, frames, options) =>
    node.animate(frames, { fill: "forwards", easing: ease, ...options }).finished;

  function gift(order) {
    return text(order.regalo) + (Number(order.cantidad) > 1 ? " ×" + order.cantidad : "");
  }
  function box(wrapped) {
    const caja = el("div", "caja" + (wrapped ? " envuelta" : ""));
    caja.append(
      el("span", "caja-base"),
      el("span", "caja-papel"),
      el("span", "caja-tapa"),
      el("span", "caja-lazo"),
    );
    return caja;
  }
  function scene(cap, title, foot) {
    const layer = el("div", "escena-layer");
    layer.setAttribute("aria-hidden", "true");
    const card = el("div", "escena-card");
    const head = el("div", "escena-head");
    head.append(el("small", "", cap), el("b", "", title));
    const stage = el("div", "escena-stage");
    const pie = el("p", "escena-pie", foot);
    const sello = el("span", "escena-sello");
    card.append(head, stage, pie, sello);
    layer.append(card);
    document.body.append(layer);
    return { layer, card, stage, sello };
  }
  async function open(card) {
    await anim(card, [
      { opacity: 0, transform: "translate(-50%, -46%) scale(0.95)" },
      { opacity: 1, transform: "translate(-50%, -50%) scale(1)" },
    ], { duration: 320 });
  }
  async function close(card) {
    await anim(card, [{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, -54%) scale(0.98)" }], {
      duration: 280,
      easing: "ease-in",
    });
  }
  async function stamp(sello, label) {
    sello.textContent = label;
    await anim(sello, [
      { opacity: 0, transform: "rotate(-12deg) scale(1.8)" },
      { opacity: 1, transform: "rotate(-8deg) scale(1)" },
    ], { duration: 320 });
  }

  // En preparación: el regalo entra en la caja y el taller la envuelve.
  async function workshop(order) {
    const { layer, card, stage, sello } = scene(
      "En preparación",
      "El taller envuelve el regalo",
      `${gift(order)} para ${text(order.nombre)} · ${text(order.ciudad)}`,
    );
    const gears = [el("span", "engranaje g1", "⚙"), el("span", "engranaje g2", "⚙")];
    const caja = box(false);
    const etiqueta = el("span", "caja-etiqueta", gift(order));
    stage.append(...gears, caja, etiqueta);
    gears.forEach((g, i) =>
      g.animate([{ transform: "rotate(0)" }, { transform: `rotate(${i ? -360 : 360}deg)` }], {
        duration: 2400,
        iterations: Infinity,
      }),
    );
    await open(card);
    await anim(etiqueta, [
      { opacity: 0, transform: "translate(-50%, -70px)" },
      { opacity: 1, transform: "translate(-50%, -34px)", offset: 0.45 },
      { opacity: 0, transform: "translate(-50%, 10px) scale(0.6)" },
    ], { duration: 760, easing: "ease-in" });
    await anim(caja.querySelector(".caja-papel"), [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
      duration: 420,
    });
    await anim(caja.querySelector(".caja-tapa"), [
      { opacity: 0, transform: "translateY(-60px)" },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 360, easing: "cubic-bezier(0.5, 0, 0.75, 0)" });
    caja.animate([{ transform: "scale(1, 1)" }, { transform: "scale(1.08, 0.92)" }, { transform: "scale(1)" }], {
      duration: 240,
    });
    await anim(caja.querySelector(".caja-lazo"), [
      { transform: "translateX(-50%) scale(0)" },
      { transform: "translateX(-50%) scale(1.3)", offset: 0.7 },
      { transform: "translateX(-50%) scale(1)" },
    ], { duration: 340 });
    await stamp(sello, "En el taller");
    await wait(1000);
    await close(card);
    layer.remove();
  }

  // Listo para envío: el regalo envuelto recibe su etiqueta y sube al trineo.
  async function ready(order) {
    const { layer, card, stage, sello } = scene(
      "Listo para envío",
      `Etiquetado para ${text(order.ciudad)}`,
      `${gift(order)} para ${text(order.nombre)}`,
    );
    const caja = box(true);
    const tag = el("span", "caja-destino", "→ " + text(order.ciudad));
    caja.append(tag);
    stage.append(caja);
    await open(card);
    await anim(tag, [
      { opacity: 0, transform: "rotate(-40deg) scale(0.6)" },
      { opacity: 1, transform: "rotate(12deg) scale(1)", offset: 0.6 },
      { opacity: 1, transform: "rotate(-6deg) scale(1)" },
    ], { duration: 620 });
    await stamp(sello, "Listo para el trineo");
    await wait(650);
    const sled = document.querySelector("#sleigh");
    const sr = sled?.getBoundingClientRect();
    const visible = sr && sr.bottom > 30 && sr.top < innerHeight && sr.width > 0;
    const from = caja.getBoundingClientRect();
    const fly = caja.cloneNode(true);
    fly.classList.add("caja-vuelo");
    Object.assign(fly.style, { left: from.left + "px", top: from.top + "px" });
    layer.append(fly);
    caja.style.visibility = "hidden";
    close(card);
    const tx = visible ? sr.left + sr.width / 2 - (from.left + from.width / 2) : 0;
    const ty = visible ? sr.top + sr.height / 2 - (from.top + from.height / 2) : -from.top + 40;
    await anim(fly, [
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
      { transform: `translate(${tx * 0.5}px, ${ty * 0.5 - 70}px) scale(0.7) rotate(-8deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${tx}px, ${ty}px) scale(0.2) rotate(10deg)`, opacity: 0.3 },
    ], { duration: 820, easing: "cubic-bezier(0.55, 0, 0.45, 1)" });
    if (visible)
      sled.animate([{ filter: "drop-shadow(0 0 0 #ffda8a)" }, { filter: "drop-shadow(0 0 18px #ffda8a)" }, { filter: "none" }], {
        duration: 700,
      });
    await wait(300);
    layer.remove();
  }

  // Entregado: el regalo llega a la puerta y la casa enciende su ventana.
  async function delivered(order) {
    const { layer, card, stage, sello } = scene(
      "Entregado",
      `${gift(order)} llegó a ${text(order.ciudad)}`,
      `Entrega confirmada para ${text(order.nombre)}`,
    );
    const casa = el("div", "casa");
    casa.append(
      el("span", "casa-humo"),
      el("span", "casa-chimenea"),
      el("span", "casa-techo"),
      el("span", "casa-muro"),
      el("span", "casa-ventana"),
      el("span", "casa-puerta"),
    );
    const caja = box(true);
    caja.classList.add("caja-entrega");
    stage.append(casa, caja);
    casa
      .querySelector(".casa-humo")
      .animate([{ opacity: 0.7, transform: "translateY(0) scale(0.6)" }, { opacity: 0, transform: "translateY(-30px) scale(1.4)" }], {
        duration: 1400,
        iterations: Infinity,
      });
    await open(card);
    await anim(caja, [
      { opacity: 0, transform: "translateY(-120px) scale(0.8)" },
      { opacity: 1, transform: "translateY(0) scale(1)", offset: 0.7 },
      { opacity: 1, transform: "translateY(-12px)", offset: 0.85 },
      { opacity: 1, transform: "translateY(0)" },
    ], { duration: 900, easing: "ease-in" });
    await anim(casa.querySelector(".casa-ventana"), [
      { background: "#173a48", boxShadow: "none" },
      { background: "#ffd98a", boxShadow: "0 0 22px #ffd98acc" },
    ], { duration: 420 });
    await stamp(sello, "✓ Entregado");
    await wait(1100);
    await close(card);
    layer.remove();
  }

  async function route({ order, nueva } = {}) {
    if (!order) return;
    const state = order.estado_entrega;
    const letter = state === "Pendiente" || !state;
    if (letter) return window.SantaShieldCarta?.({ order, nueva });
    if (calm.matches || busy) return;
    busy = true;
    const guard = setTimeout(() => {
      document.querySelectorAll(".escena-layer").forEach((n) => n.remove());
      busy = false;
    }, 8000);
    try {
      if (state === "En preparacion") await workshop(order);
      else if (state === "Listo para envio") await ready(order);
      else if (state === "Entregado") await delivered(order);
    } catch {
      document.querySelectorAll(".escena-layer").forEach((n) => n.remove());
    }
    clearTimeout(guard);
    busy = false;
  }

  // No interrumpir con overlays largos en ediciones rutinarias; las funciones
  // siguen disponibles si se invocan manualmente.
  window.SantaShieldEscena = route;
})();
