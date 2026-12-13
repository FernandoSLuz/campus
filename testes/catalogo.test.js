import assert from "node:assert/strict";
import test from "node:test";
import { criarLivro } from "../nucleo/registro.js";
import { compor, diferenca } from "../nucleo/mundo.js";
import { detalheDaSala } from "../nucleo/texto.js";
import { dadosDoAndar } from "../pagina/mundo-para-cena.js";

function mundo() {
  const ambientes = [{ id: "a", local: true }, { id: "b" }];
  const projetos = ambientes.map(({ id }) => ({ id, ambiente: id }));
  const provedores = Array.from({ length: 10 }, (_, i) => ({
    id: "p" + i, ambiente: i === 0 ? "b" : "a", cota: { usado: 0.5 },
    modelos: Array.from({ length: 5 }, (_, j) => ({ id: "m" + j, nome: `Model ${j} from ${i}` })),
  }));
  const threads = Array.from({length: 12}, (_,i) => ({
    id: "t" + i, projeto: "a", provedor: "p" + Math.min(8, i+1), modelo: "m" + Math.max(0,i-7), situacao: "trabalhando",
  }));
  return compor({ambientes, projetos, threads, provedores}, {livro: criarLivro()});
}

test("provedores de outro ambiente não ocupam racks aqui, mesmo com cota ou seleção", () => {
  const m = mundo();
  assert.equal(m.provedores[0].ambiente, "b");
  assert.deepEqual(dadosDoAndar(m, "b").provedores.map(p=>p.id), ["p0"]);
  assert.ok(!dadosDoAndar(m, "a", { destaque: { provedor: "p0" } }).provedores.some(p=>p.id==="p0"));
  const n = structuredClone(m);
  n.provedores[0].ambiente = "a";
  assert.ok(diferenca(m,n).some(d=>d.tipo==="provedor" && d.campos.includes("ambiente")));
});

test("cada sala pode mostrar o seu cabo, inclusive do oitavo provedor e quinto modelo", () => {
  const m = mundo();
  for (const s of m.salas) {
    const d = dadosDoAndar(m, "a", { destaque: s });
    assert.equal(d.provedores.length, 6);
    const p = d.provedores.find(p=>p.id===s.provedor);
    assert.ok(p, s.id);
    assert.ok(p.modelos.filter(m=>m.rack).length<=3);
    assert.deepEqual(d.salas.find(x=>x.id===s.id).cabo, {provedor:s.provedor,modelo:s.modelo,pulsa:true});
  }
  m.provedores.at(-1).cota=null;
  assert.ok(dadosDoAndar(m, "a", {destaque:{provedor:"p9", modelo:"m4"}}).provedores.some(p=>p.id==="p9" && p.modelos.some(x=>x.id==="m4"&&x.rack)));
});

test("um mesmo id de modelo respeita o catálogo do provedor da sala e o esforço Ultra", () => {
  const m = mundo();
  assert.match(detalheDaSala(m,{...m.salas[0],provedor:"p8",modelo:"m4",esforco:"ultra"}), /Model 4 from 8, Ultra effort/);
});
