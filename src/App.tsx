/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Flame } from 'lucide-react';
import { ProgressProvider, useProgress } from './context/ProgressContext';
import type { WordEntry } from './types/schema';
import { BottomNav, type AppTab } from './components/BottomNav';
import { DiscoverTab } from './components/DiscoverTab';
import { PracticeTab } from './components/PracticeTab';
import { MyWordsTab } from './components/MyWordsTab';
import { SettingsTab } from './components/SettingsTab';
import { DeepLearnCard } from './components/DeepLearnCard';
import { toPersianDigits } from './services/progressEngine';

function LexiCoreShell() {
  const { isHydrated, counts, stats } = useProgress();
  const [activeTab, setActiveTab] = useState<AppTab>('discover');
  const [inspectedWord, setInspectedWord] = useState<WordEntry | null>(null);
  const [focusedPracticeWordId, setFocusedPracticeWordId] = useState<string | null>(null);

  const handleStartPracticeWord = (wordId: string) => {
    setInspectedWord(null);
    setFocusedPracticeWordId(wordId);
    setActiveTab('practice');
  };

  return (
    <div className="min-h-dvh w-full bg-[#EEF1F5] dark:bg-[#060910] flex justify-center sm:py-4 sm:px-3">
      <div className="w-full max-w-[430px] min-h-dvh sm:min-h-[calc(100dvh-2rem)] sm:max-h-[900px] bg-[#F7F8FA] dark:bg-[#0B0F17] sm:rounded-[28px] sm:border sm:border-slate-200/90 dark:sm:border-slate-800 sm:shadow-[0_18px_60px_rgba(15,23,42,0.09)] flex flex-col overflow-hidden relative">
        {/* Compact Top App Bar */}
        <header className="sticky top-0 z-20 shrink-0 h-14 px-4 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white font-en whitespace-nowrap shrink-0">
            LexiCore
          </span>

          <div
            dir="rtl"
            className="flex items-center gap-3 text-xs font-medium text-slate-600 dark:text-slate-300 font-fa"
          >
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{toPersianDigits(stats.dailyStreak)}</span>
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <span className="tabular-nums">
              {toPersianDigits(counts.mastered)}/{toPersianDigits(counts.total)} تسلط
            </span>
          </div>
        </header>

        {/* Scrollable Active Tab Content */}
        <main className="flex-1 overflow-y-auto">
          {!isHydrated ? (
            <div className="p-4 space-y-3" aria-busy="true" aria-label="در حال بارگذاری">
              <div className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
              <div className="h-28 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'discover' && (
                <DiscoverTab
                  onInspectWord={setInspectedWord}
                  onGoToPractice={() => setActiveTab('practice')}
                />
              )}
              {activeTab === 'practice' && (
                <PracticeTab
                  focusedWordId={focusedPracticeWordId}
                  onClearFocusedWord={() => setFocusedPracticeWordId(null)}
                  onInspectWord={setInspectedWord}
                />
              )}
              {activeTab === 'my_words' && <MyWordsTab onInspectWord={setInspectedWord} />}
              {activeTab === 'settings' && <SettingsTab />}
            </>
          )}
        </main>

        {/* Fixed 4-Tab Bottom Navigation */}
        <BottomNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          dueCount={counts.dueToday}
        />

        {/* Reusable Deep Linguistic Learn Card Sheet */}
        {inspectedWord && (
          <DeepLearnCard
            word={inspectedWord}
            onClose={() => setInspectedWord(null)}
            onStartPracticeWord={handleStartPracticeWord}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ProgressProvider>
      <LexiCoreShell />
    </ProgressProvider>
  );
}
