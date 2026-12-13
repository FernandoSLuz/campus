// Palco da prova do visual: monta a cena de um estilo, desenha um quadro e confere as regras do kit.
// Uso: index.html?estilo=<pasta em pacotes/>&vista=geral|perto

import * as THREE from "three";
import * as kit from "./kit.js";
import * as planta from "./planta.js";
import * as marcas from "./marcas.js";
import * as modelos from "./modelos.js";
import * as paletas from "./paletas.js";
import { fecho, sobreposicao } from "./geometria.js";
// As frases da placa do provedor saem da tabela de textos do Campus, como as da cena.
import { T } from "./textos.js";

const LIMITE_CHAMADAS = 100;
const LIMITE_TRIANGULOS = 100_000;
const MATERIAIS_ACEITOS = new Set([
  "MeshLambertMaterial",
  "MeshBasicMaterial",
  "SpriteMaterial",
  "LineBasicMaterial",
]);
const ESTADOS = ["precisaDeVoce", "trabalhando", "erro", "concluido"];

const parametros = new URLSearchParams(location.search);
const nomeDoEstilo = parametros.get("estilo") ?? "esqueleto";
const nomeDaVista = parametros.get("vista") ?? "geral";
// "falsos" é a cena padrão, com provedores inventados; "variante" troca estados, modelos e esforços de lugar,
// para provar que o estilo segue os dados; "marcas" e "marcas-variante" são as mesmas cenas com fabricantes de verdade.
const nomeDosDados = /^[a-z-]+$/.test(parametros.get("dados") ?? "") ? parametros.get("dados") : "falsos";
// Tempo da animação de troca de modelo, em segundos desde a troca (?t=0.4). Sem o parâmetro, a cena é a
// final. ?movimento=reduzido é o "reduzir movimento": a troca fica instantânea em qualquer tempo.
const tempo = parametros.has("t") && Number.isFinite(Number(parametros.get("t"))) ? Number(parametros.get("t")) : null;
const reduzirMovimento = parametros.get("movimento") === "reduzido";
const hex = (cor) => `#${new THREE.Color(cor).getHexString()}`;

/** Câmera isométrica fixa, ajustada para enquadrar os retângulos da vista. */
function camera(vista, proporcao) {
  const cantos = vista.retangulos.flatMap(({ centro: [x, z], tamanho: [l, p] }) =>
    [-1, 1].flatMap((sx) => [-1, 1].flatMap((sz) => [0, vista.altura].map((y) => new THREE.Vector3(x + (sx * l) / 2, y, z + (sz * p) / 2)))),
  );
  const alvo = cantos.reduce((soma, c) => soma.add(c), new THREE.Vector3()).divideScalar(cantos.length).setY(0);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  // Isométrica clássica: 45° em volta de Y e 35,26° de elevação, que é a direção (1, 1, 1).
  cam.position.copy(alvo).add(new THREE.Vector3(1, 1, 1).normalize().multiplyScalar(120));
  cam.lookAt(alvo);
  cam.updateMatrixWorld(true);
  const inversa = cam.matrixWorldInverse;
  let [esq, dir, baixo, cima] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const canto of cantos) {
    const p = canto.clone().applyMatrix4(inversa);
    esq = Math.min(esq, p.x);
    dir = Math.max(dir, p.x);
    baixo = Math.min(baixo, p.y);
    cima = Math.max(cima, p.y);
  }
  const margem = 1.04;
  let meiaLargura = ((dir - esq) / 2) * margem;
  let meiaAltura = ((cima - baixo) / 2) * margem;
  if (meiaLargura / meiaAltura < proporcao) meiaLargura = meiaAltura * proporcao;
  else meiaAltura = meiaLargura / proporcao;
  const cx = (esq + dir) / 2;
  const cy = (baixo + cima) / 2;
  cam.left = cx - meiaLargura;
  cam.right = cx + meiaLargura;
  cam.top = cy + meiaAltura;
  cam.bottom = cy - meiaAltura;
  cam.updateProjectionMatrix();
  return cam;
}

