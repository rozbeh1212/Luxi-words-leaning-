import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import wordsSeed from '../data/words.json';
import storiesSeed from '../data/stories.json';
import type { WordEntry } from '../types/schema';
import {
  AGAIN_DELAY_MS,
  DAY_MS,
  buildClozeSentence,
  createEmptyStats,
  evaluateUserMilestones,
  formatIntervalPreview,
  formatNextReviewCountdown,
  getEffectiveStatus,
  isWordDue,
  markAlreadyKnown,
  markToLearn,
  processSrsReview,
  recordActivityInStats,
  setWordStatus,
  startLearning,
  tokenizeStoryLine,
} from './progressEngine';
import {
  deepMergeById,
  generateStoriesTemplate,
  generateWordsTemplate,
  ingestSmartContent,
  mergeById,
  mergeStories,
  mergeWords,
  repairJson,
  repairTruncatedJson,
  validateBackupSnapshot,
  validateStoriesPack,
  validateWordsPack,
} from './storageAdapter';

test('seed catalogs pass strict schema validation and enforce exact seed counts', () => {
  const wordsCheck = validateWordsPack(wordsSeed);
  assert.equal(wordsCheck.ok, true, wordsCheck.error);
  assert.equal(wordsSeed.length, 3);

  const storiesCheck = validateStoriesPack(storiesSeed);
  assert.equal(storiesCheck.ok, true, storiesCheck.error);
  assert.equal(storiesSeed.length, 2);

  // Verify templates are also valid
  assert.equal(validateWordsPack(generateWordsTemplate()).ok, true);
  assert.equal(validateStoriesPack(generateStoriesTemplate()).ok, true);
});

test('unseen words are derived at runtime without persisted records', () => {
  assert.equal(getEffectiveStatus(undefined), 'unseen');
  assert.equal(getEffectiveStatus(null), 'unseen');
  assert.equal(isWordDue(undefined), false);
});

test('4-state transitions: unseen -> to_learn -> learning -> mastered & manual reset', () => {
  const t0 = 1_700_000_000_000;

  const toLearn = markToLearn('w_address', undefined, t0);
  assert.equal(toLearn.status, 'to_learn');
  assert.equal(toLearn.srs.nextReviewAt, null);
  assert.equal(isWordDue(toLearn, t0), false);

  const learning = startLearning('w_address', toLearn, t0);
  assert.equal(learning.status, 'learning');
  assert.equal(learning.srs.repetitions, 0);
  assert.equal(learning.srs.nextReviewAt, t0);
  assert.equal(isWordDue(learning, t0), true);

  const known = markAlreadyKnown('w_sensible', undefined, t0);
  assert.equal(known.status, 'mastered');
  assert.equal(known.masteredSource, 'already_known');

  const manualMaster = setWordStatus('w_address', 'mastered', learning, t0);
  assert.equal(manualMaster?.status, 'mastered');
  assert.equal(manualMaster?.masteredSource, 'manual');

  const resetToUnseen = setWordStatus('w_address', 'unseen', manualMaster ?? undefined, t0);
  assert.equal(resetToUnseen, null);
});

