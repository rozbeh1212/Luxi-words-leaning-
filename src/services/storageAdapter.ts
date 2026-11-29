import type {
  CefrLevel,
  CustomPacksData,
  LexiCoreBackup,
  MiniStory,
  UserStats,
  UserWordRecord,
  WordEntry,
} from '../types/schema';
import { createEmptyStats } from './progressEngine';

const DB_NAME = 'LexiCoreDB';
const DB_VERSION = 1;
const STORE_PROGRESS = 'user_progress';
const STORE_STATS = 'user_stats';
const STORE_PACKS = 'custom_packs';

const LS_PROGRESS_KEY = 'lexicore_user_progress_v1';
const LS_STATS_KEY = 'lexicore_user_stats_v1';
const LS_PACKS_KEY = 'lexicore_custom_packs_v1';

const VALID_CEFR = new Set<CefrLevel>(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

export type StorageBackend = 'indexeddb' | 'localstorage' | 'memory';

export interface StorageSnapshot {
  progress: Record<string, UserWordRecord>;
  stats: UserStats;
  customPacks: CustomPacksData;
  backend: StorageBackend;
}

class ResilientStorageAdapter {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private activeBackend: StorageBackend = 'indexeddb';
  private memoryFallback: {
    progress: Record<string, UserWordRecord>;
    stats: UserStats;
    customPacks: CustomPacksData;
  } = {
    progress: {},
    stats: createEmptyStats(),
    customPacks: { words: null, stories: null },
  };

  private openDatabase(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      if (typeof window === 'undefined' || !('indexedDB' in window)) {
        this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
        resolve(null);
        return;
      }

      try {
        const request = window.indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_PROGRESS)) {
            db.createObjectStore(STORE_PROGRESS, { keyPath: 'wordId' });
          }
          if (!db.objectStoreNames.contains(STORE_STATS)) {
            db.createObjectStore(STORE_STATS);
          }
          if (!db.objectStoreNames.contains(STORE_PACKS)) {
            db.createObjectStore(STORE_PACKS);
          }
        };

        request.onsuccess = () => {
          this.activeBackend = 'indexeddb';
          resolve(request.result);
        };

        request.onerror = () => {
          this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
          resolve(null);
        };

        request.onblocked = () => {
          this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
          resolve(null);
        };
      } catch {
        this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
        resolve(null);
      }
    });

    return this.dbPromise;
  }

  private hasLocalStorage(): boolean {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return false;
      const probe = '__lexicore_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return true;
    } catch {
      return false;
    }
  }

  private readLocalJson<T>(key: string, fallback: T): T {
    if (!this.hasLocalStorage()) return fallback;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private writeLocalJson<T>(key: string, value: T): void {
    if (!this.hasLocalStorage()) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors cleanly
    }
  }

  async loadAll(): Promise<StorageSnapshot> {
    const db = await this.openDatabase();

    if (db) {
      try {
        const [progressList, stats, wordsPack, storiesPack] = await Promise.all([
          this.idbGetAll<UserWordRecord>(db, STORE_PROGRESS),
          this.idbGet<UserStats>(db, STORE_STATS, 'singleton'),
          this.idbGet<WordEntry[] | null>(db, STORE_PACKS, 'words'),
          this.idbGet<MiniStory[] | null>(db, STORE_PACKS, 'stories'),
        ]);

        const progress: Record<string, UserWordRecord> = {};
        for (const record of progressList) {
          if (record && record.wordId) {
            progress[record.wordId] = record;
          }
        }

        return {
          progress,
          stats: stats ?? createEmptyStats(),
          customPacks: {
            words: wordsPack ?? null,
            stories: storiesPack ?? null,
          },
          backend: 'indexeddb',
        };
      } catch {
        this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
      }
    }

    if (this.activeBackend === 'localstorage') {
      return {
        progress: this.readLocalJson<Record<string, UserWordRecord>>(LS_PROGRESS_KEY, {}),
        stats: this.readLocalJson<UserStats>(LS_STATS_KEY, createEmptyStats()),
        customPacks: this.readLocalJson<CustomPacksData>(LS_PACKS_KEY, {
          words: null,
          stories: null,
        }),
        backend: 'localstorage',
      };
    }

    return {
      progress: { ...this.memoryFallback.progress },
      stats: { ...this.memoryFallback.stats },
      customPacks: { ...this.memoryFallback.customPacks },
      backend: 'memory',
    };
  }

  async saveWordRecord(record: UserWordRecord): Promise<void> {
    const db = await this.openDatabase();
    if (db) {
      try {
        await this.idbPut(db, STORE_PROGRESS, record);
        return;
      } catch {
        this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
      }
    }

    if (this.activeBackend === 'localstorage') {
      const current = this.readLocalJson<Record<string, UserWordRecord>>(LS_PROGRESS_KEY, {});
      current[record.wordId] = record;
      this.writeLocalJson(LS_PROGRESS_KEY, current);
      return;
    }

    this.memoryFallback.progress[record.wordId] = record;
  }

  async deleteWordRecord(wordId: string): Promise<void> {
    const db = await this.openDatabase();
    if (db) {
      try {
        await this.idbDelete(db, STORE_PROGRESS, wordId);
        return;
      } catch {
        this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
      }
    }

    if (this.activeBackend === 'localstorage') {
      const current = this.readLocalJson<Record<string, UserWordRecord>>(LS_PROGRESS_KEY, {});
      delete current[wordId];
      this.writeLocalJson(LS_PROGRESS_KEY, current);
      return;
    }

    delete this.memoryFallback.progress[wordId];
  }

  async saveStats(stats: UserStats): Promise<void> {
    const db = await this.openDatabase();
    if (db) {
      try {
        await this.idbPut(db, STORE_STATS, stats, 'singleton');
        return;
      } catch {
        this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
      }
    }

    if (this.activeBackend === 'localstorage') {
      this.writeLocalJson(LS_STATS_KEY, stats);
      return;
    }

    this.memoryFallback.stats = stats;
  }

  async saveCustomPacks(packs: CustomPacksData): Promise<void> {
    const db = await this.openDatabase();
    if (db) {
      try {
        await Promise.all([
          this.idbPut(db, STORE_PACKS, packs.words, 'words'),
          this.idbPut(db, STORE_PACKS, packs.stories, 'stories'),
        ]);
        return;
      } catch {
        this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
      }
    }

    if (this.activeBackend === 'localstorage') {
      this.writeLocalJson(LS_PACKS_KEY, packs);
      return;
    }

    this.memoryFallback.customPacks = packs;
  }

  async replaceAllProgressAndStats(
    progress: Record<string, UserWordRecord>,
    stats: UserStats,
    customPacks?: CustomPacksData
  ): Promise<void> {
    const db = await this.openDatabase();
    if (db) {
      try {
        await this.idbClear(db, STORE_PROGRESS);
        const entries = Object.values(progress);
        for (const rec of entries) {
          await this.idbPut(db, STORE_PROGRESS, rec);
        }
        await this.idbPut(db, STORE_STATS, stats, 'singleton');
        if (customPacks) {
          await this.idbPut(db, STORE_PACKS, customPacks.words, 'words');
          await this.idbPut(db, STORE_PACKS, customPacks.stories, 'stories');
        }
        return;
      } catch {
        this.activeBackend = this.hasLocalStorage() ? 'localstorage' : 'memory';
      }
    }

    if (this.activeBackend === 'localstorage') {
      this.writeLocalJson(LS_PROGRESS_KEY, progress);
      this.writeLocalJson(LS_STATS_KEY, stats);
      if (customPacks) {
        this.writeLocalJson(LS_PACKS_KEY, customPacks);
      }
      return;
    }

    this.memoryFallback.progress = { ...progress };
    this.memoryFallback.stats = { ...stats };
    if (customPacks) {
      this.memoryFallback.customPacks = { ...customPacks };
    }
  }

  async resetProgressOnly(): Promise<void> {
    await this.replaceAllProgressAndStats({}, createEmptyStats());
  }

  /**
   * Validates incoming words against WordEntry schema, filters duplicate IDs,
   * deep-merges by `id` into the stored words pack, and persists cleanly.
   */
  async mergeWords(newWords: WordEntry[]): Promise<WordEntry[]> {
    const snapshot = await this.loadAll();
    const existing = snapshot.customPacks.words ?? [];
    const merged = mergeWords(newWords, existing);
    await this.saveCustomPacks({
      ...snapshot.customPacks,
      words: merged,
    });
    return merged;
  }

  /**
   * Validates incoming stories against MiniStory schema, filters duplicate IDs,
   * deep-merges by `id` into the stored stories pack, and persists cleanly.
   */
  async mergeStories(newStories: MiniStory[]): Promise<MiniStory[]> {
    const snapshot = await this.loadAll();
    const existing = snapshot.customPacks.stories ?? [];
    const merged = mergeStories(newStories, existing);
    await this.saveCustomPacks({
      ...snapshot.customPacks,
      stories: merged,
    });
    return merged;
  }

  private idbGetAll<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  }

  private idbGet<T>(db: IDBDatabase, storeName: string, key: IDBValidKey): Promise<T | undefined> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  }

  private idbPut<T>(
    db: IDBDatabase,
    storeName: string,
    value: T,
    key?: IDBValidKey
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = key !== undefined ? store.put(value, key) : store.put(value);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  private idbDelete(db: IDBDatabase, storeName: string, key: IDBValidKey): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  private idbClear(db: IDBDatabase, storeName: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.clear();
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
}

export const storageAdapter = new ResilientStorageAdapter();

export interface ValidationResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export function validateWordsPack(raw: unknown): ValidationResult<WordEntry[]> {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'فایل باید یک آرایه‌ی غیرخالی از لغات باشد.' };
  }

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Partial<WordEntry> | null;
    if (!item || typeof item !== 'object') {
      return { ok: false, error: `آیتم شماره‌ی ${i + 1} یک آبجکت معتبر نیست.` };
    }
    if (typeof item.id !== 'string' || !item.id.trim()) {
      return { ok: false, error: `آیتم شماره‌ی ${i + 1} فاقد فیلد id است.` };
    }
    if (typeof item.word !== 'string' || !item.word.trim()) {
      return { ok: false, error: `لغت با شناسه‌ی ${item.id} فاقد فیلد word است.` };
    }
    if (typeof item.frequencyRank !== 'number' || Number.isNaN(item.frequencyRank)) {
      return { ok: false, error: `لغت "${item.word}" فاقد frequencyRank عددی است.` };
    }
    if (!item.overallCefr || !VALID_CEFR.has(item.overallCefr)) {
      return { ok: false, error: `سطح CEFR لغت "${item.word}" معتبر نیست (A1 تا C2).` };
    }
    if (!item.phonetics || typeof item.phonetics.us !== 'string' || typeof item.phonetics.uk !== 'string') {
      return { ok: false, error: `بخش phonetics لغت "${item.word}" ناقص است.` };
    }
    if (!Array.isArray(item.senses) || item.senses.length === 0) {
      return { ok: false, error: `لغت "${item.word}" باید حداقل یک معنا در senses داشته باشد.` };
    }
    for (const sense of item.senses) {
      if (
        !sense ||
        typeof sense.senseId !== 'string' ||
        typeof sense.englishDefinition !== 'string' ||
        typeof sense.persianLivingMeaning !== 'string' ||
        !Array.isArray(sense.examples)
      ) {
        return { ok: false, error: `ساختار یکی از معانی لغت "${item.word}" ناقص است.` };
      }
    }
    if (!item.persianTraps || typeof item.persianTraps !== 'object') {
      return { ok: false, error: `بخش persianTraps در لغت "${item.word}" وجود ندارد.` };
    }
    if (!item.etymology || typeof item.etymology.origin !== 'string' || !Array.isArray(item.etymology.wordFamily)) {
      return { ok: false, error: `بخش etymology در لغت "${item.word}" ناقص است.` };
    }
  }

  return { ok: true, data: raw as WordEntry[] };
}

