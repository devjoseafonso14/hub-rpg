//! Layouts de um RPG, em `<rpg>/.hub/layouts/*.json`.
//!
//! Formato do arquivo: `{ "versao": 1, "nome": "...", "dockview": <toJSON do dockview> }`.
//! `.hub/` é a única pasta que o HUB altera: aqui ele cria, sobrescreve e apaga.
//! O identificador de um layout é o nome do arquivo (`Sessão em Pedravale.json`).

use crate::error::{HubError, HubResult};
use crate::{nomes, paths, sort};
use serde::Serialize;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Versão do formato do arquivo de layout.
const VERSAO: u64 = 1;

#[derive(Debug, PartialEq, Serialize)]
pub struct LayoutResumo {
    /// Nome do arquivo (`Sessão em Pedravale.json`). É o identificador do layout.
    pub arquivo: String,
    /// Nome mostrado: o campo `nome` do JSON ou, sem ele, o nome do arquivo.
    pub nome: String,
    /// Última alteração, em milissegundos desde 1970 (pra `new Date()` no front).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub modificado: Option<u64>,
}

/// Confere um nome de arquivo de layout vindo do front: um nome só, terminado em `.json`.
fn validar_arquivo(arquivo: &str) -> HubResult<()> {
    nomes::validar_simples(arquivo, "json")
}

// ---------- pasta ----------

/// `<rpg>/.hub/layouts`, conferindo que não é um atalho pra fora do RPG.
/// `Ok(None)` se ainda não existe e `criar` é falso.
fn pasta_layouts(raiz: &Path, rpg: &str, criar: bool) -> HubResult<Option<PathBuf>> {
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let dir = pasta.join(".hub").join("layouts");
    if criar {
        std::fs::create_dir_all(&dir).map_err(|_| HubError::Escrita(".hub/layouts".into()))?;
    } else if !dir.is_dir() {
        return Ok(None);
    }
    let real = dir
        .canonicalize()
        .map_err(|_| HubError::Leitura(".hub/layouts".into()))?;
    if !real.starts_with(&pasta) {
        return Err(HubError::ForaDaRaiz(".hub/layouts".into()));
    }
    Ok(Some(real))
}

/// Arquivo de layout existente (arquivo comum, não atalho).
fn arquivo_existente(dir: &Path, arquivo: &str) -> HubResult<PathBuf> {
    validar_arquivo(arquivo)?;
    let caminho = dir.join(arquivo);
    match std::fs::symlink_metadata(&caminho) {
        Ok(m) if m.is_file() => Ok(caminho),
        _ => Err(HubError::NaoEncontrado(arquivo.to_string())),
    }
}

fn modificado(caminho: &Path) -> Option<u64> {
    std::fs::metadata(caminho)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
}

// ---------- operações ----------

pub fn listar(raiz: &Path, rpg: &str) -> HubResult<Vec<LayoutResumo>> {
    let Some(dir) = pasta_layouts(raiz, rpg, false)? else {
        return Ok(Vec::new()); // RPG sem layouts ainda
    };
    let leitura = std::fs::read_dir(&dir).map_err(|_| HubError::Leitura(".hub/layouts".into()))?;
    let mut layouts = Vec::new();
    for entrada in leitura.flatten() {
        let Ok(arquivo) = entrada.file_name().into_string() else {
            continue;
        };
        let e_arquivo = entrada
            .file_type()
            .is_ok_and(|t| t.is_file() && !t.is_symlink());
        if !e_arquivo || validar_arquivo(&arquivo).is_err() {
            continue;
        }
        let base = &arquivo[..arquivo.len() - ".json".len()];
        // JSON quebrado não some da lista: aparece com o nome do arquivo
        let nome = std::fs::read_to_string(entrada.path())
            .ok()
            .and_then(|t| serde_json::from_str::<Value>(t.trim_start_matches('\u{feff}')).ok())
            .and_then(|v| v.get("nome")?.as_str().map(str::trim).map(String::from))
            .filter(|n| !n.is_empty())
            .unwrap_or_else(|| base.to_string());
        let modificado = modificado(&entrada.path());
        layouts.push(LayoutResumo {
            arquivo,
            nome,
            modificado,
        });
    }
    layouts.sort_by(|a, b| sort::compara_nomes(&a.nome, &b.nome));
    Ok(layouts)
}

