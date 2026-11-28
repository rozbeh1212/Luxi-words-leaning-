import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { WordEntry, WordStatus } from '../types/schema';
import { useProgress } from '../context/ProgressContext';
import {
  formatNextReviewCountdown,
  isWordDue,
  toPersianDigits,
} from '../services/progressEngine';

interface MyWordsTabProps {
  onInspectWord: (word: WordEntry) => void;
}

const STATUS_OPTIONS: Array<{ value: WordStatus; labelFa: string }> = [
  { value: 'to_learn', labelFa: 'قراره یاد بگیرم' },
  { value: 'learning', labelFa: 'در حال یادگیری' },
  { value: 'mastered', labelFa: 'یادگرفته‌شده' },
  { value: 'unseen', labelFa: 'بررسی‌نشده' },
];

export function MyWordsTab({ onInspectWord }: MyWordsTabProps) {
  const {
    counts,
    getWordsByStatus,
    getRecord,
    handleSetWordStatus,
  } = useProgress();

  const [activeBucket, setActiveBucket] = useState<WordStatus>('learning');
  const [query, setQuery] = useState('');

  const bucketWords = useMemo(() => {
    const list = getWordsByStatus(activeBucket);
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (w) =>
        w.word.toLowerCase().includes(q) ||
        w.senses.some((s) => s.persianLivingMeaning.includes(q))
    );
  }, [getWordsByStatus, activeBucket, query]);

  const tabs: Array<{
    status: WordStatus;
    labelFa: string;
    count: number;
    subNote?: string;
  }> = [
    { status: 'to_learn', labelFa: 'قراره یاد بگیرم', count: counts.to_learn },
    {
      status: 'learning',
      labelFa: 'در حال یادگیری',
      count: counts.learning,
      subNote: counts.dueToday > 0 ? `${toPersianDigits(counts.dueToday)} آماده` : undefined,
    },
    { status: 'mastered', labelFa: 'یادگرفته‌شده', count: counts.mastered },
    { status: 'unseen', labelFa: 'بررسی‌نشده', count: counts.unseen },
  ];

  return (
    <div className="px-4 md:px-6 pt-5 md:pt-8 pb-6 space-y-5">
      <div dir="rtl" className="space-y-1">
        <h1 className="text-[22px] md:text-[26px] font-bold text-[#14171A] dark:text-white font-fa tracking-tight">
          خزانه‌ی لغات من
        </h1>
        <p className="text-xs md:text-[13px] text-[#636B73] dark:text-[#98A2AC] font-fa">
          مدیریت آنی وضعیت یادگیری و برنامه‌ی مرور لغات
        </p>
      </div>

      {/* 4 Live-Counted Filter Controls (2x2 mobile, 4-col desktop) */}
      <div
        role="tablist"
        aria-label="فیلتر وضعیت لغات"
        dir="rtl"
        className="grid grid-cols-2 md:grid-cols-4 gap-2.5"
      >
        {tabs.map((tab) => {
          const active = activeBucket === tab.status;
          return (
            <button
              key={tab.status}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setActiveBucket(tab.status)}
              className={`min-h-[64px] px-4 py-3 rounded-2xl border text-right transition-all flex items-center justify-between gap-2 ${
                active
                  ? 'bg-[#0F5C4D] dark:bg-emerald-600 text-white border-[#0F5C4D] dark:border-emerald-600 shadow-xs'
                  : 'bg-white dark:bg-[#14191D] text-[#3C434A] dark:text-[#D1D8DF] border-[#E5E0D5] dark:border-[#232B32] hover:border-[#0F5C4D]/40 dark:hover:border-emerald-500/40'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold font-fa truncate">{tab.labelFa}</div>
                {tab.subNote && (
                  <div
                    className={`mt-1 text-[11px] font-fa ${
                      active ? 'text-emerald-100' : 'text-[#B45309] dark:text-amber-400'
                    }`}
                  >
                    {tab.subNote}
                  </div>
                )}
              </div>
              <span
                className={`text-xl font-bold font-mono tabular-nums shrink-0 ${
                  active ? 'text-white' : 'text-[#14171A] dark:text-white'
                }`}
              >
                {toPersianDigits(tab.count)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md" dir="rtl">
        <Search className="w-4 h-4 text-[#7D858D] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <label htmlFor="mywords-search" className="sr-only">
          جستجو در این دسته از لغات
        </label>
        <input
          id="mywords-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="جستجو در این دسته..."
          className="w-full min-h-[44px] pr-10 pl-9 rounded-xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] text-sm text-[#14171A] dark:text-[#ECEFF1] placeholder:text-[#8E969E] font-fa focus:outline-none focus:border-[#0F5C4D] dark:focus:border-emerald-500 transition-colors"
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

      {/* Word List */}
      {bucketWords.length === 0 ? (
        <div
          dir="rtl"
          className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface p-8 text-center space-y-1.5"
        >
          <div className="text-sm font-bold text-[#14171A] dark:text-white font-fa">
            لغتی در این بخش نیست
          </div>
          <p className="text-xs text-[#636B73] dark:text-[#98A2AC] font-fa leading-6">
            {activeBucket === 'learning'
              ? 'از بخش کشف لغات یا صف «قراره یاد بگیرم»، تمرین لغت‌ها را شروع کنید.'
              : activeBucket === 'mastered'
                ? 'لغاتی که از قبل بلدید یا با مرور مستمر مسلط می‌شوید اینجا ثبت می‌شوند.'
                : 'می‌توانید وضعیت هر لغت را در هر زمان تغییر دهید.'}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface divide-y divide-[#F1EEE7] dark:divide-[#1E252B] overflow-hidden">
          {bucketWords.map((word) => {
            const record = getRecord(word.id);
            const countdown = formatNextReviewCountdown(record);
            const dueNow = isWordDue(record);

            const masteredSourceLabel =
              record?.masteredSource === 'already_known'
                ? 'از قبل بلد بودم'
                : record?.masteredSource === 'srs_graduated'
                  ? 'مسلط‌شده با مرور'
                  : record?.masteredSource === 'manual'
                    ? 'تأیید دستی'
                    : null;

            return (
              <div
                key={word.id}
                className="p-4 sm:px-5 flex items-center justify-between gap-3 hover:bg-[#FAF8F4] dark:hover:bg-[#181F25] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onInspectWord(word)}
                  className="flex-1 min-w-0 text-left space-y-1 focus-visible:outline-2 focus-visible:outline-[#0F5C4D] rounded-lg"
                >
                  <div dir="ltr" className="flex items-baseline gap-2.5">
                    <span className="font-display text-xl font-semibold text-[#14171A] dark:text-white">
                      {word.word}
                    </span>
                    <span className="text-xs font-mono font-semibold text-[#0F5C4D] dark:text-emerald-400">
                      {word.overallCefr}
                    </span>
                    <span className="text-[11px] font-mono text-[#7D858D] tabular-nums">
                      #{word.frequencyRank.toLocaleString('en-US')}
                    </span>
                  </div>

                  <p
                    dir="rtl"
                    className="text-xs sm:text-[13px] text-[#555D65] dark:text-[#A3ADB7] font-fa truncate text-right"
                  >
                    {word.senses[0].persianLivingMeaning}
                  </p>

                  {/* Contextual Status Metadata */}
                  <div
                    dir="rtl"
                    className="flex items-center gap-2 text-[11px] font-fa pt-0.5 text-right"
                  >
                    {activeBucket === 'learning' && countdown && (
                      <span
                        className={
                          dueNow
                            ? 'font-semibold text-[#B45309] dark:text-amber-400'
                            : 'text-[#6B727A] dark:text-[#8E98A2]'
                        }
                      >
                        {countdown}
                      </span>
                    )}
                    {activeBucket === 'mastered' && masteredSourceLabel && (
                      <span className="font-semibold text-[#0F5C4D] dark:text-emerald-400">
                        {masteredSourceLabel}
                      </span>
                    )}
                    {record?.personalNote && (
                      <span className="text-[#7D858D]">· دارای یادداشت</span>
                    )}
                  </div>
                </button>

                {/* Quick Status Switcher Dropdown */}
                <div dir="rtl" className="shrink-0">
                  <label htmlFor={`status-${word.id}`} className="sr-only">
                    تغییر وضعیت {word.word}
                  </label>
                  <select
                    id={`status-${word.id}`}
                    value={activeBucket}
                    onChange={(e) => handleSetWordStatus(word.id, e.target.value as WordStatus)}
                    className="min-h-[40px] pl-2.5 pr-3 py-1 rounded-xl bg-[#F3F0E8] dark:bg-[#1C2329] border border-[#E2DDD2] dark:border-[#2B353E] text-xs font-semibold font-fa text-[#2A3036] dark:text-[#D9E0E6] focus-visible:outline-2 focus-visible:outline-[#0F5C4D] cursor-pointer"
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.labelFa}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
