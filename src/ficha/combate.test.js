// Testes do combate (src/ficha/combate.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { adicionar, limparParams, mdDaArvore, MAX_FICHAS, mudarIniciativa, novoCombate, ordenar, proximo, sugerir, tirar } from "./combate.js";

const base = () => limparParams({});

test("params estranhos (layout importado) viram algo usável", () => {
  assert.deepEqual(base(), { fichas: [], campoOrdem: undefined, campoVida: undefined, vez: null, rodada: 1 });
  const p = limparParams({
    fichas: [{ caminho: "a.md", iniciativa: "12" }, { caminho: "a.md" }, { caminho: "../x.md" }, { caminho: "/x.md" }, { caminho: "x.pdf" }, { caminho: "a\\b.md" }, { caminho: "a\nb.md" }, null, 3, { caminho: "b.MD", iniciativa: "2d6" }],
    campoOrdem: "iniciativa", campoVida: 5, vez: "zz.md", rodada: -1,
  });
  assert.deepEqual(p, { fichas: [{ caminho: "a.md", iniciativa: 12 }, { caminho: "b.MD", iniciativa: 0 }], campoOrdem: "iniciativa", campoVida: undefined, vez: null, rodada: 1 });
  // "(nenhum)" escolhido fica null (não volta a sugerir); texto ruim = não escolhido
  assert.equal(limparParams({ campoOrdem: null }).campoOrdem, null);
  assert.equal(limparParams({ campoOrdem: " " }).campoOrdem, undefined);
  const muitas = Array.from({ length: 60 }, (_, i) => ({ caminho: `f${i}.md` }));
  assert.equal(limparParams({ fichas: muitas }).fichas.length, MAX_FICHAS);
});

test("ordem: maior primeiro, empate na ordem de entrada, negativo e decimal", () => {
  let p = base();
  for (const [c, n] of [["a.md", 10], ["b.md", 15], ["c.md", 10], ["d.md", -1.5], ["e.md", 10.5]]) p = adicionar(p, c, n);
  assert.deepEqual(ordenar(p.fichas).map((f) => f.caminho), ["b.md", "e.md", "a.md", "c.md", "d.md"]);
  assert.equal(adicionar(p, "a.md", 99), p); // repetida não entra
  assert.equal(ordenar(mudarIniciativa(p, "d.md", 20).fichas)[0].caminho, "d.md");
});

test("próximo: começa no topo, soma rodada ao voltar, pula as inválidas", () => {
  let p = adicionar(adicionar(adicionar(base(), "a.md", 3), "b.md", 2), "c.md", 1);
  p = proximo(p);
  assert.equal(p.vez, "a.md");
  p = proximo(proximo(p));
  assert.deepEqual([p.vez, p.rodada], ["c.md", 1]);
  p = proximo(p);
  assert.deepEqual([p.vez, p.rodada], ["a.md", 2]);
  p = proximo(p, (c) => c !== "b.md");
  assert.equal(p.vez, "c.md");
  assert.equal(proximo(p, () => false), p);
  const vazio = base();
  assert.equal(proximo(vazio), vazio); // lista vazia: nada muda
  assert.deepEqual(novoCombate(p), { ...p, vez: null, rodada: 1 });
});

test("tirar a da vez passa pra seguinte; a última volta ao topo; lista vazia", () => {
  let p = adicionar(adicionar(adicionar(base(), "a.md", 3), "b.md", 2), "c.md", 1);
  p = { ...p, vez: "b.md" };
  assert.equal(tirar(p, "b.md").vez, "c.md");
  assert.equal(tirar({ ...p, vez: "c.md" }, "c.md").vez, "a.md");
  assert.equal(tirar(p, "a.md").vez, "b.md");
  const so = { ...adicionar(base(), "a.md"), vez: "a.md" };
  assert.deepEqual(tirar(so, "a.md"), { ...so, fichas: [], vez: null });
});

test("sugestão de campo e .md da árvore", () => {
  assert.equal(sugerir(["PV", "pm"], "pv"), "PV");
  assert.equal(sugerir(["pm"], "pv"), null);
  const arvore = [
    { tipo: "pasta", nome: "Npc", caminho: "npc", pagina: "npc/npc.md", filhos: [{ tipo: "arquivo", nome: "goblin", caminho: "npc/goblin.md", extensao: "md" }] },
    { tipo: "arquivo", nome: "livro", caminho: "livro.pdf", extensao: "pdf" },
    { tipo: "arquivo", nome: "lyra", caminho: "lyra.md", extensao: "md" },
  ];
  assert.deepEqual(mdDaArvore(arvore).map((f) => f.caminho), ["npc/npc.md", "npc/goblin.md", "lyra.md"]);
  assert.deepEqual(mdDaArvore(null), []);
});
