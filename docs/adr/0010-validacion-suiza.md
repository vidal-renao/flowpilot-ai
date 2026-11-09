# ADR-0010 · Validación suiza determinista

- **Estado:** Aceptado
- **Fecha:** 2026-11-09
- **Decide:** Vidal Reñao Lopelo

## Contexto
B4 añade reglas sin IA sobre el borrador de B3: IVA, IBAN, número CHE, duplicados y cambio de IBAN. Detalle en `specs/004-validacion-suiza/`.

## Decisión
1. **Tolerancia de 0,05 CHF** en IVA y total, por el redondeo por línea o al céntimo de 5.
2. **Duplicado:** mismo número CHE y número de factura; sin CHE, nombre normalizado y número. Siempre, también, el mismo archivo (SHA-256). Solo dentro del espacio.
3. **Cambio de IBAN:** se compara con el último documento del mismo proveedor en el espacio, salvo los rechazados. Si cambia, `fail`.
4. **IBAN QR** (IID 30000–31999): aviso, no error.
5. **Resultado en `documents.validation`** (jsonb), con códigos y campos, nunca valores.
6. **Sin aprobación automática en B4.** Se calcula `auto_approvable`; B5 decidirá con aprobación de Vidal.

## Dígito de control del número CHE
Según eCH-0097 V5.2.0, apartado 2.4.2 ([eCH](https://www.ech.ch/sites/default/files/dosvers/hauptdokument/STAN_d_DEF_2021-07-02_eCH-0097_V5.2.0_Datenstandard%20Unternehmensidentifikation.pdf)):
- Los 8 primeros dígitos se multiplican por 5, 4, 3, 2, 7, 6, 5, 4 y se suman.
- Dígito de control = 11 − (suma mod 11). Si el resto es 0, el dígito es 0. Si sale 10, el número no se asigna y es inválido.
- Ejemplo del estándar: `CHE-109.322.551` es válido.

## Consecuencias
- (+) Reglas probables al 100 % sin red ni coste.
- (+) Las señales de fraude más comunes (duplicados y cambio de IBAN) se detectan antes de cualquier pago.
- (−) Un proveedor que cambia de banco legítimamente aparecerá como `fail` y pasará por revisión.
- (−) Facturas con varios tipos de IVA darán `fail` hasta ampliar el esquema.

---
© 2026 VIDAL ECOSYSTEM.
