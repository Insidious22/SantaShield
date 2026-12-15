"""Despliega SantaShield en una instancia Lightsail (web + API + PostgreSQL).

python scripts/lightsail.py deploy --account <id>   crea si falta y actualiza el código
python scripts/lightsail.py status                  URL, IP y salud
python scripts/lightsail.py token                   imprime el secreto del monitor (consola privada)
"""

import argparse
import io
import json
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from deploy import outputs, session  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
NAME, IP_NAME, ZONE = "santashield", "santashield-ip", "us-east-1a"
BUNDLE, BLUEPRINT = "micro_3_0", "ubuntu_24_04"  # 1 GB RAM, 2 TB de transferencia, 7 USD/mes.
KEY = Path.home() / ".ssh" / "santashield-lightsail.pem"
TAGS = [{"key": "Project", "value": "SantaShield"}]
ls = session.client("lightsail")


def key_file():
    if not KEY.exists():
        KEY.parent.mkdir(exist_ok=True)
        pem = ls.download_default_key_pair()["privateKeyBase64"]
        KEY.write_text(pem if pem.endswith("\n") else pem + "\n")
        subprocess.run(["icacls", str(KEY), "/inheritance:r", "/grant:r", f"{Path.home().name}:R"],
                       check=True, capture_output=True)
    return str(KEY)


def instance():
    try:
        return ls.get_instance(instanceName=NAME)["instance"]
    except ls.exceptions.NotFoundException:
        return None


def ensure():
    if not instance():
        print("Creando instancia Lightsail…", flush=True)
        ls.create_instances(instanceNames=[NAME], availabilityZone=ZONE, blueprintId=BLUEPRINT,
                            bundleId=BUNDLE, tags=TAGS)
    for _ in range(60):
        if instance()["state"]["name"] == "running":
            break
        time.sleep(5)
    try:
        ls.get_static_ip(staticIpName=IP_NAME)
    except ls.exceptions.NotFoundException:
        ls.allocate_static_ip(staticIpName=IP_NAME)
    if not ls.get_static_ip(staticIpName=IP_NAME)["staticIp"].get("isAttached"):
        ls.attach_static_ip(staticIpName=IP_NAME, instanceName=NAME)
    me = urllib.request.urlopen("https://checkip.amazonaws.com", timeout=10).read().decode().strip()
    # Solo HTTP/HTTPS públicos. SSH únicamente desde la IP de quien despliega.
    ls.put_instance_public_ports(instanceName=NAME, portInfos=[
        {"fromPort": 80, "toPort": 80, "protocol": "tcp"},
        {"fromPort": 443, "toPort": 443, "protocol": "tcp"},
        {"fromPort": 22, "toPort": 22, "protocol": "tcp", "cidrs": [f"{me}/32"]},
    ])
    try:
        ls.enable_add_on(resourceName=NAME, addOnRequest={
            "addOnType": "AutoSnapshot", "autoSnapshotAddOnRequest": {"snapshotTimeOfDay": "07:00"}})
    except ls.exceptions.InvalidInputException:
        pass  # Ya activo.
    ip = ls.get_static_ip(staticIpName=IP_NAME)["staticIp"]["ipAddress"]
    return ip, ip.replace(".", "-") + ".sslip.io"


def bundle():
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w:gz") as tar:
        for rel in ("api", "server", "web", "data/dataset_navidad_2026.csv", "scripts/seed.py"):
            tar.add(ROOT / rel, arcname=rel,
                    filter=lambda t: None if "__pycache__" in t.name or t.name.endswith(".pyc") else t)
    return data.getvalue()


def ssh(ip, command, stdin=None):
    base = ["-i", key_file(), "-o", "StrictHostKeyChecking=accept-new", "-o", "ConnectTimeout=10"]
    return subprocess.run(["ssh", *base, f"ubuntu@{ip}", command], input=stdin, check=True,
                          capture_output=True)


def token():
    path = Path.home() / ".santashield" / "monitor-token"
    if not path.exists():
        import secrets
        path.parent.mkdir(exist_ok=True)
        path.write_text(secrets.token_hex(32))
    return path.read_text().strip()


