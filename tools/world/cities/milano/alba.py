"""夜明けの屋上。屋上のてっぺんと同じ形を、朝の光で"""
import plan

K = plan.load('comune')
P = plan.load('plan')
T = plan.load('tetto')
G = 'alba'


def build(M, F, C):
    K.begin(M, G)
    T.cima(M, F, C, G, P.AY, 0, (P.TX, P.AY + P.GUGLIA[1] - P.F1), watt=0)


def far(pan, M, layer):
    plan.load('orizzonte').alba(pan, M)
