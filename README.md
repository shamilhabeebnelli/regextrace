# regextrace

A regular expression engine that shows its work. It parses a pattern, compiles
it to an NFA, matches with a Pike VM, and hands back the trace: every step,
every live thread, every capture slot.

Live demo: **https://shamilhabeebnelli.github.io/regextrace/**

```
$ regextrace --pattern 'a(b|c)+d' --text 'xxabcbcdyy'
match "abcbcd" at 2-8 in 6 steps
  group 1: "c"
```

## Why

I read the field before writing anything:

- Russ Cox's **Regular Expression Matching Can Be Simple And Fast** is the
  reference for this design: parse to an AST, compile to an NFA program, and run
  all threads together so a pattern like `(a|a)*b` cannot blow up exponentially.
- **regexpp** (33 stars) parses ECMAScript regular expressions and stops there,
  it never matches anything. **regexp-tree** parses and optimizes, also no
  matcher. A GitHub search for NFA regex engines in JavaScript turns up toys:
  krolltech/regex-lab with one star, a handful of zero star "regex from
  scratch" repos.
- **regex101** is where people actually debug regular expressions, and it is a
  website. There is no library you can install, and no CLI, that runs a pattern
  and tells you why it matched or why it did not.

So: a small engine that executes and explains, in one file of API and one
command.

## What it does

```js
import { match, matchAll, explain } from 'regextrace';

const r = match('(\\w+)@(\\w+)\\.com', 'write to Bob@Example.com', { flags: 'i' });
r.matched;      // true
r.text;         // 'Bob@Example.com'
r.groups[1].text; // 'Bob'
r.steps;        // how many steps the machine took
r.trace;        // one entry per position: live threads, captures, whether it accepted
```

`explain(pattern)` returns the compiled program, one instruction per line, which
is what the demo page draws.

CLI:

```
regextrace --pattern <pattern> [--text <text> | --file <path>]
           [--flags ims] [--trace] [--program] [--json]
           [--max-steps N] [--max-trace N]
```

Exit codes: 0 when the pattern matches, 1 when it does not, 2 for a usage error
or a pattern this engine refuses. That makes it usable in a shell pipeline the
way `grep` is.

## Supported syntax

Literals, `.`, character classes with ranges and negation (`[a-z]`, `[^0-9]`),
the shorthand classes `\d \D \w \W \s \S`, anchors `^` and `$`, groups and
non-capturing groups `(?:...)`, alternation, greedy and lazy quantifiers
`* + ? {n} {n,} {n,m}` with their lazy forms, and the flags `i`, `m` and `s`.

Not supported, on purpose and stated here rather than discovered later:
backreferences, lookahead and lookbehind, named groups, `\b`, unicode property
escapes. The parser rejects them with a `PatternError` instead of pretending.

## Two numbers, kept apart

Matching and tracing are different costs, and the tool keeps them separate:

- **Matching** is a Pike VM: each input position carries at most one thread per
  program instruction, so the work is O(text length x program size). There is no
  backtracking to explode, which is why `(a|a)*b` against 200 characters
  finishes in a few hundred steps instead of 2^200.
- **Tracing** grows with the number of steps, because every position records its
  live threads and their captures. That is why the trace has its own cap,
  independent of the match: `--max-trace` (default 4000 in the library, 2000 on
  the demo page). When it is hit the result says `traceTruncated: true` and the
  match result itself is still complete.
- `--max-steps` (default 100000) is a separate guard. If a search runs past it,
  the result says `budgetExhausted: true` and no match, rather than hanging.

The demo page runs synchronously, so both caps are enforced there with lower
defaults; a pattern that would be slow to trace stops and says so instead of
freezing the tab.

## Tests

```sh
node --test
```

3,200+ assertions. The heaviest is a differential test: 40 patterns x 20 texts
x 4 flag combinations compared against JavaScript's own `RegExp` - whole match,
start offset, and every capture group - so the engine is checked against a
production implementation for the subset both support, not against my own
expectations.

## License

GPL-3.0-or-later. See `COPYING` and `COPYING.lesser`.

Copyright (C) 2026 Shamil Habeeb Nelli
