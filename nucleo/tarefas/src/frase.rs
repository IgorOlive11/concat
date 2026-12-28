//! A frase solta: o que se digita no atalho e no quadro, escrito como se fala.
//!
//! ```text
//! dentista amanhã 10h e pagar o boleto hoje   → Dentista (amanhã, 10h) · Pagar o boleto (hoje)
//! ligar pro banco às 3 da tarde              → Ligar pro banco (hoje, 15h)
//! revisar o contrato na sexta-feira          → Revisar o contrato (sexta)
//! tirar o lixo em 30 min                     → Tirar o lixo (agora + 30 min)
//! comprar pão e leite                        → Comprar pão e leite (um cartão só)
//! ```
//!
//! A sintaxe do caderno (`! → [x] @sex 14h #tag`, em [`crate::sintaxe`]) continua valendo inteira e
//! manda: o que veio com `@` não é lido de novo. O português solto é **só para o que se digita**:
//! [`sintaxe::ler`] não muda, e é ela que lê as folhas manuscritas, então uma folha antiga diz hoje o
//! mesmo que dizia antes.
//!
//! Regras para não errar calado:
//! - Na dúvida, fica no título. Duas datas na mesma tarefa ("mover de sexta para segunda") não viram
//!   prazo nenhum; a pessoa vê na prévia e corrige.
//! - Dia da semana sem preposição só vale no fim da tarefa ou antes de uma hora ("dentista sexta",
//!   "reunião quinta 14h"): "segunda via do boleto" fica como está.
//! - "e" ou vírgula só cortam a frase antes de um verbo no infinitivo ou de uma marca do caderno, e
//!   só se o pedaço de antes tem duas palavras e não termina em verbo: "pão e leite" e "revisar e
//!   enviar o relatório" ficam inteiros.
//! - Hora sem dia que já passou hoje vai para amanhã ("ligar 9h" escrito às 15h).
//! - "por 1h" e "durante 30 min" são duração, não hora: viram o tempo estimado ("estudar por 1h"),
//!   como `~1h`. Só em minutos e horas, até 8h; "por 2 dias" fica no título.

use crate::sintaxe::{self, Rapido};
use crate::{Hora, cortar};
use chrono::{Datelike, Duration, NaiveDate, NaiveDateTime, Timelike, Weekday};

/// Quantos cartões uma frase cria, no máximo.
pub const MAX_ITENS: usize = 20;

/// Interpreta uma frase: corta em tarefas e lê o prazo de cada uma.
/// `agora` é a data e a hora no fuso da pessoa.
pub fn interpretar(frase: &str, agora: NaiveDateTime) -> Vec<Rapido> {
    let mut itens = Vec::new();
    for pedaco in frase.split(['\n', ';']) {
        for tarefa in cortar_tarefas(pedaco) {
            if let Some(r) = uma(&tarefa, agora) {
                itens.push(r);
            }
            if itens.len() == MAX_ITENS {
                return itens;
            }
        }
    }
    itens
}

/// Uma frase inteira num cartão só, sem português solto: o "salvar cru" (`Ctrl+Enter`).
pub fn cru(frase: &str, agora: NaiveDateTime) -> Option<Rapido> {
    let mut r = sintaxe::ler(
        &frase.split_whitespace().collect::<Vec<_>>().join(" "),
        agora.date(),
    );
    r.titulo = maiuscula(&r.titulo);
    (!r.titulo.is_empty()).then_some(r)
}

fn uma(tarefa: &str, agora: NaiveDateTime) -> Option<Rapido> {
    let mut r = sintaxe::ler(tarefa, agora.date());
    if r.estimativa.is_none()
        && let Some((titulo, m)) = ler_duracao(&r.titulo)
    {
        r.titulo = titulo;
        r.estimativa = Some(m);
    }
    let palavras: Vec<&str> = r.titulo.split_whitespace().collect();
    let lido = ler_natural(&palavras, agora, r.prazo.is_none(), r.hora.is_none());
    if let Some(n) = lido {
        r.titulo = n.titulo;
        if r.prazo.is_none() {
            r.prazo = n.prazo;
        }
        if r.hora.is_none() {
            r.hora = n.hora;
        }
        // `@sex` com "10h" solto: a hora vale para o dia do `@`.
        if r.hora.is_some() && r.prazo.is_none() {
            r.prazo = Some(agora.date());
        }
    }
    r.titulo = maiuscula(&limpar_pontas(&r.titulo));
    (!r.titulo.is_empty()).then_some(r)
}