/** Confere a cena contra as regras do kit. Devolve a lista de falhas (vazia = passou). */
function conferir({ estilo, cena, renderizador, dados, cam, vista, cores, fase }) {
  const falhas = [];
  const paleta = estilo.paleta ?? {};
  const cenario = (paleta.cenario ?? []).map(hex);
  const estado = paleta.estado ?? {};
  if (cenario.length === 0 || cenario.length > 12) falhas.push(`paleta de cenário tem ${cenario.length} cores (de 1 a 12)`);
  for (const chave of ESTADOS) if (!estado[chave]) falhas.push(`falta a cor de estado "${chave}"`);
  const coresDeEstado = ESTADOS.filter((c) => estado[c]).map((c) => hex(estado[c]));
  if (new Set(coresDeEstado).size !== coresDeEstado.length) falhas.push("duas cores de estado são iguais");
  for (const cor of coresDeEstado) if (cenario.includes(cor)) falhas.push(`a cor de estado ${cor} também está no cenário`);
  // Camadas: uma lista de paletas de ambiente, uma de projeto e uma de modelo. Só valem na cena as
  // paletas que os dados escolhem (pelo id); cor de outra paleta da lista conta como fora da paleta.
  const camadas = paleta.camadas ?? {};
  const daCamada = (p) => Object.values(p ?? {}).map(hex);
  for (const nome of ["ambientes", "projetos", "modelos"]) {
    const lista = camadas[nome] ?? [];
    if (lista.length < 2) falhas.push(`paleta de ${nome} tem ${lista.length} paletas (pelo menos 2, para a camada seguir os dados)`);
    for (const [i, p] of lista.entries()) {
      const n = daCamada(p).length;
      if (n < 1 || n > 3) falhas.push(`a paleta ${i} de ${nome} tem ${n} cores (de 1 a 3)`);
    }
  }
  // Nenhuma cor de cenário ou de camada pode passar por cor de estado: mesmo matiz com croma parecida.
  const todasAsCamadas = ["ambientes", "projetos", "modelos"].flatMap((nome) => (camadas[nome] ?? []).flatMap(daCamada));
  for (const cor of new Set([...cenario, ...todasAsCamadas])) {
    for (const chave of ESTADOS.filter((c) => estado[c])) {
      const d = paletas.distanciaDeMatiz(cor, hex(estado[chave]));
      if (d < paletas.FOLGA_DO_ESTADO) falhas.push(`a cor ${cor} fica perto demais da cor de estado "${chave}" (${d.toFixed(3)}, mínimo ${paletas.FOLGA_DO_ESTADO})`);
    }
  }
  const modelosDasSalas = [...new Set(dados.salas.map((s) => s.modelo))];
  const escolhidas = {
    ambiente: daCamada(cores.ambiente),
    projeto: daCamada(cores.projeto),
    modelos: paletas.modelosPresentes(dados).flatMap((id) => daCamada(cores.modelo(id))),
  };
  const permitidas = new Set([...cenario, ...coresDeEstado, ...escolhidas.ambiente, ...escolhidas.projeto, ...escolhidas.modelos]);
  // Tinta das placas: texto e fundo de rótulos e ícones podem usar até 3 cores a mais (branco, por exemplo).
  const tintas = (paleta.placa ?? []).map(hex);
  if (tintas.length > 3) falhas.push(`paleta de placa tem ${tintas.length} cores (até 3)`);
  const tintasAceitas = [...permitidas, ...tintas, hex(estilo.fundo)].map(trio);

  const luzes = { direcional: 0, ambiente: 0, outras: 0 };
  const usadas = new Set(kit.coresRegistradas());
  const rotulos = [];
  const placas = [];
  const spritesCortados = [];
  const tintasFora = new Set();
  cena.traverse((objeto) => {
    if (objeto.isLight) {
      if (objeto.isDirectionalLight) luzes.direcional++;
      else if (objeto.isAmbientLight) luzes.ambiente++;
      else luzes.outras++;
      if (objeto.castShadow) falhas.push("luz com sombra de verdade (use a sombra falsa do kit)");
      return;
    }
    if (objeto.userData.rotulo) {
      rotulos.push(objeto.userData.rotulo);
      // O rótulo pode estar no próprio sprite ou num grupo que o embrulha. Placa de parede do kit
      // (uma malha com o desenho, presa numa parede) também conta como placa desenhada.
      const sprites = [];
      objeto.traverse((o) => desenhada(o) && sprites.push(o));
      if (!sprites.length) falhas.push(`rótulo "${objeto.userData.rotulo}" não tem placa desenhada`);
      else if (!sprites.every(visivel)) falhas.push(`rótulo "${objeto.userData.rotulo}" está escondido`);
      else placas.push({ texto: objeto.userData.rotulo, ...caixaNoQuadro(sprites, cam) });
    }
    // Na vista geral nenhum sprite pode sair cortado, tenha nome ou não (balão, ícone, brilho).
    // Enfeite que sai do quadro de propósito declara userData.cenario = true.
    if (desenhada(objeto) && vista.inteiros === "todos" && !objeto.userData.cenario && visivel(objeto) && !caixaNoQuadro([objeto], cam).dentro) {
      spritesCortados.push(objeto.userData.rotulo ?? objeto.name ?? "sem nome");
    }
    // A cor do material multiplica o desenho do sprite: fora do branco, ela também é tinta.
    if (objeto.isSprite && hex(objeto.material.color) !== "#ffffff" && !ehTintaAceita(trio(objeto.material.color), tintasAceitas)) {
      tintasFora.add(hex(objeto.material.color));
    }
    // Dentro do desenho de um sprite do kit a cor também é fechada: paleta, tinta de placa ou fundo.
    if (desenhada(objeto) && objeto.material.map?.image?.getContext) {
      for (const cor of coresDominantes(objeto.material.map.image)) {
        if (!ehTintaAceita(cor, tintasAceitas)) tintasFora.add(`#${cor.map((v) => v.toString(16).padStart(2, "0")).join("")}`);
      }
    }
    const materiais = objeto.material ? [objeto.material].flat() : [];
    for (const material of materiais) {
      if (!MATERIAIS_ACEITOS.has(material.type)) falhas.push(`material não aceito: ${material.type}`);
      const comTextura = ["map", "alphaMap", "emissiveMap", "normalMap", "envMap", "lightMap", "aoMap", "bumpMap"].some((t) => material[t]);
      if (comTextura && !objeto.userData.kit) falhas.push(`textura fora do kit em ${objeto.name || objeto.type}`);
      if (objeto.userData.kit) continue;
      // A cor que chega à tela é a do vértice vezes a do material, mais a emissiva. Por isso, com cor
      // por vértice, o material tem de ser branco; a emissiva tem de ser preta; e os vértices são
      // lidos da malha (inclusive a do pincel: a cor pode ter sido trocada depois de malha()).
      if (material.vertexColors) {
        if (material.color && hex(material.color) !== "#ffffff") falhas.push(`material com cor por vértice tingido de ${hex(material.color)} em ${objeto.name || objeto.type}`);
        const cores = objeto.geometry?.getAttribute("color");
        const vistas = new Set();
        for (let i = 0; cores && i < cores.count; i++) {
          const chave = `${cores.getX(i)},${cores.getY(i)},${cores.getZ(i)}`;
          if (vistas.has(chave)) continue;
          vistas.add(chave);
          usadas.add(`#${new THREE.Color(cores.getX(i), cores.getY(i), cores.getZ(i)).getHexString()}`);
        }
      } else if (material.color) {
        usadas.add(hex(material.color));
      }
      if (material.emissive && hex(material.emissive) !== "#000000") falhas.push(`material com cor emissiva ${hex(material.emissive)} em ${objeto.name || objeto.type}`);
    }
  });
  if (luzes.direcional !== 1 || luzes.ambiente !== 1 || luzes.outras) {
    falhas.push(`luzes: ${luzes.direcional} direcional, ${luzes.ambiente} ambiente, ${luzes.outras} outras (o kit pede 1 e 1)`);
  }
  const foraDaPaleta = [...usadas].filter((cor) => !permitidas.has(cor));
  if (foraDaPaleta.length) falhas.push(`cores fora da paleta: ${foraDaPaleta.join(", ")}`);
  // Cada camada tem de aparecer: o prédio na paleta do ambiente, o andar na do projeto e cada sala na
  // do seu modelo. (No meio de uma troca de modelo a sala ainda pode estar na paleta anterior.)
  const aparece = (lista) => lista.some((cor) => usadas.has(cor));
  if (escolhidas.ambiente.length && !aparece(escolhidas.ambiente)) falhas.push(`a paleta do ambiente "${dados.ambiente?.nome}" não aparece na cena`);
  if (escolhidas.projeto.length && !aparece(escolhidas.projeto)) falhas.push(`a paleta do projeto "${dados.andar?.nome}" não aparece na cena`);
  for (const id of modelosDasSalas) {
    const emTroca = fase < 1 && dados.salas.filter((s) => s.modelo === id).every((s) => s.troca);
    const doModelo = daCamada(cores.modelo(id));
    if (!emTroca && doModelo.length && !aparece(doModelo)) falhas.push(`a paleta do modelo "${modelos.modeloPorId(dados, id).nome}" não aparece na cena`);
  }

  if (tintasFora.size) falhas.push(`cor fora da paleta dentro de placa ou ícone: ${[...tintasFora].sort().join(", ")}`);

  const nomes = [...dados.salas.map((s) => s.nome), ...dados.provedores.map((p) => p.nome)];
  for (const nome of nomes) {
    if (!rotulos.some((r) => r.includes(nome))) falhas.push(`falta o rótulo "${nome}"`);
  }
  // Título: o mundo diz em que ambiente e em que projeto se está (o chat é o nome da sala, acima).
  for (const [oQue, nome] of [["do ambiente", dados.ambiente?.nome], ["do projeto", dados.andar?.nome]]) {
    if (!nome) falhas.push(`os dados não trazem o nome ${oQue}`);
    else if (!rotulos.some((r) => r.includes(nome))) falhas.push(`falta o título ${oQue} "${nome}"`);
  }
  // Tela aberta: a sala que tem uma diz isso no próprio rótulo, e nenhuma outra diz.
  for (const sala of dados.salas) {
    const tela = modelos.telaDaSala(sala);
    const dizem = rotulos.filter((r) => r.includes(sala.nome) && r.includes(modelos.MARCA_DE_TELA));
    if (tela && !dizem.some((r) => r.includes(tela.texto))) falhas.push(`nenhum rótulo de "${sala.nome}" diz "${tela.texto}"`);
    if (!tela && dizem.length) falhas.push(`o rótulo "${dizem[0]}" diz que há tela aberta, e os dados não`);
  }
  // Modelo e esforço são sinais do mundo: têm de estar no espelho em texto da própria sala, os dois no
  // mesmo rótulo (não repartidos por duas placas), e nenhum rótulo da sala pode dizer outro esforço.
  for (const sala of dados.salas) {
    const m = modelos.modeloDaSala(dados, sala);
    const daSala = rotulos.filter((r) => r.includes(sala.nome));
    if (!daSala.length) continue; // a falta do rótulo já foi apontada acima
    if (!daSala.some((r) => r.includes(m.nome) && r.includes(m.esforco.texto))) falhas.push(`nenhum rótulo de "${sala.nome}" diz junto o modelo "${m.nome}" e "${m.esforco.texto}"`);
    for (const r of daSala) {
      for (const dito of r.match(modelos.ESFORCO_DITO) ?? []) {
        if (dito !== m.esforco.texto) falhas.push(`o rótulo "${r}" diz "${dito}", e os dados dizem "${m.esforco.texto}"`);
      }
    }
  }

  // Marca e medidor de esforço desenhados em canvas são pequenos demais para a conferência das cores
  // dominantes: a cor pedida é registrada por quem desenha e conferida aqui. Tem de ser tinta aceita
  // e nunca uma cor de estado.
  for (const cor of new Set([...marcas.tintasUsadas(), ...modelos.tintasUsadas()].map(hex))) {
    if (coresDeEstado.includes(cor)) falhas.push(`marca ou medidor de esforço em cor de estado: ${cor}`);
    else if (!ehTintaAceita(trio(cor), tintasAceitas)) falhas.push(`marca ou medidor de esforço em cor fora da paleta: ${cor}`);
  }

  // Rótulo existir não basta: tem de caber no quadro. Na vista geral, todos; num recorte, os das
  // coisas que a vista diz mostrar (o resto pode sair cortado pela borda).
  const nomeDe = { voce: dados.voce.nome, ...Object.fromEntries([...dados.salas, ...dados.provedores].map((x) => [x.id, x.nome])) };
  const inteiros = vista.inteiros === "todos" ? null : vista.inteiros.map((id) => nomeDe[id]);
  // Rótulo com nome é conferido sempre, mesmo marcado como enfeite: na geral, todos; no recorte, os da vista.
  for (const placa of placas) {
    if (inteiros && !inteiros.some((nome) => placa.texto.includes(nome))) continue;
    if (!placa.dentro) falhas.push(`rótulo "${placa.texto}" cortado pela borda do quadro`);
  }
  for (const nome of spritesCortados.filter((n) => !placas.some((p) => p.texto === n))) falhas.push(`sprite "${nome || "sem nome"}" cortado pela borda do quadro`);
  if (inteiros) {
    for (const nome of inteiros) {
      if (!placas.some((p) => p.texto.includes(nome))) falhas.push(`a vista pede o rótulo "${nome}" inteiro e ele não existe como placa`);
    }
  }

  falhas.push(...conferirPlacasDasSalas({ cena, dados, cam, renderizador }));
  falhas.push(...conferirServidoresECabos({ cena, dados, rotulos, coresDeEstado }));

  const info = renderizador.info.render;
  if (info.calls > LIMITE_CHAMADAS) falhas.push(`${info.calls} chamadas de desenho (limite ${LIMITE_CHAMADAS})`);
  if (info.triangles > LIMITE_TRIANGULOS) falhas.push(`${info.triangles} triângulos (limite ${LIMITE_TRIANGULOS})`);
  return { falhas, luzes, coresUsadas: [...usadas].sort(), rotulos, placas, chamadas: info.calls, triangulos: info.triangles };
}

