// Marcas de terceiros. Fontes e licenças em identidades.js.
import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { MARCAS, temMarca } from "./identidades.js";
export { MARCAS, temMarca, marcaDoProvedor, fabricanteDoModelo } from "./identidades.js";

const tintas = new Set();
/** As cores pedidas a `desenharMarca` até aqui, para a conferência do palco. */
export const tintasUsadas = () => [...tintas];

/** A reserva de quem não tem marca: a primeira letra, em maiúscula. */
export const inicial = (texto) => String(texto ?? "?").trim().charAt(0).toUpperCase() || "?";

/**
 * Desenha a marca num canvas 2D, numa cor só, dentro do quadrado de canto (x, y) e `lado` pixels.
 * Devolve false quando o fabricante não tem marca aqui: quem chama desenha a inicial.
 */
export function desenharMarca(ctx, id, x, y, lado, cor) {
  if (!temMarca(id)) return false;
  tintas.add(cor);
  const { caixa, badge: caminho = MARCAS[id].caminho } = MARCAS[id];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(lado / caixa, lado / caixa);
  ctx.fillStyle = cor;
  ctx.fill(new Path2D(caminho), "evenodd");
  ctx.restore();
  return true;
}

const geometrias = new Map();
const contornos = new Map();

// Uma camiseta mede poucos pixels. Dividir só onde o traço se afasta da
// corda evita centenas de triângulos no miolo reto das marcas complexas.
// Amostrar também os quartos preserva curvas em S com o meio sobre a corda.
function contorno(origem, destino) {
  const limite = .045 ** 2;
  const ponto = origem.curves[0].getPoint(0);
  destino.moveTo(ponto.x, ponto.y);
  for (const curva of origem.curves) {
    const trecho = (i, j, a, b, nivel) => {
      if (!curva.isLineCurve && nivel < 7) {
        const meio = (i + j) / 2;
        const erro = (t) => curva.getPoint(i + t * (j - i)).distanceToSquared(a.clone().lerp(b, t));
        if (erro(.5) > limite || erro(.25) > limite || erro(.75) > limite) {
          const p = curva.getPoint(meio);
          trecho(i, meio, a, p, nivel + 1);
          trecho(meio, j, p, b, nivel + 1);
          return;
        }
      }
      destino.lineTo(b.x, b.y);
    };
    trecho(0, 1, curva.getPoint(0), curva.getPoint(1), 0);
  }
  return destino;
}

function contornoDaMarca(id) {
  if (!contornos.has(id)) {
    const { caixa, badge: caminho = MARCAS[id].caminho } = MARCAS[id];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${caixa} ${caixa}"><path fill-rule="evenodd" d="${caminho}"/></svg>`;
    const formas = new SVGLoader().parse(svg).paths.flatMap((c) => c.toShapes()).map((f) => {
      const forma = contorno(f, new THREE.Shape());
      forma.holes = f.holes.map((h) => contorno(h, new THREE.Path()));
      return forma;
    });
    const plana = new THREE.ShapeGeometry(formas).toNonIndexed();
    contornos.set(id, plana.getAttribute("position"));
  }
  return contornos.get(id);
}

/**
 * Geometria chata da marca para o pincel: no plano XY, de frente para +z, centrada na origem e
 * cabendo num quadrado de `lado` módulos. `raio` > 0 curva a peça em volta do eixo Y, para assentar
 * num corpo redondo desse raio. Devolve null quando o fabricante não tem marca aqui.
 * Uso: `const g = marcas.geometriaDaMarca("gemini", { lado: 0.3 }); if (g) p.geometria(g, cor, { x, y, z, rotY });`
 */
export function geometriaDaMarca(id, { lado = 1, raio = 0 } = {}) {
  if (!temMarca(id)) return null;
  const chave = `${id}|${lado}|${raio}`;
  if (!geometrias.has(chave)) {
    const { caixa } = MARCAS[id];
    const pos = contornoDaMarca(id);
    const e = lado / caixa;
    const pontos = [];
    for (let i = 0; i < pos.count; i += 3) {
      // O SVG tem y para baixo: inverter y troca o lado do triângulo, então a ordem dos vértices volta.
      for (const j of [i, i + 2, i + 1]) {
        const x = (pos.getX(j) - caixa / 2) * e;
        const y = (caixa / 2 - pos.getY(j)) * e;
        if (raio > 0) pontos.push(raio * Math.sin(x / raio), y, raio * Math.cos(x / raio) - raio);
        else pontos.push(x, y, 0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pontos, 3));
    g.computeVertexNormals();
    geometrias.set(chave, g);
  }
  return geometrias.get(chave).clone();
}
