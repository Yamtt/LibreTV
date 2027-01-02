'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ErrorState } from '@/components/states';
import { db } from '@/lib/db';

function deleteIndexedDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error(`无法删除数据库 ${name}`));
    request.onblocked = () => reject(new Error(`数据库 ${name} 仍被其他页面占用`));
  });
}

async function clearIndexedDatabases(): Promise<void> {
  db.close();
  const knownNames = ['libretv'];
  const databases =
    typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
  const names = new Set([
    ...knownNames,
    ...databases.flatMap((database) => (database.name ? [database.name] : [])),
  ]);
  await Promise.all([...names].map(deleteIndexedDatabase));
}

/**
 * 路由段级错误边界：捕获页面渲染/数据异常，避免落到 Next 默认英文白屏。
 * 刻意不放 Header——它依赖 zustand store，若异常源正是 store 会二次崩溃。
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState('');

  useEffect(() => {
    console.error('[LibreTV] 页面渲染异常:', error);
  }, [error]);

  const clearLocalDataAndReload = async () => {
    setClearing(true);
    setClearError('');
    const failures: string[] = [];
    try {
      localStorage.clear();
    } catch {
      failures.push('localStorage');
    }
    try {
      sessionStorage.clear();
    } catch {
      failures.push('sessionStorage');
    }
    try {
      await clearIndexedDatabases();
    } catch {
      failures.push('IndexedDB');
    }
    try {
      if ('caches' in window) {
        const names = await caches.keys();
        await Promise.all(names.map((name) => caches.delete(name)));
      }
    } catch {
      failures.push('Cache Storage');
    }

    if (failures.length > 0) {
      setClearError(`以下本地数据未能清除：${failures.join('、')}。请关闭其他 LibreTV 标签页后重试。`);
      setClearing(false);
      return;
    }
    window.location.reload();
  };

  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-1 flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3">
          <ErrorState message={error.message || '未知错误'} onRetry={reset} retryLabel="重试" />
          {error.digest && (
            <p className="max-w-md break-all text-center text-xs text-faint">
              错误编号：{error.digest}
            </p>
          )}
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => void clearLocalDataAndReload()}
            disabled={clearing}
          >
            {clearing ? '正在清除本地数据…' : '清除本地数据并重试'}
          </button>
          {clearError && <p role="alert" className="max-w-md text-center text-xs text-danger">{clearError}</p>}
        </div>
      </main>
      <footer className="border-t border-line py-4">
        <p className="text-center text-xs text-faint">
          问题持续存在？{' '}
          <Link href="/" className="hover:text-accent">
            返回首页
          </Link>
        </p>
      </footer>
    </div>
  );
}
