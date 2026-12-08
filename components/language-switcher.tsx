// © 2026 VIDAL ECOSYSTEM
import { setLocale } from "@/i18n/actions";
import { LOCALE_NAMES, LOCALES } from "@/i18n/locales";
import { userLocale } from "@/i18n/server";

/** Selector de idioma personal (DE/EN/ES). Manda sobre el idioma del espacio y el del navegador. */
export async function LanguageSwitcher() {
  const current = await userLocale();
  return (
    <form action={setLocale} className="flex justify-end gap-1 px-4 pt-3 text-xs" aria-label="Language / Sprache / Idioma">
      {LOCALES.map((l) => (
        <button
          key={l}
          type="submit"
          name="locale"
          value={l}
          lang={l}
          title={LOCALE_NAMES[l]}
          aria-pressed={current === l}
          className={`rounded px-2 py-1 ${current === l ? "bg-primary text-primary-fg" : "border border-line-strong text-muted"}`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </form>
  );
}
