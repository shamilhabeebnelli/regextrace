import { parsePattern, PatternError } from './parser.js';
import { compile, disassemble, OP, MAX_PROGRAM, MAX_REPEAT } from './compile.js';
import { search, findAll, DEFAULT_LIMITS } from './vm.js';

export { PatternError, OP, MAX_PROGRAM, MAX_REPEAT, DEFAULT_LIMITS, disassemble };

export function compilePattern(pattern, flags = '') {
  const ast = parsePattern(pattern, flags);
  const program = compile(ast.node, ast.flags);
  return { program, ast, flags: ast.flags, groupCount: program.groupCount };
}

export function match(pattern, text, options = {}) {
  const { program } = compilePattern(pattern, options.flags || '');
  const result = search(program, text, options);
  return { ...result, pattern, textLength: text.length };
}

export function matchAll(pattern, text, options = {}) {
  const { program } = compilePattern(pattern, options.flags || '');
  const result = findAll(program, text, options);
  return { matches: result.matches, steps: result.steps, pattern };
}

export function explain(pattern, flags = '') {
  const { program, ast, groupCount } = compilePattern(pattern, flags);
  return {
    groupCount,
    instructions: program.program.length,
    listing: disassemble(program.program),
    flags: ast.flags,
  };
}
