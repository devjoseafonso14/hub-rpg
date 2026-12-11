// Testes da busca numa pasta (`dentroDe`) e de que a busca sem pasta continua igual.
import assert from "node:assert/strict";
import { test } from "node:test";
import { acharPasta, dentroDe, procurar, separarPasta } from "./procura.js";
import { normalizarComMapa } from "./texto.js";

const item = (caminho, extra = {}) => ({
  caminho,
  nome: caminho.split("/").pop().replace(/\.[^.]+$/, ""),
  extensao: caminho.split(".").pop(),
  ...extra,
});

test("dentroDe: arquivo na pasta e em subpasta", () => {
  assert.equal(dentroDe(item("NPCs/Bruna.md"), "NPCs"), true);
  assert.equal(dentroDe(item("NPCs/Vilões/Rei.md"), "NPCs"), true);
  assert.equal(dentroDe(item("NPCs/Vilões/Rei.md"), "NPCs/Vilões"), true);
  assert.equal(dentroDe(item("NPCs/Bruna.md"), "NPCs/Vilões"), false);
});

test("dentroDe: página da pasta e de subpasta (ao lado da pasta)", () => {
  assert.equal(dentroDe(item("NPCs.md", { pasta: "NPCs" }), "NPCs"), true);
  assert.equal(dentroDe(item("NPCs/Vilões.md", { pasta: "NPCs/Vilões" }), "NPCs"), true);
  assert.equal(dentroDe(item("NPCs.md", { pasta: "NPCs" }), "NPCs/Vilões"), false);
});

test("dentroDe: pasta vizinha de nome parecido fica fora", () => {
  assert.equal(dentroDe(item("NPCs antigos/Velho.md"), "NPCs"), false);
  assert.equal(dentroDe(item("NPCs antigos.md", { pasta: "NPCs antigos" }), "NPCs"), false);
  assert.equal(dentroDe(item("NPCs.md"), "NPCs"), false); // arquivo solto com o mesmo nome
});

test("dentroDe: sem pasta, tudo está dentro", () => {
  assert.equal(dentroDe(item("qualquer.md"), null), true);
});

// RPG de mentira, com o texto já "lido"
const itens = [
  item("NPCs.md", { pasta: "NPCs", nome: "NPCs" }),
  item("NPCs/Bruna.md"),
  item("NPCs/Vilões/Rei Sombrio.md"),
  item("NPCs antigos/Velho.md"),
  item("Locais/Taverna do Dragão.md"),
  item("Regras/combate.pdf"),
];
const docs = new Map(
  [
    ["NPCs/Bruna.md", "Bruna trabalha na taverna e conhece o dragão."],
    ["NPCs/Vilões/Rei Sombrio.md", "O rei quer o dragão."],
    ["NPCs antigos/Velho.md", "O velho viu o dragão uma vez."],
    ["Locais/Taverna do Dragão.md", "A taverna fica perto da ponte. Dragão na placa."],
  ].map(([c, t]) => [c, { partes: [{ texto: t, pagina: null, ...normalizarComMapa(t) }] }]),
);
docs.set("Regras/combate.pdf", {
  partes: ["Iniciativa e ataque.", "O dragão ataca duas vezes."].map((t, p) => ({ texto: t, pagina: p + 1, ...normalizarComMapa(t) })),
});
const caminhos = (lista) => lista.map((i) => i.caminho ?? i.item.caminho);

test("procurar com pasta: só devolve o que está dentro", () => {
  const r = procurar(itens, docs, "dragao", "NPCs");
  assert.deepEqual(caminhos(r.arquivos), []);
  assert.deepEqual(caminhos(r.conteudo).sort(), ["NPCs/Bruna.md", "NPCs/Vilões/Rei Sombrio.md"]);
});

test("procurar com pasta: o caminho da pasta não conta como acerto de nome", () => {
  const r = procurar(itens, docs, "npc", "NPCs");
  assert.deepEqual(caminhos(r.arquivos), ["NPCs.md"]); // só a página, pelo nome dela
  const r2 = procurar(itens, docs, "viloes", "NPCs");
  assert.deepEqual(caminhos(r2.arquivos), ["NPCs/Vilões/Rei Sombrio.md"]); // subpasta conta
});

test("procurar sem pasta: igual à busca de sempre (regressão)", () => {
  const r = procurar(itens, docs, "dragão");
  assert.deepEqual(caminhos(r.arquivos), ["Locais/Taverna do Dragão.md"]);
  // mesmo total: em ordem de nome
  assert.deepEqual(caminhos(r.conteudo), [
    "NPCs/Bruna.md",
    "Regras/combate.pdf",
    "NPCs/Vilões/Rei Sombrio.md",
    "Locais/Taverna do Dragão.md",
    "NPCs antigos/Velho.md",
  ]);
  const pdf = r.conteudo.find((c) => c.item.extensao === "pdf");
  assert.deepEqual(pdf.paginas, [2]);
  assert.equal(pdf.trechos[0].achado, "dragão");
  assert.equal(pdf.trechos[0].pagina, 2);
  // nome com erro de digitação e caminho inteiro continuam valendo
  assert.deepEqual(caminhos(procurar(itens, docs, "bruma").arquivos), ["NPCs/Bruna.md"]);
  assert.deepEqual(caminhos(procurar(itens, docs, "npcs antigos").arquivos), ["NPCs antigos/Velho.md"]);
  assert.deepEqual(procurar(itens, docs, "dragão", null), r);
  assert.deepEqual(procurar(itens, docs, "  "), { arquivos: [], conteudo: [] });
});

test("separarPasta: tira o filtro e deixa o resto", () => {
  assert.deepEqual(separarPasta("pasta:reinos dragão"), { termo: "dragão", pasta: "reinos" });
  assert.deepEqual(separarPasta("dragão PASTA:\"Reino do Norte\""), { termo: "dragão", pasta: "Reino do Norte" });
  assert.deepEqual(separarPasta("dragão"), { termo: "dragão", pasta: null });
  assert.deepEqual(separarPasta("compasta:x"), { termo: "compasta:x", pasta: null });
});

test("acharPasta: pelo nome sem acento, a mais rasa primeiro; inexistente = null", () => {
  const itens = [
    { caminho: "reinos/Norte/Capital.md", nome: "Capital" },
    { caminho: "bestiario/reinos/Lobo.md", nome: "Lobo" },
    { caminho: "Bestiário.md", nome: "Bestiário", pasta: "bestiario" },
  ];
  assert.equal(acharPasta(itens, "Reinos"), "reinos");
  assert.equal(acharPasta(itens, "norte"), "reinos/Norte");
  assert.equal(acharPasta(itens, "bestiario/reinos"), "bestiario/reinos");
  assert.equal(acharPasta(itens, "nada"), null);
});