export function validateStoriesPack(raw: unknown): ValidationResult<MiniStory[]> {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'فایل داستان باید یک آرایه‌ی غیرخالی باشد.' };
  }

  for (let i = 0; i < raw.length; i++) {
    const story = raw[i] as Partial<MiniStory> | null;
    if (!story || typeof story !== 'object') {
      return { ok: false, error: `داستان شماره‌ی ${i + 1} ساختار معتبری ندارد.` };
    }
    if (typeof story.id !== 'string' || !story.id.trim() || typeof story.title !== 'string') {
      return { ok: false, error: `داستان شماره‌ی ${i + 1} فاقد id یا title است.` };
    }
    if (!story.cefr || !VALID_CEFR.has(story.cefr)) {
      return { ok: false, error: `سطح CEFR داستان "${story.title}" معتبر نیست.` };
    }
    if (!Array.isArray(story.targetWordIds) || !Array.isArray(story.lines) || story.lines.length === 0) {
      return { ok: false, error: `داستان "${story.title}" باید targetWordIds و حداقل یک خط دیالوگ داشته باشد.` };
    }
    for (const line of story.lines) {
      if (!line || typeof line.speaker !== 'string' || typeof line.en !== 'string' || typeof line.fa !== 'string') {
        return { ok: false, error: `ساختار دیالوگ‌های داستان "${story.title}" ناقص است.` };
      }
    }
  }

  return { ok: true, data: raw as MiniStory[] };
}

