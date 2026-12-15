"""Servidor de Lightsail contra un PostgreSQL real.

Requiere un PostgreSQL de pruebas, por ejemplo:
  docker run -d --name santa-pg -e POSTGRES_PASSWORD=dev -p 55432:5432 postgres:16-alpine
Si no está disponible, estas pruebas se omiten.
"""

import os
import sys
from pathlib import Path

import pytest

psycopg = pytest.importorskip("psycopg")
pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
ADMIN = os.getenv("TEST_PG_ADMIN", "postgresql://postgres:dev@127.0.0.1:55432/postgres")
ROLES = ("gestion", "recuperacion", "ensayo", "monitor")


@pytest.fixture(scope="module")
def client():
    try:
        with psycopg.connect(ADMIN, autocommit=True, connect_timeout=3) as conn:
            conn.execute("DROP DATABASE IF EXISTS santashield_test WITH (FORCE)")
            conn.execute("CREATE DATABASE santashield_test")
    except psycopg.OperationalError:
        pytest.skip("PostgreSQL de pruebas no disponible")
    dsn = ADMIN.rsplit("/", 1)[0] + "/santashield_test"
    os.environ.update(DB_HOST="127.0.0.1", DB_NAME="santashield_test", PRACTICE_RESET="true",
                      MONITOR_TOKEN="secreto-de-prueba", COGNITO_REGION="us-east-1",
                      COGNITO_POOL="pool", COGNITO_CLIENT="cliente")
    os.environ["PGPORT"] = "55432"
    import seed
    seed.main(dsn)
    with psycopg.connect(dsn, autocommit=True) as conn:
        for role in ROLES:
            conn.execute(f"ALTER ROLE santa_{role} PASSWORD 'prueba'")
            os.environ["DB_PASS_" + role.upper()] = "prueba"
    import app
    app.app.dependency_overrides[app.claims] = lambda: {"sub": "t", "cognito:groups": ["admins"]}
    with TestClient(app.app) as test_client:
        test_client.dsn = dsn
        yield test_client


def ok(response, status=200):
    assert response.status_code == status, response.text
    return response.json()


def test_full_attack_detection_and_recovery(client):
    audit = ok(client.get("/api/audit"))
    assert (audit["total"], audit["matching"], audit["issues"]) == (1000, 1000, [])
    assert audit["merkle"]["match"]

    order = next(o for o in ok(client.get("/api/orders"))["orders"] if o["id_solicitud"] == "NAV-0001")
    edited = ok(client.put("/api/orders/NAV-0001", json={**order, "regalo": "Casco"}))["order"]
    assert edited["revision"] == order["revision"] + 1

    assert ok(client.post("/api/demo", json={})) == {"ok": True}
    audit = ok(client.get("/api/audit"))
    assert {(i["id"], i["type"]) for i in audit["issues"]} == {("NAV-0001", "modified"), ("NAV-0013", "missing")}
    assert not audit["merkle"]["match"]
    token = {"x-monitor-token": "secreto-de-prueba"}
    status = ok(client.get("/api/internal/integridad", headers=token))
    assert status["diferencias"] == 2 and status["cambios_sospechosos"] == 2
    assert client.get("/api/internal/integridad").status_code == 401

    result = ok(client.post("/api/dispatch", json={"ids": ["NAV-0001", "NAV-0013", "NAV-0014"]}))
    assert result["sent"] == ["NAV-0014"] and len(result["held"]) == 2

    repaired = ok(client.post("/api/recover", json={"ids": ["NAV-0001", "NAV-0013"]}))
    assert sorted(repaired["repaired"]) == ["NAV-0001", "NAV-0013"]
    audit = ok(client.get("/api/audit"))
    assert audit["issues"] == [] and audit["merkle"]["match"]
    fixed = next(o for o in ok(client.get("/api/orders"))["orders"] if o["id_solicitud"] == "NAV-0001")
    assert fixed["regalo"] == "Casco"


def test_conflicts_and_validation(client):
    order = next(o for o in ok(client.get("/api/orders"))["orders"] if o["id_solicitud"] == "NAV-0002")
    ok(client.put("/api/orders/NAV-0002", json={**order, "revision": order["revision"] + 5}), 409)
    ok(client.put("/api/orders/NAV-0002", json={**order, "edad": 500}), 400)
    ok(client.post("/api/orders", json={**order, "id_solicitud": "NAV-0002"}), 409)
    ok(client.request("DELETE", "/api/orders/NAV-0002", json={"revision": order["revision"]}))
    assert ok(client.get("/api/audit"))["issues"] == []  # Cancelación autorizada coincide.
    assert "NAV-0002" not in {o["id_solicitud"] for o in ok(client.get("/api/orders"))["orders"]}


def test_database_roles_enforce_least_privilege(client):
    def run(role, sql):
        with psycopg.connect(client.dsn.replace("postgres:dev", f"santa_{role}:prueba")) as conn:
            return conn.execute(sql)

    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        run("recuperacion", "UPDATE referencia.solicitud SET revision = 9")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        run("ensayo", "SELECT * FROM referencia.solicitud")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        run("monitor", "DELETE FROM operativa.solicitud")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        run("gestion", "DELETE FROM auditoria.cambio")
    # RLS: el rol de ensayo no ve ni modifica nada fuera de sus dos cartas.
    assert run("ensayo", "UPDATE operativa.solicitud SET cantidad = 2 WHERE id_solicitud = 'NAV-0500'").rowcount == 0
    assert run("ensayo", "SELECT count(*) FROM operativa.solicitud").fetchone()[0] == 2
    # FK: no puede existir una solicitud operativa sin referencia.
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        run("gestion", "INSERT INTO operativa.solicitud SELECT 'NAV-9999', nombre, apellido, edad, ciudad_id, "
                       "regalo_id, cantidad, fecha_solicitud, estado_entrega, 1 FROM operativa.solicitud LIMIT 1")
