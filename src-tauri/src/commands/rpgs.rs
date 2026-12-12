//! `list_rpgs`: cada subpasta da raiz é um RPG.

use crate::error::{HubError, HubResult};
use crate::{sort, tree};
use serde::Serialize;
use serde_json::{Map, Value};
use std::path::Path;

/// Limites do que vem do `rpg.json` (o front corta igual ao gravar, em `src/rpgInfo.js`).
const MAX_TEXTO: usize = 200;
const MAX_DESCRICAO: usize = 2000;
pub(super) const MAX_JOGADORES: usize = 30;
/// `rpg.json` maior que isso é tratado como quebrado: a tela inicial lê um por RPG.
const MAX_BYTES: u64 = 256 * 1024;

#[derive(Debug, PartialEq, Serialize)]
pub struct Rpg {
    /// Nome da pasta. É o identificador que vai nos outros comandos.
    pub pasta: String,
    /// Nome mostrado: o de `.hub/rpg.json` ou, sem ele, o da pasta.
    pub nome: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub descricao: Option<String>,
    /// Caminho relativo da imagem de capa dentro do RPG.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub capa: Option<String>,
    /// Nome de uma cor da paleta do front (`src/cores.js`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cor: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sistema: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mestre: Option<String>,
    /// Quem joga, escrito pelo mestre (só pra mostrar no card da tela inicial).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub jogadores: Vec<Jogador>,
    /// Papel de quem usa o HUB neste RPG: só `"jogador"` vale; ausente (ou qualquer outra coisa) =
    /// mestre. Só esconde botões no front, não protege nada.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub papel: Option<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Jogador {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub jogador: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub personagem: Option<String>,
}

fn limpo(s: Option<String>) -> Option<String> {
    s.map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
}

/// Texto de um campo: só aceita string; tipo errado vira ausente sem derrubar o resto.
fn texto(v: &Value, campo: &str, max: usize) -> Option<String> {
    let s = limpo(v.get(campo)?.as_str().map(str::to_string))?;
    Some(if s.chars().count() > max { s.chars().take(max).collect::<String>().trim_end().to_string() } else { s })
}

/// Capa aceita (mesma regra do `capaValida` em `src/rpgInfo.js`): relativa ao RPG, sem `..`,
/// sem barra no começo, sem `:` e sem trecho terminado em ponto ou espaço (o Windows corta). Fora disso vira ausente (o card mostra a inicial).
fn capa_valida(c: &str) -> bool {
    !c.starts_with(['/', '\\']) && !c.contains(':') && !c.split(['/', '\\']).any(|p| p == ".." || p.ends_with(['.', ' ']))
}

pub(super) fn jogadores(v: &Value) -> Vec<Jogador> {
    let Some(lista) = v.get("jogadores").and_then(Value::as_array) else {
        return Vec::new();
    };
    lista
        .iter()
        .filter(|j| j.is_object())
        .map(|j| Jogador {
            jogador: texto(j, "jogador", MAX_TEXTO),
            personagem: texto(j, "personagem", MAX_TEXTO),
        })
        .filter(|j| j.jogador.is_some() || j.personagem.is_some())
        .take(MAX_JOGADORES)
        .collect()
}

/// Campos do card que vão no pacote de exportação (descrição, sistema, mestre, jogadores e capa),
/// já limpos com as mesmas regras da tela inicial. Nome, cor e papel ficam fora: o papel é de quem
/// usa o HUB, não do RPG. Campo vazio ou de tipo errado não entra.
pub(super) fn card(info: &Value) -> Map<String, Value> {
    let mut out = Map::new();
    for (campo, max) in [("descricao", MAX_DESCRICAO), ("sistema", MAX_TEXTO), ("mestre", MAX_TEXTO)] {
        if let Some(t) = texto(info, campo, max) {
            out.insert(campo.into(), t.into());
        }
    }
    if let Some(c) = texto(info, "capa", MAX_TEXTO * 4).filter(|c| capa_valida(c)) {
        out.insert("capa".into(), c.into());
    }
    let jogadores = jogadores(info);
    if !jogadores.is_empty() {
        out.insert("jogadores".into(), serde_json::to_value(jogadores).unwrap_or_default());
    }
    out
}

/// `rpg.json` lido com tolerância: ausente, grande demais ou quebrado vira objeto vazio.
fn ler_info(arquivo: &Path) -> Value {
    let pequeno = std::fs::metadata(arquivo).is_ok_and(|m| m.len() <= MAX_BYTES);
    if !pequeno {
        return Value::Null;
    }
    std::fs::read_to_string(arquivo)
        .ok()
        .and_then(|t| serde_json::from_str::<Value>(t.trim_start_matches('\u{feff}')).ok())
        .filter(Value::is_object)
        .unwrap_or(Value::Null)
}

