// Junta as placas e as sombras de um andar em duas malhas, para o peso não crescer com o número de
// salas: cada placa solta é uma chamada de desenho, e um andar cheio passaria do limite só com elas.
//
// Mantém o centro e o tamanho de cada balão no atlas. O giro da câmera
// reorienta os quatro vértices do balão e atualiza a ordem de transparência.

import * as THREE from "three";

const OLHAR = new THREE.Vector3(1, 1, 1).normalize();
// A rasterização de faces pequenas quase de perfil pode inverter a orientação ao arredondar
// os vértices para subpixels. A tampa do medidor chega a 1,6° de perfil no andar inteiro.
const MARGEM_DE_PERFIL = Math.sin(4 * Math.PI / 180);
// Em chanfros com menos de 1/50 de unidade de altura, o arredondamento
// de um vértice pode virar a face mesmo a 12° do perfil. Só essas faces
// precisam da margem maior. Aplicá-la ao vetor evita um ramo a cada giro.
const ALTURA_FINA = .02;
const PESO_FINO = MARGEM_DE_PERFIL / Math.sin(13 * Math.PI / 180);
const DIREITA = new THREE.Vector3(1, 0, -1).normalize();
const ACIMA = new THREE.Vector3(-1, 2, -1).normalize();
// Pixels vazios entre vizinhas no atlas, para uma não vazar na outra quando encolhe. Cada placa começa
// num múltiplo de 32 (ALINHAMENTO): assim as versões reduzidas da textura (até 32 vezes menores, o caso da
// placa de pé da sala vista no andar de 24 salas da forma "cheia") caem nos mesmos pixels que cairiam com a
// placa solta. Com 16, o andar da "cheia" mudava 160 blocos.
const FOLGA = 16;
const ALINHAMENTO = 32;
const grade = (n) => Math.ceil(n / ALINHAMENTO) * ALINHAMENTO;
const LADO_MAXIMO = 4096;

function soltar(objeto) {
  objeto.geometry?.dispose();
  objeto.material?.map?.dispose();
  objeto.material?.dispose();
  objeto.removeFromParent();
}

/** Distribui retângulos em prateleiras. Devolve a posição de cada um e a altura usada; null se não coube. */
function arrumar(tamanhos, largura) {
  const ordem = tamanhos.map((t, i) => i).sort((a, b) => tamanhos[b].a - tamanhos[a].a);
  const lugares = new Array(tamanhos.length);
  let [x, y, prateleira] = [grade(FOLGA), grade(FOLGA), 0];
  for (const i of ordem) {
    const { l, a } = tamanhos[i];
    if (grade(FOLGA) + l + FOLGA > largura) return null;
    if (x + l + FOLGA > largura) {
      y = grade(y + prateleira + FOLGA);
      [x, prateleira] = [grade(FOLGA), 0];
    }
    lugares[i] = { x, y };
    x = grade(x + l + FOLGA);
    prateleira = Math.max(prateleira, a);
  }
  // A altura toda também em múltiplo do alinhamento: senão cada versão reduzida arredonda a altura para baixo e as
  // placas escorregam dentro dela (visto na forma "cheia": atlas de 1196 px, 158 blocos mudados).
  const altura = grade(y + prateleira + FOLGA);
  return altura > LADO_MAXIMO ? null : { lugares, altura };
}

/**
 * O atlas de lugares fixos (`fixo`: { largura, altura }): cada sprite traz em `userData.lugarNoAtlas` o canto
 * da sua casa ({ x, y, l, a }, múltiplos de ALINHAMENTO). Uma placa que entra, sai ou muda não mexe nas
 * outras: o atlas tem sempre o mesmo tamanho e cada placa o mesmo lugar, então o desenho das outras não muda
 * nem um nível de cor (com o atlas arrumado por prateleiras, mudava). Null se alguma não tem casa ou não cabe.
 */
