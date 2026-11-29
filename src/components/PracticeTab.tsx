import { useEffect, useMemo, useState } from 'react';
import {
  BookOpenText,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  ExternalLink,
  PenLine,
  Play,
  RotateCcw,
  Send,
  Tag,
  Timer,
  Volume2,
} from 'lucide-react';
import type { ReviewRating, WordEntry } from '../types/schema';
import { useProgress } from '../context/ProgressContext';
import {
  buildClozeSentence,
  createDefaultSrs,
  formatIntervalPreview,
  toPersianDigits,
  tokenizeStoryLine,
} from '../services/progressEngine';
import { speakEnglish } from '../services/speechService';
import { critiqueSentence } from '../services/aiCritiqueService';

interface PracticeTabProps {
  focusedWordId: string | null;
  onClearFocusedWord: () => void;
  onInspectWord: (word: WordEntry) => void;
}

type PracticeSubTab = 'srs' | 'stories';

const RATING_BUTTONS: Array<{
  rating: ReviewRating;
  labelFa: string;
  className: string;
}> = [
  {
    rating: 'again',
    labelFa: 'دوباره',
    className:
      'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/35 dark:hover:bg-rose-950/65 border-rose-200/90 dark:border-rose-900/70 text-rose-800 dark:text-rose-300',
  },
  {
    rating: 'hard',
    labelFa: 'سخت',
    className:
      'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/35 dark:hover:bg-amber-950/65 border-amber-200/90 dark:border-amber-900/70 text-[#92400E] dark:text-amber-300',
  },
  {
    rating: 'good',
    labelFa: 'خوب',
    className:
      'bg-[#0F5C4D]/10 hover:bg-[#0F5C4D]/16 dark:bg-emerald-950/50 dark:hover:bg-emerald-950/80 border-[#0F5C4D]/30 dark:border-emerald-800/70 text-[#0B483C] dark:text-emerald-300',
  },
  {
    rating: 'easy',
    labelFa: 'آسان',
    className:
      'bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 dark:hover:bg-teal-950/70 border-teal-200/90 dark:border-teal-900/70 text-teal-800 dark:text-teal-300',
  },
];

