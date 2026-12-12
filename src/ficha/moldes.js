// Moldes de ficha (ficha modular, fase B): `.hub/moldes/<arquivo>.json` com as caixas de cada campo
// em % da folha. A mesma regra do Rust (`commands/moldes.rs`), pra avisar antes de mandar. Nada aqui
// sabe de um RPG.
import { normalizar } from "./campos.js";

export const LIM = { folhas: 20, caixas: 300, nome: 60, campo: 200, arquivo: 500, pagina: 9999, lado: 1, pdfBytes: 50 * 1024 * 1024 };
/** Fase D: limites do `rolar` e da `fonte` (os mesmos do Rust, `commands/moldes.rs`). */
export const LIM_D = { qtdMin: 1, qtdMax: 20, ladosMin: 2, ladosMax: 1000, bonus: 999, tamanhoMin: 10, tamanhoMax: 100, pesos: [400, 700] };
/** T1 (texto nas caixas): pontos, posição, giro e cor da letra (os mesmos do Rust). */
export const LIM_T = { ptMin: 4, ptMax: 96, alinhar: ["esquerda", "centro", "direita"], vertical: ["cima", "meio", "baixo"], giros: [0, 90, 270] };
const COR = /^#[0-9a-fA-F]{6}$/;
/** T2 (estúdio do molde): o visual da caixa (os mesmos do Rust). */
export const LIM_V = { opacoMin: 0, opacoMax: 100, borda: [0, 1, 2, 3], cantos: [0, 1, 2, 3], espaco: [0, 1, 2] };
const CHAVES_VISUAL = ["fundo", "opaco", "borda", "corBorda", "cantos", "sombra", "espaco"];
/** Fase E: limites do dividir e do texto do PDF (o `rotulo` é o mesmo do Rust). */
export const LIM_E = { partes: 30, rotulo: 60, rotulos: 2000, perto: 5, moldes: 30, lote: 4 };
const FUNDO = /\.(png|jpe?g|webp|pdf)$/i;

/** O fundo da folha é uma página de PDF? (fase C) */
export const ehPdf = (arquivo) => /\.pdf$/i.test(String(arquivo ?? ""));

/** O arquivo serve de fundo de folha? (caminho relativo do RPG, fora da `.hub`, png/jpg/jpeg/webp/pdf) */
export function fundoServe(arquivo) {
  if (typeof arquivo !== "string" || !arquivo || arquivo.length > LIM.arquivo) return false;
  if (/^[/\\]|^[a-z]:/i.test(arquivo)) return false;
  const partes = arquivo.split(/[/\\]/);
  if (partes.some((p) => p === "" || p === "." || p === "..")) return false;
  if (partes[0].toLowerCase() === ".hub") return false;
  return FUNDO.test(arquivo);
}

/** Motivo de não abrir um PDF como molde pelo tamanho (`fileInfo`), ou null. Medido antes de ler. */
export function pdfGrandeDemais(info) {
  if (!info) return "o arquivo não foi achado";
  return info.tamanho > LIM.pdfBytes ? "o PDF passa de 50 MB" : null;
}

/** Texto curto pra um erro do pdf.js (senha, PDF quebrado...). */
export function textoDoErroPdf(e) {
  if (e?.name === "PasswordException") return "o PDF tem senha";
  if (e?.name === "InvalidPDFException" || e?.name === "FormatError") return "não é um PDF que dá pra abrir";
  return String(e?.message ?? e);
}

const finito = (n) => typeof n === "number" && Number.isFinite(n);
const cabe = (p, t) => p >= 0 && t >= LIM.lado && p + t <= 100 + 1e-6;

const inteiro = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const ehObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** Motivo de o `rolar` da caixa não servir, ou null. `{ qtd, lados, soma?: caminho | null, bonus? }` */
function erroNoRolar(r) {
  if (!ehObj(r)) return "rolar inválido";
  if (!inteiro(r.qtd, LIM_D.qtdMin, LIM_D.qtdMax)) return "rolar: quantidade de dados inválida";
  if (!inteiro(r.lados, LIM_D.ladosMin, LIM_D.ladosMax)) return "rolar: lados inválidos";
  if (r.soma !== undefined && r.soma !== null && (typeof r.soma !== "string" || !r.soma.trim() || Array.from(r.soma).length > LIM.campo)) return "rolar: campo somado inválido";
  if (r.bonus !== undefined && !inteiro(r.bonus, -LIM_D.bonus, LIM_D.bonus)) return "rolar: bônus inválido";
  return null;
}

/**
 * Motivo de a `fonte` não servir, ou null. `{ tamanho?: "auto" | 10..100 (% da altura da caixa),
 * pt?: 4..96, peso?: 400 | 700, alinhar?, vertical?, giro?: 0 | 90 | 270, cor?: "#rrggbb" }`.
 * `tamanho` e `pt` não vêm juntos.
 */
