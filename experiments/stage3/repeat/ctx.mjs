#!/usr/bin/env node
// find and context for a TypeScript project, modelled on the Zera commands of the same names.
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
const ts = createRequire(import.meta.url)('typescript');

const usage = `Usage: ctx find word... | ctx context id... [--show word...]
find     print where every word occurs together: the parts of the source that match, with the matching lines, and
         matching JSON keys. A word matches the name of a file or class, text inside the name of a part in any case,
         the exact name of anything the part refers to, or the exact text of a string in it.
         Start here if you do not know an ID.
context  print each part with its source, the declarations it uses, the parts that use it (usedBy) or are reached
         from those (affects), and sameText: other places linked only by text, such as event names, setting keys,
         lists of names and JSON schema entries. Give all the IDs you need in one command; shared declarations are
         printed once. A class is printed as a list of its members.
--show   a part larger than 4 KB is folded, with the line numbers of the folded code. The lines that contain these
         words, in any case, are kept open.
Output above about 20 KB may be cut off, so do not join many commands into one.
A part is a function, class, class member, type, type member or top-level constant.
Its ID is FILE:NAME or FILE:NAME.MEMBER; the file may be left out if the name is unique.`;

function fail(message) {
  console.error(message);
  process.exit(2);
}

const [command, ...rest] = process.argv.slice(2);
const split = rest.indexOf('--show');
const args = split < 0 ? rest : rest.slice(0, split);
const shown = split < 0 ? [] : rest.slice(split + 1).flatMap(word => word.toLowerCase().split(/\s+/)).filter(Boolean);
if (command === 'help' || command === '--help') { console.log(usage); process.exit(0); }
if (!['find', 'context'].includes(command) || !args.length) fail(usage);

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
const names = new Map();    // id -> identifiers and strings used in it
const strings = new Map();  // id -> strings used in it
const properties = new Map(); // id -> property names used in it
const note = (map, id, text) => { if (!map.has(id)) map.set(id, new Set()); map.get(id).add(text); };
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
      note(names, from, text);
      if (!ts.isIdentifier(node) && !ts.isPrivateIdentifier(node)) {
        const other = ts.isBinaryExpression(node.parent) ? (node.parent.left === node ? node.parent.right : node.parent.left) : undefined;
        const typed = ts.isElementAccessExpression(node.parent) || ts.isIndexedAccessTypeNode(node.parent.parent);
        if (!typed && !(other && ts.isTypeOfExpression(other))) note(strings, from, text);
      } else if (node.parent.name === node && ((ts.isPropertyAccessExpression(node.parent) && !(ts.isCallExpression(node.parent.parent) && node.parent.parent.expression === node.parent)) || ts.isPropertyAssignment(node.parent)
        || ts.isShorthandPropertyAssignment(node.parent) || ts.isPropertySignature(node.parent))) note(properties, from, text);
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
const squeeze = (text, limit) => {
  const line = text.replace(/(^|\s)\/\/.*$/gm, '$1').replace(/\s+/g, ' ').trim();
  return line.length > limit ? line.slice(0, limit) + ' …' : line;
};
// The declaration of a part on one line, without its body.
function declaration(part) {
  const { node } = part;
  const from = outer(node).getStart();
  const until = end => source(part).text.slice(from, end);
  if (ts.isClassDeclaration(node)) return squeeze(until(node.members.pos).replace(/\{\s*$/, ''), 200);
  if (ts.isInterfaceDeclaration(node) || (ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type))) {
    const whole = squeeze(until(node.end), 1e9);
    const members = (node.members ?? node.type.members).map(memberName).filter(Boolean);
    return whole.length <= 200 ? whole : squeeze(`${until((node.members ?? node.type.members).pos)} ${members.join(', ')} }`, 400);
  }
  const callable = ts.isVariableDeclaration(node) || ts.isPropertyDeclaration(node) ? node.initializer : node;
  const body = callable && (ts.isFunctionLike(callable) ? callable.body : undefined);
  return squeeze(until(body && ts.isBlock(body) ? body.getStart() : outer(node).getEnd()), body ? 300 : 160);
}
const inside = (id, other) => id === other || other.startsWith(id + '.');
const lines = part => range(part).split(':')[1].replace(/^(\d+)-\1$/, '$1');
// Ids grouped by file, so that a path is printed once.
function byFile(ids, line) {
  const files = new Map();
  for (const id of ids) {
    const { file } = parts.get(id);
    if (!files.has(file)) files.set(file, []);
    files.get(file).push(line(parts.get(id)));
  }
  return [...files];
}
const nameOf = part => part.id.slice(part.file.length + 1);
// The name of a top-level part is already in its declaration.
const declared = part => `  ${part.path.length > 1 || part.id.includes('#') ? nameOf(part) + ' ' : ''}(${lines(part)})  ${declaration(part)}`;

