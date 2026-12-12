// Testes dos moldes (src/ficha/moldes.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerCampos } from "./campos.js";
import { criarRascunho, definirMolde, moldeDe, planejar, resumo } from "./editarCabecalho.js";
import { LIM, comTodasAsPaginas, pdfDoMolde, acharMolde, rascunhoDepoisDeSalvar, caixaDoArrasto, caixasOrfas, ehPdf, emPorcento, fundoServe, moldeNovo, pdfGrandeDemais, textoDoErroPdf, moverCaixa, redimensionar, validarMolde } from "./moldes.js";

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
  const { rolagemDaCaixa, comFonte } = await import("./moldes.js");
  const { calcular } = await import("./campos.js");
  const campos = lerCampos({ força: 3, nome: "Lia", valores: ["força"] });
  const calc = calcular(campos, null);
  const r = rolagemDaCaixa({ qtd: 1, lados: 20, soma: "força", bonus: -1 }, campos, calc);
  assert.deepEqual(r.partes, [{ sinal: 1, dado: { n: 1, m: 20 } }, { sinal: 1, numero: 3 }, { sinal: 1, numero: -1 }]);
  assert.equal(r.texto, "1d20+força-1");
  assert.ok(rolagemDaCaixa({ qtd: 1, lados: 20, soma: "sumiu" }, campos, calc).aviso);
  assert.ok(rolagemDaCaixa({ qtd: 1, lados: 20, soma: "nome" }, campos, calc).aviso);
  assert.deepEqual(rolagemDaCaixa({ qtd: 2, lados: 6, soma: null }, campos, calc).partes, [{ sinal: 1, dado: { n: 2, m: 6 } }]);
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

test("T1: a letra da caixa vence a do molde chave a chave; % e pontos contam como uma só", async () => {
  const { fonteDaCaixa, comFonte, posicaoDoTexto, semFonteNasCaixas, caixasComFonte } = await import("./moldes.js");
  assert.deepEqual(fonteDaCaixa({ tamanho: 50, peso: 700, cor: "#112233" }, { pt: 12, peso: 400 }), { pt: 12, peso: 400, cor: "#112233" });
  assert.deepEqual(fonteDaCaixa({ pt: 12, alinhar: "esquerda" }, { tamanho: "auto" }), { tamanho: "auto", alinhar: "esquerda" });
  assert.deepEqual(fonteDaCaixa({ pt: 12 }, { giro: 90 }), { pt: 12, giro: 90 });
  assert.deepEqual(fonteDaCaixa(undefined, undefined), {});
  // pôr pontos tira o %, e o contrário
  assert.deepEqual(comFonte({ fonte: { tamanho: 50, peso: 700 } }, "pt", 12), { fonte: { peso: 700, pt: 12 } });
  assert.deepEqual(comFonte({ fonte: { pt: 12 } }, "tamanho", "auto"), { fonte: { tamanho: "auto" } });
  assert.deepEqual(posicaoDoTexto({ alinhar: "esquerda" }, { vertical: "baixo" }), { justifyContent: "flex-start", alignItems: "flex-end" });
  assert.deepEqual(posicaoDoTexto(undefined, undefined), {});
  const m = { versao: 1, nome: "M", folhas: [{ arquivo: "a.png", pagina: 1, caixas: [{ campo: "a", x: 0, y: 0, l: 5, a: 5, fonte: { pt: 9 }, rolar: { qtd: 1, lados: 6 } }, { campo: "b", x: 0, y: 0, l: 5, a: 5 }] }] };
  assert.equal(caixasComFonte(m), 1);
  const sem = semFonteNasCaixas(m);
  assert.equal(caixasComFonte(sem), 0);
  assert.deepEqual(sem.folhas[0].caixas[0], { campo: "a", x: 0, y: 0, l: 5, a: 5, rolar: { qtd: 1, lados: 6 } });
  assert.equal(sem.folhas[0].caixas[1], m.folhas[0].caixas[1]);
});

