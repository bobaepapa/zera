import { syntaxSigns, syntaxUnits, syntaxWords } from './help.mts';
import { Problems, type Problem } from './machine.mts';

// `raw` is the line as written. A blank line or a line with only a comment has an empty `text`.
type Node = { raw: string; text: string; indent: number; kids: Node[]; head?: Heading };
export type Unit = string[];
export type Expr =
  | { k: 'number'; value: number; unit: Unit }
  | { k: 'name'; name: string }
  | { k: 'dot'; base: Expr & { k: 'name' }; name: string }
  | { k: 'index'; name: string; index: Expr }
  | { k: 'call'; name: string; args: Expr[] }
  | { k: 'any'; body: Expr; local: string; table: string }
  | { k: 'neg' | 'not'; a: Expr }
  | { k: 'binary'; op: string; a: Expr; b: Expr }
  | { k: 'choice'; test: Expr; a: Expr; b: Expr };
export type Statement = { line: Node } & (
  | { k: 'if'; test: Expr; then: Statement[]; else: Statement[] }
  | { k: 'for'; local: string; table: string; body: Statement[] }
  | { k: 'return' }
  | { k: 'go'; mode: string }
  | { k: 'set'; name: string; index?: Expr; value: Expr }
  | { k: 'call'; name: string; args: Expr[] });
// A name is a unit, `count` or a table.
export type Domain = { words: string[] } | { name: string };
export type Rule =
  | { k: 'on'; event: string; param?: string; body: Statement[] }
  | { k: 'when'; name?: string; test: Expr; time?: Expr; body: Statement[] }
  | { k: 'every'; name: string; time: Expr; body: Statement[] };
type Line = { time: number; event?: string; value?: string; outputs: string[]; line: Node };
export type Item =
  | Rule
  | { k: 'formula'; name: string; value: Expr }
  | { k: 'var'; name: string; domain?: Domain; unknown: boolean; value: Expr }
  | { k: 'event'; name: string; domain?: Domain | { lo: number; hi: number; unit: Unit } }
  | { k: 'output'; name: string; domains: Domain[] }
  | { k: 'signal'; name: string; table?: string; words: string[]; first: string }
  | { k: 'table'; name: string; columns: string[] }
  | { k: 'row'; name: string; cells: Expr[] }
  | { k: 'def'; name: string; params: string[]; body: Statement[] }
  | { k: 'start'; body: Statement[] }
  | { k: 'modes'; names: string[] }
  | { k: 'order'; names: string[] }
  | { k: 'example'; lines: Line[] };
type Kind = 'event' | 'output' | 'signal' | 'table' | 'var' | 'def' | 'on' | 'modes' | 'order' | 'example' | 'formula' | 'row' | 'when' | 'rule' | 'other';
type Place = 'top' | 'rule' | 'row';
// What the first words of a line make it. `own` is the ID without its WHERE, `name` is `own` without its first word, and `block` is the WHERE of the parts inside.
type Heading = { kind: Kind; own: string; name: string; block?: string };
// `where` is empty at the top level.
// `above` holds the comment lines above the part, which belong to it.
export type Part = Heading & { id: string; where: string; node: Node; above: string; item: Item };

function fail(problem: string): never {
  throw Error(problem);
}

// An error can come from the depth of the text, not only from its meaning.
export function reasonOf(error: unknown): string {
  return error instanceof RangeError ? 'this is nested too deeply' : error instanceof Error ? error.message : String(error);
}

function comment(line: string): number {
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '"') quoted = !quoted;
    if (line[i] === '#' && !quoted) return i;
  }
  return line.length;
}

function readNode(raw: string): Node {
  const text = raw.slice(0, comment(raw)).trim();
  return { raw, text, indent: raw.length - raw.trimStart().length, kids: [] };
}

function isComment(node: Node): boolean {
  return !node.text && node.raw.trim() !== '';
}

function written(node: Node): Node[] {
  return node.kids.filter(({ text }) => text);
}

export function readTree(source: string): Node {
  if (source.startsWith('\uFEFF')) fail('the file begins with a byte order mark (EF BB BF); save it as UTF-8 without one');
  const root: Node = { raw: '', text: '', indent: -1, kids: [] };
  const open = [root];
  const problems: (Problem & { source: string })[] = [];
  let loose: Node[] = [];
  // A comment indented deeper than the next written line ends the lines above it and belongs to the one it is indented below. Any other comment belongs to what follows.
  function close(indent: number) {
    for (let at = 0; at < loose.length; at++) {
      if (!isComment(loose[at])) continue;
      if (loose[at].indent <= indent) break;
      while (open.at(-1)!.indent >= loose[at].indent) open.pop();
      open.at(-1)!.kids.push(...loose.splice(0, at + 1));
      at = -1;
    }
  }
  for (const [i, raw] of source.split('\n').entries()) {
    const node = readNode(raw);
    const report = (problem: string) => problems.push({ id: 'line ' + (i + 1), problem, source: raw.trim() });
    // Such a file can hold a line that only looks like the end of a comment.
    if (/\r(?!$)/.test(raw)) report('a carriage return within the line; end lines with LF or CRLF');
    if (!node.text) {
      loose.push(node);
      continue;
    }
    if (!/^ *$/.test(raw.slice(0, node.indent))) report('indent with spaces only');
    close(node.indent);
    while (open.at(-1)!.indent >= node.indent) open.pop();
    const parent = open.at(-1)!;
    const first = written(parent)[0];
    if (first ? first.indent !== node.indent : parent === root && node.indent > 0) report('the indentation matches no line above');
    parent.kids.push(...loose, node);
    loose = [];
    open.push(node);
  }
  close(-1);
  root.kids.push(...loose);
  if (problems.length) throw new Problems(problems);
  return root;
}

