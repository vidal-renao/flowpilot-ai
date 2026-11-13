// © 2026 VIDAL ECOSYSTEM
"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, isLocale } from "./locales";

/** Guarda el idioma elegido por el usuario. Un valor ajeno a DE/EN/ES lo borra (vuelve al automático). */
export async function setLocale(formData: FormData): Promise<void> {
  const value = formData.get("locale");
  const jar = await cookies();
  if (isLocale(value)) {
    jar.set(LOCALE_COOKIE, value, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: true });
  } else {
    jar.delete(LOCALE_COOKIE);
  }
  revalidatePath("/", "layout");
}