test('SM-2 progression auto-graduates at repetitions >= 4 and intervalDays >= 21', () => {
  const t0 = 1_700_000_000_000;
  let rec = startLearning('w_subtle', undefined, t0);

  // Preview checks on initial learning card
  assert.equal(formatIntervalPreview(rec.srs, 'again'), '10m');
  assert.equal(formatIntervalPreview(rec.srs, 'hard'), '12h');
  assert.equal(formatIntervalPreview(rec.srs, 'good'), '1d');
  assert.equal(formatIntervalPreview(rec.srs, 'easy'), '4d');

  // Review 1 (Good): 1d, rep 1
  let step = processSrsReview('w_subtle', rec, 'good', t0);
  rec = step.record;
  assert.equal(rec.srs.repetitions, 1);
  assert.equal(rec.srs.intervalDays, 1);
  assert.equal(rec.status, 'learning');
  assert.equal(step.graduated, false);

  // Review 2 (Good): 6d, rep 2
  step = processSrsReview('w_subtle', rec, 'good', t0 + DAY_MS);
  rec = step.record;
  assert.equal(rec.srs.repetitions, 2);
  assert.equal(rec.srs.intervalDays, 6);
  assert.equal(rec.status, 'learning');

  // Review 3 (Good): 15d, rep 3
  step = processSrsReview('w_subtle', rec, 'good', t0 + 7 * DAY_MS);
  rec = step.record;
  assert.equal(rec.srs.repetitions, 3);
  assert.equal(rec.srs.intervalDays, 15);
  assert.equal(rec.status, 'learning');

  // Review 4 (Good): 38d, rep 4 -> Auto-graduates!
  step = processSrsReview('w_subtle', rec, 'good', t0 + 22 * DAY_MS);
  rec = step.record;
  assert.equal(rec.srs.repetitions, 4);
  assert.ok(rec.srs.intervalDays >= 21);
  assert.equal(rec.status, 'mastered');
  assert.equal(rec.masteredSource, 'srs_graduated');
  assert.equal(step.graduated, true);
});

test('Relapse rule: rating Again on a mastered word demotes back to learning with +10m delay', () => {
  const t0 = 1_700_000_000_000;
  const mastered = markAlreadyKnown('w_address', undefined, t0);
  const { record, relapsed } = processSrsReview('w_address', mastered, 'again', t0);

  assert.equal(relapsed, true);
  assert.equal(record.status, 'learning');
  assert.equal(record.masteredSource, null);
  assert.equal(record.srs.lapses, 1);
  assert.equal(record.srs.repetitions, 0);
  assert.equal(record.srs.intervalDays, 0);
  assert.equal(record.srs.nextReviewAt, t0 + AGAIN_DELAY_MS);
  assert.ok(record.srs.easeFactor >= 1.3);
});

test('easeFactor never drops below 1.3 floor after repeated lapses', () => {
  const t0 = 1_700_000_000_000;
  let rec = startLearning('w_sensible', undefined, t0);
  for (let i = 0; i < 12; i++) {
    rec = processSrsReview('w_sensible', rec, 'again', t0 + i * 1000).record;
  }
  assert.equal(rec.srs.easeFactor, 1.3);
  assert.equal(rec.srs.lapses, 12);
});

test('daily streak increments across consecutive days and resets after gaps', () => {
  const day1 = new Date('2026-11-25T10:00:00Z').getTime();
  const day2 = new Date('2026-11-26T10:00:00Z').getTime();
  const day5 = new Date('2026-11-29T10:00:00Z').getTime();

  let stats = createEmptyStats();
  stats = recordActivityInStats(stats, 'review', day1);
  assert.equal(stats.dailyStreak, 1);
  assert.equal(stats.totalReviewsCompleted, 1);

  stats = recordActivityInStats(stats, 'review', day1 + 1000);
  assert.equal(stats.dailyStreak, 1);
  assert.equal(stats.totalReviewsCompleted, 2);

  stats = recordActivityInStats(stats, 'review', day2);
  assert.equal(stats.dailyStreak, 2);

  stats = recordActivityInStats(stats, 'review', day5);
  assert.equal(stats.dailyStreak, 1);
});

