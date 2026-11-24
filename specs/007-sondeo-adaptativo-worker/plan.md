# Plan · Spec 007 · Sondeo adaptativo del worker

Estado: **Aprobado por Vidal el 2026-11-24**. Sin autorización de merge ni despliegue.

## Diseño

El resultado de cada ciclo ya contiene `{ apiOk, claimed }`. El bucle utilizará ambos valores:

| Resultado | Estado interno | Próxima espera |
|---|---|---|
| API falla | incrementa fallos; reinicia inactividad | 20 → 40 → 60 s |
| API correcta, 0 jobs | reinicia fallos; incrementa inactividad | 20 → 40 → 60 s |
| API correcta, ≥1 job | reinicia ambos contadores | intervalo base (10 s) |

El máximo compartido sigue siendo `MAX_WAIT_MS = 60000`. No se añaden variables ni dependencias.

## Archivos

- `worker/loop.ts`: usar `claimed` y mantener contadores separados.
- `tests/unit/worker.test.ts`: pruebas del backoff vacío y del reinicio al reclamar.
- `docs/adr/0008-orquestacion-cola-y-reintentos.md`: anotar resolución de R3.
- `docs/journal/2026-11-24.md`: evidencia y estado.
- `MEMORY.md`: actualizar solo cuando el cambio quede verificado.

## Estrategia de pruebas

1. Escribir primero las pruebas nuevas y comprobar que describen el fallo actual.
2. Implementar el mínimo cambio en `runLoop`.
3. Ejecutar unitarios del worker.
4. Ejecutar lint, typecheck, suite completa y build.
5. Validar Compose e imagen del worker.
6. Abrir PR en borrador para ejecutar toda la CI.
7. No fusionar ni desplegar sin una autorización posterior.

## Seguridad y datos

- Sin acceso adicional a Supabase.
- Sin cambios en RLS, funciones, tablas o índices.
- Sin nuevos secretos ni valores en logs.
- Sin cambios en los contratos worker → API → n8n.

## Reversión

Revertir el commit de `worker/loop.ts` y sus tests. No hay migración, datos ni configuración remota que restaurar.

---
© 2026 VIDAL ECOSYSTEM.
