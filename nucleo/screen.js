/** O que o painel precisa saber da sala e o mundo já mostra: nome, estado, modelo, esforço, subagentes ativos. */
export function cabecalhoDaSala(sala, mundo) {
  const nomeDoModelo = (id, provedor) => mundo.provedores.find((p) => p.id === provedor)?.modelos.find((m) => m.id === id)?.nome
    ?? mundo.provedores.flatMap((p) => p.modelos).find((m) => m.id === id)?.nome ?? id ?? null;
  return {
    id: sala.id,
    nome: sala.nome,
    estado: sala.estado,
    modelo: sala.modelo ?? null,
    modeloNome: nomeDoModelo(sala.modelo, sala.provedor),
    provedorNome: (mundo?.provedores ?? []).find((p) => p.id === sala.provedor)?.nome ?? sala.provedor ?? null,
    provedor: sala.provedor ?? null,
    esforco: sala.esforco ?? null,
    pedido: sala.pedido ? { tipo: sala.pedido.tipo, de: sala.pedido.de ?? null } : null,
    tela: sala.tela ? { tipo: sala.tela.tipo } : null,
    subagentes: { total: sala.subagentes?.total ?? 0, ativos: (sala.estagiarios ?? []).map((e) => ({ id: e.id, nome: e.nome, estado: e.estado, modelo: e.modelo ?? null, modeloNome: nomeDoModelo(e.modelo, e.provedor) })) },
  };
}
