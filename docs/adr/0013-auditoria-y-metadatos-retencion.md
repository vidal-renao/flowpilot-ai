# ADR-0013 · Retención de `audit_log` y de los metadatos del documento

- **Estado:** Aceptado
- **Decide:** Vidal Reñao Lopelo
- **Fecha de la decisión:** 2026-11-20 (propuesto el 2026-11-12)
- **Contexto:** `docs/SECURITY.md` §6 recoge dos contradicciones con ADR-0005.
  1. ADR-0005 pide purgar `audit_log` a los 12 meses «con rol dedicado», pero la migración 0004 pone triggers de solo inserción que fallan siempre, y la constitución §5.3 no admite excepción.
  2. ADR-0005 vacía los campos extraídos pero no pone plazo a los metadatos del documento (nombre, tamaño, SHA-256, quién lo subió).

## Opciones

**1. `audit_log`**
- **1a. Conservarlo sin plazo** (recomendada). El registro solo guarda ids, acciones y nombres de campo, nunca valores (hay prueba). Mantiene la constitución tal como está y la trazabilidad. Coste: crece sin límite, aunque a un ritmo bajo. Ajuste: ADR-0005 pasa a decir «sin plazo, sin datos de documentos».
- **1b. Rol de purga con excepción en los triggers.** Cumple ADR-0005 al pie de la letra, pero abre una puerta de borrado en el registro de seguridad y exige cambiar la constitución §5.3.

**2. Metadatos del documento**
- **2a. Conservarlos mientras exista el espacio** (recomendada para el MVP): el SHA-256 es lo que permite detectar reenvíos tras la purga. Nombre de archivo y usuario son datos mínimos.
- **2b. Plazo propio (p. ej. 12 meses) y anonimizar el nombre del archivo.** Más estricto con nDSG, pero la detección de duplicados por hash deja de ver facturas antiguas (se suma a RR-14).

## Decisión
**1a + 2a.** `audit_log` se conserva sin plazo (solo ids, acciones y nombres de campo, nunca valores). Los metadatos del documento (nombre, tamaño, SHA-256, quién lo subió) se conservan mientras exista el espacio de trabajo.

## Consecuencias
Sin cambios de código ni de schema: ya era el comportamiento actual. Se actualizan ADR-0005 (fila `audit_log` → «sin plazo») y `docs/SECURITY.md` §6 (contradicciones 1 y 5, ahora resueltas) y §7 (punto 2, cerrado).

---
© 2026 VIDAL ECOSYSTEM.
