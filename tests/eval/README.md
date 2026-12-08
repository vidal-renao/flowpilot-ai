# Conjunto de evaluación sintético

Spec 006 (FP-Q05 y FP-Q06). **Todos los datos son inventados**: empresas, UID, importes y fechas. Los IBAN son ejemplos públicos de documentación bancaria (`CH93…`, `CH56…`, `FR76…`). Regla: nunca añadir documentos reales ni datos personales.

| Archivo | Para qué |
|---|---|
| `cases.json` | Fuente de verdad: líneas de texto de cada factura y valores esperados por campo (`null` = el dato no figura) |
| `fixtures/*.pdf` | PDFs generados desde `cases.json`; se versionan para que el test lea bytes reales |
| `evaluate.ts` | Compara lo extraído con lo esperado: `correct`, `absent_ok`, `missing`, `wrong`, `invented`; marca como *peligroso* un valor mal con confianza ≥ 0,9 |
| `extraction-eval.test.ts` | Pasa el proveedor `local` por los casos y exige cero fallos y cero valores peligrosos |

## Casos

`chf-simple`, `eur-francesa-dos-lineas`, `hotel-iva-alojamiento` (3,8 %, ä/ü), `eur-ingles-formato-aleman`, `exento-de-iva` (0 %), `recibo-minimo`, `iban-con-digito-erroneo`, `cabecera-ruidosa`, y las dos de la demo B10 (`demo-factura-valida`, `demo-iban-cambiado`, ver `docs/runbooks/guion-demo.md`). Aparte, en el mismo test: PDF escaneado sin texto (`no_text_layer`) y PDF corrupto (el proveedor lanza).

Fuera de este conjunto: el duplicado por CHE + número es una regla de validación (B4), cubierta en `tests/rls/validation.test.ts`; el fallo técnico inyectado en el worker está en `tests/unit/extraction.test.ts`.

## Uso

```powershell
npm run eval:extraction   # tabla por campo + comprobación
npm run eval:fixtures     # regenera los PDFs tras editar cases.json
```

## Límites

Un 100 % aquí **no** es una cifra de precisión: son facturas escritas por nosotros con las etiquetas que el extractor conoce. Sirve para detectar regresiones y para añadir un caso cada vez que aparezca un fallo real (con datos inventados equivalentes).

---
© 2026 VIDAL ECOSYSTEM.