test('countdown formatter, cloze builder, story highlighter, and validation helpers work accurately', () => {
  const t0 = 1_700_000_000_000;
  const dueRec = startLearning('w_subtle', undefined, t0);
  assert.equal(formatNextReviewCountdown(dueRec, t0), 'آماده‌ی مرور');

  const futureRec = processSrsReview('w_subtle', dueRec, 'easy', t0).record;
  assert.ok(formatNextReviewCountdown(futureRec, t0).includes('روز دیگر'));

  const cloze = buildClozeSentence('We need to address the delay directly.', 'address');
  assert.equal(cloze, 'We need to ______ the delay directly.');

  const segments = tokenizeStoryLine(
    'Notice the subtle smell on the address label?',
    wordsSeed as WordEntry[]
  );
  const matchedIds = segments.filter((s) => s.wordEntry).map((s) => s.wordEntry?.id);
  assert.deepEqual(matchedIds, ['w_subtle', 'w_address']);

  // Schema validator rejects malformed packs
  assert.equal(validateWordsPack([]).ok, false);
  assert.equal(validateWordsPack([{ id: 'x' }]).ok, false);
  assert.equal(validateStoriesPack([{ id: 's1' }]).ok, false);
  assert.equal(validateBackupSnapshot({ version: 99 }).ok, false);

  const merged = mergeById([{ id: 'a', v: 1 }], [{ id: 'a', v: 2 }, { id: 'b', v: 3 }]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((x) => x.id === 'a')?.v, 2);
});

test('smart ingest unwraps AI Studio {"response":"[...]"} payload, derives missing overallCefr, auto-classifies words vs stories, and rejects duplicates', () => {
  const existingWords = wordsSeed as WordEntry[];
  const existingStories = storiesSeed as typeof storiesSeed;

  // Exact stringified {"response": "[...]"} format without overallCefr
  const aiStudioPayload = JSON.stringify({
    response: JSON.stringify([
      {
        id: 'w_negotiate',
        word: 'negotiate',
        frequencyRank: 2150,
        phonetics: { us: '/nɪˈɡoʊʃieɪt/', uk: '/nɪˈɡəʊʃieɪt/', syllables: 'ne·go·ti·ate' },
        senses: [
          {
            senseId: 'w_negotiate_s1',
            partOfSpeech: 'verb',
            cefr: 'B2',
            register: 'neutral',
            englishDefinition: 'To formally discuss something to reach an agreement.',
            persianLivingMeaning: 'مذاکره کردن',
            persianLiteralMeaning: 'معامله کردن',
            grammarPattern: 'negotiate (sth) with sb',
            collocations: ['negotiate a deal'],
            nuanceComparison: 'از bargain رسمی‌تر است.',
            examples: [{ en: 'They negotiated a deal.', fa: 'آن‌ها روی یک معامله مذاکره کردند.' }],
          },
        ],
        persianTraps: { pronunciationTrap: 'بخش ti صدای ش می‌دهد.', meaningTrap: null },
        etymology: { origin: 'از لاتین negotiari', persianCognate: null, wordFamily: ['negotiation'] },
      },
      // Duplicate of existing seed word ("address") with a DIFFERENT id -> must still be rejected!
      {
        id: 'w_address_dup',
        word: 'Address',
        frequencyRank: 412,
        senses: [
          {
            senseId: 'dup_s1',
            partOfSpeech: 'noun',
            cefr: 'A1',
            englishDefinition: 'Street details',
            persianLivingMeaning: 'نشانی',
            examples: [],
          },
        ],
      },
    ]),
  });

  const firstPass = ingestSmartContent(aiStudioPayload, existingWords, existingStories as never);
  assert.equal(firstPass.ok, true);
  assert.equal(firstPass.addedWords.length, 1);
  assert.equal(firstPass.addedWords[0].word, 'negotiate');
  assert.equal(firstPass.addedWords[0].overallCefr, 'B2'); // Auto-derived from senses[0].cefr
  assert.equal(firstPass.skippedDuplicateWords.length, 1);
  assert.equal(firstPass.mergedWords.length, existingWords.length + 1);

  // Importing the exact same payload a second time skips ALL duplicates
  const secondPass = ingestSmartContent(
    aiStudioPayload,
    firstPass.mergedWords,
    firstPass.mergedStories
  );
  assert.equal(secondPass.ok, true);
  assert.equal(secondPass.addedWords.length, 0);
  assert.equal(secondPass.skippedDuplicateWords.length, 2);
  assert.equal(secondPass.mergedWords.length, existingWords.length + 1);

  // Mixed object containing BOTH words and stories + markdown fences
  const mixedPayload =
    '```json\n' +
    JSON.stringify({
      words: [],
      stories: [
        {
          id: 's_negotiation_01',
          title: 'The Salary Talk',
          genre: 'Workplace Banter',
          cefr: 'B2',
          targetWordIds: ['w_negotiate'],
          lines: [
            {
              speaker: 'Mina',
              en: 'Did you negotiate the contract terms today?',
              fa: 'امروز سر شرایط قرارداد مذاکره کردی؟',
            },
          ],
        },
        // Duplicate existing story title
        {
          id: 's_noir_copy',
          title: 'The Rain-Soaked Envelope',
          cefr: 'B2',
          targetWordIds: ['w_address'],
          lines: [{ speaker: 'A', en: 'Line', fa: 'خط' }],
        },
      ],
    }) +
    '\n```';

  const mixedPass = ingestSmartContent(
    mixedPayload,
    firstPass.mergedWords,
    firstPass.mergedStories
  );
  assert.equal(mixedPass.ok, true);
  assert.equal(mixedPass.addedStories.length, 1);
  assert.equal(mixedPass.addedStories[0].title, 'The Salary Talk');
  assert.equal(mixedPass.skippedDuplicateStories.length, 1);
  assert.equal(mixedPass.mergedStories.length, existingStories.length + 1);
});

