#!/usr/bin/env python3
"""Gera o icone e o letreiro do Concat. A fonte da marca e este arquivo: nao edite os SVG a mao.
Uso: python3 marca/gerar.py  (pede playwright e Pillow)"""
from io import BytesIO
from pathlib import Path
AQUI = Path(__file__).parent
TINTA, PAPEL, ACIDO = '#14141f', '#ffffff', '#f5ec1e'
CANTO = 'M0 0H64V50L50 64H0Z'

def svg(caixa, dentro, extra=''): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{caixa}"{extra}>{dentro}</svg>\n'

# 32 px ou mais: contorno do gato, olhos de terminal
GRANDE = (f'<path d="{CANTO}" fill="{TINTA}"/><path d="M10 9 23 23H41L54 9V44L43 55H21L10 44Z" fill="none" stroke="{PAPEL}" stroke-width="5.5"/>'
          f'<path d="M20.5 31 27 36.5 20.5 42M33 42H44" fill="none" stroke="{ACIDO}" stroke-width="4.6"/>')
# 16 a 24 px: grade de 16, traco de 2 px inteiros, sem meio pixel
PEQUENO = (f'<path d="M0 0H16V13L13 16H0Z" fill="{TINTA}"/><path d="M1 1H3L6 4H10L13 1H15V11L12 14H4L1 11ZM3 4V10L5 12H11L13 10V4L11 6H5Z" fill="{PAPEL}" fill-rule="evenodd"/>'
           f'<path d="M4 7H6V8H7V9H6V10H4V9H5V8H4ZM8 9H11V10H8Z" fill="{ACIDO}"/>')
# uma cor so, para bandeja do Windows, impressao e tema de alto contraste
MONO = ('<path d="M10 9 23 23H41L54 9V44L43 55H21L10 44Z" fill="none" stroke="currentColor" stroke-width="5.5"/>'
        '<path d="M20.5 31 27 36.5 20.5 42M33 42H44" fill="none" stroke="currentColor" stroke-width="4.6"/>')

# letreiro: letras modulares de canto cortado. O "a" e o gato do icone, com a haste reta do "a"
C, O, N = 'M48 36.5H18L6.5 48V74L18 85.5H48', 'M18 36.5H37L48.5 48V74L37 85.5H18L6.5 74V48Z', 'M6.5 92V36.5H37L48.5 48V92'
A, T = 'M6.5 36.5H52.5V85.5H18L6.5 74Z', 'M14.5 16V74L26 85.5H46M0 36.5H42'
ORELHAS = '<path d="M0 31V9L19 31ZM59 31V9L40 31Z" fill="currentColor" stroke="none"/>'
OLHOS = '<path d="M17.5 50.5 25.5 57.5 17.5 64.5M30 65H42" stroke="{c}" stroke-width="6"/>'
def letreiro(olho): 
    x, p = 0, ''
    for d, l in ((C, 62), (O, 64), (N, 64), (C, 58)): p += f'<path d="{d}" transform="translate({x} 0)"/>'; x += l
    p += f'<g transform="translate({x} 0)"><path d="{A}"/>{ORELHAS}{OLHOS.format(c=olho)}</g><path d="{T}" transform="translate({x + 66} 0)"/>'
    return svg('0 0 360 98', p, ' fill="none" stroke="currentColor" stroke-width="13" role="img" aria-label="Concat"')

SAIDA = {'icone.svg': svg('0 0 64 64', GRANDE), 'icone-16.svg': svg('0 0 16 16', PEQUENO), 'icone-mono.svg': svg('0 0 64 64', MONO), 'letreiro.svg': letreiro(ACIDO).replace('currentColor', '#ffffff'), 'letreiro-claro.svg': letreiro('#5c5ce6').replace('currentColor', '#14151d'), 'letreiro-mono.svg': letreiro('currentColor')}

if __name__ == '__main__':
    for nome, texto in SAIDA.items(): (AQUI / nome).write_text(texto)
    from PIL import Image
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        n = p.chromium.launch(); pg = n.new_page(viewport={'width': 1024, 'height': 1024}); imgs = {}
        for t in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
            pg.set_content(f'<body style="margin:0;background:transparent"><div style="width:{t}px;height:{t}px">{SAIDA["icone-16.svg" if t < 32 else "icone.svg"]}</div>')
            imgs[t] = Image.open(BytesIO(pg.screenshot(clip=dict(x=0, y=0, width=t, height=t), omit_background=True))); imgs[t].save(AQUI / f'icone-{t}.png')
        imgs[256].save(AQUI / 'icone.ico', sizes=[(t, t) for t in (16, 24, 32, 48, 64, 128, 256)], append_images=[imgs[t] for t in (16, 24, 32, 48, 64, 128)])
        L = lambda k, w: f'<div style="width:{w}px">{SAIDA[k]}</div>'; I = lambda k, w: f'<div style="width:{w}px;height:{w}px">{SAIDA[k]}</div>'
        faixa = lambda f, c, l: f'<div style="background:{f};color:{c};padding:46px 60px;display:flex;align-items:center;gap:56px">{L(l, 520)}{I("icone.svg", 150)}{I("icone.svg", 64)}{I("icone.svg", 32)}{I("icone-16.svg", 24)}{I("icone-16.svg", 16)}{I("icone-mono.svg", 64)}{L("letreiro-mono.svg", 130)}</div>'
        pg.set_viewport_size({'width': 1500, 'height': 800}); pg.set_content('<body style="margin:0">' + faixa('#07070e', '#fff', 'letreiro.svg') + faixa('#f1f1f8', '#14141f', 'letreiro-claro.svg') + faixa('#5c5ce6', '#fff', 'letreiro.svg') + f'<div style="background:#07070e;padding:30px 60px"><div style="width:16px;height:16px;zoom:12;image-rendering:pixelated">{SAIDA["icone-16.svg"]}</div></div>'); pg.screenshot(path=str(AQUI / 'prancha.png'), full_page=True); n.close()
