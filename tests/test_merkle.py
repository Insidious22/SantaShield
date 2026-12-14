"""Árbol de Merkle de la propuesta: posiciones estables, huellas, rutas y diferencias."""

import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "api"))

import core
import merkle
from test_api import A, B, C, call, create  # noqa: F401  (activa el fixture de Moto)
from test_api import aws  # noqa: F401


def item(code, regalo="Bicicleta", revision=1):
    return core.encode(dict(
        id_solicitud=code, nombre="Camila", apellido="Rojas", regalo=regalo,
        pais="Chile", ciudad="Santiago", edad=16, cantidad=1,
        fecha_solicitud="2026-11-26", estado_entrega=core.READY, revision=revision,
    ))


def thousand():
    return {f"NAV-{n:04d}": item(f"NAV-{n:04d}") for n in range(1, 1001)}


def test_stable_positions_and_ten_levels():
    rows = thousand()
    slots, size = merkle.slots_for(rows.keys())
    assert size == 1024 and slots["NAV-0001"] == 0 and slots["NAV-1000"] == 999
    _, ops, ref = merkle.trees(rows, dict(rows))
    assert len(ops) - 1 == 10 and ops[-1] == ref[-1]


def test_domain_separation_and_canonical_json():
    payload = {"b": 1, "a": "ñ"}
    assert merkle.leaf_hash(payload) == merkle.leaf_hash({"a": "ñ", "b": 1})
    left = right = merkle.leaf_hash(payload)
    assert merkle.node_hash(left, right) != merkle.leaf_hash(payload)
    assert merkle.absent("NAV-0001") != merkle.EMPTY


def test_incremental_update_matches_full_rebuild():
    rows = thousand()
    slots, ops, _ = merkle.trees(rows, rows)
    rng = random.Random(2026)
    for _ in range(25):
        code = f"NAV-{rng.randint(1, 1000):04d}"
        rows[code] = item(code, regalo=f"Regalo {rng.random()}", revision=2)
        incremental = merkle.update(ops, slots[code], merkle.leaf_hash(rows[code]))
        _, full, _ = merkle.trees(rows, rows)
        assert incremental == full[-1][0]


def test_finds_altered_and_missing_cards_by_descending_branches():
    reference = thousand()
    rows = dict(reference)
    rows[A] = item(A, regalo="Carbón")
    del rows[B]
    result = merkle.summary(rows, reference, focus=[C])
    assert not result["match"] and result["different"] == [A, B]
    # Solo se recorren las ramas distintas, no las 2.047 casillas del árbol.
    assert result["compared"] < 60
    routes = {r["id"]: r for r in result["routes"]}
    assert set(routes) == {A, B, C}
    for r in routes.values():
        assert len(r["path"]) == 10
        assert merkle.verify(r["leaf"], r["slot"], r["path"], result["root"])
        assert merkle.verify(r["expectedLeaf"], r["slot"], r["expectedPath"], result["expectedRoot"])
    assert routes[C]["leaf"] == routes[C]["expectedLeaf"]


def test_hundred_alterations_are_all_located():
    reference = thousand()
    rows = dict(reference)
    altered = sorted(random.Random(7).sample(sorted(rows), 100))
    for code in altered:
        rows[code] = item(code, regalo="Carbón")
    assert merkle.summary(rows, reference)["different"] == altered


def test_authorized_cancellation_matches_but_loss_does_not():
    reference = {A: dict(item(A), cancelled={"BOOL": True}), B: item(B)}
    assert merkle.summary({B: reference[B]}, reference)["match"]
    assert merkle.summary({}, reference)["different"] == [B]


def test_codes_beyond_the_first_thousand_grow_the_tree():
    rows = thousand()
    rows["NAV-1500"] = item("NAV-1500")
    result = merkle.summary(rows, rows)
    assert result["leaves"] == 2048 and result["depth"] == 11 and result["match"]


def test_audit_reports_roots_through_the_demo():
    for code in (A, B, C):
        create(code)
    clean = call("GET /audit")["merkle"]
    assert clean["match"] and clean["root"] == clean["expectedRoot"] and clean["different"] == []
    call("POST /demo", {})
    broken = call("GET /audit")["merkle"]
    assert not broken["match"] and broken["different"] == [A, B]
    assert broken["expectedRoot"] == clean["expectedRoot"]  # La referencia no cambió.
    call("POST /recover", {"ids": [A, B]})
    assert call("GET /audit")["merkle"]["root"] == clean["root"]


def test_sabotage_and_recovery_log_before_and_after(capsys):
    import json as _json

    for code in (A, B, C):
        create(code)
    capsys.readouterr()
    call("POST /demo", {})
    call("POST /recover", {"ids": [A, B]})
    lines = [_json.loads(line) for line in capsys.readouterr().out.splitlines() if line.startswith("{")]
    events = [(l["evento"], l["id"]) for l in lines]
    assert events == [("sabotaje_simulado", A), ("sabotaje_simulado", B),
                      ("recuperacion", A), ("recuperacion", B)]
    assert lines[0]["antes"]["regalo"] == "Bicicleta" and lines[0]["despues"]["regalo"] == "Carbón"
    assert lines[1]["despues"] is None
    assert lines[2]["antes"]["regalo"] == "Carbón" and lines[2]["despues"]["regalo"] == "Bicicleta"
    assert lines[3]["antes"] is None and lines[3]["resultado"] == "reparado"
