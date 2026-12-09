# 2026-12-09 · La revisión conserva lo escrito

Auditoría de las mejoras del día (Opus 5.5): dos fallos en la revisión, reproducidos en el navegador.

- React vaciaba el formulario al terminar la acción, también con error. Ahora se envía a mano y se rehace solo al cambiar `review_version`.
- Confirmar un error y corregirlo a la vez lo dejaba anotado como confirmado. Ahora solo cuentan los errores que quedan. Sin cambios en la base.

Segunda auditoría del arreglo: sin defectos graves ni medios. Quedan, bajos: un error creado al corregir no tiene casilla hasta guardar (ya existía); un doble clic rápido podría dar un conflicto engañoso; al guardar se pierde el foco del teclado (los dos últimos, sin probar).

---
© 2026 VIDAL ECOSYSTEM.
