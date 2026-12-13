// O mesmo eixo serve à geometria, às sombras e aos mensageiros. Cada curva
// possui seu quadrado de piso. Só os dois lados externos recebem guarda-corpo.
const distancia = ([x, z], [a, b]) => Math.abs(x - a) + Math.abs(z - b);
const meio = ([x, z], [a, b]) => [(x + a) / 2, (z + b) / 2];

/** Trechos retos, já descontadas as curvas e a abertura de uma ligação caída. */
export function tramos(pontos, largura, quebrada) {
  const tamanhos = pontos.slice(1).map((p, i) => distancia(pontos[i], p));
  const maior = tamanhos.indexOf(Math.max(...tamanhos));
  const partes = [];
  for (const [i, tamanho] of tamanhos.entries()) {
    const [x, z] = pontos[i];
    const dx = Math.sign(pontos[i + 1][0] - x), dz = Math.sign(pontos[i + 1][1] - z);
    const inicio = i ? largura / 2 : 0;
    const fim = tamanho - (i === tamanhos.length - 1 ? 0 : largura / 2);
    const cortar = quebrada && i === maior;
    const vazio = Math.min(5.6, (fim - inicio) * .42);
    const cortes = cortar ? [[inicio, (tamanho - vazio) / 2], [(tamanho + vazio) / 2, fim]] : [[inicio, fim]];
    for (const [de, ate] of cortes) {
      if (ate <= de) continue;
      const ponto = (t) => [x + t * dx, z + t * dz];
      const a = ponto(de), b = ponto(ate);
      partes.push({ centro: meio(a, b), comp: ate - de, emX: dx !== 0,
        entrada: de === 0 ? -(dx || dz) : 0, saida: ate === tamanho ? dx || dz : 0,
        barreira: cortar ? (de > inicio ? -1 : 1) * (dx || dz) : 0 });
    }
  }
  return { maior, partes };
}

