# TUON 0.2.0 specification

**Status — developer preview.** This document defines how to convert Tu's
Undulating Object Notation (TUON) text into a JSON value. It describes the
0.2.0 format. Later previews may change the grammar.

## 1. Conformance

A decoder takes a text document and returns one object, or reports an error.
For valid inputs within its resource limits, a decoder must produce the
specified keys, scalar types, values and array order. Object member order,
indentation and the final newline in serialized JSON have no significance.
A decoder must reject invalid documents without returning partial data.

A **record** is an object in a block or a table's array of objects. A
**scalar** is a string, number, boolean or null. A **combination** selects
one position for each distinct choice name in a block.

Decode in four conceptual steps. Implementations may combine steps if they
preserve the result.

1. Read blocks, validate their field paths and collect choices in source order.
2. Expand the combinations in each block and process its rows in order.
3. Resolve references, interpolations and any calculations that depend on them.
4. Return the object containing all named blocks.

## 2. Text and grammar

Files use UTF-8. Split lines at CRLF, LF or CR. A final line break is
optional. Ignore blank lines and leading or trailing whitespace outside
quoted strings. Spaces and tabs are the usual separators. The reference
implementation recognizes ECMAScript whitespace, including U+FEFF (BOM).
There is no comment syntax. Names are case-sensitive.

The following EBNF operates on nonblank lines. Quoted terminals are literal.
Juxtaposition means sequence, `|` separates alternatives, `[ ]` means optional
and `{ }` means repetition. `eol` ends a logical line, including the last line
at end of input. `gap` requires whitespace on the same line.

```ebnf
document   = block { block } ;
block      = name [ "[]" ] "{" "}" eol
           | name "{" eol { assignment } "}" eol
           | name "[]" "{" eol { assignment } [ table ] "}" eol ;
assignment = path "=" value eol ;
table      = header row { row } ;
header     = field { gap field } eol ;
row        = cell { gap cell } eol ;
path       = name { "." name } ;
field      = segment { "." segment } ;
segment    = name [ "[]" ] ;
cell       = value | lookback | continuation ;
continuation = "│" | "|" ;
value      = atom | choice ;
atom       = quoted | reference | bare ;
choice     = "$" name "(" ( range | atom { "|" atom } ) ")" ;
range      = integer ".." integer [ ".." integer ] ;
lookback   = "^" { "^" } [ operator number ] ;
operator   = "+" | "-" | "*" | "/" ;
reference  = "@" refpath ;
refpath    = refpart { "." refpart } ;
refpart    = name { "[" index "]" } ;
name       = ( letter | "_" ) { letter | digit | "_" | "-" } ;
index      = "0" | nonzero { digit } ;
integer    = [ "-" ] digit { digit } ;
number     = [ "-" ] index [ "." digit { digit } ]
             [ ( "e" | "E" ) [ "+" | "-" ] digit { digit } ] ;
```

`letter` is an ASCII letter, `digit` is `0` through `9` and `nonzero` is
`1` through `9`. Whitespace is optional around braces and `=`, between a
choice name and `(`, inside parentheses next to delimiters, and around
`..`. Keep names, paths, `[]`, numeric tokens, references, lookbacks and
the `$` plus its name contiguous. Only the ASCII pipe separates options
inside a choice. The other continuation character is U+2502.

Read quoted strings before recognizing punctuation. Outside quotes, braces,
parentheses, `=` and both pipe characters are separate tokens. Other tokens
are maximal runs of non-whitespace characters excluding those delimiters
and `"`. Two adjacent cells always require a gap, even after a closing
quote or parenthesis.

### 2.1. Scalars

- `quoted` is a double-quoted JSON string on one physical line. Decode JSON
  escapes before processing placeholders as described in section 6.
- `bare` is one nonempty token. It cannot start with `@` or contain any of
  `" $ ^ ( ) { } [ ] , = | │` or whitespace. Recognize `true`, `false` and
  `null` exactly. A token matching `number` becomes a number. All other bare
  tokens are strings. Thus `007`, `09:30`, `+1` and `TRUE` are strings.
- Use double quotes to keep a typed token or reserved marker as text.
  Quoted `"@price"` is literal. Quoted `"${price}"` is a template.
