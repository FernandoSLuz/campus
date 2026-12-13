// A tela do computador no modo demonstração: conteúdo inventado, coerente com a sala (estado, modelo,
// subagentes, pedido), sempre no nível "conteudo" porque os dados são falsos. A mesma sala dá sempre
// a mesma tela. Textos em inglês; nenhum nome de pessoa, empresa ou produto além dos modelos.
//
// Recebe a sala do mundo já composto, então não precisa de nada do gerador: `telaDemo(sala, { agora })`.

const HORA = 3600 * 1000;
const MIN = 60 * 1000;

function sorteio(texto) {
  let a = 2166136261;
  for (const c of String(texto)) a = Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slug = (nome) => String(nome).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "task";
const arquivo = (nome, r) => {
  const base = slug(nome).split("-")[0];
  return [`src/${base}/index.ts`, `src/${base}/${base}.test.ts`, `docs/${base}.md`, `src/lib/${base}-utils.ts`][Math.floor(r() * 4)];
};

function passosDe(nome) {
  const s = slug(nome).replace(/-/g, " ");
  return [`Read the current ${s} code`, `Write a failing test for ${s}`, `Change the ${s} logic`, "Run the whole test suite", "Update the docs", "Write the summary for the user"];
}

/**
 * @param sala  uma sala do mundo (id, nome, estado, modelo, provedor, pedido, tela, estagiarios)
 * @param opcoes { agora }: o relógio do mundo, para as horas dos itens
 */
export function telaDemo(sala, { agora = Date.now() } = {}) {
  const r = sorteio(sala.id);
  const nome = sala.nome ?? sala.id;
  const alvo = arquivo(nome, r);
  const teste = alvo.replace(/(\.test)?\.ts$/, ".test.ts");
  const iso = (t) => new Date(t).toISOString();
  const estado = sala.estado;
  const vivo = estado === "trabalhando" || estado === "precisa-de-voce";
  let relogio = agora - (vivo ? 4 * MIN : 40 * MIN);
  let n = 0;
  const novo = (tipo, campos, estadoDoItem = "concluido") => {
    relogio += Math.round((10 + r() * 40) * 1000);
    n += 1;
    return { id: `${sala.id}-i${String(n).padStart(3, "0")}`, tipo, estado: estadoDoItem, quando: iso(relogio), ...campos };
  };

  // Turnos anteriores: curtos, já concluídos.
  const anteriores = [];
  const quantosAntes = 1 + Math.floor(r() * 2);
  for (let k = quantosAntes; k >= 1; k--) {
    relogio = agora - (k + 1) * HORA;
    const inicio = relogio;
    const itens = [
      novo("usuario", { texto: k === quantosAntes ? `Let's start on "${nome}". Look around the code first and tell me what you find.` : "Looks good. Keep going with the next step." }),
      novo("raciocinio", { titulo: "Thinking", texto: "I should find where this lives before changing anything." }),
      novo("busca", { alvo: slug(nome).split("-")[0], texto: `${alvo}\n${teste}` }),
      novo("ferramenta", { ferramenta: "Read", alvo, texto: JSON.stringify({ file_path: alvo }, null, 2) }),
      novo("resposta", { texto: `I read \`${alvo}\`. The logic is in one function of about 80 lines, with no tests yet.\n\nNext I will add a test that shows the current behavior.` }),
    ];
    anteriores.push({ id: `${sala.id}-t${k}`, ordem: 10 - k, estado: "concluido", modelo: sala.modelo, modeloExecutado: sala.modelo, inicio: iso(inicio), fim: iso(relogio), atual: false, itens: itens.reverse() });
  }

  // O turno atual.
  relogio = agora - (vivo ? 6 * MIN : 50 * MIN);
  const inicio = relogio;
  const atual = [
    novo("usuario", { texto: `Now change the ${slug(nome).replace(/-/g, " ")} logic so the new test passes. Keep the public API the same.` }),
    novo("raciocinio", { titulo: "Thinking", texto: "Plan: update the task list, make the edit, then run the tests." }),
    novo("tarefas", {}),
    novo("ferramenta", { ferramenta: "Read", alvo: teste, texto: JSON.stringify({ file_path: teste }, null, 2) }),
    novo("edicao", { alvo, texto: `@@ -12,7 +12,9 @@\n-export function run(input) {\n-  return input;\n+export function run(input, options = {}) {\n+  const limit = options.limit ?? 50;\n+  return input.slice(0, limit);\n }` }),
    novo("comando", { alvo: "npm test -- --run", texto: "$ npm test -- --run\n\n  ✓ keeps the public API (4 ms)\n  ✓ respects the limit (2 ms)\n\nTests: 2 passed, 2 total" }),
  ];
  if (sala.tela) atual.push(novo("ferramenta", { ferramenta: sala.tela.tipo === "aparelho" ? "mcp__t3-code__device_open" : "mcp__t3-code__preview_open", alvo: sala.tela.tipo === "aparelho" ? "Test phone" : "http://127.0.0.1:5173/", texto: JSON.stringify({ url: "http://127.0.0.1:5173/" }, null, 2) }));
  if ((sala.estagiarios ?? []).length) atual.push(novo("subagente", { alvo: sala.estagiarios[0].nome, texto: `Delegated: ${sala.estagiarios[0].nome}` }, "andamento"));
  if (r() < 0.35) atual.push(novo("compactacao", { texto: "Context compacted: earlier turns summarized." }));
  // Um tipo que o painel não conhece, para mostrar a linha genérica.
  if (r() < 0.3) atual.push(novo("outro", { rotulo: "web_fetch", texto: "Fetched the release notes page." }));

  let pedido = null;
  if (estado === "erro") atual.push(novo("erro", { titulo: "Command failed", texto: "$ npm run build\nerror: Cannot find module './limits' from 'src/index.ts'" }, "erro"));
  else if (estado === "precisa-de-voce" && sala.pedido) {
    const desde = sala.pedido.desde ? iso(sala.pedido.desde) : iso(agora - 5 * MIN);
    if (sala.pedido.tipo === "pergunta") {
      const pergunta = { titulo: "Approach", texto: `The ${slug(nome).replace(/-/g, " ")} change can go two ways. Which one should I take?`, varias: false, opcoes: [{ rotulo: "Small patch (recommended)", descricao: "Change one function and add a test." }, { rotulo: "Rewrite the module", descricao: "Cleaner, but touches 6 files." }] };
      atual.push(novo("ferramenta", { ferramenta: "AskUserQuestion", alvo: pergunta.titulo, texto: JSON.stringify({ questions: [{ header: pergunta.titulo }] }, null, 2) }, "andamento"));
      atual.push(novo("pedido", { texto: pergunta.texto }, "esperando"));
      pedido = { tipo: "pergunta", desde, de: sala.pedido.de ?? null, perguntas: [pergunta] };
    } else {
      atual.push(novo("comando", { alvo: "npm run migrate", texto: "$ npm run migrate" }, "esperando"));
      pedido = { tipo: "aprovacao", desde, de: sala.pedido.de ?? null };
    }
  } else if (estado === "trabalhando") atual.push(novo("raciocinio", { titulo: "Thinking", texto: "Tests pass. Now the docs." }, "andamento"));
  else atual.push(novo("resposta", { texto: `Done. The ${slug(nome).replace(/-/g, " ")} logic now takes an optional limit.\n\n\`\`\`ts\nrun(items, { limit: 20 });\n\`\`\`\n\nAll tests pass.` }));

  const todos = passosDe(nome);
  const feitas = { concluido: 6, encerrada: 6, erro: 3, "precisa-de-voce": 2, trabalhando: 3, dormindo: 1, parado: 2 }[estado] ?? 2;
  const passos = todos.map((texto, i) => ({ estado: i < feitas ? "feito" : i === feitas && vivo ? "fazendo" : "pendente", texto }));
  const itensAtuais = atual.reverse();
  const turnos = [{ id: `${sala.id}-t0`, ordem: 10, estado: vivo ? "andamento" : estado === "erro" ? "erro" : "concluido", modelo: sala.modelo, modeloExecutado: sala.modelo, inicio: iso(inicio), fim: vivo ? null : iso(relogio), atual: true, itens: itensAtuais }, ...anteriores];
  const contagens = {};
  for (const t of turnos) for (const i of t.itens) contagens[i.tipo] = (contagens[i.tipo] ?? 0) + 1;
  const itensNaTela = turnos.reduce((s, t) => s + t.itens.length, 0);
  return {
    versao: 1,
    nivel: "conteudo",
    thread: sala.id,
    situacao: null,
    modelo: sala.modelo ?? null,
    modeloExecutado: sala.modelo ?? null,
    provedor: sala.provedor ?? null,
    pedido,
    tarefas: { legivel: true, total: passos.length, feitas: passos.filter((p) => p.estado === "feito").length, fazendo: passos.filter((p) => p.estado === "fazendo").length, passos },
    segundoPlano: { subagentes: (sala.estagiarios ?? []).length, comandos: vivo ? 1 : 0, outros: 0 },
    turnos,
    contagens,
    itensNaTela,
    itensFora: 0,
    maisAntigos: true,
  };
}
