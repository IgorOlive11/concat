//! O editor de video por dentro. O motor e o do FilmCraft: aqui ele abre o projeto, responde o que a tela mostra e faz o
//! que a pessoa ou o agente mandam. O tempo que entra e sai e contado em quadros.
mod antigo;
mod fila;
#[cfg(test)]
mod tests;

use filmcraft_engine as f;

use f::project::{
    ClipId, EffectInstance, ItemId, ItemKind, MediaRef, ParamKind, ParamValue, Project, Sequence, Track, TrackItem, find_effect,
};
use f::time::Tick;
use serde_json::{Value as Json, json};
use std::path::{Path, PathBuf};
use std::sync::Arc;

pub type R<T> = Result<T, String>;

pub struct Filme {
    s: f::Session,
    /// Onde o projeto mora: as midias se guardam em relacao a ele.
    arquivo: PathBuf,
    pasta: PathBuf,
}

/// O filme parado num instante. Desenha e mistura sem segurar o editor: da para mexer enquanto toca.
#[derive(Clone)]
pub struct Retrato {
    projeto: Arc<Project>,
    seq: ItemId,
    fonte: Arc<f::media_pool::PoolProvider>,
    pub versao: u64,
    pub dura: i64,
    pub taxa: f64,
    pub largura: u32,
    pub altura: u32,
}

/// Comandos do motor que a tela e o agente usam. O que abre janela, mexe em preferencia ou escolhe arquivo fica de fora.
const FAMILIAS: [&str; 15] = [
    "timeline",
    "clip",
    "effects",
    "graphics",
    "captions",
    "sequence",
    "markers",
    "edit",
    "masks",
    "trim",
    "essentialSound",
    "lumetri",
    "transcript",
    "fonts",
    "export",
];
const TAMBEM: [&str; 13] = [
    "playhead.set",
    "file.import",
    "file.newAdjustmentLayer",
    "file.newColorMatte",
    "project.delete",
    "project.matteColor",
    "media.relink",
    "media.status",
    "presets.applyEffect",
    "presets.list",
    "lut.list",
    "jobs.list",
    "jobs.cancel",
];
const NAO: [&str; 12] = [
    "export.queue",
    "export.quick",
    "export.presets.save",
    "export.presets.delete",
    "export.presets.import",
    "export.presets.export",
    "edit.editOriginal",
    "clip.revealInProject",
    "sequence.revealInProject",
    "sequence.open",
    "sequence.close",
    "graphics.template",
];
pub fn pode(c: &str) -> bool {
    let familia = c.split('.').next().unwrap_or("");
    (FAMILIAS.contains(&familia) || TAMBEM.contains(&c)) && !NAO.iter().any(|n| c.starts_with(n))
}

fn recado(e: impl std::fmt::Display) -> String {
    let t = e.to_string();
    let b = t.to_lowercase();
    let diz = [
        ("no clip", "Escolha um clipe primeiro"),
        ("not a graphic", "Escolha um texto primeiro"),
        ("sync-locked", "Outra trilha impede essa mudança"),
        ("locked", "Essa trilha está travada"),
        ("overlap", "Não cabe aí: outro clipe ocupa esse lugar"),
        ("not enough media", "Não há mais vídeo depois desse corte"),
        ("no such file", "Não achei o arquivo"),
        ("nothing to undo", "Não há o que desfazer"),
        ("nothing to redo", "Não há o que refazer"),
        ("could not be decoded", "Não consegui ler esse arquivo"),
        ("unsupported", "Esse formato não abre aqui"),
    ];
    diz.iter().find(|(p, _)| b.contains(p)).map_or(t, |x| x.1.into())
}

/// Os nomes que o motor da sozinho, em portugues.
fn nome_nosso(n: &str) -> String {
    match n {
        "Shape" => "Forma",
        "Text" | "Title" => "Texto",
        "Adjustment Layer" => "Ajuste",
        "Color Matte" => "Cor",
        "Black Video" => "Preto",
        n => n,
    }
    .into()
}

