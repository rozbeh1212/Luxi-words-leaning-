import { BookOpen, Compass, Layers, SlidersHorizontal } from 'lucide-react';
import { toPersianDigits } from '../services/progressEngine';

export type AppTab = 'discover' | 'practice' | 'my_words' | 'settings';

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  dueCount: number;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  labelFa: string;
  labelEn: string;
  icon: typeof Compass;
}> = [
  { id: 'discover', labelFa: 'کشف لغات', labelEn: 'Discover', icon: Compass },
  { id: 'practice', labelFa: 'تمرین', labelEn: 'Practice', icon: BookOpen },
  { id: 'my_words', labelFa: 'لغات من', labelEn: 'My Words', icon: Layers },
  { id: 'settings', labelFa: 'تنظیمات', labelEn: 'Data & Settings', icon: SlidersHorizontal },
];

export function BottomNav({ activeTab, onSelectTab, dueCount }: BottomNavProps) {
  return (
    <nav
      aria-label="ناوبری اصلی"
      className="sticky bottom-0 z-30 w-full bg-white/95 dark:bg-[#111827]/95 backdrop-blur-md border-t border-slate-200/80 dark:border-slate-800 pb-safe"
    >
      <div className="grid grid-cols-4 h-16 items-center px-1" dir="rtl">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={`${item.labelFa} (${item.labelEn})`}
              className={`relative flex flex-col items-center justify-center min-h-[48px] rounded-xl transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                isActive
                  ? 'text-indigo-700 dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <div className="relative flex items-center justify-center">
                <Icon className="w-[21px] h-[21px]" strokeWidth={isActive ? 2.3 : 1.8} />
                {item.id === 'practice' && dueCount > 0 && (
                  <span
                    data-testid="practice-due-badge"
                    className="absolute -top-1.5 -left-3 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-indigo-600 dark:bg-indigo-500 text-white text-[10px] font-semibold tabular-nums font-fa leading-none"
                  >
                    {toPersianDigits(dueCount)}
                  </span>
                )}
              </div>
              <span className="mt-1 text-[11px] font-medium font-fa leading-none whitespace-nowrap">
                {item.labelFa}
              </span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-5 h-[2px] rounded-b-full bg-indigo-600 dark:bg-indigo-400"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