export function validateBackupSnapshot(raw: unknown): ValidationResult<LexiCoreBackup> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'فایل پشتیبان ساختار JSON معتبری ندارد.' };
  }
  const obj = raw as Partial<LexiCoreBackup>;
  if (obj.version !== 1) {
    return { ok: false, error: 'نسخه‌ی فایل پشتیبان پشتیبانی نمی‌شود.' };
  }
  if (!obj.userProgress || typeof obj.userProgress !== 'object') {
    return { ok: false, error: 'بخش userProgress در فایل پشتیبان یافت نشد.' };
  }
  if (!obj.userStats || typeof obj.userStats !== 'object') {
    return { ok: false, error: 'بخش userStats در فایل پشتیبان یافت نشد.' };
  }
  const customPacks: CustomPacksData = {
    words: null,
    stories: null,
  };
  if (obj.customPacks?.words) {
    const wordsRes = validateWordsPack(obj.customPacks.words);
    if (!wordsRes.ok) return { ok: false, error: `بسته‌ی لغات پشتیبان نامعتبر است: ${wordsRes.error}` };
    customPacks.words = wordsRes.data ?? null;
  }
  if (obj.customPacks?.stories) {
    const storiesRes = validateStoriesPack(obj.customPacks.stories);
    if (!storiesRes.ok) return { ok: false, error: `بسته‌ی داستان پشتیبان نامعتبر است: ${storiesRes.error}` };
    customPacks.stories = storiesRes.data ?? null;
  }

  return {
    ok: true,
    data: {
      version: 1,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      userProgress: obj.userProgress,
      userStats: {
        dailyStreak: Number(obj.userStats.dailyStreak) || 0,
        lastActiveDate: typeof obj.userStats.lastActiveDate === 'string' ? obj.userStats.lastActiveDate : '',
        totalReviewsCompleted: Number(obj.userStats.totalReviewsCompleted) || 0,
        historyByDate: obj.userStats.historyByDate ?? {},
        morningReviewsCount: Math.max(0, Number(obj.userStats.morningReviewsCount) || 0),
        nightReviewsCount: Math.max(0, Number(obj.userStats.nightReviewsCount) || 0),
      },
      customPacks,
    },
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function deepMergeObjects<T>(base: T, incoming: T): T {
  if (!isPlainObject(base) || !isPlainObject(incoming)) {
    return incoming;
  }
  const result: Record<string, unknown> = { ...base };
  for (const key of Object.keys(incoming)) {
    const nextVal = incoming[key];
    const prevVal = result[key];
    if (nextVal === undefined) continue;
    if (isPlainObject(prevVal) && isPlainObject(nextVal)) {
      result[key] = deepMergeObjects(prevVal, nextVal);
    } else if (Array.isArray(prevVal) && Array.isArray(nextVal)) {
      result[key] = nextVal.length > 0 ? nextVal : prevVal;
    } else if (typeof nextVal === 'string') {
      result[key] = nextVal.trim().length > 0 ? nextVal : prevVal;
    } else {
      result[key] = nextVal;
    }
  }
  return result as T;
}

/**
 * Performs deep merging of catalog entries (words.json / stories.json) keyed by unique `id`.
 * Preserves existing nested fields when incoming records omit optional properties and updates matching IDs cleanly.
 */
export function deepMergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    if (item && typeof item.id === 'string' && item.id.trim()) {
      map.set(item.id.trim(), item);
    }
  }
  for (const item of incoming) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
    const key = item.id.trim();
    const prev = map.get(key);
    map.set(key, prev ? deepMergeObjects(prev, item) : item);
  }
  return Array.from(map.values());
}

export function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  return deepMergeById(existing, incoming);
}

/**
 * Validates incoming words against the WordEntry schema (discarding malformed/partial fragments),
 * filters duplicate IDs within the batch, and deep-merges by `id` with existing words.
 */
export function mergeWords(
  newWords: WordEntry[],
  existingWords: WordEntry[] = []
): WordEntry[] {
  if (!Array.isArray(newWords) || newWords.length === 0) {
    return [...existingWords];
  }

  const seenIncomingIds = new Set<string>();
  const validIncoming: WordEntry[] = [];

  for (const candidate of newWords) {
    if (!candidate || typeof candidate !== 'object') continue;
    const singleCheck = validateWordsPack([candidate]);
    if (!singleCheck.ok || !singleCheck.data || singleCheck.data.length === 0) {
      continue;
    }
    const validWord = singleCheck.data[0];
    const idKey = validWord.id.trim().toLowerCase();
    if (!idKey || seenIncomingIds.has(idKey)) {
      continue;
    }
    seenIncomingIds.add(idKey);
    validIncoming.push(validWord);
  }

  // Case-insensitive ID deep merge while preserving canonical order
  const map = new Map<string, WordEntry>();
  for (const item of existingWords) {
    if (item && typeof item.id === 'string' && item.id.trim()) {
      map.set(item.id.trim().toLowerCase(), item);
    }
  }
  for (const item of validIncoming) {
    const key = item.id.trim().toLowerCase();
    const prev = map.get(key);
    map.set(key, prev ? deepMergeObjects(prev, item) : item);
  }
  return Array.from(map.values());
}

/**
 * Validates incoming stories against the MiniStory schema (discarding malformed/partial fragments),
 * filters duplicate IDs within the batch, and deep-merges by `id` with existing stories.
 */
