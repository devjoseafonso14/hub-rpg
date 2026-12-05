import { DockviewDefaultTab } from "dockview-react";
import Icone, { iconePara } from "./Icone";

/** Aba de um painel: a do dockview, com o ícone do que está aberto. */
export default function Aba(props) {
  const { caminho, extensao, url, lista } = props.params;
  const imagens = props.api.id === "imagens";
  const nome = imagens ? "imagem" : url ? "globo" : lista ? "musica" : caminho ? iconePara(extensao) : "ajuda";
  return (
    <div className="aba">
      <Icone nome={nome} />
      <DockviewDefaultTab {...props} />
    </div>
  );
}
