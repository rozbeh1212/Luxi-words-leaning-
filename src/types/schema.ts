export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export type RegisterType = 'formal' | 'neutral' | 'casual' | 'slang' | 'literary';

export type StoryGenre = 'Noir & Crime' | 'Workplace Banter' | 'Everyday Life' | 'Sci-Fi';

export interface WordExample {
  en: string;
  fa: string;
}

export interface WordSense {
  senseId: string;
  partOfSpeech: string;
  cefr: CefrLevel;
  register: RegisterType;
  englishDefinition: string;
  persianLivingMeaning: string;
  persianLiteralMeaning: string;
  grammarPattern: string;
  collocations: string[];
  nuanceComparison: string;
  examples: WordExample[];
}

export interface PersianTraps {
  pronunciationTrap: string | null;
  meaningTrap: string | null;
}

export interface WordEtymology {
  origin: string;
  persianCognate: string | null;
  wordFamily: string[];
}

export interface WordPhonetics {
  us: string;
  uk: string;
  syllables: string;
}

export interface WordEntry {
  id: string;
  word: string;
  frequencyRank: number;
  overallCefr: CefrLevel;
  tags?: string[];
  phonetics: WordPhonetics;
  senses: WordSense[];
  persianTraps: PersianTraps;
  etymology: WordEtymology;
}

export interface MiniStoryLine {
  speaker: string;
  en: string;
  fa: string;
}

export interface MiniStory {
  id: string;
  title: string;
  genre: StoryGenre;
  cefr: CefrLevel;
  targetWordIds: string[];
  lines: MiniStoryLine[];
}

export type PersistedWordStatus = 'to_learn' | 'learning' | 'mastered';
export type WordStatus = 'unseen' | PersistedWordStatus;

export type MasteredSource = 'already_known' | 'srs_graduated' | 'manual' | null;

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface SrsState {
  intervalDays: number;
  easeFactor: number;
  repetitions: number;
  lapses: number;
  nextReviewAt: number | null;
  lastReviewedAt: number | null;
}

export interface PersonalSentence {
  text: string;
  feedback?: string;
  createdAt: number;
}

export interface UserWordRecord {
  wordId: string;
  status: PersistedWordStatus;
  masteredSource: MasteredSource;
  srs: SrsState;
  personalNote: string;
  personalSentences: PersonalSentence[];
  createdAt: number;
  updatedAt: number;
}

export interface DailyActivity {
  reviewed: number;
  learned: number;
}

export interface UserStats {
  dailyStreak: number;
  lastActiveDate: string;
  totalReviewsCompleted: number;
  historyByDate: Record<string, DailyActivity>;
  morningReviewsCount?: number;
  nightReviewsCount?: number;
}

export type MilestoneId =
  | 'early_bird'
  | 'deep_diver'
  | 'steady_flame'
  | 'memory_builder'
  | 'context_crafter'
  | 'night_owl';

export type MilestoneTone = 'amber' | 'emerald' | 'teal' | 'indigo' | 'rose' | 'stone';

export interface UserMilestone {
  id: MilestoneId;
  titleEn: string;
  titleFa: string;
  descriptionFa: string;
  unlocked: boolean;
  current: number;
  target: number;
  progressPct: number;
  tone: MilestoneTone;
}

export interface CustomPacksData {
  words: WordEntry[] | null;
  stories: MiniStory[] | null;
}

export interface LexiCoreBackup {
  version: 1;
  exportedAt: string;
  userProgress: Record<string, UserWordRecord>;
  userStats: UserStats;
  customPacks: CustomPacksData;
}
