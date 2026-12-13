// Percorre controles reais em dois estilos, com catálogo maior que a sala de servidores
// e uma máquina sem projetos. Não usa credenciais nem inicia tarefas em provedor algum.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

const nav = await abrirNavegador({ forma: "real", caminho: "/?pack=studio&motion=off&light=1", largura: 1280, altura: 800 });
try {
  for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
    await nav.esperarPor(`document.documentElement.dataset.pacote === "${pack}" && window.campus?.cena?.medidas().quadros > 0`, 30000);
    const prova = await nav.avaliar(`(() => {
      const { cena, estado, receber } = campus;
      const m = structuredClone(estado.mundo);
      const local = m.ambientes.find(a => a.local).id;
      for (const p of m.provedores) p.ambiente = local;
      m.ambientes.push({ ...m.ambientes[0], id:"env-vazio", nome:"Empty station", local:false, vaga:6, projetos:[], conversasLidas:true });
      for (let i=0; i<8; i++) m.provedores.push({
        id:"rack"+i, nome:"Cloud "+i, ambiente:local, estado:"pronto", cota: { usado: 0.4 },
        modelos:Array.from({length:5},(_,j)=>({ id:"gpt-"+i+"."+j+"-astra", nome:"Version "+i+"."+j, niveis:[] })),
      });
      m.provedores.push({id:"remoto", ambiente:"env-vazio", nome:"Remote", modelos:[], cota:null});
      const sala = m.salas.find(s=>!s.arquivada && s.ambiente===local);
      sala.provedor="rack7"; sala.modelo="gpt-7.4-astra";
      receber({mundo:m, mudancas:[{tipo:"tudo"}]});
      const erro = () => estado.erroDaCena ?? "no scene";
      document.querySelector("[data-destino=catalogo]").click();
      const atalho = document.activeElement.id;
      const seletor = document.querySelector("[data-modelos=rack7]");
      seletor.selectedIndex=4;
      const setas = seletor.dispatchEvent(new KeyboardEvent("keydown", { key:"ArrowDown", bubbles:true, cancelable:true }));
      document.querySelector("[data-rack=rack7]").click();
      if (!estado.cena) throw new Error(erro());
      cena.desenharJa();
      const ligacao = cena.medidas().cabos.ligacoes.some(l=>l.sala===sala.id && l.provedor==="rack7" && l.modelo===sala.modelo);
      const rack = cena.vaoNaTela("rack7");
      if (cena.medidas().provedores.find(p=>p.id==="rack7")?.selecionado !== sala.modelo) throw new Error("rack marker missing");
      const vista = document.querySelector("#onde").textContent;
      document.querySelector("[data-rack=remoto]").click();
      cena.desenharJa();
      if (!estado.cena) throw new Error(erro());
      const semProjeto = cena.medidas().provedores.map(p=>p.id);
      const antes = document.querySelector("#onde").textContent;
      m.provedores[0].nome += " updated";
      receber({mundo:m, mudancas:[{tipo:"tudo"}]});
      cena.desenharJa();
      const manteve = antes === document.querySelector("#onde").textContent && document.querySelector("[data-modelos=rack7]").selectedIndex===4;
      const real = m.projetos.every(p=>p.ambiente!=="env-vazio");
      campus.focar(sala.id);
      cena.desenharJa();
      const voltou = cena.nivel().predio===local && cena.nivel().nivel==="sala";
      // O modelo é o mesmo, mas só a segunda máquina está trabalhando.
      // A origem de Running now deve vencer a primeira sala da lista.
      const ativa = m.salas.find(s => !s.arquivada && s.ambiente !== local && m.ambientes.find(a => a.id === s.ambiente)?.alcancavel);
      const compartilhado = { id: "shared", nome: "Shared cloud", modelos: [], cota: null };
      m.provedores.push(compartilhado);
      Object.assign(sala, { provedor: "shared", modelo: "gpt-trial", estado: "parado" });
      Object.assign(ativa, { provedor: "shared", modelo: "gpt-trial", estado: "trabalhando" });
      receber({mundo:m, mudancas:[{tipo:"tudo"}]});
      document.querySelector("#abrir-uso").click();
      document.querySelector("#uso-atividade").click();
      document.querySelector("#uso-corpo [data-ir-rack=shared]").click();
      cena.desenharJa();
      if (estado.andar !== ativa.projeto || estado.rack?.ambiente !== ativa.ambiente ||
          cena.medidas().provedores.find(p=>p.id==="shared")?.selecionado !== ativa.modelo) throw new Error("idle rack chosen instead of active one");
      document.querySelector("#abrir-uso").click();
      const filtro = document.querySelector("#uso-ambiente");
      filtro.value = local;
      filtro.dispatchEvent(new Event("change"));
      document.querySelector("#uso-corpo [data-ir-rack=shared]").click();
      cena.desenharJa();
      if (estado.andar !== sala.projeto || estado.rack?.ambiente !== local) throw new Error("ignored environment filter");
      campus.focar(sala.id);
      receber({mundo:{...m, projetos:[], salas:[], fila:[], passagens:[]}, mudancas:[{tipo:"tudo"}]});
      cena.desenharJa();
      return {atalho, setas, ligacao, racks:rack?.racks.length, vista, antes, semProjeto, manteve, real, voltou, vazio:cena.nivel().campus, erro:estado.erroDaCena};
    })()`);
    assert.equal(prova.erro, null);
    assert.equal(prova.atalho, "secao-catalogo");
    assert.ok(prova.setas && prova.ligacao && prova.racks === 3, JSON.stringify(prova));
    assert.match(prova.vista, /Cloud 7.*Version 7\.4/);
    assert.match(prova.antes, /Empty station.*Server room.*Remote/);
    assert.deepEqual(prova.semProjeto, ["remoto"]);
    assert.ok(prova.manteve && prova.real && prova.voltou && prova.vazio, JSON.stringify(prova));
    console.log("ok", pack === "escritorio-facetado" ? "Studio" : "Orbital", "· provider 8, model 5, cable, refresh, empty environment and return");
    if (pack === "escritorio-facetado") {
      await nav.avaliar('document.querySelector("#estilo-pacote").value="estacao-orbital"; document.querySelector("#estilo-pacote").dispatchEvent(new Event("change")); true');
    }
  }
  assert.equal(await nav.avaliar("campus.estado.movimento"), "parado");
  assert.equal(await nav.avaliar('new URL(location.href).searchParams.get("pack")'), "orbital");
  assert.equal(await nav.avaliar('document.querySelector("#leve").checked'), true);
} finally {
  await nav.fechar();
}
