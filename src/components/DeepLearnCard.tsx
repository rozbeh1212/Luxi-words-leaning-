import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GitBranch,
  Play,
  Volume2,
  X,
} from 'lucide-react';
import type { RegisterType, WordEntry, WordStatus } from '../types/schema';
import { useProgress } from '../context/ProgressContext';
import {
  formatNextReviewCountdown,
  toPersianDigits,
} from '../services/progressEngine';
import { speakEnglish, type AccentVariant } from '../services/speechService';

interface DeepLearnCardProps {
  word: WordEntry;
  onClose: () => void;
  onStartPracticeWord?: (wordId: string) => void;
}

const REGISTER_CONFIG: Record<
  RegisterType,
  { labelFa: string; labelEn: string; level: number; toneClass: string }
> = {
  slang: {
    labelFa: 'عامیانه و خیابانی',
    labelEn: 'Slang',
    level: 1,
    toneClass: 'text-rose-700 dark:text-rose-300',
  },
  casual: {
    labelFa: 'محاوره‌ای',
    labelEn: 'Casual',
    level: 2,
    toneClass: 'text-amber-700 dark:text-amber-300',
  },
  neutral: {
    labelFa: 'خنثی و همه‌کاره',
    labelEn: 'Neutral',
    level: 3,
    toneClass: 'text-slate-700 dark:text-slate-300',
  },
  formal: {
    labelFa: 'رسمی و حرفه‌ای',
    labelEn: 'Formal',
    level: 4,
    toneClass: 'text-indigo-700 dark:text-indigo-300',
  },
  literary: {
    labelFa: 'ادبی و کتابی',
    labelEn: 'Literary',
    level: 5,
    toneClass: 'text-violet-700 dark:text-violet-300',
  },
};

const STATUS_LABELS: Record<WordStatus, string> = {
  unseen: 'بررسی‌نشده',
  to_learn: 'قراره یاد بگیرم',
  learning: 'در حال یادگیری',
  mastered: 'یادگرفته‌شده',
};

