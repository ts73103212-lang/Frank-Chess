import bl, numpy as np
def base(pan, M, b=-4):
    pan.hills(M, b, ((5200, 260, .4), (2600, 120, 2.0)))
    bl.mesh('ground', [tuple(pan.pol(a, 3000, b)) for a in range(-95, 96, 10)] + [(60, -10, b), (-60, -10, b)], [tuple(range(22))], M['street'], 'far')
    pan.city(M, 60, 700, 500, b, trees=60)
def portici(pan, M): base(pan, M)
def torri(pan, M): base(pan, M)
def cima(pan, M): base(pan, M, -40)