function lugaresFixos(sprites, tamanhos, fixo) {
  const lugares = sprites.map((s, i) => {
    const c = s.userData.lugarNoAtlas;
    return c && tamanhos[i].l <= c.l && tamanhos[i].a <= c.a && c.x + c.l <= fixo.largura && c.y + c.a <= fixo.altura ? { x: c.x, y: c.y } : null;
  });
  return lugares.every(Boolean) ? { lugares, largura: fixo.largura, altura: fixo.altura } : null;
}

/** Mesmo cálculo para cada cartaz, esteja sozinho ou no atlas. O desenho
 * independente é também a referência de pixels para detectar erro no atlas. */
function sobControles(x, y, meiaL, meiaA, { controles, px, tela }) {
  return controles && (tela[0] + x - meiaL) * px < controles.l
    && (tela[1] + y - meiaA) * px < controles.a;
}

function escalaDoCartaz(b, ponto, vista) {
  const { px, tela, centro, direita, acima, angulo } = vista;
  if (!px || !tela) return 1;
  const escala = Math.min(1, (b.linhas ? 29 : 19) / (b.meiaA * px), 138 / (b.meiaL * px));
  ponto.sub(centro);
  const x = ponto.dot(direita), y = ponto.dot(acima);
  const meiaL = b.meiaL * escala, meiaA = b.meiaA * escala;
  const cortada = Math.abs(x) + meiaL + 2 / px > tela[0]
    || Math.abs(y) + meiaA + 2 / px > tela[1]
    || sobControles(x, y, meiaL, meiaA, vista);
  const pequena = b.legenda && 2 * b.meiaA * escala * px < (b.linhas ? 39 : 16);
  return cortada || pequena || (b.fila && Math.abs(angulo) > .22) ? 0 : escala;
}

export function ajustarCartazesSoltos(grupo) {
  grupo.traverse((o) => {
    if (!o.isSprite) return;
    const d = o.userData;
    d.avulso = { meiaL: o.scale.x / 2, meiaA: o.scale.y / 2, legenda: d.rotulo, linhas: d.andar, fila: d.fila };
  });
}

// Balões no mesmo atlas continuam sempre de frente e na ordem da profundidade.
// Centro local. O desenho original continua no atlas. Ao aproximar, a letra
// para de crescer. Cartazes cortados na borda saem por inteiro. A fila tem
// outra posição de leitura quando a câmera deixa a diagonal original.
function orientarBaloes(malha, baloes, ordenar = false, inverter = false) {
  if (!baloes.length) return;
  const g = malha.geometry;
  const pos = g.attributes.position;
  const cantos = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  malha.userData.baloes = true;
  const ponto = new THREE.Vector3();
  malha.userData.orientar = (vista) => {
    const { direita, acima, olhar } = vista;
    for (const b of baloes) {
      const { centro, base } = b;
      const escala = escalaDoCartaz(b, ponto.copy(centro).add(malha.position), vista);
      const meiaL = b.meiaL * escala, meiaA = b.meiaA * escala;
      for (let i = 0; i < 4; i++) {
        const h = cantos[i][0] * meiaL, v = cantos[i][1] * meiaA;
        pos.setXYZ(base + i, centro.x + direita.x * h + acima.x * v,
          centro.y + direita.y * h + acima.y * v, centro.z + direita.z * h + acima.z * v);
      }
      b.fundo = centro.dot(olhar);
    }
    if (ordenar) {
      baloes.sort((a, b) => (inverter ? -1 : 1) * (a.fundo - b.fundo || a.i - b.i));
      let k = 0;
      for (const { base } of baloes) for (const j of [0, 1, 2, 0, 2, 3]) g.index.array[k++] = base + j;
      g.index.needsUpdate = true;
    }
    pos.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
  };
}