/// "por 1h", "durante 30 min", "por meia hora": o tempo estimado. Tira as palavras do título.
/// Só uma duração na tarefa; com duas, fica tudo como está.
fn ler_duracao(titulo: &str) -> Option<(String, u32)> {
    let p: Vec<&str> = titulo.split_whitespace().collect();
    let n: Vec<String> = p.iter().map(|w| norm(w)).collect();
    let mut achados = (0..n.len())
        .filter(|&i| matches!(n[i].as_str(), "por" | "durante"))
        .filter_map(|i| {
            // "1h30" colado não é duração do `duracao` (que lê "2h", "30min"): a mesma forma do `~1h30`.
            let (tam, m) = duracao(&n, i + 1).or_else(|| {
                let w = n.get(i + 1)?;
                let colado = w.contains('h') && w.starts_with(|c: char| c.is_ascii_digit());
                colado
                    .then(|| crate::estimativa::ler(w))
                    .flatten()
                    .map(|m| (1, i64::from(m)))
            })?;
            // Só minutos e horas: o último pedaço é "min" ou "h", não dia nem semana.
            let ultimo = n[i + tam].as_str();
            let unidade_curta = [
                "min", "mins", "minuto", "minutos", "h", "hora", "horas", "hs",
            ]
            .iter()
            .any(|u| {
                ultimo == *u
                    || ultimo.ends_with(u) && ultimo.starts_with(|c: char| c.is_ascii_digit())
                    || ultimo.contains('h') && crate::estimativa::ler(ultimo).is_some()
            });
            (unidade_curta && m <= i64::from(crate::estimativa::MAX)).then_some((i, 1 + tam, m))
        });
    let (i, tam, m) = achados.next()?;
    if achados.next().is_some() {
        return None;
    }
    let resto: Vec<&str> = p[..i].iter().chain(&p[i + tam..]).copied().collect();
    Some((resto.join(" "), crate::estimativa::limitar(m)?))
}

fn maiuscula(s: &str) -> String {
    let mut c = s.chars();
    match c.next() {
        Some(p) => p.to_uppercase().chain(c).collect(),
        None => String::new(),
    }
}

/// Tira conectivos e pontuação que sobraram nas pontas ("Dentista e", "Pagar o boleto,").
fn limpar_pontas(s: &str) -> String {
    let mut p: Vec<&str> = s.split_whitespace().collect();
    while p.last().is_some_and(|w| {
        SOBRA.contains(&norm(w).as_str()) || w.chars().all(|c| ",;.:-–".contains(c))
    }) {
        p.pop();
    }
    while p.first().is_some_and(|w| {
        ["e", ","].contains(&norm(w).as_str()) || w.chars().all(|c| ",;.:-–".contains(c))
    }) {
        p.remove(0);
    }
    let j = p.join(" ");
    cortar(j.trim_end_matches([',', ';', ':']), 200)
}

const SOBRA: &[&str] = &[
    "e", "às", "as", "na", "no", "para", "pra", "pro", "até", "ate", "de", "do", "da", "em", "a",
    "o",
];

/// Minúsculas, sem a pontuação do fim ("sexta," vira "sexta").
fn norm(w: &str) -> String {
    w.trim_end_matches([',', '.', ';', '!', '?', ')'])
        .trim_start_matches('(')
        .to_lowercase()
}

// ------------------------------------------------------------------ cortar em tarefas

/// Corta uma linha em tarefas: antes de "e" ou vírgula seguidos de verbo, e antes de uma marca do caderno.
fn cortar_tarefas(linha: &str) -> Vec<String> {
    let palavras: Vec<&str> = linha.split_whitespace().collect();
    let mut tarefas = Vec::new();
    let mut atual: Vec<&str> = Vec::new();
    let mut i = 0;
    while i < palavras.len() {
        let w = palavras[i];
        // "… e pagar", "… e ! ligar"
        if norm(w) == "e"
            && palavras.get(i + 1).is_some_and(|p| comeca_tarefa(p))
            && pode_cortar(&atual)
        {
            tarefas.push(atual.join(" "));
            atual.clear();
            i += 1;
            continue;
        }
        // "… hoje, ligar" e "… hoje , ligar"
        if w == "," && palavras.get(i + 1).is_some_and(|p| comeca_tarefa(p)) && pode_cortar(&atual)
        {
            tarefas.push(atual.join(" "));
            atual.clear();
            i += 1;
            continue;
        }
        if let Some(sem) = w.strip_suffix(',')
            && palavras.get(i + 1).is_some_and(|p| comeca_tarefa(p))
        {
            atual.push(sem);
            if pode_cortar(&atual) {
                tarefas.push(atual.join(" "));
                atual.clear();
                i += 1;
                continue;
            }
            atual.pop();
        }
        atual.push(w);
        i += 1;
    }
    if !atual.is_empty() {
        tarefas.push(atual.join(" "));
    }
    tarefas.retain(|t| !t.trim().is_empty());
    tarefas
}

/// O pedaço antes do corte tem de ser uma tarefa por si: duas palavras, e não termina em verbo
/// ("revisar e enviar" é uma tarefa só).
fn pode_cortar(atual: &[&str]) -> bool {
    atual.len() >= 2 && atual.last().is_some_and(|w| !verbo(w))
}

fn comeca_tarefa(w: &str) -> bool {
    marca(w) || verbo(w)
}

fn marca(w: &str) -> bool {
    w.starts_with('!')
        || w.starts_with('→')
        || w.starts_with("->")
        || w.to_lowercase().starts_with("[x]")
        || w.starts_with("[ ]")
        || w.starts_with("[]")
}

