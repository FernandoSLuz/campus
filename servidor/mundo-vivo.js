// O mundo em execução: sonda os adaptadores na partida, lê a fonte, compõe o mundo e avisa quem
// estiver olhando só quando algo mudou. Sem ninguém olhando, não lê nada: o app parado não gasta
// rede, processador nem a cota de ninguém.

import { isDeepStrictEqual } from "node:util";
import { ler, partida } from "../adaptadores/contrato.js";
import { criarLivro } from "../nucleo/registro.js";
import { aplicarCotas, compor, diferenca, validar } from "../nucleo/mundo.js";

// Uma queda breve da fonte não deve apagar a sala de servidores. Só reaproveitamos
// dados neutros da mesma instância, em memória e por até quinze minutos. Um catálogo
// vazio lido com sucesso é uma retirada explícita, nunca um motivo para restaurá-lo.
const VALIDADE_MS = 15 * 60_000;

function protegerCatalogo(lido, anterior, agora) {
  const fora = (id) => lido.fontes.some((f) => f.id === id && f.estado !== "ok");
  const { ambientes, provedores, leituras } = lido.pedacos;
  const ids = new Set(provedores.map((p) => p.id));
  for (const p of anterior?.provedores ?? []) {
    if (ids.has(p.id)) continue;
    const a = ambientes.find((a) => a.id === p.ambiente);
    if (p.ambiente != null && !a?.alcancavel) continue;
    const falhou = a && !a.local
      ? leituras.some((l) => l.ambiente === a.id && l.faltam.includes("provedores"))
      : fora("provedores");
    const desde = p.catalogoAnteriorEm ?? anterior.agora;
    if (!falhou || agora - desde > VALIDADE_MS) continue;
    provedores.push({ id: p.id, nome: p.nome, origem: p.origem, ambiente: p.ambiente, modelos: p.modelos, omitidos: p.omitidos, catalogoAnteriorEm: desde });
  }
}

function protegerCotas(novo, anterior, cotas, adaptador) {
  const falha = novo.fontes.some((f) => f.id === "cota" && f.estado !== "ok");
  const doCache = new Set(cotas.map((c) => c.provedor ?? c.conta));
  const antigas = new Map((anterior?.provedores ?? []).map((p) => [p.id, p]));
  for (const p of novo.provedores) {
    const antes = antigas.get(p.id);
    if (p.cota || !antes?.cota || antes.ambiente !== p.ambiente) continue;
    // Um arquivo isolado pode estar sendo substituído. Uma resposta válida
    // sem janelas, inclusive depois de sair de uma conta, deve ser respeitada.
    if (doCache.has(p.id) || (!falha && !adaptador?.porInstancia)) continue;
    const anteriorEm = antes.cota.anteriorEm ?? anterior.agora;
    if (novo.agora - anteriorEm <= VALIDADE_MS) p.cota = { ...antes.cota, anteriorEm };
  }
}