/** O menor vão, na planta, entre canos de provedores diferentes fora das pontes (o tronco apertado de seis faixas dá 0,11). */
const FOLGA_ENTRE_ROTAS = 0.1;

/** Quanto duas pegadas na planta podem se encostar (na borda) sem contar como cruzamento. */
const FOLGA_DE_CRUZAMENTO = 0.02;

/** Quanto dois polígonos convexos da planta ([[x, z]...]) entram um no outro (0 se não se tocam), pelo eixo de menor entrada. */
function entrada(a, b) {
  let menor = Infinity;
  for (const poli of [a, b]) {
    for (let i = 0; i < poli.length; i++) {
      const [x0, z0] = poli[i];
      const [x1, z1] = poli[(i + 1) % poli.length];
      const n = [z0 - z1, x1 - x0];
      const tam = Math.hypot(...n);
      if (tam < 1e-9) continue;
      const proj = (q) => q.map(([x, z]) => (x * n[0] + z * n[1]) / tam);
      const [pa, pb] = [proj(a), proj(b)];
      const d = Math.min(Math.max(...pa) - Math.min(...pb), Math.max(...pb) - Math.min(...pa));
      if (d <= 0) return 0;
      menor = Math.min(menor, d);
    }
  }
  return menor === Infinity ? 0 : menor;
}

