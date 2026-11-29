import { useMemo, useState } from 'react';
import {
  Award,
  Brain,
  Check,
  Flame,
  Lock,
  MoonStar,
  PenLine,
  Sunrise,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { MilestoneId, MilestoneTone, UserMilestone } from '../types/schema';
import { useProgress } from '../context/ProgressContext';
import { evaluateUserMilestones, toPersianDigits } from '../services/progressEngine';

const MILESTONE_ICONS: Record<MilestoneId, LucideIcon> = {
  early_bird: Sunrise,
  deep_diver: Award,
  steady_flame: Flame,
  memory_builder: Brain,
  context_crafter: PenLine,
  night_owl: MoonStar,
};

const UNLOCKED_TONE_STYLES: Record<
  MilestoneTone,
  { card: string; iconBg: string; iconColor: string; checkColor: string }
> = {
  amber: {
    card: 'bg-amber-50/75 dark:bg-amber-500/10 border-amber-200/80 dark:border-amber-500/30',
    iconBg: 'bg-amber-100/90 dark:bg-amber-500/20',
    iconColor: 'text-[#B45309] dark:text-amber-300',
    checkColor: 'text-[#B45309] dark:text-amber-300',
  },
  emerald: {
    card: 'bg-[#0F5C4D]/[0.06] dark:bg-emerald-500/10 border-[#0F5C4D]/25 dark:border-emerald-500/30',
    iconBg: 'bg-[#0F5C4D]/12 dark:bg-emerald-500/20',
    iconColor: 'text-[#0F5C4D] dark:text-emerald-300',
    checkColor: 'text-[#0F5C4D] dark:text-emerald-300',
  },
  rose: {
    card: 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-200/80 dark:border-rose-500/30',
    iconBg: 'bg-rose-100/85 dark:bg-rose-500/20',
    iconColor: 'text-rose-700 dark:text-rose-300',
    checkColor: 'text-rose-700 dark:text-rose-300',
  },
  teal: {
    card: 'bg-teal-50/70 dark:bg-teal-500/10 border-teal-200/80 dark:border-teal-500/30',
    iconBg: 'bg-teal-100/85 dark:bg-teal-500/20',
    iconColor: 'text-teal-800 dark:text-teal-300',
    checkColor: 'text-teal-700 dark:text-teal-300',
  },
  stone: {
    card: 'bg-[#F4EFE6] dark:bg-[#1E262E] border-[#DED6C8] dark:border-[#323E48]',
    iconBg: 'bg-[#E7E0D2] dark:bg-[#2A343E]',
    iconColor: 'text-[#2F353B] dark:text-[#E2E7EC]',
    checkColor: 'text-[#0F5C4D] dark:text-emerald-300',
  },
  indigo: {
    card: 'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-200/80 dark:border-indigo-500/30',
    iconBg: 'bg-indigo-100/85 dark:bg-indigo-500/20',
    iconColor: 'text-indigo-700 dark:text-indigo-300',
    checkColor: 'text-indigo-700 dark:text-indigo-300',
  },
};

function pickDefaultSelectedId(milestones: UserMilestone[]): MilestoneId {
  const firstUnlocked = milestones.find((m) => m.unlocked);
  if (firstUnlocked) return firstUnlocked.id;
  const closest = [...milestones].sort((a, b) => b.progressPct - a.progressPct)[0];
  return closest ? closest.id : 'early_bird';
}

export function UserMilestonesCard() {
  const { stats, progress, words } = useProgress();

  const milestones = useMemo(
    () => evaluateUserMilestones(stats, progress, words),
    [stats, progress, words]
  );

  const unlockedCount = useMemo(
    () => milestones.filter((m) => m.unlocked).length,
    [milestones]
  );

  const [selectedId, setSelectedId] = useState<MilestoneId | null>(null);

  const activeMilestone = useMemo(() => {
    const id = selectedId ?? pickDefaultSelectedId(milestones);
    return milestones.find((m) => m.id === id) ?? milestones[0];
  }, [milestones, selectedId]);

  const overallPct = Math.round((unlockedCount / Math.max(1, milestones.length)) * 100);

  return (
    <section
      dir="rtl"
      aria-label="دستاوردها و نشان‌های کاربر"
      className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#EAE5DA]/75 dark:border-[#1E252B]/80 lexi-surface p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-4 h-4 text-[#C27803] dark:text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[#14171A] dark:text-white font-fa leading-tight">
                نشان‌ها و دستاوردها
              </h2>
            </div>
          </div>

          <span className="text-xs font-fa font-semibold text-[#0F5C4D] dark:text-emerald-400 tabular-nums shrink-0">
            {toPersianDigits(unlockedCount)} از {toPersianDigits(milestones.length)} باز شده
          </span>
        </div>

        {/* Slim Completion Bar */}
        <div
          className="h-1.5 w-full rounded-full bg-[#EFECE4] dark:bg-[#1D242B] overflow-hidden"
          role="progressbar"
          aria-valuenow={unlockedCount}
          aria-valuemin={0}
          aria-valuemax={milestones.length}
          aria-label="پیشرفت باز کردن نشان‌ها"
        >
          <div
            style={{ width: `${overallPct}%` }}
            className="h-full rounded-full bg-[#0F5C4D] dark:bg-emerald-500 transition-all duration-300"
          />
        </div>
      </div>

      {/* Compact Unlockable Badge Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2.5">
        {milestones.map((badge) => {
          const Icon = MILESTONE_ICONS[badge.id];
          const tone = UNLOCKED_TONE_STYLES[badge.tone];
          const isSelected = activeMilestone?.id === badge.id;

          return (
            <button
              key={badge.id}
              type="button"
              onClick={() => setSelectedId(badge.id)}
              aria-pressed={isSelected}
              aria-label={`${badge.titleFa} (${badge.titleEn}) — ${
                badge.unlocked ? 'باز شده' : `${badge.current} از ${badge.target}`
              }`}
              className={`group relative rounded-xl border p-3 text-right transition-all duration-150 focus-visible:outline-2 focus-visible:outline-[#0F5C4D] ${
                badge.unlocked
                  ? tone.card
                  : 'bg-[#F8F6F1]/85 dark:bg-[#181F25]/85 border-[#EAE5DA]/80 dark:border-[#222B33]/80 hover:border-[#D5CFC3] dark:hover:border-[#323E48]'
              } ${
                isSelected
                  ? 'ring-2 ring-[#0F5C4D]/45 dark:ring-emerald-400/50'
                  : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                    badge.unlocked
                      ? `${tone.iconBg} ${tone.iconColor}`
                      : 'bg-[#ECE8DF] dark:bg-[#212A32] text-[#8E969E] dark:text-[#66727D]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>

                {badge.unlocked ? (
                  <span
                    aria-hidden="true"
                    className={`w-5 h-5 rounded-full bg-white/80 dark:bg-[#14191D]/80 flex items-center justify-center ${tone.checkColor}`}
                  >
                    <Check className="w-3 h-3 stroke-[2.5]" />
                  </span>
                ) : (
                  <Lock
                    aria-hidden="true"
                    className="w-3.5 h-3.5 text-[#A4ACB4] dark:text-[#55606A] mt-0.5"
                  />
                )}
              </div>

              <div className="mt-2.5 space-y-0.5 min-w-0">
                <div
                  className={`text-xs font-bold font-fa truncate ${
                    badge.unlocked
                      ? 'text-[#14171A] dark:text-white'
                      : 'text-[#555D65] dark:text-[#8E98A2]'
                  }`}
                >
                  {badge.titleFa}
                </div>
                <div
                  dir="ltr"
                  className={`text-[10.5px] font-en font-medium truncate text-right ${
                    badge.unlocked
                      ? 'text-[#5A626A] dark:text-[#A3ADB7]'
                      : 'text-[#8E969E] dark:text-[#66727D]'
                  }`}
                >
                  {badge.titleEn}
                </div>
              </div>

              {/* Micro Progress Indicator for Locked Badges */}
              {!badge.unlocked && (
                <div className="mt-2.5 h-1 w-full rounded-full bg-[#E8E3D8] dark:bg-[#232C34] overflow-hidden">
                  <div
                    style={{ width: `${badge.progressPct}%` }}
                    className="h-full rounded-full bg-[#0F5C4D]/65 dark:bg-emerald-500/65 transition-all duration-300"
                  />
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Badge Detail Strip */}
      {activeMilestone && (
        <div className="rounded-xl bg-[#F7F5F0] dark:bg-[#192026] border border-[#EFECE4] dark:border-[#222B33] px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs font-fa">
              <span className="font-bold text-[#14171A] dark:text-white">
                {activeMilestone.titleFa}
              </span>
              <span className="text-[#C8C2B6] dark:text-[#3A454F]" aria-hidden="true">
                ·
              </span>
              <span dir="ltr" className="text-[11px] font-en font-medium text-[#6B727A] dark:text-[#98A2AC]">
                {activeMilestone.titleEn}
              </span>
            </div>
            <p className="text-[11.5px] text-[#555D65] dark:text-[#98A2AC] font-fa leading-5">
              {activeMilestone.descriptionFa}
            </p>
          </div>

          <div className="shrink-0 text-left">
            {activeMilestone.unlocked ? (
              <span className="inline-flex items-center gap-1 text-[11.5px] font-bold font-fa text-[#0F5C4D] dark:text-emerald-400 whitespace-nowrap">
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>باز شده</span>
              </span>
            ) : (
              <span className="text-xs font-mono font-semibold tabular-nums text-[#555D65] dark:text-[#B5BEC7] whitespace-nowrap">
                {toPersianDigits(Math.min(activeMilestone.current, activeMilestone.target))}/
                {toPersianDigits(activeMilestone.target)}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
