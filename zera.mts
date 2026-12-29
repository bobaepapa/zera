import {
  closeSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync, writeSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { text } from 'node:stream/consumers';
import { affectedParts, context, programContext, type Linked, type Part } from './context.mts';
import { applyChanges, findPart, isStream, object, setPart } from './edit.mts';
import { find, findSource } from './find.mts';
import { commands, graphValues, help, instructions, syntaxPage } from './help.mts';
import { compileMachine, isMachine, Problems, type Machine } from './machine.mts';
import { compareBehavior } from './compare.mts';
import { compileProgram, type Program } from './program.mts';
import { streamDriver } from './stream.mts';
import { chosenNotes, editSource, findPart as findSourcePart, parseProgram, readTree, reasonOf, sourceOf } from './syntax.mts';

type Kind = 'bytes' | 'u16' | 'bool';
type Block = Record<string, unknown>;
type Value = number | boolean | Buffer;
type Frame = { input?: Buffer; acc?: number; byte?: number; values: Map<string, Value> };
type Types = { types: Map<string, Kind>; nodeTypes?: Map<string, string>; results?: Map<string, unknown> };
type Expression = { type: Kind; evaluate: (frame: Frame) => Value };

function fail(id: string, reason: string): never {
  throw Error(id + ': ' + reason);
}

function compile(program: Block) {
  const blocks = new Map<string, 'main' | 'fold' | 'repeat'>();
  const types = new Map<string, Kind>();

  function block(name: string, mode: 'main' | 'fold' | 'repeat'): Expression {
    const value = program[name];
    if (!Object.hasOwn(program, name) || !object(value)) fail(name, 'expected block');
    const nodes: Block = value;
    if (blocks.has(name)) fail(name, 'recursive or shared loop body');
    blocks.set(name, mode);
    const expressions = new Map<string, Expression>();
    const visiting = new Set<string>();
    for (const [key, { type, blocks: modes }] of graphValues) {
      if (modes.includes(mode)) expressions.set(key, { type, evaluate: frame => frame[key as 'input' | 'acc' | 'byte']! });
    }
    for (const key of Object.keys(nodes)) {
      if (!/^[a-zA-Z_]\w*$/.test(key) || expressions.has(key)) fail(name + '.' + key, 'invalid node ID');
    }

    function resolve(key: string): Expression {
      const known = expressions.get(key);
      if (known) return known;
      const id = name + '.' + key;
      if (visiting.has(key)) fail(id, 'cycle');
      visiting.add(key);
      const node = nodes[key];
      if (!Array.isArray(node)) fail(id, 'expected instruction');
      const [op, a, b, c] = node;
      const argumentCount = node.length - 1;
      function arity(count: number) {
        if (argumentCount !== count) fail(id, 'expected ' + count + ' arguments');
      }
      function integer(value: unknown, max: number): number {
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) {
          fail(id, 'expected integer 0..' + max);
        }
        return value;
      }
      function ref(value: unknown, expected: Kind) {
        if (typeof value !== 'string' || (!expressions.has(value) && !Object.hasOwn(nodes, value))) {
          fail(id, 'unknown reference ' + String(value));
        }
        const expr = resolve(value);
        if (expr.type !== expected) fail(id, value + ' must be ' + expected);
        return expr.evaluate;
      }
      let type: Kind = 'u16';
      let evaluate: Expression['evaluate'];
      switch (instructions.has(op) ? op : undefined) {
        case 'u16': {
          arity(1);
          const value = integer(a, 65535);
          evaluate = () => value;
          break;
        }
        case 'xor': {
          arity(2);
          const left = ref(a, 'u16');
          const right = ref(b, 'u16');
          evaluate = frame => Number(left(frame)) ^ Number(right(frame));
          break;
        }
        case 'shr': {
          arity(2);
          const value = ref(a, 'u16');
          const shift = integer(b, 15);
          evaluate = frame => Number(value(frame)) >>> shift;
          break;
        }
        case 'lsb': {
          arity(1);
          const value = ref(a, 'u16');
          type = 'bool';
          evaluate = frame => (Number(value(frame)) & 1) === 1;
          break;
        }
        case 'select': {
          arity(3);
          const condition = ref(a, 'bool');
          const yes = ref(b, 'u16');
          const no = ref(c, 'u16');
          evaluate = frame => condition(frame) ? yes(frame) : no(frame);
          break;
        }
        case 'fold':
        case 'repeat': {
          arity(3);
          const bytes = op === 'fold' ? ref(a, 'bytes') : undefined;
          const count = bytes ? 0 : integer(a, 65535);
          const seed = ref(b, 'u16');
          if (typeof c !== 'string' || !/^[a-zA-Z_]\w*$/.test(c)) fail(id, 'expected body ID');
          const body = block(c, op);
          evaluate = frame => {
            let acc = Number(seed(frame));
            const data = bytes?.(frame) as Buffer | undefined;
            const length = data?.length ?? count;
            for (let i = 0; i < length; i++) {
              acc = Number(body.evaluate({ acc, byte: data?.[i], values: new Map() }));
            }
            return acc;
          };
          break;
        }
        default: fail(id, 'unknown operation');
      }
      visiting.delete(key);
      types.set(id, type);
      // Without the cache, nodes shared by several parents are reevaluated exponentially often.
      const expression = {
        type,
        evaluate(frame: Frame) {
          let value = frame.values.get(key);
          if (value === undefined) {
            value = evaluate(frame);
            frame.values.set(key, value);
          }
          return value;
        },
      };
      expressions.set(key, expression);
      return expression;
    }

    const result = resolve('result');
    if (result.type !== 'u16') fail(name + '.result', 'expected u16');
    for (const key of Object.keys(nodes)) {
      if (!expressions.has(key)) fail(name + '.' + key, 'unused node');
    }
    return result;
  }

  const main = block('main', 'main');
  for (const name of Object.keys(program)) {
    if (!blocks.has(name)) fail(name, 'unused block');
  }
  return { main, types };
}

