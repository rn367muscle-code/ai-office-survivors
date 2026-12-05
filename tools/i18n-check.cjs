"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const js = path.join(root, "js");
const sandbox = { window: { AOS: {} }, document: {} };
vm.runInNewContext(fs.readFileSync(path.join(js, "i18n.js"), "utf8"), sandbox);
const i18n = sandbox.window.AOS.I18n;
const locales = ["zh-TW", "en", "ja"];
const keys = new Set(locales.flatMap(locale => i18n.keys(locale)));
const namespaces = new Set([...keys].map(key => key.split(".")[0]));
const errors = [];
const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}\p{Script=Hangul}]/u;
const placeholder = /\{([\w]+)\}/g;

function parameters(message) {
  return [...new Set([...message.matchAll(placeholder)].map(match => match[1]))].sort().join(",");
}

for (const key of keys) {
  const original = i18n.entry("zh-TW", key);
  for (const locale of locales) {
    const entry = i18n.entry(locale, key);
    const forms = typeof entry === "string" ? [entry] : Object.values(entry ?? {});
    if (!forms.length || forms.some(form => typeof form !== "string" || !form.trim())) {
      errors.push(`${locale}: missing or empty message ${key}`);
      continue;
    }
    const base = typeof original === "string" ? [original] : Object.values(original ?? {});
    if (new Set([...forms, ...base].map(parameters)).size > 1) errors.push(`${locale}: inconsistent parameters in ${key}`);
    if (typeof entry === "object" && (!Object.hasOwn(entry, "other") || !parameters(entry.other).split(",").includes("count"))) {
      errors.push(`${locale}: plural message ${key} needs an other form and a count parameter`);
    }
  }
}

// Collect literals inside ordinary code and template substitutions, ignoring source comments.
function sourceLiterals(source) {
  const tokens = [];
  const token = /\s+|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[\w$]+|=>|./sy;
  const regex = /\/(?:\\[^\r\n]|\[(?:\\[^\r\n]|[^\]\\\r\n])*\]|[^/\[\\\r\n])+\/[a-z]*/y;
  const expressionStarts = new Set(["(", "[", "{", "=", "=>", ",", ":", ";", "?", "!", "&", "|", "return", "case"]);
  let at = 0;
  function code(inTemplate = false) {
    let depth = 0;
    while (at < source.length) {
      token.lastIndex = at;
      const { 0: value, index } = token.exec(source);
      at = token.lastIndex;
      if (/^(?:\s|\/\/|\/\*)/.test(value)) continue;
      if (value === "}" && depth === 0 && inTemplate) return;
      if (value === "/" && (!tokens.length || expressionStarts.has(tokens.at(-1).value))) {
        regex.lastIndex = index;
        if (regex.test(source)) {
          tokens.push({ value: "<regex>", index });
          at = regex.lastIndex;
          continue;
        }
      }
      if (value === "{") depth++;
      if (value === "}") depth--;
      if (value === "`") {
        tokens.push({ value, index });
        template();
      } else if (value.startsWith('"') || value.startsWith("'")) {
        tokens.push({ value: value.slice(1, -1), index, literal: true });
      } else {
        tokens.push({ value, index });
      }
    }
  }
  function template() {
    let start = at;
    while (at < source.length) {
      if (source[at] === "\\") {
        at += 2;
      } else if (source[at] === "`" || source.startsWith("${", at)) {
        tokens.push({ value: source.slice(start, at), index: start, literal: true });
        if (source[at] === "`") { at++; return; }
        at += 2;
        code(true);
        start = at;
      } else {
        at++;
      }
    }
  }
  code();
  return tokens;
}

const used = new Set();
// Equipment names come from registries rather than literal translation lists in UI.
const equipment = { window: { AOS: {} } };
vm.runInNewContext(fs.readFileSync(path.join(js, "equipment.js"), "utf8"), equipment);
const E = equipment.window.AOS.Equipment;
for (const name of [...E.slots, ...E.rarities, ...Object.keys(E.STAT_DEFS), "office", "server", "midnight"]) {
  const key = "equipment." + name;
  if (!keys.has(key)) errors.push(`Missing registered equipment message ${key}`);
  used.add(key);
}
const keyPattern = /^[a-z][\w-]*(?:\.[\w-]+)+$/;
const translationCalls = new Set(["t", "copy", "announce", "original"]);
for (const file of fs.readdirSync(js).filter(file => file.endsWith(".js") && file !== "i18n.js")) {
  const source = fs.readFileSync(path.join(js, file), "utf8");
  const tokens = sourceLiterals(source);
  for (const [index, token] of tokens.entries()) {
    if (!token.literal) continue;
    const value = token.value.replace(/\\u(?:\{([\da-f]+)\}|([\da-f]{4}))/gi,
      (_, long, short) => String.fromCodePoint(parseInt(long ?? short, 16)));
    const line = source.slice(0, token.index).split("\n").length;
    if (cjk.test(value)) errors.push(`${file}:${line}: hard-coded CJK text ${JSON.stringify(value)}`);
    const previous = tokens[index - 1]?.value;
    const context = tokens[index - 2]?.value;
    const keyArgument = previous === "(" && translationCalls.has(context);
    const keyProperty = previous === ":" && /Key$/.test(context);
    if (keys.has(value)) used.add(value);
    else if (keyArgument || keyProperty || (keyPattern.test(value) && namespaces.has(value.split(".")[0]))) {
      errors.push(`${file}:${line}: unknown message key ${value}`);
    }
  }
}
for (const key of [...keys].sort()) if (!used.has(key)) errors.push(`Unused message key ${key}`);

assert.ok(!errors.length, errors.join("\n"));
console.log(`i18n: ${locales.map(locale => `${i18n.keys(locale).length} ${locale}`).join(" / ")}; all keys used, parameters matched, no hard-coded CJK in game scripts`);