impl Filme {
    fn vazio(arquivo: &Path, pasta: &Path) -> Filme {
        let mut s = f::Session::new(Arc::new(f::FsServices));
        // O Concat nao mostra estes avisos: a fila so cresceria.
        s.events.clear();
        Filme {
            s,
            arquivo: arquivo.into(),
            pasta: pasta.into(),
        }
    }
    pub fn novo(arquivo: &Path, pasta: &Path, w: u32, h: u32, fps: f64) -> R<Filme> {
        let mut x = Filme::vazio(arquivo, pasta);
        x.manda("file.newProject", json!({ "name": nome_de(arquivo) }))?;
        x.manda(
            "file.newSequence",
            json!({ "name": nome_de(arquivo), "width": w, "height": h, "fps": fps, "video": 2, "audio": 1 }),
        )?;
        x.limpo();
        Ok(x)
    }
    pub fn abrir(arquivo: &Path, pasta: &Path) -> R<Filme> {
        let b = std::fs::read(arquivo).map_err(|_| "Não achei o arquivo".to_string())?;
        let texto = String::from_utf8_lossy(&b);
        if texto.trim().is_empty() {
            return Filme::novo(arquivo, pasta, 1080, 1920, 30.0);
        }
        let j: Json = serde_json::from_slice(&b).map_err(|_| "Este projeto de vídeo está estragado".to_string())?;
        if j["tipo"] == "concat/video" || j["trilhas"].is_array() {
            return antigo::converte(&j, arquivo, pasta);
        }
        let mut x = Filme::vazio(arquivo, pasta);
        x.manda("file.open", json!({ "path": arquivo.to_string_lossy(), "force": true }))?;
        if x.s.state.active_sequence.is_none() {
            let primeira =
                x.s.project
                    .items
                    .iter()
                    .find(|(_, i)| matches!(i.kind, ItemKind::Sequence(_)))
                    .map(|(id, _)| *id);
            x.s.state.active_sequence = primeira;
        }
        x.seq()?;
        x.limpo();
        Ok(x)
    }
    /// Um corte novo com um video ou som do projeto dentro, no tamanho e no ritmo dele.
    pub fn do_video(arquivo: &Path, pasta: &Path, midia: &str) -> R<Filme> {
        let mut x = Filme::novo(arquivo, pasta, 1920, 1080, 30.0)?;
        let r = x.faz("file.import", json!({ "paths": [midia] }))?;
        let Some(m) = r["items"].get(0) else {
            return Err("Não consegui ler esse arquivo".into());
        };
        x.faz("timeline.place", json!({ "item": m, "time": { "q": 0 }, "matchSequence": true }))?;
        x.limpo();
        Ok(x)
    }
    /// Abrir e montar nao contam como mudanca, nem entram no desfazer.
    fn limpo(&mut self) {
        self.s.history.clear();
        self.s.saved_revision = self.s.revision;
        self.s.events.clear();
        self.s.journal.clear();
    }
    fn seq(&self) -> R<&Sequence> {
        self.s
            .active_sequence()
            .ok_or_else(|| "Este projeto não tem nenhum vídeo dentro".into())
    }
    fn manda(&mut self, c: &str, p: Json) -> R<Json> {
        let r = self.s.execute(c, p).map_err(recado);
        self.s.events.clear();
        self.s.journal.clear();
        r
    }
    pub fn sujo(&self) -> bool {
        self.s.is_dirty()
    }
    /// Um comando do motor. `{"q": 45}` no lugar de um tempo quer dizer quadro 45, e `{"s": 1.5}`, segundo 1,5.
    pub fn faz(&mut self, comando: &str, params: Json) -> R<Json> {
        let ids = |k: &str| -> Vec<u64> { params[k].as_array().into_iter().flatten().filter_map(Json::as_u64).collect() };
        let n = |k: &str| params[k].as_f64().unwrap_or(0.0).round() as i64;
        match comando {
            "fila.encosta" => return self.encosta(&ids("ordem")).map(|()| Json::Null),
            "fila.abre" => return self.abre(n("em"), n("quadros")).map(|()| Json::Null),
            "fila.guarda" => return self.guarda(&ids("clips")).map(|()| Json::Null),
            "fila.cola" => return self.cola(n("em"), params["fila"].as_bool().unwrap_or(false)),
            _ => {}
        }
        if !pode(comando) || f::find_command(comando).is_none() {
            return Err(format!("O vídeo não tem o comando {comando}"));
        }
        let taxa = self.s.sequence_rate();
        let mut p = tempos(params, taxa);
        self.caminhos(&mut p)?;
        self.manda(comando, p)
    }
    /// Varios de uma vez, com um desfazer so. Se um falhar, os anteriores voltam.
    pub fn passos(&mut self, v: Vec<(String, Json)>) -> R<Vec<Json>> {
        let marca = self.s.undo_mark();
        // Cada comando poe um passo na historia. No fim fica so o primeiro, que guarda o filme de antes de todos.
        let (antes, limite) = (self.s.history.undo.len(), self.s.history.limit);
        self.s.history.limit = usize::MAX;
        let mut r = vec![];
        let mut ruim = None;
        for (i, (c, p)) in v.into_iter().enumerate() {
            match self.faz(&c, liga(p, &r)) {
                Ok(x) => r.push(x),
                Err(e) => {
                    self.s.revert_to(marca);
                    ruim = Some(if i == 0 {
                        e
                    } else {
                        format!("O passo {} ({c}) não deu certo: {e}", i + 1)
                    });
                    break;
                }
            }
        }
        let h = &mut self.s.history;
        h.limit = limite;
        if h.undo.len() > antes + 1 {
            h.undo.truncate(antes + 1);
            if let Some(p) = h.undo.last_mut() {
                p.3 = None;
            }
        }
        while h.undo.len() > limite {
            h.undo.remove(0);
        }
        ruim.map_or(Ok(r), Err)
    }
    /// Arquivo vem pelo caminho dentro do projeto. Fora dele, so o que a pessoa ja trouxe.
    fn caminhos(&self, p: &mut Json) -> R<()> {
        let dentro = |t: &str| -> R<String> {
            let c = self.pasta.join(t);
            if Path::new(t).is_absolute() || t.split(['/', '\\']).any(|x| x == "..") || !c.exists() {
                return Err(format!("Não achei {t} no projeto"));
            }
            Ok(c.to_string_lossy().into_owned())
        };
        for k in ["path", "dir"] {
            if let Some(Json::String(t)) = p.get(k).cloned().as_ref() {
                p[k] = json!(dentro(t)?);
            }
        }
        if let Some(Json::Array(v)) = p.get("paths").cloned() {
            p["paths"] = Json::Array(
                v.iter()
                    .map(|x| dentro(x.as_str().unwrap_or("")).map(Json::from))
                    .collect::<R<_>>()?,
            );
        }
        Ok(())
    }
    /// Traz um arquivo que a pessoa escolheu, de qualquer lugar. Repetido devolve o que ja estava.
    pub fn traz(&mut self, arquivos: &[String]) -> R<Json> {
        let r = self.manda("file.import", json!({ "paths": arquivos }))?;
        if let Some(e) = r["errors"].as_array().and_then(|v| v.first()) {
            return Err(recado(e["error"].as_str().or(e.as_str()).unwrap_or("could not be decoded")));
        }
        Ok(r["items"].clone())
    }