function prepare(path: string, program: Block, draft = false) {
  if (isMachine(program)) {
    const machine = compileMachine(program, draft);
    return { program, types: new Map<string, Kind>(), machine, results: machine.results };
  }
  if (!Object.hasOwn(program, 'stream')) return { program, ...compile(program) };
  const { checksum } = program;
  if (typeof checksum !== 'string' || !/^[\w-]+\.zr$/.test(checksum)) throw Error('Expected sibling checksum graph');
  const source = join(dirname(realpathSync(path)), checksum);
  const graph = readProgram(source);
  return { program: graph, ...compile(graph), ...streamDriver(program), source };
}

async function cli(args: string[]) {
  const arity = new Map([
    ['check', [2]], ['run', [3]], ['get', [2, 3]], ['context', [3]], ['set', [4]], ['edit', [3]], ['analyze', [3]], ['build', [4]], ['assumptions', [2, 3]],
  ]);
  const [command, path, arg, replacement] = args;
  if (command === 'help' && args.length === 2 && path === 'syntax') {
    console.log(syntaxPage);
    return;
  }
  if (command === 'help') {
    console.log(JSON.stringify(help(...args.slice(1))));
    return;
  }
  const usage = () => Error('Usage: zera ' + [...commands.values()].map(({ form }) => form).join(' | '));
  const several = command === 'context' && args.length > 3;
  const complete = command === 'find' ? args.length > 2 : several || arity.get(command)?.includes(args.length);
  if (!path || !complete || (command === 'build' && arg !== '-o')) throw usage();
  if (!isJson(readFileSync(path, 'utf8'))) {
    await sourceCli(command, path, args.slice(2));
    return;
  }
  if (several) throw usage();
  if (command === 'build' || command === 'run') {
    const plan = prepare(path, readProgram(path), command === 'run');
    const machine = 'machine' in plan ? plan.machine : undefined;
    if (machine?.incomplete.length) console.error(JSON.stringify({ warning: 'zera check still finds ' + new Problems(machine.incomplete).message }));
    if (command === 'run' && !('driver' in plan) && !('machine' in plan)) {
      if (!/^(?:[0-9a-f]{2})*$/i.test(arg)) throw Error('Expected hexadecimal byte pairs');
      const result = plan.main.evaluate({ input: Buffer.from(arg, 'hex'), values: new Map() });
      console.log('0x' + Number(result).toString(16).toUpperCase().padStart(4, '0'));
      return;
    }
    if (machine) {
      await useMachine(command, path, machine, command === 'build' ? replacement : arg);
      return;
    }
    const { build } = await import('./native.mts');
    const driver = 'driver' in plan ? plan.driver : undefined;
    if (command === 'build') {
      const sources = 'source' in plan ? [path, plan.source] : [path];
      build(sources, replacement, plan.program, plan.types, driver);
      return;
    }
    runBinary(arg, binary => build([path], binary, plan.program, plan.types, driver));
    return;
  }
  if (command === 'analyze') {
    const { analyze } = await import('./analyze.mts');
    const graph = readProgram(path);
    if (isStream(graph) || isMachine(graph)) throw Error('analyze takes a checksum graph. For a stream program, use: zera run file log');
    const { main } = compile(graph);
    const report = await analyze(arg, input => main.evaluate({ input, values: new Map() }) === 0);
    console.log(JSON.stringify(report));
    return;
  }
  if (command === 'set') {
    const value = parseJson(replacement, arg);
    await save(path, program => setPart(program, arg, value));
    return;
  }
  if (command === 'edit') {
    const changes = parseJson(arg === '-' ? await text(process.stdin) : arg, 'edit');
    if (!Array.isArray(changes) || !changes.length) throw Error('edit: Expected nonempty array of changes');
    await save(path, program => applyChanges(program, changes));
    return;
  }
  const program = readProgram(path);
  if (command === 'get') console.log(JSON.stringify(describe(path, program, arg)));
  else if (command === 'assumptions') {
    if (!isMachine(program)) throw Error('assumptions takes a machine');
    if (arg !== undefined && arg !== 'all') throw Error('Expected all, got ' + arg);
    const { origins } = compileMachine(program, true);
    const listed = arg === 'all' ? { origins } : { assumptions: origins.filter(({ assumed }) => assumed !== undefined) };
    console.log(JSON.stringify({ count: Object.values(listed)[0].length, ...listed }));
  } else if (command === 'find') {
    const plan = prepare(path, program);
    console.log(JSON.stringify(find(program, args.slice(2), id => describePart(program, plan, id))));
  } else if (command === 'context') console.log(JSON.stringify(explain(path, program, arg)));
  else prepare(path, program);
}