export function mergeStories(
  newStories: MiniStory[],
  existingStories: MiniStory[] = []
): MiniStory[] {
  if (!Array.isArray(newStories) || newStories.length === 0) {
    return [...existingStories];
  }

  const seenIncomingIds = new Set<string>();
  const validIncoming: MiniStory[] = [];

  for (const candidate of newStories) {
    if (!candidate || typeof candidate !== 'object') continue;
    const singleCheck = validateStoriesPack([candidate]);
    if (!singleCheck.ok || !singleCheck.data || singleCheck.data.length === 0) {
      continue;
    }
    const validStory = singleCheck.data[0];
    const idKey = validStory.id.trim().toLowerCase();
    if (!idKey || seenIncomingIds.has(idKey)) {
      continue;
    }
    seenIncomingIds.add(idKey);
    validIncoming.push(validStory);
  }

  const map = new Map<string, MiniStory>();
  for (const item of existingStories) {
    if (item && typeof item.id === 'string' && item.id.trim()) {
      map.set(item.id.trim().toLowerCase(), item);
    }
  }
  for (const item of validIncoming) {
    const key = item.id.trim().toLowerCase();
    const prev = map.get(key);
    map.set(key, prev ? deepMergeObjects(prev, item) : item);
  }
  return Array.from(map.values());
}

const VALID_REGISTERS = new Set(['formal', 'neutral', 'casual', 'slang', 'literary']);
const VALID_GENRES = new Set(['Noir & Crime', 'Workplace Banter', 'Everyday Life', 'Sci-Fi']);

