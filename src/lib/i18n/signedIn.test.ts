/**
 * signedIn.json is not loaded on public pages. This walks every file a public page or the root
 * layout imports and fails if one of them names a key that lives there.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import common from './locales/en/common.json';
import signedIn from './locales/en/signedIn.json';

const root = resolve(__dirname, '../../..');

const filesUnder = (dir: string): string[] =>
  readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(dir, name));

/** The web file behind an import specifier, or null for a package. */
function resolveImport(spec: string, from: string): string | null {
  if (!spec.startsWith('@/') && !spec.startsWith('.')) return null;
  const base = spec.startsWith('@/') ? `src/${spec.slice(2)}` : join(dirname(from), spec);
  const endings = ['.web.tsx', '.web.ts', '.ts', '.tsx', '', '/index.web.tsx', '/index.ts'];
  const found = [...endings, '/index.tsx']
    .map((ending) => base + ending)
    .find((file) => existsSync(join(root, file)) && statSync(join(root, file)).isFile());
  return found && /\.tsx?$/.test(found) ? found : null;
}

const code = (file: string) =>
  readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');

function publicFiles(): string[] {
  const seen = new Set(['app/_layout.tsx', ...filesUnder('app/(public)')]);
  const imports = /^(?:import|export)\s+(?!type\s)[^'";]*?(?:from\s+)?'([^']+)'/gm;
  for (const file of seen) {
    for (const [, spec] of code(file).matchAll(imports)) {
      const next = resolveImport(spec ?? '', file);
      if (next) seen.add(next);
    }
  }
  return [...seen];
}

/** Not translation users: they hold permission names, reserved addresses and table names. */
const IGNORE = ['config/permissions.ts', 'config/reservedSlugs.ts', 'database.types.ts'];

describe('translation split', () => {
  it('no key is in both files', () => {
    expect(Object.keys(signedIn).filter((key) => key in common)).toEqual([]);
  });

  it('public pages use no signed-in text', () => {
    const files = publicFiles().filter((file) => !IGNORE.some((end) => file.endsWith(end)));
    expect(files.length).toBeGreaterThan(50);
    const patterns = Object.entries(signedIn).map(([key, value]) => {
      const children = Object.keys(value).map((child) => child.replace(/_(one|other)$/, ''));
      return new RegExp(`['"\`]${key}\\.((${children.join('|')})(?![A-Za-z0-9])|\\$\\{)`);
    });
    const hits = files.flatMap((file) => {
      const source = code(file);
      return patterns.filter((p) => p.test(source)).map((p) => `${file}: ${p.source}`);
    });
    expect(hits).toEqual([]);
  });
});
