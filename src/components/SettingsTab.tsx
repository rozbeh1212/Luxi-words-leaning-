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
import type { WordEntry } from '../types/schema';
import { useProgress } from '../context/ProgressContext';
import { toPersianDigits } from '../services/progressEngine';
import {
  generateStoriesTemplate,
  generateWordsTemplate,
  ingestSmartContent,
  validateBackupSnapshot,
  type SmartIngestReport,
} from '../services/storageAdapter';
import { StudyAnalyticsCard } from './StudyAnalyticsCard';
import { UserMilestonesCard } from './UserMilestonesCard';
import { PWAInstallRow } from './PWAInstallButton';

interface SettingsTabProps {
  onInspectWord: (word: WordEntry) => void;
}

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

export function SettingsTab({ onInspectWord }: SettingsTabProps) {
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
        const report = importSmartContent(text);
        setFeedbackBanner(buildIngestSummary(report));
        return;
      }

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
    <div className="px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 lg:pt-10 pb-8 sm:pb-12 space-y-5" dir="rtl">
      <div className="space-y-1.5">
        <h1 className="text-2xl sm:text-[28px] lg:text-[32px] font-bold text-[#14171A] dark:text-white font-fa tracking-tight leading-tight">
          آمار، داده و تنظیمات
        </h1>
        <p className="text-xs md:text-[13px] text-[#636B73] dark:text-[#98A2AC] font-fa">
          مدیریت بسته‌های JSON، پشتیبان‌گیری آفلاین و شخصی‌سازی
        </p>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          role="status"
          className={`rounded-2xl px-4 py-3 text-xs font-medium font-fa border leading-6 ${
            feedbackBanner.type === 'success'
              ? 'bg-[#0F5C4D]/10 dark:bg-emerald-500/15 border-[#0F5C4D]/25 dark:border-emerald-500/30 text-[#0B3B31] dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900/60 text-rose-900 dark:text-rose-200'
          }`}
        >
          {feedbackBanner.message}
        </div>
      )}

      {/* Responsive 2-Column Layout on Desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left/Primary Column: Smart JSON Pack Manager */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface p-5 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#14171A] dark:text-white font-fa">
                مدیریت بسته‌های JSON
              </h2>
              <p className="text-xs text-[#6B727A] dark:text-[#8E98A2] font-fa mt-0.5 tabular-nums">
                کاتالوگ فعال: {toPersianDigits(words.length)} لغت · {toPersianDigits(stories.length)} داستان
              </p>
            </div>

            <div
              role="group"
              aria-label="حالت بارگذاری بسته"
              className="flex items-center p-1 rounded-xl bg-[#ECE8DF] dark:bg-[#171D22]"
            >
              <button
                type="button"
                onClick={() => setImportMode('merge')}
                className={`px-3 min-h-[32px] rounded-lg text-[11px] font-semibold font-fa transition-all whitespace-nowrap ${
                  importMode === 'merge'
                    ? 'bg-white dark:bg-[#232C34] text-[#0F5C4D] dark:text-emerald-300 shadow-xs'
                    : 'text-[#636B73] dark:text-[#949EA8]'
                }`}
              >
                ادغام
              </button>
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`px-3 min-h-[32px] rounded-lg text-[11px] font-semibold font-fa transition-all whitespace-nowrap ${
                  importMode === 'replace'
                    ? 'bg-white dark:bg-[#232C34] text-[#0F5C4D] dark:text-emerald-300 shadow-xs'
                    : 'text-[#636B73] dark:text-[#949EA8]'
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
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="smart-paste-json"
                className="text-xs font-bold text-[#14171A] dark:text-[#ECEFF1] font-fa flex items-center gap-1.5"
              >
                <ClipboardPaste className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400" />
                <span>ورود سریع با کپی‌پیست JSON</span>
              </label>
              {pasteDraft.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setPasteDraft('')}
                  className="text-xs font-medium text-[#6B727A] hover:text-[#14171A] dark:text-[#949EA8] dark:hover:text-white font-fa"
                >
                  پاک کردن
                </button>
              )}
            </div>

            <textarea
              id="smart-paste-json"
              dir="ltr"
              rows={5}
              value={pasteDraft}
              onChange={(e) => setPasteDraft(e.target.value)}
              placeholder='{"response":"[{...}]"} یا آرایه لغات و داستان‌های JSON را اینجا جای‌گذاری کنید...'
              className="w-full rounded-xl bg-[#F7F5F0] dark:bg-[#192026] border border-[#E5E0D5] dark:border-[#263038] px-3.5 py-3 text-xs font-mono text-[#14171A] dark:text-[#ECEFF1] placeholder:text-[#8E969E] focus:outline-none focus:border-[#0F5C4D] dark:focus:border-emerald-500 transition-colors resize-y"
            />

            <p className="text-[11.5px] text-[#6B727A] dark:text-[#8E98A2] font-fa leading-5">
              ترمیم خودکار JSON ناقص و بریده‌شده · تشخیص لغت و داستان · حذف تکراری‌ها · ادغام و ذخیره‌ی دائمی
            </p>

            <button
              type="button"
              onClick={handlePasteImport}
              disabled={pasteDraft.trim().length === 0}
              className="w-full min-h-[46px] px-4 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] disabled:opacity-45 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold font-fa flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
            >
              <ClipboardPaste className="w-4 h-4 shrink-0" />
              <span>تحلیل و ادغام خودکار متن</span>
            </button>
          </div>

          {/* File Upload Pack Actions */}
          <div className="pt-4 border-t border-[#EFECE4] dark:border-[#1E252B] space-y-2.5">
            <div className="text-xs font-semibold text-[#3C434A] dark:text-[#CBD3DB] font-fa">
              یا آپلود فایل JSON (ادغام خودکار بدون تکرار)
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => wordsFileRef.current?.click()}
                className="min-h-[44px] px-3 rounded-xl border border-[#E5E0D5] dark:border-[#263038] bg-[#FAF8F4] dark:bg-[#181F25] hover:border-[#0F5C4D]/50 dark:hover:border-emerald-500/50 text-[#14171A] dark:text-[#ECEFF1] text-xs font-semibold font-fa flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Upload className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400 shrink-0" />
                <span>ورود words.json</span>
              </button>

              <button
                type="button"
                onClick={() => storiesFileRef.current?.click()}
                className="min-h-[44px] px-3 rounded-xl border border-[#E5E0D5] dark:border-[#263038] bg-[#FAF8F4] dark:bg-[#181F25] hover:border-[#0F5C4D]/50 dark:hover:border-emerald-500/50 text-[#14171A] dark:text-[#ECEFF1] text-xs font-semibold font-fa flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Upload className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400 shrink-0" />
                <span>ورود stories.json</span>
              </button>
            </div>
          </div>

          {/* Download Templates */}
          <div className="pt-4 border-t border-[#EFECE4] dark:border-[#1E252B] space-y-2.5">
            <div className="text-xs font-semibold text-[#3C434A] dark:text-[#CBD3DB] font-fa">
              دریافت قالب‌های آماده برای تولید بسته
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  downloadJsonFile('words-template.json', generateWordsTemplate());
                  setFeedbackBanner({
                    type: 'success',
                    message: 'فایل قالب words-template.json آماده و دانلود شد.',
                  });
                }}
                className="min-h-[42px] px-3 rounded-xl border border-[#E5E0D5] dark:border-[#232B32] hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] text-[#3C434A] dark:text-[#CBD3DB] text-xs font-medium font-fa flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <FileJson className="w-3.5 h-3.5 text-[#7D858D] shrink-0" />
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
                className="min-h-[42px] px-3 rounded-xl border border-[#E5E0D5] dark:border-[#232B32] hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] text-[#3C434A] dark:text-[#CBD3DB] text-xs font-medium font-fa flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <FileJson className="w-3.5 h-3.5 text-[#7D858D] shrink-0" />
                <span>قالب داستان‌ها</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right/Secondary Column: Stats + Backup + Preferences */}
        <div className="lg:col-span-5 space-y-5">
          {/* Visual Stats Summary */}
          <section className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface p-5 space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#F7F5F0] dark:bg-[#192026] p-4">
                <div className="flex items-center gap-1.5 text-xs text-[#6B727A] dark:text-[#8E98A2] font-fa">
                  <Flame className="w-4 h-4 text-[#C27803] dark:text-amber-400" />
                  <span>زنجیره‌ی روزانه</span>
                </div>
                <div className="mt-2 text-2xl font-bold text-[#14171A] dark:text-white font-mono tabular-nums">
                  {toPersianDigits(stats.dailyStreak)}{' '}
                  <span className="text-xs font-medium text-[#6B727A] dark:text-[#8E98A2] font-fa">
                    روز
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-[#F7F5F0] dark:bg-[#192026] p-4">
                <div className="flex items-center gap-1.5 text-xs text-[#6B727A] dark:text-[#8E98A2] font-fa">
                  <CheckCircle2 className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400" />
                  <span>کل مرورها</span>
                </div>
                <div className="mt-2 text-2xl font-bold text-[#14171A] dark:text-white font-mono tabular-nums">
                  {toPersianDigits(stats.totalReviewsCompleted)}
                </div>
              </div>
            </div>

            {/* 4-Bucket Distribution Bar */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-fa">
                <span className="font-bold text-[#14171A] dark:text-white">
                  توزیع لغات ({toPersianDigits(counts.total)} لغت)
                </span>
                <span className="text-[#0F5C4D] dark:text-emerald-400 font-semibold tabular-nums">
                  {toPersianDigits(Math.round(pctMastered))}٪ تسلط
                </span>
              </div>

              <div
                className="h-2.5 w-full rounded-full bg-[#ECE8DF] dark:bg-[#1F272E] overflow-hidden flex"
                role="img"
                aria-label={`یادگرفته‌شده ${counts.mastered}، در حال یادگیری ${counts.learning}، قراره یاد بگیرم ${counts.to_learn}، بررسی‌نشده ${counts.unseen}`}
              >
                {pctMastered > 0 && (
                  <div style={{ width: `${pctMastered}%` }} className="bg-[#0F5C4D] dark:bg-emerald-500 h-full" />
                )}
                {pctLearning > 0 && (
                  <div style={{ width: `${pctLearning}%` }} className="bg-[#C27803] dark:bg-amber-400 h-full" />
                )}
                {pctToLearn > 0 && (
                  <div style={{ width: `${pctToLearn}%` }} className="bg-teal-500/70 dark:bg-teal-400/70 h-full" />
                )}
                {pctUnseen > 0 && (
                  <div style={{ width: `${pctUnseen}%` }} className="bg-[#D5CFC3] dark:bg-[#313B44] h-full" />
                )}
              </div>

              <div className="grid grid-cols-2 gap-y-2 gap-x-4 pt-1 text-[11.5px] font-fa text-[#555D65] dark:text-[#A3ADB7]">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-[#0F5C4D] dark:bg-emerald-500" />
                    یادگرفته‌شده
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#14171A] dark:text-white">
                    {toPersianDigits(counts.mastered)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-[#C27803] dark:bg-amber-400" />
                    در حال یادگیری
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#14171A] dark:text-white">
                    {toPersianDigits(counts.learning)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-teal-500/70 dark:bg-teal-400/70" />
                    قراره یاد بگیرم
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#14171A] dark:text-white">
                    {toPersianDigits(counts.to_learn)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-[#D5CFC3] dark:bg-[#313B44]" />
                    بررسی‌نشده
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#14171A] dark:text-white">
                    {toPersianDigits(counts.unseen)}
                  </span>
                </div>
              </div>
            </div>

            {/* Full Backup Export / Import */}
            <div className="pt-4 border-t border-[#EFECE4] dark:border-[#1E252B] space-y-2.5">
              <div className="text-xs font-semibold text-[#3C434A] dark:text-[#CBD3DB] font-fa">
                پشتیبان کامل (پیشرفت + آمار + بسته‌ها)
              </div>
              <div className="grid grid-cols-2 gap-2.5">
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
                  className="min-h-[42px] px-3 rounded-xl bg-[#14171A] hover:bg-[#2A3036] dark:bg-white dark:hover:bg-[#E5E8EC] text-white dark:text-[#14171A] text-xs font-semibold font-fa flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>خروجی پشتیبان</span>
                </button>

                <button
                  type="button"
                  onClick={() => backupFileRef.current?.click()}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E5E0D5] dark:border-[#263038] text-[#2A3036] dark:text-[#D9E0E6] hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] text-xs font-semibold font-fa flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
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
                  className="w-full min-h-[38px] px-3 rounded-xl text-xs font-medium text-[#5A626A] dark:text-[#98A2AC] hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] flex items-center justify-center gap-1.5 transition-colors font-fa"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>بازگردانی کاتالوگ پیش‌فرض</span>
                </button>
              )}
            </div>
          </section>

          {/* Unlockable User Milestones Badges */}
          <UserMilestonesCard />

          {/* Study Heatmap (12 weeks) & Hardest Words Ranking */}
          <StudyAnalyticsCard onInspectWord={onInspectWord} />

          {/* App Preferences */}
          <section className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface divide-y divide-[#F1EEE7] dark:divide-[#1E252B] overflow-hidden">
            {/* Theme Toggle */}
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#F3F0E8] dark:bg-[#1C2329] flex items-center justify-center text-[#3C434A] dark:text-[#D1D8DF]">
                  {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </div>
                <div>
                  <div className="text-sm font-bold text-[#14171A] dark:text-white font-fa">
                    پوسته‌ی ظاهری
                  </div>
                  <div className="text-xs text-[#6B727A] dark:text-[#8E98A2] font-fa">
                    {theme === 'dark' ? 'حالت شب فعال است' : 'حالت روشن فعال است'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت شب'}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#F3F0E8] dark:bg-[#1C2329] hover:bg-[#E8E4DA] dark:hover:bg-[#252E36] text-xs font-semibold text-[#14171A] dark:text-[#ECEFF1] font-fa whitespace-nowrap transition-colors"
              >
                {theme === 'dark' ? 'حالت روشن' : 'حالت شب'}
              </button>
            </div>

            {/* Installable Offline PWA Row */}
            <PWAInstallRow />

            {/* Optional AI Sentence Critique Toggle */}
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#0F5C4D]/10 dark:bg-emerald-500/15 flex items-center justify-center text-[#0F5C4D] dark:text-emerald-400 shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-[#14171A] dark:text-white font-fa">
                    نقد هوشمند آرنا جمله‌سازی
                  </div>
                  <div className="text-xs text-[#6B727A] dark:text-[#8E98A2] font-fa leading-5 mt-0.5">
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
                    ? 'bg-[#0F5C4D] dark:bg-emerald-500'
                    : 'bg-[#D5CFC3] dark:bg-[#2D3740]'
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
                <div className="text-sm font-bold text-rose-700 dark:text-rose-400 font-fa">
                  بازنشانی پیشرفت یادگیری
                </div>
                <div className="text-xs text-[#6B727A] dark:text-[#8E98A2] font-fa mt-0.5">
                  حذف تاریخچه مرور، یادداشت‌ها و آمار (کاتالوگ لغات حفظ می‌شود)
                </div>
              </div>

              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="min-h-[40px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-semibold font-fa inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>بازنشانی</span>
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Accessible In-App Confirmation Modal for Reset Progress */}
      {confirmResetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأیید بازنشانی پیشرفت"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0C0F11]/65 backdrop-blur-xs"
        >
          <div className="w-full max-w-[380px] rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] p-5 space-y-4 shadow-2xl">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-[#14171A] dark:text-white font-fa">
                بازنشانی کامل پیشرفت؟
              </h3>
              <p className="text-xs text-[#555D65] dark:text-[#A3ADB7] leading-6 font-fa">
                همه‌ی وضعیت‌های یادگیری، یادداشت‌های شخصی، جملات ساخته‌شده و آمار زنجیره‌ی روزانه پاک می‌شوند. این کار قابل بازگشت نیست.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="min-h-[42px] rounded-xl border border-[#DDD7CB] dark:border-[#2B353E] text-xs font-semibold text-[#3C434A] dark:text-[#D1D8DF] font-fa hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] transition-colors"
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
