export class PatternError extends Error {
  constructor(message, index) {
    super(`${message} at ${index}`);
    this.index = index;
  }
}

const CLASS_ESCAPES = {
  d: { set: [[48, 57]], negated: false },
  D: { set: [[48, 57]], negated: true },
  w: { set: [[48, 57], [65, 90], [95, 95], [97, 122]], negated: false },
  W: { set: [[48, 57], [65, 90], [95, 95], [97, 122]], negated: true },
  s: { set: [[9, 13], [32, 32]], negated: false },
  S: { set: [[9, 13], [32, 32]], negated: true },
};

const CONTROL_ESCAPES = { n: 10, r: 13, t: 9, f: 12, v: 11, 0: 0 };

export function parsePattern(source, flags) {
  const opts = readFlags(flags);
  const state = { src: source, i: 0, groups: 0, names: [] };
  const node = parseAlternation(state, opts);
  if (state.i < source.length) throw new PatternError("unexpected )", state.i);
  return { node, flags: opts, groupCount: state.groups };
}

function readFlags(flags) {
  const out = { ignoreCase: false, multiline: false, dotAll: false };
  for (const f of flags || "") {
    if (f === "i") out.ignoreCase = true;
    else if (f === "m") out.multiline = true;
    else if (f === "s") out.dotAll = true;
    else if (f === "g" || f === "y" || f === "u") continue;
    else throw new PatternError(`unsupported flag ${f}`, 0);
  }
  return out;
}

function parseAlternation(state, opts) {
  const branches = [parseConcat(state, opts)];
  while (state.i < state.src.length && state.src[state.i] === "|") {
    state.i++;
    branches.push(parseConcat(state, opts));
  }
  if (branches.length === 1) return branches[0];
  return { type: "alt", branches };
}

function parseConcat(state, opts) {
  const items = [];
  while (state.i < state.src.length) {
    const ch = state.src[state.i];
    if (ch === "|" || ch === ")") break;
    items.push(parseQuantified(state, opts));
  }
  return { type: "concat", items };
}

function parseQuantified(state, opts) {
  const atom = parseAtom(state, opts);
  const quant = readQuantifier(state);
  if (!quant) return atom;
  if (atom.type === "anchor") throw new PatternError("cannot repeat an anchor", state.i);
  if (quant.min > quant.max) throw new PatternError("bad repetition range", state.i);
  return { type: "repeat", min: quant.min, max: quant.max, greedy: quant.greedy, node: atom };
}

function readQuantifier(state) {
  const src = state.src;
  const ch = src[state.i];
  let min;
  let max;
  if (ch === "*") { min = 0; max = Infinity; state.i++; }
  else if (ch === "+") { min = 1; max = Infinity; state.i++; }
  else if (ch === "?") { min = 0; max = 1; state.i++; }
  else if (ch === "{") {
    const m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(state.i));
    if (!m) return null;
    min = Number(m[1]);
    if (m[2] === undefined) max = min;
    else if (m[3] === "") max = Infinity;
    else max = Number(m[3]);
    state.i += m[0].length;
  } else {
    return null;
  }
  let greedy = true;
  if (src[state.i] === "?") { greedy = false; state.i++; }
  return { min, max, greedy };
}

function parseAtom(state, opts) {
  const src = state.src;
  const ch = src[state.i];
  if (ch === "(") return parseGroup(state, opts);
  if (ch === "[") return parseClass(state, opts);
  if (ch === ".") { state.i++; return { type: "any" }; }
  if (ch === "^") { state.i++; return { type: "anchor", kind: "start" }; }
  if (ch === "$") { state.i++; return { type: "anchor", kind: "end" }; }
  if (ch === "\\") return parseEscape(state, opts);
  if (ch === "*" || ch === "+" || ch === "?" || ch === "{") {
    throw new PatternError("nothing to repeat", state.i);
  }
  if (ch === ")") throw new PatternError("unexpected )", state.i);
  state.i++;
  return { type: "char", code: ch.codePointAt(0) };
}

function parseGroup(state, opts) {
  const start = state.i;
  state.i++;
  let capturing = true;
  if (state.src[state.i] === "?") {
    const next = state.src[state.i + 1];
    if (next === ":") {
      capturing = false;
      state.i += 2;
    } else {
      throw new PatternError("unsupported group syntax", start);
    }
  }
  let index = -1;
  if (capturing) {
    index = ++state.groups;
  }
  const inner = parseAlternation(state, opts);
  if (state.src[state.i] !== ")") throw new PatternError("missing )", state.i);
  state.i++;
  return { type: "group", index, node: inner };
}

function parseClass(state, opts) {
  const start = state.i;
  state.i++;
  let negated = false;
  if (state.src[state.i] === "^") { negated = true; state.i++; }
  const ranges = [];
  let first = true;
  while (state.i < state.src.length) {
    const ch = state.src[state.i];
    if (ch === "]" && !first) break;
    first = false;
    if (ch === "\\") {
      const esc = readClassEscape(state);
      if (esc.kind === "range") ranges.push(...esc.set);
      else ranges.push([esc.code, esc.code]);
      continue;
    }
    state.i++;
    let lo = ch.codePointAt(0);
    if (state.src[state.i] === "-" && state.src[state.i + 1] !== "]" && state.i + 1 < state.src.length) {
      const hiCh = state.src[state.i + 1];
      if (hiCh !== "\\") {
        state.i += 2;
        const hi = hiCh.codePointAt(0);
        if (hi < lo) throw new PatternError("bad character range", state.i);
        ranges.push([lo, hi]);
        continue;
      }
    }
    ranges.push([lo, lo]);
  }
  if (state.src[state.i] !== "]") throw new PatternError("missing ]", start);
  state.i++;
  if (ranges.length === 0 && !negated) return { type: "empty" };
  return { type: "class", ranges, negated };
}

function readClassEscape(state) {
  const ch = state.src[state.i + 1];
  if (ch === undefined) throw new PatternError("trailing backslash", state.i);
  if (CLASS_ESCAPES[ch]) {
    state.i += 2;
    const cls = CLASS_ESCAPES[ch];
    if (cls.negated) return { kind: "negated", set: cls.set };
    return { kind: "range", set: cls.set };
  }
  state.i += 2;
  const code = CONTROL_ESCAPES[ch] !== undefined ? CONTROL_ESCAPES[ch] : ch.codePointAt(0);
  return { kind: "char", code };
}

function parseEscape(state, opts) {
  const ch = state.src[state.i + 1];
  if (ch === undefined) throw new PatternError("trailing backslash", state.i);
  if (CLASS_ESCAPES[ch]) {
    state.i += 2;
    const cls = CLASS_ESCAPES[ch];
    return { type: "class", ranges: cls.set, negated: cls.negated };
  }
  state.i += 2;
  const code = CONTROL_ESCAPES[ch] !== undefined ? CONTROL_ESCAPES[ch] : ch.codePointAt(0);
  return { type: "char", code };
}

export function walkAst(node, visit) {
  visit(node);
  if (node.type === "concat") for (const item of node.items) walkAst(item, visit);
  else if (node.type === "alt") for (const b of node.branches) walkAst(b, visit);
  else if (node.type === "group") walkAst(node.node, visit);
  else if (node.type === "repeat") walkAst(node.node, visit);
}
