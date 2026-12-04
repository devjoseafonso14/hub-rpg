import { useEffect, useState } from "react";
import { loadLayout } from "../api";
import Icone, { iconePara } from "./Icone";

/** Layout salvo: undefined = lendo, null = não existe mais ou está quebrado. */
export function useLayoutSalvo(rpg, arquivo, versao) {
  const [dados, setDados] = useState(undefined);
  useEffect(() => {
    if (!rpg || !arquivo) return setDados(null);
    let vivo = true;
    loadLayout(rpg, arquivo)
      .then((d) => vivo && setDados(d ?? null))
      .catch(() => vivo && setDados(null));
    return () => {
      vivo = false;
    };
  }, [rpg, arquivo, versao]);
  return dados;
}

function icone(painel) {
  if (painel?.params?.url) return "globo";
  return painel?.params?.caminho ? iconePara(painel.params.extensao) : "ajuda";
}

function Parte({ no, deitado, paineis }) {
  const estilo = { flexGrow: no.size || 1 };
  if (no.type === "branch") {
    return (
      <div className="mini-ramo" style={{ ...estilo, flexDirection: deitado ? "row" : "column" }}>
        {no.data.map((filho, i) => (
          <Parte key={i} no={filho} deitado={!deitado} paineis={paineis} />
        ))}
      </div>
    );
  }
  const painel = paineis?.[no.data?.activeView];
  return (
    <div className="mini-painel" style={estilo}>
      <Icone nome={icone(painel)} />
      <span>{painel?.title}</span>
    </div>
  );
}

/** Desenho pequeno de como os painéis de um layout estão arrumados. */
export default function Minimapa({ dados }) {
  const grade = dados?.dockview?.grid;
  const vazio = !grade?.root || Object.keys(dados.dockview.panels ?? {}).length === 0;
  return (
    <div className="mini" aria-hidden="true">
      {!vazio && <Parte no={grade.root} deitado={grade.orientation === "HORIZONTAL"} paineis={dados.dockview.panels} />}
      {vazio && dados !== undefined && <Icone nome="layout" className="mini-vazio" />}
    </div>
  );
}
