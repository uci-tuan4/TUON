# A visual guide to TUON

[TUON](../../README.md) lets you write a shared rule once and expand it into
ordinary records. These examples show where that helps and how much source
you maintain compared with compact JSON and CSV.

[Jump to the space efficiency examples](#space-efficiency)

## Set a price once

In the [subscription catalog](../../examples/subscriptions.tuon), `@catalog.usCents`
supplies the US Core price. The Pro row doubles it with `^*2`. Changing
one number updates the five-seat and ten-seat offers for both tiers.

![Raising the US base price from 1200 to 1500 cents moves Core from $12 to $15 and Pro from $24 to $30 per seat. The four Canadian plans keep their prices.](subscription-prices.svg)

## Move a whole schedule

The [onboarding schedule](../../examples/onboarding.tuon) repeats each
quarter in Austin and Denver. The checkout setup follows the site tour by
one day (`^+1`). The review follows three days later (`^+3`). Moving the
tour shifts both later steps in all eight cohorts.

![Changing the first day from 1 to 2 shifts days 1, 2 and 5 to 2, 3 and 6 in eight cohorts. TUON stores one changed value. JSON and CSV each store 24.](onboarding-days.svg)

## Count the values that need updating

Each mark represents a value that changes in the source. A bulk replacement
may take a single action even when many values change. For an independent
sensor reading, all three formats need exactly one change.

![The six business changes require one or two stored values in TUON and five to 24 in each expanded format. Correcting one reading takes one change in all three.](business-edits.svg)

## Compare file sizes

The [business examples](../README.md#business-results) keep the spacing
in the TUON files. JSON uses compact formatting. CSV totals include all
the tables needed to reconstruct nested lists. Both columns use the same
scale, with gzip applied separately to each file.

![TUON uses 559 to 620 bytes, compact JSON 1,525 to 2,523 and CSV 695 to 1,370. Gzip brings TUON and JSON within 21 bytes.](business-size.svg)

## Grow a rate card

The [shipping example](../../examples/shipping.tuon) has two delivery zones
and two services. Extending two ranges from three weight bands to 100 creates
388 more rates. The same `^+250` rule sets the signature fee on every signed
delivery. Change it to `^+350` to raise that fee by one dollar.

![At 400 rates TUON takes 567 bytes, JSON 72,866 and CSV 29,555. Changing the signature fee takes one value in TUON and 200 each in JSON and CSV.](shipping-growth.svg)

These savings depend on repeated rules. Unrelated measurements offer little
opportunity for reuse, and native JSON parsed fastest in the three business
examples. The [benchmark report](../README.md) includes measured decode
times, [all six rate card sizes](../README.md#scaling-the-shipping-rate-card)
and instructions for reproducing the figures.

## Space efficiency

### A label for every warehouse bin

The [warehouse example](../../examples/warehouse.tuon) starts with
twelve bins. Extending its ranges to 20 aisles, 10 bays and 6 shelves
produces 1,200 unique locations. The first code is `A1-B1-S1` and the
last is `A20-B10-S6`.

![The complete warehouse source takes 107 bytes. A single CSV table uses 183 times as many bytes and compact JSON uses 553 times as many.](warehouse-bins.svg)

### Where the bytes go

Listing all the bins in a TUON table takes about the same space as CSV.
The template lets us omit every individual code. Then one aisle can
stand in for the other 19. Finally, the bay and shelf numbers also follow
regular sequences, so two more ranges replace the remaining 60 rows.

![Listing every field takes 19,592 bytes. Generating codes takes 8,046. Reusing one aisle takes 326 and the three ranges take 107.](warehouse-steps.svg)

### How many stores need the same hours?

For one store CSV fits in fewer bytes. The [six-day schedule](../../examples/hours.tuon)
starts saving space in TUON at two stores. After gzip the first saving
comes at four stores in this run.

![At two stores TUON uses 161 bytes and CSV uses 239. At four stores gzip reduces TUON to 134 bytes and CSV to 141.](hours-crossover.svg)

### How much does compression change the result?

Each example below contains 1,200 records. The bin locations, store hours
and armory variants follow shared rules. Each sensor reading supplies
new values, so CSV stays slightly smaller than TUON even after gzip.

![Gzip sizes for TUON are 105 bytes for bins, 135 for store hours, 329 for the armory and 10,604 for readings. Compressed CSV uses 10,575 bytes for the readings.](space-gzip.svg)

These comparisons measure storage of the input. All three formats expand
to the same in-memory records within each example. See the
[sizes and reproducible inputs](../README.md#space-efficiency) or run
`npm run bench:space`.
