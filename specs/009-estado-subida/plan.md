# Plan · Spec 009

1. `lib/intake-progress.ts`: función pura que traduce estado e intento de la ejecución a una etapa, y los tiempos.
2. Acción de servidor `uploadProgress` que lee `executions` con la sesión del usuario.
3. `upload-progress.tsx`: consulta cada 3 s y se detiene al terminar.
4. Etiqueta y error de tamaño con `{mb}`.

Se consulta por sondeo y no por Realtime: son unos segundos por documento y no exige cambiar Supabase.
