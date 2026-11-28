import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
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
    <div className="px-4 pt-4 pb-6 space-y-4">
      <div dir="rtl">
        <h1 className="text-lg font-bold text-slate-900 dark:text-white font-fa">
          خزانه‌ی لغات من
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 font-fa mt-0.5">
          مدیریت آنی وضعیت یادگیری و برنامه‌ی مرور لغات
        </p>
      </div>

      {/* 4 Live-Counted Filter Controls (2x2 clean segmented grid) */}
      <div
        role="tablist"
        aria-label="فیلتر وضعیت لغات"
        dir="rtl"
        className="grid grid-cols-2 gap-2"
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
              className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border text-right transition-all flex items-center justify-between gap-2 ${
                active
                  ? 'bg-indigo-700 dark:bg-indigo-600 text-white border-indigo-700 dark:border-indigo-600 shadow-xs'
                  : 'bg-white dark:bg-[#131A26] text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold font-fa truncate">{tab.labelFa}</div>
                {tab.subNote && (
                  <div
                    className={`mt-0.5 text-[10px] font-fa ${
                      active ? 'text-indigo-100' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {tab.subNote}
                  </div>
                )}
              </div>
              <span
                className={`text-base font-bold font-mono tabular-nums shrink-0 ${
                  active ? 'text-white' : 'text-slate-900 dark:text-white'
                }`}
              >
                {toPersianDigits(tab.count)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Built-in Search Bar */}
      <div className="relative" dir="rtl">
        <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <label htmlFor="mywords-search" className="sr-only">
          جستجو در این دسته از لغات
        </label>
        <input
          id="mywords-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="جستجو در این دسته..."
          className="w-full min-h-[44px] pr-10 pl-3.5 rounded-xl bg-white dark:bg-[#131A26] border border-slate-200/90 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 font-fa focus:outline-none focus:border-indigo-500 transition-colors"
        />
      </div>

      {/* Word List */}
      {bucketWords.length === 0 ? (
        <div
          dir="rtl"
          className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 p-6 text-center space-y-1.5"
        >
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 font-fa">
            لغتی در این بخش نیست
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-fa leading-6">
            {activeBucket === 'learning'
              ? 'از بخش کشف لغات یا صف «قراره یاد بگیرم»، تمرین لغت‌ها را شروع کنید.'
              : activeBucket === 'mastered'
                ? 'لغاتی که از قبل بلدید یا با مرور مستمر مسلط می‌شوید اینجا ثبت می‌شوند.'
                : 'می‌توانید وضعیت هر لغت را در هر زمان تغییر دهید.'}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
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
                className="p-4 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onInspectWord(word)}
                  className="flex-1 min-w-0 text-left space-y-1 focus-visible:outline-2 focus-visible:outline-indigo-600 rounded-lg"
                >
                  <div dir="ltr" className="flex items-baseline gap-2">
                    <span className="text-base font-bold text-slate-900 dark:text-white font-en">
                      {word.word}
                    </span>
                    <span className="text-xs font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                      {word.overallCefr}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                      #{word.frequencyRank.toLocaleString('en-US')}
                    </span>
                  </div>

                  <p
                    dir="rtl"
                    className="text-xs text-slate-600 dark:text-slate-300 font-fa truncate text-right"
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
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {countdown}
                      </span>
                    )}
                    {activeBucket === 'mastered' && masteredSourceLabel && (
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        {masteredSourceLabel}
                      </span>
                    )}
                    {record?.personalNote && (
                      <span className="text-slate-400 dark:text-slate-500">· دارای یادداشت</span>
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
                    className="min-h-[38px] pl-2 pr-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-xs font-medium font-fa text-slate-700 dark:text-slate-200 focus-visible:outline-2 focus-visible:outline-indigo-600 cursor-pointer"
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