/// Verbo no infinitivo: o jeito como uma tarefa começa ("pagar", "ligar", "ir", "pôr").
fn verbo(w: &str) -> bool {
    let n = norm(w);
    // "ligar-lhe", "mandar-te": o pronome não conta.
    let n = n.split('-').next().unwrap_or("");
    if CURTOS.contains(&n) {
        return true;
    }
    if NAO_VERBO.contains(&n) || n.chars().count() < 4 || !n.chars().all(char::is_alphabetic) {
        return false;
    }
    n.ends_with("ar")
        || n.ends_with("er")
        || n.ends_with("ir")
        || PÔR.iter().any(|v| n.ends_with(v))
}

const CURTOS: &[&str] = &[
    "ir", "ver", "ler", "dar", "ter", "ser", "vir", "rir", "pôr", "por",
];
const PÔR: &[&str] = &[
    "pôr", "propor", "compor", "repor", "dispor", "expor", "supor", "impor",
];
/// Palavras que terminam como verbo e não são (ou que, depois de "e", quase sempre são nome).
const NAO_VERBO: &[&str] = &[
    "lugar",
    "mar",
    "bar",
    "par",
    "altar",
    "colar",
    "celular",
    "familiar",
    "particular",
    "escolar",
    "militar",
    "dólar",
    "dolar",
    "exemplar",
    "radar",
    "açúcar",
    "acucar",
    "polar",
    "solar",
    "similar",
    "regular",
    "popular",
    "nuclear",
    "circular",
    "titular",
    "pomar",
    "luar",
    "mulher",
    "colher",
    "talher",
    "prazer",
    "lazer",
    "qualquer",
    "poder",
    "dever",
    "elixir",
    "hangar",
    "lar",
    "cheirar",
    "outubro",
    "mártir",
    "martir",
    "faquir",
    "zíper",
    "ziper",
    "hambúrguer",
    "hamburguer",
    "líder",
    "lider",
    "pôster",
    "poster",
    "cadáver",
    "caráter",
    "carater",
    "revólver",
    "revolver",
    "esfíncter",
    "suéter",
    "sueter",
    "córner",
    "laser",
    "freezer",
    "computer",
    "player",
    "poker",
    "power",
    "super",
];

// ------------------------------------------------------------------ datas e horas

struct Natural {
    titulo: String,
    prazo: Option<NaiveDate>,
    hora: Option<Hora>,
}

#[derive(Clone, Copy)]
enum Achado {
    Dia(NaiveDate),
    Hora(Hora),
    /// "em 30 min": um instante, que é dia e hora juntos.
    Instante(NaiveDate, Hora),
}

/// Lê as datas e horas soltas no título. `None` quando não achou nada que valha.
fn ler_natural(
    p: &[&str],
    agora: NaiveDateTime,
    quer_dia: bool,
    quer_hora: bool,
) -> Option<Natural> {
    if p.is_empty() || (!quer_dia && !quer_hora) {
        return None;
    }
    let n: Vec<String> = p.iter().map(|w| norm(w)).collect();
    let hoje = agora.date();
    let mut usado = vec![false; p.len()];
    let mut dias: Vec<(NaiveDate, bool)> = Vec::new(); // (dia, é de um instante)
    let mut horas: Vec<Hora> = Vec::new();

    let mut i = 0;
    while i < p.len() {
        let Some((tam, achado)) = achar(&n, i, agora) else {
            i += 1;
            continue;
        };
        let serve = match achado {
            Achado::Dia(_) => quer_dia,
            Achado::Hora(_) => quer_hora,
            Achado::Instante(..) => quer_dia && quer_hora,
        };
        if !serve {
            i += tam;
            continue;
        }
        match achado {
            Achado::Dia(d) => dias.push((d, false)),
            Achado::Hora(h) => horas.push(h),
            Achado::Instante(d, h) => {
                dias.push((d, true));
                horas.push(h);
            }
        }
        for u in usado.iter_mut().skip(i).take(tam) {
            *u = true;
        }
        // A preposição de antes vai junto: "na sexta", "para o dia 12", "até amanhã".
        let mut j = i;
        let mut levou = 0;
        while j > 0 && levou < 3 && !usado[j - 1] {
            let antes = n[j - 1].as_str();
            let artigo = ["o", "a"].contains(&antes) && j >= 2 && PREP.contains(&n[j - 2].as_str());
            if PREP.contains(&antes) || artigo {
                usado[j - 1] = true;
                j -= 1;
                levou += 1;
            } else {
                break;
            }
        }
        i += tam;
    }

    // Duas datas ou duas horas na mesma tarefa: na dúvida, fica tudo no título.
    if dias.len() > 1 || horas.len() > 1 || (dias.is_empty() && horas.is_empty()) {
        return None;
    }
    let titulo: Vec<&str> = p
        .iter()
        .zip(&usado)
        .filter(|(_, u)| !**u)
        .map(|(w, _)| *w)
        .collect();
    if titulo.is_empty() {
        // "amanhã" sozinho é o título, não o prazo de uma tarefa sem nome.
        return None;
    }
    let hora = horas.first().copied();
    let prazo = match (dias.first(), hora) {
        (Some((d, _)), _) => Some(*d),
        // Só a hora: hoje, ou amanhã se já passou.
        (None, Some(h)) if quer_dia => {
            let passou = (h.hora(), h.minuto()) <= (agora.hour(), agora.minute());
            Some(if passou {
                hoje + Duration::days(1)
            } else {
                hoje
            })
        }
        (None, _) => None,
    };
    Some(Natural {
        titulo: titulo.join(" "),
        prazo,
        hora,
    })
}

