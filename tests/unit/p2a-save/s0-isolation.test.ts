import { IDBFactory } from 'fake-indexeddb';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { DB_NAME, closeDb } from '../../../src/app/save/db';
import {
  EXP_DB_NAME,
  P2A_SAVE_EXPERIMENT_ENABLED,
} from '../../../src/app/save/experiment/config';
import { useSession } from '../../../src/app/session';

const ROOT = process.cwd();
const SRC_ROOT = path.resolve(ROOT, 'src');
const EVIDENCE_DIR = path.resolve(ROOT, 'test-results/p2a-save-exp/S0/s0-isolation');

const FORBIDDEN_EXPERIMENT_FILES = [
  'src/app/save/saveCoordinator.ts',
  'src/app/save/slotLocks.ts',
  'src/app/save/saveStorage.ts',
  'src/app/save/saveTx.ts',
  'src/app/save/broadcast.ts',
];

function writeEvidence(name: string, data: unknown): void {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function isForbiddenSourceFile(relativeFile: string): boolean {
  const normalized = relativeFile.replaceAll('\\', '/');
  return (
    normalized.startsWith('src/app/save/experiment/') ||
    FORBIDDEN_EXPERIMENT_FILES.includes(normalized)
  );
}

function resolveRelativeModule(specifier: string, fromFile: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return path.resolve(candidate);
    }
  }
  return null;
}

function collectStaticModuleGraph(entries: readonly string[]): string[] {
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const media = queue.pop();
    if (!media) continue;
    const file = path.resolve(media);
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(file, 'utf8');
    const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const enqueueSpecifier = (specifier: string | undefined) => {
      if (!specifier) return;
      const resolved = resolveRelativeModule(specifier, file);
      if (resolved) queue.push(resolved);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const specifier = node.moduleSpecifier;
        if (specifier && ts.isStringLiteral(specifier)) {
          enqueueSpecifier(specifier.text);
        }
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      ) {
        const firstArgument = node.arguments[0];
        if (firstArgument && ts.isStringLiteral(firstArgument)) {
          enqueueSpecifier(firstArgument.text);
        }
      }
      ts.forEachChild(node, visit);
    };
    ts.forEachChild(sourceFile, visit);
  }
  return [...seen].sort();
}

describe('S0 default-entry isolation baseline', () => {
  it('S0-ISO-01 default P1 startup opens only the P1 DB and never the experiment DB', async () => {
    expect(P2A_SAVE_EXPERIMENT_ENABLED).toBe(false);

    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    const factory = new IDBFactory();
    const openCalls: Array<{ name: string; version: number | null }> = [];
    const deleteCalls: Array<{ name: string }> = [];
    const rawOpen = factory.open.bind(factory);
    const rawDeleteDatabase = factory.deleteDatabase.bind(factory);

    factory.open = ((name: string, version?: number) => {
      openCalls.push({
        name: String(name),
        version: typeof version === 'number' ? version : null,
      });
      return rawOpen(name, version);
    }) as IDBFactory['open'];
    factory.deleteDatabase = ((name: string) => {
      deleteCalls.push({ name: String(name) });
      return rawDeleteDatabase(name);
    }) as IDBFactory['deleteDatabase'];

    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: factory,
    });

    try {
      await useSession.getState().init();

      const observed = {
        defaultFlag: P2A_SAVE_EXPERIMENT_ENABLED,
        expectedP1DbName: DB_NAME,
        expectedExperimentDbName: EXP_DB_NAME,
        openCalls,
        deleteCalls,
        view: useSession.getState().view,
        bootError: useSession.getState().bootError,
      };
      writeEvidence('default-startup-indexeddb.json', observed);

      expect(useSession.getState().view).toBe('title');
      expect(useSession.getState().bootError).toBeNull();
      expect(openCalls.map((call) => call.name)).toContain(DB_NAME);
      expect(openCalls.every((call) => call.name === DB_NAME)).toBe(true);
      expect(openCalls.map((call) => call.name)).not.toContain(EXP_DB_NAME);
      expect(deleteCalls.map((call) => call.name)).not.toContain(EXP_DB_NAME);
      expect(deleteCalls.map((call) => call.name)).not.toContain(DB_NAME);
    } finally {
      closeDb();
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'indexedDB', originalDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, 'indexedDB');
      }
    }
  });

  it('S0-ISO-02 default P1 static graph has no experiment module and no createSaveCoordinator reference', () => {
    const entries = [
      path.join(SRC_ROOT, 'main.tsx'),
      path.join(SRC_ROOT, 'app', 'session.ts'),
    ];
    const graph = collectStaticModuleGraph(entries);
    const relativeModules = graph.map((file) =>
      path.relative(ROOT, file).replaceAll('\\', '/'),
    );
    const forbiddenMatches = relativeModules.filter(isForbiddenSourceFile);
    const coordinatorReferences = relativeModules.filter((relativeFile) => {
      const text = fs.readFileSync(path.join(ROOT, relativeFile), 'utf8');
      return /\bcreateSaveCoordinator\b/.test(text);
    });

    writeEvidence('static-dependency-graph.json', {
      roots: entries.map((file) => path.relative(ROOT, file).replaceAll('\\', '/')),
      moduleCount: relativeModules.length,
      modules: relativeModules,
      forbiddenMatches,
      createSaveCoordinatorReferences: coordinatorReferences,
      defaultFlag: P2A_SAVE_EXPERIMENT_ENABLED,
      expectedExperimentDbName: EXP_DB_NAME,
    });

    expect(P2A_SAVE_EXPERIMENT_ENABLED).toBe(false);
    expect(relativeModules).toContain('src/main.tsx');
    expect(relativeModules).toContain('src/app/session.ts');
    expect(relativeModules).toContain('src/app/save/coordinator.ts');
    expect(forbiddenMatches).toEqual([]);
    expect(coordinatorReferences).toEqual([]);
  });
});