/// Conteúdo inteiro de um layout salvo.
pub fn carregar(raiz: &Path, rpg: &str, arquivo: &str) -> HubResult<Value> {
    let dir = pasta_layouts(raiz, rpg, false)?
        .ok_or_else(|| HubError::NaoEncontrado(arquivo.to_string()))?;
    let caminho = arquivo_existente(&dir, arquivo)?;
    let texto =
        std::fs::read_to_string(&caminho).map_err(|_| HubError::Leitura(arquivo.to_string()))?;
    serde_json::from_str(texto.trim_start_matches('\u{feff}'))
        .map_err(|_| HubError::Leitura(format!("{arquivo} (JSON inválido)")))
}

/// Salva um layout. Com `arquivo`, sobrescreve esse arquivo (o "Salvar" de um layout aberto).
/// Sem `arquivo`, cria um novo a partir do nome; nome repetido ganha ` (1)`, ` (2)`...
pub fn salvar(
    raiz: &Path,
    rpg: &str,
    nome: &str,
    dockview: Value,
    arquivo: Option<&str>,
) -> HubResult<LayoutResumo> {
    let dir = pasta_layouts(raiz, rpg, true)?.expect("criada acima");
    let nome = match nome.trim() {
        "" => "Layout",
        n => n,
    };

    let (arquivo, nome) = match arquivo {
        Some(a) => {
            validar_arquivo(a)?;
            (a.to_string(), nome.to_string())
        }
        None => {
            let base = nomes::nome_de_arquivo(nome, "Layout");
            (0u32..)
                .map(|n| match n {
                    0 => (format!("{base}.json"), nome.to_string()),
                    n => (format!("{base} ({n}).json"), format!("{nome} ({n})")),
                })
                .find(|(a, _)| std::fs::symlink_metadata(dir.join(a)).is_err())
                .expect("sempre acha um nome livre")
        }
    };

    let destino = dir.join(&arquivo);
    if std::fs::symlink_metadata(&destino).is_ok_and(|m| !m.is_file()) {
        return Err(HubError::Escrita(arquivo)); // não sobrescreve pasta nem atalho
    }

    let conteudo = json!({ "versao": VERSAO, "nome": nome, "dockview": dockview });
    let texto = serde_json::to_string_pretty(&conteudo)
        .map_err(|_| HubError::Escrita(arquivo.clone()))?;
    // grava num temporário e troca: se algo falhar no meio, o layout antigo continua inteiro
    let temporario = dir.join(format!(".{arquivo}.tmp"));
    let gravado = std::fs::write(&temporario, texto).and_then(|_| std::fs::rename(&temporario, &destino));
    if gravado.is_err() {
        let _ = std::fs::remove_file(&temporario);
        return Err(HubError::Escrita(arquivo));
    }

    Ok(LayoutResumo {
        modificado: modificado(&destino),
        arquivo,
        nome,
    })
}

pub fn apagar(raiz: &Path, rpg: &str, arquivo: &str) -> HubResult<()> {
    let dir = pasta_layouts(raiz, rpg, false)?
        .ok_or_else(|| HubError::NaoEncontrado(arquivo.to_string()))?;
    let caminho = arquivo_existente(&dir, arquivo)?;
    std::fs::remove_file(caminho).map_err(|_| HubError::Escrita(arquivo.to_string()))
}

// ---------- comandos ----------

#[tauri::command]
pub fn list_layouts(app: tauri::AppHandle, rpg: String) -> HubResult<Vec<LayoutResumo>> {
    listar(&super::raiz(&app)?, &rpg)
}

#[tauri::command]
pub fn load_layout(app: tauri::AppHandle, rpg: String, arquivo: String) -> HubResult<Value> {
    carregar(&super::raiz(&app)?, &rpg, &arquivo)
}

#[tauri::command]
pub fn save_layout(
    app: tauri::AppHandle,
    rpg: String,
    nome: String,
    dockview: Value,
    arquivo: Option<String>,
) -> HubResult<LayoutResumo> {
    salvar(&super::raiz(&app)?, &rpg, &nome, dockview, arquivo.as_deref())
}