fn montar(pasta: String, info: &Value) -> Rpg {
    Rpg {
        nome: texto(info, "nome", MAX_TEXTO).unwrap_or_else(|| pasta.clone()),
        pasta,
        descricao: texto(info, "descricao", MAX_DESCRICAO),
        capa: texto(info, "capa", MAX_TEXTO * 4).filter(|c| capa_valida(c)),
        cor: texto(info, "cor", MAX_TEXTO),
        sistema: texto(info, "sistema", MAX_TEXTO),
        mestre: texto(info, "mestre", MAX_TEXTO),
        jogadores: jogadores(info),
        papel: (info.get("papel").and_then(Value::as_str) == Some("jogador")).then(|| "jogador".to_string()),
    }
}

pub fn listar(raiz: &Path) -> HubResult<Vec<Rpg>> {
    let leitura =
        std::fs::read_dir(raiz).map_err(|_| HubError::Leitura(raiz.display().to_string()))?;
    let mut rpgs = Vec::new();
    for entrada in leitura.flatten() {
        let Ok(pasta) = entrada.file_name().into_string() else {
            continue;
        };
        let e_pasta = entrada
            .file_type()
            .is_ok_and(|t| t.is_dir() && !t.is_symlink());
        if !e_pasta || tree::ignorado(&pasta) {
            continue;
        }
        // rpg.json ausente ou quebrado: o RPG aparece mesmo assim, com o nome da pasta
        let info = ler_info(&entrada.path().join(".hub").join("rpg.json"));
        rpgs.push(montar(pasta, &info));
    }
    rpgs.sort_by(|a, b| sort::compara_nomes(&a.nome, &b.nome));
    Ok(rpgs)
}

