"""Despliegue del concurso en us-east-1. Sin credenciales ni contraseñas en el código."""
import argparse
import hashlib
import io
import json
import time
import zipfile
from pathlib import Path

import boto3
import requests
from botocore.exceptions import ClientError

from seed import seed

ROOT = Path(__file__).resolve().parents[1]
REGION = "us-east-1"
STACK = "santashield"
session = boto3.Session(region_name=REGION)


def archive(files):
    body = io.BytesIO()
    with zipfile.ZipFile(body, "w") as z:
        for name, data in sorted(files.items()):
            info = zipfile.ZipInfo(name)
            info.external_attr = 0o100644 << 16
            z.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED)
    return body.getvalue()


def package_lambda(account):
    bucket = f"santashield-builds-{account}-{REGION}"
    s3 = session.client("s3")
    try:
        s3.head_bucket(Bucket=bucket, ExpectedBucketOwner=account)
    except ClientError as err:
        if err.response["Error"]["Code"] != "404":
            raise
        s3.create_bucket(Bucket=bucket)
        s3.put_public_access_block(Bucket=bucket, PublicAccessBlockConfiguration=dict(
            BlockPublicAcls=True, IgnorePublicAcls=True, BlockPublicPolicy=True, RestrictPublicBuckets=True))
        s3.put_bucket_tagging(Bucket=bucket, Tagging={"TagSet":[{"Key":"Project","Value":"SantaShield"}]})
    else:
        tags = s3.get_bucket_tagging(Bucket=bucket)["TagSet"]
        if {"Key":"Project","Value":"SantaShield"} not in tags:
            raise ValueError("El depósito de código no pertenece a SantaShield.")
    files = {p.name:p.read_bytes() for p in (ROOT / "api").glob("*.py")}
    files["practice.json"] = (ROOT / "api" / "practice.json").read_bytes()
    body = archive(files)
    key = "api/" + hashlib.sha256(body).hexdigest() + ".zip"
    s3.put_object(Bucket=bucket, Key=key, Body=body, ExpectedBucketOwner=account, ServerSideEncryption="AES256")
    return bucket, key


def stack(cf):
    try:
        current = cf.describe_stacks(StackName=STACK)["Stacks"][0]
    except ClientError as err:
        if "does not exist" in err.response["Error"]["Message"]:
            return None
        raise
    if {"Key":"Project","Value":"SantaShield"} not in current.get("Tags", []):
        raise ValueError("Stack ajeno a este proyecto.")
    return current


def previous(current, values):
    """Parámetros del vigía: el valor nuevo si se pasa, o el que ya tenía el stack."""
    known = {p["ParameterKey"] for p in (current or {}).get("Parameters", [])}
    for name in ("TargetUrl", "MonitorToken"):
        if name in values:
            yield {"ParameterKey": name, "ParameterValue": values[name]}
        elif name in known:
            yield {"ParameterKey": name, "UsePreviousValue": True}


def infrastructure(cf, account, email=None, monitor=None):
    current = stack(cf)
    if current and current["StackStatus"] not in {"CREATE_COMPLETE", "UPDATE_COMPLETE", "UPDATE_ROLLBACK_COMPLETE"}:
        raise ValueError("Revisar stack antes de continuar: " + current["StackStatus"])
    bucket, key = package_lambda(account)
    action = "update" if current else "create"
    print(f"CloudFormation {action}: {STACK}", flush=True)
    try:
        getattr(cf, action + "_stack")(
            StackName=STACK,
            TemplateBody=(ROOT / "infra" / "template.yaml").read_text(encoding="utf-8"),
            Parameters=[{"ParameterKey":"ArtifactBucket","ParameterValue":bucket},
                        {"ParameterKey":"ArtifactKey","ParameterValue":key},
                        {"ParameterKey":"AlertEmail","ParameterValue":email} if email is not None else
                        {"ParameterKey":"AlertEmail","UsePreviousValue":True} if current and any(
                            p["ParameterKey"] == "AlertEmail" for p in current.get("Parameters", [])) else
                        {"ParameterKey":"AlertEmail","ParameterValue":""},
                        *previous(current, monitor or {})],
            Capabilities=["CAPABILITY_IAM", "CAPABILITY_AUTO_EXPAND"],
            Tags=[{"Key":"Project","Value":"SantaShield"}])
    except ClientError as err:
        if "No updates are to be performed" in str(err):
            return
        raise
    for _ in range(180):
        status = stack(cf)["StackStatus"]
        if status == action.upper() + "_COMPLETE":
            return
        if "ROLLBACK" in status or "FAILED" in status:
            events = cf.describe_stack_events(StackName=STACK)["StackEvents"]
            for row in events:
                if "FAILED" in row["ResourceStatus"]:
                    print(row["LogicalResourceId"], row.get("ResourceStatusReason"))
            raise RuntimeError(status)
        time.sleep(5)
    raise TimeoutError("Comprueba el estado en CloudFormation antes de reintentar.")


def publish(out):
    config = {"region": REGION, "clientId":out["ClientId"], "apiUrl":out["ApiUrl"], "local":False}
    source = ROOT / "web"
    files = {p.name:p.read_bytes() for p in source.iterdir() if p.suffix in {".html",".css",".js",".svg",".woff2",".png"}}
    if not {"index.html","app.js","client.js","styles.css"}.issubset(files):
        raise ValueError("Web incompleta")
    files["config.json"] = json.dumps(config).encode()
    amplify = session.client("amplify")
    args = {"appId": out["AppId"], "branchName": "main"}
    job = amplify.create_deployment(**args)
    res = requests.put(job["zipUploadUrl"], data=archive(files), timeout=60)
    if not res.ok:
        raise RuntimeError(f"Amplify rechazó la carga (HTTP {res.status_code})")
    args["jobId"] = job["jobId"]
    amplify.start_deployment(**args)
    for _ in range(100):
        status = amplify.get_job(**args)["job"]["summary"]["status"]
        if status == "SUCCEED":
            print("Publicado:",out["SiteUrl"])
            return
        if status in {"FAILED","CANCELLED"}:
            raise RuntimeError("Amplify: " + status)
        time.sleep(4)
    raise TimeoutError("Revisar Amplify.")


def outputs(cf=None):
    current = stack(cf or session.client("cloudformation"))
    if not current or current["StackStatus"] not in ("CREATE_COMPLETE","UPDATE_COMPLETE","UPDATE_ROLLBACK_COMPLETE"):
        raise RuntimeError("El stack no está listo.")
    return {row["OutputKey"]:row["OutputValue"] for row in current["Outputs"]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("step",choices=["infra","seed","web","all","status"])
    parser.add_argument("--account",help="Confirma la cuenta de destino para aplicar cambios")
    parser.add_argument("--email",help="Correo para alarmas y presupuesto. Se conserva en despliegues siguientes.")
    args = parser.parse_args()
    account = session.client("sts").get_caller_identity()["Account"]
    if args.step != "status" and account != args.account:
        parser.error("Confirma el ID de cuenta con --account.")
    cf = session.client("cloudformation")
    if args.step in {"infra","all"}:
        infrastructure(cf, account, args.email)
    out = outputs(cf)
    print(out["SiteUrl"],out["ApiUrl"],flush=True)
    if args.step in {"seed","all"}:
        print(seed(session.client("dynamodb"),out["OpsTable"],out["RefTable"],apply=True),flush=True)
    if args.step in {"web","all"}:
        publish(out)


if __name__ == "__main__":
    main()