function rawLines(node: Node): string[] {
  return [node.raw, ...node.kids.flatMap(rawLines)];
}

export function sourceOf(node: Node): string {
  const lines = rawLines(node);
  return lines.map(line => line.slice(Math.min(node.indent, line.length - line.trimStart().length)).trimEnd()).join('\n');
}

type Token = { text: string; kind: 'number' | 'name' | 'string' | 'sign'; end: number };

// Signs of other languages, read so that a problem can say what to write instead.
const foreignSigns = ['%', '&', '!', '{', '}'];
const signForm = [...syntaxSigns.keys(), ...foreignSigns].sort((a, b) => b.length - a.length).map(sign => sign.replace(/\W/g, '\\$&')).join('|');
const tokenForm = RegExp(`[ \\t]*(?:(\\d+(?:[A-Za-z]\\w*(?:/[A-Za-z]\\w*)?)?)|([A-Za-z_]\\w*)|("[^"]*")|(${signForm}))`, 'y');

// `rest` is what no token begins with.
function scan(text: string): { list: Token[]; rest: string } {
  const list: Token[] = [];
  let end = 0;
  for (;;) {
    tokenForm.lastIndex = end;
    const match = tokenForm.exec(text);
    if (!match) return { list, rest: text.slice(end).trim() };
    end = tokenForm.lastIndex;
    list.push({ text: match[1] ?? match[2] ?? match[3] ?? match[4], kind: match[1] ? 'number' : match[2] ? 'name' : match[3] ? 'string' : 'sign', end });
  }
}

function tokens(text: string): Token[] {
  const { list, rest } = scan(text);
  if (rest) fail('unexpected ' + JSON.stringify(rest[0]));
  return list;
}

function isName(token: Token | undefined, text = token?.text): boolean {
  return token?.kind === 'name' && token.text === text;
}

// The names from `at` on, separated by commas.
function nameList(list: Token[], at: number): string[] {
  const names = [list[at].text];
  while (list[at + 1]?.text === ',' && isName(list[at + 2])) names.push(list[at += 2].text);
  return names;
}

const namedKinds: Kind[] = ['event', 'output', 'signal', 'table', 'var', 'def', 'on'];

// The only place that decides what a line is called. Without a place, the tokens are an ID that someone wrote. `next` is the token after it.
function headingAt(list: Token[], at: number, place?: Place): Heading & { next: number } | undefined {
  const [first, second] = [list[at], list[at + 1]];
  if (first?.kind === 'string' && !place) return { kind: 'example', own: 'example ' + first.text, name: first.text, next: at + 1 };
  if (!isName(first)) return;
  const word = first.text;
  const plain = (kind: Kind) => ({ kind, own: word, name: word, next: at + 1 });
  if (place === 'row') return plain('row');
  if (word === 'example' && second?.kind === 'string') return { kind: 'example', own: 'example ' + second.text, name: second.text, next: at + 2 };
  if (word === 'every' && isName(second, 'mode')) return { kind: 'modes', own: 'every mode', name: 'every mode', block: 'every mode', next: at + 2 };
  if (word === 'when' && (place || /^\d+$/.test(second?.text ?? ''))) {
    if (place) return plain('when');
    return { kind: 'when', own: 'when ' + second.text, name: 'when ' + second.text, next: at + 2 };
  }
  if (word === 'mode' && isName(second) && second.text !== 'in') {
    const names = nameList(list, at + 1);
    const name = names.join(', ');
    return { kind: 'modes', own: 'mode ' + name, name, block: name, next: at + 2 * names.length };
  }
  const kind = namedKinds.find(kind => kind === word);
  if (kind && isName(second) && second.text !== 'in') return { kind, own: word + ' ' + second.text, name: second.text, block: kind === 'table' ? second.text : undefined, next: at + 2 };
  if (!place) {
    const names = nameList(list, at);
    return { kind: 'other', own: names.join(', '), name: names.join(', '), next: at + 2 * names.length - 1 };
  }
  if (kind) return plain(kind);
  if (word === 'order' && place === 'top') return plain('order');
  return plain(syntaxWords.has(word) ? 'other' : place === 'top' ? 'formula' : 'rule');
}

function headingOf(text: string, place: Place): Heading {
  const own = text.replace(/\s+/g, ' ');
  const { next, ...head } = headingAt(scan(text).list, 0, place) ?? { kind: 'other', own, name: own, next: 0 };
  return head;
}

function whereAt(list: Token[], at: number): { block: string; next: number } | undefined {
  if (isName(list[at], 'every') && isName(list[at + 1], 'mode')) return { block: 'every mode', next: at + 2 };
  const from = isName(list[at], 'mode') || isName(list[at], 'table') ? at + 1 : at;
  if (!isName(list[from])) return;
  const names = nameList(list, from);
  return { block: names.join(', '), next: from + 2 * names.length - 1 };
}

function isBlock({ head }: Node): boolean {
  return head?.block !== undefined;
}

function placeIn({ head }: Node): Place {
  return !head ? 'top' : head.kind === 'table' ? 'row' : 'rule';
}

