import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import enServer from '@/locales/en-server.json';
import en from '@/locales/en.json';
import { language, said, t } from './i18n';

const SRC = join(import.meta.dirname, '..');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
  (path) => /\.tsx?$/.test(path) && !/\.test\./.test(path),
);

/** Every text asked for by `t('…')`, with its `context`. */
function askedFor(path: string): string[] {
  const text = readFileSync(join(SRC, path), 'utf8');
  if (!text.includes('/i18n')) return [];
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const keys: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === 't') {
      const [key, values] = node.arguments;
      const property =
        values &&
        ts.isObjectLiteralExpression(values) &&
        values.properties.find((each) => each.name?.getText(file) === 'context');
      const context =
        property && ts.isPropertyAssignment(property) && ts.isStringLiteral(property.initializer)
          ? property.initializer.text
          : null;
      if (key && ts.isStringLiteralLike(key))
        keys.push(context ? `${key.text}_${context}` : key.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return keys;
}

const placeholders = (text: string) => [...new Set(text.match(/\{\{\w+\}\}/g))].toSorted();

describe('i18n', () => {
  it('has the English of every text, with the same things put in, and German as written', () => {
    const missing = files.flatMap(askedFor).filter((key) => !(key in en));
    expect(missing, 'missing in locales/en.json').toEqual([]);
    for (const [german, english] of [...Object.entries(en), ...Object.entries(enServer)])
      expect(placeholders(english), german).toEqual(placeholders(german));

    // Without a choice: German, the key itself – its „.“, „:“, „/“ and „&“ too.
    expect(language).toBe('de');
    for (const key of Object.keys(en).filter((each) => !/_[a-z]+$|\{\{/.test(each)))
      expect(t(key)).toBe(key);
    expect(t('Seite {{value}} von {{number}}', { value: 1, number: 2 })).toBe('Seite 1 von 2');
    expect(said('Diese Datei ist leer.')).toBe('Diese Datei ist leer.');
  });
});
