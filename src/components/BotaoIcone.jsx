import Icone from "./Icone";

/**
 * Botão só com ícone, do mesmo tamanho no app todo. `rotulo` é o nome (leitor de tela e hover);
 * `dica`, se vier, troca o texto do hover por um mais longo. O resto vai direto pro <button>.
 */
export default function BotaoIcone({ icone, rotulo, dica, className = "", ...resto }) {
  return (
    <button type="button" className={`botao-icone ${className}`.trim()} aria-label={rotulo} title={dica ?? rotulo} {...resto}>
      <Icone nome={icone} />
    </button>
  );
}
