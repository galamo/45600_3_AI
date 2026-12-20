/**
 * Turns a language code from Scribe (ISO 639-1 like "he" or 639-3 like "heb") into the
 * Language record the graph and the UI use, with no model call: Intl knows the names and direction.
 */
import type { Language } from "./graph.js";

const GREETINGS: Record<string, string> = {
  en: "Hello!", he: "שלום!", ar: "مرحبًا!", fa: "سلام!", ur: "السلام علیکم!", yi: "שלום־עליכם!",
  fr: "Bonjour !", es: "¡Hola!", pt: "Olá!", it: "Ciao!", de: "Hallo!", nl: "Hallo!", ru: "Привет!",
  uk: "Привіт!", pl: "Cześć!", tr: "Merhaba!", el: "Γεια σου!", hi: "नमस्ते!", zh: "你好！", ja: "こんにちは！",
  ko: "안녕하세요!", th: "สวัสดี!", vi: "Xin chào!", id: "Halo!", sv: "Hej!", ro: "Bună!", am: "ሰላም!",
};

/** "heb" → "he", "cmn" → "zh"; unknown codes are returned lowercased. */
export function normalizeCode(code: string): string {
  try {
    return new Intl.Locale(code).maximize().language;
  } catch {
    return code.toLowerCase();
  }
}

export function languageFromCode(rawCode: string, confidence: number | null = null): Language {
  const code = normalizeCode(rawCode);
  const name = new Intl.DisplayNames(["en"], { type: "language", fallback: "code" }).of(code) ?? code;
  let nativeName = name;
  let dir: "ltr" | "rtl" = "ltr";
  try {
    nativeName = new Intl.DisplayNames([code], { type: "language", fallback: "code" }).of(code) ?? name;
    const locale = new Intl.Locale(code) as Intl.Locale & { getTextInfo?: () => { direction: string }; textInfo?: { direction: string } };
    dir = (locale.getTextInfo?.() ?? locale.textInfo)?.direction === "rtl" ? "rtl" : "ltr";
  } catch {
    // keep the English name and LTR
  }
  return { code, name, nativeName, dir, confidence, greeting: GREETINGS[code] ?? nativeName, source: "scribe" };
}
