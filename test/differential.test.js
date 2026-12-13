import test from 'node:test';
import assert from 'node:assert/strict';
import { match } from '../src/index.js';

const PATTERNS = [
  'abc', 'a.c', 'a*', 'a+', 'a?', 'a{2}', 'a{1,3}', 'a{2,}', 'ab|cd',
  '(a|b)+', '(ab)+', 'a(bc)*d', '[abc]+', '[^abc]+', '[a-z]+', '[0-9]{2,4}',
  '\\d+', '\\w+', '\\s+', '\\D+', '\\W+', '\\S+', '^a', 'c$', '^[a-z]+$',
  '(a+)(b+)', '(a)?b', 'x*y*z*', '.*', '.+', 'a.*b', 'a.*?b', '(ab|a)+c',
  '\\.[a-z]+', '[\\d.]+', '(a|b|c){2}', 'colou?r', '(a(b(c)))', 'a+?b',
];

const TEXTS = [
  '', 'a', 'abc', 'aaab', 'xyz', 'abab', 'a1b2', 'hello world',
  '  spaced  ', 'colouur', 'colour', 'a.b.c', '123-456', 'ABC',
  'aabbbcc', 'xaaa', 'abcabc', 'b', 'cc', 'a b c',
];

const FLAGS = ['', 'i', 'm', 's'];

function compare(pattern, text, flags) {
  const native = new RegExp(pattern, flags.replace(/[gyu]/g, ''));
  const expected = native.exec(text);
  const actual = match(pattern, text, { flags });
  const label = `/${pattern}/${flags} on ${JSON.stringify(text)}`;
  if (expected === null) {
    assert.equal(actual.matched, false, `${label}: expected no match`);
    return;
  }
  assert.equal(actual.matched, true, `${label}: expected a match`);
  assert.equal(actual.text, expected[0], `${label}: whole match`);
  assert.equal(actual.start, expected.index, `${label}: start`);
  for (let g = 1; g < expected.length; g++) {
    const want = expected[g];
    const got = actual.groups[g];
    if (want === undefined) {
      assert.equal(got, null, `${label}: group ${g} should be unset`);
    } else {
      assert.equal(got && got.text, want, `${label}: group ${g}`);
    }
  }
}

function runCorpus(flags) {
  let cases = 0;
  for (const pattern of PATTERNS) {
    for (const text of TEXTS) {
      compare(pattern, text, flags);
      cases++;
    }
  }
  return cases;
}

for (const flags of FLAGS) {
  test(`matches the native engine for every pattern with flags ${JSON.stringify(flags)}`, () => {
    const cases = runCorpus(flags);
    assert.equal(cases, PATTERNS.length * TEXTS.length);
  });
}
