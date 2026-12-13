import test from 'node:test';
import assert from 'node:assert/strict';
import { match, matchAll } from '../src/index.js';

test('finds a simple match and its position', () => {
  const r = match('bcd', 'abcd');
  assert.equal(r.matched, true);
  assert.equal(r.start, 1);
  assert.equal(r.end, 4);
  assert.equal(r.text, 'bcd');
});

test('reports no match', () => {
  const r = match('xyz', 'abcd');
  assert.equal(r.matched, false);
  assert.equal(r.start, -1);
  assert.equal(r.text, '');
});

test('captures groups', () => {
  const r = match('(a+)(b+)', 'xxaabbb');
  assert.equal(r.groups[1].text, 'aa');
  assert.equal(r.groups[2].text, 'bbb');
});

test('leaves an untaken group unset', () => {
  const r = match('(a)|(b)', 'b');
  assert.equal(r.groups[1], null);
  assert.equal(r.groups[2].text, 'b');
});

test('anchors bind to the edges', () => {
  assert.equal(match('^abc$', 'abc').matched, true);
  assert.equal(match('^abc$', 'xabc').matched, false);
  assert.equal(match('^b', 'ab').matched, false);
});

test('multiline changes what the anchors mean', () => {
  assert.equal(match('^b', 'a\nb', { flags: 'm' }).matched, true);
  assert.equal(match('a$', 'a\nb', { flags: 'm' }).matched, true);
});

test('dot skips newlines unless dotAll', () => {
  assert.equal(match('a.b', 'a\nb').matched, false);
  assert.equal(match('a.b', 'a\nb', { flags: 's' }).matched, true);
});

test('case insensitive matching', () => {
  assert.equal(match('abc', 'ABC').matched, false);
  assert.equal(match('abc', 'ABC', { flags: 'i' }).matched, true);
  assert.equal(match('[a-z]+', 'ABC', { flags: 'i' }).matched, true);
});

test('greedy and lazy quantifiers differ', () => {
  assert.equal(match('a.*b', 'aXbYb').text, 'aXbYb');
  assert.equal(match('a.*?b', 'aXbYb').text, 'aXb');
  assert.equal(match('".*?"', 'say "hi" now').text, '"hi"');
});

test('alternation prefers the earlier branch', () => {
  assert.equal(match('a|ab', 'ab').text, 'a');
});

test('quantifier bounds are respected', () => {
  assert.equal(match('a{2,3}', 'aaaa').text, 'aaa');
  assert.equal(match('a{2,3}?', 'aaaa').text, 'aa');
  assert.equal(match('a{4}', 'aaa').matched, false);
});

test('classes and negation', () => {
  assert.equal(match('[0-9]+', 'abc123').text, '123');
  assert.equal(match('[^0-9]+', 'abc123').text, 'abc');
  assert.equal(match('\\d+', 'x42').text, '42');
  assert.equal(match('\\s+', 'a  b').text, '  ');
});

test('the step count is reported and bounded', () => {
  const r = match('(a|a)*b', 'a'.repeat(30) + 'c', { limits: { maxSteps: 5000 } });
  assert.equal(r.matched, false);
  assert.ok(r.steps > 0);
  assert.ok(r.steps < 5000);
});

test('the trace records positions and thread sets', () => {
  const r = match('ab', 'xab');
  assert.ok(r.trace.length >= 3);
  assert.equal(r.trace[0].pos, 0);
  assert.ok(Array.isArray(r.trace[0].threads));
  assert.equal(r.traceTruncated, false);
});

test('the trace is capped independently of the step budget', () => {
  const r = match('a+', 'a'.repeat(500), { limits: { maxTrace: 10, maxSteps: 100000 } });
  assert.equal(r.matched, true);
  assert.equal(r.trace.length, 10);
  assert.equal(r.traceTruncated, true);
});

test('a step budget stops a runaway search', () => {
  const r = match('a*a*a*a*a*b', 'a'.repeat(200) + 'c', { limits: { maxSteps: 10 } });
  assert.equal(r.matched, false);
  assert.equal(r.budgetExhausted, true);
});

test('a pattern that would explode a backtracker stays linear', () => {
  const text = 'a'.repeat(200) + 'c';
  const r = match('(a|a)*b', text, { limits: { maxSteps: 100000 } });
  assert.equal(r.matched, false);
  assert.equal(r.budgetExhausted, false);
  assert.ok(r.steps < 5000, `steps ${r.steps}`);
});

test('matchAll walks every match', () => {
  const r = matchAll('\\d+', 'a1 b22 c333');
  assert.deepEqual(r.matches.map((m) => m.text), ['1', '22', '333']);
});

test('matchAll handles empty matches without looping forever', () => {
  const r = matchAll('a*', 'bab');
  assert.ok(r.matches.length >= 2);
  assert.ok(r.matches.length < 20);
});

test('capture text comes from the right offsets', () => {
  const r = match('(\\w+)@(\\w+)', 'mail me at bob@example please');
  assert.equal(r.groups[1].text, 'bob');
  assert.equal(r.groups[2].text, 'example');
});
