"""Vigía externo del servidor Lightsail. Corre en Lambda cada minuto.

Mide desde fuera lo que un usuario vería: disponibilidad y latencia de la web, y
pide al servidor el resultado de la auditoría Merkle (rol de PostgreSQL de solo
lectura). Publica métricas de CloudWatch con Embedded Metric Format; las
alarmas avisan por SNS. Si el servidor no responde, la alarma de disponibilidad
salta, y si falta la métrica de integridad también (TreatMissingData: breaching).
"""

import json
import os
import time
import urllib.request

NAMESPACE = "SantaShield"


def metric(values):
    print(json.dumps({
        "_aws": {"Timestamp": int(time.time() * 1000), "CloudWatchMetrics": [{
            "Namespace": NAMESPACE, "Dimensions": [[]],
            "Metrics": [{"Name": n, "Unit": "Milliseconds" if n == "LatenciaMs" else "Count"} for n in values]}]},
        **values,
    }), flush=True)


def fetch(path, headers=None):
    request = urllib.request.Request(os.environ["TARGET_URL"].rstrip("/") + path, headers=headers or {})
    with urllib.request.urlopen(request, timeout=8) as response:
        return json.loads(response.read())


def handler(event, context):
    start = time.monotonic()
    try:
        fetch("/api/health")
        up = 1
    except Exception as exc:  # noqa: BLE001  Cualquier fallo cuenta como caída.
        print(json.dumps({"evento": "caida", "error": str(exc)[:200]}), flush=True)
        up = 0
    values = {"Disponible": up, "LatenciaMs": round((time.monotonic() - start) * 1000)}
    if up:
        try:
            status = fetch("/api/internal/integridad", {"x-monitor-token": os.environ["MONITOR_TOKEN"]})
            values.update(Diferencias=status["diferencias"], Coincidencias=status["coincidencias"],
                          CambiosSospechosos=status["cambios_sospechosos"])
            print(json.dumps({"evento": "auditoria", **status}), flush=True)
        except Exception as exc:  # noqa: BLE001  Sin métrica: la alarma de integridad lo trata como fallo.
            print(json.dumps({"evento": "auditoria_fallida", "error": str(exc)[:200]}), flush=True)
    metric(values)
    return values
