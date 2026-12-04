# Synthetic consent-to-provider event pairing

Validated against exact draft `8a374b983975dd331ba7c1a9937f32cf5efc3bcc` under Node 24.22.3. This is a component/transport/collector contract check, not a browser, database or production acceptance test.

```sh
node --experimental-vm-modules docs/growth/qa-consent-provider-pair-20261204/acceptance.cjs
```

Run from a full checkout with the pinned commit present. The harness reads seven source files at that commit and verifies their SHA-256 hashes. It executes the actual Tracker callback logic, the exact click-handler body extracted from the official-link anchor, the actual analytics transport, and the actual collector with an in-memory insert. React state/effects, browser scope/storage/beacon delivery, and insertion are substituted locally. There is no fetch to a running app, provider, or Supabase; unexpected network fallback fails the test. No official application is opened or submitted by this harness.

## Seven checks passed

- Hydration, landing and link intent before choice produce no rows.
- Grant on the already-open canonical-shaped route produces exactly one view, without replaying referrer or campaign data.
- The consented official button emits `scholarship_official_click` accepted by the collector with the same normalized path and synthetic session as the view.
- Withdrawal stops recording link intent.
- Regrant on the same visit creates no duplicate view.
- A different route emits another view within the synthetic session but is not the matching scholarship path.
- A webdriver-mode browser remains excluded even after opt-in.

## What to conclude

The row shapes produced in the modeled dispatch order satisfy the inputs for the isolated [provider-access guardrail](https://github.com/VictorCyberDev/Providia-/blob/96a35f557ab9ee44152209c29f9346c9752de01b/docs/growth/official-provider-access-guardrail.md). The existing fixed-14-day guardrail still suppresses thin cohorts. It counts only same-path observed session views followed by a tracked provider-link interaction. That is not a successful navigation, an application, a save, an enrollment, a person, or a signup. No conversion rate was calculated here.

Real beacon delivery can be delayed, dropped or reordered; the guardrail requires the stored view to precede the click, so it can undercount. Do not join unmatched clicks to earlier historical/non-consented telemetry or loosen the ordering constraint for convenience. A live readout would require separate hosted consent and write-path validation, an eligible path list fixed in advance, and a complete post-rollout privacy-safe observation window. Provider and account workflows are otherwise unaffected.
