// Testes dos textos do Exportar/Importar (src/pacote.js), node --test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { avisoExportado, cardMuda, detalheCard, detalheEstados, entrouNovo, totalEstados } from "./pacote.js";

const estados = (o) => ({ novos: [], iguais: 0, ja_tem: [], sem_ficha: [], ignorados: 0, ...o });

test("card: o que completa e o que fica", () => {
  assert.equal(detalheCard(null), "");
  assert.equal(detalheCard({ entra: ["descricao", "capa"], ja_tem: [], jogadores_novos: 2 }), "completa: descrição, capa e 2 jogadores novos");
  assert.equal(detalheCard({ entra: ["sistema"], ja_tem: ["mestre"], jogadores_novos: 0 }), "completa: sistema; o que você já preencheu fica");
  assert.equal(detalheCard({ entra: [], ja_tem: ["mestre"], jogadores_novos: 0 }), "você já tem tudo; o que você já preencheu fica");
  assert.equal(cardMuda({ entra: [], ja_tem: ["x"], jogadores_novos: 0 }), false);
  assert.equal(cardMuda({ entra: [], ja_tem: [], jogadores_novos: 1 }), true);
});

test("estados: novos, já têm, iguais e sem ficha", () => {
  const e = estados({ novos: ["a.md", "b.md"], ja_tem: ["c.md"], iguais: 1, sem_ficha: ["d.md"] });
  assert.equal(detalheEstados(e), "2 fichas novas; 1 já tem e fica como está; 1 igual; 1 ficha não está aqui");
  assert.equal(totalEstados(e), 5);
  assert.equal(detalheEstados(estados({ iguais: 3 })), "você já tem tudo; 3 iguais");
});

test("entrou e exportado", () => {
  assert.deepEqual(entrouNovo({ card: { mestre: "Ana" }, estados: 2 }), ["o card", "2 estados de fichas"]);
  assert.deepEqual(entrouNovo({ card: null, estados: 0 }), []);
  assert.equal(avisoExportado(null), null);
  assert.equal(avisoExportado({ nome: "A.json", estados_fora: 0 }), "Exportado em “A.json”.");
  assert.equal(avisoExportado({ nome: "A.json", estados_fora: 3 }), "Exportado em “A.json”. 3 estados de fichas não couberam no arquivo.");
});
