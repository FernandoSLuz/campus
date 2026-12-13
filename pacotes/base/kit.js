// Peças comuns aos estilos. Tudo o que usa textura (rótulo, ícone, brilho, sombra falsa) nasce
// aqui e leva userData.kit = true: fora do kit, material com textura reprova na conferência.

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const coresUsadas = new Set();
const normalizar = (cor) => `#${new THREE.Color(cor).getHexString()}`;

/** Registra uma cor de cenário ou de estado como usada, para a conferência da paleta. */
export const registrarCor = (cor) => {
  const hex = normalizar(cor);
  coresUsadas.add(hex);
  return hex;
};
export const coresRegistradas = () => [...coresUsadas];

// Uma só passada, inclusive na malha recortada da gente e na faixa móvel dos cabos.
// Dois bytes por vértice guardam a sombra na base da peça e a luz própria de painéis e LEDs.
// As cores originais continuam intactas para a medição da bateria e para os quatro sinais.
function acabamentoDoCampus(shader) {
  shader.vertexShader = `
    attribute vec2 acabamento;
    varying vec2 vAcabamento;
    ${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vAcabamento = acabamento;")}`;
  shader.fragmentShader = `varying vec2 vAcabamento;\n${shader.fragmentShader}`.replace(
    "#include <opaque_fragment>",
    `
    // A câmera é ortográfica. A normal em espaço de vista dá uma luz rasante
    // contínua nos volumes curvos, sem variar com a posição ou o zoom da câmera.
    float contorno = 1.0 - clamp(normal.z, 0.0, 1.0);
    float brilho = max(dot(normal, vec3(-0.36, 0.59, 0.72)), 0.0);
    brilho *= brilho;
    brilho *= brilho;
    brilho *= brilho;
    brilho *= brilho;
    // O eixo vertical do mundo acompanha a câmera. A luz rebatida do piso é
    // quente e a do céu é fria. O tom de cada forma vem da própria paleta.
    float cima = dot(normal, viewMatrix[1].xyz);
    vec3 ambiente = mix(vec3(1.06, 0.985, 0.94), vec3(0.97, 1.0, 1.05), 0.5 + 0.5 * cima);
    float base = vAcabamento.x;
    float luz = vAcabamento.y;
    vec3 reflexo = vec3(0.78, 0.88, 1.0) * (0.068 * contorno * contorno + 0.098 * brilho);
    outgoingLight *= ambiente * (1.0 - base * (0.105 + 0.16 * base));
    outgoingLight += reflexo;
    // A faixa central de vidro recebe mais luz. Nas cores claras a contribuição
    // diminui antes de saturar, preservando os tons do plasma e das lâmpadas.
    float centro = 4.0 * base * (1.0 - base);
    vec3 margem = 1.0 - 0.64 * min(outgoingLight, vec3(1.0));
    outgoingLight += luz * margem * ((0.49 + 0.32 * centro) * diffuseColor.rgb + vec3(0.048, 0.06, 0.078));
    #include <opaque_fragment>
    `,
  );
}

export function materialDoCampus() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = acabamentoDoCampus;
  return material;
}

/** Interpola só as normais das superfícies curvas. Tampas, chanfros e bordas continuam nítidos. */
function arredondarNormais(junta, curvas) {
  const normais = junta.getAttribute("normal");
  const face = new THREE.Vector3(), lisa = new THREE.Vector3();
  for (const { inicio, alvo, peso } of curvas) {
    for (let i = 0; i < alvo.count; i++) {
      face.fromBufferAttribute(normais, inicio + i).lerp(lisa.fromBufferAttribute(alvo, i), peso).normalize();
      normais.setXYZ(inicio + i, face.x, face.y, face.z);
    }
  }
}

// The brush only paints positions and optional normals. Rebuilding a
// parametric shape and copying unused UVs used to dominate the first map
// build. Keep cached source shapes untouched when transforming each copy.
function brushGeometry(shape, normals) {
  const copy = new THREE.BufferGeometry();
  for (const key of normals ? ["position", "normal"] : ["position"]) {
    const attr = shape.getAttribute(key);
    if (attr) copy.setAttribute(key, shape.index ? attr : attr.clone());
  }
  // Expanding the index creates independent attributes, too.
  return shape.index ? copy.setIndex(shape.index).toNonIndexed() : copy;
}

/**
 * Pincel: junta muitas formas de cor chapada numa malha só (uma chamada de desenho).
 * Cada forma recebe uma cor da paleta; a cor vai nos vértices, sem textura.
 * `suave: true` guarda as normais de cada forma em vez de facetar: esfera, cápsula e caixa de quina
 * redonda saem lisas, e a caixa comum continua de quina viva. Serve para peça arredondada.
 */
