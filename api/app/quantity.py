"""Kubernetes resource quantity parsing (CPU in cores, memory in bytes)."""

_BIN = {"Ki": 1024, "Mi": 1024**2, "Gi": 1024**3, "Ti": 1024**4, "Pi": 1024**5, "Ei": 1024**6}
_DEC = {"n": 1e-9, "u": 1e-6, "m": 1e-3, "k": 1e3, "K": 1e3, "M": 1e6, "G": 1e9, "T": 1e12, "P": 1e15, "E": 1e18}


def _parse(q) -> float:
    if q is None:
        return 0.0
    if isinstance(q, (int, float)):
        return float(q)
    s = str(q).strip()
    if not s:
        return 0.0
    for suf, mul in _BIN.items():
        if s.endswith(suf):
            return float(s[: -len(suf)]) * mul
    if s[-1] in _DEC and not s[-1].isdigit():
        try:
            return float(s[:-1]) * _DEC[s[-1]]
        except ValueError:
            pass
    return float(s)


def cpu_cores(q) -> float:
    return _parse(q)


def mem_bytes(q) -> float:
    return _parse(q)
