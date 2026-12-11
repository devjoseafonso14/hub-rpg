//! Vigia da pasta de RPGs: arquivo mudou no disco → o front recebe o evento `hub://mudou`
//! e atualiza a sidebar, os painéis abertos e as listas.
//!
//! Vigia a pasta raiz inteira (todos os RPGs), com um intervalo de 300 ms pra juntar rajadas
//! (salvar no editor costuma gerar vários eventos seguidos).

use crate::config;
use crate::tree;
use notify_debouncer_mini::notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{DebounceEventResult, DebouncedEventBatch, Debouncer, new_debouncer};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

pub const EVENTO: &str = "hub://mudou";
const INTERVALO: Duration = Duration::from_millis(300);

/// O que mudou num RPG. `caminhos` são relativos ao RPG, com `/`; `""` é a própria pasta do RPG.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Mudanca {
    pub rpg: String,
    pub caminhos: Vec<String>,
}

/// Payload do evento. `tudo: true` = o sistema perdeu eventos; o front recarrega tudo.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Aviso {
    pub mudancas: Vec<Mudanca>,
    pub tudo: bool,
}

/// Caminho absoluto → (rpg, caminho relativo ao RPG).
/// `None` se estiver fora da raiz ou for algo que a sidebar ignora (`.git`, `Thumbs.db`,
/// temporários `.x.tmp`). A `.hub/` do RPG passa, porque layouts e `rpg.json` interessam.
pub fn classificar(raiz: &Path, caminho: &Path) -> Option<(String, String)> {
    let rel = caminho.strip_prefix(raiz).ok()?;
    let partes = rel
        .components()
        .map(|c| match c {
            Component::Normal(s) => s.to_str().map(String::from),
            _ => None,
        })
        .collect::<Option<Vec<String>>>()?;
    let (rpg, resto) = partes.split_first()?;
    if tree::ignorado(rpg) {
        return None;
    }
    for (i, parte) in resto.iter().enumerate() {
        let e_hub = i == 0 && parte == ".hub";
        if !e_hub && tree::ignorado(parte) {
            return None;
        }
    }
    Some((rpg.clone(), resto.join("/")))
}

/// Junta os caminhos por RPG, sem repetição.
pub fn agrupar<'a>(raizes: &[PathBuf], caminhos: impl IntoIterator<Item = &'a Path>) -> Vec<Mudanca> {
    let mut por_rpg: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for caminho in caminhos {
        if let Some((rpg, rel)) = raizes.iter().find_map(|r| classificar(r, caminho)) {
            por_rpg.entry(rpg).or_default().insert(rel);
        }
    }
    por_rpg
        .into_iter()
        .map(|(rpg, caminhos)| Mudanca {
            rpg,
            caminhos: caminhos.into_iter().collect(),
        })
        .collect()
}

/// Começa a vigiar `raiz`. Cada lote de mudanças vira um `Aviso` passado pra `avisar`.
/// Parar de vigiar = soltar (drop) o valor devolvido.
pub fn iniciar(
    raiz: &Path,
    avisar: impl Fn(Aviso) + Send + 'static,
) -> Option<Debouncer<RecommendedWatcher>> {
    // o sistema pode mandar o caminho como foi vigiado ou já resolvido (\\?\C:\...): aceita os dois
    let mut raizes = vec![raiz.to_path_buf()];
    if let Ok(real) = raiz.canonicalize() {
        raizes.push(real);
    }
    let mut vigia = new_debouncer(INTERVALO, move |resultado: DebounceEventResult| {
        let aviso = match resultado {
            Ok(DebouncedEventBatch::Events(eventos)) => {
                let mudancas = agrupar(&raizes, eventos.iter().map(|e| e.path.as_path()));
                if mudancas.is_empty() {
                    return;
                }
                Aviso { mudancas, tudo: false }
            }
            // Rescan (ou um tipo novo de aviso): eventos se perderam, o front recarrega tudo
            Ok(_) => Aviso { mudancas: vec![], tudo: true },
            Err(_) => return,
        };
        avisar(aviso);
    })
    .ok()?;
    vigia.watcher().watch(raiz, RecursiveMode::Recursive).ok()?;
    Some(vigia)
}

/// Vigia em uso (um só, da pasta raiz atual).
#[derive(Default)]
pub struct Vigia(Mutex<Option<Debouncer<RecommendedWatcher>>>);

