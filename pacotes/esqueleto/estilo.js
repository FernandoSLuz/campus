// Estilo de exemplo, sem ambição visual: caixas cinzas que provam o palco e mostram o contrato.
// Um estilo de verdade copia esta estrutura e troca tudo o que está dentro de montar().

import { T } from "../base/textos.js";
import { racksDoProvedor } from "../base/modelos.js";

const cinza = { chao: "#d9d9d9", claro: "#f2f2f2", parede: "#b8b8b8", movel: "#8c8c8c", escuro: "#4d4d4d" };
// As três camadas que seguem os dados: quem escolhe qual paleta vale é o palco (`cores`), pelo id do
// ambiente, do projeto e do modelo. Aqui cada paleta tem uma cor só, e todas ficam longe das de estado.
const camadas = {
  ambientes: [{ laje: "#ece8e1" }, { laje: "#e1e6ec" }],
  projetos: [{ faixa: "#c9c3d9" }, { faixa: "#c3d9cc" }],
  modelos: [{ modelo: "#b9a7c7" }, { modelo: "#a7c1c7" }, { modelo: "#c7b9a7" }],
};

export const estilo = {
  nome: "Starter",
  tema: "A minimal reference pack that implements the eight required hooks for format 1.",
  fundo: "#e6e6e6",
  paleta: {
    cenario: Object.values(cinza),
    camadas,
    estado: { precisaDeVoce: "#e0a800", trabalhando: "#2b7fd9", erro: "#d1344b", concluido: "#2e9e62" },
  },
  luz: {
    direcional: { cor: "#ffffff", intensidade: 2.2, posicao: [6, 12, 4] },
    ambiente: { cor: "#ffffff", intensidade: 1.1 },
  },

  montar({ cena, dados, planta, kit, marcas, modelos, cores }) {
    const p = kit.pincel();
    const corDoEstado = {
      "precisa-de-voce": this.paleta.estado.precisaDeVoce,
      trabalhando: this.paleta.estado.trabalhando,
      erro: this.paleta.estado.erro,
      concluido: this.paleta.estado.concluido,
    };
    // Ícones em texto simples: emoji traz as cores da fonte do sistema, fora da paleta.
    const icone = { "precisa-de-voce": "!", trabalhando: "»", erro: "×", concluido: "✓", dormindo: "z" };
    const tinta = { cor: cinza.escuro, fundo: cinza.claro };
    // As formas que o palco confere na tela (quem cobre a placa da sala): caixas na planta, com a faixa de altura.
    const formas = [];
    const forma = (nome, tipo, sala, x, z, l, pr, y0, y1) =>
      formas.push({ nome, tipo, sala, poli: [[x - l / 2, z - pr / 2], [x + l / 2, z - pr / 2], [x + l / 2, z + pr / 2], [x - l / 2, z + pr / 2]], y0, y1 });

    const [ax, az] = planta.ANDAR.centro;
    // A laje veste a paleta do ambiente; a faixa do corredor, a do projeto.
    p.caixa({ l: planta.ANDAR.tamanho[0], a: 0.2, p: planta.ANDAR.tamanho[1], cor: cores.ambiente.laje, x: ax, z: az });
    p.caixa({ l: planta.CORREDOR.tamanho[0] - 1, a: 0.03, p: 1, cor: cores.projeto.faixa, x: planta.CORREDOR.centro[0], y: 0.2, z: planta.CORREDOR.centro[1] });
    // Título: em que ambiente e em que projeto se está. (O chat é o nome na placa de cada sala.)
    const titulo = kit.rotulo(`${dados.ambiente.nome} › ${dados.andar.nome}`, tinta);
    // No canto do fundo, longe das placas das salas (na frente, cobria a placa da sala da esquerda).
    titulo.position.set(ax - planta.ANDAR.tamanho[0] / 2 + 2, 1.2, az - planta.ANDAR.tamanho[1] / 2);
    cena.add(titulo);

    for (const sala of dados.salas) {
      const { centro: [x, z], tamanho: [l, prof] } = planta.SALAS[sala.id];
      // Duas paredes ao fundo, para a sala ficar aberta para a câmera.
      p.caixa({ l, a: 1.6, p: 0.15, cor: cinza.parede, x, y: 0.2, z: z - prof / 2 });
      p.caixa({ l: 0.15, a: 1.6, p: prof, cor: cinza.parede, x: x - l / 2, y: 0.2, z });
      p.caixa({ l: 1.4, a: 0.6, p: 0.8, cor: cinza.movel, x, y: 0.2, z });
      forma("parede do fundo", "parede", sala.id, x, z - prof / 2, l, 0.15, 0.2, 1.8);
      forma("parede do lado", "parede", sala.id, x - l / 2, z, 0.15, prof, 0.2, 1.8);
      forma("mesa", "movel", sala.id, x, z, 1.4, 0.8, 0.2, 0.8);
      // O estado aparece como faixa colorida no chão e como ícone no rótulo: nunca só cor.
      const cor = corDoEstado[sala.estado];
      if (cor) p.caixa({ l: l - 0.4, a: 0.05, p: 0.5, cor, x, y: 0.2, z: z + prof / 2 - 0.4 });
      // Quem trabalha na sala: um bloco com a marca de quem fez o modelo no peito (ou nada, se não há marca).
      const m = modelos.modeloDaSala(dados, sala);
      // O bloco veste a paleta do modelo.
      p.caixa({ l: 0.7, a: 1.1, p: 0.5, cor: cores.modelo(m.id).modelo, x: x + 1.6, y: 0.2, z });
      forma("quem trabalha", "gente", sala.id, x + 1.6, z, 0.7, 0.5, 0.2, 1.3);
      const marca = marcas.geometriaDaMarca(m.fabricante, { lado: 0.5 });
      if (marca) p.geometria(marca, cinza.escuro, { x: x + 1.6, y: 0.85, z: z + 0.26 });
      // A placa: nome e estado em cima; embaixo a marca (ou a inicial), o modelo e o medidor de esforço.
      // O rótulo declarado é o espelho em texto de tudo o que a placa mostra, inclusive a tela aberta.
      const texto = modelos.textoDaSala(dados, sala);
      const tela = modelos.telaDaSala(sala);
      const linha1 = `${icone[sala.estado]} ${sala.nome}${tela ? ` · ${tela.texto}` : ""}`;
      const linha2 = `${m.nome} · ${m.esforco.curto}`;
      const medida = document.createElement("canvas").getContext("2d");
      medida.font = "600 40px system-ui, sans-serif";
      const largura = Math.ceil(Math.max(medida.measureText(linha1).width, medida.measureText(linha2).width + 60 + 90)) + 44;
      // A placa da sala fica de pé na frente da sala, sobre dois postes, no mesmo lugar em toda sala.
      const placa = kit.placaDeParede({ perto: (ctx, l, a) => {
        ctx.fillStyle = cinza.claro;
        ctx.beginPath();
        ctx.roundRect(2, 2, l - 4, a - 4, 16);
        ctx.fill();
        ctx.font = "600 40px system-ui, sans-serif";
        ctx.textBaseline = "middle";
        ctx.fillStyle = cinza.escuro;
        ctx.fillText(linha1, 22, 38);
        if (!marcas.desenharMarca(ctx, m.fabricante, 22, 76, 44, cinza.escuro)) ctx.fillText(marcas.inicial(m.fabricante ?? m.nome), 28, 100);
        ctx.fillText(linha2, 82, 100);
        modelos.desenharEsforco(ctx, l - 22 - 70, 80, 70, 40, m.esforco, cinza.escuro, cinza.parede);
      } }, { largura: Math.min(5, (0.8 * largura) / 136), altura: 0.8, larguraPx: largura, alturaPx: 136 });
      placa.userData.rotulo = texto;
      placa.userData.placaDaSala = sala.id;
      const zPlaca = z + prof / 2 + 0.55;
      placa.position.set(x, 1.1, zPlaca);
      placa.userData.apoios = [-0.9, 0.9].map((dx) => ({ x: x + dx, z: zPlaca, y0: 0.2, y1: 0.7 }));
      for (const a of placa.userData.apoios) {
        p.caixa({ l: 0.08, a: a.y1 - a.y0, p: 0.08, cor: cinza.escuro, x: a.x, y: a.y0, z: a.z - 0.05 });
        forma("poste da placa", "placa", sala.id, a.x, a.z - 0.05, 0.08, 0.08, a.y0, a.y1);
      }
      cena.add(placa);
    }

    const [mx, mz] = planta.MESA.centro;
    p.caixa({ l: planta.MESA.tamanho[0], a: 0.7, p: planta.MESA.tamanho[1], cor: cinza.escuro, x: mx, z: mz });
    const voce = kit.rotulo(dados.voce.nome, tinta);
    voce.position.set(mx, 1.6, mz);
    cena.add(voce);
    dados.voce.fila.forEach((item, i) => {
      const [fx, fz] = planta.FILA.inicio;
      p.cilindro({ r: 0.3, a: 1.1, cor: this.paleta.estado.precisaDeVoce, x: fx + i * planta.FILA.passo[0], z: fz + i * planta.FILA.passo[1] });
      forma(`fila ${i + 1}`, "gente", null, fx + i * planta.FILA.passo[0], fz + i * planta.FILA.passo[1], 0.6, 0.6, 0, 1.1);
    });

    const [dx, dz] = planta.DATA_CENTER.centro;
    const racksDe = new Map();
    p.caixa({ l: planta.DATA_CENTER.tamanho[0], a: 0.2, p: planta.DATA_CENTER.tamanho[1], cor: cores.ambiente.laje, x: dx, z: dz });
    for (const [i, provedor] of dados.provedores.entries()) {
      const { centro: [x, z] } = planta.VAGAS[i];
      // Provedor desligado, deslogado ou ausente: racks apagados e o sinal do estado na placa.
      const apagado = ["desligado", "deslogado", "ausente"].includes(provedor.estado);
      p.caixa({ l: 2.4, a: 2, p: 2, cor: provedor.cota > 0 && !apagado ? cinza.parede : cinza.escuro, x: x - 0.6, y: 0.2, z });
      // Um rack por modelo: a fatia do bloco de racks de cada um (o cabo da sala vai até a do modelo dela).
      const racks = racksDoProvedor(provedor);
      const n = Math.max(1, racks.length);
      const rackX = (k) => x - 1.8 + ((k + 0.5) * 2.4) / n;
      racks.forEach((mod, k) => formas.push({ nome: `rack ${mod.id}`, tipo: "movel", sala: null, provedor: provedor.id, modelo: mod.id, rack: true, poli: [[rackX(k) - 1.2 / n, z - 1], [rackX(k) + 1.2 / n, z - 1], [rackX(k) + 1.2 / n, z + 1], [rackX(k) - 1.2 / n, z + 1]], y0: 0.2, y1: 2.2 }));
      racksDe.set(provedor.id, { rackX, frente: z + 1, racks });
      // Tanque (a bateria da cota): casca escura e, dentro, o nível proporcional à cota. Sem cota informada, não há tanque.
      if (provedor.cota != null) {
        p.cilindro({ r: 0.5, a: 2, cor: cinza.movel, x: x + 1.4, y: 0.2, z, lados: 10 });
        if (provedor.cota > 0) p.cilindro({ r: 0.55, a: 2 * provedor.cota, cor: this.paleta.estado.trabalhando, x: x + 1.4, y: 0.2, z, lados: 10 });
        formas.push({ nome: "tanque", tipo: "bateria", sala: null, provedor: provedor.id, poli: [[x + 0.85, z - 0.55], [x + 1.95, z - 0.55], [x + 1.95, z + 0.55], [x + 0.85, z + 0.55]], y0: 0.2, y1: 2.2 });
      }
      // Créditos de reset: uma caixa de reserva atrás do tanque.
      if (provedor.creditos > 0) {
        p.caixa({ l: 0.4, a: 0.5, p: 0.3, cor: cinza.movel, x: x + 1.4, y: 0.2, z: z - 1.15 });
        formas.push({ nome: "galão", tipo: "galao", sala: null, provedor: provedor.id, poli: [[x + 1.2, z - 1.3], [x + 1.6, z - 1.3], [x + 1.6, z - 1.0], [x + 1.2, z - 1.0]], y0: 0.2, y1: 0.7 });
      }
      // A placa do provedor, de pé na frente do vão sobre dois postes, alta o bastante para o vão da frente não a cobrir.
      const uso = provedor.cota == null ? T.usoNaoInformado : provedor.cota > 0 ? `${Math.round(provedor.cota * 100)}%` : [T.semUso, provedor.reset].filter(Boolean).join(" ");
      const estado = provedor.estado && provedor.estado !== "pronto" ? T.estadoDoProvedor[provedor.estado] : null;
      const creditos = provedor.creditos > 0 ? T.creditosDeReset(provedor.creditos) : null;
      const dito = [`${provedor.nome} ${uso}`, provedor.cota != null ? provedor.janela : null, estado, creditos].filter(Boolean).join(" · ");
      const ficha = kit.placaDeParede({ perto: (ctx, l, a) => {
        ctx.fillStyle = cinza.claro;
        ctx.beginPath();
        ctx.roundRect(3, 3, l - 6, a - 6, 14);
        ctx.fill();
        ctx.font = "600 40px system-ui, sans-serif";
        ctx.textBaseline = "middle";
        ctx.fillStyle = cinza.escuro;
        ctx.fillText(`${provedor.estado === "aviso" ? "! " : ""}${provedor.cota > 0 ? "" : "× "}${dito}`, 22, a / 2);
      } }, { largura: 2.6, altura: 0.6, larguraPx: 520, alturaPx: 120 });
      ficha.userData.rotulo = dito;
      ficha.userData.placaDoProvedor = provedor.id;
      ficha.userData.sinaisDoProvedor = apagado ? [{ icone: provedor.estado, cor: cinza.escuro }] : [];
      // "Precisa de atenção" tem sinal próprio (aqui, o ponto de exclamação antes do texto), fora das cores de estado.
      if (provedor.estado === "aviso") ficha.userData.sinaisDoProvedor.push({ icone: "aviso", cor: cinza.movel });
      const zPlaca = z + 1.35;
      ficha.position.set(x, 2.6, zPlaca);
      ficha.userData.apoios = [-1.1, 1.1].map((dx) => ({ x: x + dx, z: zPlaca, y0: 0.2, y1: 2.3 }));
      for (const a of ficha.userData.apoios) {
        p.caixa({ l: 0.08, a: a.y1 - a.y0, p: 0.08, cor: cinza.escuro, x: a.x, y: a.y0, z: a.z - 0.05 });
        formas.push({ nome: "poste da placa", tipo: "placa", sala: null, provedor: provedor.id, poli: [[a.x - 0.04, a.z - 0.09], [a.x + 0.04, a.z - 0.09], [a.x + 0.04, a.z - 0.01], [a.x - 0.04, a.z - 0.01]], y0: a.y0, y1: a.y1 });
      }
      cena.add(ficha);
    }

    const chao = kit.pincel().caixa({ l: 60, a: 0.1, p: 60, cor: cinza.chao, x: 4, y: -0.1, z: 1 }).malha();
    // Cabos: de cada sala que os dados ligam a um rack, pelo vão à direita da sala, pelo corredor e pela
    // faixa à esquerda da sala dos servidores, até a frente do rack do modelo. Em pedaços curtos, cada um
    // uma forma (a conferência acha o que um cabo cruza na planta).
    const ligacoes = [];
    const pedacos = (pontos) => {
      for (let i = 0; i < pontos.length - 1; i++) {
        const [[x0, z0], [x1, z1]] = [pontos[i], pontos[i + 1]];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.45));
        for (let k = 0; k < n; k++) {
          const [a, b] = [k / n, (k + 1) / n].map((t) => [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
          const [xa, xb, za, zb] = [Math.min(a[0], b[0]) - 0.1, Math.max(a[0], b[0]) + 0.1, Math.min(a[1], b[1]) - 0.1, Math.max(a[1], b[1]) + 0.1];
          p.caixa({ l: xb - xa, a: 0.03, p: zb - za, cor: cinza.claro, x: (xa + xb) / 2, y: 0.2, z: (za + zb) / 2 });
          formas.push({ nome: `cabo ${formas.length}`, tipo: "cabo", sala: null, poli: [[xa, za], [xb, za], [xb, zb], [xa, zb]], y0: 0.2, y1: 0.23 });
        }
      }
    };
    for (const sala of dados.salas) {
      const r = sala.cabo ? racksDe.get(sala.cabo.provedor) : null;
      const k = r ? r.racks.findIndex((mm) => mm.id === sala.cabo.modelo) : -1;
      if (k < 0) continue;
      const [x, z] = planta.SALAS[sala.id].centro;
      const xs = x + planta.SALAS[sala.id].tamanho[0] / 2 + 0.4;
      const zc = planta.CORREDOR.centro[1];
      const xf = dx - planta.DATA_CENTER.tamanho[0] / 2 + 0.4;
      const zr = r.frente + 0.15;
      pedacos([[xs, z], [xs, zc], [xf, zc], [xf, zr], [r.rackX(k), zr]]);
      ligacoes.push({ sala: sala.id, provedor: sala.cabo.provedor, modelo: sala.cabo.modelo, plugue: [r.rackX(k), zr - 0.1] });
    }
    cena.userData.cabos = { ligacoes };
    cena.add(chao, p.malha());
    cena.userData.formas = formas;
  },
};