// Unnamed `when` rules are numbered in each block.
function nameParts(block: Node) {
  let count = 0;
  for (const node of written(block)) {
    const head = headingOf(node.text, placeIn(block));
    const own = head.kind === 'when' ? 'when ' + ++count : head.own;
    node.head = head.kind === 'when' ? { ...head, own, name: own } : head;
  }
}

function identify(root: Node) {
  nameParts(root);
  written(root).filter(isBlock).forEach(nameParts);
}

// The units written in a line, after a number or a colon.
export function unitsIn(text: string): string[] {
  const { list } = scan(text);
  return list.flatMap(({ text, kind }, i) => {
    if (kind === 'number') return /[A-Za-z].*/.exec(text)?.[0] ?? [];
    if (text !== ':' || !isName(list[i + 1])) return [];
    return list[i + 1].text + (list[i + 2]?.text === '/' && isName(list[i + 3]) ? '/' + list[i + 3].text : '');
  });
}

function unit(text: string): Unit {
  const sides = text.split('/');
  for (const side of sides) if (!syntaxUnits.has(side)) fail('unknown unit: ' + text + '; units are ' + [...syntaxUnits.keys()].join(', ') + ' and one per another, such as cm/min');
  if (sides.length === 2 && syntaxUnits.get(sides[0])!.kind === syntaxUnits.get(sides[1])!.kind) fail(text + ' divides two units of one kind; write a number without a unit');
  return sides;
}

function reader(text: string) {
  const list = tokens(text);
  let at = 0;
  const peek = () => list[at]?.text;
  function accept(text: string): boolean {
    if (list[at]?.kind === 'string' || peek() !== text) return false;
    at++;
    return true;
  }
  function found(): string {
    return list[at] ? JSON.stringify(peek()) : 'the end of the line';
  }
  function expect(text: string) {
    if (!accept(text)) fail('expected ' + JSON.stringify(text) + ', found ' + found());
  }
  function name(): string {
    if (list[at]?.kind !== 'name') fail('expected a name, found ' + found());
    return list[at++].text;
  }
  function newName(): string {
    const result = name();
    if (syntaxWords.has(result)) fail(result + ' has a meaning of its own; choose another name');
    return result;
  }
  function names(read = name): string[] {
    const result = [read()];
    while (accept(',')) result.push(read());
    return result;
  }
  function number(): { value: number; unit: Unit } {
    if (list[at]?.kind !== 'number') fail('expected a number, found ' + found());
    const [, digits, text] = /^(\d+)(.*)$/.exec(list[at++].text)!;
    const value = Number(digits);
    if (!Number.isSafeInteger(value)) fail(digits + ' is larger than a 53-bit integer');
    if (peek() === '.') fail('numbers are whole; use a smaller unit, such as 1500ms for 1.5s');
    return { value, unit: text ? unit(text) : [] };
  }
  function signed(): { value: number; unit: Unit } {
    const negative = accept('-');
    const result = number();
    return negative ? { ...result, value: 0 - result.value } : result;
  }
  function end() {
    if (at < list.length) fail('unexpected ' + found());
  }

  function primary(): Expr {
    if (accept('-')) return { k: 'neg', a: primary() };
    if (accept('(')) {
      const result = expression();
      expect(')');
      return result;
    }
    if (list[at]?.kind === 'number') return { k: 'number', ...number() };
    const word = name();
    if (['if', 'else', 'and', 'or', 'not', 'for', 'in'].includes(word)) fail('unexpected ' + JSON.stringify(word));
    if (accept('.')) return { k: 'dot', base: { k: 'name', name: word }, name: name() };
    if (accept('[')) {
      const index = expression();
      expect(']');
      return { k: 'index', name: word, index };
    }
    if (!accept('(')) return { k: 'name', name: word };
    if (word !== 'any') return { k: 'call', name: word, args: arguments_() };
    const body = expression();
    expect('for');
    const local = newName();
    expect('in');
    const table = name();
    expect(')');
    return { k: 'any', body, local, table };
  }
  function arguments_(): Expr[] {
    const result: Expr[] = [];
    if (accept(')')) return result;
    do result.push(expression()); while (accept(','));
    expect(')');
    return result;
  }
  function chain(next: () => Expr, ops: string[]): Expr {
    let result = next();
    for (let op = peek(); op !== undefined && ops.includes(op) && accept(op); op = peek()) result = { k: 'binary', op, a: result, b: next() };
    return result;
  }
  function comparison(): Expr {
    const ops = ['==', '!=', '<', '<=', '>', '>='];
    const sum = () => chain(() => chain(primary, ['*']), ['+', '-']);
    const a = sum();
    const op = peek();
    if (op === '=') fail('use == to compare');
    if (op === '/' || op === '%') fail('there is no ' + op + '; multiply instead, or change the unit');
    if (op === undefined || !ops.includes(op)) return a;
    accept(op);
    const result: Expr = { k: 'binary', op, a, b: sum() };
    if (ops.includes(peek() ?? '')) fail('compare two values at a time, and join the comparisons with and');
    return result;
  }
  const negation = (): Expr => accept('not') ? { k: 'not', a: negation() } : comparison();
  function expression(): Expr {
    const a = chain(() => chain(negation, ['and']), ['or']);
    if (!accept('if')) return a;
    const test = chain(() => chain(negation, ['and']), ['or']);
    expect('else');
    return { k: 'choice', test, a, b: expression() };
  }
  return { peek, next: () => list[at++]?.text, accept, expect, name, newName, names, number, signed, end, expression, arguments: arguments_, kind: () => list[at]?.kind };
}

