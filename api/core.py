"""Código común de las dos funciones Lambda. El autorizador JWT vive en API Gateway."""

import base64
import binascii
import json
import logging
import os
import re
from functools import lru_cache, wraps

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

ID = "id_solicitud"
ID_PATTERN = re.compile(r"NAV-[0-9]{4,8}")
READY = "Listo para envio"
SENT = "Enviado"
DELIVERED = "Entregado"
EDITABLE = ("Pendiente", "En preparacion", READY)
TEXT = ("nombre", "apellido", "pais", "ciudad", "regalo")
FIELDS = (ID, *TEXT, "edad", "cantidad", "fecha_solicitud", "estado_entrega", "revision")
LOG = logging.getLogger("santashield")


class Rejected(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


class Conflict(Rejected):
    def __init__(self, message="Los datos cambiaron. Actualiza y vuelve a intentar."):
        super().__init__(message, 409)


def response(status, data):
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"},
        "body": json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False),
    }


def body_of(event):
    raw = event.get("body") or "{}"
    try:
        if event.get("isBase64Encoded"):
            raw = base64.b64decode(raw, validate=True).decode("utf-8")
        data = json.loads(raw)
    except (ValueError, TypeError, binascii.Error, RecursionError):
        raise Rejected("Se esperaba un cuerpo JSON válido.") from None
    if not isinstance(data, dict):
        raise Rejected("Se esperaba un objeto JSON.")
    return data


def is_admin(claims):
    groups = claims.get("cognito:groups", [])
    if isinstance(groups, str):
        # HTTP API puede convertir el array de grupos en un texto como [admins users].
        groups = re.split(r'[\s,\[\]"]+', groups)
    return isinstance(groups, list) and "admins" in groups


def endpoint(function):
    @wraps(function)
    def handler(event, context):
        try:
            request = event.get("requestContext", {})
            claims = request.get("authorizer", {}).get("jwt", {}).get("claims", {})
            if not claims.get("sub"):
                raise Rejected("Inicia sesión para continuar.", 401)
            route = event.get("routeKey") or request.get("routeKey")
            if not route or route == "$default":
                route = request.get("http", {}).get("method", "") + " " + event.get("rawPath", "")
            return response(200, function(route, event, claims))
        except Rejected as exc:
            return response(exc.status, {"error": str(exc)})
        except ClientError as exc:
            LOG.error("DynamoDB: %s", exc.response["Error"]["Code"])
            return response(503, {"error": "No se pudo completar la operación. Verifica los datos de nuevo."})
        except Exception:
            LOG.exception("Error interno en la solicitud")
            return response(500, {"error": "No pudimos procesar la solicitud."})

    return handler


def checked_id(value):
    if not isinstance(value, str) or not ID_PATTERN.fullmatch(value):
        raise Rejected("El código debe comenzar por NAV- y contener de 4 a 8 dígitos.")
    return value


def batch(event):
    ids = body_of(event).get("ids")
    if not isinstance(ids, list) or not 1 <= len(ids) <= 20:
        raise Rejected("Selecciona entre 1 y 20 solicitudes.")
    for value in ids:
        checked_id(value)
    if len(ids) != len(set(ids)):
        raise Rejected("Hay códigos repetidos en el lote.")
    return ids


@lru_cache(maxsize=1)
def ddb():
    return boto3.client("dynamodb", config=Config(retries={"mode": "standard", "total_max_attempts": 3}))


def tables():
    return os.environ["OPS_TABLE"], os.environ["REF_TABLE"]


def key(code):
    return {ID: {"S": code}}


def fetch(table, code):
    return ddb().get_item(TableName=table, Key=key(code), ConsistentRead=True).get("Item")


def scan(table):
    params = {"TableName": table, "ConsistentRead": True}
    while True:
        page = ddb().scan(**params)
        yield from page["Items"]
        if not page.get("LastEvaluatedKey"):
            break
        params["ExclusiveStartKey"] = page["LastEvaluatedKey"]


def encode(data):
    # El esquema de solicitudes solo utiliza estos tres tipos de DynamoDB.
    return {
        name: ({"BOOL": value} if isinstance(value, bool) else
               {"N": str(value)} if isinstance(value, int) else {"S": value})
        for name, value in data.items()
    }


def public(item):
    """Solo exponemos campos del contrato, incluso ante datos dañados."""
    if not item:
        return None
    data = {}
    for name in FIELDS:
        if name not in item:
            continue
        attr = item[name]
        if "S" in attr:
            data[name] = attr["S"][:250]
        elif "N" in attr and attr["N"].lstrip("-").isdigit():
            data[name] = int(attr["N"])
        else:
            data[name] = "[valor inválido]"
    return data


def log_change(event, code, before, after, **extra):
    """Una línea JSON por cambio con el antes y el después. En AWS llega a CloudWatch Logs."""
    print(json.dumps({"evento": event, "id": code, "antes": public(before), "despues": public(after), **extra},
                     ensure_ascii=False, default=str), flush=True)


def active(item):
    return item is not None and item.get("cancelled") != {"BOOL": True}


def guarded(action, table, code, before, after=None):
    """Genera una operación condicional sobre la imagen leída, incluida su revisión.

    Un cambio externo podría omitir el aumento de revisión. Comprobamos también
    cada campo del pedido en la escritura para no confirmar una lectura obsoleta.
    """
    params = {"TableName": table}
    if action == "Put":
        params["Item"] = after
    else:
        params["Key"] = key(code)
    if before is None:
        params["ConditionExpression"] = "attribute_not_exists(id_solicitud)"
    else:
        names, values, checks = {}, {}, []
        for index, field in enumerate((*FIELDS, "cancelled")):
            name, value = f"#a{index}", f":v{index}"
            names[name] = field
            if field in before:
                values[value] = before[field]
                checks.append(f"{name} = {value}")
            else:
                checks.append(f"attribute_not_exists({name})")
        params.update(ConditionExpression=" AND ".join(checks),
                      ExpressionAttributeNames=names, ExpressionAttributeValues=values)
    return {action: params}


def commit(*changes):
    try:
        ddb().transact_write_items(TransactItems=list(changes))
    except ClientError as exc:
        reasons = {r.get("Code") for r in exc.response.get("CancellationReasons", [])}
        if exc.response["Error"]["Code"] == "TransactionCanceledException" and (
            reasons & {"ConditionalCheckFailed", "TransactionConflict"}
        ):
            raise Conflict() from exc
        raise
