// Legendas presas ao mundo, em pixels CSS. A lista lateral oferece os mesmos
// estados e ações pelo teclado. Nenhum texto recebido é interpretado como HTML.
import { Vector3 } from "three";
import { threadLink } from "./archive.js";
import { capabilitiesFor, historyCount, isSessionView, sessionCount } from "/nucleo/tools.js";
import { harnessOf, toolNames } from "./world-signals.js";
import { T, percentual } from "/nucleo/textos.js";
import { janelaComPeriodo, nomeDaJanela, requestDestination, voltaEmTexto } from "/nucleo/texto.js";
import { compararUso, escopoDaJanela, nomeDoCentro, otherReports, outputSummary } from "/nucleo/uso.js";
import { emblema, marcaDoProvedor } from "/base/identidades.js";
import { modeloDaSala } from "/base/modelos.js";

const prioridade = { "precisa-de-voce": 75, erro: 70, trabalhando: 54 };
const unir = (...partes) => partes.filter(Boolean).join(" · ");
const limitar = (v, min, max) => Math.max(min, Math.min(v, max));
const junta = (a, b) => a.x < b.x + b.l + 5 && b.x < a.x + a.l + 5 && a.y < b.y + b.a + 5 && b.y < a.y + a.a + 5;
const no = (tag, classe, texto) => {
  const el = document.createElement(tag);
  el.className = classe;
  if (texto) el.textContent = texto;
  return el;
};

function acao(s) {
  if (s.estado === "precisa-de-voce") return T.pedido[s.pedido] || T.estado[s.estado];
  if (s.semUso) return s.semUso.volta || T.semUso;
  return T.sensor.ferramenta[s.ferramenta?.tipo] || T.estado[s.estado];
}

// Durante a rotação a câmera muda a cada quadro. Conservar as tentativas
// já ordenadas pela distância evita recriar e ordenar centenas de pontos.
const alturas = [0, -12, 12, -24, 24, -40, 40, -57, 57, -77, 77, -100, 100, -124, 124];
const deslocamentos = (xs, ys) => ys.flatMap((dy) => xs.map((dx) => ({ dx, dy })))
  .sort((a, b) => a.dx ** 2 + a.dy ** 2 - b.dx ** 2 - b.dy ** 2);
const posicoes = {
  fixa: [{ dx: 0, dy: 0 }],
  curta: deslocamentos([0], [0, -12, 12, -26, 26]),
  request: deslocamentos([0, -34, 34, -57, 57, -86, 86, -116, 116, -145, 145], [0, -18, -37, -58, -80, -104, -130]),
  below: deslocamentos([0, -34, 34, -57, 57, -86, 86, -116, 116], [0, 18, 42, 66]),
  centros: deslocamentos([0, 22, -22, 45, -45, 64, -64, 86, -86], alturas),
  aberta: deslocamentos([0], alturas),
  predio: deslocamentos([0, -18, 18, -36, 36, -54, 54], alturas),
  elo: deslocamentos([0, -27, 27, -52, 52, -77, 77, -110, 110], alturas),
};

// Uma palavra só identifica um prédio se não estiver em nenhum outro nome.
// A câmera passa por muitos ângulos sem precisar refazer esta comparação.
function nomesCurtos(predios) {
  const nomes = new Map(), repeticoes = new Map();
  for (const { predio: p } of predios.values()) {
    const partes = p.nome.trim().split(/[\s_./-]+/u).filter((n) => n.length >= 3);
    nomes.set(p.id, partes);
    for (const termo of new Set(partes.map((n) => n.toLowerCase()))) {
      repeticoes.set(termo, (repeticoes.get(termo) ?? 0) + 1);
    }
  }
  return new Map([...nomes].map(([id, partes]) => [id, partes.find((n) => repeticoes.get(n.toLowerCase()) === 1)]));
}

// Deitado, use primeiro o lado oposto ao rack. Em um prédio com vários
// andares, a barra do piso reduz a altura livre. Se o painel esbarrar no
// controle da câmera, experimente o outro lado e o espaço junto ao controle.
function painelLateral(c, item, l, a, bloqueios) {
  const larguraPadrao = Math.max(Math.min(236, Math.floor(l * .395)), item.quadro.larguraEmpilhada);
  const ordem = c.x > l / 2 ? ["e", "d"] : ["d", "e"];
  const opcoes = ordem.map((lado) => ({ lado, largura: larguraPadrao }));
  const controle = bloqueios.find((b) => b.x === 0 && b.y + b.a === a);
  if (controle) {
    const livre = l - controle.l - 19; // 8 de borda, 6 de ponta e 5 de folga
    if (livre >= 190 && livre < larguraPadrao) opcoes.push({ lado: "d", largura: livre });
  }
  for (const { lado, largura } of opcoes) {
    if (largura < item.quadro.larguraEmpilhada || largura < item.ladoMinimo) continue;
    const empilhar = largura < item.quadro.larguraEmLinha;
    const altura = item.a + (empilhar ? item.quadro.linhas.length * item.quadro.acrescimo : 0);
    if (altura + 16 > a) continue;
    const x = lado === "e" ? 8 : l - largura - 8;
    if (lado === "e" ? x + largura >= c.x : x <= c.x) continue;
    const y = limitar(Math.round(c.y - altura / 2), 8, a - altura - 8);
    // A ponta sai pelo lado. A margem inferior adicional só existe
    // nos letreiros que flutuam acima do objeto.
    const caixa = { x: x - 6, y, l: largura + 12, a: altura };
    if (bloqueios.some((r) => junta(caixa, r))) continue;
    bloqueios.push(caixa);
    return { ...c, ...item, x, y, l: largura, a: altura, lado, empilhar, ponta: limitar(Math.round(c.y - y), 12, altura - 12) };
  }
}

// Clip the row's centreline against the viewport before picking the anchor.
// A phone can show an entire cabinet while the row's centre is offscreen.
function visibleRow(bounds, project, axes, width, height, clearance = 0) {
  const { min, max } = bounds;
  const z = (min.z + max.z) / 2;
  const top = max.y + .32 + clearance;
  const start = project(min.x, top, z), end = project(max.x, top, z);
  const depth = axes.px * axes.acima.y * (max.y - min.y + .64 + clearance);
  let first = 0, last = 1;
  for (const [a, b, low, high] of [[start.x, end.x, 0, width], [start.y, end.y, -depth, height]]) {
    if (Math.max(a, b) < low || Math.min(a, b) > high) return null;
    if (a === b) continue;
    const t0 = (low - a) / (b - a), t1 = (high - a) / (b - a);
    first = Math.max(first, Math.min(t0, t1));
    last = Math.min(last, Math.max(t0, t1));
  }
  if (first >= last) return null;
  const t = (first + last) / 2;
  const x = start.x + t * (end.x - start.x), y = start.y + t * (end.y - start.y);
  return { x, y: Math.round(y), bottom: Math.round(y + depth) };
}