type Reader = ReturnType<typeof reader>;
type Report = (line: Node, work: () => void) => void;

function domain(read: Reader): Domain {
  const first = read.name();
  if (read.peek() === '/') {
    read.accept('/');
    return { name: first + '/' + read.name() };
  }
  if (read.peek() !== '|') return { name: first };
  const words = [first];
  while (read.accept('|')) words.push(read.name());
  return checkedWords(words);
}

function checkedWords(words: string[]): { words: string[] } {
  for (const word of words) if (syntaxWords.has(word)) fail(word + ' has a meaning of its own; choose another word');
  if (words.length < 2 || new Set(words).size !== words.length) fail('expected two or more different words, such as on|off');
  return { words };
}

function parseCell(text: string): Expr {
  const read = reader(text);
  const result = read.expression();
  read.end();
  return result;
}

// The statements after a colon, on the same line or on the lines below it.
function body(node: Node, read: Reader, report: Report): Statement[] {
  read.expect(':');
  const inline = read.peek() !== undefined;
  if (inline && written(node).length) fail('put the statements after the colon or on the lines below it, not both');
  if (!inline) {
    if (!written(node).length) fail('expected a statement after the colon');
    return statements(written(node), report);
  }
  if (['if', 'elif', 'else', 'for'].includes(read.peek()!)) fail('put ' + read.peek() + ' on a line of its own');
  return [simple(node, read)];
}

function simple(line: Node, read: Reader): Statement {
  if (read.accept('return')) {
    read.end();
    return { k: 'return', line };
  }
  if (read.accept('go')) {
    const mode = read.name();
    read.end();
    return { k: 'go', mode, line };
  }
  const name = read.name();
  if (read.accept('(')) {
    const args = read.arguments();
    read.end();
    return { k: 'call', name, args, line };
  }
  let index: Expr | undefined;
  if (read.accept('[')) {
    index = read.expression();
    read.expect(']');
  }
  if (!read.accept('=')) fail('expected a statement: NAME = value, NAME(...), go MODE, return, if or for');
  const value = read.expression();
  read.end();
  return { k: 'set', name, index, value, line };
}

function statements(nodes: Node[], report: Report): Statement[] {
  const result: Statement[] = [];
  let last: (Statement & { k: 'if' }) | undefined;
  for (const node of nodes) {
    report(node, () => {
      const read = reader(node.text);
      if (read.accept('if')) {
        last = { k: 'if', test: read.expression(), then: body(node, read, report), else: [], line: node };
        result.push(last);
        return;
      }
      if (read.peek() === 'elif' || read.peek() === 'else') {
        if (!last) fail(read.peek() + ' needs an if before it');
        if (read.accept('else')) {
          last.else = body(node, read, report);
          last = undefined;
          return;
        }
        read.accept('elif');
        const next: Statement & { k: 'if' } = { k: 'if', test: read.expression(), then: body(node, read, report), else: [], line: node };
        last.else = [next];
        last = next;
        return;
      }
      last = undefined;
      if (read.accept('for')) {
        const local = read.newName();
        read.expect('in');
        const table = read.name();
        result.push({ k: 'for', local, table, body: body(node, read, report), line: node });
        return;
      }
      if (written(node).length) fail('nothing may be indented below this statement');
      result.push(simple(node, read));
    });
  }
  return result;
}

function leaf(node: Node, read: Reader) {
  read.end();
  if (written(node).length) fail('nothing may be indented below this part');
}

function parseRule(node: Node, report: Report): Rule {
  const read = reader(node.text);
  const { kind } = node.head!;
  if (kind === 'on') {
    read.expect('on');
    const event = read.name();
    let param: string | undefined;
    if (read.accept('(')) {
      param = read.newName();
      read.expect(')');
    }
    return { k: 'on', event, param, body: body(node, read, report) };
  }
  let name: string | undefined;
  if (kind !== 'when') {
    if (read.peek() === 'every') fail('every needs a name, and a place in order: NAME: every TIME: ...');
    if (read.kind() !== 'name') fail('expected a rule: on EVENT, when CONDITION, or NAME: when CONDITION or every TIME');
    name = read.newName();
    read.expect(':');
    if (read.accept('every')) return { k: 'every', name, time: read.expression(), body: body(node, read, report) };
  }
  if (!read.accept('when')) fail('expected when or every after the name of a rule');
  const test = read.expression();
  const time = read.accept('for') ? read.expression() : undefined;
  if (time && !name) fail('a rule that uses time needs a name: NAME: when CONDITION for TIME');
  return { k: 'when', name, test, time, body: body(node, read, report) };
}

function parseExample(node: Node, report: Report): Item {
  const lines: Line[] = [];
  const read = reader(node.text);
  read.expect('example');
  const name = read.kind() === 'string' && read.next() !== '""';
  if (!name || !read.accept(':') || read.peek() !== undefined) fail('expected example "NAME": with the lines below it');
  if (!written(node).length) fail('expected lines such as 60s level 120 -> valve open');
  for (const line of written(node)) {
    report(line, () => {
      if (written(line).length) fail('nothing may be indented below this line');
      const [input, outputs, ...more] = line.text.split('->').map(text => text.trim());
      if (more.length || outputs === '') fail('expected TIME EVENT VALUE -> OUTPUT, OUTPUT');
      const [time, event, value, ...extra] = input.split(/[ \t]+/);
      const read = reader(time);
      const { value: count, unit } = read.number();
      read.end();
      const size = unit.length === 1 ? syntaxUnits.get(unit[0])! : undefined;
      if (size?.kind !== 'time') fail('start the line with a time from the start, such as 60s');
      if (extra.length) fail('an event has at most one value');
      lines.push({ time: count * size.size, event, value, outputs: outputs?.split(/\s*,\s*/).map(text => text.replace(/\s+/g, ' ')) ?? [], line });
    });
  }
  return { k: 'example', lines };
}

