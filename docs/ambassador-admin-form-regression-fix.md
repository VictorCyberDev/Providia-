# Ambassador admin and application regression fix

- Restores the original read-only ambassador dashboard as the primary admin detail view at `/admin/people/ambassadors/[id]`.
- Keeps the progressive ambassador journey as a clearly separated secondary admin preview.
- Clears all controlled ambassador application fields after a successful submission.
- Does not alter progression thresholds, reward rules, approval email behavior, attribution, or ambassador database state.