/**
 * Regras da sala dos servidores e dos cabos (marco 2):
 * - O rótulo da placa de cada provedor diz o que a placa e o vão mostram: o nome da janela da cota, os
 *   créditos de reset, o estado (fora de "pronto") e, sem cota, quando volta.
 * - Bateria (forma `tipo: "bateria"`, `provedor`) só e sempre que a cota é conhecida; galão (`"galao"`) só
 *   e sempre que há créditos de reset; um rack (`rack: true`, `provedor`, `modelo`) por modelo do provedor.
 * - Provedor apagado (desligado, deslogado, ausente) mostra o sinal do estado na placa
 *   (`userData.sinaisDoProvedor`: [{ icone, cor, nivel? }]), provedor em "aviso" mostra o sinal de aviso
 *   (de perto e, se a placa diz o nível, de longe quando não está sem cota), e nenhum sinal é cor de estado.
 * - Cada sala com `cabo` nos dados tem uma ligação (`cena.userData.cabos.ligacoes`) que termina no rack
 *   do modelo dela; sala sem `cabo` não tem.
 * - Nenhum pedaço de cabo cruza, na planta, outra peça (móvel, parede, placa, gente, caminho de quem anda),
 *   e galão e bateria não cruzam nada, no chão e na altura.
 */
function conferirServidoresECabos({ cena, dados, rotulos, coresDeEstado }) {
  const falhas = [];
  const formas = Array.isArray(cena.userData.formas) ? cena.userData.formas : [];
  const sinais = new Map();
  cena.traverse((o) => {
    if (o.userData.placaDoProvedor !== undefined && Array.isArray(o.userData.sinaisDoProvedor)) sinais.set(o.userData.placaDoProvedor, o.userData.sinaisDoProvedor);
  });
  for (const provedor of dados.provedores) {
    const rotulo = rotulos.find((r) => r.includes(provedor.nome)) ?? null;
    const cota = provedor.cota ?? null;
    const devem = [];
    if (provedor.janela && cota != null) devem.push(provedor.janela);
    if (Number.isInteger(provedor.creditos) && provedor.creditos > 0) devem.push(T.creditosDeReset(provedor.creditos));
    if (provedor.estado && provedor.estado !== "pronto") devem.push(T.estadoDoProvedor[provedor.estado] ?? provedor.estado);
    if (cota != null && cota <= 0 && provedor.reset) devem.push(provedor.reset);
    for (const frase of devem) if (rotulo && !rotulo.includes(frase)) falhas.push(`o rótulo do provedor "${provedor.nome}" não diz "${frase}"`);
    const contar = (tipo) => formas.filter((f) => f.tipo === tipo && f.provedor === provedor.id).length;
    const galoes = Number.isInteger(provedor.creditos) && provedor.creditos > 0 ? 1 : 0;
    if (contar("galao") !== galoes) falhas.push(`o provedor "${provedor.nome}" tem ${contar("galao")} galões (créditos de reset: ${provedor.creditos ?? "nenhum"}), e deve ter ${galoes}`);
    const baterias = cota != null ? 1 : 0;
    if (contar("bateria") !== baterias) falhas.push(`o provedor "${provedor.nome}" tem ${contar("bateria")} baterias (cota ${cota ?? "não informada"}), e deve ter ${baterias}`);
    const comRack = new Set(modelos.racksDoProvedor(provedor).map((m) => m.id));
    for (const modelo of provedor.modelos) {
      const n = formas.filter((f) => f.rack && f.provedor === provedor.id && f.modelo === modelo.id).length;
      if (comRack.has(modelo.id) && n !== 1) falhas.push(`falta o rack do modelo "${modelo.nome ?? modelo.id}" no vão de "${provedor.nome}" (${n} formas de rack)`);
      if (!comRack.has(modelo.id) && n !== 0) falhas.push(`o vão de "${provedor.nome}" tem rack para "${modelo.nome ?? modelo.id}", além do teto de ${modelos.TETO_DE_RACKS}`);
    }
    const todos = formas.filter((f) => f.rack && f.provedor === provedor.id).length;
    if (todos > modelos.TETO_DE_RACKS) falhas.push(`o vão de "${provedor.nome}" tem ${todos} racks, e o teto é ${modelos.TETO_DE_RACKS}`);
    const daPlaca = sinais.get(provedor.id) ?? [];
    if (["desligado", "deslogado", "ausente"].includes(provedor.estado) && !daPlaca.some((x) => x.icone === provedor.estado)) falhas.push(`a placa do provedor "${provedor.nome}" não mostra o sinal de ${T.estadoDoProvedor[provedor.estado]}`);
    // "Precisa de atenção" tem sinal próprio (que não é cor de estado). Placa que diz o nível de cada sinal
    // (`nivel`) mostra-o de perto e, de longe, sempre que o lugar não é do sinal de sem cota.
    if (provedor.estado === "aviso") {
      const avisos = daPlaca.filter((x) => x.icone === "aviso");
      const porNivel = daPlaca.some((x) => x.nivel);
      if (!avisos.length) falhas.push(`a placa do provedor "${provedor.nome}" não mostra o sinal de ${T.estadoDoProvedor.aviso}`);
      else if (porNivel) {
        if (!avisos.some((x) => x.nivel === "perto")) falhas.push(`a placa do provedor "${provedor.nome}" não mostra de perto o sinal de ${T.estadoDoProvedor.aviso}`);
        if (!(cota != null && cota <= 0) && !avisos.some((x) => x.nivel === "longe")) falhas.push(`a placa do provedor "${provedor.nome}" não mostra de longe o sinal de ${T.estadoDoProvedor.aviso}`);
      }
    }
    for (const { icone, cor } of daPlaca) {
      for (const estado of coresDeEstado) if (paletas.distanciaDeMatiz(hex(cor), estado) < paletas.FOLGA_DO_ESTADO) falhas.push(`sinal "${icone}" da placa do provedor "${provedor.nome}" em cor de estado (${hex(cor)})`);
    }
  }
  // Cabos: um por sala que os dados pedem, até o rack certo.
  const ligacoes = cena.userData.cabos?.ligacoes ?? [];
  for (const sala of dados.salas) {
    const minhas = ligacoes.filter((l) => l.sala === sala.id);
    const rack = sala.cabo ? formas.find((f) => f.rack && f.provedor === sala.cabo.provedor && f.modelo === sala.cabo.modelo) : null;
    if (!sala.cabo || !rack) {
      if (minhas.length) falhas.push(`a sala "${sala.nome}" tem cabo e os dados não pedem`);
      continue;
    }
    if (minhas.length !== 1) {
      falhas.push(`a sala "${sala.nome}" não tem cabo até o rack de "${sala.cabo.modelo}" (${minhas.length} ligações)`);
      continue;
    }
    const [l] = minhas;
    const [px, pz] = l.plugue;
    const xs = rack.poli.map(([x]) => x);
    const zs = rack.poli.map(([, z]) => z);
    const perto = l.provedor === sala.cabo.provedor && l.modelo === sala.cabo.modelo && px >= Math.min(...xs) - 0.05 && px <= Math.max(...xs) + 0.05 && pz >= Math.min(...zs) - 0.4 && pz <= Math.max(...zs) + 0.4;
    if (!perto) falhas.push(`o cabo da sala "${sala.nome}" termina longe do rack de "${sala.cabo.modelo}"`);
  }
  // Cada provedor tem a rota dele: o caminho de uma sala só usa pedaços do provedor dela, canos de dois
  // provedores não se encostam nem correm um sobre o outro (cruzar em ponte pode) e, fora das pontes,
  // ficam a pelo menos `FOLGA_ENTRE_ROTAS` um do outro na planta (mais perto, de longe, viram um cano só).
  const cabos = cena.userData.cabos ?? {};
  for (const texto of cabos.conflitos ?? []) falhas.push(`canos de provedores diferentes: ${texto}`);
  for (const sala of dados.salas) {
    const caminho = cabos.caminhos?.[sala.id];
    if (!caminho || !sala.cabo) continue;
    const alheios = caminho.pecas.filter((i) => cabos.pecas[i].provedor !== sala.cabo.provedor).length;
    if (alheios) falhas.push(`o cabo da sala "${sala.nome}" usa ${alheios} pedaços de outro provedor`);
  }
  const canos = (cabos.pecas ?? []).filter((q) => !q.ponte);
  let maisPerto = null;
  for (const a of canos) {
    for (const b of canos) {
      if (a.provedor >= b.provedor) continue;
      const dx = Math.max(a.caixa[0] - b.caixa[2], b.caixa[0] - a.caixa[2]);
      const dz = Math.max(a.caixa[1] - b.caixa[3], b.caixa[1] - a.caixa[3]);
      // Sob a ponte de um dos dois o outro passa: os pedaços em volta dessa ponte (a menos de 0,3 dela) não
      // contam. Só a ponte de um sobre o outro: perto da ponte de um sobre um terceiro, a folga vale.
      const cruza = (q) => !q.sobre || (q.provedor === a.provedor ? q.sobre.includes(b.provedor) : q.sobre.includes(a.provedor));
      const sobPonte = (cabos.pecas ?? []).some((q) => q.ponte && (q.provedor === a.provedor || q.provedor === b.provedor) && cruza(q) && Math.max(q.caixa[0] - a.caixa[2], a.caixa[0] - q.caixa[2], q.caixa[1] - a.caixa[3], a.caixa[1] - q.caixa[3]) < 0.3 && Math.max(q.caixa[0] - b.caixa[2], b.caixa[0] - q.caixa[2], q.caixa[1] - b.caixa[3], b.caixa[1] - q.caixa[3]) < 0.3);
      if (sobPonte) continue;
      const d = Math.max(dx, dz, 0) === 0 ? 0 : dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
      if (!maisPerto || d < maisPerto.d) maisPerto = { d, a: a.provedor, b: b.provedor, onde: a.centro };
    }
  }
  if (maisPerto && maisPerto.d < FOLGA_ENTRE_ROTAS - 1e-6) falhas.push(`os canos de "${maisPerto.a}" e "${maisPerto.b}" ficam a ${maisPerto.d.toFixed(2)} um do outro em (${maisPerto.onde[0].toFixed(1)}, ${maisPerto.onde[2].toFixed(1)}); o mínimo é ${FOLGA_ENTRE_ROTAS}`);
  // Cruzamentos na planta: o cabo corre no chão, então conta qualquer peça que chega ao chão; galão e bateria, no chão e na altura.
  const novas = formas.filter((f) => ["cabo", "galao", "bateria"].includes(f.tipo));
  for (const f of novas) {
    for (const g of formas) {
      if (g === f || g.tipo === "cabo" || (f.tipo !== "cabo" && novas.includes(g) && novas.indexOf(g) < novas.indexOf(f))) continue;
      if (f.tipo === "cabo" && g.y0 > 1.0) continue;
      if (f.tipo !== "cabo" && (f.y1 <= g.y0 || g.y1 <= f.y0)) continue;
      if (entrada(f.poli, g.poli) > FOLGA_DE_CRUZAMENTO) falhas.push(`"${f.nome}" cruza "${g.nome}"${g.sala ? ` (da sala ${g.sala})` : ""} na planta`);
    }
  }
  return falhas;
}

