import { IDBFactory } from 'fake-indexeddb';
import { createExperimentStorage } from '../../src/app/save/experiment/expStorage';
import type { ExperimentStorage } from '../../src/app/save/saveStorage';

export const EXPERIMENT_TEST_GLOBAL_RESTORE_FAILED = 'EXPERIMENT_TEST_GLOBAL_RESTORE_FAILED' as const;

export class ExperimentTestGlobalRestoreError extends Error {
  readonly code = EXPERIMENT_TEST_GLOBAL_RESTORE_FAILED;
  readonly originalError: unknown;
  readonly restoreError: unknown;

  constructor(originalError: unknown, restoreError: unknown) {
    super(
      'EXPERIMENT_TEST_GLOBAL_RESTORE_FAILED: 测试进程的 indexedDB 全局描述符恢复失败。',
    );
    this.name = 'ExperimentTestGlobalRestoreError';
    this.originalError = originalError;
    this.restoreError = restoreError;
    this.cause = restoreError;
  }
}

export interface TestExperimentContext {
  storage: ExperimentStorage;
  capturedIndexedDB: IDBFactory;
}

function descriptorsEqual(
  left: PropertyDescriptor | undefined,
  right: PropertyDescriptor | undefined,
): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (
    left.configurable !== right.configurable ||
    left.enumerable !== right.enumerable
  ) {
    return false;
  }
  const leftIsData = Object.prototype.hasOwnProperty.call(left, 'value');
  const rightIsData = Object.prototype.hasOwnProperty.call(right, 'value');
  if (leftIsData !== rightIsData) return false;
  if (leftIsData) {
    return left.writable === right.writable && Object.is(left.value, right.value);
  }
  return Object.is(left.get, right.get) && Object.is(left.set, right.set);
}

/**
 * Only test-only entry point for installing fake-indexeddb as globalThis.indexedDB,
 * calling the production no-arg createExperimentStorage() factory, and restoring
 * the original descriptor after the callback settles.
 */
export async function withTestExperimentStorage<T>(
  run: (ctx: TestExperimentContext) => Promise<T> | T,
): Promise<T> {
  let originalDescriptor: PropertyDescriptor | undefined;
  let originalPresent = false;
  let installed = false;
  let result: T | undefined;
  let caught: unknown;
  let failed = false;

  try {
    originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    originalPresent = originalDescriptor !== undefined;
    if (originalDescriptor && originalDescriptor.configurable === false) {
      throw new Error(
        '无法安装 fake-indexeddb：globalThis.indexedDB 的现有属性不可配置；拒绝破坏原描述符。',
      );
    }
    const factory = new IDBFactory();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      enumerable: true,
      writable: true,
      value: factory,
    });
    installed = true;
    const storage = createExperimentStorage();
    result = await run({ storage, capturedIndexedDB: factory });
  } catch (error) {
    failed = true;
    caught = error;
  }

  if (installed) {
    let restoreError: unknown;
    try {
      if (originalPresent) {
        Object.defineProperty(globalThis, 'indexedDB', originalDescriptor as PropertyDescriptor);
        const restored = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
        if (!descriptorsEqual(restored, originalDescriptor)) {
          throw new Error('恢复后的 globalThis.indexedDB 描述符与原始描述符不一致。');
        }
      } else if (Object.prototype.hasOwnProperty.call(globalThis, 'indexedDB')) {
        const deleted = Reflect.deleteProperty(globalThis, 'indexedDB');
        if (!deleted || Object.prototype.hasOwnProperty.call(globalThis, 'indexedDB')) {
          throw new Error('无法删除测试安装的 globalThis.indexedDB 属性。');
        }
      }
    } catch (error) {
      restoreError = error;
    }

    if (restoreError !== undefined) {
      throw new ExperimentTestGlobalRestoreError(
        failed ? caught : undefined,
        restoreError,
      );
    }
  }

  if (failed) throw caught;
  return result as T;
}
