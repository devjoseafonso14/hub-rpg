// Arrastar da sidebar pra área de painéis.
// O item vai no dataTransfer com um tipo próprio, pra não confundir com texto/arquivos de fora.

export const TIPO_ITEM = "application/x-hub-item";

/** Põe o item ({ caminho, nome, extensao }) no evento de arrasto. */
export function iniciarArrasto(evento, item) {
  evento.dataTransfer.setData(TIPO_ITEM, JSON.stringify(item));
  evento.dataTransfer.setData("text/plain", item.nome);
  evento.dataTransfer.effectAllowed = "copy";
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