/// Preposições que vão embora junto com a data ou a hora que vem depois delas.
const PREP: &[&str] = &[
    "na", "no", "nesta", "neste", "nessa", "nesse", "para", "pra", "pro", "até", "ate", "de", "do",
    "da", "em", "lá", "la",
];

/// Tenta ler uma data ou uma hora começando na palavra `i`. Devolve quantas palavras usou.
fn achar(n: &[String], i: usize, agora: NaiveDateTime) -> Option<(usize, Achado)> {
    let hoje = agora.date();
    let w = |k: usize| n.get(i + k).map(String::as_str);
    let dia = |d: NaiveDate| Achado::Dia(d);

    // ---------------- dias
    match (w(0), w(1), w(2)) {
        (Some("depois"), Some("de"), Some("amanhã" | "amanha")) => {
            return Some((3, dia(hoje + Duration::days(2))));
        }
        (Some("hoje"), ..) => return Some((1, dia(hoje))),
        (Some("amanhã" | "amanha"), ..) => return Some((1, dia(hoje + Duration::days(1)))),
        (Some("semana"), Some("que"), Some("vem")) => {
            return Some((3, dia(proximo(hoje, Weekday::Mon, false))));
        }
        (Some("próxima" | "proxima"), Some("semana"), _) => {
            return Some((2, dia(proximo(hoje, Weekday::Mon, false))));
        }
        (Some("fim"), Some("de"), Some("semana")) => {
            return Some((3, dia(proximo(hoje, Weekday::Sat, true))));
        }
        _ => {}
    }
    // "próxima sexta", "sexta que vem": a próxima, nunca hoje.
    if let (Some("próxima" | "proxima" | "próximo" | "proximo"), Some((tam, ds))) =
        (w(0), w(1).and_then(dia_da_semana))
    {
        let feira = usize::from(tam == 1 && w(2) == Some("feira"));
        return Some((2 + feira, dia(proximo(hoje, ds, false))));
    }
    if let Some((tam, ds)) = w(0).and_then(dia_da_semana) {
        let feira = usize::from(tam == 1 && w(1) == Some("feira"));
        let fim = 1 + feira;
        let que_vem = w(fim) == Some("que") && w(fim + 1) == Some("vem");
        let com_feira = tam == 2 || feira == 1;
        let antes = i.checked_sub(1).and_then(|k| n.get(k)).map(String::as_str);
        let preposicao = antes.is_some_and(|a| PREP.contains(&a) || a == "toda");
        let depois_e_hora = i + fim < n.len() && achar_hora(n, i + fim, agora).is_some();
        let no_fim = i + fim == n.len();
        if com_feira || preposicao || que_vem || depois_e_hora || no_fim {
            let d = proximo(hoje, ds, !que_vem);
            return Some((fim + if que_vem { 2 } else { 0 }, dia(d)));
        }
    }
    // "dia 12", "dia 12/1", "dia 12 de janeiro"
    if w(0) == Some("dia")
        && let Some((tam, d)) =
            w(1).and_then(|x| data_numerica(x, n.get(i + 2..).unwrap_or(&[]), hoje))
    {
        return Some((1 + tam, dia(d)));
    }
    // "12 de janeiro", "12/12", "2026-12-12"
    if let Some(x) = w(0) {
        let resto = n.get(i + 1..).unwrap_or(&[]);
        if (x.contains(['/', '-'])
            || resto.first().is_some_and(|d| d == "de")
                && resto.get(1).is_some_and(|m| mes(m).is_some()))
            && let Some((tam, d)) =
                data_numerica(x, resto, hoje).filter(|(tam, _)| *tam > 1 || x.contains(['/', '-']))
        {
            return Some((tam, dia(d)));
        }
    }

    // ---------------- daqui a pouco: "em 30 min", "daqui a 2 horas", "em 3 dias"
    let (pulo, rel) = match (w(0), w(1)) {
        (Some("em"), _) => (1, true),
        (Some("daqui"), Some("a")) => (2, true),
        (Some("daqui"), _) => (1, true),
        _ => (0, false),
    };
    if rel && let Some((tam, minutos)) = duracao(n, i + pulo) {
        if minutos % (24 * 60) == 0 {
            return Some((pulo + tam, dia(hoje + Duration::minutes(minutos))));
        }
        let t = agora + Duration::minutes(minutos);
        let h = Hora::nova(t.hour(), t.minute())?;
        return Some((pulo + tam, Achado::Instante(t.date(), h)));
    }

    // ---------------- horas
    achar_hora(n, i, agora)
}

