// Página de demostración de gift-animation.js (sin scripts en línea, compatible
// con la política de seguridad de la app: script-src 'self').
import { playGiftAnimation, cancelGiftAnimation } from "../gift-animation.js";

const $ = (id) => document.getElementById(id);
const play = $("play");
let busy = false;
let clicks = 0;

const layers = () => document.querySelectorAll(".gift-anim-overlay").length;
const showLayers = () => ($("layers").textContent = String(layers()));

async function run() {
  if (busy) return;
  busy = true;
  play.disabled = true;
  $("state").textContent = "Reproduciendo…";
  requestAnimationFrame(showLayers);
  const stats = await playGiftAnimation();
  busy = false;
  play.disabled = false;
  showLayers();
  if (!stats) {
    $("state").textContent = "No disponible (sin WebGL)";
    return;
  }
  $("state").textContent = "Terminada · recursos liberados";
  $("duration").textContent = stats.seconds.toFixed(2).replace(".", ",") + " s";
  const fps = stats.seconds ? Math.round(stats.frames / stats.seconds) : 0;
  $("frames").textContent = `${stats.frames} · ${fps} fps`;
  if ($("loop").checked) setTimeout(run, 600);
}

play.addEventListener("click", run);
$("loop").addEventListener("change", (event) => {
  if (event.target.checked && !busy) run();
});
$("bg").addEventListener("change", (event) => {
  document.body.dataset.bg = event.target.value;
});
$("probe").addEventListener("click", () => {
  clicks += 1;
  $("clicks").textContent = String(clicks);
});

// ?t=1.4 congela la escena en ese segundo para revisar un fotograma.
const hold = new URLSearchParams(location.search).get("t");
if (hold !== null && Number.isFinite(Number(hold))) {
  $("state").textContent = `Fotograma fijo en ${hold} s`;
  play.textContent = "Cerrar fotograma fijo";
  play.addEventListener(
    "click",
    (event) => {
      event.stopImmediatePropagation();
      cancelGiftAnimation();
      location.search = "";
    },
    { once: true, capture: true },
  );
  playGiftAnimation({ holdAt: Number(hold), debug: true });
}
