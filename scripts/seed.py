"""Importación inicial del CSV en DynamoDB. Ejecutar con --help para ver opciones."""

import argparse
import csv
import hashlib
import json
import os
from datetime import date
from pathlib import Path

import boto3
from botocore.exceptions import BotoCoreError, ClientError

DATA = Path(__file__).resolve().parents[1] / "data" / "dataset_navidad_2026.csv"
KEY = "id_solicitud"
FIELDS = [KEY, "nombre", "apellido", "edad", "pais", "ciudad", "regalo",
          "cantidad", "fecha_solicitud", "estado_entrega"]
TAG = "SantaShieldSeed"
CHUNK = 50  # Cada solicitud ocupa dos de las 100 acciones de una transacción.


def read_dataset():
    """Devuelve solicitudes en el formato AttributeValue del cliente DynamoDB."""
    records = {}
    with DATA.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames != FIELDS:
            raise ValueError("La cabecera no coincide con el CSV oficial.")
        for row in reader:
            if None in row or not all(value and value.strip() for value in row.values()):
                raise ValueError(f"Fila incompleta en la línea {reader.line_num}.")
            key = row[KEY]
            if key in records:
                raise ValueError(f"ID repetido en el CSV: {key}")
            date.fromisoformat(row["fecha_solicitud"])
            row["edad"] = int(row["edad"])
            row["cantidad"] = int(row["cantidad"])
            row["revision"] = 1
            records[key] = {
                name: {"N": str(value)} if isinstance(value, int) else {"S": value}
                for name, value in row.items()
            }
    if set(records) != {f"NAV-{i:04d}" for i in range(1, 1001)}:
        raise ValueError("Se esperan exactamente los 1.000 ID del reto.")
    return dict(sorted(records.items()))


def _scan(client, name):
    pages = client.get_paginator("scan").paginate(TableName=name, ConsistentRead=True)
    return {item[KEY]["S"]: item for page in pages for item in page["Items"]}


def _tag(client, arn):
    args = {"ResourceArn": arn}
    value = None
    while True:
        page = client.list_tags_of_resource(**args)
        for entry in page.get("Tags", []):
            if entry["Key"] == TAG:
                value = entry["Value"]  # Moto puede devolver también la versión anterior.
        if not page.get("NextToken"):
            return value
        args["NextToken"] = page["NextToken"]


def seed(client, ops_table, ref_table, *, apply=False):
    """Importa solo tablas nuevas o una carga propia incompleta. Nunca repara."""
    if not ops_table or not ref_table or ops_table == ref_table:
        raise ValueError("Se necesitan dos tablas distintas.")
    data = read_dataset()
    tables = (ops_table, ref_table)
    for name in tables:
        table = client.describe_table(TableName=name)["Table"]
        if table["KeySchema"] != [{"AttributeName": KEY, "KeyType": "HASH"}]:
            raise ValueError(f"Clave incompatible en {name}.")
    ref_arn = table["TableArn"]
    fingerprint = hashlib.sha256(json.dumps([tables, data], sort_keys=True).encode()).hexdigest()
    loading, done = "loading-" + fingerprint, "done-" + fingerprint
    previous = _tag(client, ref_arn)
    if previous == done:
        # Incluso una tabla operativa vacía puede ser evidencia de un incidente.
        return {"status": "already_seeded", "loaded": 0, "total": len(data)}
    if previous not in (None, loading):
        raise ValueError("La etiqueta de carga corresponde a otro conjunto de datos o tablas.")

    def mark(value):
        client.tag_resource(ResourceArn=ref_arn, Tags=[{"Key": TAG, "Value": value}])

    ops, ref = (_scan(client, name) for name in tables)
    offset = len(ops)
    keys = list(data)
    if (offset and not previous) or offset % CHUNK or ops != ref or ops != {
        key: data[key] for key in keys[:offset]
    }:
        raise ValueError("Las tablas contienen datos ajenos a una carga inicial incompleta. "
                         "Se cancela la importación para preservarlos.")
    if not apply:
        return {"status": "dry_run", "loaded": 0, "pending": len(data) - offset, "total": len(data)}
    if previous is None:
        mark(loading)
    for start in range(offset, len(data), CHUNK):
        client.transact_write_items(TransactItems=[
            {"Put": {"TableName": name, "Item": data[key],
                     "ConditionExpression": "attribute_not_exists(id_solicitud)"}}
            for key in keys[start:start + CHUNK] for name in tables
        ])
    if any(_scan(client, name) != data for name in tables):
        raise ValueError("Falló la comprobación final. Se conserva el estado de carga parcial.")
    mark(done)
    return {"status": "seeded", "loaded": len(data) - offset, "total": len(data)}


def main():
    parser = argparse.ArgumentParser(
        description="Valida la carga inicial. Sin --apply no realiza escrituras.",
        epilog="Si hubo una interrupción, repite el mismo comando antes de usar la web. "
               "Solo continúa si todas las filas importadas siguen intactas en ambas tablas. "
               "Una carga completa nunca vuelve a importar el CSV.")
    parser.add_argument("--ops-table", default=os.getenv("OPS_TABLE"), help="Tabla operativa o variable OPS_TABLE")
    parser.add_argument("--ref-table", default=os.getenv("REF_TABLE"), help="Tabla de referencia o variable REF_TABLE")
    parser.add_argument("--region", help="Región de AWS, por defecto la de la sesión")
    parser.add_argument("--apply", action="store_true", help="Ejecuta la carga inicial o la reanuda")
    args = parser.parse_args()
    if not args.ops_table or not args.ref_table:
        parser.error("Indica las dos tablas con --ops-table y --ref-table.")
    try:
        client = boto3.client("dynamodb", region_name=args.region)
        print(json.dumps(seed(client, args.ops_table, args.ref_table, apply=args.apply)))
    except (BotoCoreError, ClientError, ValueError, OSError) as exc:
        parser.exit(1, f"No fue posible completar la carga. {exc}\n")


if __name__ == "__main__":
    main()
