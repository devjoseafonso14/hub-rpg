//! `read_file`: conteúdo de texto + cabeçalho (markdown).
//! `read_file_bytes`: bytes crus (PDF, imagem), sem passar por JSON.

use crate::error::{HubError, HubResult};
use crate::{frontmatter, paths};
use serde::Serialize;
use serde_json::{Map, Value};
use std::path::{Path, PathBuf};

#[derive(Debug, Serialize)]
pub struct ArquivoLido {
    pub caminho: String,
    /// Cabeçalho do `.md` (vazio pra outros formatos ou sem cabeçalho).
    pub cabecalho: Map<String, Value>,
    /// Texto sem o cabeçalho.
    pub conteudo: String,
    /// Chaves do cabeçalho na ordem em que estão escritas (o mapa acima perde a ordem).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub ordem: Vec<String>,
    /// Caminhos de todas as chaves, com os grupos (`atributos.força`), na ordem escrita.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub caminhos: Vec<String>,
}

/// Arquivo dentro do RPG: valida o caminho e confere que é arquivo (não pasta).
pub(crate) fn arquivo(raiz: &Path, rpg: &str, caminho: &str) -> HubResult<PathBuf> {
    let pasta = paths::pasta_rpg(raiz, rpg)?;
    let abs = paths::resolver(&pasta, caminho)?;
    if !abs.is_file() {
        return Err(HubError::NaoEncontrado(caminho.to_string()));
    }
    Ok(abs)
}

/// Bytes de qualquer arquivo do RPG (PDF, imagem...). As mesmas regras de caminho do `ler`.
pub fn ler_bytes(raiz: &Path, rpg: &str, caminho: &str) -> HubResult<Vec<u8>> {
    let abs = arquivo(raiz, rpg, caminho)?;
    std::fs::read(&abs).map_err(|_| HubError::Leitura(caminho.to_string()))
}

pub fn ler(raiz: &Path, rpg: &str, caminho: &str) -> HubResult<ArquivoLido> {
    let abs = arquivo(raiz, rpg, caminho)?;
    let bytes = std::fs::read(&abs).map_err(|_| HubError::Leitura(caminho.to_string()))?;
    let texto = String::from_utf8(bytes)
        .map_err(|_| HubError::Leitura(format!("{caminho} (não é texto)")))?;

    let e_md = abs
        .extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("md"));
    let (cabecalho, conteudo, ordem, caminhos) = if e_md {
        let doc = frontmatter::ler(&texto);
        let ordem = frontmatter::ordem_das_chaves(&texto)
            .into_iter()
            .filter(|k| doc.cabecalho.contains_key(k))
            .collect();
        (doc.cabecalho, doc.conteudo, ordem, frontmatter::caminhos_das_chaves(&texto))
    } else {
        (Map::new(), texto, Vec::new(), Vec::new())
    };
    Ok(ArquivoLido {
        caminho: caminho.to_string(),
        cabecalho,
        conteudo,
        ordem,
        caminhos,
    })
}

#[tauri::command]
pub fn read_file(app: tauri::AppHandle, rpg: String, path: String) -> HubResult<ArquivoLido> {
    ler(&super::raiz(&app)?, &rpg, &path)
}

/// Devolve os bytes crus: no JS chega como `ArrayBuffer` (sem converter pra JSON, que seria lento).
#[tauri::command]
pub fn read_file_bytes(
    app: tauri::AppHandle,
    rpg: String,
    path: String,
) -> HubResult<tauri::ipc::Response> {
    ler_bytes(&super::raiz(&app)?, &rpg, &path).map(tauri::ipc::Response::new)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raiz() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("exemplo")
    }

    #[test]
    fn le_markdown_com_cabecalho() {
        let a = ler(&raiz(), "RPG Teste", "sistemas/alquimia/alquimia-geral.md").unwrap();
        assert_eq!(a.cabecalho["titulo"], "Alquimia (Mestre)");
        assert!(a.conteudo.contains("# Alquimia"));
        assert!(!a.conteudo.contains("titulo:"));
    }

    #[test]
    fn le_markdown_sem_cabecalho() {
        let a = ler(&raiz(), "RPG Teste", "sistemas/magia.md").unwrap();
        assert!(a.cabecalho.is_empty());
        assert!(a.conteudo.starts_with("# Magia"));
    }

    #[test]
    fn recusa_sair_da_pasta() {
        for (rpg, caminho) in [
            ("RPG Teste", "../x"),
            ("RPG Teste", "../../BRIEFING.md"),
            ("RPG Teste", ".hub/rpg.json"),
            ("..", "BRIEFING.md"),
            ("RPG Teste", "C:/Windows/win.ini"),
        ] {
            assert!(
                matches!(ler(&raiz(), rpg, caminho), Err(HubError::CaminhoInvalido(_))),
                "deveria recusar {rpg:?} + {caminho:?}"
            );
        }
    }

    #[test]
    fn le_bytes_de_imagem_e_pdf() {
        let png = ler_bytes(&raiz(), "RPG Teste", "midia/mapa.png").unwrap();
        assert_eq!(&png[1..4], b"PNG"); // assinatura do PNG: 0x89 "PNG"
        let pdf = ler_bytes(&raiz(), "RPG Teste", "midia/manual.pdf").unwrap();
        assert!(pdf.starts_with(b"%PDF"));
    }

    #[test]
    fn ler_bytes_segue_as_mesmas_regras() {
        for caminho in ["../x", "../../BRIEFING.md", ".hub/rpg.json", "C:/Windows/win.ini"] {
            assert!(
                matches!(ler_bytes(&raiz(), "RPG Teste", caminho), Err(HubError::CaminhoInvalido(_))),
                "deveria recusar {caminho:?}"
            );
        }
        assert!(matches!(
            ler_bytes(&raiz(), "RPG Teste", "midia"),
            Err(HubError::NaoEncontrado(_))
        ));
    }

    #[test]
    fn pasta_e_binario_dao_erro() {
        assert!(matches!(
            ler(&raiz(), "RPG Teste", "sistemas"),
            Err(HubError::NaoEncontrado(_))
        ));
        assert!(matches!(
            ler(&raiz(), "RPG Teste", "midia/mapa.png"),
            Err(HubError::Leitura(_))
        ));
    }
}
