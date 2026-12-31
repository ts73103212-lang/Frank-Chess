"""大聖堂の絵の13びき: 種・毛・顔つき。左から右へ。主なキャラクターには似せない。"""
import numpy as np
from cena_teste import fbm3, hexc, mix, ss


def manto(base, chiaro=None, scuro=None, maschera=None, barba=None, corto=.012, guance=.022, orecchio=.018, lista=0., barbone=0., ciglia=0., collo=.03, strisce=None, macchia=None, sopra=1.):
    """毛の色と長さ。maschera: 鼻づらの色 / barba: ひげの色と長さ(barbone、口より上は sopra 倍) / lista: 額の白い筋の幅 / ciglia: まゆ毛"""
    def f(v, near):
        x, y, z = v.T; ax = np.abs(x); q = fbm3(v.astype(np.float32), 34., 3, 2.) - .5; c = np.broadcast_to(hexc(base), v.shape).copy()
        if scuro:
            c = mix(c, hexc(scuro), np.clip(ss(.03, .09, y + .06 * q) * .8 + near['orecchio'] * .75, 0, 1))
        if chiaro:
            c = mix(c, hexc(chiaro), ss(-.022, -.060, y + .05 * q) * ss(-.09, -.02, z))
        if strisce:
            s = ss(.35, .75, np.sin((ax * 1.3 + y * 1.0 - z * .7) * 150 + q * 7) * .5 + .5); c = mix(c, hexc(strisce), s * (1 - .8 * near['muso']) * .85)
        if macchia:
            c = mix(c, hexc(macchia), ss(.0, .02, x * 1.2 + y * .4 - .03 + .05 * q) * (1 - near['muso']))
        if maschera:
            c = mix(c, hexc(maschera), np.clip(near['muso'] * 1.1 + near['mento'], 0, 1) * ss(.05, .10, z))
        if lista:
            c = mix(c, hexc('#f1e7d2'), ss(lista + .006, lista - .004, ax + .02 * q) * ss(.02, .06, z))
        L = corto * (1 - .55 * near['muso']) + guance * ss(.05, -.04, z) * (1 - near['orecchio']) + orecchio * near['orecchio']
        if barba:
            b = np.clip(near['mento'] * 1.1 + near['muso'] * ss(-.024, -.040, y), 0, 1) * ss(.03, .07, z); c = mix(c, hexc(barba), np.clip(b * 1.3, 0, 1)); L = L + barbone * b * (1 + (sopra - 1) * ss(.35, .1, near['mento']))
        if ciglia:
            b = ss(.020, .006, np.abs(y - .052)) * ss(.03, .05, z) * ss(.006, .016, ax); c = mix(c, hexc(barba or base) * 1.05, b * .8); L = L + ciglia * b
        return c, L
    return f


O = (.040, .024, .064, .0185)
CENTRO = dict(muso=.126, largo=1.0, occhio=(.038, .024, .066, .0175), apre_occhi=.52, orecchie='giu', lungo=.235, apre=.004, onda=.34, ciocca=.0021, iride='#5a3a1a', palpebra='#8a6a4a', naso='#241a16',
              pelo=manto('#e6cfa2', chiaro='#f4e8cc', scuro='#b98a4e', corto=.014, guance=.034, orecchio=.060, collo=.06))
RAZZE = dict(
    s1=dict(muso=.120, labbra=.007, bocca=25, occhio=O, orecchie='giu', lungo=.165, apre_occhi=1.15, pelo=manto('#8a5530', chiaro='#d9b98a', scuro='#4a2a18', corto=.008, guance=.012, orecchio=.010)),
    s2=dict(gatto=True, occhio=(.041, .016, .062, .0225), iride='#a8a040', apre_occhi=1.2, largo=1.0, bocca=20, ciocca=.0018, pelo=manto('#9a7a54', chiaro='#e8dcc2', strisce='#3e2a1c', corto=.013, guance=.026, orecchio=.008)),
    s3=dict(muso=.112, occhio=O, orecchie='piega', apre_occhi=1.45, bocca=27, ciocca=.0021, onda=.26, alza=.42, pelo=manto('#8f8a82', chiaro='#cfc8b8', scuro='#5d5852', barba='#e9e2d2', barbone=.050, sopra=.12, ciglia=.034, corto=.020, guance=.030)),
    s4=dict(muso=.118, occhio=O, orecchie='piega', apre_occhi=.85, bocca=13, ciocca=.0022, onda=.30, alza=.46, pelo=manto('#cbbfa6', chiaro='#efe7d4', scuro='#a08c6c', barba='#f3ecdb', barbone=.058, sopra=.3, ciglia=.040, corto=.024, guance=.036)),
    s5=dict(muso=.134, largo=.90, occhio=(.036, .024, .062, .0165), orecchie='giu', lungo=.115, apre_occhi=.95, bocca=14, iride='#7a5a20', pelo=manto('#3a2a22', chiaro='#6a4a30', scuro='#1e1512', barba='#2a1e18', barbone=.030, corto=.010, guance=.018, orecchio=.012)),
    s6=dict(muso=.116, largo=.94, occhio=(.037, .022, .063, .0170), orecchie='giu', lungo=.225, apre=.004, apre_occhi=.05, onda=.36, ciocca=.0021, palpebra='#6a3a20', pelo=manto('#b5642e', chiaro='#e2b078', scuro='#7a3a1a', corto=.012, guance=.030, orecchio=.058)),
    d1=dict(gatto=True, occhio=(.041, .016, .062, .0225), iride='#6f8f4a', apre_occhi=1.15, bocca=14, ciocca=.0018, pelo=manto('#efe4cc', macchia='#c07a3a', corto=.013, guance=.028, orecchio=.008)),
    d2=dict(muso=.116, occhio=O, orecchie='giu', lungo=.180, bocca=30, apre_occhi=1.4, onda=.34, ciocca=.0022, pelo=manto('#7a4a2a', chiaro='#c99a62', scuro='#4c2a18', barba='#a8743e', barbone=.026, sopra=.1, corto=.016, guance=.034, orecchio=.046)),
    d3=dict(muso=.128, largo=.88, occhio=(.035, .024, .062, .0170), orecchie='giu', lungo=.200, apre_occhi=1.0, bocca=15, onda=.26, ciocca=.0020, pelo=manto('#c3a68a', chiaro='#ead9c0', scuro='#86654c', corto=.010, guance=.022, orecchio=.050)),
    d4=dict(muso=.108, labbra=.006, occhio=O, orecchie='giu', lungo=.105, apre=.010, apre_occhi=1.2, bocca=24, pelo=manto('#efe6d4', macchia='#6a3f22', corto=.008, guance=.012, orecchio=.010)),
    d5=dict(muso=.114, occhio=O, orecchie='piega', apre_occhi=1.05, bocca=20, onda=.32, ciocca=.0023, alza=.44, pelo=manto('#6e6a66', chiaro='#b8b0a0', scuro='#45413e', barba='#cfc6b4', barbone=.058, sopra=.12, ciglia=.036, corto=.024, guance=.040)),
    d6=dict(muso=.116, largo=1.06, labbra=.026, occhio=(.041, .020, .062, .0175), orecchie='giu', lungo=.180, apre_occhi=.85, bocca=16, palpebra='#5a3a28', pelo=manto('#b98a58', chiaro='#e6cda0', scuro='#8a5c34', barba='#eee3cb', barbone=.016, corto=.008, guance=.012, orecchio=.010)),
)
