import { lazy, Suspense, useEffect } from "react";
import { closeSitePanels } from "./api";
import { pintar } from "./cores";
import { useNav } from "./store";
import Intro, { avisarPronta } from "./components/Intro";
import Home from "./pages/Home";
import Layouts from "./pages/Layouts";
import Workspace from "./pages/Workspace";

// Outras janelas do app (o Rust abre com ?janela=...)
const JANELAS = {
  mesa: lazy(() => import("./som/Mesa")),
  live: lazy(() => import("./som/Live")),
};
const Janela = JANELAS[new URLSearchParams(location.search).get("janela")];

// sites de antes de a tela recarregar (o painel deles não existe mais)
closeSitePanels().catch(() => {});

// Rotas: Início → RPG (layouts) → Layout aberto.
export default function App() {
  if (Janela) {
    return (
      <Suspense fallback={null}>
        <Janela />
      </Suspense>
    );
  }
  return (
    <>
      <Principal />
      <Intro />
    </>
  );
}

function Principal() {
  const tela = useNav((s) => s.tela);
  const rpg = useNav((s) => s.rpg);
  useEffect(() => pintar(rpg), [rpg]);
  // a janela abre escondida: aparece quando a primeira tela já está desenhada
  useEffect(() => {
    avisarPronta();
  }, []);
  if (tela === "layouts") return <Layouts />;
  if (tela === "workspace") return <Workspace />;
  return <Home />;
}
