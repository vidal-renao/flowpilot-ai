// © 2026 VIDAL ECOSYSTEM
// Puertos del E2E. La aplicación usa el 3100 fijo del proyecto; el doble de Supabase
// el 54330 (el 54329 es el Postgres de los tests RLS y no se pisan).
export const APP_PORT = 3100;
export const STUB_PORT = 54330;

export const APP_URL = `http://127.0.0.1:${APP_PORT}`;
export const STUB_URL = `http://127.0.0.1:${STUB_PORT}`;