    pub fn religa(&mut self, midia: u64, arquivo: &str) -> R<()> {
        self.manda("media.relink", json!({ "item": midia, "path": arquivo, "force": true }))
            .map(|_| ())
    }
    pub fn legenda(&mut self, arquivo: &str) -> R<()> {
        self.manda("captions.import", json!({ "path": arquivo, "name": "Legendas" }))
            .map(|_| ())
    }

    // ---- o que a tela mostra
    pub fn estado(&self) -> R<Json> {
        let q = self.seq()?;
        let taxa = q.settings.frame_rate;
        let c = |t: Tick| taxa.frame_at(t);
        let trilha = |t: &Track, som: bool| {
            json!({
                "id": t.id.0, "nome": t.name, "trava": t.locked, "some": !t.enabled, "mudo": t.muted, "solo": t.solo, "volume": t.volume_db,
                "clipes": t.items.iter().map(|i| self.clipe_curto(i, taxa, som)).collect::<Vec<_>>(),
                "trocas": t.transitions.iter().map(|x| json!({
                    "id": x.id.0, "efeito": x.effect.effect, "de": c(x.start), "dura": taxa.frames_between(x.start, x.start + x.duration),
                    "a": x.from.map(|i| i.0), "b": x.to.map(|i| i.0),
                })).collect::<Vec<_>>(),
            })
        };
        Ok(json!({
            "w": q.settings.width, "h": q.settings.height, "fps": taxa.as_f64(),
            "dura": self.dura(q),
            "sujo": self.sujo(), "desfaz": self.s.history.can_undo(), "refaz": self.s.history.can_redo(), "versao": self.s.render_revision(),
            "video": q.video_tracks.iter().map(|t| trilha(t, false)).collect::<Vec<_>>(),
            "audio": q.audio_tracks.iter().map(|t| trilha(t, true)).collect::<Vec<_>>(),
            "legendas": q.caption_tracks.iter().map(|t| json!({
                "id": t.id.0, "nome": t.name, "some": !t.enabled, "estilo": t.style,
                "falas": t.captions.iter().map(|x| json!({ "id": x.id.0, "de": c(x.start), "dura": taxa.frames_between(x.start, x.start + x.duration), "texto": x.text })).collect::<Vec<_>>(),
            })).collect::<Vec<_>>(),
            "marcas": q.markers.iter().map(|m| json!({ "id": m.id.0, "de": c(m.start), "nome": m.name })).collect::<Vec<_>>(),
            "midia": self.midias(),
            "trabalhos": self.s.jobs.iter().map(f::Job::to_json).filter(|j| j["finished"] == false).collect::<Vec<_>>(),
        }))
    }
    fn dura(&self, q: &Sequence) -> i64 {
        let fim = q
            .video_tracks
            .iter()
            .chain(&q.audio_tracks)
            .flat_map(|t| &t.items)
            .map(|i| i.start + i.duration);
        let fala = q.caption_tracks.iter().flat_map(|t| &t.captions).map(|c| c.start + c.duration);
        fim.chain(fala)
            .max()
            .map_or(0, |t| q.settings.frame_rate.frames_between(Tick::ZERO, t))
    }
    fn midias(&self) -> Vec<Json> {
        let mut v: Vec<_> = self.s.project.items.iter().collect();
        v.sort_by_key(|(id, _)| id.0);
        v.into_iter()
            .filter_map(|(id, i)| {
                let ItemKind::Media(m) = &i.kind else { return None };
                let caminho = match &m.media {
                    MediaRef::File { path } => path.clone(),
                    MediaRef::Generator(_) => String::new(),
                };
                let falta = !caminho.is_empty() && !Path::new(&caminho).exists();
                let v = m.info.video.as_ref();
                Some(json!({
                    "id": id.0, "nome": i.name, "tipo": tipo_da_midia(m), "segundos": m.info.duration.seconds(), "falta": falta,
                    "w": v.map(|x| x.width), "h": v.map(|x| x.height), "som": !m.info.audio_streams.is_empty(),
                    "caminho": Path::new(&caminho).strip_prefix(&self.pasta).map(|p| p.to_string_lossy().replace('\\', "/")).unwrap_or(caminho),
                }))
            })
            .collect()
    }
    fn tipo(&self, i: &TrackItem, som: bool) -> &'static str {
        if som {
            return "som";
        }
        match self.s.project.item(i.item).map(|x| &x.kind) {
            Some(ItemKind::Media(m)) => tipo_da_midia(m),
            Some(ItemKind::Graphic { .. }) => {
                if i.effects.iter().any(|e| e.effect == "graphic_text") {
                    "texto"
                } else {
                    "forma"
                }
            }
            Some(ItemKind::AdjustmentLayer { .. }) => "ajuste",
            Some(ItemKind::Sequence(_)) => "grupo",
            _ => "video",
        }
    }
    fn clipe_curto(&self, i: &TrackItem, taxa: f::time::FrameRate, som: bool) -> Json {
        let texto = i
            .effects
            .iter()
            .find(|e| e.effect == "graphic_text")
            .and_then(|e| match e.params.get("text").map(|p| &p.value) {
                Some(ParamValue::Text(t)) => Some(t.clone()),
                _ => None,
            });
        // Quando cada parametro anda, contado do comeco do clipe na linha do tempo.
        let mut chaves: Vec<i64> = i
            .effects
            .iter()
            .flat_map(|e| e.params.values())
            .flat_map(|p| &p.keyframes)
            .map(|k| taxa.frame_at(i.start + self.no_clipe(i, k.time)) - taxa.frame_at(i.start))
            .collect();
        chaves.sort_unstable();
        chaves.dedup();
        json!({
            "id": i.id.0, "midia": i.item.0, "nome": texto.unwrap_or_else(|| nome_nosso(&i.name)), "tipo": self.tipo(i, som),
            "de": taxa.frame_at(i.start), "dura": taxa.frames_between(i.start, i.start + i.duration),
            "ini": i.source_in.seconds(), "vel": i.speed, "volta": i.reverse, "liga": i.link, "grupo": i.group, "some": !i.enabled,
            "ganho": i.gain_db, "volume": if som { numero(i, "volume", "level") } else { None },
            "fx": i.effects.iter().filter(|e| !fixo(e)).map(|e| e.effect.clone()).collect::<Vec<_>>(), "chaves": chaves,
        })
    }
    /// A chave se guarda no tempo da midia. Na linha do tempo ela anda conforme a velocidade do clipe.
    fn no_clipe(&self, i: &TrackItem, t: Tick) -> Tick {
        let v = if i.speed > 0.0 { i.speed } else { 1.0 };
        let d = Tick::from_seconds_f64((t - i.source_in).seconds() / v);
        if i.reverse { i.duration - d } else { d }
    }
    fn acha(&self, id: u64) -> R<(&Track, &TrackItem)> {
        let q = self.seq()?;
        q.video_tracks
            .iter()
            .chain(&q.audio_tracks)
            .find_map(|t| t.items.iter().find(|i| i.id == ClipId(id)).map(|i| (t, i)))
            .ok_or_else(|| "Esse clipe não existe mais".into())
    }
    /// Tudo o que se pode mexer num clipe, com o valor no quadro `quadro`.
    pub fn clipe(&self, id: u64, quadro: i64) -> R<Json> {
        let q = self.seq()?;
        let taxa = q.settings.frame_rate;
        let (t, i) = self.acha(id)?;
        let som = q.audio_tracks.iter().any(|x| x.id == t.id);
        let agora = {
            let v = if i.speed > 0.0 { i.speed } else { 1.0 };
            let d = (taxa.tick_of(quadro) - i.start).clamp(Tick::ZERO, i.duration);
            let d = if i.reverse { i.duration - d } else { d };
            i.source_in + Tick::from_seconds_f64(d.seconds() * v)
        };
        let efeitos: Vec<Json> = i
            .effects
            .iter()
            .enumerate()
            .filter(|(_, e)| !matches!(e.effect.as_str(), "channel_volume" | "time_remap"))
            .map(|(n, e)| {
                let def = find_effect(&e.effect);
                let params: Vec<Json> = def
                    .map(|d| d.params.iter().collect::<Vec<_>>())
                    .unwrap_or_default()
                    .into_iter()
                    .filter_map(|d| {
                        let p = e.params.get(d.id)?;
                        Some(json!({
                            "id": d.id, "nome": d.label, "grupo": d.group, "tipo": especie(&d.kind), "valor": valor(&p.value_at(agora)), "padrao": valor(&d.default),
                            "anima": d.animatable,
                            "chaves": p.keyframes.iter().map(|k| json!({
                                "q": taxa.frame_at(i.start + self.no_clipe(i, k.time)) - taxa.frame_at(i.start), "t": k.time.0, "valor": valor(&k.value), "jeito": k.interp,
                            })).collect::<Vec<_>>(),
                        }))
                    })
                    .collect();
                json!({ "n": n, "id": e.effect, "nome": def.map_or(e.effect.as_str(), |d| d.name), "liga": e.enabled, "fixo": fixo(e), "camada": e.layer.as_ref().map(|_| n), "mascaras": e.masks.len(), "params": params })
            })
            .collect();
        let tam = self.tamanho(i);
        Ok(
            json!({ "id": id, "tipo": self.tipo(i, som), "nome": i.name, "vel": i.speed, "volta": i.reverse, "tom": i.maintain_pitch, "ganho": i.gain_db, "w": tam.0, "h": tam.1, "efeitos": efeitos }),
        )
    }
    /// O clipe e, se for texto ou forma, o contorno do desenho na tela, para a alca de mexer.
    pub fn clipe_inteiro(&mut self, id: u64, quadro: i64) -> R<Json> {
        let mut c = self.clipe(id, quadro)?;
        if c["tipo"] == "texto" || c["tipo"] == "forma" {
            let t = self.s.sequence_rate().tick_of(quadro);
            self.s.set_playhead(t);
            if let Ok(g) = self.manda("graphics.list", json!({ "clip": id })) {
                c["camadas"] = json!(
                    g["layers"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .map(|l| json!({ "n": l["layer"], "fx": l["effectIndex"], "nome": l["name"], "quad": l["quad"] }))
                        .collect::<Vec<_>>()
                );
            }
        }
        Ok(c)
    }
    /// O tamanho da imagem antes de qualquer escala, para a alca de mexer no visor.
    fn tamanho(&self, i: &TrackItem) -> (u32, u32) {
        f::render::source_size(&self.s.project, i.item).unwrap_or((0, 0))
    }
    /// Efeitos e trocas que existem, com o nome do motor. Os nomes em portugues ficam na tela.
    pub fn efeitos() -> Json {
        json!(
            f::project::effect_defs()
                .iter()
                .filter(|d| !d.intrinsic)
                .map(|d| json!({ "id": d.id, "nome": d.name, "tipo": format!("{:?}", d.kind), "grupo": d.category.last() }))
                .collect::<Vec<_>>()
        )
    }
    pub fn comandos(busca: &str) -> Vec<Json> {
        let b = busca.to_lowercase();
        f::command_specs()
            .iter()
            .filter(|c| pode(c.id) && (b.is_empty() || c.id.to_lowercase().contains(&b) || c.label.to_lowercase().contains(&b)))
            .map(|c| json!({ "comando": c.id, "nome": c.label, "params": c.params }))
            .collect()
    }

    // ---- guardar, desenhar e gravar
    /// Guarda com as midias em relacao a pasta do projeto. O arquivo vai para o Git, entao sai sem o caminho desta maquina
    /// e com uma informacao por linha, para a mudanca ser legivel.
    pub fn salvar(&mut self) -> R<()> {
        let a = self.arquivo.to_string_lossy().into_owned();
        self.manda("file.saveAs", json!({ "path": a }))?;
        let b = std::fs::read(&self.arquivo).map_err(|e| e.to_string())?;
        let mut j: Json = serde_json::from_slice(&b).map_err(|e| e.to_string())?;
        if let Some(p) = j["project"].as_object_mut() {
            p.remove("saved_media_paths");
            for i in p
                .get_mut("items")
                .and_then(Json::as_object_mut)
                .into_iter()
                .flat_map(|o| o.values_mut())
            {
                if let Some(m) = i.pointer_mut("/kind/Media").and_then(Json::as_object_mut) {
                    m.remove("last_read");
                    m.remove("proxy_made_from");
                }
            }
        }
        let novo = serde_json::to_string_pretty(&j).map_err(|e| e.to_string())? + "\n";
        // Troca de uma vez: se a luz cair no meio, fica o arquivo inteiro de antes ou o de depois.
        let t = self.arquivo.with_extension("json.novo");
        std::fs::write(&t, novo)
            .and_then(|()| std::fs::rename(&t, &self.arquivo))
            .map_err(|e| e.to_string())
    }
    pub fn retrato(&self) -> R<Retrato> {
        let q = self.seq()?;
        let seq = self.s.state.active_sequence.ok_or("Sem vídeo")?;
        Ok(Retrato {
            projeto: self.s.project.clone(),
            seq,
            fonte: Arc::new(self.s.media.provider(self.s.project.clone(), self.s.services.clone())),
            versao: self.s.render_revision(),
            dura: self.dura(q),
            taxa: q.settings.frame_rate.as_f64(),
            largura: q.settings.width,
            altura: q.settings.height,
        })
    }
    /// Comeca a gravar em `destino` e devolve o numero do trabalho, que `anda` acompanha.
    pub fn grava(&mut self, destino: &Path, mut ajustes: Json) -> R<u64> {
        ajustes["path"] = json!(destino.to_string_lossy());
        ajustes["wait"] = json!(false);
        ajustes["burnCaptions"] = json!(true);
        if ajustes["hardwareEncoding"].is_null() {
            ajustes["hardwareEncoding"] = json!("auto");
        }
        let r = self.manda("file.exportMedia", ajustes)?;
        r["job"]
            .as_u64()
            .or(r["id"].as_u64())
            .ok_or_else(|| "Não consegui começar a gravar".into())
    }
    /// Junta o que terminou em segundo plano e conta como anda o trabalho.
    pub fn anda(&mut self, trabalho: u64) -> Json {
        self.junta();
        self.s.jobs.iter().find(|j| j.id == trabalho).map_or(Json::Null, f::Job::to_json)
    }
    /// Rastreio, transcricao e estabilizacao terminam fora: o resultado entra no projeto aqui.
    pub fn junta(&mut self) -> bool {
        let antes = self.s.revision;
        f::masks::poll(&mut self.s);
        f::transcript::poll(&mut self.s);
        f::stabilizer::poll(&mut self.s);
        f::scene_detect::poll(&mut self.s);
        self.s.revision != antes
    }
    pub fn para(&mut self, trabalho: u64) {
        let _ = self.manda("jobs.cancel", json!({ "job": trabalho }));
    }
}

