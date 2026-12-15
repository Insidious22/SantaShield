"""Pruebas sin cuenta AWS. Las dos funciones trabajan sobre tablas simuladas por Moto."""

import csv
import json
import sys
from pathlib import Path

import pytest
from moto import mock_aws

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api"))

import core
import demo
import management
import recovery


A, B, C = "NAV-0001", "NAV-0013", "NAV-0014"
OPS, REF = "operativa", "referencia"


@pytest.fixture(autouse=True)
def aws(monkeypatch):
    monkeypatch.setenv("AWS_DEFAULT_REGION", "us-east-1")
    monkeypatch.setenv("AWS_EC2_METADATA_DISABLED", "true")
    monkeypatch.setenv("OPS_TABLE", OPS)
    monkeypatch.setenv("REF_TABLE", REF)
    core.ddb.cache_clear()
    with mock_aws():
        for table in (OPS, REF):
            core.ddb().create_table(
                TableName=table, BillingMode="PAY_PER_REQUEST",
                KeySchema=[{"AttributeName": core.ID, "KeyType": "HASH"}],
                AttributeDefinitions=[{"AttributeName": core.ID, "AttributeType": "S"}],
            )
        yield
    core.ddb.cache_clear()


def call(route, body=None, status=200, groups="[admins]", sub="demo"):
    function = recovery if route in ("GET /audit", "POST /recover") else management
    if route == "POST /demo":
        function = demo
    claims = {"sub": sub, "cognito:groups": groups}
    event = {"routeKey": route, "body": json.dumps(body),
             "requestContext": {"authorizer": {"jwt": {"claims": claims}}}}
    if route.startswith(("PUT ", "DELETE ")):
        event["pathParameters"] = {"id": route.split("/")[-1]}
        event["routeKey"] = route.rsplit("/", 1)[0] + "/{id}"
    result = function.handler(event, None)
    data = json.loads(result["body"])
    assert result["statusCode"] == status, (route, data)
    if status >= 400:
        assert data["error"]
    return data


def record(code=A):
    return dict(id_solicitud=code, nombre="Camila", apellido="Rojas", regalo="Bicicleta",
                pais="Chile", ciudad="Santiago", edad=16, cantidad=1,
                fecha_solicitud="2026-11-26", estado_entrega=core.READY)


def create(code=A):
    return call("POST /orders", record(code))["order"]


def test_full_demo():
    first = create()
    second = create(B)
    create(C)
    updated = call("PUT /orders/" + A, dict(first, regalo="Casco"))["order"]
    assert updated["revision"] == 2
    assert call("POST /demo", {}) == {"ok": True}
    assert core.fetch(OPS, A)["regalo"] == {"S": "Carbón"}
    assert core.fetch(REF, A) == core.encode(updated)
    assert core.fetch(REF, B) == core.encode(second)

    assert len(call("GET /orders")["orders"]) == 2
    report = call("GET /audit")
    assert report["total"] == 2 and report["expected"] == 3 and report["matching"] == 1
    assert report["ready"] == [A, B, C]
    assert report["issues"][0]["fields"] == ["regalo"]
    assert report["issues"][1]["actual"] is None
    assert [row["type"] for row in report["issues"]] == ["modified", "missing"]

    batch = {"ids": [A, B, C]}
    sent = call("POST /dispatch", batch)
    assert sent["sent"] == [C] and [r["id"] for r in sent["held"]] == [A, B]
    call("PUT /orders/" + A, updated, 409)
    call("DELETE /orders/" + A, {"revision": 2}, 409)
    assert call("POST /recover", batch) == {"repaired": [A, B], "skipped": [C], "conflicts": []}
    assert call("POST /recover", batch)["skipped"] == [A, B, C]
    audit = call("GET /audit")
    assert audit["matching"] == 3 and not audit["issues"]
    orders = call("GET /orders")["orders"]
    assert orders[:2] == [updated, second]
    assert orders[2]["estado_entrega"] == "Enviado"
    assert call("POST /dispatch", batch) == {"sent": [A, B], "skipped": [C], "held": []}