// Try the cabinet roof first, then the edges of neighbouring cards and the
// space below the row. Working in CSS pixels keeps a label within reach even
// when there isn't room for it directly above the rack at the top of the view.
function placeRack(c, item, width, height, blocked, targets) {
  const { l, a } = item;
  const left = Math.round(c.x - l / 2);
  const above = c.y - a - 7, below = c.bottom + 7;
  const columns = [limitar(left, 7, width - l - 7)];
  const rows = [Math.max(7, above), below];
  // Carry the old offset with the physical row, subject to the same full
  // collision checks as every new placement. A plain screen-space lerp
  // could cross a neighbour, obscure the row, or detach its click target.
  const last = c.previous;
  const retain = last && last.l === l && last.a === a;
  if (retain) {
    columns.push(left + last.dx);
    rows.push((last.under ? below : above) + last.dy);
  }
  for (const b of [...blocked, ...targets]) {
    if (b.x > c.x + l || b.x + b.l < c.x - l || b.y > below + a + 116 || b.y + b.a < above - 116) continue;
    columns.push(b.x - l - 7, b.x + b.l + 7);
    // A card below the row points up. Include its tip when clearing the
    // preceding obstacle, just as we do for a card placed above it.
    const after = b.y + b.a + 7;
    rows.push(b.y - a - 13, after + (after >= below - 6 ? 6 : 0));
  }
  let best, cost = Infinity;
  for (const top of rows) {
    const y = Math.round(top), under = y >= below - 1;
    if (y < 5 || y + a + 6 > height - 4 || (!under && y + a > c.y + 12)) continue;
    const dy = Math.abs(y - (under ? below : above));
    if (dy > Math.min(116, a + 44)) continue;
    for (const start of columns) {
      const x = Math.round(start);
      if (x < 5 || x + l > width - 5 || Math.abs(x - left) > l / 2 + 30) continue;
      const travel = retain ? Math.abs(x - left - last.dx) + Math.abs(y - (under ? below : above) - last.dy) : 0;
      const score = dy + Math.abs(left - x) * .48 + (under ? 68 : 0) +
        (retain && last.under !== under ? 88 : 0) + Math.min(68, travel * .74);
      if (score >= cost) continue;
      const box = { x, y: under ? y - 6 : y, l, a: a + 6 };
      if (blocked.some((b) => junta(b, box)) || targets.some((b) => junta(b, box))) continue;
      const tip = limitar(Math.round(c.x - x), 12, l - 12);
      best = { box, x, y, ponta: tip, baseX: Math.round(c.x), ancora: under ? c.bottom : c.y,
        under, anchorY: c.y, dx: x - left, dy: y - (under ? below : above) };
      cost = score;
    }
  }
  if (!best) return null;
  blocked.push(best.box);
  return { ...c, ...item, ...best, lateral: true };
}

/** Escolhe a posição menos afastada do objeto. As colisões consideram também
 * o espaço do controle da câmera e a ponta que liga o letreiro à sua base. */
function dispor(candidatos, l, a, bloqueios, acessos = []) {
  const visiveis = [];
  candidatos.sort((a, b) => b.prioridade - a.prioridade ||
    (a.tipo === "rack" && b.tipo === "rack"
      ? (a.previous?.order ?? Infinity) - (b.previous?.order ?? Infinity) || a.y - b.y
      : a.distancia - (a.previous ? .07 : 0) - b.distancia + (b.previous ? .07 : 0)));
  for (const c of candidatos) {
    for (let item of c.opcoes) {
      if (c.bottom != null) {
        const card = placeRack(c, item, l, a, bloqueios, acessos);
        if (!card) continue;
        visiveis.push(card);
        break;
      }
      if (item.quadro && a < 390 && l > 400 && l > a * 1.31) {
        const painel = painelLateral(c, item, l, a, bloqueios);
        if (painel) {
          visiveis.push(painel);
          break;
        }
      }
      if (item.quadro && item.l < item.quadro.larguraEmLinha) {
        item = { ...item, empilhar: true, a: item.a + item.quadro.linhas.length * item.quadro.acrescimo };
      }
      if (c.focusPin) {
        // Prefer the physical row and its clear space above or below.
        // The general placer remains available for very short screens.
        const card = placeRack({ ...c, ...c.focusPin }, item, l, a, bloqueios, acessos);
        if (card) {
          visiveis.push(card);
          break;
        }
      }
      const cx = limitar(Math.round(c.x - item.l / 2), 6, l - item.l - 6);
      let lugares = item.below ? posicoes.below : c.tipo === "pedido" ? posicoes.request : item.fixo ? posicoes.fixa : item.elo || item.lateral ? posicoes.elo
        : c.tipo === "centros" ? posicoes.centros : c.tipo === "predio" ? posicoes.predio
        : item.aberto ? posicoes.aberta : posicoes.curta;
      if ((c.tipo === "pedido" || c.tipo === "archive" || c.tipo === "sala") && c.y < item.a + 13) {
        lugares = [{ dx: 0, dy: item.a + 13 - c.y }, ...lugares];
      }
      if (item.quadro && c.y < item.a + 13 && (c.y > item.a * .57 || !item.detalhe))
        lugares = [{ dx: 0, dy: item.a + 13 - c.y }, ...lugares];
      // A sign that moved sideways to miss a neighbour keeps that position
      // while it fits. An offset from a different label size is never reused.
      const prior = c.previous;
      if (prior && prior.l === item.l && prior.a === item.a && prior.below === item.below &&
          (prior.dx || prior.dy) && lugares.length > 1) lugares = [prior, ...lugares];
      let achou = false;
      for (const { dx, dy } of lugares) {
        const x = cx + dx, y = Math.round((item.below ? c.ancora + 9 : c.y - item.a - 7) + dy);
        if (x < 4 || x + item.l > l - 4 || !item.elo && !item.lateral && (c.x < x + 3 || c.x > x + item.l - 3)) continue;
        const b = { x, y: item.below ? y - 6 : y, l: item.l, a: item.a + 6 };
        if (c.tipo === "centros") {
          // Em tela estreita a ponta pode ficar acima do letreiro. Reservar
          // espaço para a haste e manter o destino do toque desimpedido.
          if (b.y - 8 < c.ancora && b.y + item.a + 6 > c.ancora) continue;
        }
        if (!item.quadro && acessos.some((r) => junta(b, r))) continue;
        if (c.tipo === "fala" && y + b.a > c.y + 2) continue;
        // Não cobrir a interrupção nem a cancela com a sua própria legenda.
        if (c.tipo === "ponte" && c.ancora > y - 7 && c.ancora < y + b.a + 7 &&
          c.x > x - 7 && c.x < x + b.l + 7) continue;
        if (b.y < 5 || b.y + b.a > a - 3 || bloqueios.some((r) => junta(b, r))) continue;
        bloqueios.push(b);
        visiveis.push({ ...c, ...item, dx, dy, x, y, anchorY: c.y, baseX: Math.round(c.x), ponta: limitar(Math.round(c.x - x), 10, item.l - 10) });
        achou = true;
        break;
      }
      if (achou) break;
    }
  }
  return visiveis;
}

// Primeiro, garantir espaço para cada nome e cada vínculo. Depois,
// expandir cada letreiro onde couber sem expulsar outro prédio do mapa.
function disporCampus(candidatos, l, a, bloqueios) {
  const minimos = candidatos.map((c) => ({ ...c, opcoes: [c.opcoes.at(-1)] }));
  let alvos = dispor(minimos, l, a, [...bloqueios]);
  if (alvos.length < minimos.length) {
    // Em retrato e paisagem há ângulos em que vários telhados alinham.
    // Só nesse caso, ligar o nome a seu prédio também na diagonal.
    for (const c of minimos) if (c.tipo === "predio") c.opcoes[0] = { ...c.opcoes[0], lateral: true };
    const alternativos = dispor(minimos, l, a, [...bloqueios]);
    if (alternativos.length > alvos.length) alvos = alternativos;
  }
  const porChave = new Map(candidatos.map((c) => [c.chave, c]));
  const ocupados = alvos.map(({ x, y, l, a }) => ({ x, y, l, a: a + 6 }));
  for (const [i, reservado] of alvos.entries()) {
    const c = porChave.get(reservado.chave);
    if (c.opcoes.length === 1) continue;
    const deslocamento = (b) => Math.abs(b.y + b.a + 7 - c.y);
    // Se a ficha inteira só cabe longe do prédio, experimentar também a
    // linha de contagens antes de desistir de todo o detalhe.
    for (const opcao of c.opcoes.slice(0, -1)) {
      const outros = [...bloqueios, ...ocupados.filter((_, j) => j !== i)];
      const [melhor] = dispor([{ ...c, opcoes: [opcao] }], l, a, outros);
      if (!melhor || !melhor.aberto && deslocamento(melhor) > deslocamento(reservado) + 26) continue;
      alvos[i] = melhor;
      ocupados[i] = outros.at(-1);
      break;
    }
  }
  return alvos;
}