/// "10h", "10:30", "às 10", "às 3 da tarde", "3 da tarde", "meio-dia", "das 14h às 16h".
fn achar_hora(n: &[String], i: usize, _agora: NaiveDateTime) -> Option<(usize, Achado)> {
    let w = |k: usize| n.get(i + k).map(String::as_str);
    match (w(0), w(1)) {
        (Some("meio-dia" | "meio-dia."), _) => return Some((1, Achado::Hora(Hora::nova(12, 0)?))),
        (Some("meia-noite"), _) => return Some((1, Achado::Hora(Hora::nova(0, 0)?))),
        (Some("meio"), Some("dia")) => return Some((2, Achado::Hora(Hora::nova(12, 0)?))),
        (Some("meia"), Some("noite")) => return Some((2, Achado::Hora(Hora::nova(0, 0)?))),
        _ => {}
    }
    // "das 14h às 16h": vale o começo.
    if w(0) == Some("das")
        && let Some((t1, h)) = numero_hora(n, i + 1, true)
        && matches!(w(1 + t1), Some("às" | "as" | "até" | "ate" | "a"))
        && let Some((t2, _)) = numero_hora(n, i + 2 + t1, true)
    {
        return Some((2 + t1 + t2, Achado::Hora(h)));
    }
    // "às 10", "às 3 da tarde", "às 10h". "as" sem acento só com uma hora inequívoca ("as 10h"),
    // porque "as 3 camisas" é artigo.
    if matches!(w(0), Some("às" | "á" | "à"))
        && let Some((tam, h)) = numero_hora(n, i + 1, true)
    {
        return Some((1 + tam, Achado::Hora(h)));
    }
    if w(0) == Some("as")
        && let Some((tam, h)) = numero_hora(n, i + 1, false)
    {
        return Some((1 + tam, Achado::Hora(h)));
    }
    // "10h", "10:30", "3 da tarde". Depois de "por" ou "durante", é duração.
    let antes = i.checked_sub(1).and_then(|k| n.get(k)).map(String::as_str);
    if matches!(antes, Some("por" | "durante" | "cada" | "a")) {
        return None;
    }
    numero_hora(n, i, false).map(|(tam, h)| (tam, Achado::Hora(h)))
}

/// Uma hora a partir da palavra `i`. Com `solto`, aceita número puro ("às 10", "às duas").
fn numero_hora(n: &[String], i: usize, solto: bool) -> Option<(usize, Hora)> {
    let w0 = n.get(i)?.as_str();
    let periodo = |k: usize| match (
        n.get(i + k).map(String::as_str),
        n.get(i + k + 1).map(String::as_str),
    ) {
        (Some("da" | "de"), Some("manhã" | "manha" | "madrugada")) => Some(("manha", 2)),
        (Some("da" | "de"), Some("tarde")) => Some(("tarde", 2)),
        (Some("da" | "de"), Some("noite")) => Some(("noite", 2)),
        _ => None,
    };
    let ajustar = |h: u32, m: u32, p: Option<(&str, usize)>| -> Option<Hora> {
        let h = match p.map(|x| x.0) {
            Some("tarde" | "noite") if (1..12).contains(&h) => h + 12,
            Some("noite") if h == 12 => 0,
            _ => h,
        };
        Hora::nova(h, m)
    };
    // "10h", "10h30", "10:30"
    if let Some(h) = Hora::ler(w0).filter(|_| w0.chars().next().is_some_and(|c| c.is_ascii_digit()))
    {
        let p = periodo(1);
        return Some((1 + p.map_or(0, |x| x.1), ajustar(h.hora(), h.minuto(), p)?));
    }
    // "10 horas", "3 da tarde", e com `solto`, "10" e "duas".
    let num = w0
        .parse::<u32>()
        .ok()
        .filter(|x| *x <= 23)
        .or_else(|| numero_por_extenso(w0).filter(|x| (1..=12).contains(x)));
    let num = num?;
    let horas = matches!(
        n.get(i + 1).map(String::as_str),
        Some("h" | "hora" | "horas" | "hs")
    );
    let k = 1 + usize::from(horas);
    let p = periodo(k);
    if horas || p.is_some() || solto {
        return Some((k + p.map_or(0, |x| x.1), ajustar(num, 0, p)?));
    }
    None
}

/// "30 min", "2 horas", "meia hora", "3 dias", "uma semana", "30min", "2h". Devolve os minutos.
fn duracao(n: &[String], i: usize) -> Option<(usize, i64)> {
    let w0 = n.get(i)?.as_str();
    if w0 == "meia" && n.get(i + 1).is_some_and(|x| x == "hora") {
        return Some((2, 30));
    }
    // "30min", "2h" colados
    let corte = w0.find(|c: char| !c.is_ascii_digit()).unwrap_or(w0.len());
    if corte > 0 && corte < w0.len() {
        let (q, u) = w0.split_at(corte);
        let q: i64 = q.parse().ok()?;
        return unidade(u).map(|m| (1, q * m));
    }
    let q: i64 = w0
        .parse()
        .ok()
        .or_else(|| numero_por_extenso(w0).map(i64::from))?;
    let u = unidade(n.get(i + 1)?)?;
    let total = q.checked_mul(u)?;
    (total > 0 && total <= 366 * 24 * 60).then_some((2, total))
}

fn unidade(u: &str) -> Option<i64> {
    Some(match u {
        "min" | "mins" | "minuto" | "minutos" => 1,
        "h" | "hora" | "horas" | "hs" => 60,
        "dia" | "dias" => 24 * 60,
        "semana" | "semanas" => 7 * 24 * 60,
        _ => return None,
    })
}

