"""Árbol de Merkle sobre las cartas (docs/propuesta-santashield.md, sección 2).

- Posiciones estables: NAV-n ocupa la hoja n-1. Con 1.000 cartas hay 1.024 hojas
  y 10 niveles hasta la raíz. Si aparecen códigos mayores, el árbol crece a la
  siguiente potencia de dos sin mover a nadie.
- Huellas reproducibles: JSON canónico (claves ordenadas, sin espacios, UTF-8)
  y SHA-256, con prefijos distintos para hojas (0x00) y nodos internos (0x01),
  como propone la separación de dominios de RFC 9162.
- Una carta ausente se marca de forma explícita y distinta de una hoja vacía.
  En la referencia, una cancelación autorizada equivale a "ausente esperado",
  así que una cancelación coincide y una pérdida no.

No sustituye a la comparación campo a campo de la auditoría: la complementa con
evidencia compacta (dos raíces y la ruta de cada carta hasta la estrella).
"""

import hashlib
import json

from core import ID, ID_PATTERN, active

LEAF, NODE = b"\x00", b"\x01"
MIN_LEAVES = 1024


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def leaf_hash(payload):
    return hashlib.sha256(LEAF + canonical(payload)).digest()


def node_hash(left, right):
    return hashlib.sha256(NODE + left + right).digest()


EMPTY = leaf_hash({"hoja": "vacia"})


def absent(code):
    return leaf_hash({"ausente": code})


def slots_for(codes):
    """Asigna a cada código su hoja. Los códigos NAV-n usan n-1; el resto va al final."""
    slots, extra = {}, []
    for code in codes:
        if ID_PATTERN.fullmatch(code):
            slots[code] = int(code[4:]) - 1
        else:
            extra.append(code)
    top = max(slots.values(), default=-1) + 1
    for offset, code in enumerate(sorted(extra)):
        slots[code] = top + offset
    size = MIN_LEAVES
    while size < max(slots.values(), default=-1) + 1:
        size *= 2
    return slots, size


def build(leaves):
    """Devuelve los niveles del árbol: niveles[0] son las hojas y niveles[-1] la raíz."""
    levels = [list(leaves)]
    while len(levels[-1]) > 1:
        below = levels[-1]
        levels.append([node_hash(below[i], below[i + 1]) for i in range(0, len(below), 2)])
    return levels


def update(levels, slot, leaf):
    """Actualización incremental: cambia una hoja y recalcula solo sus antecesores."""
    levels[0][slot] = leaf
    index = slot
    for depth in range(1, len(levels)):
        index //= 2
        below = levels[depth - 1]
        levels[depth][index] = node_hash(below[2 * index], below[2 * index + 1])
    return levels[-1][0]


def proof(levels, slot):
    """Hermanos desde la hoja hasta la raíz: con ellos cualquiera puede recalcular la raíz."""
    path, index = [], slot
    for depth in range(len(levels) - 1):
        sibling = index ^ 1
        path.append(levels[depth][sibling].hex())
        index //= 2
    return path


def verify(leaf_hex, slot, path, root_hex):
    current, index = bytes.fromhex(leaf_hex), slot
    for sibling_hex in path:
        sibling = bytes.fromhex(sibling_hex)
        current = node_hash(sibling, current) if index & 1 else node_hash(current, sibling)
        index //= 2
    return current.hex() == root_hex


def differences(left, right):
    """Desciende solo por las ramas distintas. Devuelve hojas distintas y nodos comparados."""
    top = len(left) - 1
    pending, found, compared = [(top, 0)], [], 0
    while pending:
        depth, index = pending.pop()
        compared += 1
        if left[depth][index] == right[depth][index]:
            continue
        if depth == 0:
            found.append(index)
        else:
            pending.extend([(depth - 1, 2 * index + 1), (depth - 1, 2 * index)])
    return sorted(found), compared


def trees(rows, reference):
    """Construye el árbol operativo y el autorizado sobre las mismas posiciones."""
    slots, size = slots_for(rows.keys() | reference.keys())
    ops_leaves, ref_leaves = [EMPTY] * size, [EMPTY] * size
    for code, slot in slots.items():
        current, expected = rows.get(code), reference.get(code)
        ops_leaves[slot] = leaf_hash(current) if current else absent(code)
        if expected is None:
            ref_leaves[slot] = EMPTY  # Desconocido para la referencia.
        elif active(expected):
            ref_leaves[slot] = leaf_hash(expected)
        else:
            ref_leaves[slot] = absent(code)  # Cancelación autorizada: se espera ausente.
    return slots, build(ops_leaves), build(ref_leaves)


def summary(rows, reference, focus=()):
    """Bloque `merkle` de la auditoría: raíces, ramas distintas y rutas verificables."""
    slots, ops, ref = trees(rows, reference)
    codes = {slot: code for code, slot in slots.items()}
    diff, compared = differences(ops, ref)
    depth = len(ops) - 1
    branch_bits = 3  # Ocho ramas principales bajo la estrella.

    def route(code):
        slot = slots[code]
        return {
            "id": code, "slot": slot, "branch": slot >> (depth - branch_bits),
            "leaf": ops[0][slot].hex(), "expectedLeaf": ref[0][slot].hex(),
            "path": proof(ops, slot), "expectedPath": proof(ref, slot),
        }

    wanted = [codes[s] for s in diff if s in codes] + [c for c in focus if c in slots]
    return {
        "algorithm": "SHA-256 · JSON canónico · 0x00 hoja / 0x01 nodo",
        "leaves": len(ops[0]), "depth": depth,
        "root": ops[-1][0].hex(), "expectedRoot": ref[-1][0].hex(),
        "match": ops[-1][0] == ref[-1][0],
        "different": [codes.get(s, f"hoja-{s}") for s in diff],
        "branches": sorted({s >> (depth - branch_bits) for s in diff}),
        "compared": compared,
        "routes": [route(c) for c in dict.fromkeys(wanted)],
    }


def rows_by_id(items):
    return {item[ID]["S"]: item for item in items}
