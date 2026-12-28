//! Especificacao de um pedido: requisitos, desenho e tarefas. Os arquivos sao markdown na pasta do projeto,
//! para qualquer agente ler. Aqui fica o que nao pode depender da IA: formato, cobertura, ordem e ondas.
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Criterio {
    pub id: String,
    pub quando: String,
    pub deve: String,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Tarefa {
    pub id: String,
    pub texto: String,
    pub feita: bool,
    pub opcional: bool,
    pub cobre: Vec<String>,
    pub depende: Vec<String>,
    pub arquivos: Vec<String>,
    pub agente: Option<String>,
}

/// Como a pessoa quer acompanhar.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Modo {
    /** aprova requisitos e desenho */
    Passo,
    /** responde as duvidas no comeco e recebe tudo */
    Direto,
}

/// Le `- 1.2 Quando X, o sistema deve Y`.
pub fn criterios(md: &str) -> Vec<Criterio> {
    md.lines()
        .filter_map(|l| {
            let (id, r) = l.trim().strip_prefix("- ")?.split_once(' ')?;
            if !id.split('.').all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit())) || !id.contains('.') {
                return None;
            }
            let (a, b) = r.split_once(", o sistema deve ")?;
            Some(Criterio {
                id: id.into(),
                quando: a.trim_start_matches("Quando ").into(),
                deve: b.trim_end_matches('.').into(),
            })
        })
        .collect()
}

/// Le `- [ ] 2 Texto` com as linhas recuadas `cobre:`, `depende:`, `arquivos:` e `agente:`. `*` marca opcional.
pub fn tarefas(md: &str) -> Vec<Tarefa> {
    let mut v: Vec<Tarefa> = vec![];
    let lista = |s: &str| {
        s.split(',')
            .map(|x| x.trim().to_string())
            .filter(|x| !x.is_empty())
            .collect::<Vec<_>>()
    };
    for l in md.lines() {
        let t = l.trim();
        if let Some((feita, r)) = t
            .strip_prefix("- [ ] ")
            .map(|r| (false, r))
            .or_else(|| t.strip_prefix("- [x] ").map(|r| (true, r)))
        {
            let Some((id, texto)) = r.split_once(' ') else { continue };
            v.push(Tarefa {
                opcional: id.ends_with('*'),
                id: id.trim_end_matches('*').into(),
                texto: texto.into(),
                feita,
                cobre: vec![],
                depende: vec![],
                arquivos: vec![],
                agente: None,
            });
        } else if let (Some(u), Some((k, x))) = (v.last_mut(), t.trim_start_matches("- ").split_once(':')) {
            match k {
                "cobre" => u.cobre = lista(x),
                "depende" => u.depende = lista(x),
                "arquivos" => u.arquivos = lista(x),
                "agente" => u.agente = Some(x.trim().into()),
                _ => {}
            }
        }
    }
    v
}

/// Criterios que nenhuma tarefa cobre, dependencias que nao existem e voltas sem fim.
pub fn problemas(c: &[Criterio], t: &[Tarefa]) -> Vec<String> {
    let cobre: BTreeSet<_> = t.iter().flat_map(|t| &t.cobre).collect();
    let ids: BTreeSet<_> = t.iter().map(|t| &t.id).collect();
    let mut e: Vec<String> = c
        .iter()
        .filter(|c| !cobre.contains(&c.id))
        .map(|c| format!("Nenhuma tarefa cobre o criterio {}", c.id))
        .collect();
    for x in t {
        for d in &x.depende {
            if !ids.contains(d) {
                e.push(format!("A tarefa {} depende de {d}, que nao existe", x.id));
            }
        }
    }
    if e.is_empty() && ondas(t).iter().map(Vec::len).sum::<usize>() < t.iter().filter(|t| !t.feita).count() {
        e.push("As tarefas dependem umas das outras em circulo".into());
    }
    e
}

/// Tarefas que podem andar juntas. Nunca entram na mesma onda duas que mexem no mesmo arquivo;
/// tarefa sem arquivo declarado anda sozinha, porque ninguem sabe no que ela mexe.
pub fn ondas(t: &[Tarefa]) -> Vec<Vec<String>> {
    let mut prontas: BTreeSet<&str> = t.iter().filter(|t| t.feita).map(|t| t.id.as_str()).collect();
    let mut faltam: Vec<&Tarefa> = t.iter().filter(|t| !t.feita).collect();
    let mut saida = vec![];
    while !faltam.is_empty() {
        let mut onda: Vec<&Tarefa> = vec![];
        let mut dono: BTreeMap<&str, ()> = BTreeMap::new();
        let mut sozinha = false;
        for x in &faltam {
            if sozinha || !x.depende.iter().all(|d| prontas.contains(d.as_str())) {
                continue;
            }
            if x.arquivos.is_empty() {
                if onda.is_empty() {
                    onda.push(x);
                    sozinha = true;
                }
                continue;
            }
            if x.arquivos.iter().any(|a| dono.contains_key(a.as_str())) {
                continue;
            }
            for a in &x.arquivos {
                dono.insert(a, ());
            }
            onda.push(x);
        }
        if onda.is_empty() {
            break;
        }
        for x in &onda {
            prontas.insert(&x.id);
        }
        let ids: Vec<String> = onda.iter().map(|x| x.id.clone()).collect();
        faltam.retain(|x| !ids.contains(&x.id));
        saida.push(ids);
    }
    saida
}

#[cfg(test)]
mod testes {
    use super::*;
    const R: &str = "## 1. Frete\n- 1.1 Quando o total chega a R$ 200, o sistema deve cobrar frete zero.\n- 1.2 Quando fica abaixo, o sistema deve cobrar a tabela\n- solto";
    const T: &str = "- [x] 1 Preparar\n  - arquivos: a.ts\n- [ ] 2 Comparar\n  - cobre: 1.1, 1.2\n  - depende: 1\n  - arquivos: frete.ts\n- [ ] 3 Avisar\n  - depende: 1\n  - arquivos: frete.ts\n- [ ] 4 Testar\n  - depende: 1\n  - arquivos: frete.test.ts\n  - agente: codex\n- [ ] 5* Notas\n  - depende: 2, 3";
    #[test]
    fn le_criterio_e_tarefa() {
        let c = criterios(R);
        assert_eq!(c.len(), 2);
        assert_eq!(
            (c[0].quando.as_str(), c[0].deve.as_str()),
            ("o total chega a R$ 200", "cobrar frete zero")
        );
        let t = tarefas(T);
        assert!(t[0].feita && t[4].opcional);
        assert_eq!(t[3].agente.as_deref(), Some("codex"));
    }
    #[test]
    fn mesmo_arquivo_nunca_anda_junto() {
        assert_eq!(ondas(&tarefas(T)), [vec!["2", "4"], vec!["3"], vec!["5"]]);
    }
    #[test]
    fn acusa_buraco_e_circulo() {
        assert!(problemas(&criterios(R), &[]).iter().any(|e| e.contains("1.2")));
        assert!(
            problemas(&[], &tarefas("- [ ] 1 a\n  - depende: 2\n- [ ] 2 b\n  - depende: 1"))
                .iter()
                .any(|e| e.contains("circulo"))
        );
        assert!(problemas(&criterios(R), &tarefas(T)).is_empty());
    }
}
