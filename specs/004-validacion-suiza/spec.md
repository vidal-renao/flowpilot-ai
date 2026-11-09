# Spec 004 · B4 · Validación suiza

- **Estado:** Proposed. Pendiente de la aprobación de Vidal y de sus respuestas a D1–D6.
- **Agente:** `architect`. **Fecha:** 2026-11-09.
- **Viene de:** Spec 001, bloque B4. ADR-0001, ADR-0004, ADR-0009; constitución §4.1 y §4.2.

## Objetivo
`/api/steps/validate` deja de ser esqueleto: aplica reglas deterministas al borrador de B3, guarda el resultado de cada regla y marca qué documentos podrían aprobarse solos. En B4 todo sigue terminando en `revision` (D6); B5 usará el resultado.

## Alcance
| Entra | No entra |
|---|---|
| Reglas en `lib/validation/`, sin IA y sin red | Bandeja de revisión y aprobación (B5) |
| Duplicados y cambio de IBAN contra documentos del mismo espacio | Consulta al registro UID oficial o a bancos |
| Migración 0009: columna `validation` y función de guardado | Presupuestos y pedidos (ADR-0009, D5) |
| Ajuste del proveedor simulado para que pase las reglas | Reglas configurables por espacio |

## Reglas
Cada regla devuelve `ok`, `warn` o `fail`, con el campo afectado. `fail` bloquea la aprobación automática; `warn` la desaconseja.

| Código | Regla | Resultado si no se cumple |
|---|---|---|
| `required_fields` | Proveedor, número, fecha, total y moneda presentes | `fail` |
| `vat_rate` | Tipo 8,1, 2,6, 3,8 o 0 % | `fail` (el esquema ya lo exige) |
| `vat_amount` | IVA = neto × tipo, con tolerancia D1 | `fail` |
| `total_amount` | Total = neto + IVA, con tolerancia D1 | `fail` |
| `iban_checksum` | IBAN con dígito de control válido (mod 97) y longitud correcta para CH y LI (21) | `fail` |
| `iban_qr` | IBAN QR (IID 30000–31999) | `warn`: requiere referencia QR |
| `uid_checksum` | Número CHE con dígito de control válido | `fail` |
| `dates` | Fecha no futura; vencimiento ≥ fecha | `warn` |
| `duplicate` | Misma clave de duplicado que otro documento del espacio (D2) | `fail` |
| `iban_changed` | El proveedor tenía otro IBAN en un documento anterior (D3) | `fail`: posible fraude |
| `low_confidence` | Algún campo bajo `AI_MIN_CONFIDENCE` | `warn` |

## Requisitos

**REQ-B4-01.** THE reglas SHALL vivir en `lib/validation/` como funciones puras, sin IA, red ni base.
- CA: test de importaciones; cada regla con tests de caso válido, inválido y límite.

**REQ-B4-02.** WHEN llega `validate` con borrador, THE API SHALL aplicar todas las reglas y guardar el resultado junto con el paso, en una transacción.
- CA: `documents.validation` tiene una entrada por regla con código, estado y campo.

**REQ-B4-03.** IF el documento no tiene borrador (bloqueado por consentimiento), THEN THE API SHALL guardar `validation = { skipped: "no_data" }` y seguir a revisión.

**REQ-B4-04.** THE API SHALL calcular `auto_approvable = true` solo si no hay ningún `fail` ni `warn`.
- CA: en B4 nunca cambia el destino: todo va a `revision` (D6).

**REQ-B4-05.** THE reglas `duplicate` e `iban_changed` SHALL comparar solo con documentos del mismo espacio y nunca con el propio documento.
- CA: test RLS o de función con dos espacios.

**REQ-B4-06.** THE resultado SHALL contener códigos y campos, nunca valores del documento.
- CA: el resultado de `iban_changed` dice qué campo, no el IBAN anterior.

**REQ-B4-07.** IF el resultado no cumple su esquema Zod, THEN THE API SHALL no guardarlo y responder 500, para que n8n reintente.

**REQ-B4-08.** THE proveedor simulado SHALL generar un número CHE y un IBAN que pasen sus reglas, para que la demo muestre el camino sin errores.

## Decisiones para Vidal
| # | Pregunta | Recomendación | Alternativa |
|---|---|---|---|
| D1 | ¿Tolerancia de redondeo en IVA y total? | **0,05 CHF**: el IVA se redondea por línea o al céntimo de 5 | Exacto al céntimo: falsos errores frecuentes |
| D2 | ¿Qué es un duplicado? | **Mismo número CHE + número de factura**; si no hay CHE, nombre normalizado + número. Y siempre el mismo archivo (SHA-256) | Solo el mismo archivo: no detecta reenvíos escaneados de nuevo |
| D3 | ¿Con qué se compara el IBAN? | **Con el último documento del mismo proveedor en el espacio**, salvo los rechazados | Con todos los IBAN vistos del proveedor: más falsos avisos si cambia de banco legítimamente |
| D4 | ¿IBAN QR? | **Aviso, no error** | Error: bloquearía facturas QR legítimas |
| D5 | ¿Dónde se guarda el resultado? | **Columna `documents.validation` (jsonb)** | Tabla `validation_results`: más consultas, sin beneficio en fase 1 |
| D6 | ¿Se aprueba algo solo? | **No en B4.** Se calcula `auto_approvable` y B5 decide con tu aprobación | Aprobar ya lo que pase todas las reglas: sin bandeja, nadie lo vería |

### Diferencias detectadas
| Elemento | Versión A | Versión B | Cubre |
|---|---|---|---|
| Destino tras validar | Doc vivo, workflow A: «todo correcto → destino» | ADR-0004 y B5: el destino CSV aún no existe | D6 |
| Número CHE del simulado | Simulado: `CHE-123.456.789`, número de ejemplo | `uid_checksum`: probablemente no pasa (por verificar) | REQ-B4-08 |

## Riesgos
| # | Riesgo | Estado | Respuesta |
|---|---|---|---|
| R1 | Algoritmo del dígito de control UID | **Unknown:** se sabe que es módulo 11 sobre 8 dígitos; no he podido abrir una fuente que dé los pesos | T1 lo verifica en la ordenanza UID o en la documentación del BFS antes de programarlo |
| R2 | Tipos de IVA | Verified: 8,1, 2,6 y 3,8 % a 1 de enero de 2026 ([WEKA](https://www.weka.ch/themen/finanzen-controlling/mehrwertsteuer/buchfuehrung-und-abrechnung/article/mehrwertsteuersaetze-aktuelle-mwst-saetze-ch-und-eu/)) | Revisar si cambian |
| R3 | Facturas con varios tipos de IVA | Pending | El esquema actual admite un solo tipo; facturas mixtas darán `fail` y van a revisión |

---
© 2026 VIDAL ECOSYSTEM.
