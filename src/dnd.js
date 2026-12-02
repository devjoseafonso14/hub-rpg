// Arrastar da sidebar pra área de painéis.
// O item vai no dataTransfer com um tipo próprio, pra não confundir com texto/arquivos de fora.

export const TIPO_ITEM = "application/x-hub-item";

/**
 * Põe o item ({ caminho, nome, extensao }) no evento de arrasto e, se tiver `previa`
 * (ver previa.js), mostra a 1ª página dele colada no mouse.
 */
export function iniciarArrasto(evento, item, previa = null) {
  evento.dataTransfer.setData(TIPO_ITEM, JSON.stringify(item));
  evento.dataTransfer.setData("text/plain", item.nome);
  evento.dataTransfer.effectAllowed = "copy";

  const fantasma = montarFantasma(item, previa);
  document.body.appendChild(fantasma);
  // o navegador tira uma "foto" do elemento agora; depois ele pode sair da página
  evento.dataTransfer.setDragImage(fantasma, 20, 16);
  setTimeout(() => fantasma.remove(), 0);
}

/** Elemento que vira a imagem do arrasto: a prévia (canvas ou texto) ou só o nome. */
function montarFantasma(item, previa) {
  const el = document.createElement("div");
  el.className = "fantasma";

  if (previa?.tipo === "canvas") {
    el.classList.add("fantasma-imagem");
    const c = document.createElement("canvas");
    c.width = previa.canvas.width;
    c.height = previa.canvas.height;
    c.getContext("2d").drawImage(previa.canvas, 0, 0); // cópia: o canvas do cache continua livre
    el.appendChild(c);
  } else if (previa?.tipo === "texto") {
    el.classList.add("fantasma-texto");
    const titulo = document.createElement("strong");
    titulo.textContent = previa.titulo ?? item.nome;
    el.appendChild(titulo);
    for (const linha of previa.linhas) {
      const p = document.createElement("p");
      p.textContent = linha;
      el.appendChild(p);
    }
  } else {
    el.classList.add("fantasma-nome");
    el.textContent = item.nome;
  }
  return el;
}

/** true se o arrasto carrega um item do HUB (dá pra saber durante o dragover). */
export function temItem(evento) {
  return evento instanceof DragEvent && !!evento.dataTransfer?.types.includes(TIPO_ITEM);
}

/** O item do arrasto, ou null. Só funciona no drop. */
export function lerItem(evento) {
  if (!(evento instanceof DragEvent)) return null;
  try {
    const item = JSON.parse(evento.dataTransfer.getData(TIPO_ITEM));
    return typeof item?.caminho === "string" ? item : null;
  } catch {
    return null;
  }
}