// Em foco, mostrar também os limites de sessão, semana etc. do mesmo
// grupo. O grupo é a unidade da bateria, cada janela tem sua própria barra.
// Mantemos as colunas na mesma ordem entre grupos, mesmo que o mais perto
// de acabar seja semanal em um grupo e de sessão no outro.
function quadroDoRack(fonte, p, agora, largura, escala, maximo, labelWidth) {
  const simultaneos = fonte?.p.cota?.outras?.length;
  const grupos = (fonte?.grupos ?? []).filter((g) => g.atual);
  const linhas = [], ordem = ["sessao", "dia", "semana", "mes", "outra"];
  let quantas = 0;
  for (const g of grupos) {
    const conta = simultaneos && T.uso.conta(g.atual.indiceConta + 1);
    const nome = unir(conta, g.grupo);
    const atuais = g.janelas.filter((j) => !j.vencida && j.anteriorEm == null);
    quantas += atuais.length;
    const janela = (j) => {
      const { prazo } = escopoDaJanela(j);
      return prazo || T.janelaDeCota[j.tipo] || nomeDaJanela(j);
    };
    const par = atuais.length === 2 && janela(atuais[0]) !== janela(atuais[1])
      && atuais.every((j) => janela(j).length <= 10);
    if (par) atuais.sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo));
    const medidas = atuais.map((j, i) => {
      const rotulo = nome && j.tipo === "outra" && !escopoDaJanela(j).prazo ? null : janela(j);
      const repetida = atuais.length > 1 && atuais.some((outra) => outra !== j && janela(outra) === janela(j));
      return {
        limite: !par && !conta && !repetida && escopoDaJanela(j).prazo
          ? nomeDaJanela(j) : unir(!par && nome, rotulo, repetida && T.uso.janela(i + 1)) || nomeDaJanela(j),
        livre: 1 - j.usado, usado: j.usado,
      };
    });
    if (par) linhas.push({ nome, medidas });
    else for (const medida of medidas) linhas.push({ medidas: [medida] });
  }
  const visiveis = linhas.slice(0, 3);
  const omitidas = quantas - visiveis.reduce((n, l) => n + l.medidas.length, 0);
  const credito = !simultaneos && p.creditos != null ? T.creditosDeReset(p.creditos) : null;
  const volta = quantas === 1 && voltaEmTexto(grupos[0].atual.voltaEm, agora);
  const rodape = unir(credito, volta, omitidas && T.uso.maisLimites(omitidas));
  // Se nem duas colunas com o saldo embaixo couberem (por exemplo,
  // >99.99% em fonte dupla), conservar a ordem em linhas individuais.
  const valorDe = (m) => largura(T.uso.livre(percentual(m.livre)));
  const legiveis = visiveis.flatMap((linha) => {
    if (linha.medidas.length < 2 || linha.medidas.every((m) =>
      35 + 2 * Math.max(largura(m.limite), valorDe(m)) <= maximo)) return [linha];
    return linha.medidas.map((medida, i) => ({ nome: i === 0 && linha.nome, medidas: [medida] }));
  });
  // Período e percentual são indivisíveis. Reservar também a altura
  // da segunda linha quando a preferência tipográfica aumenta.
  let larguraEmLinha = 0, larguraEmpilhada = 0, wrappedRows = 0;
  for (const { medidas } of legiveis) {
    const n = medidas.length, margem = 22 + 13 * (n - 1);
    for (const m of medidas) {
      const nome = labelWidth(m.limite), valor = valorDe(m);
      // A provider's model group and period can exceed an entire phone
      // column. Reserve a second line for that label, never for its number.
      if (n === 1 && nome + margem > maximo) {
        m.wrapLabel = true;
        wrappedRows++;
      }
      larguraEmLinha = Math.max(larguraEmLinha, margem + (nome + 6 + valor) * n);
      larguraEmpilhada = Math.max(larguraEmpilhada, margem + Math.max(nome, valor) * n);
    }
  }
  const larguraComUso = legiveis.reduce((maior, { medidas }) => Math.max(maior, ...medidas.map((m) =>
    38 + labelWidth(m.limite) + largura(T.uso.usado(percentual(m.usado))) + largura(T.uso.livre(percentual(m.livre))))), 0);
  const saldo = Math.ceil(30 * escala), complemento = Math.ceil(20 * escala);
  const altura = legiveis.reduce((n, l) => n + saldo + (l.nome ? complemento : 0), 0) + (rodape ? complemento : 0);
  const acrescimo = Math.ceil(16 * escala);
  const pares = visiveis.length > 1 && visiveis.every((g) => g.nome && g.medidas.length === 2
    && g.medidas.every((m, i) => m.limite === visiveis[0].medidas[i].limite)) ? visiveis : null;
  const labelHeight = wrappedRows * acrescimo;
  return { linhas: legiveis, pares, rodape, larguraEmLinha, larguraEmpilhada, larguraComUso,
    altura: altura + labelHeight, labelHeight, acrescimo };
}

// Em telas baixas, usar o mesmo cabeçalho de períodos para todas as
// contas que têm exatamente o mesmo par, sem misturar os seus saldos.
function condensar(quadro, maximo, largura) {
  const { linhas, acrescimo: linha } = quadro;
  const rodape = quadro.rodape ? linha + 5 : 0;
  const saldo = linha + 9;
  if (quadro.pares) {
    const pares = quadro.pares;
    const colunas = [0, 1].map((i) => Math.max(largura(pares[0].medidas[i].limite),
      ...pares.map((g) => largura(percentual(g.medidas[i].livre) + "%"))));
    const nome = Math.max(...pares.map((g) => largura(g.nome)));
    const aberta = 22 + 24 + nome + colunas[0] + colunas[1];
    const estreita = aberta > maximo;
    const minima = estreita ? 22 + Math.max(nome, 12 + 2 * Math.max(...colunas)) : aberta;
    if (minima <= maximo) return { ...quadro, linhas: pares, tabela: true, estreita,
      larguraEmLinha: minima, larguraEmpilhada: minima,
      altura: rodape + linha + pares.length * (saldo + (estreita ? linha + 3 : 0)) };
  }
  const altura = linhas.reduce((n, g) => n + saldo + (g.nome ? linha + 3 : 0), rodape);
  return { ...quadro, altura: altura + quadro.labelHeight };
}

function tabelaDeSaldos({ linhas, estreita }) {
  const grade = no("div", "sinal-tabela");
  if (estreita) grade.classList.add("sinal-tabela-curta");
  else grade.append(no("span", ""));
  for (const m of linhas[0].medidas) grade.append(no("span", "sinal-periodo", m.limite));
  for (const grupo of linhas) {
    grade.append(no("b", "sinal-grupo", grupo.nome));
    for (const m of grupo.medidas) grade.append(medidor(m, { coluna: true }));
  }
  return grade;
}

function balanceLabel(saldo) {
  return saldo.limite ?? (saldo.nome && !saldo.janela.includes(saldo.nome) ? unir(saldo.nome, saldo.janela) : saldo.janela);
}

function medidor(saldo, { mostrarUso = false, coluna = false } = {}) {
  const linha = no("div", "sinal-saldo");
  const trilho = no("span", "sinal-trilho");
  const carga = no("i", "");
  carga.style.width = saldo.livre * 100 + "%";
  trilho.append(carga);
  linha.dataset.baixo = String(saldo.livre <= 0.2);
  if (saldo.wrapLabel) linha.classList.add("wrap-label");
  if (!coluna) linha.append(no("span", "sinal-limite", balanceLabel(saldo)));
  if (mostrarUso) linha.append(no("span", "sinal-gasto", T.uso.usado(percentual(saldo.usado))));
  const valor = percentual(saldo.livre);
  linha.append(no("strong", "", coluna ? valor + "%" : T.uso.livre(valor)), trilho);
  return linha;
}

