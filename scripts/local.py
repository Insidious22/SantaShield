"""Ensayo en memoria: python scripts/local.py [--port 8765]. Reiniciar restaura el CSV."""

import argparse
import json
import mimetypes
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
WEB = (ROOT / "web").resolve()
API_LOCK = threading.Lock()  # Moto no garantiza transacciones concurrentes entre hilos.
OPS, REF = "local-santashield-ops", "local-santashield-ref"


def setup_tables():
    import boto3
    from seed import KEY, read_dataset

    db = boto3.client("dynamodb")
    rows = list(read_dataset().values())
    for table in (OPS, REF):
        db.create_table(
            TableName=table,
            KeySchema=[{"AttributeName": KEY, "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": KEY, "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )
        # Las tablas de Moto acaban de crearse y son efímeras. Los lotes evitan
        # que el emulador haga una copia de la tabla por cada acción transaccional.
        for start in range(0, len(rows), 25):
            result = db.batch_write_item(RequestItems={table: [
                {"PutRequest": {"Item": item}} for item in rows[start:start + 25]
            ]})
            if result.get("UnprocessedItems"):
                raise RuntimeError("La base en memoria no pudo cargar el lote completo.")


class LocalHandler(BaseHTTPRequestHandler):
    def reply(self, code, content, mime="application/json; charset=utf-8"):
        if isinstance(content, dict):
            content = json.dumps(content, ensure_ascii=False)
        if isinstance(content, str):
            content = content.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(content)

    def handle_request(self):
        host = self.headers.get("Host")
        port = self.server.server_port
        origin = self.headers.get("Origin")
        if host not in (f"localhost:{port}", f"127.0.0.1:{port}") or (
            origin and origin != f"http://{host}"
        ):
            return self.reply(403, {"error": "Usa el servidor de ensayo local."})
        parsed = urlsplit(self.path)
        path = unquote(parsed.path)
        if path.startswith("/api/"):
            return self.invoke(path[4:], parsed.query)
        if self.command != "GET":
            return self.reply(405, {"error": "Método no admitido."})
        if path == "/config.json":
            return self.reply(200, {"local": True, "lab": True, "apiUrl": "/api"})
        asset = "index.html" if path == "/" else path.lstrip("/")
        if not re.fullmatch(r"[a-zA-Z0-9_./-]+", asset):
            return self.reply(404, {"error": "Archivo no encontrado."})
        target = (WEB / asset).resolve()
        if not target.is_relative_to(WEB) or not target.is_file():
            return self.reply(404, {"error": "Archivo no encontrado."})
        types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css"}
        mime = types.get(target.suffix) or mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.reply(200, target.read_bytes(), mime)

    def invoke(self, path, query):
        order = re.fullmatch(r"/orders/([^/]+)", path)
        route = self.command + " " + ("/orders/{id}" if order else path)
        handler = self.server.routes.get(route)
        if handler is None:
            return self.reply(404, {"error": "Ruta no encontrada."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 <= size <= 65536:
                return self.reply(413, {"error": "Solicitud demasiado grande."})
            body = self.rfile.read(size).decode("utf-8")
        except ValueError:
            return self.reply(400, {"error": "Formato de solicitud inválido."})
        event = {
            "version": "2.0", "routeKey": route, "rawPath": path, "rawQueryString": query,
            "headers": {k.lower(): v for k, v in self.headers.items()},
            "body": body, "isBase64Encoded": False,
            "pathParameters": {"id": order[1]} if order else {},
            "requestContext": {
                "http": {"method": self.command, "path": path},
                "routeKey": route,
                "authorizer": {"jwt": {"claims": {
                    "sub": "ensayo-local", "cognito:username": "ensayo",
                    "cognito:groups": "[admins]",
                }}},
            },
        }
        with API_LOCK:
            result = handler(event, None)
        self.reply(result["statusCode"], result["body"])

    do_GET = do_POST = do_PUT = do_DELETE = handle_request


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765, help="Puerto local (8765 por defecto)")
    args = parser.parse_args()
    # No usar ni modificar las credenciales de la sesión real de AWS.
    for name in list(os.environ):
        if name.startswith("AWS_"):
            del os.environ[name]
    os.environ.update(
        AWS_ACCESS_KEY_ID="testing", AWS_SECRET_ACCESS_KEY="testing",
        AWS_CONFIG_FILE=os.devnull, AWS_SHARED_CREDENTIALS_FILE=os.devnull,
        AWS_DEFAULT_REGION="us-east-1", AWS_REGION="us-east-1",
        AWS_EC2_METADATA_DISABLED="true", OPS_TABLE=OPS, REF_TABLE=REF,
        PRACTICE_RESET="true",
    )
    sys.path.insert(0, str(ROOT / "api"))
    from moto import mock_aws

    with mock_aws(config={"core": {"service_whitelist": ["dynamodb"]}}):
        import demo
        import laboratorio
        import management
        import recovery

        with ThreadingHTTPServer(("127.0.0.1", args.port), LocalHandler) as server:
            setup_tables()
            server.routes = dict.fromkeys(
                ("GET /orders", "POST /orders", "PUT /orders/{id}", "DELETE /orders/{id}",
                 "POST /dispatch", "POST /practice-reset"), management.handler)
            server.routes.update({"GET /audit": recovery.handler, "POST /recover": recovery.handler,
                                  "POST /demo": demo.handler, "POST /lab": laboratorio.handler})
            print(f"Ensayo local en http://127.0.0.1:{server.server_port} · 1.000 solicitudes "
                  "en memoria. Ctrl+C para detener.", flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
