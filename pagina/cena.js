// A cena 3D. Desenha um andar por vez com o pacote de conteúdo e só gasta um quadro quando há motivo:
// o mundo mudou, você mexeu na câmera, ou alguém se mexe.
//
// Cada sala é um grupo à parte (a malha parada da sala e uma malha com a placa, as sombras e a marca),
// remontado só quando a sala muda. Quem se mexe (a gente) fica numa terceira malha por sala, refeita
// a partir de poses já desenhadas (guardadas por aparência e pose), e é a única coisa que anima.
//
// O relógio da animação tem três modos: "vivo" (quem trabalha digita, a até 12 quadros por segundo),
// "eventos" (só anima o que acontece: alguém entra ou sai, uma sala muda de estado, um modelo troca) e
// "parado" (nada anima; as mudanças aparecem prontas). Sem ninguém trabalhando e sem evento, não há
// laço: a cena parada não desenha. Com a aba escondida, também não.
//
// Quando só a gente se mexe, a cena redesenha apenas os retângulos da tela que mudaram (a caixa de
// cada pessoa antes e depois), com o resto do quadro guardado (preserveDrawingBuffer). Dá o mesmo
// desenho do quadro inteiro, pixel a pixel: a prova está em provas/app/recorte.mjs.

import * as THREE from "three";
import { createRendering } from "./rendering.js";
import * as kit from "/base/kit.js";
import * as marcas from "/base/marcas.js";
import * as modelos from "/base/modelos.js";
import { interpolarCamera, percursoDaPonte, pontoNaPonte, duracaoDoCaminho, planejarLeitura, poseAndando, QUADROS_POR_SEGUNDO, vistaDasBaias as vistaDasPassagens } from "./passagens.js";
import { ajustarCartazesSoltos, fatiar, indexarFrentes, juntar, juntarSala, normaisDasFaces, orientarMalhas, podarCostas, tirarSombras } from "./juntar.js";
import { criarSinalizacao } from "./sinalizacao.js";
import { createSteam } from "./steam.js";
import { criarEixos, ligarGestos, voltaCurta } from "./orbita.js";
import { pixelDensity, motionDensity, nomeDoRenderizador, perfilDeDesenho, watchViewport } from "./perfil.js";
import { T } from "/nucleo/textos.js";
import { historyCount, isSessionView } from "/nucleo/tools.js";
import { andarEmFoco, arrumarSensor, baiasDesenhadas, campusDoMundo, coresDosModelos, dadosDoAndar, plantaDoAndar, salasNoAndar, PONTE, DURACAO_DA_PASSAGEM } from "./mundo-para-cena.js";

// Andar um módulo "para cima" no chão sobe 1/√3 na tela.
const SUBIDA = 1 / Math.sqrt(3);
// Zoom de sala: 4,7 módulos de meia altura. Com 5, na forma "cheia" (a barra dos andares deixa o desenho com
// 693 px de altura a 1680×900) a maiúscula da placa de perto ficava com 12,9 px, abaixo dos 13 pedidos.
const ZOOM_DE_SALA = 4.7;
/** Zoom da mesa principal quando se clica no monitor: a baia enche a tela. */
const ZOOM_DA_TELA = 2.3;
/**
 * Nível de detalhe da gente (marco 4, item 1). Com até `TETO_DA_FIGURA_COMPLETA` pessoas no andar, a figura é a
 * completa em toda sala e em qualquer zoom (o andar inteiro de m1 a m3 fica como era). Com mais, a figura
 * completa vale só nas `SALAS_DE_PERTO` salas mais perto do centro da câmera (a sala em foco), até
 * `ZOOM_DA_FIGURA` (meia altura do quadro, em módulos) e a até `RAIO_DE_PERTO` módulos do centro; nas outras,
 * a de poucas faces (`simples`), igual em lugar, cor e pose. A conta é por sala e do mundo, não dos
 * pixels: o pior caso (96 subagentes) cabe no teto de triângulos em qualquer tela e em qualquer zoom.
 */
export const ZOOM_DA_FIGURA = 7.5;
export const TETO_DA_FIGURA_COMPLETA = 24;
export const SALAS_DE_PERTO = 2;
export const RAIO_DE_PERTO = 6;
export const MODOS = ["vivo", "eventos", "parado"];
/** Teto de quadros por segundo do laço (o stop-motion da gente é de 12). */
export const RITMO_PADRAO = QUADROS_POR_SEGUNDO;

// O pacote de conteúdo (marco 5): a página não importa arquivo nenhum de dentro dele. Quem abre a cena
// carrega o pacote (pagina/carregar-pacote.js) e o entrega aqui antes de `criarCena`. `Arquivo` e `Campus`
// são os grupos opcionais do pacote (null sem eles; `Campus` sem o grupo traz só o corpo de cada prédio, para
// a câmera e o teclado andarem no campus sem desenhá-lo).
let estilo = null;
let Arquivo = null;
let Campus = null;
/** O pacote carregado e normalizado (`normalizar` de pagina/pacote.js). */
export function usarPacote(pacote) {
  ({ estilo, Arquivo, Campus } = pacote);
}
/** O teto de quadros por segundo do modo leve. */
// O contrato pede até 6. A 6, Live custava 0,56 a 0,67 do normal (prova:aparelhos): o quadro leve sai só ~20% mais
// barato, porque o laço (pose, recorte) pesa mais que o preenchimento. A metade vem do ritmo.
export const QUADROS_DO_LEVE = 4;
/** Pixels por módulo a partir dos quais a placa da sala mostra tudo; abaixo, só o sinal e o nome curto. */
const PERTO_PX = 55;
/** Folga, em pixels, em volta da caixa de quem se mexe (antisserrilhado e arredondamento). */
const FOLGA_PX = 3;
/** Quantas poses desenhadas ficam guardadas. */
const TETO_DE_POSES = 600;
// O pulso do cabo da sala que trabalha: trechos acesos que correm da sala até o rack. A velocidade em
// módulos por segundo, a distância entre dois pulsos e o comprimento aceso de cada um. A 12 quadros por
// segundo, um pedaço (até 0,45) acende ou apaga a cada dois quadros, bem abaixo de três piscadas por
// segundo no mesmo lugar.
const PULSO = { velocidade: 2.4, periodo: 6, comprimento: 1.2 };

const materialDaGente = kit.materialDoCampus();
materialDaGente.userData.comum = true;

/**
 * @param relogioManual true: a cena não pede quadro nem arma o laço sozinha; quem desenha é `desenharJa(t)`
 *   (a prova do recorte e o filme, com o relógio deles).
 * @param recorte true (padrão): só redesenha o que muda quando só a gente se mexe; false: sempre o quadro
 *   inteiro (é a referência da prova); "estragado": esquece a caixa de antes (para provar que a prova pega);
 *   "pulso-estragado": redesenha o pulso dos cabos sem teste de profundidade (idem, para o pulso).
 */
