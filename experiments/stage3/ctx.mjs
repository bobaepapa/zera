#!/usr/bin/env node
// find and context for a TypeScript project, modelled on the Zera commands of the same names.
import { createRequire } from 'node:module';
import { basename, dirname, relative, resolve } from 'node:path';
const ts = createRequire(import.meta.url)('typescript');

const usage = `Usage: ctx find word... | ctx context id
find     print the parts of the source that match every word. A word matches the name of a file or class,
         text inside the name of a part in any case, the exact name of anything the part refers to,
         or the exact text of a string in it. Start here if you do not know an ID.
context  print one part with its source, the definitions it uses, and the IDs of the parts that use it (usedBy)
         or are reached from those (affects). Links made only through text, such as event names, setting keys
         and topics, are not followed; find a string with find.
A part is a function, class, class member, type, type member or top-level constant.
Its ID is FILE:NAME or FILE:NAME.MEMBER; the file may be left out if the name is unique.`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'help' || command === '--help') { console.log(usage); process.exit(0); }
if (!(command === 'find' && args.length) && !(command === 'context' && args.length === 1)) fail(usage);

const config = ts.findConfigFile(process.cwd(), ts.sys.fileExists, 'tsconfig.json') ?? fail('No tsconfig.json found');
const root = dirname(config);
const parsed = ts.parseJsonConfigFileContent(ts.readConfigFile(config, ts.sys.readFile).config, ts.sys, root);
const program = ts.createProgram(parsed.fileNames, { ...parsed.options, noEmit: true });
const checker = program.getTypeChecker();
const sources = program.getSourceFiles().filter(f => !f.fileName.includes('/node_modules/') && !f.fileName.endsWith('.json')
  && resolve(f.fileName).startsWith(root + '/'));

const parts = new Map();    // id -> { id, file, path, node, unit }
const owners = new Map();   // declaration node -> id
const typeLike = node => ts.isInterfaceDeclaration(node) || ts.isTypeLiteralNode(node);

function add(file, path, node, unit) {
  const base = file + ':' + path.join('.');
  let id = base;
  for (let n = 2; parts.has(id); n++) id = base + '#' + n;
  parts.set(id, { id, file, path, node, unit });
  owners.set(node, id);
  return id;
}

function memberName(node) {
  if (ts.isConstructorDeclaration(node)) return 'constructor';
  return node.name && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) || ts.isPrivateIdentifier(node.name)) ? node.name.text : undefined;
}

function typeMembers(file, path, node) {
  if (!node) return;
  if (typeLike(node)) {
    for (const member of node.members) {
      const name = memberName(member);
      if (name === undefined) continue;
      add(file, [...path, name], member, false);
      typeMembers(file, [...path, name], member.type);
    }
  } else ts.forEachChild(node, child => {
    if (ts.isTypeNode(child)) typeMembers(file, path, child);
  });
}

function collect(file, path, statements) {
  for (const node of statements) {
    if (ts.isVariableStatement(node)) {
      for (const item of node.declarationList.declarations) {
        if (!ts.isIdentifier(item.name)) continue;
        add(file, [...path, item.name.text], item, true);
      }
    } else if (ts.isModuleDeclaration(node)) {
      const inner = node.flags & ts.NodeFlags.GlobalAugmentation ? path : [...path, node.name.text];
      if (node.body && ts.isModuleBlock(node.body)) collect(file, inner, node.body.statements);
    } else if (ts.isClassDeclaration(node)) {
      const name = [...path, node.name?.text ?? 'default'];
      add(file, name, node, false);
      for (const member of node.members) {
        const key = memberName(member);
        if (key !== undefined) add(file, [...name, key], member, true);
        if (ts.isConstructorDeclaration(member)) {
          for (const p of member.parameters) if (ts.isParameterPropertyDeclaration(p, member)) add(file, [...name, p.name.text], p, false);
        }
      }
    } else if (ts.isFunctionDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isEnumDeclaration(node)) {
      const name = [...path, node.name?.text ?? 'default'];
      add(file, name, node, true);
      if (ts.isInterfaceDeclaration(node)) typeMembers(file, name, node);
      else if (ts.isTypeAliasDeclaration(node)) typeMembers(file, name, node.type);
    } else if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node) && !ts.isExportAssignment(node)) {
      add(file, [...path, '(top level)'], node, true);
    }
  }
}
for (const source of sources) collect(relative(root, source.fileName), [], source.statements);

function ownerOf(node) {
  for (let n = node; n; n = n.parent) if (owners.has(n)) return owners.get(n);
}

const edges = new Map();    // from -> Set of ids
const back = new Map();     // to -> Set of ids
const names = new Map();    // unit id -> identifiers and strings used in it
function link(from, to) {
  if (from === to) return;
  if (!edges.has(from)) edges.set(from, new Set());
  if (!back.has(to)) back.set(to, new Set());
  edges.get(from).add(to);
  back.get(to).add(from);
}