/** Uma malha opaca por ligação, inclusive os balizadores e o fosso aberto. */
export function montarPassarela(m, pts, { altura, largura = 2.1, quebrada }, cores) {
  const { escuro, estrutura, painel, piso, guia, farol, friso, orbital } = cores;
  const { maior, partes } = tramos(pts, largura, quebrada);
  const borda = largura / 2;
  const base = altura - .19;
  const topo = altura + .24;
  const lateral = quebrada ? escuro : guia;
  const brilho = quebrada ? 0 : .64;
  const apoio = (x, z, emX) => {
    const fim = base - .27;
    // Sapatas no jardim, dissipadores suspensos na estação.
    if (orbital) {
      m.prisma({ x, y: fim - .74, z, a: .48, r: .36, rt: .68, lados: 8, cor: escuro });
      m.prisma({ x, y: fim - .26, z, a: .26, r: .68, rt: .76, lados: 8, cor: friso });
    } else {
      m.prisma({ x, z, y: 0, r: .83, rt: .65, a: .36, lados: 8, cor: estrutura });
      m.prisma({ x, z, y: .36, r: .49, rt: .36, a: fim - .36, lados: 6, cor: painel });
    }
    m.bloco({ x, y: fim, z, a: .27, l: emX ? .94 : largura + .2, p: emX ? largura + .2 : .94, cor: estrutura, c: .065 });
  };
  for (const trecho of partes) {
    const { centro: [x, z], emX, comp, barreira } = trecho;
    const n = Math.max(1, Math.round(comp / 5.6));
    const passo = comp / n;
    // Coordenadas locais ao longo do trecho e através dele. Sempre no
    // sentido positivo do eixo, mesmo quando o trajeto volta para a esquerda.
    function barra(u, v, y, l, p, a, cor, emissao = 0) {
      m.bloco({ x: x + (emX ? u : v), z: z + (emX ? v : u), y, a,
        l: emX ? l : p, p: emX ? p : l, c: 0, cor, emissao });
    }
    barra(0, 0, base, comp, largura, .35, escuro);
    const alto = orbital ? .57 : .41;
    for (const lado of [-1, 1]) {
      // Duas longarinas por fora. O centro fica livre até a curva.
      barra(0, lado * borda, altura - .04, comp - .15, .14, .28, estrutura);
      barra(0, lado * borda, topo + alto, comp - .15, .14, .12, lateral, brilho * .64);
    }
    for (let i = 0; i < n; i++) {
      const u = (i + .5) * passo - comp / 2;
      const largo = passo - .13;
      // Desligar a luz preserva a diferença entre o piso e o corrimão.
      // O último módulo de cada lado recebe soleira e faixas de parada.
      const ultimo = barreira && (barreira > 0 ? i === n - 1 : i === 0);
      const cor = ultimo ? friso : i % 2 ? piso : painel;
      // Juntas rebaixadas e painéis inteiros, sem faces de topo sobrepostas.
      barra(u, 0, topo - .08, largo, largura - .16, .08, cor);
      for (const lado of [-1, 1]) {
        const v = lado * borda;
        if (orbital) barra(u, v, topo, largo - .18, .095, alto, estrutura);
        barra(u, v, topo + alto + .12, Math.min(1.38, largo * .64), .125, .055, quebrada ? painel : farol, brilho);
      }
      if (i % 2 === 1) apoiarEm(u - passo / 2);
    }
    function apoiarEm(u) {
      apoio(x + (emX ? u : 0), z + (emX ? 0 : u), emX);
    }
    if (n === 1 && comp > 2 && !trecho.entrada && !trecho.saida) apoiarEm(0);
    for (let i = 0; i <= n; i++) {
      const u = (i - n / 2) * passo + (i === 0 ? .16 : i === n ? -.16 : 0);
      for (const lado of [-1, 1]) {
        barra(u, lado * borda, topo, .27, .14, alto, estrutura);
        barra(u, lado * borda, topo + alto + .12, .31, .14, .18, quebrada ? escuro : friso);
      }
    }
    for (const lado of [-1, 1]) {
      const u = lado * (comp / 2 - .49);
      if (trecho.entrada === lado || trecho.saida === lado) {
        // Pórtico de embarque. Até o penteado mais alto passa por baixo.
        const porta = lado * (comp / 2 - .85);
        if (comp > 2.3) apoiarEm(porta);
        for (const sinal of [-1, 1]) {
          barra(porta, sinal * (borda + .157), altura, .53, .17, 2.86, friso);
        }
        barra(porta, 0, topo + 2.62, .84, largura + .49, .21, estrutura);
        barra(porta, 0, topo + 2.83, .38, largura + .26, .09, quebrada ? escuro : farol, brilho);
      }
      if (barreira === lado) {
        // Trava transversal e duas faixas claras antes do vão aberto.
        barra(u, 0, topo, .25, largura - .22, .88, escuro);
        for (const v of [-.55, .55]) barra(u, v, topo + .88, .25, .55, .095, farol);
        for (const d of [.43, .78]) {
          if (comp > d + .7) barra(u - lado * d, 0, topo, .14, largura - .33, .027, escuro);
        }
      }
    }
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, z] = pts[i];
    const ladoX = Math.sign(2 * x - pts[i - 1][0] - pts[i + 1][0]);
    const ladoZ = Math.sign(2 * z - pts[i - 1][1] - pts[i + 1][1]);
    apoio(x, z, true);
    m.bloco({ x, z, y: base, l: largura, p: largura, a: .43, c: 0, cor: quebrada ? escuro : piso });
    for (const emX of [true, false]) {
      const px = x + ladoX * (emX ? -.07 : borda);
      const pz = z + ladoZ * (emX ? borda : -.07);
      const l = emX ? largura - .14 : .14, p = emX ? .14 : largura - .14;
      m.bloco({ x: px, z: pz, y: topo, l, p, a: .54, c: 0, cor: estrutura });
      m.bloco({ x: px, z: pz, y: topo + .54, l, p, a: .12, c: 0, cor: lateral, emissao: brilho });
    }
    m.prisma({ x: x + ladoX * borda, z: z + ladoZ * borda, r: .158, a: .89, y: topo, cor: friso, lados: 8 });
  }
  return maior;
}
