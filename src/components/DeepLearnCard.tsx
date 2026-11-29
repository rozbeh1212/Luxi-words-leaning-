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
  Plus,
  Tag,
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
    toneClass: 'text-[#B45309] dark:text-amber-300',
  },
  neutral: {
    labelFa: 'خنثی و همه‌کاره',
    labelEn: 'Neutral',
    level: 3,
    toneClass: 'text-[#3C434A] dark:text-[#CBD3DB]',
  },
  formal: {
    labelFa: 'رسمی و حرفه‌ای',
    labelEn: 'Formal',
    level: 4,
    toneClass: 'text-[#0F5C4D] dark:text-emerald-300',
  },
  literary: {
    labelFa: 'ادبی و کتابی',
    labelEn: 'Literary',
    level: 5,
    toneClass: 'text-teal-800 dark:text-teal-300',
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
        className="inline-block font-mono text-[13px] text-[#14171A] dark:text-[#ECEFF1] mx-0.5"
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
    allTags,
    getRecord,
    getStatus,
    handleSetWordStatus,
    handleStartLearning,
    handleUpdateNote,
    handleUpdateWordTags,
  } = useProgress();

  const record = getRecord(word.id);
  const status = getStatus(word.id);
  const wordTags = word.tags ?? [];

  const [activeSenseIndex, setActiveSenseIndex] = useState(0);
  const [showPersian, setShowPersian] = useState(true);
  const [trapsOpen, setTrapsOpen] = useState(true);
  const [etymologyOpen, setEtymologyOpen] = useState(false);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState(record?.personalNote ?? '');
  const [noteSavedTick, setNoteSavedTick] = useState(false);
  const [tagDraft, setTagDraft] = useState('');

  useEffect(() => {
    setActiveSenseIndex(0);
    setNoteDraft(record?.personalNote ?? '');
    setNoteSavedTick(false);
    setTagDraft('');
  }, [word.id, record?.personalNote]);

  const handleAddTag = (rawTag: string) => {
    const cleaned = rawTag.trim().replace(/^#+/, '').trim();
    if (!cleaned) return;
    handleUpdateWordTags(word.id, [...wordTags, cleaned]);
    setTagDraft('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const needle = tagToRemove.toLowerCase();
    handleUpdateWordTags(
      word.id,
      wordTags.filter((t) => t.toLowerCase() !== needle)
    );
  };

  const suggestedTags = allTags
    .map((item) => item.tag)
    .filter((t) => !wordTags.some((wt) => wt.toLowerCase() === t.toLowerCase()))
    .slice(0, 5);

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
    if (status === 'unseen' || status === 'to_learn' || status === 'mastered') {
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
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-center sm:items-center sm:p-5 bg-[#0C0F11]/60 backdrop-blur-xs"
    >
      <div className="relative flex flex-col w-full max-w-[560px] h-full sm:h-auto sm:max-h-[90dvh] sm:rounded-[28px] sm:border sm:border-[#E5E0D5] dark:sm:border-[#232B32] bg-[#F7F5F0] dark:bg-[#0E1215] shadow-2xl overflow-hidden">
        {/* Top Sheet Bar */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-5 h-14 bg-[#FBF9F5] dark:bg-[#14191D] border-b border-[#E5E0D5] dark:border-[#232B32]">
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن کارت لغت"
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#5A626A] dark:text-[#A3ADB7] hover:bg-[#ECE8DF] dark:hover:bg-[#1E252B] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <div
            dir="ltr"
            className="flex items-center gap-2 text-xs font-medium text-[#6B727A] dark:text-[#949EA8] font-mono tabular-nums"
          >
            <span>#{word.frequencyRank.toLocaleString('en-US')}</span>
            <span aria-hidden="true" className="opacity-50">
              ·
            </span>
            <span className="font-semibold text-[#0F5C4D] dark:text-emerald-400">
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
              className="min-h-[38px] px-3 py-1 text-xs font-semibold font-fa rounded-xl bg-[#EFECE4] dark:bg-[#1C2329] text-[#14171A] dark:text-[#ECEFF1] border border-[#E2DDD2] dark:border-[#2B353E] focus-visible:outline-2 focus-visible:outline-[#0F5C4D] cursor-pointer"
            >
              {(Object.keys(STATUS_LABELS) as WordStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </header>

        {/* Scrollable Editorial Sheet Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-6 pb-28 space-y-6">
          {/* Editorial Headword Hero */}
          <section className="space-y-4">
            <div dir="ltr" className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-4xl sm:text-[42px] leading-none font-semibold tracking-tight text-[#14171A] dark:text-white">
                {word.word}
              </h2>
              <span className="text-sm font-medium text-[#6B727A] dark:text-[#949EA8] font-en">
                {word.phonetics.syllables}
              </span>
            </div>

            {/* Dual US / UK Audio Pads */}
            <div dir="ltr" className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => triggerSpeak(word.word, 'en-US', 'us')}
                aria-label={`پخش تلفظ آمریکایی ${word.word}`}
                className={`min-h-[52px] px-3.5 py-2.5 rounded-2xl border text-left transition-all flex items-center gap-3 active:scale-[0.98] ${
                  speakingKey === 'us'
                    ? 'bg-[#0F5C4D]/10 dark:bg-emerald-500/15 border-[#0F5C4D] dark:border-emerald-500 text-[#0B483C] dark:text-emerald-200'
                    : 'bg-white dark:bg-[#14191D] border-[#E5E0D5] dark:border-[#232B32] text-[#2A3036] dark:text-[#D9E0E6] hover:border-[#0F5C4D]/40 dark:hover:border-emerald-500/40'
                }`}
              >
                <span className="w-8 h-8 rounded-full bg-[#F3F0E8] dark:bg-[#1C2329] text-[#0F5C4D] dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Volume2 className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#6B727A] dark:text-[#8E98A2] leading-none">
                    US
                  </div>
                  <div className="mt-1 text-xs font-mono truncate text-[#14171A] dark:text-[#ECEFF1]">
                    {word.phonetics.us}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => triggerSpeak(word.word, 'en-GB', 'uk')}
                aria-label={`پخش تلفظ بریتانیایی ${word.word}`}
                className={`min-h-[52px] px-3.5 py-2.5 rounded-2xl border text-left transition-all flex items-center gap-3 active:scale-[0.98] ${
                  speakingKey === 'uk'
                    ? 'bg-[#0F5C4D]/10 dark:bg-emerald-500/15 border-[#0F5C4D] dark:border-emerald-500 text-[#0B483C] dark:text-emerald-200'
                    : 'bg-white dark:bg-[#14191D] border-[#E5E0D5] dark:border-[#232B32] text-[#2A3036] dark:text-[#D9E0E6] hover:border-[#0F5C4D]/40 dark:hover:border-emerald-500/40'
                }`}
              >
                <span className="w-8 h-8 rounded-full bg-[#F3F0E8] dark:bg-[#1C2329] text-[#0F5C4D] dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Volume2 className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[#6B727A] dark:text-[#8E98A2] leading-none">
                    UK
                  </div>
                  <div className="mt-1 text-xs font-mono truncate text-[#14171A] dark:text-[#ECEFF1]">
                    {word.phonetics.uk}
                  </div>
                </div>
              </button>
            </div>
          </section>

          {/* Sense Switcher & Active Definition Sheet */}
          <section aria-label="معانی مختلف لغت" className="space-y-3.5">
            <div
              role="tablist"
              dir="ltr"
              className="flex items-center gap-1.5 p-1 bg-[#ECE8DF] dark:bg-[#171D22] rounded-2xl overflow-x-auto"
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
                    className={`flex-1 min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
                      isSelected
                        ? 'bg-white dark:bg-[#232C34] text-[#0F5C4D] dark:text-emerald-300 shadow-xs'
                        : 'text-[#636B73] dark:text-[#949EA8] hover:text-[#14171A] dark:hover:text-white'
                    }`}
                  >
                    <span className="capitalize">{sense.partOfSpeech}</span>
                    <span className="mx-1.5 opacity-45">·</span>
                    <span className="font-mono">{sense.cefr}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Sense Surface (Whitespace & Hairlines instead of nested cards) */}
            <div className="bg-white dark:bg-[#14191D] rounded-2xl border border-[#E5E0D5] dark:border-[#232B32] lexi-surface p-5 space-y-5">
              {/* Register Spectrum + Persian Toggle */}
              <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-[#EFECE4] dark:border-[#1E252B]">
                <div className="flex items-center gap-2.5" dir="rtl">
                  <div className="flex items-end gap-0.5 h-3.5" aria-hidden="true">
                    {[1, 2, 3, 4, 5].map((step) => (
                      <span
                        key={step}
                        className={`w-1.5 rounded-full transition-colors ${
                          step <= registerInfo.level
                            ? 'bg-[#0F5C4D] dark:bg-emerald-400'
                            : 'bg-[#E2DDD2] dark:bg-[#2A333B]'
                        }`}
                        style={{ height: `${5 + step * 2}px` }}
                      />
                    ))}
                  </div>
                  <span className={`text-xs font-semibold font-fa ${registerInfo.toneClass}`}>
                    {registerInfo.labelFa}
                  </span>
                  <span className="text-[11px] text-[#7D858D] font-en" dir="ltr">
                    {registerInfo.labelEn}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPersian((v) => !v)}
                  aria-label={showPersian ? 'مخفی کردن ترجمه فارسی' : 'نمایش ترجمه فارسی'}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-medium font-fa text-[#555D65] dark:text-[#A3ADB7] hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  dir="rtl"
                >
                  {showPersian ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showPersian ? 'مخفی‌سازی فارسی' : 'نمایش فارسی'}</span>
                </button>
              </div>

              {/* English Definition */}
              <div dir="ltr" className="space-y-1">
                <div className="text-xs font-medium text-[#7D858D] dark:text-[#8E98A2]">
                  Definition
                </div>
                <p className="text-[15.5px] leading-relaxed text-[#14171A] dark:text-[#ECEFF1] font-en">
                  {activeSense.englishDefinition}
                </p>
              </div>

              {/* Toggleable Persian Living vs Literal Block (Soft tinted surface, no heavy border) */}
              {showPersian && (
                <div
                  dir="rtl"
                  className="rounded-2xl bg-[#F7F5F0] dark:bg-[#192026] p-4 space-y-3"
                >
                  <div>
                    <div className="text-[11px] font-semibold text-[#0F5C4D] dark:text-emerald-400 font-fa">
                      معادل زنده‌ی فارسی
                    </div>
                    <p className="mt-1 text-[15.5px] font-bold text-[#14171A] dark:text-white leading-7 font-fa">
                      {activeSense.persianLivingMeaning}
                    </p>
                  </div>
                  <div className="pt-2.5 border-t border-[#E7E3DA] dark:border-[#242E36]">
                    <div className="text-[11px] font-medium text-[#6B727A] dark:text-[#8E98A2] font-fa">
                      ترجمه‌ی دقیق تحت‌اللفظی
                    </div>
                    <p className="mt-1 text-sm text-[#3C434A] dark:text-[#CBD3DB] leading-relaxed font-fa">
                      {activeSense.persianLiteralMeaning}
                    </p>
                  </div>
                </div>
              )}

              {/* Grammar Pattern */}
              {activeSense.grammarPattern && (
                <div dir="ltr" className="space-y-1.5">
                  <div className="text-xs font-medium text-[#7D858D] dark:text-[#8E98A2]">
                    Grammar Pattern
                  </div>
                  <div className="px-3.5 py-2.5 rounded-xl bg-[#F7F5F0] dark:bg-[#192026] font-mono text-xs text-[#23292F] dark:text-[#D9E0E6]">
                    {activeSense.grammarPattern}
                  </div>
                </div>
              )}

              {/* Interactive Collocations */}
              {activeSense.collocations.length > 0 && (
                <div dir="ltr" className="space-y-2">
                  <div className="text-xs font-medium text-[#7D858D] dark:text-[#8E98A2]">
                    High-Value Collocations
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeSense.collocations.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => triggerSpeak(col, 'en-US', `col_${col}`)}
                        className={`min-h-[34px] px-3 py-1 rounded-xl border text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                          speakingKey === `col_${col}`
                            ? 'bg-[#0F5C4D]/10 border-[#0F5C4D] text-[#0F5C4D] dark:bg-emerald-500/15 dark:border-emerald-500 dark:text-emerald-300'
                            : 'bg-[#FAF8F4] dark:bg-[#192026] border-[#E5E0D5] dark:border-[#263038] text-[#2A3036] dark:text-[#D9E0E6] hover:border-[#0F5C4D]/45 dark:hover:border-emerald-500/50'
                        }`}
                      >
                        <span>{col}</span>
                        <Volume2 className="w-3 h-3 text-[#7D858D]" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Nuance Comparison */}
              {activeSense.nuanceComparison && (
                <div
                  dir="rtl"
                  className="pt-4 border-t border-[#EFECE4] dark:border-[#1E252B] space-y-1"
                >
                  <div className="text-xs font-semibold text-[#0F5C4D] dark:text-emerald-400 font-fa">
                    مقایسه‌ی ظریف و تفاوت کاربرد
                  </div>
                  <p className="text-sm leading-7 text-[#3C434A] dark:text-[#CBD3DB] font-fa">
                    {activeSense.nuanceComparison}
                  </p>
                </div>
              )}

              {/* Conversational Examples */}
              {activeSense.examples.length > 0 && (
                <div className="pt-4 border-t border-[#EFECE4] dark:border-[#1E252B] space-y-2.5">
                  <div dir="rtl" className="text-xs font-semibold text-[#6B727A] dark:text-[#8E98A2] font-fa">
                    مثال‌های طبیعی در مکالمه
                  </div>
                  <div className="divide-y divide-[#F1EEE7] dark:divide-[#1E252B]">
                    {activeSense.examples.map((ex, i) => (
                      <div key={i} className="py-3 first:pt-1 last:pb-0 space-y-1.5">
                        <div dir="ltr" className="flex items-start justify-between gap-2.5">
                          <p className="text-[14.5px] leading-relaxed text-[#14171A] dark:text-[#ECEFF1] font-en">
                            {ex.en}
                          </p>
                          <button
                            type="button"
                            onClick={() => triggerSpeak(ex.en, 'en-US', `ex_${i}`)}
                            aria-label={`پخش مثال ${i + 1}`}
                            className="shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7D858D] hover:text-[#0F5C4D] dark:hover:text-emerald-400 hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] transition-colors"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        </div>
                        {showPersian && (
                          <p
                            dir="rtl"
                            className="text-xs leading-6 text-[#5A626A] dark:text-[#98A2AC] font-fa"
                          >
                            {ex.fa}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Collapsible 1: Persian Traps */}
          {hasTraps && (
            <section className="rounded-2xl border border-amber-300/75 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/20 overflow-hidden">
              <button
                type="button"
                aria-expanded={trapsOpen}
                onClick={() => setTrapsOpen((o) => !o)}
                dir="rtl"
                className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 text-right"
              >
                <div className="flex items-center gap-2 text-[#92400E] dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-bold font-fa">تله‌های فارسی‌زبانان</span>
                </div>
                {trapsOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#B45309] dark:text-amber-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#B45309] dark:text-amber-400" />
                )}
              </button>
              {trapsOpen && (
                <div
                  dir="rtl"
                  className="px-4 pb-4 space-y-3 border-t border-amber-200/70 dark:border-amber-900/50 pt-3.5"
                >
                  {word.persianTraps.pronunciationTrap && (
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-[#92400E] dark:text-amber-300 font-fa">
                        تله‌ی تلفظ
                      </div>
                      <p className="text-sm leading-7 text-[#2A3036] dark:text-[#DDE3E8] font-fa">
                        {renderBidiText(word.persianTraps.pronunciationTrap)}
                      </p>
                    </div>
                  )}
                  {word.persianTraps.meaningTrap && (
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-[#92400E] dark:text-amber-300 font-fa">
                        تله‌ی معنایی
                      </div>
                      <p className="text-sm leading-7 text-[#2A3036] dark:text-[#DDE3E8] font-fa">
                        {renderBidiText(word.persianTraps.meaningTrap)}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {/* Collapsible 2: Etymology & Word Family */}
          <section className="rounded-2xl border border-[#E5E0D5] dark:border-[#232B32] bg-white dark:bg-[#14191D] overflow-hidden">
            <button
              type="button"
              aria-expanded={etymologyOpen}
              onClick={() => setEtymologyOpen((o) => !o)}
              dir="rtl"
              className="w-full min-h-[50px] px-4 py-3 flex items-center justify-between gap-3 text-right"
            >
              <div className="flex items-center gap-2 text-[#14171A] dark:text-white">
                <GitBranch className="w-4 h-4 shrink-0 text-[#0F5C4D] dark:text-emerald-400" />
                <span className="text-sm font-bold font-fa">ریشه و خانواده‌ی کلمه</span>
              </div>
              {etymologyOpen ? (
                <ChevronUp className="w-4 h-4 text-[#6B727A]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#6B727A]" />
              )}
            </button>
            {etymologyOpen && (
              <div className="px-4 pb-4 pt-3.5 border-t border-[#EFECE4] dark:border-[#1E252B] space-y-3.5">
                <p
                  dir="rtl"
                  className="text-sm leading-7 text-[#3C434A] dark:text-[#CBD3DB] font-fa"
                >
                  {word.etymology.origin}
                </p>
                {word.etymology.persianCognate && (
                  <div
                    dir="rtl"
                    className="rounded-xl bg-[#0F5C4D]/8 dark:bg-emerald-500/12 px-3.5 py-2.5"
                  >
                    <div className="text-[11px] font-semibold text-[#0F5C4D] dark:text-emerald-300 font-fa">
                      هم‌ریشه‌ی فارسی (هندواروپایی)
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#0B3B31] dark:text-emerald-100 font-fa">
                      {word.etymology.persianCognate}
                    </div>
                  </div>
                )}
                {word.etymology.wordFamily.length > 0 && (
                  <div dir="ltr" className="space-y-1.5">
                    <div className="text-xs font-medium text-[#7D858D] dark:text-[#8E98A2]">
                      Word Family
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-medium text-[#2A3036] dark:text-[#D9E0E6] font-en">
                      {word.etymology.wordFamily.map((member, idx) => (
                        <span key={member} className="inline-flex items-center gap-2.5">
                          <span>{member}</span>
                          {idx < word.etymology.wordFamily.length - 1 && (
                            <span aria-hidden="true" className="text-[#C8C2B6] dark:text-[#3A454F]">
                              ·
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Topic Tags / Custom Deck Editor */}
          <section
            dir="rtl"
            className="rounded-2xl border border-[#E5E0D5] dark:border-[#232B32] bg-white dark:bg-[#14191D] p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="word-tag-input"
                className="flex items-center gap-2 text-sm font-bold text-[#14171A] dark:text-white font-fa"
              >
                <Tag className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400" />
                <span>دسته‌بندی موضوعی / تگ‌ها</span>
              </label>
              <span className="text-[11px] text-[#7D858D] font-fa">
                برای فیلتر و مرور اختصاصی
              </span>
            </div>

            {wordTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5" dir="ltr">
                {wordTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    aria-label={`حذف تگ ${tag}`}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl border border-[#0F5C4D]/25 dark:border-emerald-500/35 bg-[#0F5C4D]/8 dark:bg-emerald-500/15 text-[#0B483C] dark:text-emerald-200 hover:bg-rose-50 hover:border-rose-300 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:border-rose-800 dark:hover:text-rose-300 text-xs font-semibold font-en inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>#{tag}</span>
                    <X className="w-3 h-3 shrink-0" />
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddTag(tagDraft);
              }}
              className="flex items-center gap-2"
            >
              <input
                id="word-tag-input"
                type="text"
                dir="auto"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                placeholder="نام دسته جدید (مثلاً IELTS، Work، سفر)..."
                className="flex-1 min-h-[40px] rounded-xl bg-[#F7F5F0] dark:bg-[#192026] border border-[#E5E0D5] dark:border-[#263038] px-3 text-xs text-[#14171A] dark:text-[#ECEFF1] placeholder:text-[#8E969E] font-fa focus:outline-none focus:border-[#0F5C4D] dark:focus:border-emerald-500 transition-colors"
              />
              <button
                type="submit"
                disabled={!tagDraft.trim()}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] disabled:opacity-45 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold font-fa inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن</span>
              </button>
            </form>

            {suggestedTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-[#7D858D] font-fa">دسته‌های موجود:</span>
                {suggestedTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleAddTag(tag)}
                    className="min-h-[28px] px-2.5 rounded-lg border border-[#E5E0D5] dark:border-[#263038] bg-[#FAF8F4] dark:bg-[#181F25] hover:border-[#0F5C4D]/45 text-[#555D65] dark:text-[#A3ADB7] hover:text-[#0F5C4D] dark:hover:text-emerald-300 text-[11px] font-medium font-en transition-colors"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Personal Note & Saved Arena Sentences */}
          <section className="rounded-2xl border border-[#E5E0D5] dark:border-[#232B32] bg-white dark:bg-[#14191D] p-4 sm:p-5 space-y-3">
            <div dir="rtl" className="flex items-center justify-between">
              <label
                htmlFor="personal-note-input"
                className="flex items-center gap-2 text-sm font-bold text-[#14171A] dark:text-white font-fa"
              >
                <BookMarked className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400" />
                <span>یادداشت شخصی من</span>
              </label>
              {noteSavedTick && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F5C4D] dark:text-emerald-400 font-fa">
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
              className="w-full rounded-xl bg-[#F7F5F0] dark:bg-[#192026] border border-[#E5E0D5] dark:border-[#263038] px-3.5 py-2.5 text-sm text-[#14171A] dark:text-[#ECEFF1] placeholder:text-[#8E969E] font-fa focus:outline-none focus:border-[#0F5C4D] dark:focus:border-emerald-500 transition-colors resize-none"
            />

            {record && record.personalSentences.length > 0 && (
              <div className="pt-3 border-t border-[#EFECE4] dark:border-[#1E252B] space-y-2.5">
                <div dir="rtl" className="text-xs font-semibold text-[#6B727A] dark:text-[#8E98A2] font-fa">
                  جملات ساخته‌شده در آرنا ({toPersianDigits(record.personalSentences.length)})
                </div>
                <div className="space-y-2">
                  {record.personalSentences.map((item, idx) => (
                    <div
                      key={`${item.createdAt}_${idx}`}
                      className="rounded-xl bg-[#F7F5F0] dark:bg-[#192026] p-3.5 space-y-1.5"
                    >
                      <p dir="ltr" className="text-xs font-medium text-[#14171A] dark:text-[#ECEFF1] font-en">
                        “{item.text}”
                      </p>
                      {item.feedback && (
                        <p
                          dir="rtl"
                          className="text-xs leading-6 text-[#0F5C4D] dark:text-emerald-300 font-fa whitespace-pre-line"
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

        {/* Sticky Frosted Bottom Action Dock */}
        <footer className="absolute bottom-0 inset-x-0 px-4 sm:px-6 pb-4 pt-7 bg-gradient-to-t from-[#F7F5F0] via-[#F7F5F0] to-transparent dark:from-[#0E1215] dark:via-[#0E1215]">
          {status === 'learning' ? (
            <div className="flex items-center gap-2.5" dir="rtl">
              <div className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32]">
                <div className="text-[11px] text-[#6B727A] dark:text-[#8E98A2] font-fa">
                  وضعیت مرور فعال
                </div>
                <div className="text-xs font-bold text-[#14171A] dark:text-white font-fa truncate">
                  {countdownLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={handlePrimaryCta}
                className="min-h-[48px] px-5 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold font-fa inline-flex items-center gap-2 whitespace-nowrap transition-all active:scale-[0.98] shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>مرور الان</span>
              </button>
            </div>
          ) : status === 'mastered' ? (
            <div className="flex items-center gap-2.5" dir="rtl">
              <div className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#0F5C4D]/10 dark:bg-emerald-500/15 border border-[#0F5C4D]/25 dark:border-emerald-500/30">
                <div className="text-[11px] text-[#0F5C4D] dark:text-emerald-300 font-fa">
                  یادگرفته‌شده
                </div>
                <div className="text-xs font-bold text-[#0B3B31] dark:text-emerald-100 font-fa truncate">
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
                className="min-h-[48px] px-5 rounded-xl bg-[#14171A] hover:bg-[#2A3036] dark:bg-white dark:hover:bg-[#E5E8EC] text-white dark:text-[#14171A] text-sm font-semibold font-fa whitespace-nowrap transition-colors shrink-0"
              >
                تمرین دوباره
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handlePrimaryCta}
              dir="rtl"
              className="w-full min-h-[50px] px-5 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold font-fa flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99]"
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
