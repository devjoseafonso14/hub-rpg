// Testes do modo edição (src/ficha/editarCabecalho.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerCampos, numerosDaFicha } from "./campos.js";
import {
  acharNo, addCampo, addGrupo, addItem, caminhosMudados, criarRascunho, erroNoNome, escalar, formaDe, gruposCopiaveis,
  montarDado, mudarRolar, mudarValor, paraObjeto, planejar, renomear, resumo, rolarDe, salvarRascunho, tirar,
} from "./editarCabecalho.js";
import { moverCampos, praDisco, vazio, definirBonus, mexer } from "./estado.js";
import { rascunhoGerado } from "./fixtures/gerar.mjs";

const fixture = (nome) => readFileSync(new URL(`./fixtures/${nome}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const TEXTO = fixture("cabecalho.md");
const CAB = JSON.parse(fixture("cabecalho.json"));
const CAMINHOS = fixture("cabecalho.caminhos.txt").split("\n").filter(Boolean);

/** Rascunho da fixture; `porCaminho(r, c)` acha o id de um caminho de agora. */
const abrir = (texto = TEXTO, cab = CAB, caminhos = CAMINHOS) => criarRascunho(texto, cab, caminhos);
function id(r, caminho) {
  const andar = (nos, pre) => {
    for (const n of nos) {
      const c = pre ? `${pre}.${n.nome}` : n.nome;
      if (c === caminho) return n.id;
      const f = n.filhos && andar(n.filhos, c);
      if (f) return f;
    }
  };
  return andar(r.raiz, "");
}
const diferentes = (a, b) => {
  const x = a.split("\n");
  const y = b.split("\n");
  return x.length === y.length ? x.filter((l, i) => l !== y[i]).length : -1;
};

test("sem mudança: o texto volta igual, byte a byte (LF, CRLF e BOM)", () => {
  for (const t of [TEXTO, TEXTO.replace(/\n/g, "\r\n"), "\uFEFF" + TEXTO]) {
    const r = abrir(t);
    assert.equal(planejar(r).texto, t);
    assert.equal(resumo(r).vazio, true);
  }
});

test("mudar um valor muda só aquela linha (no 1º nível e dentro de grupo), corpo igual", () => {
  for (const t of [TEXTO, TEXTO.replace(/\n/g, "\r\n"), "\uFEFF" + TEXTO]) {
    for (const [c, v] of [["lv", "2"], ["atributos.força", "7"], ["atributos.mente.foco", "4"], ["armas.faca.dano", "1d6"]]) {
      const r = abrir(t);
      const p = planejar(mudarValor(r, id(r, c), v));
      assert.equal(p.erro, undefined, c);
      assert.equal(diferentes(t, p.texto), 1, c);
      assert.ok(p.texto.endsWith(t.slice(t.indexOf("# Corpo"))), c);
    }
  }
  const r = abrir();
  const p = planejar(mudarValor(r, id(r, "lv"), "2"));
  assert.match(p.texto, /\nlv: 2\n/);
});

test("comentário no fim da linha mexida e texto de várias linhas: some com aviso", () => {
  const r = abrir();
  const p = planejar(mudarValor(r, id(r, "fim"), "x"));
  assert.match(p.texto, /\nfim: x\n/);
  assert.equal(p.perdas.length, 1);
  const q = planejar(mudarValor(r, id(r, "historia"), "curta"));
  assert.match(q.texto, /\nhistoria: curta\nresumo:/);
  assert.equal(q.perdas.length, 1);
});

test("tirar leva as linhas do campo e os comentários de cima", () => {
  const r = abrir();
  const p = planejar(tirar(r, id(r, "atributos.mente")));
  assert.ok(!p.texto.includes("comentário no meio"));
  assert.ok(!p.texto.includes("foco"));
  assert.match(p.texto, /  agilidade: 2\npv:/);
  // o último campo do grupo: o grupo fica `{}` (continua grupo)
  const s = criarRascunho("---\ng:\n  a: 1\n---\n", { g: { a: 1 } }, ["g", "g.a"]);
  assert.equal(planejar(tirar(s, id(s, "g.a"))).texto, "---\ng: {}\n---\n");
});

test("recuo: filho novo usa o recuo do 1º filho; grupo vazio usa a unidade do arquivo", () => {
  const quatro = criarRascunho("---\ng:\n    a: 1\nh: 2\n---\n", { g: { a: 1 }, h: 2 }, ["g", "g.a", "h"]);
  assert.equal(planejar(addCampo(quatro, id(quatro, "g"), "b", "2")).texto, "---\ng:\n    a: 1\n    b: 2\nh: 2\n---\n");
  const vazio1 = criarRascunho("---\ng:\nh: 1\n---\n", { g: null, h: 1 }, ["g", "h"]);
  assert.equal(acharNo(vazio1, id(vazio1, "g")).no.tipo, "grupo");
  assert.equal(planejar(addCampo(vazio1, id(vazio1, "g"), "x", "1")).texto, "---\ng:\n  x: 1\nh: 1\n---\n");
  const emLinha = criarRascunho("---\ng: {}\n---\n", { g: {} }, ["g"]);
  const p = planejar(addCampo(emLinha, id(emLinha, "g"), "x", "1"));
  assert.equal(p.texto, "---\ng:\n  x: 1\n---\n");
  assert.deepEqual(p.perdas, []);
  const comNota = criarRascunho("---\ng:  # nota\n  a: 1\n---\n", { g: { a: 1 } }, ["g", "g.a"]);
  assert.equal(planejar(addCampo(comNota, id(comNota, "g"), "b", "2")).texto, "---\ng:  # nota\n  a: 1\n  b: 2\n---\n");
});

test("grupo novo no fim, arquivo sem \\n no fim, CRLF nas linhas novas", () => {
  let r = criarRascunho("---\na: 1\n---", { a: 1 }, ["a"]);
  r = addGrupo(r, null, "g");
  r = addCampo(r, r.raiz.at(-1).id, "x", "1");
  assert.equal(planejar(r).texto, "---\na: 1\ng:\n  x: 1\n---");
  let c = criarRascunho("---\r\na: 1\r\n---\r\ncorpo\r\n", { a: 1 }, ["a"]);
  c = addCampo(c, null, "b", "2");
  assert.equal(planejar(c).texto, "---\r\na: 1\r\nb: 2\r\n---\r\ncorpo\r\n");
});

test("sem cabeçalho: cria um no topo; cabeçalho sem fim: erro", () => {
  const r = addCampo(criarRascunho("# Corpo\n\ntexto\n", {}, []), null, "pv", "3");
  assert.equal(planejar(r).texto, "---\npv: 3\n---\n# Corpo\n\ntexto\n");
  assert.equal(planejar(criarRascunho("# só\n", {}, [])).texto, "# só\n");
  const q = criarRascunho("---\npv: 3\ncorpo\n", {}, []);
  assert.equal(q.quebrado, true);
  assert.ok(planejar(addCampo(q, null, "x", "1")).erro);
});

test("chave repetida, YAML que o HUB não leu ou linha estranha: erro, nada muda", () => {
  const dup = criarRascunho("---\na: 1\na: 2\n---\n", { a: 2 }, ["a"]);
  assert.match(planejar(addCampo(dup, null, "b", "1")).erro, /duas vezes/);
  const quebrado = criarRascunho("---\na: [1\nb: 2\n---\n", {}, []);
  assert.ok(planejar(addCampo(quebrado, null, "c", "1")).erro);
  // linha que não é chave dentro de um grupo mexido
  const estranho = criarRascunho("---\ng:\n  a: 1\n  ? b\n---\n", { g: { a: 1, b: null } }, ["g", "g.a"]);
  assert.ok(planejar(mudarValor(estranho, id(estranho, "g.a"), "2")).erro);
  // e o salvar não grava nada
  let gravou = 0;
  return salvarRascunho({ writeFile: async () => gravou++ }, "R", "f.md", addCampo(dup, null, "b", "1")).then(
    () => assert.fail("devia recusar"),
    () => assert.equal(gravou, 0),
  );
});

test("prova cruzada: o texto gerado é o da fixture (o Rust lê ela) e o leitor entende igual", () => {
  const r = rascunhoGerado();
  const p = planejar(r);
  assert.equal(p.erro, undefined);
  assert.equal(p.texto, fixture("cabecalho-gerado.md"));
  const quis = JSON.parse(fixture("cabecalho-gerado.json"));
  const tipos = (c) => c.lista.map((n) => [n.caminho, n.tipo]);
  assert.deepEqual(tipos(lerCampos(paraObjeto(r.raiz))), tipos(lerCampos(quis)));
  assert.deepEqual(numerosDaFicha(lerCampos(paraObjeto(r.raiz))), numerosDaFicha(lerCampos(quis)));
  for (const s of ["true", "No", "~", "null", "-", "a: b", "x #y", " a", "1_000", "0o7", ".5", "\t", "é"]) {
    assert.ok(escalar(s) !== s || s === "é", s);
  }
});

test("nomes: vazio, com ponto, longo, repetido (sem acento), reservados", () => {
  const r = abrir();
  const g = id(r, "atributos");
  assert.ok(erroNoNome(r, g, "  "));
  assert.ok(erroNoNome(r, g, "a.b"));
  assert.ok(erroNoNome(r, g, "x".repeat(61)));
  assert.ok(erroNoNome(r, g, "Forca"));
  assert.ok(erroNoNome(r, g, "rolar"));
  assert.ok(erroNoNome(r, null, "ordem"));
  assert.equal(erroNoNome(r, g, "vigor"), null);
  assert.equal(erroNoNome(r, g, "força", id(r, "atributos.força")), null);
});

test("renomear corrige as contas e os dados que usavam o campo", () => {
  const cab = { atributos: { força: 6 }, ca: "3+força", pv: "5/10+força", arma: { dano: "1d4+força" }, total: "atributos.força+1" };
  const texto = "---\natributos:\n  força: 6\nca: 3+força\npv: 5/10+força\narma:\n  dano: 1d4+força\ntotal: atributos.força+1\n---\n";
  let r = criarRascunho(texto, cab, ["atributos", "atributos.força", "ca", "pv", "arma", "arma.dano", "total"]);
  r = renomear(r, id(r, "atributos.força"), "vigor");
  const o = paraObjeto(r.raiz);
  assert.equal(o.ca, "3+vigor");
  assert.equal(o.pv, "5/10+vigor");
  assert.equal(o.arma.dano, "1d4+vigor");
  assert.equal(o.total, "vigor+1");
  const s = resumo(r);
  assert.deepEqual(s.renomeados, ["atributos.força → atributos.vigor"]);
  assert.deepEqual(s.quebrados, []);
  assert.deepEqual([...caminhosMudados(r)], [["atributos.força", "atributos.vigor"]]);
  // grupo renomeado: os filhos mudam de caminho; a conta pelo nome continua igual
  let g = criarRascunho(texto, cab, []);
  g = renomear(g, id(g, "atributos"), "attr");
  assert.equal(paraObjeto(g.raiz).ca, "3+força");
  assert.deepEqual([...caminhosMudados(g)], [["atributos", "attr"], ["atributos.força", "attr.força"]]);
  // tirar um campo usado: o resumo avisa
  const sem = criarRascunho(texto, cab, []);
  const t = resumo(tirar(sem, id(sem, "atributos.força")));
  assert.deepEqual(t.tirados, ["atributos.força"]);
  assert.deepEqual(t.quebrados.sort(), ["arma.dano", "ca", "pv", "total"]);
});

test("forma de um item: números zerados, contas, dados e rolar iguais", () => {
  const cab = {
    armas: { pistola: { acerto: "1d20+2", dano: "1d6+força", carga: "6/6", municao: "3/10+força", peso: "2 kg", nome: "Pistola", tags: ["a"], n: 3, rolar: "acerto" } },
    força: 2,
  };
  const r = criarRascunho("---\n---\n", cab, []);
  const fonte = acharNo(r, id(r, "armas.pistola")).no.filhos;
  const forma = Object.fromEntries(formaDe(fonte).map((n) => [n.nome, n.valor ?? n.itens]));
  assert.deepEqual(forma, { acerto: "1d20+2", dano: "1d6+força", carga: "0/0", municao: "0/10+força", peso: "0 kg", nome: "", tags: [], n: "0", rolar: "acerto" });
  const g = addItem(r, id(r, "armas"), "faca", formaDe(fonte));
  assert.equal(rolarDe(acharNo(g, id(g, "armas.faca")).no), "acerto");
  assert.deepEqual(resumo(g).adicionados, ["armas.faca"]);
  assert.deepEqual(gruposCopiaveis(g).map((x) => x.rotulo), ["armas", "armas › pistola", "armas › faca"]);
});

test("rolar pela tela e dado montado com atributo", () => {
  let r = criarRascunho("---\n---\n", { atributos: { força: 6 }, arma: { acerto: "1d20", dano: "1d4" }, outra: { força: 1 } }, []);
  const arma = id(r, "arma");
  r = mudarRolar(r, arma, "dano");
  assert.equal(paraObjeto(r.raiz).arma.rolar, "dano");
  r = mudarRolar(r, arma, "");
  assert.equal(paraObjeto(r.raiz).arma.rolar, undefined);
  // "força" tem dois donos: vai o caminho inteiro
  assert.equal(montarDado(r, arma, { quantos: 1, lados: 4, somar: ["atributos.força"], fixo: -1 }), "1d4+atributos.força-1");
  const s = criarRascunho("---\n---\n", { atributos: { força: 6 }, arma: { dano: "1d4" } }, []);
  assert.equal(montarDado(s, id(s, "arma"), { quantos: 2, lados: 6, somar: ["atributos.força"] }), "2d6+força");
});

test("salvar: Cancelar não grava; sem mudança não grava; com mudança grava uma vez com o original", async () => {
  const chamadas = [];
  const api = { writeFile: async (...a) => chamadas.push(a) };
  const r = abrir();
  await salvarRascunho(api, "R", "f.md", r);
  assert.equal(chamadas.length, 0);
  const m = await salvarRascunho(api, "R", "f.md", mudarValor(r, id(r, "lv"), "3"));
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0][3], TEXTO);
  assert.equal(m.size, 0);
});

test("estado em jogo segue o nome novo, sem repetir e sem perder bônus", () => {
  let e = definirBonus(mexer(vazio(), "atributos.força", 6, -1), "atributos.força", 2);
  e = mexer(e, "atributos.vigor", 1, 1); // já existia uma entrada no destino
  e = mexer(e, "pv", 9, -1);
  const novo = praDisco(moverCampos(e, new Map([["atributos.força", "atributos.vigor"]])));
  assert.deepEqual(novo.campos, { "atributos.vigor": { atual: 5, base: 6, bonus: 2 }, pv: { atual: 8, base: 9 } });
  assert.equal(moverCampos(e, new Map()), e);
});

test("rolar do grupo segue o dado renomeado e sai junto com ele", () => {
  const cab = { arma: { acerto: "1d20", dano: "1d4", rolar: "Dano" } };
  const texto = "---\narma:\n  acerto: 1d20\n  dano: 1d4\n  rolar: Dano\n---\n";
  const r = criarRascunho(texto, cab, ["arma", "arma.acerto", "arma.dano", "arma.rolar"]);
  const ren = renomear(r, id(r, "arma.dano"), "golpe");
  assert.equal(paraObjeto(ren.raiz).arma.rolar, "golpe");
  assert.equal(planejar(ren).texto, "---\narma:\n  acerto: 1d20\n  golpe: 1d4\n  rolar: golpe\n---\n");
  // outro campo renomeado não mexe no rolar
  assert.equal(paraObjeto(renomear(r, id(r, "arma.acerto"), "mira").raiz).arma.rolar, "Dano");
  const sem = tirar(r, id(r, "arma.dano"));
  assert.equal(paraObjeto(sem.raiz).arma.rolar, undefined);
  assert.equal(planejar(sem).texto, "---\narma:\n  acerto: 1d20\n---\n");
});

test("caracteres que o YAML lê como quebra de linha vão escapados nas aspas", () => {
  for (const c of ["\u0085", "\u2028", "\u2029", "\u007f"]) {
    const e = escalar(`a${c}b`);
    assert.ok(!e.includes(c), JSON.stringify(e));
    assert.equal(JSON.parse(e), `a${c}b`);
  }
});

test("grupo esvaziado com comentário na linha: avisa que o comentário some", () => {
  const r = criarRascunho("---\ng:  # nota\n  a: 1\n---\n", { g: { a: 1 } }, ["g", "g.a"]);
  const p = planejar(tirar(r, id(r, "g.a")));
  assert.equal(p.texto, "---\ng: {}\n---\n");
  assert.equal(p.perdas.length, 1);
});

test("fase D: valor fixo marca, desmarca e acompanha renomear e tirar", async () => {
  const { marcarValor, valoresDe } = await import("./editarCabecalho.js");
  const texto = "---\nforça: 3\nataque:\n  bônus: 2\n---\n";
  let r = criarRascunho(texto, { força: 3, ataque: { bônus: 2 } }, ["força", "ataque", "ataque.bônus"]);
  r = marcarValor(r, "força", true);
  r = marcarValor(r, "força", true); // repetido não entra duas vezes
  r = marcarValor(r, "ataque.bônus", true);
  assert.deepEqual(valoresDe(r), ["força", "ataque.bônus"]);
  assert.equal(lerCampos(paraObjeto(r.raiz)).porCaminho.get("força").tipo, "valor");
  r = renomear(r, id(r, "ataque"), "golpe");
  assert.deepEqual(valoresDe(r), ["força", "golpe.bônus"]);
  r = renomear(r, id(r, "força"), "vigor");
  assert.deepEqual(valoresDe(r), ["vigor", "golpe.bônus"]);
  r = tirar(r, id(r, "golpe"));
  assert.deepEqual(valoresDe(r), ["vigor"]);
  r = marcarValor(r, "vigor", false);
  assert.equal(paraObjeto(r.raiz).valores, undefined); // lista vazia tira a linha
  assert.ok(erroNoNome(r, null, "valores"));
  // o Salvar escreve uma linha só de valores
  let escrito = "";
  const s = marcarValor(criarRascunho(texto, { força: 3, ataque: { bônus: 2 } }, ["força", "ataque", "ataque.bônus"]), "força", true);
  await salvarRascunho({ writeFile: async (_r, _f, t) => (escrito = t) }, "R", "f.md", s);
  assert.equal(escrito.split("\n").filter((l) => l.startsWith("valores")).length, 1);
  assert.ok(escrito.includes("força: 3"));
});

test("fase G: em branco zera números e textos e mantém contas, dados e chaves do HUB", async () => {
  const { emBranco } = await import("./editarCabecalho.js");
  const texto = "---\nnome: Lia # quem\nforça: 3\npv: 9/16\nca: 3+força\narma:\n  dano: 1d4+força\n  rolar: dano\nitens:\n  - corda\nmolde: Fortaleza\nvalores: [força]\n---\nCorpo\n";
  const cab = { nome: "Lia", força: 3, pv: "9/16", ca: "3+força", arma: { dano: "1d4+força", rolar: "dano" }, itens: ["corda"], molde: "Fortaleza", valores: ["força"] };
  const r = criarRascunho(texto, cab, ["nome", "força", "pv", "ca", "arma", "arma.dano", "arma.rolar", "itens", "molde", "valores"]);
  const t = planejar(emBranco(r)).texto;
  assert.ok(t.includes("força: 0\n"));
  assert.ok(t.includes("pv: 0/0\n"));
  assert.ok(t.includes("ca: 3+força\n"));
  assert.ok(t.includes("  dano: 1d4+força\n"));
  assert.ok(t.includes("  rolar: dano\n"));
  assert.ok(t.includes("molde: Fortaleza\n"));
  assert.ok(t.includes("valores: [força]\n"));
  assert.ok(!t.includes("corda"));
  assert.ok(!t.includes("Lia"));
  assert.ok(t.endsWith("---\nCorpo\n"));
});
