// Geometria plana da conferência: fecho convexo, sobreposição de polígonos convexos (eixos separadores)
// e a projeção isométrica da câmera do Campus (olhando pela direção (1, 1, 1)). Sem three.js: roda no
// palco (navegador) e nos testes (Node).

/** Fecho convexo de pontos [a, b] (cadeia monótona), no sentido anti-horário. */
export function fecho(pontos) {
  const p = [...pontos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const giro = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const baixo = [];
  const cima = [];
  for (const q of p) {
    while (baixo.length >= 2 && giro(baixo[baixo.length - 2], baixo[baixo.length - 1], q) <= 0) baixo.pop();
    baixo.push(q);
  }
  for (const q of p.reverse()) {
    while (cima.length >= 2 && giro(cima[cima.length - 2], cima[cima.length - 1], q) <= 0) cima.pop();
    cima.push(q);
  }
  return baixo.slice(0, -1).concat(cima.slice(0, -1));
}

const normais = (p) => p.map((a, i) => {
  const b = p[(i + 1) % p.length];
  return [-(b[1] - a[1]), b[0] - a[0]];
});

/**
 * Quanto dois polígonos convexos se sobrepõem: a menor penetração entre os eixos separadores
 * (0 = não se tocam). Na mesma unidade dos pontos.
 */
export function sobreposicao(a, b) {
  if (a.length < 2 || b.length < 2) return 0;
  let menor = Infinity;
  for (const [nx, nz] of [...normais(a), ...normais(b)]) {
    const l = Math.hypot(nx, nz);
    if (!l) continue;
    let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, z] of a) {
      const d = (x * nx + z * nz) / l;
      a0 = Math.min(a0, d);
      a1 = Math.max(a1, d);
    }
    for (const [x, z] of b) {
      const d = (x * nx + z * nz) / l;
      b0 = Math.min(b0, d);
      b1 = Math.max(b1, d);
    }
    const o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0) return 0;
    menor = Math.min(menor, o);
  }
  return menor === Infinity ? 0 : menor;
}

/** Um ponto do mundo na tela da câmera isométrica, em módulos: [para a direita, para cima]. */
export const naTela = ([x, y, z]) => [(x - z) / Math.SQRT2, (2 * y - x - z) / Math.sqrt(6)];

/** O polígono na tela de um sólido dado pela pegada em xz e pela faixa de altura. */
export const solidoNaTela = ({ poli, y0, y1 }) => fecho(poli.flatMap(([x, z]) => [naTela([x, y0, z]), naTela([x, y1, z])]));

/** O polígono na tela de pontos do mundo (os cantos de uma placa, por exemplo). */
export const pontosNaTela = (pontos) => fecho(pontos.map(naTela));

/** Pegada de um sólido que anda de `a` até `b` em linha reta: o fecho das duas pegadas (exato para convexo). */
export function varrida(poli, [ax, az], [bx, bz]) {
  return fecho([...poli.map(([x, z]) => [x + ax, z + az]), ...poli.map(([x, z]) => [x + bx, z + bz])]);
}

/** Gira uma pegada em xz como o three.js gira em Y (ângulo `a`). */
export const girarPegada = (poli, a) => poli.map(([x, z]) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]);

const partesDe = (f) => f.partes ?? [{ poli: f.poli, y0: f.y0, y1: f.y1 }];

/**
 * Quanto duas peças (pegadas com `partes`, como as do estilo) se cruzam no espaço: a maior sobreposição
 * em xz entre uma forma de cada, entre as que dividem alguma altura (mais que `folgaDeAltura`). Uma
 * mão no alto passa sobre uma divisória baixa; a mesma mão na altura dela, não.
 */
export function cruzamento(a, b, folgaDeAltura = 0.005) {
  if (sobreposicao(a.poli, b.poli) <= 0) return 0;
  let maior = 0;
  for (const pa of partesDe(a)) {
    for (const pb of partesDe(b)) {
      if (Math.min(pa.y1, pb.y1) - Math.max(pa.y0, pb.y0) <= folgaDeAltura) continue;
      maior = Math.max(maior, sobreposicao(pa.poli, pb.poli));
    }
  }
  return maior;
}

/** Uma pegada girada (ângulo `giro`, como o three.js em Y) e levada em linha reta de `a` até `b`, forma a forma. */
export function varrer(forma, giro, a, b) {
  const partes = partesDe(forma).map((p) => ({ ...p, poli: varrida(girarPegada(p.poli, giro), a, b) }));
  return { poli: varrida(girarPegada(forma.poli, giro), a, b), y0: forma.y0, y1: forma.y1, partes };
}

/** Uma pegada girada e posta no lugar (x, z), forma a forma. */
export function porNoLugar(forma, giro, x, z) {
  const mover = (poli) => girarPegada(poli, giro).map(([px, pz]) => [px + x, pz + z]);
  return { ...forma, poli: mover(forma.poli), partes: partesDe(forma).map((p) => ({ ...p, poli: mover(p.poli) })) };
}

/** Quanto um polígono da tela e um sólido (forma a forma) se sobrepõem na tela. */
export function sobreposicaoNaTela(poligono, forma) {
  if (sobreposicao(poligono, solidoNaTela(forma)) <= 0) return 0;
  let maior = 0;
  for (const parte of partesDe(forma)) maior = Math.max(maior, sobreposicao(poligono, solidoNaTela(parte)));
  return maior;
}