- Numbers use IEEE 754 binary64 arithmetic. Reject nonfinite numeric
  results and integer results outside −9,007,199,254,740,991 through
  9,007,199,254,740,991, including literals and arithmetic operands.

```tuon
shop {
  address.city = "New York"
  id = 007
  active = true
  seats = 5
  end = null
}
pending[] {}
```

```json
{
  "shop": {
    "address": { "city": "New York" },
    "id": "007",
    "active": true,
    "seats": 5,
    "end": null
  },
  "pending": []
}
```

## 3. Blocks and fields

Each block creates one top-level member. A name can appear only once, even
if one occurrence has `[]`. Empty `x {}` produces an empty object and
`x[] {}` an empty array. Only empty blocks may close on the opening line.

An object block accepts assignments and produces one object. An array block
with assignments alone produces one record per combination. In a table,
assignments apply to every new root record and must precede the header.
The first line after assignments is the header. Each subsequent row must
have exactly one cell per header field. A header requires at least one row.

A dot introduces an object member. In headers, an intermediate `[]`
introduces a child array of records. A final `[]` introduces a list of
scalars. Assignments cannot contain array segments in their destination.
Paths may share prefixes of the same kind. Reject duplicate leaves,
conflicting object and array prefixes, and any path that makes a leaf
also serve as a container. For instance, `item.id` and `item.price` can
coexist, while `item` and `item.price` conflict. Apply these checks across
both assignments and columns. Every legal name, including `__proto__`,
represents an ordinary own data field.

## 4. Named choices and ranges

A choice selects exactly one atom per combination. Choice lists must have
at least one option. A list may contain references or templates. Nested
choices, lookbacks and continuation markers are invalid as options.

A range fills the entire choice. Any unquoted option token containing
`..` selects range parsing, so quote a literal such as `"1..5"` in a list.
Range endpoints, an explicit step and the computed length must be safe
integers. The default step is 1 for ascending or equal endpoints and −1
for descending endpoints. A supplied step must be nonzero and move toward
the end if the endpoints differ. Equal endpoints produce one item.

For start `a`, end `b` and step `s`, the length is
`floor(abs(b - a) / abs(s)) + 1`. At zero-based position `i`, produce
`a + i * s`. Use exact integer arithmetic for these calculations. The
endpoint is included only if reached. Thus `$N(8..1..-3)` yields 8, 5, 2.

Collect names from assignments and all data rows, reading top to bottom
and left to right. Names are local to a block. All occurrences of the same
name must have equal length and use the same position, even when one uses
a range and another uses a list. Different names form a Cartesian product.
Order the names by first occurrence. The last name in that order varies
fastest. With no names there is one combination. An object block cannot
have more than one combination.

Process the entire table once per combination. Append the resulting records
in combination order. Start each pass with empty row histories.

```tuon
labels[] {
  market = $M(US | CA)
  currency = $M(USD | CAD)
  batch = $B(2..1)
  code = "${market}-${batch}"
}
```

```json
{
  "labels": [
    { "market": "US", "currency": "USD", "batch": 2, "code": "US-2" },
    { "market": "US", "currency": "USD", "batch": 1, "code": "US-1" },
    { "market": "CA", "currency": "CAD", "batch": 2, "code": "CA-2" },
    { "market": "CA", "currency": "CAD", "batch": 1, "code": "CA-1" }
  ]
}
```

## 5. Tables, continuations and lookbacks

The root of a table and every child array of records form separate levels.
A dotted object does not introduce a level. Each level needs at least one
scalar **column** of its own. Assignments and lists do not count toward
this requirement.

For each row, begin at the root and apply these rules recursively.

1. If all scalar columns at this level contain `│` or `|`, continue its most
   recent record under the current parent. Reject continuation without a
   previous record. If none are markers, create a new record. Mixing markers
   with values in the scalar columns of one level is invalid.
2. For a new record, apply root assignments if at the root, set the scalar
   fields and initialize this level's lists and child arrays to empty arrays.
3. For each scalar list, append the cell's value. A continuation marker in
   a list cell skips the append, even on a new record.
