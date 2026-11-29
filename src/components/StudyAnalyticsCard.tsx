import { useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, CalendarDays } from 'lucide-react';
import type { WordEntry } from '../types/schema';
import { useProgress } from '../context/ProgressContext';
import {
  buildStudyHeatmap,
  getHardestWords,
  toPersianDigits,
  type HeatmapCell,
} from '../services/progressEngine';

interface StudyAnalyticsCardProps {
  onInspectWord: (word: WordEntry) => void;
}

const INTENSITY_CLASSES: Record<HeatmapCell['intensity'], string> = {
  0: 'bg-[#ECE8DF] dark:bg-[#1D242B]',
  1: 'bg-[#0F5C4D]/25 dark:bg-emerald-900/75',
  2: 'bg-[#0F5C4D]/50 dark:bg-emerald-700/80',
  3: 'bg-[#0F5C4D]/75 dark:bg-emerald-500/85',
  4: 'bg-[#0F5C4D] dark:bg-emerald-400',
};

function formatDateLabel(dateKey: string, isToday: boolean): string {
  if (isToday) return 'امروز';
  try {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
    }).format(dt);
  } catch {
    return dateKey;
  }
}

export function StudyAnalyticsCard({ onInspectWord }: StudyAnalyticsCardProps) {
  const { words, progress, stats } = useProgress();

  const cells = useMemo(() => buildStudyHeatmap(stats.historyByDate, 84), [stats.historyByDate]);
  const activeDaysCount = useMemo(() => cells.filter((c) => c.total > 0).length, [cells]);
  const hardestWords = useMemo(() => getHardestWords(words, progress, 5), [words, progress]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const selectedCell = useMemo(() => {
    if (selectedKey) {
      return cells.find((c) => c.dateKey === selectedKey) ?? cells[cells.length - 1];
    }
    return cells[cells.length - 1];
  }, [cells, selectedKey]);

  return (
    <section
      dir="rtl"
      className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface p-5 space-y-6"
    >
      {/* Part 1: 12-Week Study Heatmap */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400 shrink-0" />
            <h2 className="text-sm font-bold text-[#14171A] dark:text-white font-fa">
              تقویم حرارتی مطالعه (۱۲ هفته اخیر)
            </h2>
          </div>
          <span className="text-xs font-fa text-[#6B727A] dark:text-[#8E98A2] tabular-nums">
            {toPersianDigits(activeDaysCount)} روز فعال
          </span>
        </div>

        {/* 12 Columns x 7 Rows Heatmap Grid */}
        <div className="pt-0.5">
          <div
            dir="ltr"
            role="grid"
            aria-label="تقویم حرارتی مطالعه ۸۴ روز گذشته"
            className="grid grid-flow-col grid-rows-7 auto-cols-fr gap-1.5 w-full"
          >
            {cells.map((cell) => {
              const isSelected = selectedCell?.dateKey === cell.dateKey;
              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedKey(cell.dateKey)}
                  onMouseEnter={() => setSelectedKey(cell.dateKey)}
                  aria-label={`${formatDateLabel(cell.dateKey, cell.isToday)}: ${cell.reviewed} مرور و ${cell.learned} لغت جدید`}
                  className={`w-full aspect-square rounded-[4px] transition-transform focus-visible:outline-2 focus-visible:outline-[#0F5C4D] ${
                    INTENSITY_CLASSES[cell.intensity]
                  } ${
                    isSelected
                      ? 'ring-2 ring-[#14171A] dark:ring-white scale-110'
                      : cell.isToday
                        ? 'ring-1 ring-[#0F5C4D]/70 dark:ring-emerald-300/70'
                        : ''
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Clean Single-Line Readout + Intensity Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11.5px] font-fa">
          {selectedCell && (
            <div className="text-[#3C434A] dark:text-[#CBD3DB] tabular-nums">
              <span className="font-semibold text-[#14171A] dark:text-white">
                {formatDateLabel(selectedCell.dateKey, selectedCell.isToday)}
              </span>
              <span className="mx-1.5 text-[#C8C2B6] dark:text-[#3A454F]" aria-hidden="true">
                ·
              </span>
              {selectedCell.total === 0 ? (
                <span className="text-[#7D858D]">بدون فعالیت ثبت‌شده</span>
              ) : (
                <span>
                  {toPersianDigits(selectedCell.reviewed)} مرور
                  {selectedCell.learned > 0 && ` و ${toPersianDigits(selectedCell.learned)} لغت جدید`}
                </span>
              )}
            </div>
          )}

          <div className="flex items-center gap-1 text-[11px] text-[#7D858D]">
            <span>کمتر</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                aria-hidden="true"
                className={`w-2.5 h-2.5 rounded-[3px] ${INTENSITY_CLASSES[lvl]}`}
              />
            ))}
            <span>بیشتر</span>
          </div>
        </div>
      </div>

      {/* Part 2: Hardest Words List */}
      <div className="pt-5 border-t border-[#EFECE4] dark:border-[#1E252B] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#B45309] dark:text-amber-400 shrink-0" />
            <h3 className="text-sm font-bold text-[#14171A] dark:text-white font-fa">
              سخت‌ترین لغات شما
            </h3>
          </div>
          {hardestWords.length > 0 && (
            <span className="text-[11.5px] text-[#6B727A] dark:text-[#8E98A2] font-fa">
              بر اساس خطا و سختی مرور
            </span>
          )}
        </div>

        {hardestWords.length === 0 ? (
          <p className="text-xs text-[#6B727A] dark:text-[#8E98A2] leading-6 font-fa rounded-xl bg-[#F7F5F0] dark:bg-[#192026] px-3.5 py-3">
            فعلاً لغت دشواری ثبت نشده است — هر لغتی که در مرور «دوباره» یا «سخت» بزنید اینجا برای تمرین هدفمند نمایش داده می‌شود.
          </p>
        ) : (
          <div className="divide-y divide-[#F1EEE7] dark:divide-[#1E252B] rounded-xl border border-[#EFECE4] dark:border-[#1E252B] overflow-hidden">
            {hardestWords.map(({ word, lapses, easeFactor }) => (
              <button
                key={word.id}
                type="button"
                onClick={() => onInspectWord(word)}
                className="w-full px-3.5 py-3 bg-[#FAF8F4]/70 dark:bg-[#181F25]/70 hover:bg-[#F3F0E8] dark:hover:bg-[#1E262E] transition-colors flex items-center justify-between gap-3 text-right"
              >
                <div className="min-w-0 flex-1 space-y-0.5 text-right">
                  <div className="flex items-baseline justify-start gap-2">
                    <span dir="ltr" className="font-display text-base font-semibold text-[#14171A] dark:text-white">
                      {word.word}
                    </span>
                    <span dir="ltr" className="text-[11px] font-mono text-[#0F5C4D] dark:text-emerald-400 font-semibold">
                      {word.overallCefr}
                    </span>
                  </div>
                  <p className="text-xs text-[#555D65] dark:text-[#98A2AC] font-fa truncate">
                    {word.senses[0].persianLivingMeaning}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="text-left">
                    <div className="text-xs font-semibold text-rose-700 dark:text-rose-400 font-fa tabular-nums">
                      {toPersianDigits(lapses)} خطا
                    </div>
                    <div
                      dir="ltr"
                      className="text-[11px] font-mono text-[#6B727A] dark:text-[#8E98A2] tabular-nums"
                    >
                      EF {easeFactor.toFixed(2)}
                    </div>
                  </div>
                  <ArrowLeft className="w-3.5 h-3.5 text-[#8E969E]" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