function targets(node) {
  let symbol = ts.isShorthandPropertyAssignment(node.parent) ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
  const found = [];
  const visit = s => {
    if (!s) return;
    if (s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
    for (const declaration of s.declarations ?? []) {
      const id = owners.get(declaration);
      if (id) found.push(id);
    }
  };
  // A union has no single member, so look the name up in each of its types.
  const member = (type, name) => {
    if (!type) return;
    const types = type.isUnion() ? type.types : [type];
    for (const item of types) visit(checker.getPropertyOfType(checker.getNonNullableType(item), name));
  };
  visit(symbol);
  // A key in an object literal or a destructuring pattern also refers to the member of the expected type.
  const parent = node.parent;
  if ((ts.isPropertyAssignment(parent) || ts.isShorthandPropertyAssignment(parent)) && parent.name === node) {
    member(checker.getContextualType(parent.parent), node.text);
  } else if (ts.isBindingElement(parent) && (parent.propertyName ?? parent.name) === node && ts.isObjectBindingPattern(parent.parent)) {
    member(checker.getTypeAtLocation(parent.parent), node.text);
  }
  return found;
}

function walk(node) {
  if (ts.isImportDeclaration(node)) return;
  const text = ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLike(node) ? node.text
    : ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) ? node.text : undefined;
  if (text !== undefined) {
    const from = ownerOf(node);
    if (from) {
      if (!names.has(from)) names.set(from, new Set());
      names.get(from).add(text);
      const linked = ts.isIdentifier(node) || ts.isPrivateIdentifier(node)
        || (ts.isStringLiteralLike(node) && (ts.isElementAccessExpression(node.parent) || ts.isIndexedAccessTypeNode(node.parent.parent)));
      if (linked) for (const to of targets(node)) link(from, to);
    }
  }
  ts.forEachChild(node, walk);
}
sources.forEach(walk);

// A call to a base method can run an override, so each uses the other.
for (const { node } of parts.values()) {
  if (!ts.isClassDeclaration(node)) continue;
  const bases = (node.heritageClauses ?? []).flatMap(clause => clause.types.map(type => checker.getTypeAtLocation(type)));
  for (const item of node.members) {
    const name = memberName(item);
    if (name === undefined || name === 'constructor' || !owners.has(item)) continue;
    for (const base of bases) for (const declaration of checker.getPropertyOfType(base, name)?.declarations ?? []) {
      const other = owners.get(declaration);
      if (other) { link(owners.get(item), other); link(other, owners.get(item)); }
    }
  }
}

const outer = node => ts.isVariableDeclaration(node) ? node.parent.parent : node;
const source = part => part.node.getSourceFile();
const lineOf = (part, position) => source(part).getLineAndCharacterOfPosition(position).line + 1;
const range = part => `${part.file}:${lineOf(part, outer(part.node).getStart())}-${lineOf(part, part.node.getEnd())}`;
const code = part => source(part).text.slice(source(part).getPositionOfLineAndCharacter(lineOf(part, outer(part.node).getStart()) - 1, 0), outer(part.node).getEnd());
function brief(part, lines) {
  const text = code(part);
  const all = text.split('\n');
  if (all.length <= lines) return text;
  if (ts.isClassDeclaration(part.node)) return all[0] + ' ... }  // members: ' + part.node.members.map(memberName).filter(Boolean).join(', ');
  const body = part.node.body;
  const head = body && !ts.isModuleBlock(body) ? source(part).text.slice(outer(part.node).getStart(), body.getStart()).trimEnd() : all.slice(0, 3).join('\n');
  return head + ` ...  // ${all.length} lines`;
}
const inside = (id, other) => id === other || other.startsWith(id + '.');
const print = (part, lines) => `## ${part.id}  (${range(part).split(':')[1]})\n${brief(part, lines)}`;

if (command === 'find') {
  const words = args.flatMap(arg => arg.split(/\s+/)).filter(Boolean);
  if (!words.length) fail('find: expected at least one word');
  const has = (part, word) => {
    const name = part.path.at(-1).toLowerCase();
    const lower = word.toLowerCase();
    if ((/[.:/]/.test(word) ? part.id.toLowerCase() : name).includes(lower)) return true;
    if (basename(part.file).replace(/(\.d)?\.ts$/, '') === word || part.path.slice(0, -1).includes(word)) return true;
    if (!part.unit) return false;
    return [...names].some(([id, used]) => inside(part.id, id) && used.has(word));
  };
  const hits = [...parts.values()].filter(part => words.every(word => has(part, word)));
  if (hits.length > 20) {
    console.log(`${hits.length} parts match. Add another word to narrow the search.`);
    console.log(hits.slice(0, 200).map(part => part.id).join('\n') + (hits.length > 200 ? '\n...' : ''));
  } else console.log(hits.length ? hits.map(part => print(part, 8)).join('\n\n') : '0 parts match.');
} else {
  const [id] = args;
  const exact = parts.get(id);
  const found = exact ? [exact] : [...parts.values()].filter(part => part.path.join('.') === id || part.id.endsWith('/' + id)
    || part.path.join('.').endsWith('.' + id));
  if (!found.length) fail(id + ' does not exist. Search with: ctx find word...');
  if (found.length > 1) fail(id + ' is not unique:\n' + found.map(part => part.id).join('\n'));
  const part = found[0];
  const collectFrom = map => {
    const result = new Set();
    for (const [key, values] of map) if (inside(part.id, key)) for (const value of values) if (!inside(part.id, value)) result.add(value);
    return result;
  };
  const uses = collectFrom(edges);
  const usedBy = collectFrom(back);
  const reached = new Set(usedBy);
  for (const item of reached) for (const next of back.get(item) ?? []) if (!inside(part.id, next)) reached.add(next);
  const affects = [...reached].filter(item => !usedBy.has(item));
  const out = [`# ${part.id}  (${range(part)})`, ts.isClassDeclaration(part.node) ? brief(part, 40) : code(part)];
  if (uses.size) out.push('\n# uses', ...[...uses].map(item => print(parts.get(item), 6)));
  out.push('\n# usedBy' + (usedBy.size ? '' : ': none found'), ...[...usedBy].map(item => `${item}  (${range(parts.get(item)).split(':')[1]})`));
  if (affects.length) out.push(`\n# affects${affects.length > 40 ? ` (first 40 of ${affects.length})` : ''}`, ...affects.slice(0, 40));
  console.log(out.join('\n'));
}
