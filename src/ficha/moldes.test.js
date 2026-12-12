// Testes dos moldes (src/ficha/moldes.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerCampos } from "./campos.js";
import { criarRascunho, definirMolde, moldeDe, planejar, resumo } from "./editarCabecalho.js";
import { acharMolde, rascunhoDepoisDeSalvar, caixaDoArrasto, caixasOrfas, ehPdf, emPorcento, fundoServe, moldeNovo, pdfGrandeDemais, textoDoErroPdf, moverCaixa, redimensionar, validarMolde } from "./moldes.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/moldes.json", import.meta.url), "utf8"));

test("mesma regra do Rust: a fixture boa passa e cada ruim é recusada", () => {
  for (const m of fixture.bons) assert.equal(validarMolde(m), null, m.nome);
  for (const [motivo, m] of fixture.ruins) assert.ok(validarMolde(m), motivo);
  assert.ok(validarMolde({ ...fixture.bons[0], folhas: [{ arquivo: "a.png", pagina: 1, caixas: [{ campo: "pv", x: NaN, y: 1, l: 5, a: 5 }] }] }));
  assert.equal(validarMolde(moldeNovo(" Novo ", "Fichas/a.png")), null);
  assert.equal(fundoServe("a\\..\\b.png"), false);
});

test("arrasto vira caixa em %, arredondada, sem sair da folha; menor que 1% não vale", () => {
  assert.deepEqual(caixaDoArrasto({ x: 30.123, y: 40 }, { x: 10, y: 20.555 }), { x: 10, y: 20.56, l: 20.12, a: 19.44 });
  assert.equal(caixaDoArrasto({ x: 10, y: 10 }, { x: 10.5, y: 30 }), null);
  assert.deepEqual(caixaDoArrasto({ x: -5, y: 90 }, { x: 120, y: 130 }), { x: 0, y: 90, l: 100, a: 10 });
  assert.deepEqual(emPorcento(150, 50, { left: 100, top: 0, width: 200, height: 100 }), { x: 25, y: 50 });
  assert.deepEqual(emPorcento(0, 500, { left: 100, top: 0, width: 200, height: 100 }), { x: 0, y: 100 });
});

test("mover e redimensionar não saem da folha nem ficam menores que 1%", () => {
  const c = { campo: "pv", x: 90, y: 5, l: 8, a: 4 };
  assert.deepEqual(moverCaixa(c, 10, -10), { ...c, x: 92, y: 0 });
  assert.deepEqual(redimensionar(c, 200, 5), { ...c, l: 10, a: 1 });
  for (const x of [moverCaixa(c, 10, -10), redimensionar(c, 200, 5)]) {
    assert.equal(validarMolde({ versao: 1, nome: "x", folhas: [{ arquivo: "a.png", pagina: 1, caixas: [x] }] }), null);
  }
});

test("achar o molde pelo nome sem acento, depois pelo arquivo; repetido avisa", () => {
  const lista = [
    { arquivo: "Fortaleza de Aço.json", nome: "Fortaleza de Aço" },
    { arquivo: "outro.json", nome: "fortaleza de aco" },
    { arquivo: "Sombras.json", nome: "Noite" },
  ];
  const a = acharMolde(lista, "FORTALEZA DE ACO");
  assert.equal(a.molde.arquivo, "Fortaleza de Aço.json");
  assert.ok(a.aviso);
  assert.equal(acharMolde(lista, "sombras").molde.arquivo, "Sombras.json");
  assert.equal(acharMolde(lista, "Nada").molde, null);
  assert.ok(acharMolde(lista, "Nada").aviso);
  assert.deepEqual(acharMolde(lista, ""), { molde: null, aviso: null });
});

test("caixas de campos que a ficha não tem são contadas", () => {
  const campos = lerCampos({ atributos: { força: 6 }, pv: "9/10" });
  assert.equal(caixasOrfas(fixture.bons[0], campos), 0);
  assert.equal(caixasOrfas(fixture.bons[1], lerCampos({ x: 1 })), 1);
});

