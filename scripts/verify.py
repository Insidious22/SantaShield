"""Prueba de la web desplegada y de los tres pedidos del concurso. Por defecto solo lee."""
import argparse
import getpass
import time
import requests
from account import saved_password
from deploy import outputs, session, ROOT, REGION
from seed import read_dataset

IDS = ["NAV-0001", "NAV-0013", "NAV-0014"]


def check(valid, detail):
    if not valid:
        raise RuntimeError(detail)


def verify(args):
    out = outputs()
    site, url = out["SiteUrl"], out["ApiUrl"]
    config = requests.get(site + "/config.json", timeout=15).json()
    check(config == dict(region=REGION, clientId=out["ClientId"], apiUrl=url, local=False), "Configuración distinta")
    for name in ("index.html", "styles.css", "client.js", "app.js"):
        live = requests.get(site + "/" + name, timeout=15)
        check(live.status_code == 200 and live.content == (ROOT / "web" / name).read_bytes(), "Archivo distinto " + name)
    check(requests.get(url + "/orders", timeout=15).status_code == 401, "Se esperaba 401 sin sesión")
    preflight = requests.options(url + "/audit", headers={"Origin": site, "Access-Control-Request-Method": "GET",
                              "Access-Control-Request-Headers": "authorization"}, timeout=15)
    check(preflight.headers.get("Access-Control-Allow-Origin") == site, "CORS de la web")
    print("Amplify verificado, CORS correcto, API requiere sesión", flush=True)
    password = saved_password(args.user) if args.saved else getpass.getpass()
    cognito = session.client("cognito-idp")
    auth = cognito.initiate_auth(ClientId=out["ClientId"], AuthFlow="USER_PASSWORD_AUTH",
                                 AuthParameters={"USERNAME":args.user,"PASSWORD":password})
    token = auth["AuthenticationResult"]["AccessToken"]
    http = requests.Session()
    http.headers.update({"Authorization": "Bearer " + token, "Origin": site})
    def call(path, method="GET", data=None):
        start = time.perf_counter()
        r = http.request(method, url+path, json=data, timeout=35, allow_redirects=False)
        print(method, path, r.status_code, round(time.perf_counter()-start, 2), "s", flush=True)
        check(r.status_code == 200, r.text[:250] if r.status_code != 200 else "")
        check(r.headers.get("Access-Control-Allow-Origin") == site, "CORS incorrecto")
        return r.json()

    def sample():
        return {o["id_solicitud"]:o for o in call("/orders")["orders"] if o["id_solicitud"] in IDS}
    def audit():
        a = call("/audit")
        print("Operativos", a["total"], "esperados", a["expected"], "coinciden", a["matching"], "alertas", len(a["issues"]))
        return a
    original = sample()
    state = audit()
    if not args.practice:
        return
    check(not state["issues"] and state["expected"]==1000, "La demo requiere un conjunto íntegro.")
    csv = read_dataset()
    def without_revision(v):
        return {k:x for k,x in v.items() if k!="revision"}
    for key in IDS:
        expected = {k:(v["S"] if "S" in v else int(v["N"])) for k,v in csv[key].items()}
        check(without_revision(original[key])==without_revision(expected), "Hay cambios previos. No se ejecuta la prueba.")
    edited = dict(original[IDS[0]], regalo="Casco")
    call("/orders/"+IDS[0], "PUT", edited)
    try:
        call("/demo","POST",{})
        incident = audit()
        check([(i["id"],i["type"]) for i in incident["issues"]] == [(IDS[0],"modified"),(IDS[1],"missing")], "Incidente inesperado")
        result = call("/dispatch","POST",{"ids":IDS})
        check(result["sent"] == IDS[2:] and [h["id"] for h in result["held"]] == IDS[:2], "Retención incorrecta")
        print("Despacho: 1 enviado, 2 retenidos")
        fixed = call("/recover","POST",{"ids":IDS[:2]})
        check(fixed["repaired"] == IDS[:2], "Recuperación incompleta")
        rows = sample()
        check(rows[IDS[0]]["regalo"]=="Casco" and rows[IDS[1]]==original[IDS[1]] and
              rows[IDS[2]]["estado_entrega"]=="Enviado", "Diferencia tras recuperar")
        check(not audit()["issues"], "Siguen las diferencias")
        check(call("/recover","POST",{"ids":IDS})["skipped"]==IDS, "Segunda recuperación no idempotente")
        check(call("/dispatch","POST",{"ids":IDS})["sent"]==IDS[:2],"No se retomó el envío")
    finally:
        after = audit()
        if after["issues"]:
            # Solo deshacer el incidente del simulador en los dos IDs reservados.
            check({i["id"] for i in after["issues"]}.issubset(IDS[:2]), "Revisar cambios ajenos antes del reinicio")
            call("/recover","POST",{"ids":IDS[:2]})
        call("/practice-reset","POST",{})
        restored = sample()
        check(all(without_revision(original[k]) == without_revision(restored[k]) for k in IDS),"Revisar lote")
        check(audit()["matching"] == 1000,"Datos finales incompletos")
    print("Ensayo superado y lote restaurado. Se mantienen las nuevas revisiones.")


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--user",default="buswh")
    parser.add_argument("--saved",action="store_true",help="Cuenta local cifrada de Windows")
    parser.add_argument("--practice",action="store_true",help="Ejecuta la demo y restablece su lote. Usar sin otros operadores.")
    verify(parser.parse_args())
