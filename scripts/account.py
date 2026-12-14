"""Cuenta del concurso. No imprime contraseñas durante el aprovisionamiento."""
import argparse
import getpass
import os
import re
import secrets
from pathlib import Path

from deploy import session, outputs


def vault(username):
    return Path.home() / ".santashield" / (username + ".dpapi")


def saved_password(username):
    import win32crypt
    return win32crypt.CryptUnprotectData(vault(username).read_bytes(), None, None, None, 0)[1].decode()


def create(username, admin, account, generated):
    if session.client("sts").get_caller_identity()["Account"] != account:
        raise ValueError("Confirma la cuenta AWS de destino con --account.")
    pool = outputs()["PoolId"]
    client = session.client("cognito-idp")
    params = dict(UserPoolId=pool, Username=username)
    try:
        client.admin_get_user(**params)
    except client.exceptions.UserNotFoundException:
        pass
    else:
        raise ValueError("El usuario ya existe. No se ha modificado.")
    if generated:
        import win32crypt
        password = secrets.token_urlsafe(19) + "Zr9!"
        target = vault(username)
        target.parent.mkdir(exist_ok=True, mode=0o700)
        with target.open("xb") as f:
            f.write(win32crypt.CryptProtectData(password.encode(), "SantaShield", None, None, None, 0))
    else:
        password = getpass.getpass("Nueva contraseña (mínimo 14 caracteres, mayúsculas, minúsculas, números y símbolo): ")
        if len(password) < 14 or not all(re.search(p, password) for p in ("[A-Z]", "[a-z]", "[0-9]", "[^a-zA-Z0-9 ]")):
            raise ValueError("La contraseña no cumple los requisitos.")
        if getpass.getpass("Repite la contraseña: ") != password:
            raise ValueError("Las dos contraseñas no coinciden.")
    client.admin_create_user(**params, MessageAction="SUPPRESS")
    client.admin_set_user_password(**params, Password=password, Permanent=True)
    if admin:
        client.admin_add_user_to_group(**params, GroupName="admins")
    print("Cuenta creada sin enviar mensajes:",username, "administrador" if admin else "operador")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action",choices=["create","show"])
    parser.add_argument("username",type=str.lower)
    parser.add_argument("--admin",action="store_true")
    parser.add_argument("--account")
    parser.add_argument("--generate",action="store_true",help="Solo Windows. Guarda la clave cifrada para este usuario del equipo.")
    args = parser.parse_args()
    if not re.fullmatch("[a-z0-9_-]{3,32}", args.username):
        parser.error("Usuario no válido.")
    if args.action == "create":
        create(args.username,args.admin,args.account,args.generate)
    else:
        if not os.isatty(1):
            parser.error("Muestra la clave solo en una consola interactiva privada.")
        print("Usuario:",args.username)
        print("Contraseña:",saved_password(args.username))
        input("Pulsa Enter para cerrar.")


if __name__ == "__main__":
    main()
