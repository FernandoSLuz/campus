// Prova da ordem das placas juntadas: placas soltas que se cobrem, desenhadas pelo three.js (que ordena o
// transparente de trás para a frente), têm de dar o mesmo quadro que as mesmas placas juntadas numa malha
// só por `juntar`. No andar de hoje as placas soltas (a fila da sua mesa) quase não se cobrem, e a
// comparação da captura não veria uma ordem errada; aqui elas se cobrem de propósito, em profundidades
// e alturas diferentes, com a câmera isométrica da cena. Com `inverter`, `juntar` desenha na ordem
// contrária e a prova tem de reprovar.

import * as THREE from "three";
import * as kit from "/base/kit.js";
import { juntar } from "./juntar.js";

const CORES = ["#c0392b", "#2471a3", "#1e8449", "#b9770e", "#7d3c98", "#17202a", "#d35400", "#148f77"];

function montar() {
  const grupo = new THREE.Group();
  // Uma escada de placas em diagonal e um leque em volta de um ponto: cada uma cobre parte das vizinhas.
  const placas = [];
  for (let i = 0; i < 8; i++) placas.push({ x: -2 + i * 0.55, y: 0.6 + (i % 3) * 0.25, z: 1.5 - i * 0.4 });
  for (let i = 0; i < 8; i++) placas.push({ x: 2.5 + Math.cos(i) * 0.6, y: 1 + Math.sin(i * 1.7) * 0.4, z: -1 + Math.sin(i) * 0.6 });
  placas.forEach((p, i) => {
    const s = kit.sprite(
      (ctx, l) => {
        ctx.fillStyle = CORES[i % CORES.length];
        ctx.fillRect(4, 4, l - 8, l - 8);
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 48px system-ui, sans-serif";
        ctx.fillText(String(i), 20, 70);
      },
      { tamanho: 1.1, pixels: 128 },
    );
    s.position.set(p.x, p.y, p.z);
    grupo.add(s);
  });
  return grupo;
}

function desenhar(grupo, largura, altura) {
  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(largura, altura, false);
  r.setClearColor("#e9dcc9");
  const cena = new THREE.Scene();
  cena.add(grupo);
  const cam = new THREE.OrthographicCamera(-4, 4, 2.4, -2.4, -100, 100);
  cam.position.set(10, 10, 10);
  cam.lookAt(0, 0, 0);
  r.render(cena, cam);
  const px = new Uint8Array(largura * altura * 4);
  const gl = r.getContext();
  gl.readPixels(0, 0, largura, altura, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const chamadas = r.info.render.calls;
  r.dispose();
  return { px, chamadas };
}

export function provarOrdem({ inverter = false, largura = 800, altura = 480 } = {}) {
  const soltas = desenhar(montar(), largura, altura);
  const grupo = montar();
  const feito = juntar(grupo, { inverter });
  const juntadas = desenhar(grupo, largura, altura);
  // As bordas do texto são reamostradas de outra textura (o atlas): conta-se pixel com diferença grande,
  // que é o que sobra quando uma placa fica por cima da outra errada (cores cheias diferentes).
  let grandes = 0;
  let maior = 0;
  for (let i = 0; i < soltas.px.length; i += 4) {
    const d = Math.max(Math.abs(soltas.px[i] - juntadas.px[i]), Math.abs(soltas.px[i + 1] - juntadas.px[i + 1]), Math.abs(soltas.px[i + 2] - juntadas.px[i + 2]));
    if (d > maior) maior = d;
    if (d > 60) grandes++;
  }
  return { placas: feito.placas, chamadasSoltas: soltas.chamadas, chamadasJuntadas: juntadas.chamadas, pixelsComDiferencaGrande: grandes, maiorDiferenca: maior };
}