function erroNaFonte(f) {
  if (!ehObj(f)) return "fonte inválida";
  const tem = (k) => f[k] !== undefined;
  if (!["tamanho", "pt", "peso", "alinhar", "vertical", "giro", "cor"].some(tem)) return "fonte vazia";
  if (tem("tamanho") && f.tamanho !== "auto" && !inteiro(f.tamanho, LIM_D.tamanhoMin, LIM_D.tamanhoMax)) return "fonte: tamanho inválido";
  if (tem("pt") && !inteiro(f.pt, LIM_T.ptMin, LIM_T.ptMax)) return "fonte: pontos inválidos";
  if (tem("tamanho") && tem("pt")) return "fonte: tamanho em % e em pontos juntos";
  if (tem("peso") && !LIM_D.pesos.includes(f.peso)) return "fonte: peso inválido";
  if (tem("alinhar") && !LIM_T.alinhar.includes(f.alinhar)) return "fonte: alinhamento inválido";
  if (tem("vertical") && !LIM_T.vertical.includes(f.vertical)) return "fonte: posição vertical inválida";
  if (tem("giro") && !LIM_T.giros.includes(f.giro)) return "fonte: giro inválido";
  if (tem("cor") && (typeof f.cor !== "string" || !COR.test(f.cor))) return "fonte: cor inválida";
  return null;
}

/**
 * T2: motivo de o `visual` não servir, ou null. `{ fundo?: "#rrggbb", opaco?: 0..100, borda?: 0..3,
 * corBorda?: "#rrggbb", cantos?: 0..3, sombra?: true | false, espaco?: 0..2 }`; nunca vazio, nada além disso.
 */
function erroNoVisual(v) {
  if (!ehObj(v)) return "visual inválido";
  const chaves = Object.keys(v);
  if (!chaves.length) return "visual vazio";
  if (chaves.some((k) => !CHAVES_VISUAL.includes(k))) return "visual: chave desconhecida";
  const cor = (c) => typeof c === "string" && COR.test(c);
  if (v.fundo !== undefined && !cor(v.fundo)) return "visual: fundo inválido";
  if (v.opaco !== undefined && !inteiro(v.opaco, LIM_V.opacoMin, LIM_V.opacoMax)) return "visual: transparência inválida";
  if (v.borda !== undefined && !LIM_V.borda.includes(v.borda)) return "visual: borda inválida";
  if (v.corBorda !== undefined && !cor(v.corBorda)) return "visual: cor da borda inválida";
  if (v.cantos !== undefined && !LIM_V.cantos.includes(v.cantos)) return "visual: cantos inválidos";
  if (v.sombra !== undefined && typeof v.sombra !== "boolean") return "visual: sombra inválida";
  if (v.espaco !== undefined && !LIM_V.espaco.includes(v.espaco)) return "visual: espaço inválido";
  return null;
}

/** Motivo de o molde não servir, ou null. */
export function validarMolde(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return "não é um molde";
  if (m.versao !== 1) return m.versao > 1 ? "feito por uma versão mais nova do HUB" : "versão inválida";
  const nome = typeof m.nome === "string" ? m.nome.trim() : "";
  if (!nome || Array.from(nome).length > LIM.nome) return "nome vazio ou longo demais";
  if (m.fonte !== undefined && erroNaFonte(m.fonte)) return erroNaFonte(m.fonte);
  if (m.visual !== undefined && erroNoVisual(m.visual)) return erroNoVisual(m.visual);
  if (!Array.isArray(m.folhas) || m.folhas.length < 1 || m.folhas.length > LIM.folhas) return `precisa de 1 a ${LIM.folhas} folhas`;
  for (const f of m.folhas) {
    if (!fundoServe(f?.arquivo)) return `o fundo "${f?.arquivo ?? ""}" não serve`;
    if (!Number.isInteger(f.pagina) || f.pagina < 1 || f.pagina > LIM.pagina) return "página inválida";
    if (!Array.isArray(f.caixas)) return "folha sem caixas";
    if (f.caixas.length > LIM.caixas) return "caixas demais";
    for (const c of f.caixas) {
      if (typeof c?.campo !== "string" || !c.campo.trim() || Array.from(c.campo).length > LIM.campo) return "caixa sem campo";
      if (![c.x, c.y, c.l, c.a].every(finito)) return "caixa com número inválido";
      if (!cabe(c.x, c.l) || !cabe(c.y, c.a)) return "caixa fora da folha ou pequena demais";
      if (c.rolar !== undefined && erroNoRolar(c.rolar)) return erroNoRolar(c.rolar);
      if (c.fonte !== undefined && erroNaFonte(c.fonte)) return erroNaFonte(c.fonte);
      if (c.visual !== undefined && erroNoVisual(c.visual)) return erroNoVisual(c.visual);
      if (c.rotulo !== undefined && (typeof c.rotulo !== "string" || !c.rotulo.trim() || Array.from(c.rotulo).length > LIM_E.rotulo)) return "rótulo inválido";
    }
  }
  return null;
}

