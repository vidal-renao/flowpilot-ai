# Spec 009 · Estado en vivo tras subir un PDF

Aprobada por Vidal el 2026-12-08, durante el ensayo de la demo.

## Problema
Tras subir un PDF solo se ve «Dokument empfangen und in der Warteschlange.». Hay que recargar para saber si ya está procesado.

## Requisitos
- **REQ-009-01.** WHEN una subida manual termina bien, THE pantalla SHALL mostrar los pasos recibido → en cola → procesando → listo según el estado real de la ejecución, sin recargar.
- **REQ-009-02.** THE pantalla SHALL NOT mostrar porcentajes: la cola y el procesado no informan de avance medible.
- **REQ-009-03.** WHEN la ejecución termina, THE pantalla SHALL ofrecer el enlace a la revisión del documento; si falla, a las ejecuciones.
- **REQ-009-04.** WHEN pasan 120 s sin terminar, THE pantalla SHALL avisarlo; a los 600 s SHALL dejar de consultar y decirlo.
- **REQ-009-05.** THE consulta SHALL usar la sesión del usuario (RLS).
- **REQ-009-06.** THE límite de tamaño mostrado SHALL ser el que aplica el servidor (`WEBHOOK_MAX_FILE_MB`).

## Fuera de alcance
Webhook, base de datos, n8n y worker.
