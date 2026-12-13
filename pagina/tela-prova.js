// Página de prova do painel "tela do computador": lista as salas do mundo e abre o painel de cada uma
// contra o servidor (em modo demonstração, conteúdo inventado). Parâmetros:
//   ?sala=<índice ou id>   abre essa sala ao carregar
//   ?tema=light|dark       força o tema (para as capturas)
//   ?foco                  abre por um botão, fecha, e confere que o foco volta ao botão, inclusive quando
//                          o botão foi trocado por outro igual com o painel aberto (a lista redesenhada).
//   ?injecao               monta o painel com conteúdo hostil (<img onerror>, javascript:) e publica em
//                          #conferencia o que achou no DOM: tem de sair tudo como texto.
import { T } from "../nucleo/textos.js";
import { criarTela } from "./tela.js";

const q = new URLSearchParams(location.search);
if (q.get("tema") === "dark" || q.get("tema") === "light") document.documentElement.style.colorScheme = q.get("tema");

const HOSTIL = '<img src=x onerror="document.title=\'pwned\'"> [click](javascript:alert(1)) <script>document.title="pwned"</script>';
function telaHostil() {
  const item = (id, tipo, mais = {}) => ({ id, tipo, estado: "concluido", quando: new Date().toISOString(), ...mais });
  return {
    versao: 1,
    nivel: "conteudo",
    thread: "hostil",
    pedido: { tipo: "pergunta", desde: null, de: null, perguntas: [{ titulo: HOSTIL, texto: HOSTIL, varias: true, opcoes: [{ rotulo: HOSTIL, descricao: "javascript:alert(1)" }] }] },
    tarefas: { legivel: true, total: 1, feitas: 0, fazendo: 1, passos: [{ estado: "fazendo", texto: HOSTIL }] },
    segundoPlano: { subagentes: 0, comandos: 0, outros: 0 },
    turnos: [{ id: "t1", ordem: 1, estado: "andamento", modelo: "m", modeloExecutado: "m", inicio: null, fim: null, atual: true, itens: [
      item("a", "resposta", { texto: `${HOSTIL}\n\n\`\`\`html\n${HOSTIL}\n\`\`\`` }),
      item("b", "ferramenta", { ferramenta: "WebFetch", alvo: "javascript:alert(1)", texto: HOSTIL, saida: HOSTIL }),
      item("c", "outro", { rotulo: "<b>x</b>", texto: HOSTIL }),
    ] }],
    contagens: {},
    itensNaTela: 3,
    itensFora: 0,
    maisAntigos: false,
    sala: { id: "hostil", nome: HOSTIL, estado: "precisa-de-voce", modelo: HOSTIL, modeloNome: HOSTIL, esforco: null, subagentes: { total: 1, ativos: [{ id: "s", nome: HOSTIL, estado: "trabalhando", modelo: null }] } },
  };
}

async function principal() {
  const lista = document.getElementById("salas");
  if (q.has("injecao")) {
    const corpo = JSON.stringify(telaHostil());
    const painel = criarTela({ buscar: async () => new Response(corpo, { status: 200, headers: { "content-type": "application/json" } }) });
    painel.abrir("hostil", { nome: HOSTIL });
    await new Promise((ok) => setTimeout(ok, 300));
    const d = painel.elemento;
    const conferencia = {
      aberta: painel.aberta(),
      imagens: d.querySelectorAll("img").length,
      scripts: d.querySelectorAll("script").length,
      links: d.querySelectorAll("a").length,
      comOn: [...d.querySelectorAll("*")].filter((e) => [...e.attributes].some((a) => a.name.startsWith("on"))).length,
      comStyle: d.querySelectorAll("[style]").length,
      hostilComoTexto: (d.textContent.match(/<img src=x onerror=/g) ?? []).length,
      javascriptComoTexto: (d.textContent.match(/javascript:alert\(1\)/g) ?? []).length,
      titulo: document.title,
      foco: document.activeElement?.className ?? null,
    };
    const pre = document.getElementById("conferencia");
    pre.textContent = JSON.stringify(conferencia);
    pre.hidden = false;
    return;
  }
  if (q.has("foco")) {
    await provaDeFoco();
    return;
  }
  if (q.has("atualizacao")) {
    await provaDeAtualizacao();
    return;
  }
  const mundo = await (await fetch("/mundo")).json();
  const painel = criarTela({ aoFechar: () => {} });
  mundo.salas.forEach((s, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.abrirTela = s.id;
    b.textContent = `${s.nome} · ${T.estado[s.estado] ?? s.estado}`;
    b.addEventListener("click", () => painel.abrir(s.id, { nome: s.nome }));
    const li = document.createElement("li");
    li.append(b);
    lista.append(li);
    if (q.get("sala") === String(i) || q.get("sala") === s.id) queueMicrotask(() => painel.abrir(s.id, { nome: s.nome }));
  });
}
principal();