def test_cancelled_and_unexpected_orders_are_preserved():
    original = create()
    call("POST /orders", record(), 409)
    call("DELETE /orders/" + A, {"revision": 1})
    assert not call("GET /audit")["issues"]
    assert call("GET /audit")["nextId"] == "NAV-0002"
    call("POST /orders", record(), 409)
    assert core.fetch(OPS, A) is None
    assert core.fetch(REF, A)["cancelled"] == {"BOOL": True}
    # Una fila sin referencia se informa, pero la reparación no la borra.
    for code in [A, B]:
        core.ddb().put_item(TableName=OPS, Item=core.encode(dict(original, id_solicitud=code)))
    report = call("GET /audit")
    assert report["expected"] == 0
    assert [r["type"] for r in report["issues"]] == ["unexpected", "unexpected"]
    assert call("POST /recover", {"ids": [A, B]})["skipped"] == [A, B]
    assert len(call("GET /orders")["orders"]) == 2


def test_delivery_transitions_and_concurrency():
    call("POST /orders", dict(record(), estado_entrega=core.SENT), 400)
    order = create()
    call("PUT /orders/" + A, dict(order, revision=2), 409)
    for status in (core.SENT, core.DELIVERED):
        call("PUT /orders/" + A, dict(order, estado_entrega=status), 400)
    call("POST /dispatch", {"ids": [A]})
    call("DELETE /orders/" + A, {"revision": 2}, 409)
    delivered = dict(order, revision=2, estado_entrega=core.DELIVERED)
    call("PUT /orders/" + A, dict(delivered, regalo="Cambio"), 409)
    assert call("PUT /orders/" + A, delivered)["order"]["revision"] == 3
    call("PUT /orders/" + A, dict(delivered, revision=3), 409)
    assert core.fetch(OPS, A) == core.fetch(REF, A)


def test_authorization_and_validation():
    call("GET /orders", sub=None, status=401)
    for groups in ([], ["nonadmins"], "[other-admins]", "admins2", None):
        call("POST /recover", {"ids": [A]}, groups=groups, status=403)
    for groups in (["admins"], "[admins reviewers]", '["reviewers","admins"]'):
        assert call("POST /recover", {"ids": [A]}, groups=groups)["skipped"] == [A]
    for invalid in ({"revision": 0}, {"cantidad": True}, {"edad": -1}, {"regalo": ""},
                    {"fecha_solicitud": "2026-02-30"}, {"cancelled": True}, {"id_solicitud": "abc"}):
        if "revision" in invalid:
            call("PUT /orders/" + A, invalid, 400)
        else:
            call("POST /orders", dict(record(), **invalid), 400)
    for ids in ([], [A, A], [None], ["MAL-0001"], [f"NAV-{i:04d}" for i in range(21)]):
        call("POST /dispatch", {"ids": ids}, 400)
        call("POST /recover", {"ids": ids}, 400)


def test_concurrent_change_before_repair_is_not_overwritten(monkeypatch):
    order = create()
    core.ddb().delete_item(TableName=OPS, Key=core.key(A))

    def raced_commit(*changes):
        core.ddb().put_item(TableName=OPS, Item=core.encode(dict(order, regalo="Cambio concurrente")))
        core.commit(*changes)

    monkeypatch.setattr(recovery, "commit", raced_commit)
    assert call("POST /recover", {"ids": [A]})["conflicts"] == [A]
    assert core.fetch(OPS, A)["regalo"] == {"S": "Cambio concurrente"}


def test_changed_field_without_revision_prevents_dispatch(monkeypatch):
    order = create()

    def raced_commit(*changes):
        core.ddb().put_item(TableName=OPS, Item=core.encode(dict(order, cantidad=12)))
        core.commit(*changes)

    monkeypatch.setattr(management, "commit", raced_commit)
    assert call("POST /dispatch", {"ids": [A]})["held"][0]["id"] == A
    assert core.fetch(REF, A) == core.encode(order)
    assert core.fetch(OPS, A)["cantidad"] == {"N": "12"}


