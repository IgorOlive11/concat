// Fundos animados: Paper Shaders (Apache 2.0) nas cores do tema.
// A biblioteca ja para sozinha com a aba escondida ou fora da tela. Aqui entram so as escolhas do Concat.
import { ShaderMount, ShaderFitOptions, getShaderColorFromString as cor, getShaderNoiseTexture as ruido, defaultObjectSizing as OBJ, defaultPatternSizing as PAD,
  ditheringFragmentShader, DitheringShapes, DitheringTypes, grainGradientFragmentShader, GrainGradientShapes, godRaysFragmentShader, warpFragmentShader, WarpPatterns, neuroNoiseFragmentShader } from '@paper-design/shaders';

const medida = (base, extra = {}) => { const m = { ...base, ...extra }; return { u_fit: ShaderFitOptions[m.fit], u_scale: m.scale, u_rotation: m.rotation, u_offsetX: m.offsetX, u_offsetY: m.offsetY, u_originX: m.originX, u_originY: m.originY, u_worldWidth: m.worldWidth, u_worldHeight: m.worldHeight }; };
// `forca` mistura a cor com o fundo: formas cheias (Onda, Gota, Planeta) ficam fracas para o texto continuar legivel.
const mistura = (a, b, f) => { const n = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map((i) => Math.round(n(b, i) + (n(a, i) - n(b, i)) * f).toString(16).padStart(2, '0')).join(''); };
const pixel = (forma, tipo, tamanho, base, extra, forca = 1) => ({ shader: ditheringFragmentShader, familia: 'pixel', dados: (t) => ({ u_colorBack: cor(t.fundo), u_colorFront: cor(mistura(t.cor, t.fundo, forca)), u_shape: DitheringShapes[forma], u_type: DitheringTypes[tipo], u_pxSize: tamanho, ...medida(base, extra) }) });

export const FUNDOS = {
  Pixel: pixel('warp', '4x4', 3, PAD, { scale: 1.1 }),
  'Pixel fino': pixel('warp', '8x8', 2, PAD, { scale: 1.5 }),
  Nuvem: pixel('simplex', '8x8', 3, PAD, { scale: 1.6 }, .55),
  Onda: pixel('wave', '8x8', 2, PAD, { scale: 1, offsetY: -.18 }, .5),
  Gota: pixel('ripple', '4x4', 3, OBJ, { fit: 'cover', scale: 1.1, offsetX: .22 }, .4),
  Redemoinho: pixel('swirl', '8x8', 3, OBJ, { fit: 'cover', scale: 1.2, offsetX: .2 }, .75),
  Planeta: pixel('sphere', '4x4', 3, OBJ, { scale: 1.25, offsetX: .3, offsetY: .12 }, .5),
  Estática: pixel('warp', 'random', 2, PAD, { scale: 1.4 }),
  Grão: { shader: grainGradientFragmentShader, ruido: true, dados: (t) => ({ u_colorBack: cor(t.fundo), u_colors: [t.meio, t.cor, t.cor2].map(cor), u_colorsCount: 3, u_softness: .55, u_intensity: .35, u_noise: .32, u_shape: GrainGradientShapes.corners, ...medida(OBJ, { scale: 1.1, fit: 'cover' }) }) },
  Raios: { shader: godRaysFragmentShader, ruido: true, dados: (t) => ({ u_colorBloom: cor(t.cor), u_colorBack: cor(t.fundo), u_colors: [t.cor + 'cc', t.cor2 + '99', t.cor + '88'].map(cor), u_colorsCount: 3, u_density: .3, u_spotty: .25, u_midIntensity: .3, u_midSize: .15, u_intensity: .75, u_bloom: .35, ...medida(OBJ, { offsetX: .55, offsetY: -.6, fit: 'cover' }) }) },
  Seda: { shader: warpFragmentShader, ruido: true, dados: (t) => ({ u_colors: [t.fundo, t.meio, t.fundo, t.cor, t.fundo, t.cor2].map(cor), u_colorsCount: 6, u_proportion: .42, u_softness: 1, u_distortion: .22, u_swirl: .75, u_swirlIterations: 9, u_shapeScale: .12, u_shape: WarpPatterns.edge, ...medida(PAD, { scale: 1.2 }) }) },
  Malha: { shader: neuroNoiseFragmentShader, dados: (t) => ({ u_colorFront: cor(t.claro), u_colorMid: cor(t.cor), u_colorBack: cor(t.fundo), u_brightness: .05, u_contrast: .32, ...medida(PAD, { scale: 1.3 }) }) }
};

/** Liga um fundo dentro de `alvo`. Devolve { muda(tema), move(sim), tira() }. Sem placa de video, fica a cor lisa. */
export function ligaFundo(alvo, nome, tema, movendo) {
  const f = FUNDOS[nome] || FUNDOS.Pixel; let m = null, vivo = true, t = tema, anda = movendo;
  const figura = f.ruido ? ruido() : null; const dados = () => ({ ...f.dados(t), ...(figura ? { u_noiseTexture: figura } : {}) });
  const abre = () => { if (!vivo) return; try { m = new ShaderMount(alvo, f.shader, dados(), { alpha: false, powerPreference: 'low-power' }, anda ? .35 : 0, 41000, 1, 1280 * 800); } catch { m = null; } };
  // A textura de ruido e uma imagem: montar antes de ela carregar deixa o fundo vazio.
  if (figura && !figura.complete) figura.addEventListener('load', abre, { once: true }); else abre();
  return { muda: (n) => { t = n; m?.setUniforms(dados()); }, move: (sim) => { anda = sim; m?.setSpeed(sim ? .35 : 0); }, tira: () => { vivo = false; m?.dispose(); } };
}
