// © 2026 VIDAL ECOSYSTEM
// Tipo ambiental mínimo para `Supabase.ai.Session`, el modelo de embeddings que el runtime de
// Supabase Edge Functions inyecta en producción (sin paquete que instalar).
//
// M-4 (auditoría 2026-11-12): bajo `deno check --config deno.json` (necesario para que `npm:zod`
// resuelva sin el `node_modules` de Next.js), el global `Supabase` que en teoría trae
// `jsr:@supabase/functions-js/edge-runtime.d.ts` no se reconoce («Cannot find name 'Supabase'»).
// En vez de depender de ese merge incierto, se declara aquí solo lo que este archivo usa.
declare global {
  namespace Supabase {
    namespace ai {
      interface ModelOptions {
        mean_pool?: boolean;
        normalize?: boolean;
        timeout?: number;
      }

      class Session {
        constructor(model: string);
        run(prompt: string, modelOptions?: ModelOptions): Promise<unknown>;
      }
    }
  }
}

export {};