impl Retrato {
    /// Um quadro pronto para a tela, em RGBA.
    pub fn quadro(&self, quadro: i64, escala: f32) -> Option<(u32, u32, Vec<u8>)> {
        let q = self.projeto.sequence(self.seq)?;
        let o = f::render::RenderOptions {
            scale: escala,
            captions: true,
            ..Default::default()
        };
        f::render::try_monitor_rgba8(
            &self.projeto,
            self.seq,
            q.settings.frame_rate.tick_of(quadro.max(0)),
            o,
            &*self.fonte,
        )
        .map(|(w, h, v)| (w as u32, h as u32, v))
    }
    pub fn amostras(&self) -> u32 {
        self.projeto.sequence(self.seq).map_or(48000, |q| q.settings.sample_rate)
    }
    /// `n` amostras de som a partir de `de`, esquerda e direita intercaladas.
    pub fn som(&self, de: i64, n: usize) -> Vec<f32> {
        let Some(q) = self.projeto.sequence(self.seq) else {
            return vec![0.0; n * 2];
        };
        let b = f::render::audio::mix_sequence(&self.projeto, q, de, n, &*self.fonte);
        let e = &b.channels[0];
        let d = b.channels.get(1).unwrap_or(e);
        e.iter().zip(d).flat_map(|(a, b)| [*a, *b]).collect()
    }
    /// Miniaturas de uma midia, em JPEG, com `alto` pontos de altura.
    pub fn tira(&self, midia: u64, segundos: &[f64], alto: u32) -> Vec<Vec<u8>> {
        let id = ItemId(midia);
        let Some((_, h)) = f::render::source_size(&self.projeto, id) else {
            return vec![];
        };
        let escala = alto as f32 / h.max(1) as f32;
        segundos
            .iter()
            .filter_map(|s| f::render::render_item(&self.projeto, id, Tick::from_seconds_f64(*s), escala, &*self.fonte))
            .filter_map(|i| jpeg(i.w as u32, i.h as u32, &i.over_black_rgba8(), 72))
            .collect()
    }
    /// O desenho do som: um valor de 0 a 255 para cada pedacinho, `por_segundo` por segundo.
    pub fn onda(&self, midia: u64, por_segundo: u32) -> Vec<u8> {
        use f::render::SourceProvider;
        let Some(fonte) = self.fonte.source(ItemId(midia)) else {
            return vec![];
        };
        let Some(a) = fonte.audio_info().cloned() else { return vec![] };
        let (sr, dura) = (a.sample_rate.max(8000), fonte.info().duration.seconds().min(6.0 * 3600.0));
        let passo = (sr / por_segundo.max(1)).max(1) as usize;
        let (total, bloco) = ((dura * f64::from(sr)) as i64, passo * por_segundo as usize * 4);
        let mut v = Vec::with_capacity((dura * f64::from(por_segundo)) as usize + 1);
        let mut de = 0;
        while de < total {
            let Ok(b) = fonte.audio(de, bloco.min((total - de) as usize), sr) else {
                break;
            };
            let n = b.channels.first().map_or(0, Vec::len);
            if n == 0 {
                break;
            }
            for i in (0..n).step_by(passo) {
                let pico = b
                    .channels
                    .iter()
                    .flat_map(|c| &c[i..(i + passo).min(c.len())])
                    .fold(0f32, |m, x| m.max(x.abs()));
                // Em escala de ouvido: metade da altura e perto de menos 18 dB, e a fala aparece.
                v.push((pico.min(1.0).powf(0.6) * 255.0) as u8);
            }
            de += bloco as i64;
        }
        v
    }
}

