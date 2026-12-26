// Órbita ortográfica. Os eixos vivem na cena para que duas câmeras na
// mesma página possam ter ângulos e níveis de aproximação diferentes.
import { Vector3 } from "three";

const Y = new Vector3(0, 1, 0);
export const voltaCurta = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function criarEixos() {
  const direita = new Vector3(), acima = new Vector3(), olhar = new Vector3(), chao = new Vector3();
  const eixos = { direita, acima, olhar, chao, angulo: 0, orientar };
  function orientar(a) {
    const angulo = voltaCurta(a);
    eixos.angulo = Math.abs(angulo) < 1e-10 ? 0 : angulo;
    olhar.set(1, 1, 1).normalize().applyAxisAngle(Y, eixos.angulo);
    direita.set(1, 0, -1).normalize().applyAxisAngle(Y, eixos.angulo);
    acima.set(-1, 2, -1).normalize().applyAxisAngle(Y, eixos.angulo);
    chao.set(-1, 0, -1).normalize().applyAxisAngle(Y, eixos.angulo);
  }
  orientar(0);
  return eixos;
}

/** O centro da pinça é a âncora para as três operações juntas. Um pequeno
 * tremor angular durante o zoom não deve tirar o mundo do seu alinhamento. */
export function medirPinca([a, b]) {
  const dx = b.x - a.x, dy = b.y - a.y;
  return { distancia: Math.max(1, Math.hypot(dx, dy)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angulo: Math.atan2(dy, dx) };
}

export function glide(vx,vy,width,height) {
  const speed=Math.hypot(vx,vy);
  if (!Number.isFinite(speed) || speed < .16) return null;
  const duration=Math.min(332,132+speed*105);
  // A quadratic ease-out starts at twice the mean velocity. Limit the
  // coast to less than a third of a screen even on a fast touch fling.
  const scale=Math.min(duration/2, Math.min(width,height)*.29/speed);
  return {dx:vx*scale,dy:vy*scale,duration};
}

export function ligarGestos(canvas, { mover, orbitar, pincar, selecionar, aproximar, cancelar, solto }) {
  const dedos = new Map();
  let toque, pinca, acumulado = 0, girando = false;
  function reiniciar() {
    pinca = dedos.size === 2 ? medirPinca([...dedos.values()]) : null;
    acumulado = 0;
    girando = false;
    toque = null;
    delete canvas.dataset.gesto;
  }
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  // Selection already ran on pointerup. The compatibility click synthesized
  // after touchend can land on a newly opened dialog or dismiss it immediately.
  canvas.addEventListener("touchend", (e) => {
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button > 2) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Eventos sintetizados e dispositivos sem captura continuam no canvas.
    }
    reiniciar();
    if (dedos.size === 1) {
      const giro = e.button === 2 || e.button === 1 || e.shiftKey;
      toque = { x: e.clientX, y: e.clientY, andou: 0, giro, when:e.timeStamp,vx:0,vy:0,n:0 };
      if (giro) canvas.dataset.gesto = "girar";
    } else cancelar();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dedos.has(e.pointerId)) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinca && dedos.size === 2) {
      const agora = medirPinca([...dedos.values()]);
      let delta = 0;
      if (Math.min(pinca.distancia, agora.distancia) >= 32) {
        const a = voltaCurta(agora.angulo - pinca.angulo);
        acumulado += a;
        if (girando) delta = a;
        else if (Math.abs(acumulado) > Math.PI / 30) {
          girando = true;
          delta = acumulado - Math.sign(acumulado) * Math.PI / 30;
        }
      }
      pincar(pinca, agora, delta);
      pinca = agora;
      return;
    }
    if (!toque) return;
    const dx = e.clientX - toque.x, dy = e.clientY - toque.y;
    toque.andou += Math.hypot(dx, dy);
    [toque.x, toque.y] = [e.clientX, e.clientY];
    if (toque.andou <= 4) return;
    if (toque.when!=null && e.timeStamp>toque.when) {
      const dt=Math.max(6,e.timeStamp-toque.when);
      const blend=1-Math.exp(-dt/34);
      toque.vx += (dx/dt-toque.vx)*blend;
      toque.vy += (dy/dt-toque.vy)*blend;
      toque.when=e.timeStamp;
      toque.n++;
    }
    canvas.dataset.gesto = toque.giro ? "girar" : "mover";
    if (toque.giro) orbitar(-dx * Math.PI / Math.max(260, canvas.clientWidth * 0.48));
    else mover(dx, dy);
  });
  function soltar(e) {
    if (!dedos.delete(e.pointerId)) return;
    const clique = e.type === "pointerup" && !dedos.size && toque && !toque.giro && toque.andou <= 4
      && Math.hypot(toque.x - e.clientX, toque.y - e.clientY) <= 4;
    if (!clique && e.type==="pointerup" && !dedos.size && toque?.n>=2 &&
        e.timeStamp-toque.when<68 && toque.andou>14) {
      const coast=glide(toque.vx,toque.giro?0:toque.vy,canvas.clientWidth,canvas.clientHeight);
      if(coast) solto?.(coast,toque.giro);
    }
    reiniciar();
    // Após uma pinça o dedo restante continua a mover, sem disparar um clique.
    if (dedos.size === 1) toque = { ...dedos.values().next().value, andou: 5 };
    if (clique) selecionar(e);
  }
  for (const nome of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(nome, soltar);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const passo = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    aproximar(Math.exp(Math.max(-1, Math.min(1, e.deltaY * passo * 0.0015))), e.clientX, e.clientY);
  }, { passive: false });
}
