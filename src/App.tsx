/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Flame, Moon, Sun } from 'lucide-react';
import { ProgressProvider, useProgress } from './context/ProgressContext';
import type { WordEntry } from './types/schema';
import { BottomNav, NAV_ITEMS, type AppTab } from './components/BottomNav';
import { DiscoverTab } from './components/DiscoverTab';
import { PracticeTab } from './components/PracticeTab';
import { MyWordsTab } from './components/MyWordsTab';
import { SettingsTab } from './components/SettingsTab';
import { DeepLearnCard } from './components/DeepLearnCard';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { toPersianDigits } from './services/progressEngine';

function LexiCoreShell() {
  const { isHydrated, counts, stats, theme, toggleTheme, wordById } = useProgress();
  const [activeTab, setActiveTab] = useState<AppTab>('discover');
  const [inspectedWordId, setInspectedWordId] = useState<string | null>(null);
  const [focusedPracticeWordId, setFocusedPracticeWordId] = useState<string | null>(null);

  const inspectedWord = inspectedWordId ? wordById.get(inspectedWordId) ?? null : null;

  const handleInspectWord = (word: WordEntry) => {
    setInspectedWordId(word.id);
  };

  const handleStartPracticeWord = (wordId: string) => {
    setInspectedWordId(null);
    setFocusedPracticeWordId(wordId);
    setActiveTab('practice');
  };

  return (
    <div className="min-h-dvh w-full bg-[#F7F5F0] dark:bg-[#0C0F11] text-[#14171A] dark:text-[#ECEFF1] flex flex-col">
      {/* Unified Responsive Top Bar: 3-Zone Editorial Contract on Desktop, Compact App Bar on Mobile */}
      <header className="sticky top-0 z-30 shrink-0 h-14 md:h-16 bg-[#F7F5F0]/90 dark:bg-[#0C0F11]/90 backdrop-blur-xl border-b border-[#E5E0D5] dark:border-[#1E252B]">
        <div className="h-full w-full max-w-5xl mx-auto px-4 md:px-6 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-line Editorial Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className="font-display text-[21px] md:text-[23px] font-semibold tracking-tight text-[#14171A] dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#0F5C4D] rounded-md"
          >
            LexiCore
          </button>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav
            aria-label="ناوبری دسکتاپ"
            dir="rtl"
            className="hidden md:flex items-center gap-7"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-2 text-sm font-fa font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#0F5C4D] rounded-sm ${
                    isActive
                      ? 'text-[#0F5C4D] dark:text-emerald-400 font-semibold'
                      : 'text-[#5A626A] dark:text-[#98A2AC] hover:text-[#14171A] dark:hover:text-white'
                  }`}
                >
                  <span>{item.labelFa}</span>
                  {item.id === 'practice' && counts.dueToday > 0 && (
                    <span className="mr-1.5 text-xs font-mono tabular-nums text-[#0F5C4D] dark:text-emerald-400 font-semibold">
                      ({toPersianDigits(counts.dueToday)})
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[#0F5C4D] dark:bg-emerald-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Compact Unboxed Progress Readout + Theme Switch */}
          <div className="flex items-center gap-3 shrink-0">
            <div
              dir="rtl"
              className="flex items-center gap-2.5 text-xs font-medium text-[#555D65] dark:text-[#9BA5AE] font-fa whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1 tabular-nums text-[#14171A] dark:text-[#ECEFF1]">
                <Flame className="w-3.5 h-3.5 text-[#C27803] dark:text-amber-400 shrink-0" />
                <span>{toPersianDigits(stats.dailyStreak)}</span>
              </span>
              <span aria-hidden="true" className="text-[#C8C2B6] dark:text-[#333D46]">
                ·
              </span>
              <span className="tabular-nums">
                {toPersianDigits(counts.mastered)}/{toPersianDigits(counts.total)} تسلط
              </span>
            </div>

            <PWAInstallButton />

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت شب'}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#555D65] dark:text-[#A3ADB7] hover:text-[#14171A] dark:hover:text-white hover:bg-[#ECE8DF] dark:hover:bg-[#1B2228] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#0F5C4D]"
            >
              {theme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
            </button>
          </div>
        </div>
      </header>

      <OfflineIndicator />

      {/* Main Content Stage */}
      <main className="flex-1 w-full max-w-5xl mx-auto pb-24 md:pb-12">
        {!isHydrated ? (
          <div
            className="px-4 md:px-6 pt-6 grid grid-cols-1 md:grid-cols-2 gap-4"
            aria-busy="true"
            aria-label="در حال بارگذاری"
          >
            <div className="h-40 rounded-2xl bg-[#ECE8DF]/70 dark:bg-[#161C21] animate-pulse" />
            <div className="h-40 rounded-2xl bg-[#ECE8DF]/70 dark:bg-[#161C21] animate-pulse" />
          </div>
        ) : (
          <>
            {activeTab === 'discover' && (
              <DiscoverTab
                onInspectWord={handleInspectWord}
                onGoToPractice={() => setActiveTab('practice')}
              />
            )}
            {activeTab === 'practice' && (
              <PracticeTab
                focusedWordId={focusedPracticeWordId}
                onClearFocusedWord={() => setFocusedPracticeWordId(null)}
                onInspectWord={handleInspectWord}
              />
            )}
            {activeTab === 'my_words' && <MyWordsTab onInspectWord={handleInspectWord} />}
            {activeTab === 'settings' && <SettingsTab onInspectWord={handleInspectWord} />}
          </>
        )}
      </main>

      {/* Mobile Fixed 4-Tab Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        dueCount={counts.dueToday}
      />

      {/* Reusable Deep Linguistic Learn Card Sheet / Modal */}
      {inspectedWord && (
        <DeepLearnCard
          word={inspectedWord}
          onClose={() => setInspectedWordId(null)}
          onStartPracticeWord={handleStartPracticeWord}
        />
      )}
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