/**
 * Molde novo com um fundo. `pagina` 0 = "Todas" (PDF inteiro): uma folha por página, de 1 até
 * `total` (no máximo `LIM.folhas`); sem `total` válido, fica a página 1.
 */
export function moldeNovo(nome, arquivo, pagina = 1, total = 0) {
  const n = pagina === 0 ? Math.max(1, Math.min(Number.isInteger(total) ? total : 0, LIM.folhas)) : 1;
  const folhas = pagina === 0 ? Array.from({ length: n }, (_, i) => ({ arquivo, pagina: i + 1, caixas: [] })) : [{ arquivo, pagina, caixas: [] }];
  return { versao: 1, nome: String(nome).trim(), folhas };
}

/**
 * O PDF de "+ as outras páginas": o único PDF das folhas, ou null (nenhum ou mais de um, pra não
 * escolher sozinho).
 */
export function pdfDoMolde(molde) {
  const pdfs = new Set((molde?.folhas ?? []).filter((f) => ehPdf(f.arquivo)).map((f) => f.arquivo));
  return pdfs.size === 1 ? [...pdfs][0] : null;
}

/**
 * "+ as outras páginas": as páginas de `arquivo` (1..`total`) que ainda não têm folha vão pro fim,
 * até `LIM.folhas`. → { molde, cortou } (`molde` é o mesmo objeto se não faltava nenhuma).
 */
export function comTodasAsPaginas(molde, arquivo, total) {
  const tem = new Set(molde.folhas.filter((f) => f.arquivo === arquivo).map((f) => f.pagina));
  const faltam = [];
  for (let p = 1; p <= Math.min(total, LIM.pagina); p++) if (!tem.has(p)) faltam.push(p);
  const cabem = Math.max(0, LIM.folhas - molde.folhas.length);
  const vao = faltam.slice(0, cabem);
  const cortou = faltam.length > vao.length;
  if (!vao.length) return { molde, cortou };
  return { molde: { ...molde, folhas: [...molde.folhas, ...vao.map((pagina) => ({ arquivo, pagina, caixas: [] }))] }, cortou };
}

const arred = (n) => Math.round(n * 100) / 100;
const limitar = (n, min, max) => Math.min(max, Math.max(min, n));

/** Ponto de um evento de ponteiro em % do retângulo da folha (sem sair dela). */
export function emPorcento(clientX, clientY, rect) {
  return {
    x: limitar(((clientX - rect.left) / rect.width) * 100, 0, 100),
    y: limitar(((clientY - rect.top) / rect.height) * 100, 0, 100),
  };
}

/** Caixa de um arrasto (dois pontos em %), arredondada; null se ficou menor que 1% num lado. */
export function caixaDoArrasto(a, b) {
  const x = arred(limitar(Math.min(a.x, b.x), 0, 100));
  const y = arred(limitar(Math.min(a.y, b.y), 0, 100));
  const l = arred(limitar(Math.max(a.x, b.x), 0, 100) - x);
  const al = arred(limitar(Math.max(a.y, b.y), 0, 100) - y);
  if (l < LIM.lado || al < LIM.lado) return null;
  return { x, y, l, a: al };
}

/** A caixa andou (dx, dy em %), sem sair da folha. */
export function moverCaixa(c, dx, dy) {
  return { ...c, x: arred(limitar(c.x + dx, 0, 100 - c.l)), y: arred(limitar(c.y + dy, 0, 100 - c.a)) };
}

/** A caixa com o canto de baixo à direita em (x, y) %, com lado mínimo e sem sair da folha. */
export function redimensionar(c, x, y) {
  return { ...c, l: arred(limitar(x - c.x, LIM.lado, 100 - c.x)), a: arred(limitar(y - c.y, LIM.lado, 100 - c.y)) };
}

/**
 * O molde que a ficha pede (`molde:`): pelo nome, sem acento nem maiúscula; senão pelo nome do
 * arquivo. Dois com o mesmo nome: vale o primeiro, com aviso.
 */