def rebuild(account):
    """Sin SSH: la instancia se instala sola al arrancar desde un paquete firmado en S3.

    Recrea la instancia (la base se vuelve a cargar desde el CSV) y conserva la IP estática.
    """
    out = outputs()
    s3 = session.client("s3")
    bucket = f"santashield-builds-{account}-us-east-1"
    urls = {}
    for name, body in (("santashield.tgz", bundle()),
                       ("setup.sh", (ROOT / "server" / "setup.sh").read_bytes().replace(b"\r\n", b"\n"))):
        key = f"lightsail/{name}"
        s3.put_object(Bucket=bucket, Key=key, Body=body, ExpectedBucketOwner=account,
                      ServerSideEncryption="AES256")
        urls[name] = s3.generate_presigned_url("get_object", Params={"Bucket": bucket, "Key": key},
                                               ExpiresIn=7200)
    ip = ls.get_static_ip(staticIpName=IP_NAME)["staticIp"]["ipAddress"]
    host = ip.replace(".", "-") + ".sslip.io"
    user_data = f"""#!/bin/bash
exec > /var/log/santashield-setup.log 2>&1
curl -fsSL --retry 5 '{urls["santashield.tgz"]}' -o /tmp/santashield.tgz
curl -fsSL --retry 5 '{urls["setup.sh"]}' -o /tmp/setup.sh
HOST={host} COGNITO_POOL={out["PoolId"]} COGNITO_CLIENT={out["ClientId"]} MONITOR_TOKEN={token()} \\
  bash /tmp/setup.sh /tmp/santashield.tgz
"""
    if instance():
        print("Recreando la instancia…", flush=True)
        ls.delete_instance(instanceName=NAME, forceDeleteAddOns=True)
        while instance():
            time.sleep(5)
    ls.create_instances(instanceNames=[NAME], availabilityZone=ZONE, blueprintId=BLUEPRINT,
                        bundleId=BUNDLE, userData=user_data, tags=TAGS)
    for _ in range(60):
        if instance()["state"]["name"] == "running":
            break
        time.sleep(5)
    ls.attach_static_ip(staticIpName=IP_NAME, instanceName=NAME)
    ls.put_instance_public_ports(instanceName=NAME, portInfos=[  # Sin SSH: solo web.
        {"fromPort": 80, "toPort": 80, "protocol": "tcp"},
        {"fromPort": 443, "toPort": 443, "protocol": "tcp"}])
    try:
        ls.enable_add_on(resourceName=NAME, addOnRequest={
            "addOnType": "AutoSnapshot", "autoSnapshotAddOnRequest": {"snapshotTimeOfDay": "07:00"}})
    except ls.exceptions.InvalidInputException:
        pass
    print("Instancia creada. Se instala sola en unos minutos:", f"https://{host}", flush=True)
    return host


def deploy():
    ip, host = ensure()
    out = outputs()
    for _ in range(30):  # Esperar a que SSH responda tras crear la instancia.
        try:
            ssh(ip, "true")
            break
        except subprocess.CalledProcessError:
            time.sleep(5)
    ssh(ip, "cat > /tmp/santashield.tgz", stdin=bundle())
    script = (ROOT / "server" / "setup.sh").read_bytes().replace(b"\r\n", b"\n")
    ssh(ip, "cat > /tmp/setup.sh", stdin=script)
    print("Instalando en el servidor (la primera vez tarda unos minutos)…", flush=True)
    result = ssh(ip, f"sudo HOST={host} COGNITO_POOL={out['PoolId']} COGNITO_CLIENT={out['ClientId']} "
                     "bash /tmp/setup.sh /tmp/santashield.tgz")
    print(result.stdout.decode()[-400:])
    print("Sitio:", f"https://{host}")
    return host


def health(host):
    try:
        with urllib.request.urlopen(f"https://{host}/api/health", timeout=15) as r:
            return json.loads(r.read())
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["deploy", "rebuild", "status", "token"])
    parser.add_argument("--account")
    args = parser.parse_args()
    if args.action == "deploy":
        if session.client("sts").get_caller_identity()["Account"] != args.account:
            parser.error("Confirma la cuenta AWS con --account.")
        host = deploy()
        time.sleep(5)
        print(health(host))
    elif args.action == "rebuild":
        if session.client("sts").get_caller_identity()["Account"] != args.account:
            parser.error("Confirma la cuenta AWS con --account.")
        rebuild(args.account)
    elif args.action == "status":
        ip = ls.get_static_ip(staticIpName=IP_NAME)["staticIp"]["ipAddress"]
        host = ip.replace(".", "-") + ".sslip.io"
        print(f"https://{host}", ip, instance()["state"]["name"], health(host))
    else:
        print(token())


if __name__ == "__main__":
    main()
