/**
 * @fileoverview Assembles the modular ES files under src/ into the root
 * classic scripts (/styles.css and /app.js) required by the Antigravity
 * Sidecar Webview sandbox.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const PANEL_DIR = dirname(dirname(fileURLToPath(import.meta.url)));

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return',
  'typeof',
  'void',
  'delete',
  'throw',
  'case',
  'in',
  'of',
  'instanceof',
  'new',
  'yield',
  'await',
]);

const REGEX_AFTER_PAREN_KEYWORDS = new Set(['if', 'while', 'for', 'with']);

function isIdentStart(ch) {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    ch === '_' ||
    ch === '$' ||
    code > 127
  );
}

function isIdentPart(ch) {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  return isIdentStart(ch) || (code >= 48 && code <= 57);
}

function skipSimpleString(source, startIdx) {
  const quote = source[startIdx];
  let idx = startIdx + 1;
  while (idx < source.length) {
    const ch = source[idx];
    if (ch === '\\') {
      idx += 2;
      continue;
    }
    if (ch === quote) return idx + 1;
    idx += 1;
  }
  return source.length;
}

function skipSpacesAndComments(source, startIdx) {
  let idx = startIdx;
  while (idx < source.length) {
    const ch = source[idx];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      idx += 1;
    } else if (ch === '/' && source[idx + 1] === '/') {
      idx += 2;
      while (idx < source.length && source[idx] !== '\n') idx += 1;
    } else if (ch === '/' && source[idx + 1] === '*') {
      idx += 2;
      while (idx < source.length && !(source[idx] === '*' && source[idx + 1] === '/')) idx += 1;
      idx = Math.min(source.length, idx + 2);
    } else {
      break;
    }
  }
  return idx;
}

function consumeTrailingStatementEnd(source, startIdx) {
  let idx = startIdx;
  while (idx < source.length && (source[idx] === ' ' || source[idx] === '\t')) idx += 1;
  if (source[idx] === ';') {
    idx += 1;
    while (idx < source.length && (source[idx] === ' ' || source[idx] === '\t')) idx += 1;
  }
  if (source[idx] === '\r' && source[idx + 1] === '\n') {
    idx += 2;
  } else if (source[idx] === '\n') {
    idx += 1;
  }
  return idx;
}

function scanImportDeclarationEnd(source, afterImportIdx, onImport) {
  let idx = afterImportIdx;
  let braceDepth = 0;
  while (idx < source.length) {
    const ch = source[idx];
    if (ch === "'" || ch === '"') {
      const end = skipSimpleString(source, idx);
      if (braceDepth === 0) {
        onImport?.(source.slice(idx + 1, end - 1), source.slice(afterImportIdx, idx));
        return consumeTrailingStatementEnd(source, end);
      }
      idx = end;
      continue;
    }
    if (ch === '/' && source[idx + 1] === '/') {
      idx += 2;
      while (idx < source.length && source[idx] !== '\n') idx += 1;
      continue;
    }
    if (ch === '/' && source[idx + 1] === '*') {
      idx += 2;
      while (idx < source.length && !(source[idx] === '*' && source[idx + 1] === '/')) idx += 1;
      idx = Math.min(source.length, idx + 2);
      continue;
    }
    if (ch === '{') braceDepth += 1;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === ';' && braceDepth === 0) {
      return consumeTrailingStatementEnd(source, idx);
    }
    idx += 1;
  }
  return source.length;
}

function scanExportClauseEnd(source, afterExportIdx, onImport, onExport) {
  let idx = afterExportIdx;
  let braceBody = '';
  if (source[idx] === '{') {
    const bodyStart = idx + 1;
    let depth = 1;
    idx += 1;
    while (idx < source.length && depth > 0) {
      const ch = source[idx];
      if (ch === "'" || ch === '"') {
        idx = skipSimpleString(source, idx);
        continue;
      }
      if (ch === '/' && source[idx + 1] === '/') {
        idx += 2;
        while (idx < source.length && source[idx] !== '\n') idx += 1;
        continue;
      }
      if (ch === '/' && source[idx + 1] === '*') {
        idx += 2;
        while (idx < source.length && !(source[idx] === '*' && source[idx + 1] === '/')) idx += 1;
        idx = Math.min(source.length, idx + 2);
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
      idx += 1;
    }
    braceBody = source.slice(bodyStart, Math.max(bodyStart, idx - 1));
  } else if (source[idx] === '*') {
    idx += 1;
    idx = skipSpacesAndComments(source, idx);
    if (source.startsWith('as', idx) && !isIdentPart(source[idx + 2])) {
      idx = skipSpacesAndComments(source, idx + 2);
      while (idx < source.length && isIdentPart(source[idx])) idx += 1;
    }
  }

  function emitBraceExports() {
    if (!braceBody || !onExport) return;
    const cleaned = braceBody.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ');
    for (const part of cleaned.split(',')) {
      const tok = part.trim();
      if (!tok) continue;
      const asMatch =
        /^([$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*)\s+as\s+([$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*)$/u.exec(
          tok
        );
      if (asMatch) {
        onExport(asMatch[2], true, asMatch[1]);
      } else {
        onExport(tok, true, tok);
      }
    }
  }

  const peekFrom = skipSpacesAndComments(source, idx);
  if (source.startsWith('from', peekFrom) && !isIdentPart(source[peekFrom + 4])) {
    const specIdx = skipSpacesAndComments(source, peekFrom + 4);
    if (source[specIdx] === "'" || source[specIdx] === '"') {
      const specEnd = skipSimpleString(source, specIdx);
      const specifier = source.slice(specIdx + 1, specEnd - 1);
      onImport?.(specifier, braceBody ? `{ ${braceBody} } from` : '');
      if (braceBody) {
        const cleaned = braceBody.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ');
        for (const part of cleaned.split(',')) {
          const tok = part.trim();
          if (!tok) continue;
          const asMatch =
            /^([$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*)\s+as\s+([$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*)$/u.exec(
              tok
            );
          const exportedName = asMatch ? asMatch[2] : tok;
          onExport?.(exportedName, true, exportedName);
        }
      }
      idx = specEnd;
      return consumeTrailingStatementEnd(source, idx);
    }
  }

  emitBraceExports();
  return consumeTrailingStatementEnd(source, idx);
}

function recordExportedDeclarationIdent(source, declKeywordIdx, onExport) {
  if (!onExport) return;
  let pos = declKeywordIdx;
  if (source.startsWith('async', pos) && !isIdentPart(source[pos + 5])) {
    pos = skipSpacesAndComments(source, pos + 5);
  }
  for (const kw of ['const', 'let', 'var', 'function', 'class']) {
    if (source.startsWith(kw, pos) && !isIdentPart(source[pos + kw.length])) {
      pos = skipSpacesAndComments(source, pos + kw.length);
      if (source[pos] === '*') pos = skipSpacesAndComments(source, pos + 1);
      if (isIdentStart(source[pos])) {
        let end = pos + 1;
        while (end < source.length && isIdentPart(source[end])) end += 1;
        onExport(source.slice(pos, end), false);
      }
      return;
    }
  }
}

/**
 * Lexical ES module syntax stripper that skips comments, single/double-quoted
 * strings, template literals (including nested `${...}` expressions), and regex
 * literals, removing only true top-level `import` / `export` syntax.
 *
 * @param {string} source
 * @param {(specifier: string, clause: string) => void} [onImport]
 * @param {(name: string, isClauseExport: boolean) => void} [onExport]
 * @returns {string}
 */