function malhaDasPlacas(sprites, { inverter = false, fixo = null } = {}) {
  const tamanhos = sprites.map((s) => ({ l: s.material.map.image.width, a: s.material.map.image.height }));
  let largura = 1024;
  let arrumado = fixo ? lugaresFixos(sprites, tamanhos, fixo) : null;
  if (arrumado) largura = arrumado.largura;
  else {
    arrumado = arrumar(tamanhos, largura);
    while (!arrumado && largura < LADO_MAXIMO) arrumado = arrumar(tamanhos, (largura *= 2));
  }
  if (!arrumado) return null;
  const { lugares, altura } = arrumado;
  const atlas = document.createElement("canvas");
  atlas.width = largura;
  atlas.height = altura;
  const ctx = atlas.getContext("2d");

  // De trás para a frente, como o three.js ordena o que é transparente; empate fica na ordem de criação.
  const p = new THREE.Vector3();
  const baloes = [];
  const fila = sprites.map((s, i) => ({ s, i, fundo: p.setFromMatrixPosition(s.matrixWorld).dot(OLHAR) })).sort((a, b) => (inverter ? -1 : 1) * (a.fundo - b.fundo || a.i - b.i));
  const posicoes = [];
  const uvs = [];
  const cores = [];
  const indices = [];
  const coluna = new THREE.Vector3();
  for (const { s, i } of fila) {
    const { x, y } = lugares[i];
    const { l, a } = tamanhos[i];
    ctx.drawImage(s.material.map.image, x, y);
    p.setFromMatrixPosition(s.matrixWorld);
    // O tamanho de um sprite é o comprimento das colunas da sua matriz (é assim que o three.js o desenha).
    const meiaL = coluna.setFromMatrixColumn(s.matrixWorld, 0).length() / 2;
    const meiaA = coluna.setFromMatrixColumn(s.matrixWorld, 1).length() / 2;
    const base = posicoes.length / 3;
    baloes.push({ base, i, centro: p.clone(), meiaL, meiaA, legenda: s.userData.rotulo,
      linhas: s.userData.andar, fila: s.userData.fila });
    for (const [h, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      posicoes.push(p.x + DIREITA.x * h * meiaL + ACIMA.x * v * meiaA, p.y + DIREITA.y * h * meiaL + ACIMA.y * v * meiaA, p.z + DIREITA.z * h * meiaL + ACIMA.z * v * meiaA);
      uvs.push((h < 0 ? x : x + l) / largura, 1 - (v > 0 ? y : y + a) / altura);
      cores.push(s.material.color.r, s.material.color.g, s.material.color.b, s.material.opacity);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute("position", new THREE.Float32BufferAttribute(posicoes, 3));
  geometria.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometria.setAttribute("color", new THREE.Float32BufferAttribute(cores, 4));
  geometria.setIndex(indices);
  const textura = new THREE.CanvasTexture(atlas);
  textura.colorSpace = THREE.SRGBColorSpace;
  const malha = new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({ map: textura, vertexColors: true, transparent: true, depthTest: false, depthWrite: false }));
  orientarBaloes(malha, baloes, true, inverter);
  malha.renderOrder = 10;
  malha.userData.placas = { quantas: sprites.length, atlas: [largura, altura] };
  return malha;
}

let manchaComum = null;
/** A mesma mancha da sombra do kit, com opacidade cheia: a de cada sombra entra por vértice. */
function mancha() {
  if (manchaComum) return manchaComum;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, "rgba(0, 0, 0, 1)");
  g.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  manchaComum = new THREE.CanvasTexture(canvas);
  return manchaComum;
}

function malhaDasSombras(sombras) {
  const posicoes = [];
  const uvs = [];
  const cores = [];
  const indices = [];
  const p = new THREE.Vector3();
  for (const s of sombras) {
    const g = s.geometry;
    const base = posicoes.length / 3;
    for (let i = 0; i < g.attributes.position.count; i++) {
      p.fromBufferAttribute(g.attributes.position, i).applyMatrix4(s.matrixWorld);
      posicoes.push(p.x, p.y, p.z);
      uvs.push(g.attributes.uv.getX(i), g.attributes.uv.getY(i));
      cores.push(1, 1, 1, s.userData.sombra);
    }
    for (let i = 0; i < g.index.count; i++) indices.push(base + g.index.getX(i));
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute("position", new THREE.Float32BufferAttribute(posicoes, 3));
  geometria.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometria.setAttribute("color", new THREE.Float32BufferAttribute(cores, 4));
  geometria.setIndex(indices);
  const malha = new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({ map: mancha(), vertexColors: true, transparent: true, depthWrite: false }));
  // A textura é de todos os andares: quem soltar esta malha não pode levá-la junto.
  malha.userData.texturaComum = true;
  return malha;
}

/** Modo leve: tira as sombras falsas (manchas no chão) de `grupo`. Devolve quantas tirou. */
export function tirarSombras(grupo) {
  const sombras = [];
  grupo.traverse((o) => o.isMesh && typeof o.userData.sombra === "number" && sombras.push(o));
  sombras.forEach(soltar);
  return sombras.length;
}

/** Troca as placas e as sombras soltas de `grupo` por uma malha de cada. Devolve o que juntou. `inverter` desenha as placas na ordem errada (só para a prova da ordem). */
export function juntar(grupo, { inverter = false, fixo = null } = {}) {
  grupo.updateMatrixWorld(true);
  const sprites = [];
  const sombras = [];
  grupo.traverse((o) => {
    if (o.isSprite && o.material.blending === THREE.NormalBlending && o.material.rotation === 0 && o.material.map?.image) sprites.push(o);
    else if (o.isMesh && typeof o.userData.sombra === "number") sombras.push(o);
  });
  const feito = { placas: 0, sombras: 0, atlas: null };
  if (sprites.length > 1) {
    const malha = malhaDasPlacas(sprites, { inverter, fixo });
    if (malha) {
      sprites.forEach(soltar);
      grupo.add(malha);
      feito.placas = sprites.length;
      feito.atlas = malha.userData.placas.atlas;
    }
  }
  if (sombras.length > 1) {
    const malha = malhaDasSombras(sombras);
    sombras.forEach(soltar);
    grupo.add(malha);
    feito.sombras = sombras.length;
  }
  return feito;
}

/**
 * Junta o que uma sala tem de desenho com textura (as sombras, a placa de parede e a marca do letreiro)
 * numa malha só, com um atlas da sala: com a malha parada da sala, são duas chamadas de desenho por sala.
 * Tudo aqui é peça do mundo (com teste de profundidade, sem escrever nela), então a ordem dentro da malha
 * só importa onde duas peças se cobrem na tela, e isso não acontece: sombra no chão, placa e marca na parede.
 * A malha fica no centro da sala, para a ordem entre as salas (de trás para a frente) ser a de soltas.
 * Devolve a malha e, para a placa, como trocar o nível de detalhe (`usar(nivel)`), ou null se não há o que juntar.
 */
export function juntarSala(grupo, centro) {
  grupo.updateMatrixWorld(true);
  const pecas = [];
  grupo.traverse((o) => {
    if (o.isMesh && typeof o.userData.sombra === "number") pecas.push({ o, tipo: "sombra" });
    else if (o.isMesh && o.userData.emblema !== undefined && o.material.map?.image) pecas.push({ o, tipo: "emblema" });
    else if (o.isMesh && o.userData.placaParede) pecas.push({ o, tipo: "placa" });
    else if (o.isSprite && o.material.depthTest && o.material.rotation === 0 && o.material.map?.image) pecas.push({ o, tipo: "sprite" });
  });
  if (!pecas.length) return null;
  // Sombras primeiro (no chão), depois as placas da parede e por fim as marcas.
  const ordem = { sombra: 0, placa: 1, sprite: 2, emblema: 2 };
  pecas.sort((a, b) => ordem[a.tipo] - ordem[b.tipo]);
  const imagens = [];
  const indiceDe = new Map();
  const imagemDe = (p) => (p.tipo === "sombra" ? mancha().image : p.o.material.map.image);
  for (const p of pecas) {
    const img = imagemDe(p);
    if (!indiceDe.has(img)) {
      indiceDe.set(img, imagens.length);
      imagens.push(img);
    }
  }
  const tamanhos = imagens.map((img) => ({ l: img.width, a: img.height }));
  let largura = grade(Math.max(...tamanhos.map((t) => t.l)) + grade(FOLGA) + FOLGA);
  let arrumado = arrumar(tamanhos, largura);
  while (!arrumado && largura < LADO_MAXIMO) arrumado = arrumar(tamanhos, (largura *= 2));
  if (!arrumado) return null;
  const { lugares, altura } = arrumado;
  const atlas = document.createElement("canvas");
  atlas.width = largura;
  atlas.height = altura;
  const ctx = atlas.getContext("2d");
  imagens.forEach((img, i) => ctx.drawImage(img, lugares[i].x, lugares[i].y));
  const [cx, cz] = centro;
  const posicoes = [];
  const uvs = [];
  const cores = [];
  const indices = [];
  const p = new THREE.Vector3();
  const coluna = new THREE.Vector3();
  let placa = null;
  /** Leva um uv da imagem para o atlas (o canvas tem a origem em cima; a textura, embaixo). */
  const noAtlas = (i, u, v) => {
    const { x, y } = lugares[i];
    const { l, a } = tamanhos[i];
    return [(x + u * l) / largura, 1 - (y + (1 - v) * a) / altura];
  };
  const baloes = [];
  for (const peca of pecas) {
    const { o, tipo } = peca;
    const i = indiceDe.get(imagemDe(peca));
    const base = posicoes.length / 3;
    if (tipo === "sprite") {
      p.setFromMatrixPosition(o.matrixWorld);
      const meiaL = coluna.setFromMatrixColumn(o.matrixWorld, 0).length() / 2;
      const meiaA = coluna.setFromMatrixColumn(o.matrixWorld, 1).length() / 2;
      baloes.push({ base, centro: new THREE.Vector3(p.x - cx, p.y, p.z - cz), meiaL, meiaA });
      for (const [h, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        posicoes.push(p.x + DIREITA.x * h * meiaL + ACIMA.x * v * meiaA - cx, p.y + DIREITA.y * h * meiaL + ACIMA.y * v * meiaA, p.z + DIREITA.z * h * meiaL + ACIMA.z * v * meiaA - cz);
        uvs.push(...noAtlas(i, h < 0 ? 0 : 1, v > 0 ? 1 : 0));
        cores.push(o.material.color.r, o.material.color.g, o.material.color.b, o.material.opacity);
      }
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      continue;
    }
    const g = o.geometry;
    const alfa = tipo === "sombra" ? o.userData.sombra : 1;
    for (let k = 0; k < g.attributes.position.count; k++) {
      p.fromBufferAttribute(g.attributes.position, k).applyMatrix4(o.matrixWorld);
      posicoes.push(p.x - cx, p.y, p.z - cz);
      uvs.push(...noAtlas(i, g.attributes.uv.getX(k), g.attributes.uv.getY(k)));
      cores.push(1, 1, 1, alfa);
    }
    for (let k = 0; k < g.index.count; k++) indices.push(base + g.index.getX(k));
    if (tipo === "placa" && !placa) placa = { base, imagem: i, faixas: o.userData.placaParede.faixas, nivel: o.userData.placaParede.nivel };
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute("position", new THREE.Float32BufferAttribute(posicoes, 3));
  geometria.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometria.setAttribute("color", new THREE.Float32BufferAttribute(cores, 4));
  geometria.setIndex(indices);
  geometria.computeBoundingBox();
  const textura = new THREE.CanvasTexture(atlas);
  textura.colorSpace = THREE.SRGBColorSpace;
  const malha = new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({ map: textura, vertexColors: true, transparent: true, depthWrite: false }));
  malha.position.set(cx, 0, cz);
  malha.userData.sala = true;
  if (placa) malha.userData.placaNoAtlas = placa.base;
  orientarBaloes(malha, baloes);
  for (const { o } of pecas) soltar(o);
  grupo.add(malha);
  // Placa de parede: os vértices 0 e 1 são a borda de cima (PlaneGeometry), 2 e 3 a de baixo.
  const usar = (nivel) => {
    if (!placa || placa.nivel === nivel) return false;
    const [v0, v1] = placa.faixas[nivel];
    const uv = geometria.attributes.uv;
    for (const [k, v] of [[0, v1], [1, v1], [2, v0], [3, v0]]) uv.setY(placa.base + k, noAtlas(placa.imagem, 0, v)[1]);
    uv.needsUpdate = true;
    placa.nivel = nivel;
    return true;
  };
  return { malha, pecas: pecas.length, atlas: [largura, altura], usar };
}

/**
 * Prepara as malhas grandes e paradas de um grupo para o desenho por recorte só processar os triângulos
 * que ficam sob o retângulo: a malha inteira de uma sala atravessa os recortes das vizinhas (as caixas
 * das salas se sobrepõem na tela) e todos os seus vértices seriam refeitos em cada um.
 * A malha inteira fica como está e é a que o quadro inteiro desenha. Ao lado dela fica uma cópia escondida
 * que usa os mesmos vértices com uma lista de índices montada a cada recorte (`recortar`), com os
 * triângulos das células projetadas que caem nele, na ordem da malha: uma chamada de desenho, e onde
 * dois triângulos coincidem na mesma profundidade ganha o mesmo da malha inteira.
 * Cada célula envolve toda a projeção dos triângulos dela, incluindo as pontas que passam do centro.
 * Só mexe em malhas sem índice (as do pincel) com mais de `minimo` vértices. Devolve quantas preparou.
 */
export function fatiar(grupo, { minimo = 2000, lado = 0.75 } = {}) {
  grupo.updateMatrixWorld(true);
  const alvos = [];
  grupo.traverse((o) => {
    if (o.isMesh && o.userData.pincel && !o.userData.recortavel && (!o.geometry.index || o.userData.podada) && o.geometry.attributes.position.count > minimo) alvos.push(o);
  });
  const v = new THREE.Vector3();
  for (const malha of alvos) {
    const geo = malha.geometry;
    const pos = geo.attributes.position;
    // Na rotação só se desenha quadro inteiro. Adiar a reconstrução da
    // grade até o primeiro recorte evita refazê-la para cada pixel do arrasto.
    function projetar(direita, acima) {
      const celulas = new Map();
      const n = geo.index ? geo.drawRange.count : pos.count;
      for (let i = 0; i < n; i += 3) {
        const t = geo.index ? geo.index.getX(i) / 3 : i / 3;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(pos, t * 3 + k).applyMatrix4(malha.matrixWorld);
          const x = v.dot(direita), y = v.dot(acima);
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
        // Agrupar chão e paredes numa grade maior mantém as células pequenas
        // justas em volta dos detalhes, mesmo num andar com várias fileiras.
        const escala = Math.ceil(Math.log2(Math.max(1, (x1 - x0) / lado, (y1 - y0) / lado)));
        const passo = lado * 2 ** escala;
        const chave = `${escala},${Math.floor((x0 + x1) / (2 * passo))},${Math.floor((y0 + y1) / (2 * passo))}`;
        let c = celulas.get(chave);
        if (!c) celulas.set(chave, (c = { x0, y0, x1, y1, tris: [] }));
        c.x0 = Math.min(c.x0, x0);
        c.y0 = Math.min(c.y0, y0);
        c.x1 = Math.max(c.x1, x1);
        c.y1 = Math.max(c.y1, y1);
        c.tris.push(t);
      }
      return [...celulas.values()].map((c) => ({ ...c, tris: Uint32Array.from(c.tris) }));
    }
    let lista, eixo, versao;
    const indice = new THREE.BufferAttribute(new Uint32Array(pos.count), 1);
    indice.setUsage(THREE.DynamicDrawUsage);
    const parcial = new THREE.BufferGeometry();
    for (const [nome, atributo] of Object.entries(geo.attributes)) parcial.setAttribute(nome, atributo);
    parcial.setIndex(indice);
    parcial.boundingBox = geo.boundingBox ?? (geo.computeBoundingBox(), geo.boundingBox);
    parcial.boundingSphere = geo.boundingSphere ?? (geo.computeBoundingSphere(), geo.boundingSphere);
    const copia = new THREE.Mesh(parcial, malha.material);
    copia.position.copy(malha.position);
    copia.quaternion.copy(malha.quaternion);
    copia.scale.copy(malha.scale);
    copia.renderOrder = malha.renderOrder;
    copia.visible = false;
    copia.userData = { copiaDeRecorte: true, telas: malha.userData.telas };
    malha.parent.add(copia);
    const tris = new Uint32Array(pos.count / 3);
    malha.userData.recortavel = {
      copia,
      /** Monta os índices com as células em que `entra(celula)` diz sim. Devolve quantos triângulos. */
      recortar(entra, { direita = DIREITA, acima = ACIMA, angulo = 0 } = {}) {
        if (eixo !== angulo || versao !== pos.version) {
          versao = pos.version;
          lista = projetar(direita, acima);
          eixo = angulo;
        }
        let n = 0;
        for (const c of lista) if (entra(c)) {
          tris.set(c.tris, n);
          n += c.tris.length;
        }
        if (!n) return 0;
        const ordem = tris.subarray(0, n).sort();
        const a = indice.array;
        for (let i = 0; i < n; i++) {
          const b = ordem[i] * 3;
          a[i * 3] = b;
          a[i * 3 + 1] = b + 1;
          a[i * 3 + 2] = b + 2;
        }
        indice.clearUpdateRanges();
        indice.addUpdateRange(0, n * 3);
        indice.needsUpdate = true;
        parcial.setDrawRange(0, n * 3);
        return n;
      },
    };
  }
  return { malhas: alvos.length };
}

/** As normais de iluminação podem ser suaves. A orientação para a
 * poda vem da ordem dos vértices, antes de qualquer suavização. */
export function normaisDasFaces(pos, normais = new Float32Array(pos.count), de = 0, ate = pos.count, fixa = false) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = de; i < ate; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    // |AB × AC| = base × altura. Com a maior aresta obtemos a menor altura.
    const base2 = fixa ? Math.max(a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)) : 0;
    const n = c.sub(b).cross(a.sub(b));
    const area2 = n.lengthSq();
    if (area2 > 1e-24) {
      const escala = area2 < base2 * ALTURA_FINA ** 2 ? PESO_FINO : 1;
      n.multiplyScalar(escala / Math.sqrt(area2)).toArray(normais, i);
    } else normais[i] = NaN;
  }
  return normais;
}