function preencher(el, item) {
  const faixa = no("div", "sinal-linha");
  if (item.tipo === "ponte") {
    const elo = no("span", "sinal-elo");
    elo.dataset.quebrada = String(item.quebrada);
    faixa.append(elo);
  } else if (item.tipo === "archive") faixa.append(no("span", "archive-box"));
  else if (item.estado) {
    const sinal = no("span", "estado");
    sinal.dataset.estado = item.estado;
    faixa.append(sinal);
    const badge = item.marca && emblema(item.marca);
    if (badge) faixa.append(badge);
  } else if (item.tipo === "rack" || item.tipo === "centros") faixa.append(emblema(item.marca) ?? no("span", "uso-icone"));
  else if (item.tipo === "predio" && !item.semSimbolo) faixa.append(no("span", "sinal-casa"));
  if (item.texto) faixa.append(no("b", "", item.texto));
  if (item.extra) faixa.append(no("strong", "", item.extra));
  el.replaceChildren(faixa);
  if (item.detalhe) el.append(no("span", "sinal-detalhe", item.detalhe));
  if (item.contagem) {
    const resumo = no("div", "sinal-contagem");
    for (const [estado, total] of item.contagem) {
      const forma = no("i", "estado");
      forma.dataset.estado = estado;
      const dado = no("span", "");
      dado.append(forma, no("strong", "", String(total)));
      resumo.append(dado);
    }
    el.append(resumo);
  }
  for (const saldo of item.saldos ?? []) el.append(medidor(saldo));
  if (!item.quadro) return;
  const cabeUso = item.l >= item.quadro.larguraComUso && item.quadro.linhas.every((g) => g.medidas.length === 1);
  if (item.quadro.tabela) el.append(tabelaDeSaldos(item.quadro));
  else for (const grupo of item.quadro.linhas) {
    if (grupo.nome) el.append(no("b", "sinal-grupo", grupo.nome));
    const linha = no("div", "sinal-dupla");
    for (const saldo of grupo.medidas) {
      linha.append(medidor(saldo, { mostrarUso: cabeUso }));
    }
    el.append(linha);
  }
  if (item.quadro.rodape) el.append(no("span", "sinal-credito", item.quadro.rodape));
}

