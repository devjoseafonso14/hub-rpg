// "Gravar na ficha" (fase A): leva os valores em jogo (números e o atual de atual/máximo) pro
// cabeçalho do .md, só no clique e com confirmação. Troca só o número na linha do campo: aspas,
// comentário, unidade e o máximo (`9/10+res` → `7/10+res`) ficam. Só troca se a linha ainda tiver
// o valor que a ficha tinha (`antes`); linha não achada, repetida ou diferente fica de fora.
// O bônus nunca vai. Funções puras (node --test); quem grava é o painel (readRaw + writeFile).
import { lerCabecalhoTexto } from "./cabecalhoTexto.js";
import { formatar, rotuloDoCaminho } from "./campos.js";
import { valorDe } from "./estado.js";
import { comoNumero, LIMITES } from "./numeros.js";

/** O que mudou em jogo e pode ir pra ficha: [{ caminho, tipo, antes, depois }]. */
export function mudancasParaGravar(campos, estado) {
  const out = [];
  if (!estado?.campos) return out;
  for (const n of campos?.lista ?? []) {
    if (n.tipo !== "numero" && n.tipo !== "recurso") continue;
    const antes = n.tipo === "numero" ? n.valor : n.atual;
    const { atual } = valorDe(estado, n.caminho, antes);
    if (atual !== antes) out.push({ caminho: n.caminho, tipo: n.tipo, antes, depois: atual });
  }
  return out;
}

const UNIDADE = /^\s*[\p{L}%°º$€£][\p{L}%°º$€£ ]{0,7}$/u;

/** Número escrito no YAML (ponto decimal, sem expoente: o valor já vem limitado e arredondado). */
const praYaml = (n) => String(n === 0 ? 0 : n);

/** A linha com o valor trocado, ou null se ela não tiver o valor esperado. */
function trocarNaLinha(linha, inicioValor, m) {
  const cr = linha.endsWith("\r") ? "\r" : "";
  const l = cr ? linha.slice(0, -1) : linha;
  const prefixo = l.slice(0, inicioValor);
  let resto = l.slice(inicioValor);
  const espaco = /^[ \t]*/.exec(resto)[0];
  resto = resto.slice(espaco.length);
  let aspas = "";
  let valor;
  let depois;
  if (resto[0] === '"' || resto[0] === "'") {
    aspas = resto[0];
    const fim = resto.indexOf(aspas, 1);
    if (fim < 0) return null;
    valor = resto.slice(1, fim);
    depois = resto.slice(fim + 1);
    if (!/^(\s+#.*)?\s*$/.test(depois) || valor.includes("\\")) return null;
  } else {
    const c = resto.search(/\s#/);
    valor = c < 0 ? resto : resto.slice(0, c);
    depois = c < 0 ? "" : resto.slice(c);
    const sobra = /\s*$/.exec(valor)[0];
    valor = valor.slice(0, valor.length - sobra.length);
    depois = sobra + depois;
  }
  const partes = /^([+-]?\d+(?:\.\d+)?)(.*)$/s.exec(valor);
  if (!partes || comoNumero(partes[1]) !== m.antes) return null;
  const cauda = partes[2];
  const formaCerta = m.tipo === "recurso" ? /^\s*\//.test(cauda) : cauda === "" || UNIDADE.test(cauda);
  if (!formaCerta) return null;
  return prefixo + espaco + aspas + praYaml(m.depois) + cauda + aspas + depois + cr;
}

/**
 * Troca os valores no texto do .md. → { texto, gravados: [caminho], fora: [caminho] }.
 * Só o cabeçalho muda; o resto do texto volta igual, byte a byte.
 */
export function trocarValores(texto, mudancas) {
  const cab = lerCabecalhoTexto(texto);
  const gravados = [];
  const fora = [];
  if (!cab) return { texto, gravados, fora: mudancas.map((m) => m.caminho) };
  const linhas = [...cab.linhas];
  for (const m of mudancas) {
    const achadas = cab.chaves.filter((c) => c.caminho === m.caminho);
    const ok = achadas.length === 1 && typeof m.depois === "number" && Number.isFinite(m.depois) && Math.abs(m.depois) <= LIMITES.valor;
    const nova = ok ? trocarNaLinha(linhas[achadas[0].i], achadas[0].inicioValor, m) : null;
    if (nova === null) fora.push(m.caminho);
    else {
      linhas[achadas[0].i] = nova;
      gravados.push(m.caminho);
    }
  }
  return { texto: (cab.bom ? "\uFEFF" : "") + linhas.join("\n"), gravados, fora };
}

/** Texto da confirmação: "pv: 9 → 7; carga: 6 → 5". */
export const textoDaConfirmacao = (campos, mudancas) =>
  mudancas.map((m) => `${rotuloDoCaminho(campos, m.caminho)}: ${formatar(m.antes)} → ${formatar(m.depois)}`).join("; ");

/** Mensagem depois de gravar. */
export function mensagemDoResultado(campos, { gravados, fora }) {
  const nomes = (l) => l.map((c) => rotuloDoCaminho(campos, c)).join(", ");
  const partes = [];
  if (gravados.length) partes.push(`Gravado na ficha: ${nomes(gravados)}.`);
  if (fora.length) partes.push(`Ficaram de fora (a linha no cabeçalho não está no jeito simples ou mudou): ${nomes(fora)}.`);
  return partes.join(" ") || "Nada pra gravar.";
}
