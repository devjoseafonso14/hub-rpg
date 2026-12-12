// Moldes de ficha (ficha modular, fase B): `.hub/moldes/<arquivo>.json` com as caixas de cada campo
// em % da folha. A mesma regra do Rust (`commands/moldes.rs`), pra avisar antes de mandar. Nada aqui
// sabe de um RPG.
import { normalizar } from "./campos.js";

export const LIM = { folhas: 8, caixas: 300, nome: 60, campo: 200, arquivo: 500, pagina: 9999, lado: 1, pdfBytes: 50 * 1024 * 1024 };
/** Fase D: limites do `rolar` e da `fonte` (os mesmos do Rust, `commands/moldes.rs`). */
export const LIM_D = { qtdMin: 1, qtdMax: 20, ladosMin: 2, ladosMax: 1000, bonus: 999, tamanhoMin: 10, tamanhoMax: 100, pesos: [400, 700] };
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

/** Motivo de a `fonte` não servir, ou null. `{ tamanho?: "auto" | 10..100 (% da altura da caixa), peso?: 400 | 700 }` */
function erroNaFonte(f) {
  if (!ehObj(f)) return "fonte inválida";
  const temT = f.tamanho !== undefined;
  const temP = f.peso !== undefined;
  if (!temT && !temP) return "fonte vazia";
  if (temT && f.tamanho !== "auto" && !inteiro(f.tamanho, LIM_D.tamanhoMin, LIM_D.tamanhoMax)) return "fonte: tamanho inválido";
  if (temP && !LIM_D.pesos.includes(f.peso)) return "fonte: peso inválido";
  return null;
}

/** Motivo de o molde não servir, ou null. */
export function validarMolde(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return "não é um molde";
  if (m.versao !== 1) return m.versao > 1 ? "feito por uma versão mais nova do HUB" : "versão inválida";
  const nome = typeof m.nome === "string" ? m.nome.trim() : "";
  if (!nome || Array.from(nome).length > LIM.nome) return "nome vazio ou longo demais";
  if (m.fonte !== undefined && erroNaFonte(m.fonte)) return erroNaFonte(m.fonte);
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
      if (c.rotulo !== undefined && (typeof c.rotulo !== "string" || !c.rotulo.trim() || Array.from(c.rotulo).length > LIM_E.rotulo)) return "rótulo inválido";
    }
  }
  return null;
}

export const moldeNovo = (nome, arquivo, pagina = 1) => ({ versao: 1, nome: String(nome).trim(), folhas: [{ arquivo, pagina, caixas: [] }] });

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

/** Fase D: o estilo da letra de uma caixa (a da caixa vence a do molde). `{}` = como antes. */
export function estiloDaFonte(fonteMolde, fonteCaixa) {
  const t = fonteCaixa?.tamanho ?? fonteMolde?.tamanho;
  const p = fonteCaixa?.peso ?? fonteMolde?.peso;
  const out = {};
  if (typeof t === "number") out.fontSize = `${t}cqh`;
  if (p) out.fontWeight = p;
  return out;
}

/** Fase D: põe (ou tira, com `undefined`) uma propriedade da fonte; fonte sem nada some (sem chave vazia). */
export function comFonte(dono, chave, valor) {
  const f = { ...(dono.fonte ?? {}) };
  if (valor === undefined) delete f[chave];
  else f[chave] = valor;
  const novo = { ...dono };
  if (Object.keys(f).length) novo.fonte = f;
  else delete novo.fonte;
  return novo;
}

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