function renderBidiText(text: string) {
  // Isolate IPA segments like /ˈæd.res/ so BiDi never flips slashes or stress marks
  const parts = text.split(/(\/[^/\s]+\/)/g);
  return parts.map((part, idx) =>
    part.startsWith('/') && part.endsWith('/') ? (
      <bdi
        key={idx}
        dir="ltr"
        className="inline-block font-mono text-[13px] text-slate-900 dark:text-slate-100 mx-0.5"
      >
        {part}
      </bdi>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function DeepLearnCard({
  word,
  onClose,
  onStartPracticeWord,
}: DeepLearnCardProps) {
  const {
    getRecord,
    getStatus,
    handleSetWordStatus,
    handleStartLearning,
    handleUpdateNote,
  } = useProgress();

  const record = getRecord(word.id);
  const status = getStatus(word.id);

  const [activeSenseIndex, setActiveSenseIndex] = useState(0);
  const [showPersian, setShowPersian] = useState(true);
  const [trapsOpen, setTrapsOpen] = useState(true);
  const [etymologyOpen, setEtymologyOpen] = useState(false);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState(record?.personalNote ?? '');
  const [noteSavedTick, setNoteSavedTick] = useState(false);

  // Sync draft if switching to a different word while open
  useEffect(() => {
    setActiveSenseIndex(0);
    setNoteDraft(record?.personalNote ?? '');
    setNoteSavedTick(false);
  }, [word.id, record?.personalNote]);

  // Escape key closes sheet
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeSense = word.senses[activeSenseIndex] ?? word.senses[0];
  const registerInfo = REGISTER_CONFIG[activeSense.register] ?? REGISTER_CONFIG.neutral;
  const hasTraps = Boolean(
    word.persianTraps.pronunciationTrap || word.persianTraps.meaningTrap
  );

  const triggerSpeak = (text: string, accent: AccentVariant, key: string) => {
    setSpeakingKey(key);
    speakEnglish(text, accent);
    window.setTimeout(() => {
      setSpeakingKey((prev) => (prev === key ? null : prev));
    }, 850);
  };

  const onNoteChange = (nextVal: string) => {
    setNoteDraft(nextVal);
    handleUpdateNote(word.id, nextVal);
    setNoteSavedTick(true);
  };

  const handlePrimaryCta = () => {
    if (status === 'unseen' || status === 'to_learn') {
      handleStartLearning(word.id);
    } else if (status === 'mastered') {
      handleStartLearning(word.id);
    }
    if (onStartPracticeWord) {
      onStartPracticeWord(word.id);
    }
  };

  const countdownLabel = formatNextReviewCountdown(record);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`جزئیات لغت ${word.word}`}
      className="fixed inset-0 z-50 flex justify-center sm:items-center sm:py-4 sm:px-3 bg-slate-950/55 backdrop-blur-xs"
    >
      <div className="relative flex flex-col w-full max-w-[430px] h-full sm:max-h-[900px] sm:rounded-[28px] sm:border sm:border-slate-200/90 dark:sm:border-slate-800 bg-[#F7F8FA] dark:bg-[#0B0F17] shadow-2xl overflow-hidden">
        {/* Top Sheet Bar */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 h-14 bg-white dark:bg-[#111827] border-b border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن کارت لغت"
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div
            dir="ltr"
            className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 font-mono tabular-nums"
          >
            <span>#{word.frequencyRank.toLocaleString('en-US')}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-indigo-700 dark:text-indigo-400">
              {word.overallCefr}
            </span>
          </div>

          <div dir="rtl">
            <label htmlFor="card-status-select" className="sr-only">
              وضعیت یادگیری لغت
            </label>
            <select
              id="card-status-select"
              value={status}
              onChange={(e) => handleSetWordStatus(word.id, e.target.value as WordStatus)}
              className="min-h-[38px] px-3 py-1 text-xs font-medium font-fa rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-600 cursor-pointer"
            >
              {(Object.keys(STATUS_LABELS) as WordStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 pt-5 pb-28 space-y-5">
          {/* Word Hero & Dual US/UK Audio */}
          <section className="bg-white dark:bg-[#131A26] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4">
            <div dir="ltr" className="flex items-baseline justify-between gap-3">
              <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white font-en">
                {word.word}
              </h2>
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400 font-en">
                {word.phonetics.syllables}
              </span>
            </div>

            {/* Dual Pronunciation Controls */}
            <div dir="ltr" className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => triggerSpeak(word.word, 'en-US', 'us')}
                aria-label={`پخش تلفظ آمریکایی ${word.word}`}
                className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                  speakingKey === 'us'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-800 dark:text-indigo-200'
                    : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <Volume2 className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 leading-none">
                    US
                  </div>
                  <div className="mt-1 text-xs font-mono truncate text-slate-800 dark:text-slate-200">
                    {word.phonetics.us}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => triggerSpeak(word.word, 'en-GB', 'uk')}
                aria-label={`پخش تلفظ بریتانیایی ${word.word}`}
                className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                  speakingKey === 'uk'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-800 dark:text-indigo-200'
                    : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <Volume2 className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 leading-none">
                    UK
                  </div>
                  <div className="mt-1 text-xs font-mono truncate text-slate-800 dark:text-slate-200">
                    {word.phonetics.uk}
                  </div>
                </div>
              </button>
            </div>
          </section>

          {/* Sense Switcher Tabs */}
          <section aria-label="معانی مختلف لغت" className="space-y-3">
            <div
              role="tablist"
              dir="ltr"
              className="flex items-center gap-1.5 p-1 bg-slate-200/60 dark:bg-slate-800/80 rounded-xl overflow-x-auto"
            >
              {word.senses.map((sense, idx) => {
                const isSelected = idx === activeSenseIndex;
                return (
                  <button
                    key={sense.senseId}
                    role="tab"
                    type="button"
                    aria-selected={isSelected}
                    onClick={() => setActiveSenseIndex(idx)}
                    className={`flex-1 min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                      isSelected
                        ? 'bg-white dark:bg-[#131A26] text-indigo-700 dark:text-indigo-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span className="capitalize">{sense.partOfSpeech}</span>
                    <span className="mx-1.5 opacity-45">·</span>
                    <span className="font-mono">{sense.cefr}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Sense Card */}
            <div className="bg-white dark:bg-[#131A26] rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
              {/* Vibe Meter (Register) + Persian Toggle */}
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5" dir="rtl">
                  <div className="flex items-center gap-0.5" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((step) => (
                      <span
                        key={step}
                        className={`w-1.5 rounded-full transition-colors ${
                          step <= registerInfo.level
                            ? 'h-3.5 bg-indigo-600 dark:bg-indigo-400'
                            : 'h-2 bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <span className={`text-xs font-semibold font-fa ${registerInfo.toneClass}`}>
                    لحن: {registerInfo.labelFa}
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-en" dir="ltr">
                    ({registerInfo.labelEn})
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPersian((v) => !v)}
                  aria-label={showPersian ? 'مخفی کردن ترجمه فارسی' : 'نمایش ترجمه فارسی'}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium font-fa text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
                  dir="rtl"
                >
                  {showPersian ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showPersian ? 'مخفی‌سازی فارسی' : 'نمایش فارسی'}</span>
                </button>
              </div>

              {/* English Definition */}
              <div dir="ltr" className="space-y-1">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Definition
                </div>
                <p className="text-[15px] leading-relaxed text-slate-900 dark:text-slate-100 font-en">
                  {activeSense.englishDefinition}
                </p>
              </div>

              {/* Toggleable Persian Living vs Literal Block */}
              {showPersian && (
                <div
                  dir="rtl"
                  className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-3"
                >
                  <div>
                    <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400 font-fa">
                      معادل زنده‌ی فارسی
                    </div>
                    <p className="mt-1 text-[15px] font-semibold text-slate-900 dark:text-white leading-relaxed font-fa">
                      {activeSense.persianLivingMeaning}
                    </p>
                  </div>
                  <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 font-fa">
                      ترجمه‌ی دقیق تحت‌اللفظی
                    </div>
                    <p className="mt-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-fa">
                      {activeSense.persianLiteralMeaning}
                    </p>
                  </div>
                </div>
              )}

              {/* Grammar Pattern */}
              <div dir="ltr" className="space-y-1.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Grammar Pattern
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-100/80 dark:bg-slate-900/80 font-mono text-xs text-slate-800 dark:text-slate-200 border border-slate-200/60 dark:border-slate-800">
                  {activeSense.grammarPattern}
                </div>
              </div>

              {/* Collocations */}
              <div dir="ltr" className="space-y-1.5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  High-Value Collocations
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeSense.collocations.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => triggerSpeak(col, 'en-US', `col_${col}`)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors flex items-center gap-1.5"
                    >
                      <span>{col}</span>
                      <Volume2 className="w-3 h-3 text-slate-400" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Nuance Comparison */}
              <div
                dir="rtl"
                className="rounded-xl bg-indigo-50/55 dark:bg-indigo-950/25 border border-indigo-200/60 dark:border-indigo-900/60 p-3.5 space-y-1"
              >
                <div className="text-xs font-semibold text-indigo-800 dark:text-indigo-300 font-fa">
                  مقایسه‌ی ظریف و تفاوت کاربرد
                </div>
                <p className="text-sm leading-7 text-slate-700 dark:text-slate-300 font-fa">
                  {activeSense.nuanceComparison}
                </p>
              </div>

              {/* Conversational Examples */}
              <div className="space-y-2.5 pt-1">
                <div dir="rtl" className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-fa">
                  مثال‌های طبیعی در مکالمه
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeSense.examples.map((ex, i) => (
                    <div key={i} className="py-3 first:pt-1 last:pb-0 space-y-1.5">
                      <div dir="ltr" className="flex items-start justify-between gap-2">
                        <p className="text-sm leading-relaxed text-slate-900 dark:text-slate-100 font-en">
                          {ex.en}
                        </p>
                        <button
                          type="button"
                          onClick={() => triggerSpeak(ex.en, 'en-US', `ex_${i}`)}
                          aria-label={`پخش مثال ${i + 1}`}
                          className="shrink-0 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                      </div>
                      {showPersian && (
                        <p
                          dir="rtl"
                          className="text-xs leading-6 text-slate-600 dark:text-slate-400 font-fa"
                        >
                          {ex.fa}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Collapsible Card 1: Persian Traps */}
          {hasTraps && (
            <section className="rounded-2xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 overflow-hidden">
              <button
                type="button"
                aria-expanded={trapsOpen}
                onClick={() => setTrapsOpen((o) => !o)}
                dir="rtl"
                className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-right"
              >
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-semibold font-fa">تله‌های فارسی‌زبانان</span>
                </div>
                {trapsOpen ? (
                  <ChevronUp className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                )}
              </button>
              {trapsOpen && (
                <div
                  dir="rtl"
                  className="px-4 pb-4 space-y-2.5 border-t border-amber-200/70 dark:border-amber-900/50 pt-3"
                >
                  {word.persianTraps.pronunciationTrap && (
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-amber-900 dark:text-amber-300 font-fa">
                        تله‌ی تلفظ
                      </div>
                      <p className="text-sm leading-7 text-slate-800 dark:text-slate-200 font-fa">
                        {renderBidiText(word.persianTraps.pronunciationTrap)}
                      </p>
                    </div>
                  )}
                  {word.persianTraps.meaningTrap && (
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-amber-900 dark:text-amber-300 font-fa">
                        تله‌ی معنایی
                      </div>
                      <p className="text-sm leading-7 text-slate-800 dark:text-slate-200 font-fa">
                        {renderBidiText(word.persianTraps.meaningTrap)}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Collapsible Card 2: Etymology & Word Family */}
          <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131A26] overflow-hidden">
            <button
              type="button"
              aria-expanded={etymologyOpen}
              onClick={() => setEtymologyOpen((o) => !o)}
              dir="rtl"
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-right"
            >
              <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <GitBranch className="w-4 h-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span className="text-sm font-semibold font-fa">ریشه و خانواده‌ی کلمه</span>
              </div>
              {etymologyOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>
            {etymologyOpen && (
              <div className="px-4 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <p
                  dir="rtl"
                  className="text-sm leading-7 text-slate-700 dark:text-slate-300 font-fa"
                >
                  {word.etymology.origin}
                </p>
                {word.etymology.persianCognate && (
                  <div
                    dir="rtl"
                    className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60 px-3 py-2.5"
                  >
                    <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 font-fa">
                      هم‌ریشه‌ی فارسی (هندواروپایی)
                    </div>
                    <div className="mt-0.5 text-sm font-medium text-emerald-950 dark:text-emerald-100 font-fa">
                      {word.etymology.persianCognate}
                    </div>
                  </div>
                )}
                <div dir="ltr" className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Word Family
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {word.etymology.wordFamily.map((member) => (
                      <span
                        key={member}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 font-en"
                      >
                        {member}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Personal Note & Sentences */}
          <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131A26] p-4 space-y-3">
            <div dir="rtl" className="flex items-center justify-between">
              <label
                htmlFor="personal-note-input"
                className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100 font-fa"
              >
                <BookMarked className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>یادداشت شخصی من</span>
              </label>
              {noteSavedTick && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 font-fa">
                  <Check className="w-3.5 h-3.5" />
                  ذخیره شد
                </span>
              )}
            </div>
            <textarea
              id="personal-note-input"
              dir="rtl"
              rows={2}
              value={noteDraft}
              onChange={(e) => onNoteChange(e.target.value)}
              placeholder="نکته‌ی شخصی، کد حافظه یا موقعیتی که این کلمه را شنیده‌اید بنویسید..."
              className="w-full rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 font-fa focus:outline-none focus:border-indigo-500 transition-colors resize-none"
            />

            {record && record.personalSentences.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div dir="rtl" className="text-xs font-semibold text-slate-500 dark:text-slate-400 font-fa">
                  جملات ساخته‌شده در آرنا ({toPersianDigits(record.personalSentences.length)})
                </div>
                <div className="space-y-2">
                  {record.personalSentences.map((item, idx) => (
                    <div
                      key={`${item.createdAt}_${idx}`}
                      className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 p-3 space-y-1.5"
                    >
                      <p dir="ltr" className="text-xs text-slate-900 dark:text-slate-100 font-en">
                        “{item.text}”
                      </p>
                      {item.feedback && (
                        <p
                          dir="rtl"
                          className="text-xs leading-6 text-indigo-800 dark:text-indigo-300 font-fa whitespace-pre-line"
                        >
                          {item.feedback}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Context-Aware Sticky Primary CTA */}
        <footer className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-[#F7F8FA] via-[#F7F8FA] to-transparent dark:from-[#0B0F17] dark:via-[#0B0F17] pt-6">
          {status === 'learning' ? (
            <div className="flex items-center gap-2.5" dir="rtl">
              <div className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-fa">
                  وضعیت مرور فعال
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 font-fa truncate">
                  {countdownLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="min-h-[48px] px-5 rounded-xl bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-sm font-semibold font-fa flex items-center gap-2 transition-colors shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>مرور الان</span>
              </button>
            </div>
          ) : status === 'mastered' ? (
            <div className="flex items-center gap-2.5" dir="rtl">
              <div className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-fa">
                  یادگرفته‌شده
                </div>
                <div className="text-xs font-semibold text-emerald-950 dark:text-emerald-100 font-fa truncate">
                  {record?.masteredSource === 'already_known'
                    ? 'از قبل بلد بودم'
                    : record?.masteredSource === 'srs_graduated'
                      ? 'مسلط‌شده با مرور'
                      : 'تأیید دستی'}
                </div>
              </div>
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold font-fa transition-colors shrink-0"
              >
                تمرین دوباره
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handlePrimaryCta}
              dir="rtl"
              className="w-full min-h-[48px] px-5 rounded-xl bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-sm font-semibold font-fa flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>شروع تمرین این لغت</span>
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
