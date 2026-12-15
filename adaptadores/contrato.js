// Contrato dos adaptadores. Só eles conhecem a fonte (o T3, ou o gerador de demonstração); o resto do
// app recebe "pedaços" neutros e os entrega a `compor` (nucleo/mundo.js).
//
// Um adaptador é um objeto:
//   id        nome curto, único ("threads", "pedidos"...). É o nome do distrito na lista de fontes.
//   sondar    async (fonte) => { ok: boolean, motivo?: string }. Roda uma vez, na partida, e diz se a
//             fonte responde ao que este adaptador precisa. Não há tabela de versões: quem decide é
//             a resposta.
//   depois    opcional: lista de ids de adaptadores que este precisa ter lido antes. Quem tem `depois`
//             lê numa segunda leva e recebe em `contexto.pedacos` o que a primeira entregou.
//   cadaMs    opcional: de quanto em quanto tempo vale a pena reler. Entre uma leitura e outra, quem
//             passa `contexto.guardado` (um Map) e `contexto.agora` recebe de novo a última resposta
//             boa, sem ir à fonte. Sem `cadaMs`, lê a cada volta.
//   sobDemanda opcional, exclusivo de "cota" local. O servidor chama ler diretamente depois do catálogo
//             e nas revalidações entre rodadas. Deve funcionar sem sondagem prévia e sem usar a rede.
//   ler       async (fonte, contexto) => pedaços. Devolve um objeto com uma ou mais destas listas:
//
//   ambientes   { id, nome, local, alcancavel, conversasLidas, carga: { cpu, memoria, pressao: [{ tipo, nivel }] } | null,
//                 vinculo: null | { acesso, expiraEm, erro }, atualizando?: { ate } }
//               conversasLidas: as conversas deste ambiente foram lidas (por padrão, só no local). pressao: o tipo neutro
//               ("memoria", "cpu", "disco", "es"; outro vira genérico) de cada pressão da máquina. atualizando: só na
//               demonstração (cena 5).
//   leituras    { ambiente, conversasLidas, faltam: [id da fonte] }  resultado da leitura de cada vínculo
//   projetos    { id, ambiente, nome, fixado, arquivado }
//   threads     { id, projeto, ambiente, nome, situacao, encerrada, encerradaEm, adiadaAte, fixada,
//                 provedor, modelo, pai, parentesco: null | "subagente" | "delegada", link,
//                 criadaEm, atualizadaEm, processing?: false, outputRate?: number }
//               processing: false keeps a pending or waiting task at its desk but off the provider.
//               outputRate is observed output tokens per second for this active task only.
//               history is optional display-safe metadata for a directory-only row. An
//               entry filed by Campus may still be open in its source tool.
//               situacao é "trabalhando", "concluido", "erro" ou "parado"; qualquer outro texto passa
//               adiante e vira um objeto genérico com esse rótulo.
//   pedidos     { thread, tipo: "pergunta" | "aprovacao", desde }
//   provedores  { id, nome, ambiente?, estado?, omitidos?, aceitaSubagentes?, modelos: [{ id, nome, niveis: [] }] }
//               estado é "pronto", "aviso", "desligado", "deslogado" ou "ausente"; sem ele (ou null), a fonte
//               não informa. Outro texto vira um objeto genérico com esse rótulo. (Um `cota: { usado, voltaEm }`
//               aqui ainda vale, para quem não tem o pedaço `cotas`.)
//   cotas       { conta, rotulo, provedor: id | null, estado?: "pronto" | "aviso" | "desligado" | "deslogado" | "ausente" | null,
//                 creditos: inteiro | null,
//                 janelas: [{ id, tipo: "sessao" | "semana" | "mes" | "outra", rotulo | null, usado: 0..1, voltaEm }] }
//               A cota (e opcionalmente o estado) de cada conta, de uma fonte separada da lista de provedores. `compor` junta pelo id do
//               provedor (sem `provedor`, pelo id da conta); conta que não casa com nenhum vira objeto genérico.
//   sinais      { thread, esforco?, tela?: { tipo, titulo }, modeloAnterior?, ferramenta?: { tipo, rotulo } }
//               ferramenta: a última do turno em curso, com o tipo neutro (FERRAMENTAS em nucleo/mundo.js).
//   prs         { id, thread, numero, titulo, estado: "aberto" | "rascunho" | "mesclado" | "fechado", vigia, checks }
//               checks é null quando a fonte não informa (com o T3, sempre). id único por PR (o mesmo PR em
//               duas threads entra uma vez).
//   agenda      { id, projeto, titulo, ligada, proxima, ultimo: null | "ok" | "falhou" | "rodando", thread }
//   visitantes  { id, thread, desde, ate }   pedido de visitante ainda pendente
//   irmas       { thread, grupo, ordem }     salas com o mesmo pedido em modelos diferentes
//   passagens   { sala, de, para, desde }    uma sala atravessando a ponte de um ambiente para outro (só na demonstração)
//
// Fonte que não responde na partida, ou leitura que falha depois, deixa o distrito "em obras": o
// mundo continua de pé com o que as outras fontes entregaram.