/** Só muda a lista de índices. Os atributos e as faixas de clique ficam intactos. */
export function indexarFrentes(normais, { x, y, z }, indices, margem = MARGEM_DE_PERFIL) {
  let k = 0;
  for (let i = 0; i < normais.length; i += 3) {
    if (normais[i] * x + normais[i + 1] * y + normais[i + 2] * z > -margem) {
      indices[k++] = i;
      indices[k++] = i + 1;
      indices[k++] = i + 2;
    }
  }
  return k;
}

export function podarCostas(grupo) {
  grupo.updateMatrixWorld(true);
  let tirados = 0;
  grupo.traverse((o) => {
    if (!o.isMesh || !o.userData.pincel || o.geometry.index || o.userData.podada) return;
    const m = o.material;
    if (Array.isArray(m) || m.side !== THREE.FrontSide || m.transparent) return;
    const e = o.matrixWorld.elements, s = e[0];
    if (!(s > 0 && [e[1], e[2], e[4], e[6], e[8], e[9]].every((x) => Math.abs(x) < 1e-9)
      && Math.abs(e[5] - s) < 1e-9 && Math.abs(e[10] - s) < 1e-9)) return;
    const geo = o.geometry;
    const pos = geo.attributes.position;
    const normais = normaisDasFaces(pos, undefined, 0, pos.count, true);
    const indice = new THREE.BufferAttribute(pos.count < 65535 ? new Uint16Array(pos.count) : new Uint32Array(pos.count), 1);
    indice.setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(indice);
    o.userData.podada = true;
    o.userData.orientar = ({ olhar }) => {
      // A parede baixa no eixo vertical. A normal geométrica recebe
      // a escala inversa, inclusive no chanfro de sua borda.
      for (const c of o.userData.cortes ?? []) {
        if (c.aplicada === c.escala) continue;
        normaisDasFaces(pos, normais, c.de, c.ate, true);
        c.aplicada = c.escala;
      }
      const k = indexarFrentes(normais, olhar, indice.array);
      indice.clearUpdateRanges();
      if (k) indice.addUpdateRange(0, k);
      indice.needsUpdate = true;
      geo.setDrawRange(0, k);
    };
    o.userData.orientar({ olhar: OLHAR });
    tirados += (pos.count - geo.drawRange.count) / 3;
  });
  return tirados;
}