export function acharMolde(lista, nome) {
  const alvo = normalizar(String(nome ?? ""));
  if (!alvo) return { molde: null, aviso: null };
  const pelo = (f) => (lista ?? []).filter((m) => normalizar(f(m)) === alvo);
  const achados = pelo((m) => m.nome);
  const lista2 = achados.length ? achados : pelo((m) => m.arquivo.replace(/\.json$/i, ""));
  if (!lista2.length) return { molde: null, aviso: `O molde "${nome}" não existe neste RPG.` };
  return { molde: lista2[0], aviso: lista2.length > 1 ? `Há ${lista2.length} moldes chamados "${nome}": vale o "${lista2[0].arquivo}".` : null };
}

/** Quantas caixas apontam pra campos que esta ficha não tem. */
export const caixasOrfas = (molde, campos) =>
  (molde?.folhas ?? []).reduce((n, f) => n + f.caixas.filter((c) => !campos.porCaminho.has(c.campo)).length, 0);

/**
 * O rascunho do editor depois do "Salvar o molde": o molde que acabou de ir pro arquivo, sem mudança
 * (não espera a releitura, que chega depois: semear com o molde velho perderia o que foi salvo).
 * Molde novo (sem arquivo ainda): null, a faixa vai pro Editar pôr o `molde:`.
 */
export const rascunhoDepoisDeSalvar = (r, feito) => (r.arquivo ? { arquivo: feito.arquivo, original: r.molde, molde: r.molde } : null);

/** Os dois moldes são iguais? (pra saber se o rascunho do editor tem mudança) */
export const mesmoMolde = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Fase D: a rolagem de uma caixa com `rolar` (`qtd`d`lados` + o valor em jogo do campo `soma` +
 * `bonus`), sem mudar nada na ficha. → { partes, texto } pra `rolar()` de dados.js, ou { aviso }
 * se o campo somado não existe nesta ficha ou não é número.
 */
export function rolagemDaCaixa(rolar, campos, calc) {
  const partes = [{ sinal: 1, dado: { n: rolar.qtd, m: rolar.lados } }];
  let texto = `${rolar.qtd}d${rolar.lados}`;
  if (rolar.soma) {
    const no = campos?.porCaminho?.get(rolar.soma);
    const r = no && calc?.get(rolar.soma);
    if (!r || typeof r.valor !== "number") return { aviso: `o campo "${rolar.soma}" não existe nesta ficha ou não é número` };
    partes.push({ sinal: 1, numero: r.valor });
    texto += `+${no.nome}`;
  }
  if (rolar.bonus) {
    partes.push({ sinal: 1, numero: rolar.bonus });
    texto += rolar.bonus < 0 ? `${rolar.bonus}` : `+${rolar.bonus}`;
  }
  return { partes, texto };
}

/** Largura média de uma letra (em alturas de letra), folga e altura da linha da conta de caber (T1). */
const LARGURA_LETRA = 0.6;
const FOLGA = 0.85;
const LINHA = 1.15;
const A4_PT = 595;
const TETO_AUTO_PT = 14;
const AUTO = 0.7;
const JUSTIFICA = { esquerda: "flex-start", centro: "center", direita: "flex-end" };
const ALINHA = { cima: "flex-start", meio: "center", baixo: "flex-end" };
const ESPACOS = [0, 0.04, 0.08];
const BORDAS = [0, 1, 2, 3];
const CANTOS = ["0", "4px", "10px", "999px"];
const SOMBRA = "0 1px 3px rgba(0, 0, 0, 0.35)";

/** A letra da caixa: cada chave da caixa vence a do molde; `tamanho` e `pt` contam como uma só. */
export function fonteDaCaixa(fonteMolde, fonteCaixa) {
  const m = fonteMolde ?? {};
  const c = fonteCaixa ?? {};
  const out = { ...m, ...c };
  if (c.tamanho !== undefined || c.pt !== undefined) {
    if (c.tamanho === undefined) delete out.tamanho;
    if (c.pt === undefined) delete out.pt;
  }
  return out;
}

/** Quantas linhas `texto` ocupa em `largura` (em alturas de letra), quebrando por palavra. */
function linhasDe(texto, largura) {
  let total = 0;
  for (const paragrafo of String(texto).split("\n")) {
    let linhas = 1;
    let usado = 0;
    for (const palavra of paragrafo.split(/\s+/).filter(Boolean)) {
      const l = Array.from(palavra).length * LARGURA_LETRA;
      if (l > largura) {
        // palavra maior que a linha quebra no meio (como o `overflow-wrap: anywhere`)
        if (usado > 0) linhas++;
        linhas += Math.ceil(l / largura) - 1;
        usado = l - (Math.ceil(l / largura) - 1) * largura;
      } else if (usado === 0) usado = l;
      else if (usado + LARGURA_LETRA + l <= largura) usado += LARGURA_LETRA + l;
      else {
        linhas++;
        usado = l;
      }
    }
    total += linhas;
  }
  return total;
}