// Two or more spaces separate the cells of a table, and so does every tab.
function cellsOf(text: string): string[] {
  return text ? text.split(/[ \t]*\t[ \t]*| {2,}/) : [];
}

function parseTop(node: Node, report: Report): Item {
  const { text } = node;
  const { kind } = node.head!;
  if (kind === 'example') return parseExample(node, report);
  if (kind === 'table') {
    const [, name, colon] = scan(text).list;
    if (colon?.text !== ':') fail('expected table NAME: with the names of the columns after it');
    const columns = cellsOf(text.slice(colon.end).trim());
    for (const column of [name.text, ...columns]) if (!/^[A-Za-z_]\w*$/.test(column) || syntaxWords.has(column)) fail('not a name for a table or column: ' + column + '; separate columns with two or more spaces');
    if (new Set(columns).size !== columns.length) fail('two columns have the same name');
    if (syntaxUnits.has(name.text) || name.text === 'count') fail(name.text + ' is a unit; choose another name');
    if (!written(node).length) fail('expected at least one row');
    return { k: 'table', name: name.text, columns };
  }
  const read = reader(text);
  if (kind === 'event') {
    read.expect('event');
    const name = read.newName();
    if (!read.accept('(')) {
      leaf(node, read);
      return { k: 'event', name };
    }
    let values: Domain | { lo: number; hi: number; unit: Unit };
    if (read.kind() === 'name') values = domain(read);
    else {
      const lo = read.signed();
      read.expect('..');
      const hi = read.signed();
      if (lo.unit.length && lo.unit.join('/') !== hi.unit.join('/')) fail('write the unit once, after the second number');
      if (lo.value > hi.value) fail('the first number of a range is the smaller one');
      values = { lo: lo.value, hi: hi.value, unit: hi.unit };
    }
    read.expect(')');
    leaf(node, read);
    return { k: 'event', name, domain: values };
  }
  if (kind === 'output') {
    read.expect('output');
    const name = read.newName();
    const domains: Domain[] = [];
    if (read.accept('(')) {
      do domains.push(domain(read)); while (read.accept(','));
      read.expect(')');
    }
    leaf(node, read);
    return { k: 'output', name, domains };
  }
  if (kind === 'signal') {
    read.expect('signal');
    if (read.accept('mode')) {
      leaf(node, read);
      return { k: 'signal', name: 'mode', words: [], first: '' };
    }
    const name = read.newName();
    let table: string | undefined;
    if (read.accept('[')) {
      table = read.name();
      read.expect(']');
    }
    read.expect(':');
    const words = domain(read);
    if (!('words' in words)) fail('a signal has words, such as on|off');
    read.expect('=');
    const first = read.name();
    if (!words.words.includes(first)) fail(first + ' is not one of ' + words.words.join('|'));
    leaf(node, read);
    return { k: 'signal', name, table, words: words.words, first };
  }
  if (kind === 'var') {
    read.expect('var');
    const name = read.newName();
    let values: Domain | undefined;
    let unknown = false;
    if (read.accept(':')) {
      values = domain(read);
      if (read.accept('or')) {
        read.expect('unknown');
        unknown = true;
      }
    }
    read.expect('=');
    const value = read.expression();
    leaf(node, read);
    return { k: 'var', name, domain: values, unknown, value };
  }
  if (kind === 'def') {
    read.expect('def');
    const name = read.newName();
    read.expect('(');
    const params = read.peek() === ')' ? [] : read.names(read.newName);
    read.expect(')');
    if (new Set(params).size !== params.length) fail('two values have the same name');
    return { k: 'def', name, params, body: body(node, read, report) };
  }
  if (kind === 'order') {
    read.expect('order');
    read.expect(':');
    const names = read.names();
    leaf(node, read);
    return { k: 'order', names };
  }
  if (kind === 'on') {
    read.expect('on');
    if (!read.accept('start')) fail('put the rule of an event in every mode or in a mode');
    return { k: 'start', body: body(node, read, report) };
  }
  if (kind === 'modes') {
    const every = read.accept('every');
    read.expect('mode');
    const names = every ? [] : read.names(read.newName);
    if (new Set(names).size !== names.length) fail('a mode is named twice');
    const colon = read.accept(':');
    read.end();
    if (colon !== written(node).length > 0) fail(colon ? 'expected rules below the colon; without rules, leave out the colon' : 'expected a colon before the rules');
    if (every && !colon) fail('expected a colon and rules');
    return { k: 'modes', names };
  }
  if (kind !== 'formula') fail('expected NAME = value, var, event, output, signal, table, def, order, on start, every mode, mode or example, found ' + JSON.stringify(read.peek()));
  const name = read.newName();
  if (read.peek() === ':') fail('put a named rule in every mode or in a mode');
  read.expect('=');
  const value = read.expression();
  leaf(node, read);
  return { k: 'formula', name, value };
}

