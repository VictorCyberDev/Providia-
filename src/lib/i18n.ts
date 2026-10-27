import type { WritingDirection } from "@/domain/localization/model";

const RTL_LANGUAGES = new Set(["ar", "fa", "he", "ur", "ps", "sd"]);

export function languageFromLocale(locale = "en"): string {
  return locale.toLowerCase().split("-")[0] || "en";
}

export function directionForLocale(locale = "en"): WritingDirection {
  return RTL_LANGUAGES.has(languageFromLocale(locale)) ? "rtl" : "ltr";
}

export function formatNumber(value: number, locale = "en", options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

export function formatMoney(value: number, currency: string, locale = "en", options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    currencyDisplay: "symbol",
    maximumFractionDigits: 2,
    ...options,
  }).format(value);
}

export function formatOriginalAndApproximate(input: {
  originalValue: number;
  originalCurrency: string;
  locale?: string;
  convertedValue?: number;
  convertedCurrency?: string;
}): { original: string; approximate?: string } {
  const locale = input.locale ?? "en";
  const original = formatMoney(input.originalValue, input.originalCurrency, locale);
  const approximate =
    input.convertedValue != null && input.convertedCurrency
      ? `≈ ${formatMoney(input.convertedValue, input.convertedCurrency, locale)} (approximate conversion)`
      : undefined;
  return { original, approximate };
}

export function formatDateOnly(isoDate: string, locale = "en"): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatInstant(iso: string, locale = "en", timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return iso;
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    timeZoneName: timeZone ? "short" : undefined,
  }).format(date);
}
