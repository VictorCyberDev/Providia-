# Internationalization Architecture

Providia uses BCP 47 locale tags and platform `Intl` APIs. Locale controls formatting and translated UI; it is not nationality, citizenship, residence or education system.

## Defaults

- Anonymous market context: `WORLDWIDE`.
- Default interface language while untranslated: English.
- Direction derives from locale/script; RTL structure is supported even before a full Arabic translation ships.
- Original opportunity currency/deadline remains authoritative.

## Formatting

Use `src/lib/i18n.ts` for numbers, currencies and dates. Converted money is explicitly approximate and never replaces the original amount. Date-only deadlines stay date-only; timezone conversion is shown only when an authoritative time/timezone exists.

## Translation rules

Do not concatenate fragments when grammar/plural rules matter. Strings must survive +30% and +50% expansion. Do not claim a translation/locale variant that has not been authored and tested. `hreflang` is added only for real alternate-language/market pages.

## RTL

Use logical CSS properties where practical. Text alignment, navigation, sheets and directional icons must be reviewed in RTL. Do not mirror icons whose meaning is intrinsically non-directional.
