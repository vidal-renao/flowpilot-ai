# Spec 007 · Sondeo adaptativo del worker

- **Estado:** Aprobada por Vidal el 2026-11-24.
- **Agente:** `architect`.
- **Viene de:** Spec 002, riesgo R3; ADR-0008.
- **Motivo:** la cola vacía originó 5.459 llamadas a `claim_jobs` en 24 horas, sin jobs pendientes ni en ejecución.

## Objetivo

Reducir las reclamaciones vacías del worker sin cambiar la cola, los reintentos, los tokens, n8n, la API ni la base de datos.

## Alcance

| Entra | No entra |
|---|---|
| Backoff adaptativo del bucle del worker | Migraciones o cambios de schema |
| Tests unitarios del bucle | Cambios en API, n8n o índices |
| Documentación y cierre de R3 | Merge, despliegue o cambio de plan de Supabase |
| Verificación local y CI | Sustituir el polling por eventos |

## Requisitos

**REQ-007-01.** WHEN un ciclo termine correctamente y reclame uno o más trabajos, THE worker SHALL esperar el intervalo base configurado y reiniciar el contador de inactividad.
- CA: con intervalo base de 10 s, un ciclo con `claimed > 0` espera 10 s.

**REQ-007-02.** WHEN un ciclo termine correctamente sin reclamar trabajos, THE worker SHALL aumentar la espera a 20, 40 y 60 segundos, manteniendo 60 segundos como máximo.
- CA: cuatro ciclos vacíos consecutivos producen `[20000, 40000, 60000, 60000]`.

**REQ-007-03.** WHEN aparezca un trabajo después de uno o más ciclos vacíos, THE worker SHALL volver al intervalo base y el siguiente periodo vacío SHALL iniciar de nuevo el backoff.
- CA: la secuencia vacío, vacío, trabajo, vacío produce `[20000, 40000, 10000, 20000]`.

**REQ-007-04.** IF la API falla, THEN THE worker SHALL conservar el backoff de errores de REQ-B2-05, separado del contador de inactividad.
- CA: los fallos siguen esperando 20, 40 y hasta 60 s; una recuperación reinicia el contador de errores.

**REQ-007-05.** WHEN el proceso reciba SIGTERM o SIGINT, THE worker SHALL mantener la salida limpia actual sin comenzar otro ciclo.
- CA: la prueba existente de terminación sigue en verde.

## No funcionales

**REQ-007-06.** THE cambio SHALL limitarse al bucle y sus pruebas, sin modificar datos, secretos, logs, contratos HTTP ni comportamiento de `runCycle`.

**REQ-007-07.** THE validación SHALL incluir tests, lint, typecheck, build, Docker Compose e imagen del worker mediante CI.

## Criterios operativos posteriores al despliegue

- `claim_jobs` ≤ 1.500 llamadas en 24 horas o reducción ≥ 70 % frente a las 5.459 observadas.
- Latencia máxima de detección con cola inactiva: 60 s.
- Cero trabajos duplicados, perdidos o bloqueados.
- Comparar Disk I/O antes y después durante 24 horas; no atribuir causalidad exclusiva sin esa comparación.

## Riesgo y reversión

- Riesgo aceptado: un trabajo nuevo puede esperar hasta 60 s cuando la cola está inactiva.
- Mitigación: al reclamar trabajo, el intervalo vuelve a 10 s.
- Reversión: restaurar el bucle anterior; no existen cambios de datos.

---
© 2026 VIDAL ECOSYSTEM.