export function criarMundoVivo({ adaptadores, fonte, livro, intervaloMs = 10_000, relogio = () => Date.now(), modo = "t3" }) {
  const cota = adaptadores.find((a) => a.id === "cota");
  // Só a fonte local com opt-in aceita uma leitura extra sem consultar a rede.
  const local = cota?.sobDemanda;
  const regulares = local ? adaptadores.filter((a) => a !== cota) : adaptadores;
  let baseLocal = null, conferindo = null;
  let fontes = null;
  let mundo = null;
  let archive = [];
  let lendo = null;
  let temporizador = null;
  let virada = null;
  let leituras = 0;
  let lidoEm = -Infinity;
  // A última resposta boa dos adaptadores que não precisam ser relidos a cada volta.
  const guardado = new Map();
  const ouvintes = new Map();
  const arrivals = new Set();
  let localView = null;
  let emFalha = false;

  async function lerCota(provedores, linked) {
    try {
      const { cotas } = await cota.ler(fonte, { pedacos: { provedores } });
      if (!Array.isArray(cotas) || cotas.some((c) => !c || typeof c !== "object" || (c.janelas != null && !Array.isArray(c.janelas)))) {
        throw new Error("invalid local usage data");
      }
      return { cotas: [...cotas, ...linked], situacao: { id: cota.id, estado: "ok" } };
    } catch (erro) {
      return { cotas: linked, situacao: { id: cota.id, estado: "em-obras", motivo: String(erro?.message || "local usage unavailable").slice(0, 200) } };
    }
  }

  // A base tem apenas o catálogo e os avisos anteriores à junção. Uma nova
  // leitura pode remover tanto o saldo quanto créditos ou estado da conta.
  function comCota(dados, base, leitura) {
    const genericos = [...base.genericos];
    const provedores = aplicarCotas(base.provedores, leitura.cotas, genericos);
    const estados = dados.fontes.filter((f) => f.id !== cota.id);
    estados.splice(adaptadores.indexOf(cota), 0, leitura.situacao);
    return { ...dados, provedores, genericos, fontes: estados };
  }

  // Uma conta que informa apenas créditos não tem prazo de janela.
  function proximoPrazo(cotas, agora) {
    let proximo = Infinity;
    for (const conta of cotas) {
      for (const j of conta.janelas ?? []) {
        if (j?.voltaEm > agora) proximo = Math.min(proximo, j.voltaEm);
      }
    }
    return proximo;
  }

  // O prazo pode cair entre duas rodadas de rede. Só há um alarme, para o
  // limite mais próximo, e somente enquanto existir uma página conectada.
  function agendarVirada() {
    clearTimeout(virada);
    virada = null;
    if (!baseLocal || !ouvintes.size || fonte.agora != null || emFalha) return;
    const proxima = proximoPrazo(baseLocal.leitura.cotas, mundo.agora);
    const atraso = proxima - relogio();
    // Um timer de Node acima de 2^31 − 1 ms dispararia imediatamente.
    // Prazos distantes são reavaliados na próxima volta regular.
    if (atraso > 2_147_483_647) return;
    virada = setTimeout(async () => {
      virada = null;
      // O relógio civil pode atrasar em relação ao temporizador monotônico.
      if (relogio() < proxima) return agendarVirada();
      try {
        await conferirCota();
      } catch {
        // Mesmo com o agendamento indisponível, a roda normal relê a fonte.
      }
    }, Math.max(1, atraso));
    virada.unref();
  }

  function publicar(novo, cotas, base, { parcial = false, archiveIndex } = {}) {
    protegerCotas(novo, mundo, cotas, cota);
    const problemas = validar(novo);
    if (problemas.length) throw new Error(`invalid world: ${problemas.slice(0, 3).join("; ")}`);
    if (!parcial) {
      livro.gravar?.();
      leituras += 1;
      lidoEm = relogio();
    }
    const mudancas = diferenca(mundo, novo);
    // Renaming an older chat can leave every visible room and count
    // unchanged. Send an invalidation number, never the full directory.
    const archiveChanged = archiveIndex != null && !isDeepStrictEqual(archiveIndex, archive);
    const archiveVersion = (mundo?.archiveVersion ?? 0) + Number(archiveChanged);
    if (archiveIndex) archive = archiveIndex;
    mundo = { ...novo, modo, archiveVersion };
    baseLocal = base;
    const recuperou = emFalha && !parcial;
    if (recuperou) emFalha = false;
    agendarVirada();
    if (mudancas.length || archiveChanged || recuperou) for (const o of ouvintes.keys()) o({ mundo, mudancas });
    return mundo;
  }

  // Uma visita dentro do intervalo de 10 s pode reutilizar as salas, mas o
  // arquivo de uso já pode ter mudado. Não prolongar a validade das salas.
  async function conferirCota() {
    if (!baseLocal || emFalha) return mundo;
    return (conferindo ??= (async () => {
      try {
        const base = baseLocal;
        const leitura = await lerCota(base.provedores, base.linked);
        // Uma volta completa pode ter terminado durante a leitura do disco.
        if (base !== baseLocal || emFalha) return mundo;
        const agora = fonte.agora ?? relogio();
        const virou = proximoPrazo(leitura.cotas, mundo.agora) <= agora;
        if (!virou && isDeepStrictEqual(leitura, base.leitura)) return mundo;
        const novo = comCota({ ...mundo, agora }, base, leitura);
        return publicar(novo, leitura.cotas, { ...base, leitura }, { parcial: true });
      } finally {
        conferindo = null;
      }
    })());
  }

  // An early view is only for clients waiting on their first event. Use a
  // separate room registry so missing remote buildings never lose their slots.
  // Ordinary reads, the archive and existing viewers see committed worlds only.
  async function onLocal({ pedacos, fontes }) {
    if (!arrivals.size || !pedacos.ambientes.some((a) => a.local)) return;
    try {
      if (local) {
        const reading = await lerCota(pedacos.provedores, []);
        pedacos.cotas = reading.cotas;
        fontes.push(reading.situacao);
      }
      const draft = compor(pedacos, {
        livro: criarLivro(livro.exportar({ markSaved: false })), agora: fonte.agora ?? relogio(), fontes,
      });
      if (validar(draft).length || !draft.salas.length) return;
      localView = { ...draft, modo, loadingLinked: true };
      for (const send of arrivals) send(localView);
    } catch {
      // A partial view is optional. Never fail the authoritative read for it.
    }
  }

  async function atualizar() {
    // Uma leitura por vez: quem pede no meio recebe a que está em curso.
    return (lendo ??= (async () => {
      try {
        if (!fontes) fontes = await partida(regulares, fonte);
        else if (fontes.some((f) => f.estado !== "ok")) {
          // Fonte que estava em obras ganha nova chance a cada volta; só ela é sondada de novo (uma fonte
          // em obras de vez não pode fazer as outras serem sondadas a cada volta).
          const fora = regulares.filter((a) => fontes.find((f) => f.id === a.id)?.estado !== "ok");
          const novas = new Map((await partida(fora, fonte)).map((f) => [f.id, f]));
          fontes = fontes.map((f) => novas.get(f.id) ?? f);
        }
        const lido = await ler(regulares, fonte, fontes, { guardado, agora: relogio(), onLocal });
        // Ler a cota depois das máquinas mais lentas, junto da resposta.
        protegerCatalogo(lido, mundo, fonte.agora ?? relogio());
        // Combine both sources once. Refreshing the local cache must never
        // trigger SSH or collapse a linked provider's multiple limits.
        const linked = local ? lido.pedacos.cotas : [];
        if (local) lido.pedacos.cotas = [];
        const leitura = local ? await lerCota(lido.pedacos.provedores, linked) : null;
        const archiveIndex = [];
        const novo = compor(lido.pedacos, { livro, archiveIndex, agora: fonte.agora ?? relogio(), fontes: lido.fontes });
        if (!local) return publicar(novo, lido.pedacos.cotas, null, { archiveIndex });
        const base = { provedores: novo.provedores, genericos: novo.genericos, leitura, linked };
        return publicar(comCota(novo, base, leitura), leitura.cotas, base, { archiveIndex });
      } catch (erro) {
        if (!emFalha) {
          emFalha = true;
          for (const falhou of ouvintes.values()) falhou?.();
        }
        throw erro;
      } finally {
        localView = null;
        lendo = null;
      }
    })());
  }

  function agendar() {
    if (temporizador || !ouvintes.size) return;
    temporizador = setTimeout(async () => {
      temporizador = null;
      if (!ouvintes.size) return;
      try {
        await atualizar();
      } catch {
        // A falha fica para a próxima volta; quem olha continua com o último mundo bom.
      }
      agendar();
    }, intervaloMs);
    temporizador.unref?.();
  }

  return {
    atualizar,
    conferirCota,
    /**
     * O mundo para quem acabou de chegar. Com alguém olhando, a roda o mantém em dia; sem ninguém, ele
     * envelhece parado, então quem chega depois do intervalo provoca uma leitura nova em vez de ver o velho.
     * Se a leitura falhar e houver um mundo anterior, vale o anterior.
     */
    async atual(onFirstView) {
      try {
        if (mundo && relogio() - lidoEm < intervaloMs) return await conferirCota();
        if (onFirstView) {
          arrivals.add(onFirstView);
          if (localView) onFirstView(localView);
        }
        return await atualizar();
      } catch (erro) {
        if (mundo) return mundo;
        throw erro;
      } finally {
        arrivals.delete(onFirstView);
      }
    },
    get archive() {
      return archive;
    },
    get emFalha() {
      return emFalha;
    },
    get mundo() {
      return mundo;
    },
    get leituras() {
      return leituras;
    },
    get ouvintes() {
      return ouvintes.size;
    },
    /** Entra na roda de avisos. Devolve a função que sai dela. */
    ouvir(funcao, falhou) {
      ouvintes.set(funcao, falhou);
      if (ouvintes.size === 1) {
        agendarVirada();
        fonte.outputSampler?.onViewing(true);
      }
      agendar();
      return () => {
        if (!ouvintes.delete(funcao)) return;
        if (!ouvintes.size) {
          fonte.outputSampler?.onViewing(false);
          clearTimeout(virada);
          virada = null;
          clearTimeout(temporizador);
          temporizador = null;
        }
      };
    },
  };
}
