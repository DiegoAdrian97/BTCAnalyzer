"""Estadistica chica que repetian los medir_*.py: z de una proporcion y correlacion de Pearson (funciones puras)."""
import math

from aprendizaje import wilson  # noqa: F401  (se reexporta: intervalo de Wilson del 95%, en %)


def z_prop(ok, n, ne=None, esp=0.5):
    """z de la proporcion ok/n contra lo esperado (esp), con el error calculado sobre los casos efectivos ne (None = n).
    Con n = 0 da 0.0."""
    if not n:
        return 0.0
    return (ok / n - esp) / math.sqrt(0.25 / (n if ne is None else ne))


def pearson(xs, ys):
    """Correlacion de Pearson de dos listas del mismo largo. None si no hay datos o alguna no varia."""
    n = len(xs)
    if not n:
        return None
    mx, my = sum(xs) / n, sum(ys) / n
    sx = math.sqrt(sum((a - mx) ** 2 for a in xs))
    sy = math.sqrt(sum((b - my) ** 2 for b in ys))
    if not sx or not sy:
        return None
    return sum((a - mx) * (b - my) for a, b in zip(xs, ys)) / (sx * sy)
