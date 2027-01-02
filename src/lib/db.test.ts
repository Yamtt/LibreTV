import { beforeEach, describe, expect, it, vi } from 'vitest';

const { readLiveRows, readSearchRows, readHistoryRows } = vi.hoisted(() => ({
  readLiveRows: vi.fn(),
  readSearchRows: vi.fn(),
  readHistoryRows: vi.fn(),
}));

vi.mock('dexie', () => ({
  default: class {
    liveProbe = { toArray: readLiveRows };
    searchHistory = {
      orderBy: () => ({
        reverse: () => ({
          limit: () => ({ toArray: readSearchRows }),
        }),
      }),
    };
    history = {
      orderBy: () => ({
        reverse: () => ({
          limit: () => ({ toArray: readHistoryRows }),
        }),
      }),
    };
    version() { return this; }
    stores() { return this; }
  },
}));

import { loadHistory, loadLiveProbeResults, loadSearchHistory } from './db';

describe('IndexedDB cached reads', () => {
  beforeEach(() => {
    readLiveRows.mockReset().mockResolvedValue([]);
    readSearchRows.mockReset().mockResolvedValue([]);
    readHistoryRows.mockReset().mockResolvedValue([]);
  });

  it('keeps valid history rows and ignores malformed IndexedDB records', async () => {
    const valid = {
      id: 'source_video',
      sourceKey: 'source',
      vodId: 'video',
      title: '有效记录',
      episodeIndex: 0,
      totalEpisodes: 1,
      playbackPosition: 20,
      duration: 100,
      timestamp: 10,
    };
    readHistoryRows.mockResolvedValueOnce([
      valid,
      { ...valid, title: 12 },
      { ...valid, timestamp: Number.NaN },
      null,
    ]);

    await expect(loadHistory()).resolves.toEqual([valid]);
    readHistoryRows.mockRejectedValueOnce(new Error('IndexedDB unavailable'));
    await expect(loadHistory()).resolves.toEqual([]);
  });

  it('keeps valid live probe rows and drops malformed rows', async () => {
    readLiveRows.mockResolvedValue([
      { url: 'https://live.example.com/ok.m3u8', ok: true, timestamp: 10 },
      { url: 'https://live.example.com/bad-time.m3u8', ok: true, timestamp: '10' },
      { url: 'https://live.example.com/bad-ms.m3u8', ok: false, timestamp: 11, ms: 'slow' },
      null,
    ]);

    expect(await loadLiveProbeResults()).toEqual({
      'https://live.example.com/ok.m3u8': { url: 'https://live.example.com/ok.m3u8', ok: true, timestamp: 10 },
    });
  });

  it('returns an empty probe cache when IndexedDB read fails or is not an array', async () => {
    readLiveRows.mockRejectedValueOnce(new Error('IndexedDB unavailable'));
    await expect(loadLiveProbeResults()).resolves.toEqual({});

    readLiveRows.mockResolvedValueOnce({});
    await expect(loadLiveProbeResults()).resolves.toEqual({});
  });

  it('filters malformed search history and falls back to an empty list on read failure', async () => {
    readSearchRows.mockResolvedValueOnce([
      { text: '有效搜索', timestamp: 10 },
      { text: 12, timestamp: 11 },
      { text: '无效时间', timestamp: Number.NaN },
    ]);
    await expect(loadSearchHistory()).resolves.toEqual([{ text: '有效搜索', timestamp: 10 }]);

    readSearchRows.mockRejectedValueOnce(new Error('IndexedDB unavailable'));
    await expect(loadSearchHistory()).resolves.toEqual([]);
  });
});
