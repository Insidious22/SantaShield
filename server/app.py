"""SantaShield en Lightsail: web, API y PostgreSQL en una instancia.

Reutiliza la validación (api/management.py) y el árbol de Merkle (api/merkle.py)
ya probados. Cada grupo de rutas se conecta con su propio rol de PostgreSQL,
así que el mínimo privilegio lo hace cumplir la base de datos, no solo el código.

Variables de entorno: DB_HOST, DB_NAME, DB_PASS_<ROL>, COGNITO_REGION,
COGNITO_POOL, COGNITO_CLIENT, MONITOR_TOKEN, WEB_DIR, PRACTICE_RESET.
"""

import hmac
import json
import logging
import os
import sys
import time
from collections import defaultdict, deque
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path

import jwt
import psycopg
from fastapi import Depends, FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from psycopg.rows import dict_row

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))

import merkle  # noqa: E402
from core import (  # noqa: E402
    DELIVERED, EDITABLE, FIELDS, ID, READY, SENT, Conflict, Rejected, active,
    checked_id, encode, is_admin, public,
)
from management import integer, order_data  # noqa: E402

LOG = logging.getLogger("santashield")
TRIAL = ("NAV-0001", "NAV-0013", "NAV-0014")
ATTACK = ("NAV-0001", "NAV-0013")
app = FastAPI(title="SantaShield", docs_url=None, redoc_url=None, openapi_url=None)


# Base de datos -----------------------------------------------------------------

@contextmanager
def db(role):
    """Una transacción con el rol indicado. Commit al salir, rollback ante error."""
    with psycopg.connect(host=os.getenv("DB_HOST", "127.0.0.1"), dbname=os.getenv("DB_NAME", "santashield"),
                         user="santa_" + role, password=os.environ["DB_PASS_" + role.upper()],
                         row_factory=dict_row, connect_timeout=5) as conn:
        with conn.transaction():
            yield conn.cursor()


def typed(row, reference=False):
    """Fila plana de PostgreSQL al formato tipado que usan la auditoría y Merkle."""
    if row is None:
        return None
    if reference and row["cancelada"]:
        return encode({ID: row[ID], "revision": row["revision"], "cancelled": True})
    return encode({k: row[k] for k in FIELDS})


OPS_VIEW = "SELECT * FROM operativa.v_solicitud"
REF_VIEW = "SELECT * FROM referencia.v_solicitud"


def get(cur, view, code, lock=False):
    table = "operativa" if view is OPS_VIEW else "referencia"
    if lock:  # Bloquea la fila base para que nadie la cambie durante la transacción.
        cur.execute(f"SELECT 1 FROM {table}.solicitud WHERE id_solicitud = %s FOR UPDATE", (code,))
    cur.execute(view + " WHERE id_solicitud = %s", (code,))
    return typed(cur.fetchone(), reference=view is REF_VIEW)


def everything(cur, view):
    cur.execute(view)
    return {r[ID]: typed(r, reference=view is REF_VIEW) for r in cur.fetchall()}


def catalog_ids(cur, order):
    cur.execute("INSERT INTO catalogo.pais (nombre) VALUES (%s) ON CONFLICT (nombre) "
                "DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id", (order["pais"],))
    pais = cur.fetchone()["id"]
    cur.execute("INSERT INTO catalogo.ciudad (pais_id, nombre) VALUES (%s, %s) ON CONFLICT (pais_id, nombre) "
                "DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id", (pais, order["ciudad"]))
    ciudad = cur.fetchone()["id"]
    cur.execute("INSERT INTO catalogo.regalo (nombre) VALUES (%s) ON CONFLICT (nombre) "
                "DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id", (order["regalo"],))
    return ciudad, cur.fetchone()["id"]


COLUMNS = "nombre, apellido, edad, ciudad_id, regalo_id, cantidad, fecha_solicitud, estado_entrega, revision"


def write_both(cur, order):
    """Escritura autorizada: operativa y referencia en la misma transacción."""
    ciudad, regalo = catalog_ids(cur, order)
    values = (order[ID], order["nombre"], order["apellido"], order["edad"], ciudad, regalo,
              order["cantidad"], order["fecha_solicitud"], order["estado_entrega"], order["revision"])
    updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in COLUMNS.split(", "))
    cur.execute(f"INSERT INTO referencia.solicitud (id_solicitud, {COLUMNS}, cancelada) "
                f"VALUES ({', '.join(['%s'] * 10)}, false) ON CONFLICT (id_solicitud) "
                f"DO UPDATE SET {updates}, cancelada = false", values)
    cur.execute(f"INSERT INTO operativa.solicitud (id_solicitud, {COLUMNS}) "
                f"VALUES ({', '.join(['%s'] * 10)}) ON CONFLICT (id_solicitud) DO UPDATE SET {updates}", values)


