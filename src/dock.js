// Comum às telas com painéis (layout aberto e mesa de som).
import { themeDark } from "dockview-react";
import "dockview-react/dist/styles/dockview.css";

export const tema = { ...themeDark, className: `${themeDark.className} hub-dock` };

/**
 * Abre um site num painel (component "site"), ou traz pra frente se já estiver aberto.
 * `position`: onde abrir (padrão: aba na área ativa).
 */
export function abrirSite(api, { url, nome }, position) {
  const existente = api.panels.find((p) => p.params?.url === url);
  if (existente) return existente.api.setActive();
  api.addPanel({ id: `site-${crypto.randomUUID()}`, component: "site", title: nome, params: { url, nome }, position });
}