test('truncated JSON auto-repair recovers all 7 complete words from real uploaded file words_a711b6aa.json and drops cut-off 8th word', () => {
  const fixturePath = path.resolve(process.cwd(), 'public/assets/aistudio/words_a711b6aa.json');
  const rawTruncated = fs.readFileSync(fixturePath, 'utf-8');
  const existingWords = wordsSeed as WordEntry[];
  const existingStories = storiesSeed as typeof storiesSeed;

  const result = ingestSmartContent(rawTruncated, existingWords, existingStories as never);
  assert.equal(result.ok, true, result.error);
  assert.equal(result.repairedTruncatedJson, true);
  assert.equal(result.droppedIncompleteTail, true);
  assert.equal(result.addedWords.length, 7);
  assert.deepEqual(
    result.addedWords.map((w) => w.word),
    ['negotiate', 'delegate', 'overwhelm', 'postpone', 'clarify', 'adapt', 'compromise']
  );
  // Truncated 8th word ("deadline") must be cleanly dropped
  assert.equal(
    result.addedWords.some((w) => w.id === 'w_deadline' || w.word === 'deadline'),
    false
  );
  assert.equal(result.mergedWords.length, existingWords.length + 7);
});

test('truncated JSON auto-repair handles mid-stream AI Studio envelopes, inner-truncated responses, unclosed fences, single truncated objects, and invalid input', () => {
  const existingWords = wordsSeed as WordEntry[];
  const existingStories = storiesSeed as typeof storiesSeed;

  const validWordObj = {
    id: 'w_resilient',
    word: 'resilient',
    frequencyRank: 3400,
    overallCefr: 'B2',
    phonetics: { us: '/rɪˈzɪl.jənt/', uk: '/rɪˈzɪl.i.ənt/', syllables: 're·sil·ient' },
    senses: [
      {
        senseId: 'w_resilient_s1',
        partOfSpeech: 'adjective',
        cefr: 'B2',
        register: 'neutral',
        englishDefinition: 'Able to recover quickly from difficulties.',
        persianLivingMeaning: 'تاب‌آور، انعطاف‌پذیر در برابر سختی',
        examples: [{ en: 'She stayed resilient after the setback.', fa: 'او پس از شکست تاب‌آور ماند.' }],
      },
    ],
  };

  // 1. Mid-stream truncated {"response":"[... with NO closing quote or brace
  const innerJson = `[${JSON.stringify(validWordObj)},{"id":"w_broken","word":"broken","senses":[{"senseId":"b1","englishDefinition":"cut off mid-str`;
  const escapedInner = innerJson.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const midStreamEnvelope = `{"response":"${escapedInner}`;

  const envRes = ingestSmartContent(midStreamEnvelope, existingWords, existingStories as never);
  assert.equal(envRes.ok, true, envRes.error);
  assert.equal(envRes.repairedTruncatedJson, true);
  assert.equal(envRes.droppedIncompleteTail, true);
  assert.equal(envRes.addedWords.length, 1);
  assert.equal(envRes.addedWords[0].word, 'resilient');

  // 2. Outer-valid {"response": "..."} where only the inner JSON string was cut off
  const outerValidTruncatedInner = JSON.stringify({ response: innerJson });
  const innerRes = ingestSmartContent(
    outerValidTruncatedInner,
    existingWords,
    existingStories as never
  );
  assert.equal(innerRes.ok, true, innerRes.error);
  assert.equal(innerRes.repairedTruncatedJson, true);
  assert.equal(innerRes.addedWords.length, 1);
  assert.equal(innerRes.addedWords[0].word, 'resilient');

  // 3. Unclosed markdown fence + trailing comma + cut-off tail
  const unclosedFence =
    '```json\n' +
    `[${JSON.stringify(validWordObj)}, {"id": "w_half", "word": "half", "senses": [{"senseId": "h1"`;
  const fenceRes = ingestSmartContent(unclosedFence, existingWords, existingStories as never);
  assert.equal(fenceRes.ok, true, fenceRes.error);
  assert.equal(fenceRes.repairedTruncatedJson, true);
  assert.equal(fenceRes.addedWords.length, 1);

  // 4. Single truncated WordEntry object (not inside an array) cut off in etymology
  const singleTruncatedWord =
    '{"id":"w_solo","word":"pragmatic","frequencyRank":4200,"senses":[{"senseId":"s1","partOfSpeech":"adjective","cefr":"C1","englishDefinition":"Dealing with things sensibly and realistically.","persianLivingMeaning":"عمل‌گرا، واقع‌بین","examples":[{"en":"A pragmatic approach works best.","fa":"رویکرد عمل‌گرایانه بهترین نتیجه را دارد."}]}],"etymology":{"origin":"از یونانی pragma';
  const soloRes = ingestSmartContent(singleTruncatedWord, existingWords, existingStories as never);
  assert.equal(soloRes.ok, true, soloRes.error);
  assert.equal(soloRes.repairedTruncatedJson, true);
  assert.equal(soloRes.addedWords.length, 1);
  assert.equal(soloRes.addedWords[0].word, 'pragmatic');
  assert.equal(soloRes.addedWords[0].overallCefr, 'C1');

  // 5. Completely unrecoverable non-JSON text returns ok: false
  const garbageRes = ingestSmartContent('hello world not json', existingWords, existingStories as never);
  assert.equal(garbageRes.ok, false);
  assert.ok(garbageRes.error && garbageRes.error.length > 0);
});