/** Sobreposição na tela (em pixels) abaixo disto é encosto de borda, não cobertura. */
const FOLGA_DE_COBERTURA_PX = 1;

/**
 * Regra da placa da sala. Cada sala tem uma placa (objeto com `userData.placaDaSala` = id da sala), que é
 * peça do mundo (placa de parede do kit, com teste de profundidade; nada de sprite solto no ar), fica no
 * mesmo lugar em toda sala e se apoia no chão (`userData.apoios`: [{ x, z, y0, y1 }], do chão até a
 * placa). Na tela ela não cobre gente, monitor, marca nem outra sala, e nada a cobre: nenhuma outra placa
 * ou sprite cruza o quadro dela, e das peças que o estilo declara em `cena.userData.formas` ([{ nome,
 * tipo: "gente" | "monitor" | "emblema" | outro, sala (ou null), poli: [[x, z]...], y0, y1, partes? }])
 * só as da própria sala que ficam atrás dela podem cruzá-lo. E gente não cobre marca: nenhuma forma
 * "gente" cruza na tela um objeto marcado com `userData.emblema`.
 */
function conferirPlacasDasSalas({ cena, dados, cam, renderizador }) {
  const falhas = [];
  const tamanho = renderizador.getSize(new THREE.Vector2());
  const naTela = (x, y, z) => {
    const p = new THREE.Vector3(x, y, z).project(cam);
    return [((p.x + 1) / 2) * tamanho.x, ((p.y + 1) / 2) * tamanho.y];
  };
  const solido = (f) => (f.partes ?? [f]).map((p) => fecho(p.poli.flatMap(([x, z]) => [naTela(x, p.y0, z), naTela(x, p.y1, z)])));
  const cobre = (poligono, f) => {
    if (sobreposicao(poligono, fecho(solido(f).flat())) <= FOLGA_DE_COBERTURA_PX) return false;
    return solido(f).some((p) => sobreposicao(poligono, p) > FOLGA_DE_COBERTURA_PX);
  };
  /** Os cantos de uma placa desenhada na tela: plano do kit pelos vértices; sprite pelo retângulo que encara a câmera. */
  const cantosDe = (o) => {
    o.updateWorldMatrix(true, false);
    if (!o.isSprite) {
      const pos = o.geometry.getAttribute("position");
      return fecho(Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)).map((q) => naTela(q.x, q.y, q.z)));
    }
    const c = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const e = escalaNoMundo(o);
    const direita = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).normalize();
    const acima = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1).normalize();
    return fecho([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([h, k]) => {
      const q = c.clone().addScaledVector(direita, (h - (o.center.x - 0.5) * 2) * e.x / 2).addScaledVector(acima, (k - (o.center.y - 0.5) * 2) * e.y / 2);
      return naTela(q.x, q.y, q.z);
    }));
  };
  const placas = new Map();
  const placasDeProvedor = new Map();
  const desenhadas = [];
  const emblemas = [];
  cena.traverse((o) => {
    if (o.userData.placaDaSala !== undefined) placas.set(o.userData.placaDaSala, [...(placas.get(o.userData.placaDaSala) ?? []), o]);
    if (o.userData.placaDoProvedor !== undefined) placasDeProvedor.set(o.userData.placaDoProvedor, [...(placasDeProvedor.get(o.userData.placaDoProvedor) ?? []), o]);
    if (desenhada(o) && visivel(o)) desenhadas.push(o);
    if (desenhada(o) && o.userData.emblema !== undefined && visivel(o)) emblemas.push(o);
  });
  const formas = cena.userData.formas;
  if (!Array.isArray(formas)) falhas.push("o estilo não declara as formas da cena (cena.userData.formas): a regra da placa da sala não tem como conferir o que a cobre");
  let lugar = null;
  for (const sala of dados.salas) {
    const lista = placas.get(sala.id) ?? [];
    if (lista.length !== 1) {
      falhas.push(`a sala "${sala.nome}" tem ${lista.length} placas de sala (userData.placaDaSala), e deve ter 1`);
      continue;
    }
    const [placa] = lista;
    if (!placa.isMesh || !placa.userData.placaParede || placa.material.depthTest === false) {
      falhas.push(`a placa da sala "${sala.nome}" não é peça do mundo (tem de ser placa do kit, com teste de profundidade)`);
      continue;
    }
    // Mesmo lugar em toda sala: a posição da placa em relação ao centro da sala, na planta.
    const centro = planta.SALAS[sala.id]?.centro ?? [0, 0];
    const p = new THREE.Vector3().setFromMatrixPosition(placa.matrixWorld);
    const aqui = [p.x - centro[0], p.y, p.z - centro[1]];
    if (!lugar) lugar = { sala: sala.nome, onde: aqui };
    else if (aqui.some((v, i) => Math.abs(v - lugar.onde[i]) > 0.01)) falhas.push(`a placa da sala "${sala.nome}" fica em outro lugar da sala que a de "${lugar.sala}" (${aqui.map((v) => v.toFixed(2)).join(", ")} contra ${lugar.onde.map((v) => v.toFixed(2)).join(", ")})`);
    // Apoio: do chão (até 0,25 de altura) até a borda de baixo da placa, dentro da largura dela.
    const caixa = new THREE.Box3().setFromObject(placa);
    const apoios = placa.userData.apoios ?? [];
    const apoiada = apoios.length > 0 && apoios.every((a) => a.y0 <= 0.25 && a.y1 >= caixa.min.y - 0.02 && a.x >= caixa.min.x - 0.1 && a.x <= caixa.max.x + 0.1 && Math.abs(a.z - (caixa.min.z + caixa.max.z) / 2) < 0.3);
    if (!apoiada) falhas.push(`a placa da sala "${sala.nome}" não se apoia no chão (userData.apoios do chão até a placa)`);
    // Na tela: nada cruza o quadro da placa.
    const quadro = cantosDe(placa);
    for (const o of desenhadas) {
      if (o === placa) continue;
      if (sobreposicao(quadro, cantosDe(o)) > FOLGA_DE_COBERTURA_PX) falhas.push(`a placa da sala "${sala.nome}" e a placa "${o.userData.rotulo ?? (o.userData.emblema !== undefined ? `marca de ${o.userData.emblema}` : o.name || "sem nome")}" se cobrem na tela`);
    }
    if (!Array.isArray(formas)) continue;
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(placa.matrixWorld);
    if (normal.dot(new THREE.Vector3().subVectors(cam.position, p)) < 0) normal.negate();
    for (const f of formas) {
      if (f.sala === sala.id && f.tipo === "placa") continue;
      if (f.tipo === "caminho") continue;
      if (!cobre(quadro, f)) continue;
      // O cabo corre no chão: a placa pode cobrir o trecho que passa atrás dela, como a parede cobre. Na frente, não.
      if (f.tipo === "cabo" && !f.poli.some(([x, z]) => [f.y0, f.y1].some((y) => normal.dot(new THREE.Vector3(x - p.x, y - p.y, z - p.z)) > 0.01))) continue;
      const deQuem = f.sala ? (f.sala === sala.id ? "da própria sala" : `da sala ${f.sala}`) : "do andar";
      if (["gente", "monitor", "emblema"].includes(f.tipo)) falhas.push(`a placa da sala "${sala.nome}" e ${f.tipo} "${f.nome}" (${deQuem}) se cobrem na tela`);
      else if (f.sala !== sala.id) falhas.push(`a placa da sala "${sala.nome}" e "${f.nome}" (${deQuem}) se cobrem na tela`);
      else if (f.poli.some(([x, z]) => [f.y0, f.y1].some((y) => normal.dot(new THREE.Vector3(x - p.x, y - p.y, z - p.z)) > 0.01))) falhas.push(`"${f.nome}" fica na frente da placa da sala "${sala.nome}" e a cobre`);
    }
  }
  // A placa de cada provedor (`userData.placaDoProvedor` = id), de pé na frente do vão dele: uma por
  // provedor, peça do mundo, apoiada no chão, e nada a cobre na tela (nenhuma outra placa ou sprite, e
  // nenhuma forma que fique na frente dela; as que ficam atrás ela pode cobrir). Os postes dela são formas
  // com `provedor` = id e não contam.
  for (const provedor of dados.provedores) {
    const lista = placasDeProvedor.get(provedor.id) ?? [];
    if (lista.length !== 1) {
      falhas.push(`o provedor "${provedor.nome}" tem ${lista.length} placas de provedor (userData.placaDoProvedor), e deve ter 1`);
      continue;
    }
    const [placa] = lista;
    if (!placa.isMesh || !placa.userData.placaParede || placa.material.depthTest === false) {
      falhas.push(`a placa do provedor "${provedor.nome}" não é peça do mundo (tem de ser placa do kit, com teste de profundidade)`);
      continue;
    }
    const caixa = new THREE.Box3().setFromObject(placa);
    const apoios = placa.userData.apoios ?? [];
    const apoiada = apoios.length > 0 && apoios.every((a) => a.y0 <= 0.25 && a.y1 >= caixa.min.y - 0.02 && a.x >= caixa.min.x - 0.1 && a.x <= caixa.max.x + 0.1 && Math.abs(a.z - (caixa.min.z + caixa.max.z) / 2) < 0.3);
    if (!apoiada) falhas.push(`a placa do provedor "${provedor.nome}" não se apoia no chão (userData.apoios do chão até a placa)`);
    const quadro = cantosDe(placa);
    for (const o of desenhadas) {
      if (o === placa) continue;
      if (sobreposicao(quadro, cantosDe(o)) > FOLGA_DE_COBERTURA_PX) falhas.push(`a placa do provedor "${provedor.nome}" e a placa "${o.userData.rotulo ?? (o.userData.emblema !== undefined ? `marca de ${o.userData.emblema}` : o.name || "sem nome")}" se cobrem na tela`);
    }
    if (!Array.isArray(formas)) continue;
    const p = new THREE.Vector3().setFromMatrixPosition(placa.matrixWorld);
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(placa.matrixWorld);
    if (normal.dot(new THREE.Vector3().subVectors(cam.position, p)) < 0) normal.negate();
    for (const f of formas) {
      if (f.tipo === "placa" && f.provedor === provedor.id) continue;
      if (f.tipo === "caminho") continue;
      if (!cobre(quadro, f)) continue;
      // A bateria e o galão de outro vão são o que se lê dele de longe: a placa não os cobre nem por trás.
      if (["bateria", "galao"].includes(f.tipo) && f.provedor && f.provedor !== provedor.id) {
        falhas.push(`a placa do provedor "${provedor.nome}" cobre na tela "${f.nome}" (do vão de "${dados.provedores.find((q) => q.id === f.provedor)?.nome ?? f.provedor}")`);
        continue;
      }
      const deQuem = f.sala ? `da sala ${f.sala}` : "do andar";
      if (["gente", "monitor", "emblema"].includes(f.tipo)) falhas.push(`a placa do provedor "${provedor.nome}" e ${f.tipo} "${f.nome}" (${deQuem}) se cobrem na tela`);
      else if (f.poli.some(([x, z]) => [f.y0, f.y1].some((y) => normal.dot(new THREE.Vector3(x - p.x, y - p.y, z - p.z)) > 0.01))) falhas.push(`"${f.nome}" (${deQuem}) fica na frente da placa do provedor "${provedor.nome}" e a cobre na tela`);
    }
  }
  // Gente não cobre marca: na tela, nenhuma pessoa cruza a marca de um letreiro.
  for (const e of emblemas) {
    const quadro = cantosDe(e);
    for (const f of (formas ?? []).filter((x) => x.tipo === "gente")) if (cobre(quadro, f)) falhas.push(`"${f.nome}" cobre na tela a marca da sala ${e.userData.emblema}`);
  }
  return falhas;
}

