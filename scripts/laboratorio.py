"""Simulador exclusivo del servidor de ensayo Moto. Nunca se empaqueta con Lambda."""
from core import (ID, READY, Conflict, Rejected, body_of, commit, endpoint,
                  fetch, guarded, is_admin, scan, tables)


@endpoint
def handler(route, event, claims):
    ops, ref = tables()
    if (route != "POST /lab" or not is_admin(claims)
            or (ops, ref) != ("local-santashield-ops", "local-santashield-ref")):
        raise Rejected("Disponible solo en el laboratorio local.", 403)
    body = body_of(event)
    mode, count = body.get("mode"), body.get("count")
    if (set(body) != {"mode", "count"} or mode not in ("modify", "missing", "mixed")
            or type(count) is not int or not (2 if mode == "mixed" else 1) <= count <= 10):
        raise Rejected("Selecciona un escenario y una cantidad válida.")
    # Distribuir el ensayo por distintas ramas entre los envíos disponibles.
    candidates = sorted(row[ID]["S"] for row in scan(ops)
                        if row.get("estado_entrega") == {"S": READY}
                        and row.get("regalo") != {"S": "Carbón"})
    if len(candidates) < count:
        raise Conflict("No hay suficientes pedidos listos para este ensayo.")
    ids = [candidates[i * len(candidates) // count] for i in range(count)]
    changes = []
    for i, code in enumerate(ids):
        before = fetch(ops, code)
        if not before or before != fetch(ref, code):
            raise Conflict("Hay diferencias previas. Verifica y restaura antes de continuar.")
        changes.append(guarded("ConditionCheck", ref, code, before))
        if mode == "missing" or (mode == "mixed" and i % 2):
            changes.append(guarded("Delete", ops, code, before))
        else:
            changes.append(guarded("Put", ops, code, before, {**before, "regalo": {"S": "Carbón"}}))
    commit(*changes)
    return {"ids": ids}