export function pincel({ suave = false } = {}) {
  const partes = [], curvas = [], cortes = [];
  let total = 0;
  const adicionar = (geometria, cor, { x = 0, y = 0, z = 0, rotY = 0, rotX = 0, rotZ = 0, ordem = "XYZ", escala = 1, curva = 0, radial = false, emissao = 0 } = {}) => {
    const g = brushGeometry(geometria, (suave || curva > 0) && !radial);
    if (radial) {
      // Em gemas com detalhe zero o gerador entrega só a normal de cada face.
      g.setAttribute("normal", g.getAttribute("position").clone());
      g.normalizeNormals();
    }
    if (suave && !g.getAttribute("normal")) g.computeVertexNormals();
    const [ex, ey, ez] = Array.isArray(escala) ? escala : [escala, escala, escala];
    // applyMatrix4 leva as normais junto (pela matriz normal), então a escala desigual não as entorta.
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, ordem)),
        new THREE.Vector3(ex, ey, ez),
      ),
    );
    const c = new THREE.Color(registrarCor(cor));
    const pos = g.getAttribute("position"), n = pos.count;
    if (!suave && curva > 0 && g.hasAttribute("normal")) curvas.push({ inicio: total, alvo: g.getAttribute("normal"), peso: curva });
    total += n;
    const cores = new Float32Array(n * 3);
    let baixo = Infinity, alto = -Infinity;
    for (let i = 0; i < n; i++) {
      const altura = pos.getY(i);
      if (altura < baixo) baixo = altura;
      if (altura > alto) alto = altura;
      c.toArray(cores, i * 3);
    }
    const acabamento = new Uint8Array(n * 2);
    const luz = Math.round(255 * THREE.MathUtils.clamp(emissao, 0, 1));
    // Nas peças finas a variação é pequena. Uma face horizontal recebe o mesmo valor por inteiro.
    const escalaDaSombra = 255 / Math.max(0.35, alto - baixo);
    for (let i = 0; i < n; i++) {
      acabamento[2 * i] = Math.round((alto - pos.getY(i)) * escalaDaSombra);
      acabamento[2 * i + 1] = luz;
    }
    // A flat brush recomputes face normals after the pieces are merged.
    if (!suave) g.deleteAttribute("normal");
    g.setAttribute("acabamento", new THREE.BufferAttribute(acabamento, 2, true));
    g.setAttribute("color", new THREE.BufferAttribute(cores, 3));
    partes.push(g);
    return api;
  };
  const api = {
    /** Caixa de l (x) por a (y) por p (z), apoiada em y (a base fica em y). */
    caixa({ l, a, p, cor, x = 0, y = 0, z = 0, rotY = 0 }) {
      return adicionar(new THREE.BoxGeometry(l, a, p), cor, { x, y: y + a / 2, z, rotY });
    },
    /** Cilindro ou prisma (lados baixos) de raio r e altura a, apoiado em y. raioTopo opcional. */
    cilindro({ r, a, cor, lados = 12, raioTopo = r, x = 0, y = 0, z = 0, rotY = 0 }) {
      return adicionar(new THREE.CylinderGeometry(raioTopo, r, a, lados), cor, { x, y: y + a / 2, z, rotY });
    },
    /** Esfera de raio r com o centro em (x, y, z). `escala` [x, y, z] achata ou estica. */
    esfera({ r, cor, x = 0, y = 0, z = 0, escala = 1, gomos = 10 }) {
      return adicionar(new THREE.SphereGeometry(r, gomos, Math.max(8, Math.round(gomos * 0.7))), cor, { x, y, z, escala });
    },
    /** Cápsula em pé de raio r e altura total a, apoiada em y. */
    capsula({ r, a, cor, x = 0, y = 0, z = 0, rotX = 0, rotZ = 0, rotY = 0, escala = 1, gomos = 10 }) {
      return adicionar(new THREE.CapsuleGeometry(r, Math.max(0.001, a - 2 * r), 3, gomos), cor, { x, y: y + a / 2, z, rotX, rotY, rotZ, escala });
    },
    /** Caixa de quina redonda (raio), de l por a por p, apoiada em y. */
    caixaRedonda({ l, a, p, cor, raio = 0.08, x = 0, y = 0, z = 0, rotY = 0, rotX = 0, rotZ = 0 }) {
      return adicionar(new RoundedBoxGeometry(l, a, p, 1, Math.min(raio, l / 2, a / 2, p / 2)), cor, { x, y: y + a / 2, z, rotY, rotX, rotZ });
    },
    /** Qualquer geometria do three.js, já posicionada pelos parâmetros (inclui `escala`). */
    geometria(geometria, cor, transformacao) {
      return adicionar(geometria, cor, transformacao);
    },
    /** Quantas formas o pincel já tem: marca um ponto, para `pontos(desde)` devolver o que veio depois. */
    marca() {
      return partes.length;
    },
    /** Caixa das peças pintadas desde a marca. Permanece válida após juntar e recortar a malha. */
    limites(desde = 0, ate = partes.length) {
      const caixa = new THREE.Box3();
      const parte = new THREE.Box3();
      for (let i = desde; i < ate; i++) caixa.union(parte.setFromBufferAttribute(partes[i].getAttribute("position")));
      return caixa;
    },
    /** Os vértices ([x, y, z], no mundo) de cada forma pintada entre duas marcas (`ate` omitido: até agora), forma a forma. */
    partes(desde = 0, ate = partes.length) {
      const saida = [];
      for (let i = desde; i < ate; i++) {
        const pos = partes[i].getAttribute("position");
        const pontos = [];
        for (let k = 0; k < pos.count; k++) pontos.push([pos.getX(k), pos.getY(k), pos.getZ(k)]);
        saida.push(pontos);
      }
      return saida;
    },
    /** Onde as formas entre duas marcas ficam na malha que `malha()` fecha: o intervalo [início, fim) dos vértices. */
    vertices(desde = 0, ate = partes.length) {
      let inicio = 0;
      for (let i = 0; i < desde; i++) inicio += partes[i].getAttribute("position").count;
      let fim = inicio;
      for (let i = desde; i < ate; i++) fim += partes[i].getAttribute("position").count;
      return [inicio, fim];
    },
    /** Os vértices ([x, y, z], no mundo) das formas pintadas entre duas marcas, todos juntos. */
    pontos(desde = 0, ate = partes.length) {
      return api.partes(desde, ate).flat();
    },
    /** Faixa da maquete que baixa quando fica entre a câmera e a ação.
     * Mantém o pé da peça no lugar e as alturas originais para a volta. */
    recolher(desde, lado, piso) {
      const [de, ate] = api.vertices(desde);
      if (de < ate) cortes.push({ de, ate, lado, piso });
    },
    /** Fecha o pincel numa malha de faces chapadas. */
    malha() {
      if (!partes.length) return new THREE.Group();
      const junta = mergeGeometries(partes, false);
      if (!junta) throw new Error("could not merge the scene geometry");
      if (!suave) junta.computeVertexNormals();
      if (curvas.length) arredondarNormais(junta, curvas);
      const malha = new THREE.Mesh(junta, materialDoCampus());
      malha.userData.pincel = true;
      if (cortes.length) {
        const pos = junta.attributes.position;
        malha.userData.cortes = cortes.map((c) => ({
          ...c, escala: 1, alturas: Float32Array.from({ length: c.ate - c.de }, (_, k) => pos.getY(c.de + k)),
        }));
      }
      return malha;
    },
  };
  return api;
}