test("molde: é do HUB (não vira campo) e muda pelo rascunho do Editar", () => {
  assert.deepEqual(lerCampos({ molde: "F", pv: 3 }).lista.map((n) => n.caminho), ["pv"]);
  const texto = "---\nnome: Ana\npv: 3\n---\ncorpo\n";
  const r = criarRascunho(texto, { nome: "Ana", pv: 3 }, ["nome", "pv"]);
  const com = definirMolde(r, "Fortaleza de Aço");
  assert.equal(moldeDe(com), "Fortaleza de Aço");
  assert.equal(planejar(com).texto, "---\nmolde: Fortaleza de Aço\nnome: Ana\npv: 3\n---\ncorpo\n");
  assert.deepEqual(resumo(com).adicionados, ["molde"]);
  // trocar e tirar
  const lido = criarRascunho(planejar(com).texto, { molde: "Fortaleza de Aço", nome: "Ana", pv: 3 }, ["molde", "nome", "pv"]);
  assert.equal(planejar(definirMolde(lido, "Outro")).texto, "---\nmolde: Outro\nnome: Ana\npv: 3\n---\ncorpo\n");
  assert.equal(planejar(definirMolde(lido, "")).texto, texto);
  assert.equal(resumo(lido).vazio, true);
});

test("depois do Salvar, o rascunho é o molde salvo (não o que estava no disco antes)", () => {
  const velho = fixture.bons[0];
  const salvo = { ...velho, folhas: [{ ...velho.folhas[0], caixas: [] }] };
  const r = { arquivo: "Fortaleza.json", original: velho, molde: salvo };
  assert.deepEqual(rascunhoDepoisDeSalvar(r, { arquivo: "Fortaleza.json", nome: "Fortaleza" }), { arquivo: "Fortaleza.json", original: salvo, molde: salvo });
  assert.equal(rascunhoDepoisDeSalvar({ arquivo: null, original: null, molde: salvo }, { arquivo: "F.json" }), null);
});

test("PDF como fundo (fase C): aceito, medido antes de ler e erros com texto curto", () => {
  assert.equal(fundoServe("Fichas/ficha.PDF"), true);
  assert.equal(fundoServe("a.gif"), false);
  assert.equal(ehPdf("x/Y.Pdf"), true);
  assert.equal(ehPdf("y.png"), false);
  assert.equal(validarMolde(moldeNovo("P", "a.pdf", 2)), null);
  assert.equal(pdfGrandeDemais({ tamanho: 50 * 1024 * 1024 }), null);
  assert.ok(pdfGrandeDemais({ tamanho: 50 * 1024 * 1024 + 1 }));
  assert.ok(pdfGrandeDemais(undefined));
  assert.equal(textoDoErroPdf({ name: "PasswordException", message: "x" }), "o PDF tem senha");
  assert.equal(textoDoErroPdf({ name: "InvalidPDFException" }), "não é um PDF que dá pra abrir");
  assert.equal(textoDoErroPdf(new Error("outro")), "outro");
});

test("fase D: rolar da caixa soma o campo em jogo e avisa se ele não existe", async () => {
  const { rolagemDaCaixa, estiloDaFonte, comFonte } = await import("./moldes.js");
  const { calcular } = await import("./campos.js");
  const campos = lerCampos({ força: 3, nome: "Lia", valores: ["força"] });
  const calc = calcular(campos, null);
  const r = rolagemDaCaixa({ qtd: 1, lados: 20, soma: "força", bonus: -1 }, campos, calc);
  assert.deepEqual(r.partes, [{ sinal: 1, dado: { n: 1, m: 20 } }, { sinal: 1, numero: 3 }, { sinal: 1, numero: -1 }]);
  assert.equal(r.texto, "1d20+força-1");
  assert.ok(rolagemDaCaixa({ qtd: 1, lados: 20, soma: "sumiu" }, campos, calc).aviso);
  assert.ok(rolagemDaCaixa({ qtd: 1, lados: 20, soma: "nome" }, campos, calc).aviso);
  assert.deepEqual(rolagemDaCaixa({ qtd: 2, lados: 6, soma: null }, campos, calc).partes, [{ sinal: 1, dado: { n: 2, m: 6 } }]);
  assert.deepEqual(estiloDaFonte({ tamanho: 50, peso: 700 }, { peso: 400 }), { fontSize: "50cqh", fontWeight: 400 });
  assert.deepEqual(estiloDaFonte(undefined, { tamanho: "auto" }), {});
  // sem chave vazia: tirar a última propriedade tira a fonte
  assert.deepEqual(comFonte(comFonte({ campo: "x" }, "peso", 700), "peso", undefined), { campo: "x" });
});