// Distância entre duas cores em sRGB de 0 a 255 por canal (máximo 441). 14 é a folga de arredondamento
// do agrupamento de 16 em 16; a borda suavizada do texto se espalha em tons que não chegam a 4% cada.
const TOLERANCIA_TINTA = 14;
const trio = (cor) => [1, 3, 5].map((i) => parseInt(hex(cor).slice(i, i + 2), 16));
const distancia = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Aceita a cor se ela for uma das tintas (sem misturas: transparência dentro da placa não vale). */
const ehTintaAceita = (cor, tintas) => tintas.some((t) => distancia(t, cor) <= TOLERANCIA_TINTA);

/** Placa desenhada: sprite ou placa de parede do kit (`kit.placaDeParede`). */
const desenhada = (o) => o.isSprite || Boolean(o.isMesh && (o.userData.placaParede || o.userData.emblema !== undefined));

/** Um objeto só aparece se ele e todos os pais estiverem visíveis. */
function visivel(objeto) {
  for (let o = objeto; o; o = o.parent) if (!o.visible) return false;
  const material = objeto.material;
  if (material && (!material.visible || material.opacity < 0.5)) return false;
  const escala = escalaNoMundo(objeto);
  return escala.x > 0.05 && escala.y > 0.05;
}

/** Escala de um sprite somando os pais. (getWorldScale devolve 1 quando a escala é zero.) */
function escalaNoMundo(objeto) {
  const escala = new THREE.Vector3(1, 1, 1);
  for (let o = objeto; o; o = o.parent) escala.multiply(o.scale);
  return escala;
}

