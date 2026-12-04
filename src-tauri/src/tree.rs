//! Árvore da sidebar: as regras de "Como o HUB lê uma pasta" do BRIEFING.md.
//!
//! - pasta vira grupo, arquivo vira item; nome mostrado = nome sem extensão;
//! - prefixo `01-` ordena e some do nome; cabeçalho `titulo`/`ordem`/`oculto`/`icone` manda mais;
//! - pasta com arquivo `.md` de mesmo nome: o arquivo vira a página da pasta;
//!   pasta só com a página vira item simples;
//! - ignora o que começa com `.`, lixo do sistema, atalhos/symlinks e pastas que ficam vazias.
//!
//! O Rust não sabe quais formatos têm viewer: devolve a `extensao` e o front decide.

use crate::error::{HubError, HubResult};
use crate::frontmatter::Exibicao;
use crate::sort;
use serde::Serialize;
use std::cmp::Ordering;
use std::path::Path;

/// Lixo que sistemas operacionais criam sozinhos (comparado em minúscula).
const LIXO: &[&str] = &["thumbs.db", "ehthumbs.db", "desktop.ini", "$recycle.bin"];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum No {
    Pasta {
        nome: String,
        /// Caminho relativo da pasta, com `/`.
        caminho: String,
        /// Caminho do `.md` que é a página da pasta, se tiver.
        #[serde(skip_serializing_if = "Option::is_none")]
        pagina: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        icone: Option<String>,
        filhos: Vec<No>,
    },
    Arquivo {
        nome: String,
        /// Caminho relativo do arquivo, com `/`. É o que vai pro layout e pros outros comandos.
        caminho: String,
        /// Extensão em minúscula, sem ponto (`md`, `pdf`...); vazia se não tiver.
        extensao: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        icone: Option<String>,
    },
}

/// Árvore de um RPG (os filhos da pasta do RPG).
pub fn montar(pasta_rpg: &Path) -> HubResult<Vec<No>> {
    let itens = ler_itens(pasta_rpg, "", None)?;
    Ok(itens.into_iter().map(|i| i.no).collect())
}

/// Um nó com a chave de ordenação.
struct Item {
    no: No,
    grupo: u8,
    numero: f64,
    nome: String,
}

impl Item {
    fn compara(&self, outro: &Self) -> Ordering {
        self.grupo
            .cmp(&outro.grupo)
            .then_with(|| self.numero.total_cmp(&outro.numero))
            .then_with(|| sort::compara_nomes(&self.nome, &outro.nome))
    }
}

/// Grupos de ordem dentro de um nível (ver BRIEFING.md, "Ordem").
const G_ORDEM: u8 = 0;
const G_PASTA: u8 = 1;
const G_PREFIXO: u8 = 2;
const G_RESTO: u8 = 3;

/// `01-Vila Alta` → (Some(1), "Vila Alta"). Só conta se tiver texto depois do `-`.
fn prefixo(nome: &str) -> (Option<u64>, &str) {
    let digitos = nome.chars().take_while(char::is_ascii_digit).count();
    if digitos > 0 {
        if let Some(resto) = nome[digitos..].strip_prefix('-') {
            if !resto.is_empty() {
                return (nome[..digitos].parse().ok(), resto);
            }
        }
    }
    (None, nome)
}

/// Nome que nunca aparece: começa com `.` (`.hub`, `.git`, `.gitkeep`) ou é lixo do sistema.
pub(crate) fn ignorado(nome: &str) -> bool {
    nome.starts_with('.') || LIXO.contains(&nome.to_lowercase().as_str())
}

fn junta(rel: &str, nome: &str) -> String {
    if rel.is_empty() {
        nome.to_string()
    } else {
        format!("{rel}/{nome}")
    }
}

fn extensao(nome: &str) -> (&str, String) {
    match nome.rsplit_once('.') {
        Some((base, ext)) if !base.is_empty() => (base, ext.to_lowercase()),
        _ => (nome, String::new()),
    }
}