const LIMIT = 4096;
// A long part with its deepest blocks folded until it fits. Blocks that contain a word asked for stay open.
function folded(part) {
  const text = code(part);
  if (text.length <= LIMIT) return text;
  const file = source(part);
  const start = file.getPositionOfLineAndCharacter(lineOf(part, outer(part.node).getStart()) - 1, 0);
  const first = lineOf(part, start);
  const hits = text.split('\n').flatMap((line, i) => shown.some(word => line.toLowerCase().includes(word)) ? [first + i] : []);
  const blocks = [];
  let deepest = 0;
  const scan = (node, depth, open) => {
    const block = ts.isBlock(node) || ts.isObjectLiteralExpression(node) || ts.isArrayLiteralExpression(node) || ts.isTypeLiteralNode(node);
    const clause = ts.isCaseOrDefaultClause(node) && node.statements.length > 0;
    if (block || clause) {
      const from = clause ? node.statements[0].getStart() : node.getStart() + 1, to = clause ? node.end : node.end - 1;
      const a = lineOf(part, from), b = lineOf(part, to);
      if (b - a > 2) {
        const hit = hits.some(line => line >= a && line <= b);
        blocks.push({ from, to, a, b, depth, keep: open || hit });
        deepest = Math.max(deepest, depth);
        open ||= hit && to - from < 1500;
        depth++;
      }
    }
    ts.forEachChild(node, child => scan(child, depth, open));
  };
  scan(part.node, 0, false);
  const render = depth => {
    let out = '', at = start;
    for (const block of blocks) {
      if (block.from < at || block.keep || block.depth < depth) continue;
      out += file.text.slice(at, block.from) + ` /* lines ${block.a}-${block.b} */ `;
      at = block.to;
    }
    return out + file.text.slice(at, outer(part.node).getEnd());
  };
  let depth = deepest;
  while (depth > 1 && render(depth).length > LIMIT) depth--;
  const result = render(depth);
  if (result.length <= LIMIT) return result;
  const all = text.split('\n');
  if (hits.length) {
    const near = [];
    let size = 0, last = 0;
    for (const [i, line] of all.entries()) {
      const n = first + i;
      if (i > 2 && !hits.some(hit => Math.abs(hit - n) <= 6)) continue;
      if ((size += line.length + 1) > LIMIT) { near.push(`… more matches follow: lines ${hits.filter(hit => hit >= n).slice(0, 20).join(', ')}`); break; }
      if (last && n > last + 1) near.push(`… lines ${last + 1}-${n - 1}`);
      near.push(line);
      last = n;
    }
    return near.join('\n');
  }
  const cut = result.slice(0, result.lastIndexOf('\n', LIMIT));
  return cut + `\n… cut at 4 KB; the part ends at line ${lineOf(part, part.node.getEnd())}. Add --show word to see the code around a word.`;
}