test("fase E1: dividir em iguais, em % exatos e recusas sem mudar nada", async () => {
  const { dividir } = await import("./moldes.js");
  const c = { campo: "pv", x: 10, y: 10, l: 60, a: 30, fonte: { peso: 700 }, rotulo: "PV" };
  assert.deepEqual(dividir(c, 1, 1).caixas, [c]);
  const r = dividir(c, 3, 2).caixas;
  assert.equal(r.length, 6);
  assert.deepEqual(r[0], { fonte: { peso: 700 }, campo: "pv", x: 10, y: 10, l: 30, a: 10 });
  assert.equal(r[5].campo, "");
  assert.equal(r[5].x, 40);
  assert.equal(r[5].rotulo, undefined); // o rótulo é da caixa original, não das partes
  const e = dividir(c, 1, 2, [30, 70]).caixas;
  assert.deepEqual([e[0].l, e[1].x, e[1].l], [18, 28, 42]);
  assert.ok(dividir(c, 1, 2, [30, 60]).erro);
  assert.ok(dividir(c, 1, 2, [30]).erro);
  assert.ok(dividir(c, 31, 1).erro);
  assert.ok(dividir({ ...c, l: 10 }, 1, 30).erro); // menor que 1%
});

test("fase E2: rótulo ao lado ou em cima, empate fixo e sugestão sem chute", async () => {
  const { rotuloDaCaixa, sugerirCampo, aprenderDe, rotulosDosItens } = await import("./moldes.js");
  const caixa = { x: 20, y: 20, l: 10, a: 4 };
  const esq = { texto: "FORÇA", x: 10, y: 20.5, l: 8, a: 3 };
  const cima = { texto: "PV:", x: 20, y: 14, l: 6, a: 4 };
  const longe = { texto: "Nome", x: 0, y: 0, l: 5, a: 3 };
  assert.equal(rotuloDaCaixa(caixa, [esq, longe]), "FORÇA");
  assert.equal(rotuloDaCaixa(caixa, [cima, esq, longe]), "PV:"); // 2% em cima x 2% à esquerda: cima vence
  assert.equal(rotuloDaCaixa(caixa, [longe]), null);
  assert.equal(rotuloDaCaixa(caixa, [{ texto: "dentro", x: 22, y: 21, l: 3, a: 2 }]), "dentro");
  // o nome no canto do próprio quadro vence o do quadro de cima; conta não é rótulo
  const canto = { texto: "PS:", x: 20.5, y: 20.2, l: 3, a: 1 };
  const conta = { texto: "10+res", x: 26, y: 20.2, l: 3, a: 1 };
  assert.equal(rotuloDaCaixa(caixa, [cima, conta, canto]), "PS:");
  assert.equal(rotuloDaCaixa(caixa, [{ texto: "valor", x: 22, y: 22.5, l: 3, a: 1 }, canto]), "PS:"); // o mais em cima
  assert.equal(rotuloDaCaixa(caixa, [conta]), null);
  assert.equal(rotuloDaCaixa(caixa, [{ texto: "1d10+3", x: 20, y: 18, l: 3, a: 1 }]), null);
  const campos = lerCampos({ atributos: { força: 3, fôlego: 2 }, pv: "9/16", defesa: 10 });
  assert.equal(sugerirCampo("FORÇA", campos, new Map()), "atributos.força");
  assert.equal(sugerirCampo("PV:", campos, new Map()), "pv");
  assert.equal(sugerirCampo("FO", campos, new Map()), null); // força e fôlego: ambíguo
  assert.equal(sugerirCampo("DEF", campos, new Map()), "defesa");
  const aprendidos = aprenderDe([
    { folhas: [{ caixas: [{ campo: "defesa", rotulo: "CA" }, { campo: "pv", rotulo: "Vida" }, { campo: "defesa", rotulo: "Vida" }] }] },
  ]);
  assert.equal(aprendidos.get("ca"), "defesa");
  assert.equal(aprendidos.has("vida"), false); // empate: nenhum
  assert.equal(sugerirCampo("CA", campos, aprendidos), "defesa");
  assert.equal(sugerirCampo("CA", lerCampos({ x: 1 }), aprendidos), null); // a ficha não tem o campo
  // itens do pdf.js: só texto com letra, em % da folha
  const itens = [{ str: "FORÇA", transform: [10, 0, 0, 10, 50, 100], width: 40 }, { str: "12", transform: [10, 0, 0, 10, 0, 0], width: 5 }];
  const rs = rotulosDosItens(itens, (m) => m, 200, 200);
  assert.deepEqual(rs, [{ texto: "FORÇA", x: 25, y: 45, l: 20, a: 5 }]);
});