export function criarCena(canvas, { aoEscolher = () => {}, openRequest = aoEscolher, openArchive = () => {}, aoAbrirTela = () => {}, aoVerUso = () => {}, aoMarcar = () => {}, aoEntrarNoPredio = () => {}, aoIrAoAndar = () => {}, aoErro = null, aoSuspender = () => {}, leve: comecarLeve = false, soltas: comecarSoltas = false, modo = "vivo", recorte = true, relogioManual = false, antialias, ritmo } = {}) {
  const eixos = criarEixos();
  const { olhar: OLHAR, direita: DIREITA, acima: ACIMA, chao: PARA_CIMA_NO_CHAO } = eixos;
  const horizontal = (x, z) => x * DIREITA.x + z * DIREITA.z;
  const vertical = (x, y, z) => x * ACIMA.x + y * ACIMA.y + z * ACIMA.z;
  const profundidade = (x, y, z) => x * OLHAR.x + y * OLHAR.y + z * OLHAR.z;
  const controles = canvas.closest(".mundo")?.querySelector("[data-camera]");
  let soltas = comecarSoltas;
  // Tira das malhas paradas os triângulos de costas para a câmera (mesmo desenho, menos peso). Só a prova
  // do peso desliga, para comparar os dois quadros.
  let podar = true;
  // Os distritos do sensor em blocos simples (só a medida de peso do item 1 do marco 3 usa).
  let sensorSimples = false;
  const perfil = perfilDeDesenho({ antialias, ritmo, renderizador: nomeDoRenderizador(), teto: RITMO_PADRAO });
  let passoMs = 1000 / perfil.ritmo;
  // `inteirica`: a troca de modelo desenhada dentro da malha da sala, como na prova do estilo (só para comparar).
  let inteirica = false;
  const renderizador = new THREE.WebGLRenderer({ canvas, antialias: perfil.antialias, powerPreference: "low-power", preserveDrawingBuffer: true });
  // Modo leve: densidade de pixel 1 (o resto do modo leve está em `definirLeve`).
  const densidade = (leve) => pixelDensity(canvas.clientWidth, canvas.clientHeight, globalThis.devicePixelRatio, leve, 2);
  const tamanho = new THREE.Vector2();
  renderizador.setClearColor(estilo.fundo);
  renderizador.autoClear = false;
  renderizador.info.autoReset = false;
  const cena = new THREE.Scene();
  const sinalizacao = criarSinalizacao(canvas, pedirQuadro);
  const sol = new THREE.DirectionalLight(estilo.luz.direcional.cor, estilo.luz.direcional.intensidade);
  sol.position.set(...estilo.luz.direcional.posicao);
  const orbital = estilo.nome === "Orbital";
  if (orbital || estilo.nome === "Studio") {
    sol.position.set(...(orbital ? [9,13,6] : [-10,14,8]));
    sol.intensity *= 1.39;
    sol.color.set(orbital ? 0xcce8ff : 0xffe0b8);
  }
  const fill = new THREE.AmbientLight(estilo.luz.ambiente.cor, estilo.luz.ambiente.intensidade * .68);
  cena.add(sol, fill);
  const rendering = createRendering(renderizador,cena,{ theme: orbital ? "orbital" : "studio", mode: "map", sun: sol, profile: perfil });
  const raiz = new THREE.Group();
  const steam = createSteam();
  raiz.add(steam.mesh);
  const destaque = new THREE.Group();
  const selos = new THREE.Group();
  // O nome aparece no inventário: a prova conta os selos ("+1" e o visto) que ficaram na cena.
  selos.name = "selos";
  cena.add(raiz, destaque, selos);

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 600);
  // `maiorChamadas` e `maiorTriangulos` guardam o quadro inteiro mais pesado já desenhado, não só o último.
  const medidas = { voos: 0, podados: 0, pulsos: 0, pecasDoPulso: 0, faixasCriadas: 0, malhasDeGente: 0, reusosDeGente: 0, cabos: 0, quadros: 0, inteiros: 0, recortados: 0, passadas: 0, areaRecortada: 0, chamadasRecortadas: 0, armados: 0, montagens: 0, montagensDeSala: 0, maiorChamadas: 0, maiorTriangulos: 0, juntado: null, ultimoRemontarSalaMs: null, montagensDoSensor: 0, moveis: 0 };
  const v = {
    mundo: null,
    projeto: null,
    dados: null,
    planta: null,
    ctx: null,
    atual: null,
    rack: null,
    alvo: new THREE.Vector3(),
    zoom: 14,
    enquadre: null,
    pendente: 0,
    armado: 0,
    fixo: false,
    inteiro: false,
    deslize: null,
    trocas: new Map(),
    desdes: new Map(),
    estados: new Map(),
    andar: null,
    assinaturaDoAndar: null,
    salas: new Map(),
    nivel: "perto",
    // O modo leve concentra os detalhes na sala que ocupa a tela.
    figura: "completa",
    leve: Boolean(comecarLeve),
    // Para as provas: "completa" ou "simples" em qualquer zoom (null: pelo zoom).
    figuraForcada: null,
    modo: MODOS.includes(modo) ? modo : "vivo",
    redesenhar: true,
    versaoDaCamera: 0,
    camera: "",
    agora: 0,
    lista: null,
    // Coberta pelo painel da tela do computador: o laço para.
    coberta: false,
    aoFimDoDeslize: null,
    // Quem entra ou sai das baias e quando (ms): chave do ator (a do fantasma, para quem sai) → { sala, tipo: "entra" | "sai", baia, modelo, inicio, fim }.
    // Enquanto quem entra não senta, a baia fica apagada; enquanto quem sai não levanta, ela fica acesa.
    passagens: new Map(),
    // A baia desenhada de cada subagente no mundo de agora (baiasDesenhadas; a vaga é a que o servidor deu).
    baias: new Map(),
    // A obra de cada baia que sobe ou vai ser desmontada: "sala:baia" → { sobe, desce }, cada um { inicio, fim, de } em ms
    // (`de`: quanto da baia já existia quando a obra foi marcada). Baia sem obra existe se tem dono, e pronto.
    obras: new Map(),
    // Retângulos da tela que a obra sujou neste quadro (a baia subindo ou sendo desmontada).
    sujas: [],
    // Cada pessoa desenhada é um corpo (número único): quem sai e volta tem dois, e um não passa pelo outro.
    corpos: 0,
    // Os cabos do andar (malha própria, fora do andar) e o estado do pulso: os pedaços acesos agora.
    cabos: null,
    assinaturaDosCabos: null,
    // O sensor de atividade (marco 3): os distritos (grupo parado, remontado quando muda e sujando só a caixa
    // do que mudou), a ferramenta de cada sala (malha à parte) e o que se move (engrenagens, caminhão,
    // visitante: uma malha só, refeita a cada passo, sempre o mesmo objeto). `sujas`: caixas no mundo que o
    // próximo quadro redesenha por recorte. `memoria`: a vaga de cada tipo de ferramenta e de cada PR.
    sensor: novoSensor(),
  };
  function novoSensor() {
    return { memoria: null, grupo: null, assinatura: null, itens: new Map(), placasDoAtlas: {}, assinaturasDosAtlas: null, atlasDasBancadas: null, ferramentas: null, assinaturaDasFerramentas: null, itensDasFerramentas: new Map(), moveis: null, assinaturaDosMoveis: null, caixasDosMoveis: new Map(), placaDoVisitante: null, saidas: new Map(), visitante: null, prsAntes: null, visitantesAntes: null, sujas: [], estragar: null };
  }

  // O pulso redesenha só o topo dos pedaços que acendem ou apagam, por cima do quadro guardado e com o
  // teste de profundidade (o que está na frente do cabo continua na frente). Numa cena à parte com as
  // mesmas luzes e o mesmo material: a cor sai igual à do quadro inteiro.
  const cenaDoPulso = new THREE.Scene();
  const pulseSun = sol.clone();
  cenaDoPulso.add(pulseSun,fill.clone());
  const malhaDoPulso = new THREE.Mesh(new THREE.BufferGeometry(), null);
  malhaDoPulso.frustumCulled = false;
  cenaDoPulso.add(malhaDoPulso);
  const corDoPulso = new THREE.Color(estilo.paleta.estado.trabalhando);
  // Quem pede menos movimento no sistema não vê o pulso: o cabo fica parado, como no modo "eventos".
  const pedeMenosMovimento = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null;
  pedeMenosMovimento?.addEventListener?.("change", () => {
    if (pedeMenosMovimento.matches && v.giro?.coast) v.giro=null;
    if (pedeMenosMovimento.matches && v.deslize?.coast) pararDeslize(true);
    if (pedeMenosMovimento.matches && v.deslize?.zoomInput) {
      v.alvo.copy(v.deslize.paraAlvo);
      v.zoom = v.deslize.paraZoom;
      pararDeslize();
    }
    if (v.dados) atualizarSensor(relogioManual ? v.agora : performance.now());
    v.redesenhar = true;
    pedirQuadro();
  });

  // --- O laço -------------------------------------------------------------------------------------

  let offscreen = false;
  function pedirQuadro() {
    if (offscreen || relogioManual || v.coberta || v.suspensa || v.fechada) return;
    if (!v.pendente && document.visibilityState !== "hidden") {
      v.pendente = requestAnimationFrame((t) => {
        try {
          desenhar(t, true);
        } catch (erro) {
          desarmar();
          if (aoErro) aoErro(erro);
          else throw erro;
        }
      });
    }
  }
  /** Arma o próximo passo no ritmo do desenho. Com a aba escondida, não arma. */
  function armar(gestosDistantes = false, intervaloMinimo = 0) {
    if (relogioManual) return;
    if (offscreen || v.pendente || v.coberta || v.suspensa || v.fechada || document.visibilityState === "hidden") return;
    // A câmera acompanha a tela só durante a navegação. Uma espera de Live (até 400 ms no modo
    // leve) não deve represar o gesto. Ao chegar, a cena retoma seu ritmo ou para de vez.
    if (v.deslize || v.giro) {
      clearTimeout(v.armado);
      v.armado = 0;
      return pedirQuadro();
    }
    if (v.armado) return;
    const agora = performance.now();
    // Na vista geral, um toque de tecla percorre cerca de um pixel. No
    // leve, poupar desenhos desses gestos repetidos, mantendo o ritmo
    // das caminhadas, das obras, das travessias e da sala em foco.
    const intervaloLeve = gestosDistantes ? 400 : 1000 / QUADROS_DO_LEVE;
    const passo = Math.max(passoMs, intervaloMinimo, v.leve ? intervaloLeve : 0);
    const proximo = (Math.floor(agora / passo) + 1) * passo;
    medidas.armados += 1;
    v.armado = setTimeout(() => {
      v.armado = 0;
      pedirQuadro();
    }, Math.max(1, proximo - agora));
  }
  // Only resize at a frame boundary. A single unanimated step stays sharp.
  // After a drag, orbit or zoom, restore full size even in Events only or Off.
  let input = false, pinch = false, lastMotion = -Infinity, missed = 0, moving = false, settle;
  function stopMotion() {
    clearTimeout(settle);
    input = pinch = moving = false;
    missed = 0;
    lastMotion = -Infinity;
  }
  function motionFrame(now) {
    if (relogioManual || !(input || v.giro || v.deslize)) return;
    const sequence = v.deslize || v.giro || pinch;
    pinch = false;
    input = false;
    const gap = now - lastMotion;
    lastMotion = now;
    // On software WebGL, a single full-size redraw can exceed the idle
    // delay. Recognise the next input as part of that same slow gesture.
    const repeated = perfil.software && gap <= 650;
    if (gap > 160 && !sequence && !repeated && !moving) {
      missed = 0;
      return;
    }
    // Ignore a single late frame. Once the buffer shrinks, keep the same
    // resolution through this gesture to avoid reallocating on every frame.
    // Animated moves are a sequence from their very first frame. Avoid painting
    // a full-size software frame and then reallocating twice mid-gesture.
    if ((sequence || repeated) && perfil.software) missed = 2;
    else if (missed < 2) {
      // Keep ordinary 30 Hz pinch gestures sharp on hardware phones.
      const late = v.leve && !perfil.software ? 45 : 22;
      missed = gap > late && gap <= 160 ? missed + 1 : 0;
    }
    moving = true;
    clearTimeout(settle);
    settle = setTimeout(() => {
      // A pending input can already own the next RAF. Never clear it or
      // allocate a native-size buffer in the middle of that drag.
      if (v.pendente && (input || v.deslize || v.giro)) return;
      const reduced = renderizador.getPixelRatio() !== densidade(v.leve);
      stopMotion();
      if (reduced || rendering.effects.passes === 3) { v.redesenhar = true; pedirQuadro(); }
    }, 160);
  }
  function desarmar() {
    stopMotion();
    if (v.pendente) cancelAnimationFrame(v.pendente);
    if (v.armado) clearTimeout(v.armado);
    v.pendente = 0;
    v.armado = 0;
  }
  const unwatch = relogioManual ? () => {} : watchViewport(canvas, (hidden) => {
    offscreen = hidden;
    if (hidden) return desarmar();
    v.redesenhar = true;
    pedirQuadro();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") return desarmar();
    // De volta: o quadro guardado pode ter sido perdido; redesenha inteiro e volta a animar se for o caso.
    v.redesenhar = true;
    pedirQuadro();
  });

  // O navegador pode descartar o contexto de uma aba no celular. O three.js
  // recria os recursos. A cena ainda precisa de um quadro inteiro, inclusive
  // com o movimento desligado ou se o painel de uso só fechar mais tarde.
  function suspender(e) {
    e.preventDefault();
    v.suspensa = true;
    desarmar();
    aoSuspender(true);
  }
  function retomar() {
    rendering.restore();
    v.suspensa = false;
    v.redesenhar = true;
    aoSuspender(false);
    pedirQuadro();
  }
  canvas.addEventListener("webglcontextlost", suspender);
  canvas.addEventListener("webglcontextrestored", retomar);

  // Uma janela pode trocar de monitor sem mudar o tamanho lógico do canvas.
  let escala;
  function observarEscala(mudou) {
    escala = globalThis.matchMedia?.(`(resolution: ${globalThis.devicePixelRatio || 1}dppx)`);
    escala?.addEventListener?.("change", observarEscala, { once: true });
    if (mudou) pedirQuadro();
  }
  observarEscala();
  const changeResolution = () => pedirQuadro();
  canvas.addEventListener("campus:resolution", changeResolution);

  function ajustarTamanho() {
    const l = Math.max(1, canvas.clientWidth);
    const a = Math.max(1, canvas.clientHeight);
    const native = densidade(v.leve);
    const pr = moving ? motionDensity(l, a, native, {
      software: perfil.software, light: v.leve, slow: missed >= 2,
    }) : native;
    // Comparar dimensões CSS. A conversão para pixels inteiros é do
    // renderizador. Arredondar aqui pode limpar o buffer a cada quadro.
    renderizador.getSize(tamanho);
    if (tamanho.x !== l || tamanho.y !== a || renderizador.getPixelRatio() !== pr) {
      renderizador.setDrawingBufferSize(l, a, pr);
      v.redesenhar = true;
    }
    return l / a;
  }

  function apontarCamera(proporcao) {
    // O recuo abre espaço para os lotes mais distantes no celular.
    const recuo = v.campus?.mostrado ? Math.max(200, v.zoom * 2.2 * Math.max(1, proporcao)) : 200;
    cam.position.copy(v.alvo).addScaledVector(OLHAR, recuo);
    cam.lookAt(v.alvo);
    // Limitar a profundidade à fatia visível melhora a precisão nas quinas
    // de perto. Pela ortográfica, um raio no topo da tela parte zoom * ACIMA.y
    // acima do alvo e desce OLHAR.y por unidade. A margem inclui placas,
    // viajantes e coberturas acima do chão e o porão abaixo.
    const faixa = v.zoom * ACIMA.y + Math.abs(v.alvo.y);
    cam.near = Math.max(0.1, recuo - (faixa + (v.campus?.mostrado ? 88 : 20)) / OLHAR.y);
    cam.far = recuo + (faixa + 8) / OLHAR.y;
    cam.top = v.zoom;
    cam.bottom = -v.zoom;
    cam.left = -v.zoom * proporcao;
    cam.right = v.zoom * proporcao;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    eixos.px = canvas.clientHeight / (2 * v.zoom);
    // The interactive map uses the same legible, clickable labels at every
    // angle. Standalone pack renderers still draw their physical signs.
    eixos.placas = !sinalizacao;
    eixos.screenLabels = !!sinalizacao;
    const chave = `${cam.position.toArray().map((n) => n.toFixed(5))}|${v.zoom.toFixed(5)}|${proporcao.toFixed(5)}|${canvas.width}x${canvas.height}`;
    if (chave !== v.camera) {
      v.camera = chave;
      v.versaoDaCamera += 1;
      eixos.camera = v.versaoDaCamera;
      eixos.centro = v.alvo;
      eixos.tela = [v.zoom * proporcao, v.zoom];
      // As etiquetas de HTML e os sprites no atlas compartilham a mesma
      // área livre, medida uma vez por ajuste da câmera em pixels CSS.
      eixos.controles = controles?.offsetWidth && controles.offsetTop + controles.offsetHeight > canvas.offsetTop
        ? { l: controles.offsetWidth + 20, a: controles.offsetHeight + 20 }
        : null;
      v.redesenhar = true;
    }
  }

  /** Centro e zoom que deixam o andar, os servidores, a praça e o título inteiros no quadro. */
  function enquadrar(proporcao) {
    const P = v.planta;
    const retangulos = [P.ANDAR, P.DATA_CENTER, P.PRACA].map(({ centro, tamanho }) => ({ centro, tamanho, altura: 4.5 }));
    // O título fica num totem fora da quina da laje: ele também tem de caber (placa de até 3,2 de largura, a 2,6 de altura).
    if (P.TITULO) retangulos.push({ ...P.TITULO, altura: P.TITULO.altura ?? 2.6 });
    // Os distritos do sensor: a faixa atrás da fileira do fundo (medida para caber sem mudar o enquadre).
    if (v.dados?.laboratorio && estilo.lugarDosDistritos) retangulos.push(estilo.lugarDosDistritos(P).retangulo);
    // O porão do arquivo (em corte, abaixo do chão) e a placa dele, na frente (uma placa de até ~6 de largura):
    // o enquadre só abre para eles quando ficariam cortados. Onde já cabiam, o quadro do andar é o de antes.
    const porao = [];
    if (P.PORAO) {
      const { x0, x1, z0, z1, fundo } = P.PORAO;
      porao.push({ centro: [(x0 + x1) / 2, (z0 + z1) / 2], tamanho: [x1 - x0, z1 - z0], altura: -fundo });
      // A placa (Arquivo.LUGAR_DA_PLACA, "Archive · 24" tem ~4,6 de largura): a caixa de 3,3 dá ±2,3 na tela.
      porao.push({ centro: Arquivo.LUGAR_DA_PLACA, tamanho: [3.3, 3.3], altura: 1.7 });
    }
    const quadro = (lista) => {
      const cantos = lista.flatMap(({ centro: [x, z], tamanho: [l, p], altura }) => [-1, 1].flatMap((sx) => [-1, 1].flatMap((sz) => [0, altura].map((y) => new THREE.Vector3(x + (sx * l) / 2, y, z + (sz * p) / 2)))));
      let [h0, h1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const c of cantos) {
        const h = c.dot(DIREITA);
        const s = c.dot(ACIMA);
        [h0, h1, v0, v1] = [Math.min(h0, h), Math.max(h1, h), Math.min(v0, s), Math.max(v1, s)];
      }
      const [ch, cv] = [(h0 + h1) / 2, (v0 + v1) / 2];
      // O ponto do chão que cai no meio do quadro.
      const alvo = new THREE.Vector3().addScaledVector(DIREITA, ch).addScaledVector(PARA_CIMA_NO_CHAO, cv / SUBIDA);
      const zoom = Math.max((v1 - v0) / 2, (h1 - h0) / 2 / proporcao) * 1.05;
      return { alvo, zoom, ch, cv };
    };
    const base = quadro(retangulos);
    const cabe = porao.every(({ centro: [x, z], tamanho: [l, p], altura }) =>
      [-1, 1].every((sx) => [-1, 1].every((sz) => [0, altura].every((y) => {
        const [X, Z] = [x + (sx * l) / 2, z + (sz * p) / 2];
        const h = horizontal(X, Z);
        const s = vertical(X, y, Z);
        return Math.abs(h - base.ch) <= base.zoom * proporcao && Math.abs(s - base.cv) <= base.zoom;
      }))),
    );
    const { alvo, zoom } = cabe ? base : quadro([...retangulos, ...porao]);
    return { alvo, zoom };
  }

  function soltar(grupo) {
    grupo.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat().filter(Boolean)) {
        if (m.userData.comum) continue;
        if (!o.userData.texturaComum) m.map?.dispose();
        m.dispose();
      }
    });
    grupo.removeFromParent();
    v.lista = null;
  }

  function cores() {
    const c = estilo.paleta.camadas;
    const t = v.dados.tons;
    // Dois modelos do mesmo andar nunca dividem a cor (enquanto houver cor livre na paleta).
    const indice = coresDosModelos(v.dados, c.modelos.length);
    return { ambiente: c.ambientes[t.ambiente % c.ambientes.length], projeto: c.projetos[t.projeto % c.projetos.length], modelo: (id) => c.modelos[indice[id] ?? (t.modelos[id] ?? 0) % c.modelos.length] };
  }

  const faseDa = (troca, agora) => Math.min(1, Math.max(0, (agora - troca.inicio) / (modelos.DURACAO_DA_TROCA * 1000)));

  /** O que o estilo recebe para desenhar o andar. */
  const lerDados = () => {
    const dados = dadosDoAndar(v.mundo, v.projeto, { fabricanteDoModelo: marcas.fabricanteDoModelo, destaque: v.rack, trocas: Object.fromEntries([...v.trocas].map(([id, t]) => [id, t.de])) });
    if (!dados) return dados;
    // As vagas das bancadas e dos contêineres, com a memória do andar (nada muda de lugar).
    const arrumado = arrumarSensor(dados, v.sensor.memoria);
    v.sensor.memoria = arrumado.memoria;
    return arrumado.dados;
  };

  /** Como as baias de uma sala aparecem no instante `agora` (ms): as apagadas de quem ainda entra e as acesas de quem ainda não saiu. */
  function vistaDasBaias(id, agora) {
    return vistaDasPassagens([...v.passagens.values()].filter((p) => p.sala === id), agora);
  }
  /** A baia tem dono: alguém dos dados (sentado ou chegando) ou quem já saiu dos dados e ainda não levantou. */
  const baiaComDono = (id, baia) => [...(v.baias.get(id)?.values() ?? [])].includes(baia) || [...v.passagens.values()].some((p) => p.tipo === "sai" && p.sala === id && p.baia === baia);
  /**
   * Quanto da baia existe no instante `agora` (ms): 0 nada, 1 pronta. Sem obra marcada, a baia existe se tem
   * dono. Subindo, vai de `de` a 1; o desmonte só conta depois de começar (até lá a baia fica pronta).
   */
  function presencaDaBaia(id, baia, agora) {
    const o = v.obras.get(`${id}:${baia}`);
    if (o?.desce && agora >= o.desce.inicio) return o.desce.de * Math.max(0, 1 - (agora - o.desce.inicio) / (o.desce.fim - o.desce.inicio));
    if (o?.sobe) return Math.min(1, o.sobe.de + (1 - o.sobe.de) * Math.max(0, (agora - o.sobe.inicio) / (o.sobe.fim - o.sobe.inicio)));
    if (o?.desce) return 1;
    return baiaComDono(id, baia) ? 1 : 0;
  }
  /** As baias de uma sala no instante `agora`: as prontas (a sala as desenha) e as em obra, com quanto de cada uma existe. */
  function vistaDasObras(id, agora) {
    const prontas = [];
    const emObra = [];
    for (let baia = 0; baia < estilo.BAIAS; baia++) {
      const f = presencaDaBaia(id, baia, agora);
      if (f >= 1) prontas.push(baia);
      else if (f > 0) emObra.push({ baia, f });
    }
    return { prontas, emObra };
  }
  /** O que, mudando, remonta uma sala. */
  const assinaturaDaSala = (sala, troca, agora) => {
    const obras = vistaDasObras(sala.id, agora);
    // A ferramenta em uso não remonta a sala: ela fica numa malha à parte (montarFerramentas).
    return JSON.stringify([{ ...sala, ferramenta: undefined }, v.dados.tons, troca ? faseDa(troca, agora) >= 0.5 : null, inteirica, v.planta.SALAS[sala.id].centro, vistaDasBaias(sala.id, agora), obras.prontas, obras.emObra.map((o) => o.baia)]);
  };

  // --- Montagem: o andar e cada sala ------------------------------------------------------------

  /** O que o andar (fora das salas) mostra: se não mudou, ele não é remontado. */
  function assinaturaDoAndar(dados, planta) {
    const daFila = new Set(dados.voce.fila.map((f) => f.sala));
    return JSON.stringify({
      ambiente: dados.ambiente,
      andar: dados.andar,
      porao: Boolean(planta.PORAO),
      // O visitante não remonta o andar: ele é da malha do que se move.
      voce: { ...dados.voce, visitantes: undefined },
      // A placa acompanha a origem, mesmo com nome personalizado e catálogo vazio.
      provedores: dados.provedores.map((p) => ({
        id: p.id, nome: p.nome, origem: p.origem, selecionado: p.selecionado, parcial: p.parcial,
        aguardando: p.aguardando, emCurso: p.emCurso, cota: p.cota, saldos: p.saldos, reset: p.reset,
        estado: p.estado ?? null, janela: p.janela ?? null, creditos: p.creditos ?? null,
        racks: modelos.racksDoProvedor(p).map((m) => m.id),
      })),
      tons: dados.tons,
      colunas: planta.colunas,
      salas: dados.salas.map((s) => (daFila.has(s.id) ? [s.id, s.vaga, s.nome, s.modelo] : [s.id, s.vaga])),
    });
  }

  function montarAndar() {
    if (v.andar) soltar(v.andar);
    v.andar = new THREE.Group();
    const feito = estilo.montarAndar(v.ctx, v.andar, { screenLabels: !!sinalizacao });
    // As placas de pé do andar (as dos provedores): o nível de detalhe e as linhas, para a medida.
    v.placasDoAndar = feito?.placasDosProvedores ?? [];
    v.alvosDosProvedores = feito?.alvosDosProvedores ?? [];
    // Anchor the overlay to the actual row of cabinets in this pack. Model
    // counts vary, and the centre of the surrounding bay can be well off it.
    v.rackBounds = new Map();
    for (const { provedor, tipo, caixa } of v.alvosDosProvedores) {
      if (tipo !== "rack") continue;
      if (!v.rackBounds.has(provedor)) v.rackBounds.set(provedor, new THREE.Box3());
      v.rackBounds.get(provedor).union(caixa);
    }
    v.filaDoAndar = feito?.filaNaTela ?? { placas: [], outras: [] };
    v.andar.traverse((o) => o.userData.placaParede?.usar(v.nivel));
    if (podar) medidas.podados += podarCostas(v.andar);
    if (v.leve) tirarSombras(v.andar);
    medidas.juntado = soltas ? null : juntar(v.andar);
    ajustarCartazesSoltos(v.andar);
    medidas.fatiado = soltas ? null : fatiar(v.andar);
    raiz.add(v.andar);
    medidas.montagens += 1;
    v.redesenhar = true;
    v.lista = null;
  }

  /** Monta (ou remonta) uma sala. Quem andava continua andando; quem saía continua saindo. */
  function montarSala(sala, agora) {
    const t0 = performance.now();
    const antiga = v.salas.get(sala.id);
    const grupo = new THREE.Group();
    const troca = v.trocas.get(sala.id);
    const fase = troca ? faseDa(troca, agora) : 1;
    const vista = vistaDasBaias(sala.id, agora);
    const feito = estilo.montarSala(v.ctx, sala, grupo, { fase, trocaSeparada: !inteirica, baiasVazias: new Set(vista.vazias), baiasDeQuemSai: vista.deQuemSai, baiasProntas: new Set(vistaDasObras(sala.id, agora).prontas) });
    const { centro } = v.planta.SALAS[sala.id];
    if (podar) medidas.podados += podarCostas(grupo);
    if (v.leve) tirarSombras(grupo);
    const juntada = soltas ? null : juntarSala(grupo, centro);
    ajustarCartazesSoltos(grupo);
    if (!soltas) fatiar(grupo);
    let usar = juntada?.usar ?? null;
    if (!juntada) grupo.traverse((o) => o.userData.placaParede && (usar = (nivel) => o.userData.placaParede.usar(nivel)));
    usar?.(v.nivel);
    const registro = {
      id: sala.id,
      sala,
      grupo,
      gente: null,
      atores: new Map(),
      figura: "completa",
      monitor: feito.monitor,
      placa: feito.placa ?? null,
      letreiro: feito.letreiro,
      soltos: null,
      obra: null,
      metade: fase < 0.5 ? 0 : 1,
      usar,
      assinatura: assinaturaDaSala(sala, troca, agora),
    };
    const desde = v.desdes.get(sala.id) ?? -Infinity;
    for (const ator of feito.atores) {
      const antes = antiga?.atores.get(ator.chave);
      // Quem a conta de baias mudou de baia sem sair dos dados não leva a caminhada (nem o selo dela): o
      // caminho era o da baia antiga.
      const mesmaBaia = antes?.ator.baia === ator.baia;
      registro.atores.set(ator.chave, { ator: { ...ator, desde }, corpo: antes?.corpo ?? ++v.corpos, caminhada: mesmaBaia ? (antes?.caminhada ?? null) : null, selo: mesmaBaia ? (antes?.selo ?? null) : null, caixa: antes?.caixa ?? null, assinatura: null, pose: null });
    }
    // Quem estava saindo continua saindo, por cima da sala nova.
    for (const [chave, st] of antiga?.atores ?? []) if (st.fantasma && st.caminhada) registro.atores.set(chave, st);
    if (antiga) {
      // Quem não passou para a sala nova leva o selo junto (pelo selo, não pela chave: a chave pode ter outro dono).
      const ficaram = new Set([...registro.atores.values()].map((st) => st.selo).filter(Boolean));
      for (const st of antiga.atores.values()) if (st.selo && !ficaram.has(st.selo)) tirarSelo(st);
      soltar(antiga.grupo);
      if (antiga.gente) soltar(antiga.gente);
      if (antiga.soltos) soltar(antiga.soltos);
      if (antiga.obra) soltar(antiga.obra);
    }
    raiz.add(grupo);
    v.salas.set(sala.id, registro);
    if (registro.letreiro) girarLetreiro(registro, fase);
    desenharObra(registro, agora);
    medidas.montagens += 1;
    medidas.montagensDeSala += 1;
    medidas.ultimoRemontarSalaMs = performance.now() - t0;
    v.redesenhar = true;
    v.lista = null;
    return registro;
  }

  function tirarSala(id) {
    const r = v.salas.get(id);
    if (!r) return;
    for (const st of r.atores.values()) tirarSelo(st);
    soltar(r.grupo);
    if (r.gente) soltar(r.gente);
    if (r.soltos) soltar(r.soltos);
    if (r.obra) soltar(r.obra);
    for (const chave of [...v.obras.keys()]) if (chave.startsWith(`${id}:`)) v.obras.delete(chave);
    v.salas.delete(id);
    v.redesenhar = true;
  }

  /** Redesenha as baias em obra de uma sala (malha à parte, por cima da sala parada) como estão em `agora`. */
  function desenharObra(r, agora) {
    // O que muda na tela: onde a obra estava e onde passa a estar (a caixa das duas malhas).
    const suja = new THREE.Box3();
    if (r.obra) {
      suja.expandByObject(r.obra);
      soltar(r.obra);
    }
    r.obra = null;
    const { emObra } = vistaDasObras(r.id, agora);
    if (emObra.length && estilo.montarObra) {
      r.obra = new THREE.Group();
      r.obra.name = "obra";
      r.obra.add(estilo.montarObra(v.ctx, r.sala, emObra));
      raiz.add(r.obra);
      suja.expandByObject(r.obra);
    }
    v.lista = null;
    return suja.isEmpty() ? null : suja;
  }

  /**
   * Anda as obras até `agora` (ms): a que terminou sai da conta, a sala em que uma baia ficou pronta ou
   * sumiu é remontada, e a baia em obra é redesenhada: só o retângulo dela entra em `v.sujas`, e o quadro
   * sai por recorte, como o de quem anda. Devolve se ainda há obra marcada.
   */
  function acertarObras(agora) {
    if (!v.obras.size || !v.dados) return false;
    const ativas = new Set();
    const salas = new Set();
    for (const [chave, o] of v.obras) {
      const id = chave.slice(0, chave.lastIndexOf(":"));
      salas.add(id);
      if (o.sobe || (o.desce && agora >= o.desce.inicio)) ativas.add(id);
      if (o.sobe && agora >= o.sobe.fim) o.sobe = null;
      if (o.desce && agora >= o.desce.fim) o.desce = null;
      if (!o.sobe && !o.desce) v.obras.delete(chave);
    }
    for (const id of salas) {
      const sala = v.dados.salas.find((s) => s.id === id);
      const r = v.salas.get(id);
      if (!sala || !r) continue;
      if (r.assinatura !== assinaturaDaSala(sala, v.trocas.get(id), agora)) montarSala(sala, agora);
      else if (ativas.has(id)) {
        const suja = desenharObra(r, agora);
        if (suja) v.sujas.push(naTela(suja));
      }
    }
    return v.obras.size > 0;
  }

  /** Redesenha o letreiro avulso de uma sala em troca de modelo, na fase dada. */
  function girarLetreiro(r, fase) {
    if (r.soltos) soltar(r.soltos);
    r.soltos = null;
    if (!r.letreiro) return;
    r.soltos = new THREE.Group();
    r.soltos.add(...r.letreiro(fase));
    raiz.add(r.soltos);
    v.lista = null;
  }

  /** Acerta o andar e as salas com os dados novos, remontando só o que mudou. */
  /** O que, mudando, refaz os cabos: a planta, os racks de cada provedor e o rack de cada sala (o pulso não entra). */
  function assinaturaDosCabos(dados, planta) {
    return JSON.stringify({
      colunas: planta.colunas,
      provedores: dados.provedores.map((p) => [p.id, p.estado, p.cota === 0 && !p.parcial, modelos.racksDoProvedor(p).map((m) => m.id)]),
      salas: dados.salas.map((s) => [s.id, s.vaga, s.cabo?.provedor ?? null, s.cabo?.modelo ?? null]),
    });
  }

  /** Monta os cabos do andar numa malha só, num grupo à parte: o pulso muda a cor dela e nada se remonta. */
  function montarCabos() {
    if (v.cabos?.grupo) soltar(v.cabos.grupo);
    // Pacote sem o grupo `cabos`: sem cabo e sem pulso (o provedor de cada sala continua na placa e na lista).
    const feito = estilo.montarCabos ? estilo.montarCabos(v.ctx) : { malha: null, pecas: [], caminhos: {}, ligacoes: [], formas: [] };
    const grupo = new THREE.Group();
    grupo.name = "cabos";
    if (feito.malha) {
      feito.malha.name = "cabos";
      grupo.add(feito.malha);
    }
    raiz.add(grupo);
    // No andar cheio a malha dos cabos é comprida: fatiada, a passada de recorte desenha só o pedaço dela que cai no retângulo.
    if (!soltas) fatiar(grupo);
    const cor = !feito.atualizarCorrente && feito.malha?.geometry.getAttribute("color");
    v.cabos = { ...feito, grupo, base: cor ? cor.array.slice() : null, acesos: new Map(), exclusos: null, listaVista: null };
    medidas.cabos += 1;
    v.redesenhar = true;
    v.lista = null;
  }

  /**
   * Os pedaços de cabo que não pulsam por estarem, na tela, sob algo transparente mais alto que o topo
   * deles e mais perto da câmera (placa, balão, sombra): ali o topo redesenhado por cima do quadro guardado apagaria o que é
   * transparente. A conta é feita nos eixos da tela em unidades do mundo e só
   * se refaz quando mudam o enquadramento ou os objetos da cena.
   * Balões que se desenham sempre por cima também podem aparecer após um zoom.
   */
  function pedacosSobTransparente() {
    const exclusos = new Set();
    // Quantos pedaços cada coisa transparente tira do pulso (para a medida).
    const porQue = {};
    exclusos.porQue = porQue;
    const pecas = v.cabos?.pecas ?? [];
    if (!pecas.length) return exclusos;
    const h = horizontal;
    const sv = vertical;
    const caixas = [];
    const q = new THREE.Vector3();
    for (const o of renderaveis()) {
      if (o.parent === v.cabos.grupo || !o.visible) continue;
      if (o === steam.mesh) {
        // The shader expands each vertex in camera space. Exclude its
        // full path from the fast, opaque cable redraw.
        for (const { x, y, z } of steam.vents) {
          const u = h(x, z), s = sv(x, y, z);
          caixas.push({ nome: "steam", h0: u - 1.05, h1: u + .52, s0: s - .2, s1: s + 2.11,
            y: y + 2.11, d: profundidade(x, y + 2.11, z) });
        }
        continue;
      }
      const materiais = [o.material].flat();
      const transparente = o.isSprite || materiais.some((m) => m?.transparent);
      if (!transparente) continue;
      const sobreposto = materiais.some((m) => m?.depthTest === false);
      o.updateWorldMatrix(true, false);
      if (o.isSprite) {
        const c = caixaNoMundo(o);
        const pts = [];
        for (let i = 0; i < 8; i++) pts.push([i & 1 ? c.max.x : c.min.x, i & 2 ? c.max.y : c.min.y, i & 4 ? c.max.z : c.min.z]);
        caixas.push({ nome: o.name || o.type, poli: null, sobreposto, h0: Math.min(...pts.map(([x, , z]) => h(x, z))), h1: Math.max(...pts.map(([x, , z]) => h(x, z))), s0: Math.min(...pts.map((p) => sv(...p))), s1: Math.max(...pts.map((p) => sv(...p))), y: c.max.y, d: Math.max(...pts.map(([x, y, z]) => profundidade(x, y, z))) });
        continue;
      }
      const pos = o.geometry?.getAttribute("position");
      if (!pos) continue;
      const idx = o.geometry.index;
      const n = idx ? idx.count : pos.count;
      for (let t = 0; t + 2 < n; t += 3) {
        let [h0, h1, s0, s1, y1, d1] = [Infinity, -Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        const poli = [];
        for (let k = 0; k < 3; k++) {
          q.fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(o.matrixWorld);
          const [a, b] = [h(q.x, q.z), sv(q.x, q.y, q.z)];
          poli.push([a, b]);
          [h0, h1, s0, s1, y1, d1] = [Math.min(h0, a), Math.max(h1, a), Math.min(s0, b), Math.max(s1, b), Math.max(y1, q.y), Math.max(d1, q.dot(OLHAR))];
        }
        caixas.push({ nome: o.name || (o.userData.sombra !== undefined ? "sombra" : o.userData.placas ? "placas" : o.userData.sala ? "sala" : o.type), poli, sobreposto, h0, h1, s0, s1, y: y1, d: d1 });
      }
    }
    pecas.forEach((p, i) => {
      const [x0, z0, x1, z1] = p.caixa;
      const cantos = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
      const ph = cantos.map(([x, z]) => h(x, z));
      const ps = cantos.map(([x, z]) => sv(x, p.topo, z));
      const [a0, a1, b0, b1] = [Math.min(...ph), Math.max(...ph), Math.min(...ps), Math.max(...ps)];
      // Na frente do topo só pode estar o que fica mais alto que ele e mais perto da câmera (maior projeção em OLHAR)
      // em algum ponto: o que está atrás ou abaixo o topo já cobre no quadro inteiro.
      const perto = Math.min(...cantos.map(([x, z]) => profundidade(x, p.topo, z)));
      const topo = cantos.map(([x, z], k) => [ph[k], ps[k]]);
      const culpa = caixas.find((c) => (c.sobreposto || (c.y > p.topo - 1e-4 && c.d > perto - 1e-4)) && c.h0 < a1 && a0 < c.h1 && c.s0 < b1 && b0 < c.s1 && (!c.poli || seCruzamNaTela(c.poli, topo)));
      if (culpa) {
        exclusos.add(i);
        porQue[culpa.nome] = (porQue[culpa.nome] ?? 0) + 1;
      }
    });
    return exclusos;
  }

  /** Dois polígonos convexos da tela ([[h, s]...]) se cruzam? (Eixo separador; encostar na borda não conta.) */
  function seCruzamNaTela(a, b) {
    for (const poli of [a, b]) {
      for (let i = 0; i < poli.length; i++) {
        const [x0, y0] = poli[i];
        const [x1, y1] = poli[(i + 1) % poli.length];
        const [nx, ny] = [y0 - y1, x1 - x0];
        if (Math.abs(nx) + Math.abs(ny) < 1e-12) continue;
        const pa = a.map(([x, y]) => x * nx + y * ny);
        const pb = b.map(([x, y]) => x * nx + y * ny);
        if (Math.max(...pa) <= Math.min(...pb) + 1e-9 || Math.max(...pb) <= Math.min(...pa) + 1e-9) return false;
      }
    }
    return true;
  }

  /** O pulso corre agora? Só no modo "vivo", sem pedido de menos movimento e com alguma sala trabalhando ligada. */
  const pulsoLigado = () => v.modo === "vivo" && !v.leve && !pedeMenosMovimento?.matches && Boolean(v.cabos?.malha) && Boolean(v.dados?.salas.some((s) => s.cabo?.pulsa && v.cabos.caminhos[s.id]));

  /**
   * Os pedaços que acendem ou apagam no instante `t` (segundos). Atualiza a cor da malha dos cabos (para o
   * próximo quadro inteiro sair certo) e devolve os índices que mudaram.
   */
  function passoDoPulso(t) {
    const c = v.cabos;
    if (!c?.malha) return [];
    if (c.listaVista !== renderaveis() || c.camera !== eixos.camera || c.placas !== eixos.placas) {
      orientarMalhas(renderaveis(), eixos);
      c.placas = eixos.placas;
      c.camera = eixos.camera;
      c.listaVista = renderaveis();
      c.exclusos = pedacosSobTransparente();
    }
    // Pacotes v1 podem usar o canal luminoso ou só os vértices coloridos.
    if (c.atualizarCorrente) return c.atualizarCorrente(c, pulsoLigado() ? v.dados.salas : [], t);
    const acesos = new Map();
    if (pulsoLigado()) {
      for (const sala of v.dados.salas) {
        const caminho = sala.cabo?.pulsa ? c.caminhos[sala.id] : null;
        if (!caminho) continue;
        caminho.pecas.forEach((i, k) => {
          if (c.exclusos.has(i)) return;
          const daSala = caminho.comprimento - caminho.ateORack[k];
          const fase = (((daSala - t * PULSO.velocidade) % PULSO.periodo) + PULSO.periodo) % PULSO.periodo;
          if (fase >= PULSO.comprimento) return;
          // Frente curta, cauda suave. Trechos comuns usam a maior luz entre
          // os pulsos, sem somar intensidade nem depender da ordem das salas.
          const f = Math.min(1, fase / 0.78, (PULSO.comprimento - fase) / 0.26);
          const luz = Math.round(16 * f * f * (3 - 2 * f));
          if (luz > (acesos.get(i) ?? 0)) acesos.set(i, luz);
        });
      }
    }
    const mudaram = [];
    for (const [i, luz] of acesos) if (c.acesos.get(i) !== luz) mudaram.push(i);
    for (const i of c.acesos.keys()) if (!acesos.has(i)) mudaram.push(i);
    if (!mudaram.length) return mudaram;
    const cor = c.malha.geometry.getAttribute("color");
    for (const i of mudaram) {
      // Só o topo (os 6 primeiros vértices do pedaço) muda de cor: os lados ficam na cor da calha.
      const { inicio } = c.pecas[i];
      const f = (acesos.get(i) ?? 0) / 16;
      for (let k = inicio; k < inicio + 6; k++) {
        cor.setXYZ(k, c.base[k * 3] * (1 - f) + corDoPulso.r * f,
          c.base[k * 3 + 1] * (1 - f) + corDoPulso.g * f, c.base[k * 3 + 2] * (1 - f) + corDoPulso.b * f);
      }
    }
    cor.needsUpdate = true;
    c.acesos = acesos;
    return mudaram;
  }

  function atributoDinamico(array, tamanho, normalizado = false) {
    return new THREE.BufferAttribute(array, tamanho, normalizado).setUsage(THREE.DynamicDrawUsage);
  }

  /** Desenha por cima do quadro guardado o topo dos pedaços que mudaram de cor (uma chamada). */
  function desenharPulso(mudaram) {
    const c = v.cabos;
    const origem = c.malha.geometry;
    if (!origem.hasAttribute("normal")) origem.computeVertexNormals();
    const n = mudaram.length * 6;
    let faixa = malhaDoPulso.geometry;
    // Cresce só quando necessário. O trecho ocioso fica fora do desenho e do envio para a GPU.
    // As rampas das pontes também precisam das suas normais na passada parcial.
    if ((faixa.getAttribute("position")?.count ?? 0) < n) {
      faixa.dispose();
      faixa = malhaDoPulso.geometry = new THREE.BufferGeometry();
      const capacidade = 6 * 2 ** Math.ceil(Math.log2(mudaram.length));
      const nomes = ["position", "color", "normal", "acabamento"];
      if (origem.hasAttribute("canal")) nomes.push("canal");
      for (const nome of nomes) {
        const atributo = origem.getAttribute(nome);
        const T = atributo?.array.constructor ?? Uint8Array;
        const tamanho = atributo?.itemSize ?? 2;
        faixa.setAttribute(nome, atributoDinamico(new T(capacidade * tamanho), tamanho, atributo?.normalized ?? true));
      }
      medidas.faixasCriadas += 1;
    }
    faixa.setDrawRange(0, n);
    for (const [nome, destino] of Object.entries(faixa.attributes)) {
      const atributo = origem.getAttribute(nome);
      if (!atributo) continue;
      const { array, itemSize } = atributo;
      const passo = 6 * itemSize;
      mudaram.forEach((i, j) => {
        const inicio = c.pecas[i].inicio * itemSize;
        destino.array.set(array.subarray(inicio, inicio + passo), j * passo);
      });
      destino.clearUpdateRanges();
      destino.addUpdateRange(0, n * itemSize);
      destino.needsUpdate = true;
    }
    // Na prova estragada o pulso passa por cima do que está na frente do cabo: a comparação tem de pegar.
    malhaDoPulso.material = c.malha.material;
    const teste = c.malha.material.depthTest;
    if (recorte === "pulso-estragado") c.malha.material.depthTest = false;
    try {
      renderizador.setScissorTest(false);
      cenaDoPulso.environment = cena.environment;
      cenaDoPulso.environmentIntensity = cena.environmentIntensity;
      pulseSun.position.copy(sol.position);
      pulseSun.target = sol.target;
      pulseSun.castShadow = sol.castShadow;
      pulseSun.shadow = sol.shadow;
      malhaDoPulso.receiveShadow = c.malha.receiveShadow;
      rendering.patch(cenaDoPulso,cam,false);
    } finally {
      c.malha.material.depthTest = teste;
      malhaDoPulso.material = null;
    }
    medidas.pulsos += 1;
    medidas.pecasDoPulso += mudaram.length;
  }

  /**
   * O andar cresceu ou encolheu (uma coluna de salas a mais ou a menos): as salas ficam onde estão, mas a sala
   * dos servidores e o resto da laje andam para o lado. Quem vê o andar inteiro ganha o enquadre novo; quem
   * olhava a sala dos servidores vai junto com ela. Sem isto a câmera ficava olhando o chão vazio.
   */
  /** As placas dos distritos de um nível só: de perto, as das bancadas e os títulos pequenos; de longe, os grandes. */
  function nivelDoSensor() {
    const nivel = v.nivel ?? "perto";
    v.sensor.grupo?.traverse((o) => {
      if (o.userData.nivel) o.visible = o.userData.nivel === nivel;
    });
  }

  function acompanharPlanta(antes, depois) {
    if (!antes || !v.enquadre || v.campus.mostrado) return;
    const [ax, az] = antes.DATA_CENTER.centro;
    const [dx, dz] = depois.DATA_CENTER.centro;
    const mudouOAndar = antes.ANDAR.tamanho[0] !== depois.ANDAR.tamanho[0] || antes.DATA_CENTER.tamanho[0] !== depois.DATA_CENTER.tamanho[0] || ax !== dx || az !== dz;
    if (!mudouOAndar) return;
    if (v.inteiro) {
      v.enquadre = enquadrar(Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight));
      irPara(v.enquadre.alvo.clone(), v.enquadre.zoom, true);
      return;
    }
    const destino = v.deslize ? v.deslize.paraAlvo : v.alvo;
    const [l, p] = antes.DATA_CENTER.tamanho;
    if (Math.abs(destino.x - ax) > l / 2 + 0.5 || Math.abs(destino.z - az) > p / 2 + 0.5) return;
    v.enquadre = enquadrar(Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight));
    irPara(new THREE.Vector3(destino.x + dx - ax, 0, destino.z + dz - az), v.deslize ? v.deslize.paraZoom : v.zoom);
  }

  function atualizar(agora, { tudo = false } = {}) {
    v.dados = lerDados();
    if (!v.dados) {
      for (const id of [...v.salas.keys()]) tirarSala(id);
      if (v.andar) soltar(v.andar);
      v.andar = null;
      if (v.cabos?.grupo) soltar(v.cabos.grupo);
      v.cabos = null;
      v.assinaturaDosCabos = null;
      steam.sync([], [], v.leve);
      tirarSensor();
      v.planta = null;
      return;
    }
    const plantaAntes = v.planta;
    v.planta = plantaDoAndar(v.dados);
    // Com arquivo, o chão da praça tem o buraco do porão (o estilo corta o chão por PORAO).
    if (Arquivo && totalDoArquivo()) v.planta.PORAO = Arquivo.PORAO;
    acompanharPlanta(plantaAntes, v.planta);
    v.ctx = estilo.preparar({ THREE, dados: v.dados, planta: v.planta, kit, marcas, modelos, cores: cores(), vista: "geral" });
    const assinatura = assinaturaDoAndar(v.dados, v.planta);
    if (tudo || assinatura !== v.assinaturaDoAndar || !v.andar) {
      v.assinaturaDoAndar = assinatura;
      montarAndar();
    }
    if (steam.sync(v.dados.provedores, v.alvosDosProvedores, v.leve)) {
      if (v.cabos) v.cabos.listaVista = null;
      if (!v.campus.mostrado) pedirQuadro();
    }
    const dosCabos = assinaturaDosCabos(v.dados, v.planta);
    if (tudo || dosCabos !== v.assinaturaDosCabos || !v.cabos) {
      v.assinaturaDosCabos = dosCabos;
      montarCabos();
    }
    const ids = new Set(v.dados.salas.map((s) => s.id));
    for (const id of [...v.salas.keys()]) if (!ids.has(id)) tirarSala(id);
    for (const sala of v.dados.salas) {
      // Estado novo de concluído: a festa conta daqui (no modo parado, já começa recostado).
      const antes = v.estados.get(sala.id);
      if (antes && antes !== sala.estado && sala.estado === "concluido" && v.modo !== "parado") v.desdes.set(sala.id, agora / 1000);
      if (sala.estado !== "concluido") v.desdes.delete(sala.id);
      v.estados.set(sala.id, sala.estado);
      const r = v.salas.get(sala.id);
      const troca = v.trocas.get(sala.id);
      if (tudo || !r || r.assinatura !== assinaturaDaSala(sala, troca, agora)) montarSala(sala, agora);
    }
    atualizarSensor(agora, { tudo });
  }

  /**
   * As caminhadas já marcadas numa sala (em segundos), em curso ou na fila, para quem vem depois não
   * atravessar ninguém. Quem sumiu ainda chegando tem duas: a entrada que termina e a saída na vez dele.
   */
  function caminhadasDa(id) {
    const r = v.salas.get(id);
    const marcadas = [];
    for (const [chave, st] of r?.atores ?? []) {
      // As duas pernas de um corpo (a entrada que ele termina e a saída) levam o mesmo `corpo`: só elas não
      // contam uma contra a outra. Quem saiu e voltou é outro corpo, planejado contra o fantasma dele.
      if (st.entrada) marcadas.push({ chave, corpo: st.corpo, caminho: st.entrada.caminho, inicio: st.entrada.inicio / 1000, sai: false });
      if (st.caminhada && Number.isFinite(st.caminhada.inicio)) marcadas.push({ chave, corpo: st.corpo, caminho: st.caminhada.caminho, inicio: st.caminhada.inicio / 1000, sai: Boolean(st.fantasma) });
    }
    return marcadas;
  }

  /** Uma chave livre para o fantasma de quem sai (`sala:id~saindo`, `~saindo~2`…): nunca por cima de outro. */
  function chaveDoFantasma(sala, chave) {
    const r = v.salas.get(sala);
    let k = `${chave}~saindo`;
    for (let n = 2; r?.atores.has(k) || v.passagens.has(k); n++) k = `${chave}~saindo~${n}`;
    return k;
  }

  /** Quando (ms) o fantasma que ainda chegava senta na baia; −∞ se ele já não chegava. */
  const fimDaEntrada = (g) => (g?.entrada ? g.entrada.inicio + duracaoDoCaminho(g.entrada.caminho) * 1000 : -Infinity);

  /** Remonta tudo (prova e cronômetro). */
  function montarTudo(agora = performance.now()) {
    atualizar(agora, { tudo: true });
    marcarDestaque();
  }


  // --- O arquivo (marco 4): o porão do andar, com uma caixa por sala arquivada --------------------------
  //
  // O porão fica na frente do andar, à esquerda da praça, aberto em corte. O que muda (a lista de caixas, a
  // contagem) remonta o porão e suja a caixa de antes e a de agora. A sala que acorda sai do porão: a caixa
  // dela sobe e voa até a vaga (só transformação), e o recorte segue a caixa. Em "Off" ou com menos
  // movimento pedido no sistema, só o estado: a caixa some da estante e a sala aparece na vaga.

  const arquivoGrupo = new THREE.Group();
  arquivoGrupo.name = "arquivo";
  raiz.add(arquivoGrupo);
  v.arquivo = { assinatura: null, itens: new Map(), ids: [], placa: null };
  v.voos = [];
  const DURACAO_DO_VOO = 1.6;

  /** Quantas salas do andar mostrado estão no arquivo (todas, também as que a lista não traz). */
  function totalDoArquivo() {
    const n = v.mundoInteiro?.projetos?.find((p) => p.id === v.projeto)?.arquivo;
    return Number.isInteger(n) ? n : (v.mundoInteiro?.salas ?? []).filter((s) => s.arquivada && s.projeto === v.projeto).length;
  }

  function atualizarArquivo(agora, { animar = true, mudouDeAndar = false } = {}) {
    // Pacote sem o grupo `arquivo`: o porão não é desenhado (a lista continua dizendo quem está no arquivo).
    if (!Arquivo) return;
    const a = v.arquivo;
    const projeto = v.projeto;
    const salas = v.mundoInteiro?.salas ?? [];
    const ids = salas.filter((s) => s.arquivada && s.projeto === projeto).map((s) => s.id).sort();
    const total = totalDoArquivo();
    const history = isSessionView(v.mundoInteiro);
    // Directory-only rows have no room meshes. Fill the visible shelf
    // without requesting or allocating the entire history.
    if (history) {
      for (let i = ids.length; i < Math.min(total, Arquivo.CAIXAS_NA_ESTANTE); i++) ids.push("shelf-" + i);
    }
    a.total = total;
    a.footprint = Arquivo.PORAO;
    // Quem acordou: estava na estante deste andar e agora está viva no andar.
    if (!mudouDeAndar && animar && v.modo !== "parado" && !pedeMenosMovimento?.matches) {
      const vivas = new Set(salas.filter((s) => !s.arquivada && s.projeto === projeto).map((s) => s.id));
      a.ids.forEach((id, i) => {
        if (vivas.has(id) && v.planta?.SALAS[id] && i < Arquivo.CAIXAS_NA_ESTANTE) comecarVoo(id, Arquivo.lugarDaCaixa(i), v.planta.SALAS[id].centro, agora);
      });
    }
    a.ids = ids;
    const texto = !total ? null : history ? historyCount(total) : (T.campus?.arquivoDoAndar?.(total) ?? `Archive · ${total}`);
    const assinatura = JSON.stringify([ids.slice(0, Arquivo.CAIXAS_NA_ESTANTE), texto]);
    if (assinatura === a.assinatura) return;
    a.assinatura = assinatura;
    for (const o of [...arquivoGrupo.children]) soltar(o);
    const itens = new Map();
    if (texto) {
      const feito = Arquivo.montarArquivo(kit, { caixas: ids, texto, contagem: total, altura: 1.1 }, arquivoGrupo);
      for (const i of feito.itens) itens.set(i.chave, i);
      a.placa = feito.placa;
      if (sinalizacao && a.placa) a.placa.visible = false;
    } else a.placa = null;
    // Recorte: cada parte que mudou suja a caixa de antes e a de agora.
    for (const chave of new Set([...a.itens.keys(), ...itens.keys()])) {
      const [x, y] = [a.itens.get(chave), itens.get(chave)];
      if (x?.assinatura === y?.assinatura) continue;
      if (recorte !== "arquivo-estragado") sujarExtra(x?.caixa);
      sujarExtra(y?.caixa);
    }
    a.itens = itens;
    v.lista = null;
  }

  /** A caixa que sai do porão: sobe da estante, voa até o centro da sala e desce nela. */
  function comecarVoo(id, de, centro, agora) {
    const malha = Arquivo.malhaDaCaixa(kit);
    malha.userData.voo = id;
    malha.position.set(...de);
    raiz.add(malha);
    medidas.voos += 1;
    v.voos.push({ id, malha, de, para: [centro[0], 0.3, centro[1]], inicio: agora, caixa: null });
  }
  /** Move as caixas que voam até agora; suja onde estavam e onde estão. Devolve se alguma ainda voa. */
  function animarVoos(agora) {
    if (!v.voos.length) return false;
    for (const voo of [...v.voos]) {
      const t = Math.min(1, (agora - voo.inicio) / (DURACAO_DO_VOO * 1000));
      const s = t * t * (3 - 2 * t);
      const [a, b] = [voo.de, voo.para];
      const x = a[0] + (b[0] - a[0]) * s;
      const z = a[2] + (b[2] - a[2]) * s;
      // Sobe 2,6 acima do chão no meio do caminho (o arco), sai do fundo do porão no começo.
      const y = a[1] + (b[1] - a[1]) * s + Math.sin(Math.PI * s) * (2.6 - Math.min(a[1], b[1]) * 0.5);
      if (voo.caixa && recorte !== "arquivo-estragado") sujarExtra(voo.caixa);
      voo.malha.position.set(x, y, z);
      voo.caixa = [x - 0.5, y - 0.1, z - 0.5, x + 0.5, y + 0.7, z + 0.5];
      sujarExtra(voo.caixa);
      if (t >= 1) {
        sujarExtra(voo.caixa);
        soltar(voo.malha);
        v.voos.splice(v.voos.indexOf(voo), 1);
      }
    }
    return v.voos.length > 0;
  }

  // --- As cenas do campus (marco 4, demonstração): a ponte (cena 1) e a atualização (cena 5) ------------
  //
  // Cena 1: quem está em `passagens` sai pela porta do prédio de origem, sobe à ponte, atravessa carregando
  // a caixa e entra pela porta do outro prédio, em DURACAO_DA_PASSAGEM segundos contados de `desde`. Cena 5:
  // o prédio com `atualizando` ganha andaimes que sobem (escala em y), a placa conta o tempo que falta e, no
  // fim, os andaimes descem. Tudo por transformação, com o recorte seguindo cada peça. Em "Off", ou com menos
  // movimento pedido no sistema, só os estados: ninguém anda na ponte e os andaimes aparecem e somem de vez.
  // O tempo do mundo: `mundo.agora` no instante da leitura, mais o que a página andou desde então.

  const DURACAO_DO_ANDAIME = 1.4;
  // `aceleracao`: o filme corre a demonstração mais depressa que o relógio da página (só o filmar.mjs muda).
  v.cenas = { lidoEm: 0, mundoAgora: 0, viajantes: new Map(), andaimes: new Map(), contagem: null, aceleracao: 1 };
  const soEstados = () => v.modo === "parado" || Boolean(pedeMenosMovimento?.matches);
  // A contagem da placa só corre sozinha em Live; em Events only e Off ela muda quando chega um mundo.
  const contaSozinha = () => v.modo === "vivo" && !pedeMenosMovimento?.matches;
  const agoraNoMundo = (agora = v.agora ?? performance.now()) => v.cenas.mundoAgora + (agora - v.cenas.lidoEm) * v.cenas.aceleracao;

  /** O texto da contagem da atualização na placa ("Updating · back in 0:18"). */
  function textoDaAtualizacao(p) {
    const agora = !contaSozinha() ? v.cenas.lidoEm : Math.max(v.agora ?? 0, v.cenas.lidoEm);
    const falta = p.atualizando?.ate == null ? null : Math.max(0, Math.ceil((p.atualizando.ate - agoraNoMundo(agora)) / 1000));
    const quando = falta == null ? null : `in ${Math.floor(falta / 60)}:${String(falta % 60).padStart(2, "0")}`;
    return T.campus?.atualizando ? T.campus.atualizando(quando) : `Updating${quando ? ` · back ${quando}` : ""}`;
  }

  function atualizarCenasDoCampus(agora) {
    if (!Campus.montarPredio) return;
    const m = v.mundoInteiro;
    v.cenas.lidoEm = agora;
    v.cenas.mundoAgora = m?.agora ?? 0;
    const c = v.campus;
    // Quem atravessa: entra o novo, sai quem chegou (ou sumiu dos dados).
    const passagens = new Map((m?.passagens ?? []).map((p) => [p.sala, p]));
    for (const [sala, via] of [...v.cenas.viajantes]) {
      if (passagens.has(sala) && !soEstados()) continue;
      if (via.caixa) sujarExtra(caixaDoItem(via.caixa, [0, 0]));
      soltar(via.malha);
      v.cenas.viajantes.delete(sala);
    }
    if (!soEstados()) {
      for (const [sala, p] of passagens) {
        const ja = v.cenas.viajantes.get(sala);
        const caminho = caminhoDaPassagem(p);
        if (caminho && ja && ja.de === p.de && ja.para === p.para) {
          ja.caminho = caminho;
          // Cada leitura traz o `desde` de novo (contado do `agora` dela): a figura segue de onde o mundo diz.
          ja.desde = p.desde;
          continue;
        }
        if (ja) {
          if (ja.caixa) sujarExtra(caixaDoItem(ja.caixa, [0, 0]));
          soltar(ja.malha);
          v.cenas.viajantes.delete(sala);
        }
        if (!caminho) continue;
        const malha = Campus.malhaDoViajante(kit);
        malha.visible = false;
        campusGrupo.add(malha);
        v.cenas.viajantes.set(sala, { malha, caminho, desde: p.desde, de: p.de, para: p.para, caixa: null, s: 0 });
      }
    }
    // Os andaimes: sobem no prédio que atualiza, descem no que terminou.
    const atualizando = new Set((c.dados?.predios ?? []).filter((p) => p.atualizando).map((p) => p.id));
    for (const id of atualizando) {
      const a = v.cenas.andaimes.get(id);
      if (a && !a.desce) continue;
      if (a) soltar(a.malha);
      const p = predioDe(id);
      const feito = Campus.montarAndaime(kit, p);
      feito.malha.position.set(p.ancora[0], 0, p.ancora[1]);
      feito.malha.scale.y = soEstados() ? 1 : 0.001;
      campusGrupo.add(feito.malha);
      v.cenas.andaimes.set(id, { malha: feito.malha, caixa: feito.caixa, ancora: p.ancora, inicio: agora, desce: null });
      sujarExtra(caixaDoItem(feito.caixa, p.ancora));
    }
    for (const [id, a] of v.cenas.andaimes) {
      if (atualizando.has(id) || a.desce) continue;
      if (soEstados()) {
        sujarExtra(caixaDoItem(a.caixa, a.ancora));
        soltar(a.malha);
        v.cenas.andaimes.delete(id);
      } else a.desce = agora;
    }
    if (c.mostrado && (v.cenas.viajantes.size || v.cenas.andaimes.size)) pedirQuadro();
  }

  function caminhoDaPassagem(p) {
    const ponte = v.campus.dados?.pontes.find((x) => (x.de === p.de && x.para === p.para) || (x.de === p.para && x.para === p.de));
    return percursoDaPonte(ponte, p.de, PONTE.altura + 0.24);
  }

  /** Um quadro das cenas do campus. Devolve se ainda há o que animar. */
  function animarCenasDoCampus(agora) {
    let continua = false;
    for (const via of v.cenas.viajantes.values()) {
      const s = (agoraNoMundo(agora) - via.desde) / (DURACAO_DA_PASSAGEM * 1000);
      via.s = s;
      const dentro = s > 0 && s < 1;
      const q = pontoNaPonte(via.caminho, s);
      // Só redesenha quando a figura anda de verdade (meio módulo na tela não muda nada a 12 q/s).
      const marca = dentro ? `${q.x.toFixed(2)}|${q.y.toFixed(2)}|${q.z.toFixed(2)}` : "fora";
      if (marca !== via.marca) {
        via.marca = marca;
        if (via.caixa && recorte !== "campus-estragado") sujarExtra(caixaDoItem(via.caixa, [0, 0]));
        via.malha.visible = dentro;
        via.malha.position.set(q.x, q.y, q.z);
        via.malha.rotation.y = q.rotY;
        via.caixa = dentro ? [q.x - 1.4, q.y, q.z - 1.4, q.x + 1.4, q.y + 4.2, q.z + 1.4] : null;
        if (via.caixa) sujarExtra(caixaDoItem(via.caixa, [0, 0]));
      }
      continua = continua || s < 1;
    }
    for (const [id, a] of [...v.cenas.andaimes]) {
      const t = (agora - (a.desce ?? a.inicio)) / (DURACAO_DO_ANDAIME * 1000);
      const k = soEstados() ? (a.desce ? 0 : 1) : Math.min(1, Math.max(0, t));
      const escala = a.desce ? 1 - k * k * (3 - 2 * k) : k * k * (3 - 2 * k);
      // No fim (k = 1) o último passo pode ser menor que o limiar: a escala chega exata a 1 (ou some).
      if (Math.abs(escala - a.malha.scale.y) > 1e-3 || (k >= 1 && a.malha.scale.y !== Math.max(0.001, escala))) {
        a.malha.scale.y = Math.max(0.001, escala);
        sujarExtra(caixaDoItem(a.caixa, a.ancora));
      }
      if (a.desce && k >= 1) {
        soltar(a.malha);
        v.cenas.andaimes.delete(id);
      } else continua = continua || k < 1;
    }
    // A contagem na placa: muda uma vez por segundo (a placa remonta e redesenha só o retângulo dela).
    const contagem = JSON.stringify((v.campus.dados?.predios ?? []).filter((p) => p.atualizando).map((p) => textoDaAtualizacao(p)));
    if (contagem !== v.cenas.contagem) {
      v.cenas.contagem = contagem;
      montarCampus();
    }
    // Fora de Live (ou com menos movimento) a contagem só muda quando chega um mundo: o laço não fica armado por ela.
    if (contagem !== "[]" && contaSozinha()) continua = true;
    return continua;
  }

  // --- O campus (marco 4): prédios, pontes, alarmes; os três níveis da câmera ----------------------------
  //
  // Origem flutuante: o andar mostrado fica na origem do mundo, como sempre (nada das contas do andar muda), e o
  // campus é um grupo deslocado pela âncora do prédio desse andar. Trocar de prédio troca a âncora e desloca a
  // câmera junto: nada muda de lugar na tela. No nível campus o andar sai da cena (raiz, destaque e selos) e o
  // campus entra; nos níveis prédio e sala é o contrário. Cada peça do campus tem assinatura e caixa: a que
  // muda redesenha só o retângulo dela (antes e agora), como os distritos do sensor.

  const campusGrupo = new THREE.Group();
  campusGrupo.name = "campus";
  // O foco do teclado (cantoneiras), sempre na cena, em coordenadas do mundo.
  const focoGrupo = new THREE.Group();
  cena.add(focoGrupo);
  v.campus = { dados: null, predios: new Map(), pontes: new Map(), itens: new Map(), ancora: [0, 0], mostrado: false, enquadre: null, alturaDaPlaca: 0, focoDeFachada: null };
  // Caixas do mundo que o próximo quadro redesenha por recorte (campus e foco), nos dois níveis.
  v.extras = [];
  // O nível da câmera ("campus", "predio", "sala"), o prédio em foco e o foco do teclado ({ nivel, id }).
  v.vista = "predio";
  v.predioEmFoco = null;
  v.foco = null;
  /** Quantos pixels CSS a placa de um prédio tem de altura no campus, qualquer que seja a tela. */
  const PX_DA_PLACA = 76;
  /** Até quanto o enquadre do campus se afasta, medindo as placas, além do enquadre sem elas. */
  const TETO_DAS_VOLTAS = 1.6;
  const PX_DA_PLACA_ESTREITA = 60;

  const ambienteDoAndar = () => v.mundoInteiro?.projetos.find((p) => p.id === v.projeto)?.ambiente ?? null;
  const predioDe = (id) => v.campus.dados?.predios.find((p) => p.id === id) ?? null;
  /** A âncora (no campus) do prédio do andar mostrado; sem andar, a do prédio local. */
  function ancoraDoAndar() {
    const d = v.campus.dados;
    return (predioDe(ambienteDoAndar()) ?? d?.predios.find((p) => p.local) ?? d?.predios[0])?.ancora ?? [0, 0];
  }
  /** Do campus para o mundo: x e z menos a âncora do prédio do andar. */
  const noMundo = ([x, z]) => [x - v.campus.ancora[0], z - v.campus.ancora[1]];
  function sujarExtra(c) {
    if (c) v.extras.push(new THREE.Box3(new THREE.Vector3(c[0], c[1], c[2]), new THREE.Vector3(c[3], c[4], c[5])));
  }
  /** Caixa de um item do campus (relativa à âncora do dono) no mundo de agora. */
  const caixaDoItem = (c, ancora) => {
    if (!c) return null;
    const [dx, dz] = noMundo(ancora);
    return [c[0] + dx, c[1], c[2] + dz, c[3] + dx, c[4], c[5] + dz];
  };

  /** Lê o campus do mundo inteiro. Trocou a âncora: tudo se desloca, e a câmera junto (nada pula na tela). */
  function atualizarCampus() {
    const c = v.campus;
    if (!v.mundoInteiro) return;
    c.dados = campusDoMundo(v.mundoInteiro);
    const ancora = ancoraDoAndar();
    if (ancora[0] !== c.ancora[0] || ancora[1] !== c.ancora[1]) {
      const [dx, dz] = [c.ancora[0] - ancora[0], c.ancora[1] - ancora[1]];
      c.ancora = ancora;
      campusGrupo.position.set(-ancora[0], 0, -ancora[1]);
      if (c.mostrado && recorte !== "ancora-estragada") {
        v.alvo.x += dx;
        v.alvo.z += dz;
        if (v.deslize) {
          for (const a of [v.deslize.deAlvo, v.deslize.paraAlvo]) {
            a.x += dx;
            a.z += dz;
          }
        }
      }
      // O enquadre do campus anda junto (o campus inteiro só mudou de lugar no mundo); o zoom e o tamanho das
      // placas ficam como estavam, medidos pelas voltas de `reenquadrarCampus`.
      if (c.enquadre) c.enquadre = { ...c.enquadre, alvo: c.enquadre.alvo.clone().add(new THREE.Vector3(dx, 0, dz)) };
      v.redesenhar = true;
    }
    if (c.mostrado) montarCampus();
  }

  /** A altura (no mundo) da placa de um prédio: PX_DA_PLACA pixels no enquadre do campus. */
  function alturaDaPlaca() {
    const z = v.campus.zoomDaPlaca ?? v.campus.enquadre?.zoom ?? 80;
    return Math.round((((canvas.clientWidth < 600 ? PX_DA_PLACA_ESTREITA : PX_DA_PLACA) * 2 * z) / Math.max(1, canvas.clientHeight)) * 20) / 20;
  }

  // The first wheel crossing used to build the entire island synchronously.
  // Prepare its detached group once after the floor is visible. Yield between
  // parts and let the normal keyed builder finish on demand on any browser.
  let idleMap, mapVisited = false;
  function prepareMap() {
    if (mapVisited || idleMap != null || relogioManual || !globalThis.requestIdleCallback ||
        !Campus.montarPredio || !sinalizacao || !(v.campus.dados?.predios.length > 1)) return;
    if (offscreen || v.coberta || v.suspensa || v.fechada || document.hidden || moving || v.deslize || v.giro) return;
    idleMap = requestIdleCallback((budget) => {
      idleMap = null;
      if (offscreen || mapVisited || v.coberta || v.suspensa || v.fechada || document.hidden ||
          moving || input || v.deslize || v.giro) return;
      if (montarCampus(budget) === false) prepareMap();
      else mapVisited = true;
    });
  }

  /** Build missing parts, rechecking signatures on every live update and visit. */
  function montarCampus(budget) {
    const c = v.campus;
    const d = c.dados;
    if (!d) return;
    if (!c.enquadre) {
      c.enquadre = enquadrarCampus(Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight));
      c.zoomDaPlaca = c.enquadre.zoom;
    }
    // Pacote sem o grupo `campus`: os prédios e as pontes não são desenhados (a câmera, o teclado e o anúncio andam igual).
    if (!Campus.montarPredio) return;
    // A paisagem segue as âncoras globais. Alarmes, janelas, mudança de
    // atividade ou de nível das placas não reconstroem o terreno.
    if (estilo.montarEntorno) {
      const planta = JSON.stringify([v.leve, podar, soltas, d.predios.map((p) => [p.ancora, p.pegada]), d.pontes.map((p) => p.pontos)]);
      if (c.entorno?.planta !== planta) {
        if (c.entorno) soltar(c.entorno.grupo);
        const grupo = new THREE.Group();
        grupo.name = "landscape";
        estilo.montarEntorno(kit, grupo, d);
        if (podar) medidas.podados += podarCostas(grupo);
        if (v.leve) tirarSombras(grupo);
        if (!soltas) juntar(grupo);
        campusGrupo.add(grupo);
        c.entorno = { planta, grupo };
        if (c.mostrado) {
          v.lista = null;
          v.redesenhar = true;
        }
        if (budget) return false;
      }
    }
    const altura = alturaDaPlaca();
    const alturaDaPonte = Math.round(altura * 0.42 * 20) / 20;
    const vistos = new Set();
    const camadas = estilo.paleta.camadas.ambientes;
    // As placas: cada uma acha lugar livre, encolhendo (sem o resumo, sem a contagem) quando o campus está cheio.
    const textoDaPonte = (ponte) => [ponte.texto ?? ponte.acesso ?? "", ponte.quebrada ? (T.campus?.fora?.(null) ?? "Unreachable") : null].filter(Boolean).join(" · ");
    const ordem = [...d.predios].sort((a, b) => Number(b.id === c.focoDeFachada) - Number(a.id === c.focoDeFachada) || Number(b.local) - Number(a.local) || a.vaga - b.vaga);
    // `semArranjo` é o estrago da prova do peso: cada placa no primeiro lugar, sem procurar espaço livre.
    const arranjo = v.semArranjo ? new Map() : Campus.arrumarPlacas({
      predios: ordem.map((p) => ({ ...p, formas: formasDaPlaca(p) })),
      pontes: c.focoDeFachada ? [] : d.pontes.map((ponte) => ({ ...ponte, textoDaPlaca: textoDaPonte(ponte) })),
      altura,
      alturaDaPonte,
      alturaDoTabuleiro: PONTE.altura,
    });
    c.arranjo = arranjo;
    for (const predio of d.predios) {
      vistos.add(predio.id);
      const cores = camadas[predio.tom % camadas.length];
      const placa = arranjo.get(predio.id) ?? { linhas: linhasDaPlaca(predio) };
      const mostrarPlaca = !c.focoDeFachada || predio.id === c.focoDeFachada;
      const assinatura = JSON.stringify([predio, altura, cores, placa, mostrarPlaca]);
      const antes = c.predios.get(predio.id);
      if (antes?.assinatura === assinatura) continue;
      if (antes) soltar(antes.grupo);
      const grupo = new THREE.Group();
      grupo.position.set(predio.ancora[0], 0, predio.ancora[1]);
      const feito = Campus.montarPredio(kit, predio, { cores, placa: { altura, ...placa }, grupo });
      feito.placa.visible = mostrarPlaca;
      campusGrupo.add(grupo);
      const itens = new Map(feito.itens.map((i) => [i.chave, i]));
      if (c.mostrado) sujarDiferencasDoCampus(antes?.itens ?? new Map(), itens, predio.ancora, antes?.ancora ?? predio.ancora);
      c.predios.set(predio.id, { assinatura, grupo, itens, ancora: predio.ancora, corpo: feito.corpo, janelas: feito.janelas, placa: feito.placa, predio });
      if (c.mostrado) v.lista = null;
      if (budget && budget.timeRemaining() < 8) return false;
    }
    for (const [id, antes] of [...c.predios]) {
      if (vistos.has(id)) continue;
      if (c.mostrado) for (const i of antes.itens.values()) sujarExtra(caixaDoItem(i.caixa, antes.ancora));
      soltar(antes.grupo);
      c.predios.delete(id);
    }
    const pontesVistas = new Set();
    for (const ponte of d.pontes) {
      pontesVistas.add(ponte.id);
      // A placa da ponte diz o vínculo (acesso e prazo); quebrada, também que o outro lado não responde (o motivo fica na placa do prédio).
      const texto = textoDaPonte(ponte);
      const posicao = arranjo.get(ponte.id)?.posicao;
      const mostrarPlaca = !c.focoDeFachada;
      const assinatura = JSON.stringify([ponte, altura, texto, posicao, mostrarPlaca]);
      const antes = c.pontes.get(ponte.id);
      if (antes?.assinatura === assinatura) continue;
      if (antes) soltar(antes.grupo);
      const grupo = new THREE.Group();
      const feito = Campus.montarPonte(kit, ponte, { altura: PONTE.altura, placa: { altura: alturaDaPonte, texto, posicao }, grupo });
      feito.placa.visible = mostrarPlaca;
      campusGrupo.add(grupo);
      const itens = new Map(feito.itens.map((i) => [i.chave, i]));
      if (c.mostrado) sujarDiferencasDoCampus(antes?.itens ?? new Map(), itens, [0, 0], [0, 0]);
      c.pontes.set(ponte.id, { assinatura, grupo, itens, ponte, pontos: feito.pontos, placa: feito.placa, altura: PONTE.altura });
      if (c.mostrado) v.lista = null;
      if (budget && budget.timeRemaining() < 8) return false;
    }
    for (const [id, antes] of [...c.pontes]) {
      if (pontesVistas.has(id)) continue;
      if (c.mostrado) for (const i of antes.itens.values()) sujarExtra(caixaDoItem(i.caixa, [0, 0]));
      soltar(antes.grupo);
      c.pontes.delete(id);
    }
    if (!c.mostrado) return;
    if (v.foco?.nivel === "campus" && !c.predios.has(v.foco.id)) {
      v.foco = null;
      v.predioEmFoco = null;
      v.vista = "campus";
    }
    acertarFoco();
  }
  function sujarDiferencasDoCampus(antes, depois, ancora, ancoraAntes) {
    for (const chave of new Set([...antes.keys(), ...depois.keys()])) {
      const a = antes.get(chave);
      const b = depois.get(chave);
      if (a?.assinatura === b?.assinatura) continue;
      if (recorte !== "campus-estragado") sujarExtra(caixaDoItem(a?.caixa, ancoraAntes));
      sujarExtra(caixaDoItem(b?.caixa, ancora));
    }
  }
  /**
   * As formas da placa de um prédio, da mais completa à mais curta: tudo; sem o resumo de andares; só a linha
   * mais importante (fora de alcance, alarme, não lidas), sem contagem; só o nome.
   */
  function formasDaPlaca(p) {
    const todas = linhasDaPlaca(p);
    const importantes = linhasDaPlaca(p, true);
    const formas = [
      { linhas: todas, contagem: true },
      { linhas: importantes, contagem: true },
      { linhas: importantes.slice(0, 1), contagem: false },
      { linhas: [], contagem: false },
    ];
    return formas.filter((f, i) => formas.findIndex((g) => JSON.stringify(g) === JSON.stringify(f)) === i);
  }
  /** As linhas de texto da placa de um prédio: o que ele é e o que tem (o espelho em texto da lista diz o mesmo). */
  function linhasDaPlaca(p, soImportantes = false) {
    const C = T.campus ?? {};
    const linhas = [];
    // A contagem da atualização vem primeiro: na placa encolhida (só a linha mais importante) ela fica.
    if (p.atualizando) linhas.push(textoDaAtualizacao(p));
    if (!p.alcancavel) linhas.push(C.fora ? C.fora(p.erro) : `Unreachable${p.erro ? `: ${p.erro}` : ""}`);
    if (p.alarme) linhas.push(C.alarmeEm ? C.alarmeEm(C.alarme?.[p.alarme] ?? p.alarme) : `Alarm: ${p.alarme}`);
    if (p.alcancavel && !p.lidas) linhas.push(C.naoLidas ?? "Conversations not read");
    else if (soImportantes) return linhas;
    else if (p.alcancavel && !p.andares.length && !p.maisAndares) linhas.push(C.empty);
    else if (p.lidas) linhas.push(C.andares ? C.andares(p.andares.length + p.maisAndares, p.totalDeSalas ?? p.andares.reduce((n, a) => n + a.janelas.length, 0)) : `${p.andares.length} floors`);
    if (p.local && C.local) linhas[linhas.length - 1] = `${linhas[linhas.length - 1]} · ${C.local}`;
    return linhas;
  }

  const cartazesNaTela = () => Boolean(sinalizacao) && (canvas.clientWidth <= 720 || canvas.clientHeight < 410);
  /** Centro e zoom que deixam o campus inteiro (lotes, telhados e placas) no quadro. */
  function enquadrarCampus(proporcao, comPlacas = false) {
    const d = v.campus.dados;
    const cantos = [];
    for (const p of d?.predios ?? []) {
      const [ax, az] = noMundo(p.ancora);
      const corpo = Campus.corpoDoPredio(p);
      for (const x of [p.pegada.x0, p.pegada.x1]) for (const z of [p.pegada.z0, p.pegada.z1]) for (const y of [0, corpo.topo ?? corpo.altura + 2]) cantos.push(new THREE.Vector3(ax + x, y, az + z));
    }
    if (!cantos.length) cantos.push(new THREE.Vector3(0, 0, 0));
    let [h0, h1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    function incluir(c) {
      const h = c.dot(DIREITA);
      const s = c.dot(ACIMA);
      h0 = Math.min(h0, h);
      h1 = Math.max(h1, h);
      v0 = Math.min(v0, s);
      v1 = Math.max(v1, s);
    }
    function quadro(zoom, dy = 0) {
      const alvo = new THREE.Vector3().addScaledVector(DIREITA, (h0 + h1) / 2)
        .addScaledVector(PARA_CIMA_NO_CHAO, ((v0 + v1) / 2 + dy) / SUBIDA);
      return { alvo, zoom };
    }
    for (const c of cantos) incluir(c);
    const minimo = () => Math.max(v1 - v0, (h1 - h0) / proporcao) / 2;
    const estreito = cartazesNaTela();
    if (!comPlacas) return quadro(minimo() * (estreito ? 1.16 : 1.18));

    // Mesma margem de leitura, inclusive antes do primeiro giro. As
    // placas físicas só definem o enquadre se não houver sobreposição.
    const a = Math.max(1, canvas.clientHeight);
    const topo = Math.min(78, a * .17), base = Math.min(66, a * .15);
    const unidade = Math.max((v1 - v0) / (a - topo - base), (h1 - h0) * 1.07 / (a * proporcao));
    const projetado = quadro(a * unidade / 2, (topo - base) * unidade / 2);
    if (sinalizacao && !v.semArranjo) return projetado;
    for (const x of [...v.campus.predios.values(), ...v.campus.pontes.values()]) {
      if (x.placa) for (const c of cantosDaPlaca(x.placa)) incluir(c);
    }
    return quadro(minimo() * 1.04);
  }
  /** Enquadra o campus: as placas medem pelo enquadre sem elas; o enquadre final as inclui. */
  function reenquadrarCampus() {
    const proporcao = Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight);
    const c = v.campus;
    c.enquadre = enquadrarCampus(proporcao);
    c.zoomDaPlaca = c.enquadre.zoom;
    if (c.mostrado) montarCampus();
    c.enquadre = enquadrarCampus(proporcao, true);
    // Caber as placas afasta a câmera, e a placa (medida no enquadre sem elas) encolhe na tela. Algumas voltas
    // medem a placa pelo enquadre com elas, até o tamanho na tela parar de mudar; em tela estreita isso não
    // converge (a placa cresce com o enquadre), e o teto TETO_DAS_VOLTAS segura o afastamento.
    const semPlacas = c.zoomDaPlaca;
    for (let volta = 0; volta < 4 && c.mostrado && c.enquadre.zoom > c.zoomDaPlaca * 1.03 && c.zoomDaPlaca < semPlacas * TETO_DAS_VOLTAS; volta++) {
      c.zoomDaPlaca = Math.min(c.enquadre.zoom, semPlacas * TETO_DAS_VOLTAS);
      montarCampus();
      c.enquadre = enquadrarCampus(proporcao, true);
    }
    return c.enquadre;
  }
  /** Centro e zoom de um prédio só (o lote inteiro e, quando `comPlaca`, a placa dele), no mundo de agora. */
  function enquadrarPredio(id, proporcao, comPlaca = true) {
    const p = predioDe(id);
    if (!p) return null;
    const [ax, az] = noMundo(p.ancora);
    const corpo = Campus.corpoDoPredio(p);
    let [h0, h1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const x of [p.pegada.x0, p.pegada.x1]) {
      for (const z of [p.pegada.z0, p.pegada.z1]) {
        for (const y of [0, corpo.topo ?? corpo.altura + 4]) {
          const [X, Z] = [ax + x, az + z];
          const h = horizontal(X, Z);
          const s = vertical(X, y, Z);
          [h0, h1, v0, v1] = [Math.min(h0, h), Math.max(h1, h), Math.min(v0, s), Math.max(v1, s)];
        }
      }
    }
    const placa = comPlaca ? v.campus.predios.get(id)?.placa : null;
    if (placa && placa.visible && !cartazesNaTela()) {
      for (const c of cantosDaPlaca(placa)) {
        const h = c.dot(DIREITA);
        const s = c.dot(ACIMA);
        [h0, h1, v0, v1] = [Math.min(h0, h), Math.max(h1, h), Math.min(v0, s), Math.max(v1, s)];
      }
    }
    const alvo = new THREE.Vector3().addScaledVector(DIREITA, (h0 + h1) / 2).addScaledVector(PARA_CIMA_NO_CHAO, (v0 + v1) / 2 / SUBIDA);
    return { alvo, zoom: Math.max((v1 - v0) / 2, (h1 - h0) / 2 / proporcao) * 1.08 };
  }
  /**
   * Enquadra a fachada de um prédio redimensionando as placas para esse zoom (e escondendo placas de outros
   * prédios/pontes, para nada gigante nem cortado invadir as bordas da tela).
   */
  function reenquadrarFachada(id, proporcao) {
    const c = v.campus;
    const base = enquadrarPredio(id, proporcao, false);
    if (!base) return null;
    c.focoDeFachada = id;
    c.zoomDaPlaca = base.zoom;
    if (c.mostrado) montarCampus();
    let quadro = enquadrarPredio(id, proporcao, true);
    for (let volta = 0; volta < 2 && c.mostrado && quadro.zoom > c.zoomDaPlaca * 1.03 && c.zoomDaPlaca < base.zoom * TETO_DAS_VOLTAS; volta++) {
      c.zoomDaPlaca = Math.min(quadro.zoom, base.zoom * TETO_DAS_VOLTAS);
      montarCampus();
      quadro = enquadrarPredio(id, proporcao, true);
    }
    v.redesenhar = true;
    return quadro;
  }

  /** Põe o campus na cena (e tira o andar), ou o contrário. */
  function mostrarCampus(sim) {
    const c = v.campus;
    if (sim === c.mostrado) return;
    c.mostrado = sim;
    if (sim) {
      mapVisited = true;
      if (idleMap != null) cancelIdleCallback(idleMap);
      idleMap = null;
      cena.remove(raiz, destaque, selos);
      cena.add(campusGrupo);
      montarCampus();
    } else {
      cena.remove(campusGrupo);
      cena.add(raiz, destaque, selos);
    }
    v.lista = null;
    v.redesenhar = true;
    acertarFoco();
    pedirQuadro();
  }

  /** O nível mudou (ou o objeto em foco): a página anuncia (região aria-live) e a lista acompanha. */
  function anunciar({ forcar = false } = {}) {
    const nivel = v.vista;
    const id = nivel === "campus" ? (v.foco?.nivel === "campus" ? v.foco.id : null) : nivel === "predio" ? (v.foco?.nivel === "predio" ? v.foco.id : (v.predioEmFoco ?? ambienteDoAndar())) : v.atual;
    const C = T.campus ?? {};
    let rotulo = "";
    if (nivel === "campus") {
      const p = id ? predioDe(id) : null;
      rotulo = p ? `${C.anuncioCampus?.(v.campus.dados?.predios.length ?? 0) ?? "Campus"} · ${C.anuncioPredio?.(p.nome, linhasDaPlaca(p).join(" · ")) ?? p.nome}` : (C.anuncioCampus?.(v.campus.dados?.predios.length ?? 0) ?? "Campus");
    } else if (nivel === "predio") {
      const sala = v.foco?.nivel === "predio" ? v.mundo?.salas.find((s) => s.id === v.foco.id) : null;
      const p = predioDe(v.predioEmFoco ?? ambienteDoAndar());
      const andar = v.mundo?.projetos.find((x) => x.id === v.projeto);
      const base = v.campus.mostrado ? (C.anuncioPredio?.(p?.nome ?? "", p ? linhasDaPlaca(p).join(" · ") : "") ?? p?.nome ?? "") : (C.anuncioAndar?.(andar?.nome ?? "", p?.nome ?? "", v.dados?.salas.length ?? 0) ?? andar?.nome ?? "");
      rotulo = sala ? `${base} · ${sala.nome}` : mapUsage() ? `${base} · ${T.usoDoCentro}` : base;
    } else {
      const sala = v.mundo?.salas.find((s) => s.id === v.atual);
      rotulo = sala ? (C.anuncioSala?.(sala.nome) ?? sala.nome) : "";
    }
    const detalhe = { nivel, id, rotulo };
    const chave = JSON.stringify(detalhe);
    if (!forcar && chave === v.ultimoAnuncio) return;
    v.ultimoAnuncio = chave;
    v.anuncios = (v.anuncios ?? 0) + 1;
    document.dispatchEvent(new CustomEvent("campus:nivel", { detail: detalhe }));
  }

  // The location menu, the selected building and its bridge share one
  // destination. Recheck it on live updates in case a floor has opened.
  function mapUsage() {
    if (!v.campus.mostrado || v.vista !== "predio" || v.foco?.nivel !== "campus" || v.campus.focoDeFachada) return null;
    const p = predioDe(v.predioEmFoco);
    if (!p?.alcancavel || (p.lidas && p.andares.length)) return null;
    return v.mundoInteiro.provedores.some((provider) => provider.ambiente === p.id) ? p.id : null;
  }

  /** Vai ao nível campus: o prédio do andar vira bloco no mesmo lugar, e a câmera abre até o campus inteiro. */
  function irAoCampus() {
    if (!v.campus.dados?.predios.length) return false;
    const deOnde = v.campus.mostrado ? v.predioEmFoco : ambienteDoAndar();
    v.campus.focoDeFachada = null;
    mostrarCampus(true);
    reenquadrarCampus();
    v.vista = "campus";
    v.predioEmFoco = null;
    if (deOnde && predioDe(deOnde)) v.foco = { nivel: "campus", id: deOnde };
    acertarFoco();
    irPara(v.campus.enquadre.alvo, v.campus.enquadre.zoom, false, 420);
    v.noCampusInteiro = true;
    v.redesenhar = true;
    anunciar();
    return true;
  }

  /** Visit an open floor on arrival. A drag or zoom cancels the approach. */
  function entrarNoPredio(id, { fachada = false } = {}) {
    const p = predioDe(id);
    if (!p) return false;
    // A known floor can still be visited when a demo link is offline.
    const temAndar = !fachada && p.lidas && p.andares.length > 0;
    // With no open floor there is no interior to visit. Select the building
    // and its link on the map, retaining the user's framing and other targets.
    // A deliberate close-up for a recorded tour still uses the facade below.
    if (!temAndar && !fachada && sinalizacao) {
      if (mapUsage() === id) {
        aoVerUso(null, null, { ambiente: id });
        return true;
      }
      if (!v.campus.mostrado || v.campus.focoDeFachada || !sinalizacao.caixa("predio", id)) irAoCampus();
      else if (!v.noCampusInteiro) pararDeslize(true);
      v.vista = "predio";
      v.predioEmFoco = id;
      v.foco = { nivel: "campus", id };
      acertarFoco();
      pedirQuadro();
      anunciar();
      return true;
    }
    if (!v.campus.mostrado) mostrarCampus(true);
    const proporcao = Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight);
    const quadro = temAndar ? enquadrarPredio(id, proporcao, false) : reenquadrarFachada(id, proporcao);
    if (temAndar && v.campus.focoDeFachada) {
      v.campus.focoDeFachada = null;
      reenquadrarCampus();
    }
    v.vista = "predio";
    v.predioEmFoco = id;
    v.noCampusInteiro = false;
    v.foco = null;
    acertarFoco();
    const chegar = (cancelado = false) => {
      if (cancelado) {
        if (v.campus.mostrado) {
          v.vista = "campus";
          v.predioEmFoco = null;
          v.noCampusInteiro = false;
          if (v.campus.focoDeFachada) {
            v.campus.focoDeFachada = null;
            reenquadrarCampus();
          }
          anunciar();
        }
        return;
      }
      if (v.vista !== "predio" || v.predioEmFoco !== id) return;
      if (!temAndar) return anunciar();
      if (ambienteDoAndar() !== id) aoEntrarNoPredio(id, p.andares[0]?.id ?? null);
      if (ambienteDoAndar() !== id) return anunciar();
      v.predioEmFoco = null;
      mostrarCampus(false);
      if (v.enquadre) irPara(v.enquadre.alvo, v.enquadre.zoom, true, 1);
      anunciar();
    };
    irPara(quadro.alvo, quadro.zoom, false, 420);
    if (v.deslize) v.aoFimDoDeslize = chegar;
    else chegar(false);
    anunciar();
    return true;
  }

  /** O foco do teclado desenhado: cantoneiras em volta do prédio (campus) ou da sala (prédio). Suja antes e agora. */
  function acertarFoco() {
    const f = v.foco;
    let ret = null;
    if (f?.nivel === "campus" && v.campus.mostrado) {
      const p = predioDe(f.id);
      if (p) {
        const [ax, az] = noMundo(p.ancora);
        ret = { x0: ax + p.pegada.x0 - 0.6, x1: ax + p.pegada.x1 + 0.6, z0: az + p.pegada.z0 - 0.6, z1: az + p.pegada.z1 + 0.6, y: 0.13, altura: Campus.corpoDoPredio(p).altura * 0.5 };
      }
    } else if (f?.nivel === "predio" && !v.campus.mostrado && v.planta?.SALAS[f.id]) {
      const { centro: [x, z], tamanho: [l, p] } = v.planta.SALAS[f.id];
      ret = { x0: x - l / 2 - 0.35, x1: x + l / 2 + 0.35, z0: z - p / 2 - 0.35, z1: z + p / 2 + 0.35, y: 0.26, altura: 1.3 };
    }
    if (v.semFocoDesenhado) ret = null;
    const assinatura = JSON.stringify(ret);
    if (assinatura === v.assinaturaDoFoco) return;
    v.assinaturaDoFoco = assinatura;
    const antes = v.caixaDoFoco;
    for (const o of [...focoGrupo.children]) soltar(o);
    v.caixaDoFoco = null;
    if (ret && Campus.montarFoco) {
      const feito = Campus.montarFoco(kit, ret);
      focoGrupo.add(feito.malha);
      v.caixaDoFoco = feito.caixa;
    }
    v.lista = null;
    if (recorte !== "foco-estragado") sujarExtra(antes);
    sujarExtra(v.caixaDoFoco);
    pedirQuadro();
  }

  /** O centro na tela (pixels CSS, y para baixo) de cada candidato do nível de agora, para as setas. */
  function candidatosNaTela() {
    const l = canvas.clientWidth;
    const a = canvas.clientHeight;
    const naTelaDe = (x, y, z) => {
      ponto.set(x, y, z).project(cam);
      return [((ponto.x + 1) / 2) * l, ((1 - ponto.y) / 2) * a];
    };
    if (v.campus.mostrado) {
      return (v.campus.dados?.predios ?? []).map((p) => {
        const [ax, az] = noMundo(p.ancora);
        const corpo = Campus.corpoDoPredio(p);
        return { id: p.id, centro: naTelaDe(ax + (corpo.x0 + corpo.x1) / 2, corpo.altura / 2, az + (corpo.z0 + corpo.z1) / 2) };
      });
    }
    if (!v.planta) return [];
    return Object.entries(v.planta.SALAS).map(([id, { centro: [x, z] }]) => ({ id, centro: naTelaDe(x, 0.25, z) }));
  }
  /**
   * O vizinho na direção da seta, pela posição na tela: só quem está à frente nessa direção; entre eles, o de
   * menor distância somada a duas vezes o desvio de lado. null se não há ninguém (a página pode usar a tecla).
   */
  function vizinho(deId, direcao) {
    const todos = candidatosNaTela();
    const de = todos.find((c) => c.id === deId);
    if (!de) return todos.length ? [...todos].sort((a, b) => a.centro[1] - b.centro[1] || a.centro[0] - b.centro[0])[0].id : null;
    const [ux, uy] = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[direcao];
    let melhor = null;
    for (const c of todos) {
      if (c.id === deId) continue;
      const [dx, dy] = [c.centro[0] - de.centro[0], c.centro[1] - de.centro[1]];
      const frente = dx * ux + dy * uy;
      const lado = Math.abs(dx * uy - dy * ux);
      if (frente <= 4 || lado > frente * 2.5) continue;
      const nota = frente + 2 * lado;
      if (!melhor || nota < melhor.nota) melhor = { id: c.id, nota };
    }
    return melhor?.id ?? null;
  }
  /** Os andares (com sala) do prédio do andar mostrado, na ordem dos botões (sem cortar no 6º da fachada). */
  function andaresDoPredio() {
    const p = predioDe(ambienteDoAndar());
    return p?.todosOsAndares ?? p?.andares.map((a) => a.id) ?? [];
  }

  /** O teclado do canvas: setas andam entre prédios, salas e andares; Enter entra; Esc sai um nível. */
  function tecla(e) {
    const setas = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
    if (setas.includes(e.key)) {
      if (v.vista === "campus" || (v.campus.mostrado && v.foco?.nivel === "campus")) {
        const id = vizinho(v.foco?.nivel === "campus" ? v.foco.id : null, e.key);
        if (!id) return false;
        v.vista = "campus";
        v.predioEmFoco = null;
        v.foco = { nivel: "campus", id };
        pedirQuadro();
      } else if (v.vista === "predio" && v.campus.mostrado) {
        return false;
      } else if (v.vista === "predio") {
        const de = v.foco?.nivel === "predio" ? v.foco.id : null;
        const id = vizinho(de, e.key);
        if (!id && de && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          // Acima da fileira do fundo, o andar de cima; abaixo da da frente, o de baixo.
          const lista = andaresDoPredio();
          const i = lista.indexOf(v.projeto);
          const outro = lista[i + (e.key === "ArrowUp" ? 1 : -1)];
          if (i < 0 || !outro) return false;
          v.foco = null;
          aoIrAoAndar(outro);
          v.foco = null;
          acertarFoco();
          anunciar();
          return true;
        }
        if (!id) return false;
        v.foco = { nivel: "predio", id };
      } else {
        const id = vizinho(v.atual, e.key);
        if (!id) return false;
        aoMarcar(id);
        api.focar(id);
        anunciar();
        return true;
      }
      acertarFoco();
      anunciar();
      return true;
    }
    if (e.key === "Enter") {
      if (v.campus.mostrado) return v.foco?.nivel === "campus" ? entrarNoPredio(v.foco.id) : false;
      if (v.vista === "predio" && !v.campus.mostrado && v.foco?.nivel === "predio") {
        const id = v.foco.id;
        aoMarcar(id);
        api.focar(id);
        anunciar();
        return true;
      }
      if (v.vista === "sala" && v.atual) return abrirTela(v.atual);
      return false;
    }
    if (e.key === "Escape") {
      if (v.vista === "sala") {
        const id = v.atual;
        v.vista = "predio";
        v.foco = id ? { nivel: "predio", id } : null;
        if (v.enquadre) irPara(v.enquadre.alvo, v.enquadre.zoom, true);
        acertarFoco();
        anunciar();
        return true;
      }
      if (v.vista === "predio") return irAoCampus();
      return false;
    }
    return false;
  }

  // --- O sensor de atividade: distritos, ferramenta na mesa e o que se move ----------------------------

  /** A cena anima eventos do sensor (caminhão, visitante andando)? Não no modo parado nem com "reduzir movimento". */
  const animaSensor = () => v.modo !== "parado" && !pedeMenosMovimento?.matches;
  /** A engrenagem de quem roda gira? Só no modo vivo (é movimento contínuo), sem "reduzir movimento". */
  const giraEngrenagem = () => v.modo === "vivo" && !pedeMenosMovimento?.matches;
  /** As tarefas cuja engrenagem gira agora (a vaga é a ordem na sala de máquinas). */
  const engrenagensGirando = () => (giraEngrenagem() && v.dados?.maquinas && !v.dados.maquinas.semFonte ? v.dados.maquinas.tarefas.slice(0, estilo.VAGAS_DOS_DISTRITOS.relogios).flatMap((t, vaga) => (t.rodando ? [{ id: t.id, vaga }] : [])) : []);
  /** Uma caixa do mundo ([x0, y0, z0, x1, y1, z1]) que o próximo quadro redesenha por recorte. */
  function sujar(c) {
    if (c) v.sensor.sujas.push(new THREE.Box3(new THREE.Vector3(c[0], c[1], c[2]), new THREE.Vector3(c[3], c[4], c[5])));
  }
  /** As coisas que mudaram de uma lista de itens para a outra (pela assinatura) sujam a caixa de antes e a de agora. */
  function sujarDiferencas(antes, depois) {
    for (const chave of new Set([...antes.keys(), ...depois.keys()])) {
      const a = antes.get(chave);
      const b = depois.get(chave);
      if (a?.assinatura === b?.assinatura) continue;
      // A prova estragada esquece onde a coisa estava: o desenho antigo fica na tela.
      if (recorte !== "sensor-estragado") sujar(a?.caixa);
      sujar(b?.caixa);
    }
  }
  function tirarSensor() {
    const s = v.sensor;
    for (const g of [s.grupo, s.ferramentas, s.moveis, s.placaDoVisitante]) if (g) soltar(g);
    v.sensor = novoSensor();
    v.lista = null;
  }

  /**
   * Acerta os distritos e a ferramenta de cada sala com os dados novos. O que não mudou não é remontado;
   * o que mudou suja só a caixa dele (a de antes e a de agora). Marca as saídas de caminhão (PR que passou a
   * mesclado) e a chegada ou a saída do visitante.
   */
  function atualizarSensor(agora, { tudo = false } = {}) {
    const s = v.sensor;
    const d = v.dados;
    if (!d) return;
    // Sem o grupo `distritos`, nem os distritos nem o que se move neles (o texto da lista continua); a ferramenta na mesa é à parte.
    if (!estilo.montarDistritos || isSessionView(v.mundoInteiro)) return atualizarFerramentas(tudo);
    const primeiro = s.prsAntes === null;
    const prs = d.doca?.prs ?? [];
    if (!animaSensor()) s.saidas.clear();
    else if (!primeiro) {
      for (const pr of prs) {
        const antes = s.prsAntes.get(pr.id);
        if (pr.estado === "mesclado" && antes && antes.estado !== "mesclado" && Number.isInteger(antes.vaga) && !s.saidas.has(pr.id)) s.saidas.set(pr.id, { vaga: antes.vaga, inicio: agora, fim: agora + estilo.SENSOR.caminhao * 1000 });
      }
    }
    s.prsAntes = new Map(prs.map((pr) => [pr.id, { estado: pr.estado, vaga: pr.vaga }]));
    const temVisitante = (d.voce?.visitantes ?? 0) > 0;
    if (s.visitantesAntes === null || !animaSensor()) s.visitante = temVisitante ? { de: 1, para: 1, inicio: agora, fim: agora } : null;
    else if (temVisitante !== s.visitantesAntes) {
      const f = s.visitante ? faseDoVisitante(agora) : 0;
      const dur = estilo.SENSOR.visitante * 1000;
      s.visitante = temVisitante ? { de: f, para: 1, inicio: agora, fim: agora + (1 - f) * dur } : { de: f, para: 0, inicio: agora, fim: agora + f * dur };
    }
    s.visitantesAntes = temVisitante;

    const girando = new Set(engrenagensGirando().map((g) => g.id));
    const nomes = Object.fromEntries(d.salas.map((x) => [x.id, x.nomeCurto ?? x.nome]));
    const assinatura = JSON.stringify([d.laboratorio, d.doca, d.maquinas, [...girando], nomes, v.planta.ANDAR, d.tons, [...s.saidas.keys()], sensorSimples]);
    if (tudo || !s.grupo || assinatura !== s.assinatura) {
      const grupo = new THREE.Group();
      grupo.name = "distritos";
      const feito = estilo.montarDistritos(v.ctx, grupo, { girando, saindo: new Set(s.saidas.keys()), simples: sensorSimples });
      if (podar) medidas.podados += podarCostas(grupo);
      // As placas dos distritos vão para dois atlas (uma chamada de desenho cada). Num atlas arrumado por
      // prateleiras, uma placa que entra, sai ou muda de tamanho muda o lugar das outras, e a amostragem delas
      // muda um nível de cor em alguns pixels (visto pela prova do recorte: 4 pixels do título do laboratório
      // quando a bancada do navegador acendia). Então:
      // - as placas das bancadas têm casa fixa no atlas delas (uma por vaga, `lugarNoAtlas`): acender uma
      //   bancada muda só a placa dela;
      // - os três títulos (que só mudam quando um distrito fica em obras) ficam no outro atlas, arrumado; a
      //   mudança dele suja a caixa de cada título, a de antes e a de agora.
      // Os títulos de longe (o andar inteiro) num terceiro atlas: um nível por vez aparece (`nivelDoSensor`).
      const atlas = { titulos: [], titulosLonge: [], bancadas: [] };
      // O tamanho e o lugar de cada placa, guardados antes de o atlas as juntar (para `placasDosDistritos`).
      const placasDosDistritos = [];
      let bancadasNoAtlasFixo = true;
      grupo.traverse((o) => {
        if (!o.isSprite) return;
        const r = Math.max(o.scale.x, o.scale.y) / 2 + 0.05;
        const [x, y, z] = o.position.toArray();
        placasDosDistritos.push({ nivel: o.userData.nivel ?? "perto", distrito: o.userData.distrito ?? null, vaga: o.userData.bancada?.vaga ?? null, rotulo: o.userData.rotulo ?? null, centro: [x, y, z], tamanho: [o.scale.x, o.scale.y], maiuscula: o.userData.maiuscula ?? null });
        atlas[o.userData.distrito ? (o.userData.nivel === "longe" ? "titulosLonge" : "titulos") : "bancadas"].push({ sprite: o, chave: JSON.stringify([x, y, z, o.userData.rotulo ?? null, o.material.map?.image?.width ?? 0, o.material.map?.image?.height ?? 0]), caixa: [x - r, y - r, z - r, x + r, y + r, z + r] });
      });
      if (!soltas) {
        for (const [nome, nivel] of [["titulos", "perto"], ["titulosLonge", "longe"]]) {
          const titulos = new THREE.Group();
          titulos.name = nome;
          titulos.userData.nivel = nivel;
          for (const q of atlas[nome]) titulos.add(q.sprite);
          grupo.add(titulos);
          juntar(titulos);
        }
        // Casa de cada vaga: 960 × 128 px (a placa de duas linhas tem 128 de altura), uma embaixo da outra,
        // com 32 px entre elas (os cantos em múltiplos de 32, como no atlas das salas).
        for (const q of atlas.bancadas) {
          const vaga = q.sprite.userData.bancada?.vaga;
          if (Number.isInteger(vaga)) q.sprite.userData.lugarNoAtlas = { x: 32, y: 32 + vaga * 160, l: 960, a: 128 };
        }
        const fixo = { largura: 1024, altura: 32 + estilo.VAGAS_DOS_DISTRITOS.bancadas * 160 };
        const antes = new Set(grupo.children);
        const juntado = juntar(grupo, { fixo });
        // A malha das placas das bancadas (a que o juntar acabou de pôr no grupo) é do nível de perto.
        for (const o of grupo.children) if (!antes.has(o) && o.userData.placas) o.userData.nivel = "perto";
        // Se alguma placa não coube na casa dela, o atlas volta às prateleiras: então a mudança dele suja as
        // placas de todas as bancadas, como a dos títulos.
        s.atlasDasBancadas = juntado.atlas;
        bancadasNoAtlasFixo = !juntado.atlas || (juntado.atlas[0] === fixo.largura && juntado.atlas[1] === fixo.altura);
        fatiar(grupo);
      }
      ajustarCartazesSoltos(grupo);
      const novos = new Map(feito.itens.map((i) => [i.chave, i]));
      const assinaturasDosAtlas = Object.fromEntries(Object.entries(atlas).map(([k, l]) => [k, l.map((q) => q.chave).join("|")]));
      if (s.grupo && !tudo) {
        sujarDiferencas(s.itens, novos);
        for (const k of bancadasNoAtlasFixo ? ["titulos", "titulosLonge"] : ["titulos", "titulosLonge", "bancadas"]) if (assinaturasDosAtlas[k] !== s.assinaturasDosAtlas?.[k] && recorte !== "sensor-estragado") for (const q of [...(s.placasDoAtlas[k] ?? []), ...atlas[k]]) sujar(q.caixa);
      } else v.redesenhar = true;
      s.placasDoAtlas = Object.fromEntries(Object.entries(atlas).map(([k, l]) => [k, l.map((q) => ({ caixa: q.caixa }))]));
      s.assinaturasDosAtlas = assinaturasDosAtlas;
      if (s.grupo) soltar(s.grupo);
      s.grupo = grupo;
      s.itens = novos;
      s.lugar = feito.lugar ?? null;
      s.placas = (feito.placas ?? []).map((p) => ({ ...p.userData.bancada }));
      s.assinatura = assinatura;
      s.placasDosDistritos = placasDosDistritos;
      nivelDoSensor();
      raiz.add(grupo);
      medidas.montagensDoSensor += 1;
      v.lista = null;
    }

    atualizarFerramentas(tudo);
    // O que se move pode ter mudado de estado (o visitante apareceu pronto, a engrenagem parou).
    atualizarMoveis(agora);
  }

  /** A ferramenta em uso na mesa de cada sala (grupo opcional `ferramentas`), numa malha à parte. */
  function atualizarFerramentas(tudo) {
    const s = v.sensor;
    const d = v.dados;
    if (!d || !estilo.montarFerramentas) return;
    const dasFerramentas = JSON.stringify([sensorSimples, d.salas.map((x) => [x.id, x.ferramenta?.tipo ?? null, v.planta.SALAS[x.id]?.centro])]);
    if (tudo || dasFerramentas !== s.assinaturaDasFerramentas) {
      const feito = estilo.montarFerramentas(v.ctx, { simples: sensorSimples });
      const novos = new Map(feito.itens.map((i) => [i.chave, { ...i, assinatura: i.tipo }]));
      if (s.assinaturaDasFerramentas !== null && !tudo) sujarDiferencas(s.itensDasFerramentas, novos);
      else v.redesenhar = true;
      if (s.ferramentas) soltar(s.ferramentas);
      s.ferramentas = null;
      if (feito.malha) {
        const grupo = new THREE.Group();
        grupo.name = "ferramentas";
        feito.malha.name = "ferramentas";
        grupo.add(feito.malha);
        if (podar) medidas.podados += podarCostas(grupo);
        // A malha das ferramentas atravessa o andar inteiro na tela: sem fatiar, ela entraria em toda passada
        // do recorte (o pulso dos cabos, a engrenagem). Fatiada, cada passada desenha só as que caem nela.
        if (!soltas) fatiar(grupo, { minimo: 0 });
        raiz.add(grupo);
        s.ferramentas = grupo;
      }
      s.itensDasFerramentas = novos;
      s.assinaturaDasFerramentas = dasFerramentas;
      v.lista = null;
    }
  }

  /** Em que ponto (0 na entrada, 1 no lugar) o visitante está no instante `agora`. */
  function faseDoVisitante(agora) {
    const x = v.sensor.visitante;
    if (!x) return 0;
    const t = x.fim > x.inicio ? Math.min(1, Math.max(0, (agora - x.inicio) / (x.fim - x.inicio))) : 1;
    return x.de + (x.para - x.de) * t;
  }

  /**
   * Refaz a malha do que se move para o instante `agora`: a engrenagem de cada tarefa que roda (no modo
   * vivo, no passo do laço), o caminhão de cada saída e o visitante. Só quando algo mudou; cada elemento que
   * mudou suja a caixa de antes e a de agora. Devolve se ainda há algo andando.
   */
  /** A caixa que cobre todas (cada uma `[x0, y0, z0, x1, y1, z1]`). */
  function unirCaixas(caixas) {
    return caixas.reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.min(a[2], c[2]), Math.max(a[3], c[3]), Math.max(a[4], c[4]), Math.max(a[5], c[5])]);
  }

  function atualizarMoveis(agora) {
    const s = v.sensor;
    if (!v.dados || !estilo.montarMoveis) return false;
    for (const [id, sa] of s.saidas) if (agora >= sa.fim) s.saidas.delete(id);
    if (s.visitante && s.visitante.para === 0 && agora >= s.visitante.fim) s.visitante = null;
    // A engrenagem anda em tiques, como um relógio de ponto: meio dente por tique, `SENSOR.tiques` por segundo
    // (o aro de oito dentes se repete a cada oitavo de volta). Menos quadros que o passo do laço: custa pouco.
    const tique = Math.floor((agora / 1000) * estilo.SENSOR.tiques);
    const angulo = (tique % 2) * (Math.PI / 8);
    const lista = [];
    for (const g of engrenagensGirando()) lista.push({ chave: `engrenagem:${g.vaga}`, tipo: "engrenagem", vaga: g.vaga, angulo, assinatura: angulo.toFixed(4) });
    for (const [id, sa] of s.saidas) {
      const f = Math.min(1, Math.max(0, (agora - sa.inicio) / (sa.fim - sa.inicio)));
      lista.push({ chave: `caminhao:${id}`, tipo: "caminhao", vaga: sa.vaga, f, assinatura: f.toFixed(4) });
    }
    const fv = s.visitante ? faseDoVisitante(agora) : null;
    if (s.visitante && (fv > 0 || s.visitante.para > 0)) lista.push({ chave: "visitante", tipo: "visitante", f: fv, assinatura: fv.toFixed(4) });
    const anda = lista.some((e) => e.tipo !== "visitante") || Boolean(s.visitante && agora < s.visitante.fim);
    const assinatura = JSON.stringify(lista.map((e) => [e.chave, e.assinatura]).concat([[v.planta.ANDAR, sensorSimples]]));
    if (assinatura === s.assinaturaDosMoveis) return anda;
    s.assinaturaDosMoveis = assinatura;
    const feito = estilo.montarMoveis(v.ctx, lista, { simples: sensorSimples });
    const novos = new Map(lista.filter((e) => feito.caixas.has(e.chave)).map((e) => [e.chave, { assinatura: e.assinatura, caixa: feito.caixas.get(e.chave) }]));
    // As engrenagens giram juntas: uma caixa só para todas (um recorte por tique, não um por relógio).
    const daEngrenagem = [...novos.keys()].filter((k) => k.startsWith("engrenagem:"));
    if (daEngrenagem.length > 1) {
      const juntas = { assinatura: `${angulo.toFixed(4)}|${daEngrenagem.join(",")}`, caixa: unirCaixas(daEngrenagem.map((k) => novos.get(k).caixa)) };
      for (const k of daEngrenagem) novos.delete(k);
      novos.set("engrenagens", juntas);
    }
    // A placa do visitante vai junto: a caixa dela entra na dele.
    const temPlaca = Boolean(feito.cabecaDoVisitante);
    if (temPlaca && !s.placaDoVisitante && estilo.placaDoVisitante) {
      s.placaDoVisitante = estilo.placaDoVisitante(kit);
      raiz.add(s.placaDoVisitante);
      v.lista = null;
    } else if (!temPlaca && s.placaDoVisitante) {
      soltar(s.placaDoVisitante);
      s.placaDoVisitante = null;
    }
    if (temPlaca) {
      const [x, y, z] = feito.cabecaDoVisitante;
      s.placaDoVisitante.position.set(x, y + 0.45, z);
      const c = caixaNoMundo(s.placaDoVisitante);
      const v0 = novos.get("visitante");
      if (v0) v0.caixa = [Math.min(v0.caixa[0], c.min.x), Math.min(v0.caixa[1], c.min.y), Math.min(v0.caixa[2], c.min.z), Math.max(v0.caixa[3], c.max.x), Math.max(v0.caixa[4], c.max.y), Math.max(v0.caixa[5], c.max.z)];
    }
    sujarDiferencas(s.caixasDosMoveis, novos);
    s.caixasDosMoveis = novos;
    if (feito.malha) {
      if (!s.moveis) {
        s.moveis = feito.malha;
        s.moveis.name = "moveis";
        s.moveis.frustumCulled = false;
        raiz.add(s.moveis);
        v.lista = null;
      } else {
        // O mesmo objeto, geometria nova: a lista do que se desenha não muda (o pulso não refaz a conta dele).
        s.moveis.geometry.dispose();
        s.moveis.geometry = feito.malha.geometry;
        feito.malha.material.dispose();
        s.moveis.visible = true;
      }
    } else if (s.moveis) s.moveis.visible = false;
    medidas.moveis += 1;
    return anda;
  }

  // --- Gente ------------------------------------------------------------------------------------

  const poses = new Map();
  /** A malha de uma pose de um ator, na origem: guardada por aparência, pose e direção. */
  function geometriaDaPose(ator, pose, simples = false) {
    const chave = `${simples ? "s" : "c"}|${ator.aparencia}|${ator.s}|${pose.chave}|${pose.rotY.toFixed(3)}`;
    let g = poses.get(chave);
    if (g) {
      poses.delete(chave);
      poses.set(chave, g);
      return g;
    }
    const malha = estilo.malhaDoAtor(kit, ator, simples ? { ...pose.opcoes, simples: true } : pose.opcoes, { x: 0, z: 0, rotY: pose.rotY });
    let geo = malha.geometry;
    if (geo.index) geo = geo.toNonIndexed();
    const cor = geo.getAttribute("color");
    if (!geo.hasAttribute("normal")) geo.computeVertexNormals();
    const pos = geo.getAttribute("position");
    g = {
      posicoes: pos.array, cores: cor.array, itens: cor.itemSize, normais: geo.getAttribute("normal").array,
      acabamento: geo.getAttribute("acabamento")?.array ?? new Uint8Array(pos.count * 2),
      caixa: new THREE.Box3().setFromBufferAttribute(pos),
      faces: normaisDasFaces(pos),
      indices: pos.count < 65535 ? new Uint16Array(pos.count) : new Uint32Array(pos.count),
    };
    if (geo !== malha.geometry) geo.dispose();
    malha.geometry.dispose();
    malha.material.dispose();
    poses.set(chave, g);
    if (poses.size > TETO_DE_POSES) poses.delete(poses.keys().next().value);
    return g;
  }

  /**
   * A caixa (na origem da pessoa) do que muda entre duas poses: os triângulos com algum vértice ou cor
   * diferente, nas duas posições. Fora dela, as duas poses desenham os mesmos pixels. null se nada muda;
   * undefined se as malhas não se comparam (número de vértices diferente).
   */
  const diferencas = new WeakMap();
  function diferencaDasPoses(a, b) {
    let porB = diferencas.get(a);
    if (!porB) diferencas.set(a, (porB = new WeakMap()));
    if (porB.has(b)) return porB.get(b);
    let saida;
    if (a.posicoes.length !== b.posicoes.length || a.itens !== b.itens) saida = undefined;
    else {
      const caixa = new THREE.Box3();
      const { posicoes: pa, cores: ca } = a;
      const { posicoes: pb, cores: cb } = b;
      const n = a.itens;
      for (let t = 0; t < pa.length; t += 9) {
        let igual = true;
        for (let i = t; i < t + 9 && igual; i++) igual = pa[i] === pb[i] && a.normais[i] === b.normais[i];
        const j = (t / 3) * 2;
        for (let i = j; i < j + 6 && igual; i++) igual = a.acabamento[i] === b.acabamento[i];
        const c0 = (t / 3) * n;
        for (let i = c0; i < c0 + 3 * n && igual; i++) igual = ca[i] === cb[i];
        if (igual) continue;
        for (let i = t; i < t + 9; i += 3) {
          caixa.expandByPoint(vetor.set(pa[i], pa[i + 1], pa[i + 2]));
          caixa.expandByPoint(vetor.set(pb[i], pb[i + 1], pb[i + 2]));
        }
      }
      saida = caixa.isEmpty() ? null : caixa;
    }
    porB.set(b, saida);
    return saida;
  }

  /**
   * A figura de cada sala ("completa" ou "simples"), pela regra de `ZOOM_DA_FIGURA`. A sala que troca de figura
   * refaz a malha da gente e o quadro sai inteiro. `v.figura` resume: "completa", "simples" ou "mista".
   */
  function acertarFiguras() {
    let pessoas = 0;
    for (const r of v.salas.values()) pessoas += r.atores.size;
    const perto = new Set();
    const todas = !v.leve && pessoas <= TETO_DA_FIGURA_COMPLETA;
    // No telefone, aproximar a câmera deve revelar o rosto e a postura
    // de quem trabalha aqui. A vista geral em modo leve continua simples.
    const detalhe = !v.leve || (!v.inteiro && !v.campus.mostrado && canvas.clientHeight >= 68 * v.zoom);
    if (!todas && detalhe && v.zoom <= ZOOM_DA_FIGURA && v.planta) {
      const alvo = v.deslize ? v.deslize.paraAlvo : v.alvo;
      const distancias = [...v.salas.keys()]
        .flatMap((id) => {
          const c = v.planta.SALAS[id]?.centro;
          return c ? [[id, Math.hypot(c[0] - alvo.x, c[1] - alvo.z)]] : [];
        })
        .filter(([, d]) => d <= RAIO_DE_PERTO)
        .sort((a, b) => a[1] - b[1]);
      for (const [id] of distancias.slice(0, v.leve ? 1 : SALAS_DE_PERTO)) perto.add(id);
    }
    const tipos = new Set();
    for (const r of v.salas.values()) {
      const figura = v.figuraForcada ?? (todas || perto.has(r.id) ? "completa" : "simples");
      tipos.add(figura);
      if (figura === r.figura) continue;
      r.figura = figura;
      if (!r.gente) continue;
      refazerGente(r);
      v.redesenhar = true;
    }
    v.figura = tipos.size > 1 ? "mista" : ([...tipos][0] ?? v.figuraForcada ?? (v.leve ? "simples" : "completa"));
  }

  // A pose já traz a rotação do corpo. Transladá-la até a mesa não
  // altera nenhuma face visível na câmera ortográfica. Calculamos uma
  // vez por pose e azimute e conservamos a ordem do desenho original.
  function orientarGente(r, vista) {
    const geometria = r.gente.geometry;
    const indice = geometria.index;
    let inicio = 0, k = 0;
    for (const st of r.atores.values()) {
      if (!st.pose) continue;
      const g = st.geo;
      if (g.angulo !== vista.angulo) {
        // Mais folga para os chanfros minúsculos das mãos e do rosto.
        g.quantidade = indexarFrentes(g.faces, vista.olhar, g.indices, 0.22);
        g.angulo = vista.angulo;
      }
      for (let i = 0; i < g.quantidade; i++) indice.array[k++] = inicio + g.indices[i];
      inicio += g.faces.length;
    }
    indice.clearUpdateRanges();
    if (k) indice.addUpdateRange(0, k);
    indice.needsUpdate = true;
    geometria.setDrawRange(0, k);
    r.gente.userData.angulo = vista.angulo;
  }

  /** Refaz a malha da gente de uma sala, juntando as poses guardadas de cada um no seu lugar. */
  function refazerGente(r) {
    const quem = [...r.atores.values()].filter((st) => st.pose);
    if (!quem.length) {
      if (r.gente) soltar(r.gente);
      r.gente = null;
      return;
    }
    let n = 0;
    let itens = 3;
    for (const st of quem) {
      st.geo = geometriaDaPose(st.ator, st.pose, r.figura === "simples");
      n += st.geo.posicoes.length / 3;
      itens = st.geo.itens;
    }
    // Digitar, acenar e dar passos geralmente mantêm a contagem de vértices.
    // Nesse caso a sala conserva os mesmos buffers, a malha e a lista de objetos da cena.
    let geometria = r.gente?.geometry;
    if (geometria?.getAttribute("position").count !== n || geometria.getAttribute("color").itemSize !== itens) {
      if (r.gente) soltar(r.gente);
      geometria = new THREE.BufferGeometry();
      geometria.setAttribute("position", atributoDinamico(new Float32Array(n * 3), 3));
      geometria.setAttribute("color", atributoDinamico(new Float32Array(n * itens), itens));
      geometria.setAttribute("normal", atributoDinamico(new Float32Array(n * 3), 3));
      geometria.setAttribute("acabamento", atributoDinamico(new Uint8Array(n * 2), 2, true));
      r.gente = new THREE.Mesh(geometria, materialDaGente);
      r.gente.userData.gente = r.id;
      if (podar && materialDaGente.side === THREE.FrontSide && !materialDaGente.transparent) {
        geometria.setIndex(atributoDinamico(n < 65535 ? new Uint16Array(n) : new Uint32Array(n), 1));
        r.gente.userData.orientar = (vista) => orientarGente(r, vista);
      }
      raiz.add(r.gente);
      medidas.malhasDeGente += 1;
      v.lista = null;
    } else {
      medidas.reusosDeGente += 1;
    }
    const posicoes = geometria.attributes.position.array;
    const corDe = geometria.attributes.color.array;
    const normais = geometria.attributes.normal.array;
    const acabamento = geometria.attributes.acabamento.array;
    let k = 0;
    for (const st of quem) {
      const { posicoes: p, cores: c } = st.geo;
      normais.set(st.geo.normais, k * 3);
      acabamento.set(st.geo.acabamento, k * 2);
      const { x, z } = st.pose;
      for (let i = 0; i < p.length; i += 3) {
        posicoes[k * 3] = p[i] + x;
        posicoes[k * 3 + 1] = p[i + 1];
        posicoes[k * 3 + 2] = p[i + 2] + z;
        k++;
      }
      corDe.set(c, (k - p.length / 3) * itens);
    }
    for (const atributo of Object.values(geometria.attributes)) atributo.needsUpdate = true;
    geometria.computeBoundingBox();
    geometria.boundingSphere = geometria.boundingBox.getBoundingSphere(geometria.boundingSphere ?? new THREE.Sphere());
    // Mesmo UUID, outra posição na tela. Invalidar antes da poda do próximo recorte.
    r.gente.userData.tela = null;
    r.gente.userData.orientar?.(eixos);
  }

  function criarSelo(tipo) {
    // Pacote sem `selo`: quem entra e sai não leva selo (o registro da lista continua).
    if (!estilo.selo) return null;
    const s = estilo.selo(kit, tipo);
    s.material.depthTest = false;
    s.material.depthWrite = false;
    s.renderOrder = 11;
    selos.add(s);
    v.lista = null;
    return s;
  }
  function tirarSelo(st) {
    if (!st.selo) return;
    soltar(st.selo);
    st.selo = null;
  }

  /**
   * As passagens que já terminaram saem da conta, e a sala cuja vista das baias mudou (quem entrava
   * sentou, quem esperava a vez levantou) é remontada. `agora` em ms.
   */
  function acertarBaias(agora) {
    if (!v.passagens.size || !v.dados) return;
    const salas = new Set([...v.passagens.values()].map((p) => p.sala));
    for (const [chave, p] of v.passagens) if ((p.tipo === "entra" && agora > p.fim) || (p.tipo === "sai" && agora >= p.inicio)) v.passagens.delete(chave);
    for (const id of salas) {
      const sala = v.dados.salas.find((s) => s.id === id);
      const r = v.salas.get(id);
      if (sala && r && r.assinatura !== assinaturaDaSala(sala, v.trocas.get(id), agora)) montarSala(sala, agora);
    }
  }

  const POSES_QUE_SE_MEXEM = new Set(["digitando", "pedindo", "desespero", "festa", "dormindo"]);

  // Margem para a pessoa inteira, inclusive ao levantar os braços. Uma
  // sala fora da tela não mantém o relógio ligado por causa de um cochilo.
  function atorVisivel(ator) {
    if (!eixos.tela) return true;
    const x = ator.x - v.alvo.x, z = ator.z - v.alvo.z;
    const margem = 1.36 * ator.s;
    return Math.abs(horizontal(x, z)) <= eixos.tela[0] + margem &&
      Math.abs(vertical(x, ator.s * .96 - v.alvo.y, z)) <= eixos.tela[1] + margem;
  }

  /**
   * Põe cada pessoa na pose do instante `t` (segundos) e refaz a malha das salas em que alguém mudou.
   * Devolve quem mudou (com a caixa de antes) e se ainda há algo animando.
   */
  function animarGente(t) {
    let animar = false;
    let intervalo = 250;
    const livre = contaSozinha();
    let anda = false;
    let festa = false;
    const mudaram = [];
    for (const r of v.salas.values()) {
      let mudou = false;
      for (const [chave, st] of r.atores) {
        let pose = null;
        // Antes da vez: quem vai entrar ainda não está na sala; quem vai sair continua sentado.
        const esperando = st.caminhada && t < st.caminhada.inicio / 1000;
        if (st.entrada) {
          // Sumiu enquanto entrava: termina de chegar à baia (com o "+1") e senta até a vez de sair.
          const p = esperando ? poseAndando(st.entrada.caminho, st.entrada.inicio / 1000, t, estilo.poseDeQuemAnda) : null;
          if (p) {
            pose = p;
            if (!st.selo) st.selo = criarSelo("entrou");
          } else {
            st.entrada = null;
            if (st.selo) mudaram.push({ st, caixa: st.caixa, sai: false });
            tirarSelo(st);
          }
        }
        if (esperando) {
          anda = true;
          if (!st.fantasma) {
            if (st.pose) {
              mudaram.push({ st, caixa: st.caixa, sai: true });
              st.pose = null;
              st.assinatura = null;
              mudou = true;
            }
            continue;
          }
        } else if (st.caminhada) {
          const p = poseAndando(st.caminhada.caminho, st.caminhada.inicio / 1000, t, estilo.poseDeQuemAnda);
          if (p) {
            pose = p;
            anda = true;
            // O selo ("+1" ou o visto) aparece quando a pessoa começa a andar.
            if (st.caminhada.selo && !st.selo) st.selo = criarSelo(st.caminhada.selo);
          } else {
            st.caminhada = null;
            if (st.selo) mudaram.push({ st, caixa: st.caixa, sai: false });
            tirarSelo(st);
            if (st.fantasma) {
              r.atores.delete(chave);
              mudaram.push({ st, caixa: st.caixa, sai: true });
              mudou = true;
              continue;
            }
          }
        }
        if (!pose) {
          const a = st.ator;
          // De perto, a pessoa em espera ergue os olhos para a tela.
          // A adiada continua cochilando, mesmo com a câmera sobre ela.
          const ociosoEmFoco = a.pose === "dormindo" && r.sala.estado === "parado" && a.chave === v.atual && eixos.px >= 28;
          const visivel = POSES_QUE_SE_MEXEM.has(a.pose) && atorVisivel(a);
          const evento = a.pose === "festa" && t - a.desde < estilo.FESTA_S && !soEstados() && visivel;
          const repetir = livre && visivel;
          if (evento) festa = true;
          if (repetir) {
            animar = true;
            const ritmo = a.pose === "dormindo" ? 250 : a.pose === "festa" ? 1000 / 6 : 0;
            intervalo = Math.min(intervalo, ritmo);
          }
          const q = estilo.poseParada(ociosoEmFoco ? { ...a, pose: "parado" } : a, t, repetir || evento, eixos.px < 28);
          pose = { chave: q.chave, opcoes: q.opcoes, x: a.x, z: a.z, rotY: a.rotY };
        }
        if (st.selo) st.selo.position.set(pose.x, 3.05, pose.z);
        const assinatura = `${pose.chave}|${pose.x.toFixed(4)}|${pose.z.toFixed(4)}|${pose.rotY.toFixed(4)}`;
        if (assinatura !== st.assinatura) {
          st.assinatura = assinatura;
          mudaram.push({ st, caixa: st.caixa, sai: false, geoAntes: st.geo, poseAntes: st.pose });
          st.pose = pose;
          mudou = true;
        }
      }
      if (mudou || (!r.gente && [...r.atores.values()].some((st) => st.pose))) refazerGente(r);
    }
    const continua = anda || (festa && v.modo !== "parado") || animar;
    return { mudaram, continua, transicao: anda || festa, intervalo: anda || festa ? 0 : intervalo };
  }

  // --- Caixas na tela ---------------------------------------------------------------------------

  const ponto = new THREE.Vector3();
  const caixa3 = new THREE.Box3();
  const vetor = new THREE.Vector3();
  /** Retângulo da tela (pixels CSS, origem embaixo à esquerda) de uma caixa do mundo. */
  function naTela(caixa) {
    const l = canvas.clientWidth;
    const a = canvas.clientHeight;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i++) {
      ponto.set(i & 1 ? caixa.max.x : caixa.min.x, i & 2 ? caixa.max.y : caixa.min.y, i & 4 ? caixa.max.z : caixa.min.z).project(cam);
      const px = ((ponto.x + 1) / 2) * l;
      const py = ((ponto.y + 1) / 2) * a;
      [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
    }
    return [Math.floor(x0) - FOLGA_PX, Math.floor(y0) - FOLGA_PX, Math.ceil(x1) + FOLGA_PX, Math.ceil(y1) + FOLGA_PX];
  }
  /** O retângulo de uma placa (sprite) na tela, em pixels CSS com y para baixo: [x0, y0, x1, y1]. */
  function placaNaTela(s) {
    const [l, a] = [canvas.clientWidth, canvas.clientHeight];
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const c of cantosDaPlaca(s)) {
      c.project(cam);
      const [px, py] = [((c.x + 1) / 2) * l, ((1 - c.y) / 2) * a];
      [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
    }
    return [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)];
  }
  /** O retângulo [x0, y0, x1, y1] (pixels CSS, y para baixo) de uma caixa [x0, y0, z0, x1, y1, z1] do mundo, cortado no quadro. */
  function retanguloNaTela(c, { cortar = true } = {}) {
    if (!c) return null;
    const r = naTela(new THREE.Box3(new THREE.Vector3(c[0], c[1], c[2]), new THREE.Vector3(c[3], c[4], c[5])));
    const [l, a] = [canvas.clientWidth, canvas.clientHeight];
    const q = [r[0] + FOLGA_PX, a - r[3] + FOLGA_PX, r[2] - FOLGA_PX, a - r[1] - FOLGA_PX];
    if (!cortar) return q;
    const c2 = [Math.max(0, q[0]), Math.max(0, q[1]), Math.min(l, q[2]), Math.min(a, q[3])];
    return c2[2] > c2[0] && c2[3] > c2[1] ? c2 : null;
  }
  /** Os quatro cantos de uma placa (sprite) no mundo: o retângulo que encara a câmera. */
  function cantosDaPlaca(s) {
    s.updateWorldMatrix(true, false);
    const centro = new THREE.Vector3().setFromMatrixPosition(s.matrixWorld);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([h, v]) => centro.clone().addScaledVector(DIREITA, (h * s.scale.x) / 2).addScaledVector(ACIMA, (v * s.scale.y) / 2));
  }
  /** Caixa de um objeto no mundo (sprite: o retângulo que encara a câmera). */
  function caixaNoMundo(o) {
    if (o.isSprite) {
      o.updateWorldMatrix(true, false);
      ponto.setFromMatrixPosition(o.matrixWorld);
      const sx = o.scale.x / 2;
      const sy = o.scale.y / 2;
      caixa3.makeEmpty();
      for (const [h, s] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) caixa3.expandByPoint(ponto.clone().addScaledVector(DIREITA, h * sx).addScaledVector(ACIMA, s * sy));
      return caixa3;
    }
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    o.updateWorldMatrix(true, false);
    return caixa3.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
  }
  function telaDaCelula(c) {
    if (c.versao !== v.versaoDaCamera) {
      c.versao = v.versaoDaCamera;
      // Limites já medidos nos eixos atuais da câmera ortográfica.
      const px = canvas.clientHeight / (cam.top - cam.bottom);
      const x = canvas.clientWidth / 2 - px * cam.position.dot(DIREITA);
      const y = canvas.clientHeight / 2 - px * cam.position.dot(ACIMA);
      c.r = [Math.floor(x + c.x0 * px) - FOLGA_PX, Math.floor(y + c.y0 * px) - FOLGA_PX,
        Math.ceil(x + c.x1 * px) + FOLGA_PX, Math.ceil(y + c.y1 * px) + FOLGA_PX];
    }
    return c.r;
  }
  function caixaNaTelaDe(o) {
    // Reuse numeric keys for each cutout. A full floor can check the same
    // mesh hundreds of times per second with no change to its bounds.
    const { x, y, z } = o.position, id = o.geometry?.id;
    const box = o.userData.tela;
    if (box && box.camera === v.versaoDaCamera && box.id === id && box.x === x && box.y === y && box.z === z) return box.r;
    const r = naTela(caixaNoMundo(o));
    o.userData.tela = { camera: v.versaoDaCamera, id, x, y, z, r };
    return r;
  }
  /** Caixa na tela de uma pessoa na pose atual (com o selo, se houver). */
  function caixaDaPessoa(st) {
    if (!st.pose || !st.geo) return null;
    caixa3.copy(st.geo.caixa);
    caixa3.min.x += st.pose.x;
    caixa3.max.x += st.pose.x;
    caixa3.min.z += st.pose.z;
    caixa3.max.z += st.pose.z;
    let r = naTela(caixa3);
    if (st.selo) r = unir(r, naTela(caixaNoMundo(st.selo)));
    return r;
  }
  const unir = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  const cruza = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

  function renderaveis() {
    if (!v.lista) {
      v.lista = [];
      rendering.prepare(cena);
      rendering.invalidate();
      cena.traverse((o) => (o.isMesh || o.isSprite || o.isLine) && v.lista.push(o));
    }
    return v.lista;
  }

  /** Junta recortes próximos. Trocar a tesoura e submeter as malhas de
   * novo custa mais que preencher um pequeno intervalo entre duas mãos.
   * Reservar até 50 × 50 pixels físicos para esse intervalo, sem dobrar
   * a tolerância junto com a densidade do telefone. */
  function juntarRetangulos(lista) {
    const custoDaPassada = (50 / renderizador.getPixelRatio()) ** 2;
    const area = (x) => Math.max(0, x[2] - x[0]) * Math.max(0, x[3] - x[1]);
    const r = lista.filter(Boolean).map((x) => [...x]);
    for (let mudou = true; mudou; ) {
      mudou = false;
      for (let i = 0; i < r.length && !mudou; i++) {
        for (let j = i + 1; j < r.length; j++) {
          const a = r[i];
          const b = r[j];
          const u = unir(a, b);
          if (cruza(a, b) || area(u) <= (area(a) + area(b)) * 1.3 + custoDaPassada) {
            r[i] = u;
            r.splice(j, 1);
            mudou = true;
            break;
          }
        }
      }
    }
    return r;
  }

  function desenharInteiro() {
    orientarMalhas(renderaveis(), eixos);
    renderizador.setScissorTest(false);
    const frame = rendering.render(cam,{ now: v.agora, moving, light: v.leve, motion: v.modo,
      focus: v.alvo, radius: Math.max(cam.top * 1.65,cam.right * 1.16) });
    medidas.inteiros += 1;
    // A cena de placas soltas é só a referência da comparação: o peso que vale é o da cena juntada.
    if (!soltas || comecarSoltas) {
      medidas.maiorChamadas = Math.max(medidas.maiorChamadas, frame.totalCalls);
      medidas.maiorTriangulos = Math.max(medidas.maiorTriangulos, frame.totalTriangles);
    }
    v.ultimo = { chamadas: frame.totalCalls, triangulos: frame.totalTriangles };
  }

  function desenharRecortes(retangulos) {
    const l = canvas.clientWidth;
    const a = canvas.clientHeight;
    const lista = renderaveis();
    renderizador.setScissorTest(true);
    medidas.ultimosRecortes = retangulos.map((r) => r.map(Math.round));
    for (const bruto of retangulos) {
      const r = [Math.max(0, bruto[0]), Math.max(0, bruto[1]), Math.min(l, bruto[2]), Math.min(a, bruto[3])];
      if (r[2] <= r[0] || r[3] <= r[1]) continue;
      medidas.areaRecortada += (r[2] - r[0]) * (r[3] - r[1]);
      renderizador.setScissor(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      const escondidos = [];
      const acesos = [];
      for (const o of lista) {
        if (!o.visible) continue;
        if (o === steam.mesh ? !steam.intersects(r) : !cruza(caixaNaTelaDe(o), r)) {
          o.visible = false;
          escondidos.push(o);
        } else if (o.userData.recortavel) {
          // A malha grande dá lugar à cópia com só os triângulos que caem no recorte.
          o.visible = false;
          escondidos.push(o);
          const rc = o.userData.recortavel;
          if (rc.recortar((c) => cruza(telaDaCelula(c), r), eixos)) {
            rc.copia.visible = true;
            acesos.push(rc.copia);
          }
        }
      }
      const antes = renderizador.info.render.calls;
      rendering.patch(cena,cam,true);
      medidas.chamadasRecortadas += renderizador.info.render.calls - antes;
      for (const o of escondidos) o.visible = true;
      for (const l of acesos) l.visible = false;
      medidas.passadas += 1;
    }
    renderizador.setScissorTest(false);
    medidas.recortados += 1;
  }

  // --- O quadro ---------------------------------------------------------------------------------

  function desenhar(agora, scheduled = false) {
    v.pendente = 0;
    v.agora = agora;
    motionFrame(agora);
    const proporcao = ajustarTamanho();
    if (!v.dados && !v.campus.mostrado) return;
    if (v.dados && !v.enquadre) {
      v.enquadre = enquadrar(proporcao);
      // Quem já pediu uma sala (foco antes do primeiro quadro, ou sala de outro andar) fica nela; no nível
      // campus, o andar novo não mexe a câmera (a troca de âncora já a levou junto).
      if (!v.fixo && !v.campus.mostrado) {
        v.alvo.copy(v.enquadre.alvo);
        v.zoom = v.enquadre.zoom;
        v.inteiro = true;
      }
      v.fixo = false;
    }
    let continua = false;
    if (v.giro) {
      const t = THREE.MathUtils.clamp((agora - v.giro.inicio) / v.giro.duracao, 0, 1);
      const ease = v.giro.coast ? t*(2-t) : t*t*(3-2*t);
      aplicarAngulo(v.giro.de + (v.giro.para - v.giro.de)*ease);
      if (t >= 1) v.giro = null;
      else continua = true;
    }
    if (v.deslize) {
      // A busy first frame can arrive after the entire wheel animation,
      // or carry a timestamp from before the click. Always present a first
      // intermediate pose. Explicit sampling keeps its exact timeline.
      const slide = v.deslize;
      if (scheduled && slide.zoomInput && !slide.presented) {
        const elapsed = THREE.MathUtils.clamp(agora - slide.inicio, 6, slide.duracao * .42);
        slide.inicio = agora - elapsed;
      }
      slide.presented = true;
      const t = THREE.MathUtils.clamp((agora - slide.inicio) / slide.duracao,0,1);
      const { fracao, zoom } = interpolarCamera(slide.deZoom,slide.paraZoom,t,slide.zoomInput || slide.coast);
      v.alvo.lerpVectors(v.deslize.deAlvo, v.deslize.paraAlvo, fracao);
      v.zoom = zoom + (slide.arc ?? 0)*16*t*t*(1-t)*(1-t);
      if (t >= 1) pararDeslize();
      else continua = true;
    }
    if (v.trocas.size) {
      // Troca de modelo: a cada quadro só o letreiro gira. A sala é remontada duas vezes: na metade
      // da volta, quando ela passa a vestir o modelo novo, e no fim.
      const terminadas = [];
      for (const [id, troca] of v.trocas) {
        const r = v.salas.get(id);
        const fase = faseDa(troca, agora);
        if (fase >= 1) terminadas.push(id);
        else if (r && (fase < 0.5 ? 0 : 1) !== r.metade) montarSala(v.dados.salas.find((s) => s.id === id), agora);
        else if (r) girarLetreiro(r, fase);
      }
      if (terminadas.length) {
        for (const id of terminadas) v.trocas.delete(id);
        atualizar(agora);
      }
      v.redesenhar = true;
      continua = continua || v.trocas.size > 0;
    }
    apontarCamera(proporcao);
    // O campus: só ele na cena (o andar fora). O que mudou nele e o foco redesenham por recorte; o resto do
    // andar não anima (nada do andar está na cena) e a cena quieta não desenha.
    if (v.campus.mostrado) {
      continua = animarCenasDoCampus(agora) || continua;
      sinalizacao?.atualizar(v, cam, eixos, noMundo, linhasDaPlaca, cartazesNaTela(), mapUsage());
      const caixas = v.extras.map((c) => naTela(c));
      v.extras = [];
      renderizador.info.reset();
      if (v.redesenhar || recorte === false || soltas) {
        desenharInteiro();
        v.redesenhar = false;
        medidas.quadros += 1;
      } else if (caixas.length) {
        desenharRecortes(juntarRetangulos(caixas));
        rendering.flush();
        medidas.quadros += 1;
      }
      if (continua) armar();
      return;
    }
    // Nível de detalhe das placas: de longe, só o sinal e o nome curto, em letra grande.
    const nivel = canvas.clientHeight / (2 * v.zoom) >= PERTO_PX ? "perto" : "longe";
    if (nivel !== v.nivel) {
      v.nivel = nivel;
      for (const r of v.salas.values()) r.usar?.(nivel);
      v.andar?.traverse((o) => o.userData.placaParede?.usar(nivel));
      nivelDoSensor();
      v.redesenhar = true;
    }
    // Nível de detalhe da gente: trocar refaz a malha da gente de cada sala, e o quadro sai inteiro.
    acertarFiguras();
    acertarBaias(agora);
    v.sujas = [];
    continua = acertarObras(agora) || continua;
    // O sensor: o que se move anda até agora, e o que mudou nos distritos entra no recorte.
    continua = atualizarMoveis(agora) || continua;
    for (const c of v.sensor.sujas) v.sujas.push(naTela(c));
    v.sensor.sujas = [];
    continua = animarVoos(agora) || continua;
    for (const c of v.extras) v.sujas.push(naTela(c));
    v.extras = [];
    const { mudaram, continua: gente, transicao, intervalo } = animarGente(agora / 1000);
    sinalizacao?.atualizar(v, cam, eixos, noMundo, linhasDaPlaca, cartazesNaTela());
    // O pulso dos cabos: a cor da malha já fica certa para o quadro inteiro; no recortado, só o que mudou.
    const hadSteam = steam.mesh.visible;
    // In a software overview a puff is just a few pixels. Updating those
    // tiny cutouts at 4 Hz leaves navigation and nearby animation untouched.
    const sparse = perfil.software && eixos.px < 28;
    const steaming = steam.frame({ enabled: contaSozinha(), sparse, now: agora, camera: cam,
      version: v.versaoDaCamera, width: canvas.clientWidth, height: canvas.clientHeight,
      px: eixos.px, dirty: v.sujas });
    if (hadSteam !== steam.mesh.visible && v.cabos) v.cabos.listaVista = null;
    const pulso = passoDoPulso(agora / 1000);
    continua = continua || pulsoLigado();
    renderizador.info.reset();
    if (v.redesenhar || recorte === false || soltas) {
      desenharInteiro();
      v.redesenhar = false;
      for (const r of v.salas.values()) for (const st of r.atores.values()) st.caixa = caixaDaPessoa(st);
      medidas.quadros += 1;
    } else if (mudaram.length || v.sujas.length) {
      const retangulos = [...v.sujas];
      for (const { st, caixa, sai, geoAntes, poseAntes } of mudaram) {
        const nova = sai ? null : caixaDaPessoa(st);
        // Quem só troca de quadro no mesmo lugar (digitando) redesenha só o que mexeu na pose.
        const parada = !sai && !st.selo && geoAntes && st.geo && geoAntes !== st.geo && poseAntes && poseAntes.x === st.pose.x && poseAntes.z === st.pose.z;
        const parte = parada ? diferencaDasPoses(geoAntes, st.geo) : undefined;
        if (parte === null) {
          // Pose diferente, desenho igual: nada a refazer.
        } else if (parte) {
          caixa3.copy(parte);
          caixa3.min.x += st.pose.x;
          caixa3.max.x += st.pose.x;
          caixa3.min.z += st.pose.z;
          caixa3.max.z += st.pose.z;
          retangulos.push(naTela(caixa3));
        } else {
          // A prova estragada esquece onde a pessoa estava: o rastro fica na tela.
          retangulos.push(recorte === "estragado" ? nova : unir(caixa, nova));
        }
        if (!sai) st.caixa = nova;
      }
      desenharRecortes(juntarRetangulos(retangulos));
      if (pulso.length) desenharPulso(pulso);
      rendering.flush();
      medidas.quadros += 1;
    } else if (pulso.length) {
      desenharPulso(pulso);
      rendering.flush();
      medidas.quadros += 1;
    }
    prepareMap();
    if (continua || gente || steaming) {
      const distante = v.inteiro && eixos.px < 28 && !transicao && !v.trocas.size && !v.obras.size
        && !v.voos.length && !v.sensor.saidas.size && !(v.sensor.visitante?.fim > agora);
      armar(distante, continua || (steaming && !sparse) ? 0 : intervalo);
    }
  }

  /**
   * Para o deslize da câmera. `cancelar = true` (arrastar ou dar zoom no meio do deslize) avisa quem esperava o
   * fim: entrar num prédio cancela e fica no campus; a tela do computador ignora o sinal e continua abrindo.
   */
  function pararDeslize(cancelar = false) {
    v.deslize = null;
    const depois = v.aoFimDoDeslize;
    v.aoFimDoDeslize = null;
    depois?.(cancelar);
  }

  /**
   * Vista de perto (distritos, praça, servidores): o zoom não passa do que mantém as placas no nível de perto
   * (na janela baixa, 4,2 caía no nível de longe e as placas das bancadas sumiam). Pedida antes do primeiro
   * quadro de um andar novo, a câmera já nasce nela, como em `focar`.
   */
  function irDePerto(alvo, zoom) {
    const z = Math.min(zoom, Math.max(1, canvas.clientHeight) / (2 * PERTO_PX * 1.01));
    if (!v.enquadre) v.fixo = true;
    irPara(alvo, z);
  }

  /** `inteiro` diz se o destino é o andar todo: enquanto for, a vista acompanha o tamanho da janela. */
  function irPara(alvo, zoom, inteiro = false, duracao = 280, zoomInput = false) {
    v.giro = null;
    v.inteiro = inteiro;
    // Outro destino: quem esperava o fim do deslize anterior (outra tela) não abre mais.
    v.aoFimDoDeslize = null;
    if (soEstados() || !v.enquadre || duracao <= 1 || (zoomInput && relogioManual)) {
      v.alvo.copy(alvo);
      v.zoom = zoom;
      v.deslize = null;
    } else {
      const now = relogioManual ? v.agora : performance.now();
      // Events can outnumber frames. Retarget from the last displayed pose
      // and let the next frame advance even when a fresh input just arrived.
      const previous = v.deslize?.zoomInput ? v.agora : now;
      const inicio = zoomInput ? THREE.MathUtils.clamp(previous, now - 30, now - 6) : now;
      // Pan across a long floor in a shallow arc. Keep nearby moves,
      // cursor-anchored zoom and manual recordings exactly on their axis.
      const travel = v.alvo.distanceTo(alvo), far = Math.max(v.zoom,zoom);
      const arc = zoomInput || relogioManual || travel<far*1.6 ? 0 : Math.min(far*.82,travel*.136);
      if (arc) duracao=Math.max(duracao,Math.min(650,300+travel*7));
      v.deslize = { inicio, duracao, zoomInput, arc, deAlvo: v.alvo.clone(), paraAlvo: alvo.clone(), deZoom: v.zoom, paraZoom: zoom };
    }
    pedirQuadro();
  }

  /**
   * O destaque da sala em foco (estilo.destaqueDaSala): contorno no topo das paredes e faixa no carpete,
   * claro com filete escuro, numa malha própria fora da malha da sala (trocar de sala não remonta sala),
   * com teste de profundidade: gente e móveis na frente ficam na frente.
   */
  function marcarDestaque() {
    for (const f of [...destaque.children]) soltar(f);
    v.redesenhar = true;
    v.lista = null;
    if (!v.planta?.SALAS[v.atual]) return;
    const feito = estilo.destaqueDaSala?.(kit, v.planta, v.atual);
    if (!feito) return;
    destaque.add(feito.malha);
  }

  /** O ponto do chão sob um ponto da tela. */
  function noChao(clienteX, clienteY, altura = 0) {
    const caixa = canvas.getBoundingClientRect();
    const nx = ((clienteX - caixa.left) / caixa.width) * 2 - 1;
    const ny = -(((clienteY - caixa.top) / caixa.height) * 2 - 1);
    const origem = new THREE.Vector3(nx, ny, -1).unproject(cam);
    const t = (origem.y - altura) / OLHAR.y;
    return origem.addScaledVector(OLHAR, -t);
  }

  /** Um único raio por toque, em ordem de profundidade. A placa de pé pode estar bem
   * acima do piso de outro provedor na projeção. Arrastar ou fazer pinça nunca abre o painel. */
  function provedorSob(x, y) {
    const raio = new THREE.Ray(noChao(x, y, cam.position.y), cam.getWorldDirection(new THREE.Vector3()));
    const ponto = new THREE.Vector3();
    let acerto = null, maisPerto = Infinity;
    for (const alvo of v.alvosDosProvedores ?? []) {
      if (alvo.tipo === "placa" && !eixos.placas) continue;
      if (!raio.intersectBox(alvo.caixa, ponto)) continue;
      const distancia = raio.origin.distanceToSquared(ponto);
      if (distancia < maisPerto) {
        acerto = alvo;
        maisPerto = distancia;
      }
    }
    return acerto;
  }

  /** O monitor sob um ponto da tela, se houver: o id da sala. */
  function monitorSob(clienteX, clienteY) {
    const caixa = canvas.getBoundingClientRect();
    const porModulo = caixa.height / (2 * v.zoom);
    let melhor = null;
    for (const r of v.salas.values()) {
      if (!r.monitor) continue;
      ponto.set(...r.monitor.centro).project(cam);
      const px = caixa.left + ((ponto.x + 1) / 2) * caixa.width;
      const py = caixa.top + ((1 - ponto.y) / 2) * caixa.height;
      const d = Math.hypot(px - clienteX, py - clienteY);
      if (d <= r.monitor.raio * porModulo && (!melhor || d < melhor.d)) melhor = { id: r.id, d };
    }
    return melhor?.id ?? null;
  }

  // A seleção é a mesma pelo monitor, lista e teclado. Só o destino da câmera muda.
  function marcarSala(id) {
    if (!v.mundo) return;
    const sala = v.mundo.salas.find((s) => s.id === id);
    if (!sala) return;
    if (sala.projeto !== v.projeto) api.mostrar(v.mundoInteiro, [], sala.projeto, { agora: relogioManual ? v.agora : performance.now() });
    v.atual = id;
    v.vista = "sala";
    v.predioEmFoco = null;
    if (v.campus.mostrado) mostrarCampus(false);
    if (v.foco?.nivel === "predio") v.foco = { nivel: "predio", id };
    if (v.rack?.marcar || (sala.provedor && sala.modelo && !v.dados.salas.find((s) => s.id === id)?.cabo)) {
      v.rack = { provedor: sala.provedor, modelo: sala.modelo };
      api.mostrar(v.mundoInteiro, [], v.projeto, { agora: relogioManual ? v.agora : performance.now() });
    }
    marcarDestaque();
    return true;
  }

  /** Leva a câmera até a mesa principal da sala, bem perto, e abre a tela do computador. */
  function abrirTela(id) {
    if (!v.salas.get(id)?.monitor || !marcarSala(id)) return false;
    // A página marca a sala no topo e na lista já, sem esperar o deslize.
    aoMarcar(id);
    const m = new THREE.Vector3(...v.salas.get(id).monitor.centro);
    // O ponto do chão cuja linha de visão passa pelo monitor: ele cai no meio do quadro.
    const alvo = m.clone().addScaledVector(OLHAR, -m.y / OLHAR.y);
    irPara(alvo, ZOOM_DA_TELA, false, 450);
    // A tela abre quando a câmera chega (na hora, sem movimento): o painel cobre a cena e ela para.
    if (v.deslize) v.aoFimDoDeslize = (cancelado) => { if (!cancelado) aoAbrirTela(id); };
    else aoAbrirTela(id);
    return true;
  }

  const limites = () => ({ perto: 1.8, longe: (v.enquadre?.zoom ?? 20) * 1.4 });
  const zoomLimits = () => v.campus.mostrado ? { perto: 4, longe: (v.campus.enquadre?.zoom ?? 80) * 1.3 } : limites();

  // On the orthographic ground plane the pointer's world offset is linear
  // in zoom. Compose input in world units without touching WebGL or rebuilding
  // the projection matrix between two paints.
  function offsetAt(target, box, x, y, zoomDelta, elevation = 0) {
    if (!box.width || !box.height) return;
    const horizontal = (2 * (x - box.left) / box.width - 1) * (canvas.clientWidth / Math.max(1, canvas.clientHeight));
    const vertical = 1 - 2 * (y - box.top) / box.height;
    target.addScaledVector(DIREITA, horizontal * zoomDelta);
    target.addScaledVector(PARA_CIMA_NO_CHAO, (vertical * zoomDelta + elevation * ACIMA.y) / SUBIDA);
  }

  function aproximar(fator, clienteX, clienteY) {
    if (fator === 1) return;
    const pending = v.deslize?.zoomInput ? v.deslize : null;
    const from = pending?.paraZoom ?? v.zoom;
    const { perto, longe } = zoomLimits();
    const zoom = THREE.MathUtils.clamp(from * fator, perto, longe);
    if (!v.campus.mostrado && fator > 1 && v.vista !== "sala" && from * fator > longe && v.campus.dados?.predios.length > 1) return irAoCampus();
    if (zoom === from) return;
    const target = (pending?.paraAlvo ?? v.alvo).clone();
    if (clienteX !== undefined) offsetAt(target, canvas.getBoundingClientRect(), clienteX, clienteY, from - zoom);
    input = true;
    v.noCampusInteiro = false;
    if (!pending) pararDeslize(true);
    irPara(target, zoom, false, clienteX === undefined ? 172 : 138, true);
    if (!v.campus.mostrado && fator > 1 && v.vista === "sala" && v.enquadre && zoom >= v.enquadre.zoom * 0.85) {
      v.vista = "predio";
      anunciar();
    }
  }
  function arrastar(dxPixels, dyPixels) {
    input = true;
    v.giro = null;
    v.noCampusInteiro = false;
    const porPixel = (2 * v.zoom) / Math.max(1, canvas.clientHeight);
    v.alvo.addScaledVector(DIREITA, -dxPixels * porPixel).addScaledVector(PARA_CIMA_NO_CHAO, (dyPixels * porPixel) / SUBIDA);
    pararDeslize(true);
    v.inteiro = false;
    pedirQuadro();
  }

  function aplicarAngulo(angulo) {
    eixos.orientar(angulo);
    const proporcao = Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight);
    if (v.planta && v.dados) v.enquadre = enquadrar(proporcao);
    const c = v.campus;
    if (c.mostrado) c.enquadre = enquadrarCampus(proporcao, true);
    // Um plano aberto permanece enquadrado. Em uma vista de detalhe, o
    // alvo e a distância ficam fixos e a câmera orbita em torno do alvo.
    const q = c.mostrado ? c.focoDeFachada ? enquadrarPredio(c.focoDeFachada, proporcao) : v.noCampusInteiro && c.enquadre
      : v.inteiro && v.enquadre;
    if (q) {
      v.alvo.copy(q.alvo);
      v.zoom = q.zoom;
    }
    if (controles) controles.style.setProperty("--rumo", eixos.angulo + "rad");
    v.redesenhar = true;
  }
  function girar(delta, animar = false) {
    input = true;
    pararDeslize(true);
    const de = eixos.angulo;
    const destino = delta == null ? 0 : (animar ? v.giro?.para ?? de : de) + delta;
    const para = de + voltaCurta(destino - de);
    if (animar && !soEstados() && Math.abs(para - de) > 0.001) {
      v.giro = { de, para, inicio: relogioManual ? v.agora : performance.now(), duracao: 330 };
    } else {
      v.giro = null;
      aplicarAngulo(para);
    }
    pedirQuadro();
  }
  function pincar(antes, depois, delta) {
    input = pinch = true;
    const box = canvas.getBoundingClientRect();
    offsetAt(v.alvo, box, antes.x, antes.y, v.zoom, v.alvo.y);
    v.giro = null;
    v.inteiro = v.noCampusInteiro = false;
    if (delta) aplicarAngulo(eixos.angulo + delta);
    const fator = antes.distancia / depois.distancia;
    const { perto, longe } = zoomLimits();
    v.zoom = THREE.MathUtils.clamp(v.zoom * fator, perto, longe);
    if (!v.campus.mostrado && v.vista === "sala" && v.enquadre && v.zoom >= v.enquadre.zoom * 0.85) {
      v.vista = "predio";
      anunciar();
    }
    offsetAt(v.alvo, box, depois.x, depois.y, -v.zoom, -v.alvo.y);
    pedirQuadro();
  }
  function selecionar(e) {
    apontarCamera(ajustarTamanho());
    const sinal = sinalizacao?.alvo(e.clientX, e.clientY, e.pointerType === "touch");
    if (sinal?.tipo === "ponte" && v.campus.mostrado) {
      const destination = v.campus.pontes.get(sinal.id)?.ponte.para;
      if (destination) return entrarNoPredio(destination);
      return;
    }
    if (sinal?.tipo === "predio" && v.campus.mostrado) return entrarNoPredio(sinal.id);
    if (sinal?.tipo === "centros" && !v.campus.mostrado) return aoVerUso(null, null, { ambiente: sinal.id });
    if (sinal?.tipo === "rack" && !v.campus.mostrado) return aoVerUso(sinal.id, sinal.modelo);
    if (sinal?.tipo === "archive" && !v.campus.mostrado) return openArchive(v.projeto);
    if (!v.campus.mostrado && (sinal?.tipo === "pedido" || sinal?.estado === "precisa-de-voce")) return openRequest(sinal.id);
    if (sinal && v.salas.has(sinal.id) && !v.campus.mostrado) return aoEscolher(sinal.id);
    if (v.campus.mostrado) {
      // No campus, o toque num prédio (telhado ou lote) entra nele.
      for (const altura of [null, 0]) {
        for (const p of v.campus.dados?.predios ?? []) {
          const corpo = Campus.corpoDoPredio(p);
          const q = noChao(e.clientX, e.clientY, altura ?? corpo.altura);
          const [ax, az] = noMundo(p.ancora);
          const [x0, x1, z0, z1] = altura === null ? [corpo.x0, corpo.x1, corpo.z0, corpo.z1] : [p.pegada.x0, p.pegada.x1, p.pegada.z0, p.pegada.z1];
          if (q.x >= ax + x0 && q.x <= ax + x1 && q.z >= az + z0 && q.z <= az + z1) return entrarNoPredio(p.id);
        }
      }
      return;
    }
    if (!v.planta) return;
    const monitor = monitorSob(e.clientX, e.clientY);
    if (monitor) return abrirTela(monitor);
    const alvo = provedorSob(e.clientX, e.clientY);
    if (alvo) return aoVerUso(alvo.provedor, alvo.modelo);
    const p = noChao(e.clientX, e.clientY, 0.25);
    for (const [i, provedor] of (v.dados?.provedores ?? []).entries()) {
      const vaga = v.planta.VAGAS?.[i];
      if (vaga && Math.abs(p.x - vaga.centro[0]) <= vaga.tamanho[0] / 2
        && Math.abs(p.z - vaga.centro[1]) <= vaga.tamanho[1] / 2) return aoVerUso(provedor.id);
    }
    for (const [id, { centro: [x, z], tamanho: [l, prof] }] of Object.entries(v.planta.SALAS)) {
      if (Math.abs(p.x - x) <= l / 2 && Math.abs(p.z - z) <= prof / 2) return aoEscolher(id);
    }
  }
  canvas.addEventListener("pointerdown", () => {
    if (v.deslize?.zoomInput || v.deslize?.coast) pararDeslize(true);
    if (v.giro?.coast) v.giro = null;
  });
  ligarGestos(canvas, {
    solto({dx,dy,duration}, rotation) {
      if (soEstados() || relogioManual || !v.enquadre || v.coberta || v.suspensa) return;
      if (rotation) {
        const de=eixos.angulo;
        const delta=THREE.MathUtils.clamp(-dx*Math.PI / Math.max(260,canvas.clientWidth*.48),-.54,.54);
        v.giro={de,para:de+delta,coast:true,duracao:duration,inicio:performance.now()};
        pedirQuadro();
      } else {
        const k=2*v.zoom/Math.max(1,canvas.clientHeight);
        const goal=v.alvo.clone().addScaledVector(DIREITA,-dx*k).addScaledVector(PARA_CIMA_NO_CHAO,dy*k/SUBIDA);
        irPara(goal,v.zoom,false,duration);
        if(v.deslize)v.deslize.coast=true;
      }
    },
    mover: arrastar, orbitar: girar, pincar, selecionar, aproximar, cancelar: () => pararDeslize(true),
  });
  const verTudoDoNivel = () => v.campus.mostrado ? irAoCampus() : v.enquadre && irPara(v.enquadre.alvo, v.enquadre.zoom, true);
  const acoesDaCamera = {
    esquerda: () => girar(-Math.PI / 2, true), direita: () => girar(Math.PI / 2, true),
    orientar: () => girar(null, true), enquadrar: verTudoDoNivel,
    mais: () => aproximar(0.8), menos: () => aproximar(1.25),
  };
  if (controles) {
    controles.hidden = false;
    controles.addEventListener("click", (e) => {
      const acao = e.target.closest("button")?.dataset.acao;
      if (acao) acoesDaCamera[acao]?.();
    });
  }
  canvas.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    // Setas andam entre prédios, andares e salas; com Shift, arrastam a câmera (como antes do marco 4).
    // Enter entra, Esc sai um nível. Sem para onde ir, a tecla segue adiante (a página ou o navegador a usam).
    if (!e.shiftKey && tecla(e)) return e.preventDefault();
    const passo = 60;
    const acoes = e.shiftKey ? { ArrowLeft: () => arrastar(passo, 0), ArrowRight: () => arrastar(-passo, 0), ArrowUp: () => arrastar(0, passo), ArrowDown: () => arrastar(0, -passo) } : { "+": () => aproximar(0.8), "=": () => aproximar(0.8), "-": () => aproximar(1.25), 0: verTudoDoNivel, q: acoesDaCamera.esquerda, e: acoesDaCamera.direita, r: acoesDaCamera.orientar };
    if (!acoes[e.key]) return;
    e.preventDefault();
    acoes[e.key]();
  });
  // O foco do teclado só aparece com o canvas em foco pelo teclado; o clique escolhe direto.
  // Voltar o foco ao canvas (depois de a lista ter escrito em #anuncio) sempre reanuncia o nível atual.
  canvas.addEventListener("focus", () => {
    if (!v.foco) {
      if (v.vista === "campus") v.foco = { nivel: "campus", id: ambienteDoAndar() ?? v.campus.dados?.predios[0]?.id ?? null };
      else if (v.vista === "predio" && !v.campus.mostrado) v.foco = v.atual ? { nivel: "predio", id: v.atual } : null;
      if (v.foco && !v.foco.id) v.foco = null;
      acertarFoco();
    }
    anunciar({ forcar: true });
  });
  const observador = new ResizeObserver(() => {
    if (v.campus.dados) {
      // O campus e a vista de fachada acompanham a janela, mantendo as placas legíveis e no tamanho certo.
      if (v.campus.mostrado && v.vista === "predio" && v.campus.focoDeFachada) {
        const q = reenquadrarFachada(v.campus.focoDeFachada, Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight));
        if (q) {
          v.alvo.copy(q.alvo);
          v.zoom = q.zoom;
          pararDeslize();
        }
      } else {
        reenquadrarCampus();
        if (v.campus.mostrado && v.noCampusInteiro) {
          v.alvo.copy(v.campus.enquadre.alvo);
          v.zoom = v.campus.enquadre.zoom;
          pararDeslize();
        }
      }
    }
    if (v.dados && v.enquadre) {
      // O enquadre de referência acompanha o tamanho da janela. Quem está vendo o andar inteiro continua
      // vendo o andar inteiro; quem foi até uma sala fica onde está.
      v.enquadre = enquadrar(Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight));
      if (v.inteiro) {
        v.alvo.copy(v.enquadre.alvo);
        v.zoom = v.enquadre.zoom;
        pararDeslize();
      }
    }
    v.redesenhar = true;
    pedirQuadro();
  });
  observador.observe(canvas);

  const lerPixels = () => {
    const gl = renderizador.getContext();
    const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  };

  const api = {
    /**
     * Recebe um mundo novo e a lista do que mudou. Sem mudança neste andar, não desenha.
     * `eventos`: quem entrou e quem saiu desde o mundo anterior ({ tipo: "entrou" | "saiu", sala, id }),
     * para andar pela porta; no primeiro mundo, ao trocar de andar e no modo parado, ninguém anda.
     * `agora`: o relógio do evento (ms, o mesmo de performance.now()); a prova e o filme passam o deles.
     */
    mostrar(mundoInteiro, mudancas = [{ tipo: "tudo" }], idDoAndar = null, { eventos = [], agora = performance.now() } = {}) {
      const previousUsage = mapUsage();
      const previousOutput = v.dados?.provedores.map((p) => p.output);
      // O andar desenha só as salas fora do arquivo; o campus e o porão leem o mundo inteiro.
      v.mundoInteiro = mundoInteiro;
      const mundo = mundoInteiro.salas.some((s) => s.arquivada) ? { ...mundoInteiro, salas: salasNoAndar(mundoInteiro) } : mundoInteiro;
      const primeiro = !v.mundo;
      const anterior = v.mundo;
      // Quanto de cada baia existia até aqui: a obra que este mundo marcar parte disto.
      const presencaAntes = new Map();
      for (const id of v.salas.keys()) for (let b = 0; b < estilo.BAIAS; b++) presencaAntes.set(`${id}:${b}`, presencaDaBaia(id, b, agora));
      v.mundo = mundo;
      v.baias = baiasDesenhadas(mundo);
      // A entrada marcada de quem já não está desenhado naquela baia (saiu dos dados, ou a conta de baias o
      // tirou dela) não deixa mais a baia apagada.
      for (const [chave, p] of v.passagens) if (p.tipo === "entra" && v.baias.get(p.sala)?.get(chave.slice(p.sala.length + 1)) !== p.baia) v.passagens.delete(chave);
      if (v.atual && !mundo.salas.some((s) => s.id === v.atual)) v.atual = null;
      // Quem escolhe o andar é a página; sem escolha, vale a regra do andar em foco.
      const projeto = (mundo.projetos.some((p) => p.id === idDoAndar) ? idDoAndar : andarEmFoco(mundo, v.atual)) ?? null;
      if (v.atual && mundo.salas.find((s) => s.id === v.atual)?.projeto !== projeto) v.atual = null;
      const mudouDeAndar = projeto !== v.projeto;
      v.projeto = projeto;
      if (mudouDeAndar) v.rack = null;
      const animar = !primeiro && !mudouDeAndar && v.modo !== "parado";
      if (mudouDeAndar) {
        tirarSensor();
        v.trocas.clear();
        v.desdes.clear();
        v.estados.clear();
        v.passagens.clear();
        for (const id of [...v.salas.keys()]) tirarSala(id);
      }
      // Sem animar (primeiro mundo, outro andar, modo parado) não há obra: a baia existe ou não existe.
      if (!animar) v.obras.clear();
      const daqui = new Set(mundo.salas.filter((s) => s.projeto === projeto).map((s) => s.id));
      if (animar) for (const m of mudancas) if (m.troca && m.troca.de && daqui.has(m.id)) v.trocas.set(m.id, { de: m.troca.de, inicio: agora });
      // Quem sai: guarda como estava, para andar até a porta depois que a sala for remontada sem ele.
      // Quem entra: quem a página diz que entrou e quem herda uma baia que vagou (estava no "+N" e
      // passou a ter baia: não entrou agora, mas não estava desenhado). Os dois andam pela porta, um de
      // cada vez (estilo.planejarLeitura, contra as caminhadas já marcadas): primeiro saem os que saem, depois entram os que entram.
      const saindo = [];
      const entrando = new Map();
      // Quem volta aos dados antes de o fantasma dele levantar fica nele (estilo.planejarLeitura): nem sai nem entra de novo.
      const ficam = [];
      const porSala = new Map();
      const daSala = (id) => {
        if (!porSala.has(id)) porSala.set(id, { saem: [], voltam: [], entram: [] });
        return porSala.get(id);
      };
      if (animar) {
        for (const e of eventos) {
          if (e.tipo !== "saiu" || !daqui.has(e.sala)) continue;
          const chave = `${e.sala}:${e.id}`;
          const st = v.salas.get(e.sala)?.atores.get(chave);
          if (!st || st.fantasma || !st.ator.caminho) continue;
          // Quem ainda entrava: na fila, desiste (estilo.planejarLeitura); andando, termina de entrar e sai na vez dele.
          const entrada = st.caminhada ? { caminho: st.caminhada.caminho, inicio: st.caminhada.inicio / 1000 } : null;
          if (entrada) v.passagens.delete(chave);
          const modelo = v.dados?.salas.find((s) => s.id === e.sala)?.baias?.find((b) => b.id === e.id)?.modelo ?? st.ator.modelo ?? null;
          const item = { sala: e.sala, chave, st, corpo: st.corpo, baia: st.ator.baia, modelo, caminho: [...st.ator.caminho].reverse(), entrada };
          daSala(e.sala).saem.push(item);
        }
        for (const id of daqui) {
          const r = v.salas.get(id);
          const desenhadas = v.baias.get(id);
          if (!r || !desenhadas) continue;
          const eram = new Set((anterior?.salas.find((s) => s.id === id)?.estagiarios ?? []).map((e) => e.id));
          const entrouAgora = new Set(eventos.filter((e) => e.tipo === "entrou" && e.sala === id).map((e) => e.id));
          for (const [sub, baia] of desenhadas) {
            const chave = `${id}:${sub}`;
            if (baia >= estilo.BAIAS || r.atores.has(chave) || !(entrouAgora.has(sub) || eram.has(sub))) continue;
            entrando.set(chave, { sala: id, chave, baia });
          }
        }
        // Quem volta aos dados com um fantasma dele ainda na sala (saiu e voltou antes de passar pela porta).
        for (const p of entrando.values()) {
          const fantasmas = [...(v.salas.get(p.sala)?.atores ?? [])].filter(([, st]) => st.fantasma && st.de === p.chave && st.caminhada).map(([chave, st]) => ({ chave, corpo: st.corpo, baia: st.ator.baia, saida: st.caminhada.inicio / 1000 }));
          if (fantasmas.length) daSala(p.sala).voltam.push({ chave: p.chave, baia: p.baia, fantasmas });
        }
        // Quem sai primeiro, contra as caminhadas já marcadas na sala: a baia fica acesa até a vez de cada um.
        // Quem voltou com o fantasma ainda sem levantar fica nele: a saída sai do plano e ele não entra de novo.
        for (const [sala, { saem, voltam }] of porSala) {
          if (!saem.length && !voltam.length) continue;
          const plano = planejarLeitura({ marcadas: caminhadasDa(sala), somem: saem.map(({ chave, corpo, baia, caminho, entrada }) => ({ chave, corpo, baia, caminho, entrada })), voltam: voltam.map(({ chave, baia, fantasmas }) => ({ chave, baia, fantasmas })), agora: agora / 1000 });
          for (const q of voltam) {
            const corpo = plano.ficam?.get(q.chave);
            if (corpo === undefined) continue;
            const deQuem = q.fantasmas.find((f) => f.corpo === corpo).chave;
            entrando.delete(q.chave);
            v.passagens.delete(deQuem);
            ficam.push({ sala, chave: q.chave, deQuem });
          }
          for (const item of saem) {
            if (plano.desistem.has(item.chave)) continue;
            const { inicio, fim, senta } = plano.horas.get(item.chave);
            item.inicio = inicio * 1000;
            // Cada fantasma tem a própria chave (e o próprio selo): quem sai, volta e sai de novo deixa dois.
            item.fantasma = chaveDoFantasma(sala, item.chave);
            saindo.push(item);
            v.passagens.set(item.fantasma, { sala, tipo: "sai", baia: item.baia, modelo: item.modelo, inicio: inicio * 1000, fim: fim * 1000, senta: senta === undefined ? -Infinity : senta * 1000 });
          }
        }
        // As baias de quem vai entrar ficam apagadas desde já; o horário de cada um sai depois de montar.
        for (const p of entrando.values()) v.passagens.set(p.chave, { sala: p.sala, tipo: "entra", baia: p.baia, inicio: Infinity, fim: Infinity });
        // Quem ficou no fantasma que ainda chegava termina de chegar: a baia fica apagada até ele sentar.
        for (const f of ficam) {
          const g = v.salas.get(f.sala).atores.get(f.deQuem);
          const chega = fimDaEntrada(g);
          if (agora < chega) v.passagens.set(f.chave, { sala: f.sala, tipo: "entra", baia: g.ator.baia, inicio: g.entrada.inicio, fim: chega });
          else v.passagens.delete(f.chave);
        }
        // A obra das baias: a que ganhou dono e não existia (ou estava sendo desmontada) sobe a partir do que
        // havia; a que ficou sem dono é desmontada depois de quem sai levantar e deixar a baia (sem ninguém
        // para sair, já). Baia que vaga e é tomada no mesmo mundo, ou antes de o desmonte começar, fica como está.
        // Pacote sem o grupo `obra`: nada é marcado, e a baia existe enquanto tem dono (aparece e some na hora).
        for (const id of estilo.montarObra ? daqui : []) {
          if (!v.salas.has(id)) continue;
          const comGente = new Set(v.baias.get(id)?.values() ?? []);
          for (let b = 0; b < estilo.BAIAS; b++) {
            const chave = `${id}:${b}`;
            const antes = presencaAntes.get(chave) ?? 0;
            const o = v.obras.get(chave) ?? { sobe: null, desce: null };
            if (comGente.has(b)) {
              o.desce = null;
              if (antes < 1 && !o.sobe) o.sobe = { inicio: agora, fim: agora + estilo.OBRA.sobe * 1000 * (1 - antes), de: antes };
            } else if (!o.desce) {
              const sai = [...v.passagens.values()].filter((p) => p.tipo === "sai" && p.sala === id && p.baia === b).sort((p, q) => q.inicio - p.inicio)[0];
              if (sai) o.desce = { inicio: sai.inicio + estilo.OBRA.espera * 1000, fim: sai.inicio + (estilo.OBRA.espera + estilo.OBRA.desce) * 1000, de: 1 };
              else {
                // Ninguém sai andando: o que já subiu é desmontado dali; se nada subiu (entrou e sumiu no
                // mesmo instante), a obra marcada sai da conta e a baia nem começa.
                o.sobe = null;
                if (antes > 0) o.desce = { inicio: agora, fim: agora + estilo.OBRA.desce * 1000 * antes, de: antes };
              }
            }
            if (o.sobe || o.desce) v.obras.set(chave, o);
            else v.obras.delete(chave);
          }
        }
      }
      // O que o "ver tudo" enquadra: as colunas de salas e a largura da sala dos servidores (um provedor a
      // mais pode abrir uma coluna de vãos).
      const largura = (p) => (p ? `${p.colunas}|${p.DATA_CENTER.tamanho[0]}` : null);
      const larguraAntes = largura(v.planta);
      // Andar novo não é o mesmo andar mais largo: nada da câmera do andar anterior passa para ele (nem o
      // deslize em curso, nem o "acompanhar a sala dos servidores").
      if (mudouDeAndar) {
        v.planta = null;
        v.deslize = null;
        v.aoFimDoDeslize = null;
      }
      const montagensAntes = medidas.montagens;
      let andou = false;
      atualizar(agora);
      const extrasAntes = v.extras.length;
      atualizarArquivo(agora, { animar, mudouDeAndar });
      // O relógio do mundo antes do campus (a contagem da placa lê dele).
      v.cenas.lidoEm = agora;
      v.cenas.mundoAgora = mundoInteiro.agora ?? 0;
      atualizarCampus();
      if (previousUsage !== mapUsage()) pedirQuadro();
      if (!v.campus.mostrado && JSON.stringify(previousOutput) !== JSON.stringify(v.dados?.provedores.map((p) => p.output))) pedirQuadro();
      if (!v.dados && !v.campus.mostrado && Campus.montarPredio) irAoCampus();
      atualizarCenasDoCampus(agora);
      if (v.foco?.nivel === "predio" && !mundo.salas.some((s) => s.id === v.foco.id && s.projeto === projeto)) v.foco = null;
      acertarFoco();
      if (medidas.montagens !== montagensAntes || mudouDeAndar) marcarDestaque();
      if (animar) {
        // Quem ficou no fantasma: o corpo que já está ali volta a ser ele, sentado ou terminando de chegar,
        // com o "+1" se ainda chega; o fantasma sai do mapa (e o selo dele, se não passou adiante).
        for (const { sala, chave, deQuem } of ficam) {
          const r = v.salas.get(sala);
          const g = r?.atores.get(deQuem);
          if (!g) continue;
          r.atores.delete(deQuem);
          const st = r.atores.get(chave);
          if (st) {
            st.corpo = g.corpo;
            // A caixa do fantasma na tela: o quadro seguinte redesenha onde ele estava.
            st.caixa = g.caixa;
            if (agora < fimDaEntrada(g)) {
              st.caminhada = { caminho: g.entrada.caminho, inicio: g.entrada.inicio, selo: "entrou" };
              st.selo = g.selo;
              g.selo = null;
            }
          }
          tirarSelo(g);
          andou = true;
        }
        for (const { sala, chave, st, inicio, entrada, fantasma: chaveDele } of saindo) {
          const r = v.salas.get(sala);
          if (!r) continue;
          // Quem ainda entrava leva a entrada (e o "+1" sobre a cabeça) até sentar; a saída vem depois.
          const fantasma = { ator: st.ator, fantasma: true, de: chave, corpo: st.corpo, entrada: entrada && { caminho: entrada.caminho, inicio: entrada.inicio * 1000 }, caminhada: { caminho: [...st.ator.caminho].reverse(), inicio, selo: "saiu" }, selo: entrada ? st.selo : null, caixa: st.caixa, assinatura: null, pose: null };
          if (entrada) st.selo = null;
          else tirarSelo(st);
          // Nunca por cima de outro (a chave é única), mas se houvesse, o selo dele não fica para trás.
          const antes = r.atores.get(chaveDele);
          if (antes) tirarSelo(antes);
          r.atores.set(chaveDele, fantasma);
          andou = true;
        }
        for (const p of entrando.values()) {
          const st = v.salas.get(p.sala)?.atores.get(p.chave);
          if (!st?.ator.caminho) {
            v.passagens.delete(p.chave);
            continue;
          }
          daSala(p.sala).entram.push({ ...p, st, caminho: st.ator.caminho });
        }
        for (const [sala, { entram }] of porSala) {
          if (!entram.length) continue;
          // Quem vai para uma baia que ainda sobe espera a obra andar: chega com ela pronta.
          const obra = Math.max(0, ...entram.map((p) => ((v.obras.get(`${sala}:${p.baia}`)?.sobe?.fim ?? agora) - agora) * 0.6));
          const { horas } = planejarLeitura({ marcadas: caminhadasDa(sala), entram: entram.map(({ chave, st, baia, caminho }) => ({ chave, corpo: st.corpo, baia, caminho })), agora: (agora + obra) / 1000 });
          for (const p of entram) {
            const { inicio, fim } = horas.get(p.chave);
            p.st.caminhada = { caminho: p.caminho, inicio: inicio * 1000, selo: "entrou" };
            tirarSelo(p.st);
            v.passagens.set(p.chave, { sala, tipo: "entra", baia: p.baia, inicio: inicio * 1000, fim: fim * 1000 });
            andou = true;
          }
        }
        if (andou) v.redesenhar = true;
      }
      if (mudouDeAndar) {
        // Andar novo: volta a ver tudo no próximo quadro.
        v.fixo = false;
        v.enquadre = null;
      } else if (v.enquadre && largura(v.planta) !== larguraAntes) {
        // Mesmo andar mais largo ou mais estreito: acompanharPlanta já levou a câmera; o "ver tudo" de
        // referência muda agora, no tamanho atual da janela, para a janela que mudar depois partir dele.
        v.enquadre = enquadrar(Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight));
      }
      // Só pede quadro se algo deste andar mudou agora.
      if (v.extras.length > extrasAntes || (v.campus.mostrado && v.redesenhar)) pedirQuadro();
      if (medidas.montagens !== montagensAntes || andou || v.trocas.size || v.obras.size || mudouDeAndar || v.sensor.sujas.length || v.sensor.saidas.size || (v.sensor.visitante && v.sensor.visitante.fim > agora) || engrenagensGirando().length) pedirQuadro();
    },
    /** Leva a câmera até uma sala e a marca. Sala de outro andar troca o andar mostrado. */
    focar(id) {
      if (!marcarSala(id)) return;
      const [x, z] = v.planta.SALAS[id].centro;
      // Sem enquadre ainda (primeiro quadro ou andar novo), a câmera já nasce na sala.
      if (!v.enquadre) v.fixo = true;
      // O pivô acompanha parte do caminho até a pessoa, à altura da mesa.
      // Mesmo em retrato, a cabeça e a fala ficam no quadro ao girar.
      // Escolher outra sala também desfaz o zoom extremo de um monitor.
      const alvo = new THREE.Vector3(x, 1.05, z);
      const pessoa = v.salas.get(id)?.atores.get(id)?.ator;
      if (pessoa) {
        const peso = canvas.clientWidth < canvas.clientHeight ? .57 : .34;
        alvo.x += (pessoa.x - x) * peso;
        alvo.z += (pessoa.z - z) * peso;
      }
      irPara(alvo, ZOOM_DE_SALA);
    },
    /** Como o clique no monitor da mesa principal: aproxima da mesa e chama `aoAbrirTela`. */
    abrirTela,
    /** Troca o modo do relógio da animação ("vivo", "eventos" ou "parado"). */
    definirMovimento(modo) {
      if (!MODOS.includes(modo) || modo === v.modo) return;
      v.modo = modo;
      if (modo === "parado") {
        // Nada anima: quem andava já chegou (ou já saiu), a troca acaba, a festa vira o descanso.
        for (const r of v.salas.values()) {
          let saiu = false;
          for (const [chave, st] of r.atores) {
            st.caminhada = null;
            tirarSelo(st);
            if (st.fantasma) saiu = r.atores.delete(chave);
          }
          // Quem saía some também do desenho: sem isto a malha só era refeita quando outro da sala mudasse
          // de pose, e numa sala sem mais ninguém o corpo ficava parado no corredor para sempre.
          if (saiu) refazerGente(r);
        }
        v.desdes.clear();
        if (v.trocas.size || v.passagens.size || v.obras.size) {
          // A obra também acaba na hora: a baia de quem está nos dados fica pronta, a de quem saiu some.
          v.trocas.clear();
          v.passagens.clear();
          v.obras.clear();
          if (v.mundo) atualizar(relogioManual ? v.agora : performance.now());
        }
        if (v.giro) {
          aplicarAngulo(v.giro.para);
          v.giro = null;
        }
        if (v.deslize) {
          v.alvo.copy(v.deslize.paraAlvo);
          v.zoom = v.deslize.paraZoom;
          pararDeslize();
        }
      }
      // A engrenagem gira só no vivo; no parado, o caminhão e o visitante chegam na hora.
      if (v.dados) atualizarSensor(relogioManual ? v.agora : performance.now());
      v.redesenhar = true;
      pedirQuadro();
    },
    movimento: () => v.modo,
    /**
     * O painel da tela do computador cobre a cena (true) ou saiu (false). Coberta, a cena para o laço;
     * descoberta, redesenha inteira e volta a animar.
     */
    cobrir(valor) {
      v.coberta = Boolean(valor);
      if (v.coberta) return desarmar();
      v.redesenhar = true;
      pedirQuadro();
    },
    /** Para a medição de custo: o teto de quadros por segundo do laço (4, 8 ou 12). */
    definirRitmo(quadrosPorSegundo) {
      passoMs = 1000 / Math.max(1, Math.min(RITMO_PADRAO, quadrosPorSegundo));
    },
    /** Para a medição de custo: true redesenha só o que muda; false, sempre o quadro inteiro. */
    definirRecorte(valor) {
      recorte = valor;
      v.redesenhar = true;
    },
    /**
     * Para a prova: desenha o mesmo quadro com as placas soltas e com elas juntadas e conta os pixels
     * que diferem, em blocos. `mudados` são os blocos cuja média muda mais de 16 em 255 em algum canal.
     */
    compararComSoltas({ troca = null, fase = null } = {}) {
      const gl = renderizador.getContext();
      const [l, a] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      // Com `troca` ({ sala, de }) e `fase`, a comparação é feita no meio de uma troca de modelo: de um
      // lado o letreiro dentro da malha da sala (o caminho da prova do estilo), do outro o letreiro avulso.
      const guardadas = new Map(v.trocas);
      const T0 = 1e9;
      if (troca) v.trocas = new Map([[troca.sala, { de: troca.de, inicio: T0 }]]);
      const agora = troca ? T0 + fase * modelos.DURACAO_DA_TROCA * 1000 : performance.now();
      const ler = (referencia) => {
        soltas = referencia ? true : comecarSoltas;
        inteirica = referencia;
        montarTudo(agora);
        apontarCamera(ajustarTamanho());
        animarGente(0);
        renderizador.info.reset();
        desenharInteiro();
        return lerPixels();
      };
      const umaAUma = ler(true);
      const juntas = ler(false);
      const letreirosAvulsos = [...v.salas.values()].filter((r) => r.soltos).length;
      v.trocas = guardadas;
      montarTudo();
      v.redesenhar = true;
      // Compara a média de blocos de 4 por 4 pixels: a borda do texto, reamostrada de outra textura, muda
      // pixel a pixel sem mudar o desenho; uma placa fora do lugar, faltando ou trocada muda o bloco.
      const LADO = 4;
      let [blocos, mudados, maior] = [0, 0, 0];
      let onde = null;
      let pior = null;
      for (let y = 0; y + LADO <= a; y += LADO) {
        for (let x = 0; x + LADO <= l; x += LADO) {
          const soma = [0, 0, 0];
          for (let dy = 0; dy < LADO; dy++) {
            for (let dx = 0; dx < LADO; dx++) {
              const i = ((y + dy) * l + x + dx) * 4;
              for (let c = 0; c < 3; c++) soma[c] += umaAUma[i + c] - juntas[i + c];
            }
          }
          const d = Math.max(Math.abs(soma[0]), Math.abs(soma[1]), Math.abs(soma[2])) / (LADO * LADO);
          blocos += 1;
          if (d > maior) pior = [x, a - y - LADO];
          maior = Math.max(maior, d);
          if (d > 16) {
            mudados += 1;
            // Onde mudou (em pixels CSS, origem em cima), para quem precisa achar a placa que escorregou.
            const yc = a - y - LADO;
            onde = onde ? [Math.min(onde[0], x), Math.min(onde[1], yc), Math.max(onde[2], x + LADO), Math.max(onde[3], yc + LADO)] : [x, yc, x + LADO, yc + LADO];
          }
        }
      }
      return { blocos, mudados, maior: Math.round(maior), letreirosAvulsos, onde, pior };
    },
    /** Para a prova: quanto leva, em milissegundos, remontar o andar, remontar uma sala, girar um letreiro e desenhar. */
    cronometrar() {
      const t0 = performance.now();
      montarTudo();
      const t1 = performance.now();
      const sala = v.dados?.salas[0];
      let salaMs = null;
      if (sala) {
        const ta = performance.now();
        montarSala(sala, performance.now());
        salaMs = performance.now() - ta;
      }
      const outro = v.dados?.provedores.flatMap((p) => p.modelos).find((m) => m.id !== sala?.modelo);
      let girar = null;
      if (sala && outro) {
        v.trocas = new Map([[sala.id, { de: outro.id, inicio: 0 }]]);
        montarTudo(0.2 * modelos.DURACAO_DA_TROCA * 1000);
        const r = v.salas.get(sala.id);
        const t2 = performance.now();
        for (let i = 0; i < 20; i++) girarLetreiro(r, 0.2 + i * 0.01);
        girar = (performance.now() - t2) / 20;
        v.trocas = new Map();
        montarTudo();
      }
      const t3 = performance.now();
      apontarCamera(ajustarTamanho());
      animarGente(0);
      renderizador.info.reset();
      desenharInteiro();
      renderizador.getContext().finish();
      return { montar: t1 - t0, sala: salaMs, girar, desenhar: performance.now() - t3 };
    },
    /** Desenha o quadro pendente agora, sem esperar o navegador (sem janela, ele pode demorar). */
    desenharJa(agora = performance.now(), { inteiro = false } = {}) {
      desarmar();
      if (inteiro) v.redesenhar = true;
      desenhar(agora);
    },
    /** Volta a ver o andar inteiro. */
    verTudo() {
      if (!v.dados) return irAoCampus();
      if (v.campus.mostrado) mostrarCampus(false);
      v.vista = "predio";
      v.predioEmFoco = null;
      if (v.enquadre) irPara(v.enquadre.alvo, v.enquadre.zoom, true);
      anunciar();
    },
    /**
     * Os três níveis da câmera: `{ nivel: "campus" }`, `{ nivel: "predio", id: ambiente }` (o andar mostrado, se
     * é dele; outro prédio pede o andar à página) e `{ nivel: "sala", id }`. Dispara `campus:nivel` em `document`.
     */
    irPara({ nivel, id = null, fachada = false } = {}) {
      if (nivel === "campus") return irAoCampus();
      if (nivel === "predio") {
        const alvo = id ?? ambienteDoAndar();
        if (!v.campus.mostrado && alvo === ambienteDoAndar()) {
          api.verTudo();
          anunciar();
          return true;
        }
        return entrarNoPredio(alvo, { fachada });
      }
      if (nivel === "sala" && id) {
        api.focar(id);
        anunciar();
        return true;
      }
      return false;
    },
    /** O nível da câmera, o prédio em foco e o foco do teclado (para a página e as provas). */
    nivel: () => ({
      nivel: v.vista,
      mapUsage: mapUsage(),
      predio: v.predioEmFoco ?? ambienteDoAndar(),
      foco: v.foco,
      // O foco desenhado (cantoneiras) na tela e o centro do objeto em foco, para a prova ver que um cerca o outro.
      focoNaTela: retanguloNaTela(v.caixaDoFoco, { cortar: false }),
      alvoDoFoco: v.foco ? (candidatosNaTela().find((c) => c.id === v.foco.id)?.centro.map(Math.round) ?? null) : null,
      campus: v.campus.mostrado,
      anuncios: v.anuncios ?? 0,
    }),
    /** Para as provas: tecla do canvas como se viesse do teclado (o que a página faria com o evento). */
    tecla: (key, { shiftKey = false } = {}) => tecla({ key, shiftKey }),
    /** Para as provas: o campus e o que ele mostra (prédios, janelas, alarmes, pontes, placas e oclusão), no mundo de agora. */
    campus() {
      const c = v.campus;
      apontarCamera(ajustarTamanho());
      if (c.mostrado) campusGrupo.updateMatrixWorld(true);
      const [W, H] = [canvas.clientWidth, canvas.clientHeight];
      const caixaDaPlaca = (x) => x.placa?.visible ? placaNaTela(x.placa) :
        (x.predio ? sinalizacao?.caixa("predio", x.predio.id) : sinalizacao?.caixa("ponte", x.ponte.id)) ?? null;
      const placasVisiveis = [];
      for (const x of [...c.predios.values(), ...c.pontes.values()]) {
        const r = caixaDaPlaca(x);
        if (r) placasVisiveis.push(r);
      }
      const cobre2d = (a, b) => Boolean(a && b) && Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;
      const dentroPlaca = (px, py) => placasVisiveis.some((r) => px >= r[0] && px <= r[2] && py >= r[1] && py <= r[3]);
      const aparece = (o) => {
        for (let p = o; p; p = p.parent) if (!p.visible) return false;
        return true;
      };
      const raio = new THREE.Raycaster();
      const sondar = (pontos, aceita) => {
        if (!c.mostrado) return 0;
        let vistos = 0;
        for (const [x, y, z] of pontos) {
          ponto.set(x, y, z).project(cam);
          if (Math.abs(ponto.x) > 1 || Math.abs(ponto.y) > 1) continue;
          const [px, py] = [((ponto.x + 1) / 2) * W, ((1 - ponto.y) / 2) * H];
          if (dentroPlaca(px, py)) continue;
          raio.setFromCamera(new THREE.Vector2(ponto.x, ponto.y), cam);
          const acerto = raio.intersectObject(campusGrupo, true).find((h) => h.object.isMesh && aparece(h.object));
          if (acerto && aceita(acerto.object)) vistos += 1;
        }
        return vistos;
      };
      return {
        mostrado: c.mostrado,
        ancora: c.ancora,
        enquadre: c.enquadre && { alvo: [c.enquadre.alvo.x, c.enquadre.alvo.z], zoom: c.enquadre.zoom },
        predios: [...c.predios.values()].map(({ predio: p, corpo, janelas, placa }) => {
          const [ax, az] = noMundo(p.ancora);
          const pr = caixaDaPlaca({ placa, predio: p });
          const fachadaCobertaPorPlaca = c.mostrado && janelas.some((j) => {
            ponto.set(ax + j.x, j.y + 0.9, az + j.z).project(cam);
            const [px, py] = [((ponto.x + 1) / 2) * W, ((1 - ponto.y) / 2) * H];
            return dentroPlaca(px, py);
          });
          return {
            id: p.id,
            ancora: [ax, az],
            corpo,
            alarme: p.alarme,
            alcancavel: p.alcancavel,
            lidas: p.lidas,
            andares: p.andares.length,
            trabalhando: janelas.filter((j) => j.estado === "trabalhando").length,
            janelas: janelas.map((j) => ({ sala: j.sala, estado: j.estado })),
            placa: placa.userData.rotulo,
            placaNaTela: pr,
            placaLivre: c.arranjo?.get(p.id)?.livre ?? null,
            fachadaCobertaPorPlaca,
          };
        }),
        pontes: [...c.pontes.values()].map(({ ponte, placa, pontos }) => {
          let vao = null;
          if (ponte.quebrada) {
            const distancias = pontos.slice(1).map(([x, z], i) => Math.hypot(x - pontos[i][0], z - pontos[i][1]));
            const i = distancias.indexOf(Math.max(...distancias));
            if (i >= 0) {
              const [x, z] = noMundo(pontos[i].map((n, k) => (n + pontos[i + 1][k]) * .5));
              ponto.set(x, PONTE.altura + .24, z).project(cam);
              vao = [(1 + ponto.x) * W / 2, (1 - ponto.y) * H / 2];
            }
          }
          return { id: ponte.id, de: ponte.de, para: ponte.para, quebrada: ponte.quebrada, vao, placa: placa.userData.rotulo,
            placaNaTela: caixaDaPlaca({ placa, ponte }), placaLivre: c.arranjo?.get(ponte.id)?.livre ?? null, posicao: c.arranjo?.get(ponte.id)?.posicao ?? null };
        }),
        foco: v.foco,
        caixaDoFoco: v.caixaDoFoco,
        // As cenas: quem atravessa (com teste de oclusão por placa e raycast) e os andaimes (escala, caixa e raycast).
        arquivo: v.arquivo.placa ? { ids: v.arquivo.ids.length, rotulo: v.arquivo.placa.userData.rotulo, placaNaTela: !c.mostrado ? (sinalizacao ? sinalizacao.caixa("archive", v.projeto) ?? null : placaNaTela(v.arquivo.placa)) : null, voos: v.voos.length } : null,
        viajantes: [...v.cenas.viajantes].map(([sala, via]) => {
          const tela = via.caixa ? retanguloNaTela(caixaDoItem(via.caixa, [0, 0])) : null;
          const [vx, vz] = noMundo([via.malha.position.x, via.malha.position.z]);
          const vy = via.malha.position.y;
          const pts = via.malha.visible ? [[vx, vy + 0.8, vz], [vx, vy + 1.8, vz], [vx, vy + 2.8, vz], [vx, vy + 3.5, vz]] : [];
          return {
            sala,
            progresso: +via.s.toFixed(4),
            visivel: via.malha.visible && c.mostrado,
            tela,
            cobertoPorPlaca: Boolean(tela && placasVisiveis.some((r) => cobre2d(tela, r))),
            aVista: sondar(pts, (o) => Boolean(o.userData.viajante)),
          };
        }),
        andaimes: [...v.cenas.andaimes].map(([id, a]) => {
          const [ax, az] = noMundo(a.ancora);
          const sy = a.malha.scale.y;
          const x0 = ax + a.caixa[0] + 0.3;
          const x1 = ax + a.caixa[3] - 0.3;
          const z1 = az + a.caixa[5] - 0.8;
          const h = (a.caixa[4] - 0.2) * sy;
          // Sondas na tábua horizontal da frente (y = 1,67 * sy) e nos postes dos cantos da frente.
          const pts = sy > 0.15
            ? [
                ...[0.15, 0.35, 0.55, 0.75, 0.9].map((fx) => [x0 + (x1 - x0) * fx, 1.67 * sy, z1 + 0.15]),
                [x0, h * 0.5, z1],
                [x1, h * 0.5, z1],
              ]
            : [];
          return {
            predio: id,
            escala: +sy.toFixed(3),
            desce: Boolean(a.desce),
            tela: retanguloNaTela(caixaDoItem(a.caixa, a.ancora)),
            aVista: sondar(pts, (o) => o.userData.andaime === id),
          };
        }),
      };
    },
    /** Para a prova do teclado (estrago): o foco do teclado anda, mas não é desenhado. */
    definirFocoDesenhado(valor) {
      v.semFocoDesenhado = !valor;
      acertarFoco();
    },
    /** Para a prova do peso (estrago): desliga (false) o arranjo das placas do campus e remonta. */
    definirArranjo(valor) {
      v.semArranjo = !valor;
      if (v.mundo) atualizar(relogioManual ? v.agora : performance.now(), { tudo: true });
      v.redesenhar = true;
    },
    /** Liga ou desliga a poda dos triângulos de costas e remonta tudo (prova do peso: o desenho não muda). */
    definirPoda(valor) {
      podar = Boolean(valor);
      if (v.mundo) atualizar(relogioManual ? v.agora : performance.now(), { tudo: true });
      v.redesenhar = true;
    },
    /** Desenha os distritos do sensor em blocos simples (true) ou com as peças (false), e remonta (medida de peso). */
    /** Para as provas: força a figura da gente ("completa" ou "simples"); null volta ao nível de detalhe pelo zoom. */
    /** Para o filme: quantos segundos do mundo correm por segundo da página (a travessia e a contagem seguem). */
    definirAceleracao(f) {
      v.cenas.aceleracao = Math.max(0.1, Number(f) || 1);
    },
    /** O modo leve está ligado? */
    leve() {
      return v.leve;
    },
    /**
     * Liga ou desliga o modo leve: figuras simples no panorama, sem sombras falsas, sem o pulso dos cabos,
     * densidade de pixel 1 e no máximo QUADROS_DO_LEVE (4) quadros por segundo. Remonta o andar e as salas (sem as sombras).
     */
    definirLeve(valor) {
      const leve = Boolean(valor);
      if (leve === v.leve) return;
      v.leve = leve;
      ajustarTamanho();
      if (v.mundo) atualizar(relogioManual ? v.agora : performance.now(), { tudo: true });
      v.redesenhar = true;
      pedirQuadro();
    },
    definirFigura(valor) {
      v.figuraForcada = valor === "completa" || valor === "simples" ? valor : null;
      v.redesenhar = true;
      pedirQuadro();
    },
    definirSensorSimples(valor) {
      sensorSimples = Boolean(valor);
      if (v.mundo) atualizar(relogioManual ? v.agora : performance.now(), { tudo: true });
      v.redesenhar = true;
    },
    /** Leva a câmera até um distrito do sensor ("laboratorio", "doca", "maquinas") ou à faixa inteira, de perto (provas e fotos). */
    verDistritos(qual = null, zoom = 4.2) {
      if (!v.planta || !estilo.lugarDosDistritos) return;
      const L = estilo.lugarDosDistritos(v.planta);
      const a = qual ? L[qual] : null;
      const [x, z] = a ? [(a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2] : L.retangulo.centro;
      irDePerto(new THREE.Vector3(x, 0, z), zoom);
    },
    /** Leva a câmera até a praça (o visitante), de perto. */
    verPraca(zoom = 4.2) {
      if (!v.planta) return;
      const [x, z] = v.planta.MESA.centro;
      irDePerto(new THREE.Vector3(x - 1, 0, z + 0.5), zoom);
    },
    /** Traz o provedor e o modelo selecionados para os vãos visíveis do andar. */
    verProvedor(provedor, modelo = null) {
      if (!v.mundoInteiro?.provedores.some((p) => p.id === provedor && (!p.ambiente || p.ambiente === ambienteDoAndar()))) return false;
      v.rack = { provedor, modelo, marcar: true };
      v.atual = v.foco = v.predioEmFoco = null;
      v.vista = "predio";
      mostrarCampus(false);
      api.mostrar(v.mundoInteiro, [], v.projeto, { agora: relogioManual ? v.agora : performance.now() });
      const i = v.dados?.provedores.findIndex((p) => p.id === provedor);
      const vaga = v.planta?.VAGAS[i];
      if (!vaga) return false;
      marcarDestaque();
      const [x, z] = vaga.centro;
      // O eixo passa pelo corpo do rack em vez de orbitar a base.
      const aspecto = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      // No telefone deixe a fileira inteira em quadro, inclusive a reserva,
      // e uma margem sobre a calha para as medições de duas linhas.
      const altura = aspecto < .95 ? 1.56 : 1.28;
      // Num telefone curto com vários grupos, abrir espaço para a ficha
      // acima da fileira. Em paisagem ela fica ao lado do equipamento.
      const painel = v.dados.provedores[i].saldos?.length > 1 && aspecto <= 1.31;
      const margem = painel ? Math.max(0, Math.min(.78, (440 - canvas.clientHeight) / 110)) : 0;
      irDePerto(new THREE.Vector3(x, altura + margem, z), Math.min(4.86, Math.max(3.5, 3.03 / aspecto)));
      anunciar();
      return true;
    },
    /** Leva a câmera até a sala dos servidores, de perto (fotos de prova do marco 2). */
    verServidores(zoom = 4.2) {
      if (!v.planta) return;
      const [x, z] = v.planta.DATA_CENTER.centro;
      irDePerto(new THREE.Vector3(x, 0, z), zoom);
    },
    /** Gira ao redor do alvo em radianos. Sem argumento volta à direção inicial. */
    girar(delta = null) {
      if (delta == null || Number.isFinite(delta)) girar(delta);
    },
    /** Muda o zoom na hora, em volta do meio do quadro (prova do recorte e filme). */
    zoomJa(fator) {
      v.zoom = Math.max(limites().perto, v.zoom * fator);
      pararDeslize();
      v.inteiro = false;
    },
    /** Cada peça desenhada, com vértices e caixa na tela (medição de custo). */
    inventario() {
      apontarCamera(ajustarTamanho());
      return renderaveis().map((o) => {
        const r = caixaNaTelaDe(o);
        return { nome: o.name || o.parent?.name || o.type, tipo: o.type, vertices: o.geometry?.attributes.position?.count ?? 0, indices: o.geometry?.index?.count ?? 0, area: r ? Math.round((r[2] - r[0]) * (r[3] - r[1])) : 0, visivel: o.visible };
      });
    },
    /** O quadro desenhado, como RGBA (prova do recorte). */
    lerPixels,
    /** Onde as placas que precisam caber estão na tela (pixels CSS, origem em cima): o título e cada sala. */
    caixasNaTela() {
      apontarCamera(ajustarTamanho());
      const a = canvas.clientHeight;
      const saida = {};
      const paraCima = (r) => [r[0] + FOLGA_PX, a - r[3] + FOLGA_PX, r[2] - FOLGA_PX, a - r[1] - FOLGA_PX];
      v.andar?.traverse((o) => {
        if (o.userData.placas) saida.placasDoAndar = paraCima(naTela(caixaNoMundo(o)));
      });
      const titulo = v.planta && estilo.tituloDoAndar(v.planta);
      if (titulo) saida.titulo = paraCima(naTela(new THREE.Box3(new THREE.Vector3(titulo[0] - 1.6, 1.2, titulo[1] - 1.6), new THREE.Vector3(titulo[0] + 1.6, 2.5, titulo[1] + 1.6))));
      saida.salas = Object.fromEntries([...v.salas.values()].map((r) => [r.id, paraCima(naTela(caixaNoMundo(r.grupo.children.find((o) => o.userData.sala) ?? r.grupo.children[0])))]));
      saida.tela = [canvas.clientWidth, canvas.clientHeight];
      return saida;
    },
    /**
     * Quanto mede, no quadro desenhado, cada linha da placa de cada sala no nível de detalhe em uso:
     * `cap` é a altura da maiúscula (ou do sinal) projetada pela câmera, em pixels do quadro; `medido`
     * é a maior haste de tinta contínua achada nos pixels dentro da caixa da linha (a letra desenhada de
     * fato, sem nada na frente). `dentro`: a caixa inteira está no quadro. Lê o último quadro desenhado.
     */
    /**
     * As placas dos distritos do nível que está à vista, na tela (pixels CSS, origem em cima): a caixa, a
     * maiúscula em pixels e se a caixa cai no quadro. Para a prova da legibilidade e da sobreposição.
     */
    placasDosDistritos() {
      if (!v.dados || !v.sensor.grupo) return null;
      apontarCamera(ajustarTamanho());
      const porModulo = canvas.clientHeight / (2 * v.zoom);
      const [W, H] = [canvas.clientWidth, canvas.clientHeight];
      const nivel = v.nivel ?? "perto";
      return {
        nivel,
        placas: (v.sensor.placasDosDistritos ?? []).filter((p) => p.nivel === nivel).map((p) => {
          ponto.set(...p.centro).project(cam);
          const [cx, cy] = [((ponto.x + 1) / 2) * W, ((1 - ponto.y) / 2) * H];
          const [l, a] = [p.tamanho[0] * porModulo, p.tamanho[1] * porModulo];
          const caixa = [cx - l / 2, cy - a / 2, cx + l / 2, cy + a / 2];
          return { ...p, caixa, cap: p.maiuscula == null ? null : +(p.maiuscula * a).toFixed(1), noQuadro: caixa[0] >= 0 && caixa[1] >= 0 && caixa[2] <= W && caixa[3] <= H };
        }),
      };
    },
    legibilidade() {
      if (v.vista === "sala" && v.atual && !eixos.placas && sinalizacao) {
        return sinalizacao.leituraDaSala(v.atual);
      }
      const gl = renderizador.getContext();
      const [L, A] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      const pixels = lerPixels();
      const escala = L / canvas.clientWidth;
      const tela = ([x, y, z]) => {
        ponto.set(x, y, z).project(cam);
        return [((ponto.x + 1) / 2) * L, ((ponto.y + 1) / 2) * A];
      };
      const saida = [];
      // As placas das salas e as dos provedores (estas com `provedor` no lugar de `sala`).
      const placas = [...[...v.salas.values()].map((r) => ({ sala: r.id, linhas: r.placa?.linhas ?? [] })), ...(v.placasDoAndar ?? []).map((p) => ({ provedor: p.id, linhas: p.linhas }))];
      for (const r of placas) {
        for (const linha of r.linhas) {
          if (linha.nivel !== v.nivel) continue;
          const cantos = linha.cantos.map(tela);
          const cap = Math.hypot(cantos[3][0] - cantos[0][0], cantos[3][1] - cantos[0][1]) / escala;
          const xs = cantos.map((c) => c[0]);
          const ys = cantos.map((c) => c[1]);
          const [x0, x1] = [Math.max(0, Math.floor(Math.min(...xs)) - 1), Math.min(L - 1, Math.ceil(Math.max(...xs)) + 1)];
          const [y0, y1] = [Math.max(0, Math.floor(Math.min(...ys)) - 2), Math.min(A - 1, Math.ceil(Math.max(...ys)) + 2)];
          const dentro = Math.min(...xs) >= 0 && Math.max(...xs) <= L && Math.min(...ys) >= 0 && Math.max(...ys) <= A;
          // Tinta: o texto é escuro sobre o branco (a borda borrada da letra pequena também conta); o sinal
          // é a forma cheia, de qualquer cor longe do branco.
          const tinta = linha.linha === "sinal" ? (i) => 765 - pixels[i] - pixels[i + 1] - pixels[i + 2] > 120 : (i) => 0.3 * pixels[i] + 0.59 * pixels[i + 1] + 0.11 * pixels[i + 2] < 190;
          // Só dentro da caixa da linha: ela é um paralelogramo de lados verticais na tela (a placa fica
          // de pé), então cada coluna tem o seu trecho, entre a borda de baixo e a de cima. A medida é a
          // altura da tinta contada a partir da borda de baixo de cada coluna: da mais baixa à mais alta.
          const borda = (a, b, x) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
          let [baixo, alto] = [Infinity, -Infinity];
          for (let x = x0; x <= x1; x++) {
            const base = borda(cantos[0], cantos[1], x + 0.5);
            const yb = Math.max(y0, Math.floor(base) - 1);
            const yc = Math.min(y1, Math.ceil(borda(cantos[3], cantos[2], x + 0.5)) + 1);
            for (let y = yb; y <= yc; y++) {
              if (!tinta((y * L + x) * 4)) continue;
              baixo = Math.min(baixo, y - base);
              alto = Math.max(alto, y + 1 - base);
            }
          }
          const maior = alto > baixo ? alto - baixo : 0;
          saida.push({ tela: [canvas.clientWidth, canvas.clientHeight], ...(r.provedor ? { provedor: r.provedor } : { sala: r.sala }), nivel: linha.nivel, linha: linha.linha, texto: linha.texto ?? null, aperto: linha.aperto ?? null, cap: +cap.toFixed(1), medido: +(maior / escala).toFixed(1), dentro });
        }
      }
      return saida;
    },
    /**
     * A fila de pedidos da praça na tela (pixels CSS, origem em cima): a caixa de cada placa e a de cada
     * outra coisa que ela não pode cobrir (quem espera, o balão dele, você e a sua placa). O estilo dá as
     * caixas nos eixos da tela em unidades do mundo; aqui elas vão para pixels pela câmera.
     */
    filaNaTela() {
      apontarCamera(ajustarTamanho());
      const porModulo = canvas.clientHeight / ((cam.top - cam.bottom) / cam.zoom);
      ponto.set(0, 0, 0);
      v.andar?.localToWorld(ponto);
      ponto.project(cam);
      const [ox, oy] = [((ponto.x + 1) / 2) * canvas.clientWidth, ((1 - ponto.y) / 2) * canvas.clientHeight];
      const emPixels = (c) => [ox + c[0] * porModulo, oy - c[3] * porModulo, ox + c[2] * porModulo, oy - c[1] * porModulo].map((n) => +n.toFixed(1));
      const f = v.filaDoAndar ?? { placas: [], outras: [] };
      return {
        placas: sinalizacao?.requests() ?? f.placas.map((p) => ({ texto: p.texto, caixa: emPixels(p.caixa) })),
        outras: f.outras.map((o) => ({ nome: o.nome, caixa: emPixels(o.caixa) })),
      };
    },
    /** Onde fica o monitor clicável de uma sala na tela (pixels CSS, origem em cima), para o filme e a prova clicarem. */
    monitorNaTela(id) {
      const r = v.salas.get(id);
      if (!r?.monitor) return null;
      apontarCamera(ajustarTamanho());
      ponto.set(...r.monitor.centro).project(cam);
      return [((ponto.x + 1) / 2) * canvas.clientWidth, ((1 - ponto.y) / 2) * canvas.clientHeight];
    },
    /**
     * O que o desenho tem num ponto da tela (pixels CSS do canvas): a primeira peça visível que a linha de
     * visão acerta. `telas` é o id da sala quando ela cai nas telas da mesa principal (pelos vértices que a
     * sala marcou na malha, não pela caixa do clique), e `nome` diz o que é, para a prova contar.
     */
    oQueHaEm(x, y) {
      apontarCamera(ajustarTamanho());
      cena.updateMatrixWorld(true);
      const raio = new THREE.Raycaster();
      raio.setFromCamera(new THREE.Vector2((x / canvas.clientWidth) * 2 - 1, 1 - (y / canvas.clientHeight) * 2), cam);
      const aparece = (o) => {
        for (let p = o; p; p = p.parent) if (!p.visible) return false;
        return true;
      };
      const acerto = raio.intersectObject(cena, true).find((h) => (h.object.isMesh || h.object.isSprite) && aparece(h.object) && typeof h.object.userData.sombra !== "number");
      if (!acerto) return { telas: null, nome: "nada" };
      const t = acerto.object.userData.telas;
      const dentro = t && acerto.face && acerto.face.a >= t.vertices[0] && acerto.face.a < t.vertices[1];
      return { telas: dentro ? t.sala : null, nome: dentro ? "telas" : acerto.object.isSprite ? "placa" : t ? `sala ${t.sala}` : acerto.object.name || acerto.object.type };
    },
    /**
     * O cabo de uma sala como o desenho o tem agora: quantos pedaços do caminho, quantos caem no quadro,
     * quantos desses aparecem de fato (a linha de visão pelo meio do topo acerta os cabos, e não uma parede,
     * uma placa ou alguém na frente) e quantos dos que aparecem o pulso acendeu; `soDela` conta o mesmo só
     * nos pedaços que nenhuma outra sala usa. Para a prova do filme.
     */
    caboNaTela(id) {
      const c = v.cabos;
      const caminho = c?.caminhos?.[id];
      if (!caminho) return null;
      apontarCamera(ajustarTamanho());
      cena.updateMatrixWorld(true);
      const raio = new THREE.Raycaster();
      const aparece = (o) => {
        for (let p = o; p; p = p.parent) if (!p.visible) return false;
        return true;
      };
      const dosCabos = (o) => {
        for (let p = o; p; p = p.parent) if (p === c.grupo) return true;
        return false;
      };
      // Os pedaços só desta sala (o tronco é de todas): pulso neles é o pulso dela.
      const deOutras = new Set(Object.entries(c.caminhos).flatMap(([sala, outro]) => (sala === id ? [] : outro.pecas)));
      const soDela = { aVista: 0, acesos: 0 };
      let [noQuadro, aVista, acesos] = [0, 0, 0];
      for (const i of caminho.pecas) {
        ponto.set(...c.pecas[i].centro).project(cam);
        if (Math.abs(ponto.x) > 1 || Math.abs(ponto.y) > 1) continue;
        noQuadro += 1;
        raio.setFromCamera(new THREE.Vector2(ponto.x, ponto.y), cam);
        const acerto = raio.intersectObject(cena, true).find((h) => (h.object.isMesh || h.object.isSprite) && aparece(h.object) && typeof h.object.userData.sombra !== "number");
        if (!acerto || !dosCabos(acerto.object)) continue;
        aVista += 1;
        if (c.acesos.has(i)) acesos += 1;
        if (!deOutras.has(i)) {
          soDela.aVista += 1;
          if (c.acesos.has(i)) soDela.acesos += 1;
        }
      }
      return { pedacos: caminho.pecas.length, noQuadro, aVista, acesos, soDela };
    },
    /**
     * O vão de um provedor como está desenhado e como aparece no quadro: o piso, cada rack e a bateria.
     * As pegadas das peças saem de uma montagem do andar feita só para medir (fora da cena, com os dados
     * em uso); de cada peça, a linha de visão tem de acertar a cena em uso no lugar onde a peça fica (o
     * ponto dela virado para a câmera, a várias alturas, e o topo). Da bateria, quantos gomos aparecem e
     * quantos estão acesos, pela cor desenhada. Para as provas: null se o andar não tem esse provedor.
     */
    vaoNaTela(id) {
      if (!v.dados?.provedores.some((p) => p.id === id)) return null;
      const ctx = estilo.preparar({ THREE, dados: v.dados, planta: v.planta, kit, marcas, modelos, cores: cores(), vista: "geral", medir: true });
      const medido = new THREE.Group();
      estilo.montarAndar(ctx, medido);
      soltar(medido);
      apontarCamera(ajustarTamanho());
      cena.updateMatrixWorld(true);
      const raio = new THREE.Raycaster();
      const aparece = (o) => {
        for (let p = o; p; p = p.parent) if (!p.visible) return false;
        return true;
      };
      // A câmera nunca gira: no chão, ela fica sempre para o mesmo lado de qualquer peça.
      const paraACamera = cam.getWorldDirection(new THREE.Vector3()).negate();
      const [ux, uz] = [paraACamera.x, paraACamera.z].map((c) => c / Math.hypot(paraACamera.x, paraACamera.z));
      const alvo = new THREE.Vector3();
      const hex = (cor) => `#${new THREE.Color(cor).getHexString()}`;
      const sondar = ([x, y, z], folga) => {
        ponto.set(x, y, z).project(cam);
        if (Math.abs(ponto.x) > 1 || Math.abs(ponto.y) > 1) return { noQuadro: false, aVista: false, cor: null };
        raio.setFromCamera(new THREE.Vector2(ponto.x, ponto.y), cam);
        const acerto = raio.intersectObject(cena, true).find((h) => (h.object.isMesh || h.object.isSprite) && aparece(h.object) && typeof h.object.userData.sombra !== "number");
        const aVista = Boolean(acerto) && acerto.point.distanceTo(alvo.set(x, y, z)) <= folga;
        const tinta = aVista && acerto.face ? acerto.object.geometry?.getAttribute?.("color") : null;
        return { noQuadro: true, aVista, cor: tinta ? `#${new THREE.Color(tinta.getX(acerto.face.a), tinta.getY(acerto.face.a), tinta.getZ(acerto.face.a)).getHexString()}` : null };
      };
      /** O ponto da borda de uma parte (pegada convexa) virado para a câmera, à fração `altura` dela. */
      const deFrente = (parte, altura) => {
        const cx = parte.poli.reduce((t, q) => t + q[0], 0) / parte.poli.length;
        const cz = parte.poli.reduce((t, q) => t + q[1], 0) / parte.poli.length;
        let s = Infinity;
        for (let i = 0; i < parte.poli.length; i++) {
          const [[ax, az], [bx, bz]] = [parte.poli[i], parte.poli[(i + 1) % parte.poli.length]];
          const d = ux * (bz - az) - uz * (bx - ax);
          if (Math.abs(d) < 1e-9) continue;
          const t = ((ax - cx) * (bz - az) - (az - cz) * (bx - ax)) / d;
          const u = ((ax - cx) * uz - (az - cz) * ux) / d;
          if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) s = Math.min(s, t);
        }
        return Number.isFinite(s) ? [cx + ux * s, parte.y0 + (parte.y1 - parte.y0) * altura, cz + uz * s] : null;
      };
      const meio = (parte) => [parte.poli.reduce((t, q) => t + q[0], 0) / parte.poli.length, parte.y1, parte.poli.reduce((t, q) => t + q[1], 0) / parte.poli.length];
      /** As sondas de uma forma: de cada parte, a frente a três alturas e o topo. */
      const daForma = (f) => (f.partes ?? [f]).flatMap((parte) => [...[0.25, 0.5, 0.75].map((h) => deFrente(parte, h)), meio(parte)].filter(Boolean).map((q) => sondar(q, 0.08)));
      const contar = (sondas) => ({ sondas: sondas.length, noQuadro: sondas.filter((q) => q.noQuadro).length, aVista: sondas.filter((q) => q.aVista).length });
      const formas = (ctx.formasDoAndar ?? []).filter((f) => f.provedor === id);
      // A vaga do provedor na planta (o retângulo do vão), e a caixa no chão de uma forma: [x0, z0, x1, z1].
      const vaga = v.planta.VAGAS?.[v.dados.provedores.findIndex((p) => p.id === id)] ?? null;
      const caixa = (f) => {
        const pontos = (f.partes ?? [f]).flatMap((parte) => parte.poli);
        return [Math.min(...pontos.map((q) => q[0])), Math.min(...pontos.map((q) => q[1])), Math.max(...pontos.map((q) => q[0])), Math.max(...pontos.map((q) => q[1]))];
      };
      const naVaga = (c) => Boolean(vaga) && c[0] >= vaga.centro[0] - vaga.tamanho[0] / 2 - 0.01 && c[2] <= vaga.centro[0] + vaga.tamanho[0] / 2 + 0.01 && c[1] >= vaga.centro[1] - vaga.tamanho[1] / 2 - 0.01 && c[3] <= vaga.centro[1] + vaga.tamanho[1] / 2 + 0.01;
      // O piso: uma grade de pontos na face de cima (rack, bateria e cabo cobrem alguns; o resto tem de ser o piso).
      // Se o pacote mínimo não declara `vaosDoAndar`, usa a própria vaga da planta para medir o enquadre.
      const vao = (ctx.vaosDoAndar ?? []).find((x) => x.provedor === id) ?? (vaga ? {
        piso: {
          poli: [
            [vaga.centro[0] - vaga.tamanho[0] / 2, vaga.centro[1] - vaga.tamanho[1] / 2],
            [vaga.centro[0] + vaga.tamanho[0] / 2, vaga.centro[1] - vaga.tamanho[1] / 2],
            [vaga.centro[0] + vaga.tamanho[0] / 2, vaga.centro[1] + vaga.tamanho[1] / 2],
            [vaga.centro[0] - vaga.tamanho[0] / 2, vaga.centro[1] + vaga.tamanho[1] / 2],
          ],
          y1: 0.2,
        },
        ligado: true,
      } : null);
      let piso = null;
      if (vao?.piso) {
        const xs = vao.piso.poli.map((q) => q[0]);
        const zs = vao.piso.poli.map((q) => q[1]);
        const [x0, x1, z0, z1] = [Math.min(...xs) + 0.15, Math.max(...xs) - 0.15, Math.min(...zs) + 0.15, Math.max(...zs) - 0.15];
        const sondas = [];
        // Grade fina: num vão cheio do fundo, a placa de pé e os racks deixam à vista só uma faixa do piso.
        for (let i = 0; i < 13; i++) for (let k = 0; k < 9; k++) sondas.push(sondar([x0 + ((x1 - x0) * i) / 12, vao.piso.y1, z0 + ((z1 - z0) * k) / 8], 0.035));
        const vezes = new Map();
        for (const q of sondas) if (q.cor) vezes.set(q.cor, (vezes.get(q.cor) ?? 0) + 1);
        piso = { ...contar(sondas), cor: [...vezes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, ligado: vao.ligado, naVaga: naVaga(caixa(vao.piso)) };
      }
      // O rack também é conferido contra o que não vem do desenho dele: a vaga da planta e o plugue do cabo
      // que está na cena (a ponta do cabo de cada sala do modelo tem de encostar na frente do rack).
      const racks = formas
        .filter((f) => f.rack)
        .map((f) => {
          const c = caixa(f);
          const plugues = (v.cabos?.ligacoes ?? []).filter((l) => l.provedor === id && l.modelo === f.modelo).map((l) => ({ sala: l.sala, encosta: l.plugue[0] >= c[0] && l.plugue[0] <= c[2] && Math.abs(l.plugue[1] - c[3]) <= 0.15 }));
          return { modelo: f.modelo, ...contar(daForma(f)), naVaga: naVaga(c), plugues };
        });
      const daBateria = formas.find((f) => f.tipo === "bateria" && f.gomos);
      let bateria = null;
      if (daBateria) {
        const { quantos, primeiro, aceso } = daBateria.gomos;
        const gomos = Array.from({ length: quantos }, (_, i) => {
          const parte = daBateria.partes?.[primeiro + i];
          const sondas = parte ? [0.5, 0.3, 0.7].map((h) => deFrente(parte, h)).filter(Boolean).map((q) => sondar(q, 0.08)) : [];
          const vista = sondas.find((q) => q.aVista && q.cor) ?? null;
          return { noQuadro: sondas.some((q) => q.noQuadro), aVista: Boolean(vista), aceso: vista ? vista.cor === hex(aceso) : null };
        });
        bateria = { gomos: quantos, noQuadro: gomos.filter((g) => g.noQuadro).length, aVista: gomos.filter((g) => g.aVista).length, acesos: gomos.filter((g) => g.aceso).length };
      }
      return { piso, racks, bateria };
    },
    /**
     * As telas da mesa principal como o desenho as tem (os vértices que a sala marcou na malha que está na
     * cena, não a caixa do clique): a caixa delas na tela e um ponto em que elas aparecem de fato (a linha
     * de visão acerta as telas ali), em pixels CSS com origem em cima. Para a prova do clique.
     */
    telasNaTela(id) {
      let malha = null;
      cena.traverse((o) => o.isMesh && o.userData.telas?.sala === id && !o.userData.copiaDeRecorte && (malha = o));
      if (!malha) return null;
      apontarCamera(ajustarTamanho());
      malha.updateMatrixWorld(true);
      const pos = malha.geometry.getAttribute("position");
      const [inicio, fim] = malha.userData.telas.vertices;
      const q = new THREE.Vector3();
      const projetar = (i) => {
        q.fromBufferAttribute(pos, i).applyMatrix4(malha.matrixWorld).project(cam);
        return [((q.x + 1) / 2) * canvas.clientWidth, ((1 - q.y) / 2) * canvas.clientHeight];
      };
      const caixa = [Infinity, Infinity, -Infinity, -Infinity];
      const tris = [];
      for (let i = inicio; i + 2 < fim; i += 3) {
        const [a, b, c] = [projetar(i), projetar(i + 1), projetar(i + 2)];
        for (const [x, y] of [a, b, c]) [caixa[0], caixa[1], caixa[2], caixa[3]] = [Math.min(caixa[0], x), Math.min(caixa[1], y), Math.max(caixa[2], x), Math.max(caixa[3], y)];
        const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
        tris.push({ area, meio: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3] });
      }
      tris.sort((x, y) => y.area - x.area);
      const visivel = tris.slice(0, 60).find((t) => this.oQueHaEm(...t.meio).telas === id)?.meio ?? null;
      return { caixa, visivel };
    },
    /** Centros das peças desenhadas para a prova enviar toques reais em coordenadas CSS. */
    alvosDoProvedorNaTela(id) {
      apontarCamera(ajustarTamanho());
      return (v.alvosDosProvedores ?? []).filter((a) => a.provedor === id).map(({ tipo, modelo, caixa }) => {
        if (tipo === "placa" && !eixos.placas) {
          const projetada = sinalizacao?.placa(id);
          return projetada && { tipo, modelo, ...projetada };
        }
        caixa.getCenter(ponto).project(cam);
        return { tipo, modelo, x: ((ponto.x + 1) / 2) * canvas.clientWidth, y: ((1 - ponto.y) / 2) * canvas.clientHeight };
      }).filter(Boolean);
    },
    /** O meio do piso de uma sala na tela (pixels CSS, origem em cima), para a prova clicar fora do monitor. */
    meioDaSalaNaTela(id) {
      const s = v.planta?.SALAS[id];
      if (!s) return null;
      apontarCamera(ajustarTamanho());
      ponto.set(s.centro[0], 0.25, s.centro[1]).project(cam);
      return [((ponto.x + 1) / 2) * canvas.clientWidth, ((1 - ponto.y) / 2) * canvas.clientHeight];
    },
    /**
     * Para a prova do destaque: desenha o quadro de agora inteiro com e sem o destaque da sala em foco e
     * compara os pixels. `mudados`: pixels em que algum canal muda mais de 4 em 255; `luminancia`: a
     * diferença média de luminância (|ΔL|, em 255) nesses pixels; e as chamadas e triângulos de cada lado.
     */
    compararDestaque() {
      apontarCamera(ajustarTamanho());
      const ler = (visivel) => {
        destaque.visible = visivel;
        renderizador.info.reset();
        desenharInteiro();
        return { pixels: lerPixels(), chamadas: renderizador.info.render.calls, triangulos: renderizador.info.render.triangles };
      };
      const sem = ler(false);
      const com = ler(true);
      let mudados = 0;
      let soma = 0;
      const L = (p, i) => 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2];
      const muda = (i) => Math.max(Math.abs(com.pixels[i] - sem.pixels[i]), Math.abs(com.pixels[i + 1] - sem.pixels[i + 1]), Math.abs(com.pixels[i + 2] - sem.pixels[i + 2])) > 4;
      for (let i = 0; i < com.pixels.length; i += 4) {
        if (!muda(i)) continue;
        mudados += 1;
        soma += Math.abs(L(com.pixels, i) - L(sem.pixels, i));
      }
      // O destaque não cobre texto nenhum: nem as linhas das placas das salas (inclusive as do fundo, atrás
      // da parede) e dos provedores no nível em uso, nem o título do andar. Conta os pixels que ele muda
      // dentro de cada linha (o paralelogramo da linha na tela, como em legibilidade()) e do título.
      const gl = renderizador.getContext();
      const [LB, AB] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      const tela = ([x, y, z]) => {
        ponto.set(x, y, z).project(cam);
        return [((ponto.x + 1) / 2) * LB, ((ponto.y + 1) / 2) * AB];
      };
      const borda = (a, b, x) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
      const cobertos = [];
      // O HTML está acima do canvas. Nesse nível, os pixels da antiga
      // placa pertencem ao piso. Validamos a caixa real da placa frontal.
      const semEtiqueta = !eixos.placas && v.vista === "sala" && v.atual && sinalizacao &&
        !sinalizacao.leituraDaSala(v.atual).some((l) => l.linha === "nome" && l.dentro);
      const placas = !eixos.placas ? [] : [...[...v.salas.values()].map((r) => ({ nome: `placa da sala ${r.id}`, linhas: r.placa?.linhas ?? [] })), ...(v.placasDoAndar ?? []).map((p) => ({ nome: `placa do provedor ${p.id}`, linhas: p.linhas }))];
      for (const pl of placas) {
        for (const linha of pl.linhas) {
          if (linha.nivel !== v.nivel) continue;
          const c = linha.cantos.map(tela);
          const xs = c.map((q) => q[0]);
          let n = 0;
          for (let x = Math.max(0, Math.floor(Math.min(...xs))); x <= Math.min(LB - 1, Math.ceil(Math.max(...xs))); x++) {
            const [ya, yb] = [borda(c[0], c[1], x + 0.5), borda(c[3], c[2], x + 0.5)];
            for (let y = Math.max(0, Math.floor(Math.min(ya, yb))); y <= Math.min(AB - 1, Math.ceil(Math.max(ya, yb))); y++) if (muda((y * LB + x) * 4)) n++;
          }
          if (n) cobertos.push({ nome: `${pl.nome}, linha ${linha.linha}`, pixels: n });
        }
      }
      const titulo = v.planta && estilo.tituloDoAndar(v.planta);
      if (titulo) {
        const r = naTela(new THREE.Box3(new THREE.Vector3(titulo[0] - 1.6, 1.2, titulo[1] - 1.6), new THREE.Vector3(titulo[0] + 1.6, 2.5, titulo[1] + 1.6))).map((q) => q * (LB / canvas.clientWidth));
        let n = 0;
        for (let y = Math.max(0, Math.floor(r[1])); y <= Math.min(AB - 1, Math.ceil(r[3])); y++) for (let x = Math.max(0, Math.floor(r[0])); x <= Math.min(LB - 1, Math.ceil(r[2])); x++) if (muda((y * LB + x) * 4)) n++;
        if (n) cobertos.push({ nome: "título do andar", pixels: n });
      }
      v.redesenhar = true;
      return { sala: v.atual, semEtiqueta, mudados, luminancia: mudados ? +(soma / mudados).toFixed(1) : 0, chamadas: com.chamadas - sem.chamadas, triangulos: com.triangulos - sem.triangulos, quadro: { chamadas: com.chamadas, triangulos: com.triangulos }, cobertos };
    },
    /**
     * Para a prova das leituras no meio: quem está desenhado numa sala depois do último quadro, com a
     * posição no chão, se anda (pose de caminhada) e a baia dele. As chaves são as da cena (`sala:id`, e
     * `sala:id~saindo` ou `~saindo~2`… para quem já saiu dos dados e ainda está na sala).
     */
    genteDaSala(id) {
      const r = v.salas.get(id);
      return [...(r?.atores ?? [])].filter(([, st]) => st.pose).map(([chave, st]) => ({ chave, x: st.pose.x, z: st.pose.z, anda: st.pose.chave.startsWith("and"), baia: st.ator.baia ?? null }));
    },
    /**
     * Para as provas: as salas em que a malha da gente desenhada não é a das poses de quem está na sala
     * agora, vértice a vértice (lista vazia: tudo confere). Vale logo depois de um quadro desenhado.
     */
    malhaFora() {
      const fora = [];
      for (const r of v.salas.values()) {
        const naMalha = r.gente?.geometry.getAttribute("position").array ?? [];
        let n = 0;
        let igual = true;
        for (const st of r.atores.values()) {
          if (!st.pose) continue;
          // Sem passar pelo guardado de poses (a conferência não muda a ordem de quem sai dele).
          const simples = r.figura === "simples";
          const chave = `${simples ? "s" : "c"}|${st.ator.aparencia}|${st.ator.s}|${st.pose.chave}|${st.pose.rotY.toFixed(3)}`;
          let p = poses.get(chave)?.posicoes;
          if (!p) {
            const malha = estilo.malhaDoAtor(kit, st.ator, simples ? { ...st.pose.opcoes, simples: true } : st.pose.opcoes, { x: 0, z: 0, rotY: st.pose.rotY });
            const geo = malha.geometry.index ? malha.geometry.toNonIndexed() : malha.geometry;
            p = geo.getAttribute("position").array.slice();
            if (geo !== malha.geometry) geo.dispose();
            malha.geometry.dispose();
            malha.material.dispose();
          }
          for (let i = 0; i < p.length && igual; i += 3) {
            igual = naMalha[n + i] === Math.fround(p[i] + st.pose.x) && naMalha[n + i + 1] === p[i + 1] && naMalha[n + i + 2] === Math.fround(p[i + 2] + st.pose.z);
          }
          n += p.length;
        }
        if (!igual || n !== naMalha.length) fora.push({ sala: r.id, naMalha: naMalha.length / 3, dosAtores: n / 3 });
      }
      return fora;
    },
    /**
     * Para a prova das leituras no meio: se a baia aparece ocupada (monitor aceso, cadeira puxada) no
     * instante `agora` (ms), pela mesma vista com que a sala é montada (quem ainda entra deixa a baia
     * apagada; quem já sumiu e ainda não levantou a deixa acesa).
     */
    /**
     * Para a prova da obra: as obras marcadas agora ("sala:baia" → { sobe, desce }, em ms), as salas com
     * baia em obra desenhada (sala → triângulos da malha da obra) e as passagens em curso.
     */
    obras() {
      const desenhadas = {};
      for (const r of v.salas.values()) if (r.obra) r.obra.traverse((o) => o.isMesh && (desenhadas[r.id] = (desenhadas[r.id] ?? 0) + (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute("position").count) / 3));
      // A forma da malha da obra de cada sala: a soma das alturas dos vértices (as partes descem, ela muda).
      const formas = {};
      for (const r of v.salas.values()) {
        if (!r.obra) continue;
        let soma = 0;
        r.obra.traverse((o) => {
          const pos = o.isMesh && o.geometry.getAttribute("position");
          for (let i = 0; pos && i < pos.count; i++) soma += pos.getY(i);
        });
        formas[r.id] = Number(soma.toFixed(3));
      }
      return {
        marcadas: Object.fromEntries([...v.obras].map(([chave, o]) => [chave, { sobe: o.sobe && { ...o.sobe }, desce: o.desce && { ...o.desce } }])),
        desenhadas,
        formas,
        passagens: [...v.passagens].map(([chave, p]) => ({ chave, ...p })),
      };
    },
    /**
     * Para a prova da sala que cresce: cada baia da sala no instante `agora` (ms): quanto dela existe e, no
     * módulo de piso dela, em quantos pontos a câmera vê carpete, em quantos vê um móvel do próprio módulo (a
     * baia), em quantos vê uma divisória na linha entre este módulo e o vizinho (`borda`: pode ser a da vizinha) e em quantos vê a laje nua (a linha de visão acerta aquilo, e não uma parede ou a placa na frente).
     */
    baiasNaTela(id, agora = v.agora) {
      const r = v.salas.get(id);
      if (!r || !estilo.LAYOUT || !estilo.ALTURAS) return null;
      apontarCamera(ajustarTamanho());
      cena.updateMatrixWorld(true);
      const raio = new THREE.Raycaster();
      const { centro: [x, z], tamanho: [, prof] } = v.planta.SALAS[id];
      const { z0, passo } = estilo.LAYOUT.modulo;
      const aparece = (o) => {
        for (let p = o; p; p = p.parent) if (!p.visible) return false;
        return true;
      };
      const visto = (px, y, pz) => {
        ponto.set(px, y, pz).project(cam);
        if (Math.abs(ponto.x) > 1 || Math.abs(ponto.y) > 1) return null;
        raio.setFromCamera(new THREE.Vector2(ponto.x, ponto.y), cam);
        // O destaque da sala escolhida é uma moldura por cima do lote: não é chão nem móvel.
        const acerto = raio.intersectObject(cena, true).find((h) => h.object.isMesh && aparece(h.object) && typeof h.object.userData.sombra !== "number" && h.object.parent !== destaque);
        if (acerto) acerto.point.oQue = `${acerto.object.name || acerto.object.parent?.name || acerto.object.type} y=${acerto.point.y.toFixed(2)}`;
        return acerto?.point ?? null;
      };
      const noPonto = (q, px, y, pz) => Boolean(q) && Math.abs(q.y - y) < 0.012 && Math.abs(q.x - px) < 0.03 && Math.abs(q.z - pz) < 0.03;
      return estilo.LAYOUT.baias.map(([lx], baia) => {
        const [x0, x1, za, zb] = [x + lx - passo / 2, x + lx + passo / 2, z + z0, z + prof / 2 - 0.08];
        let [sondas, carpete, movel, borda, laje] = [0, 0, 0, 0, 0];
        const oQue = new Set();
        for (let i = 0; i < 5; i++) {
          for (let k = 0; k < 9; k++) {
            const px = x0 + 0.1 + (i * (passo - 0.2)) / 4;
            const pz = za + 0.08 + (k * (zb - za - 0.16)) / 8;
            sondas += 1;
            // Pela linha de visão do ponto do carpete: o carpete ali, ou um móvel dentro do módulo (a baia).
            const q = visto(px, estilo.ALTURAS.piso, pz);
            if (noPonto(q, px, estilo.ALTURAS.piso, pz)) carpete += 1;
            else if (q && q.y > estilo.ALTURAS.piso + 0.04 && q.x > x0 - 0.06 && q.x < x1 + 0.06 && q.z > za - 0.06 && q.z < zb + 0.06) {
              // A divisória fica na linha entre dois módulos: ali o acerto pode ser na da vizinha.
              if (q.x > x0 + 0.04 && q.x < x1 - 0.04) movel += 1;
              else borda += 1;
              oQue.add(q.oQue);
            }
            else if (noPonto(visto(px, estilo.ALTURAS.laje, pz), px, estilo.ALTURAS.laje, pz)) laje += 1;
          }
        }
        return { baia, presenca: presencaDaBaia(id, baia, agora), sondas, carpete, movel, borda, laje, oQue: [...oQue] };
      });
    },
    /**
     * Para a prova do sensor: o que a câmera vê de cada distrito e de cada peça dele no último quadro.
     * - `distritos`: para o laboratório, a doca e a sala de máquinas, quantas sondas no chão do distrito
     *   (grade 8 × 3) estão no quadro e quantas a linha de visão acerta dentro do distrito (nada na frente);
     * - `itens`: cada peça (bancada, contêiner, relógio, placa, ferramenta na mesa, engrenagem, caminhão,
     *   visitante) com a assinatura, quantas das 18 sondas dela acertam a peça e quantas nada cobre, o retângulo
     *   na tela (px) e um resumo dos pixels desse retângulo (soma e hash), para ver se o desenho mudou;
     * - o estado: bancadas (`vaga`, `tipo`, `aceso`, `salas`), saídas de caminhão, visitante, engrenagens.
     */
    sensorNaTela() {
      const s = v.sensor;
      if (!v.dados || !s.grupo) return null;
      apontarCamera(ajustarTamanho());
      cena.updateMatrixWorld(true);
      const raio = new THREE.Raycaster();
      const aparece = (o) => {
        for (let q = o; q; q = q.parent) if (!q.visible) return false;
        return true;
      };
      // O primeiro acerto da linha de visão do ponto (false: nada; null: fora do quadro), com `livre` se
      // nada fica na frente do ponto (o acerto é nele ou atrás dele).
      const visto = (x, y, z) => {
        ponto.set(x, y, z).project(cam);
        if (Math.abs(ponto.x) > 1 || Math.abs(ponto.y) > 1) return null;
        raio.setFromCamera(new THREE.Vector2(ponto.x, ponto.y), cam);
        const ate = raio.ray.origin.distanceTo(new THREE.Vector3(x, y, z));
        const h = raio.intersectObject(cena, true).find((q) => q.object.isMesh && aparece(q.object) && typeof q.object.userData.sombra !== "number" && q.object.parent !== destaque);
        if (!h) return false;
        h.point.livre = h.distance >= ate - 0.05;
        return h.point;
      };
      const gl = renderizador.getContext();
      const [W, H] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      const pixels = lerPixels();
      const escala = W / canvas.clientWidth;
      // As cores de estado, para contar quantos pixels de cada uma o retângulo tem (a luz desenhada, não o dado).
      // Pelo matiz no espaço da tela (sRGB): a luz e a sombra mudam o brilho do pixel, não o matiz dele.
      const estados = Object.entries(estilo.ESTADO ?? {}).map(([nome, hex]) => [nome, new THREE.Color(hex).getHSL({}, THREE.SRGBColorSpace).h]);
      const matiz = (r, g, b) => {
        const [mx, mn] = [Math.max(r, g, b), Math.min(r, g, b)];
        const d = mx - mn;
        const l = (mx + mn) / 510;
        const sat = d === 0 ? 0 : d / 255 / (1 - Math.abs(2 * l - 1));
        if (sat < 0.45 || l < 0.15 || l > 0.85) return null;
        const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return h / 6;
      };
      const resumo = ([x0, y0, x1, y1]) => {
        const [a0, b0, a1, b1] = [Math.max(0, Math.floor(x0 * escala)), Math.max(0, Math.floor(y0 * escala)), Math.min(W, Math.ceil(x1 * escala)), Math.min(H, Math.ceil(y1 * escala))];
        let [soma, hash, n] = [0, 2166136261, 0];
        const cores = Object.fromEntries(estados.map(([nome]) => [nome, 0]));
        for (let y = b0; y < b1; y++) {
          for (let x = a0; x < a1; x++) {
            const i = (y * W + x) * 4;
            soma += pixels[i] + pixels[i + 1] + pixels[i + 2];
            hash = Math.imul(hash ^ (pixels[i] | (pixels[i + 1] << 8) | (pixels[i + 2] << 16)), 16777619) >>> 0;
            n += 1;
            const h = matiz(pixels[i], pixels[i + 1], pixels[i + 2]);
            if (h !== null) for (const [nome, alvo] of estados) if (Math.min(Math.abs(h - alvo), 1 - Math.abs(h - alvo)) < 0.045) cores[nome] += 1;
          }
        }
        return { soma, hash, n, cores };
      };
      const peca = (chave, assinatura, c) => {
        // Sondas numa grade 3 × 3 × 2 dentro da caixa: `vistas`, as em que a linha de visão acerta a peça
        // (dentro da caixa); `livres`, as que nada cobre (acerta a peça, ou passa por ar até atrás do ponto).
        let [sondas, vistas, livres, noQuadro] = [0, 0, 0, 0];
        const dentro = (q) => q && q.x >= c[0] - 0.06 && q.x <= c[3] + 0.06 && q.y >= c[1] - 0.06 && q.y <= c[4] + 0.06 && q.z >= c[2] - 0.06 && q.z <= c[5] + 0.06;
        for (let i = 0; i < 3; i++) {
          for (let k = 0; k < 3; k++) {
            for (const h of [0.35, 0.75]) {
              const [x, y, z] = [c[0] + ((i + 0.5) / 3) * (c[3] - c[0]), c[1] + h * (c[4] - c[1]), c[2] + ((k + 0.5) / 3) * (c[5] - c[2])];
              sondas += 1;
              const q = visto(x, y, z);
              if (q !== null) noQuadro += 1;
              if (dentro(q)) vistas += 1;
              if (dentro(q) || q?.livre || q === false) livres += 1;
            }
          }
        }
        const tela = naTela(new THREE.Box3(new THREE.Vector3(c[0], c[1], c[2]), new THREE.Vector3(c[3], c[4], c[5])));
        return { chave, assinatura: typeof assinatura === "string" ? assinatura : JSON.stringify(assinatura), sondas, noQuadro, vistas, livres, tela, pixels: resumo(tela) };
      };
      const distritos = {};
      for (const qual of ["laboratorio", "doca", "maquinas"]) {
        const a = s.lugar?.[qual];
        if (!a) continue;
        let [sondas, noQuadro, vistas] = [0, 0, 0];
        for (let i = 0; i < 8; i++) {
          for (let k = 0; k < 3; k++) {
            const [x, z] = [a.x0 + ((i + 0.5) / 8) * (a.x1 - a.x0), a.z0 + ((k + 0.5) / 3) * (a.z1 - a.z0)];
            sondas += 1;
            const q = visto(x, (estilo.ALTURAS?.laje ?? 0) + 0.05, z);
            if (q !== null) noQuadro += 1;
            if (q && q.x >= a.x0 - 0.05 && q.x <= a.x1 + 0.05 && q.z >= a.z0 - 0.05 && q.z <= a.z1 + 0.05) vistas += 1;
          }
        }
        distritos[qual] = { sondas, noQuadro, vistas };
      }
      const itens = [
        ...[...s.itens.values()].map((i) => peca(i.chave, i.assinatura, i.caixa)),
        ...[...s.itensDasFerramentas.values()].map((i) => ({ ...peca(i.chave, i.assinatura, i.caixa), sala: i.sala, tipo: i.tipo })),
        ...[...s.caixasDosMoveis].map(([chave, i]) => peca(chave, i.assinatura, i.caixa)),
      ];
      return {
        distritos,
        itens,
        bancadas: s.placas,
        saidas: [...s.saidas].map(([id, x]) => ({ id, ...x })),
        visitante: s.visitante ? { ...s.visitante, fase: faseDoVisitante(v.agora) } : null,
        // O crachá do visitante (a placa sobre a cabeça): o texto e o retângulo na tela, e se cabe no quadro.
        cracha: s.placaDoVisitante ? (() => {
          const t = naTela(caixaNoMundo(s.placaDoVisitante));
          return { rotulo: s.placaDoVisitante.userData.rotulo ?? null, tela: t, dentro: t[0] >= -FOLGA_PX && t[1] >= -FOLGA_PX && t[2] <= canvas.clientWidth + FOLGA_PX && t[3] <= canvas.clientHeight + FOLGA_PX && t[2] - t[0] > 2 * FOLGA_PX };
        })() : null,
        engrenagens: engrenagensGirando(),
        moveis: Boolean(s.moveis?.visible),
        // O tamanho do atlas das placas das bancadas ([1024, 1152] quando cada placa está na casa dela).
        atlasDasBancadas: s.atlasDasBancadas ?? null,
      };
    },
    baiaAcesa(id, baia, agora) {
      const vista = vistaDasBaias(id, agora);
      const naBaia = v.dados?.salas.find((s) => s.id === id)?.baias?.some((b) => b.baia === baia) && !vista.vazias.includes(baia);
      return Boolean(naBaia || vista.deQuemSai.some((b) => b.baia === baia));
    },
    /** O que o pacote carregado declara (manifesto e quais grupos opcionais ele traz). */
    pacote() {
      return {
        manifesto: estilo.manifesto,
        grupos: {
          cabos: Boolean(estilo.montarCabos),
          obra: Boolean(estilo.montarObra),
          distritos: Boolean(estilo.montarDistritos),
          ferramentas: Boolean(estilo.montarFerramentas),
          moveis: Boolean(estilo.montarMoveis),
          visitante: Boolean(estilo.placaDoVisitante),
          arquivo: Boolean(Arquivo),
          campus: Boolean(Campus.montarPredio),
        },
        selo: Boolean(estilo.selo),
        destaque: Boolean(estilo.destaqueDaSala),
      };
    },
    fechar() {
      v.fechada = true;
      if (idleMap != null) cancelIdleCallback(idleMap);
      desarmar();
      observador.disconnect();
      canvas.removeEventListener("campus:resolution", changeResolution);
      unwatch();
      escala?.removeEventListener?.("change", observarEscala);
      canvas.removeEventListener("webglcontextlost", suspender);
      canvas.removeEventListener("webglcontextrestored", retomar);
      sinalizacao?.fechar();
      soltar(steam.mesh);
      rendering.dispose();
      renderizador.dispose();
      renderizador.forceContextLoss();
    },
    /** Contadores para as provas de peso: quadros desenhados, montagens, chamadas e triângulos do último quadro inteiro. */
    medidas() {
      const gl = renderizador.getContext();
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      let andando = 0;
      let gente = 0;
      for (const r of v.salas.values()) for (const st of r.atores.values()) (st.caminhada ? andando++ : gente++);
      return {
        ...medidas,
        effects: { ...rendering.effects },
        steam: steam.stats(v.campus.mostrado || v.coberta || v.suspensa || v.fechada || document.hidden),
        modo: v.modo,
        laco: Boolean(v.armado || v.pendente),
        coberta: v.coberta,
        andando,
        gente,
        poses: poses.size,
        nivel: v.nivel,
        figura: v.figura,
        figuras: Object.fromEntries([...v.salas].map(([id, r]) => [id, r.figura])),
        leve: v.leve,
        zoom: v.zoom,
        placasAbertas: eixos.placas, porModulo: eixos.px,
        angulo: eixos.angulo, girando: Boolean(v.giro), deslizando:Boolean(v.deslize),
        inertia: Boolean(v.giro?.coast || v.deslize?.coast),
        camera: [v.deslize ? v.deslize.paraAlvo.x : v.alvo.x, v.deslize ? v.deslize.paraAlvo.z : v.alvo.z].map((n) => Math.round(n * 1000) / 1000),
        trocas: v.trocas.size,
        // A placa de cada provedor do andar: o que ela mostra no lugar da marca, quantos racks o vão tem e o rótulo.
        provedores: (v.placasDoAndar ?? []).map((p) => ({ id: p.id, selo: p.selo ?? null, selecionado: p.selecionado ?? null, racks: p.racks ?? null, rotulo: p.rotulo ?? null })),
        // Os cabos: pedaços, pedaços que não pulsam (sob algo transparente), acesos agora e se o pulso corre.
        cabos: v.cabos ? { pedacos: v.cabos.pecas.length, salas: Object.keys(v.cabos.caminhos).length, exclusos: v.cabos.exclusos?.size ?? null, porQue: v.cabos.exclusos?.porQue ?? null, ligacoes: (v.cabos.ligacoes ?? []).map((l) => ({ sala: l.sala, provedor: l.provedor, modelo: l.modelo })), conflitos: v.cabos.conflitos ?? [], pontes: v.cabos.pecas.filter((q) => q.ponte).length, alheios: (v.cabos.ligacoes ?? []).reduce((n, l) => n + v.cabos.caminhos[l.sala].pecas.filter((i) => v.cabos.pecas[i].provedor !== l.provedor).length, 0), provedoresComCabo: new Set(v.cabos.pecas.map((q) => q.provedor)).size, acesos: v.cabos.acesos.size, niveis: new Set(v.cabos.acesos.values()).size, pulso: pulsoLigado(), menosMovimento: Boolean(pedeMenosMovimento?.matches) } : null,
        // A moldura da sala em foco: quantas malhas, quantas desenhadas por cima de tudo (sem teste de
        // profundidade ou com ordem própria) e a altura mais alta dela (contorno no chão: até 0,3).
        destaque: {
          malhas: destaque.children.length,
          porCima: destaque.children.filter((o) => o.material?.depthTest === false || o.renderOrder > 0).length,
          alto: destaque.children.length ? +Math.max(...destaque.children.map((o) => new THREE.Box3().setFromObject(o).max.y)).toFixed(3) : null,
        },
        chamadas: v.ultimo?.chamadas ?? 0,
        triangulos: v.ultimo?.triangulos ?? 0,
        salas: v.dados?.salas.length ?? 0,
        gl: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "desconhecido",
        // O que o contexto de fato tem (não só o pedido): antisserrilhado e amostras por pixel.
        perfil: { software: perfil.software, antialias: Boolean(gl.getContextAttributes()?.antialias), amostras: gl.getParameter(gl.SAMPLES), ritmo: Math.round(1000 / passoMs) },
      };
    },
  };
  return api;
}
