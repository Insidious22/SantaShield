# SantaShield · Navidad en la nube

**BUSWH · E03 · MEGATHLON 2026 · UCSG**

[Abrir el taller en AWS](https://main.d3akdfpjz64a8g.amplifyapp.com/) · [Guion para dos expositores y preguntas de defensa](docs/Defensa.pdf)

SantaShield administra destinatarios, regalos y entregas del Polo Norte. Antes de despachar, compara cada pedido con la última versión autorizada. Si falta un registro o cambió un campo, retiene ese pedido y deja continuar los demás. El operador puede ver la diferencia y un administrador puede recuperar los registros afectados sin volver a escribirlos a mano.

La aplicación usa las 1.000 solicitudes ficticias del [reto](https://retosbgaws.beatlech.com/evento). El envío cambia el estado de un pedido en el sistema de demostración. No hay entregas ni notificaciones a personas reales.

## Probar el caso principal

Se necesita una cuenta de la aplicación con el rol de administrador o el ensayo local. La organización del equipo facilita el acceso por separado. El repositorio no contiene contraseñas.

1. En **Solicitudes**, busca `NAV-0001`. Cambia la bicicleta de Camila por un casco y guarda. En **Integridad**, comprueba que las 1.000 solicitudes coinciden.
2. Pulsa **Simular incidente** y confirma. La Lambda de ensayo cambia el casco por carbón en la tabla operativa y retira `NAV-0013`. El sistema debe mostrar 999 registros operativos, 998 coincidencias, una modificación y una ausencia.
3. Pulsa **Probar despacho** y confirma **Despachar (3)**. Se envía `NAV-0014`. Los otros dos quedan retenidos. Incluso el pedido ausente aparece en el lote porque se selecciona desde la referencia.
4. Pulsa **Revisar integridad**, **Seleccionar página** y **Recuperar (2)**. Comprueba que vuelven el casco y el triciclo, que el envío válido permanece y que la auditoría indica cero diferencias.
5. En **Despacho**, selecciona **Lote de ensayo**. Solo quedan dos pedidos por enviar. Confirma y revisa los estados.
6. Para repetir la prueba, usa **Integridad → Reiniciar lote de ensayo**. Esta acción administrativa requiere confirmación y restaura los valores iniciales de los tres ejemplos en ambas tablas, incrementando sus revisiones. Resuelve las diferencias antes de reiniciar.

**Eliminar** en el editor es una cancelación autorizada. Guarda una marca en la referencia para que el sistema respete esa decisión. Para ensayar un borrado recuperable usa **Simular incidente**. Reserva los tres pedidos de ensayo, ya que una cancelación autorizada impide su reinicio.

## Arquitectura desplegada

```mermaid
flowchart TD
  Web["Amplify Hosting"] -->|HTML, CSS y JS| Browser["Navegador"]
  Browser <-->|Inicio de sesión| Pool["Cognito"]
  Browser -->|HTTPS con token| API["API Gateway · HTTP API"]
  API -->|Gestión y despacho| G["Lambda de gestión"]
  API -->|Auditoría y recuperación| R["Lambda de recuperación"]
  API -->|Simulación administrativa| S["Lambda de ensayo"]
  G -->|Transacción| O[("DynamoDB · Operativa")]
  G -->|Transacción| P[("DynamoDB · Referencia")]
  R -->|Lee y repara| O
  R -->|Solo lectura y comprobación| P
  S -->|Solo dos IDs| O
```

| Componente | Qué hace y por qué se usa |
| --- | --- |
| Amplify Hosting | Sirve una web estática HTTPS con HTML, CSS y módulos JavaScript nativos. El navegador consume la API y actualiza la vista. |
| Cognito y API Gateway | El grupo de usuarios admite altas administrativas. La API valida el token antes de invocar Lambda. Los manejadores distinguen operadores de administradores. |
| Lambda de gestión | Valida el estado y la revisión y confirma cada escritura autorizada en ambas tablas mediante una transacción. La única forma de pasar de Listo para envío a Enviado es el despacho. |
| DynamoDB | Dos tablas bajo demanda con clave única `id_solicitud`. La referencia conserva la última versión válida o la cancelación de cada ID y tiene recuperación a un punto en el tiempo habilitada. |
| Lambda de recuperación | Compara las tablas por ID, campos y tipos. Restaura selectivamente y vuelve a leer ambas versiones. No tiene permisos de escritura sobre la referencia. |
| Lambda de ensayo | Solo permite reproducir el incidente predefinido en dos IDs ficticios. IAM limita las claves que puede tocar en la tabla operativa. |
| IAM, CloudWatch y S3 | Cada función tiene su propio rol. Los registros de ejecución se conservan siete días. El depósito privado de S3 contiene el código empaquetado del backend. |
| CloudFormation con AWS SAM | Describe los recursos del taller en [la plantilla](infra/template.yaml). El despliegue publica la web por separado, sin necesitar una conexión con GitHub. |

### Qué protege la solución

- **Modificación o eliminación indebida.** La referencia conserva los cambios autorizados posteriores a la importación. La reparación nunca relee el CSV.
- **Prevención en el despacho.** Cada pedido se comprueba en el servidor aunque nadie haya abierto el panel de integridad. Cada envío válido se confirma por separado. La operación evita volver a marcar como enviado un pedido que ya salió.
- **Cambios simultáneos.** Las escrituras comprueban el estado observado y la revisión. Si cambian durante la operación, el sistema devuelve un conflicto y se puede verificar de nuevo. Una segunda recuperación de un registro íntegro no lo reescribe.
- **Datos desconocidos.** Un registro operativo sin referencia se señala para revisión manual. El sistema no lo borra ni lo convierte en válido automáticamente.
- **Alcance.** Se confía en la referencia y el flujo autorizado. Un dato incorrecto aceptado por ambos requiere revisión externa. La copia histórica de la referencia es un respaldo adicional para investigación y restauración a otra tabla. No se ejecuta automáticamente desde la interfaz.
- **Árbol de Merkle.** La auditoría calcula dos árboles de Merkle sobre el mismo corte, uno de la tabla operativa y otro de la referencia (SHA-256, JSON canónico, prefijo 0x00 para hojas y 0x01 para nodos). NAV-n ocupa siempre la hoja n-1: 1.024 hojas y 10 niveles. La estrella del árbol 3D es la raíz: dorada si coinciden, roja si difieren y gris si la verificación está pendiente. Integridad muestra ambas raíces, las ramas afectadas y la ruta de cada carta, que el navegador recalcula con Web Crypto. El código está en `api/merkle.py` y sus pruebas en `tests/test_merkle.py`. Las firmas de raíz, DynamoDB Streams y el laboratorio de la [propuesta](docs/propuesta-santashield.md) quedan para la siguiente fase.
- **Escala.** Los controles generales leen ambas tablas por páginas y no constituyen una instantánea transaccional de todo el conjunto. La web actualiza al iniciar, al verificar y tras escribir. El control de despacho vuelve a comprobar cada pedido. El tamaño actual de 1.000 filas permite mostrar el conjunto en el cliente y procesar hasta 20 pedidos por lote.

## Ejecutar sin AWS

Usa Python 3.13 o 3.14. En Windows, desde la raíz del proyecto, ejecuta una vez lo siguiente.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Ejecuta **Ensayo local.cmd** o el siguiente comando y abre [el taller local](http://127.0.0.1:8765/).

```powershell
.\.venv\Scripts\python.exe scripts/local.py
```

El servidor de ensayo escucha solo en el equipo local, simula un administrador y usa Moto para las dos tablas en memoria. Ejecuta los mismos manejadores que las funciones Lambda. Al detenerlo con Ctrl+C se pierden exclusivamente los cambios de esa sesión de ensayo. **Mi acceso.cmd** permite al titular de Windows consultar su propia clave si generó la cuenta con la opción de cifrado local.

### Misión 3D en el ensayo local

Abre [SantaShield](http://127.0.0.1:8765/). La **Misión 3D** es la pantalla principal. El botón de pantalla completa está en la cabecera. Solicitudes, Despacho e Integridad comparten los datos y una versión compacta de la escena. Para reflejar cambios hechos en otra pestaña, pulsa **Verificar ahora**.

Para el ensayo guiado como administrador, elige un regalo para Camila y sigue las indicaciones. La aurora cambia a rojo al detectar diferencias y vuelve al verde al recuperar y verificar. **Repetir ensayo** pide confirmación y reinicia únicamente los tres ejemplos.

Toca el trineo o **Ver carga** para elegir una ciudad o el lote de ensayo. Marca hasta 20 pedidos disponibles, revisa el lote y confirma el despacho. Las cartas retenidas quedan bloqueadas en la carga. El trineo vuela solo hacia destinos confirmados. El informe detalla todos los pedidos del lote. Si envías por separado las cartas de la demostración, puedes reiniciar el lote para volver a la secuencia guiada.

El ensayo local funciona sin conexión a AWS. Las bibliotecas Three.js, D3 y TopoJSON y sus licencias se incluyen en `web/mapa-vendor.js`. La cartografía está en `web/geografia.js`, con límites de @d3-maps/atlas y coordenadas de ciudades de [Natural Earth](https://www.naturalearthdata.com/).

## Pruebas

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

Las pruebas automatizadas cubren cambios simultáneos, CRUD, permisos, estados de entrega, paginación, campos dañados, reparación selectiva, repetición de operaciones y reinicio de los ejemplos. [Resultados de la validación del concurso](docs/validacion.md).

## Desplegar en AWS

El despliegue usa la sesión de AWS CLI del operador, con los permisos necesarios para los recursos de la plantilla, S3 y CloudFormation. Está preparado para un único taller por cuenta, en `us-east-1`. Los recursos pueden generar cargos. Verifica la cuenta de destino antes de aplicar cambios.

```powershell
$cuenta = aws sts get-caller-identity --query Account --output text
.\.venv\Scripts\python.exe scripts/deploy.py all --account $cuenta
```

Los pasos independientes son `infra`, `seed`, `web` y `status`. Un cambio en `api/` (como el árbol de Merkle) se publica con `infra` y después `web`; no hace falta `seed`. La importación comprueba la huella de la carga y evita sobrescribir tablas en uso. El paso `web` genera el archivo de configuración pública durante la publicación. Para dar de alta un usuario desde una consola privada, el siguiente comando solicita una contraseña y no envía correos. Omite `--admin` para crear un operador sin acceso a simulación, reinicio ni recuperación.

```powershell
.\.venv\Scripts\python.exe scripts/account.py create nombreusuario --admin --account $cuenta
.\.venv\Scripts\python.exe scripts/verify.py --user nombreusuario
```

Para la cuenta personal en Windows, `--generate` durante el alta guarda la contraseña cifrada mediante DPAPI en el perfil del usuario, fuera de este repositorio. La opción `--saved` de la verificación usa esa copia. La verificación normal es de lectura. La opción adicional `--practice` ejecuta el ensayo completo sobre los tres ejemplos en AWS y restablece sus valores al finalizar. Úsala con el lote inicial y sin otros operadores.

Las tablas se retienen al eliminar el stack. El depósito privado de paquetes se administra fuera del stack. Al terminar el evento, revisa estos recursos y el respaldo histórico por separado antes de retirar el entorno.