// A parede da frente desce até o rodapé num arco curto. A da lateral
// responde ao outro eixo. Os dois estilos fornecem as faixas em vértices.
function recuar(o, vista) {
  const pos = o.geometry.attributes.position;
  let mudou = false;
  for (const corte of o.userData.cortes) {
    const { de, ate, alturas, lado, piso } = corte;
    const escala = lado === "entrada" ? (vista.placas === false ? 0.105 : 1)
      : 0.18 + 0.82 * THREE.MathUtils.smoothstep(vista.olhar[lado], -0.38, 0.02);
    if (corte.escala === escala) continue;
    corte.escala = escala;
    for (let i = de; i < ate; i++) pos.setY(i, piso + (alturas[i - de] - piso) * escala);
    // A malha pode ficar fora do quadro por muitas voltas. Consolidar
    // faixas ainda não enviadas sem perder uma alteração fora da tela.
    if (pos.updateRanges.length >= 16) {
      pos.clearUpdateRanges();
      pos.addUpdateRange(0, pos.array.length);
    } else pos.addUpdateRange(de * 3, (ate - de) * 3);
    mudou = true;
  }
  if (mudou) pos.needsUpdate = true;
}

/** Cada cena tem eixos próprios. Duas vistas da mesma página podem girar separadamente. */
export function orientarMalhas(lista, vista) {
  const placas = vista.placas !== false;
  for (const o of lista) {
    const d = o.userData;
    if (d.avulso && d.camera !== vista.camera) {
      d.camera = vista.camera;
      const escala = escalaDoCartaz(d.avulso, o.getWorldPosition(new THREE.Vector3()), vista);
      o.scale.set(2 * d.avulso.meiaL * escala, 2 * d.avulso.meiaA * escala, 1);
    }
    // A placa do arquivo fica sozinha, fora dos atlas do andar.
    if (d.arquivo === "placa" && vista.tela && d.camera !== vista.camera) {
      d.camera = vista.camera;
      const ponto = o.position.clone().sub(vista.centro);
      const x = ponto.dot(vista.direita), y = ponto.dot(vista.acima);
      o.visible = !vista.screenLabels && o.scale.y * vista.px >= 16 && o.scale.y * vista.px <= 62
        && Math.abs(x) + o.scale.x / 2 <= vista.tela[0]
        && Math.abs(y) + o.scale.y / 2 <= vista.tela[1]
        && !sobControles(x, y, o.scale.x / 2, o.scale.y / 2, vista);
    }
    const mudouDeLado = (d.angulo ?? 0) !== vista.angulo;
    const mudouPlaca = (d.aberta ?? true) !== placas;
    const mudouBalao = d.baloes && d.camera !== vista.camera;
    if (!mudouDeLado && !mudouPlaca && !mudouBalao) continue;
    if (d.cortes) recuar(o, vista);
    if (mudouPlaca) {
      if (d.placaDaSala || d.placaDoProvedor) o.visible = placas;
      if (d.placaNoAtlas != null) {
        const cor = o.geometry.attributes.color;
        for (let i = d.placaNoAtlas; i < d.placaNoAtlas + 4; i++) cor.setW(i, placas ? 1 : 0);
        cor.needsUpdate = true;
      }
      d.aberta = placas;
    }
    if (mudouDeLado || d.cortes || mudouBalao) d.orientar?.(vista);
    if (mudouBalao) d.camera = vista.camera;
    d.angulo = vista.angulo;
  }
}
