import { BookOpen, Compass, Layers, SlidersHorizontal } from 'lucide-react';
import { toPersianDigits } from '../services/progressEngine';

export type AppTab = 'discover' | 'practice' | 'my_words' | 'settings';

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  dueCount: number;
}

export const NAV_ITEMS: Array<{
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
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FBF9F5]/92 dark:bg-[#11161A]/92 backdrop-blur-xl border-t border-[#E5E0D5] dark:border-[#1E252B] pb-safe"
    >
      <div className="grid grid-cols-4 h-16 items-center px-2" dir="rtl">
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
              className={`relative flex flex-col items-center justify-center min-h-[48px] rounded-xl transition-all duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-[#0F5C4D] ${
                isActive
                  ? 'text-[#0F5C4D] dark:text-emerald-400'
                  : 'text-[#6A7178] dark:text-[#8E98A2] hover:text-[#14171A] dark:hover:text-white'
              }`}
            >
              <div
                className={`relative flex items-center justify-center w-11 h-7 rounded-full transition-colors duration-150 ${
                  isActive ? 'bg-[#0F5C4D]/10 dark:bg-emerald-500/15' : 'bg-transparent'
                }`}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={isActive ? 2.25 : 1.75} />
                {item.id === 'practice' && dueCount > 0 && (
                  <span
                    data-testid="practice-due-badge"
                    className="absolute -top-1 -left-1 min-w-[17px] h-[17px] px-1 flex items-center justify-center rounded-full bg-[#0F5C4D] dark:bg-emerald-500 text-white dark:text-[#081C17] text-[10px] font-bold tabular-nums font-fa leading-none"
                  >
                    {toPersianDigits(dueCount)}
                  </span>
                )}
              </div>
              <span
                className={`mt-1 text-[11px] font-fa leading-none whitespace-nowrap ${
                  isActive ? 'font-semibold' : 'font-medium'
                }`}
              >
                {item.labelFa}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
