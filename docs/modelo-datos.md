> **Actualizado:** la base de datos ahora es PostgreSQL 16 en Lightsail (ver `server/schema.sql`). El modelo relacional es `pais` 1─N `ciudad` 1─N `solicitud` N─1 `regalo` y `estado_entrega`, con dos esquemas (`referencia` y `operativa`, unidos por una FK 1 a 1), roles por función, RLS y el trigger `auditoria.cambio`. Las secciones sobre DynamoDB que siguen describen la versión anterior.

# Modelo de datos de SantaShield (para la defensa)

## Las dos tablas y su relación

```mermaid
erDiagram
  REFERENCIA ||--o| OPERATIVA : "misma id_solicitud (1 a 0..1)"
  REFERENCIA {
    S id_solicitud PK "NAV-0001 … NAV-1000"
    S nombre
    S apellido
    N edad
    S pais
    S ciudad
    S regalo
    N cantidad
    S fecha_solicitud
    S estado_entrega "Pendiente | En preparacion | Listo para envio | Enviado"
    N revision "sube en cada cambio autorizado"
    BOOL cancelled "cancelación autorizada"
  }
  OPERATIVA {
    S id_solicitud PK
    S nombre
    S apellido
    N edad
    S pais
    S ciudad
    S regalo
    N cantidad
    S fecha_solicitud
    S estado_entrega
    N revision
  }
```

| Tabla | Rol | Quién escribe |
| --- | --- | --- |
| `santashield-ops` (Operativa) | Lo que usa el día a día: editar, despachar. Es la que "ataca el Grinch". | Lambda de gestión, Lambda de recuperación y la de ensayo (solo 2 IDs). |
| `santashield-ref` (Referencia) | La última versión **autorizada** de cada pedido. Es la fuente de verdad. | Solo la Lambda de gestión, en transacción con la operativa. Recuperación **no** tiene permiso IAM de escritura. Tiene PITR. |

**Relación:** 1 a 1 por la clave `id_solicitud`. Cada registro de referencia tiene como mucho un gemelo en la operativa. Las tres situaciones posibles:

- Referencia y operativa iguales: **íntegro**.
- Referencia sin gemelo operativo: **eliminado** (se recupera).
- Campos distintos: **modificado** (se recupera).
- Operativa sin referencia: **desconocido**. Se marca para revisión, nunca se borra ni se valida solo.

La consistencia entre tablas la garantiza `TransactWriteItems`: cada cambio autorizado escribe en ambas a la vez, con condición sobre la `revision` (bloqueo optimista). O se escriben las dos o ninguna.

## Por qué así (respuestas cortas)

**¿Por qué DynamoDB y no una base relacional (RDS)?**
Solo hay una entidad (la solicitud) y todo el acceso es por su ID. No hay joins. DynamoDB es serverless, se paga por petición (céntimos con 1.000 filas), no hay servidor que parchear y tiene transacciones ACID entre tablas. RDS costaría por hora aunque nadie lo use.

**¿Por qué no normalizaron (tabla Niños, tabla Regalos, tabla Ciudades)?**
El dataset del reto es plano y cada fila es una carta independiente. Normalizar añadiría joins sin beneficio y complicaría la comparación de integridad, que funciona registro a registro. En NoSQL se modela según los patrones de acceso, no según la normalización.

**¿Por qué dos tablas y no una columna "copia"?**
Separación de privilegios. Si alguien compromete la tabla operativa o sus permisos, no puede tocar la referencia: IAM las trata como recursos distintos. Además, la referencia tiene recuperación a un punto en el tiempo (PITR).

**¿Qué pasa si se borra un registro?**
La auditoría recorre la referencia, detecta el ID ausente en la operativa y la Lambda de recuperación lo vuelve a escribir desde la referencia. Nunca relee el CSV, así que conserva los cambios autorizados posteriores.

**¿Y si atacan la referencia?**
Está fuera del modelo de amenaza principal: solo la escribe la Lambda de gestión con su rol. Como respaldo está PITR (35 días) y las raíces de Merkle permiten demostrar que cambió.

**¿Qué es la `revision`?**
Un contador por registro. Toda escritura exige que la revisión observada coincida. Si dos personas editan a la vez, la segunda recibe conflicto en lugar de pisar al otro.

**¿Para qué el árbol de Merkle?**
Una sola huella (raíz SHA-256) resume las 1.000 filas. Si las raíces de ambas tablas coinciden, todo es íntegro. Si no, se baja por las ramas hasta la carta exacta: 10 comparaciones en vez de 1.000.

**¿Escala?**
DynamoDB on-demand escala solo. La auditoría pagina con `Scan`. Para millones de registros pasaríamos a DynamoDB Streams y verificación incremental (en la propuesta).

**¿Cómo se cargaron los datos?**
`scripts/seed.py` importa el CSV una sola vez en ambas tablas con `revision = 1`.

## Monitoreo (barato y sin servidores)

| Pieza | Qué hace | Coste aprox. |
| --- | --- | --- |
| EventBridge `rate(5 minutes)` y Lambda `santashield-monitor` | Ejecuta la misma auditoría Merkle que la web. Solo tiene permiso `dynamodb:Scan` y no repara nada. | Capa gratuita de Lambda. Unos 0,10 USD al mes en lecturas. |
| Métricas EMF (`SantaShield/Diferencias`, `Coincidencias`) | Las métricas salen de una línea de log, sin llamar a `PutMetricData` ni a permisos extra. | Céntimos. |
| Alarma `santashield-integridad` | Se dispara si hay alguna diferencia **o si la auditoría deja de reportar** (`TreatMissingData: breaching`), porque un atacante podría apagar el monitor. | 0,10 USD al mes. |
| Alarma `santashield-api-5xx` | Avisa si hay 3 o más errores de servidor en 5 minutos. | 0,10 USD al mes. |
| SNS `santashield-alertas` | Manda un correo al dispararse la alarma y otro al volver a OK. | Gratis hasta 1.000 correos. |
| Dashboard `SantaShield` | Estado, integridad, API (peticiones, 4xx, 5xx, p90), errores de las Lambdas, consumo de DynamoDB y una consulta de Logs Insights con los últimos cambios. | Entra en los 3 gratuitos. |
| AWS Budgets de 3 USD al mes | Avisa al 50 % del gasto real y al 100 % del previsto. | Gratis. |

**¿Por qué no Lightsail o EC2?** Un servidor cuesta lo mismo aunque nadie lo use, hay que parchearlo y es un punto único de fallo. Con serverless pagamos por petición, la superficie de ataque es menor (no hay SSH ni sistema operativo) y cada función tiene su propio rol IAM de mínimo privilegio. Para esta carga el coste total es de céntimos al mes.

**¿Por qué una auditoría programada si la web ya verifica?** La web solo verifica cuando alguien la abre. El monitor detecta un ataque a las 3 de la mañana y avisa. Además, el despacho vuelve a comprobar cada pedido en el servidor. Son tres capas: prevención, detección y recuperación.