function renderClozeHighlight(sentence: string) {
  const parts = sentence.split(/(______)/g);
  return parts.map((part, idx) =>
    part === '______' ? (
      <span
        key={idx}
        className="inline-block mx-1 px-2.5 py-0.5 rounded-lg bg-[#0F5C4D]/12 dark:bg-emerald-500/20 text-[#0F5C4D] dark:text-emerald-300 font-mono text-base align-baseline"
      >
        ______
      </span>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function PracticeTab({
  focusedWordId,
  onClearFocusedWord,
  onInspectWord,
}: PracticeTabProps) {
  const {
    words,
    stories,
    wordById,
    allTags,
    aiCritiqueEnabled,
    getRecord,
    getDueWords,
    getWordsByStatus,
    handleReviewWord,
    handleAddPersonalSentence,
    handleStartLearning,
  } = useProgress();

  const [subTab, setSubTab] = useState<PracticeSubTab>('srs');
  const [selectedDeckTag, setSelectedDeckTag] = useState<string>('ALL');
  const [practiceEarly, setPracticeEarly] = useState(false);
  const [cardCounter, setCardCounter] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // 30-Second Sentence Arena state
  const [arenaOpen, setArenaOpen] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(30);
  const [timerRunning, setTimerRunning] = useState(false);
  const [sentenceDraft, setSentenceDraft] = useState('');
  const [arenaSubmitting, setArenaSubmitting] = useState(false);
  const [arenaResult, setArenaResult] = useState<{
    saved: boolean;
    feedback?: string;
    note?: string;
  } | null>(null);

  // Mini-Stories state
  const [showStoryPersian, setShowStoryPersian] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (focusedWordId) {
      setSubTab('srs');
      setRevealed(false);
      setArenaOpen(false);
      setArenaResult(null);
      setSentenceDraft('');
    }
  }, [focusedWordId]);

  useEffect(() => {
    if (!timerRunning) return;
    if (timerSeconds <= 0) {
      setTimerRunning(false);
      return;
    }
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerSeconds]);

  const matchesDeck = (w: WordEntry) => {
    if (selectedDeckTag === 'ALL') return true;
    const needle = selectedDeckTag.toLowerCase();
    return (w.tags ?? []).some((t) => t.toLowerCase() === needle);
  };

  const allDueWords = getDueWords();
  const dueWords = allDueWords.filter(matchesDeck);
  const learningWords = getWordsByStatus('learning').filter(matchesDeck);
  const toLearnWords = getWordsByStatus('to_learn').filter(matchesDeck);
  const deckWords = words.filter(matchesDeck);

  const reviewQueue = useMemo<WordEntry[]>(() => {
    if (focusedWordId) {
      const target = wordById.get(focusedWordId);
      if (target) {
        return [target, ...dueWords.filter((w) => w.id !== target.id)];
      }
    }
    if (dueWords.length > 0) return dueWords;
    if (practiceEarly) {
      const pool =
        learningWords.length > 0
          ? learningWords
          : toLearnWords.length > 0
            ? toLearnWords
            : deckWords;
      return pool;
    }
    return [];
  }, [focusedWordId, wordById, dueWords, practiceEarly, learningWords, toLearnWords, deckWords]);

  const currentWord = reviewQueue.length > 0 ? reviewQueue[cardCounter % reviewQueue.length] : null;
  const currentRecord = currentWord ? getRecord(currentWord.id) : undefined;
  const currentSrs = currentRecord?.srs ?? createDefaultSrs();

  const promptMode: 'cloze' | 'audio' = cardCounter % 2 === 0 ? 'cloze' : 'audio';

  const activeSense = useMemo(() => {
    if (!currentWord) return null;
    const idx = cardCounter % currentWord.senses.length;
    return currentWord.senses[idx] ?? currentWord.senses[0];
  }, [currentWord, cardCounter]);

  const clozeExample = activeSense?.examples[0] ?? null;

  const resetArena = () => {
    setSentenceDraft('');
    setArenaResult(null);
    setTimerSeconds(30);
    setTimerRunning(false);
  };

  const onRateCard = (rating: ReviewRating) => {
    if (!currentWord) return;
    const { graduated, relapsed } = handleReviewWord(currentWord.id, rating);

    if (graduated) {
      setStatusNotice(`تبریک! لغت «${currentWord.word}» با مرور مستمر به سطح یادگرفته‌شده ارتقا یافت.`);
    } else if (relapsed) {
      setStatusNotice(`لغت «${currentWord.word}» برای تثبیت مجدد به صف یادگیری برگشت (مرور ۱۰ دقیقه دیگر).`);
    } else {
      setStatusNotice(null);
    }

    if (focusedWordId === currentWord.id) {
      onClearFocusedWord();
    }

    setRevealed(false);
    setArenaOpen(false);
    resetArena();
    setCardCounter((c) => c + 1);
  };

  const onSubmitArenaSentence = async () => {
    if (!currentWord || !sentenceDraft.trim()) return;
    setArenaSubmitting(true);
    setTimerRunning(false);
    const trimmed = sentenceDraft.trim();

    const critique = await critiqueSentence({
      word: currentWord.word,
      sentence: trimmed,
      definition: activeSense?.englishDefinition,
      enabled: aiCritiqueEnabled,
    });

    handleAddPersonalSentence(currentWord.id, trimmed, critique.feedback);
    setArenaResult({
      saved: true,
      feedback: critique.feedback,
      note:
        critique.error ??
        (!aiCritiqueEnabled
          ? 'جمله با موفقیت به‌صورت آفلاین روی کارت این لغت ذخیره شد.'
          : undefined),
    });
    setSentenceDraft('');
    setArenaSubmitting(false);
  };

  const toggleStoryTranslation = (storyId: string) => {
    setShowStoryPersian((prev) => ({ ...prev, [storyId]: !prev[storyId] }));
  };

  return (
    <div className="px-4 md:px-6 pt-5 md:pt-8 pb-6 space-y-5">
      {/* Header + Sub-tab Segmented Control */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3.5" dir="rtl">
        <div className="space-y-1">
          <h1 className="text-[22px] md:text-[26px] font-bold text-[#14171A] dark:text-white font-fa tracking-tight">
            تمرین و تثبیت در بافت
          </h1>
          <p className="text-xs md:text-[13px] text-[#636B73] dark:text-[#98A2AC] font-fa">
            مرور هوشمند با الگوریتم فاصله‌دار و مطالعه‌ی مکالمات واقعی
          </p>
        </div>

        <div
          role="tablist"
          aria-label="بخش‌های تمرین"
          className="grid grid-cols-2 p-1 rounded-2xl bg-[#ECE8DF] dark:bg-[#171D22] sm:w-[290px] shrink-0"
        >
          <button
            role="tab"
            type="button"
            aria-selected={subTab === 'srs'}
            onClick={() => setSubTab('srs')}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold font-fa transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              subTab === 'srs'
                ? 'bg-white dark:bg-[#232C34] text-[#0F5C4D] dark:text-emerald-300 shadow-xs'
                : 'text-[#636B73] dark:text-[#949EA8] hover:text-[#14171A] dark:hover:text-white'
            }`}
          >
            <span>مرور فعال</span>
            {dueWords.length > 0 && (
              <span className="font-mono text-[11px] tabular-nums opacity-85">
                ({toPersianDigits(dueWords.length)})
              </span>
            )}
          </button>

          <button
            role="tab"
            type="button"
            aria-selected={subTab === 'stories'}
            onClick={() => setSubTab('stories')}
            className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold font-fa transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
              subTab === 'stories'
                ? 'bg-white dark:bg-[#232C34] text-[#0F5C4D] dark:text-emerald-300 shadow-xs'
                : 'text-[#636B73] dark:text-[#949EA8] hover:text-[#14171A] dark:hover:text-white'
            }`}
          >
            <BookOpenText className="w-3.5 h-3.5 shrink-0" />
            <span>مینی‌داستان‌ها</span>
          </button>
        </div>
      </div>

      {/* SUB-TAB A: SRS REVIEW */}
      {subTab === 'srs' && (
        <div className="max-w-xl mx-auto space-y-4">
          {/* Optional Topic Deck Selector for Focused Practice */}
          {allTags.length > 0 && (
            <div
              dir="rtl"
              aria-label="انتخاب دسته‌ی تمرینی"
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
            >
              <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#6B727A] dark:text-[#8E98A2] font-fa whitespace-nowrap pl-1 shrink-0">
                <Tag className="w-3.5 h-3.5 text-[#0F5C4D] dark:text-emerald-400" />
                <span>دسته:</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedDeckTag('ALL');
                  setCardCounter(0);
                  setRevealed(false);
                }}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold font-fa whitespace-nowrap shrink-0 border transition-colors ${
                  selectedDeckTag === 'ALL'
                    ? 'bg-[#0F5C4D] dark:bg-emerald-600 text-white border-[#0F5C4D] dark:border-emerald-600'
                    : 'bg-white dark:bg-[#14191D] text-[#5A626A] dark:text-[#A3ADB7] border-[#E5E0D5] dark:border-[#232B32]'
                }`}
              >
                همه موضوعات
              </button>
              {allTags.map((item) => {
                const active = selectedDeckTag.toLowerCase() === item.tag.toLowerCase();
                return (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => {
                      setSelectedDeckTag(active ? 'ALL' : item.tag);
                      setCardCounter(0);
                      setRevealed(false);
                    }}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-medium font-en whitespace-nowrap shrink-0 border transition-colors ${
                      active
                        ? 'bg-[#0F5C4D] dark:bg-emerald-600 text-white border-[#0F5C4D] dark:border-emerald-600 font-semibold'
                        : 'bg-white dark:bg-[#14191D] text-[#3C434A] dark:text-[#CBD3DB] border-[#E5E0D5] dark:border-[#232B32]'
                    }`}
                  >
                    {item.tag}
                  </button>
                );
              })}
            </div>
          )}

          {statusNotice && (
            <div
              dir="rtl"
              role="status"
              className="rounded-2xl bg-[#0F5C4D]/10 dark:bg-emerald-500/15 border border-[#0F5C4D]/25 dark:border-emerald-500/30 px-4 py-3 text-xs font-medium text-[#0B3B31] dark:text-emerald-200 font-fa leading-6"
            >
              {statusNotice}
            </div>
          )}

          {!currentWord || !activeSense ? (
            /* Serene Empty Queue State */
            <div
              dir="rtl"
              className="rounded-3xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface p-8 text-center space-y-5"
            >
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0F5C4D]/10 dark:bg-emerald-500/15 text-[#0F5C4D] dark:text-emerald-400 flex items-center justify-center">
                <Check className="w-7 h-7" />
              </div>
              <div className="space-y-1.5 max-w-sm mx-auto">
                <h2 className="text-lg font-bold text-[#14171A] dark:text-white font-fa">
                  صف مرور امروز خالی است
                </h2>
                <p className="text-xs text-[#636B73] dark:text-[#98A2AC] leading-6 font-fa">
                  {learningWords.length > 0
                    ? `همه‌ی ${toPersianDigits(learningWords.length)} لغت فعال شما برای مرورهای آینده زمان‌بندی شده‌اند.`
                    : 'هنوز لغتی در چرخه‌ی یادگیری فعال ندارید. می‌توانید همین الان تمرین زودهنگام را شروع کنید.'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (learningWords.length === 0 && toLearnWords.length > 0) {
                      handleStartLearning(toLearnWords[0].id);
                    }
                    setPracticeEarly(true);
                    setCardCounter(0);
                    setRevealed(false);
                  }}
                  className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold font-fa inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all active:scale-[0.98]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>تمرین زودهنگام</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('stories')}
                  className="w-full sm:w-auto min-h-[46px] px-5 rounded-xl border border-[#DDD7CB] dark:border-[#2B353E] text-[#3C434A] dark:text-[#D1D8DF] text-xs font-semibold font-fa hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] whitespace-nowrap transition-colors"
                >
                  خواندن مینی‌داستان‌ها
                </button>
              </div>
            </div>
          ) : (
            /* Tactile Active Recall Flashcard */
            <div className="space-y-3">
              {/* Quiet Queue Metadata */}
              <div className="flex items-center justify-between text-xs text-[#6B727A] dark:text-[#8E98A2] px-1" dir="rtl">
                <span className="font-fa font-medium">
                  {promptMode === 'cloze' ? 'تمرین جای‌خالی در جمله' : 'تمرین شنیداری و معنایی'}
                </span>
                <span className="font-fa tabular-nums">
                  {dueWords.length > 0
                    ? `${toPersianDigits(dueWords.length)} لغت آماده‌ی مرور`
                    : 'حالت تمرین زودهنگام'}
                </span>
              </div>

              {/* Elevated Study Card */}
              <div className="rounded-3xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface p-5 sm:p-6 space-y-6">
                {promptMode === 'cloze' && clozeExample ? (
                  <div className="space-y-4">
                    <div
                      dir="ltr"
                      className="flex items-center justify-between text-xs text-[#6B727A] dark:text-[#8E98A2]"
                    >
                      <span className="capitalize font-semibold text-[#0F5C4D] dark:text-emerald-400">
                        {activeSense.partOfSpeech} · {activeSense.cefr}
                      </span>
                      <span className="font-mono">Context Cloze</span>
                    </div>

                    <p
                      dir="ltr"
                      className="text-xl sm:text-[22px] font-medium leading-relaxed text-[#14171A] dark:text-white font-en py-1"
                    >
                      {revealed
                        ? clozeExample.en
                        : renderClozeHighlight(buildClozeSentence(clozeExample.en, currentWord.word))}
                    </p>

                    <p
                      dir="rtl"
                      className="text-sm leading-7 text-[#555D65] dark:text-[#A3ADB7] font-fa pt-3.5 border-t border-[#EFECE4] dark:border-[#1E252B]"
                    >
                      {clozeExample.fa}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5 text-center py-4">
                    <div
                      dir="ltr"
                      className="text-xs font-semibold text-[#0F5C4D] dark:text-emerald-400 capitalize"
                    >
                      {activeSense.partOfSpeech} · {activeSense.cefr} · Audio Recall
                    </div>

                    <button
                      type="button"
                      onClick={() => speakEnglish(currentWord.word, 'en-US')}
                      aria-label="پخش صوت کلمه‌ی تمرینی"
                      className="mx-auto w-20 h-20 rounded-full bg-[#0F5C4D]/10 dark:bg-emerald-500/15 border border-[#0F5C4D]/25 dark:border-emerald-500/35 text-[#0F5C4D] dark:text-emerald-300 flex items-center justify-center hover:bg-[#0F5C4D] hover:text-white dark:hover:bg-emerald-500 dark:hover:text-[#071A15] transition-all active:scale-95"
                    >
                      <Volume2 className="w-8 h-8" />
                    </button>

                    <div dir="ltr" className="space-y-1.5">
                      <div className="text-base font-mono text-[#2A3036] dark:text-[#D9E0E6]">
                        {currentWord.phonetics.us}
                      </div>
                      <p className="text-xs text-[#6B727A] dark:text-[#8E98A2] font-fa" dir="rtl">
                        گوش دهید و معنای دقیق و کاربرد کلمه را به یاد بیاورید
                      </p>
                    </div>
                  </div>
                )}

                {/* Revealed Answer Section */}
                {revealed ? (
                  <div className="pt-5 border-t border-[#E7E3DA] dark:border-[#232B32] space-y-5">
                    <div dir="ltr" className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="font-display text-3xl font-semibold text-[#14171A] dark:text-white leading-tight">
                          {currentWord.word}
                        </div>
                        <div className="text-xs font-mono text-[#6B727A] dark:text-[#949EA8] mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="font-en">{currentWord.phonetics.syllables}</span>
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap">{currentWord.phonetics.us}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => speakEnglish(currentWord.word, 'en-US')}
                          aria-label={`پخش تلفظ ${currentWord.word}`}
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-[#F3F0E8] dark:bg-[#1C2329] text-[#0F5C4D] dark:text-emerald-400 hover:bg-[#0F5C4D]/12 dark:hover:bg-emerald-500/20 transition-colors shrink-0"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectWord(currentWord)}
                          aria-label={`باز کردن کارت کامل ${currentWord.word}`}
                          dir="rtl"
                          className="min-h-[40px] px-3.5 rounded-xl bg-[#F3F0E8] dark:bg-[#1C2329] text-[#2A3036] dark:text-[#D9E0E6] text-xs font-semibold font-fa inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[#E8E4DA] dark:hover:bg-[#252E36] transition-colors"
                        >
                          <span>کارت کامل</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                    </div>

                    <div
                      dir="rtl"
                      className="rounded-2xl bg-[#F7F5F0] dark:bg-[#192026] p-4 space-y-1.5"
                    >
                      <div className="text-[15px] font-bold text-[#14171A] dark:text-white font-fa">
                        {activeSense.persianLivingMeaning}
                      </div>
                      <div className="text-xs text-[#5A626A] dark:text-[#98A2AC] font-fa">
                        تحت‌اللفظی: {activeSense.persianLiteralMeaning}
                      </div>
                      <p
                        dir="ltr"
                        className="pt-2 text-xs leading-relaxed text-[#4C545C] dark:text-[#B4BEC8] font-en"
                      >
                        {activeSense.englishDefinition}
                      </p>
                    </div>

                    {/* Collapsible 30-Second Sentence Arena */}
                    <div className="rounded-2xl border border-[#E5E0D5] dark:border-[#232B32] overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={arenaOpen}
                        onClick={() => setArenaOpen((o) => !o)}
                        dir="rtl"
                        className="w-full min-h-[46px] px-4 py-2.5 bg-[#FAF8F4] dark:bg-[#181F25] flex items-center justify-between gap-2 text-right"
                      >
                        <div className="flex items-center gap-2 text-[#14171A] dark:text-[#ECEFF1]">
                          <PenLine className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400" />
                          <span className="text-xs font-bold font-fa">
                            آرنا جمله‌سازی ۳۰ ثانیه‌ای
                          </span>
                        </div>
                        {arenaOpen ? (
                          <ChevronUp className="w-4 h-4 text-[#6B727A]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#6B727A]" />
                        )}
                      </button>

                      {arenaOpen && (
                        <div className="p-4 space-y-3 bg-white dark:bg-[#14191D] border-t border-[#EFECE4] dark:border-[#1E252B]">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#2A3036] dark:text-[#D9E0E6]">
                                <Timer className="w-4 h-4 text-[#0F5C4D] dark:text-emerald-400" />
                                <span>00:{String(timerSeconds).padStart(2, '0')}</span>
                              </div>
                              <div className="flex items-center gap-1.5" dir="rtl">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (timerSeconds === 0) setTimerSeconds(30);
                                    setTimerRunning((r) => !r);
                                  }}
                                  className="min-h-[34px] px-3 rounded-lg bg-[#F3F0E8] dark:bg-[#1C2329] text-xs font-semibold font-fa text-[#2A3036] dark:text-[#D9E0E6] hover:bg-[#E8E4DA] dark:hover:bg-[#252E36] transition-colors whitespace-nowrap"
                                >
                                  {timerRunning ? 'توقف' : 'شروع تایمر'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTimerRunning(false);
                                    setTimerSeconds(30);
                                  }}
                                  aria-label="ریست تایمر ۳۰ ثانیه"
                                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-[#F3F0E8] dark:bg-[#1C2329] text-[#555D65] dark:text-[#A3ADB7]"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="h-1 w-full rounded-full bg-[#ECE8DF] dark:bg-[#1F272E] overflow-hidden">
                              <div
                                className="h-full bg-[#0F5C4D] dark:bg-emerald-500 transition-all duration-300"
                                style={{ width: `${(timerSeconds / 30) * 100}%` }}
                              />
                            </div>
                          </div>

                          <label htmlFor="arena-sentence-input" className="sr-only">
                            جمله انگلیسی خود را با کلمه بنویسید
                          </label>
                          <textarea
                            id="arena-sentence-input"
                            dir="ltr"
                            rows={2}
                            value={sentenceDraft}
                            onChange={(e) => setSentenceDraft(e.target.value)}
                            placeholder={`Write a natural sentence using "${currentWord.word}"...`}
                            className="w-full rounded-xl bg-[#F7F5F0] dark:bg-[#192026] border border-[#E5E0D5] dark:border-[#263038] px-3.5 py-2.5 text-sm text-[#14171A] dark:text-[#ECEFF1] placeholder:text-[#8E969E] font-en focus:outline-none focus:border-[#0F5C4D] dark:focus:border-emerald-500 resize-none"
                          />

                          <div className="flex items-center justify-between gap-2" dir="rtl">
                            <span className="text-[11px] text-[#6B727A] dark:text-[#8E98A2] font-fa">
                              {aiCritiqueEnabled
                                ? 'ذخیره محلی + بازخورد هوشمند فارسی'
                                : 'حالت آفلاین (ذخیره روی کارت لغت)'}
                            </span>
                            <button
                              type="button"
                              disabled={arenaSubmitting || sentenceDraft.trim().length < 3}
                              onClick={onSubmitArenaSentence}
                              className="min-h-[38px] px-4 rounded-xl bg-[#0F5C4D] hover:bg-[#0B483C] disabled:opacity-45 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold font-fa inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{arenaSubmitting ? 'در حال بررسی...' : 'ثبت جمله'}</span>
                            </button>
                          </div>

                          {arenaResult && (
                            <div
                              dir="rtl"
                              className="rounded-xl bg-[#0F5C4D]/8 dark:bg-emerald-500/12 p-3.5 space-y-1 text-xs leading-6 font-fa"
                            >
                              {arenaResult.feedback && (
                                <p className="text-[#14171A] dark:text-[#ECEFF1] whitespace-pre-line">
                                  {arenaResult.feedback}
                                </p>
                              )}
                              {arenaResult.note && (
                                <p className="text-[#0F5C4D] dark:text-emerald-300 font-medium">
                                  {arenaResult.note}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 4 SM-2 Rating Buttons */}
                    <div className="space-y-2.5 pt-1">
                      <div
                        dir="rtl"
                        className="text-center text-xs font-medium text-[#6B727A] dark:text-[#8E98A2] font-fa"
                      >
                        چقدر راحت به یاد آوردید؟
                      </div>
                      <div className="grid grid-cols-4 gap-2" dir="rtl">
                        {RATING_BUTTONS.map((btn) => (
                          <button
                            key={btn.rating}
                            type="button"
                            onClick={() => onRateCard(btn.rating)}
                            className={`min-h-[58px] px-1.5 py-2 rounded-2xl border flex flex-col items-center justify-center transition-all active:scale-95 ${btn.className}`}
                          >
                            <span className="text-xs font-bold font-fa">{btn.labelFa}</span>
                            <span
                              dir="ltr"
                              className="mt-1 text-[11px] font-mono tabular-nums opacity-85"
                            >
                              {formatIntervalPreview(currentSrs, btn.rating)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRevealed(true)}
                    dir="rtl"
                    className="w-full min-h-[50px] px-5 rounded-2xl bg-[#0F5C4D] hover:bg-[#0B483C] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold font-fa transition-all active:scale-[0.99]"
                  >
                    نمایش پاسخ و معانی
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB B: MINI-STORIES */}
      {subTab === 'stories' && (
        <div className="space-y-4">
          <p dir="rtl" className="text-xs text-[#636B73] dark:text-[#98A2AC] leading-6 font-fa">
            روی کلمات برجسته‌شده در هر مکالمه بزنید تا کارت عمیق همان لغت بلافاصله باز شود.
          </p>

          {stories.length === 0 ? (
            <div
              dir="rtl"
              className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] p-8 text-center text-sm text-[#636B73] dark:text-[#98A2AC] font-fa"
            >
              هنوز مینی‌داستانی در کاتالوگ موجود نیست.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {stories.map((story) => {
                const targetWords = story.targetWordIds
                  .map((id) => wordById.get(id))
                  .filter((w): w is WordEntry => Boolean(w));
                const showFa = Boolean(showStoryPersian[story.id]);

                return (
                  <article
                    key={story.id}
                    className="rounded-2xl bg-white dark:bg-[#14191D] border border-[#E5E0D5] dark:border-[#232B32] lexi-surface flex flex-col justify-between overflow-hidden"
                  >
                    <div>
                      {/* Story Header */}
                      <div className="p-5 border-b border-[#EFECE4] dark:border-[#1E252B] flex items-start justify-between gap-3">
                        <div dir="ltr" className="min-w-0">
                          <div className="text-xs font-medium text-[#6B727A] dark:text-[#8E98A2] flex items-center gap-1.5">
                            <span>{story.genre}</span>
                            <span aria-hidden="true" className="opacity-50">
                              ·
                            </span>
                            <span className="font-mono font-semibold text-[#0F5C4D] dark:text-emerald-400">
                              {story.cefr}
                            </span>
                          </div>
                          <h2 className="mt-1 font-display text-xl font-semibold text-[#14171A] dark:text-white leading-snug">
                            {story.title}
                          </h2>
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleStoryTranslation(story.id)}
                          aria-label={
                            showFa
                              ? `مخفی کردن ترجمه فارسی داستان ${story.title}`
                              : `نمایش ترجمه فارسی داستان ${story.title}`
                          }
                          dir="rtl"
                          className="min-h-[38px] px-3 rounded-xl bg-[#F3F0E8] dark:bg-[#1C2329] text-[#2A3036] dark:text-[#D9E0E6] text-xs font-semibold font-fa inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap hover:bg-[#E8E4DA] dark:hover:bg-[#252E36] transition-colors"
                        >
                          {showFa ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{showFa ? 'مخفی فارسی' : 'ترجمه فارسی'}</span>
                        </button>
                      </div>

                      {/* Dialogue Script */}
                      <div className="divide-y divide-[#F1EEE7] dark:divide-[#1E252B] px-5">
                        {story.lines.map((line, idx) => {
                          const segments = tokenizeStoryLine(line.en, targetWords);
                          return (
                            <div key={idx} className="py-4 space-y-2">
                              <div dir="ltr" className="flex items-start justify-between gap-2.5">
                                <div className="space-y-1 flex-1">
                                  <div className="text-[11px] font-semibold text-[#6B727A] dark:text-[#8E98A2] font-en">
                                    {line.speaker}
                                  </div>
                                  <p className="text-[14.5px] leading-relaxed text-[#1E2429] dark:text-[#E2E7EC] font-en">
                                    {segments.map((seg, sIdx) =>
                                      seg.wordEntry ? (
                                        <button
                                          key={sIdx}
                                          type="button"
                                          onClick={() => onInspectWord(seg.wordEntry!)}
                                          className="inline px-1.5 py-0.5 -mx-0.5 rounded-md bg-[#0F5C4D]/10 dark:bg-emerald-500/18 text-[#0B483C] dark:text-emerald-300 font-semibold underline decoration-[#0F5C4D]/50 dark:decoration-emerald-400/60 decoration-2 underline-offset-2 hover:bg-[#0F5C4D]/18 dark:hover:bg-emerald-500/28 transition-colors cursor-pointer"
                                        >
                                          {seg.text}
                                        </button>
                                      ) : (
                                        <span key={sIdx}>{seg.text}</span>
                                      )
                                    )}
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => speakEnglish(line.en, 'en-US')}
                                  aria-label={`پخش دیالوگ ${line.speaker}`}
                                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#7D858D] hover:text-[#0F5C4D] dark:hover:text-emerald-400 hover:bg-[#F3F0E8] dark:hover:bg-[#1C2329] transition-colors shrink-0 mt-3"
                                >
                                  <Volume2 className="w-4 h-4" />
                                </button>
                              </div>

                              {showFa && (
                                <p
                                  dir="rtl"
                                  className="text-xs leading-6 text-[#5A626A] dark:text-[#98A2AC] font-fa"
                                >
                                  {line.fa}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Target Words Footer */}
                    <div
                      dir="ltr"
                      className="px-5 py-3.5 bg-[#FAF8F4] dark:bg-[#181F25] border-t border-[#EFECE4] dark:border-[#1E252B] flex items-center flex-wrap gap-2.5"
                    >
                      <span className="text-[11px] font-medium text-[#6B727A] dark:text-[#8E98A2]">
                        Target words:
                      </span>
                      {targetWords.map((tw) => (
                        <button
                          key={tw.id}
                          type="button"
                          onClick={() => onInspectWord(tw)}
                          className="text-xs font-semibold text-[#0F5C4D] dark:text-emerald-400 hover:underline font-en"
                        >
                          {tw.word}
                        </button>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
