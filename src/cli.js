#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { match, explain, PatternError } from './index.js';

const VERSION = '1.0.0';

function usage() {
  return [
    'usage: regextrace --pattern <pattern> [--text <text> | --file <path>] [options]',
    '',
    '  --pattern  the regular expression',
    '  --text     the text to search',
    '  --file     read the text from a file instead',
    '  --flags    i, m and s are supported',
    '  --trace    print the step timeline',
    '  --program  print the compiled program',
    '  --json     machine readable output',
    '  --max-steps  stop after this many steps (default 100000)',
    '  --max-trace  keep at most this many trace entries (default 4000)',
    '  --version  print the version',
  ].join('\n');
}

export function parseArgs(argv) {
  const out = { flags: '', trace: false, program: false, json: false, maxSteps: 100000, maxTrace: 4000 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${arg} needs a value`);
      return v;
    };
    switch (arg) {
      case '--pattern': out.pattern = next(); break;
      case '--text': out.text = next(); break;
      case '--file': out.file = next(); break;
      case '--flags': out.flags = next(); break;
      case '--trace': out.trace = true; break;
      case '--program': out.program = true; break;
      case '--json': out.json = true; break;
      case '--max-steps': out.maxSteps = Number(next()); break;
      case '--max-trace': out.maxTrace = Number(next()); break;
      case '--version': out.version = true; break;
      case '--help':
      case '-h': out.help = true; break;
      default: throw new Error(`unknown option ${arg}`);
    }
  }
  return out;
}

function formatTrace(entry) {
  const threads = entry.threads.map((t) => (typeof t === 'number' ? t : t.pc));
  const char = entry.char === null ? 'end' : JSON.stringify(entry.char);
  const mark = entry.match ? ' match' : '';
  return `  ${String(entry.pos).padStart(4)} ${char.padEnd(6)} threads [${threads.join(', ')}]${mark}`;
}

export function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    console.error(e.message);
    console.error(usage());
    return 2;
  }
  if (args.help) {
    console.log(usage());
    return 0;
  }
  if (args.version) {
    console.log(VERSION);
    return 0;
  }
  if (!args.pattern) {
    console.error('--pattern is required');
    console.error(usage());
    return 2;
  }
  if (args.text === undefined && args.file === undefined) {
    console.error('pass --text or --file');
    return 2;
  }
  const text = args.file !== undefined ? readFileSync(args.file, 'utf8') : args.text;

  let result;
  try {
    result = match(args.pattern, text, {
      flags: args.flags,
      limits: { maxSteps: args.maxSteps, maxTrace: args.maxTrace },
    });
  } catch (e) {
    if (e instanceof PatternError) {
      console.error(`bad pattern: ${e.message}`);
      return 2;
    }
    throw e;
  }

  if (args.json) {
    console.log(JSON.stringify({
      matched: result.matched,
      start: result.start,
      end: result.end,
      text: result.text,
      groups: result.groups,
      steps: result.steps,
      traceTruncated: result.traceTruncated,
      budgetExhausted: result.budgetExhausted,
      trace: args.trace ? result.trace : undefined,
    }, null, 2));
    return result.matched ? 0 : 1;
  }

  if (args.program) {
    console.log(explain(args.pattern, args.flags).listing.join('\n'));
    console.log('');
  }
  if (result.matched) {
    console.log(`match ${JSON.stringify(result.text)} at ${result.start}-${result.end} in ${result.steps} steps`);
    result.groups.forEach((g, i) => {
      if (i === 0) return;
      console.log(`  group ${i}: ${g ? JSON.stringify(g.text) : 'unset'}`);
    });
  } else if (result.budgetExhausted) {
    console.log(`no match before the step budget ran out (${result.steps} steps)`);
  } else {
    console.log(`no match in ${result.steps} steps`);
  }
  if (result.traceTruncated) {
    console.log(`trace cut at ${result.trace.length} entries`);
  }
  if (args.trace) {
    console.log('trace:');
    for (const entry of result.trace) console.log(formatTrace(entry));
  }
  return result.matched ? 0 : 1;
}

if (process.argv[1] && process.argv[1].endsWith('cli.js')) {
  process.exitCode = main(process.argv.slice(2));
}
