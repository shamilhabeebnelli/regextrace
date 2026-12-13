import { compilePattern, disassemble, PatternError } from '../src/index.js';
import { search } from '../src/vm.js';

const el = (id) => document.getElementById(id);
const patternEl = el('pattern');
const flagsEl = el('flags');
const textEl = el('text');
const maxStepsEl = el('maxSteps');
const maxTraceEl = el('maxTrace');
const verdictEl = el('verdict');
const metaEl = el('meta');
const programEl = el('program');
const scrubEl = el('scrub');
const stepInfoEl = el('stepinfo');
const textViewEl = el('textview');
const stepsEl = el('steps');
const statusEl = el('status');

const state = { result: null, program: null, step: 0 };

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderProgram() {
  programEl.innerHTML = '';
  if (!state.program) return;
  const listing = disassemble(state.program.program);
  listing.forEach((line, pc) => {
    const div = document.createElement('div');
    div.className = 'ins';
    div.dataset.pc = String(pc);
    const [num, ...rest] = line.split(':');
    div.innerHTML = `<span class="pc">${escapeHtml(num)}</span><span>${escapeHtml(rest.join(':'))}</span>`;
    programEl.appendChild(div);
  });
}

function highlight(pcs, matched) {
  for (const node of programEl.children) {
    const pc = Number(node.dataset.pc);
    node.classList.toggle('active', pcs.includes(pc));
    node.classList.toggle('matched', !!matched && pcs.includes(pc));
  }
}

function renderStep() {
  const r = state.result;
  if (!r || r.trace.length === 0) {
    stepInfoEl.textContent = 'no steps recorded';
    textViewEl.innerHTML = '';
    stepsEl.innerHTML = '';
    highlight([], false);
    return;
  }
  const i = Math.min(state.step, r.trace.length - 1);
  const entry = r.trace[i];
  const pcs = entry.threads.map((t) => (typeof t === 'number' ? t : t.pc));
  highlight(pcs, entry.match);
  stepInfoEl.textContent = `step ${i + 1} of ${r.trace.length} · position ${entry.pos} · ${pcs.length} live thread${pcs.length === 1 ? '' : 's'}${entry.match ? ' · accepting' : ''}`;

  const text = textEl.value;
  const before = text.slice(0, entry.pos);
  const at = text.slice(entry.pos, entry.pos + 1);
  const after = text.slice(entry.pos + 1);
  textViewEl.innerHTML = escapeHtml(before) + (at ? `<span class="here">${escapeHtml(at)}</span>` : '<span class="here">·</span>') + escapeHtml(after);

  const windowStart = Math.max(0, i - 6);
  const windowEnd = Math.min(r.trace.length, i + 7);
  stepsEl.innerHTML = '';
  for (let k = windowStart; k < windowEnd; k++) {
    const e = r.trace[k];
    const li = document.createElement('li');
    const pcsText = e.threads.map((t) => (typeof t === 'number' ? t : t.pc)).join(',');
    const ch = e.char === null ? 'end' : JSON.stringify(e.char);
    li.textContent = `${String(e.pos).padStart(4)} ${ch.padEnd(6)} [${pcsText}]${e.match ? ' match' : ''}`;
    if (k === i) li.classList.add('current');
    stepsEl.appendChild(li);
  }
}

function run() {
  const pattern = patternEl.value;
  const text = textEl.value;
  const flags = flagsEl.value;
  const maxSteps = Math.max(100, Number(maxStepsEl.value) || 20000);
  const maxTrace = Math.max(10, Number(maxTraceEl.value) || 2000);

  let compiled;
  try {
    compiled = compilePattern(pattern, flags);
  } catch (e) {
    if (e instanceof PatternError) {
      state.result = null;
      state.program = null;
      renderProgram();
      verdictEl.textContent = 'bad pattern';
      verdictEl.className = 'verdict miss';
      metaEl.textContent = e.message;
      return;
    }
    throw e;
  }

  state.program = compiled.program;
  renderProgram();
  const result = search(compiled.program, text, { limits: { maxSteps, maxTrace } });
  state.result = result;
  state.step = 0;

  if (result.matched) {
    verdictEl.textContent = `match ${JSON.stringify(result.text)}`;
    verdictEl.className = 'verdict hit';
  } else if (result.budgetExhausted) {
    verdictEl.textContent = 'no match within the step budget';
    verdictEl.className = 'verdict budget';
  } else {
    verdictEl.textContent = 'no match';
    verdictEl.className = 'verdict miss';
  }

  const parts = [
    `${result.steps} steps`,
    `${compiled.program.program.length} instructions`,
    `${text.length} characters`,
    `trace ${result.trace.length}${result.traceTruncated ? ' (cut)' : ''}`,
  ];
  if (result.groups.length > 1) {
    parts.push(result.groups.slice(1).map((g, i) => `group ${i + 1}: ${g ? JSON.stringify(g.text) : 'unset'}`).join(', '));
  }
  metaEl.textContent = parts.join(' · ');

  scrubEl.max = String(Math.max(0, result.trace.length - 1));
  scrubEl.value = '0';
  scrubEl.disabled = result.trace.length === 0;
  statusEl.textContent = result.traceTruncated
    ? 'the trace was cut at the limit; the match result is still complete'
    : 'a Pike VM: matching is linear in the text, the trace is what you cap';
  renderStep();
}

let pending = null;
function schedule() {
  if (pending) cancelAnimationFrame(pending);
  pending = requestAnimationFrame(() => {
    pending = null;
    run();
  });
}

for (const node of [patternEl, flagsEl, textEl]) node.addEventListener('input', schedule);
for (const node of [maxStepsEl, maxTraceEl]) node.addEventListener('change', schedule);
scrubEl.addEventListener('input', () => {
  state.step = Number(scrubEl.value);
  renderStep();
});

el('catastrophic').addEventListener('click', () => {
  patternEl.value = '(a|a)*b';
  flagsEl.value = '';
  textEl.value = 'a'.repeat(200) + 'c';
  maxStepsEl.value = '20000';
  run();
});

el('linear').addEventListener('click', () => {
  patternEl.value = '(\\w+)@(\\w+)\\.com';
  flagsEl.value = 'i';
  textEl.value = 'write to Bob@Example.com or eve@example.com';
  maxStepsEl.value = '20000';
  run();
});

run();