test('repairTruncatedJson and deepMergeById prune broken trailing objects and deeply merge nested fields by unique id', () => {
  const brokenArray = '[{"id":"a","meta":{"x":1,"y":2}},{"id":"b","meta":{"x":9}},{"id":"c","meta":{"x":';
  const repaired = repairTruncatedJson(brokenArray);
  assert.equal(repaired.ok, true);
  assert.equal(repaired.repaired, true);
  assert.equal(repaired.prunedTrailingFragment, true);
  assert.equal(Array.isArray(repaired.data), true);
  assert.equal((repaired.data as unknown[]).length, 2);

  const merged = deepMergeById(
    [{ id: 'w_1', nested: { a: 'keep', b: 'old' } }],
    [{ id: 'w_1', nested: { a: '', b: 'new' } }, { id: 'w_2', nested: { a: 'fresh', b: 'ok' } }]
  );
  assert.equal(merged.length, 2);
  assert.deepEqual(merged[0], { id: 'w_1', nested: { a: 'keep', b: 'new' } });
  assert.deepEqual(merged[1], { id: 'w_2', nested: { a: 'fresh', b: 'ok' } });
});

test('mergeWords and mergeStories validate against schema, filter duplicate IDs, and deep-merge by id', () => {
  const existingWords = wordsSeed as WordEntry[];
  const existingStories = storiesSeed as typeof storiesSeed;
  const templateWord = generateWordsTemplate()[0];
  const templateStory = generateStoriesTemplate()[0];

  // Duplicate ID inside incoming batch + invalid partial entry + update to existing seed word
  const updatedAddress: WordEntry = {
    ...existingWords[0],
    etymology: {
      ...existingWords[0].etymology,
      origin: '', // Empty string should preserve existing origin during deep merge
      wordFamily: [...existingWords[0].etymology.wordFamily, 'addressee'],
    },
  };
  const malformedWord = { id: 'w_bad', word: 'broken' } as unknown as WordEntry;

  const mergedWords = mergeWords(
    [templateWord, { ...templateWord, id: templateWord.id.toUpperCase() }, updatedAddress, malformedWord],
    existingWords
  );
  // 3 existing + 1 new unique valid word (duplicate ID & malformed word filtered out)
  assert.equal(mergedWords.length, existingWords.length + 1);
  const mergedAddress = mergedWords.find((w) => w.id === existingWords[0].id);
  assert.ok(mergedAddress);
  assert.equal(mergedAddress.etymology.origin, existingWords[0].etymology.origin);
  assert.ok(mergedAddress.etymology.wordFamily.includes('addressee'));

  // Stories: valid + duplicate ID + malformed entry
  const malformedStory = { id: 's_bad', title: 'Incomplete' } as unknown as (typeof templateStory);
  const mergedStories = mergeStories(
    [templateStory, { ...templateStory, id: templateStory.id.toUpperCase() }, malformedStory],
    existingStories as never
  );
  assert.equal(mergedStories.length, existingStories.length + 1);
});