def test_demo_is_restricted_and_does_not_run_twice():
    one, two, third = [create(code) for code in (A, B, C)]
    call("POST /demo", {}, 401, sub=None)
    call("POST /demo", {}, 403, groups="users")
    call("POST /demo", {"ids": [C]}, 400)
    assert call("GET /audit")["matching"] == 3
    call("POST /demo", {})
    call("POST /demo", {}, 409)
    assert core.fetch(OPS, C) == core.fetch(REF, C) == core.encode(third)
    assert core.fetch(REF, A) == core.encode(one)
    assert core.fetch(REF, B) == core.encode(two)


def test_paginated_scans(monkeypatch):
    for code in [A, B, C]:
        create(code)
    scan = core.ddb().scan
    monkeypatch.setattr(core.ddb(), "scan", lambda **kwargs: scan(Limit=1, **kwargs))
    assert len(call("GET /orders")["orders"]) == 3
    assert call("GET /audit")["matching"] == 3


def test_missing_field_wrong_type_and_extra_attribute():
    original = create()
    damaged = core.encode(original)
    del damaged["ciudad"]
    damaged["cantidad"] = {"BOOL": True}  # True == 1 en Python, pero no en DynamoDB.
    damaged["extra"] = {"S": "Desconocido"}
    core.ddb().put_item(TableName=OPS, Item=damaged)
    report = call("GET /audit")
    assert report["total"] == report["expected"] == 1 and report["matching"] == 0
    assert report["issues"][0]["fields"] == ["cantidad", "ciudad", "extra"]
    assert call("POST /recover", {"ids": [A]})["repaired"] == [A]
    assert core.fetch(OPS, A) == core.encode(original)


def test_concurrent_update_to_reference_prevents_repair(monkeypatch):
    order = create()
    core.ddb().delete_item(TableName=OPS, Key=core.key(A))

    def raced_commit(*changes):
        new_reference = core.encode(dict(order, regalo="Casco", revision=2))
        core.ddb().put_item(TableName=REF, Item=new_reference)
        core.commit(*changes)

    monkeypatch.setattr(recovery, "commit", raced_commit)
    result = call("POST /recover", {"ids": [A]})
    assert result["conflicts"] == [A]
    assert core.fetch(OPS, A) is None
    assert core.fetch(REF, A)["regalo"] == {"S": "Casco"}


def test_practice_reset_requires_admin_flag_and_no_parameters(monkeypatch):
    route = "POST /practice-reset"
    monkeypatch.delenv("PRACTICE_RESET", raising=False)
    call(route, {}, 403)
    monkeypatch.setenv("PRACTICE_RESET", "true")
    call(route, {}, 403, groups="users")
    call(route, {"ids": [A]}, 400)
    call(route, {}, 409)  # No crea filas sin referencia.


def test_practice_restores_only_three_rows_using_the_official_dataset(monkeypatch):
    monkeypatch.setenv("PRACTICE_RESET", "true")
    for code in (A, B, C):
        create(code)
    unaffected = create("NAV-0002")
    call("POST /dispatch", {"ids": [A, B, C]})
    assert call("POST /practice-reset", {}) == {"ok": True, "reset": [A, B, C]}
    dataset = Path(__file__).resolve().parents[1] / "data/dataset_navidad_2026.csv"
    with dataset.open(encoding="utf-8-sig") as f:
        rows = {r["id_solicitud"]: r for r in csv.DictReader(f)}
    for table in (OPS, REF):
        assert core.fetch(table, "NAV-0002") == core.encode(unaffected)
        for code in (A, B, C):
            row = rows[code]
            official = dict(row, edad=int(row["edad"]), cantidad=int(row["cantidad"]), revision=3)
            assert core.fetch(table, code) == core.encode(official)


