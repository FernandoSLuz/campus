// Uma fibra embutida em cada calha. A coordenada lateral, o sentido da
// viagem e a distância até a cabeça da onda são interpolados no próprio
// topo do cabo. A malha parada e o redesenho parcial usam o mesmo material.
import * as THREE from "three";

const PERIODO = 7.4;
const VELOCIDADE = 2.85;
const EM_REPOUSO = -4;

export function prepararCorrente(malha, pecas) {
  const { geometry, material } = malha;
  const pos = geometry.attributes.position;
  const canal = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4).setUsage(THREE.DynamicDrawUsage);
  for (const p of pecas) {
    const [x, , z] = p.centro;
    const [x0, z0, x1, z1] = p.caixa;
    const emX = p.eixo === "x";
    const raio = (emX ? z1 - z0 : x1 - x0) / 2;
    const tipo = (p.eixo ? 1 : 2) * (p.apagado ? -1 : 1);
    for (let j = p.inicio; j < p.fim; j++) {
      const dx = pos.getX(j) - x, dz = pos.getZ(j) - z;
      canal.setXYZW(j, (emX ? dz : dx) / raio, emX ? dx : dz, EM_REPOUSO, tipo);
    }
  }
  geometry.setAttribute("canal", canal);
  const anterior = material.onBeforeCompile;
  material.onBeforeCompile = (shader, gl) => {
    anterior.call(material, shader, gl);
    shader.vertexShader = `attribute vec4 canal;
      varying vec4 vCanal;
      ${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vCanal = canal;")}`;
    shader.fragmentShader = `varying vec4 vCanal;\n${shader.fragmentShader}`.replace(
      "#include <opaque_fragment>",
      `
      // Abaixo de dois pixels o miolo vira uma só faixa antisserrilhada.
      // As bordas e a luz se diluem sem cintilar conforme a pista se afasta.
      float longe = smoothstep(0.38, 1.35, fwidth(vCanal.x));
      if (abs(vCanal.w) > 0.5) {
        bool curva = abs(vCanal.w) > 1.5;
        float r = curva ? length(vec2(vCanal.x, 10.0 * vCanal.y)) : abs(vCanal.x);
        float trilho = mix(smoothstep(0.65, 0.93, r), 0.18, longe);
        float centro = mix(1.0 - smoothstep(0.20, 0.66, r), 0.64, longe);
        vec3 metal = mix(vec3(0.062, 0.069, 0.11), outgoingLight, 0.18);
        vec3 fio = mix(outgoingLight * 0.40, outgoingLight, centro);
        outgoingLight = mix(fio, metal, trilho);
        if (vCanal.w < 0.0) outgoingLight *= 0.42;
        // Uma frente curta, um segundo ponto na esteira e uma cauda longa.
        // A emissão fica dentro do trilho, com a oclusão normal da cena.
        float d = vCanal.z;
        float onda = smoothstep(-0.28, -0.03, d) * (1.0 - smoothstep(0.0, 1.92, d));
        float ponto = 1.0 - smoothstep(0.055, 0.225, abs(d));
        float eco = 1.0 - smoothstep(0.03, 0.16, abs(d - 0.66));
        float claro = (ponto + 0.68 * eco) * mix(1.0, 0.74, longe);
        vec3 azul = vec3(0.018, 0.22, 0.97);
        vec3 plasma = mix(azul, vec3(0.09, 0.83, 1.0), centro * (0.4 + 0.6 * onda));
        plasma += (0.3 + 0.8 * centro) * claro * vec3(1.22, 0.92, 0.63);
        outgoingLight = mix(outgoingLight, plasma, min(1.0, onda * 1.26) * (1.0 - 0.46 * trilho));
      }
      #include <opaque_fragment>
      `);
  };
}

// O relógio é comum à rota. Todos os cabos que convergem no mesmo ramal
// passam a junção no mesmo instante, ainda que venham de salas distantes.
export function frenteDaOnda(t, distancia, ajuste) {
  const d = (t * VELOCIDADE + distancia - ajuste + 1) % PERIODO;
  return (d < 0 ? d + PERIODO : d) - 1;
}

export function atualizarCorrente(c, salas, t) {
  const proximos = new Map();
  for (const sala of salas) {
    const caminho = sala.cabo?.pulsa ? c.caminhos[sala.id] : null;
    if (!caminho) continue;
    for (const [k, i] of caminho.pecas.entries()) {
      if (c.exclusos.has(i) || proximos.has(i)) continue;
      const d = frenteDaOnda(t, caminho.ateORack[k], caminho.ajuste);
      // Um trecho tem até 0,6 módulo. A margem cobre as duas pontas.
      if (d >= -.59 && d <= 2.23) proximos.set(i, d);
    }
  }
  const mudaram = [];
  for (const [i, d] of proximos) if (c.acesos.get(i) !== d) mudaram.push(i);
  for (const i of c.acesos.keys()) if (!proximos.has(i)) mudaram.push(i);
  if (!mudaram.length) return mudaram;
  const canal = c.malha.geometry.attributes.canal;
  for (const i of mudaram) {
    const p = c.pecas[i];
    const d = proximos.get(i) ?? EM_REPOUSO;
    for (let j = p.inicio; j < p.fim; j++) canal.setZ(j, d - p.sentido * canal.getY(j));
  }
  canal.needsUpdate = true;
  c.acesos = proximos;
  return mudaram;
}
