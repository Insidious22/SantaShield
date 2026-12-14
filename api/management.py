"""Gestión autorizada. Solo esta función escribe en ambas tablas."""

import json
import os
import re
from datetime import date
from pathlib import Path

from core import (
    DELIVERED, EDITABLE, FIELDS, ID, READY, SENT, TEXT, Conflict, Rejected, active,
    batch, body_of, checked_id, commit, encode, endpoint, fetch, guarded, public,
    is_admin, scan, tables,
)


def integer(data, field, minimum, maximum):
    n = data.get(field)
    if isinstance(n, str) and re.fullmatch(r"[0-9]{1,10}", n):
        n = int(n)
    if type(n) is not int or not minimum <= n <= maximum:
        raise Rejected(f"{field.capitalize()} debe ser un entero entre {minimum} y {maximum}.")
    return n


def order_data(data, code, revision):
    if set(data) - set(FIELDS):
        raise Rejected("Hay campos desconocidos en el pedido.")
    if data.get(ID, code) != code:
        raise Rejected("El identificador no puede modificarse.")
    order = {ID: code, "revision": revision}
    for name in TEXT:
        value = data.get(name)
        limit = 200 if name == "regalo" else 100
        if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit or not value.isprintable():
            raise Rejected(f"Revisa el campo {name}. Debe contener entre 1 y {limit} caracteres.")
        order[name] = value.strip()
    order["edad"] = integer(data, "edad", 0, 120)
    order["cantidad"] = integer(data, "cantidad", 1, 999)
    try:
        day = date.fromisoformat(data.get("fecha_solicitud"))
    except (ValueError, TypeError):
        raise Rejected("Fecha de solicitud inválida.") from None
    if day.isoformat() != data["fecha_solicitud"]:
        raise Rejected("La fecha debe usar el formato AAAA-MM-DD.")
    order["fecha_solicitud"] = day.isoformat()
    order["estado_entrega"] = data.get("estado_entrega", "Pendiente")
    return order


def save(before, order):
    ops, ref = tables()
    code = order[ID]
    item = encode(order)
    commit(guarded("Put", ops, code, before, item), guarded("Put", ref, code, before, item))
    return {"order": order}


def create(data):
    code = checked_id(data.get(ID))
    order = order_data(data, code, 1)
    if order["estado_entrega"] not in EDITABLE:
        raise Rejected("El envío solo se puede realizar desde Despacho.")
    try:
        return save(None, order)
    except Conflict:
        raise Conflict("El código está en uso o ya fue cancelado. Usa otro.") from None


def edit_or_cancel(code, data, cancel=False):
    ops, ref = tables()
    revision = integer(data, "revision", 1, 2147483647)
    before = fetch(ref, code)
    if not active(before):
        raise Rejected("No existe una solicitud activa con ese código.", 404)
    old = public(before)
    if old["revision"] != revision:
        raise Conflict()
    if fetch(ops, code) != before:
        raise Conflict("Pedido retenido por diferencias. Ejecuta una verificación de integridad.")
    status = old["estado_entrega"]
    if cancel:
        if status not in EDITABLE:
            raise Conflict("No se puede cancelar un regalo que ya se envió.")
        marker = encode({ID: code, "revision": revision + 1, "cancelled": True})
        commit(guarded("Delete", ops, code, before), guarded("Put", ref, code, before, marker))
        return {"ok": True}

    order = order_data(data, code, revision + 1)
    if status == SENT:
        if order != {**old, "estado_entrega": DELIVERED, "revision": revision + 1}:
            raise Conflict("Después del envío solo se puede confirmar la entrega sin otros cambios.")
    elif status not in EDITABLE:
        raise Conflict("Un pedido entregado no se puede editar.")
    elif order["estado_entrega"] not in EDITABLE:
        raise Rejected("Primero realiza el envío desde Despacho.")
    return save(before, order)


def dispatch(ids):
    """Cada pedido es una transacción independiente. Los demás siguen su curso."""
    ops, ref = tables()
    result = {"sent": [], "held": [], "skipped": []}
    for code in ids:
        ref_item = fetch(ref, code)
        actual = fetch(ops, code)
        if not active(ref_item) and not actual:
            result["skipped"].append(code)
            continue
        if actual != ref_item or not active(ref_item):
            reason = "Registro ausente" if not actual else "Diferencia con la referencia"
            result["held"].append({"id": code, "reason": reason})
            continue
        order = public(ref_item)
        if order["estado_entrega"] != READY:
            result["skipped"].append(code)
            continue
        order["estado_entrega"] = SENT
        order["revision"] += 1
        try:
            save(ref_item, order)
            result["sent"].append(code)
        except Conflict:
            result["held"].append({"id": code, "reason": "Cambio concurrente. Vuelve a verificar."})
    return result


def reset_practice(event, claims):
    """Restablece exclusivamente el lote del ensayo, tras resolver los incidentes."""
    if not is_admin(claims) or os.getenv("PRACTICE_RESET") != "true":
        raise Rejected("El reinicio del ensayo no está habilitado para este usuario.", 403)
    if body_of(event) or event.get("rawQueryString") or event.get("queryStringParameters"):
        raise Rejected("El reinicio del ensayo no acepta parámetros.")
    ops, ref = tables()
    originals = json.loads(Path(__file__).with_name("practice.json").read_text(encoding="utf-8"))
    ids = ["NAV-0001", "NAV-0013", "NAV-0014"]
    writes = []
    for code in ids:
        before = fetch(ref, code)
        if not active(before):
            raise Conflict(f"{code} no tiene una referencia activa para el ensayo.")
        if fetch(ops, code) != before:
            raise Conflict(f"Primero recupera {code} en el panel de integridad.")
        revision = int(before["revision"]["N"]) + 1
        after = encode(order_data(originals[code], code, revision))
        for table in (ops, ref):
            writes.append(guarded("Put", table, code, before, after))
    # Una transacción para las seis escrituras evita reinicios parciales.
    commit(*writes)
    return {"ok": True, "reset": ids}


@endpoint
def handler(route, event, claims):
    if route == "GET /orders":
        ops, _ = tables()
        return {"orders": sorted((public(item) for item in scan(ops)), key=lambda order: order[ID])}
    if route == "POST /orders":
        return create(body_of(event))
    if route == "POST /dispatch":
        return dispatch(batch(event))
    if route == "POST /practice-reset":
        return reset_practice(event, claims)

    match = re.fullmatch(r"(PUT|DELETE) /orders/([^/]+)", route)
    if match:
        path = event.get("pathParameters") or {}
        code = checked_id(path.get("id", match[2]))
        return edit_or_cancel(code, body_of(event), cancel=match[1] == "DELETE")
    raise Rejected("Ruta no encontrada.", 404)