export const PEDACOS = ["ambientes", "leituras", "projetos", "threads", "pedidos", "provedores", "cotas", "sinais", "prs", "agenda", "visitantes", "irmas", "passagens"];

const motivoDe = (erro) => String(erro?.message ?? erro ?? "no response").slice(0, 200);

/** Sonda cada adaptador uma vez. Devolve o estado de cada fonte, na ordem dada. */
export async function partida(adaptadores, fonte) {
  const vistos = new Set();
  for (const a of adaptadores) {
    if (!a?.id || typeof a.sondar !== "function" || typeof a.ler !== "function") throw new Error("an adapter requires id, sondar and ler");
    if (vistos.has(a.id)) throw new Error(`duplicate adapter ID ${a.id}`);
    vistos.add(a.id);
  }
  return Promise.all(
    adaptadores.map(async (a) => {
      try {
        const r = await a.sondar(fonte);
        return r?.ok ? { id: a.id, estado: "ok" } : { id: a.id, estado: "em-obras", motivo: r?.motivo ?? "the source did not respond as expected" };
      } catch (erro) {
        return { id: a.id, estado: "em-obras", motivo: motivoDe(erro) };
      }
    }),
  );
}

/**
 * Lê todos os adaptadores que passaram na partida e junta os pedaços. Um adaptador que falha agora
 * fica "em obras" nesta leitura e volta a ser tentado na próxima.
 */
export async function ler(adaptadores, fonte, fontes, contexto = {}) {
  const pedacos = Object.fromEntries(PEDACOS.map((p) => [p, []]));
  const estado = new Map(fontes.map((f) => [f.id, f]));
  const lerUm = async (a) => {
    const antes = estado.get(a.id);
    if (antes?.estado !== "ok") return antes ?? { id: a.id, estado: "em-obras", motivo: "not probed" };
    const guardado = a.cadaMs ? contexto.guardado?.get(a.id) : null;
    if (guardado && contexto.agora - guardado.quando < a.cadaMs) return { id: a.id, estado: "ok", lido: guardado.lido };
    try {
      const lido = (await a.ler(fonte, { ...contexto, pedacos })) ?? {};
      if (typeof lido !== "object" || Array.isArray(lido)) throw new Error("invalid adapter response");
      for (const [nome, itens] of Object.entries(lido)) {
        if (!PEDACOS.includes(nome)) throw new Error(`piece outside the contract: ${nome}`);
        if (!Array.isArray(itens)) throw new Error(`piece ${nome} is not a list`);
        // Check before caching or sharing anything with dependent readers.
        for (const item of itens) {
          if (!item || typeof item !== "object" || Array.isArray(item)) {
            throw new Error(`piece ${nome} contains an invalid record`);
          }
        }
      }
      if (a.cadaMs) contexto.guardado?.set(a.id, { quando: contexto.agora, lido });
      return { id: a.id, estado: "ok", lido, ...(a.coverage ? { coverage: a.coverage } : {}) };
    } catch (erro) {
      contexto.guardado?.delete(a.id);
      return { id: a.id, estado: "em-obras", motivo: motivoDe(erro) };
    }
  };
  const juntar = (levas, target = pedacos) => {
    for (const s of levas) if (s.lido) for (const [nome, itens] of Object.entries(s.lido)) target[nome].push(...itens);
  };
  // Duas levas: primeiro quem não depende de ninguém, depois quem precisa do que os outros leram.
  const primeira = await Promise.all(adaptadores.map((a) => (a.depois?.length ? null : lerUm(a))));
  juntar(primeira.filter(Boolean));
  // Slow links share the same read as the final result. A new viewer can
  // receive a separate, local-only snapshot without changing that result.
  let pending = 0;
  const reads = adaptadores.map((a) => {
    if (!a.depois?.length) return null;
    if (!a.background) return lerUm(a);
    pending++;
    return lerUm(a).finally(() => pending--);
  });
  if (pending && contexto.onLocal) {
    const local = await Promise.all(reads.filter((_, i) => !adaptadores[i].background));
    if (pending) {
      const parts = Object.fromEntries(PEDACOS.map((key) => [key, [...pedacos[key]]]));
      juntar(local.filter(Boolean), parts);
      await contexto.onLocal({ pedacos: parts, fontes: [...primeira, ...local].filter(Boolean).map(({ lido, ...f }) => f) });
    }
  }
  const segunda = await Promise.all(reads);
  juntar(segunda.filter(Boolean));
  const saida = adaptadores.map((_, i) => primeira[i] ?? segunda[i]);
  return { pedacos, fontes: saida.map(({ lido, ...f }) => f) };
}
