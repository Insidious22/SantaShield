# Ensayo del 14 de diciembre de 2026

Se ejecutó el flujo mediante la API publicada en AWS, desde la cuenta de demostración del taller, con el conjunto ficticio oficial. El entorno de producción del concurso usa la región us-east-1.

| Paso | Resultado observado |
| --- | --- |
| Aplicación y acceso | Los cuatro archivos web coincidieron con la copia local. La API exigió sesión. La sesión de Cognito permitió consultar los pedidos. |
| Inicio | 1.000 filas operativas, 1.000 esperadas y 1.000 coincidencias. |
| Edición autorizada | NAV-0001 pasó de bicicleta a casco. |
| Incidente de ensayo | NAV-0001 modificado y NAV-0013 ausente. Quedaron 999 filas y 998 coincidencias. |
| Despacho previo a la reparación | Se envió NAV-0014 y se retuvieron los otros dos pedidos. |
| Recuperación | Se restauraron el casco y la solicitud ausente. NAV-0014 conservó el estado Enviado. La llamada de recuperación tardó 0,34 s y la consulta de auditoría siguiente tardó 0,96 s. |
| Repetición | La segunda recuperación omitió los tres registros íntegros. El segundo despacho solo procesó los dos pendientes. |
| Reinicio de práctica | Los tres ejemplos volvieron a sus valores iniciales con nuevas revisiones. La auditoría final confirmó 1.000 coincidencias y cero alertas. |

Los tiempos son mediciones de una ejecución de la API. El tiempo que muestra la web comprende además la actualización de la lista y la verificación. La prueba automatizada se puede repetir con [el verificador](../scripts/verify.py) siguiendo las indicaciones del [README](../README.md).

También se comprobó el panel local desde el navegador, con la simulación del incidente, los motivos de retención y la recuperación. La pantalla de acceso publicada se comprobó por separado. Las 13 pruebas de Python con DynamoDB simulado pasaron.