#[tauri::command]
pub fn list_rpgs(app: tauri::AppHandle) -> HubResult<Vec<Rpg>> {
    listar(&super::raiz(&app)?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn lista_o_exemplo() {
        let raiz = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("exemplo");
        let rpgs = listar(&raiz).unwrap();
        assert_eq!(rpgs.len(), 1);
        assert_eq!(rpgs[0].pasta, "RPG Teste");
        assert_eq!(rpgs[0].nome, "RPG Teste");
        assert_eq!(rpgs[0].capa.as_deref(), Some("midia/mapa.png"));
        assert!(rpgs[0].descricao.is_some());
    }

    #[test]
    fn so_subpastas_visiveis_e_ordenadas() {
        let dir = tempfile::tempdir().unwrap();
        let r = dir.path();
        fs::create_dir_all(r.join("Heróis")).unwrap();
        fs::create_dir_all(r.join("Campanha 2/.hub")).unwrap();
        fs::write(
            r.join("Campanha 2/.hub/rpg.json"),
            r#"{ "nome": "Campanha", "descricao": "  ", "cor": "roxo" }"#,
        )
        .unwrap();
        fs::create_dir_all(r.join("Quebrado/.hub")).unwrap();
        fs::write(r.join("Quebrado/.hub/rpg.json"), "{ isso não é json").unwrap();
        fs::create_dir_all(r.join(".oculta")).unwrap();
        fs::write(r.join("solto.md"), "").unwrap();
        fs::write(r.join("Thumbs.db"), "").unwrap();

        let rpgs = listar(r).unwrap();
        let nomes: Vec<_> = rpgs.iter().map(|x| (x.pasta.as_str(), x.nome.as_str())).collect();
        assert_eq!(
            nomes,
            vec![
                ("Campanha 2", "Campanha"),
                ("Heróis", "Heróis"),
                ("Quebrado", "Quebrado"),
            ]
        );
        assert_eq!(rpgs[0].descricao, None);
        assert_eq!(rpgs[0].cor.as_deref(), Some("roxo"));
    }

    fn rpg_com(json: &str) -> Rpg {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir_all(dir.path().join("Pasta/.hub")).unwrap();
        fs::write(dir.path().join("Pasta/.hub/rpg.json"), json).unwrap();
        listar(dir.path()).unwrap().remove(0)
    }

    #[test]
    fn campos_do_card() {
        let r = rpg_com(
            r#"{ "nome": "Aventura", "sistema": " D20 ", "mestre": "Eu",
                "jogadores": [{ "jogador": "Ana" }, { "personagem": "Lyra" }, { "jogador": " ", "personagem": "" }] }"#,
        );
        assert_eq!(r.sistema.as_deref(), Some("D20"));
        assert_eq!(r.mestre.as_deref(), Some("Eu"));
        assert_eq!(
            r.jogadores,
            vec![
                Jogador { jogador: Some("Ana".into()), personagem: None },
                Jogador { jogador: None, personagem: Some("Lyra".into()) },
            ]
        );
        let saida = serde_json::to_value(&r).unwrap();
        assert_eq!(saida["jogadores"][0], serde_json::json!({ "jogador": "Ana" }));
    }

    #[test]
    fn vazios_nao_aparecem() {
        let r = rpg_com(r#"{ "sistema": "  ", "mestre": "", "jogadores": [] }"#);
        let saida = serde_json::to_value(&r).unwrap();
        for campo in ["sistema", "mestre", "jogadores", "descricao", "capa", "cor", "papel"] {
            assert!(saida.get(campo).is_none(), "{campo} não devia sair");
        }
        assert_eq!(r.nome, "Pasta");
    }

    #[test]
    fn tipo_errado_nao_derruba_o_resto() {
        let r = rpg_com(
            r#"{ "nome": "Aventura", "cor": "roxo", "capa": "c.png", "descricao": 5, "sistema": ["x"],
                "jogadores": [3, { "jogador": 7, "personagem": "Lyra" }], "outro": { "a": 1 } }"#,
        );
        assert_eq!(r.nome, "Aventura");
        assert_eq!(r.cor.as_deref(), Some("roxo"));
        assert_eq!(r.capa.as_deref(), Some("c.png"));
        assert_eq!(r.descricao, None);
        assert_eq!(r.sistema, None);
        assert_eq!(r.jogadores, vec![Jogador { jogador: None, personagem: Some("Lyra".into()) }]);
        assert_eq!(rpg_com(r#"{ "jogadores": "Ana", "capa": 3 }"#).jogadores, vec![]);
        assert_eq!(rpg_com(r#"{ "capa": 3 }"#).capa, None);
    }

    #[test]
    fn capa_fora_da_regra_some() {
        assert_eq!(rpg_com(r#"{ "capa": "midia/capa.png" }"#).capa.as_deref(), Some("midia/capa.png"));
        assert_eq!(rpg_com(r#"{ "capa": "pasta\\img.png" }"#).capa.as_deref(), Some("pasta\\img.png"));
        for c in ["../fora.png", "a/../../b.png", "/abs.png", "\\abs.png", "C:/x.png", "a.png:oculto", ".. /x.png", "a/.../x.png", "pasta./x.png", "pasta /x.png"] {
            let json = serde_json::json!({ "capa": c }).to_string();
            assert_eq!(rpg_com(&json).capa, None, "capa: {c}");
        }
    }

    #[test]
    fn papel_so_jogador_exato() {
        assert_eq!(rpg_com(r#"{ "papel": "jogador" }"#).papel.as_deref(), Some("jogador"));
        for json in [r#"{}"#, r#"{ "papel": "mestre" }"#, r#"{ "papel": "Jogador" }"#, r#"{ "papel": " jogador" }"#,
            r#"{ "papel": 5 }"#, r#"{ "papel": ["jogador"] }"#, r#"{ "papel": null }"#] {
            assert_eq!(rpg_com(json).papel, None, "json: {json}");
        }
    }

    #[test]
    fn arquivos_estranhos_viram_nome_da_pasta() {
        let grande = format!(r#"{{ "nome": "Grande", "descricao": "{}" }}"#, "a".repeat(300 * 1024));
        for json in ["", "[]", "\"x\"", "{ \"nome\": \"Trunc", "null", grande.as_str()] {
            let r = rpg_com(json);
            assert_eq!(r.nome, "Pasta", "json: {:.20}", json);
            assert!(r.jogadores.is_empty());
        }
        assert_eq!(rpg_com("\u{feff}{ \"nome\": \"Com BOM\" }").nome, "Com BOM");
    }

    #[test]
    fn limites() {
        let nome = "é🐉".repeat(250);
        let lista: Vec<_> = (0..40).map(|i| format!(r#"{{ "jogador": "J{i}" }}"#)).collect();
        let r = rpg_com(&format!(
            r#"{{ "nome": "{nome}", "descricao": "{}", "jogadores": [{}] }}"#,
            "d".repeat(5000),
            lista.join(",")
        ));
        assert_eq!(r.nome.chars().count(), MAX_TEXTO);
        assert_eq!(r.descricao.unwrap().chars().count(), MAX_DESCRICAO);
        assert_eq!(r.jogadores.len(), MAX_JOGADORES);
        assert_eq!(r.jogadores[0].jogador.as_deref(), Some("J0"));
    }
}