fn numero_por_extenso(w: &str) -> Option<u32> {
    Some(match w {
        "um" | "uma" => 1,
        "dois" | "duas" => 2,
        "três" | "tres" => 3,
        "quatro" => 4,
        "cinco" => 5,
        "seis" => 6,
        "sete" => 7,
        "oito" => 8,
        "nove" => 9,
        "dez" => 10,
        "onze" => 11,
        "doze" => 12,
        "quinze" => 15,
        "vinte" => 20,
        "trinta" => 30,
        "quarenta" => 40,
        _ => return None,
    })
}

/// Dia da semana por extenso, com ou sem "-feira" colado. Devolve (palavras, dia).
/// Abreviado ("sex", "ter") só vale com `@`: "ter" é verbo.
fn dia_da_semana(w: &str) -> Option<(usize, Weekday)> {
    let base = w.strip_suffix("-feira").unwrap_or(w);
    let d = match base {
        "segunda" => Weekday::Mon,
        "terça" | "terca" => Weekday::Tue,
        "quarta" => Weekday::Wed,
        "quinta" => Weekday::Thu,
        "sexta" => Weekday::Fri,
        "sábado" | "sabado" => Weekday::Sat,
        "domingo" => Weekday::Sun,
        _ => return None,
    };
    Some((if base.len() != w.len() { 2 } else { 1 }, d))
}

/// O próximo dia da semana `d`. Com `hoje_conta`, hoje serve.
fn proximo(hoje: NaiveDate, d: Weekday, hoje_conta: bool) -> NaiveDate {
    let delta =
        (7 + d.num_days_from_monday() as i64 - hoje.weekday().num_days_from_monday() as i64) % 7;
    let delta = if delta == 0 && !hoje_conta { 7 } else { delta };
    hoje + Duration::days(delta)
}

fn mes(w: &str) -> Option<u32> {
    Some(match w {
        "janeiro" => 1,
        "fevereiro" => 2,
        "março" | "marco" => 3,
        "abril" => 4,
        "maio" => 5,
        "junho" => 6,
        "julho" => 7,
        "agosto" => 8,
        "setembro" => 9,
        "outubro" => 10,
        "novembro" => 11,
        "dezembro" => 12,
        _ => return None,
    })
}

