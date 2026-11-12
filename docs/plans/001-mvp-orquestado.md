# Plan 001 · MVP orquestado por agentes

- **Estado:** propuesto el 2026-11-12. Pendiente de las cuatro decisiones de la sección 6.
- **Encargo de Vidal:** «sé tú el orquestador, crea tus subagentes, no me preguntes hasta terminar salvo que haya que decidir algo, audita tus resultados y haz un MVP óptimo».
- **Marco:** `docs/constitution.md` y `AGENTS.md` siguen vigentes. Este plan no los cambia: organiza el trabajo dentro de ellos.

## 1. Qué es «MVP óptimo» aquí

Una PYME suiza puede usarlo de verdad y Vidal puede enseñarlo en Upwork:

1. La factura entra sola (webhook o subida) y se procesa sin que nadie mire.
2. **La IA lee el PDF de verdad**, no un simulado.
3. Las reglas suizas deciden qué es fiable y qué no.
4. Una persona revisa, corrige, aprueba o rechaza, con trazabilidad.
5. Lo aprobado sale en CSV para la contabilidad.
6. **Está en alemán**, porque el cliente es suizo.
7. **Está desplegado** en una URL, no solo en el portátil de Vidal.

Lo que hoy falta de esa lista: los puntos 2, 6 y 7, más cerrar B5.

## 2. Bloques

| # | Bloque | Entrega | Depende de |
|---|---|---|---|
| B5 | Revisión y salida (en curso) | T7 E2E, T9 aceptación, T10 seguridad | PR #33 integrado |
| B6 | Extracción real con IA | Proveedor OpenAI o Anthropic tras el adaptador que ya existe; tests de contrato con PDFs reales; confianza medida | Decisión D-A |
| B7 | Idiomas DE/EN/ES | `next-intl`, todas las pantallas y mensajes de regla | B5 |
| B8 | Preparar el despliegue | Límite de 4,5 MB, región de funciones, variables en Vercel, runbook de despliegue y de vuelta atrás | B7 |
| B9 | Seguridad y nDSG | S1–S7 cerrados, modelo de amenazas (constitución §5.6), purga a 90 días | B6 |
| B10 | Puerta 1 | Demo de extremo a extremo y vídeo para la propuesta de Upwork | B8, B9 |
| B11 | Embeddings con Supabase | Sugerencia de cuenta contable a partir del histórico aprobado | Decisión D-D |
| B12 | DevOps completo (k3s, Helm, observabilidad) | Fuera del MVP: exige VPS de pago | Decisión aparte |

El MVP son B5 a B10. B11 entra solo si Vidal lo pide ahora. B12 queda fuera.

## 3. Cómo orquesto

Un agente por tarea, como manda `AGENTS.md`. Yo coordino, reparto y cierro; no implemento lo que delego.

| Agente | Qué le doy | Qué devuelve |
|---|---|---|
| `architect` | El bloque y sus requisitos | `spec.md`, `plan.md`, `tasks.md` y el ADR |
| `db` | La spec aprobada | Migración y tests RLS escritos antes |
| `api`, `ai`, `validation`, `ui`, `n8n` | Una tarea de su ámbito | Código con tests escritos antes |
| `qa` | El bloque terminado | E2E y evidencias en `docs/qa/` |
| `reviewer` | **Solo el diff y la spec, sin ver cómo se hizo** | Hallazgos o visto bueno |
| `docs-keeper` | El bloque cerrado | Journal, `MEMORY.md`, ADR |

Reglas que me impongo:

- Ningún agente aprueba su propio trabajo. El `reviewer` arranca con contexto limpio y no ha visto la implementación: así se cierra el pendiente S4, que era precisamente que las revisiones no eran independientes.
- Nada se da por hecho sin comprobarlo: los tests se ejecutan, la CI se espera en verde y el resultado se mira.
- Un PR por tarea. Lo integro yo cuando la CI está verde y el `reviewer` no tiene hallazgos abiertos.
- Si un agente se desvía de su ámbito, se para y se reparte otra vez.

## 4. Cómo audito

Cada bloque pasa por cuatro filtros antes de cerrarse:

1. **Tests primero.** La prueba que representa el requisito se escribe antes que el código y se la ve fallar.
2. **CI en verde:** lint, tipos, tests, RLS, build y Trivy.
3. **Revisión independiente** por el agente `reviewer`, contra la spec y contra la constitución.
4. **Evidencia escrita** en `docs/qa/`, con cada requisito EARS marcado contra su criterio de aceptación.

Un bloque no está cerrado porque compile. Está cerrado cuando sus criterios de aceptación tienen evidencia.

## 5. Cuándo paro y pregunto

Solo en estos casos, que son los de la constitución §1:

- Un gasto nuevo que no esté ya autorizado.
- Un cambio de arquitectura que contradiga un ADR aprobado.
- Un borrado de datos o una migración destructiva.
- Un despliegue a producción no cubierto por la autorización de la sección 6.
- Un hallazgo de seguridad que obligue a replantear el alcance.

Para todo lo demás decido yo y lo dejo escrito en el journal.

## 6. Decisiones que necesito de Vidal

| # | Decisión | Por qué no la tomo yo |
|---|---|---|
| D-A | **Extracción real con IA.** Hoy el proveedor es simulado (ADR-0009) y nunca lee el PDF. Un MVP vendible necesita una clave de OpenAI o Anthropic, con coste de unos pocos francos para las pruebas | Constitución §1.2: nada de pago sin OK |
| D-B | **Migraciones en Zúrich.** Autorización permanente para aplicar las migraciones **aditivas** (sin borrados ni cambios destructivos) cuando sus tests RLS estén en verde, informando después | `AGENTS.md` §5 exige petición explícita cada vez |
| D-C | **Despliegue en Vercel.** Desplegar el MVP en el plan Hobby, gratuito. Aviso: Hobby es solo para uso no comercial; cobrar a un cliente exigiría Pro, unos 20 $ al mes | Constitución §1.3 |
| D-D | **Embeddings.** Vidal ya decidió el cómo: con Supabase, no por API. La ruta sería `pgvector` más el modelo `gte-small` que Supabase ejecuta en sus Edge Functions, sin coste por llamada. Falta decidir si entra en el MVP o después de la Puerta 1 | Alcance y ADR nuevo |

## 7. Riesgos

| # | Riesgo | Respuesta |
|---|---|---|
| R1 | La extracción real acierta menos que el simulado y casi todo acaba en revisión | Es el comportamiento correcto según la constitución §4.2. Se mide con los PDFs de prueba y se ajusta el umbral de confianza |
| R2 | Vercel limita el cuerpo a 4,5 MB y hoy aceptamos 10 | B8: subida directa a Storage desde el navegador, o bajar el límite y documentarlo |
| R3 | Traducir al alemán sin hablante nativo que revise | Los mensajes de regla son los críticos. Se marcan para que Vidal los repase antes de la demo |
| R4 | n8n sigue en local: la demo depende del portátil | Asumido en el MVP. Llevarlo a un VPS es B12, de pago |

---
© 2026 VIDAL ECOSYSTEM.
