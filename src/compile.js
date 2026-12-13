import { PatternError, walkAst } from './parser.js';

export const OP = {
  CHAR: "char",
  ANY: "any",
  CLASS: "class",
  SPLIT: "split",
  JMP: "jmp",
  SAVE: "save",
  ASSERT: "assert",
  MATCH: "match",
};

export const MAX_PROGRAM = 20000;
export const MAX_REPEAT = 1000;

export function compile(ast, flags) {
  const program = [];
  const opts = flags || {};

  function emit(instr) {
    if (program.length >= MAX_PROGRAM) {
      throw new PatternError("pattern compiles to more instructions than the limit allows", 0);
    }
    program.push(instr);
    return program.length - 1;
  }

  function patch(list, target) {
    for (const at of list) program[at].to = target;
  }

  function compileNode(node) {
    switch (node.type) {
      case "empty":
        return [];
      case "char":
        emit({ op: OP.CHAR, code: node.code });
        return [];
      case "any":
        emit({ op: OP.ANY });
        return [];
      case "class":
        emit({ op: OP.CLASS, ranges: node.ranges, negated: node.negated });
        return [];
      case "anchor":
        emit({ op: OP.ASSERT, kind: node.kind });
        return [];
      case "group": {
        const out = [];
        if (node.index >= 0) emit({ op: OP.SAVE, slot: node.index * 2 });
        out.push(...compileNode(node.node));
        if (node.index >= 0) emit({ op: OP.SAVE, slot: node.index * 2 + 1 });
        return out;
      }
      case "concat": {
        const out = [];
        for (const item of node.items) out.push(...compileNode(item));
        return out;
      }
      case "alt": {
        const jumps = [];
        const out = [];
        for (let i = 0; i < node.branches.length; i++) {
          const last = i === node.branches.length - 1;
          if (!last) {
            const split = emit({ op: OP.SPLIT, to: 0, to2: 0 });
            program[split].to = program.length;
            out.push(...compileNode(node.branches[i]));
            jumps.push(emit({ op: OP.JMP, to: 0 }));
            program[split].to2 = program.length;
          } else {
            out.push(...compileNode(node.branches[i]));
          }
        }
        patch(jumps, program.length);
        return out;
      }
      case "repeat":
        return compileRepeat(node);
      default:
        throw new PatternError(`cannot compile node ${node.type}`, 0);
    }
  }

  function compileRepeat(node) {
    const min = Math.min(node.min, MAX_REPEAT);
    const max = node.max === Infinity ? Infinity : Math.min(node.max, MAX_REPEAT);
    if (node.min > MAX_REPEAT || (node.max !== Infinity && node.max > MAX_REPEAT)) {
      throw new PatternError("repetition count is larger than the limit allows", 0);
    }
    const out = [];
    for (let i = 0; i < min; i++) out.push(...compileNode(node.node));
    if (max === Infinity) {
      const start = program.length;
      const split = emit({ op: OP.SPLIT, to: 0, to2: 0 });
      if (node.greedy) {
        program[split].to = program.length;
        out.push(...compileNode(node.node));
        emit({ op: OP.JMP, to: start });
        program[split].to2 = program.length;
      } else {
        program[split].to2 = program.length;
        out.push(...compileNode(node.node));
        emit({ op: OP.JMP, to: start });
        program[split].to = program.length;
      }
      return out;
    }
    const optional = max - min;
    const splits = [];
    for (let i = 0; i < optional; i++) {
      const split = emit({ op: OP.SPLIT, to: 0, to2: 0 });
      if (node.greedy) {
        program[split].to = program.length;
        splits.push(split);
        out.push(...compileNode(node.node));
      } else {
        splits.push(split);
        out.push(...compileNode(node.node));
        program[split].to2 = program.length;
      }
    }
    for (const split of splits) {
      if (node.greedy) program[split].to2 = program.length;
    }
    return out;
  }

  emit({ op: OP.SAVE, slot: 0 });
  compileNode(ast);
  emit({ op: OP.SAVE, slot: 1 });
  emit({ op: OP.MATCH });
  let groupCount = 0;
  walkAst(ast, (node) => {
    if (node.type === 'group' && node.index > groupCount) groupCount = node.index;
  });
  return { program, groupCount, ignoreCase: !!opts.ignoreCase, dotAll: !!opts.dotAll, multiline: !!opts.multiline };
}

export function disassemble(program) {
  return program.map((instr, i) => {
    switch (instr.op) {
      case OP.CHAR:
        return `${i}: char ${JSON.stringify(String.fromCodePoint(instr.code))}`;
      case OP.CLASS:
        return `${i}: class ${instr.negated ? "not " : ""}${instr.ranges.map((r) => `${r[0]}-${r[1]}`).join(",")}`;
      case OP.SPLIT:
        return `${i}: split ${instr.to} ${instr.to2}`;
      case OP.JMP:
        return `${i}: jmp ${instr.to}`;
      case OP.SAVE:
        return `${i}: save ${instr.slot}`;
      case OP.ASSERT:
        return `${i}: assert ${instr.kind}`;
      case OP.MATCH:
        return `${i}: match`;
      default:
        return `${i}: ${instr.op}`;
    }
  });
}