export function stripModuleSyntax(source, onImport, onExport) {
  const len = source.length;
  let out = '';
  let i = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  const parenAllowsRegexStack = [];
  const tplBraceStack = [];
  let canStartRegex = true;
  let prevNonWsChar = '';
  let pendingRegexParenKeyword = '';

  function scanTemplateChunk(startAfterBacktickOrBrace) {
    let idx = startAfterBacktickOrBrace;
    while (idx < len) {
      const ch = source[idx];
      if (ch === '\\') {
        idx += 2;
        continue;
      }
      if (ch === '`') {
        out += source.slice(startAfterBacktickOrBrace, idx + 1);
        canStartRegex = false;
        prevNonWsChar = '`';
        return idx + 1;
      }
      if (ch === '$' && source[idx + 1] === '{') {
        out += source.slice(startAfterBacktickOrBrace, idx + 2);
        tplBraceStack.push(braceDepth);
        braceDepth += 1;
        canStartRegex = true;
        prevNonWsChar = '{';
        return idx + 2;
      }
      idx += 1;
    }
    out += source.slice(startAfterBacktickOrBrace);
    return len;
  }

  while (i < len) {
    const ch = source[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      out += ch;
      i += 1;
      continue;
    }

    // Line comment
    if (ch === '/' && source[i + 1] === '/') {
      let end = i + 2;
      while (end < len && source[end] !== '\n') end += 1;
      out += source.slice(i, end);
      i = end;
      continue;
    }

    // Block comment
    if (ch === '/' && source[i + 1] === '*') {
      let end = i + 2;
      while (end < len && !(source[end] === '*' && source[end + 1] === '/')) end += 1;
      end = Math.min(len, end + 2);
      out += source.slice(i, end);
      i = end;
      continue;
    }

    // Single or double quoted string
    if (ch === "'" || ch === '"') {
      const end = skipSimpleString(source, i);
      out += source.slice(i, end);
      canStartRegex = false;
      prevNonWsChar = ch;
      pendingRegexParenKeyword = '';
      i = end;
      continue;
    }

    // Template literal start
    if (ch === '`') {
      out += '`';
      pendingRegexParenKeyword = '';
      i = scanTemplateChunk(i + 1);
      continue;
    }

    // Regex literal
    if (ch === '/' && canStartRegex) {
      let end = i + 1;
      let inClass = false;
      while (end < len) {
        const rc = source[end];
        if (rc === '\\') {
          end += 2;
          continue;
        }
        if (rc === '[') inClass = true;
        else if (rc === ']') inClass = false;
        else if (rc === '/' && !inClass) {
          end += 1;
          while (end < len && /[a-z]/i.test(source[end])) end += 1;
          break;
        } else if (rc === '\n') {
          break;
        }
        end += 1;
      }
      out += source.slice(i, end);
      canStartRegex = false;
      prevNonWsChar = '/';
      pendingRegexParenKeyword = '';
      i = end;
      continue;
    }

    // Braces & template expression resume
    if (ch === '{') {
      braceDepth += 1;
      out += ch;
      canStartRegex = true;
      prevNonWsChar = ch;
      pendingRegexParenKeyword = '';
      i += 1;
      continue;
    }

    if (ch === '}') {
      pendingRegexParenKeyword = '';
      if (tplBraceStack.length > 0 && braceDepth === tplBraceStack[tplBraceStack.length - 1] + 1) {
        braceDepth -= 1;
        tplBraceStack.pop();
        out += '}';
        i = scanTemplateChunk(i + 1);
        continue;
      }
      braceDepth = Math.max(0, braceDepth - 1);
      out += ch;
      canStartRegex = true;
      prevNonWsChar = ch;
      i += 1;
      continue;
    }

    if (ch === '(') {
      parenDepth += 1;
      parenAllowsRegexStack.push(Boolean(pendingRegexParenKeyword));
      pendingRegexParenKeyword = '';
      out += ch;
      canStartRegex = true;
      prevNonWsChar = ch;
      i += 1;
      continue;
    }

    if (ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      const allowsRegexAfterParen = parenAllowsRegexStack.pop() ?? false;
      pendingRegexParenKeyword = '';
      out += ch;
      canStartRegex = allowsRegexAfterParen;
      prevNonWsChar = ch;
      i += 1;
      continue;
    }

    // Identifier / keyword
    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < len && isIdentPart(source[end])) end += 1;
      const word = source.slice(i, end);

      const isTrueTopLevel =
        braceDepth === 0 &&
        parenDepth === 0 &&
        tplBraceStack.length === 0 &&
        prevNonWsChar !== '.';

      if (isTrueTopLevel && word === 'import') {
        const afterImport = skipSpacesAndComments(source, end);
        const nextCh = source[afterImport];
        // Exclude `import.meta` and dynamic `import(...)`
        if (nextCh && nextCh !== '.' && nextCh !== '(') {
          i = scanImportDeclarationEnd(source, afterImport, onImport);
          canStartRegex = true;
          prevNonWsChar = ';';
          pendingRegexParenKeyword = '';
          continue;
        }
      }

      if (isTrueTopLevel && word === 'export') {
        const afterExport = skipSpacesAndComments(source, end);
        const nextCh = source[afterExport];
        if (nextCh === '{' || nextCh === '*') {
          i = scanExportClauseEnd(source, afterExport, onImport, onExport);
          canStartRegex = true;
          prevNonWsChar = ';';
          pendingRegexParenKeyword = '';
          continue;
        }
        // `export default ...`
        if (source.startsWith('default', afterExport) && !isIdentPart(source[afterExport + 7])) {
          const afterDefault = skipSpacesAndComments(source, afterExport + 7);
          const isDecl =
            (source.startsWith('function', afterDefault) && !isIdentPart(source[afterDefault + 8])) ||
            (source.startsWith('class', afterDefault) && !isIdentPart(source[afterDefault + 5])) ||
            (source.startsWith('async', afterDefault) && !isIdentPart(source[afterDefault + 5]));
          if (isDecl) {
            recordExportedDeclarationIdent(source, afterDefault, onExport);
            i = afterDefault;
            canStartRegex = false;
            pendingRegexParenKeyword = '';
            continue;
          }
          out += 'void ';
          i = afterDefault;
          canStartRegex = true;
          prevNonWsChar = 'd';
          pendingRegexParenKeyword = '';
          continue;
        }
        // `export const|let|var|function|class|async ...`
        if (
          (source.startsWith('const', afterExport) && !isIdentPart(source[afterExport + 5])) ||
          (source.startsWith('let', afterExport) && !isIdentPart(source[afterExport + 3])) ||
          (source.startsWith('var', afterExport) && !isIdentPart(source[afterExport + 3])) ||
          (source.startsWith('function', afterExport) && !isIdentPart(source[afterExport + 8])) ||
          (source.startsWith('class', afterExport) && !isIdentPart(source[afterExport + 5])) ||
          (source.startsWith('async', afterExport) && !isIdentPart(source[afterExport + 5]))
        ) {
          recordExportedDeclarationIdent(source, afterExport, onExport);
          i = afterExport;
          canStartRegex = false;
          pendingRegexParenKeyword = '';
          continue;
        }
      }

      if (prevNonWsChar !== '.' && REGEX_AFTER_PAREN_KEYWORDS.has(word)) {
        pendingRegexParenKeyword = word;
      } else if (pendingRegexParenKeyword === 'for' && word === 'await') {
        pendingRegexParenKeyword = 'for_await';
      } else {
        pendingRegexParenKeyword = '';
      }
      out += word;
      canStartRegex = REGEX_PRECEDING_KEYWORDS.has(word);
      prevNonWsChar = word[word.length - 1];
      i = end;
      continue;
    }

    // Numbers & other punctuation
    pendingRegexParenKeyword = '';
    out += ch;
    if (/[0-9\]`]/.test(ch)) {
      canStartRegex = false;
    } else if (/[,=:[!&|?;+\-*%~^<>]/.test(ch)) {
      canStartRegex = true;
    } else {
      canStartRegex = false;
    }
    prevNonWsChar = ch;
    i += 1;
  }

  return out;
}

function validateBundleImport(
  sourcePath,
  specifier,
  clause,
  bundledPaths,
  moduleImportedNames,
  moduleImportAliases,
  outerExportedSymbols
) {
  const binding = clause.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ').trim();
  if (binding) {
    const named = /^\{([^}]*)\}\s*from$/.exec(binding);
    const identifier = /^[$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*$/u;
    const aliasPattern =
      /^([$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*)\s+as\s+([$_\p{ID_Start}][$\u200c\u200d\p{ID_Continue}]*)$/u;
    if (!named) {
      throw new Error(`${sourcePath}: only named imports are supported in app.js`);
    }
    for (const rawItem of named[1].split(',')) {
      const name = rawItem.trim();
      if (!name) continue;
      const asMatch = aliasPattern.exec(name);
      if (asMatch) {
        const [, importedName, localName] = asMatch;
        if (outerExportedSymbols && !outerExportedSymbols.has(importedName)) {
          throw new Error(
            `${sourcePath}: imported symbol '${importedName}' is not exported by an earlier module in jsOrder`
          );
        }
        moduleImportedNames?.add(localName);
        if (localName !== importedName) {
          moduleImportAliases?.set(localName, importedName);
        }
        continue;
      }
      if (!identifier.test(name)) {
        throw new Error(`${sourcePath}: unsupported import binding '${name}' in app.js`);
      }
      moduleImportedNames?.add(name);
    }
  }
  if (
    !(specifier.startsWith('./') || specifier.startsWith('../')) ||
    !bundledPaths.has(resolve(dirname(sourcePath), specifier))
  ) {
    throw new Error(`${sourcePath}: ${specifier} must appear earlier in jsOrder`);
  }
}

export function minifyCss(css) {
  const src = String(css || '').replace(/\r\n/g, '\n');
  const len = src.length;
  let out = '';
  let i = 0;
  let pendingSpace = false;

  const pushPunct = (ch) => {
    pendingSpace = false;
    if (ch === '}' && out.endsWith(';')) {
      out = out.slice(0, -1);
    }
    out += ch;
  };

  while (i < len) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f') {
      pendingSpace = true;
      i += 1;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      let end = i + 2;
      while (end < len && !(src[end] === '*' && src[end + 1] === '/')) end += 1;
      i = Math.min(len, end + 2);
      pendingSpace = true;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const end = skipSimpleString(src, i);
      if (pendingSpace && out && !/[{}:;,>(~]/.test(out[out.length - 1])) {
        out += ' ';
      }
      pendingSpace = false;
      out += src.slice(i, end);
      i = end;
      continue;
    }
    if (
      (ch === 'u' || ch === 'U') &&
      src.slice(i, i + 4).toLowerCase() === 'url('
    ) {
      if (pendingSpace && out && !/[{}:;,>(~]/.test(out[out.length - 1])) {
        out += ' ';
      }
      pendingSpace = false;
      let end = i + 4;
      while (end < len) {
        const uc = src[end];
        if (uc === "'" || uc === '"') {
          end = skipSimpleString(src, end);
          continue;
        }
        if (uc === '\\') {
          end += 2;
          continue;
        }
        if (uc === ')') {
          end += 1;
          break;
        }
        end += 1;
      }
      out += src.slice(i, end);
      i = end;
      continue;
    }
    if (ch === '{' || ch === '}' || ch === ';' || ch === ',' || ch === '>' || ch === '~') {
      pushPunct(ch);
      i += 1;
      continue;
    }
    if (ch === ':') {
      if (pendingSpace && out && !/[{}:;,>(~]/.test(out[out.length - 1])) {
        out += ' ';
      }
      pendingSpace = false;
      out += ':';
      i += 1;
      // 保护空值自定义属性声明如 `--foo: ;` 中的分隔空白
      const afterColon = skipSpacesAndComments(src, i);
      if (src[afterColon] === ';' || src[afterColon] === '}') {
        out += ' ';
      }
      i = afterColon;
      continue;
    }
    if (ch === '(') {
      if (pendingSpace && out && !/[{}:;,>(~!]/.test(out[out.length - 1])) {
        out += ' ';
      }
      pendingSpace = false;
      out += '(';
      i += 1;
      continue;
    }
    if (ch === ')') {
      pendingSpace = false;
      out += ')';
      i += 1;
      continue;
    }
    if (pendingSpace && out && !/[{}:;,>(~!]/.test(out[out.length - 1])) {
      out += ' ';
    }
    pendingSpace = false;
    out += ch;
    i += 1;
  }
  return out.trim() + (out.trim() ? '\n' : '');
}

function needsJsSpaceBetween(prev, next) {
  if (!prev || !next) return false;
  const isWord = (c) => isIdentPart(c) || c === '#';
  if (isWord(prev) && isWord(next)) return true;
  if (prev >= '0' && prev <= '9' && next === '.') return true;
  if (prev === '+' && next === '+') return true;
  if (prev === '-' && next === '-') return true;
  if (prev === '/' && (next === '/' || next === '*')) return true;
  if (prev === '<' && next === '!') return true;
  return false;
}

export function minifyJs(source) {
  const src = String(source || '').replace(/\r\n/g, '\n');
  const len = src.length;
  let out = '';
  let i = 0;
  let braceDepth = 0;
  let parenDepth = 0;
  const parenAllowsRegexStack = [];
  const tplBraceStack = [];
  let canStartRegex = true;
  let prevNonWsChar = '';
  let lastOutChar = '';
  let pendingRegexParenKeyword = '';
  let pendingSpace = false;
  let pendingNewline = false;

  const SAFE_NEWLINE_DROP_AFTER = new Set([';', '{', '(', '[', ',']);

  const flushGap = (nextFirstChar) => {
    if (!out) {
      pendingSpace = false;
      pendingNewline = false;
      return;
    }
    if (pendingNewline) {
      pendingSpace = false;
      pendingNewline = false;
      if (SAFE_NEWLINE_DROP_AFTER.has(lastOutChar)) {
        if (needsJsSpaceBetween(lastOutChar, nextFirstChar)) {
          out += ' ';
          lastOutChar = ' ';
        }
      } else {
        out += '\n';
        lastOutChar = '\n';
      }
      return;
    }
    if (pendingSpace) {
      pendingSpace = false;
      if (needsJsSpaceBetween(lastOutChar, nextFirstChar)) {
        out += ' ';
        lastOutChar = ' ';
      }
    }
  };

  const scanTemplateChunk = (startIdx) => {
    let idx = startIdx;
    while (idx < len) {
      const ch = src[idx];
      if (ch === '\\') {
        idx += 2;
        continue;
      }
      if (ch === '`') {
        out += src.slice(startIdx, idx + 1);
        canStartRegex = false;
        prevNonWsChar = '`';
        lastOutChar = '`';
        return idx + 1;
      }
      if (ch === '$' && src[idx + 1] === '{') {
        out += src.slice(startIdx, idx + 2);
        tplBraceStack.push(braceDepth);
        braceDepth += 1;
        canStartRegex = true;
        prevNonWsChar = '{';
        lastOutChar = '{';
        return idx + 2;
      }
      idx += 1;
    }
    out += src.slice(startIdx);
    lastOutChar = src[src.length - 1] || lastOutChar;
    return len;
  };

  while (i < len) {
    const ch = src[i];

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      pendingSpace = true;
      i += 1;
      continue;
    }
    if (ch === '\n') {
      pendingNewline = true;
      i += 1;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      let end = i + 2;
      while (end < len && src[end] !== '\n') end += 1;
      i = end;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      let end = i + 2;
      let hasNl = false;
      while (end < len && !(src[end] === '*' && src[end + 1] === '/')) {
        if (src[end] === '\n') hasNl = true;
        end += 1;
      }
      if (hasNl) pendingNewline = true;
      else pendingSpace = true;
      i = Math.min(len, end + 2);
      continue;
    }

    if (ch === "'" || ch === '"') {
      flushGap(ch);
      const end = skipSimpleString(src, i);
      out += src.slice(i, end);
      canStartRegex = false;
      prevNonWsChar = ch;
      lastOutChar = ch;
      pendingRegexParenKeyword = '';
      i = end;
      continue;
    }

    if (ch === '`') {
      flushGap('`');
      out += '`';
      lastOutChar = '`';
      pendingRegexParenKeyword = '';
      i = scanTemplateChunk(i + 1);
      continue;
    }

    if (ch === '/' && canStartRegex) {
      flushGap('/');
      let end = i + 1;
      let inClass = false;
      while (end < len) {
        const rc = src[end];
        if (rc === '\\') {
          end += 2;
          continue;
        }
        if (rc === '[') inClass = true;
        else if (rc === ']') inClass = false;
        else if (rc === '/' && !inClass) {
          end += 1;
          while (end < len && /[a-z]/i.test(src[end])) end += 1;
          break;
        } else if (rc === '\n') {
          break;
        }
        end += 1;
      }
      const lit = src.slice(i, end);
      out += lit;
      canStartRegex = false;
      prevNonWsChar = '/';
      lastOutChar = lit[lit.length - 1] || '/';
      pendingRegexParenKeyword = '';
      i = end;
      continue;
    }

    if (ch === '{') {
      flushGap('{');
      braceDepth += 1;
      out += '{';
      canStartRegex = true;
      prevNonWsChar = '{';
      lastOutChar = '{';
      pendingRegexParenKeyword = '';
      i += 1;
      continue;
    }

    if (ch === '}') {
      pendingRegexParenKeyword = '';
      if (tplBraceStack.length > 0 && braceDepth === tplBraceStack[tplBraceStack.length - 1] + 1) {
        flushGap('}');
        braceDepth -= 1;
        tplBraceStack.pop();
        out += '}';
        lastOutChar = '}';
        i = scanTemplateChunk(i + 1);
        continue;
      }
      flushGap('}');
      braceDepth = Math.max(0, braceDepth - 1);
      out += '}';
      canStartRegex = true;
      prevNonWsChar = '}';
      lastOutChar = '}';
      i += 1;
      continue;
    }

    if (ch === '(') {
      flushGap('(');
      parenDepth += 1;
      parenAllowsRegexStack.push(Boolean(pendingRegexParenKeyword));
      pendingRegexParenKeyword = '';
      out += '(';
      canStartRegex = true;
      prevNonWsChar = '(';
      lastOutChar = '(';
      i += 1;
      continue;
    }

    if (ch === ')') {
      flushGap(')');
      parenDepth = Math.max(0, parenDepth - 1);
      const allowsRegexAfterParen = parenAllowsRegexStack.pop() ?? false;
      pendingRegexParenKeyword = '';
      out += ')';
      canStartRegex = allowsRegexAfterParen;
      prevNonWsChar = ')';
      lastOutChar = ')';
      i += 1;
      continue;
    }

    if (isIdentStart(ch)) {
      let end = i + 1;
      while (end < len && isIdentPart(src[end])) end += 1;
      const word = src.slice(i, end);
      flushGap(word[0]);
      if (prevNonWsChar !== '.' && REGEX_AFTER_PAREN_KEYWORDS.has(word)) {
        pendingRegexParenKeyword = word;
      } else if (pendingRegexParenKeyword === 'for' && word === 'await') {
        pendingRegexParenKeyword = 'for_await';
      } else {
        pendingRegexParenKeyword = '';
      }
      out += word;
      canStartRegex = REGEX_PRECEDING_KEYWORDS.has(word);
      prevNonWsChar = word[word.length - 1];
      lastOutChar = word[word.length - 1];
      i = end;
      continue;
    }

    flushGap(ch);
    pendingRegexParenKeyword = '';
    out += ch;
    if (/[0-9\]`]/.test(ch)) {
      canStartRegex = false;
    } else if (/[,=:[!&|?;+\-*%~^<>]/.test(ch)) {
      canStartRegex = true;
    } else {
      canStartRegex = false;
    }
    prevNonWsChar = ch;
    lastOutChar = ch;
    i += 1;
  }

  return out.trim() + (out.trim() ? '\n' : '');
}

export function buildBundle(panelDir = PANEL_DIR, { minify = true } = {}) {
  const cssOrder = [
    'src/styles/tokens.css',
    'src/styles/base.css',
    'src/styles/animations.css',
    'src/styles/controls.css',
    'src/styles/views-overview.css',
    'src/styles/views-consumption.css',
    'src/styles/views-tables.css',
    'src/styles/views-settings.css',
    'src/styles/overlay.css',
    'src/styles/modern-ui.css',
    'src/styles/kuromi-theme.css',
    'src/styles/kuromi-console.css',
    'src/styles/kuromi-account.css',
    'src/styles/claude-preset.css',
  ];

  const rawCssBundle =
    cssOrder
      .map((rel) => {
        const content = readFileSync(join(panelDir, rel), 'utf8').replace(/\r\n/g, '\n').trim();
        return minify ? content : `/* --- ${rel} --- */\n${content}`;
      })
      .join(minify ? '\n' : '\n\n') + '\n';
  const cssBundle = minify ? minifyCss(rawCssBundle) : rawCssBundle;

  const jsOrder = [
    'shared/settings-normalization.mjs',
    'shared/telemetry-display-rules.mjs',
    'shared/window-bridge-protocol.mjs',
    'src/icons/svgRegistry.js',
    'src/icons/SvgIcon.js',
    'src/core/reactive.js',
    'src/i18n/zh-CN.js',
    'src/i18n/en-US.js',
    'src/i18n/index.js',
    'src/core/appearance.js',
    'src/core/domPatch.js',
    'src/core/component.js',
    'src/core/formatters.js',
    'src/core/stepInspector.js',
    'src/core/settingsBackup.js',
    'src/core/xlsxBuilder.js',
    'src/core/reportExporter.js',
    'src/core/httpClient.js',
    'src/store/uiStore.js',
    'src/core/fileExportClient.js',
    'src/store/telemetryStore.js',
    'src/components/ui/TopLongPillNav.js',
    'src/components/ui/SearchInput.js',
    'src/components/ui/CustomScrollbar.js',
    'src/components/ui/CustomSelect.js',
    'src/components/ui/ActionMenu.js',
    'src/components/ui/CustomNumberInput.js',
    'src/components/ui/CustomDateTimePicker.js',
    'src/components/ui/HoverPopover.js',
    'src/components/ui/SegmentedControl.js',
    'src/components/ui/ToggleSwitch.js',
    'src/components/ui/ContextSegmentMeter.js',
    'src/components/ui/FourSegmentBar.js',
    'src/components/ui/ConsumptionTooltipContent.js',
    'src/components/charts/chartMotion.js',
    'src/components/charts/TrendAreaChart.js',
    'src/components/charts/stepChartMath.js',
    'src/components/charts/SessionStepCharts.js',
    'src/registries/metricRegistry.js',
    'src/components/widgets/MetricMatrixWidget.js',
    'src/components/widgets/ContextWindowWidget.js',
    'src/components/widgets/QuotaPoolsWidget.js',
    'src/components/widgets/LiveActivityWidget.js',
    'src/registries/widgetRegistry.js',
    'src/registries/stepColumnRegistry.js',
    'src/components/widgets/CapsuleBarWidget.js',
    'src/components/widgets/StepTableWidget.js',
    'src/components/widgets/ConsumptionBreakdownRows.js',
    'src/components/settings/structurePreviewMock.js',
    'src/components/settings/CollapsibleSection.js',
    'src/components/settings/EditableSlotList.js',
    'src/components/settings/ThemeColorPicker.js',
    'src/components/settings/BridgeStatusNotice.js',
    'src/components/settings/StructurePresetBar.js',
    'src/components/settings/PromptCacheAlertConfig.js',
    'src/components/settings/SessionMigrationCard.js',
    'src/views/settings/AccountManagerSection.js',
    'src/views/settings/SettingsGeneralTab.js',
    'src/views/settings/SettingsStructureTab.js',
    'src/views/settings/SettingsOtherTab.js',
    'src/components/layout/TopSessionHeader.js',
    'src/views/LiveOverviewView.js',
    'src/views/ConsumptionView.js',
    'src/views/StepsDetailView.js',
    'src/views/SettingsView.js',
    'src/App.js',
    'src/kuromi/BackdropPreviewCard.js',
    'src/kuromi/SuiteConsole.js',
    'src/components/layout/overlayHostAnchors.js',
    'src/components/widgets/SunderWedgeLaunchFx.js',
    'src/components/layout/WindowOverlayShell.js',
    'src/main.js',
  ];

  const bundledPaths = new Set();
  const outerExportedSymbols = new Set();
  const innerModules = jsOrder
    .map((rel) => {
      const path = resolve(panelDir, rel);
      if (bundledPaths.has(path)) throw new Error(`${rel}: duplicate entry in jsOrder`);
      const raw = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
      const moduleImportedNames = new Set();
      const moduleImportAliases = new Map();
      const moduleLocalExports = new Map();
      const stripped = stripModuleSyntax(
        raw,
        (specifier, clause) =>
          validateBundleImport(
            path,
            specifier,
            clause,
            bundledPaths,
            moduleImportedNames,
            moduleImportAliases,
            outerExportedSymbols
          ),
        (name, isClauseExport, localName = name) => {
          if (
            isClauseExport &&
            localName === name &&
            moduleImportedNames.has(name) &&
            outerExportedSymbols.has(name)
          ) {
            return;
          }
          moduleLocalExports.set(name, localName);
        }
      );
      bundledPaths.add(path);
      const exportEntries = [...moduleLocalExports.entries()];
      for (const [sym] of exportEntries) {
        outerExportedSymbols.add(sym);
      }
      const aliasLines = [...moduleImportAliases.entries()].map(
        ([localName, importedName]) => `const ${localName} = ${importedName};`
      );
      const bodyWithAliases =
        aliasLines.length > 0 ? `${aliasLines.join('\n')}\n${stripped.trim()}` : stripped.trim();
      const outerDestructure = exportEntries.map(([exported]) => exported).join(', ');
      const innerReturnFields = exportEntries
        .map(([exported, local]) => (exported === local ? exported : `${exported}: ${local}`))
        .join(', ');
      const wrapped =
        exportEntries.length > 0
          ? `const { ${outerDestructure} } = (() => {\n${bodyWithAliases}\nreturn { ${innerReturnFields} };\n})();`
          : `(() => {\n${bodyWithAliases}\n})();`;
      return minify ? wrapped : `// --- ${rel} ---\n${wrapped}`;
    })
    .join(minify ? '\n' : '\n\n');

  const rawJsBundle = `(() => {\n'use strict';\n\n${innerModules}\n})();\n`;
  const jsBundle = minify ? minifyJs(rawJsBundle) : rawJsBundle;
  new Script(jsBundle, { filename: 'app.js' });

  const ver = Date.now();
  const indexHtmlPath = join(panelDir, 'index.html');
  const html = existsSync(indexHtmlPath)
    ? readFileSync(indexHtmlPath, 'utf8')
      .replace(/\r\n/g, '\n')
      .replace(/href="\/styles\.css(?:\?v=[^"]*)?"/, `href="/styles.css?v=${ver}"`)
      .replace(/src="\/app\.js(?:\?v=[^"]*)?"/, `src="/app.js?v=${ver}"`)
    : null;

  writeFileSync(join(panelDir, 'styles.css'), cssBundle, 'utf8');
  writeFileSync(join(panelDir, 'app.js'), jsBundle, 'utf8');
  if (html !== null) {
    writeFileSync(indexHtmlPath, html, 'utf8');
  }

  const pct = (rawLen, outLen) =>
    rawLen > 0 ? `${(((outLen - rawLen) / rawLen) * 100).toFixed(1)}%` : '0.0%';
  console.log(
    minify
      ? `Built minified styles.css (${cssBundle.length} bytes, ${pct(rawCssBundle.length, cssBundle.length)}) and app.js (${jsBundle.length} bytes, ${pct(rawJsBundle.length, jsBundle.length)}) [v=${ver}]`
      : `Built styles.css (${cssBundle.length} bytes) and app.js (${jsBundle.length} bytes) [v=${ver}]`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const noMinify = process.argv.includes('--no-minify');
  buildBundle(PANEL_DIR, { minify: !noMinify });
}