/**
 * T1: o maior tamanho de letra (fração da altura da caixa, até `maximo`) em que `texto` cabe inteiro,
 * quebrado por palavra. `proporcao` = largura / altura da caixa na tela. Conta pura, sem medir a tela.
 */
export function letraQueCabe(texto, proporcao, maximo) {
  const t = String(texto ?? "");
  if (!t.trim() || !(proporcao > 0) || !(maximo > 0)) return maximo;
  const cabe = (s) => linhasDe(t, (proporcao * FOLGA) / s) * LINHA * s <= FOLGA;
  if (cabe(maximo)) return maximo;
  let baixo = 0;
  let alto = maximo;
  for (let i = 0; i < 20; i++) {
    const meio = (baixo + alto) / 2;
    if (cabe(meio)) baixo = meio;
    else alto = meio;
  }
  return baixo;
}

/** A proporção "l / a" da folha (do `FundoDaFolha`) em número; 0,7 (A4 de pé) se não der. */
export function numeroDaRazao(razao) {
  const [l, a] = String(razao ?? "").split("/").map(Number);
  return l > 0 && a > 0 ? l / a : 0.7;
}

/**
 * T1: o estilo do texto de uma caixa. `caixa` = { l, a } em % da folha; `razao` = largura /
 * altura da folha; `textos` = jeitos de escrever (o 1º que der a maior letra ganha). O tamanho
 * escolhido é o máximo; o texto encolhe até caber. → { texto: estilo do texto, conteudo }
 */
export function estiloDaCaixa(fonteMolde, fonteCaixa, caixa, razao, textos, espaco = 0) {
  const f = fonteDaCaixa(fonteMolde, fonteCaixa);
  const deLado = f.giro === 90 || f.giro === 270;
  // medidas da caixa na tela, em largura da folha: l/100 de largura; a/100/razao de altura
  const largura = caixa.l / 100;
  const altura = caixa.a / 100 / razao;
  // com giro, a "altura" da letra corre na largura da caixa
  const ladoCaixa = deLado ? largura : altura;
  // T2: o espaço por dentro (fração do lado menor) sai das duas medidas
  const folga = (ESPACOS[espaco] ?? 0) * Math.min(largura, altura);
  const lado = Math.max(ladoCaixa - 2 * folga, ladoCaixa * 0.1);
  const comprimento = Math.max((deLado ? altura : largura) - 2 * folga, 1e-6);
  const pt = (n) => n / A4_PT / lado;
  let maximo;
  if (typeof f.tamanho === "number") maximo = ((f.tamanho / 100) * ladoCaixa) / lado; // % da caixa inteira
  else if (typeof f.pt === "number") maximo = pt(f.pt);
  else maximo = Math.min(AUTO, pt(TETO_AUTO_PT));
  const lista = (Array.isArray(textos) ? textos : [textos]).map((t) => String(t ?? ""));
  let melhor = { s: -1, conteudo: lista[0] ?? "" };
  for (const t of lista) {
    const s = letraQueCabe(t, comprimento / lado, maximo);
    if (s > melhor.s + 1e-9) melhor = { s, conteudo: t };
  }
  const unidade = deLado ? "cqw" : "cqh";
  // o tamanho achado é fração da área útil; o CSS mede pela caixa inteira
  const texto = { fontSize: `${arred(((melhor.s * lado) / ladoCaixa) * 100)}${unidade}` };
  if (folga > 0) {
    const m = `${arred((ESPACOS[espaco] ?? 0) * 100)}cqmin`;
    texto.margin = m;
    texto.maxWidth = `calc(100% - 2 * ${m})`;
    texto.maxHeight = `calc(100% - 2 * ${m})`;
  }
  if (f.peso) texto.fontWeight = f.peso;
  if (f.cor) texto.color = f.cor;
  // linhas de um texto em várias linhas: na horizontal seguem o `alinhar`; de lado, o `vertical`
  // (no vertical-rl o "left" é o topo; no giro de 270 a caixa vira de cabeça pra baixo)
  if (!deLado && f.alinhar) texto.textAlign = f.alinhar === "esquerda" ? "left" : f.alinhar === "direita" ? "right" : "center";
  if (deLado && f.vertical && f.vertical !== "meio") texto.textAlign = (f.vertical === "cima") === (f.giro === 90) ? "left" : "right";
  if (f.giro === 90) texto.writingMode = "vertical-rl";
  if (f.giro === 270) {
    texto.writingMode = "vertical-rl";
    texto.transform = "rotate(180deg)";
  }
  return { texto, conteudo: melhor.conteudo };
}