# Reglas de negocio (mismo comportamiento que las Lambdas) -------------------------

def list_orders():
    with db("gestion") as cur:
        cur.execute(OPS_VIEW + " ORDER BY id_solicitud")
        return {"orders": [public(typed(r)) for r in cur.fetchall()]}


def create(data):
    code = checked_id(data.get(ID))
    order = order_data(data, code, 1)
    if order["estado_entrega"] not in EDITABLE:
        raise Rejected("El envío solo se puede realizar desde Despacho.")
    with db("gestion") as cur:
        cur.execute("SELECT 1 FROM referencia.solicitud WHERE id_solicitud = %s", (code,))
        if cur.fetchone():
            raise Conflict("El código está en uso o ya fue cancelado. Usa otro.")
        write_both(cur, order)
    return {"order": order}


def edit_or_cancel(code, data, cancel=False):
    revision = integer(data, "revision", 1, 2147483647)
    with db("gestion") as cur:
        before = get(cur, REF_VIEW, code, lock=True)
        if not active(before):
            raise Rejected("No existe una solicitud activa con ese código.", 404)
        old = public(before)
        if old["revision"] != revision:
            raise Conflict()
        if get(cur, OPS_VIEW, code, lock=True) != before:
            raise Conflict("Pedido retenido por diferencias. Ejecuta una verificación de integridad.")
        status = old["estado_entrega"]
        if cancel:
            if status not in EDITABLE:
                raise Conflict("No se puede cancelar un regalo que ya se envió.")
            cur.execute("DELETE FROM operativa.solicitud WHERE id_solicitud = %s", (code,))
            cur.execute("UPDATE referencia.solicitud SET cancelada = true, revision = revision + 1, "
                        "nombre = NULL, apellido = NULL, edad = NULL, ciudad_id = NULL, regalo_id = NULL, "
                        "cantidad = NULL, fecha_solicitud = NULL, estado_entrega = NULL "
                        "WHERE id_solicitud = %s", (code,))
            return {"ok": True}
        order = order_data(data, code, revision + 1)
        if status == SENT:
            if order != {**old, "estado_entrega": DELIVERED, "revision": revision + 1}:
                raise Conflict("Después del envío solo se puede confirmar la entrega sin otros cambios.")
        elif status not in EDITABLE:
            raise Conflict("Un pedido entregado no se puede editar.")
        elif order["estado_entrega"] not in EDITABLE:
            raise Rejected("Primero realiza el envío desde Despacho.")
        write_both(cur, order)
    return {"order": order}


def dispatch(ids):
    """Cada pedido es una transacción independiente. Los demás siguen su curso."""
    result = {"sent": [], "held": [], "skipped": []}
    for code in ids:
        with db("gestion") as cur:
            ref_item = get(cur, REF_VIEW, code, lock=True)
            actual = get(cur, OPS_VIEW, code, lock=True)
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
            write_both(cur, order)
            result["sent"].append(code)
    return result


def reset_practice():
    if os.getenv("PRACTICE_RESET") != "true":
        raise Rejected("El reinicio del ensayo no está habilitado.", 403)
    originals = json.loads((ROOT / "api" / "practice.json").read_text(encoding="utf-8"))
    with db("gestion") as cur:  # Una transacción para los tres: o todos o ninguno.
        for code in TRIAL:
            before = get(cur, REF_VIEW, code, lock=True)
            if not active(before):
                raise Conflict(f"{code} no tiene una referencia activa para el ensayo.")
            if get(cur, OPS_VIEW, code, lock=True) != before:
                raise Conflict(f"Primero recupera {code} en el panel de integridad.")
            revision = int(before["revision"]["N"]) + 1
            write_both(cur, order_data(originals[code], code, revision))
    return {"ok": True, "reset": list(TRIAL)}


def audit(role="recuperacion"):
    with db(role) as cur:
        rows = everything(cur, OPS_VIEW)
        reference = everything(cur, REF_VIEW)
    keys = rows.keys() | reference.keys()
    issues, ready = [], []
    matching = expected_count = 0
    for code in sorted(keys):
        current, expected = rows.get(code), reference.get(code)
        if not active(expected):
            if not current:
                continue
            kind, expected = "unexpected", None
        else:
            expected_count += 1
            if expected["estado_entrega"] == {"S": READY}:
                ready.append(code)
            if current == expected:
                matching += 1
                continue
            kind = "modified" if current else "missing"
        fields = []
        if kind == "modified":
            fields = sorted(k for k in current.keys() | expected.keys() if current.get(k) != expected.get(k))
        issues.append({"id": code, "type": kind, "actual": public(current),
                       "expected": public(expected), "fields": fields})
    number = 1 + max((int(k[4:]) for k in keys), default=0)
    return {"total": len(rows), "expected": expected_count, "matching": matching,
            "issues": issues, "ready": ready,
            "nextId": f"NAV-{number:04d}" if number < 100000000 else None,
            "merkle": merkle.summary(rows, reference, focus=TRIAL)}


