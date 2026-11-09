# QA · T9 · Revisión de seguridad (B4)

- **Resultado:** sin hallazgos bloqueantes.
- **Fecha:** 2026-11-09.
- **Revisor:** agente `security`, el mismo asistente que implementó B4. **No es una revisión independiente.**

| Comprobación | Resultado | Evidencia |
|---|---|---|
| El resultado no contiene valores del documento (REQ-B4-06) | OK | Tests de reglas y del paso; filas reales de T8 solo con códigos, estados y campos |
| Duplicados y cambio de IBAN solo dentro del espacio (REQ-B4-05) | OK | Tests RLS; control: quitar el filtro de espacio hace fallar el test |
| Funciones de servidor solo para `service_role` | OK | Comprobado en Zúrich tras aplicar 0009 |
| `supplier_key` y `duplicate_key` ejecutables por usuarios autenticados | Aceptado | Funciones puras e inmutables sin `security definer`: solo transforman el JSON que reciben y no leen tablas |
| Logs del paso validate | OK | 3 `console.error`, solo con ids, intento y código |
| Reglas sin IA ni red (REQ-B4-01) | OK | Funciones puras en `lib/validation/` |

## Pendiente
| # | Hallazgo | Propuesta |
|---|---|---|
| S7 | Un proveedor que cambia de banco legítimamente queda en `fail` | Esperado (ADR-0010); B5 debe mostrar el motivo para que el revisor lo confirme |
| S4 | Revisión no independiente (B2, B3, B4) | Segunda revisión antes de producción |

---
© 2026 VIDAL ECOSYSTEM.