function runBinary(input: string, make: (binary: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'zera-run-'));
  try {
    const binary = join(dir, 'program');
    make(binary);
    const result = spawnSync(binary, [input], { stdio: 'inherit' });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 2;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// `file` is the output of build or the events of run.
async function useMachine(command: string, path: string, machine: Machine, file: string) {
  const { buildMachine, outputPath } = await import('./native.mts');
  if (command === 'run') runBinary(file, binary => buildMachine(path, binary, machine));
  else if (file.endsWith('.c')) writeFileSync(outputPath([path], file), machine.code);
  else buildMachine(path, file, machine);
}

// The commands for a program in the new syntax.
async function sourceCli(command: string, path: string, args: string[]) {
  const [arg, output] = args;
  if (command === 'set') throw Error('set takes a program in JSON. For this one, use: zera edit file ' + "'set: PART'");
  if (command === 'analyze') throw Error('analyze takes a checksum graph. For this program, use: zera run file events');
  if (command === 'edit') {
    const changes = arg === '-' ? await text(process.stdin) : arg;
    let before = '';
    let after = '';
    let program: Program | undefined;
    const origins = new Map<string, string | undefined>();
    await saveText(path, target => {
      before = readText(target);
      after = editSource(before, changes, origins);
      program = compileProgram(after, target);
      return after;
    });
    // The answer waits for the comparison, which could be interrupted.
    try {
      writeSync(2, JSON.stringify({ saved: path }) + '\n');
    } catch {
      // Nobody reads stderr. The answer still tells that the edit is saved.
    }
    const marks = (source: string) => {
      const root = readTree(source);
      return Map.groupBy(chosenNotes(root, parseProgram(root)), ({ id }) => id);
    };
    const [had, has] = [marks(before), marks(after)];
    const lost = program!.parts.map(({ id }) => id).filter(id => (has.get(id)?.length ?? 0) < (had.get((origins.has(id) ? origins.get(id) : id) ?? '')?.length ?? 0));
    const answer = { ...affectedParts(parseProgram(readTree(before)), program!, origins), ...(lost.length ? { chosenRemoved: lost } : {}) };
    console.log(JSON.stringify({ ...answer, ...compared(before, after, program!, path, origins, longestAnswer - Buffer.byteLength(JSON.stringify(answer))) }));
    return;
  }
  const source = readText(path);
  if (command === 'get') {
    const parts = parseProgram(readTree(source));
    console.log(arg === undefined ? JSON.stringify(parts.map(({ id }) => id)) : sourceOf(findSourcePart(parts, arg).node));
    return;
  }
  const program = compileProgram(source, realpathSync(path));
  if (command === 'build' || command === 'run') await useMachine(command, path, program, command === 'build' ? output : arg);
  else if (command === 'find') console.log(JSON.stringify(findSource(program.parts, args)));
  else if (command === 'context') console.log(JSON.stringify(programContext(program, args)));
  else if (command === 'assumptions') {
    if (arg !== undefined) throw Error('assumptions of this program takes no ' + arg);
    const root = readTree(source);
    const chosen = chosenNotes(root, parseProgram(root));
    console.log(JSON.stringify({ count: chosen.length, assumptions: chosen, ignored: program.ignored }));
  }
}

const longestAnswer = 6000;

// The edit is saved already, so nothing that goes wrong here may look like a refusal.
function compared(before: string, after: string, program: Program, path: string, origins: Map<string, string | undefined>, room: number): object {
  try {
    const file = realpathSync(path);
    return compareBehavior(compileProgram(before, file), program, after, file, origins, room);
  } catch (error) {
    return { notCompared: 'the edit is saved, but the behavior before and after it was not compared: ' + (error instanceof Problems ? 'before it, ' + error.problems.map(({ id, problem }) => id + ': ' + problem).join('; ') : reasonOf(error)) };
  }
}

function parseJson(source: string, name: string): unknown {
  try {
    return JSON.parse(source);
  } catch (error) {
    throw Error(name + ': Invalid JSON: ' + (error as Error).message);
  }
}

async function acquire(lock: string, mode: number): Promise<number> {
  const deadline = performance.now() + 10_000;
  while (true) {
    try {
      return openSync(lock, 'wx', mode);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (performance.now() >= deadline) {
        throw Error('Waited 10 seconds for ' + lock + '. If no other zera command is saving, delete that file and try again');
      }
    }
    await setTimeout(50);
  }
}

async function save(path: string, change: (program: Block) => Block) {
  await saveText(path, target => {
    const program = change(readProgram(target));
    prepare(target, program);
    return format(program);
  });
}

async function saveText(path: string, change: (target: string) => string) {
  const target = realpathSync(path);
  const lock = target + '.lock';
  const fd = await acquire(lock, statSync(target).mode);
  try {
    writeFileSync(fd, change(target));
    renameSync(lock, target);
  } catch (error) {
    unlinkSync(lock);
    throw error;
  } finally {
    closeSync(fd);
  }
}

// An empty file is a broken program in JSON, not a program without parts.
function isJson(source: string): boolean {
  return /^\s*(?:\{|$)/.test(source);
}

function readText(path: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(readFileSync(path));
  } catch (error) {
    if (error instanceof TypeError) throw Error(path + ' is not UTF-8 text');
    throw error;
  }
}

function readProgram(path: string) {
  const program: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!object(program)) throw Error('Expected program object');
  return program;
}