/** Onde um conjunto de sprites cai no quadro, em coordenadas de -1 a 1, e se cabe inteiro. */
function caixaNoQuadro(sprites, cam) {
  const nx = (x) => ((x - cam.left) / (cam.right - cam.left)) * 2 - 1;
  const ny = (y) => ((y - cam.bottom) / (cam.top - cam.bottom)) * 2 - 1;
  const caixa = [Infinity, Infinity, -Infinity, -Infinity];
  for (const sprite of sprites) {
    if (!sprite.isSprite) {
      // Placa de parede: os quatro cantos do plano, levados ao quadro.
      sprite.updateWorldMatrix(true, false);
      const posicoes = sprite.geometry.getAttribute("position");
      for (let i = 0; i < posicoes.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(posicoes, i).applyMatrix4(sprite.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
        if (-p.z < cam.near || -p.z > cam.far) caixa[0] = -Infinity;
        caixa[0] = Math.min(caixa[0], nx(p.x));
        caixa[1] = Math.min(caixa[1], ny(p.y));
        caixa[2] = Math.max(caixa[2], nx(p.x));
        caixa[3] = Math.max(caixa[3], ny(p.y));
      }
      continue;
    }
    const centro = sprite.getWorldPosition(new THREE.Vector3()).applyMatrix4(cam.matrixWorldInverse);
    const escala = escalaNoMundo(sprite);
    const x0 = centro.x - sprite.center.x * escala.x;
    const y0 = centro.y - sprite.center.y * escala.y;
    if (-centro.z < cam.near || -centro.z > cam.far) caixa[0] = -Infinity; // atrás da câmera ou além do alcance
    caixa[0] = Math.min(caixa[0], nx(x0));
    caixa[1] = Math.min(caixa[1], ny(y0));
    caixa[2] = Math.max(caixa[2], nx(x0 + escala.x));
    caixa[3] = Math.max(caixa[3], ny(y0 + escala.y));
  }
  return { caixa: caixa.map((v) => +v.toFixed(3)), dentro: caixa[0] >= -1 && caixa[1] >= -1 && caixa[2] <= 1 && caixa[3] <= 1 };
}

/**
 * Cores que ocupam pelo menos 4% dos pixels visíveis de um canvas (em passos de 16 por canal).
 * Visível é alfa de 50% para cima: o canvas devolve a cor da tinta sem o alfa, então fundo
 * translúcido entra na conta com a cor que foi pedida.
 */
function coresDominantes(canvas) {
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  const contagem = new Map();
  let opacos = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    opacos++;
    const chave = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const soma = contagem.get(chave) ?? [0, 0, 0, 0];
    soma[0]++; soma[1] += data[i]; soma[2] += data[i + 1]; soma[3] += data[i + 2];
    contagem.set(chave, soma);
  }
  const cores = [];
  for (const [n, r, g, b] of contagem.values()) {
    if (opacos && n / opacos >= 0.04) cores.push([r, g, b].map((v) => Math.round(v / n)));
  }
  return cores;
}