def recover(ids):
    result = {"repaired": [], "skipped": [], "conflicts": []}
    for code in ids:
        with db("recuperacion") as cur:
            cur.execute("SELECT * FROM referencia.solicitud WHERE id_solicitud = %s", (code,))
            base = cur.fetchone()
            expected = get(cur, REF_VIEW, code)
            current = get(cur, OPS_VIEW, code, lock=True)
            if not active(expected) or current == expected:
                result["skipped"].append(code)  # Sin respaldo: revisión humana. No borramos.
                continue
            values = [base[c] for c in ["id_solicitud", *COLUMNS.split(", ")]]
            updates = ", ".join(f"{c} = EXCLUDED.{c}" for c in COLUMNS.split(", "))
            cur.execute(f"INSERT INTO operativa.solicitud (id_solicitud, {COLUMNS}) VALUES "
                        f"({', '.join(['%s'] * 10)}) ON CONFLICT (id_solicitud) DO UPDATE SET {updates}", values)
            verified = get(cur, OPS_VIEW, code) == expected
        result["repaired" if verified else "conflicts"].append(code)
        LOG.info(json.dumps({"evento": "recuperacion", "id": code, "resultado": verified}))
    return result


def simulate_attack():
    """Simula a un atacante con la credencial de ensayo: RLS solo le deja tocar dos IDs."""
    with db("ensayo") as cur:
        one, two = (get(cur, OPS_VIEW, code, lock=True) for code in ATTACK)
        if not all(row and row["estado_entrega"] == {"S": READY} for row in (one, two)):
            raise Conflict("El ensayo requiere NAV-0001 y NAV-0013 listos para envío. Verifica su integridad.")
        if one["regalo"] == {"S": "Carbón"}:
            raise Conflict("El regalo de NAV-0001 ya es carbón. Revisa primero la integridad.")
        cur.execute("SELECT id FROM catalogo.regalo WHERE nombre = 'Carbón'")
        coal = cur.fetchone()
        if not coal:
            raise Conflict("Falta el regalo Carbón en el catálogo.")
        cur.execute("UPDATE operativa.solicitud SET regalo_id = %s WHERE id_solicitud = %s", (coal["id"], ATTACK[0]))
        cur.execute("DELETE FROM operativa.solicitud WHERE id_solicitud = %s", (ATTACK[1],))
    return {"ok": True}


# HTTP --------------------------------------------------------------------------

@lru_cache(maxsize=1)
def jwks():
    region, pool = os.environ["COGNITO_REGION"], os.environ["COGNITO_POOL"]
    return jwt.PyJWKClient(f"https://cognito-idp.{region}.amazonaws.com/{pool}/.well-known/jwks.json")


def claims(request: Request):
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise Rejected("Inicia sesión para continuar.", 401)
    token = header[7:]
    region, pool = os.environ["COGNITO_REGION"], os.environ["COGNITO_POOL"]
    try:
        key = jwks().get_signing_key_from_jwt(token).key
        data = jwt.decode(token, key, algorithms=["RS256"],
                          issuer=f"https://cognito-idp.{region}.amazonaws.com/{pool}",
                          options={"require": ["exp", "iss", "sub", "client_id", "token_use"]})
    except jwt.PyJWTError:
        raise Rejected("Tu sesión venció. Vuelve a ingresar.", 401) from None
    if data["token_use"] != "access" or data["client_id"] != os.environ["COGNITO_CLIENT"]:
        raise Rejected("Token no válido para esta aplicación.", 401)
    return data


def admin(user=Depends(claims)):
    if not is_admin(user):
        raise Rejected("Solo un administrador puede realizar esta acción.", 403)
    return user


async def body(request: Request):
    try:
        data = json.loads(await request.body() or b"{}")
    except ValueError:
        raise Rejected("Se esperaba un cuerpo JSON válido.") from None
    if not isinstance(data, dict):
        raise Rejected("Se esperaba un objeto JSON.")
    return data


