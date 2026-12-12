import { useState } from "react";
import Icone from "../components/Icone";
import Desenho from "./Desenho";
import { reverDicas } from "./Dicas";

const TEMAS = [
  {
    id: "comeco",
    nome: "Começo",
    icone: "pasta",
    corpo: (
      <>
        <p>
          O HUB lê uma pasta do seu PC. <strong>Cada subpasta dela é um RPG</strong>, e os arquivos que você já tem
          aparecem sozinhos.
        </p>
        <ol>
          <li>Na tela inicial, escolha a pasta onde ficam os seus RPGs.</li>
          <li>
            Clique num RPG pra ver os detalhes (o <Icone nome="editar" /> muda a capa, o sistema, o mestre e os jogadores; a capa é uma imagem do próprio RPG). Entre com
            “Entrar no RPG”, dois cliques ou <kbd>Enter</kbd>.
          </li>
          <li>
            No mesmo <Icone nome="editar" />, “Eu sou: Jogador” deixa o RPG só com o que o jogador usa: some a mesa de
            som (com a tela da live e os portraits) e o combate. Só esconde botões; não protege nada.
          </li>
          <li>Lá dentro, crie um <strong>layout</strong>: o arranjo de painéis que você quer ver na sessão.</li>
          <li>Salve. Na próxima sessão, tudo abre do mesmo jeito com um clique.</li>
        </ol>
        <p>
          No pé da tela do RPG, “Exportar” guarda seus layouts, listas de som, sites, o card do RPG (descrição, sistema, mestre,
          jogadores e capa) e o estado das fichas num arquivo. Use como backup, ou pra levar pra outro PC. Ao importar, o card
          só completa o que está vazio, e o estado só entra nas fichas que ainda não têm; o que você já tem fica como está.
        </p>
        <p className="apagado">O HUB nunca apaga nem renomeia os arquivos dos seus RPGs.</p>
      </>
    ),
  },
  {
    id: "paineis",
    nome: "Painéis",
    icone: "layout",
    corpo: (
      <>
        <div className="guia-passo">
          <Desenho nome="arrastar" />
          <p><strong>Abrir:</strong> arraste um arquivo da lateral pro meio da tela, ou clique nele pra abrir como aba.</p>
        </div>
        <div className="guia-passo">
          <Desenho nome="dividir" />
          <p><strong>Dividir:</strong> solte perto da borda de um painel. Dá pra arrastar as abas do mesmo jeito.</p>
        </div>
        <div className="guia-passo">
          <Desenho nome="tamanho" />
          <p><strong>Mudar o tamanho:</strong> puxe a linha entre dois painéis.</p>
        </div>
      </>
    ),
  },
  {
    id: "arquivos",
    nome: "Arquivos",
    icone: "texto",
    corpo: (
      <>
        <p>Abre textos (<code>.md</code>), PDF, Word (<code>.docx</code>) e imagens. Se o arquivo mudar no PC, o painel atualiza sozinho.</p>
        <ul>
          <li><strong>Criar:</strong> o <Icone nome="mais" /> ao lado da busca, ou o <strong>+</strong> que aparece ao passar o mouse numa pasta.</li>
          <li><strong>Editar:</strong> o <Icone nome="editar" /> no painel do texto ou do Word. Só grava quando você salva.</li>
          <li><strong>Ficha em jogo:</strong> escreva os campos no cabeçalho da ficha, com os nomes que quiser, e use o <Icone nome="escudo" /> pra mexer com − e +, pôr condições e anotar. O HUB entende pelo jeito do valor: <code>força: 6</code> é número, <code>pv: 9/16</code> é saldo (atual/máximo: em jogo só muda o atual), <code>ca: 3+agilidade</code> é conta, <code>dano: 1d4+força</code> é dado (clique pra rolar), lista é lista. Campos com recuo embaixo de um nome viram um grupo (um cartão); num grupo, <code>rolar: acerto</code> faz o nome do grupo rolar esse dado. O "±" dá um bônus na hora, que já entra nas contas. O que muda em jogo fica guardado à parte e grava sozinho; "Gravar na ficha" leva os valores (sem os bônus) pro arquivo, com confirmação. "Resetar" volta ao da ficha. Em "Editar", a faixa vira formulário pra montar a ficha: mudar nome e valor, tirar, "+ campo", "+ lista", "+ grupo", "+ item" (igual a um item desta ficha ou de outra ficha do RPG, com os números zerados), "montar dado" (quantos, lados e qual número da ficha somar), "Ao clicar no nome, rolar" e "valor fixo" (o número fica sem − e + em jogo e só muda no Editar; vai pra linha <code>valores:</code> do cabeçalho). Nada vai pro arquivo até o "Salvar", que mostra o resumo, mexe só nas linhas que mudaram e guarda a versão anterior; renomear corrige as contas que usam o campo. Pra montar uma ficha num arquivo sem campos: <kbd>Ctrl</kbd>+<kbd>K</kbd>, “Montar ficha neste arquivo”. Em "Molde", a ficha aparece desenhada em cima de uma imagem do RPG (PNG, JPG ou WEBP) ou de um PDF do RPG (escolha a página ou "Todas", que põe uma folha por página, uma embaixo da outra, até 20; PDF de até 50 MB; num molde que já existe, "+ as outras páginas" põe as que faltam, e o HUB só desenha as páginas perto da tela): crie um molde com um nome e o fundo, arraste retângulos onde vão os valores e escolha o campo de cada um (setas movem, Delete tira). O molde fica em <code>.hub/moldes</code>, só é gravado no "Salvar o molde" e serve pra todas as fichas com <code>molde: Nome</code> no cabeçalho (o botão "Usar nesta ficha" põe isso no Editar). No "Usar", passe o mouse num número pra ver o − e o +; clique num dado pra rolar; "Cartões" volta pros cartões. No editor do molde, clicar numa caixa abre à direita a lista de campos (com busca), a letra (da caixa ou do molde todo: tamanho em pontos ou em % da caixa, negrito, texto à esquerda, no centro ou à direita, em cima, no meio ou embaixo, girado pra baixo ou pra cima, e a cor) e "ao clicar, rolar" (por exemplo 1d20 + um atributo, sem mudar o atributo). O tamanho da letra é o máximo: texto longo quebra em linhas e encolhe até caber inteiro, e o automático não passa de 14 pt; em pontos, a letra fica do mesmo tamanho em todas as caixas. Lista numa caixa alta mostra um item por linha. "Copiar letra e visual" e "Colar letra e visual" levam a letra e o visual de uma caixa pra outra; "Todas usam a do molde" tira a letra própria de todas as caixas. Ao escolher uma caixa, aparece uma barrinha colada nela com o tamanho, o <strong>B</strong> (negrito), a posição, o giro, a cor e "Caixa…" (fundo com transparência, borda, cantos arredondados, sombra suave e espaço por dentro); tudo muda na hora. Sem caixa escolhida, os temas prontos (Limpo, Etiqueta, Escuro, Destaque) mudam a letra e as caixas da ficha toda de uma vez. No editor do molde, <kbd>Ctrl</kbd>+<kbd>Z</kbd> desfaz e <kbd>Ctrl</kbd>+<kbd>Y</kbd> refaz (também pelos botões ↶ e ↷), até fechar o editor. No "Editar" de uma ficha com molde, "Ver no molde" mostra a ficha já com a letra e o visual do molde, pra mudar os valores ali mesmo: clique num texto e digite na própria caixa (Enter ou clicar fora confirma, Esc desiste); num número, use ▲▼, as setas do teclado ou a roda do mouse com a caixa clicada; uma lista vira etiquetas, com × pra tirar, + pra pôr e arrastar pra mudar a ordem (pelo teclado, <kbd>Alt</kbd>+setas movem e Delete tira). Conta e dado continuam no formulário ("Ver o formulário"). <kbd>Ctrl</kbd>+<kbd>Z</kbd> e <kbd>Ctrl</kbd>+<kbd>Y</kbd> também valem ali, e nada vai pro arquivo até o "Salvar". No "Usar", com um número do molde clicado, a roda do mouse também mexe nele (só em jogo, como o − e o +). A rolagem aparece num cartão: todos os dados no máximo dá "Crítico!", todos no 1 dá "Falha crítica". "Achar caixas" procura os retângulos da folha e mostra cada um tracejado: clique num pra tirar, "Ficar com todas" ou "Descartar". Na caixa escolhida, "Dividir" corta em linhas × colunas, iguais ou com os % de cada uma. Num PDF com texto, o rótulo ao lado ou em cima da caixa (FORÇA, PV…) sugere o campo: pelo nome igual na ficha ou pelo que você já ligou em outros moldes do RPG; se servir pra mais de um campo, não sugere. Caixa sem campo ("?") precisa de um antes do "Salvar o molde". Um HUB mais antigo que salvar o molde perde a letra e o rolar das caixas. "Exportar pacote" (na faixa) gera um arquivo <code>.hubficha</code> com a ficha (em branco ou como está), o molde e o fundo, pra mandar pro jogador; ele usa "Importar ficha" na tela do RPG, vê antes onde cada coisa vai ficar e só então importa. Nada é substituído nem apagado: o que já existe igual é reusado e nome ocupado ganha " (1)". Ficha apagada e criada de novo com o mesmo nome herda o que estava guardado. Ao marcar um RPG como Jogador, o HUB deixa uma “Ficha de exemplo” pronta na pasta dele. Pra limpar o que ficou guardado de fichas apagadas, use o <kbd>Ctrl</kbd>+<kbd>K</kbd>: “Limpar o estado de fichas apagadas”.</li>
          <li><strong>Habilidades que mexem na ficha:</strong> em "Efeitos" (na faixa da ficha), escreva padrões, um por linha, que valem pra todas as fichas do RPG. Use <code>{"{campo}"}</code> pro nome do campo e <code>{"{n}"}</code> pra um número ou <code>{"{dado}"}</code> pra um dado. Exemplos: <code>{"Aumenta {campo} em +{n}"}</code> e <code>{"Aumenta o dano em +{dado} do mesmo tipo da {campo}"}</code>. Só grava no "Salvar". O HUB procura os padrões nos textos e listas do topo da ficha. O efeito só vale se achar um campo só com esse nome; senão aparece em cinza e não mexe em nada. O efeito é um extra: a ficha continua com o valor escrito, a tela mostra o total com a marca "hab." (passe o mouse pra ver de onde veio) e "Gravar na ficha" não leva o efeito. Dado do mesmo tipo soma (<code>1d6</code> vira <code>2d6</code>; <code>1d</code> sem lados copia o tipo); de outro tipo fica junto (<code>1d6+1d8</code>). No cartão "Efeitos", a caixinha liga e desliga cada um nesta ficha; se você mudar o texto da habilidade, ela volta ligada. O "Exportar pacote" leva os padrões junto; ao importar, a prévia diz quantos são novos, e só as linhas que faltam entram no fim da sua lista (desmarque a caixinha pra não levar).</li>
          <li><strong>Combate:</strong> o <Icone nome="espada" /> na barra do layout abre a ordem de iniciativa. Arraste fichas da lateral pra dentro (ou use “+ ficha”), escolha qual número é a iniciativa e qual é a vida (pode ser de dentro de um grupo), e use “Próximo” pra passar a vez. A vida mexe na mesma ficha em jogo. Fica salvo junto com o layout. Não aparece em RPG de jogador.</li>
          <li><strong>Procurar:</strong> <kbd>Ctrl</kbd> <kbd>K</kbd> busca nos nomes e dentro dos textos e PDFs, e também acha ações, como abrir a mesa ou parar o som. Começando com <kbd>&gt;</kbd>, só ações.</li>
          <li><strong>Procurar numa pasta:</strong> passe o mouse numa pasta e clique na lupa; o <strong>×</strong> (ou <kbd>Esc</kbd> com o campo vazio) volta pro RPG inteiro. Ou digite <code>pasta:reinos dragão</code> na busca.</li>
        </ul>
        <p>No Word, dá pra mexer no texto, inclusive dentro das tabelas. As imagens ficam como estão.</p>
        <p className="apagado">PDF é só pra leitura.</p>
      </>
    ),
  },
  {
    id: "sites",
    nome: "Sites",
    icone: "globo",
    corpo: (
      <>
        <p>O <Icone nome="globo" /> guarda os endereços que você usa na mesa, como Tabletop Audio e Roll20.</p>
        <ul>
          <li>Com um layout ou a mesa de som aberta, o site abre num painel, do lado das suas fichas.</li>
          <li>O ícone <Icone nome="fora" /> abre numa janela separada.</li>
          <li>Link que abriria outra aba vira outra aba do painel.</li>
          <li>Crie pastas e arraste os sites pra elas. Com o mouse em cima de um site ou pasta aparecem o lápis (nome e pasta) e o × (tirar).</li>
          <li>Em <Icone nome="config" /> dá pra deixar todos os sites no modo escuro.</li>
        </ul>
        <p className="apagado">É a única parte do HUB que usa a internet.</p>
      </>
    ),
  },
  {
    id: "som",
    nome: "Som e live",
    icone: "mesa",
    corpo: (
      <>
        <div className="guia-passo">
          <Desenho nome="som" />
          <p>Você controla na <strong>mesa de som</strong>, e o som sai pela <strong>tela da live</strong>.</p>
        </div>
        <ol>
          <li>Coloque os áudios na pasta do RPG.</li>
          <li>Crie uma lista pra cada momento, como “Cidade” ou “Combate”, e adicione os sons. O <Icone nome="ajustes" /> no topo da lista renomeia ou apaga.</li>
          <li>Clique pra tocar. Vários sons tocam juntos, cada um com seu volume. Com o mouse em cima do som aparece o resto: passar agora, loop, efeitos e o <Icone nome="ajustes" />.</li>
          <li>No <Icone nome="imagem" /> da barra, monte a fila de imagens e vídeos. Um clique troca o que aparece.</li>
          <li>Em <Icone nome="pessoa" />, coloque as câmeras dos jogadores na tela da live. No editar do portrait, escolha a ficha do personagem: até 3 números dela e as condições aparecem na moldura e mudam na hora.</li>
          <li>Na chamada, compartilhe a janela “HUB de RPG - Live” com o som ligado.</li>
        </ol>
        <p>Com uma abertura escolhida nas imagens, “Começar a live” abre a tela da live e começa por ela.</p>
        <p>Na mesa, <kbd>Ctrl</kbd> <kbd>K</kbd> acha e faz ações pelo nome: tocar ou parar um som, parar tudo, abrir a tela da live, as imagens, os portraits ou uma lista.</p>
        <p>
          Pra trocar de música misturando, passe o mouse na que está tocando e aperte <Icone nome="proxima" />: ela some dali mesmo e a
          próxima da lista entra (as que já estão tocando são puladas). No <Icone nome="ajustes" />, em “Ajustes de tempo”, dá pra escolher onde
          o som começa e termina, onde a próxima entra, quanto tempo dura a mistura e fazer a música passar sozinha no
          momento que você marcar. Nos efeitos curtos, o modo{" "}
          <strong>Natural</strong> faz cada repetição sair um pouco diferente.
        </p>
        <p>
          Em <Icone nome="efeitos" /> (com o mouse em cima do som) cada som liga e desliga, na hora e sem parar, os efeitos{" "}
          <strong>Abafado</strong> (debaixo d'água), <strong>Chiado</strong> (rádio velho), <strong>Eco</strong>{" "}
          (caverna) e <strong>Reverso</strong> (de trás pra frente, só em sons de até 30 segundos). Dá pra juntar mais de
          um, e eles ficam lembrados no som. Na passagem, a próxima música entra com os efeitos dela.
        </p>
      </>
    ),
  },
  {
    id: "atalhos",
    nome: "Atalhos",
    icone: "estrela",
    corpo: (
      <dl className="guia-atalhos">
        <dt><kbd>F1</kbd></dt><dd>Abrir este guia</dd>
        <dt><kbd>Ctrl</kbd> <kbd>K</kbd></dt><dd>Buscar arquivos e ações (<kbd>&gt;</kbd> só ações); na mesa de som, ações da mesa</dd>
        <dt><kbd>Ctrl</kbd> <kbd>S</kbd></dt><dd>Salvar o layout ou, editando, o arquivo</dd>
        <dt><kbd>Esc</kbd></dt><dd>Fechar um aviso, um menu ⋯ ou limpar a busca</dd>
        <dt><kbd>Enter</kbd></dt><dd>Entrar no RPG marcado na tela inicial (ou dois cliques nele)</dd>
        <dt><kbd>F11</kbd></dt><dd>Tela cheia na live (ou dois cliques nela)</dd>
      </dl>
    ),
  },
];

/** Guia de uso. `tema`: por onde começa. `aoRever`: chamado antes de mostrar as dicas de novo. */
export default function Guia({ tema, aoRever }) {
  const [atual, setAtual] = useState(tema ?? "comeco");
  return (
    <div className="guia">
      <nav className="guia-temas" aria-label="Assuntos">
        {TEMAS.map((t) => (
          <button key={t.id} aria-pressed={t.id === atual} onClick={() => setAtual(t.id)}>
            <Icone nome={t.icone} />
            {t.nome}
          </button>
        ))}
      </nav>
      <div className="guia-corpo">{TEMAS.find((t) => t.id === atual)?.corpo}</div>
      <div className="guia-rodape">
        <button
          className="botao botao-pequeno"
          onClick={() => {
            aoRever?.();
            reverDicas();
          }}
        >
          Ver as dicas de novo
        </button>
      </div>
    </div>
  );
}