/** Desenho em canvas. Com `plano`, acompanha a orientação da superfície em vez de encarar a câmera. */
export function sprite(desenhar, { tamanho = 1, pixels = 128, larguraPx = pixels, alturaPx = pixels, plano = false } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = larguraPx;
  canvas.height = alturaPx;
  desenhar(canvas.getContext("2d"), larguraPx, alturaPx);
  const textura = new THREE.CanvasTexture(canvas);
  textura.colorSpace = THREE.SRGBColorSpace;
  const opcoes = { map: textura, transparent: true, depthWrite: false };
  const s = plano
    ? new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(opcoes))
    : new THREE.Sprite(new THREE.SpriteMaterial({ ...opcoes, depthTest: false }));
  s.scale.set((tamanho * larguraPx) / alturaPx, tamanho, 1);
  if (!plano) s.renderOrder = 10;
  s.userData.kit = true;
  return s;
}

/**
 * Rótulo de texto que sempre encara a câmera. `altura` é a altura da placa em módulos.
 * `icone` é um caractere opcional desenhado antes do texto (o estado nunca depende só da cor).
 */
export function rotulo(texto, { cor = "#1b1b1b", fundo = "#ffffff", borda = null, altura = 0.7, fonte = "600 44px system-ui, sans-serif", icone = "" } = {}) {
  const medida = document.createElement("canvas").getContext("2d");
  medida.font = fonte;
  const conteudo = icone ? `${icone} ${texto}` : texto;
  const larguraTexto = Math.ceil(medida.measureText(conteudo).width);
  const margem = 22;
  const alturaPx = 72;
  const larguraPx = larguraTexto + margem * 2;
  const s = sprite(
    (ctx, l, a) => {
      if (fundo) {
        ctx.fillStyle = fundo;
        ctx.beginPath();
        ctx.roundRect(2, 2, l - 4, a - 4, 16);
        ctx.fill();
      }
      if (borda) {
        ctx.strokeStyle = borda;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.roundRect(3, 3, l - 6, a - 6, 15);
        ctx.stroke();
      }
      ctx.font = fonte;
      ctx.fillStyle = cor;
      ctx.textBaseline = "middle";
      ctx.fillText(conteudo, margem, a / 2 + 2);
    },
    { tamanho: altura, larguraPx, alturaPx },
  );
  s.userData.rotulo = texto;
  return s;
}