function parseRow(node: Node, columns: string[]): Item {
  const [name, ...cells] = cellsOf(node.text);
  if (!/^[A-Za-z_]\w*$/.test(name)) fail('expected the name of a row, found ' + JSON.stringify(name));
  if (syntaxWords.has(name)) fail(name + ' has a meaning of its own; choose another name');
  if (cells.length !== columns.length) fail('expected ' + columns.length + ' columns (' + columns.join(', ') + '), found ' + cells.length + '; separate them with two or more spaces');
  if (written(node).length) fail('nothing may be indented below a row');
  return { k: 'row', name, cells: cells.map(parseCell) };
}

export function parseProgram(root: Node): Part[] {
  identify(root);
  const problems: (Problem & { source: string })[] = [];
  const parts: Part[] = [];
  const read = new Set<Node>();
  function add(node: Node, list: Node, where: string, parse: (node: Node, report: Report) => Item) {
    const id = where ? node.head!.own + ' in ' + where : node.head!.own;
    const report: Report = (line, work) => {
      read.add(line);
      try {
        work();
      } catch (error) {
        problems.push({ id, problem: reasonOf(error), source: line.text });
      }
    };
    report(node, () => {
      if (parts.some(part => part.id === id)) fail('there are two parts with this ID');
      const before = list.kids.slice(0, list.kids.indexOf(node));
      const above = before.slice(before.findLastIndex(({ text }) => text) + 1).filter(isComment).map(({ raw }) => raw.trim()).join('\n');
      parts.push({ ...node.head!, id, where, node, above, item: parse(node, report) });
    });
  }
  for (const node of written(root)) {
    add(node, root, '', parseTop);
    if (!isBlock(node)) continue;
    const block = parts.at(-1);
    if (block?.node !== node) continue;
    const { item } = block;
    for (const kid of written(node)) add(kid, node, node.head!.block!, (line, report) => item.k === 'table' ? parseRow(line, item.columns) : parseRule(line, report));
  }
  // Every written line must have become a part or a statement, so that no line is passed over in silence.
  const unread = (node: Node, id: string) => {
    for (const kid of written(node)) {
      if (!read.has(kid)) problems.push({ id: id || kid.head!.own, problem: 'nothing reads this line', source: kid.text });
      else unread(kid, id || kid.head!.own);
    }
  };
  if (!problems.length) unread(root, '');
  if (problems.length) throw new Problems(problems);
  return parts;
}

// `id` is an ID or only its name. WHERE can be left out if the name is the only one.
export function findPart(parts: Part[], id: string): Part {
  const near = findParts(parts, id);
  if (near.length === 1) return near[0];
  throw Error(id + ' can be ' + near.map(part => part.id).join(', ') + '; write the whole ID');
}

// Every part that an ID or the name alone can mean.
export function findParts(parts: Part[], id: string): Part[] {
  const { list, rest } = scan(id);
  const head = headingAt(list, 0);
  const where = head && isName(list[head.next], 'in') ? whereAt(list, head.next + 1) : undefined;
  if (!head || rest || (where ?? head).next !== list.length) throw Error(id + ' does not exist');
  const { own } = head;
  const exact = parts.find(part => part.own === own && part.where === (where?.block ?? ''));
  if (exact) return [exact];
  let near = parts.filter(part => (part.own === own || part.name === own) && (!where || part.where === where.block));
  if (!where && near.some(part => !part.where)) near = near.filter(part => !part.where);
  if (!near.length) throw Error(id + ' does not exist');
  return near;
}

// The marks `# chosen: reason`. A comment on a line of its own belongs to the part below it.
export function chosenNotes(root: Node, parts: Part[]): { id: string; source: string; chosen: string }[] {
  const ids = new Map(parts.map(({ node, id }) => [node, id]));
  function visit(node: Node, id: string): { id: string; source: string; chosen: string }[] {
    return node.kids.flatMap((kid, i) => {
      const below = kid.text ? kid : node.kids.slice(i).find(({ text }) => text);
      const owner = (below && ids.get(below)) ?? id;
      const reason = /^\s*chosen\s*:\s*(.*\S)/.exec(kid.raw.slice(comment(kid.raw) + 1));
      return [...(reason ? [{ id: owner, source: kid.text, chosen: reason[1] }] : []), ...visit(kid, owner)];
    });
  }
  return visit(root, '');
}

// The comments below the last part of a block, which belong to the block itself.
export function endingOf({ node }: Part): string {
  return node.kids.slice(node.kids.findLastIndex(({ text }) => text) + 1).map(({ raw }) => raw.trim()).join('\n').trim();
}

export function headerOf({ node, item }: Part): string {
  return item.k === 'table' || item.k === 'modes' ? node.raw.trim() : sourceOf(node);
}

type Edit = { verb: string; id?: string; where?: string; table: boolean; end: number };