4. Process each child level under the selected record. A continued parent
   can have a new child. A new parent has no child history to continue.

One caret `^` reads the most recent previous record's value in the same
field. A run of `n` carets reads the value `n` records back. In scalar
lists, count only appended values in that list. Continuing a record does
not advance its history. Histories are independent across fields, lists,
parents and combinations. Reading before the beginning is an error.

A lookback may apply one numeric operation to the prior value. For example,
`^^*2` doubles an entry two positions back. The prior value must resolve
to a number. Reject division by zero, nonfinite results and unsafe integers.
Copying a template or reference preserves its original evaluation context.

```tuon
orders[] {
  buyer  lines[].item  lines[].qty  lines[].extras[]
  Bea    tea           2            mint
  │      │             │            ice
  │      bun           ^*3          |
  ^      coffee        1            milk
}
```

```json
{
  "orders": [
    {
      "buyer": "Bea",
      "lines": [
        { "item": "tea", "qty": 2, "extras": ["mint", "ice"] },
        { "item": "bun", "qty": 6, "extras": [] }
      ]
    },
    {
      "buyer": "Bea",
      "lines": [
        { "item": "coffee", "qty": 1, "extras": ["milk"] }
      ]
    }
  ]
}
```

## 6. References and interpolation

Resolve `@path` against the expanded document. Search for the first name
in the current record, then in each enclosing record, then in the document.
A dotted object within a record does not introduce a new scope. A list
element uses its containing record's scope. Once a name matches, stay
with that value even if a later step fails. Forward references are legal.

Follow dot segments only through objects and brackets only through arrays.
Array indices are zero-based safe integers with no sign or leading zeros
except `0` itself. A path can visit only existing own members. Reject
missing members, out-of-bounds indices, array properties, cycles and paths
ending at an object or array. A direct reference preserves the scalar type.

In a decoded quoted string, read from left to right.

- `$${` emits the two literal characters `${`.
- `${path}` and `${@path}` insert the referenced scalar as text. Only
  a reference path is allowed between the braces, with an optional leading
  `@`. Empty, malformed and unterminated placeholders are errors.
- Copy other characters literally. Strings retain their contents, booleans
  and null use lowercase spellings, and numbers use ECMAScript decimal
  string conversion. The result is a string. Inserted text is never scanned
  again for placeholders.

```tuon
summary {
  second = @items[1].price
  message = "${second} ${@settings.currency}"
  example = "$${second}"
}
items[] {
  id  price            label
  A   @settings.base   "item ${id}"
  B   ^+5              ^
}
settings {
  base = 10
  currency = USD
}
```

```json
{
  "summary": { "second": 15, "message": "15 USD", "example": "${second}" },
  "items": [
    { "id": "A", "price": 10, "label": "item A" },
    { "id": "B", "price": 15, "label": "item A" }
  ],
  "settings": { "base": 10, "currency": "USD" }
}
```

## 7. Errors and implementation limits

A decoder must reject invalid syntax, conflicting shapes, inconsistent
choices, invalid histories, failed lookups and invalid arithmetic. A decoder
may enforce documented resource limits and should distinguish those failures
from malformed input. Diagnostics should identify the source location.
Message wording and the first error reported for a document with multiple
errors are implementation-specific.

The JavaScript decoder throws `TuonSyntaxError` with one-based `line` and
`column` properties. Columns count UTF-16 code units from the start of the
original line. A tab counts as one unit. For example, the caret below fails
at line 3, column 3 because the first row has no predecessor.

```tuon-invalid
rates[] {
  cents
  ^
}
```

The JavaScript decoder accepts positive safe integers for both options.

| Option | Default | Accounting |
| --- | ---: | --- |
| `maxRows` | 100,000 | Sum across blocks of combinations times data rows, including continuation rows. Count one row per combination without a table and zero for an empty array block. |
| `maxTemplateChars` | 16,000,000 | Sum of UTF-16 lengths of computed template results, including literal parts. Reusing an already evaluated value does not compute it again. |

The playground applies smaller limits for interactive use. These limits
are not encoded in a TUON document. The decoder materializes its output
in memory, so compact source can still produce a large result.