function stripMarkdownFences(raw: string): string {
  let cleaned = raw.replace(/^\uFEFF/, '').trim();
  // Remove leading ```json or ``` even when closing fence was cut off
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '');
  cleaned = cleaned.replace(/\s*```\s*$/, '');
  return cleaned.trim();
}

/**
 * Removes trailing commas before } or ] strictly outside string literals.
 */
function removeTrailingCommas(text: string): string {
  let out = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === ',') {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (j < text.length && (text[j] === '}' || text[j] === ']')) {
        continue; // Skip trailing comma
      }
    }

    out += ch;
  }

  return out;
}

function tryParseJsonString(text: string): { ok: true; value: unknown } | { ok: false } {
  const cleaned = stripMarkdownFences(text);
  if (!cleaned) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(cleaned) };
  } catch {
    try {
      return { ok: true, value: JSON.parse(removeTrailingCommas(cleaned)) };
    } catch {
      return { ok: false };
    }
  }
}

/**
 * Decodes a partial/truncated JSON string value starting right after its opening quote.
 * Used when an AI Studio envelope like {"response":"[{\"id\":... is cut off mid-stream.
 */
function decodePartialJsonString(text: string, contentStart: number): string {
  let out = '';
  for (let i = contentStart; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      break;
    }
    if (ch === '\\') {
      if (i + 1 >= text.length) break; // Dangling trailing backslash at truncation point
      const next = text[++i];
      switch (next) {
        case '"':
          out += '"';
          break;
        case '\\':
          out += '\\';
          break;
        case '/':
          out += '/';
          break;
        case 'b':
          out += '\b';
          break;
        case 'f':
          out += '\f';
          break;
        case 'n':
          out += '\n';
          break;
        case 'r':
          out += '\r';
          break;
        case 't':
          out += '\t';
          break;
        case 'u': {
          const hex = text.slice(i + 1, i + 5);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            out += String.fromCharCode(parseInt(hex, 16));
            i += 4;
          } else {
            return out; // Truncated unicode escape at EOF
          }
          break;
        }
        default:
          out += next;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

const WRAPPER_ARRAY_KEYS = new Set([
  'words',
  'stories',
  'items',
  'data',
  'results',
  'entries',
  'list',
  'catalog',
  'vocabulary',
  'pack',
]);

/**
 * Scans a truncated JSON stream (array or wrapper object like {"words":[... or {"stories":[...)
 * and extracts every complete, balanced item object while discarding any incomplete truncated tail.
 */
function extractCompleteObjectsFromTruncatedJson(rawText: string): {
  items: unknown[];
  droppedIncompleteTail: boolean;
} {
  let text = stripMarkdownFences(rawText);

  // If truncated inside an outer stringified envelope: {"response":"[{\"id\":...
  const envelopeMatch = text.match(
    /^\s*\{\s*"(?:response|text|output|content|result|data)"\s*:\s*"/
  );
  if (envelopeMatch) {
    text = decodePartialJsonString(text, envelopeMatch[0].length);
  }

  // Strip any leading prose before the first JSON delimiter
  const firstBracket = text.indexOf('[');
  const firstBrace = text.indexOf('{');
  const startPos =
    firstBracket === -1
      ? firstBrace
      : firstBrace === -1
        ? firstBracket
        : Math.min(firstBracket, firstBrace);
  if (startPos > 0) {
    text = text.slice(startPos);
  }

  const items: unknown[] = [];
  const stack: Array<{ ch: '{' | '['; key?: string }> = [];
  let inString = false;
  let escaped = false;
  let stringStart = -1;
  let lastStringLiteral = '';
  let pendingKey = '';
  let elemStart = -1;
  let elemTargetDepth = -1;
  let sawUnclosedTail = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
        lastStringLiteral = text.slice(stringStart + 1, i);
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      stringStart = i;
      continue;
    }

    if (ch === ':') {
      pendingKey = lastStringLiteral.toLowerCase();
      continue;
    }

    if (ch === ',') {
      pendingKey = '';
      continue;
    }

    if (ch === '[') {
      stack.push({ ch: '[', key: pendingKey });
      pendingKey = '';
      continue;
    }

    if (ch === '{') {
      // Detect an object element directly inside root [...] OR inside {"words":[...]} / {"stories":[...]}
      const isRootArrayElem = stack.length === 1 && stack[0].ch === '[';
      const isWrappedArrayElem =
        stack.length === 2 &&
        stack[0].ch === '{' &&
        stack[1].ch === '[' &&
        Boolean(stack[1].key && WRAPPER_ARRAY_KEYS.has(stack[1].key));
      if (elemStart === -1 && (isRootArrayElem || isWrappedArrayElem)) {
        elemStart = i;
        elemTargetDepth = stack.length;
      }
      stack.push({ ch: '{', key: pendingKey });
      pendingKey = '';
      continue;
    }

    if (ch === '}') {
      if (stack.length > 0 && stack[stack.length - 1].ch === '{') {
        stack.pop();
        if (elemStart !== -1 && stack.length === elemTargetDepth) {
          const slice = text.slice(elemStart, i + 1);
          const parsed = tryParseJsonString(slice);
          if (parsed.ok && parsed.value && typeof parsed.value === 'object') {
            items.push(parsed.value);
          }
          elemStart = -1;
          elemTargetDepth = -1;
        }
      }
      continue;
    }

    if (ch === ']') {
      if (stack.length > 0 && stack[stack.length - 1].ch === '[') {
        stack.pop();
      }
    }
  }

  if (elemStart !== -1 || inString || stack.length > 0) {
    sawUnclosedTail = true;
  }

  // Fallback: if no array elements were extracted (e.g. a single object missing closing braces),
  // attempt clean structural closing after the last complete key-value boundary.
  if (items.length === 0 && text.trim().startsWith('{')) {
    const repairedSingle = attemptCloseSingleObject(text);
    if (repairedSingle) {
      items.push(repairedSingle);
      sawUnclosedTail = true;
    }
  }

  return {
    items,
    droppedIncompleteTail: sawUnclosedTail,
  };
}

function attemptCloseSingleObject(text: string): unknown | null {
  const cleaned = removeTrailingCommas(text.trim());
  // Walk backwards from each safe structural cutpoint (}, ], or , outside string) and try closing delimiters
  const cutPoints: number[] = [cleaned.length];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '}' || ch === ']' || ch === ',') cutPoints.push(i + 1);
  }

  for (let idx = cutPoints.length - 1; idx >= 0; idx--) {
    let prefix = cleaned.slice(0, cutPoints[idx]).trim();
    if (!prefix) continue;
    if (prefix.endsWith(',')) prefix = prefix.slice(0, -1).trim();

    const stack: Array<'{' | '['> = [];
    let str = false;
    let esc = false;
    for (let i = 0; i < prefix.length; i++) {
      const ch = prefix[i];
      if (str) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') str = false;
        continue;
      }
      if (ch === '"') str = true;
      else if (ch === '{' || ch === '[') stack.push(ch);
      else if (ch === '}' && stack[stack.length - 1] === '{') stack.pop();
      else if (ch === ']' && stack[stack.length - 1] === '[') stack.pop();
    }

    if (str) continue;
    let suffix = '';
    for (let s = stack.length - 1; s >= 0; s--) {
      suffix += stack[s] === '{' ? '}' : ']';
    }
    const attempt = tryParseJsonString(prefix + suffix);
    if (attempt.ok && attempt.value && typeof attempt.value === 'object') {
      return attempt.value;
    }
  }

  return null;
}

export interface JsonRepairResult {
  ok: boolean;
  data: unknown | null;
  repaired: boolean;
  prunedTrailingFragment: boolean;
}

/**
 * Detects whether a JSON string is truncated or malformed and iteratively repairs it:
 * locates the last fully closed object or array item, strips any trailing incomplete syntax,
 * and returns a valid JSON string ready for JSON.parse (or null if unrecoverable).
 */
export function repairJson(rawString: string): string | null {
  if (typeof rawString !== 'string') return null;
  const cleaned = stripMarkdownFences(rawString);
  if (!cleaned) return null;

  // Already valid (or only had trailing commas)
  const direct = tryParseJsonString(cleaned);
  if (direct.ok) {
    return JSON.stringify(direct.value);
  }

  // Decode truncated stringified envelope if present (e.g. {"response":"[{\"id\":... )
  let working = cleaned;
  const envelopeMatch = working.match(
    /^\s*\{\s*"(?:response|text|output|content|result|data)"\s*:\s*"/
  );
  if (envelopeMatch) {
    working = decodePartialJsonString(working, envelopeMatch[0].length);
  }

  // Strip leading non-JSON commentary before first '[' or '{'
  const firstBracket = working.indexOf('[');
  const firstBrace = working.indexOf('{');
  const startPos =
    firstBracket === -1
      ? firstBrace
      : firstBrace === -1
        ? firstBracket
        : Math.min(firstBracket, firstBrace);
  if (startPos === -1) return null;
  if (startPos > 0) {
    working = working.slice(startPos);
  }

  // Iterative scan to find the last fully closed array item or balanced object boundary
  const extracted = extractCompleteObjectsFromTruncatedJson(working);
  if (extracted.items.length > 0) {
    // Preserve single-object shape if input was a single non-wrapper object
    const trimmed = working.trim();
    if (trimmed.startsWith('{') && extracted.items.length === 1) {
      const candidateObj = extracted.items[0];
      if (candidateObj && typeof candidateObj === 'object') {
        const directSingle = attemptCloseSingleObject(working);
        if (directSingle) {
          return JSON.stringify(directSingle);
        }
      }
    }
    return JSON.stringify(extracted.items);
  }

  // Final iterative rollback fallback for truncated arrays of primitives/nested arrays
  if (working.trim().startsWith('[')) {
    const cleanedArr = removeTrailingCommas(working.trim());
    const cutPoints: number[] = [];
    let inString = false;
    let escaped = false;
    for (let i = 0; i < cleanedArr.length; i++) {
      const ch = cleanedArr[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '}' || ch === ']' || ch === ',') cutPoints.push(i + 1);
    }

    for (let idx = cutPoints.length - 1; idx >= 0; idx--) {
      let prefix = cleanedArr.slice(0, cutPoints[idx]).trim();
      if (prefix.endsWith(',')) prefix = prefix.slice(0, -1).trim();
      if (!prefix || prefix === '[') continue;

      const stack: Array<'{' | '['> = [];
      let str = false;
      let esc = false;
      for (let i = 0; i < prefix.length; i++) {
        const ch = prefix[i];
        if (str) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') str = false;
          continue;
        }
        if (ch === '"') str = true;
        else if (ch === '{' || ch === '[') stack.push(ch);
        else if (ch === '}' && stack[stack.length - 1] === '{') stack.pop();
        else if (ch === ']' && stack[stack.length - 1] === '[') stack.pop();
      }
      if (str) continue;
      let suffix = '';
      for (let s = stack.length - 1; s >= 0; s--) {
        suffix += stack[s] === '{' ? '}' : ']';
      }
      const attempt = tryParseJsonString(prefix + suffix);
      if (attempt.ok && Array.isArray(attempt.value) && attempt.value.length > 0) {
        return JSON.stringify(attempt.value);
      }
    }
  }

  return null;
}

/**
 * Safely repairs truncated or malformed JSON strings from external sources.
 * Uses an iterative single-pass scan to locate the last valid JSON object in a broken array
 * (or wrapped envelope) and prunes any trailing incomplete fragment to prevent parse failures.
 */
export function repairTruncatedJson(rawText: string): JsonRepairResult {
  const direct = tryParseJsonString(rawText);
  if (direct.ok) {
    return {
      ok: true,
      data: direct.value,
      repaired: false,
      prunedTrailingFragment: false,
    };
  }

  const rescued = extractCompleteObjectsFromTruncatedJson(rawText);
  if (rescued.items.length > 0) {
    return {
      ok: true,
      data: rescued.items,
      repaired: true,
      prunedTrailingFragment: rescued.droppedIncompleteTail,
    };
  }

  return {
    ok: false,
    data: null,
    repaired: false,
    prunedTrailingFragment: false,
  };
}

/**
 * Recursively unwraps AI Studio / Playground JSON envelopes such as:
 * - {"response": "[{...}]"} (complete OR truncated mid-stream)
 * - {"words": [...], "stories": [...]} (complete OR truncated mid-stream)
 * - Raw arrays [...] or single word/story objects {...}
 * - Markdown-fenced ```json ... ``` strings
 */
export function unwrapSmartJson(rawText: string): {
  ok: boolean;
  candidates: unknown[];
  repairedTruncatedJson: boolean;
  droppedIncompleteTail: boolean;
  error?: string;
} {
  let repairedTruncatedJson = false;
  let droppedIncompleteTail = false;
  const collected: unknown[] = [];
  const ENVELOPE_KEYS = ['response', 'text', 'output', 'content', 'result', 'data', 'items'];

  const visit = (node: unknown, depth: number) => {
    if (depth > 6 || node === null || node === undefined) return;

    if (typeof node === 'string') {
      const nested = tryParseJsonString(node);
      if (nested.ok) {
        visit(nested.value, depth + 1);
      } else {
        // Recover complete items from a truncated inner JSON string (e.g. inside {"response": "..."})
        const rescued = extractCompleteObjectsFromTruncatedJson(node);
        if (rescued.items.length > 0) {
          repairedTruncatedJson = true;
          droppedIncompleteTail = droppedIncompleteTail || rescued.droppedIncompleteTail;
          for (const item of rescued.items) {
            visit(item, depth + 1);
          }
        }
      }
      return;
    }

    if (Array.isArray(node)) {
      for (const el of node) {
        if (typeof el === 'string' || Array.isArray(el)) {
          visit(el, depth + 1);
        } else if (el && typeof el === 'object') {
          const obj = el as Record<string, unknown>;
          if (
            ('words' in obj && Array.isArray(obj.words)) ||
            ('stories' in obj && Array.isArray(obj.stories)) ||
            ('response' in obj && typeof obj.response === 'string')
          ) {
            visit(obj, depth + 1);
          } else {
            collected.push(obj);
          }
        }
      }
      return;
    }

    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      let unwrappedAny = false;

      if (Array.isArray(obj.words)) {
        visit(obj.words, depth + 1);
        unwrappedAny = true;
      }
      if (Array.isArray(obj.stories)) {
        visit(obj.stories, depth + 1);
        unwrappedAny = true;
      }
      if (unwrappedAny) return;

      for (const key of ENVELOPE_KEYS) {
        if (key in obj && (typeof obj[key] === 'string' || typeof obj[key] === 'object')) {
          if (!('senses' in obj) && !('lines' in obj)) {
            visit(obj[key], depth + 1);
            return;
          }
        }
      }

      collected.push(obj);
    }
  };

  const initial = tryParseJsonString(rawText);
  if (initial.ok) {
    visit(initial.value, 0);
  } else {
    const rescued = extractCompleteObjectsFromTruncatedJson(rawText);
    if (rescued.items.length > 0) {
      repairedTruncatedJson = true;
      droppedIncompleteTail = rescued.droppedIncompleteTail;
      for (const item of rescued.items) {
        visit(item, 0);
      }
    } else {
      return {
        ok: false,
        candidates: [],
        repairedTruncatedJson: false,
        droppedIncompleteTail: false,
        error:
          'متن واردشده ساختار JSON قابل بازیابی ندارد (هیچ آیتم کاملی قبل از بریدگی پیدا نشد).',
      };
    }
  }

  if (collected.length === 0) {
    return {
      ok: false,
      candidates: [],
      repairedTruncatedJson,
      droppedIncompleteTail,
      error: 'هیچ لغت یا داستانی داخل JSON پیدا نشد.',
    };
  }

  return {
    ok: true,
    candidates: collected,
    repairedTruncatedJson,
    droppedIncompleteTail,
  };
}

function normalizeCefr(val: unknown, fallback: CefrLevel = 'B1'): CefrLevel {
  if (typeof val === 'string') {
    const upper = val.trim().toUpperCase() as CefrLevel;
    if (VALID_CEFR.has(upper)) return upper;
  }
  return fallback;
}

function normalizeWordCandidate(raw: Record<string, unknown>): WordEntry | null {
  if (typeof raw.word !== 'string' || !raw.word.trim()) return null;
  if (!Array.isArray(raw.senses) || raw.senses.length === 0) return null;

  const wordText = raw.word.trim();
  const slug = wordText.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `w_${slug || 'custom'}`;

  const normalizedSenses: WordEntry['senses'] = [];
  for (let i = 0; i < raw.senses.length; i++) {
    const s = raw.senses[i] as Record<string, unknown> | null;
    if (!s || typeof s !== 'object') continue;
    const englishDef = typeof s.englishDefinition === 'string' ? s.englishDefinition.trim() : '';
    const livingFa =
      typeof s.persianLivingMeaning === 'string' ? s.persianLivingMeaning.trim() : '';
    if (!englishDef || !livingFa) continue;

    const rawExamples = Array.isArray(s.examples) ? s.examples : [];
    const examples = rawExamples
      .filter(
        (ex): ex is { en: string; fa: string } =>
          Boolean(
            ex &&
              typeof ex === 'object' &&
              typeof (ex as { en?: unknown }).en === 'string' &&
              typeof (ex as { fa?: unknown }).fa === 'string'
          )
      )
      .map((ex) => ({ en: ex.en.trim(), fa: ex.fa.trim() }));

    const reg =
      typeof s.register === 'string' && VALID_REGISTERS.has(s.register.toLowerCase())
        ? (s.register.toLowerCase() as WordEntry['senses'][number]['register'])
        : 'neutral';

    normalizedSenses.push({
      senseId:
        typeof s.senseId === 'string' && s.senseId.trim() ? s.senseId.trim() : `${id}_s${i + 1}`,
      partOfSpeech:
        typeof s.partOfSpeech === 'string' && s.partOfSpeech.trim()
          ? s.partOfSpeech.trim()
          : 'word',
      cefr: normalizeCefr(s.cefr, 'B1'),
      register: reg,
      englishDefinition: englishDef,
      persianLivingMeaning: livingFa,
      persianLiteralMeaning:
        typeof s.persianLiteralMeaning === 'string' && s.persianLiteralMeaning.trim()
          ? s.persianLiteralMeaning.trim()
          : livingFa,
      grammarPattern:
        typeof s.grammarPattern === 'string' ? s.grammarPattern.trim() : wordText,
      collocations: Array.isArray(s.collocations)
        ? s.collocations.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        : [],
      nuanceComparison:
        typeof s.nuanceComparison === 'string' ? s.nuanceComparison.trim() : '',
      examples,
    });
  }

  if (normalizedSenses.length === 0) return null;

  const overallCefr = normalizeCefr(raw.overallCefr, normalizedSenses[0].cefr);
  const frequencyRank =
    typeof raw.frequencyRank === 'number' && !Number.isNaN(raw.frequencyRank)
      ? Math.max(1, Math.round(raw.frequencyRank))
      : 5000;

  const rawPhon = (raw.phonetics && typeof raw.phonetics === 'object'
    ? raw.phonetics
    : {}) as Record<string, unknown>;
  const usPhon = typeof rawPhon.us === 'string' && rawPhon.us.trim() ? rawPhon.us.trim() : '';
  const ukPhon =
    typeof rawPhon.uk === 'string' && rawPhon.uk.trim() ? rawPhon.uk.trim() : usPhon;
  const syllables =
    typeof rawPhon.syllables === 'string' && rawPhon.syllables.trim()
      ? rawPhon.syllables.trim()
      : wordText;

  const rawTraps = (raw.persianTraps && typeof raw.persianTraps === 'object'
    ? raw.persianTraps
    : {}) as Record<string, unknown>;

  const rawEtym = (raw.etymology && typeof raw.etymology === 'object'
    ? raw.etymology
    : {}) as Record<string, unknown>;

  return {
    id,
    word: wordText,
    frequencyRank,
    overallCefr,
    phonetics: {
      us: usPhon || `/${wordText}/`,
      uk: ukPhon || `/${wordText}/`,
      syllables,
    },
    senses: normalizedSenses,
    persianTraps: {
      pronunciationTrap:
        typeof rawTraps.pronunciationTrap === 'string' && rawTraps.pronunciationTrap.trim()
          ? rawTraps.pronunciationTrap.trim()
          : null,
      meaningTrap:
        typeof rawTraps.meaningTrap === 'string' && rawTraps.meaningTrap.trim()
          ? rawTraps.meaningTrap.trim()
          : null,
    },
    etymology: {
      origin:
        typeof rawEtym.origin === 'string' && rawEtym.origin.trim()
          ? rawEtym.origin.trim()
          : 'اطلاعات ریشه‌شناسی ثبت نشده است.',
      persianCognate:
        typeof rawEtym.persianCognate === 'string' && rawEtym.persianCognate.trim()
          ? rawEtym.persianCognate.trim()
          : null,
      wordFamily: Array.isArray(rawEtym.wordFamily)
        ? rawEtym.wordFamily.filter(
            (m): m is string => typeof m === 'string' && m.trim().length > 0
          )
        : [],
    },
  };
}

function normalizeStoryCandidate(raw: Record<string, unknown>): MiniStory | null {
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null;
  if (!Array.isArray(raw.lines) || raw.lines.length === 0) return null;

  const title = raw.title.trim();
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `s_${slug || 'custom'}`;

  const lines = raw.lines
    .filter(
      (ln): ln is { speaker: string; en: string; fa: string } =>
        Boolean(
          ln &&
            typeof ln === 'object' &&
            typeof (ln as { speaker?: unknown }).speaker === 'string' &&
            typeof (ln as { en?: unknown }).en === 'string' &&
            typeof (ln as { fa?: unknown }).fa === 'string'
        )
    )
    .map((ln) => ({
      speaker: ln.speaker.trim(),
      en: ln.en.trim(),
      fa: ln.fa.trim(),
    }));

  if (lines.length === 0) return null;

  const genre =
    typeof raw.genre === 'string' && VALID_GENRES.has(raw.genre)
      ? (raw.genre as MiniStory['genre'])
      : 'Everyday Life';

  const targetWordIds = Array.isArray(raw.targetWordIds)
    ? raw.targetWordIds.filter((tid): tid is string => typeof tid === 'string' && tid.trim().length > 0)
    : [];

  return {
    id,
    title,
    genre,
    cefr: normalizeCefr(raw.cefr, 'B1'),
    targetWordIds,
    lines,
  };
}

export interface DedupeMergeResult<T> {
  merged: T[];
  added: T[];
  skippedDuplicates: T[];
}

/**
 * Strictly deduplicates words by normalized id OR normalized English word text.
 * Never overwrites or duplicates already-stored words.
 */
export function mergeUniqueWords(
  existing: WordEntry[],
  incoming: WordEntry[]
): DedupeMergeResult<WordEntry> {
  const seenIds = new Set(existing.map((w) => w.id.trim().toLowerCase()));
  const seenWords = new Set(existing.map((w) => w.word.trim().toLowerCase()));

  const merged = [...existing];
  const added: WordEntry[] = [];
  const skippedDuplicates: WordEntry[] = [];

  for (const item of incoming) {
    const idKey = item.id.trim().toLowerCase();
    const wordKey = item.word.trim().toLowerCase();
    if (seenIds.has(idKey) || seenWords.has(wordKey)) {
      skippedDuplicates.push(item);
      continue;
    }
    seenIds.add(idKey);
    seenWords.add(wordKey);
    merged.push(item);
    added.push(item);
  }

  return { merged, added, skippedDuplicates };
}

/**
 * Strictly deduplicates mini-stories by normalized id OR normalized story title.
 */
export function mergeUniqueStories(
  existing: MiniStory[],
  incoming: MiniStory[]
): DedupeMergeResult<MiniStory> {
  const seenIds = new Set(existing.map((s) => s.id.trim().toLowerCase()));
  const seenTitles = new Set(existing.map((s) => s.title.trim().toLowerCase()));

  const merged = [...existing];
  const added: MiniStory[] = [];
  const skippedDuplicates: MiniStory[] = [];

  for (const item of incoming) {
    const idKey = item.id.trim().toLowerCase();
    const titleKey = item.title.trim().toLowerCase();
    if (seenIds.has(idKey) || seenTitles.has(titleKey)) {
      skippedDuplicates.push(item);
      continue;
    }
    seenIds.add(idKey);
    seenTitles.add(titleKey);
    merged.push(item);
    added.push(item);
  }

  return { merged, added, skippedDuplicates };
}

export interface SmartIngestReport {
  ok: boolean;
  error?: string;
  repairedTruncatedJson: boolean;
  droppedIncompleteTail: boolean;
  mergedWords: WordEntry[];
  mergedStories: MiniStory[];
  addedWords: WordEntry[];
  skippedDuplicateWords: WordEntry[];
  addedStories: MiniStory[];
  skippedDuplicateStories: MiniStory[];
  ignoredInvalidCount: number;
}

/**
 * Full Smart Content Ingestion Pipeline:
 * 1. Unwraps raw JSON, markdown fences, {"response": "[...]"}, {"words": [...]}, {"stories": [...]}, or single items.
 * 2. Auto-repairs truncated/incomplete JSON by cleanly discarding cut-off tail objects and recovering all complete entries.
 * 3. Automatically classifies each item into Words vs Mini-Stories and normalizes missing optional defaults.
 * 4. Deduplicates strictly against existing catalog (and within the incoming batch) and auto-merges.
 */
export function ingestSmartContent(
  rawText: string,
  existingWords: WordEntry[],
  existingStories: MiniStory[]
): SmartIngestReport {
  const unwrapped = unwrapSmartJson(rawText);
  if (!unwrapped.ok) {
    return {
      ok: false,
      error: unwrapped.error,
      repairedTruncatedJson: unwrapped.repairedTruncatedJson,
      droppedIncompleteTail: unwrapped.droppedIncompleteTail,
      mergedWords: existingWords,
      mergedStories: existingStories,
      addedWords: [],
      skippedDuplicateWords: [],
      addedStories: [],
      skippedDuplicateStories: [],
      ignoredInvalidCount: 0,
    };
  }

  const parsedWords: WordEntry[] = [];
  const parsedStories: MiniStory[] = [];
  let ignoredInvalidCount = 0;

  for (const item of unwrapped.candidates) {
    if (!item || typeof item !== 'object') {
      ignoredInvalidCount++;
      continue;
    }
    const obj = item as Record<string, unknown>;

    // Story signature: has dialogue lines & title
    if (Array.isArray(obj.lines) && typeof obj.title === 'string') {
      const story = normalizeStoryCandidate(obj);
      if (story) {
        parsedStories.push(story);
        continue;
      }
    }

    // Word signature: has English word & senses array
    if (typeof obj.word === 'string' && Array.isArray(obj.senses)) {
      const word = normalizeWordCandidate(obj);
      if (word) {
        parsedWords.push(word);
        continue;
      }
    }

    ignoredInvalidCount++;
  }

  if (parsedWords.length === 0 && parsedStories.length === 0) {
    return {
      ok: false,
      error:
        'ساختار هیچ لغت یا مینی‌داستان معتبری در این JSON تشخیص داده نشد. مطمئن شوید فیلدهای senses (برای لغت) یا lines (برای داستان) وجود دارند.',
      repairedTruncatedJson: unwrapped.repairedTruncatedJson,
      droppedIncompleteTail: unwrapped.droppedIncompleteTail,
      mergedWords: existingWords,
      mergedStories: existingStories,
      addedWords: [],
      skippedDuplicateWords: [],
      addedStories: [],
      skippedDuplicateStories: [],
      ignoredInvalidCount,
    };
  }

  const wordMerge = mergeUniqueWords(existingWords, parsedWords);
  const storyMerge = mergeUniqueStories(existingStories, parsedStories);

  return {
    ok: true,
    repairedTruncatedJson: unwrapped.repairedTruncatedJson,
    droppedIncompleteTail: unwrapped.droppedIncompleteTail,
    mergedWords: wordMerge.merged,
    mergedStories: storyMerge.merged,
    addedWords: wordMerge.added,
    skippedDuplicateWords: wordMerge.skippedDuplicates,
    addedStories: storyMerge.added,
    skippedDuplicateStories: storyMerge.skippedDuplicates,
    ignoredInvalidCount,
  };
}

export function generateWordsTemplate(): WordEntry[] {
  return [
    {
      id: 'w_example_01',
      word: 'resilient',
      frequencyRank: 3400,
      overallCefr: 'B2',
      phonetics: {
        us: '/rɪˈzɪl.jənt/',
        uk: '/rɪˈzɪl.i.ənt/',
        syllables: 're·sil·ient',
      },
      senses: [
        {
          senseId: 'w_example_01_s1',
          partOfSpeech: 'adjective',
          cefr: 'B2',
          register: 'neutral',
          englishDefinition: 'Able to recover quickly after difficulty, setbacks, or change.',
          persianLivingMeaning: 'تاب‌آور، انعطاف‌پذیر در برابر سختی',
          persianLiteralMeaning: 'بازگردنده به حالت نخست پس از فشار',
          grammarPattern: 'be resilient to / in the face of + sth',
          collocations: ['resilient mindset', 'economically resilient'],
          nuanceComparison: 'تفاوت با strong در این است که resilient بر «بازگشت و بازیابی پس از ضربه» تأکید دارد.',
          examples: [
            {
              en: 'Small teams often prove surprisingly resilient during sudden shifts.',
              fa: 'تیم‌های کوچک اغلب در برابر تغییرات ناگهانی به‌طرز غافلگیرکننده‌ای تاب‌آور هستند.',
            },
          ],
        },
      ],
      persianTraps: {
        pronunciationTrap: 'تکیه روی هجای دوم (ZIL) است.',
        meaningTrap: null,
      },
      etymology: {
        origin: 'از لاتین resilire به معنای «دوباره به عقب پریدن و فنری برگشتن».',
        persianCognate: null,
        wordFamily: ['resilience', 'resiliently'],
      },
    },
  ];
}

export function generateStoriesTemplate(): MiniStory[] {
  return [
    {
      id: 's_custom_01',
      title: 'Custom Story Title',
      genre: 'Everyday Life',
      cefr: 'B2',
      targetWordIds: ['w_example_01'],
      lines: [
        {
          speaker: 'Sara',
          en: 'You have to stay resilient when the plan changes overnight.',
          fa: 'وقتی برنامه یک‌شبه عوض می‌شود باید تاب‌آور بمانی.',
        },
      ],
    },
  ];
}
