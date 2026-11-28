import { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  Search,
  Volume2,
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

  return (
    <div className="px-4 pt-4 pb-6 space-y-4">
      {/* Intro Summary & Scope Toggle */}
      <div className="flex items-center justify-between gap-2" dir="rtl">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white font-fa">
            کشف لغات جدید
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-fa mt-0.5">
            {toPersianDigits(counts.unseen)} لغت بررسی‌نشده از {toPersianDigits(counts.total)} لغت
          </p>
        </div>

        <div
          role="group"
          aria-label="فیلتر نمایش لغات"
          className="flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800/90"
        >
          <button
            type="button"
            onClick={() => setScope('unseen')}
            className={`px-3 min-h-[34px] rounded-lg text-xs font-medium font-fa transition-colors whitespace-nowrap ${
              scope === 'unseen'
                ? 'bg-white dark:bg-[#131A26] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            جدیدها
          </button>
          <button
            type="button"
            onClick={() => setScope('all')}
            className={`px-3 min-h-[34px] rounded-lg text-xs font-medium font-fa transition-colors whitespace-nowrap ${
              scope === 'all'
                ? 'bg-white dark:bg-[#131A26] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            همه
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative" dir="rtl">
        <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <label htmlFor="discover-search" className="sr-only">
          جستجوی لغت انگلیسی یا معنی فارسی
        </label>
        <input
          id="discover-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="جستجوی لغت انگلیسی یا معادل فارسی..."
          className="w-full min-h-[44px] pr-10 pl-3.5 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200/90 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 font-fa focus:outline-none focus:border-indigo-500 transition-colors"
        />
      </div>

      {/* CEFR Level Filter Bar */}
      <div
        role="group"
        aria-label="فیلتر سطح CEFR"
        dir="ltr"
        className="grid grid-cols-7 gap-1"
      >
        {CEFR_FILTERS.map((level) => {
          const active = cefrFilter === level;
          return (
            <button
              key={level}
              type="button"
              onClick={() => setCefrFilter(level)}
              className={`min-h-[36px] px-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap text-center border ${
                active
                  ? 'bg-indigo-700 dark:bg-indigo-600 text-white border-indigo-700 dark:border-indigo-600'
                  : 'bg-white dark:bg-[#131A26] text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              {level === 'ALL' ? 'All' : level}
            </button>
          );
        })}
      </div>

      {/* Word Triage Cards */}
      {filteredWords.length === 0 ? (
        <div
          dir="rtl"
          className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 p-6 text-center space-y-3"
        >
          <div className="text-sm font-semibold text-slate-900 dark:text-white font-fa">
            {scope === 'unseen' && counts.unseen === 0
              ? 'همه‌ی لغات این بسته بررسی شدند!'
              : 'لغتی با این فیلتر پیدا نشد.'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-6 font-fa">
            {scope === 'unseen' && counts.unseen === 0
              ? 'می‌توانید به بخش تمرین بروید یا در تنظیمات بسته‌ی لغت جدید وارد کنید.'
              : 'فیلتر سطح CEFR یا عبارت جستجو را تغییر دهید.'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            {scope === 'unseen' && (
              <button
                type="button"
                onClick={() => setScope('all')}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 font-fa hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                نمایش همه‌ی لغات
              </button>
            )}
            <button
              type="button"
              onClick={onGoToPractice}
              className="min-h-[40px] px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-xs font-semibold font-fa transition-colors"
            >
              رفتن به تمرین
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredWords.map((word) => {
            const status = getStatus(word.id);
            const primarySense = word.senses[0];
            const senseCefrs = Array.from(new Set(word.senses.map((s) => s.cefr))).join(' · ');

            return (
              <article
                key={word.id}
                className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5 transition-colors"
              >
                {/* Top Metadata Line (Zero-Pill Clean Text) */}
                <div className="flex items-center justify-between gap-2">
                  <div
                    dir="ltr"
                    className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums"
                  >
                    <span>#{word.frequencyRank.toLocaleString('en-US')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                      {senseCefrs}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-fa text-slate-500 dark:text-slate-400" dir="rtl">
                      {toPersianDigits(word.senses.length)} معنا
                    </span>
                  </div>

                  {status !== 'unseen' && (
                    <span
                      dir="rtl"
                      className="text-[11px] font-medium text-slate-500 dark:text-slate-400 font-fa"
                    >
                      {status === 'mastered'
                        ? 'یادگرفته‌شده'
                        : status === 'learning'
                          ? 'در حال یادگیری'
                          : 'در صف یادگیری'}
                    </span>
                  )}
                </div>

                {/* Word Title + Audio + Meaning Preview */}
                <div className="space-y-2">
                  <div dir="ltr" className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white font-en">
                        {word.word}
                      </h2>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-en">{word.phonetics.syllables}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{word.phonetics.us}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => speakEnglish(word.word, 'en-US')}
                      aria-label={`پخش تلفظ ${word.word}`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors shrink-0"
                    >
                      <Volume2 className="w-5 h-5" />
                    </button>
                  </div>

                  <p
                    dir="rtl"
                    className="text-sm font-medium text-slate-700 dark:text-slate-300 font-fa leading-relaxed"
                  >
                    {primarySense.persianLivingMeaning}
                    {word.senses.length > 1 && (
                      <span className="text-slate-500 dark:text-slate-400 font-normal">
                        {' '}
                        ؛ {word.senses[1].persianLivingMeaning}
                      </span>
                    )}
                  </p>
                </div>

                {/* Fast Triage Action Row */}
                <div
                  dir="rtl"
                  className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-2 gap-2"
                >
                  <button
                    type="button"
                    onClick={() => handleMarkAlreadyKnown(word.id)}
                    aria-label={`بلدم: ${word.word}`}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-slate-50/70 dark:bg-slate-900/60 hover:bg-emerald-50 hover:border-emerald-300 dark:hover:bg-emerald-950/40 dark:hover:border-emerald-800 text-slate-700 dark:text-slate-200 hover:text-emerald-800 dark:hover:text-emerald-300 text-xs font-semibold font-fa flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>بلدم</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMarkToLearn(word.id)}
                    aria-label={`قراره یاد بگیرم: ${word.word}`}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-slate-50/70 dark:bg-slate-900/60 hover:bg-sky-50 hover:border-sky-300 dark:hover:bg-sky-950/40 dark:hover:border-sky-800 text-slate-700 dark:text-slate-200 hover:text-sky-800 dark:hover:text-sky-300 text-xs font-semibold font-fa flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <BookmarkPlus className="w-4 h-4 shrink-0" />
                    <span>قراره یاد بگیرم</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onInspectWord(word)}
                    aria-label={`جزئیات و یادگیری ${word.word}`}
                    className="col-span-2 min-h-[44px] px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-semibold font-fa flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>جزئیات و یادگیری عمیق</span>
                    <ChevronLeft className="w-4 h-4" />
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