def test_practice_rejects_discrepancies_and_concurrent_changes(monkeypatch):
    monkeypatch.setenv("PRACTICE_RESET", "true")
    first, _, last = [create(code) for code in (A, B, C)]
    core.ddb().delete_item(TableName=OPS, Key=core.key(C))
    call("POST /practice-reset", {}, 409)
    assert core.fetch(OPS, A) == core.encode(first)
    call("POST /recover", {"ids": [C]})

    def raced_commit(*changes):
        core.ddb().put_item(TableName=OPS, Item=core.encode(dict(last, regalo="Carbón")))
        core.commit(*changes)

    monkeypatch.setattr(management, "commit", raced_commit)
    call("POST /practice-reset", {}, 409)
    assert core.fetch(OPS, C)["regalo"] == {"S": "Carbón"}
    assert core.fetch(REF, C) == core.encode(last)
    assert core.fetch(OPS, A) == core.fetch(REF, A) == core.encode(first)

@pytest.mark.parametrize("mode,count,missing", [
    ("modify", 1, 0), ("missing", 1, 1), ("mixed", 2, 1), ("mixed", 10, 5)
])
def test_local_lab(monkeypatch, mode, count, missing):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1] / "scripts"))
    import laboratorio
    monkeypatch.setattr(laboratorio, "tables", lambda: (OPS, REF))
    event = {"routeKey": "POST /lab", "requestContext": {"authorizer": {"jwt": {
        "claims": {"sub": "demo", "cognito:groups": "[admins]"}}}}}
    assert laboratorio.handler(event, None)["statusCode"] == 403
    for table in ("local-santashield-ops", "local-santashield-ref"):
        core.ddb().create_table(TableName=table, BillingMode="PAY_PER_REQUEST",
            KeySchema=[{"AttributeName": core.ID, "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": core.ID, "AttributeType": "S"}])
    monkeypatch.setenv("OPS_TABLE", "local-santashield-ops")
    monkeypatch.setenv("REF_TABLE", "local-santashield-ref")
    monkeypatch.setattr(laboratorio, "tables", core.tables)
    for i in range(10):
        create(f"NAV-{i*100+1:04d}")
    baseline = recovery.audit()["merkle"]["root"]
    for invalid in (0, 11, True, 1.5):
        event["body"] = json.dumps({"mode": mode, "count": invalid})
        assert laboratorio.handler(event, None)["statusCode"] == 400
    event["body"] = json.dumps({"mode": mode, "count": count})
    result = laboratorio.handler(event, None)
    assert result["statusCode"] == 200
    ids = json.loads(result["body"])["ids"]
    check = recovery.audit()
    assert len(check["issues"]) == count
    assert sum(i["type"] == "missing" for i in check["issues"]) == missing
    assert check["merkle"]["expectedRoot"] == baseline
    assert set(check["merkle"]["different"]) == set(ids)
    recovery.recover(ids)
    assert recovery.audit()["merkle"]["root"] == baseline


def test_external_watcher_reports_availability_and_integrity(monkeypatch, capsys):
    import monitor
    monkeypatch.setenv("TARGET_URL", "https://ejemplo")
    monkeypatch.setenv("MONITOR_TOKEN", "x")
    answers = {"/api/health": {"ok": True},
               "/api/internal/integridad": {"diferencias": 2, "coincidencias": 998, "cambios_sospechosos": 2}}
    monkeypatch.setattr(monitor, "fetch", lambda path, headers=None: answers[path])
    result = monitor.handler({}, None)
    assert (result["Disponible"], result["Diferencias"], result["CambiosSospechosos"]) == (1, 2, 2)
    assert '"Namespace": "SantaShield"' in capsys.readouterr().out

    def down(path, headers=None):
        raise OSError("sin respuesta")
    monkeypatch.setattr(monitor, "fetch", down)
    result = monitor.handler({}, None)
    assert result["Disponible"] == 0 and "Diferencias" not in result
