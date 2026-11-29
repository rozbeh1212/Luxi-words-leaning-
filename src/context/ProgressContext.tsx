import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import seedWords from '../data/words.json';
import seedStories from '../data/stories.json';
import type {
  CustomPacksData,
  LexiCoreBackup,
  MiniStory,
  ReviewRating,
  UserStats,
  UserWordRecord,
  WordEntry,
  WordStatus,
} from '../types/schema';
import {
  createEmptyStats,
  extractUniqueTags,
  getEffectiveStatus,
  isWordDue,
  markAlreadyKnown,
  markToLearn,
  normalizeTagList,
  processSrsReview,
  recordActivityInStats,
  setWordStatus,
  startLearning,
  type TagSummary,
} from '../services/progressEngine';
import {
  ingestSmartContent,
  mergeUniqueStories,
  mergeUniqueWords,
  storageAdapter,
  type SmartIngestReport,
  type StorageBackend,
} from '../services/storageAdapter';

const THEME_STORAGE_KEY = 'lexicore_theme_v1';
const AI_CRITIQUE_KEY = 'lexicore_ai_critique_enabled_v1';

export type ThemeMode = 'light' | 'dark';

export interface StatusCounts {
  unseen: number;
  to_learn: number;
  learning: number;
  mastered: number;
  dueToday: number;
  total: number;
}

interface ProgressContextValue {
  isHydrated: boolean;
  storageBackend: StorageBackend;
  words: WordEntry[];
  stories: MiniStory[];
  wordById: Map<string, WordEntry>;
  allTags: TagSummary[];
  hasCustomWords: boolean;
  hasCustomStories: boolean;
  progress: Record<string, UserWordRecord>;
  stats: UserStats;
  counts: StatusCounts;
  theme: ThemeMode;
  toggleTheme: () => void;
  aiCritiqueEnabled: boolean;
  setAiCritiqueEnabled: (enabled: boolean) => void;
  getStatus: (wordId: string) => WordStatus;
  getRecord: (wordId: string) => UserWordRecord | undefined;
  getWordsByStatus: (status: WordStatus) => WordEntry[];
  getDueWords: () => WordEntry[];
  handleMarkToLearn: (wordId: string) => void;
  handleStartLearning: (wordId: string) => void;
  handleMarkAlreadyKnown: (wordId: string) => void;
  handleSetWordStatus: (wordId: string, status: WordStatus) => void;
  handleReviewWord: (
    wordId: string,
    rating: ReviewRating
  ) => { graduated: boolean; relapsed: boolean };
  handleUpdateNote: (wordId: string, note: string) => void;
  handleAddPersonalSentence: (wordId: string, text: string, feedback?: string) => void;
  handleUpdateWordTags: (wordId: string, tags: string[]) => void;
  importSmartContent: (rawText: string) => SmartIngestReport;
  importWordsPack: (incoming: WordEntry[], mode: 'merge' | 'replace') => void;
  importStoriesPack: (incoming: MiniStory[], mode: 'merge' | 'replace') => void;
  restoreDefaultCatalog: () => void;
  exportFullBackup: () => LexiCoreBackup;
  importFullBackup: (backup: LexiCoreBackup) => void;
  resetAllProgress: () => void;
}

const ProgressContext = createContext<ProgressContextValue | null>(null);

const DEFAULT_WORDS = seedWords as WordEntry[];
const DEFAULT_STORIES = seedStories as MiniStory[];

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore restricted storage
  }
  return 'light';
}

function readInitialAiToggle(): boolean {
  try {
    const saved = window.localStorage.getItem(AI_CRITIQUE_KEY);
    if (saved === 'true') return true;
  } catch {
    // Ignore restricted storage
  }
  return false;
}

