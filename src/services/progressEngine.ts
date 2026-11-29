import type {
  ReviewRating,
  SrsState,
  UserMilestone,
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
    morningReviewsCount: 0,
    nightReviewsCount: 0,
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

  const localHour = new Date(now).getHours();
  const isMorningReview = type === 'review' && localHour >= 5 && localHour < 12;
  const isNightReview = type === 'review' && (localHour >= 22 || localHour < 5);

  return {
    dailyStreak,
    lastActiveDate: todayKey,
    totalReviewsCompleted: stats.totalReviewsCompleted + (type === 'review' ? 1 : 0),
    historyByDate: {
      ...stats.historyByDate,
      [todayKey]: updatedDay,
    },
    morningReviewsCount: (stats.morningReviewsCount ?? 0) + (isMorningReview ? 1 : 0),
    nightReviewsCount: (stats.nightReviewsCount ?? 0) + (isNightReview ? 1 : 0),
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

export interface HeatmapCell {
  dateKey: string;
  reviewed: number;
  learned: number;
  total: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
}

/**
 * Generates a deterministic daily activity grid ending on `now` for the Study Heatmap.
 */
export function buildStudyHeatmap(
  historyByDate: Record<string, { reviewed: number; learned: number }>,
  daysCount: number = 84,
  now: number = Date.now()
): HeatmapCell[] {
  const safeDays = Math.max(7, Math.round(daysCount));
  const todayKey = getDateKey(now);
  const cells: HeatmapCell[] = [];

  for (let offset = safeDays - 1; offset >= 0; offset--) {
    const dateKey = getDateKey(now - offset * DAY_MS);
    const entry = historyByDate[dateKey];
    const reviewed = entry?.reviewed ?? 0;
    const learned = entry?.learned ?? 0;
    const total = reviewed + learned;

    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (total >= 10) intensity = 4;
    else if (total >= 5) intensity = 3;
    else if (total >= 2) intensity = 2;
    else if (total >= 1) intensity = 1;

    cells.push({
      dateKey,
      reviewed,
      learned,
      total,
      intensity,
      isToday: dateKey === todayKey,
    });
  }

  return cells;
}

export interface HardWordSummary {
  word: WordEntry;
  lapses: number;
  easeFactor: number;
}

/**
 * Identifies the most challenging words based on lapse count and low SM-2 ease factor.
 */
export function getHardestWords(
  words: WordEntry[],
  progress: Record<string, UserWordRecord>,
  limit: number = 5
): HardWordSummary[] {
  const ranked: HardWordSummary[] = [];

  for (const word of words) {
    const rec = progress[word.id];
    if (!rec) continue;
    const lapses = rec.srs.lapses || 0;
    const ease = rec.srs.easeFactor || DEFAULT_EASE_FACTOR;
    if (lapses > 0 || ease < 2.35) {
      ranked.push({ word, lapses, easeFactor: ease });
    }
  }

  ranked.sort((a, b) => {
    if (b.lapses !== a.lapses) return b.lapses - a.lapses;
    return a.easeFactor - b.easeFactor;
  });

  return ranked.slice(0, limit);
}

/**
 * Deduplicates and cleans a list of topic/deck tags preserving original display casing.
 */
export function normalizeTagList(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawTags) {
    if (typeof raw !== 'string') continue;
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }

  return result;
}

export interface TagSummary {
  tag: string;
  count: number;
}

/**
 * Extracts all unique topic/deck tags across the active vocabulary catalog with counts.
 */
export function extractUniqueTags(words: WordEntry[]): TagSummary[] {
  const counts = new Map<string, { label: string; count: number }>();

  for (const word of words) {
    const uniqueForWord = normalizeTagList(word.tags);
    for (const tag of uniqueForWord) {
      const key = tag.toLowerCase();
      const prev = counts.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(key, { label: tag, count: 1 });
      }
    }
  }

  return Array.from(counts.values())
    .map(({ label, count }) => ({ tag: label, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

function countRecordsReviewedInWindow(
  progress: Record<string, UserWordRecord>,
  matcher: (localHour: number) => boolean
): number {
  let matched = 0;
  for (const record of Object.values(progress)) {
    const lastAt = record.srs.lastReviewedAt;
    if (typeof lastAt === 'number' && Number.isFinite(lastAt)) {
      if (matcher(new Date(lastAt).getHours())) {
        matched += 1;
      }
    }
  }
  return matched;
}

function clampProgressPct(current: number, target: number): number {
  if (target <= 0) return 100;
  return Math.min(100, Math.round((Math.max(0, current) / target) * 100));
}

/**
 * Evaluates all unlockable User Milestones deterministically from user stats and progress records.
 */
export function evaluateUserMilestones(
  stats: UserStats,
  progress: Record<string, UserWordRecord>,
  words?: WordEntry[]
): UserMilestone[] {
  const activeWordIds = words ? new Set(words.map((w) => w.id)) : null;

  let masteredCount = 0;
  let personalCreations = 0;

  for (const record of Object.values(progress)) {
    if (record.status === 'mastered' && (!activeWordIds || activeWordIds.has(record.wordId))) {
      masteredCount += 1;
    }
    personalCreations += record.personalSentences?.length ?? 0;
    if (record.personalNote && record.personalNote.trim().length > 0) {
      personalCreations += 1;
    }
  }

  const morningReviews = Math.max(
    stats.morningReviewsCount ?? 0,
    countRecordsReviewedInWindow(progress, (hour) => hour >= 5 && hour < 12)
  );
  const nightReviews = Math.max(
    stats.nightReviewsCount ?? 0,
    countRecordsReviewedInWindow(progress, (hour) => hour >= 22 || hour < 5)
  );
  const dailyStreak = Math.max(0, stats.dailyStreak || 0);
  const totalReviews = Math.max(0, stats.totalReviewsCompleted || 0);

  const defs: Array<{
    id: UserMilestone['id'];
    titleEn: string;
    titleFa: string;
    descriptionFa: string;
    current: number;
    target: number;
    tone: UserMilestone['tone'];
  }> = [
    {
      id: 'early_bird',
      titleEn: 'Early Bird',
      titleFa: 'سحرخیز',
      descriptionFa: 'انجام حداقل ۱ مرور صبحگاهی (ساعت ۵ تا ۱۲)',
      current: morningReviews,
      target: 1,
      tone: 'amber',
    },
    {
      id: 'deep_diver',
      titleEn: 'Deep Diver',
      titleFa: 'غواص عمیق',
      descriptionFa: 'رسیدن به تسلط کامل در حداقل ۳ لغت',
      current: masteredCount,
      target: 3,
      tone: 'emerald',
    },
    {
      id: 'steady_flame',
      titleEn: 'Steady Flame',
      titleFa: 'شعله‌ی پیوسته',
      descriptionFa: 'حفظ زنجیره‌ی مطالعه‌ی روزانه برای ۳ روز متوالی',
      current: dailyStreak,
      target: 3,
      tone: 'rose',
    },
    {
      id: 'memory_builder',
      titleEn: 'Memory Builder',
      titleFa: 'معمار حافظه',
      descriptionFa: 'تکمیل ۱۰ مرور فعال در سیستم تکرار فاصله‌دار',
      current: totalReviews,
      target: 10,
      tone: 'teal',
    },
    {
      id: 'context_crafter',
      titleEn: 'Context Crafter',
      titleFa: 'جمله‌ساز خلاق',
      descriptionFa: 'ثبت ۲ جمله یا یادداشت شخصی روی کارت لغات',
      current: personalCreations,
      target: 2,
      tone: 'stone',
    },
    {
      id: 'night_owl',
      titleEn: 'Night Owl',
      titleFa: 'شب‌زنده‌دار',
      descriptionFa: 'انجام حداقل ۱ مرور شبانه (ساعت ۲۲ تا ۵ بامداد)',
      current: nightReviews,
      target: 1,
      tone: 'indigo',
    },
  ];

  return defs.map((def) => ({
    ...def,
    unlocked: def.current >= def.target,
    progressPct: clampProgressPct(def.current, def.target),
  }));
}


