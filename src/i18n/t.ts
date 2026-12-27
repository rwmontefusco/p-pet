import { type I18nKey, ptBR } from "./pt-BR";

/** Traduz uma chave e preenche {placeholders}. Nunca concatene texto visível no código. */
export function t(key: I18nKey | string, params: Record<string, string | number> = {}): string {
  const raw = (ptBR as Record<string, string>)[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
}
