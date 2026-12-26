# Using TUON 0.2 with a coding agent

Use TUON when a rule describes many records. Keep irregular observations
in CSV or JSON. If you only need one answer from a large file, query it
locally and return the answer.

## Write the rule

Save this rate card as `rates.tuon`.

```tuon
fees {
  local = 550
  regional = 800
}
rates[] {
  zone = $Z(Local | Regional)
  kg = $W(1..3)
  code = "${zone}-${service}-${kg}kg"

  service   cents                              includes[]
  Standard  $Z(@fees.local | @fees.regional)  Tracking
  Signed    ^+250                              Tracking
  |         |                                  Signature
}
```

- Both `$Z` lists use the same index. `$W` varies independently.
  Two zones × three weights × two services give 12 rates.
- `@fees.local` preserves the number. A quoted `${zone}` inserts text.
- `^+250` adds to the preceding price. The final row continues Signed
  and appends Signature to its list. It creates no extra rate.

## Verify locally

Use Node.js 20+. In another project, install `@datboi26/tuon` with npm.
In the TUON repo, the same import works directly. Save as `check.mjs`
beside the input and run `node check.mjs`.

```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from '@datboi26/tuon';

const { rates } = parse(readFileSync('rates.tuon', 'utf8'));
assert.equal(rates.length, 12);
assert.equal(new Set(rates.map(r => r.code)).size, 12);
assert.equal(rates[0].cents, 550);
assert.equal(rates.at(-1).cents, 1050);
assert.deepEqual(rates.at(-1).includes, ['Tracking', 'Signature']);
console.log(rates.length, rates[0].code, rates.at(-1).code);
```

Expected output is `12 Local-Standard-1kg Regional-Signed-3kg`.
If parsing fails, use the reported line and column to fix the source.
For exact conversions, compare every decoded value and array order
against the original data.
