//! Validação de caminhos vindos do front.
//!
//! O front só conhece caminhos relativos com `/` (ex.: `reinos/reino-norte/cidades/01-vila-alta.md`).
//! Nada que venha de lá pode sair da pasta permitida. Duas barreiras:
//! 1. o texto: sem `..`, `.`, absoluto, `C:`, `\`, `:`, controle, nem nome oculto (`.hub`, `.git`);
//! 2. o disco: depois de montar o caminho, `canonicalize` segue atalhos/symlinks/junctions e o
//!    destino final tem que continuar dentro da pasta base.

use crate::error::{HubError, HubResult};
use std::path::{Path, PathBuf};

/// Quebra um caminho relativo em partes, recusando qualquer coisa suspeita.
pub(crate) fn partes(rel: &str) -> HubResult<Vec<&str>> {
    let invalido = || HubError::CaminhoInvalido(rel.to_string());
    if rel.is_empty() {
        return Err(invalido());
    }
    let mut out = Vec::new();
    for parte in rel.split('/') {
        // vazio cobre "/abs", "a//b" e "a/"; "." cobre ".", ".." e ocultos (.hub, .git...)
        if parte.is_empty() || parte.starts_with('.') {
            return Err(invalido());
        }
        if parte
            .chars()
            .any(|c| c == '\\' || c == ':' || c.is_control())
        {
            return Err(invalido());
        }
        out.push(parte);
    }
    Ok(out)
}

/// O texto é um caminho relativo aceitável? (não olha o disco)
pub fn relativo_valido(rel: &str) -> bool {
    partes(rel).is_ok()
}

/// Confere no disco que `alvo` existe e, já resolvido, fica dentro de `base`.
fn dentro(base: &Path, alvo: &Path, rel: &str) -> HubResult<PathBuf> {
    let base = base
        .canonicalize()
        .map_err(|_| HubError::NaoEncontrado(base.display().to_string()))?;
    let real = alvo
        .canonicalize()
        .map_err(|_| HubError::NaoEncontrado(rel.to_string()))?;
    if !real.starts_with(&base) {
        return Err(HubError::ForaDaRaiz(rel.to_string()));
    }
    Ok(real)
}

/// Pasta de um RPG: `rpg` tem que ser um nome só (sem `/`), de uma pasta direto na raiz.
pub fn pasta_rpg(raiz: &Path, rpg: &str) -> HubResult<PathBuf> {
    let partes = partes(rpg)?;
    if partes.len() != 1 {
        return Err(HubError::CaminhoInvalido(rpg.to_string()));
    }
    let pasta = dentro(raiz, &raiz.join(partes[0]), rpg)?;
    if !pasta.is_dir() {
        return Err(HubError::NaoEncontrado(rpg.to_string()));
    }
    Ok(pasta)
}

/// Caminho relativo (com `/`) resolvido dentro de `base`. Tem que existir.
pub fn resolver(base: &Path, rel: &str) -> HubResult<PathBuf> {
    let mut alvo = base.to_path_buf();
    for parte in partes(rel)? {
        alvo.push(parte);
    }
    dentro(base, &alvo, rel)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raiz_exemplo() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("exemplo")
    }

    fn rpg_teste() -> PathBuf {
        pasta_rpg(&raiz_exemplo(), "RPG Teste").unwrap()
    }

    #[test]
    fn aceita_caminho_normal() {
        let p = resolver(&rpg_teste(), "sistemas/magia.md").unwrap();
        assert!(p.is_file());
        let p = resolver(&rpg_teste(), "reinos/reino-norte/cidades/01-vila-alta.md").unwrap();
        assert!(p.is_file());
    }

    #[test]
    fn aceita_acento_e_espaco() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join("Sessão em Pedravale")).unwrap();
        std::fs::write(dir.path().join("Sessão em Pedravale/Ficha Nº 1.md"), "x").unwrap();
        assert!(resolver(dir.path(), "Sessão em Pedravale/Ficha Nº 1.md").is_ok());
    }

    #[test]
    fn recusa_caminhos_perigosos() {
        let base = rpg_teste();
        for rel in [
            "",
            "..",
            "../x",
            "../../Windows/win.ini",
            "sistemas/../../x",
            "./sistemas/magia.md",
            "/sistemas/magia.md",
            "sistemas//magia.md",
            "sistemas/",
            "C:/Windows/win.ini",
            "C:x",
            "\\\\servidor\\pasta",
            "sistemas\\magia.md",
            "..\\x",
            "magia.md:fluxo",
            ".hub/rpg.json",
            "encontros/vazios/.gitkeep",
            "sistemas/ma\0gia.md",
        ] {
            assert_eq!(
                resolver(&base, rel),
                Err(HubError::CaminhoInvalido(rel.to_string())),
                "deveria recusar {rel:?}"
            );
        }
    }

    #[test]
    fn inexistente_da_nao_encontrado() {
        assert_eq!(
            resolver(&rpg_teste(), "sistemas/nao-existe.md"),
            Err(HubError::NaoEncontrado("sistemas/nao-existe.md".into()))
        );
    }

    #[test]
    fn pasta_rpg_valida_o_nome() {
        let raiz = raiz_exemplo();
        assert!(pasta_rpg(&raiz, "RPG Teste").is_ok());
        for rpg in ["", "..", "../hub-rpg", "RPG Teste/sistemas", ".hub", "C:"] {
            assert!(
                matches!(pasta_rpg(&raiz, rpg), Err(HubError::CaminhoInvalido(_))),
                "deveria recusar {rpg:?}"
            );
        }
        assert!(matches!(
            pasta_rpg(&raiz, "Nao Existe"),
            Err(HubError::NaoEncontrado(_))
        ));
    }

    #[test]
    fn pasta_rpg_recusa_arquivo() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("solto.md"), "x").unwrap();
        assert!(matches!(
            pasta_rpg(dir.path(), "solto.md"),
            Err(HubError::NaoEncontrado(_))
        ));
    }

    /// Junction (atalho de pasta do Windows) dentro da raiz apontando pra fora: tem que ser barrada.
    /// Junction não precisa de permissão de administrador, então dá pra testar sempre.
    #[cfg(windows)]
    #[test]
    fn recusa_atalho_que_sai_da_raiz() {
        let raiz = tempfile::tempdir().unwrap();
        let fora = tempfile::tempdir().unwrap();
        std::fs::write(fora.path().join("segredo.md"), "x").unwrap();
        let link = raiz.path().join("atalho");
        let ok = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&link)
            .arg(fora.path())
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        assert!(ok, "não consegui criar a junction de teste");
        assert_eq!(
            resolver(raiz.path(), "atalho/segredo.md"),
            Err(HubError::ForaDaRaiz("atalho/segredo.md".into()))
        );
    }
}
