"""Ensayo acotado al dataset ficticio. No tiene acceso a la referencia."""
import os

from core import READY, Conflict, Rejected, body_of, commit, endpoint, fetch, guarded, is_admin, log_change


@endpoint
def handler(route, event, claims):
    if route != "POST /demo":
        raise Rejected("Ruta no encontrada.", 404)
    if not is_admin(claims):
        raise Rejected("Solo un administrador puede ejecutar el ensayo.", 403)
    if body_of(event):
        raise Rejected("El ensayo no acepta parámetros.")
    ops = os.environ["OPS_TABLE"]
    first, second = "NAV-0001", "NAV-0013"
    one, two = fetch(ops, first), fetch(ops, second)
    if not all(row and row.get("estado_entrega") == {"S": READY} for row in (one, two)):
        raise Conflict("El ensayo requiere NAV-0001 y NAV-0013 listos para envío. Verifica su integridad y estado.")
    if one.get("regalo") == {"S": "Carbón"}:
        raise Conflict("El regalo de NAV-0001 ya es carbón. Revisa primero la integridad.")
    modified = {**one, "regalo": {"S": "Carbón"}}
    commit(guarded("Put", ops, first, one, modified), guarded("Delete", ops, second, two))
    log_change("sabotaje_simulado", first, one, modified, tabla="operativa")
    log_change("sabotaje_simulado", second, two, None, tabla="operativa")
    return {"ok": True}
