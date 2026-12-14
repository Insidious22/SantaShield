# SantaShield · El árbol que verifica la Navidad

**Propuesta técnica para MEGATHLON 2026 · BUSWH · E03 · UCSG**

> ¿Podemos detectar dos cartas alteradas entre mil, recuperar el último deseo autorizado y demostrar que el resto del taller siguió funcionando?

La propuesta convierte el árbol navideño en una visualización de un **árbol de Merkle**. Cada luz representa una carta, las ramas agrupan sus huellas digitales y la estrella muestra si el conjunto observado coincide con el autorizado. El jurado podrá seguir un incidente desde la luz afectada hasta la decisión de despacho y consultar cuánto costó resolverlo.

## Punto de partida

| Ya existe en SantaShield | Trabajo propuesto |
|---|---|
| Árbol 3D, aurora, mapa y trineo interactivo | Conectar las ramas y la estrella con verificaciones criptográficas reales |
| Tabla operativa y referencia autorizada en DynamoDB | Conservar versiones autorizadas y raíces firmadas con permisos independientes |
| Auditoría completa al cargar, verificar y escribir | Procesar cambios individuales y conservar una reconciliación completa periódica |
| Retención por pedido y recuperación administrativa | Automatizar casos inequívocos y escalar los ambiguos a revisión humana |
| Ensayo con tres pedidos ficticios | Laboratorio reproducible con métricas de continuidad, latencia y costo |

El [ensayo documentado en AWS](validacion.md) registró 998 coincidencias, dos pedidos retenidos y uno enviado en el lote de tres. La recuperación tardó 0,34 s y la auditoría posterior 0,96 s. Son resultados de una ejecución de la versión inicial. El piloto deberá medir de nuevo ambos tiempos.

## 1. Qué verá el jurado

| Momento | Escena | Evidencia que debe poder abrirse |
|---|---|---|
| Inicio | Estrella dorada y aurora verde | Dos raíces coincidentes, versión, hora y 1.000 cartas verificadas |
| Cambio autorizado | Se ilumina la ruta de Camila hasta la estrella | Nueva revisión y actualización de la raíz autorizada |
| Incidente | Aurora roja y dos ramas resaltadas | Regalo alterado en Santiago y carta ausente en Río de Janeiro |
| Despacho | El trineo vuela a Rosario | Confirmación del servidor para Nicolás y motivo de las dos retenciones |
| Recuperación | Las ramas recuperan su color tras verificar | Regalo elegido por el jurado, carta restaurada y envío previo conservado |
| Reintento | El trineo visita los destinos pendientes | Dos envíos nuevos y un pedido omitido por estar enviado |

Si falta evidencia reciente, la estrella pasa a **verificación pendiente**. El panel muestra el estado con texto e iconos además del color. En móvil, tocar una luz abre la misma ficha que seleccionar la carta en la lista.

## 2. Cómo funciona el árbol

```mermaid
flowchart BT
    A["Carta A"] --> AB["Huella AB"]
    B["Carta B"] --> AB
    C["Carta C"] --> CD["Huella CD"]
    D["Carta D"] --> CD
    AB --> R["Estrella · raíz"]
    CD --> R
```

