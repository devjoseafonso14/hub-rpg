// Teste da edição de .docx, fora do app: node src/docx/teste.mjs <arquivos.docx...>
// Abre cada um, confere que sem edição nada muda, edita pelo caminho do editor e confere o resultado.
import fs from "node:fs";
import { EditorState, TextSelection } from "@milkdown/kit/prose/state";
import { splitBlock } from "@milkdown/kit/prose/commands";
import { abrirDocx, gerarDocx, montarXml, schema } from "./modelo.js";

const ok = (c, o) => {
  if (!c) throw new Error(`FALHOU: ${o}`);
};

for (const arquivo of process.argv.slice(2)) {
  const bytes = new Uint8Array(fs.readFileSync(arquivo));
  const { doc, base } = await abrirDocx(bytes);
  const conta = {};
  doc.descendants((n) => void (conta[n.type.name] = (conta[n.type.name] ?? 0) + 1));
  console.log(arquivo.split(/[\/]/).pop(), JSON.stringify(conta));
  ok(montarXml(base, doc) === base.xml, "sem edição o XML muda");
  ok((await gerarDocx(base, doc)).bytes === bytes, "sem edição os bytes mudam");

  // reescreve TODOS os parágrafos (uma letra a mais em cada): o caso mais pesado
  let tr = EditorState.create({ doc }).tr;
  const fins = [];
  doc.descendants((n, p) => void (n.type.name === "paragrafo" && fins.push(p + n.nodeSize - 1)));
  for (const p of fins.reverse()) tr = tr.insertText("ç&<", p);
  let novo = (await gerarDocx(base, tr.doc)).bytes;
  ok((await abrirDocx(novo)).doc.textContent === tr.doc.textContent, "texto de todos os parágrafos");

  // divide, apaga e insere em parágrafos espalhados
  let estado = EditorState.create({ doc });
  for (let i = 0; i < 12; i++) {
    const ps = [];
    estado.doc.descendants((n, p) => void (n.isTextblock && n.content.size > 2 && ps.push([n, p])));
    if (!ps.length) break;
    const [n, p] = ps[(i * 7919) % ps.length];
    const meio = p + 1 + Math.floor(n.content.size / 2);
    estado = estado.apply(estado.tr.setSelection(TextSelection.create(estado.doc, meio)));
    if (i % 3 === 0) splitBlock(estado, (t) => (estado = estado.apply(t)));
    else if (i % 3 === 1) estado = estado.apply(estado.tr.insertText(" novo\ttexto ", meio));
    else {
      const pai = estado.doc.resolve(p).parent;
      let temPeca = false;
      n.descendants((x) => void (temPeca ||= x.type.name === "peca"));
      if (!temPeca && pai.childCount > 1) estado = estado.apply(estado.tr.delete(p, p + n.nodeSize));
    }
  }
  novo = (await gerarDocx(base, estado.doc)).bytes;
  if (process.env.SAIDA) fs.writeFileSync(`${process.env.SAIDA}/editado-${arquivo.split(/[\/]/).pop()}`, novo);
  // editar de novo o que já foi editado
  const b = await abrirDocx(novo);
  ok(b.doc.textContent === estado.doc.textContent, "reabrir o editado");
  ok(schema.nodes.doc === b.doc.type, "schema");
  console.log("  certo");
}
