//! O quadro de tarefas e os lembretes. A frase escrita como se fala vira titulo, prazo e hora no nucleo.
use crate::{App, R, avisos, id};
use chrono::{Local, NaiveDate, NaiveTime, TimeZone};
use concat_tarefas::{Hora, TipoColuna, etiqueta_limpa, frase, ordem};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::Path,
    sync::{Condvar, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Coluna {
    pub id: String,
    pub nome: String,
    pub tipo: TipoColuna,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Cartao {
    pub id: String,
    pub titulo: String,
    pub coluna: String,
    pub ordem: String,
    #[serde(default)]
    pub prazo: Option<NaiveDate>,
    #[serde(default)]
    pub hora: Option<Hora>,
    #[serde(default)]
    pub estimativa: Option<u32>,
    #[serde(default)]
    pub etiquetas: Vec<String>,
    #[serde(default)]
    pub nota: String,
    /// Conversa que cuida desta tarefa.
    #[serde(default)]
    pub thread: Option<String>,
    /// Projeto a que ela pertence.
    #[serde(default)]
    pub projeto: Option<String>,
    /// Quando avisar, em segundos desde 1970. Some depois de avisar.
    #[serde(default)]
    pub avisar: Option<i64>,
    /// Os passos da tarefa, para riscar um a um.
    #[serde(default)]
    pub itens: Vec<Item>,
    /// Quando ficou pronta, em segundos desde 1970.
    #[serde(default)]
    pub feito: Option<i64>,
}
/// Do jeito que o quadro escreve: "Loja Nova" vira `loja-nova`.
fn etiqueta(s: &str) -> Option<String> {
    etiqueta_limpa(&s.split_whitespace().collect::<Vec<_>>().join("-"))
}
impl Cartao {
    /// Soma as etiquetas que faltam e deixa as outras como estao.
    pub fn por_etiquetas(&mut self, v: &[String]) {
        for e in v.iter().filter_map(|e| etiqueta(e)) {
            if !self.etiquetas.contains(&e) {
                self.etiquetas.push(e);
            }
        }
    }
    pub fn tirar_etiquetas(&mut self, v: &[String]) {
        let fora: Vec<String> = v.iter().filter_map(|e| etiqueta(e)).collect();
        self.etiquetas.retain(|e| etiqueta(e).is_none_or(|e| !fora.contains(&e)));
    }
}
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub texto: String,
    #[serde(default)]
    pub feito: bool,
}
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Quadro {
    pub colunas: Vec<Coluna>,
    pub cartoes: Vec<Cartao>,
}
impl Default for Quadro {
    fn default() -> Self {
        let c = |id: &str, nome: &str, tipo| Coluna {
            id: id.into(),
            nome: nome.into(),
            tipo,
        };
        Quadro {
            colunas: vec![
                c("a", "A fazer", TipoColuna::AFazer),
                c("f", "Fazendo", TipoColuna::Fazendo),
                c("p", "Feito", TipoColuna::Feito),
            ],
            cartoes: vec![],
        }
    }
}

/// O aviso sai na hora marcada; tarefa so com dia avisa as 9h.
pub fn quando(dia: Option<NaiveDate>, hora: Option<Hora>) -> Option<i64> {
    let h = NaiveTime::from_hms_opt(hora.map_or(9, |h| h.hora()), hora.map_or(0, |h| h.minuto()), 0)?;
    Local.from_local_datetime(&dia?.and_time(h)).earliest().map(|d| d.timestamp())
}
impl Quadro {
    pub fn ler(raiz: &Path) -> Self {
        let p = raiz.join("quadro.json");
        let Ok(t) = fs::read_to_string(&p) else { return Self::default() };
        serde_json::from_str(&t).unwrap_or_else(|_| {
            let _ = fs::rename(&p, raiz.join("quadro-estragado.json"));
            Self::default()
        })
    }
    fn guardar(&self, raiz: &Path) -> R<()> {
        let n = raiz.join("quadro.json.novo");
        fs::write(&n, serde_json::to_vec_pretty(self).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        fs::rename(n, raiz.join("quadro.json")).map_err(|e| e.to_string())
    }
    fn fim(&self, coluna: &str) -> String {
        ordem::depois(self.cartoes.iter().filter(|c| c.coluna == coluna).map(|c| c.ordem.as_str()).max())
    }
    fn do_tipo(&self, t: TipoColuna) -> String {
        self.colunas
            .iter()
            .find(|c| c.tipo == t)
            .or(self.colunas.first())
            .map(|c| c.id.clone())
            .unwrap_or_default()
    }
    pub fn anotar(&mut self, texto: &str, coluna: Option<&str>, thread: Option<String>) -> Vec<Cartao> {
        let agora = Local::now();
        let mut novos: Vec<usize> = vec![];
        for (n, r) in frase::interpretar(texto, agora.naive_local()).into_iter().enumerate() {
            let c = coluna
                .map(String::from)
                .unwrap_or_else(|| self.do_tipo(r.coluna.unwrap_or(TipoColuna::AFazer)));
            let k = Cartao {
                id: format!("{}{n}", id()),
                titulo: r.titulo,
                ordem: self.fim(&c),
                coluna: c,
                prazo: r.prazo,
                hora: r.hora,
                estimativa: r.estimativa,
                etiquetas: r.etiquetas,
                nota: String::new(),
                thread: thread.clone(),
                projeto: None,
                avisar: quando(r.prazo, r.hora).filter(|q| *q > agora.timestamp()),
                itens: vec![],
                feito: None,
            };
            self.cartoes.push(k);
            novos.push(self.cartoes.len() - 1);
        }
        // O que acabou de entrar fica a vista, no alto da coluna e na ordem em que foi escrito.
        let ids: Vec<String> = novos.iter().map(|&n| self.cartoes[n].id.clone()).collect();
        for id in &ids {
            let coluna = self
                .cartoes
                .iter()
                .find(|c| c.id == *id)
                .map(|c| c.coluna.clone())
                .unwrap_or_default();
            let velho = (self.cartoes.iter().filter(|c| c.coluna == coluna && !ids.contains(&c.id)))
                .min_by(|a, b| (&a.ordem, &a.id).cmp(&(&b.ordem, &b.id)))
                .map(|c| c.id.clone());
            if velho.is_some() {
                let _ = self.mover(id, &coluna, velho.as_deref());
            }
        }
        ids.iter()
            .filter_map(|id| self.cartoes.iter().find(|c| c.id == *id).cloned())
            .collect()
    }
    /// As tarefas ficam com a conversa que cuida delas. Quem ja tem projeto continua nele.
    pub fn ligar(&mut self, cartoes: &[String], thread: &str, projeto: &str) {
        for c in self.cartoes.iter_mut().filter(|c| cartoes.contains(&c.id)) {
            c.thread = Some(thread.into());
            c.projeto.get_or_insert_with(|| projeto.into());
        }
    }
    pub fn mover(&mut self, cartao: &str, coluna: &str, antes_de: Option<&str>) -> R<()> {
        if !self.colunas.iter().any(|c| c.id == coluna) {
            return Err("Essa coluna nao existe mais".into());
        }
        let mut v: Vec<(&str, &str)> = self
            .cartoes
            .iter()
            .filter(|c| c.coluna == coluna && c.id != cartao)
            .map(|c| (c.ordem.as_str(), c.id.as_str()))
            .collect();
        v.sort_unstable();
        let i = antes_de.and_then(|a| v.iter().position(|(_, x)| *x == a)).unwrap_or(v.len());
        let o = ordem::entre(i.checked_sub(1).map(|i| v[i].0), v.get(i).map(|x| x.0));
        let feito = self.colunas.iter().any(|c| c.id == coluna && c.tipo == TipoColuna::Feito);
        let c = self
            .cartoes
            .iter_mut()
            .find(|c| c.id == cartao)
            .ok_or("Essa tarefa nao existe mais")?;
        c.coluna = coluna.into();
        c.ordem = o;
        if feito {
            c.avisar = None;
            c.feito = c.feito.or(Some(Local::now().timestamp()));
        } else {
            c.feito = None;
        }
        Ok(())
    }
}

/// Dorme ate o proximo lembrete. Mexer no quadro acorda e refaz a conta.
#[derive(Default)]
pub struct Lembretes {
    mexeu: Mutex<bool>,
    sino: Condvar,
}
impl Lembretes {
    pub fn acorda(&self) {
        *self.mexeu.lock().unwrap() = true;
        self.sino.notify_one();
    }
}
pub fn vigiar(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            let agora = Local::now().timestamp();
            let s = app.state::<App>();
            let mut venceu = vec![];
            let prox = {
                let mut q = s.quadro.lock().unwrap();
                for c in &mut q.cartoes {
                    if c.avisar.is_some_and(|a| a <= agora) {
                        c.avisar = None;
                        venceu.push(c.clone());
                    }
                }
                if !venceu.is_empty() {
                    let _ = q.guardar(&s.raiz);
                }
                q.cartoes.iter().filter_map(|c| c.avisar).min()
            };
            for c in venceu {
                let texto = c.hora.map_or("Para hoje".into(), |h| format!("Agora, {h}"));
                avisos::mostra(&app, &c.titulo, &texto, &avisos::Destino::Tarefa(c.id.clone()));
                let _ = app.emit("lembrete", &c);
                let _ = app.emit("quadro", ());
            }
            let l = app.state::<Lembretes>();
            let mut m = l.mexeu.lock().unwrap();
            let espera = prox.map_or(Duration::from_secs(86_400), |p| {
                Duration::from_secs((p - Local::now().timestamp()).clamp(1, 86_400) as u64)
            });
            if !*m {
                m = l.sino.wait_timeout(m, espera).unwrap().0;
            }
            *m = false;
        }
    });
}
pub fn muda<T>(app: &AppHandle, f: impl FnOnce(&mut Quadro) -> R<T>) -> R<T> {
    let s = app.state::<App>();
    let r = {
        let mut q = s.quadro.lock().unwrap();
        let r = f(&mut q)?;
        q.guardar(&s.raiz)?;
        r
    };
    app.state::<Lembretes>().acorda();
    let _ = app.emit("quadro", ());
    Ok(r)
}

