import { useNav } from "./store";
import Home from "./pages/Home";
import Layouts from "./pages/Layouts";
import Workspace from "./pages/Workspace";

// Rotas: Início → RPG (layouts) → Layout aberto.
export default function App() {
  const tela = useNav((s) => s.tela);
  if (tela === "layouts") return <Layouts />;
  if (tela === "workspace") return <Workspace />;
  return <Home />;
}