test("T1: o texto encolhe até caber, nunca passa do máximo e o automático tem teto", async () => {
  const { letraQueCabe, estiloDaCaixa, numeroDaRazao } = await import("./moldes.js");
  // texto curto em caixa larga: fica no máximo
  assert.equal(letraQueCabe("12", 10, 0.7), 0.7);
  // texto vazio: o máximo (nada a caber)
  assert.equal(letraQueCabe("", 2, 0.5), 0.5);
  // texto longo em caixa larga e baixa: encolhe
  const longo = "Motorista de aplicativo nas horas vagas";
  const s = letraQueCabe(longo, 8, 0.7);
  assert.ok(s < 0.7 && s > 0.05, `encolheu: ${s}`);
  // e cabe de verdade na conta (largura 0,6 por letra, folga 15%)
  assert.ok(letraQueCabe(longo, 8, s) === s);
  // mais texto, letra menor
  assert.ok(letraQueCabe(longo + " " + longo, 8, 0.7) < s);
  // palavra única maior que a linha quebra no meio e ainda cabe
  assert.ok(letraQueCabe("a".repeat(80), 1, 0.7) > 0);
  assert.equal(numeroDaRazao("1000 / 500"), 2);
  assert.equal(numeroDaRazao("quebrado"), 0.7);
  // caixa enorme (meia folha A4 de pé) com texto curto: o automático para em 14 pt
  const grande = { l: 50, a: 50 };
  const razao = 595 / 842;
  const alturaNaFolha = 0.5 / razao; // em larguras da folha
  const auto = estiloDaCaixa(undefined, undefined, grande, razao, "Oi");
  assert.equal(auto.texto.fontSize, `${Math.round((14 / 595 / alturaNaFolha) * 10000) / 100}cqh`);
  // pontos: o mesmo tamanho na folha em caixas de alturas diferentes
  const em = (c) => (parseFloat(estiloDaCaixa({ pt: 12 }, undefined, c, razao, "Oi").texto.fontSize) / 100) * (c.a / 100 / razao);
  assert.ok(Math.abs(em({ l: 30, a: 5 }) - em({ l: 30, a: 20 })) < 1e-4);
  assert.ok(Math.abs(em({ l: 30, a: 5 }) - 12 / 595) < 1e-4);
  // %: fração da altura da caixa
  assert.equal(estiloDaCaixa({ tamanho: 50 }, undefined, { l: 30, a: 10 }, razao, "Oi").texto.fontSize, "50cqh");
  // giro: mede pela largura (cqw) e escreve de lado
  const deLado = estiloDaCaixa({ giro: 270, peso: 700, cor: "#123456" }, undefined, { l: 3, a: 40 }, razao, "Força");
  assert.match(deLado.texto.fontSize, /cqw$/);
  assert.equal(deLado.texto.writingMode, "vertical-rl");
  assert.equal(deLado.texto.transform, "rotate(180deg)");
  assert.equal(deLado.texto.fontWeight, 700);
  assert.equal(deLado.texto.color, "#123456");
  assert.equal(estiloDaCaixa({ giro: 90 }, undefined, { l: 3, a: 40 }, razao, "x").texto.transform, undefined);
});

test("T1: lista um item por linha em caixa alta, com vírgula em caixa de uma linha", async () => {
  const { estiloDaCaixa } = await import("./moldes.js");
  const itens = ["Furtividade", "Atletismo", "Intuição", "Medicina"];
  const textos = [itens.join("\n"), itens.join(", ")];
  const razao = 595 / 842;
  assert.equal(estiloDaCaixa(undefined, undefined, { l: 40, a: 30 }, razao, textos).conteudo, textos[0]);
  assert.equal(estiloDaCaixa(undefined, undefined, { l: 80, a: 2 }, razao, textos).conteudo, textos[1]);
});