/// "12", "12/12", "12/12/27", "2026-12-12", e "12 de janeiro" (olhando as palavras seguintes).
/// Devolve quantas palavras usou contando a primeira.
fn data_numerica(x: &str, resto: &[String], hoje: NaiveDate) -> Option<(usize, NaiveDate)> {
    if x.contains(['/', '-']) {
        return sintaxe::ler_prazo(x, hoje).map(|d| (1, d));
    }
    let d: u32 = x.parse().ok().filter(|d| (1..=31).contains(d))?;
    if resto.first().is_some_and(|w| w == "de")
        && let Some(m) = resto.get(1).and_then(|w| mes(w))
    {
        let este = NaiveDate::from_ymd_opt(hoje.year(), m, d)?;
        let data = if este < hoje {
            NaiveDate::from_ymd_opt(hoje.year() + 1, m, d)?
        } else {
            este
        };
        return Some((3, data));
    }
    // "dia 12": este mês, ou o próximo se já passou (ou se este mês não tem esse dia).
    let mut m = hoje.month();
    let mut a = hoje.year();
    for _ in 0..3 {
        if let Some(data) = NaiveDate::from_ymd_opt(a, m, d).filter(|data| *data >= hoje) {
            return Some((1, data));
        }
        (a, m) = if m == 12 { (a + 1, 1) } else { (a, m + 1) };
    }
    None
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::TipoColuna;

    // 09/12/2026 é uma quarta-feira; 11h20 da manhã.
    fn agora() -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 12, 9)
            .unwrap()
            .and_hms_opt(11, 20, 0)
            .unwrap()
    }
    fn d(m: u32, dia: u32) -> Option<NaiveDate> {
        NaiveDate::from_ymd_opt(if m < 12 { 2027 } else { 2026 }, m, dia)
    }
    fn h(h: u32, m: u32) -> Option<Hora> {
        Hora::nova(h, m)
    }
    /// (título, prazo, hora) de cada item.
    fn ler(s: &str) -> Vec<(String, Option<NaiveDate>, Option<Hora>)> {
        interpretar(s, agora())
            .into_iter()
            .map(|r| (r.titulo, r.prazo, r.hora))
            .collect()
    }
    fn um(s: &str) -> (String, Option<NaiveDate>, Option<Hora>) {
        let v = ler(s);
        assert_eq!(v.len(), 1, "{s:?} virou {v:?}");
        v.into_iter().next().unwrap()
    }
    fn t(s: &str) -> String {
        s.into()
    }

    #[test]
    fn a_frase_do_estudo() {
        assert_eq!(
            ler("dentista amanhã 10h e pagar o boleto hoje"),
            vec![
                (t("Dentista"), d(12, 10), h(10, 0)),
                (t("Pagar o boleto"), d(12, 9), None)
            ]
        );
    }

    #[test]
    fn dias() {
        assert_eq!(
            um("ligar pro banco amanhã"),
            (t("Ligar pro banco"), d(12, 10), None)
        );
        assert_eq!(
            um("mudança depois de amanhã"),
            (t("Mudança"), d(12, 11), None)
        );
        assert_eq!(
            um("revisar o contrato na sexta"),
            (t("Revisar o contrato"), d(12, 11), None)
        );
        assert_eq!(
            um("revisar o contrato sexta-feira"),
            (t("Revisar o contrato"), d(12, 11), None)
        );
        assert_eq!(
            um("revisar o contrato sexta feira"),
            (t("Revisar o contrato"), d(12, 11), None)
        );
        assert_eq!(um("dentista sexta"), (t("Dentista"), d(12, 11), None));
        assert_eq!(
            um("reunião segunda 14h"),
            (t("Reunião"), d(12, 14), h(14, 0))
        );
        // quarta é hoje; "que vem" e "próxima" pulam para a outra semana.
        assert_eq!(um("feira quarta"), (t("Feira"), d(12, 9), None));
        assert_eq!(um("feira quarta que vem"), (t("Feira"), d(12, 16), None));
        assert_eq!(um("feira na próxima quarta"), (t("Feira"), d(12, 16), None));
        assert_eq!(
            um("planejar a semana que vem"),
            (t("Planejar"), d(12, 14), None)
        );
        assert_eq!(
            um("faxina no fim de semana"),
            (t("Faxina"), d(12, 12), None)
        );
        assert_eq!(
            um("pagar o aluguel dia 15"),
            (t("Pagar o aluguel"), d(12, 15), None)
        );
        assert_eq!(
            um("pagar o aluguel dia 5"),
            (t("Pagar o aluguel"), d(1, 5), None)
        );
        assert_eq!(
            um("pagar o aluguel no dia 31"),
            (t("Pagar o aluguel"), d(12, 31), None)
        );
        assert_eq!(
            um("renovar o passaporte 12 de janeiro"),
            (t("Renovar o passaporte"), d(1, 12), None)
        );
        assert_eq!(
            um("renovar o passaporte até 20/12"),
            (t("Renovar o passaporte"), d(12, 20), None)
        );
        assert_eq!(um("imposto em 3 dias"), (t("Imposto"), d(12, 12), None));
        assert_eq!(
            um("imposto daqui a uma semana"),
            (t("Imposto"), d(12, 16), None)
        );
    }

    #[test]
    fn tempo_estimado() {
        let est = |s: &str| {
            interpretar(s, agora())
                .into_iter()
                .map(|r| (r.titulo, r.estimativa))
                .collect::<Vec<_>>()
        };
        assert_eq!(est("estudar por 1h"), [(t("Estudar"), Some(60))]);
        assert_eq!(
            est("revisar o contrato durante 30 min amanhã"),
            [(t("Revisar o contrato"), Some(30))]
        );
        assert_eq!(est("ler por meia hora"), [(t("Ler"), Some(30))]);
        assert_eq!(est("relatório por 1h30"), [(t("Relatório"), Some(90))]);
        assert_eq!(est("relatório ~1h30 sexta"), [(t("Relatório"), Some(90))]);
        // Dia não é tempo de tarefa; duas durações, na dúvida, ficam no título.
        assert_eq!(
            est("alugar o carro por 2 dias"),
            [(t("Alugar o carro por 2 dias"), None)]
        );
        assert_eq!(
            est("correr por 1h ou por 2h"),
            [(t("Correr por 1h ou por 2h"), None)]
        );
        // Com `~`, a frase não lê de novo.
        assert_eq!(
            est("correr por 1h ~20min"),
            [(t("Correr por 1h"), Some(20))]
        );
    }

    #[test]
    fn horas() {
        assert_eq!(
            um("ligar pro banco às 3 da tarde"),
            (t("Ligar pro banco"), d(12, 9), h(15, 0))
        );
        assert_eq!(
            um("ligar pro banco 15h30"),
            (t("Ligar pro banco"), d(12, 9), h(15, 30))
        );
        assert_eq!(
            um("ligar pro banco às 16"),
            (t("Ligar pro banco"), d(12, 9), h(16, 0))
        );
        assert_eq!(
            um("almoço com a Ana meio-dia"),
            (t("Almoço com a Ana"), d(12, 9), h(12, 0))
        );
        assert_eq!(
            um("jantar amanhã às 8 da noite"),
            (t("Jantar"), d(12, 10), h(20, 0))
        );
        assert_eq!(um("aula das 14h às 16h"), (t("Aula"), d(12, 9), h(14, 0)));
        // Já passou das 9h hoje: vai para amanhã.
        assert_eq!(um("ligar 9h"), (t("Ligar"), d(12, 10), h(9, 0)));
        assert_eq!(
            um("tirar o lixo em 30 min"),
            (t("Tirar o lixo"), d(12, 9), h(11, 50))
        );
        assert_eq!(
            um("tirar o lixo daqui a 2 horas"),
            (t("Tirar o lixo"), d(12, 9), h(13, 20))
        );
        assert_eq!(
            um("tirar o lixo em meia hora"),
            (t("Tirar o lixo"), d(12, 9), h(11, 50))
        );
    }

    #[test]
    fn na_duvida_fica_no_titulo() {
        assert_eq!(
            um("segunda via do boleto"),
            (t("Segunda via do boleto"), None, None)
        );
        assert_eq!(
            um("mover a reunião de sexta para segunda"),
            (t("Mover a reunião de sexta para segunda"), None, None)
        );
        assert_eq!(um("correr por 1h"), (t("Correr"), None, None));
        assert_eq!(
            um("comprar as 3 camisas"),
            (t("Comprar as 3 camisas"), None, None)
        );
        assert_eq!(um("amanhã"), (t("Amanhã"), None, None));
        assert_eq!(
            um("ler o capítulo 12"),
            (t("Ler o capítulo 12"), None, None)
        );
        assert_eq!(um("ter coragem"), (t("Ter coragem"), None, None));
        assert_eq!(um("hoje"), (t("Hoje"), None, None));
    }

    #[test]
    fn cortar_em_tarefas() {
        assert_eq!(ler("comprar pão e leite").len(), 1);
        assert_eq!(ler("revisar e enviar o relatório").len(), 1);
        assert_eq!(ler("comprar capa e celular").len(), 1);
        let v = ler("ligar pro banco, pagar o boleto e marcar o dentista sexta");
        assert_eq!(
            v,
            vec![
                (t("Ligar pro banco"), None, None),
                (t("Pagar o boleto"), None, None),
                (t("Marcar o dentista"), d(12, 11), None)
            ]
        );
        let v = ler("pão\nleite; ovos");
        assert_eq!(
            v.iter().map(|x| x.0.as_str()).collect::<Vec<_>>(),
            ["Pão", "Leite", "Ovos"]
        );
        assert_eq!(ler(" ; \n ").len(), 0);
        assert_eq!(ler(&"ligar pro banco; ".repeat(40)).len(), MAX_ITENS);
    }

    #[test]
    fn a_sintaxe_do_caderno_continua_mandando() {
        let v = interpretar(
            "! cancelar a QNAX @qui #infra e → migrar o painel amanhã",
            agora(),
        );
        assert_eq!(v.len(), 2);
        assert_eq!(
            (v[0].titulo.as_str(), v[0].prazo, v[0].etiquetas.clone()),
            ("Cancelar a QNAX", d(12, 10), vec![t("urgente"), t("infra")])
        );
        assert_eq!(
            (v[1].titulo.as_str(), v[1].prazo, v[1].coluna),
            ("Migrar o painel", d(12, 10), Some(TipoColuna::Fazendo))
        );
        // Com `@`, a palavra solta não é lida de novo: fica no título.
        let r = &interpretar("dentista amanhã @sex", agora())[0];
        assert_eq!((r.titulo.as_str(), r.prazo), ("Dentista amanhã", d(12, 11)));
        // `@sex` com hora solta: a hora vale para sexta.
        let r = &interpretar("dentista @sex às 10", agora())[0];
        assert_eq!((r.prazo, r.hora), (d(12, 11), h(10, 0)));
    }

    #[test]
    fn cru_nao_interpreta() {
        let r = cru("dentista amanhã 10h e pagar o boleto", agora()).unwrap();
        assert_eq!(
            (r.titulo.as_str(), r.prazo),
            ("Dentista amanhã 10h e pagar o boleto", None)
        );
        assert!(cru("   ", agora()).is_none());
    }
}

