import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import type { CefrLevel, WordEntry } from '../types/schema';
import { useProgress } from '../context/ProgressContext';
import { toPersianDigits } from '../services/progressEngine';
import { speakEnglish } from '../services/speechService';

interface DiscoverTabProps {
  onInspectWord: (word: WordEntry) => void;
  onGoToPractice: () => void;
}

const CEFR_FILTERS: Array<'ALL' | CefrLevel> = ['ALL', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function DiscoverTab({ onInspectWord, onGoToPractice }: DiscoverTabProps) {
  const {
    words,
    counts,
    getStatus,
    handleMarkAlreadyKnown,
    handleMarkToLearn,
  } = useProgress();

  const [scope, setScope] = useState<'unseen' | 'all'>('unseen');
  const [cefrFilter, setCefrFilter] = useState<'ALL' | CefrLevel>('ALL');
  const [query, setQuery] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const reviewedCount = Math.max(0, counts.total - counts.unseen);
  const progressPct = counts.total > 0 ? Math.round((reviewedCount / counts.total) * 100) : 0;

  const filteredWords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return words
      .filter((w) => {
        if (scope === 'unseen' && getStatus(w.id) !== 'unseen') return false;
        if (cefrFilter !== 'ALL') {
          const matchesOverall = w.overallCefr === cefrFilter;
          const matchesSense = w.senses.some((s) => s.cefr === cefrFilter);
          if (!matchesOverall && !matchesSense) return false;
        }
        if (q) {
          const inEnglish = w.word.toLowerCase().includes(q);
          const inPersian = w.senses.some(
            (s) =>
              s.persianLivingMeaning.includes(q) ||
              s.englishDefinition.toLowerCase().includes(q)
          );
          if (!inEnglish && !inPersian) return false;
        }
        return true;
      })
      .sort((a, b) => a.frequencyRank - b.frequencyRank);
  }, [words, scope, cefrFilter, query, getStatus]);

  const handlePlayWord = (word: WordEntry) => {
    setSpeakingId(word.id);
    speakEnglish(word.word, 'en-US');
    window.setTimeout(() => {
      setSpeakingId((prev) => (prev === word.id ? null : prev));
    }, 750);
  };

  return (
    <div className="px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 lg:pt-10 pb-8 sm:pb-12 space-y-6 sm:space-y-7">
      {/* Editorial Header + Mastery Meter + Scope Switch */}
      <section className="space-y-4" dir="rtl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-[28px] lg:text-[32px] font-bold text-[#14171A] dark:text-white font-fa tracking-tight leading-tight">
              کشف لغات جدید
            </h1>
            <p className="text-xs sm:text-sm text-[#636B73] dark:text-[#98A2AC] font-fa tabular-nums leading-relaxed">
              {toPersianDigits(counts.unseen)} لغت بررسی‌نشده از {toPersianDigits(counts.total)} لغت
              <span className="mx-2 text-[#C8C2B6] dark:text-[#333D46]" aria-hidden="true">
                ·
              </span>
              {toPersianDigits(progressPct)}٪ بررسی‌شده
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            {counts.dueToday > 0 && (
              <button
                type="button"
                onClick={onGoToPractice}
                className="min-h-[40px] px-4 rounded-xl bg-[#0F5C4D]/10 dark:bg-emerald-500/15 hover:bg-[#0F5C4D]/15 dark:hover:bg-emerald-500/25 text-[#0F5C4D] dark:text-emerald-300 text-xs font-semibold font-fa whitespace-nowrap transition-colors"
              >
                مرور امروز ({toPersianDigits(counts.dueToday)})
              </button>
            )}

            <div
              role="group"
              aria-label="فیلتر نمایش لغات"
              className="flex items-center p-1 rounded-xl bg-[#ECE8DF]/85 dark:bg-[#171D22]"
            >
              <button
                type="button"
                onClick={() => setScope('unseen')}
                className={`px-3.5 min-h-[34px] rounded-lg text-xs font-semibold font-fa transition-all whitespace-nowrap ${
                  scope === 'unseen'
                    ? 'bg-white dark:bg-[#232C34] text-[#14171A] dark:text-white shadow-xs'
                    : 'text-[#636B73] dark:text-[#949EA8] hover:text-[#14171A] dark:hover:text-white'
                }`}
              >
                جدیدها
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3.5 min-h-[34px] rounded-lg text-xs font-semibold font-fa transition-all whitespace-nowrap ${
                  scope === 'all'
                    ? 'bg-white dark:bg-[#232C34] text-[#14171A] dark:text-white shadow-xs'
                    : 'text-[#636B73] dark:text-[#949EA8] hover:text-[#14171A] dark:hover:text-white'
                }`}
              >
                همه
              </button>
            </div>
          </div>
        </div>

        {/* Minimalist Hairline Progress Track */}
        <div
          className="h-1.5 w-full rounded-full bg-[#E8E4DA]/85 dark:bg-[#1B2228] overflow-hidden"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="درصد بررسی لغات کاتالوگ"
        >
          <div
            className="h-full rounded-full bg-[#0F5C4D] dark:bg-emerald-500 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </section>

      {/* Unified Search + CEFR Toolbar */}
      <section className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1" dir="rtl">
          <Search className="w-4 h-4 text-[#7D858D] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="discover-search" className="sr-only">
            جستجوی لغت انگلیسی یا معنی فارسی
          </label>
          <input
            id="discover-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجوی لغت انگلیسی یا معادل فارسی..."
            className="w-full min-h-[44px] pr-10 pl-9 rounded-xl bg-white dark:bg-[#14191D] border border-[#EAE5DA]/85 dark:border-[#212930]/80 lexi-surface text-sm text-[#14171A] dark:text-[#ECEFF1] placeholder:text-[#8E969E] font-fa focus:outline-none focus:border-[#0F5C4D]/60 dark:focus:border-emerald-500/60 transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="پاک کردن جستجو"
              className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#7D858D] hover:text-[#14171A] dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* CEFR Level Filter Strip */}
        <div
          role="group"
          aria-label="فیلتر سطح CEFR"
          dir="ltr"
          className="grid grid-cols-7 gap-1.5 md:w-[336px] shrink-0"
        >
          {CEFR_FILTERS.map((level) => {
            const active = cefrFilter === level;
            return (
              <button
                key={level}
                type="button"
                onClick={() => setCefrFilter(level)}
                className={`min-h-[38px] md:min-h-[44px] px-1 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap text-center border ${
                  active
                    ? 'bg-[#0F5C4D] dark:bg-emerald-600 text-white border-[#0F5C4D] dark:border-emerald-600'
                    : 'bg-white dark:bg-[#14191D] text-[#5A626A] dark:text-[#A3ADB7] border-[#EAE5DA]/80 dark:border-[#212930]/80 hover:border-[#D4CEC2] dark:hover:border-[#323E48]'
                }`}
              >
                {level === 'ALL' ? 'All' : level}
              </button>
            );
          })}
        </div>
      </section>

      {/* Word Triage Cards Grid */}
      {filteredWords.length === 0 ? (
        <div
          dir="rtl"
          className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#EAE5DA]/75 dark:border-[#1E252B]/80 lexi-surface p-8 sm:p-10 text-center space-y-3.5 max-w-lg mx-auto"
        >
          <div className="text-base sm:text-lg font-bold text-[#14171A] dark:text-white font-fa">
            {scope === 'unseen' && counts.unseen === 0
              ? 'همه‌ی لغات این بسته بررسی شدند!'
              : 'لغتی با این فیلتر پیدا نشد.'}
          </div>
          <p className="text-xs sm:text-sm text-[#636B73] dark:text-[#98A2AC] leading-6 font-fa">
            {scope === 'unseen' && counts.unseen === 0
              ? 'می‌توانید به بخش تمرین بروید یا از تنظیمات بسته‌ی لغت جدید وارد کنید.'
              : 'فیلتر سطح CEFR یا عبارت جستجو را تغییر دهید.'}
          </p>
          <div className="flex items-center justify-center gap-2.5 pt-2">
            {scope === 'unseen' && (
              <button
                type="button"
                onClick={() => setScope('all')}
                className="min-h-[42px] px-4 rounded-xl border border-[#E5E0D5]/90 dark:border-[#273038]/85 text-xs font-semibold text-[#3C434A] dark:text-[#D1D8DF] font-fa hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] transition-colors whitespace-nowrap"
              >
                نمایش همه‌ی لغات
              </button>
            )}
            <button
              type="button"
              onClick={onGoToPractice}
              className="min-h-[42px] px-5 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold font-fa transition-colors whitespace-nowrap"
            >
              رفتن به تمرین
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {filteredWords.map((word) => {
            const status = getStatus(word.id);
            const primarySense = word.senses[0];
            const senseCefrs = Array.from(new Set(word.senses.map((s) => s.cefr))).join(' · ');
            const isSpeaking = speakingId === word.id;

            return (
              <article
                key={word.id}
                className="group rounded-2xl bg-white dark:bg-[#14191D] border border-[#EAE5DA]/75 dark:border-[#1E252B]/80 hover:border-[#0F5C4D]/30 dark:hover:border-emerald-500/35 lexi-surface p-5 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5 transition-all duration-150"
              >
                <div className="space-y-3.5">
                  {/* Quiet Top Metadata Row (Zero-Pill Clean Text) */}
                  <div className="flex items-center justify-between gap-2">
                    <div
                      dir="ltr"
                      className="flex items-center gap-1.5 text-[11.5px] sm:text-xs text-[#6B727A] dark:text-[#8E98A2] font-mono tabular-nums"
                    >
                      <span>#{word.frequencyRank.toLocaleString('en-US')}</span>
                      <span aria-hidden="true" className="opacity-45">
                        ·
                      </span>
                      <span className="font-semibold text-[#0F5C4D] dark:text-emerald-400">
                        {senseCefrs}
                      </span>
                      <span aria-hidden="true" className="opacity-45">
                        ·
                      </span>
                      <span className="font-fa text-[#6B727A] dark:text-[#8E98A2]" dir="rtl">
                        {toPersianDigits(word.senses.length)} معنا
                      </span>
                    </div>

                    {status !== 'unseen' && (
                      <span
                        dir="rtl"
                        className={`text-[11px] sm:text-xs font-semibold font-fa whitespace-nowrap ${
                          status === 'mastered'
                            ? 'text-[#0F5C4D] dark:text-emerald-400'
                            : status === 'learning'
                              ? 'text-[#B45309] dark:text-amber-400'
                              : 'text-[#5A626A] dark:text-[#98A2AC]'
                        }`}
                      >
                        {status === 'mastered'
                          ? 'یادگرفته‌شده'
                          : status === 'learning'
                            ? 'در حال یادگیری'
                            : 'در صف یادگیری'}
                      </span>
                    )}
                  </div>

                  {/* Editorial Headword + Audio Trigger */}
                  <div dir="ltr" className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onInspectWord(word)}
                      className="min-w-0 text-left focus-visible:outline-2 focus-visible:outline-[#0F5C4D] rounded-lg"
                    >
                      <h2 className="font-display text-[26px] sm:text-[30px] leading-[1.12] font-semibold tracking-tight text-[#14171A] dark:text-white group-hover:text-[#0F5C4D] dark:group-hover:text-emerald-300 transition-colors">
                        {word.word}
                      </h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-[13px] text-[#6B727A] dark:text-[#949EA8]">
                        <span className="font-en">{word.phonetics.syllables}</span>
                        <span aria-hidden="true" className="opacity-45">
                          ·
                        </span>
                        <span className="font-mono whitespace-nowrap">{word.phonetics.us}</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handlePlayWord(word)}
                      aria-label={`پخش تلفظ ${word.word}`}
                      className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full border transition-all duration-150 shrink-0 active:scale-95 ${
                        isSpeaking
                          ? 'bg-[#0F5C4D] text-white border-[#0F5C4D] dark:bg-emerald-500 dark:text-[#071A15] dark:border-emerald-500 scale-105'
                          : 'bg-[#F7F5F0] dark:bg-[#1B2228] border-[#EAE5DA]/80 dark:border-[#263038]/75 text-[#0F5C4D] dark:text-emerald-400 hover:bg-[#0F5C4D]/10 dark:hover:bg-emerald-500/15'
                      }`}
                    >
                      <Volume2 className="w-[18px] h-[18px]" />
                    </button>
                  </div>

                  {/* Persian Living Meaning */}
                  <p
                    dir="rtl"
                    className="text-[14.5px] sm:text-[15px] font-medium text-[#2A3036] dark:text-[#D9E0E6] font-fa leading-7"
                  >
                    {primarySense.persianLivingMeaning}
                    {word.senses.length > 1 && (
                      <span className="text-[#6B727A] dark:text-[#949EA8] font-normal">
                        {' '}
                        ؛ {word.senses[1].persianLivingMeaning}
                      </span>
                    )}
                  </p>
                </div>

                {/* Balanced Single-Row Action Bar */}
                <div
                  dir="rtl"
                  className="pt-3.5 border-t border-[#F0ECE3]/85 dark:border-[#1D242A]/85 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleMarkAlreadyKnown(word.id)}
                      aria-label={`بلدم: ${word.word}`}
                      className="min-h-[40px] px-3 rounded-xl border border-[#EAE5DA]/80 dark:border-[#242D35]/80 bg-[#FAF8F4] dark:bg-[#181F25] hover:border-[#0F5C4D]/40 hover:bg-[#0F5C4D]/8 dark:hover:bg-emerald-500/15 text-[#3C434A] dark:text-[#CBD3DB] hover:text-[#0F5C4D] dark:hover:text-emerald-300 text-xs font-semibold font-fa inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>بلدم</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleMarkToLearn(word.id)}
                      aria-label={`قراره یاد بگیرم: ${word.word}`}
                      className="min-h-[40px] px-3 rounded-xl border border-[#EAE5DA]/80 dark:border-[#242D35]/80 bg-[#FAF8F4] dark:bg-[#181F25] hover:border-[#B45309]/40 hover:bg-amber-50/70 dark:hover:bg-amber-500/15 text-[#3C434A] dark:text-[#CBD3DB] hover:text-[#92400E] dark:hover:text-amber-300 text-xs font-semibold font-fa inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
                      <span>ذخیره</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onInspectWord(word)}
                    aria-label={`جزئیات و یادگیری ${word.word}`}
                    className="min-h-[40px] px-4 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold font-fa inline-flex items-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.98]"
                  >
                    <span>یادگیری عمیق</span>
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