/** Mede o quadro desenhado: quantas cores distintas e quanto do quadro não é fundo. */
function medirQuadro(renderizador, fundo) {
  const gl = renderizador.getContext();
  const { drawingBufferWidth: l, drawingBufferHeight: a } = gl;
  const pixels = new Uint8Array(l * a * 4);
  gl.readPixels(0, 0, l, a, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const f = new THREE.Color(fundo);
  const [fr, fg, fb] = [0, 2, 4].map((i) => parseInt(f.getHexString().slice(i, i + 2), 16));
  const cores = new Set();
  let foraDoFundo = 0;
  let amostras = 0;
  for (let i = 0; i < pixels.length; i += 4 * 7) {
    amostras++;
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    cores.add((r << 16) | (g << 8) | b);
    if (Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb) > 12) foraDoFundo++;
  }
  return { largura: l, altura: a, coresDistintas: cores.size, fracaoForaDoFundo: +(foraDoFundo / amostras).toFixed(3) };
}

async function principal() {
  const saida = { estilo: nomeDoEstilo, vista: nomeDaVista, dados: nomeDosDados, falhas: [] };
  try {
    const [{ estilo }, dados] = await Promise.all([
      import(`../${nomeDoEstilo}/estilo.js`),
      fetch(new URL(`./dados-${nomeDosDados}.json`, import.meta.url)).then((r) => r.json()),
    ]);
    // A planta acompanha o número de provedores dos dados (mais de três: colunas de vãos a mais).
    const plantaDosDados = planta.plantaPara(dados.provedores.length);
    const vista = plantaDosDados.VISTAS[nomeDaVista];
    if (!vista) throw new Error(`vista desconhecida: ${nomeDaVista}`);
    const canvas = document.getElementById("palco");
    const renderizador = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderizador.setPixelRatio(1);
    // O tamanho do quadro vem da captura (l, a), não da janela: sem janela, o navegador informa
    // uma altura menor que a da imagem que grava, e o quadro sairia esticado.
    const largura = Number(parametros.get("l")) || innerWidth;
    const altura = Number(parametros.get("a")) || innerHeight;
    renderizador.setSize(largura, altura, true);
    renderizador.setClearColor(estilo.fundo);

    const cena = new THREE.Scene();
    const { direcional, ambiente } = estilo.luz;
    const sol = new THREE.DirectionalLight(direcional.cor, direcional.intensidade);
    sol.position.set(...direcional.posicao);
    cena.add(sol, new THREE.AmbientLight(ambiente.cor, ambiente.intensidade));

    // As paletas de camada que valem para estes dados, e o ponto da animação de troca (0 a 1; 1 = terminou).
    const cores = paletas.escolher(estilo.paleta?.camadas, dados);
    const fase = modelos.faseDaTroca(tempo, reduzirMovimento);
    estilo.montar({ THREE, cena, dados, planta: plantaDosDados, kit, marcas, modelos, vista: nomeDaVista, cores, fase });
    const cam = camera(vista, largura / altura);
    cena.updateMatrixWorld(true);
    renderizador.render(cena, cam);

    const depuracao = renderizador.getContext().getExtension("WEBGL_debug_renderer_info");
    Object.assign(saida, conferir({ estilo, cena, renderizador, dados, cam, vista, cores, fase }), {
      fase,
      paletas: cores.indices,
      nome: estilo.nome,
      tema: estilo.tema,
      quadro: medirQuadro(renderizador, estilo.fundo),
      gl: depuracao ? renderizador.getContext().getParameter(depuracao.UNMASKED_RENDERER_WEBGL) : "desconhecido",
    });
    if (saida.quadro.coresDistintas < 12) saida.falhas.push(`quadro quase uniforme: ${saida.quadro.coresDistintas} cores`);
    if (saida.quadro.fracaoForaDoFundo < 0.15) saida.falhas.push(`cena ocupa só ${saida.quadro.fracaoForaDoFundo * 100}% do quadro`);
  } catch (erro) {
    saida.falhas.push(`erro ao montar: ${erro.stack ?? erro}`);
  }
  document.getElementById("conferencia").textContent = JSON.stringify(saida);
  document.title = saida.falhas.length ? "reprovado" : "pronto";
  globalThis.__prova = saida;
}

principal();