def ids_of(data):
    ids = data.get("ids")
    if not isinstance(ids, list) or not 1 <= len(ids) <= 20:
        raise Rejected("Selecciona entre 1 y 20 solicitudes.")
    for value in ids:
        checked_id(value)
    if len(ids) != len(set(ids)):
        raise Rejected("Hay códigos repetidos en el lote.")
    return ids


@app.exception_handler(Rejected)
def rejected(_, exc: Rejected):
    return JSONResponse({"error": str(exc)}, exc.status, headers={"Cache-Control": "no-store"})


@app.exception_handler(psycopg.Error)
def database_error(_, exc):
    LOG.error("PostgreSQL: %s", type(exc).__name__)
    return JSONResponse({"error": "No se pudo completar la operación. Verifica los datos de nuevo."}, 503)


# Límite por IP en memoria: 120 peticiones por minuto a la API. Un bot no tumba al resto.
HITS = defaultdict(deque)


@app.middleware("http")
async def guard(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        ip = request.headers.get("x-forwarded-for", request.client.host if request.client else "?").split(",")[0]
        now, window = time.monotonic(), HITS[ip]
        while window and now - window[0] > 60:
            window.popleft()
        if len(window) >= 120:
            return JSONResponse({"error": "Demasiadas peticiones. Espera un minuto."}, 429)
        window.append(now)
        if len(HITS) > 10000:
            HITS.clear()
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health")
def health():
    with db("monitor") as cur:
        cur.execute("SELECT count(*) AS n FROM operativa.solicitud")
        return {"ok": True, "registros": cur.fetchone()["n"]}


@app.get("/api/internal/integridad")
def integrity(request: Request):
    """Solo para la Lambda vigía, con un secreto compartido. Rol de solo lectura."""
    token = os.environ.get("MONITOR_TOKEN", "")
    if not token or not hmac.compare_digest(request.headers.get("x-monitor-token", ""), token):
        raise Rejected("No autorizado.", 401)
    result = audit("monitor")
    with db("monitor") as cur:
        cur.execute("SELECT count(*) AS n FROM auditoria.cambio WHERE momento > now() - interval '10 minutes' "
                    "AND rol NOT IN ('santa_gestion', 'santa_recuperacion', 'postgres')")
        suspicious = cur.fetchone()["n"]
    return {"diferencias": len(result["issues"]), "coincidencias": result["matching"],
            "esperados": result["expected"], "cambios_sospechosos": suspicious,
            "raiz": result["merkle"]["root"], "raiz_referencia": result["merkle"]["expectedRoot"]}


@app.get("/api/orders")
def orders_get(user=Depends(claims)):
    return list_orders()


@app.post("/api/orders")
async def orders_post(user=Depends(claims), data=Depends(body)):
    return create(data)


@app.put("/api/orders/{code}")
async def orders_put(code: str, user=Depends(claims), data=Depends(body)):
    return edit_or_cancel(checked_id(code), data)


@app.delete("/api/orders/{code}")
async def orders_delete(code: str, user=Depends(claims), data=Depends(body)):
    return edit_or_cancel(checked_id(code), data, cancel=True)


@app.post("/api/dispatch")
async def dispatch_post(user=Depends(claims), data=Depends(body)):
    return dispatch(ids_of(data))


@app.get("/api/audit")
def audit_get(user=Depends(claims)):
    return audit()


@app.post("/api/recover")
async def recover_post(user=Depends(admin), data=Depends(body)):
    return recover(ids_of(data))


@app.post("/api/demo")
async def demo_post(user=Depends(admin), data=Depends(body)):
    if data:
        raise Rejected("El ensayo no acepta parámetros.")
    return simulate_attack()


@app.post("/api/practice-reset")
async def practice_post(user=Depends(admin), data=Depends(body)):
    if data:
        raise Rejected("El reinicio del ensayo no acepta parámetros.")
    return reset_practice()


@app.get("/api/{rest:path}")
def not_found(rest: str):
    raise Rejected("Ruta no encontrada.", 404)


# Web estática (mismo origen que la API: sin CORS) ----------------------------------

WEB = Path(os.getenv("WEB_DIR", ROOT / "web")).resolve()


@app.get("/config.json")
def config():
    return JSONResponse({"region": os.environ.get("COGNITO_REGION", "us-east-1"),
                         "clientId": os.environ.get("COGNITO_CLIENT", ""), "apiUrl": "/api", "local": False},
                        headers={"Cache-Control": "no-store"})


@app.get("/{path:path}")
def static(path: str):
    target = (WEB / (path or "index.html")).resolve()
    if WEB not in target.parents or not target.is_file():
        target = WEB / "index.html"
    return FileResponse(target, headers={"Cache-Control": "public, max-age=300"})