// Keys and strings of the JSON files next to the source.
const json = [];
const scanJson = directory => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) { if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) scanJson(path); }
    else if (entry.name.endsWith('.json')) {
      const file = ts.parseJsonText(path, readFileSync(path, 'utf8'));
      const visit = (node, keys) => {
        if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name)) {
          keys = [...keys, node.name.text];
          json.push({ text: node.name.text, at: `${relative(root, path)}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`, path: keys.join('.'),
            value: node.initializer, file });
          visit(node.initializer, keys);
        } else ts.forEachChild(node, child => visit(child, keys));
      };
      visit(file, []);
    }
  }
};
for (const directory of new Set(sources.map(file => relative(root, file.fileName).split('/')).filter(path => path.length > 1).map(path => path[0]))) scanJson(join(root, directory));
// The value of a JSON entry without the texts that only describe it.
const plain = (node, file) => {
  if (ts.isObjectLiteralExpression(node)) return `{ ${node.properties.filter(p => !['title', 'description', 'examples'].includes(p.name.text)).map(p => `${p.name.text}: ${plain(p.initializer, file)}`).join(', ')} }`;
  if (ts.isArrayLiteralExpression(node)) return `[${node.elements.map(item => plain(item, file)).join(', ')}]`;
  return ts.isStringLiteral(node) ? JSON.stringify(node.text) : file.text.slice(node.pos, node.end).trim();
};
const entry = item => `${item.at} ${item.path}: ${squeeze(plain(item.value, item.file), 120)}`;

