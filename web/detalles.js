// Detalles visuales sobre la interfaz que ya pinta app.js. Solo observa el
// DOM y añade efectos; no cambia datos ni flujo.

// Celebración: chispas al guardar, entregar, enviar o restaurar.
(() => {
  const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
  const colors = ["#ffda8a", "#ffffff", "#91e8cc", "#ffad96", "#60c6f2"];

  function burst(x, y, count = 26) {
    if (quiet.matches) return;
    for (let i = 0; i < count; i++) {
      const bit = document.createElement("span");
      bit.className = "spark-bit " + ["dot", "star", "strip"][i % 3];
      bit.style.left = x + "px";
      bit.style.top = y + "px";
      bit.style.background = colors[i % colors.length];
      document.body.appendChild(bit);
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
            duration: 1000 + Math.random() * 500,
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

  function play() {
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
    const total = 3400;
    const opts = (extra = {}) => ({ duration: total, fill: "both", easing: "linear", ...extra });

    // Punto de impacto: centro de la pantalla, algo por encima de la mitad.
    const coal = $(".sab-coal");
    // Mide la mano con el personaje ya asomado, no escondido bajo la pantalla.
    const body = $(".sab");
    body.style.transform = "none";
    const from = coal.getBoundingClientRect();
    body.style.transform = "";
    const tx = window.innerWidth / 2 - (from.left + from.width / 2);
    const ty = window.innerHeight * 0.4 - (from.top + from.height / 2);
    const impact = $(".sab-impact");
    impact.style.left = window.innerWidth / 2 + "px";
    impact.style.top = window.innerHeight * 0.4 + "px";

    const ease = "cubic-bezier(0.23, 1, 0.32, 1)";
    const anims = [
      $(".sab").animate(
        [
          { transform: "translateY(105%) rotate(-10deg)", offset: 0 },
          { transform: "translateY(0) rotate(-3deg)", offset: 0.15, easing: ease },
          { transform: "translateY(0) rotate(2deg)", offset: 0.4 },
          { transform: "translateY(0) rotate(-2deg)", offset: 0.55 },
          { transform: "translateY(-4%) rotate(4deg)", offset: 0.7 },
          { transform: "translateY(0) rotate(-4deg)", offset: 0.76 },
          { transform: "translateY(-4%) rotate(4deg)", offset: 0.82 },
          { transform: "translateY(0) rotate(0deg)", offset: 0.88 },
          { transform: "translateY(105%) rotate(8deg)", offset: 1 },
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
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(safety);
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

  document.addEventListener(
    "submit",
    (event) => {
      if (event.target?.id !== "dialog-form") return;
      const title = document.getElementById("dialog-title")?.textContent.trim();
      if (title === "Simular incidente") play();
    },
    true,
  );
  window.SantaShieldSabotaje = play;
})();