// ?atualizacao: a segunda leitura traz um item novo no topo e uma tarefa a mais. Quem rolou para ler e
// abriu um turno anterior não pode perder a posição, o foco nem o turno aberto; fechado, nada é pedido.
async function provaDeAtualizacao() {
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const mundo = await (await fetch("/mundo")).json();
  const sala = mundo.salas.find((s) => s.estado === "trabalhando") ?? mundo.salas[0];
  const v1 = await (await fetch(`/tela/${encodeURIComponent(sala.id)}`)).json();
  const v2 = structuredClone(v1);
  v2.turnos[0].itens.unshift({ id: "novo-1", tipo: "comando", estado: "andamento", quando: new Date().toISOString(), alvo: "npm run lint", texto: "$ npm run lint" }, { id: "novo-2", tipo: "resposta", estado: "concluido", quando: new Date().toISOString(), texto: "A new reply.\n\nWith two paragraphs that take some room on the screen." });
  v2.tarefas.passos.push({ estado: "pendente", texto: "One more step" });
  v2.tarefas.total += 1;
  let pedidos = 0;
  let versao = v1;
  const painel = criarTela({ intervaloMs: 300, buscar: async () => (pedidos++, new Response(JSON.stringify(versao), { headers: { "content-type": "application/json" } })) });
  painel.abrir(sala.id, { nome: sala.nome });
  await espera(200);
  const tela = painel.elemento.querySelector(".tl-tela");
  const focoNaAbertura = document.activeElement === tela;
  const detalhe = painel.elemento.querySelector(".tl-turno");
  detalhe.open = true;
  const resumoDoTurno = detalhe.querySelector("summary");
  resumoDoTurno.focus();
  tela.scrollTop = 0;
  // Rola até o turno anterior ficar no alto da tela, como quem foi ler.
  tela.scrollTop = detalhe.getBoundingClientRect().top - tela.getBoundingClientRect().top - 20;
  const rolagemAntes = tela.scrollTop;
  const yAntes = detalhe.getBoundingClientRect().top;
  versao = v2;
  await espera(700);
  const novoNaTela = Boolean(painel.elemento.querySelector('[data-chave="item-novo-1"]'));
  const mesmoDetalhe = painel.elemento.querySelector(`[data-chave="${CSS.escape(detalhe.dataset.chave)}"]`);
  const resultado = {
    focoNaAbertura,
    novoNaTela,
    rolagemAntes,
    rolagemDepois: tela.scrollTop,
    deslocamento: Math.round(mesmoDetalhe.getBoundingClientRect().top - yAntes),
    detalheAberto: mesmoDetalhe.open,
    focoNoMesmoTurno: document.activeElement?.closest("[data-chave]")?.dataset.chave === detalhe.dataset.chave,
  };
  painel.fechar();
  const pedidosAoFechar = pedidos;
  await espera(1200);
  resultado.pedidosDepoisDeFechar = pedidos - pedidosAoFechar;
  resultado.fechado = !painel.aberta();
  const pre = document.getElementById("conferencia");
  pre.textContent = JSON.stringify(resultado);
  pre.hidden = false;
}

// ?foco: quem abriu recebe o foco de volta ao fechar; se a lista foi redesenhada com o painel aberto, o
// botão novo da mesma sala recebe.
async function provaDeFoco() {
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // O evento "close" do diálogo pode chegar depois de alguns quadros: espera por ele, com prazo.
  const esperarFechar = async (n) => {
    for (let k = 0; k < 100 && fechadas.length < n; k++) await espera(20);
    await espera(300);
  };
  const mundo = await (await fetch("/mundo")).json();
  const [a, b] = mundo.salas;
  const lista = document.getElementById("salas");
  const fechadas = [];
  const painel = criarTela({ aoFechar: (id) => fechadas.push(id) });
  const botao = (s) => {
    const el = document.createElement("button");
    el.type = "button";
    el.dataset.abrirTela = s.id;
    el.textContent = s.nome;
    el.addEventListener("click", () => painel.abrir(s.id, { nome: s.nome }));
    const li = document.createElement("li");
    li.append(el);
    return { li, el };
  };
  const ba = botao(a);
  const bb = botao(b);
  lista.replaceChildren(ba.li, bb.li);
  ba.el.focus();
  ba.el.click();
  await espera(300);
  const focoDentro = painel.elemento.contains(document.activeElement);
  painel.fechar();
  await esperarFechar(1);
  const r = { focoDentro, voltouAoMesmo: document.activeElement === ba.el };
  bb.el.focus();
  bb.el.click();
  await espera(300);
  // A lista é redesenhada com o painel aberto: o botão que abriu some e vem outro igual.
  const novo = botao(b);
  lista.replaceChildren(botao(a).li, novo.li);
  painel.fechar();
  await esperarFechar(2);
  r.voltouAoNovo = document.activeElement === novo.el;
  r.focoFinal = document.activeElement === document.body ? "body" : (document.activeElement?.className || document.activeElement?.tagName);
  r.aoFechar = fechadas;
  r.esperado = [a.id, b.id];
  const pre = document.getElementById("conferencia");
  pre.textContent = JSON.stringify(r);
  pre.hidden = false;
}
