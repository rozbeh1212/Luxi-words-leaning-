import { useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileJson,
  Flame,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { useProgress } from '../context/ProgressContext';
import { toPersianDigits } from '../services/progressEngine';
import {
  generateStoriesTemplate,
  generateWordsTemplate,
  ingestSmartContent,
  validateBackupSnapshot,
  type SmartIngestReport,
} from '../services/storageAdapter';

function downloadJsonFile(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function buildIngestSummary(report: SmartIngestReport): {
  type: 'success' | 'error';
  message: string;
} {
  if (!report.ok) {
    return { type: 'error', message: report.error ?? 'ساختار JSON معتبر نیست.' };
  }

  const parts: string[] = [];
  if (report.addedWords.length > 0) {
    parts.push(`${toPersianDigits(report.addedWords.length)} لغت جدید ذخیره شد`);
  }
  if (report.addedStories.length > 0) {
    parts.push(`${toPersianDigits(report.addedStories.length)} داستان جدید ذخیره شد`);
  }
  if (report.skippedDuplicateWords.length > 0) {
    parts.push(`${toPersianDigits(report.skippedDuplicateWords.length)} لغت تکراری رد شد`);
  }
  if (report.skippedDuplicateStories.length > 0) {
    parts.push(`${toPersianDigits(report.skippedDuplicateStories.length)} داستان تکراری رد شد`);
  }

  const repairPrefix = report.repairedTruncatedJson
    ? report.droppedIncompleteTail
      ? 'ساختار ناقص JSON ترمیم و بخش بریده‌شده‌ی انتها حذف شد — '
      : 'ساختار JSON به‌صورت خودکار ترمیم شد — '
    : '';

  if (report.addedWords.length === 0 && report.addedStories.length === 0) {
    return {
      type: 'success',
      message:
        parts.length > 0
          ? `${repairPrefix}همه‌ی موارد سالم تکراری بودند (${parts.join(' · ')}) و مجدداً اضافه نشدند.`
          : 'مورد جدیدی برای اضافه کردن وجود نداشت.',
    };
  }

  return {
    type: 'success',
    message: `${repairPrefix}ادغام خودکار انجام شد: ${parts.join(' · ')}.`,
  };
}

export function SettingsTab() {
  const {
    counts,
    stats,
    words,
    stories,
    hasCustomWords,
    hasCustomStories,
    theme,
    toggleTheme,
    aiCritiqueEnabled,
    setAiCritiqueEnabled,
    importSmartContent,
    importWordsPack,
    importStoriesPack,
    restoreDefaultCatalog,
    exportFullBackup,
    importFullBackup,
    resetAllProgress,
  } = useProgress();

  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [pasteDraft, setPasteDraft] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const wordsFileRef = useRef<HTMLInputElement>(null);
  const storiesFileRef = useRef<HTMLInputElement>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);

  const totalSafe = Math.max(1, counts.total);
  const pctMastered = (counts.mastered / totalSafe) * 100;
  const pctLearning = (counts.learning / totalSafe) * 100;
  const pctToLearn = (counts.to_learn / totalSafe) * 100;
  const pctUnseen = (counts.unseen / totalSafe) * 100;

  const handlePasteImport = () => {
    const trimmed = pasteDraft.trim();
    if (!trimmed) {
      setFeedbackBanner({
        type: 'error',
        message: 'ابتدا متن JSON خروجی را در کادر بالا جای‌گذاری کنید.',
      });
      return;
    }

    const report = importSmartContent(trimmed);
    setFeedbackBanner(buildIngestSummary(report));
    if (report.ok) {
      setPasteDraft('');
    }
  };

  const handleFileUpload = async (
    file: File | undefined,
    kind: 'words' | 'stories' | 'backup'
  ) => {
    if (!file) return;
    try {
      const text = await file.text();

      if (kind === 'backup') {
        const parsed: unknown = JSON.parse(text);
        const check = validateBackupSnapshot(parsed);
        if (!check.ok || !check.data) {
          setFeedbackBanner({ type: 'error', message: check.error ?? 'فایل پشتیبان نامعتبر است.' });
          return;
        }
        importFullBackup(check.data);
        setFeedbackBanner({
          type: 'success',
          message: 'پشتیبان کامل با موفقیت بازیابی شد.',
        });
        return;
      }

      if (importMode === 'merge') {
        // Smart auto-detection (words vs stories) + strict deduplication + auto-merge
        const report = importSmartContent(text);
        setFeedbackBanner(buildIngestSummary(report));
        return;
      }

      // Replace mode still uses smart unwrapping & auto-classification
      const report = ingestSmartContent(text, [], []);
      if (!report.ok) {
        setFeedbackBanner({ type: 'error', message: report.error ?? 'فایل JSON معتبر نیست.' });
        return;
      }

      const replacedParts: string[] = [];
      if (report.addedWords.length > 0) {
        importWordsPack(report.addedWords, 'replace');
        replacedParts.push(`${toPersianDigits(report.addedWords.length)} لغت`);
      }
      if (report.addedStories.length > 0) {
        importStoriesPack(report.addedStories, 'replace');
        replacedParts.push(`${toPersianDigits(report.addedStories.length)} داستان`);
      }

      setFeedbackBanner({
        type: 'success',
        message: `کاتالوگ با ${replacedParts.join(' و ')} جایگزین و ذخیره شد.`,
      });
    } catch {
      setFeedbackBanner({
        type: 'error',
        message: 'فایل انتخاب‌شده JSON معتبر نیست.',
      });
    }
  };

  return (
    <div className="px-4 pt-4 pb-8 space-y-5" dir="rtl">
      <div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-white font-fa">
          آمار، داده و تنظیمات
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 font-fa mt-0.5">
          مدیریت بسته‌های JSON، پشتیبان‌گیری آفلاین و شخصی‌سازی
        </p>
      </div>

      {/* Visual Stats Summary */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-fa">
              <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>زنجیره‌ی روزانه</span>
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {toPersianDigits(stats.dailyStreak)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 font-fa">
                روز
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-fa">
              <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>کل مرورهای ثبت‌شده</span>
            </div>
            <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
              {toPersianDigits(stats.totalReviewsCompleted)}
            </div>
          </div>
        </div>

        {/* 4-Bucket Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-fa">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              توزیع لغات ({toPersianDigits(counts.total)} لغت)
            </span>
            <span className="text-slate-500 dark:text-slate-400 tabular-nums">
              {toPersianDigits(Math.round(pctMastered))}٪ تسلط
            </span>
          </div>

          <div
            className="h-3 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden flex"
            role="img"
            aria-label={`یادگرفته‌شده ${counts.mastered}، در حال یادگیری ${counts.learning}، قراره یاد بگیرم ${counts.to_learn}، بررسی‌نشده ${counts.unseen}`}
          >
            {pctMastered > 0 && (
              <div style={{ width: `${pctMastered}%` }} className="bg-emerald-600 dark:bg-emerald-500 h-full" />
            )}
            {pctLearning > 0 && (
              <div style={{ width: `${pctLearning}%` }} className="bg-indigo-600 dark:bg-indigo-500 h-full" />
            )}
            {pctToLearn > 0 && (
              <div style={{ width: `${pctToLearn}%` }} className="bg-sky-500 dark:bg-sky-400 h-full" />
            )}
            {pctUnseen > 0 && (
              <div style={{ width: `${pctUnseen}%` }} className="bg-slate-300 dark:bg-slate-700 h-full" />
            )}
          </div>

          <div className="grid grid-cols-2 gap-y-1.5 gap-x-3 pt-1 text-[11px] font-fa text-slate-600 dark:text-slate-300">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-emerald-600 dark:bg-emerald-500" />
                یادگرفته‌شده
              </span>
              <span className="font-mono tabular-nums font-semibold">{toPersianDigits(counts.mastered)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-indigo-600 dark:bg-indigo-500" />
                در حال یادگیری
              </span>
              <span className="font-mono tabular-nums font-semibold">{toPersianDigits(counts.learning)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-sky-500 dark:bg-sky-400" />
                قراره یاد بگیرم
              </span>
              <span className="font-mono tabular-nums font-semibold">{toPersianDigits(counts.to_learn)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-slate-300 dark:bg-slate-700" />
                بررسی‌نشده
              </span>
              <span className="font-mono tabular-nums font-semibold">{toPersianDigits(counts.unseen)}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          role="status"
          className={`rounded-xl px-3.5 py-2.5 text-xs font-medium font-fa border ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900/60 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200'
          }`}
        >
          {feedbackBanner.message}
        </div>
      )}

      {/* JSON Pack Manager */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white font-fa">
              مدیریت بسته‌های JSON
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-fa mt-0.5">
              کاتالوگ فعال: {toPersianDigits(words.length)} لغت · {toPersianDigits(stories.length)} داستان
            </p>
          </div>

          <div
            role="group"
            aria-label="حالت بارگذاری بسته"
            className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            <button
              type="button"
              onClick={() => setImportMode('merge')}
              className={`px-2.5 min-h-[30px] rounded-md text-[11px] font-semibold font-fa transition-colors ${
                importMode === 'merge'
                  ? 'bg-white dark:bg-[#131A26] text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              ادغام
            </button>
            <button
              type="button"
              onClick={() => setImportMode('replace')}
              className={`px-2.5 min-h-[30px] rounded-md text-[11px] font-semibold font-fa transition-colors ${
                importMode === 'replace'
                  ? 'bg-white dark:bg-[#131A26] text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              جایگزینی
            </button>
          </div>
        </div>

        {/* Hidden File Inputs */}
        <input
          ref={wordsFileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            void handleFileUpload(e.target.files?.[0], 'words');
            e.target.value = '';
          }}
        />
        <input
          ref={storiesFileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            void handleFileUpload(e.target.files?.[0], 'stories');
            e.target.value = '';
          }}
        />
        <input
          ref={backupFileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            void handleFileUpload(e.target.files?.[0], 'backup');
            e.target.value = '';
          }}
        />

        {/* Smart Copy-Paste JSON Importer */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="smart-paste-json"
              className="text-xs font-semibold text-slate-800 dark:text-slate-200 font-fa flex items-center gap-1.5"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>ورود سریع با کپی‌پیست JSON</span>
            </label>
            {pasteDraft.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setPasteDraft('')}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 font-fa"
              >
                پاک کردن
              </button>
            )}
          </div>

          <textarea
            id="smart-paste-json"
            dir="ltr"
            rows={4}
            value={pasteDraft}
            onChange={(e) => setPasteDraft(e.target.value)}
            placeholder='{"response":"[{...}]"} یا آرایه لغات و داستان‌های JSON را اینجا جای‌گذاری کنید...'
            className="w-full rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700/90 px-3 py-2.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors resize-y"
          />

          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-fa leading-5">
            ترمیم خودکار JSON ناقص و بریده‌شده · تشخیص لغت و داستان · حذف تکراری‌ها · ادغام و ذخیره‌ی دائمی
          </p>

          <button
            type="button"
            onClick={handlePasteImport}
            disabled={pasteDraft.trim().length === 0}
            className="w-full min-h-[44px] px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-45 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-semibold font-fa flex items-center justify-center gap-2 transition-colors"
          >
            <ClipboardPaste className="w-4 h-4 shrink-0" />
            <span>تحلیل و ادغام خودکار متن</span>
          </button>
        </div>

        {/* File Upload Pack Actions */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 font-fa">
            یا آپلود فایل JSON (ادغام خودکار بدون تکرار)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => wordsFileRef.current?.click()}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 hover:border-indigo-400 dark:hover:border-indigo-500 text-slate-800 dark:text-slate-200 text-xs font-semibold font-fa flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>ورود words.json</span>
            </button>

            <button
              type="button"
              onClick={() => storiesFileRef.current?.click()}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 hover:border-indigo-400 dark:hover:border-indigo-500 text-slate-800 dark:text-slate-200 text-xs font-semibold font-fa flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>ورود stories.json</span>
            </button>
          </div>
        </div>

        {/* Download Templates */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 font-fa">
            دریافت قالب‌های آماده برای تولید بسته
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                downloadJsonFile('words-template.json', generateWordsTemplate());
                setFeedbackBanner({
                  type: 'success',
                  message: 'فایل قالب words-template.json آماده و دانلود شد.',
                });
              }}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300 text-[11px] font-medium font-fa flex items-center justify-center gap-1.5 transition-colors"
            >
              <FileJson className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>قالب لغات</span>
            </button>

            <button
              type="button"
              onClick={() => {
                downloadJsonFile('stories-template.json', generateStoriesTemplate());
                setFeedbackBanner({
                  type: 'success',
                  message: 'فایل قالب stories-template.json آماده و دانلود شد.',
                });
              }}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300 text-[11px] font-medium font-fa flex items-center justify-center gap-1.5 transition-colors"
            >
              <FileJson className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>قالب داستان‌ها</span>
            </button>
          </div>
        </div>

        {/* Full Backup Export / Import */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 font-fa">
            پشتیبان کامل (پیشرفت + آمار + بسته‌ها)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                const snapshot = exportFullBackup();
                downloadJsonFile(
                  `lexicore-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  snapshot
                );
                setFeedbackBanner({
                  type: 'success',
                  message: 'فایل پشتیبان کامل دانلود شد.',
                });
              }}
              className="min-h-[42px] px-3 rounded-xl bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-semibold font-fa flex items-center justify-center gap-1.5 transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>خروجی پشتیبان</span>
            </button>

            <button
              type="button"
              onClick={() => backupFileRef.current?.click()}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold font-fa flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>بازیابی پشتیبان</span>
            </button>
          </div>

          {(hasCustomWords || hasCustomStories) && (
            <button
              type="button"
              onClick={() => {
                restoreDefaultCatalog();
                setFeedbackBanner({
                  type: 'success',
                  message: 'کاتالوگ پیش‌فرض لغات و داستان‌ها بازگردانی شد.',
                });
              }}
              className="w-full min-h-[38px] px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 transition-colors font-fa"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>بازگردانی کاتالوگ پیش‌فرض</span>
            </button>
          )}
        </div>
      </section>

      {/* App Preferences */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
        {/* Theme Toggle */}
        <div className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200">
              {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white font-fa">
                پوسته‌ی ظاهری
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-fa">
                {theme === 'dark' ? 'حالت شب فعال است' : 'حالت روشن فعال است'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت شب'}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 font-fa transition-colors"
          >
            {theme === 'dark' ? 'حالت روشن' : 'حالت شب'}
          </button>
        </div>

        {/* Optional AI Sentence Critique Toggle */}
        <div className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-700 dark:text-indigo-300 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white font-fa">
                نقد هوشمند آرنا جمله‌سازی
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-fa leading-5 mt-0.5">
                اختیاری · در حالت خاموش همه‌ی جملات ۱۰۰٪ آفلاین روی کارت ذخیره می‌شوند.
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={aiCritiqueEnabled}
            aria-label="فعال‌سازی نقد هوشمند آرنا جمله‌سازی"
            onClick={() => setAiCritiqueEnabled(!aiCritiqueEnabled)}
            className={`relative shrink-0 w-12 h-7 rounded-full transition-colors ${
              aiCritiqueEnabled
                ? 'bg-indigo-600 dark:bg-indigo-500'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                aiCritiqueEnabled ? '-translate-x-6' : '-translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Reset Progress */}
        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-rose-700 dark:text-rose-400 font-fa">
              بازنشانی پیشرفت یادگیری
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-fa mt-0.5">
              حذف تاریخچه مرور، یادداشت‌ها و آمار (کاتالوگ لغات حفظ می‌شود)
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold font-fa flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>بازنشانی</span>
          </button>
        </div>
      </section>

      {/* Accessible In-App Confirmation Modal for Reset Progress */}
      {confirmResetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأیید بازنشانی پیشرفت"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-[360px] rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xl">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-white font-fa">
                بازنشانی کامل پیشرفت؟
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-6 font-fa">
                همه‌ی وضعیت‌های یادگیری، یادداشت‌های شخصی، جملات ساخته‌شده و آمار زنجیره‌ی روزانه پاک می‌شوند. این کار قابل بازگشت نیست.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 font-fa hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => {
                  resetAllProgress();
                  setConfirmResetOpen(false);
                  setFeedbackBanner({
                    type: 'success',
                    message: 'تمام پیشرفت و آمار یادگیری با موفقیت بازنشانی شد.',
                  });
                }}
                className="min-h-[42px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold font-fa transition-colors"
              >
                بله، بازنشانی شود
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
