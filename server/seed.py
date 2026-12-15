"""Aplica el esquema e importa el CSV oficial en referencia y operativa (revisión 1).

Uso: python server/seed.py "<dsn del dueño de la base>"
Solo importa si la base está vacía. Nunca sobrescribe datos existentes.
"""

import sys
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))


def read_dataset():
    """Misma validación que la carga original (scripts/seed.py)."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("carga_original", ROOT / "scripts" / "seed.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.read_dataset()


def main(dsn):
    rows = [{k: (int(v["N"]) if "N" in v else v["S"]) for k, v in item.items()}
            for item in read_dataset().values()]
    with psycopg.connect(dsn, autocommit=False) as conn:
        conn.execute((ROOT / "server" / "schema.sql").read_text(encoding="utf-8"))
        if conn.execute("SELECT count(*) FROM referencia.solicitud").fetchone()[0]:
            conn.commit()
            print("Esquema actualizado. La base ya tenía datos: no se importa nada.")
            return
        from app import write_both  # Usa la misma escritura autorizada que la API.
        with conn.cursor(row_factory=psycopg.rows.dict_row) as cur:
            cur.execute("INSERT INTO catalogo.regalo (nombre) VALUES ('Carbón') ON CONFLICT DO NOTHING")
            for row in rows:
                write_both(cur, row)
        conn.commit()
        print(f"Importadas {len(rows)} solicitudes en referencia y operativa.")


if __name__ == "__main__":
    main(sys.argv[1])
