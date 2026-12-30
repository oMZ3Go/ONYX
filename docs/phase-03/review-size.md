# Review & Size

Continue in `/{locale}/design-studio` sets `?step=review` in the same editor session. Back restores the workspace. A fresh document opened at that URL points to Studio and its Saved Designs recovery flow. The camera, outline, proof blobs and dialogs are transient. Save review uses the existing local save, recovery and portable project paths.

## Catalog and pricing

The existing [Studio catalog reader](../../src/modules/design-studio/catalog/read-catalog.ts) is the I/O boundary for a dashboard-backed implementation. Return a fresh immutable catalog and bump the relevant configuration version whenever rules change. Preserve the design’s catalog revision for asset compatibility. The [review provider](../../src/modules/design-studio/review/pricing.ts) resolves the exact product and variant. Supply these fields on that variant.

- `availability`, optional `fit` with stable ID and localized name, and `sizes` with labels, availability, optional supplier measurements and optional per-size quantity limits. The lower of the size and pricing limits applies per line. The unconfigured preview uses a four-digit input limit of 9,999. It conveys no stock level.
- `price` is the same integer minor-unit price, currency and decimal scale shown in Studio. `pricing.version` identifies the rules. Optional `adjustments` are signed minor-unit deltas per piece keyed by size ID.
- `pricing.printing` accepts explicit `front`, `back` and `bundle` rules, each with `minorUnits` and `basis` of `piece` or `order`. A bundle replaces both face charges when both have ink. Missing required prices make the subtotal unavailable. Delivery is excluded.
- Optional `pricing.conversion` includes a source, target currency and scale, and a positive rational rate expressed as target minor units per source minor unit. Only the displayed subtotal converts, with half-up rounding once.

## Future order boundary

Pass the language-independent `ReviewSnapshot` and quoted configuration version. The snapshot contains design ID and revision, catalog revision, product, variant, color, material, registration, optional fit ID, sorted size lines, and unique printed faces with explicit garment-part targets where available. Registered preview pixels have no physical scale. Leave `dimensionsMm` absent until the print service can supply calibrated geometry. Resolve artwork through the separately authorized design reference.

`calculateQuote` returns itemized charges, quantities, currency, totals, availability, warnings, revision and version. A quote is informational. Review currently opens a reversible local summary. A future service must verify design ownership and revision, rederive printable regions, check current stock and limits, recompute using trusted rules, and require renewed confirmation for changes. Reject missing prices or unavailable stock before accepting an order. No client-supplied total authorizes a purchase.