test("T2: o visual da caixa vence o do molde chave a chave e vira CSS sem texto livre", async () => {
  const { estiloDoVisual, comVisual, rgba, visualDaCaixa } = await import("./moldes.js");
  assert.equal(rgba("#ff8000", 50), "rgba(255, 128, 0, 0.5)");
  assert.equal(rgba("#000000"), "rgba(0, 0, 0, 1)");
  assert.deepEqual(estiloDoVisual(undefined, undefined), {});
  const m = { fundo: "#ffffff", opaco: 85, borda: 1, corBorda: "#9a9a9a", cantos: 2, sombra: true };
  assert.deepEqual(estiloDoVisual(m, undefined), {
    background: "rgba(255, 255, 255, 0.85)",
    border: "1px solid rgba(154, 154, 154, 1)",
    borderRadius: "10px",
    boxShadow: "0 1px 3px rgba(0, 0, 0, 0.35)",
  });
  // a caixa desliga o que o molde tem (opaco 0, borda 0, cantos 0, sem sombra)
  assert.deepEqual(estiloDoVisual(m, { opaco: 0, borda: 0, cantos: 0, sombra: false }), { background: "rgba(255, 255, 255, 0)" });
  assert.deepEqual(visualDaCaixa({ fundo: "#000000", espaco: 1 }, { espaco: 2 }), { fundo: "#000000", espaco: 2 });
  // sem chave vazia
  assert.deepEqual(comVisual(comVisual({ campo: "x" }, "borda", 2), "borda", undefined), { campo: "x" });
});

test("T2: temas passam na validação, têm contraste e aplicar tira o estilo das caixas", async () => {
  const { TEMAS, aplicarTema, caixasComEstilo, validarMolde } = await import("./moldes.js");
  const luz = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  // o fundo do tema sobre papel branco
  const sobreBranco = (hex, opaco) => {
    const a = (opaco ?? 100) / 100;
    return "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * a + 255 * (1 - a)).toString(16).padStart(2, "0")).join("");
  };
  const base = { versao: 1, nome: "M", folhas: [{ arquivo: "a.png", pagina: 1, caixas: [{ campo: "a", x: 0, y: 0, l: 5, a: 5, fonte: { pt: 9 }, visual: { borda: 1 }, rolar: { qtd: 1, lados: 6 } }, { campo: "b", x: 0, y: 0, l: 5, a: 5 }] }] };
  for (const t of TEMAS) {
    const m = aplicarTema(base, t);
    assert.equal(validarMolde(m), null, t.nome);
    assert.equal(caixasComEstilo(m), 0, t.nome);
    // o resto da caixa (rolar, lugar) fica igual
    assert.deepEqual(m.folhas[0].caixas[0], { campo: "a", x: 0, y: 0, l: 5, a: 5, rolar: { qtd: 1, lados: 6 } });
    assert.equal(m.folhas[0].caixas[1], base.folhas[0].caixas[1]);
    if (t.fonte?.cor && t.visual?.fundo) {
      const [a, b] = [luz(t.fonte.cor), luz(sobreBranco(t.visual.fundo, t.visual.opaco))].sort((x, y) => y - x);
      assert.ok((a + 0.05) / (b + 0.05) >= 4.5, `contraste do tema ${t.nome}`);
    }
  }
  const limpo = aplicarTema({ ...base, fonte: { pt: 12 }, visual: { sombra: true } }, TEMAS[0]);
  assert.equal(limpo.fonte, undefined);
  assert.equal(limpo.visual, undefined);
  assert.equal(caixasComEstilo(base), 1);
});

test("T2: espaço por dentro diminui a área útil da letra", async () => {
  const { estiloDaCaixa } = await import("./moldes.js");
  const razao = 595 / 842;
  const longo = "um texto bem comprido que precisa quebrar em linhas";
  const sem = parseFloat(estiloDaCaixa(undefined, undefined, { l: 30, a: 6 }, razao, longo, 0).texto.fontSize);
  const com = estiloDaCaixa(undefined, undefined, { l: 30, a: 6 }, razao, longo, 2);
  assert.ok(parseFloat(com.texto.fontSize) < sem);
  assert.equal(com.texto.margin, "8cqmin");
  // % continua medindo a caixa inteira
  assert.equal(estiloDaCaixa({ tamanho: 50 }, undefined, { l: 30, a: 10 }, razao, "Oi", 1).texto.fontSize, "50cqh");
});

