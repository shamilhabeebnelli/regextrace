import test from 'node:test';
import assert from 'node:assert/strict';
import { compilePattern, explain, OP } from '../src/index.js';
import { PatternError } from '../src/parser.js';

test('wraps the program in save slots for the whole match', () => {
  const { program } = compilePattern('abc');
  const ops = program.program.map((i) => i.op);
  assert.equal(ops[0], OP.SAVE);
  assert.equal(ops[ops.length - 2], OP.SAVE);
  assert.equal(ops[ops.length - 1], OP.MATCH);
});

test('compiles a class to one instruction', () => {
  const { program } = compilePattern('[a-z]');
  assert.equal(program.program[1].op, OP.CLASS);
  assert.deepEqual(program.program[1].ranges, [[97, 122]]);
});

test('compiles alternation with splits and jumps', () => {
  const { program } = compilePattern('a|b');
  const ops = program.program.map((i) => i.op);
  assert.ok(ops.includes(OP.SPLIT));
  assert.ok(ops.includes(OP.JMP));
});

test('bounded repetition expands to the right count', () => {
  const { program } = compilePattern('a{3}');
  const chars = program.program.filter((i) => i.op === OP.CHAR).length;
  assert.equal(chars, 3);
  const optional = compilePattern('a{2,4}');
  const split = optional.program.program.filter((i) => i.op === OP.SPLIT).length;
  assert.equal(split, 2);
});

test('unbounded repetition compiles to a loop', () => {
  const { program } = compilePattern('a+');
  const ops = program.program.map((i) => i.op);
  assert.ok(ops.includes(OP.JMP));
});

test('refuses a repetition count past the limit', () => {
  assert.throws(() => compilePattern('a{5000}'), PatternError);
});

test('refuses a pattern that explodes past the program limit', () => {
  assert.throws(() => compilePattern('(a{900}){900}'), PatternError);
});

test('reports the group count', () => {
  assert.equal(compilePattern('(a)(b)(c)').groupCount, 3);
  assert.equal(compilePattern('(?:a)').groupCount, 0);
});

test('explain lists the program', () => {
  const e = explain('ab');
  assert.ok(e.listing.length >= 4);
  assert.ok(e.listing[0].includes('save'));
  assert.equal(e.groupCount, 0);
});