export function criarSinalizacao(canvas, pedirQuadro) {
  const mundo = canvas.closest(".mundo");
  if (!mundo) return null;
  const mapa = no("div", "sinais");
  mapa.setAttribute("aria-hidden", "true");
  // Uma só linha vetorial por prédio, atrás de todas as etiquetas.
  const fios = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const caminhos = document.createElementNS(fios.namespaceURI, "path");
  fios.append(caminhos);
  mapa.append(fios);
  mundo.append(mapa);
  const ponto = new Vector3();
  const medidor = document.createElement("canvas").getContext("2d");
  // Mesma fonte do CSS. Medir uma vez por frase evita trabalho extra
  // durante a órbita, mesmo que o mesmo título apareça em vários níveis.
  const medidas = new Map();
  // A limit uses regular 13px type while a sign uses semibold 14px.
  // Measuring both as headings can force a needless second row in landscape.
  const limitMeter = document.createElement("canvas").getContext("2d");
  const labelWidth = (text) => largura(text, limitMeter);
  let escala = 1, telaAnterior;
  // No celular o canvas pode conservar as duas dimensões ao aumentar
  // a letra do navegador. Só medir de novo quando 1em realmente muda.
  const regua = no("span", "regua-em");
  mapa.append(regua);
  const observador = new ResizeObserver(([entrada]) => {
    const tamanho = entrada.contentRect.width;
    if (!telaAnterior || !tamanho || Math.abs(tamanho - escala * 14) < .02) return;
    telaAnterior = ultimaVista = null;
    pedirQuadro();
  });
  observador.observe(regua);
  function calibrar() {
    const fonte = getComputedStyle(mapa);
    const tamanho = parseFloat(fonte.fontSize);
    escala = tamanho / 14;
    medidor.font = `650 ${tamanho}px ${fonte.fontFamily}`;
    limitMeter.font = `400 ${13 * escala}px ${fonte.fontFamily}`;
    medidas.clear();
  }
  function largura(texto, meter = medidor) {
    if (!texto) return 0;
    const key = meter === medidor ? texto : "\0" + texto;
    if (medidas.has(key)) return medidas.get(key);
    const px = Math.ceil(meter.measureText(texto).width);
    if (medidas.size >= 768) medidas.clear();
    medidas.set(key, px);
    return px;
  }
  const itens = new Map();
  const levels = new Map(), lastPlaces = new Map();
  let layoutKey;
  // A pinch ends with tiny reversals around its final scale. Enter and
  // leave a level on different sides of the threshold to prevent flashing.
  function atScale(key, scale, threshold) {
    const last = levels.get(key);
    const active = scale >= threshold * (last == null ? 1 : last ? .968 : 1.032);
    levels.set(key, active);
    return active;
  }
  let abreviados, fonteDosNomes, ambienteDoResumo, resumoDoAmbiente, reports;
  const externalRequests = new Set();
  const connectors = new Map(), recentTools = new Map();
  let alvos = [], objects = [], anterior, ultimaCamera, ultimaVista, mundoLido, trabalho, ativos, roomById;
  function atualizar(v, cam, eixos, noMundo, linhasDaPlaca, estreito, mapUsage = null) {
    const c = v.campus;
    const dados = c.mostrado ? c.dados : v.dados;
    const selected = c.mostrado && v.vista === "predio" && v.foco?.nivel === "campus" ? v.predioEmFoco : null;
    const versao = [v.versaoDaCamera, v.semArranjo, v.atual, v.rack?.provedor, v.rack?.marcar, c.mostrado, c.focoDeFachada, v.vista, v.foco?.id, selected, mapUsage].join("|");
    if (dados === anterior && versao === ultimaVista && mundoLido === v.mundoInteiro) return;
    if (mundoLido !== v.mundoInteiro && v.mundoInteiro) {
      mundoLido = v.mundoInteiro;
      roomById = new Map(mundoLido.salas.map((s) => [s.id, s]));
      const catalog = new Map(mundoLido.provedores.map(p => [p.id,p]));
      connectors.clear();
      recentTools.clear();
      externalRequests.clear();
      for (const s of mundoLido.salas) {
        const p = catalog.get(s.provedor);
        const harness = harnessOf(s,p,mundoLido.modo);
        if (harness || p) connectors.set(s.id, {
          nome: harness || nomeDoCentro(p),
          marca: marcaDoProvedor(harness ? { nome: harness } : p),
          instance: harness && p?.nome !== harness ? p?.nome : null,
        });
        if (s.pedido && threadLink(requestDestination(s))) externalRequests.add(s.id);
        if (s.observed?.length) recentTools.set(s.id, toolNames(s.observed)[0]);
      }
      resumoDoAmbiente = null;
      reports = null;
      ativos = new Map(mundoLido.salas.map((s) => [s.id, s.subagentes.ativos]));
    }
    // A atividade tanto no letreiro da ala como nos racks usa o mesmo
    // ambiente. Um catálogo compartilhado pode servir a mais de um prédio.
    if (!c.mostrado && dados && mundoLido && (!resumoDoAmbiente || ambienteDoResumo !== dados.ambiente.id)) {
      ambienteDoResumo = dados.ambiente.id;
      resumoDoAmbiente = compararUso(mundoLido, { ambiente: ambienteDoResumo });
      trabalho = new Map(resumoDoAmbiente.linhas.map((l) => [l.p.id, l]));
      reports ??= compararUso(mundoLido).medidas;
      for (const row of trabalho.values()) {
        if (!row.atual) row.alternative = otherReports(row.p, reports)[0];
      }
    }
    anterior = dados;
    ultimaVista = versao;
    const l = canvas.clientWidth, a = canvas.clientHeight;
    if (telaAnterior !== l + "/" + a) {
      telaAnterior = l + "/" + a;
      calibrar();
    }
    const context = [l, a, escala, c.mostrado, v.projeto, v.vista, v.rack?.provedor, v.rack?.marcar].join("|");
    if (context !== layoutKey) {
      levels.clear();
      lastPlaces.clear();
      layoutKey = context;
    }
    const px = eixos.px;
    const candidatos = [], acessos = [], protectedAreas = [];
    objects = [];
    const project = (x, y, z) => {
      ponto.set(x, y, z).project(cam);
      return { x: l * (1 + ponto.x) / 2, y: a * (1 - ponto.y) / 2 };
    };
    function propor(tipo, id, pos, peso, opcoes, modelo, ancora, title, focusPin) {
      ponto.set(...pos).project(cam);
      if (Math.abs(ponto.x) > 1 || Math.abs(ponto.y) > 1.03 || Math.abs(ponto.z) > 1) return;
      candidatos.push({ chave: tipo + "-" + id, tipo, id, modelo, title,
        x: l * (1 + ponto.x) / 2, y: a * (1 - ponto.y) / 2, distancia: ponto.x ** 2 + ponto.y ** 2,
        prioridade: peso, opcoes, ancora, focusPin });
    }
    function etiqueta(texto, { estado, extra, detalhe, saldos, teto = 206, fixa = false, minimo = 0, semSimbolo = false, destaque = false, marca } = {}) {
      // Margens, pictograma, indicação de clique e contador são
      // indivisíveis. Apenas o título e a linha secundária podem dobrar.
      const bordas = (semSimbolo ? 40 : 66) + (marca ? 22 : 0) + Math.max(0, Math.ceil(8 * (escala - 1))) + (extra ? largura(extra) + 8 : 0);
      const natural = destaque ? Math.ceil(largura(texto) * 15 / 14) + bordas + 4 : largura(texto) + bordas;
      const secundaria = largura(detalhe) + 24;
      const larguraFinal = Math.min(Math.round(teto * escala), Math.max(minimo, natural, secundaria), l - 14);
      const quebra = natural > larguraFinal && !semSimbolo;
      const complemento = secundaria > larguraFinal && !!detalhe;
      const altura = (quebra ? 48 : 30) + (detalhe ? complemento ? 36 : 19 : 0)
        + (saldos?.length ?? 0) * 30 + (destaque ? 5 : 0);
      return { texto, estado, detalhe, extra, saldos, marca, fixo: fixa, quebra, complemento, semSimbolo,
        l: larguraFinal, a: Math.ceil(altura * escala) };
    }
    if (c.mostrado) {
      // O mesmo alvo e a mesma letra no enquadre inicial e durante o
      // giro. Sem o arranjo, restam as placas físicas nas posições brutas.
      const relativo = v.zoom / (c.zoomDaPlaca || v.zoom);
      const distantMap = atScale("buildings", relativo, .72);
      const projetar = !v.semArranjo;
      const denso = estreito && c.predios.size > 3;
      if (denso && fonteDosNomes !== dados) {
        abreviados = nomesCurtos(c.predios);
        fonteDosNomes = dados;
      }
      for (const { placa, predio: p, corpo } of c.predios.values()) {
        const presente = !c.focoDeFachada || c.focoDeFachada === p.id;
        placa.visible = presente && !projetar;
        if (!presente || !projetar) continue;
        const [ax, az] = noMundo(p.ancora);
        // Ancoragem no ponto mais alto da silhueta, não no centro do telhado.
        const x = ax + (corpo.x0 + corpo.x1) / 2, z = az + (corpo.z0 + corpo.z1) / 2;
        const { acima } = eixos;
        const margem = (Math.abs(acima.x) * (corpo.x1 - corpo.x0) + Math.abs(acima.z) * (corpo.z1 - corpo.z0)) / 2;
        const y = (corpo.topo ?? corpo.altura + 0.55) + margem / acima.y;
        // Na rotação, a placa fixa deixa lugar ao mesmo balanço que a
        // fachada apresenta. Em tela estreita, alerta vem antes do andar.
        const detalhe = mapUsage === p.id ? unir(!estreito && (p.lidas ? T.campus.empty : T.campus.naoLidas), T.usoDoCentro)
          : !estreito ? linhasDaPlaca(p)[0] : !p.alcancavel ? T.campus.fora(null)
          : p.alarme ? T.campus.alarme[p.alarme] : linhasDaPlaca(p, true)[0];
        const contagem = ["precisa-de-voce", "erro", "trabalhando", "concluido"]
          .filter((e) => p.contagem[e] > 0).map((e) => [e, p.contagem[e]]);
        const minimo = 13 + contagem.reduce((n, [, total]) => n + 24 + largura(String(total)), 0);
        const nome = p.nome;
        const opcoes = [];
        const compacto = denso && p.id !== v.foco?.id && !p.local && distantMap;
        if (contagem.length && minimo < l - 14 && !compacto) {
          const completa = etiqueta(nome, { detalhe, minimo, teto: Math.max(minimo, estreito ? 181 : 308) });
          opcoes.push({ ...completa, a: completa.a + Math.ceil(20 * escala), contagem });
          if (detalhe) {
            const resumo = etiqueta(nome, { minimo, teto: Math.max(162, minimo) });
            opcoes.push({ ...resumo, a: resumo.a + Math.ceil(20 * escala), contagem });
          }
        }
        if (!compacto || !p.alcancavel) {
          const sign = etiqueta(nome, { detalhe, teto: estreito ? 172 : 308 });
          if (mapUsage === p.id) sign.aberto = sign.lateral = true;
          opcoes.push(sign);
          if (denso && mapUsage === p.id) {
            const compact = etiqueta(abreviados.get(p.id) ?? nome, { detalhe: T.usoDoCentro, semSimbolo: true, teto: 140 });
            opcoes.push({ ...compact, aberto: true, lateral: true });
          }
        }
        const principal = contagem[0];
        opcoes.push(etiqueta(nome, {
          teto: 139, estado: principal?.[0], extra: principal ? String(principal[1]) : null,
        }));
        if (denso) {
          // Reservar uma placa para cada prédio antes de expandir os
          // resumos. Um nome curto só vale quando distingue o destino.
          opcoes.push(etiqueta(abreviados.get(p.id) ?? nome, { teto: Math.min(110, Math.floor(l / 3) - 9), semSimbolo: true }));
        }
        if (mapUsage === p.id) for (const item of opcoes) item.action = T.usoDoCentro;
        ponto.set(x, corpo.altura + .75, z).project(cam);
        const ancora = Math.round(a * (1 - ponto.y) / 2);
        propor("predio", p.id, [x, y, z], p.id === v.foco?.id ? 120 : p.local ? 100 : 75, opcoes, null, ancora);
      }
      for (const { placa, pontos, ponte, altura } of c.pontes.values()) {
        placa.visible = !projetar && !c.focoDeFachada;
        if (!projetar || c.focoDeFachada || pontos.length < 2) continue;
        let comprimento = 0, meio;
        for (let i = 1; i < pontos.length; i++) {
          const [x, z] = pontos[i - 1], [X, Z] = pontos[i];
          const d = Math.hypot(x - X, z - Z);
          if (d > comprimento) {
            comprimento = d;
            meio = noMundo([(x + X) / 2, (z + Z) / 2]);
          }
        }
        if (!meio) continue;
        const destination = c.predios.get(ponte.para)?.predio.nome;
        const detail = placa.userData.rotulo;
        const title = unir(destination, detail);
        const opcoes = [];
        if (!estreito || c.pontes.size < 3 || !distantMap) {
          opcoes.push(etiqueta(destination, { detalhe: detail, teto: estreito ? 206 : 328 }));
          opcoes.push(etiqueta(destination, { teto: estreito ? 160 : 216 }));
        }
        opcoes.push({ elo: true, l: 32, a: 32 });
        for (const item of opcoes) {
          item.quebrada = ponte.quebrada;
          if (ponte.para === mapUsage) item.action = T.usoDoCentro;
        }
        const deck = pontos.map((pos) => {
          const [x, z] = noMundo(pos);
          return project(x, altura + .28, z);
        });
        for (let i = 1; i < deck.length; i++) {
          objects.push({ tipo: "ponte", id: ponte.id, title, action: opcoes[0].action, from: deck[i - 1], to: deck[i], radius: Math.max(8, .68 * px) });
        }
        // At close zoom the bridge can cover the screen with both ends out
        // of view. The walkway itself remains a target even without a badge.
        const anchor = project(meio[0], altura + 1, meio[1]);
        propor("ponte", ponte.id, [meio[0], altura + 3.55, meio[1]], 12, opcoes, null, Math.round(anchor.y), title);
      }
    } else if (v.dados && v.planta) {
      const detalhe = atScale("detail", px, 39);
      const compacto = !atScale("status", px, 13);
      // At overview scale, keep attention on requests and active work. Let
      // room names appear as their floor space grows, also at large text sizes.
      const sparse = v.dados.salas.length <= 2 && atScale("sparse", px, 8);
      const allNames = sparse || atScale("names", px, (estreito || v.dados.salas.length > 9 ? 32 : 23) * Math.min(1.45, escala));
      const source = dados.sessionFloor && !capabilitiesFor(mundoLido).usage ? dados.ambiente.nome : null;
      const sourceMark = source && marcaDoProvedor({ nome: source });
      // Keep a real path to the floor and the monitor underneath every
      // overview sign. A card for one room must never open its neighbour.
      const reserve = (pos, radius) => {
        const { x, y } = project(...pos);
        if (x >= 0 && x < l && y >= 0 && y < a) {
          acessos.push({ x: x - radius, y: y - radius, l: 2 * radius, a: 2 * radius });
        }
      };
      for (const s of v.dados.salas) {
        const r = v.salas.get(s.id);
        const actor = r?.atores.get(s.id);
        const emFoco = v.atual === s.id && v.vista === "sala";
        const urgente = s.estado === "precisa-de-voce" || s.estado === "erro";
        const peso = emFoco ? 116 : prioridade[s.estado] || 10;
        const [x, z] = v.planta.SALAS[s.id].centro;
        if (!detalhe) {
          reserve([x, .25, z], Math.min(6, .3 * px));
          if (r?.monitor) reserve(r.monitor.centro, Math.min(15, px * .7));
        }
        const estado = s.estado, sinal = { estado, l: 26, a: 26, fixo: true };
        const title = roomById.get(s.id)?.nome || s.nome;
        if (allNames || emFoco || prioridade[estado]) {
          const pos = [x, .25, z + 3.2];
          const model = detalhe || emFoco ? modeloDaSala(dados, s) : null;
          const connector = connectors.get(s.id);
          const name = connector?.nome || source;
          const marca = connector ? connector.marca : sourceMark;
          const room = roomById.get(s.id);
          const recent = recentTools.get(s.id);
          const live = !mundoLido.disconnected && room?.processing !== false && (urgente || s.ferramenta);
          const activity = live ? acao(s) : recent ? "Seen " + recent : null;
          const modelLabel = model && unir(model.nome, model.esforco?.informado && model.esforco.curto);
          const teto = emFoco ? 330 : detalhe ? 266 : 213;
          const details = unir(name, activity, modelLabel);
          const subtitle = largura(details) + 24 <= Math.min(teto * escala, l - 14) ? details :
            unir(name, emFoco && live && actor?.ator ? modelLabel : activity || modelLabel);
          const placa = etiqueta(title, { estado, marca, detalhe: subtitle, teto, destaque: v.atual === s.id });
          const options = [];
          if (!compacto || emFoco || urgente || sparse) {
            if (sparse) placa.lateral = true;
            options.push(placa);
            if (subtitle) options.push(etiqueta(title, { estado, marca, teto, destaque: v.atual === s.id }));
          }
          options.push(sinal);
          propor("sala", s.id, pos, peso, options, null, null,
            unir(title, details, connector?.instance, source !== name && source));
        }
        if (!actor?.ator || !(emFoco || (detalhe && (urgente || estado === "trabalhando")))) continue;
        const quantidade = ativos?.get(s.id) ?? s.subagentes;
        const extra = detalhe && quantidade > 0 ? "+" + quantidade : null;
        const topo = actor.geo?.caixa.max.y ?? 2.6;
        const position = [actor.ator.x, topo + .16, actor.ator.z];
        const tool = emFoco && s.pedido && T.sensor.ferramenta[s.ferramenta?.tipo];
        const status = mundoLido.modo === "projects" && estado === "parado" ? "Saved" : acao(s);
        const speech = etiqueta(unir(status, tool && tool !== status && tool), { estado, extra, teto: emFoco ? 268 : 178, fixa: !emFoco });
        speech.lateral = emFoco;
        const options = [speech];
        // Keep the selected action readable before falling back to an icon.
        if (emFoco && extra) options.push({ ...etiqueta(status, { estado, teto: 178 }), lateral: true });
        options.push(sinal);
        propor("fala", s.id, position, peso + 6, options, null,
          emFoco ? Math.round(project(...position).y) : null, unir(status, title));
      }

      // Waiting people can belong to another floor. Anchor a single control
      // to each person in screen pixels instead of rotating text on the ground.
      const desk = v.filaDoAndar?.desk;
      if (desk) {
        const at = project(...desk.pos);
        const w = Math.max(2, desk.width) * px;
        protectedAreas.push({ x: at.x - w / 2, y: at.y - desk.height * px / 2, l: w, a: 3.5 * px });
      }
      for (const q of v.filaDoAndar?.entradas ?? []) {
        const [x, y, z] = q.pos;
        const from = project(x, .2, z), to = project(x, y - .4, z);
        protectedAreas.push({ x: to.x - px, y: to.y, l: 2 * px, a: from.y - to.y + px * .5 });
        const label = T.pedido[q.type] ?? T.pedidoDesconhecido;
        const title = unir(label, roomById.get(q.sala)?.nome ?? q.title, q.floor);
        objects.push({ tipo: "pedido", id: q.sala, title, from, to, radius: Math.max(9, .73 * px) });
        const estado = "precisa-de-voce";
        const options = [];
        if (atScale("request-details", px, 26)) options.push(etiqueta(label, {
          estado, detalhe: unir(roomById.get(q.sala)?.nome ?? q.title, q.floor), teto: estreito ? 196 : 252,
        }));
        if (atScale("requests", px, 17)) options.push(etiqueta(label, { estado, teto: 150 }));
        options.push({ estado, l: 28, a: 28 });
        // A short queue sits on the open side of the desk at overview zoom.
        // Detail cards point to each head as the feet move out of view.
        const below = !detalhe && from.y + 63 < a;
        for (const option of options) {
          option.lateral = true;
          option.below = below;
        }
        propor("pedido", q.sala, below ? [x, .2, z] : q.pos, 102, options, null,
          Math.round(below ? from.y + px * .55 : to.y), title);
      }
      if (v.arquivo.total && v.arquivo.footprint) {
        const { x0, x1, z0, z1, fundo } = v.arquivo.footprint;
        const history = isSessionView(v.mundoInteiro);
        const title = history ? historyCount(v.arquivo.total) : T.campus.arquivoDoAndar(v.arquivo.total);
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        const mid = project(cx, 0, cz);
        const corners = [[x0,z0],[x1,z0],[x1,z1],[x0,z1]].map(([x,z]) => project(x, 0, z));
        const bottom = project(cx, -fundo, cz);
        objects.push({ tipo: "archive", id: v.projeto, title, corners, depth: bottom.y - mid.y });
        const options = [];
        if (atScale("archive", px, 10)) options.push({ ...etiqueta(history ? "History" : T.archiveShort(v.arquivo.total), { teto: 192 }), lateral: true });
        options.push({ l: 30, a: 30 });
        propor("archive", v.projeto, [cx, .5, cz], 95, options, null, Math.round(mid.y), title);
      }
      // À distância, um único letreiro para a ala. De perto, a placa
      // específica de cada vão permanece clicável, inclusive por trás.
      const rackPrincipal = v.rack?.marcar && dados.provedores.findIndex((p) => p.id === v.rack.provedor);
      const alvo = Number.isInteger(rackPrincipal) && v.planta.VAGAS[rackPrincipal]?.centro;
      if (alvo) ponto.set(alvo[0], 1.28, alvo[1]).project(cam);
      const isolar = alvo && Math.abs(ponto.x) < .52 && Math.abs(ponto.y) < .52 && estreito && v.zoom < 5;
      const resumir = !isolar && !atScale("racks", px, 31) && dados.provedores.length > 1;
      if (resumir) {
        // A ala é deste ambiente, mesmo quando a lista compara todas as
        // máquinas. Não somar percentuais nem chamar uma falta de leitura de 0.
        const [x, z] = v.planta.DATA_CENTER.centro;
        const ambiente = dados.ambiente.id;
        const n = resumoDoAmbiente?.totalEmCurso;
        const linha = unir(dados.ambiente.nome, n == null ? null : T.uso.atividade(n));
        const opcoes = [etiqueta(T.centros)];
        if (linha && !compacto) opcoes.unshift(etiqueta(T.centros, { detalhe: linha, teto: 212 }));
        ponto.set(x, 3.35, z).project(cam);
        propor("centros", ambiente, [x, 4.1, z], 62, opcoes, null, Math.round(a * (1 - ponto.y) / 2));
      }
      for (const [i, p] of dados.provedores.entries()) {
        const vaga = v.planta.VAGAS[i];
        if (!vaga || resumir) continue;
        const [x, z] = vaga.centro;
        const foco = i === rackPrincipal;
        if (!foco && isolar && !v.rackBounds.has(p.id)) continue;
        const selecionado = p.modelos.find((m) => m.id === p.selecionado);
        const fonte = trabalho?.get(p.id);
        const alternative = fonte?.alternative;
        const balances = alternative ? alternative.grupos.filter((g) => g.atual).map((g) => ({
          janela: janelaComPeriodo(g.atual), livre: 1 - g.atual.usado,
        })) : p.saldos ?? [];
        const varios = balances.length > 1;
        const output = selecionado && fonte ? outputSummary(fonte.tarefas.filter((t) => t.modelo === selecionado.id)) : p.output;
        const operacao = output?.total > 0 ? unir(T.uso.atividade(output.total), T.uso.speed(output))
          : fonte?.mapped ? sessionCount(fonte.mapped) + " on map" : T.estadoDoProvedor[p.estado];
        const rotulo = unir(selecionado?.nome, operacao);
        const ler = detalhe || (foco && v.zoom < 5);
        if (eixos.placas && (!ler || !foco)) continue;
        const pos = [x, foco ? 2.63 : 2.94, z - 0.68];
        const titulo = p.nome;
        const opcoes = [];
        if (ler && (!eixos.placas || varios || foco)) {
          const saldos = balances.slice(0, 3);
          // Keep this building’s work in the heading. The source above the
          // bars names the machine that actually reported those limits.
          const activity = alternative && output?.total ? T.uso.speed(output) || T.uso.atividade(output.total) : null;
          const texto = alternative ? T.uso.reportedBy(alternative.maquina.nome)
            : saldos.length || dados.sessionFloor ? rotulo : mundoLido.loadingLinked ? T.checkingLinked
            : unir(rotulo, p.aguardando ? T.aguardandoCota : T.usoNaoInformado);
          if (foco && fonte && !dados.sessionFloor) {
            const minimo = Math.ceil(326 * escala);
            const disponivel = Math.min(minimo, l - 14);
            const quadro = quadroDoRack(alternative ?? fonte, alternative ? {} : p, mundoLido.agora, largura, escala, disponivel, labelWidth);
            // Reserve the measured width for both numbers on roomy maps.
            // Never expand a phone card for an optional column or a long account name.
            const both = quadro.linhas.every((g) => g.medidas.length === 1)
              && quadro.larguraComUso <= Math.min(l * .46, Math.floor(432 * escala));
            const painel = etiqueta(titulo, { detalhe: texto, extra: activity,
              minimo: both ? Math.max(minimo, quadro.larguraComUso) : minimo, teto: both ? 432 : 360 });
            opcoes.push({ ...painel, quadro, ladoMinimo: largura(texto) + 22, a: painel.a + quadro.altura });
            if (!alternative && escala > 1 && quadro.linhas.length) {
              const menor = condensar(quadro, disponivel, largura);
              // The compact table already shows percentages. A short column
              // heading leaves room for both groups above the camera bar.
              let curto = etiqueta(titulo, { extra: menor.tabela ? T.uso.restante : null, minimo, teto: 360 });
              if (menor.tabela && curto.quebra) curto = etiqueta(titulo, { extra: T.uso.restanteCurto, minimo, teto: 360 });
              const cabecalho = Math.ceil((curto.quebra ? 35 : 18) * escala) + 10;
              opcoes.push({ ...curto, quadro: menor, denso: true, ladoMinimo: largura(titulo) + largura(curto.extra) + 68, a: cabecalho + menor.altura });
            }
          }
          const outras = balances.length - saldos.length;
          const rowWidth = Math.max(0, ...saldos.map((s) =>
            Math.ceil(largura(balanceLabel(s)) * 13 / 14) + largura(T.uso.livre(percentual(s.livre))) + 30));
          const card = etiqueta(titulo, { detalhe: texto, saldos, extra: outras > 0 ? "+" + T.uso.grupos(outras) : activity,
            minimo: Math.max(Math.ceil((varios ? 184 : 154) * escala), rowWidth), teto: 340 });
          if (card.l < rowWidth) {
            card.empilhar = true;
            card.a += Math.ceil(16 * escala) * saldos.length;
          }
          opcoes.push(card);
        }
        if (detalhe && eixos.placas && rotulo) opcoes.push(etiqueta(selecionado?.nome || titulo, { extra: operacao, teto: 235 }));
        const extra = varios ? T.uso.grupos(balances.length)
          : p.cota != null ? T.uso.livre(percentual(p.cota)) : null;
        if (!compacto && extra) opcoes.push(etiqueta(titulo, { extra, teto: 216 }));
        opcoes.push(etiqueta(titulo, { teto: 164 }));
        if (!foco) opcoes.push({ l: 32, a: 32 });
        const marca = marcaDoProvedor(p);
        for (const o of opcoes) o.marca = marca;
        const bounds = v.rackBounds.get(p.id);
        const pin = bounds && visibleRow(bounds, project, eixos, l, a, p.output?.total ? 1.14 : 0);
        if (foco || !bounds) {
          propor("rack", p.id, pos, foco ? 145 : 80, opcoes, p.selecionado, null, titulo, pin);
          if (pin && p.output?.total) {
            const height = eixos.acima.y * px * 1.55;
            acessos.push({ x: pin.x - px * .48, y: pin.y + 10, l: px * .96, a: Math.max(0, height - 10) });
          }
          continue;
        }
        if (!pin) continue;
        acessos.push({ x: pin.x - 8, y: (pin.bottom + pin.y) / 2 - 8, l: 16, a: 16 });
        candidatos.push({ chave: "rack-" + p.id, tipo: "rack", id: p.id, modelo: p.selecionado,
          ...pin, prioridade: 80, title: titulo, opcoes });
      }
    }
    const fim = eixos.controles ? [{ x: 0, y: a - eixos.controles.a, ...eixos.controles }] : [];
    for (const label of candidatos) {
      const previous = lastPlaces.get(label.chave);
      if (previous && Math.abs(label.x - previous.x) + Math.abs(label.y - previous.y) < 34) label.previous = previous;
    }
    lastPlaces.clear();
    alvos = c.mostrado ? disporCampus(candidatos, l, a, fim) : dispor(candidatos, l, a, fim.concat(protectedAreas), acessos);
    const presentes = new Set();
    const hastes = [];
    for (const item of alvos) {
      presentes.add(item.chave);
      if (item.dx != null) {
        const { dx, dy, l, a, under, below, baseX, anchorY } = item;
        lastPlaces.set(item.chave, { dx, dy, l, a, under, below, x: baseX, y: anchorY, order: presentes.size });
      }
      let el = itens.get(item.chave);
      if (!el) {
        el = no("div", "sinal");
        el.dataset.tipo = item.tipo;
        mapa.append(el);
        itens.set(item.chave, el);
      }
      const chave = JSON.stringify([item.texto, item.marca, item.detalhe, item.estado, item.extra, item.contagem, item.saldos, item.quadro, item.quadro && item.l, item.elo, item.quebrada, item.semSimbolo]);
      if (chave !== el._conteudo) {
        preencher(el, item);
        el._conteudo = chave;
      }
      if (item.ancora != null) {
        const acima = item.ancora < item.y;
        const origem = acima ? item.y : item.y + item.a;
        if (el.dataset.acima !== String(acima)) el.dataset.acima = String(acima);
        if (acima || item.ancora > origem + 7 || item.lateral) {
          hastes.push(`M${item.x + item.ponta} ${origem}L${item.baseX} ${item.ancora}`);
        }
      }
      const active = String(item.tipo === "predio" ? item.id === selected
        : item.tipo === "ponte" ? c.pontes.get(item.id)?.ponte.para === selected
        : item.tipo === "rack" ? !!v.rack?.marcar && item.id === v.rack.provedor
        : (item.tipo === "sala" || item.tipo === "fala") && item.id === v.atual);
      if (el.dataset.ativo !== active) el.dataset.ativo = active;
      if (el.dataset.lado !== (item.lado || "")) el.dataset.lado = item.lado || "";
      el.toggleAttribute("data-empilhar", !!item.empilhar);
      el.toggleAttribute("data-denso", !!item.denso);
      if (el.dataset.icone !== String(!item.texto)) el.dataset.icone = String(!item.texto);
      el.toggleAttribute("data-acao", !!item.texto);
      el.toggleAttribute("data-external", item.estado === "precisa-de-voce" && externalRequests.has(item.id));
      el.toggleAttribute("data-quebra", !!item.quebra);
      el.toggleAttribute("data-complemento", !!item.complemento);
      const bounds = item.l + "/" + item.a;
      if (el._size !== bounds) {
        el.style.width = item.l + "px";
        el.style.height = item.a + "px";
        el._size = bounds;
      }
      if (el._tip !== item.ponta) {
        el.style.setProperty("--ponta", item.ponta + "px");
        el._tip = item.ponta;
      }
      el.style.transform = "translate(" + item.x + "px," + item.y + "px)";
    }
    if (realce && (!presentes.has(realce) || ultimaCamera !== v.versaoDaCamera)) limparRealce();
    ultimaCamera = v.versaoDaCamera;
    if (hastes.length) {
      const path = hastes.join("");
      if (caminhos.getAttribute("d") !== path) caminhos.setAttribute("d", path);
    }
    else if (caminhos.hasAttribute("d")) caminhos.removeAttribute("d");
    for (const [id, el] of itens) if (!presentes.has(id)) {
      el.remove();
      itens.delete(id);
    }
  }
  // No toque, aceitar a vizinhança de um ícone pequeno. Uma caixa que
  // contenha o dedo ganha sempre. Nas margens, vence a mais próxima.
  function alvo(x, y, toque = false) {
    const r = canvas.getBoundingClientRect();
    x -= r.left;
    y -= r.top;
    let proximo, melhor = Infinity;
    for (const k of alvos) {
      const dx = Math.max(0, k.x - x, x - k.x - k.l);
      const dy = Math.max(0, k.y - y, y - k.y - k.a);
      if (!dx && !dy) return k;
      // A wrapped speech bubble still needs the same finger tolerance at
      // the edge. A direct hit on any sign always beats this margin.
      const edge = k.tipo === "fala" ? 5 : 0;
      if (!toque || dx > Math.max(edge, (44 - k.l) / 2) || dy > Math.max(edge, (44 - k.a) / 2)) continue;
      const d = dx * dx + dy * dy;
      if (d < melhor) { proximo = k; melhor = d; }
    }
    if (proximo) return proximo;

    // Projected shapes share the camera revision with their labels. No
    // per-move scene traversal, readPixels or raycast through thousands of faces.
    let hit;
    for (const o of objects) {
      if (o.corners) {
        // Vertical cross section of the opening and shelves in isometric view.
        let top = Infinity, bottom = -Infinity;
        for (let i = 0; i < 4; i++) {
          const a = o.corners[i], b = o.corners[(i + 1) % 4];
          if (x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x) || a.x === b.x) continue;
          const sy = a.y + (b.y - a.y) * ((x - a.x) / (b.x - a.x));
          top = Math.min(top, sy);
          bottom = Math.max(bottom, sy);
        }
        if (y >= top && y <= bottom + o.depth) hit ??= o;
        continue;
      }
      const u = o.to.x - o.from.x, v = o.to.y - o.from.y;
      const t = limitar(((x - o.from.x) * u + (y - o.from.y) * v) / (u * u + v * v || 1), 0, 1);
      const d = (x - o.from.x - t * u) ** 2 + (y - o.from.y - t * v) ** 2;
      if (d < melhor && d <= Math.max(toque ? 20 : 0, o.radius) ** 2) {
        hit = o;
        melhor = d;
      }
    }
    if (hit) return { ...hit, chave: hit.tipo + "-" + hit.id };
  }

  let realce;
  function limparRealce() {
    if (!realce) return;
    itens.get(realce)?.removeAttribute("data-realce");
    canvas.removeAttribute("data-sobre-sinal");
    canvas.removeAttribute("title");
    realce = null;
  }
  function apontar(e) {
    if (e.buttons || e.pointerType === "touch") return limparRealce();
    const item = alvo(e.clientX, e.clientY);
    const id = item?.chave;
    if (id === realce) return;
    limparRealce();
    if (!id) return;
    realce = id;
    itens.get(id)?.setAttribute("data-realce", "");
    canvas.setAttribute("data-sobre-sinal", "");
    const kind = item.estado === "precisa-de-voce" ? "pedido" : item.tipo;
    const title = item.title || unir(item.texto, item.detalhe);
    canvas.title = kind === "pedido" && externalRequests.has(item.id) ? T.abrirConversa(title) : unir(item.action || T.acaoDoMapa[kind], item.action ? item.title || item.texto : title);
  }
  canvas.addEventListener("pointermove", apontar);
  canvas.addEventListener("pointerleave", limparRealce);
  canvas.addEventListener("pointerdown", limparRealce);
  return {
    atualizar, alvo,
    // Para as provas: a textura escondida sob a etiqueta não mede a
    // leitura de perto. Medir a fonte e a caixa realmente pintada no DOM.
    leituraDaSala(sala) {
      const el = itens.get("sala-" + sala);
      if (!el || !el.isConnected) return [];
      const tela = canvas.getBoundingClientRect();
      const placa = el.getBoundingClientRect();
      const cabe = placa.left >= tela.left && placa.right <= tela.right && placa.top >= tela.top && placa.bottom <= tela.bottom
        && getComputedStyle(el).visibility === "visible" && parseFloat(getComputedStyle(el).opacity) === 1;
      return [["sinal", ".estado"], ["nome", "b"], ["detalhe", ".sinal-detalhe"]].flatMap(([linha, seletor]) => {
        const no = el.querySelector(seletor);
        if (!no) return [];
        const r = no.getBoundingClientRect();
        const sinal = linha === "sinal";
        const cap = sinal ? r.width : parseFloat(getComputedStyle(no).fontSize);
        const range = document.createRange();
        range.selectNodeContents(no);
        const caixas = sinal ? [r] : [...range.getClientRects()];
        const medido = caixas.length ? Math.min(...caixas.map((q) => q.height)) : 0;
        const dentro = cabe && no.scrollHeight <= no.clientHeight + 1 && no.scrollWidth <= no.clientWidth + 1
          && caixas.every((q) => q.left >= placa.left && q.right <= placa.right && q.top >= placa.top && q.bottom <= placa.bottom);
        return [{ sala, origem: "html", nivel: "perto", linha, texto: no.textContent, cap, medido, dentro }];
      });
    },
    requests() {
      return alvos.filter((k) => k.tipo === "pedido").map((k) => ({
        texto: k.title, caixa: [k.x, k.y - (k.below ? 6 : 0), k.x + k.l, k.y + k.a + (k.below ? 0 : 6)],
      }));
    },
    caixa(tipo, id) {
      const b = alvos.find((a) => a.tipo === tipo && a.id === id);
      return b && [b.x, b.y, b.x + b.l, b.y + b.a + 6];
    },
    placa(id) {
      const b = alvos.find((a) => a.tipo === "rack" && a.id === id);
      return b && { x: b.x + b.l / 2, y: b.y + b.a / 2 };
    },
    fechar() {
      observador.disconnect();
      limparRealce();
      canvas.removeEventListener("pointermove", apontar);
      canvas.removeEventListener("pointerleave", limparRealce);
      canvas.removeEventListener("pointerdown", limparRealce);
      mapa.remove();
    },
  };
}