/// Lê o conteúdo de uma pasta. `pasta_nome` é o nome da pasta (pra achar a página), `None` na raiz.
fn ler_itens(abs: &Path, rel: &str, pasta_nome: Option<&str>) -> HubResult<Vec<Item>> {
    let leitura = std::fs::read_dir(abs).map_err(|_| HubError::Leitura(rel.to_string()))?;
    let mut itens = Vec::new();

    for entrada in leitura.flatten() {
        let Ok(nome) = entrada.file_name().into_string() else {
            continue; // nome que não é Unicode válido: não dá pra mandar pro front
        };
        if ignorado(&nome) {
            continue;
        }
        let Ok(tipo) = entrada.file_type() else {
            continue;
        };
        if tipo.is_symlink() {
            continue; // atalhos podem apontar pra fora da pasta do RPG
        }
        let caminho = junta(rel, &nome);
        let abs_filho = entrada.path();

        if tipo.is_dir() {
            if let Some(item) = ler_pasta(&abs_filho, &caminho, &nome)? {
                itens.push(item);
            }
        } else if tipo.is_file() {
            let (base, ext) = extensao(&nome);
            // página da pasta: não entra como item (a pasta cuida dela)
            if ext == "md" && pasta_nome.is_some_and(|p| sort::chave(p) == sort::chave(base)) {
                continue;
            }
            let exib = if ext == "md" {
                Exibicao::do_arquivo(&abs_filho)
            } else {
                Exibicao::default()
            };
            if exib.oculto {
                continue;
            }
            let (num, sem_prefixo) = prefixo(base);
            let (grupo, numero) = match (exib.ordem, num) {
                (Some(o), _) => (G_ORDEM, o),
                (None, Some(n)) => (G_PREFIXO, n as f64),
                (None, None) => (G_RESTO, 0.0),
            };
            let nome_mostrado = exib.titulo.unwrap_or_else(|| sem_prefixo.to_string());
            itens.push(Item {
                no: No::Arquivo {
                    nome: nome_mostrado.clone(),
                    caminho,
                    extensao: ext,
                    icone: exib.icone,
                },
                grupo,
                numero,
                nome: nome_mostrado,
            });
        }
    }

    itens.sort_by(Item::compara);
    Ok(itens)
}

