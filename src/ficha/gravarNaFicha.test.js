// Testes do "Gravar na ficha" (src/ficha/gravarNaFicha.js) e da leitura do cabeçalho como texto
// (src/ficha/cabecalhoTexto.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { caminhosDoTexto } from "./cabecalhoTexto.js";
import { lerCampos } from "./campos.js";
import { definirBonus, mexer, vazio } from "./estado.js";
import { mensagemDoResultado, mudancasParaGravar, textoDaConfirmacao, trocarValores } from "./gravarNaFicha.js";

const fixture = (nome) => readFileSync(new URL(`./fixtures/${nome}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("caminhos do texto: os mesmos do Rust (mesma fixture), com CRLF e BOM", () => {
  const t = fixture("cabecalho.md");
  const esperado = fixture("cabecalho.caminhos.txt").split("\n").filter(Boolean);
  assert.deepEqual(caminhosDoTexto(t), esperado);
  assert.deepEqual(caminhosDoTexto(t.replace(/\n/g, "\r\n")), esperado);
  assert.deepEqual(caminhosDoTexto("\uFEFF" + t), esperado);
  assert.deepEqual(caminhosDoTexto("# sem cabeçalho\npv: 3\n"), []);
  assert.deepEqual(caminhosDoTexto("---\npv: 3\nsem fim\n"), []);
  assert.deepEqual(caminhosDoTexto("---\ng:\n\tpv: 3\nb: 1\n---\n"), ["g", "b"]); // recuo com tab fica de fora
});

const m = (caminho, antes, depois, tipo = "numero") => ({ caminho, tipo, antes, depois });

test("troca só o número, mantendo aspas, comentário, unidade e o máximo", () => {
  const t = [
    "---",
    "pv: 9/10+resistência # vida",
    'ps: "8"',
    "peso: 12 kg",
    "lv: 1   # nível",
    "arma:",
    "  carga: 6/6",
    "outra:",
    "  carga: 6/6",
    "---",
    "# Corpo",
    "pv: 9/10+resistência",
    "",
  ].join("\n");
  const r = trocarValores(t, [m("pv", 9, 7, "recurso"), m("ps", 8, 6.5), m("peso", 12, 10), m("lv", 1, 2), m("arma.carga", 6, 5, "recurso")]);
  assert.deepEqual(r.fora, []);
  assert.equal(
    r.texto,
    [
      "---",
      "pv: 7/10+resistência # vida",
      'ps: "6.5"',
      "peso: 10 kg",
      "lv: 2   # nível",
      "arma:",
      "  carga: 5/6",
      "outra:",
      "  carga: 6/6",
      "---",
      "# Corpo",
      "pv: 9/10+resistência",
      "",
    ].join("\n"),
  );
});

test("o corpo volta igual, byte a byte (CRLF, BOM, linhas misturadas)", () => {
  const corpo = "# Corpo\r\npv: 9\n---\npv: 9\r\n\r\nfim";
  const t = "\uFEFF---\r\npv: 9\r\n---\r\n" + corpo;
  const r = trocarValores(t, [m("pv", 9, 3)]);
  assert.equal(r.texto, "\uFEFF---\r\npv: 3\r\n---\r\n" + corpo);
  // sem mudança nenhuma: texto idêntico
  assert.equal(trocarValores(t, []).texto, t);
});

test("fica de fora: valor diferente, chave repetida, YAML em linha, bloco, sem cabeçalho", () => {
  const t = "---\npv: 8\nmesmo: 1\nmesmo: 2\nem linha: { a: 1 }\ng: { x: 1 }\nb: |\n  1\ntexto: \"9\\n\"\nrec: 9\n---\n";
  const r = trocarValores(t, [m("pv", 9, 7), m("mesmo", 2, 3), m("g.x", 1, 2), m("b", 1, 2), m("texto", 9, 1), m("rec", 9, 3, "recurso"), m("nao", 1, 2)]);
  assert.deepEqual(r.gravados, []);
  assert.equal(r.texto, t);
  assert.equal(r.fora.length, 7);
  const sem = trocarValores("# só corpo\npv: 9\n", [m("pv", 9, 1)]);
  assert.deepEqual(sem.fora, ["pv"]);
  assert.equal(sem.texto, "# só corpo\npv: 9\n");
  // número não finito nunca vai pro texto
  assert.deepEqual(trocarValores("---\npv: 9\n---\n", [m("pv", 9, NaN)]).fora, ["pv"]);
});

test("mudanças: só número e atual de atual/máximo mexidos; bônus nunca vai", () => {
  const c = lerCampos({ pv: "9/16", força: 6, ca: "3+força", dano: "1d6", arma: { carga: "6/6" } });
  let e = mexer(vazio(), "pv", 9, -2);
  e = definirBonus(e, "força", 2);
  e = definirBonus(e, "ca", 1);
  e = mexer(e, "arma.carga", 6, -1);
  e = mexer(e, "arma.carga", 6, 1); // voltou ao da ficha: não vai
  const mud = mudancasParaGravar(c, e);
  assert.deepEqual(mud, [m("pv", 9, 7, "recurso")]);
  assert.equal(textoDaConfirmacao(c, [m("arma.carga", 6, 5.5, "recurso")]), "arma › carga: 6 → 5,5");
  assert.equal(mensagemDoResultado(c, { gravados: ["pv"], fora: ["arma.carga"] }).startsWith("Gravado na ficha: pv."), true);
  assert.deepEqual(mudancasParaGravar(c, null), []);
});