pub fn jpeg(w: u32, h: u32, rgba: &[u8], qualidade: u8) -> Option<Vec<u8>> {
    let rgb: Vec<u8> = rgba.chunks_exact(4).flat_map(|p| [p[0], p[1], p[2]]).collect();
    let mut b = vec![];
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut b, qualidade)
        .encode(&rgb, w, h, image::ExtendedColorType::Rgb8)
        .ok()?;
    Some(b)
}
fn nome_de(a: &Path) -> String {
    a.file_name().map_or("Vídeo".into(), |n| {
        n.to_string_lossy().trim_end_matches(".json").trim_end_matches(".video").to_string()
    })
}
fn tipo_da_midia(m: &f::project::MediaClip) -> &'static str {
    use filmcraft_media::MediaKind;
    if matches!(m.media, MediaRef::Generator(_)) {
        return "cor";
    }
    match (m.info.kind, &m.info.video) {
        (MediaKind::Still, _) => "foto",
        (_, None) => "som",
        _ => "video",
    }
}
fn fixo(e: &EffectInstance) -> bool {
    find_effect(&e.effect).is_none_or(|d| d.intrinsic)
}
fn numero(i: &TrackItem, efeito: &str, param: &str) -> Option<f64> {
    match i.effects.iter().find(|e| e.effect == efeito)?.params.get(param)?.value {
        ParamValue::Float(x) => Some(x),
        _ => None,
    }
}
fn cor(c: &[f32; 4]) -> String {
    let b = |x: f32| (x.clamp(0.0, 1.0) * 255.0).round() as u8;
    if c[3] >= 0.999 {
        format!("#{:02x}{:02x}{:02x}", b(c[0]), b(c[1]), b(c[2]))
    } else {
        format!("#{:02x}{:02x}{:02x}{:02x}", b(c[0]), b(c[1]), b(c[2]), b(c[3]))
    }
}
fn valor(v: &ParamValue) -> Json {
    match v {
        ParamValue::Float(x) => json!(x),
        ParamValue::Vec2(p) => json!([p.x, p.y]),
        ParamValue::Color(c) => json!(cor(c)),
        ParamValue::Bool(b) => json!(b),
        ParamValue::Choice(n) => json!(n),
        ParamValue::Text(t) => json!(t),
        ParamValue::Curve(c) => json!(c),
        ParamValue::Path(_) => Json::Null,
    }
}
fn especie(k: &ParamKind) -> Json {
    match k {
        ParamKind::Float {
            soft_min,
            soft_max,
            unit,
            decimals,
            ..
        } => json!({ "t": "numero", "de": soft_min, "ate": soft_max, "un": unit, "casas": decimals }),
        ParamKind::Angle => json!({ "t": "numero", "de": -180, "ate": 180, "un": "°", "casas": 1 }),
        ParamKind::Point => json!({ "t": "ponto" }),
        ParamKind::Color => json!({ "t": "cor" }),
        ParamKind::Bool => json!({ "t": "liga" }),
        ParamKind::Choice(v) => json!({ "t": "escolha", "opcoes": v }),
        ParamKind::Text => json!({ "t": "texto" }),
        ParamKind::Curve { .. } => json!({ "t": "curva" }),
        ParamKind::Wheel => json!({ "t": "roda" }),
        ParamKind::Path => json!({ "t": "caminho" }),
    }
}
/// Troca `{"q": n}` e `{"s": x}` pelo tempo do motor.
fn tempos(p: Json, taxa: f::time::FrameRate) -> Json {
    match p {
        Json::Object(o) => {
            if o.len() == 1 {
                if let Some(q) = o.get("q").and_then(Json::as_f64) {
                    return json!(taxa.tick_of(q.round() as i64).0);
                }
                if let Some(s) = o.get("s").and_then(Json::as_f64) {
                    return json!(taxa.snap_nearest(Tick::from_seconds_f64(s)).0);
                }
            }
            Json::Object(o.into_iter().map(|(k, v)| (k, tempos(v, taxa))).collect())
        }
        Json::Array(v) => Json::Array(v.into_iter().map(|x| tempos(x, taxa)).collect()),
        x => x,
    }
}
/// Um passo pode usar a resposta de outro: `"$0.clip"` e o `clip` que o primeiro devolveu.
fn liga(p: Json, antes: &[Json]) -> Json {
    match p {
        Json::String(t) if t.starts_with('$') => {
            let mut k = t[1..].split('.');
            let de = k.next().and_then(|n| n.parse::<usize>().ok()).and_then(|n| antes.get(n));
            de.map(|r| k.fold(r.clone(), |x, c| c.parse::<usize>().map_or_else(|_| x[c].clone(), |n| x[n].clone())))
                .unwrap_or(Json::String(t))
        }
        Json::Object(o) => Json::Object(o.into_iter().map(|(k, v)| (k, liga(v, antes))).collect()),
        Json::Array(v) => Json::Array(v.into_iter().map(|x| liga(x, antes)).collect()),
        x => x,
    }
}
