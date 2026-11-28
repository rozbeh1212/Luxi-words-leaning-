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
      'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 border-rose-200 dark:border-rose-900/70 text-rose-800 dark:text-rose-300',
  },
  {
    rating: 'hard',
    labelFa: 'سخت',
    className:
      'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 border-amber-200 dark:border-amber-900/70 text-amber-800 dark:text-amber-300',
  },
  {
    rating: 'good',
    labelFa: 'خوب',
    className:
      'bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/45 dark:hover:bg-indigo-950/80 border-indigo-200 dark:border-indigo-900/70 text-indigo-800 dark:text-indigo-300',
  },
  {
    rating: 'easy',
    labelFa: 'آسان',
    className:
      'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/70 border-emerald-200 dark:border-emerald-900/70 text-emerald-800 dark:text-emerald-300',
  },
];

export function PracticeTab({
  focusedWordId,
  onClearFocusedWord,
  onInspectWord,
}: PracticeTabProps) {
  const {
    words,
    stories,
    wordById,
    aiCritiqueEnabled,
    getRecord,
    getDueWords,
    getWordsByStatus,
    handleReviewWord,
    handleAddPersonalSentence,
    handleStartLearning,
  } = useProgress();

  const [subTab, setSubTab] = useState<PracticeSubTab>('srs');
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

  // Switch to SRS subtab when arriving via "Review Now" CTA
  useEffect(() => {
    if (focusedWordId) {
      setSubTab('srs');
      setRevealed(false);
      setArenaOpen(false);
      setArenaResult(null);
      setSentenceDraft('');
    }
  }, [focusedWordId]);

  // 30-second countdown timer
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

  const dueWords = getDueWords();
  const learningWords = getWordsByStatus('learning');
  const toLearnWords = getWordsByStatus('to_learn');

  // Build active SRS queue
  const reviewQueue = useMemo<WordEntry[]>(() => {
    if (focusedWordId) {
      const target = wordById.get(focusedWordId);
      if (target) {
        return [target, ...dueWords.filter((w) => w.id !== target.id)];
      }
    }
    if (dueWords.length > 0) return dueWords;
    if (practiceEarly) {
      const pool = learningWords.length > 0 ? learningWords : toLearnWords.length > 0 ? toLearnWords : words;
      return pool;
    }
    return [];
  }, [focusedWordId, wordById, dueWords, practiceEarly, learningWords, toLearnWords, words]);

  const currentWord = reviewQueue.length > 0 ? reviewQueue[cardCounter % reviewQueue.length] : null;
  const currentRecord = currentWord ? getRecord(currentWord.id) : undefined;
  const currentSrs = currentRecord?.srs ?? createDefaultSrs();

  // Rotate cleanly between Context Cloze and Audio/Meaning Recall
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
    <div className="px-4 pt-4 pb-6 space-y-4">
      {/* Sub-tab Segmented Control */}
      <div
        role="tablist"
        aria-label="بخش‌های تمرین"
        dir="rtl"
        className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/90"
      >
        <button
          role="tab"
          type="button"
          aria-selected={subTab === 'srs'}
          onClick={() => setSubTab('srs')}
          className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold font-fa transition-all flex items-center justify-center gap-1.5 ${
            subTab === 'srs'
              ? 'bg-white dark:bg-[#131A26] text-indigo-700 dark:text-indigo-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <span>مرور فعال</span>
          {dueWords.length > 0 && (
            <span className="font-mono text-[11px] tabular-nums opacity-80">
              ({toPersianDigits(dueWords.length)})
            </span>
          )}
        </button>

        <button
          role="tab"
          type="button"
          aria-selected={subTab === 'stories'}
          onClick={() => setSubTab('stories')}
          className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold font-fa transition-all flex items-center justify-center gap-1.5 ${
            subTab === 'stories'
              ? 'bg-white dark:bg-[#131A26] text-indigo-700 dark:text-indigo-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <BookOpenText className="w-3.5 h-3.5" />
          <span>مینی‌داستان‌ها</span>
        </button>
      </div>

      {/* SUB-TAB A: SRS REVIEW */}
      {subTab === 'srs' && (
        <div className="space-y-4">
          {statusNotice && (
            <div
              dir="rtl"
              role="status"
              className="rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900/60 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200 font-fa leading-6"
            >
              {statusNotice}
            </div>
          )}

          {!currentWord || !activeSense ? (
            /* Clean Empty Queue State with Practice Early CTA */
            <div
              dir="rtl"
              className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 p-6 text-center space-y-4"
            >
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                <Check className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-white font-fa">
                  صف مرور امروز خالی است
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-6 font-fa">
                  {learningWords.length > 0
                    ? `همه‌ی ${toPersianDigits(learningWords.length)} لغت فعال شما برای مرورهای آینده زمان‌بندی شده‌اند.`
                    : 'هنوز لغتی در چرخه‌ی یادگیری فعال ندارید. می‌توانید همین الان تمرین زودهنگام را شروع کنید.'}
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-1">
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
                  className="w-full min-h-[46px] px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-sm font-semibold font-fa flex items-center justify-center gap-2 transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>تمرین زودهنگام</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('stories')}
                  className="w-full min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold font-fa hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  خواندن مینی‌داستان‌های کاربردی
                </button>
              </div>
            </div>
          ) : (
            /* Active Recall Card */
            <div className="space-y-3.5">
              {/* Queue Metadata */}
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400" dir="rtl">
                <span className="font-fa">
                  {promptMode === 'cloze' ? 'تمرین جای‌خالی در جمله' : 'تمرین شنیداری و معنایی'}
                </span>
                <span className="font-fa tabular-nums">
                  {dueWords.length > 0
                    ? `${toPersianDigits(dueWords.length)} لغت آماده‌ی مرور`
                    : 'حالت تمرین زودهنگام'}
                </span>
              </div>

              {/* Flashcard Body */}
              <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 p-5 space-y-5">
                {promptMode === 'cloze' && clozeExample ? (
                  <div className="space-y-4">
                    <div
                      dir="ltr"
                      className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400"
                    >
                      <span className="capitalize font-medium">
                        {activeSense.partOfSpeech} · {activeSense.cefr}
                      </span>
                      <span className="font-mono">Context Cloze</span>
                    </div>

                    <p
                      dir="ltr"
                      className="text-lg font-medium leading-relaxed text-slate-900 dark:text-white font-en"
                    >
                      {revealed
                        ? clozeExample.en
                        : buildClozeSentence(clozeExample.en, currentWord.word)}
                    </p>

                    <p
                      dir="rtl"
                      className="text-sm leading-7 text-slate-600 dark:text-slate-300 font-fa pt-3 border-t border-slate-100 dark:border-slate-800"
                    >
                      {clozeExample.fa}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-center py-2">
                    <div
                      dir="ltr"
                      className="text-xs font-medium text-slate-500 dark:text-slate-400 capitalize"
                    >
                      {activeSense.partOfSpeech} · {activeSense.cefr} · Audio Recall
                    </div>

                    <button
                      type="button"
                      onClick={() => speakEnglish(currentWord.word, 'en-US')}
                      aria-label="پخش صوت کلمه‌ی تمرینی"
                      className="mx-auto w-16 h-16 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 flex items-center justify-center hover:bg-indigo-100 dark:hover:bg-indigo-950 transition-colors"
                    >
                      <Volume2 className="w-7 h-7" />
                    </button>

                    <div dir="ltr" className="space-y-1">
                      <div className="text-base font-mono text-slate-700 dark:text-slate-200">
                        {currentWord.phonetics.us}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-fa" dir="rtl">
                        گوش دهید و معنای دقیق و کاربرد کلمه را به یاد بیاورید
                      </p>
                    </div>
                  </div>
                )}

                {/* Revealed Answer Section */}
                {revealed ? (
                  <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-4">
                    <div dir="ltr" className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="text-2xl font-bold text-slate-900 dark:text-white font-en">
                          {currentWord.word}
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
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
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 transition-colors shrink-0"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectWord(currentWord)}
                          aria-label={`باز کردن کارت کامل ${currentWord.word}`}
                          dir="rtl"
                          className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold font-fa flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                        >
                          <span>کارت کامل</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                    </div>

                    <div
                      dir="rtl"
                      className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3.5 space-y-1.5"
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-white font-fa">
                        {activeSense.persianLivingMeaning}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 font-fa">
                        تحت‌اللفظی: {activeSense.persianLiteralMeaning}
                      </div>
                      <p
                        dir="ltr"
                        className="pt-1.5 text-xs text-slate-600 dark:text-slate-300 font-en"
                      >
                        {activeSense.englishDefinition}
                      </p>
                    </div>

                    {/* Collapsible 30-Second Sentence Arena */}
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={arenaOpen}
                        onClick={() => setArenaOpen((o) => !o)}
                        dir="rtl"
                        className="w-full min-h-[44px] px-3.5 py-2.5 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-2 text-right"
                      >
                        <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                          <PenLine className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                          <span className="text-xs font-semibold font-fa">
                            آرنا جمله‌سازی ۳۰ ثانیه‌ای
                          </span>
                        </div>
                        {arenaOpen ? (
                          <ChevronUp className="w-4 h-4 text-slate-500" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-500" />
                        )}
                      </button>

                      {arenaOpen && (
                        <div className="p-3.5 space-y-3 bg-white dark:bg-[#131A26] border-t border-slate-200/70 dark:border-slate-800">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              <Timer className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                              <span>00:{String(timerSeconds).padStart(2, '0')}</span>
                            </div>
                            <div className="flex items-center gap-1.5" dir="rtl">
                              <button
                                type="button"
                                onClick={() => {
                                  if (timerSeconds === 0) setTimerSeconds(30);
                                  setTimerRunning((r) => !r);
                                }}
                                className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium font-fa text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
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
                                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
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
                            className="w-full rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 font-en focus:outline-none focus:border-indigo-500 resize-none"
                          />

                          <div className="flex items-center justify-between gap-2" dir="rtl">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-fa">
                              {aiCritiqueEnabled
                                ? 'ذخیره محلی + بازخورد هوشمند فارسی'
                                : 'حالت آفلاین (ذخیره روی کارت لغت)'}
                            </span>
                            <button
                              type="button"
                              disabled={arenaSubmitting || sentenceDraft.trim().length < 3}
                              onClick={onSubmitArenaSentence}
                              className="min-h-[38px] px-3.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-45 dark:bg-indigo-600 text-white text-xs font-semibold font-fa flex items-center gap-1.5 transition-colors"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{arenaSubmitting ? 'در حال بررسی...' : 'ثبت جمله'}</span>
                            </button>
                          </div>

                          {arenaResult && (
                            <div
                              dir="rtl"
                              className="rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60 p-3 space-y-1 text-xs leading-6 font-fa"
                            >
                              {arenaResult.feedback && (
                                <p className="text-slate-800 dark:text-slate-100 whitespace-pre-line">
                                  {arenaResult.feedback}
                                </p>
                              )}
                              {arenaResult.note && (
                                <p className="text-indigo-800 dark:text-indigo-300">
                                  {arenaResult.note}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* 4 SM-2 Rating Buttons */}
                    <div className="space-y-2 pt-1">
                      <div
                        dir="rtl"
                        className="text-center text-[11px] font-medium text-slate-500 dark:text-slate-400 font-fa"
                      >
                        چقدر راحت به یاد آوردید؟
                      </div>
                      <div className="grid grid-cols-4 gap-2" dir="rtl">
                        {RATING_BUTTONS.map((btn) => (
                          <button
                            key={btn.rating}
                            type="button"
                            onClick={() => onRateCard(btn.rating)}
                            className={`min-h-[54px] px-1.5 py-2 rounded-xl border flex flex-col items-center justify-center transition-colors ${btn.className}`}
                          >
                            <span className="text-xs font-bold font-fa">{btn.labelFa}</span>
                            <span
                              dir="ltr"
                              className="mt-0.5 text-[11px] font-mono tabular-nums opacity-85"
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
                    className="w-full min-h-[48px] px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-sm font-semibold font-fa transition-colors"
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
          <p dir="rtl" className="text-xs text-slate-500 dark:text-slate-400 leading-6 font-fa">
            روی کلمات برجسته‌شده در هر مکالمه بزنید تا کارت عمیق همان لغت بلافاصله باز شود.
          </p>

          {stories.length === 0 ? (
            <div
              dir="rtl"
              className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 p-6 text-center text-sm text-slate-500 dark:text-slate-400 font-fa"
            >
              هنوز مینی‌داستانی در کاتالوگ موجود نیست.
            </div>
          ) : (
            stories.map((story) => {
              const targetWords = story.targetWordIds
                .map((id) => wordById.get(id))
                .filter((w): w is WordEntry => Boolean(w));
              const showFa = Boolean(showStoryPersian[story.id]);

              return (
                <article
                  key={story.id}
                  className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200/80 dark:border-slate-800 overflow-hidden"
                >
                  {/* Story Header */}
                  <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
                    <div dir="ltr" className="min-w-0">
                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <span>{story.genre}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                          {story.cefr}
                        </span>
                      </div>
                      <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white font-en">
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
                      className="min-h-[38px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium font-fa flex items-center gap-1.5 shrink-0 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                    >
                      {showFa ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{showFa ? 'مخفی فارسی' : 'ترجمه فارسی'}</span>
                    </button>
                  </div>

                  {/* Dialogue Lines */}
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80 px-4">
                    {story.lines.map((line, idx) => {
                      const segments = tokenizeStoryLine(line.en, targetWords);
                      return (
                        <div key={idx} className="py-3.5 space-y-1.5">
                          <div dir="ltr" className="flex items-start justify-between gap-2">
                            <div className="space-y-1 flex-1">
                              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 font-en">
                                {line.speaker}
                              </div>
                              <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100 font-en">
                                {segments.map((seg, sIdx) =>
                                  seg.wordEntry ? (
                                    <button
                                      key={sIdx}
                                      type="button"
                                      onClick={() => onInspectWord(seg.wordEntry!)}
                                      className="inline px-1 py-0.5 -mx-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-300 font-semibold underline decoration-indigo-400/70 decoration-2 underline-offset-2 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 transition-colors cursor-pointer"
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
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 mt-3"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                          </div>

                          {showFa && (
                            <p
                              dir="rtl"
                              className="text-xs leading-6 text-slate-600 dark:text-slate-400 font-fa"
                            >
                              {line.fa}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Target Words Footer */}
                  <div
                    dir="ltr"
                    className="px-4 py-3 bg-slate-50/70 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 flex items-center flex-wrap gap-2"
                  >
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Target words:
                    </span>
                    {targetWords.map((tw) => (
                      <button
                        key={tw.id}
                        type="button"
                        onClick={() => onInspectWord(tw)}
                        className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                      >
                        {tw.word}
                      </button>
                    ))}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