1. **Asignar posiciones estables.** Para las 1.000 cartas iniciales se reservan 1.024 hojas, con 10 niveles hasta la raíz. Cada identificador conserva su posición. Una ausencia deja una marca explícita para evitar que las demás hojas cambien de lugar. Una cancelación autorizada se distingue de una pérdida.
2. **Calcular huellas reproducibles.** Incluir identificador, revisión, estado y todos los campos relevantes del pedido. Usar [JSON canónico](https://www.rfc-editor.org/rfc/rfc8785.html) y SHA-256, con prefijos distintos para hojas y nodos internos siguiendo el principio de separación de dominios de [RFC 9162](https://www.rfc-editor.org/rfc/rfc9162.html#section-2.1).
3. **Comparar dos árboles.** Uno refleja los datos operativos y otro la referencia autorizada. Con los nodos almacenados, cambiar una carta requiere recalcular su hoja y diez antecesores. Si las raíces difieren, descender por las ramas distintas hasta identificar las cartas y comparar sus campos.
4. **Proteger la referencia.** Firmar la raíz autorizada junto con su versión e identificador de conjunto. Reservar la firma al flujo autorizado y conservar el último número de versión confiable fuera del alcance de quien modifica la operativa. Rechazar firmas inválidas y versiones antiguas.

**Límite de la prueba.** Una raíz permite detectar diferencias respecto de una versión confiable. Para restaurar el contenido hace falta conservar esa versión. Si se compromete también la autoridad de firma, se debe suspender la reparación automática y revisar evidencia independiente.

## 3. Arquitectura y decisiones operativas

Mantener como base [la arquitectura actual](../README.md#arquitectura-desplegada) con Amplify, Cognito, API Gateway, tres funciones Lambda y dos tablas DynamoDB. Gestión autoriza, Recuperación repara la operativa y Simulación queda limitada a los ejemplos ficticios. Evaluar el costo incremental de cada ampliación antes de desplegarla.

```mermaid
flowchart LR
    G[Gestión] -->|Transacción| O[(Operativa)]
    G -->|Misma transacción| R[(Referencia)]
    O --> S[DynamoDB Streams]
    S --> V[Verificador]
    R --> V
    V --> I[Incidentes y ramas afectadas]
    I --> P[Panel 3D]
    I --> A{¿Reparación autorizada?}
    A -->|Sí| L[Recuperación]
    A -->|No| M[Revisión humana]
    L -->|Escritura condicional| O
```

- **Detección.** Probar [DynamoDB Streams con Lambda](https://docs.aws.amazon.com/lambda/latest/dg/with-ddb.html). Procesar eventos repetidos sin duplicar reparaciones. Volver a leer ambas versiones juntas antes de decidir. Una reconciliación completa periódica detectará diferencias omitidas por el procesamiento incremental.
- **Consistencia.** Comparar raíces del mismo corte de datos. Si hubo escrituras durante el cálculo, reintentar o mostrar el resultado como pendiente. El despacho siempre verifica el pedido en el servidor, incluso si el panel sigue verde.
- **Recuperación.** Automatizar solo una ausencia o alteración con referencia vigente verificada, sin cancelación ni conflicto. Condicionar la escritura a las revisiones observadas y verificar después. Ante un conflicto, conservar la versión nueva y reevaluar. Un registro desconocido requiere revisión.
- **Continuidad.** Si falla la referencia, suspender los envíos que no puedan verificarse. Mantener las consultas disponibles cuando sea posible e indicar la antigüedad de los datos. Si falla la escena 3D, conservar las operaciones desde la lista.
- **Historial.** Registrar autorización, detección, retención, reparación y despacho con hora, revisión e identificador de operación. La línea temporal del mapa reproducirá los hechos sin repetir escrituras.

Una instancia única de Lightsail sigue siendo una alternativa de costo fijo. Concentrar allí la aplicación y ambas copias introduce un punto único de fallo. Mezclar PostgreSQL y DynamoDB añade coordinación entre motores. Reconsiderar esas opciones si las mediciones justifican el cambio.

## 4. Laboratorio de resiliencia

Ejecutar en un entorno aislado con datos ficticios. Para la presentación, permitir pausar la recuperación automática tras detectar el incidente para que el jurado pueda inspeccionar la retención.

| Prueba | Criterio de aceptación |
|---|---|
| Cambiar el regalo autorizado y retirar otra carta | Identificar ambas y recuperar el regalo elegido, aunque difiera del CSV |
| Alterar 100 cartas | Localizar las 100 y permitir el despacho de pedidos íntegros que estén listos |
| Dos operadores confirman el mismo pedido | Una sola transición a enviado y un resultado explícito para el segundo intento |
| Repetir un evento de recuperación | Ninguna reparación adicional sobre un pedido ya íntegro |
| Interrumpir la conexión tras confirmar | Consultar el estado persistido antes de reintentar |
| Referencia inaccesible o firma inválida | Bloquear decisiones sin evidencia y avisar al operador |

## 5. Cómo demostrar el ahorro

Repetir el mismo guion sobre la versión actual y el piloto, con idénticos datos iniciales, región, concurrencia y número de operaciones. Separar arranques en frío de ejecuciones en caliente. Registrar al menos 30 repeticiones por escenario y publicar los resultados junto con la configuración.

| Indicador | Medición |
|---|---|
| Detección y reparación | Mediana y percentil 95 desde el incidente hasta la alerta y desde la alerta hasta la verificación |
| Continuidad del despacho | Pedidos íntegros y listos confirmados sobre los íntegros y listos solicitados |
| Disponibilidad del servicio | Proporción de comprobaciones satisfactorias en una ventana declarada |
| Integridad | Envíos con diferencias, duplicados y recuperaciones incorrectas. Objetivo de cero para cada uno |
| Eficiencia | Unidades de lectura y escritura, GB-segundo de Lambda, transferencia y registros por operación |
| Costo por 1.000 operaciones | Costo total del período dividido por operaciones de negocio completadas, multiplicado por 1.000 |
| Fluidez | Tiempo por cuadro y FPS durante giro, alerta y vuelo en el mismo portátil y teléfono |

Incluir firma, almacenamiento de versiones, monitoreo y reintentos en el costo. Mostrar el importe antes y después de créditos. Un 99,8 % de cartas íntegras describe los datos, no la disponibilidad del servicio.

## 6. Orden de implementación

1. Instrumentar el flujo actual y guardar una línea base reproducible.
2. Construir ambos árboles y comprobar que una actualización incremental produce la misma raíz que el cálculo completo. Conectar las ramas al panel.
3. Proteger las raíces y ensayar el verificador en modo de observación. Medir falsas alertas durante cambios legítimos.
4. Activar la reparación selectiva en el laboratorio, probar concurrencia y repetir las mediciones de costo.
5. Presentar el caso en vivo con una pregunta del jurado, una alteración visible y un informe final de qué se conservó, qué se recuperó y cuánto costó.

**Decisión de adopción.** Conservar el cálculo incremental si reduce el trabajo total sin perder detección ni consistencia. Si comparar directamente las 1.000 cartas resulta más barato, mantener esa comparación y valorar el árbol por la evidencia verificable que aporta.

## Estado de implementación

- **Hecho (fase 2, núcleo).** Árbol operativo y autorizado en `api/merkle.py`, servido en `GET /audit` como bloque `merkle`: posiciones estables (1.024 hojas, 10 niveles), JSON canónico y SHA-256 con separación de dominios, marca explícita de ausencia, cancelación autorizada distinta de una pérdida, descenso solo por las ramas distintas y rutas de prueba por carta. La estrella del árbol 3D refleja la raíz y el panel de Integridad muestra las dos raíces y recalcula cada ruta en el navegador. `tests/test_merkle.py` comprueba que la actualización incremental produce la misma raíz que el cálculo completo, que se localizan 100 alteraciones y el recorrido del ensayo.
- **Pendiente.** Firma de la raíz y versión confiable (sección 2.4), DynamoDB Streams y verificador incremental (sección 3), pausa de la recuperación automática, laboratorio de resiliencia (sección 4) y medición de costo y fluidez (sección 5).