test("T2: desfazer e refazer (limite, juntar arrasto, passo novo apaga o refazer)", async () => {
  const { historicoVazio, empilhar, desfazer, refazer } = await import("./historico.js");
  let h = historicoVazio();
  assert.equal(desfazer(h, "a"), null);
  h = empilhar(h, "a");
  h = empilhar(h, "b");
  let r = desfazer(h, "c");
  assert.equal(r.valor, "b");
  r = desfazer(r.h, "b");
  assert.equal(r.valor, "a");
  const volta = refazer(r.h, "a");
  assert.equal(volta.valor, "b");
  // passo novo apaga o refazer
  assert.deepEqual(empilhar(volta.h, "b").futuro, []);
  // arrastar a cor: a mesma chave vira um passo só
  let j = empilhar(historicoVazio(), "x0", "cor");
  j = empilhar(j, "x1", "cor");
  j = empilhar(j, "x2", "cor");
  assert.deepEqual(j.passado, ["x0"]);
  j = empilhar(j, "x3");
  assert.deepEqual(j.passado, ["x0", "x3"]);
  // depois de desfazer, a chave não junta mais
  const d = desfazer(empilhar(historicoVazio(), "y0", "cor"), "y1");
  assert.equal(empilhar(d.h, "y0", "cor").passado.length, 1);
  // limite
  let l = historicoVazio();
  for (let i = 0; i < 150; i++) l = empilhar(l, i);
  assert.equal(l.passado.length, 100);
  assert.equal(l.passado[0], 50);
  // guarda a referência, não cópia
  const o = { grande: true };
  assert.equal(empilhar(historicoVazio(), o).passado[0], o);
});

test("T2: soltar fecha o gesto (a mesma chave depois vira passo novo)", async () => {
  const { historicoVazio, empilhar, soltar } = await import("./historico.js");
  let h = empilhar(historicoVazio(), "a", "cor");
  h = soltar(h);
  h = empilhar(h, "b", "cor");
  assert.deepEqual(h.passado, ["a", "b"]);
  const sem = historicoVazio();
  assert.equal(soltar(sem), sem);
});

test("T3: caixa acha o nó do rascunho sem criar nada; número e mover item", async () => {
  const { criarRascunho, noPorCaminho, mudarItens, mudarValor } = await import("./editarCabecalho.js");
  const { comoNumeroDaCaixa, moverItem } = await import("./moldes.js");
  const cab = { Atributos: { Força: 3 }, nome: "Lia", habilidades: ["A", "B", "C"] };
  const r = criarRascunho("---\nAtributos:\n  Força: 3\nnome: Lia\nhabilidades:\n  - A\n  - B\n  - C\n---\n", cab, ["Atributos", "Atributos.Força", "nome", "habilidades"]);
  // acento e maiúscula diferentes acham o mesmo nó
  const f = noPorCaminho(r, "atributos.forca");
  assert.equal(f.no.valor, "3");
  assert.equal(f.caminho, "Atributos.Força");
  // não achou: null, e o rascunho fica igual
  const antes = JSON.stringify(r);
  assert.equal(noPorCaminho(r, "sumiu"), null);
  assert.equal(noPorCaminho(r, ""), null);
  assert.equal(JSON.stringify(r), antes);
  // mudar pela caixa é o mesmo caminho do formulário
  const r2 = mudarValor(r, f.no.id, "4");
  assert.equal(noPorCaminho(r2, "Atributos.Força").no.valor, "4");
  assert.equal(noPorCaminho(r, "Atributos.Força").no.valor, "3");
  const h = noPorCaminho(r, "habilidades");
  const r3 = mudarItens(r, h.no.id, moverItem(h.no.itens, 0, 2));
  assert.deepEqual(noPorCaminho(r3, "habilidades").no.itens, ["B", "C", "A"]);
  assert.equal(comoNumeroDaCaixa(" 12 "), 12);
  assert.equal(comoNumeroDaCaixa("-1,5"), -1.5);
  assert.equal(comoNumeroDaCaixa("9/16"), null);
  assert.equal(comoNumeroDaCaixa("3+força"), null);
  assert.equal(comoNumeroDaCaixa(""), null);
  const l = ["a", "b"];
  assert.equal(moverItem(l, 0, 5), l);
  assert.deepEqual(moverItem(l, 1, 0), ["b", "a"]);
});