#[cfg(test)]
mod mais_testes {
    use super::*;

    fn agora() -> NaiveDateTime {
        NaiveDate::from_ymd_opt(2026, 12, 9)
            .unwrap()
            .and_hms_opt(11, 20, 0)
            .unwrap()
    }
    fn titulos(s: &str) -> Vec<String> {
        interpretar(s, agora())
            .into_iter()
            .map(|r| r.titulo)
            .collect()
    }

    #[test]
    fn frases_do_dia_a_dia() {
        assert_eq!(
            titulos("ligar pro João às 10 e mandar o email às 14h"),
            ["Ligar pro João", "Mandar o email"]
        );
        assert_eq!(
            titulos("pagar o boleto hoje, ligar pro banco amanhã"),
            ["Pagar o boleto", "Ligar pro banco"]
        );
        assert_eq!(titulos("comprar 3 kg de arroz"), ["Comprar 3 kg de arroz"]);
        assert_eq!(titulos("pagar 2 contas"), ["Pagar 2 contas"]);
        assert_eq!(titulos("dentista amanhã e"), ["Dentista"]);
        assert_eq!(
            titulos("ligar pro Pedro e Maria"),
            ["Ligar pro Pedro e Maria"]
        );
        let r = &interpretar("reunião às 25", agora())[0];
        assert_eq!((r.titulo.as_str(), r.hora), ("Reunião às 25", None));
        let r = &interpretar("prova de sábado", agora())[0];
        assert_eq!(
            (r.titulo.as_str(), r.prazo),
            ("Prova", NaiveDate::from_ymd_opt(2026, 12, 12))
        );
    }

    #[test]
    fn virada_do_dia() {
        let tarde = NaiveDate::from_ymd_opt(2026, 12, 9)
            .unwrap()
            .and_hms_opt(23, 40, 0)
            .unwrap();
        let r = &interpretar("tomar o remédio em 30 min", tarde)[0];
        assert_eq!(
            (r.prazo, r.hora),
            (NaiveDate::from_ymd_opt(2026, 12, 10), Hora::nova(0, 10))
        );
    }
}
