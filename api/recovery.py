"""Auditoría y recuperación. La referencia es de solo lectura para esta Lambda."""

from core import (
    ID, ID_PATTERN, READY, Conflict, Rejected, active, batch, commit, endpoint,
    fetch, guarded, is_admin, log_change, public, scan, tables,
)
import merkle

TRIAL = ("NAV-0001", "NAV-0013", "NAV-0014")


def audit():
    ops, ref = tables()
    rows = {item[ID]["S"]: item for item in scan(ops)}
    reference = {item[ID]["S"]: item for item in scan(ref)}
    keys = rows.keys() | reference.keys()
    issues, ready = [], []
    matching = expected_count = 0
    for code in sorted(keys):
        current = rows.get(code)
        expected = reference.get(code)
        if not active(expected):
            if not current:
                continue  # Una cancelación autorizada queda fuera del lote.
            kind = "unexpected"
            expected = None
        else:
            expected_count += 1
            if expected["estado_entrega"] == {"S": READY}:
                ready.append(code)  # Incluye también los eliminados de la operativa.
            if current == expected:
                matching += 1
                continue
            kind = "modified" if current else "missing"

        fields = []
        if kind == "modified":
            fields = sorted(k for k in current.keys() | expected.keys() if current.get(k) != expected.get(k))
        issues.append({"id": code, "type": kind, "actual": public(current),
                       "expected": public(expected), "fields": fields})

    number = 1 + max((int(k[4:]) for k in keys if ID_PATTERN.fullmatch(k)), default=0)
    return {
        "total": len(rows), "expected": expected_count, "matching": matching,
        "issues": issues, "ready": ready,
        "nextId": f"NAV-{number:04d}" if number < 100000000 else None,
        # Evidencia compacta: dos raíces de Merkle sobre el mismo corte de datos.
        "merkle": merkle.summary(rows, reference, focus=TRIAL),
    }


def recover(ids):
    ops, ref = tables()
    result = {"repaired": [], "skipped": [], "conflicts": []}
    for code in ids:
        expected = fetch(ref, code)
        current = fetch(ops, code)
        if not active(expected) or current == expected:
            # Un registro sin respaldo necesita revisión humana. No borramos nada.
            result["skipped"].append(code)
            continue
        try:
            commit(guarded("ConditionCheck", ref, code, expected),
                   guarded("Put", ops, code, current, expected))
        except Conflict:
            result["conflicts"].append(code)
            continue
        # Comprobar la escritura con lectura consistente antes de darla por buena.
        verified = fetch(ops, code) == expected and fetch(ref, code) == expected
        result["repaired" if verified else "conflicts"].append(code)
        log_change("recuperacion", code, current, expected, tabla="operativa",
                   resultado="reparado" if verified else "conflicto")
    return result


@endpoint
def handler(route, event, claims):
    if route == "GET /audit":
        return audit()
    if route == "POST /recover":
        if not is_admin(claims):
            raise Rejected("Solo un administrador puede recuperar registros.", 403)
        return recover(batch(event))
    raise Rejected("Ruta no encontrada.", 404)