function inline(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(inline).join(', ') + ']';
  if (!object(value)) return JSON.stringify(value);
  return '{' + Object.entries(value).map(([key, item]) => JSON.stringify(key) + ': ' + inline(item)).join(', ') + '}';
}

function format(program: Block) {
  const sections = Object.entries(program).map(([name, value]) => {
    let text = inline(value);
    if (object(value)) {
      const lines = Object.entries(value).map(([key, item]) => '    ' + JSON.stringify(key) + ': ' + inline(item));
      if (lines.length) text = '{\n' + lines.join(',\n') + '\n  }';
    }
    return '  ' + JSON.stringify(name) + ': ' + text;
  });
  return '{\n' + sections.join(',\n') + '\n}\n';
}

function describe(path: string, program: Block, id?: string) {
  if (id === undefined) {
    prepare(path, program);
    return Object.fromEntries(Object.entries(program).map(([name, value]) => [name, object(value) ? Object.keys(value) : value]));
  }
  const part = findPart(program, id);
  return describePart(program, prepare(path, program), id, part);
}

function explain(path: string, program: Block, id: string) {
  const part = findPart(program, id);
  const plan = prepare(path, program);
  const { files, unread } = 'machine' in plan ? { files: [], unread: [] } : 'source' in plan
    ? { files: [{ file: String(program.checksum), program: plan.program }], unread: [] } : streamsUsing(path);
  function describe(target: string, linked?: Linked): Part {
    if (linked) return describePart(linked.program, { types: plan.types }, target);
    return describePart(program, plan, target, target === id ? part : undefined);
  }
  return { ...context(program, id, describe, files), ...(unread.length ? { unread } : {}) };
}

