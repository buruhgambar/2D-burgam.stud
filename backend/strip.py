"""Metode strip hingga: tegangan tekuk elastis penampang dinding tipis (tumpuan sederhana, m = 1)."""
import math

import numpy as np

GX = [(-0.8611363115940526, 0.3478548451374538), (-0.3399810435848563, 0.6521451548625461),
      (0.3399810435848563, 0.6521451548625461), (0.8611363115940526, 0.3478548451374538)]


def _elemen(b, t, s1, s2, a, E, nu):
    """Matriks elastik dan geometrik strip lokal, urutan dof u1 v1 w1 q1 u2 v2 w2 q2."""
    k = math.pi / a
    G = E / 2 / (1 + nu)
    Dm = E * t / (1 - nu**2) * np.array([[1, nu], [nu, 1]])
    Db = E * t**3 / 12 / (1 - nu**2) * np.array([[1, nu], [nu, 1]])
    K, Kg = np.zeros((8, 8)), np.zeros((8, 8))
    for g, w in GX:
        z = (g + 1) / 2
        W = w * b / 2 * a / 2
        n, dn = np.array([1 - z, z]), np.array([-1, 1]) / b
        H = np.array([1 - 3 * z**2 + 2 * z**3, b * (z - 2 * z**2 + z**3), 3 * z**2 - 2 * z**3, b * (z**3 - z**2)])
        dH = np.array([-6 * z + 6 * z**2, b * (1 - 4 * z + 3 * z**2), 6 * z - 6 * z**2, b * (3 * z**2 - 2 * z)]) / b
        ddH = np.array([-6 + 12 * z, b * (-4 + 6 * z), 6 - 12 * z, b * (6 * z - 2)]) / b**2
        U, V, Q = np.zeros(8), np.zeros(8), np.zeros(8)
        dU, dV, dQ, ddQ = np.zeros(8), np.zeros(8), np.zeros(8), np.zeros(8)
        U[[0, 4]], dU[[0, 4]] = n, dn
        V[[1, 5]], dV[[1, 5]] = n, dn
        Q[[2, 3, 6, 7]], dQ[[2, 3, 6, 7]], ddQ[[2, 3, 6, 7]] = H, dH, ddH
        B = np.array([dU, -k * V])
        gm = k * U + dV
        K += W * (B.T @ Dm @ B + G * t * np.outer(gm, gm))
        C = np.array([-ddQ, k * k * Q])
        K += W * (C.T @ Db @ C + G * t**3 / 12 * 4 * k * k * np.outer(dQ, dQ))
        s = s1 + (s2 - s1) * z
        Kg += W * t * s * k * k * (np.outer(U, U) + np.outer(V, V) + np.outer(Q, Q))
    return K, Kg


def faktor_tekuk(xy, t, teg, a, E=200000.0, nu=0.3, tahan=()):
    """Pengali tekuk terkecil; teg = tegangan acuan (tekan +) tiap titik pada satu rangkaian pelat."""
    n = len(xy)
    K, Kg = np.zeros((4 * n, 4 * n)), np.zeros((4 * n, 4 * n))
    for i in range(n - 1):
        d = xy[i + 1] - xy[i]
        b = float(np.hypot(*d))
        c, s = d / b
        k, g = _elemen(b, t, teg[i], teg[i + 1], a, E, nu)
        q = np.array([[c, 0, s, 0], [0, 1, 0, 0], [-s, 0, c, 0], [0, 0, 0, 1]])
        T = np.zeros((8, 8))
        T[:4, :4] = T[4:, 4:] = q
        j = slice(4 * i, 4 * i + 8)
        K[j, j] += T.T @ k @ T
        Kg[j, j] += T.T @ g @ T
    if len(tahan):                          # derajat kebebasan yang ditahan (4 per titik: x, z, y, putar)
        b = np.setdiff1d(np.arange(4 * n), tahan)
        K, Kg = K[np.ix_(b, b)], Kg[np.ix_(b, b)]
    L = np.linalg.inv(np.linalg.cholesky(K))
    w = np.linalg.eigvalsh(L @ Kg @ L.T)[-1]
    return 1 / w if w > 0 else np.inf


def bagi(titik, n):
    """Bagi setiap sisi rangkaian menjadi n strip."""
    p = [np.array(titik[0], float)]
    for a, b in zip(titik, titik[1:]):
        a, b = np.array(a, float), np.array(b, float)
        p += [a + (b - a) * k / n for k in range(1, n + 1)]
    return np.array(p)