#[tauri::command]
pub fn delete_layout(app: tauri::AppHandle, rpg: String, arquivo: String) -> HubResult<()> {
    apagar(&super::raiz(&app)?, &rpg, &arquivo)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn raiz_exemplo() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("exemplo")
    }

    /// Pasta temporária com um RPG vazio chamado "R".
    fn rpg_vazio() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("R")).unwrap();
        dir
    }

    fn arquivos(raiz: &Path) -> Vec<String> {
        let mut v: Vec<String> = fs::read_dir(raiz.join("R").join(".hub").join("layouts"))
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        v.sort();
        v
    }

    #[test]
    fn lista_o_exemplo() {
        let l = listar(&raiz_exemplo(), "RPG Teste").unwrap();
        assert_eq!(l.len(), 1);
        assert_eq!(l[0].arquivo, "Sessão Exemplo.json");
        assert_eq!(l[0].nome, "Sessão Exemplo");
        assert!(l[0].modificado.is_some());
    }

    #[test]
    fn rpg_sem_hub_tem_lista_vazia() {
        let dir = rpg_vazio();
        assert_eq!(listar(dir.path(), "R").unwrap(), vec![]);
    }

    #[test]
    fn so_json_e_quebrado_aparece_pelo_nome_do_arquivo() {
        let dir = tempfile::tempdir().unwrap();
        let l = dir.path().join("R/.hub/layouts");
        fs::create_dir_all(&l).unwrap();
        fs::write(l.join("b.json"), r#"{ "nome": "Combate" }"#).unwrap();
        fs::write(l.join("Sessão 10.json"), "{ quebrado").unwrap();
        fs::write(l.join("Sessão 2.JSON"), "{}").unwrap();
        fs::write(l.join("notas.txt"), "").unwrap();
        fs::write(l.join(".oculto.json"), "{}").unwrap();
        fs::create_dir(l.join("pasta.json")).unwrap();
        let nomes: Vec<_> = listar(dir.path(), "R")
            .unwrap()
            .into_iter()
            .map(|x| (x.arquivo, x.nome))
            .collect();
        assert_eq!(
            nomes,
            vec![
                ("b.json".to_string(), "Combate".to_string()),
                ("Sessão 2.JSON".to_string(), "Sessão 2".to_string()),
                ("Sessão 10.json".to_string(), "Sessão 10".to_string()),
            ]
        );
    }

    #[test]
    fn recusa_rpg_invalido() {
        assert!(matches!(
            listar(&raiz_exemplo(), "../x"),
            Err(HubError::CaminhoInvalido(_))
        ));
    }

    #[test]
    fn salva_novo_e_repetido_ganha_numero() {
        let dir = rpg_vazio();
        let r = dir.path();
        let a = salvar(r, "R", "Combate", json!({"grid": 1}), None).unwrap();
        let b = salvar(r, "R", "Combate", json!({"grid": 2}), None).unwrap();
        let c = salvar(r, "R", "  Combate  ", json!({"grid": 3}), None).unwrap();
        assert_eq!((a.arquivo.as_str(), a.nome.as_str()), ("Combate.json", "Combate"));
        assert_eq!((b.arquivo.as_str(), b.nome.as_str()), ("Combate (1).json", "Combate (1)"));
        assert_eq!((c.arquivo.as_str(), c.nome.as_str()), ("Combate (2).json", "Combate (2)"));
        assert!(a.modificado.is_some());
        assert_eq!(
            arquivos(r),
            vec!["Combate (1).json", "Combate (2).json", "Combate.json"]
        );
        let salvo = carregar(r, "R", "Combate (1).json").unwrap();
        assert_eq!(salvo, json!({ "versao": 1, "nome": "Combate (1)", "dockview": {"grid": 2} }));
    }

    #[test]
    fn nome_com_caractere_proibido_vira_arquivo_limpo() {
        let dir = rpg_vazio();
        let s = salvar(dir.path(), "R", "Sessão: Pedravale?", Value::Null, None).unwrap();
        assert_eq!(s.arquivo, "Sessão Pedravale.json");
        assert_eq!(s.nome, "Sessão: Pedravale?"); // o nome mostrado fica como foi digitado
    }

    #[test]
    fn salvar_com_arquivo_sobrescreve_o_mesmo() {
        let dir = rpg_vazio();
        let r = dir.path();
        let a = salvar(r, "R", "Combate", json!(1), None).unwrap();
        let b = salvar(r, "R", "Combate renomeado", json!(2), Some(&a.arquivo)).unwrap();
        assert_eq!(b.arquivo, "Combate.json");
        assert_eq!(arquivos(r), vec!["Combate.json"]); // nem cópia, nem temporário sobrando
        let salvo = carregar(r, "R", "Combate.json").unwrap();
        assert_eq!(salvo["dockview"], json!(2));
        assert_eq!(salvo["nome"], "Combate renomeado");
    }

    #[test]
    fn recusa_arquivo_de_layout_invalido() {
        let dir = rpg_vazio();
        let r = dir.path();
        salvar(r, "R", "ok", Value::Null, None).unwrap();
        for a in ["../x.json", "a/b.json", "a\\b.json", "x.txt", ".x.json", "json", ".json", "C:x.json"] {
            assert!(
                matches!(salvar(r, "R", "n", Value::Null, Some(a)), Err(HubError::CaminhoInvalido(_))),
                "salvar deveria recusar {a:?}"
            );
            assert!(
                matches!(carregar(r, "R", a), Err(HubError::CaminhoInvalido(_))),
                "carregar deveria recusar {a:?}"
            );
            assert!(
                matches!(apagar(r, "R", a), Err(HubError::CaminhoInvalido(_))),
                "apagar deveria recusar {a:?}"
            );
        }
    }

    #[test]
    fn carregar_json_quebrado_ou_inexistente() {
        let dir = rpg_vazio();
        let r = dir.path();
        assert!(matches!(carregar(r, "R", "x.json"), Err(HubError::NaoEncontrado(_))));
        let l = r.join("R/.hub/layouts");
        fs::create_dir_all(&l).unwrap();
        fs::write(l.join("q.json"), "{ quebrado").unwrap();
        assert!(matches!(carregar(r, "R", "q.json"), Err(HubError::Leitura(_))));
    }

    #[test]
    fn carrega_o_exemplo() {
        let v = carregar(&raiz_exemplo(), "RPG Teste", "Sessão Exemplo.json").unwrap();
        assert_eq!(v["versao"], 1);
        assert_eq!(v["nome"], "Sessão Exemplo");
    }

    #[test]
    fn apaga() {
        let dir = rpg_vazio();
        let r = dir.path();
        salvar(r, "R", "x", Value::Null, None).unwrap();
        apagar(r, "R", "x.json").unwrap();
        assert!(arquivos(r).is_empty());
        assert!(matches!(apagar(r, "R", "x.json"), Err(HubError::NaoEncontrado(_))));
    }

    #[cfg(windows)]
    fn junction(link: &Path, alvo: &Path) {
        let ok = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(alvo)
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        assert!(ok, "não consegui criar a junction de teste");
    }

    #[cfg(windows)]
    #[test]
    fn recusa_layouts_que_apontam_pra_fora() {
        let raiz = rpg_vazio();
        let fora = tempfile::tempdir().unwrap();
        fs::write(fora.path().join("x.json"), "{}").unwrap();
        fs::create_dir_all(raiz.path().join("R").join(".hub")).unwrap();
        // mklink não aceita `/`
        junction(&raiz.path().join("R").join(".hub").join("layouts"), fora.path());
        let r = raiz.path();
        assert!(matches!(listar(r, "R"), Err(HubError::ForaDaRaiz(_))));
        assert!(matches!(carregar(r, "R", "x.json"), Err(HubError::ForaDaRaiz(_))));
        assert!(matches!(
            salvar(r, "R", "y", Value::Null, None),
            Err(HubError::ForaDaRaiz(_))
        ));
        assert!(matches!(apagar(r, "R", "x.json"), Err(HubError::ForaDaRaiz(_))));
        assert_eq!(fs::read_dir(fora.path()).unwrap().count(), 1); // nada criado nem apagado lá
    }
}