export function ProgressProvider({ children }: { children: React.ReactNode }) {
  const [isHydrated, setIsHydrated] = useState(false);
  const [storageBackend, setStorageBackend] = useState<StorageBackend>('indexeddb');
  const [progress, setProgress] = useState<Record<string, UserWordRecord>>({});
  const [stats, setStats] = useState<UserStats>(() => createEmptyStats());
  const [customPacks, setCustomPacks] = useState<CustomPacksData>({
    words: null,
    stories: null,
  });
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [aiCritiqueEnabled, setAiCritiqueEnabledState] = useState<boolean>(readInitialAiToggle);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setAiCritiqueEnabled = useCallback((enabled: boolean) => {
    setAiCritiqueEnabledState(enabled);
    try {
      window.localStorage.setItem(AI_CRITIQUE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Hydrate persisted state cleanly on boot
  useEffect(() => {
    let active = true;
    storageAdapter.loadAll().then((snapshot) => {
      if (!active) return;
      setProgress(snapshot.progress);
      setStats(snapshot.stats);
      setCustomPacks(snapshot.customPacks);
      setStorageBackend(snapshot.backend);
      setIsHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const words = useMemo<WordEntry[]>(
    () => (customPacks.words && customPacks.words.length > 0 ? customPacks.words : DEFAULT_WORDS),
    [customPacks.words]
  );

  const stories = useMemo<MiniStory[]>(
    () =>
      customPacks.stories && customPacks.stories.length > 0 ? customPacks.stories : DEFAULT_STORIES,
    [customPacks.stories]
  );

  const wordById = useMemo(() => {
    const map = new Map<string, WordEntry>();
    for (const w of words) map.set(w.id, w);
    return map;
  }, [words]);

  const allTags = useMemo<TagSummary[]>(() => extractUniqueTags(words), [words]);

  const getRecord = useCallback(
    (wordId: string) => progress[wordId],
    [progress]
  );

  const getStatus = useCallback(
    (wordId: string): WordStatus => getEffectiveStatus(progress[wordId]),
    [progress]
  );

  const counts = useMemo<StatusCounts>(() => {
    const now = Date.now();
    let unseen = 0;
    let to_learn = 0;
    let learning = 0;
    let mastered = 0;
    let dueToday = 0;

    for (const w of words) {
      const rec = progress[w.id];
      const status = getEffectiveStatus(rec);
      if (status === 'unseen') unseen++;
      else if (status === 'to_learn') to_learn++;
      else if (status === 'learning') {
        learning++;
        if (isWordDue(rec, now)) dueToday++;
      } else if (status === 'mastered') {
        mastered++;
      }
    }

    return {
      unseen,
      to_learn,
      learning,
      mastered,
      dueToday,
      total: words.length,
    };
  }, [words, progress]);

  const getWordsByStatus = useCallback(
    (status: WordStatus): WordEntry[] => {
      return words.filter((w) => getEffectiveStatus(progress[w.id]) === status);
    },
    [words, progress]
  );

  const getDueWords = useCallback((): WordEntry[] => {
    const now = Date.now();
    return words
      .filter((w) => isWordDue(progress[w.id], now))
      .sort((a, b) => {
        const aDue = progress[a.id]?.srs.nextReviewAt ?? 0;
        const bDue = progress[b.id]?.srs.nextReviewAt ?? 0;
        return aDue - bDue;
      });
  }, [words, progress]);

  const commitRecord = useCallback((record: UserWordRecord) => {
    setProgress((prev) => ({
      ...prev,
      [record.wordId]: record,
    }));
    void storageAdapter.saveWordRecord(record);
  }, []);

  const commitStats = useCallback((nextStats: UserStats) => {
    setStats(nextStats);
    void storageAdapter.saveStats(nextStats);
  }, []);

  const handleMarkToLearn = useCallback(
    (wordId: string) => {
      const next = markToLearn(wordId, progress[wordId]);
      commitRecord(next);
    },
    [progress, commitRecord]
  );

  const handleStartLearning = useCallback(
    (wordId: string) => {
      const existing = progress[wordId];
      const wasNewToLearning = !existing || existing.status !== 'learning';
      const next = startLearning(wordId, existing);
      commitRecord(next);
      if (wasNewToLearning) {
        const nextStats = recordActivityInStats(stats, 'learn');
        commitStats(nextStats);
      }
    },
    [progress, stats, commitRecord, commitStats]
  );

  const handleMarkAlreadyKnown = useCallback(
    (wordId: string) => {
      const next = markAlreadyKnown(wordId, progress[wordId]);
      commitRecord(next);
    },
    [progress, commitRecord]
  );

  const handleSetWordStatus = useCallback(
    (wordId: string, status: WordStatus) => {
      const next = setWordStatus(wordId, status, progress[wordId]);
      if (next === null) {
        setProgress((prev) => {
          const copy = { ...prev };
          delete copy[wordId];
          return copy;
        });
        void storageAdapter.deleteWordRecord(wordId);
      } else {
        commitRecord(next);
      }
    },
    [progress, commitRecord]
  );

  const handleReviewWord = useCallback(
    (wordId: string, rating: ReviewRating) => {
      const result = processSrsReview(wordId, progress[wordId], rating);
      commitRecord(result.record);
      const nextStats = recordActivityInStats(stats, 'review');
      commitStats(nextStats);
      return { graduated: result.graduated, relapsed: result.relapsed };
    },
    [progress, stats, commitRecord, commitStats]
  );

  const handleUpdateNote = useCallback(
    (wordId: string, note: string) => {
      const now = Date.now();
      const existing = progress[wordId];
      if (!existing) {
        if (!note.trim()) return;
        const created = markToLearn(wordId, undefined, now);
        commitRecord({ ...created, personalNote: note, updatedAt: now });
        return;
      }
      commitRecord({ ...existing, personalNote: note, updatedAt: now });
    },
    [progress, commitRecord]
  );

  const handleAddPersonalSentence = useCallback(
    (wordId: string, text: string, feedback?: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const now = Date.now();
      const base = progress[wordId] ?? startLearning(wordId, undefined, now);
      const next: UserWordRecord = {
        ...base,
        personalSentences: [
          { text: trimmed, feedback, createdAt: now },
          ...base.personalSentences,
        ],
        updatedAt: now,
      };
      commitRecord(next);
    },
    [progress, commitRecord]
  );

  const handleUpdateWordTags = useCallback(
    (wordId: string, rawTags: string[]) => {
      const cleanTags = normalizeTagList(rawTags);
      const nextWords = words.map((w) => {
        if (w.id !== wordId) return w;
        if (cleanTags.length === 0) {
          const { tags: _removed, ...rest } = w;
          return rest;
        }
        return { ...w, tags: cleanTags };
      });
      const nextPacks: CustomPacksData = {
        ...customPacks,
        words: nextWords,
      };
      setCustomPacks(nextPacks);
      void storageAdapter.saveCustomPacks(nextPacks);
    },
    [words, customPacks]
  );

  const importSmartContent = useCallback(
    (rawText: string): SmartIngestReport => {
      const report = ingestSmartContent(rawText, words, stories);
      if (!report.ok) {
        return report;
      }

      if (report.addedWords.length > 0 || report.addedStories.length > 0) {
        const nextPacks: CustomPacksData = {
          words: report.addedWords.length > 0 ? report.mergedWords : customPacks.words,
          stories: report.addedStories.length > 0 ? report.mergedStories : customPacks.stories,
        };
        setCustomPacks(nextPacks);
        void storageAdapter.saveCustomPacks(nextPacks);
      }

      return report;
    },
    [words, stories, customPacks]
  );

  const importWordsPack = useCallback(
    (incoming: WordEntry[], mode: 'merge' | 'replace') => {
      const nextWords = mode === 'merge' ? mergeUniqueWords(words, incoming).merged : incoming;
      const nextPacks: CustomPacksData = {
        ...customPacks,
        words: nextWords,
      };
      setCustomPacks(nextPacks);
      void storageAdapter.saveCustomPacks(nextPacks);
    },
    [words, customPacks]
  );

  const importStoriesPack = useCallback(
    (incoming: MiniStory[], mode: 'merge' | 'replace') => {
      const nextStories =
        mode === 'merge' ? mergeUniqueStories(stories, incoming).merged : incoming;
      const nextPacks: CustomPacksData = {
        ...customPacks,
        stories: nextStories,
      };
      setCustomPacks(nextPacks);
      void storageAdapter.saveCustomPacks(nextPacks);
    },
    [stories, customPacks]
  );

  const restoreDefaultCatalog = useCallback(() => {
    const cleared: CustomPacksData = { words: null, stories: null };
    setCustomPacks(cleared);
    void storageAdapter.saveCustomPacks(cleared);
  }, []);

  const exportFullBackup = useCallback((): LexiCoreBackup => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      userProgress: progress,
      userStats: stats,
      customPacks,
    };
  }, [progress, stats, customPacks]);

  const importFullBackup = useCallback((backup: LexiCoreBackup) => {
    setProgress(backup.userProgress);
    setStats(backup.userStats);
    setCustomPacks(backup.customPacks);
    void storageAdapter.replaceAllProgressAndStats(
      backup.userProgress,
      backup.userStats,
      backup.customPacks
    );
  }, []);

  const resetAllProgress = useCallback(() => {
    const empty = createEmptyStats();
    setProgress({});
    setStats(empty);
    void storageAdapter.resetProgressOnly();
  }, []);

  const value = useMemo<ProgressContextValue>(
    () => ({
      isHydrated,
      storageBackend,
      words,
      stories,
      wordById,
      allTags,
      hasCustomWords: Boolean(customPacks.words),
      hasCustomStories: Boolean(customPacks.stories),
      progress,
      stats,
      counts,
      theme,
      toggleTheme,
      aiCritiqueEnabled,
      setAiCritiqueEnabled,
      getStatus,
      getRecord,
      getWordsByStatus,
      getDueWords,
      handleMarkToLearn,
      handleStartLearning,
      handleMarkAlreadyKnown,
      handleSetWordStatus,
      handleReviewWord,
      handleUpdateNote,
      handleAddPersonalSentence,
      handleUpdateWordTags,
      importSmartContent,
      importWordsPack,
      importStoriesPack,
      restoreDefaultCatalog,
      exportFullBackup,
      importFullBackup,
      resetAllProgress,
    }),
    [
      isHydrated,
      storageBackend,
      words,
      stories,
      wordById,
      allTags,
      customPacks.words,
      customPacks.stories,
      progress,
      stats,
      counts,
      theme,
      toggleTheme,
      aiCritiqueEnabled,
      setAiCritiqueEnabled,
      getStatus,
      getRecord,
      getWordsByStatus,
      getDueWords,
      handleMarkToLearn,
      handleStartLearning,
      handleMarkAlreadyKnown,
      handleSetWordStatus,
      handleReviewWord,
      handleUpdateNote,
      handleAddPersonalSentence,
      handleUpdateWordTags,
      importSmartContent,
      importWordsPack,
      importStoriesPack,
      restoreDefaultCatalog,
      exportFullBackup,
      importFullBackup,
      resetAllProgress,
    ]
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const ctx = useContext(ProgressContext);
  if (!ctx) {
    throw new Error('useProgress must be used within a ProgressProvider');
  }
  return ctx;
}