// `end` is where the text after the colon begins.
function readEdit(text: string): Edit | undefined {
  const { list, rest } = scan(text);
  const verb = list[0]?.text;
  let at = 1;
  const accept = (word: string) => list[at]?.kind !== 'string' && list[at]?.text === word && Boolean(++at);
  const edit: Edit = { verb, table: false, end: text.length };
  function id(): boolean {
    const head = headingAt(list, at);
    if (head) [edit.id, at] = [head.own, head.next];
    return Boolean(head);
  }
  function where(): boolean {
    if (!accept('in')) return true;
    const found = whereAt(list, at);
    if (found) [edit.where, edit.table, at] = [found.block, isName(list[at], 'table'), found.next];
    return Boolean(found);
  }
  let complete = false;
  if (verb === 'add') complete = where() && (!accept('after') || id());
  else if (verb === 'set') complete = (isName(list[at], 'in') || list[at]?.text === ':' || id()) && where();
  else if (verb === 'append') complete = accept('to') && id() && where();
  else if (verb === 'remove') return id() && where() && at === list.length && !rest ? edit : undefined;
  if (!complete || !accept(':')) return;
  return { ...edit, end: list[at - 1].end };
}

function shifted(node: Node, by: number): Node {
  const raw = node.raw.trim() ? ' '.repeat(Math.max(0, node.indent + by)) + node.raw.trimStart() : node.raw;
  return { ...node, raw, indent: node.indent + by, kids: node.kids.map(kid => shifted(kid, by)) };
}