function streamsUsing(path: string) {
  // Only the native realpath gives one spelling to names that differ in case on a case-insensitive file system.
  const target = realpathSync.native(path);
  const base = realpathSync.native(dirname(path));
  const files: Linked[] = [];
  const unread: string[] = [];
  const seen = new Set<string>();
  for (const dir of new Set([base, dirname(target)])) {
    let names: string[];
    try {
      names = readdirSync(dir).filter(name => name.endsWith('.zr')).sort();
    } catch {
      unread.push(relative(base, dir) || '.');
      continue;
    }
    for (const name of names) {
      const source = join(dir, name);
      const file = relative(base, source);
      try {
        const real = realpathSync.native(source);
        if (seen.has(real)) continue;
        seen.add(real);
        // A program in the new syntax cannot use a checksum graph.
        if (!isJson(readFileSync(source, 'utf8'))) continue;
        const program = readProgram(source);
        const plan = prepare(source, program);
        if ('source' in plan && realpathSync.native(plan.source) === target) files.push({ file, program });
      } catch {
        unread.push(file);
      }
    }
  }
  return { files, unread };
}

function describePart(program: Block, plan: Types, id: string, part = findPart(program, id)): Part {
  if (part.list) return { id };
  const type = !plan.nodeTypes ? plan.types.get(id)
    : id.startsWith('nodes.') ? plan.nodeTypes.get(id.slice('nodes.'.length)) : undefined;
  const result = plan.results?.has(id) ? { result: plan.results.get(id) } : {};
  return type ? { id, type, instruction: part.value } : { id, value: part.value, ...result };
}

try {
  await cli(process.argv.slice(2));
} catch (error) {
  const problems = error instanceof Problems ? { problems: error.problems } : {};
  console.error(JSON.stringify({ error: error instanceof Error ? error.message : String(error), ...problems }));
  process.exitCode = 2;
}