/** Brilho redondo, para luz acesa sem pós-processamento. */
export function brilho(cor, { tamanho = 1.5, forca = 0.9 } = {}) {
  const c = new THREE.Color(registrarCor(cor));
  // getHexString devolve sRGB, que é o espaço em que o canvas 2D pinta.
  const css = [0, 2, 4].map((i) => parseInt(c.getHexString().slice(i, i + 2), 16)).join(", ");
  const s = sprite(
    (ctx, l) => {
      const g = ctx.createRadialGradient(l / 2, l / 2, 0, l / 2, l / 2, l / 2);
      g.addColorStop(0, `rgba(${css}, ${forca})`);
      g.addColorStop(1, `rgba(${css}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, l, l);
    },
    { tamanho },
  );
  s.material.blending = THREE.AdditiveBlending;
  return s;
}

// Shadows share a read-only gradient per opacity. Each mesh owns its texture
// so releasing a floor never invalidates a neighbouring floor or the map.
const shadowImages = new Map();
function shadowImage(opacidade) {
  if (shadowImages.has(opacidade)) return shadowImages.get(opacidade);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, `rgba(0, 0, 0, ${opacidade})`);
  g.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  // Custom packs may vary opacity continuously. Bound retained canvas memory.
  if (shadowImages.size >= 32) shadowImages.delete(shadowImages.keys().next().value);
  shadowImages.set(opacidade, canvas);
  return canvas;
}

/** Sombra falsa: mancha escura deitada no chão, de l por p módulos. */
export function sombra(l, p, { opacidade = 0.28, y = 0.02 } = {}) {
  const malha = new THREE.Mesh(
    new THREE.PlaneGeometry(l, p),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowImage(opacidade)), transparent: true, depthWrite: false }),
  );
  malha.rotation.x = -Math.PI / 2;
  malha.position.y = y;
  malha.userData.kit = true;
  malha.userData.sombra = opacidade;
  return malha;
}

/**
 * Placa deitada numa parede, de `largura` por `altura` módulos, virada para +z local (gire o objeto para
 * outra parede). Ao contrário do rótulo, ela não encara a câmera nem fica por cima de tudo: é uma peça
 * do mundo, com teste de profundidade, e quem está na frente dela a cobre.
 * Tem dois desenhos no mesmo canvas, um em cima do outro: `perto` (tudo) e `longe` (o essencial, em letra
 * grande). `userData.placaParede.usar("perto" | "longe")` troca o que aparece só pela coordenada de
 * textura, sem desenhar de novo.
 */
export function placaDeParede({ perto, longe = perto }, { largura, altura, larguraPx = 640, alturaPx = 200 }) {
  const canvas = document.createElement("canvas");
  canvas.width = larguraPx;
  canvas.height = alturaPx * 2;
  const ctx = canvas.getContext("2d");
  perto(ctx, larguraPx, alturaPx);
  ctx.save();
  ctx.translate(0, alturaPx);
  longe(ctx, larguraPx, alturaPx);
  ctx.restore();
  const textura = new THREE.CanvasTexture(canvas);
  textura.colorSpace = THREE.SRGBColorSpace;
  const geometria = new THREE.PlaneGeometry(largura, altura);
  const malha = new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false }));
  // Metade de cima do canvas é `perto`, a de baixo é `longe` (a coordenada v cresce para cima).
  const faixas = { perto: [0.5, 1], longe: [0, 0.5] };
  const uv = geometria.getAttribute("uv");
  malha.userData.kit = true;
  malha.userData.placaParede = {
    nivel: null,
    faixas,
    usar(nivel) {
      if (this.nivel === nivel) return false;
      const [v0, v1] = faixas[nivel];
      // PlaneGeometry: vértices 0 e 1 em cima, 2 e 3 embaixo.
      for (let i = 0; i < 4; i++) uv.setY(i, i < 2 ? v1 : v0);
      uv.needsUpdate = true;
      this.nivel = nivel;
      return true;
    },
  };
  malha.userData.placaParede.usar("perto");
  return malha;
}