test('repairJson iteratively recovers valid JSON strings from truncated arrays/objects and returns null for garbage', () => {
  const truncatedArray = '[{"id":"a","v":1},{"id":"b","v":2},{"id":"c","v":"cut off mid-val';
  const repairedArrayStr = repairJson(truncatedArray);
  assert.ok(repairedArrayStr !== null);
  const parsedArray = JSON.parse(repairedArrayStr);
  assert.equal(Array.isArray(parsedArray), true);
  assert.equal(parsedArray.length, 2);
  assert.equal(parsedArray[1].id, 'b');

  // Truncated single object ending mid-property
  const truncatedObj = '{"id":"w_1","word":"calm","meta":{"rank":120},"tail":"incomp';
  const repairedObjStr = repairJson(truncatedObj);
  assert.ok(repairedObjStr !== null);
  const parsedObj = JSON.parse(repairedObjStr);
  assert.equal(parsedObj.id, 'w_1');
  assert.equal(parsedObj.meta.rank, 120);

  // Real truncated uploaded file words_a711b6aa.json
  const fixturePath = path.resolve(process.cwd(), 'public/assets/aistudio/words_a711b6aa.json');
  const rawTruncated = fs.readFileSync(fixturePath, 'utf-8');
  const repairedFixtureStr = repairJson(rawTruncated);
  assert.ok(repairedFixtureStr !== null);
  const parsedFixture = JSON.parse(repairedFixtureStr);
  assert.equal(Array.isArray(parsedFixture), true);
  assert.equal(parsedFixture.length, 7);

  // Completely invalid input returns null
  assert.equal(repairJson('not json at all'), null);
  assert.equal(repairJson('   '), null);
});