/// Uma subpasta vira grupo, item simples (só a página) ou nada (vazia/oculta).
fn ler_pasta(abs: &Path, rel: &str, nome: &str) -> HubResult<Option<Item>> {
    // a página é o `.md` com o mesmo nome da pasta (sem diferenciar maiúscula/acento)
    let pagina = std::fs::read_dir(abs)
        .map_err(|_| HubError::Leitura(rel.to_string()))?
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| e.file_name().into_string().ok())
        .find(|f| {
            let (base, ext) = extensao(f);
            ext == "md" && sort::chave(base) == sort::chave(nome)
        });

    let exib = pagina
        .as_ref()
        .map(|p| Exibicao::do_arquivo(&abs.join(p)))
        .unwrap_or_default();
    if exib.oculto {
        return Ok(None);
    }

    let filhos: Vec<No> = ler_itens(abs, rel, Some(nome))?
        .into_iter()
        .map(|i| i.no)
        .collect();
    let caminho_pagina = pagina.map(|p| junta(rel, &p));

    let (num, sem_prefixo) = prefixo(nome);
    let nome_mostrado = exib.titulo.unwrap_or_else(|| sem_prefixo.to_string());
    let (grupo, numero) = match (exib.ordem, num) {
        (Some(o), _) => (G_ORDEM, o),
        (None, Some(n)) => (G_PASTA, n as f64),
        (None, None) => (G_PASTA, f64::INFINITY), // pastas com prefixo vêm antes
    };

    let no = match (filhos.is_empty(), caminho_pagina) {
        (true, None) => return Ok(None), // pasta vazia (ou só com ignorados) não aparece
        (true, Some(pagina)) => No::Arquivo {
            nome: nome_mostrado.clone(),
            caminho: pagina,
            extensao: "md".into(),
            icone: exib.icone,
        },
        (false, pagina) => No::Pasta {
            nome: nome_mostrado.clone(),
            caminho: rel.to_string(),
            pagina,
            icone: exib.icone,
            filhos,
        },
    };
    Ok(Some(Item {
        no,
        grupo,
        numero,
        nome: nome_mostrado,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    /// Desenho da árvore como texto, igual ao do BRIEFING.md: `Pasta/`, `Pasta/ [página]`, `item [ext]`.
    fn desenho(nos: &[No]) -> String {
        fn rec(nos: &[No], nivel: usize, out: &mut String) {
            for no in nos {
                let recuo = "  ".repeat(nivel);
                match no {
                    No::Pasta {
                        nome,
                        pagina,
                        filhos,
                        ..
                    } => {
                        let pag = if pagina.is_some() { " [página]" } else { "" };
                        out.push_str(&format!("{recuo}{nome}/{pag}\n"));
                        rec(filhos, nivel + 1, out);
                    }
                    No::Arquivo { nome, extensao, .. } => {
                        out.push_str(&format!("{recuo}{nome} [{extensao}]\n"));
                    }
                }
            }
        }
        let mut out = String::new();
        rec(nos, 0, &mut out);
        out
    }

    fn achar<'a>(nos: &'a [No], nome: &str) -> &'a No {
        achar_opt(nos, nome).unwrap_or_else(|| panic!("não achei {nome}"))
    }

    fn achar_opt<'a>(nos: &'a [No], nome: &str) -> Option<&'a No> {
        for no in nos {
            match no {
                No::Pasta { nome: n, .. } | No::Arquivo { nome: n, .. } if n == nome => {
                    return Some(no);
                }
                No::Pasta { filhos, .. } => {
                    if let Some(a) = achar_opt(filhos, nome) {
                        return Some(a);
                    }
                }
                _ => {}
            }
        }
        None
    }

    fn caminho(no: &No) -> &str {
        match no {
            No::Pasta { caminho, .. } | No::Arquivo { caminho, .. } => caminho,
        }
    }

    fn rpg_teste() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("exemplo")
            .join("RPG Teste")
    }

    /// O `exemplo/RPG Teste/` tem um caso de cada regra.
    #[test]
    fn arvore_do_rpg_teste() {
        let arvore = montar(&rpg_teste()).unwrap();
        assert_eq!(
            desenho(&arvore),
            "\
bestiario/
  lobo-sombrio [md]
encontros/
  emboscada [md]
midia/
  manual [pdf]
  mapa [png]
  nevoa [mp4]
personagens/
  jogadores/
    heroi-teste [md]
  npcs/
    taverneiro [md]
reinos/
  ilha-sul [md]
  reino-norte/ [página]
    cidades/
      vila-alta [md]
      porto-cinza [md]
      forte-sul [md]
sistemas/
  combate [md]
  alquimia/
    Alquimia (Mestre) [md]
    alquimia-rustica [pdf]
  magia [md]
sons/
  batida na porta [mp3]
  musica de teste [mp3]
  vento [mp3]
notas [docx]
"
        );
    }

    #[test]
    fn caminhos_sao_relativos_com_barra() {
        let arvore = montar(&rpg_teste()).unwrap();
        assert_eq!(
            caminho(achar(&arvore, "vila-alta")),
            "reinos/reino-norte/cidades/01-vila-alta.md"
        );
        assert_eq!(caminho(achar(&arvore, "ilha-sul")), "reinos/ilha-sul/ilha-sul.md");
        assert_eq!(
            caminho(achar(&arvore, "Alquimia (Mestre)")),
            "sistemas/alquimia/alquimia-geral.md"
        );
        match achar(&arvore, "reino-norte") {
            No::Pasta {
                caminho, pagina, ..
            } => {
                assert_eq!(caminho, "reinos/reino-norte");
                assert_eq!(
                    pagina.as_deref(),
                    Some("reinos/reino-norte/reino-norte.md")
                );
            }
            outro => panic!("reino-norte deveria ser pasta: {outro:?}"),
        }
    }

    fn escreve(raiz: &Path, rel: &str, texto: &str) {
        let p = raiz.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, texto).unwrap();
    }

    /// O exemplo "disco → sidebar" do BRIEFING.md, montado numa pasta temporária.
    #[test]
    fn exemplo_do_briefing() {
        let dir = tempfile::tempdir().unwrap();
        let r = dir.path();
        escreve(r, ".hub/rpg.json", "{}");
        escreve(r, ".hub/layouts/combate.json", "{}");
        escreve(r, "Sistemas/Alquimia/Alquimia Rustica.pdf", "%PDF");
        escreve(
            r,
            "Sistemas/Alquimia/Alquimia Geral.md",
            "---\ntitulo: \"Alquimia (Mestre)\"\nordem: 1\n---\n",
        );
        escreve(r, "Sistemas/Alquimia/sigilos.png", "");
        escreve(r, "Sistemas/Paladinos.md", "");
        escreve(r, "Reinos/Pedravale/Pedravale.md", "");
        escreve(r, "Reinos/Pedravale/Cidades/Forte Velho.md", "");
        escreve(r, "Reinos/Pedravale/Cidades/02-Vila do Moinho.md", "");
        escreve(r, "Reinos/Pedravale/Cidades/01-Porto Raso.md", "");
        escreve(r, "Reinos/Ventoluz/Ventoluz.md", "");
        escreve(r, "Personagens/NPCs/Marta.md", "");
        escreve(r, "Personagens/Jogadores/Caio.md", "");
        escreve(r, "Personagens/Jogadores/Bruna.md", "");
        escreve(r, "Personagens/Jogadores/rascunho.md", "---\noculto: true\n---\n");
        escreve(r, "Bestiario/Culto das Cinzas/Carniçal.md", "");
        escreve(r, "notas.docx", "");
        escreve(r, "Thumbs.db", "");
        escreve(r, "desktop.ini", "");
        fs::create_dir_all(r.join("Vazia/Subvazia")).unwrap();

        assert_eq!(
            desenho(&montar(r).unwrap()),
            "\
Bestiario/
  Culto das Cinzas/
    Carniçal [md]
Personagens/
  Jogadores/
    Bruna [md]
    Caio [md]
  NPCs/
    Marta [md]
Reinos/
  Pedravale/ [página]
    Cidades/
      Porto Raso [md]
      Vila do Moinho [md]
      Forte Velho [md]
  Ventoluz [md]
Sistemas/
  Alquimia/
    Alquimia (Mestre) [md]
    Alquimia Rustica [pdf]
    sigilos [png]
  Paladinos [md]
notas [docx]
"
        );
    }

    #[test]
    fn ordem_passa_na_frente_das_pastas() {
        let dir = tempfile::tempdir().unwrap();
        let r = dir.path();
        escreve(r, "b-pasta/x.md", "");
        escreve(r, "a-pasta/x.md", "");
        escreve(r, "02-segundo.md", "");
        escreve(r, "10-decimo.md", "");
        escreve(r, "solto.md", "");
        escreve(r, "Ábaco.md", "");
        escreve(r, "primeiro.md", "---\nordem: 1\n---\n");
        escreve(r, "zero.md", "---\nordem: 0.5\n---\n");
        assert_eq!(
            desenho(&montar(r).unwrap()),
            "\
zero [md]
primeiro [md]
a-pasta/
  x [md]
b-pasta/
  x [md]
segundo [md]
decimo [md]
Ábaco [md]
solto [md]
"
        );
    }

    #[test]
    fn pagina_da_pasta_manda_na_pasta() {
        let dir = tempfile::tempdir().unwrap();
        let r = dir.path();
        escreve(r, "zz/zz.md", "---\ntitulo: Primeira\nordem: 1\n---\n");
        escreve(r, "zz/filho.md", "");
        escreve(r, "aa/x.md", "");
        escreve(r, "escondida/Escondida.md", "---\noculto: true\n---\n");
        escreve(r, "escondida/filho.md", "");
        escreve(r, "01-Com Prefixo/y.md", "");
        assert_eq!(
            desenho(&montar(r).unwrap()),
            "\
Primeira/ [página]
  filho [md]
Com Prefixo/
  y [md]
aa/
  x [md]
"
        );
    }

    #[test]
    fn prefixo_so_conta_com_hifen_e_texto() {
        assert_eq!(prefixo("01-Vila"), (Some(1), "Vila"));
        assert_eq!(prefixo("2024 notas"), (None, "2024 notas"));
        assert_eq!(prefixo("12-"), (None, "12-"));
        assert_eq!(prefixo("-x"), (None, "-x"));
    }

    #[test]
    fn json_para_o_front() {
        let dir = tempfile::tempdir().unwrap();
        escreve(dir.path(), "a/a.md", "---\nicone: espada\n---\n");
        escreve(dir.path(), "a/b.pdf", "");
        let json = serde_json::to_value(montar(dir.path()).unwrap()).unwrap();
        assert_eq!(
            json,
            serde_json::json!([{
                "tipo": "pasta",
                "nome": "a",
                "caminho": "a",
                "pagina": "a/a.md",
                "icone": "espada",
                "filhos": [{ "tipo": "arquivo", "nome": "b", "caminho": "a/b.pdf", "extensao": "pdf" }]
            }])
        );
    }

    /// Atalho de pasta (junction) dentro do RPG não aparece na sidebar.
    #[cfg(windows)]
    #[test]
    fn ignora_atalhos() {
        let raiz = tempfile::tempdir().unwrap();
        let fora = tempfile::tempdir().unwrap();
        escreve(fora.path(), "segredo.md", "");
        escreve(raiz.path(), "normal.md", "");
        let ok = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(raiz.path().join("atalho"))
            .arg(fora.path())
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        assert!(ok, "não consegui criar a junction de teste");
        assert_eq!(desenho(&montar(raiz.path()).unwrap()), "normal [md]\n");
    }
}