function sameText(part, related) {
  const own = map => new Set([...map].filter(([id]) => inside(part.id, id)).flatMap(([, texts]) => [...texts]));
  const usedStrings = own(strings), usedNames = own(properties);
  if (!part.unit) usedNames.add(part.path.at(-1));
  const found = [];
  for (const text of new Set([...usedStrings, ...usedNames])) {
    if (text.length < 3 || !/^[\w$@#./:{}*+-]*[A-Za-z][\w$@#./:{}*+-]*$/.test(text)) continue;
    const places = [...strings].filter(([id, texts]) => texts.has(text) && !inside(part.id, id)).map(([id]) => id);
    if (usedStrings.has(text)) for (const other of parts.values()) {
      if (other.path.at(-1) === text && !inside(part.id, other.id) && !places.includes(other.id)) places.push(other.id);
    }
    const fresh = places.filter(id => !related.has(id));
    const entries = json.filter(item => item.text === text);
    const count = fresh.length + entries.length;
    if (count) found.push({ text, fresh, entries, count });
  }
  // The rarer a text is, the more likely it is a link and not a common word.
  found.sort((a, b) => a.count - b.count);
  const out = [], more = [];
  let size = 0;
  for (const { text, fresh, entries, count } of found) {
    const item = `"${text}": ` + [...byFile(fresh, other => `${nameOf(other)} (${lines(other)})`).map(([file, list]) => `${file}: ${list.join(', ')}`), ...entries.map(entry)].join('; ');
    if (count > 10 || size + item.length > 1500) more.push(`${text} (${count})`);
    else { out.push(item); size += item.length; }
  }
  if (more.length) out.push(squeeze(`also, with the number of places (use find): ${more.join(', ')}`, 500));
  return out;
}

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
  const all = [...parts.values()].filter(part => words.every(word => has(part, word)));
  // A type that matches only because of a member adds nothing to that member.
  const hits = all.filter(part => !all.some(other => other !== part && !other.unit && inside(part.id, other.id)) || words.every(word => part.path.at(-1).toLowerCase().includes(word.toLowerCase())));
  const entries = json.filter(item => words.every(word => item.path.split('.').includes(word)) && item.text === words.at(-1));
  const out = [];
  if (hits.length > 20) {
    out.push(`${hits.length} parts match. Add another word to narrow the search.`);
    for (const [file, list] of byFile(hits.slice(0, 200).map(part => part.id), nameOf)) out.push(`${file}: ${list.join(', ')}`);
    if (hits.length > 200) out.push('…');
  } else for (const [file, list] of byFile(hits.map(part => part.id), part => part)) {
    out.push(file);
    for (const part of list) {
      out.push(`${declared(part)}`.slice(0, 200));
      if (!part.unit) continue;
      const start = lineOf(part, outer(part.node).getStart());
      const found = code(part).split('\n').map((line, i) => [start + i, line.trim()]).slice(1).filter(([, line]) => words.some(word => line.includes(word)));
      out.push(...found.slice(0, 3).map(([n, line]) => `    ${n}: ${line.slice(0, 120)}`));
      if (found.length > 3) out.push(`    … also on lines ${found.slice(3, 24).map(([n]) => n).join(', ')}${found.length > 24 ? ' …' : ''}`);
    }
  }
  out.push(...entries.slice(0, 10).map(entry));
  if (entries.length > 10) out.push(`… ${entries.length} JSON entries match`);
  console.log(out.length ? out.join('\n') : '0 parts match.');
} else {
  const chosen = [], problems = [];
  for (const id of new Set(args)) {
    const exact = parts.get(id);
    const found = exact ? [exact] : [...parts.values()].filter(part => part.path.join('.') === id || part.id.endsWith('/' + id)
      || part.path.join('.').endsWith('.' + id));
    if (!found.length) problems.push(id + ' does not exist. Search with: ctx find word...');
    else if (found.length > 1) problems.push(id + ' is not unique:\n' + found.map(part => part.id).join('\n'));
    else if (!chosen.includes(found[0])) chosen.push(found[0]);
  }
  const printed = new Set(chosen.map(part => part.id));
  const out = [], skipped = [];
  for (const part of chosen) {
    // Longer output would not reach the reader in one piece.
    if (out.join('\n').length > 16000) { skipped.push(part.id); continue; }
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
    const counts = ids => byFile(ids, () => 0).map(([file, list]) => `${file} (${list.length})`).join(', ');
    const isClass = ts.isClassDeclaration(part.node);
    out.push(`# ${part.id}  (${range(part)})`);
    if (isClass) {
      out.push(declaration(part), ...[...parts.values()].filter(item => item !== part && inside(part.id, item.id)).map(item => `  ${lines(item)}: ${declaration(item)}`));
      if (uses.size) out.push(`# uses, by file: ${counts(uses)}`);
    } else {
      out.push(folded(part));
      // A member is already visible if its whole type is printed in one line.
      const whole = id => uses.has(id) && !ts.isClassDeclaration(parts.get(id).node) && /[;}]$/.test(declaration(parts.get(id))) && declaration(parts.get(id)).includes(': ');
      const fresh = [...uses].filter(item => !printed.has(item) && !whole(item.slice(0, item.lastIndexOf('.'))));
      if (uses.size) out.push(`# uses${fresh.length < uses.size ? ` (${uses.size - fresh.length} more printed elsewhere in this output)` : ''}`);
      for (const [file, list] of byFile(fresh, item => fresh.length > 20 && !item.unit ? `  ${nameOf(item)} (${lines(item)})` : declared(item).slice(0, 220))) out.push(file, ...list);
      for (const item of fresh) printed.add(item);
    }
    out.push('# usedBy' + (usedBy.size ? '' : ': none found'), ...byFile(usedBy, item => `${nameOf(item)} (${lines(item)})`).map(([file, list]) => `${file}: ${list.join(', ')}`));
    if (affects.length > 12) out.push(`# affects ${affects.length} parts, by file: ${counts(affects)}`);
    else if (affects.length) out.push('# affects', ...byFile(affects, nameOf).map(([file, list]) => `${file}: ${list.join(', ')}`));
    const same = isClass ? [] : sameText(part, new Set([...uses, ...usedBy]));
    if (same.length) out.push('# sameText', ...same);
    out.push('');
  }
  if (skipped.length) out.push(`Not printed because the output is long. Ask again for: ${skipped.join(' ')}`);
  if (out.length) console.log(out.join('\n').trimEnd());
  if (problems.length) fail(problems.join('\n'));
}