// Changes only the lines of the named parts. The numbers of unnamed rules stay as they were before the edit.
// `origins` receives, for the new ID of every unnamed rule, the ID it had before, or undefined if it is new.
export function editSource(source: string, changes: string, origins = new Map<string, string | undefined>()): string {
  const root = readTree(source);
  identify(root);
  const ending = source.includes('\r\n') ? '\r' : '';

  function select(list: Node, wanted: string, where: string): Node {
    const nodes = written(list).filter(({ head }) => head);
    const exact = nodes.filter(({ head }) => head!.own === wanted);
    const near = exact.length ? exact : nodes.filter(({ head }) => head!.name === wanted);
    if (near.length === 1) return near[0];
    if (near.length) fail(wanted + ' can be ' + near.map(({ head }) => head!.own).join(', ') + where + '; write the whole ID');
    const elsewhere = written(root).filter(node => isBlock(node) && node !== list && written(node).some(({ head }) => head?.own === wanted || head?.name === wanted));
    fail(wanted + ' does not exist' + (where || ' at the top level') + (elsewhere.length ? '; it is in ' + elsewhere.map(({ head }) => head!.block).join(' and in ') : ''));
  }
  function block({ where, table, verb }: Edit): { list: Node; note: string } {
    if (where === undefined) return { list: root, note: '' };
    const note = ' in ' + where;
    const found = written(root).find(({ head }) => head?.block === where);
    if (found) return { list: found, note };
    if (verb !== 'add' || table) fail('there is no block ' + where);
    const list = readNode((where === 'every mode' ? where : 'mode ' + where) + ending);
    list.head = headingOf(list.text, 'top');
    insert(root, written(root).length, [readNode(ending), list]);
    return { list, note };
  }
  // The position counts the written lines, so a comment below the last part stays below what is added.
  function insert(list: Node, position: number, nodes: Node[]) {
    const lines = written(list);
    const index = position === 0 ? 0 : list.kids.indexOf(lines[position - 1]) + 1;
    list.kids.splice(index, 0, ...nodes);
    if (list !== root && isBlock(list) && !list.text.includes(':')) mark(list, list.text + ':');
  }
  function mark(node: Node, text: string) {
    node.raw = node.raw.slice(0, node.indent) + text + node.raw.slice(node.indent + node.text.length);
    node.text = text;
  }
  function indentOf(list: Node): number {
    return list === root ? 0 : written(list)[0]?.indent ?? list.indent + 2;
  }
  // The parts or statements after the colon of an edit, indented for their new place.
  function given(node: Node, end: number, indent: number): Node[] {
    const line = node.raw.slice(node.indent + end);
    const first = readNode(line);
    if (!first.text) {
      if (!written(node).length) fail('expected a part or statement after the colon' + (isComment(first) || node.kids.some(isComment) ? '; a comment alone cannot be added' : ''));
      const note = line.trim() ? [{ ...readNode(' '.repeat(indent) + line.trim()), indent }] : [];
      const by = indent - written(node)[0].indent;
      return [...note, ...node.kids.map(kid => shifted(kid, isComment(kid) ? indent - kid.indent : by))].map(finish);
    }
    const raw = ' '.repeat(indent) + line.trimStart();
    return [finish({ raw, text: first.text, indent, kids: node.kids.map(kid => shifted(kid, indent - node.indent)) })];
  }
  // The name of a named rule or of `order` can stand only before the colon of an edit, as in `set order: late, soon`.
  function whole(node: Node, end: number, { head }: Node, list: Node): Node {
    const { kind, own } = head!;
    const at = node.indent + end;
    const rest = node.raw.slice(at).trimStart();
    if ((kind !== 'order' && kind !== 'rule') || !readNode(rest).text || headingOf(rest, placeIn(list)).own === own) return node;
    return { ...node, raw: node.raw.slice(0, at) + ' ' + own + ': ' + rest };
  }
  // As `given`. A comment after the last part goes below it, or it would belong to whatever follows in the file.
  function givenParts(node: Node, end: number, list: Node): Node[] {
    const nodes = given(node, end, indentOf(list));
    const last = nodes.findLast(({ text }) => text)!;
    const rest = nodes.splice(nodes.indexOf(last) + 1);
    const indent = written(last)[0]?.indent ?? last.indent + 2;
    last.kids.push(...rest.map(line => shifted(line, indent - line.indent)));
    return nodes;
  }
  function finish(node: Node): Node {
    return { ...node, raw: node.raw.replace(/\s+$/, '') + ending, kids: node.kids.map(finish) };
  }
  // Names the parts that an edit brings, and those inside a block among them.
  function named(nodes: Node[], list: Node): Node[] {
    const parts = nodes.filter(({ text }) => text);
    for (const part of parts) {
      part.head = headingOf(part.text, placeIn(list));
      if (list === root && isBlock(part)) nameParts(part);
    }
    return parts;
  }

  function apply(node: Node) {
    const edit = readEdit(node.text);
    if (!edit) fail('expected add in WHERE after ID: PART, set in WHERE: PART, append to ID in WHERE: STATEMENT or remove ID in WHERE');
    const { verb, id, end } = edit;
    const { list, note } = block(edit);
    if (verb === 'add') {
      const nodes = givenParts(node, end, list);
      const parts = named(nodes, list);
      const taken = new Set(written(list).map(({ head }) => head?.own));
      for (const part of parts) {
        const { kind, own } = part.head!;
        if (kind === 'when') {
          part.head = undefined;
          continue;
        }
        if (taken.has(own)) fail(own + note + ' already exists; use set to replace it');
        taken.add(own);
      }
      insert(list, id ? written(list).indexOf(select(list, id, note)) + 1 : written(list).length, nodes);
    } else if (verb === 'set') {
      const byNumber = id?.startsWith('when ');
      const target = id && !byNumber ? select(list, id, note) : undefined;
      const nodes = givenParts(target ? whole(node, end, target, list) : node, end, list);
      const parts = named(nodes, list);
      if (byNumber && (parts.length !== 1 || parts[0].head!.kind !== 'when')) fail('expected one unnamed when rule after set ' + id + note + ':');
      if (target && (parts.length !== 1 || parts[0].head!.own !== target.head!.own)) fail('expected all of ' + target.head!.own + ' after set ' + id + note + ':, and nothing else');
      const old = parts.map(({ head }) => {
        if (!byNumber && head!.kind === 'when') fail('an unnamed rule needs its number: set when 1 in WHERE: when ...');
        return select(list, byNumber ? id! : head!.own, note);
      });
      let from = 0;
      for (const [i, part] of parts.entries()) {
        const end = i === parts.length - 1 ? nodes.length : nodes.indexOf(part) + 1;
        part.head = old[i].head;
        list.kids.splice(list.kids.indexOf(old[i]), 1, ...nodes.slice(from, end));
        from = end;
      }
    } else if (verb === 'append') {
      const target = select(list, id!, note);
      const { kind, own } = target.head!;
      if (kind !== 'def' && kind !== 'on') fail(own + ' takes no statements; append works on a function or an on rule');
      open(target);
      const indent = indentOf(target);
      // After a comment at the end of the target, so that it stays below its statement.
      target.kids.splice(target.kids.findLastIndex(({ raw }) => raw.trim()) + 1, 0, ...given(node, end, indent));
    } else {
      if (written(node).length) fail('nothing may be indented below remove');
      if (node.kids.some(isComment) || node.raw.slice(comment(node.raw)).trim()) fail('remove has no place for a comment; leave it out, or add it with set to a part that stays');
      list.kids.splice(list.kids.indexOf(select(list, id!, note)), 1);
      if (list.head?.kind === 'modes' && list.head.block !== 'every mode' && !written(list).length) mark(list, list.text.replace(/\s*:$/, ''));
    }
  }
  // Moves a statement that follows the colon to a line of its own.
  function open(target: Node) {
    const header = target.text.slice(0, scan(target.text).list.find(({ text }) => text === ':')?.end ?? 0);
    if (!header || header === target.text) return;
    const rest = target.raw.slice(target.indent + header.length).trimStart();
    const indent = target.indent + 2;
    target.kids.unshift({ ...readNode(' '.repeat(indent) + rest), indent });
    target.raw = target.raw.slice(0, target.indent) + header + ending;
    target.text = header;
  }

  const problems: (Problem & { source: string })[] = [];
  const script = readTree(changes.replaceAll('\r\n', '\n'));
  const list = written(script);
  if (!list.length) throw Error('edit: expected at least one change');
  for (const [i, node] of script.kids.entries()) {
    if (isComment(node)) problems.push({ id: 'line ' + script.kids.slice(0, i + 1).flatMap(rawLines).length, problem: 'this comment belongs to no change; indent it below one to save it, or leave it out', source: node.raw.trim() });
  }
  for (const [i, node] of list.entries()) {
    try {
      apply(node);
    } catch (error) {
      problems.push({ id: 'edit ' + (i + 1), problem: reasonOf(error), source: node.text });
    }
  }
  if (problems.length) throw new Problems(problems);
  for (const block of written(root).filter(isBlock)) {
    const rules = written(block).filter(({ head }) => !head || head.kind === 'when');
    const where = ' in ' + block.head!.block;
    for (const [i, { head }] of rules.entries()) origins.set('when ' + (i + 1) + where, head && head.own + where);
  }
  const lines = root.kids.flatMap(rawLines);
  // The last line of a file has no line end, so it needs one when it moves up, and gives it up when it becomes the last.
  if (ending && !source.endsWith('\n')) {
    const last = source.slice(source.lastIndexOf('\n') + 1);
    return lines.map((line, i) => i === lines.length - 1 ? line.replace(/\r$/, '') : line === last ? line + ending : line).join('\n');
  }
  return lines.join('\n');
}