test("molde-rotulos: nome do campo na caixa do editor", async () => {
  const { nomeNaCaixa, estiloDoNome } = await import("./moldes.js");
  assert.equal(nomeNaCaixa("atributos.força"), "força");
  assert.equal(nomeNaCaixa("a.b.c"), "c");
  assert.equal(nomeNaCaixa("pv"), "pv");
  assert.equal(nomeNaCaixa(" descrição/usos "), "descrição/usos");
  assert.equal(nomeNaCaixa(""), "sem campo");
  assert.equal(nomeNaCaixa("   "), "sem campo");
  assert.equal(nomeNaCaixa(undefined), "sem campo");
  assert.deepEqual(estiloDoNome({}, {}), {});
  assert.deepEqual(estiloDoNome({ cor: "#ff0000" }, { peso: 700, giro: 270 }), { fontWeight: 700, color: "#ff0000", writingMode: "vertical-rl", transform: "rotate(180deg)" });
});

test("PDF inteiro: moldeNovo com \"Todas\" faz uma folha por página, até o limite", () => {
  const paginas = (m) => m.folhas.map((f) => f.pagina);
  assert.deepEqual(paginas(moldeNovo("P", "a.pdf", 0, 3)), [1, 2, 3]);
  assert.deepEqual(paginas(moldeNovo("P", "a.pdf", 0, 1)), [1]);
  assert.equal(moldeNovo("P", "a.pdf", 0, 20).folhas.length, 20);
  assert.equal(moldeNovo("P", "a.pdf", 0, 25).folhas.length, LIM.folhas);
  assert.deepEqual(paginas(moldeNovo("P", "a.pdf", 0, 0)), [1], "sem total: nunca molde vazio");
  assert.deepEqual(paginas(moldeNovo("P", "a.pdf", 2, 5)), [2], "página escolhida: igual a antes");
  assert.equal(validarMolde(moldeNovo("P", "a.pdf", 0, 25)), null);
  assert.ok(moldeNovo("P", "a.pdf", 0, 3).folhas.every((f) => f.arquivo === "a.pdf" && f.caixas.length === 0));
});

test("PDF inteiro: + as outras páginas põe as que faltam no fim, sem mexer nas que já existem", () => {
  const caixa = { campo: "pv", x: 1, y: 1, l: 5, a: 5 };
  const m = { versao: 1, nome: "P", folhas: [{ arquivo: "a.pdf", pagina: 2, caixas: [caixa] }] };
  const r = comTodasAsPaginas(m, "a.pdf", 5);
  assert.deepEqual(r.molde.folhas.map((f) => f.pagina), [2, 1, 3, 4, 5]);
  assert.equal(r.molde.folhas[0], m.folhas[0]);
  assert.equal(r.cortou, false);
  const de_novo = comTodasAsPaginas(r.molde, "a.pdf", 5);
  assert.equal(de_novo.molde, r.molde, "já completo: o mesmo molde (clique duplo não muda)");
  const grande = comTodasAsPaginas(m, "a.pdf", 25);
  assert.equal(grande.molde.folhas.length, LIM.folhas);
  assert.equal(grande.cortou, true);
  const cheio = comTodasAsPaginas(grande.molde, "a.pdf", 25);
  assert.equal(cheio.molde, grande.molde);
  assert.equal(cheio.cortou, true);
  assert.equal(comTodasAsPaginas(m, "a.pdf", 1).molde.folhas.length, 2, "página 1 que faltava");
});

test("PDF inteiro: o PDF do molde é o único, senão nenhum", () => {
  const f = (arquivo) => ({ arquivo, pagina: 1, caixas: [] });
  assert.equal(pdfDoMolde({ folhas: [f("a.png"), f("x.pdf"), f("x.pdf")] }), "x.pdf");
  assert.equal(pdfDoMolde({ folhas: [f("x.pdf"), f("y.PDF")] }), null);
  assert.equal(pdfDoMolde({ folhas: [f("a.png")] }), null);
});
