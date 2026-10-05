// Fetches today's exchange rates (base USD) into src/data/rates.json for the currency switcher.
// Runs before every build; if the feed is down, the last committed rates are kept.
import { readFileSync, writeFileSync } from "node:fs";
const FILE = "src/data/rates.json";
const CODES = ["USD", "GBP", "EUR", "NGN", "AUD", "CAD", "NZD", "KRW", "INR", "CHF", "JPY", "CNY", "ZAR", "KES", "GHS", "SEK", "NOK", "DKK", "SGD", "HKD", "AED", "PLN", "HUF", "CZK", "TRY", "MYR"];
try {
  const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(15_000) });
  const d = await res.json();
  if (d.result !== "success") throw new Error(d["error-type"] ?? "bad response");
  const rates = Object.fromEntries(CODES.filter((c) => d.rates[c]).map((c) => [c, d.rates[c]]));
  writeFileSync(FILE, JSON.stringify({ base: "USD", updated: new Date(d.time_last_update_unix * 1000).toISOString().slice(0, 10), source: "open.er-api.com", rates }, null, 2) + "\n");
  console.log(`rates: ${Object.keys(rates).length} currencies, ${d.time_last_update_utc}`);
} catch (e) {
  JSON.parse(readFileSync(FILE, "utf8"));
  console.log(`rates: feed unavailable (${e.message}); keeping the saved rates`);
}
