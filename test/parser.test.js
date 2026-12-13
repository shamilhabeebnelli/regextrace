import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePattern, PatternError } from '../src/parser.js';

test('parses literals and concatenation', () => {
  const ast = parsePattern('abc');
  assert.equal(ast.node.type, 'concat');
  assert.equal(ast.node.items.length, 3);
  assert.equal(ast.node.items[0].code, 97);
});

test('parses alternation', () => {
  const ast = parsePattern('a|b|c');
  assert.equal(ast.node.type, 'alt');
  assert.equal(ast.node.branches.length, 3);
});

test('parses groups and counts them', () => {
  const ast = parsePattern('(a)(?:b)(c)');
  assert.equal(ast.groupCount, 2);
  const items = ast.node.items;
  assert.equal(items[0].index, 1);
  assert.equal(items[1].index, -1);
  assert.equal(items[2].index, 2);
});

test('parses quantifiers with ranges', () => {
  const ast = parsePattern('a{2,4}');
  const rep = ast.node.items[0];
  assert.equal(rep.min, 2);
  assert.equal(rep.max, 4);
  assert.equal(rep.greedy, true);
});

test('parses open ended and lazy quantifiers', () => {
  const star = parsePattern('a*').node.items[0];
  assert.equal(star.min, 0);
  assert.equal(star.max, Infinity);
  const lazy = parsePattern('a+?').node.items[0];
  assert.equal(lazy.greedy, false);
  const exact = parsePattern('a{3}').node.items[0];
  assert.equal(exact.min, 3);
  assert.equal(exact.max, 3);
});

test('parses classes with ranges and negation', () => {
  const cls = parsePattern('[a-z0-9]').node.items[0];
  assert.equal(cls.type, 'class');
  assert.equal(cls.negated, false);
  assert.deepEqual(cls.ranges, [[97, 122], [48, 57]]);
  const neg = parsePattern('[^a]').node.items[0];
  assert.equal(neg.negated, true);
});

test('parses shorthand classes', () => {
  const digit = parsePattern('\\d').node.items[0];
  assert.deepEqual(digit.ranges, [[48, 57]]);
  const notWord = parsePattern('\\W').node.items[0];
  assert.equal(notWord.negated, true);
});

test('parses escapes', () => {
  assert.equal(parsePattern('\\n').node.items[0].code, 10);
  assert.equal(parsePattern('\\.').node.items[0].code, 46);
});

test('parses anchors and dot', () => {
  const ast = parsePattern('^.$');
  assert.equal(ast.node.items[0].kind, 'start');
  assert.equal(ast.node.items[1].type, 'any');
  assert.equal(ast.node.items[2].kind, 'end');
});

test('rejects malformed patterns', () => {
  assert.throws(() => parsePattern('('), PatternError);
  assert.throws(() => parsePattern(')'), PatternError);
  assert.throws(() => parsePattern('[a'), PatternError);
  assert.throws(() => parsePattern('*a'), PatternError);
  assert.throws(() => parsePattern('a{2,1}'), PatternError);
  assert.throws(() => parsePattern('a\\'), PatternError);
});

test('rejects unsupported group syntax', () => {
  assert.throws(() => parsePattern('(?=a)'), PatternError);
  assert.throws(() => parsePattern('(?:a'), PatternError);
});

test('reads flags', () => {
  const ast = parsePattern('a', 'ims');
  assert.equal(ast.flags.ignoreCase, true);
  assert.equal(ast.flags.multiline, true);
  assert.equal(ast.flags.dotAll, true);
  assert.throws(() => parsePattern('a', 'z'), PatternError);
});
