import { OP } from './compile.js';

export const DEFAULT_LIMITS = {
  maxSteps: 100000,
  maxTrace: 4000,
};

function lower(code) {
  const s = String.fromCodePoint(code);
  const l = s.toLowerCase();
  return l.length === 1 ? l.codePointAt(0) : code;
}

function inRanges(code, ranges) {
  for (const [lo, hi] of ranges) {
    if (code >= lo && code <= hi) return true;
  }
  return false;
}

function charMatches(program, instr, ch) {
  let code = ch.codePointAt(0);
  if (instr.op === OP.CHAR) {
    if (program.ignoreCase) return lower(code) === lower(instr.code);
    return code === instr.code;
  }
  if (instr.op === OP.ANY) {
    if (program.dotAll) return true;
    return code !== 10;
  }
  if (instr.op === OP.CLASS) {
    let hit = inRanges(code, instr.ranges);
    if (!hit && program.ignoreCase) {
      const alt = lower(code);
      if (alt !== code) hit = inRanges(alt, instr.ranges);
      if (!hit) {
        const upper = String.fromCodePoint(code).toUpperCase();
        if (upper.length === 1) hit = inRanges(upper.codePointAt(0), instr.ranges);
      }
    }
    return instr.negated ? !hit : hit;
  }
  return false;
}

function assertionHolds(program, kind, text, pos) {
  if (kind === "start") return pos === 0 || (program.multiline && text[pos - 1] === "\n");
  if (kind === "end") return pos === text.length || (program.multiline && text[pos] === "\n");
  return false;
}

export function createState(program) {
  return {
    program,
    slots: (program.groupCount || 0) * 2 + 2,
  };
}

export function search(program, text, options) {
  const opts = options || {};
  const limits = { ...DEFAULT_LIMITS, ...(opts.limits || {}) };
  const from = opts.from || 0;
  const anchored = opts.anchored === undefined ? false : opts.anchored;
  const trace = [];
  let traceTruncated = false;
  let steps = 0;
  let exhausted = false;

  const initial = new Array(2 * (program.groupCount || 0) + 2).fill(-1);

  function addThread(list, seen, pc, caps, pos) {
    const stack = [[pc, caps]];
    while (stack.length > 0) {
      const [at, slots] = stack.pop();
      if (seen.has(at)) continue;
      seen.add(at);
      const instr = program.program[at];
      if (instr.op === OP.JMP) {
        stack.push([instr.to, slots]);
        continue;
      }
      if (instr.op === OP.SPLIT) {
        stack.push([instr.to2, slots]);
        stack.push([instr.to, slots]);
        continue;
      }
      if (instr.op === OP.SAVE) {
        const copy = slots.slice();
        copy[instr.slot] = pos;
        stack.push([at + 1, copy]);
        continue;
      }
      if (instr.op === OP.ASSERT) {
        if (assertionHolds(program, instr.kind, text, pos)) stack.push([at + 1, slots]);
        continue;
      }
      list.push({ pc: at, caps: slots });
    }
  }

  let clist = [];
  let seen = new Set();
  addThread(clist, seen, 0, initial, from);
  let pos = from;
  let best = null;

  while (true) {
    if (!anchored && pos > from) {
      addThread(clist, seen, 0, initial, pos);
    }
    const nlist = [];
    const nextSeen = new Set();
    let matchedHere = null;
    let stepBound = false;

    for (const thread of clist) {
      const instr = program.program[thread.pc];
      if (instr.op === OP.MATCH) {
        matchedHere = thread;
        break;
      }
      if (steps > limits.maxSteps) {
        stepBound = true;
        break;
      }
      if (pos < text.length && charMatches(program, instr, text[pos])) {
        steps++;
        addThread(nlist, nextSeen, thread.pc + 1, thread.caps, pos + 1);
      }
    }

    if (!traceTruncated && trace.length < limits.maxTrace) {
      trace.push({
        pos,
        char: pos < text.length ? text[pos] : null,
        threads: clist.map((t) => ({ pc: t.pc, caps: t.caps.slice() })),
        match: !!matchedHere,
      });
    } else if (!traceTruncated) {
      traceTruncated = true;
    }

    if (stepBound) {
      exhausted = true;
      break;
    }

    if (matchedHere) {
      best = matchedHere;
      if (nlist.length === 0) break;
    }

    if (pos >= text.length) break;

    clist = nlist;
    seen = nextSeen;
    pos++;
    if (clist.length === 0 && anchored) break;
  }

  const match = best
    ? {
        start: best.caps[0],
        end: best.caps[1],
        captures: best.caps.slice(),
        text: text.slice(best.caps[0], best.caps[1]),
      }
    : null;

  const groups = [];
  const count = program.groupCount || 0;
  if (match) {
    for (let g = 0; g <= count; g++) {
      const a = match.captures[g * 2];
      const b = match.captures[g * 2 + 1];
      groups.push(a >= 0 && b >= 0 ? { index: g, start: a, end: b, text: text.slice(a, b) } : null);
    }
  }

  return {
    matched: !!match,
    start: match ? match.start : -1,
    end: match ? match.end : -1,
    text: match ? match.text : "",
    groups,
    steps,
    trace,
    traceTruncated,
    budgetExhausted: exhausted,
    limits,
  };
}

export function findAll(program, text, options) {
  const opts = options || {};
  const out = [];
  let from = 0;
  let totalSteps = 0;
  while (from <= text.length) {
    const r = search(program, text, { ...opts, from });
    if (!r.matched) break;
    out.push(r);
    totalSteps += r.steps;
    if (r.end === r.start) from = r.start + 1;
    else from = r.end;
    if (out.length >= (opts.maxMatches || 1000)) break;
  }
  return { matches: out, steps: totalSteps };
}