/** T1: onde o texto fica dentro da caixa (a caixa é flex e não gira, então vale com giro também). */
export function posicaoDoTexto(fonteMolde, fonteCaixa) {
  const f = fonteDaCaixa(fonteMolde, fonteCaixa);
  const out = {};
  if (f.alinhar) out.justifyContent = JUSTIFICA[f.alinhar];
  if (f.vertical) out.alignItems = ALINHA[f.vertical];
  return out;
}

/** O nome do campo numa caixa do editor: o último pedaço do caminho; "sem campo" se não tem. */
export function nomeNaCaixa(campo) {
  const t = String(campo ?? "").trim();
  return t ? t.split(".").at(-1).trim() || t : "sem campo";
}

/** A cor, o peso e o giro da letra pro nome do campo no editor (o tamanho é fixo e pequeno). */
export function estiloDoNome(fonteMolde, fonteCaixa) {
  const f = fonteDaCaixa(fonteMolde, fonteCaixa);
  const out = {};
  if (f.peso) out.fontWeight = f.peso;
  if (f.cor) out.color = f.cor;
  if (f.giro === 90 || f.giro === 270) out.writingMode = "vertical-rl";
  if (f.giro === 270) out.transform = "rotate(180deg)";
  return out;
}

/** T3: o valor do rascunho como número (pra ▲▼ e roda), ou null se não é um número simples. */
export function comoNumeroDaCaixa(valor) {
  const t = String(valor ?? "").trim();
  if (!/^-?\d+([.,]\d+)?$/.test(t)) return null;
  return Number(t.replace(",", "."));
}

/** T3: a lista com o item `de` levado pra posição `para` (fora da faixa = igual). */
export function moverItem(lista, de, para) {
  if (de === para || de < 0 || para < 0 || de >= lista.length || para >= lista.length) return lista;
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item);
  return nova;
}

/** T2: o visual da caixa: cada chave da caixa vence a do molde. */
export const visualDaCaixa = (visualMolde, visualCaixa) => ({ ...(visualMolde ?? {}), ...(visualCaixa ?? {}) });