test('User Milestones track morning/night reviews, unlock Early Bird & Deep Diver accurately, and preserve counters in backups', () => {
  const words = wordsSeed as WordEntry[];

  // Fresh user has all 6 milestones locked with 0 progress
  const initialMilestones = evaluateUserMilestones(createEmptyStats(), {}, words);
  assert.equal(initialMilestones.length, 6);
  assert.equal(initialMilestones.every((m) => !m.unlocked), true);

  // Morning review (08:30 local) unlocks Early Bird, afternoon (15:00) increments neither, night (23:15) unlocks Night Owl
  const morningTs = new Date(2026, 10, 28, 8, 30, 0).getTime();
  const afternoonTs = new Date(2026, 10, 28, 15, 0, 0).getTime();
  const nightTs = new Date(2026, 10, 28, 23, 15, 0).getTime();

  let stats = createEmptyStats();
  stats = recordActivityInStats(stats, 'learn', morningTs);
  assert.equal(stats.morningReviewsCount, 0);

  stats = recordActivityInStats(stats, 'review', morningTs);
  assert.equal(stats.morningReviewsCount, 1);
  assert.equal(stats.nightReviewsCount, 0);

  stats = recordActivityInStats(stats, 'review', afternoonTs);
  assert.equal(stats.morningReviewsCount, 1);
  assert.equal(stats.nightReviewsCount, 0);

  stats = recordActivityInStats(stats, 'review', nightTs);
  assert.equal(stats.nightReviewsCount, 1);

  // Master all 3 seed words + add personal note & sentence
  const progress = {
    [words[0].id]: {
      ...markAlreadyKnown(words[0].id, undefined, morningTs),
      personalNote: 'Remember two meanings',
    },
    [words[1].id]: {
      ...markAlreadyKnown(words[1].id, undefined, morningTs),
      personalSentences: [{ text: 'That was a subtle hint.', createdAt: morningTs }],
    },
    [words[2].id]: markAlreadyKnown(words[2].id, undefined, morningTs),
  };

  const richStats = {
    ...stats,
    dailyStreak: 3,
    totalReviewsCompleted: 10,
  };

  const unlockedMilestones = evaluateUserMilestones(richStats, progress, words);
  const byId = new Map(unlockedMilestones.map((m) => [m.id, m]));

  assert.equal(byId.get('early_bird')?.unlocked, true);
  assert.equal(byId.get('deep_diver')?.unlocked, true);
  assert.equal(byId.get('deep_diver')?.current, 3);
  assert.equal(byId.get('steady_flame')?.unlocked, true);
  assert.equal(byId.get('memory_builder')?.unlocked, true);
  assert.equal(byId.get('context_crafter')?.unlocked, true);
  assert.equal(byId.get('night_owl')?.unlocked, true);

  // Legacy fallback: even without morningReviewsCount, a record's lastReviewedAt in morning unlocks Early Bird
  const legacyRec = processSrsReview(words[0].id, undefined, 'good', morningTs).record;
  const legacyMilestones = evaluateUserMilestones(
    { dailyStreak: 1, lastActiveDate: '2026-11-28', totalReviewsCompleted: 1, historyByDate: {} },
    { [words[0].id]: legacyRec },
    words
  );
  assert.equal(legacyMilestones.find((m) => m.id === 'early_bird')?.unlocked, true);
  assert.equal(legacyMilestones.find((m) => m.id === 'deep_diver')?.unlocked, false);

  // Backup validation preserves morningReviewsCount & nightReviewsCount
  const backupCheck = validateBackupSnapshot({
    version: 1,
    exportedAt: new Date(morningTs).toISOString(),
    userProgress: progress,
    userStats: richStats,
    customPacks: { words: null, stories: null },
  });
  assert.equal(backupCheck.ok, true);
  assert.equal(backupCheck.data?.userStats.morningReviewsCount, 1);
  assert.equal(backupCheck.data?.userStats.nightReviewsCount, 1);
});