/// (Re)começa a vigiar a pasta raiz atual. Chamar de novo ao trocar de pasta.
pub fn vigiar(app: &AppHandle) {
    let estado = app.state::<Vigia>();
    let mut atual = estado.0.lock().unwrap_or_else(|e| e.into_inner());
    *atual = None; // para o vigia da pasta anterior
    let Some(raiz) = config::root(app) else {
        return;
    };
    let app = app.clone();
    *atual = iniciar(&raiz, move |aviso| {
        let _ = app.emit(EVENTO, aviso);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    fn p(s: &str) -> PathBuf {
        PathBuf::from(s)
    }

    #[test]
    fn classifica_por_rpg() {
        let raiz = p("C:/RPG");
        let c = |s: &str| classificar(&raiz, &p(s));
        assert_eq!(c("C:/RPG/Campanha Sombria/sistemas/magia.md"), Some(("Campanha Sombria".into(), "sistemas/magia.md".into())));
        assert_eq!(c("C:/RPG/Campanha Sombria"), Some(("Campanha Sombria".into(), "".into())));
        assert_eq!(c("C:/RPG/Campanha Sombria/.hub/layouts/x.json"), Some(("Campanha Sombria".into(), ".hub/layouts/x.json".into())));
        assert_eq!(c("C:/RPG/Campanha Sombria/.hub/rpg.json"), Some(("Campanha Sombria".into(), ".hub/rpg.json".into())));
        // estado das fichas (etapa 10): passa com o caminho da .hub, que a árvore e o viewer ignoram
        assert_eq!(
            c("C:/RPG/Campanha Sombria/.hub/estado/p/lyra.md.json"),
            Some(("Campanha Sombria".into(), ".hub/estado/p/lyra.md.json".into()))
        );
        // ignorados
        assert_eq!(c("C:/RPG/Campanha Sombria/.hub/estado/p/.lyra.md.json.tmp"), None);
        assert_eq!(c("C:/RPG/Campanha Sombria/.hub/layouts/.x.json.tmp"), None);
        assert_eq!(c("C:/RPG/Campanha Sombria/.git/index"), None);
        assert_eq!(c("C:/RPG/Campanha Sombria/midia/Thumbs.db"), None);
        assert_eq!(c("C:/RPG/Campanha Sombria/sistemas/.hub/x"), None); // só a .hub do RPG conta
        assert_eq!(c("C:/RPG/.oculta/x.md"), None);
        assert_eq!(c("C:/RPG"), None);
        assert_eq!(c("C:/Outra/x.md"), None);
    }

    #[test]
    fn agrupa_sem_repetir() {
        let raizes = [p("C:/RPG")];
        let caminhos = [
            p("C:/RPG/B/x.md"),
            p("C:/RPG/A/y.md"),
            p("C:/RPG/A/y.md"),
            p("C:/RPG/A/.git/z"),
            p("C:/Fora/w.md"),
        ];
        assert_eq!(
            agrupar(&raizes, caminhos.iter().map(PathBuf::as_path)),
            vec![
                Mudanca { rpg: "A".into(), caminhos: vec!["y.md".into()] },
                Mudanca { rpg: "B".into(), caminhos: vec!["x.md".into()] },
            ]
        );
    }

    /// De verdade, no disco: criar e editar um arquivo gera aviso com o caminho certo.
    #[test]
    fn avisa_quando_arquivo_muda() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("R").join("sistemas")).unwrap();
        let (tx, rx) = mpsc::channel();
        let _vigia = iniciar(dir.path(), move |a| {
            let _ = tx.send(a);
        })
        .expect("vigia deveria começar");

        std::thread::sleep(Duration::from_millis(200));
        std::fs::write(dir.path().join("R").join("sistemas").join("magia.md"), "# Magia").unwrap();

        // junta avisos por até 5 s, até aparecer o arquivo
        let limite = std::time::Instant::now() + Duration::from_secs(5);
        let mut visto = false;
        while !visto && std::time::Instant::now() < limite {
            if let Ok(aviso) = rx.recv_timeout(Duration::from_millis(500)) {
                visto = aviso.mudancas.iter().any(|m| {
                    m.rpg == "R" && m.caminhos.iter().any(|c| c == "sistemas/magia.md")
                });
            }
        }
        assert!(visto, "não chegou aviso de R/sistemas/magia.md");
    }
}