#[tauri::command]
pub fn quadro(s: State<App>) -> Quadro {
    let mut q = s.quadro.lock().unwrap().clone();
    q.cartoes.sort_by(|a, b| a.ordem.cmp(&b.ordem));
    q
}
/// Entende a frase sem gravar: a caixa de captura mostra o que falta e so pergunta isso.
#[tauri::command]
pub fn quadro_entender(texto: String) -> Vec<concat_tarefas::sintaxe::Rapido> {
    frase::interpretar(&texto, Local::now().naive_local())
}
#[tauri::command]
pub fn quadro_anotar(app: AppHandle, texto: String, coluna: Option<String>, thread: Option<String>) -> R<Vec<Cartao>> {
    muda(&app, |q| {
        let v = q.anotar(&texto, coluna.as_deref(), thread);
        if v.is_empty() { Err("Escreva a tarefa".into()) } else { Ok(v) }
    })
}
#[tauri::command]
pub fn quadro_mover(app: AppHandle, cartao: String, coluna: String, antes_de: Option<String>) -> R<()> {
    muda(&app, |q| q.mover(&cartao, &coluna, antes_de.as_deref()))
}
#[tauri::command]
pub fn quadro_mudar(app: AppHandle, cartao: Cartao) -> R<()> {
    muda(&app, |q| {
        let c = q
            .cartoes
            .iter_mut()
            .find(|c| c.id == cartao.id)
            .ok_or("Essa tarefa nao existe mais")?;
        let mudou = c.prazo != cartao.prazo || c.hora != cartao.hora;
        *c = cartao;
        if c.titulo.trim().is_empty() {
            return Err("Escreva a tarefa".into());
        }
        if mudou {
            c.avisar = quando(c.prazo, c.hora).filter(|q| *q > Local::now().timestamp());
        }
        Ok(())
    })
}
#[tauri::command]
pub fn quadro_tirar(app: AppHandle, cartao: String) -> R<()> {
    muda(&app, |q| {
        q.cartoes.retain(|c| c.id != cartao);
        Ok(())
    })
}
/// Desfaz o apagar: a tarefa volta como era.
#[tauri::command]
pub fn quadro_repor(app: AppHandle, cartao: Cartao) -> R<()> {
    muda(&app, |q| {
        if !q.colunas.iter().any(|c| c.id == cartao.coluna) {
            return Err("Essa coluna nao existe mais".into());
        }
        if !q.cartoes.iter().any(|c| c.id == cartao.id) {
            q.cartoes.push(cartao);
        }
        Ok(())
    })
}
#[tauri::command]
pub fn quadro_adiar(app: AppHandle, cartao: String, minutos: i64) -> R<()> {
    muda(&app, |q| {
        let c = q.cartoes.iter_mut().find(|c| c.id == cartao).ok_or("Essa tarefa nao existe mais")?;
        c.avisar = Some(Local::now().timestamp() + minutos.clamp(1, 10_080) * 60);
        Ok(())
    })
}
#[tauri::command]
pub fn quadro_colunas(app: AppHandle, colunas: Vec<Coluna>) -> R<()> {
    muda(&app, |q| {
        if colunas.is_empty() || colunas.iter().any(|c| c.nome.trim().is_empty()) {
            return Err("Toda coluna precisa de nome".into());
        }
        if q.cartoes.iter().any(|c| !colunas.iter().any(|x| x.id == c.coluna)) {
            return Err("Tire as tarefas da coluna antes de apagar".into());
        }
        q.colunas = colunas;
        Ok(())
    })
}

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn anota_move_e_lembra() {
        let mut q = Quadro::default();
        q.anotar("dentista amanha 14h", None, None);
        q.anotar("pagar boleto", None, None);
        assert!(q.cartoes[0].avisar.is_some() && q.cartoes[1].avisar.is_none());
        let (a, b) = (q.cartoes[0].id.clone(), q.cartoes[1].id.clone());
        q.mover(&b, "a", Some(&a)).unwrap();
        assert!(q.cartoes[1].ordem < q.cartoes[0].ordem);
        q.mover(&a, "p", None).unwrap();
        assert!(q.cartoes[0].avisar.is_none(), "tarefa feita nao avisa");
        assert!(q.cartoes[0].feito.is_some());
        q.mover(&a, "f", None).unwrap();
        assert!(q.cartoes[0].feito.is_none(), "voltou a ser feita");
        assert!(q.mover(&a, "x", None).is_err());
    }
    #[test]
    fn liga_so_as_tarefas_pedidas_e_mantem_o_projeto() {
        let mut q = Quadro::default();
        q.anotar("pagar boleto\nligar para a loja\nlavar o carro", None, None);
        assert_eq!(q.cartoes.len(), 3);
        q.cartoes[1].projeto = Some("blog".into());
        let ids = [q.cartoes[0].id.clone(), q.cartoes[1].id.clone(), "apagada".into()];
        q.ligar(&ids, "conversa", "loja");
        let v: Vec<_> = q.cartoes.iter().map(|c| (c.thread.as_deref(), c.projeto.as_deref())).collect();
        assert_eq!(v, [(Some("conversa"), Some("loja")), (Some("conversa"), Some("blog")), (None, None)]);
    }
    #[test]
    fn etiqueta_soma_e_sai_sem_mexer_nas_outras() {
        let v = |x: &[&str]| x.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        let mut q = Quadro::default();
        q.anotar("pagar boleto #casa", None, None);
        let c = &mut q.cartoes[0];
        c.por_etiquetas(&v(&["#Casa", "Loja Nova", "loja-nova", "  "]));
        assert_eq!(c.etiquetas, v(&["casa", "loja-nova"]));
        c.tirar_etiquetas(&v(&["CASA", "nao-tem"]));
        assert_eq!(c.etiquetas, v(&["loja-nova"]));
        c.tirar_etiquetas(&[]);
        assert_eq!(c.etiquetas, v(&["loja-nova"]));
    }
}
