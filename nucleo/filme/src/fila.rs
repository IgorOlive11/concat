//! A trilha principal como uma fila: apagar fecha o vao, crescer empurra, soltar no meio abre espaco. O som de cada clipe
//! anda com ele. As outras trilhas nunca se mexem sozinhas, e nada que ja estava no lugar e apagado por cima.
use super::*;
use f::project::{TrackId, TrackKind};
use std::collections::{HashMap, HashSet};

struct Peca {
    id: ClipId,
    trilha: TrackId,
    de: i64,
    dura: i64,
    liga: Option<u64>,
}
impl Filme {
    fn pecas(&self) -> R<Vec<(TrackKind, Vec<Peca>)>> {
        let q = self.seq()?;
        let taxa = q.settings.frame_rate;
        let p = |t: &Track| {
            t.items
                .iter()
                .map(|i| Peca {
                    id: i.id,
                    trilha: t.id,
                    de: taxa.frame_at(i.start),
                    dura: taxa.frames_between(i.start, i.start + i.duration),
                    liga: i.link,
                })
                .collect::<Vec<_>>()
        };
        Ok(q.video_tracks
            .iter()
            .map(|t| (TrackKind::Video, p(t)))
            .chain(q.audio_tracks.iter().map(|t| (TrackKind::Audio, p(t))))
            .collect())
    }
    /// Leva cada clipe para o quadro novo. O par vai junto; quem bateria em alguem parado muda de trilha.
    fn leva(&mut self, vai: &HashMap<ClipId, i64>) -> R<()> {
        let trilhas = self.pecas()?;
        let mut vai = vai.clone();
        let ligas: HashMap<u64, i64> = trilhas
            .iter()
            .flat_map(|t| &t.1)
            .filter_map(|p| Some((p.liga?, vai.get(&p.id)? - p.de)))
            .collect();
        for p in trilhas.iter().flat_map(|t| &t.1) {
            if let (Some(d), None) = (p.liga.and_then(|l| ligas.get(&l)), vai.get(&p.id)) {
                vai.insert(p.id, (p.de + d).max(0));
            }
        }
        // O que fica parado em cada trilha, mais o que ja foi posto nela.
        let mut cheio: Vec<(TrackKind, Option<TrackId>, bool, Vec<(i64, i64)>)> = {
            let q = self.seq()?;
            let trava = |id: TrackId| q.video_tracks.iter().chain(&q.audio_tracks).any(|t| t.id == id && t.locked);
            q.video_tracks
                .iter()
                .map(|t| (TrackKind::Video, t.id))
                .chain(q.audio_tracks.iter().map(|t| (TrackKind::Audio, t.id)))
                .zip(&trilhas)
                .map(|((k, id), (_, v))| {
                    let parados = v
                        .iter()
                        .filter(|p| !vai.contains_key(&p.id))
                        .map(|p| (p.de, p.de + p.dura))
                        .collect();
                    (k, Some(id), trava(id), parados)
                })
                .collect()
        };
        let mut moves = vec![];
        let mut novas = 0;
        for (n, (tipo, v)) in trilhas.iter().enumerate() {
            for p in v {
                let Some(&de) = vai.get(&p.id) else { continue };
                let livre = |c: &[(i64, i64)]| c.iter().all(|&(a, b)| b <= de || a >= de + p.dura);
                // Primeiro a trilha dele, depois as outras do mesmo tipo; imagem nunca cai na principal sem querer.
                let vaga = std::iter::once(n)
                    .chain((0..cheio.len()).filter(|&i| i != n && (*tipo == TrackKind::Audio || i > 0)))
                    .find(|&i| cheio[i].0 == *tipo && (!cheio[i].2 || i == n) && livre(&cheio[i].3));
                let onde = match vaga {
                    Some(i) => {
                        cheio[i].3.push((de, de + p.dura));
                        match cheio[i].1 {
                            Some(t) => json!(t.0),
                            None => json!("new"),
                        }
                    }
                    None => {
                        novas += 1;
                        if novas > 1 {
                            return Err("Não há lugar livre para tudo isso".into());
                        }
                        cheio.push((*tipo, None, false, vec![(de, de + p.dura)]));
                        json!("new")
                    }
                };
                if de != p.de || onde != json!(p.trilha.0) {
                    moves.push(json!({ "clip": p.id.0, "track": onde, "time": { "frame": de } }));
                }
            }
        }
        if !moves.is_empty() {
            self.manda("timeline.move", json!({ "moves": moves, "linked": false }))?;
        }
        Ok(())
    }
    /// Encosta a fila: um clipe depois do outro, do zero. `ordem` diz a ordem nova; quem falta segue como estava.
    pub(crate) fn encosta(&mut self, ordem: &[u64]) -> R<()> {
        let mut v: Vec<(ClipId, i64, i64)> = self
            .pecas()?
            .first()
            .map(|t| t.1.iter().map(|p| (p.id, p.de, p.dura)).collect())
            .unwrap_or_default();
        v.sort_by_key(|p| p.1);
        if !ordem.is_empty() {
            let lugar = |c: ClipId| ordem.iter().position(|o| *o == c.0).unwrap_or(usize::MAX);
            v.sort_by_key(|p| lugar(p.0));
        }
        let mut q = 0;
        let mut vai = HashMap::new();
        for (id, _, dura) in v {
            vai.insert(id, q);
            q += dura;
        }
        self.leva(&vai)
    }
    /// Empurra a fila a partir do quadro `em`.
    pub(crate) fn abre(&mut self, em: i64, quadros: i64) -> R<()> {
        let vai = self
            .pecas()?
            .first()
            .map(|t| t.1.iter().filter(|p| p.de >= em).map(|p| (p.id, p.de + quadros)).collect())
            .unwrap_or_default();
        self.leva(&vai)
    }
    /// Guarda clipes para colar depois, mesmo que os de agora saiam.
    pub(crate) fn guarda(&mut self, ids: &[u64]) -> R<()> {
        let q = self.seq()?;
        let mut v = vec![];
        for (k, trilhas) in [(TrackKind::Video, &q.video_tracks), (TrackKind::Audio, &q.audio_tracks)] {
            for (n, t) in trilhas.iter().enumerate() {
                v.extend(t.items.iter().filter(|i| ids.contains(&i.id.0)).map(|i| (k, n, i.clone())));
            }
        }
        let zero = v.iter().map(|x| x.2.start).min().ok_or("Escolha um clipe primeiro")?;
        for x in &mut v {
            x.2.start -= zero;
        }
        self.s.state.clipboard = v;
        self.s.state.caption_clipboard.clear();
        self.s.state.clipboard_transitions.clear();
        Ok(())
    }
    /// Cola no quadro `em`. Na fila (`fila`) entra e empurra; fora dela procura uma trilha livre. Devolve os clipes novos.
    pub(crate) fn cola(&mut self, em: i64, fila: bool) -> R<Json> {
        if self.s.state.clipboard.is_empty() {
            return Err("Não há nada copiado".into());
        }
        let ids = |x: &Filme| -> R<HashSet<ClipId>> { Ok(x.pecas()?.iter().flat_map(|t| t.1.iter().map(|p| p.id)).collect()) };
        let antes = ids(self)?;
        // Cola depois do fim, onde nao ha nada para estragar, e de la cada um vai para o lugar dele.
        let longe = self.dura(self.seq()?) + 100;
        self.manda("playhead.set", json!({ "frame": longe }))?;
        self.manda("edit.paste", json!({}))?;
        let novos: Vec<ClipId> = ids(self)?.difference(&antes).copied().collect();
        let na_fila = |x: &Filme| -> R<Vec<ClipId>> {
            Ok(x.pecas()?
                .first()
                .map(|t| t.1.iter().filter(|p| novos.contains(&p.id)).map(|p| p.id).collect())
                .unwrap_or_default())
        };
        if fila && !na_fila(self)?.is_empty() {
            let meus = na_fila(self)?;
            // Entra na emenda mais perto, sem partir ninguem ao meio.
            let mut resto: Vec<(ClipId, i64, i64)> = self.pecas()?[0]
                .1
                .iter()
                .filter(|p| !novos.contains(&p.id))
                .map(|p| (p.id, p.de, p.dura))
                .collect();
            resto.sort_by_key(|p| p.1);
            let k = resto.iter().filter(|p| p.1 + p.2 / 2 < em).count();
            let ordem: Vec<u64> = resto[..k]
                .iter()
                .map(|p| p.0.0)
                .chain(meus.iter().map(|m| m.0))
                .chain(resto[k..].iter().map(|p| p.0.0))
                .collect();
            self.encosta(&ordem)?;
        } else {
            let mut vai: HashMap<ClipId, i64> = HashMap::new();
            for p in self.pecas()?.iter().flat_map(|t| &t.1).filter(|p| novos.contains(&p.id)) {
                vai.insert(p.id, em + p.de - longe);
            }
            self.leva(&vai)?;
        }
        let mut v: Vec<u64> = novos.iter().map(|c| c.0).collect();
        v.sort_unstable();
        Ok(json!({ "clips": v }))
    }
}
