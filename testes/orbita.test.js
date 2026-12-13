import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Sprite, Vector3 } from "three";
import { criarEixos, medirPinca, voltaCurta } from "../pagina/orbita.js";
import { ajustarCartazesSoltos, fatiar, orientarMalhas, podarCostas } from "../pagina/juntar.js";

test("dois mundos têm eixos independentes e mantêm a inclinação em qualquer azimute", () => {
  const a = criarEixos(), b = criarEixos();
  for (let i = -3660; i < 3650; i += 19) {
    const angulo = i * Math.PI / 180;
    a.orientar(angulo);
    assert.ok(Math.abs(a.olhar.y - 1 / Math.sqrt(3)) < 1e-12);
    assert.ok(a.direita.clone().cross(a.acima).distanceTo(a.olhar) < 1e-12);
    assert.ok(Math.abs(a.chao.dot(a.acima) - 1 / Math.sqrt(3)) < 1e-12);
    assert.ok(Math.abs(a.chao.dot(a.direita)) < 1e-12);
    assert.equal(b.angulo, 0);
  }
  a.orientar(8 * Math.PI);
  assert.deepEqual(a.olhar, b.olhar);
});

test("pinça atravessando ±180° toma o arco curto e mede o centro em CSS", () => {
  const ler = (y) => medirPinca([{ x: 340, y: 100 }, { x: 140, y }]);
  const a = ler(99), b = ler(101);
  assert.equal(a.x, 240);
  assert.equal(a.y, 99.5);
  assert.equal(a.distancia, b.distancia);
  assert.ok(Math.abs(voltaCurta(b.angulo - a.angulo)) < 0.011);
  assert.ok(ler(100).distancia > 0);
});

test("a rotação recupera as faces opostas e mantém o recorte no sistema da câmera", () => {
  const g = new Group();
  const m = new Mesh(new BoxGeometry(1, 2, 3).toNonIndexed(), new MeshBasicMaterial());
  m.userData.pincel = true;
  m.position.set(14, 1, -3);
  g.add(m);
  const original = m.geometry.attributes.position.array.slice();
  assert.equal(podarCostas(g), 6);
  assert.equal(fatiar(g, { minimo: 1 }).malhas, 1);
  const vista = criarEixos();
  const q = new Vector3();
  for (const angulo of [0, Math.PI, Math.PI / 2, -Math.PI / 2, -0.38, 0]) {
    vista.orientar(angulo);
    orientarMalhas([m], vista);
    const { index, attributes: { position, normal }, drawRange } = m.geometry;
    const topo = drawRange.count;
    assert.equal(topo, 18);
    const rc = m.userData.recortavel;
    const caixas = [];
    assert.equal(rc.recortar((c) => (caixas.push(c), true), vista), 6);
    assert.deepEqual([...rc.copia.geometry.index.array.slice(0, topo)], [...index.array.slice(0, topo)]);
    for (let i = 0; i < topo; i++) {
      const k = index.getX(i);
      assert.ok(q.fromBufferAttribute(normal, k).dot(vista.olhar) > 0);
      q.fromBufferAttribute(position, k).applyMatrix4(m.matrixWorld);
      const x = q.dot(vista.direita), y = q.dot(vista.acima);
      assert.ok(caixas.some((c) => c.x0 <= x && c.x1 >= x && c.y0 <= y && c.y1 >= y));
    }
    assert.deepEqual(position.array, original);
  }
});

test("o cartaz da mesa sai inteiro sob os controles e volta quando se afasta, em qualquer rotação", () => {
  const placa = new Sprite();
  placa.scale.set(1, .6, 1);
  placa.userData.rotulo = "You";
  ajustarCartazesSoltos(placa);
  const vista = Object.assign(criarEixos(), { camera: 0, centro: new Vector3(), controles: { l: 340, a: 70 } });
  for (const angulo of [0, Math.PI / 2, -Math.PI, -1.15]) {
    vista.orientar(angulo);
    for (const px of [32, 82]) {
      vista.px = px;
      vista.tela = [195 / px, 268 / px];
      // Posição da placa em pixels CSS a partir do canto inferior esquerdo.
      const largura = (x, y) => {
        placa.position.copy(vista.direita).multiplyScalar((x - 195) / px)
          .addScaledVector(vista.acima, (y - 268) / px);
        vista.camera++;
        orientarMalhas([placa], vista);
        return placa.scale.x;
      };
      assert.ok(largura(180, 118) > 0);
      assert.equal(largura(180, 36), 0);
      assert.equal(largura(180, 79), 0, "só o pé atrás do painel");
      assert.ok(largura(180, 90) > 0);
      assert.equal(largura(182, 533), 0, "cortada no alto");
      if (px === 32) assert.ok(largura(365, 34) > 0, "ao lado dos botões");
    }
  }
});
