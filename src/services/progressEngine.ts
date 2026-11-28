import type {
  ReviewRating,
  SrsState,
  UserStats,
  UserWordRecord,
  WordEntry,
  WordStatus,
} from '../types/schema';

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
export const AGAIN_DELAY_MS = 10 * MINUTE_MS;
export const MIN_EASE_FACTOR = 1.3;
export const DEFAULT_EASE_FACTOR = 2.5;
export const GRADUATION_MIN_REPS = 4;
export const GRADUATION_MIN_INTERVAL_DAYS = 21;

export function createDefaultSrs(): SrsState {
  return {
    intervalDays: 0,
    easeFactor: DEFAULT_EASE_FACTOR,
    repetitions: 0,
    lapses: 0,
    nextReviewAt: null,
    lastReviewedAt: null,
  };
}

export function createEmptyStats(): UserStats {
  return {
    dailyStreak: 0,
    lastActiveDate: '',
    totalReviewsCompleted: 0,
    historyByDate: {},
  };
}

export function getDateKey(timestamp: number = Date.now()): string {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getEffectiveStatus(record?: UserWordRecord | null): WordStatus {
  if (!record) return 'unseen';
  return record.status;
}

export function isWordDue(record: UserWordRecord | undefined | null, now: number = Date.now()): boolean {
  if (!record || record.status !== 'learning') return false;
  if (record.srs.nextReviewAt === null) return true;
  return record.srs.nextReviewAt <= now;
}

function baseRecord(
  wordId: string,
  existing: UserWordRecord | undefined,
  now: number
): UserWordRecord {
  if (existing) {
    return {
      ...existing,
      srs: { ...existing.srs },
      personalSentences: [...existing.personalSentences],
      updatedAt: now,
    };
  }
  return {
    wordId,
    status: 'to_learn',
    masteredSource: null,
    srs: createDefaultSrs(),
    personalNote: '',
    personalSentences: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * State Transition 1: Mark "To Learn" (waiting queue, nextReviewAt: null)
 */
export function markToLearn(
  wordId: string,
  existing: UserWordRecord | undefined,
  now: number = Date.now()
): UserWordRecord {
  const record = baseRecord(wordId, existing, now);
  return {
    ...record,
    status: 'to_learn',
    masteredSource: null,
    srs: {
      ...record.srs,
      nextReviewAt: null,
    },
    updatedAt: now,
  };
}

/**
 * State Transition 2: Start Learning (enters active SRS immediately due)
 */
export function startLearning(
  wordId: string,
  existing: UserWordRecord | undefined,
  now: number = Date.now()
): UserWordRecord {
  const record = baseRecord(wordId, existing, now);
  return {
    ...record,
    status: 'learning',
    masteredSource: null,
    srs: {
      ...record.srs,
      repetitions: 0,
      intervalDays: 0,
      nextReviewAt: now,
    },
    updatedAt: now,
  };
}

/**
 * State Transition 4: Mark "Already Know" (mastered / already_known)
 */
export function markAlreadyKnown(
  wordId: string,
  existing: UserWordRecord | undefined,
  now: number = Date.now()
): UserWordRecord {
  const record = baseRecord(wordId, existing, now);
  return {
    ...record,
    status: 'mastered',
    masteredSource: 'already_known',
    srs: {
      ...record.srs,
      nextReviewAt: null,
    },
    updatedAt: now,
  };
}

/**
 * State Transition 5: Manual Override (returns null if resetting to unseen)
 */
export function setWordStatus(
  wordId: string,
  targetStatus: WordStatus,
  existing: UserWordRecord | undefined,
  now: number = Date.now()
): UserWordRecord | null {
  if (targetStatus === 'unseen') {
    return null;
  }
  if (targetStatus === 'to_learn') {
    return markToLearn(wordId, existing, now);
  }
  if (targetStatus === 'learning') {
    return startLearning(wordId, existing, now);
  }
  // targetStatus === 'mastered'
  const record = baseRecord(wordId, existing, now);
  return {
    ...record,
    status: 'mastered',
    masteredSource: 'manual',
    srs: {
      ...record.srs,
      nextReviewAt: null,
    },
    updatedAt: now,
  };
}

export interface SrsOutcome {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  nextReviewAt: number;
  willGraduate: boolean;
}

/**
 * Pure deterministic SM-2 preview & computation for a single rating.
 */
export function computeSm2Outcome(
  currentSrs: SrsState,
  rating: ReviewRating,
  now: number = Date.now()
): SrsOutcome {
  const ef = Math.max(MIN_EASE_FACTOR, currentSrs.easeFactor || DEFAULT_EASE_FACTOR);
  const reps = currentSrs.repetitions;
  const interval = currentSrs.intervalDays;
  const lapses = currentSrs.lapses;

  if (rating === 'again') {
    const nextEf = Math.max(MIN_EASE_FACTOR, Number((ef - 0.2).toFixed(2)));
    return {
      intervalDays: 0,
      easeFactor: nextEf,
      repetitions: 0,
      lapses: lapses + 1,
      nextReviewAt: now + AGAIN_DELAY_MS,
      willGraduate: false,
    };
  }

  if (rating === 'hard') {
    const nextEf = Math.max(MIN_EASE_FACTOR, Number((ef - 0.15).toFixed(2)));
    let nextInterval: number;
    if (reps === 0) {
      nextInterval = 0.5; // 12 hours
    } else if (reps === 1) {
      nextInterval = 3;
    } else {
      nextInterval = Math.max(Math.ceil(interval) + 1, Math.round(interval * 1.2));
    }
    return {
      intervalDays: nextInterval,
      easeFactor: nextEf,
      repetitions: reps + 1,
      lapses,
      nextReviewAt: now + Math.round(nextInterval * DAY_MS),
      willGraduate: false,
    };
  }

  if (rating === 'good') {
    const nextEf = Math.max(MIN_EASE_FACTOR, Number(ef.toFixed(2)));
    let nextInterval: number;
    if (reps === 0) {
      nextInterval = 1;
    } else if (reps === 1) {
      nextInterval = 6;
    } else {
      nextInterval = Math.max(Math.ceil(interval) + 1, Math.round(interval * nextEf));
    }
    const nextReps = reps + 1;
    const willGraduate =
      nextReps >= GRADUATION_MIN_REPS && nextInterval >= GRADUATION_MIN_INTERVAL_DAYS;
    return {
      intervalDays: nextInterval,
      easeFactor: nextEf,
      repetitions: nextReps,
      lapses,
      nextReviewAt: now + Math.round(nextInterval * DAY_MS),
      willGraduate,
    };
  }

  // rating === 'easy'
  const nextEf = Math.max(MIN_EASE_FACTOR, Number((ef + 0.15).toFixed(2)));
  let nextInterval: number;
  if (reps === 0) {
    nextInterval = 4;
  } else if (reps === 1) {
    nextInterval = 10;
  } else {
    nextInterval = Math.max(Math.ceil(interval) + 2, Math.round(interval * nextEf * 1.3));
  }
  const nextReps = reps + 1;
  const willGraduate =
    nextReps >= GRADUATION_MIN_REPS && nextInterval >= GRADUATION_MIN_INTERVAL_DAYS;
  return {
    intervalDays: nextInterval,
    easeFactor: nextEf,
    repetitions: nextReps,
    lapses,
    nextReviewAt: now + Math.round(nextInterval * DAY_MS),
    willGraduate,
  };
}

/**
 * State Transition 3: Process SRS Review with Auto-Graduation & Relapse Rules.
 */
export function processSrsReview(
  wordId: string,
  existing: UserWordRecord | undefined,
  rating: ReviewRating,
  now: number = Date.now()
): { record: UserWordRecord; graduated: boolean; relapsed: boolean } {
  const current = existing ? baseRecord(wordId, existing, now) : startLearning(wordId, undefined, now);
  const outcome = computeSm2Outcome(current.srs, rating, now);

  if (rating === 'again') {
    const relapsed = current.status === 'mastered';
    return {
      record: {
        ...current,
        status: 'learning',
        masteredSource: null,
        srs: {
          intervalDays: outcome.intervalDays,
          easeFactor: outcome.easeFactor,
          repetitions: outcome.repetitions,
          lapses: outcome.lapses,
          nextReviewAt: outcome.nextReviewAt,
          lastReviewedAt: now,
        },
        updatedAt: now,
      },
      graduated: false,
      relapsed,
    };
  }

  const promotedNow = outcome.willGraduate && current.status !== 'mastered';
  const nextStatus = outcome.willGraduate || current.status === 'mastered' ? 'mastered' : 'learning';
  const nextMasteredSource =
    nextStatus === 'mastered'
      ? promotedNow
        ? 'srs_graduated'
        : current.masteredSource ?? 'srs_graduated'
      : null;

  return {
    record: {
      ...current,
      status: nextStatus,
      masteredSource: nextMasteredSource,
      srs: {
        intervalDays: outcome.intervalDays,
        easeFactor: outcome.easeFactor,
        repetitions: outcome.repetitions,
        lapses: outcome.lapses,
        nextReviewAt: outcome.nextReviewAt,
        lastReviewedAt: now,
      },
      updatedAt: now,
    },
    graduated: promotedNow,
    relapsed: false,
  };
}

/**
 * Formats predicted interval label shown on SM-2 rating buttons (e.g., 10m, 12h, 1d, 6d, 1mo).
 */
export function formatIntervalPreview(srs: SrsState, rating: ReviewRating): string {
  if (rating === 'again') return '10m';
  const outcome = computeSm2Outcome(srs, rating, 0);
  if (outcome.intervalDays < 1) {
    const hours = Math.max(1, Math.round(outcome.intervalDays * 24));
    return `${hours}h`;
  }
  if (outcome.intervalDays >= 30) {
    const months = Number((outcome.intervalDays / 30).toFixed(1));
    return `${months}mo`;
  }
  return `${Math.round(outcome.intervalDays)}d`;
}

/**
 * Formats next review countdown in natural Persian.
 */
export function formatNextReviewCountdown(
  record: UserWordRecord | undefined,
  now: number = Date.now()
): string {
  if (!record || record.status !== 'learning') return '';
  const nextAt = record.srs.nextReviewAt;
  if (nextAt === null || nextAt <= now) {
    return 'آماده‌ی مرور';
  }
  const diffMs = nextAt - now;
  const diffMinutes = Math.ceil(diffMs / MINUTE_MS);
  if (diffMinutes < 60) {
    return `مرور: ${toPersianDigits(diffMinutes)} دقیقه دیگر`;
  }
  const diffHours = Math.ceil(diffMs / HOUR_MS);
  if (diffHours < 24) {
    return `مرور: ${toPersianDigits(diffHours)} ساعت دیگر`;
  }
  const diffDays = Math.ceil(diffMs / DAY_MS);
  return `مرور: ${toPersianDigits(diffDays)} روز دیگر`;
}

export function toPersianDigits(value: number | string): string {
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(value).replace(/\d/g, (d) => persianDigits[Number(d)]);
}

/**
 * Updates daily streak and activity log deterministically.
 */
export function recordActivityInStats(
  stats: UserStats,
  type: 'review' | 'learn',
  now: number = Date.now()
): UserStats {
  const todayKey = getDateKey(now);
  const yesterdayKey = getDateKey(now - DAY_MS);

  let dailyStreak = stats.dailyStreak;
  if (stats.lastActiveDate === todayKey) {
    dailyStreak = Math.max(1, stats.dailyStreak);
  } else if (stats.lastActiveDate === yesterdayKey) {
    dailyStreak = stats.dailyStreak + 1;
  } else {
    dailyStreak = 1;
  }

  const prevDay = stats.historyByDate[todayKey] ?? { reviewed: 0, learned: 0 };
  const updatedDay = {
    reviewed: prevDay.reviewed + (type === 'review' ? 1 : 0),
    learned: prevDay.learned + (type === 'learn' ? 1 : 0),
  };

  return {
    dailyStreak,
    lastActiveDate: todayKey,
    totalReviewsCompleted: stats.totalReviewsCompleted + (type === 'review' ? 1 : 0),
    historyByDate: {
      ...stats.historyByDate,
      [todayKey]: updatedDay,
    },
  };
}

/**
 * Blanks out target word (and common inflections) in a sentence for Context Cloze recall.
 */
export function buildClozeSentence(sentence: string, targetWord: string): string {
  const escaped = targetWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stem = escaped.length > 4 && escaped.endsWith('e') ? escaped.slice(0, -1) : escaped;
  const regex = new RegExp(`\\b(${escaped}(?:s|es|ed|ing|ly|ness)?|${stem}(?:ed|ing|ly|y|ity))\\b`, 'gi');
  if (regex.test(sentence)) {
    return sentence.replace(regex, '______');
  }
  return sentence;
}

export interface StorySegment {
  text: string;
  wordEntry: WordEntry | null;
}

/**
 * Splits a story line into plain text and clickable target-word segments.
 */
export function tokenizeStoryLine(
  text: string,
  targetWords: WordEntry[]
): StorySegment[] {
  if (targetWords.length === 0) {
    return [{ text, wordEntry: null }];
  }

  const formToWord = new Map<string, WordEntry>();
  const patterns: string[] = [];

  for (const entry of targetWords) {
    const base = entry.word.toLowerCase();
    const candidates = new Set<string>([
      base,
      `${base}s`,
      `${base}es`,
      `${base}ed`,
      `${base}d`,
      `${base}ing`,
      `${base}ly`,
      ...entry.etymology.wordFamily.map((w) => w.toLowerCase()),
    ]);
    if (base.endsWith('e') && base.length > 3) {
      candidates.add(`${base.slice(0, -1)}ing`);
      candidates.add(`${base.slice(0, -1)}ly`);
      candidates.add(`${base.slice(0, -1)}y`);
    }
    for (const form of candidates) {
      if (form.length >= 2) {
        formToWord.set(form, entry);
        patterns.push(form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      }
    }
  }

  patterns.sort((a, b) => b.length - a.length);
  const regex = new RegExp(`\\b(${patterns.join('|')})\\b`, 'gi');

  const segments: StorySegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), wordEntry: null });
    }
    const matchedText = match[0];
    const wordEntry = formToWord.get(matchedText.toLowerCase()) ?? null;
    segments.push({ text: matchedText, wordEntry });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), wordEntry: null });
  }

  return segments.length > 0 ? segments : [{ text, wordEntry: null }];
}