/** T2: `#rrggbb` + opacidade (0..100) → `rgba(...)` (calculado aqui; nada de texto livre no CSS). */
export function rgba(cor, opaco = 100) {
  const n = parseInt(cor.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${arred(opaco / 100)})`;
}

/** T2: o estilo da caixa pelo visual (fundo, borda, cantos, sombra). `{}` = como antes. */
export function estiloDoVisual(visualMolde, visualCaixa) {
  const v = visualDaCaixa(visualMolde, visualCaixa);
  const out = {};
  if (v.fundo) out.background = rgba(v.fundo, v.opaco ?? 100);
  if (v.borda) out.border = `${BORDAS[v.borda]}px solid ${rgba(v.corBorda ?? "#333333")}`;
  if (v.cantos) out.borderRadius = CANTOS[v.cantos];
  if (v.sombra) out.boxShadow = SOMBRA;
  return out;
}

/** T2: põe (ou tira, com `undefined`) uma chave do visual; visual sem nada some. */
export function comVisual(dono, chave, valor) {
  const v = { ...(dono.visual ?? {}) };
  if (valor === undefined) delete v[chave];
  else v[chave] = valor;
  const novo = { ...dono };
  if (Object.keys(v).length) novo.visual = v;
  else delete novo.visual;
  return novo;
}

/**
 * T2: temas prontos (letra + visual do molde todo). O nome não vai pro arquivo: aplicar só preenche
 * as opções. As cores fixas têm contraste de pelo menos 4,5:1 (teste).
 */
export const TEMAS = [
  { nome: "Limpo", fonte: null, visual: null },
  { nome: "Etiqueta", fonte: { cor: "#1a1a1a" }, visual: { fundo: "#ffffff", opaco: 85, borda: 1, corBorda: "#9a9a9a", cantos: 2 } },
  { nome: "Escuro", fonte: { cor: "#f2f2f2" }, visual: { fundo: "#1e1e24", opaco: 90, cantos: 1 } },
  { nome: "Destaque", fonte: { peso: 700, cor: "#111111" }, visual: { fundo: "#ffffff", opaco: 70, sombra: true, cantos: 2 } },
];

/** T2: quantas caixas têm letra ou visual próprio. */
export const caixasComEstilo = (molde) => molde.folhas.reduce((n, f) => n + f.caixas.filter((c) => c.fonte !== undefined || c.visual !== undefined).length, 0);

/** T2: aplica um tema: letra e visual no molde todo; as caixas perdem os próprios. */
export function aplicarTema(molde, tema) {
  const { fonte: _f, visual: _v, ...resto } = molde;
  const novo = { ...resto };
  if (tema.fonte) novo.fonte = { ...tema.fonte };
  if (tema.visual) novo.visual = { ...tema.visual };
  novo.folhas = molde.folhas.map((f) => ({
    ...f,
    caixas: f.caixas.map((c) => {
      if (c.fonte === undefined && c.visual === undefined) return c;
      const { fonte: _cf, visual: _cv, ...semEstilo } = c;
      return semEstilo;
    }),
  }));
  return novo;
}

/** Fase D: põe (ou tira, com `undefined`) uma propriedade da fonte; fonte sem nada some (sem chave vazia). */
export function comFonte(dono, chave, valor) {
  const f = { ...(dono.fonte ?? {}) };
  if (valor === undefined) delete f[chave];
  else f[chave] = valor;
  // T1: % e pontos não vêm juntos; pôr um tira o outro
  if (valor !== undefined && chave === "tamanho") delete f.pt;
  if (valor !== undefined && chave === "pt") delete f.tamanho;
  const novo = { ...dono };
  if (Object.keys(f).length) novo.fonte = f;
  else delete novo.fonte;
  return novo;
}

/** T1: tira a letra própria de todas as caixas (todas passam a usar a do molde). */
export function semFonteNasCaixas(molde) {
  return {
    ...molde,
    folhas: molde.folhas.map((f) => ({
      ...f,
      caixas: f.caixas.map((c) => {
        if (c.fonte === undefined) return c;
        const { fonte: _fora, ...resto } = c;
        return resto;
      }),
    })),
  };
}

/** T1: quantas caixas têm letra própria. */
export const caixasComFonte = (molde) => molde.folhas.reduce((n, f) => n + f.caixas.filter((c) => c.fonte !== undefined).length, 0);

// ---------------------------------------------------------------- fase E1: dividir

/**
 * Divide a caixa em `linhas` × `colunas`. `larguras`/`alturas` (opcionais) = % da caixa de cada
 * coluna/linha, somando 100 (± 0,5); sem elas, partes iguais. Tudo ou nada:
 * → { caixas } (a 1ª fica com o campo; as outras com campo vazio; todas herdam fonte e rolar) ou { erro }.
 */
export function dividir(caixa, linhas, colunas, larguras, alturas) {
  const ok = (n) => Number.isInteger(n) && n >= 1 && n <= LIM_E.partes;
  if (!ok(linhas) || !ok(colunas)) return { erro: `linhas e colunas de 1 a ${LIM_E.partes}` };
  const partes = (lista, n, nome) => {
    if (!lista) return Array(n).fill(100 / n);
    if (lista.length !== n || !lista.every((x) => finito(x) && x > 0)) return `${nome}: escreva ${n} número(s) maiores que zero`;
    const soma = lista.reduce((a, b) => a + b, 0);
    return Math.abs(soma - 100) > 0.5 ? `${nome}: a soma dá ${arred(soma)}, não 100` : lista;
  };
  const ls = partes(larguras, colunas, "larguras");
  const as = partes(alturas, linhas, "alturas");
  if (typeof ls === "string") return { erro: ls };
  if (typeof as === "string") return { erro: as };
  if (linhas === 1 && colunas === 1) return { caixas: [caixa] };
  const { campo, x, y, l, a, rotulo: _r, ...resto } = caixa;
  const caixas = [];
  let py = y;
  for (let i = 0; i < linhas; i++) {
    const alt = (a * as[i]) / 100;
    let px = x;
    for (let j = 0; j < colunas; j++) {
      const lar = (l * ls[j]) / 100;
      const c = { ...resto, campo: caixas.length ? "" : campo, x: arred(px), y: arred(py), l: arred(lar), a: arred(alt) };
      if (c.l < LIM.lado || c.a < LIM.lado) return { erro: "as partes ficariam menores que 1% da folha" };
      caixas.push(c);
      px += lar;
    }
    py += alt;
  }
  return { caixas };
}

// ---------------------------------------------------------------- fase E2: texto do PDF e sugestões

const temLetra = /\p{L}/u;

/**
 * Os rótulos de uma página (itens do `getTextContent`), em % da folha. `transformar(m)` = a matriz
 * do item já no viewport (`pdfjs.Util.transform(viewport.transform, m)`). Só texto com letra.
 */
export function rotulosDosItens(itens, transformar, vw, vh) {
  const out = [];
  for (const it of itens ?? []) {
    if (out.length >= LIM_E.rotulos) break;
    const texto = Array.from(String(it?.str ?? "").trim()).slice(0, LIM_E.rotulo).join("").trim();
    if (!texto || !temLetra.test(texto) || !Array.isArray(it.transform)) continue;
    const m = transformar(it.transform);
    const alt = Math.hypot(m[2], m[3]);
    const esc = Math.hypot(m[0], m[1]) / (Math.hypot(it.transform[0], it.transform[1]) || 1);
    const r = { texto, x: (m[4] / vw) * 100, y: ((m[5] - alt) / vh) * 100, l: ((it.width ?? 0) * esc / vw) * 100, a: (alt / vh) * 100 };
    if ([r.x, r.y, r.l, r.a].every(finito)) out.push(r);
  }
  return out;
}

/**
 * O rótulo da caixa: o de dentro (o mais em cima, depois o mais à esquerda), porque muita ficha
 * escreve o nome no canto do próprio quadro; sem um dentro, o mais perto em cima (com sobreposição
 * na horizontal) ou à esquerda (na mesma linha), até 5% da folha. Empate: cima antes da esquerda,
 * depois o mais à esquerda. Texto de conta ("10+res", "1d10+3") não é rótulo. → texto ou null.
 */
export function rotuloDaCaixa(caixa, rotulos) {
  let melhor = null;
  const pegar = (d, ordem, r) => {
    if (d < -0.5 || d > LIM_E.perto) return;
    const k = [Math.max(0, d), ordem, r.x];
    if (!melhor || k[0] < melhor.k[0] - 1e-9 || (Math.abs(k[0] - melhor.k[0]) <= 1e-9 && (k[1] < melhor.k[1] || (k[1] === melhor.k[1] && k[2] < melhor.k[2])))) melhor = { k, r };
  };
  let dentro = null;
  for (const r of rotulos ?? []) {
    if (ehConta.test(r.texto)) continue;
    const cx = r.x + r.l / 2;
    const cy = r.y + r.a / 2;
    if (cx >= caixa.x && cx <= caixa.x + caixa.l && cy >= caixa.y && cy <= caixa.y + caixa.a) {
      if (!dentro || r.y < dentro.y - 1e-9 || (Math.abs(r.y - dentro.y) <= 1e-9 && r.x < dentro.x)) dentro = r;
      continue;
    }
    const horiz = Math.min(r.x + r.l, caixa.x + caixa.l) - Math.max(r.x, caixa.x) > 0;
    const vert = Math.min(r.y + r.a, caixa.y + caixa.a) - Math.max(r.y, caixa.y) > 0;
    if (horiz) pegar(caixa.y - (r.y + r.a), 0, r);
    if (vert) pegar(caixa.x - (r.x + r.l), 1, r);
  }
  return (dentro ?? melhor?.r)?.texto ?? null;
}

// número junto de + − × / (conta ou dado): "10+res", "*3+FOR", "1d10+2"
const ehConta = /\d\s*[+\-*/×]|[+\-*/×]\s*\d/u;

const limparRotulo = (t) => normalizar(String(t ?? "").replace(/[:：.\s]+$/u, ""));

/**
 * Pares aprendidos dos moldes do RPG: rótulo (sem acento/maiúscula) → campo mais usado. Empate =
 * nenhum. → Map.
 */
export function aprenderDe(moldes) {
  const conta = new Map();
  for (const m of moldes ?? []) {
    for (const f of m?.folhas ?? []) {
      for (const c of f?.caixas ?? []) {
        if (typeof c?.rotulo !== "string" || !c.campo) continue;
        const k = limparRotulo(c.rotulo);
        if (!k) continue;
        const porCampo = conta.get(k) ?? new Map();
        porCampo.set(c.campo, (porCampo.get(c.campo) ?? 0) + 1);
        conta.set(k, porCampo);
      }
    }
  }
  const out = new Map();
  for (const [k, porCampo] of conta) {
    const ord = [...porCampo].sort((a, b) => b[1] - a[1]);
    if (ord.length === 1 || ord[0][1] > ord[1][1]) out.set(k, ord[0][0]);
  }
  return out;
}

/**
 * O campo sugerido pro rótulo, ou null. Nesta ordem: (a) campo da ficha com o mesmo nome (ou
 * caminho), sem acento/maiúscula; (b) o par aprendido dos moldes; (c) o único campo cujo nome
 * começa com o rótulo. Mais de um batendo = nenhum (nunca chuta).
 */
export function sugerirCampo(rotulo, campos, aprendidos) {
  const k = limparRotulo(rotulo);
  if (!k) return null;
  const lista = (campos?.lista ?? []).filter((n) => n.tipo !== "grupo");
  const unico = (achados) => (achados.length === 1 ? achados[0].caminho : null);
  const iguais = lista.filter((n) => normalizar(n.nome) === k || normalizar(n.caminho) === k);
  if (iguais.length) return unico(iguais);
  const aprendido = aprendidos?.get(k);
  if (aprendido && campos?.porCaminho?.has(aprendido)) return aprendido;
  if (Array.from(k).length < 2) return null;
  return unico(lista.filter((n) => normalizar(n.nome).startsWith(k)));
}
