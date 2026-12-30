/**
 * Daily Talk content generator — pure-layer tests.
 * The generator is exercised through the exact .gs source that goes to Apps
 * Script; no network, Sheets or OpenAI call is made here.
 *
 * The lesson is the academy's five steps:
 *   1 words (3) -> 2 Korean sentences (3) -> 3 the same sentences in English
 *   word order -> 4 the same sentences in English -> 5 the structure the track
 *   uses: AAA (Answer/Add/Ask) for small talk, Message House
 *   (Conclusion/Reason/Detail/Suggestion) for business.
 */
const fs = require('fs');
const path = require('path');

const BUSINESS_SAMPLE = {
  topicEn: 'One More Day',
  topicKo: '하루 더 필요한 상황',
  snackEn: 'The final check found two bugs. Today you tell your team the launch needs one more day.',
  snackKo: '마지막 점검에서 오류 두 개가 나왔습니다. 오늘은 팀에 출시가 하루 더 필요하다고 말합니다.',
  words: [
    { en: 'one more day', ko: '하루 더' },
    { en: 'push the launch', ko: '출시를 미루다' },
    { en: 'keep you posted', ko: '계속 알려 주다' }
  ],
  sentences: [
    {
      ko: '우리는 출시에 하루가 더 필요합니다',
      order: [
        { role: '누가', text: '우리는' },
        { role: '한다', text: '필요합니다' },
        { role: '무엇을', text: '하루가 더' },
        { role: '어디서', text: '출시에' }
      ],
      en: 'We need one more day for the launch.'
    },
    {
      ko: '저는 출시를 금요일로 미룹니다',
      order: [
        { role: '누가', text: '저는' },
        { role: '한다', text: '미룹니다' },
        { role: '무엇을', text: '출시를' },
        { role: '언제', text: '금요일로' }
      ],
      en: 'I will push the launch to Friday.'
    },
    {
      ko: '제가 계속 상황을 알려 드리겠습니다',
      order: [
        { role: '누가', text: '제가' },
        { role: '한다', text: '알려 드리겠습니다' },
        { role: '무엇을', text: '상황을' },
        { role: '어떻게', text: '계속' }
      ],
      en: 'I will keep you posted.'
    }
  ],
  messageHouse: {
    pick: 1,
    conclusion: { en: 'We need one more day for the launch.', ko: '출시에 하루가 더 필요합니다.' },
    reason: { en: 'The final check found two bugs.', ko: '마지막 점검에서 오류 두 개가 나왔습니다.' },
    detail: { en: 'Both are on the payment screen.', ko: '둘 다 결제 화면에 있습니다.' },
    suggestion: { en: 'Could we push the launch to Friday?', ko: '출시를 금요일로 미룰 수 있을까요?' }
  }
};

/** The business card's step 5: a Top-Down Message House, 3 or 4 sentences. */
const BUSINESS_MESSAGE_HOUSE = {
  pick: 1,
  conclusion: { en: 'We need one more day for the launch.', ko: '출시에 하루가 더 필요합니다.' },
  reason: { en: 'The final check found two bugs.', ko: '마지막 점검에서 오류 두 개가 나왔습니다.' },
  detail: { en: 'Both are on the payment screen.', ko: '둘 다 결제 화면에 있습니다.' },
  suggestion: { en: 'Could we push the launch to Friday?', ko: '출시를 금요일로 미룰 수 있을까요?' }
};
const BUSINESS_SAMPLE_AA = Object.assign({}, BUSINESS_SAMPLE, {
  messageHouse: undefined,
  aaa: {
    pick: 1,
    answer: { en: 'We need one more day for the launch.', ko: '출시에 하루가 더 필요합니다.' },
    add: { en: 'The final check found two bugs.', ko: '마지막 점검에서 오류 두 개가 나왔습니다.' },
    ask: { en: 'Does Friday still work for you?', ko: '금요일도 괜찮으실까요?' }
  }
});

/** The same business card with the Suggestion left out (a 3-sentence message). */
const BUSINESS_MESSAGE_HOUSE_SHORT = Object.assign({}, BUSINESS_MESSAGE_HOUSE, {
  suggestion: { en: '', ko: '' }
});

/** The real news list the BUSINESS prompt is handed (numbered candidates). */
const NEWS_CANDIDATES = [
  {
    index: 1,
    title: '연준, 기준금리 3.75%로 동결…연내 추가 인하엔 신중',
    publisher: '매일경제',
    dateKey: '2026-11-21',
    url: 'https://www.mk.co.kr/news/economy/1',
    summary: '미 연방준비제도가 기준금리를 3.75%로 동결하고 물가 흐름을 더 지켜보겠다고 밝혔다.'
  },
  {
    index: 2,
    title: '원·달러 환율 1,380원대 마감…수출 기업 결제 부담',
    publisher: '연합뉴스',
    dateKey: '2026-11-21',
    url: 'https://www.yna.co.kr/view/2',
    summary: '원·달러 환율이 1,380원대에서 마감하며 수출 기업의 결제 부담이 커졌다.'
  }
];

/** A BUSINESS card: today's news + five keywords with two drills each. */
const NEWS_SAMPLE_KEYWORDS = [
  {
    en: 'hold rates steady',
    ko: '금리를 동결하다',
    usageKo: '연준이 기준금리를 그대로 두었다는 뜻으로 쓰였습니다.',
    drills: [
      { en: 'The Fed held rates steady at its November meeting.', ko: '연준은 11월 회의에서 금리를 동결했습니다.', highlight: 'held rates steady' },
      { en: "We're holding prices steady through the quarter.", ko: '우리는 이번 분기 동안 가격을 동결하고 있습니다.', highlight: 'holding prices steady' }
    ]
  },
  {
    en: 'signal a cut',
    ko: '인하 신호를 보내다',
    usageKo: '다음 회의에서 금리를 내릴 수 있다는 신호를 줬습니다.',
    drills: [
      { en: 'The Fed signaled a cut in December.', ko: '연준은 12월 인하 신호를 보냈습니다.', highlight: 'signaled a cut' },
      { en: 'The report signals a cut in our budget.', ko: '그 보고서는 예산 축소 신호를 보여 줍니다.', highlight: 'signals a cut' }
    ]
  },
  {
    en: 'inflation report',
    ko: '물가 보고서',
    usageKo: '금리 결정 전에 나온 물가 보고서가 근거로 언급되었습니다.',
    drills: [
      { en: 'The inflation report came out before the meeting.', ko: '물가 보고서는 회의 전에 나왔습니다.', highlight: 'inflation report' },
      { en: 'I read the inflation report on my commute.', ko: '출근길에 물가 보고서를 읽었습니다.', highlight: 'inflation report' }
    ]
  },
  {
    en: 'policy meeting',
    ko: '정책 회의',
    usageKo: '연준의 정책 회의 결과가 시장의 관심을 모았습니다.',
    drills: [
      { en: 'The policy meeting ended at two oclock.', ko: '정책 회의는 두 시에 끝났습니다.', highlight: 'policy meeting' },
      { en: 'Our policy meeting is on Thursday.', ko: '우리 정책 회의는 목요일에 있습니다.', highlight: 'policy meeting' }
    ]
  },
  {
    en: 'rate cut',
    ko: '금리 인하',
    usageKo: '연내 금리 인하 가능성이 낮아졌다는 해석이 나왔습니다.',
    drills: [
      { en: 'Investors expect one more rate cut this year.', ko: '투자자들은 올해 금리 인하가 한 번 더 있을 것으로 봅니다.', highlight: 'rate cut' },
      { en: 'A rate cut would help our loan.', ko: '금리 인하면 우리 대출에 도움이 됩니다.', highlight: 'rate cut' }
    ]
  }
];

const NEWS_SAMPLE = {
  topicEn: 'Rates On Hold',
  topicKo: '금리 동결',
  news: {
    headlineEn: 'Fed holds rates steady, signals one more cut',
    summaryKo: [
      '미 연방준비제도가 기준금리를 3.75%로 동결했습니다.',
      '물가가 목표치에 가까워졌지만 인하 시점은 더 지켜보겠다고 밝혔습니다.',
      '한국은행도 당분간 금리를 유지할 가능성이 커졌습니다.'
    ],
    sourceIndexes: [1]
  },
  keywords: NEWS_SAMPLE_KEYWORDS
};

/**
 * The 중급 LEVEL UP section every SMALL_TALK card carries (2026-11-30): the
 * same answer at OPIc length — three paragraphs, seven sentences, the tense
 * moving, a relative clause and a participle-like time clause, four expressions.
 */
const LEVEL_UP_SAMPLE = {
  lead: '같은 주제를 오픽 답변 길이로 늘려 말해 봅니다. 시제를 바꾸고 관계대명사와 시간 절을 넣었어요.',
  paragraphs: [
    'I used to think a cup of coffee was just a cup of coffee, but these days it is the small ritual that gets me out the door on a cold morning. There is a little place near my stop where the owner already knows what I want.',
    'I have been starting my mornings there for about three years now, which means he has watched me go from a nervous new hire to someone who actually enjoys the walk. On days when the line was too long, I had already grabbed a cup somewhere else, so I just kept walking.',
    'Honestly, I think what I like is not the coffee itself but the ten quiet minutes it buys me before the day starts. Has anything like that become a habit for you too?'
  ],
  points: [
    { en: 'used to think', ko: '예전에는 ~라고 생각했다', note: 'used to + 동사원형' },
    { en: 'the ritual that gets me out the door', ko: '나를 문 밖으로 나서게 하는 의식', note: 'that 관계대명사' },
    { en: 'I have been starting my mornings there', ko: '그곳에서 아침을 시작해 왔다', note: '현재완료진행 have been -ing' },
    { en: 'the ten quiet minutes it buys me', ko: '그것이 내게 주는 조용한 10분', note: '관계대명사 that 생략 — the minutes (that) it buys me' }
  ]
};

/**
 * The real 2026-12-02 해운대 빛축제 section (콘텐츠대기열 40행), with the grammar
 * tags moved out of `en` into `note` — the shape the 2026-12-01 rules produce:
 * one participle phrase, present perfect progressive, past perfect, and a
 * grammar tip on every point.
 */
const LIGHT_FESTIVAL_LEVEL_UP = {
  lead: '같은 주제를 오픽 답변 길이로 늘려 말해 봅니다. 시제를 바꾸고 관계대명사와 분사구문을 넣었어요.',
  paragraphs: [
    'The Haeundae Light Festival has been lighting up Busan\'s coastline every winter for over a decade, which is why locals look forward to it so much. I hadn\'t expected a winter beach walk to feel that warm until I actually visited the festival along Gunam-ro last year.',
    'Once you walk toward the beach, a 30-meter light tunnel and a giant boat installation immediately catch your eye. Last weekend, the interactive lights that reacted to people\'s footsteps were already drawing huge crowds, and everyone was taking photos under the glowing arch.',
    'Lined with small cafes and Haeundae Market right next door, the whole area makes it easy to grab something warm afterward. If you happen to be in Busan before early January, you\'ll be glad you stopped by to soak up the evening atmosphere.'
  ],
  points: [
    { en: 'has been lighting up', ko: '계속 밝혀 오고 있다', note: '현재완료진행 has been -ing — 과거부터 지금까지 계속 이어지는 일' },
    { en: 'hadn\'t expected', ko: '예상하지 못했다', note: '과거완료 had + p.p. — 그때보다 먼저 품었던 생각' },
    { en: 'which is why', ko: '그래서 ~한 이유다', note: 'which 계속적 용법 — 앞 문장 전체를 받는 관계대명사' },
    { en: 'Lined with small cafes', ko: '작은 카페들이 늘어선', note: '분사구문 — 장소 배경을 한 번만 덧붙임' }
  ]
};

const SAMPLE = {
  topicEn: 'Warm Coffee Morning',
  topicKo: '따뜻한 커피 아침',
  // 2026-12-22: search-first CMS title and meta description.
  seoTitle: '따뜻한 커피 아침 영어로 — warm coffee / grab',
  seoDescription: '"warm coffee"는 따뜻한 커피, "on my way to work"는 출근길에라는 뜻이에요. 출근길에 마시는 커피를 세 문장으로 말해 봅니다.',
  snackEn: 'You walk to work on a cold morning and stop for a coffee. Today you say what you drink on the way.',
  snackKo: '추운 아침에 걸어서 출근하다가 커피를 사요. 오늘은 출근길에 무엇을 마시는지 말해 봅니다.',
  words: [
    { en: 'warm coffee', ko: '따뜻한 커피' },
    { en: 'on my way to work', ko: '출근길에' },
    { en: 'grab', ko: '(음료를) 사서 들다' }
  ],
  sentences: [
    {
      ko: '나는 오늘 아침 출근길에 따뜻한 커피를 마셨다',
      order: [
        { role: '누가', text: '나는' },
        { role: '한다', text: '마셨다' },
        { role: '무엇을', text: '따뜻한 커피를' },
        { role: '어디서', text: '출근길에' },
        { role: '언제', text: '오늘 아침' }
      ],
      en: 'I had a warm coffee on my way to work this morning.'
    },
    {
      ko: '나는 출근길에 커피를 사서 들었다',
      order: [
        { role: '누가', text: '나는' },
        { role: '한다', text: '사서 들었다' },
        { role: '무엇을', text: '커피를' },
        { role: '어디서', text: '출근길에' }
      ],
      en: 'I grabbed a coffee on my way to work.'
    },
    {
      ko: '나는 아침에 따뜻한 커피가 필요하다',
      order: [
        { role: '누가', text: '나는' },
        { role: '한다', text: '필요하다' },
        { role: '무엇을', text: '따뜻한 커피가' },
        { role: '언제', text: '아침에' }
      ],
      en: 'I need a warm coffee in the morning.'
    }
  ],
  aaa: {
    pick: 1,
    answer: { en: 'Yeah, I had a warm coffee on my way to work.', ko: '네, 출근길에 따뜻한 커피를 마셨어요.' },
    add: { en: 'It was freezing outside.', ko: '밖이 정말 추웠거든요.' },
    ask: { en: 'How about you?', ko: '당신은요?' }
  },
  levelUp: LEVEL_UP_SAMPLE
};

/** A SMALL_TALK card in the 2026-11-21 shape: one 영어입담비법서 question, answered in AAA. */
const LIVES_QUESTION = 'What do you like about where you live?';
const QUESTION_BODY = {
  topicEn: 'Why I Like My Town',
  topicKo: '우리 동네가 좋은 이유',
  seoTitle: '우리 동네가 좋은 이유 영어로 — close to the beach',
  seoDescription: '"close to the beach"는 바닷가와 가까운, "quiet"은 조용한이라는 뜻이에요. 사는 곳의 좋은 점을 세 문장으로 말해 봅니다.',
  snackEn: 'At a café, someone asks: "' + LIVES_QUESTION + '" Here is how to answer naturally with Answer, Add and Ask.',
  snackKo: '카페에서 누군가 "사는 곳에서 어떤 점이 좋아요?"라고 묻습니다. Answer, Add, Ask로 자연스럽게 답하는 법을 배웁니다.',
  words: [
    { en: 'close to the beach', ko: '바닷가와 가까운' },
    { en: 'quiet', ko: '조용한' },
    { en: 'do you live', ko: '살다' }
  ],
  sentences: [
    {
      ko: '저는 바닷가와 가까운 곳에 살아요',
      order: [
        { role: '누가', text: '저는' },
        { role: '한다', text: '살아요' },
        { role: '어디서', text: '바닷가와 가까운 곳에' }
      ],
      en: 'I live close to the beach.'
    },
    {
      ko: '그래서 아침마다 조용히 산책을 해요',
      order: [
        { role: '누가', text: '저는' },
        { role: '한다', text: '해요' },
        { role: '무엇을', text: '산책을' },
        { role: '언제', text: '아침마다' },
        { role: '어떻게', text: '조용히' }
      ],
      en: 'So I take a quiet walk every morning.'
    },
    {
      ko: '당신도 이 근처에 사세요?',
      order: [
        { role: '누가', text: '당신도' },
        { role: '한다', text: '사세요' },
        { role: '어디서', text: '이 근처에' }
      ],
      en: 'Do you live near here too?'
    }
  ],
  aaa: {
    pick: 1,
    answer: { en: 'I live close to the beach.', ko: '저는 바닷가와 가까운 곳에 살아요.' },
    add: { en: 'So I take a quiet walk every morning.', ko: '그래서 아침마다 조용히 산책을 해요.' },
    ask: { en: 'Do you live near here too?', ko: '당신도 이 근처에 사세요?' }
  },
  levelUp: LEVEL_UP_SAMPLE
};
const QUESTION_SAMPLE = Object.assign({}, QUESTION_BODY, { questionEn: LIVES_QUESTION });

describe('parseTrackList', () => {
  test('reads the 설정 sheet value in order', () => {
    assert.deepEqual(parseTrackList('SMALL_TALK,BUSINESS'), ['SMALL_TALK', 'BUSINESS']);
  });

  test('accepts spaces, mixed case and a single track', () => {
    assert.deepEqual(parseTrackList(' business , small talk '), ['BUSINESS', 'SMALL_TALK']);
    assert.deepEqual(parseTrackList('SMALL_TALK'), ['SMALL_TALK']);
  });

  test('expands BOTH and de-duplicates', () => {
    assert.deepEqual(parseTrackList('BOTH'), ['SMALL_TALK', 'BUSINESS']);
    assert.deepEqual(parseTrackList('SMALL_TALK,SMALL_TALK'), ['SMALL_TALK']);
  });

  test('falls back to both tracks for an empty or unknown value', () => {
    assert.deepEqual(parseTrackList(''), ['SMALL_TALK', 'BUSINESS']);
    assert.deepEqual(parseTrackList('marketing'), ['SMALL_TALK', 'BUSINESS']);
  });
});

describe('buildContentPrompt', () => {
  test('describes the requested track and level', () => {
    const business = buildContentPrompt('BUSINESS', { date: '2026-11-20', level: 'BASIC' });
    assert.equal(business.track, 'BUSINESS');
    assert.equal(business.level, 'BASIC');
    assert.includes(business.system, 'Ryan Members');
    assert.includes(business.system, 'office workers');
    assert.includes(business.user, '2026-11-20');
    assert.equal(business.schemaName, 'ryan_daily_talk_business_news');
  });

  test('lists recent topics so the model does not repeat them', () => {
    const prompt = buildContentPrompt('SMALL_TALK', { recentTopics: ['Ordering coffee', 'Weekend plans'] });
    assert.includes(prompt.user, 'Ordering coffee');
    assert.includes(prompt.user, 'Weekend plans');
    assert.includes(prompt.user, 'Do NOT reuse');
  });

  test('an unknown track is treated as small talk', () => {
    assert.equal(buildContentPrompt('MARKETING', {}).track, 'SMALL_TALK');
  });

  test('asks for every field of the five steps in plain language', () => {
    const prompt = buildContentPrompt('SMALL_TALK', { level: 'BASIC' });
    ['topicEn', 'topicKo', 'snackEn', 'snackKo', 'words', 'sentences', 'aaa', 'pick', 'answer', 'add', 'ask']
      .forEach((field) => assert.includes(prompt.user, field));
    ['누가', '한다', '무엇을', '어디서', '언제'].forEach((role) => assert.includes(prompt.user, role));
  });

  test('teaches the five steps in order', () => {
    const system = buildContentPrompt('SMALL_TALK', { level: 'BASIC' }).system;
    ['Step 1 Key words', 'Step 2 Korean sentences', 'Step 3 English word order', 'Step 4 English sentences', 'Step 5 AAA']
      .forEach((label) => assert.includes(system, label));
    assert.ok(system.indexOf('Step 1') < system.indexOf('Step 2'));
    assert.ok(system.indexOf('Step 2') < system.indexOf('Step 3'));
    assert.ok(system.indexOf('Step 3') < system.indexOf('Step 4'));
    assert.ok(system.indexOf('Step 4') < system.indexOf('Step 5'));
  });

  test('small talk keeps the five steps, business turns into the news card', () => {
    const small = buildContentPrompt('SMALL_TALK', {});
    assert.equal(small.structureType, 'AAA');
    assert.includes(small.system, 'This card is SMALL TALK');
    assert.includes(small.system, 'Step 5 AAA');

    const business = buildContentPrompt('BUSINESS', {});
    assert.equal(business.structureType, 'NEWS_DRILLS');
    assert.includes(business.system, 'Ryan Daily Talk BUSINESS');
    assert.includes(business.system, 'five English keywords');
    assert.includes(business.system, 'two pattern drills for each keyword');
    assert.excludes(business.system, 'Step 5 AAA');
  });

  test('a business prompt hands over today\'s news and asks for 5 keywords with 2 drills each', () => {
    const business = buildContentPrompt('BUSINESS', { news: NEWS_CANDIDATES });
    assert.includes(business.user, '[1] 2026-11-21 · 매일경제');
    assert.includes(business.user, NEWS_CANDIDATES[0].title);
    assert.includes(business.user, '[2] 2026-11-21 · 연합뉴스');
    ['news.headlineEn', 'news.summaryKo', 'news.sourceIndexes', 'keywords', 'usageKo', 'drills', 'highlight']
      .forEach((field) => assert.includes(business.user, field));
    assert.includes(business.user, 'exactly 5 items');
    assert.includes(business.user, 'exactly 2 practice sentences');
    assert.excludes(business.user, 'messageHouse');
  });

  test('the business prompt forbids politics, forecasts and invented numbers', () => {
    const business = buildContentPrompt('BUSINESS', {});
    assert.includes(business.system, 'Never choose politics');
    assert.includes(business.system, 'Never add an opinion');
    assert.includes(business.user, 'no political opinion, no stock tip');
    assert.includes(business.user, 'Facts from the news list only');
  });

  test('the business prompt asks for the morning\'s core economy story, not a press release', () => {
    const business = buildContentPrompt('BUSINESS', { news: NEWS_CANDIDATES });
    assert.includes(business.system, 'Pick the story a Korean office worker must know before work');
    assert.includes(business.system, 'Skip the press-release one-liners');
    assert.includes(business.system, 'a memorandum of understanding');
    assert.includes(business.user, 'biggest story first');
    assert.includes(business.user, 'the highest-impact candidate on the list');
  });

  test('keeps a whole clause in one chip and reads it in the clause\'s English order', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    // One clause / phrase is one chip: never 실내에 + 있을 때 split across 어디서 and 언제.
    assert.includes(prompt.system, 'a whole clause or phrase (when I\'m indoors, because it was cold, on a rainy day) stays ONE piece');
    assert.includes(prompt.system, 'inside that piece the Korean words are read the way English says the clause');
    assert.includes(prompt.user, 'A whole clause or phrase is ONE piece');
    assert.includes(prompt.user, 'Never split one clause into an 어디서 piece and an 언제 piece: 실내에 있을 때 is not 실내에 + 있을 때.');
    // Inside the chip the words follow the clause, not the Korean order (the user's 2026-11-22 correction).
    assert.includes(prompt.user, 'subject → verb → object / place / complement');
    assert.includes(prompt.user, '→ 누가/저는, 한다/좋아해요, 무엇을/비 오는 날을, 언제/내가 있다 실내.');
    assert.includes(prompt.user, 'What changes is the layout');
    // The old wording that forced the Korean order inside a piece is gone.
    assert.excludes(prompt.user, 'exactly as it appears in "ko"');
    assert.excludes(prompt.user, 'the meaning does not change, only the order');
  });

  test('asks the ③ question in ENGLISH question order (do vs be/modal) while ①② keep statement order', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    // 2026-12-30 06:10 corrected: with do/does/did the main verb follows the subject.
    assert.includes(prompt.user, '· WH + do/does/did (How do you…, What did your family…, Where do you…): 의문사 → 누가(주어) → 한다(본동사) → 나머지.');
    assert.includes(prompt.user, '"How do you usually ring in the new year?" → 어떻게/뭐 하면서, 누가/그쪽은, 한다/보내요, 무엇을/새해를.');
    assert.includes(prompt.user, '"What do you usually do on a rainy day?" → 무엇을/무엇을, 누가/당신, 한다/하나요, 언제/보통 비 오는 날에.');
    assert.includes(prompt.user, '"Where do you keep ending up these days?" → 어디서/어디에, 누가/선생님은, 한다/자주 와져요, 언제/요즘은.');
    assert.includes(prompt.user, 'NEVER put 한다 in front of 누가 for a do/does/did question');
    assert.includes(prompt.user, '· WH + be / can / will / have (What are you…, Can you…): 의문사 → 한다(be/조동사) → 누가(주어) → 나머지.');
    assert.includes(prompt.user, '"What are you looking for today?" → 무엇을/뭐, 한다/찾고 계세요, 언제/오늘.');
    assert.includes(prompt.user, '· Yes/No + do/does/did (Do you…, Did your parents…, Does tipping…): 누가(주어) → 한다(본동사) → 나머지.');
    assert.includes(prompt.user, '"Do you like cold weather?" → 누가/당신은, 한다/좋아하세요, 무엇을/추운 날씨를.');
    assert.includes(prompt.user, '· Yes/No + be / can / will / have (Are you…, Can you…, Have you…): 한다(be/조동사) → 누가(주어) → 나머지.');
    assert.includes(prompt.user, '· WH whose question word is the subject (What\'s one thing…, What gets your energy up…): 누가/의문사 → 한다 → 나머지.');
    assert.includes(prompt.user, 'Do NOT write a 조동사 piece yourself');
    assert.includes(prompt.user, '① and ② are statements: 누가 → 한다 → 무엇을 → 어디서 → 언제 → 어떻게.');
    assert.includes(prompt.system, 'then do/does/did keeps the main verb AFTER the subject');
    assert.includes(prompt.system, 'be / can / will / have puts the verb BEFORE the subject');
    // The old v2.1 wording (한다 always before 누가) is gone.
    assert.excludes(prompt.user, '→ 한다 → 누가 → 나머지.');
    assert.excludes(prompt.user, 'A Yes/No question (Do you / Are you / Have you / Can you) starts with 한다');
    assert.excludes(prompt.user, 'Avoid the order 한다 → 누가');
    // Keep chips short: no whole long clause packed into one chip.
    assert.includes(prompt.user, 'Keep every chip short enough to read in one glance');
    assert.includes(prompt.system, 'Keep each chip short enough to read in one glance');
    // The old one-order-for-every-sentence wording is gone.
    assert.excludes(prompt.user, 'place them 누가 → 한다 → 무엇을 → 어디서 → 언제 → 어떻게 order');
  });

  test('asks for the steps to point at the same question', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.system, 'must all point at the same question');
    assert.includes(prompt.user, 'At least two of the three words must visibly appear');
    assert.includes(prompt.user, 'The answer must be built on the ① sentence');
  });

  test('the question handed in is used word for word and quoted in the snack', () => {
    const question = 'What do you like about where you live?';
    const prompt = buildContentPrompt('SMALL_TALK', { questionEn: question });
    assert.includes(prompt.user, 'use it word for word: "' + question + '"');
    assert.includes(prompt.user, 'The question is fixed. Build the whole card as this reader\'s answer to it.');
    assert.includes(prompt.user, 'snackEn carries today\'s question word for word inside double quotation marks.');
    // With a fixed question the model is not asked to pick one from the book.
    assert.excludes(prompt.user, 'choose ONE of the academy\'s 32');
    assert.excludes(prompt.user, 'What food should I try in Busan?');
  });

  test('asks the sentence order to be Answer, Add and Ask', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.system, '① Answer answers the question in one sentence');
    assert.includes(prompt.user, '① Answer = a statement that answers the question');
    assert.includes(prompt.user, '③ Ask = one question to the other person, ending with a question mark');
    assert.includes(prompt.user, 'no talking to oneself');
  });

  test('the Ask asks today\'s topic again in other words, not the question itself', () => {
    const prompt = buildContentPrompt('SMALL_TALK', { questionEn: 'Do you like cold weather?' });
    assert.includes(prompt.system, 'never repeats today\'s question back word for word');
    assert.includes(prompt.system, 'a natural ③ is "Do you enjoy winter?"');
    assert.includes(prompt.user, 'never today\'s question repeated');
    assert.includes(prompt.user, 'and is not today\'s question again in other punctuation');
    assert.includes(prompt.user, 'and not the same words with "so" or "too" added');
  });

  test('frames small talk as a real first meeting, not a solo daily-life scene', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.system, 'first-meeting social English');
    assert.includes(prompt.system, 'The scene of every SMALL TALK card is a first meeting');
    assert.includes(prompt.user, 'The scene: one real first meeting');
    assert.includes(prompt.user, 'no receiving a parcel or a delivery at home');
    // The vague old brief (greetings / neighbours / delivery) is gone.
    assert.excludes(RM_DAILY_TALK_TRACK_BRIEFS.SMALL_TALK, 'neighbours');
    assert.excludes(RM_DAILY_TALK_TRACK_BRIEFS.SMALL_TALK, 'greetings');
    assert.includes(RM_DAILY_TALK_TRACK_BRIEFS.SMALL_TALK, 'first-meeting social English');
  });

  test('asks for a natural, everyday-humour answer instead of a textbook one', () => {
    // The user's 2026-11-26 ask: the witty tone turned into forced metaphors
    // ("my magic ingredient is eggs", "guard the first piece"), so the card
    // must sound like a real person talking, with light everyday humour.
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.system, 'Voice: the easy-going coworker everyone likes talking to at a meetup');
    assert.includes(prompt.system, 'The smile comes from a real, ordinary situation said the way people really say it');
    assert.includes(prompt.system, 'I cook at home, but after work I keep it to five minutes');
    assert.includes(prompt.system, 'I can finish a whole plate of jeon by myself');
    assert.includes(prompt.system, 'Never write a forced or literary image');
    assert.includes(prompt.system, 'no "my magic ingredient is eggs"');
    assert.includes(prompt.system, 'no "I love jeon enough to guard the first piece"');
    assert.includes(prompt.system, 'no "my hand moves before my English does"');
    assert.includes(prompt.system, 'textbook clichés and empty adjectives');
    assert.includes(prompt.system, 'sarcasm aimed at the person in front of you');
    assert.includes(prompt.system, 'The Korean carries the same warmth');
    assert.includes(prompt.user, 'Natural first, warm second');
    assert.includes(prompt.user, 'never a neutral textbook verdict');
    assert.includes(prompt.user, 'No metaphor, no exaggeration, no literary image, no personified object');
    assert.includes(prompt.user, '16 words or fewer per English sentence');
    assert.includes(prompt.user, 'A linking word the English puts first');
    // Wit is still safe to say to a stranger at a first meeting.
    assert.includes(prompt.user, 'Funny never means rude');
    assert.includes(prompt.user, 'nothing that a stranger could take the wrong way');
    // The news card stays factual: the humour voice belongs to small talk only.
    assert.excludes(buildContentPrompt('BUSINESS', {}).system, 'Voice: the easy-going coworker');
  });

  test('keeps the line sayable in spoken Korean, not a word-for-word translation', () => {
    // The user's 2026-11-26 ask: "당신은 이 근처에 맛있는 전집을 아세요?" is written
    // Korean, so the prompt has to ask for what a Korean actually says out loud.
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.system, 'never write Korean sentences Koreans do not speak out loud');
    assert.includes(prompt.system, '당신은 이 근처에 맛있는 전집을 아세요?');
    assert.includes(prompt.system, 'is spoken Korean');
    assert.includes(prompt.user, 'no word-for-word Korean put into English');
    assert.includes(prompt.user, 'The Korean is spoken Korean too');
    assert.includes(prompt.user, 'never a written-style');
    assert.excludes(buildContentPrompt('BUSINESS', {}).system, 'never write Korean sentences Koreans do not speak out loud');
  });

  test('never walks a Korean idiom into English word for word', () => {
    // The user's 2026-12-11 ask after the 감다살 card: "your sense is alive today"
    // was 감이 살아 있다 walked into English word by word, with a today nobody said.
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.system, 'Meaning first, words second: the Korean is the meaning');
    assert.includes(prompt.system, '감이 살아 있다 is not "your sense is alive" but "your sense of style is on point"');
    assert.includes(prompt.system, '눈에 띄다 is not "caught by the eye" but "really stands out"');
    assert.includes(prompt.system, '마음이 넓다 is not "your mind is wide" but "you\'re big-hearted"');
    assert.includes(prompt.system, 'Pick the native expression FIRST');
    assert.includes(prompt.system, 'No English field may hold a Korean word order kept on purpose');
    assert.includes(prompt.user, 'Meaning first, words second: a Korean idiom, slang word or 속뜻 never goes into English word for word');
    assert.includes(prompt.user, '"your sense is\n  alive" for 감이 살아 있다 fails the card');
  });

  test('keeps the time the Korean keeps and rereads every English field', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.system, 'Keep the time the Korean keeps: no today / these days / right now that the Korean does not say');
    assert.includes(prompt.system, '"your sense of style is on point" never becomes "your sense of style is on point today"');
    assert.includes(prompt.system, 'Before you return, reread every English field on its own');
    assert.includes(prompt.system, 'snackEn, words[].en, sentences[].en, aaa.answer/add/ask, levelUp.paragraphs');
    assert.includes(prompt.user, '- No time adverb the Korean does not say');
    assert.includes(prompt.user, 'Self-check before returning: reread every English field as English only');
    // The business card carries the same rule in its own words.
    const business = buildContentPrompt('BUSINESS', {});
    assert.includes(business.system, 'Meaning first, words second: the English headline and every drill sentence');
    assert.includes(business.system, 'No English line carries a time word (today / now)');
    assert.includes(business.user, 'Every English line reads as English first, not as translated Korean');
    assert.includes(business.user, 'Before returning, reread the headline and all ten drill sentences');
  });

  test('lists the 영어입담비법서 questions in their volume · unit order', () => {
    assert.equal(RM_DAILY_TALK_SOCIAL_QUESTIONS.length, 14);
    const pool = RM_DAILY_TALK_SOCIAL_QUESTIONS.reduce((all, group) => all.concat(group.questions), []);
    assert.equal(pool.length, 55);
    assert.equal(new Set(pool).size, 55);
    assert.deepEqual(RM_DAILY_TALK_SOCIAL_QUESTIONS.map((group) => group.book), [
      '1권 1단원', '1권 2단원', '1권 3단원', '1권 4단원',
      '2권 1단원', '2권 2단원', '2권 3단원', '2권 4단원', '2권 5단원',
      '3권 1단원', '3권 2단원', '3권 3단원', '3권 4단원', '3권 5단원'
    ]);
    ['Do you like cold weather?', 'What kind of food do you like?', 'Who was your first love?',
      'If you could choose a place anywhere in the world to live for a year, where would it be?']
      .forEach((question) => assert.ok(pool.indexOf(question) !== -1, 'missing ' + question));
    const prompt = buildContentPrompt('SMALL_TALK', {});
    pool.forEach((question) => assert.includes(prompt.user, question));
    assert.includes(prompt.user, '01 1권 1단원 날씨·계절 / weather and seasons');
    assert.includes(prompt.user, '14 3권 5단원 쇼핑·소비·가치관 / shopping, spending and values');
    assert.includes(prompt.user, 'walk the list from day to day');
    assert.includes(prompt.user, 'do not stay on the same question two days running');
    // BUSINESS keeps its own prompt: no question list leaking into the news card.
    assert.excludes(buildContentPrompt('BUSINESS', {}).user, 'Do you like cold weather?');
  });

  test('today\'s unit and its textbook words travel with the question', () => {
    const prompt = buildContentPrompt('SMALL_TALK', { questionEn: 'What kind of food do you like?' });
    assert.includes(prompt.user, 'Today\'s textbook unit: 1권 2단원 음식·요리 / food and cooking');
    assert.includes(prompt.user, '왕초보판 PDF 66–79쪽 · 1권 PDF 62–73쪽');
    assert.includes(prompt.user, 'Textbook words of this unit: savory (짭짤한)');
    assert.includes(prompt.user, 'Use one or two of them only where they make today\'s answer better');
    // A unit whose book gives no word list simply leaves the line out.
    assert.excludes(buildContentPrompt('SMALL_TALK', { questionEn: 'Who was your first love?' }).user,
      'Textbook words of this unit:');
    // No fixed question, no unit line: the list itself is printed instead.
    assert.excludes(buildContentPrompt('SMALL_TALK', {}).user, 'Today\'s textbook unit:');
  });

  test('a recent question is listed as one not to ask again', () => {
    const prompt = buildContentPrompt('SMALL_TALK', { recentQuestions: ['How was your weekend?'] });
    assert.includes(prompt.user, 'Do NOT use these questions, they were asked recently: How was your weekend?');
  });

  test('keeps a first meeting from turning into an interview', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.user, 'Nothing too personal for a first meeting');
    assert.includes(prompt.user, 'no questions about age, salary, religion, politics, health or relationship status');
  });
});

describe('buildDailyTalkContentSchema', () => {
  test('is strict and requires exactly the five-step fields plus LEVEL UP and SEO', () => {
    const schema = buildDailyTalkContentSchema();
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required,
      ['topicEn', 'topicKo', 'snackEn', 'snackKo', 'words', 'sentences', 'aaa', 'levelUp', 'seoTitle', 'seoDescription']);
    assert.equal(schema.properties.words.minItems, 3);
    assert.equal(schema.properties.words.maxItems, 3);
    assert.deepEqual(schema.properties.words.items.required, ['en', 'ko']);
    assert.equal(schema.properties.sentences.minItems, 3);
    assert.equal(schema.properties.sentences.maxItems, 3);
    assert.deepEqual(schema.properties.sentences.items.required, ['ko', 'order', 'en']);
    assert.deepEqual(schema.properties.sentences.items.properties.order.items.properties.role.enum,
      ['누가', '한다', '무엇을', '어디서', '언제', '어떻게']);
    assert.deepEqual(schema.properties.aaa.required, ['pick', 'answer', 'add', 'ask']);
    assert.equal(schema.properties.aaa.properties.pick.maximum, 3);
  });

  test('the LEVEL UP object is three paragraphs and 3-4 expressions', () => {
    const levelUp = buildDailyTalkContentSchema().properties.levelUp;
    assert.equal(levelUp.additionalProperties, false);
    assert.deepEqual(levelUp.required, ['lead', 'paragraphs', 'points']);
    assert.equal(levelUp.properties.paragraphs.minItems, 3);
    assert.equal(levelUp.properties.paragraphs.maxItems, 3);
    assert.equal(levelUp.properties.paragraphs.items.type, 'string');
    assert.equal(levelUp.properties.points.minItems, 3);
    assert.equal(levelUp.properties.points.maxItems, 4);
    assert.deepEqual(levelUp.properties.points.items.required, ['en', 'ko', 'note']);
    assert.equal(levelUp.properties.points.items.additionalProperties, false);
  });

  test('the word-order pieces carry a role and the Korean text only', () => {
    const schema = buildDailyTalkContentSchema();
    const piece = schema.properties.sentences.items.properties.order.items;
    assert.deepEqual(piece.required, ['role', 'text']);
    assert.equal(piece.additionalProperties, false);
  });

  test('a business schema requires the Message House instead of AAA', () => {
    const schema = buildDailyTalkContentSchema('MESSAGE_HOUSE');
    assert.deepEqual(schema.required,
      ['topicEn', 'topicKo', 'snackEn', 'snackKo', 'words', 'sentences', 'messageHouse']);
    assert.equal(schema.properties.aaa, undefined);
    assert.equal(schema.properties.levelUp, undefined);
    assert.deepEqual(schema.properties.messageHouse.required,
      ['pick', 'conclusion', 'reason', 'detail', 'suggestion']);
    assert.equal(schema.properties.messageHouse.properties.pick.maximum, 3);
    assert.deepEqual(schema.properties.messageHouse.properties.reason.required, ['en', 'ko']);
  });
});

describe('extractOpenAiText', () => {
  test('reads the output_text convenience field', () => {
    assert.equal(extractOpenAiText({ output_text: '{"a":1}' }), '{"a":1}');
  });

  test('walks Responses API message items', () => {
    const payload = {
      output: [
        { type: 'reasoning', content: [] },
        { type: 'message', content: [{ type: 'output_text', text: '{"topicEn":' }, { type: 'output_text', text: '"Hi"}' }] }
      ]
    };
    assert.equal(extractOpenAiText(payload), '{"topicEn":"Hi"}');
  });

  test('falls back to Chat Completions shape', () => {
    assert.equal(extractOpenAiText({ choices: [{ message: { content: '{"ok":true}' } }] }), '{"ok":true}');
  });

  test('returns an empty string for an empty body', () => {
    assert.equal(extractOpenAiText(null), '');
    assert.equal(extractOpenAiText({ output: [] }), '');
  });
});

describe('parseGeneratedContent', () => {
  test('parses clean JSON', () => {
    assert.equal(parseGeneratedContent(JSON.stringify(SAMPLE)).topicEn, SAMPLE.topicEn);
  });

  test('tolerates a fenced code block', () => {
    const text = '```json\n' + JSON.stringify(SAMPLE) + '\n```';
    assert.equal(parseGeneratedContent(text).topicKo, SAMPLE.topicKo);
  });

  test('tolerates leading prose around the object', () => {
    const text = 'Here is today\'s item:\n' + JSON.stringify(SAMPLE) + '\nEnjoy!';
    assert.equal(parseGeneratedContent(text).topicEn, SAMPLE.topicEn);
  });

  test('returns null when there is no JSON', () => {
    assert.equal(parseGeneratedContent('sorry, I cannot help'), null);
    assert.equal(parseGeneratedContent(''), null);
  });
});

describe('normalizeGeneratedContent', () => {
  test('trims quotes, collapses single-line fields and keeps the three steps aligned', () => {
    const content = normalizeGeneratedContent({
      topicEn: '  "Warm Coffee Morning"  ',
      topicKo: '따뜻한   커피  아침',
      snackEn: 'Line one.\nLine two.',
      snackKo: '한 줄.\n두 줄.',
      words: ['warm coffee', { en: 'grab', ko: '사서 들다' }],
      sentences: SAMPLE.sentences,
      aaa: SAMPLE.aaa
    }, { track: 'BUSINESS', level: 'basic' });

    assert.equal(content.track, 'BUSINESS');
    assert.equal(content.level, 'BASIC');
    assert.equal(content.topicEn, 'Warm Coffee Morning');
    assert.equal(content.snackEn, 'Line one. Line two.');
    assert.equal(content.topicKo, '따뜻한 커피 아침');
    assert.deepEqual(content.words[0], { en: 'warm coffee', ko: '' });
    assert.deepEqual(content.words[1], { en: 'grab', ko: '사서 들다' });
    assert.equal(content.sentences[0].order.length, 5);
    assert.deepEqual(content.sentences[0].order[0], { role: '누가', text: '나는' });
    assert.equal(content.aaa.pick, 1);
    assert.equal(content.aaa.ask.en, 'How about you?');
  });

  test('reads the step 3 pieces out of a "누가: 나는 / 한다: 마셨다" string', () => {
    const content = normalizeGeneratedContent({
      sentences: [{
        ko: '나는 커피를 마셨다',
        order: '누가: 나는 / 한다: 마셨다 / 무엇을: 커피를',
        en: 'I had a coffee.'
      }],
      aaa: SAMPLE.aaa
    }, {});
    assert.deepEqual(content.sentences[0].order, [
      { role: '누가', text: '나는' },
      { role: '한다', text: '마셨다' },
      { role: '무엇을', text: '커피를' }
    ]);
  });

  test('a business payload carries a Message House, and the type comes from the payload', () => {
    const content = normalizeGeneratedContent(BUSINESS_SAMPLE, { track: 'BUSINESS' });
    assert.equal(content.structureType, 'MESSAGE_HOUSE');
    assert.equal(content.messageHouse.conclusion.en, 'We need one more day for the launch.');
    assert.equal(content.messageHouse.suggestion.ko, '출시를 금요일로 미룰 수 있을까요?');

    const small = normalizeGeneratedContent(SAMPLE, { track: 'SMALL_TALK' });
    assert.equal(small.structureType, 'AAA');
    assert.equal(small.messageHouse.conclusion.en, '');
  });

  test('a business payload in the older AAA shape still normalizes as AAA', () => {
    const content = normalizeGeneratedContent(BUSINESS_SAMPLE_AA, { track: 'BUSINESS' });
    assert.equal(content.structureType, 'AAA');
    assert.equal(content.aaa.ask.en, 'Does Friday still work for you?');
  });
});

describe('validateGeneratedContent', () => {
  test('accepts a complete five-step item', () => {
    const result = validateGeneratedContent(normalizeGeneratedContent(SAMPLE, { track: 'SMALL_TALK', level: 'BASIC' }));
    assert.deepEqual(result, { ok: true, errors: [] });
  });

  test('accepts the business track with a Message House', () => {
    const result = validateGeneratedContent(normalizeGeneratedContent(BUSINESS_SAMPLE, { track: 'BUSINESS' }));
    assert.deepEqual(result, { ok: true, errors: [] });
  });

  test('accepts a three-sentence Message House (no Suggestion)', () => {
    const content = normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, {
      messageHouse: BUSINESS_MESSAGE_HOUSE_SHORT
    }), { track: 'BUSINESS' });
    assert.deepEqual(validateGeneratedContent(content), { ok: true, errors: [] });
    assert.deepEqual(dailyTalkStructureLabels(content.structureType),
      ['Conclusion', 'Reason', 'Detail', 'Suggestion']);
  });

  test('requires the Conclusion, Reason and Detail of a Message House', () => {
    const missingReason = normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, {
      messageHouse: Object.assign({}, BUSINESS_MESSAGE_HOUSE, { reason: { en: '', ko: '' } })
    }), { track: 'BUSINESS' });
    assert.ok(validateGeneratedContent(missingReason).errors.some((error) => error.field === 'messageHouse.reason.en'));

    const englishDetail = normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, {
      messageHouse: Object.assign({}, BUSINESS_MESSAGE_HOUSE, { detail: { en: '결제 화면', ko: '결제 화면' } })
    }), { track: 'BUSINESS' });
    assert.ok(validateGeneratedContent(englishDetail).errors.some((error) => error.field === 'messageHouse.detail.en'));
  });

  test('a half-filled Suggestion is an error, an empty one is not', () => {
    const half = normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, {
      messageHouse: Object.assign({}, BUSINESS_MESSAGE_HOUSE, { suggestion: { en: 'Should we shift it?', ko: '' } })
    }), { track: 'BUSINESS' });
    assert.ok(validateGeneratedContent(half).errors.some((error) => error.field === 'messageHouse.suggestion.ko'));

    const empty = normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, {
      messageHouse: BUSINESS_MESSAGE_HOUSE_SHORT
    }), { track: 'BUSINESS' });
    assert.deepEqual(validateGeneratedContent(empty), { ok: true, errors: [] });
  });

  test('rejects a business Message House with a bad pick or detached from the sentences', () => {
    const badPick = normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, {
      messageHouse: Object.assign({}, BUSINESS_MESSAGE_HOUSE, { pick: 4 })
    }), { track: 'BUSINESS' });
    assert.ok(validateGeneratedContent(badPick).errors.some((error) => error.field === 'messageHouse.pick'));

    const detached = normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, {
      messageHouse: {
        pick: 1,
        conclusion: { en: 'My sister lives in Canada.', ko: '제 여동생은 캐나다에 살아요.' },
        reason: { en: 'She moved there last year.', ko: '작년에 이사했어요.' },
        detail: { en: 'She likes the snow.', ko: '눈을 좋아해요.' },
        suggestion: { en: '', ko: '' }
      }
    }), { track: 'BUSINESS' });
    assert.ok(validateGeneratedContent(detached).errors.some((error) => error.field === 'messageHouse.conclusion'));
  });

  test('accepts a question card that answers today\'s question in AAA', () => {
    const content = normalizeGeneratedContent(QUESTION_BODY, { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.equal(content.questionEn, LIVES_QUESTION);
    assert.deepEqual(validateGeneratedContent(content), { ok: true, errors: [] });
  });

  test('a question card must show the question and ask back with a question', () => {
    const noQuestion = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      snackEn: 'At a café you meet someone new. Today you learn to talk about your town.'
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.ok(validateGeneratedContent(noQuestion).errors.some((error) => error.field === 'snackEn'));

    const statement = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.map((row, index) => (index === 2
        ? Object.assign({}, row, { en: 'You live near here too.' })
        : row)),
      aaa: Object.assign({}, QUESTION_BODY.aaa, { ask: { en: 'You live near here too.', ko: '당신도 이 근처에 사세요?' } })
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    const errors = validateGeneratedContent(statement).errors;
    assert.ok(errors.some((error) => error.field === 'sentences[2].en'));
    assert.ok(errors.some((error) => error.field === 'aaa.ask.en'));
  });

  test('a row written before the question pool still validates without a question', () => {
    const content = normalizeGeneratedContent(SAMPLE, { track: 'SMALL_TALK' });
    assert.equal(content.questionEn, '');
    assert.deepEqual(validateGeneratedContent(content), { ok: true, errors: [] });
  });

  test('the Ask must not hand today\'s question straight back', () => {
    const echoed = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.map((row, index) => (index === 2
        ? Object.assign({}, row, { en: LIVES_QUESTION })
        : row)),
      aaa: Object.assign({}, QUESTION_BODY.aaa, { ask: { en: LIVES_QUESTION, ko: '사는 곳에서 어떤 점이 좋으세요?' } })
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    const errors = validateGeneratedContent(echoed).errors;
    assert.ok(errors.some((error) => error.field === 'sentences[2].en'), 'Ask must not repeat the question');
    assert.ok(errors.some((error) => error.field === 'aaa.ask.en'), 'the AAA Ask must not repeat the question');
  });

  test('the Ask compares loosely: case, punctuation and a filler word do not hide a repeat', () => {
    const variants = [
      'what do you like about where you live',
      'What do you like about where you live??',
      'So, what do you like about where you live?'
    ];
    variants.forEach((ask) => {
      const content = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
        sentences: QUESTION_BODY.sentences.map((row, index) => (index === 2
          ? Object.assign({}, row, { en: ask })
          : row)),
        aaa: Object.assign({}, QUESTION_BODY.aaa, { ask: { en: ask, ko: '사는 곳에서 어떤 점이 좋으세요?' } })
      }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
      assert.ok(validateGeneratedContent(content).errors.some((error) => error.field === 'sentences[2].en'), ask);
    });
  });

  test('the Ask may ask about the same topic in other words', () => {
    const other = 'Do you take long walks around here?';
    const content = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.map((row, index) => (index === 2
        ? Object.assign({}, row, { en: other })
        : row)),
      aaa: Object.assign({}, QUESTION_BODY.aaa, { ask: { en: other, ko: '이 근처에서 오래 산책하세요?' } })
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.deepEqual(validateGeneratedContent(content), { ok: true, errors: [] });
    // The helper itself, one call at a time.
    assert.equal(dailyTalkAskRepeatsQuestion_('Do you like cold weather?', 'Do you like cold weather?'), true);
    assert.equal(dailyTalkAskRepeatsQuestion_('Do you like cold weather too?', 'Do you like cold weather?'), true);
    assert.equal(dailyTalkAskRepeatsQuestion_('Do you enjoy winter?', 'Do you like cold weather?'), false);
    assert.equal(dailyTalkAskRepeatsQuestion_('Do you like cold weather food?', 'Do you like cold weather?'), false);
    assert.equal(dailyTalkAskRepeatsQuestion_('', 'Do you like cold weather?'), false);
  });

  test('an old row without a question keeps whatever Ask it had', () => {
    const content = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.map((row, index) => (index === 2
        ? Object.assign({}, row, { en: LIVES_QUESTION })
        : row)),
      aaa: Object.assign({}, QUESTION_BODY.aaa, { ask: { en: LIVES_QUESTION, ko: '사는 곳에서 어떤 점이 좋으세요?' } })
    }), { track: 'SMALL_TALK' });
    assert.deepEqual(validateGeneratedContent(content), { ok: true, errors: [] });
  });

  test('rejects Hangul inside an English field', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, { topicEn: '주말 인사' }), {});
    const result = validateGeneratedContent(content);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((error) => error.field === 'topicEn'));
  });

  test('rejects an English-only Korean field', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, { topicKo: 'Weekend talk' }), {});
    const result = validateGeneratedContent(content);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((error) => error.field === 'topicKo'));
  });

  test('rejects a missing or oversized word list', () => {
    const two = normalizeGeneratedContent(Object.assign({}, SAMPLE, { words: SAMPLE.words.slice(0, 2) }), {});
    assert.ok(validateGeneratedContent(two).errors.some((error) => error.field === 'words'));

    const four = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      words: SAMPLE.words.concat([{ en: 'cold', ko: '추운' }])
    }), {});
    assert.ok(validateGeneratedContent(four).errors.some((error) => error.field === 'words'));
  });

  test('rejects a Korean-only word or an English-only meaning', () => {
    const hangulWord = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      words: [{ en: '커피', ko: '커피' }].concat(SAMPLE.words.slice(1))
    }), {});
    assert.ok(validateGeneratedContent(hangulWord).errors.some((error) => error.field === 'words[0].en'));

    const englishMeaning = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      words: [{ en: 'warm coffee', ko: 'warm coffee' }].concat(SAMPLE.words.slice(1))
    }), {});
    assert.ok(validateGeneratedContent(englishMeaning).errors.some((error) => error.field === 'words[0].ko'));
  });

  test('requires exactly three sentences, each Korean -> order -> English', () => {
    const two = normalizeGeneratedContent(Object.assign({}, SAMPLE, { sentences: SAMPLE.sentences.slice(0, 2) }), {});
    assert.ok(validateGeneratedContent(two).errors.some((error) => error.field === 'sentences'));

    const noKorean = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      sentences: [Object.assign({}, SAMPLE.sentences[0], { ko: 'I had a coffee.' })].concat(SAMPLE.sentences.slice(1))
    }), {});
    assert.ok(validateGeneratedContent(noKorean).errors.some((error) => error.field === 'sentences[0].ko'));

    const koreanEnglish = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      sentences: [Object.assign({}, SAMPLE.sentences[0], { en: '나는 커피를 마셨다' })].concat(SAMPLE.sentences.slice(1))
    }), {});
    assert.ok(validateGeneratedContent(koreanEnglish).errors.some((error) => error.field === 'sentences[0].en'));
  });

  test('accepts a time clause as one chip whose text is in English clause order', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      sentences: [{
        ko: '저는 실내에 있을 때 비 오는 날을 좋아해요.',
        order: [
          { role: '누가', text: '저는' },
          { role: '한다', text: '좋아해요' },
          { role: '무엇을', text: '비 오는 날을' },
          { role: '언제', text: '내가 있다 실내' }
        ],
        en: 'I like rainy days when I\'m indoors.'
      }].concat(SAMPLE.sentences.slice(1)),
      aaa: Object.assign({}, SAMPLE.aaa, {
        answer: { en: 'Yeah, I like rainy days when I\'m indoors.', ko: '네, 저는 실내에 있을 때 비 오는 날을 좋아해요.' }
      })
    }), { track: 'SMALL_TALK' });

    assert.equal(content.sentences[0].order.length, 4);
    assert.deepEqual(content.sentences[0].order[3], { role: '언제', text: '내가 있다 실내' });
    assert.deepEqual(validateGeneratedContent(content).errors, []);
  });

  test('rejects word-order pieces that are not role-labelled Korean', () => {
    const englishPiece = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      sentences: [Object.assign({}, SAMPLE.sentences[0], {
        order: [{ role: '누가', text: 'I' }, { role: '한다', text: '마셨다' }]
      })].concat(SAMPLE.sentences.slice(1))
    }), {});
    assert.ok(validateGeneratedContent(englishPiece).errors.some((error) => error.field === 'sentences[0].order[0].text'));

    const unknownRole = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      sentences: [Object.assign({}, SAMPLE.sentences[0], {
        order: [{ role: '누가', text: '나는' }, { role: '동사', text: '마셨다' }]
      })].concat(SAMPLE.sentences.slice(1))
    }), {});
    assert.ok(validateGeneratedContent(unknownRole).errors.some((error) => error.field === 'sentences[0].order[1].role'));
  });

  test('rejects word order that puts 한다 before 누가', () => {
    const swapped = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      sentences: [Object.assign({}, SAMPLE.sentences[0], {
        order: [{ role: '한다', text: '마셨다' }, { role: '누가', text: '나는' }]
      })].concat(SAMPLE.sentences.slice(1))
    }), {});
    assert.ok(validateGeneratedContent(swapped).errors.some((error) => error.field === 'sentences[0].order'));
  });

  test('accepts the ③ question in ENGLISH question order (do: 누가→한다, be/modal: 한다→누가)', () => {
    // 2026-12-30 06:10: do/does/did keeps the subject before the main verb;
    // be / can / will / have puts the verb before the subject.
    const whDo = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '그쪽은 새해를 뭐 하면서 보내요?',
        order: [
          { role: '어떻게', text: '뭐 하면서' },
          { role: '누가', text: '그쪽은' },
          { role: '한다', text: '보내요' },
          { role: '무엇을', text: '새해를' }
        ],
        en: 'How do you usually ring in the new year?'
      }]),
      aaa: Object.assign({}, QUESTION_BODY.aaa, {
        ask: { en: 'How do you usually ring in the new year?', ko: '그쪽은 새해를 뭐 하면서 보내요?' }
      })
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.deepEqual(validateGeneratedContent(whDo).errors, []);

    const whBe = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '오늘 뭐 찾고 계세요?',
        order: [
          { role: '무엇을', text: '뭐' },
          { role: '한다', text: '찾고 계세요' },
          { role: '누가', text: '당신' },
          { role: '언제', text: '오늘' }
        ],
        en: 'What are you looking for today?'
      }]),
      aaa: Object.assign({}, QUESTION_BODY.aaa, {
        ask: { en: 'What are you looking for today?', ko: '오늘 뭐 찾고 계세요?' }
      })
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.deepEqual(validateGeneratedContent(whBe).errors, []);

    const yesNoDo = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '당신은 겨울을 즐기세요?',
        order: [
          { role: '누가', text: '당신은' },
          { role: '한다', text: '즐기세요' },
          { role: '무엇을', text: '겨울을' }
        ],
        en: 'Do you enjoy winter?'
      }]),
      aaa: Object.assign({}, QUESTION_BODY.aaa, {
        ask: { en: 'Do you enjoy winter?', ko: '당신은 겨울을 즐기세요?' }
      })
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.deepEqual(validateGeneratedContent(yesNoDo).errors, []);

    const yesNoBe = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '당신은 추운 날씨를 좋아하세요?',
        order: [
          { role: '한다', text: '좋아하세요' },
          { role: '누가', text: '당신은' },
          { role: '무엇을', text: '추운 날씨를' }
        ],
        en: 'Are you enjoying the cold weather?'
      }]),
      aaa: Object.assign({}, QUESTION_BODY.aaa, {
        ask: { en: 'Are you enjoying the cold weather?', ko: '당신은 추운 날씨를 좋아하세요?' }
      })
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.deepEqual(validateGeneratedContent(yesNoBe).errors, []);
  });

  test('rejects 한다 before 누가 in a do/does/did question (the v2.1 "How ring in you" bug)', () => {
    const doBefore = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '그쪽은 새해를 뭐 하면서 보내요?',
        order: [
          { role: '어떻게', text: '뭐 하면서' },
          { role: '한다', text: '보내요' },
          { role: '누가', text: '그쪽은' },
          { role: '무엇을', text: '새해를' }
        ],
        en: 'How do you usually ring in the new year?'
      }])
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.ok(validateGeneratedContent(doBefore).errors.some((error) => error.field === 'sentences[2].order' && /누가\(주어\)가 한다\(본동사\)보다 먼저/.test(error.message)));

    const yesNoDoBefore = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '당신은 겨울을 즐기세요?',
        order: [
          { role: '한다', text: '즐기세요' },
          { role: '누가', text: '당신은' },
          { role: '무엇을', text: '겨울을' }
        ],
        en: 'Do you enjoy winter?'
      }])
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.ok(validateGeneratedContent(yesNoDoBefore).errors.some((error) => error.field === 'sentences[2].order'));

    const beAfter = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '당신은 추운 날씨를 좋아하세요?',
        order: [
          { role: '누가', text: '당신은' },
          { role: '한다', text: '좋아하세요' },
          { role: '무엇을', text: '추운 날씨를' }
        ],
        en: 'Are you enjoying the cold weather?'
      }])
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.ok(validateGeneratedContent(beAfter).errors.some((error) => error.field === 'sentences[2].order' && /한다가 누가보다 먼저/.test(error.message)));
  });

  test('rejects a WH question whose question-word piece sits behind 한다 (the 12/29 ③ bug)', () => {
    const behind = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '그쪽은 새해를 뭐 하면서 보내요?',
        order: [
          { role: '한다', text: '보내요' },
          { role: '누가', text: '그쪽은' },
          { role: '무엇을', text: '새해를' },
          { role: '어떻게', text: '뭐 하면서' }
        ],
        en: 'How do you usually ring in the new year?'
      }])
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.ok(validateGeneratedContent(behind).errors.some((error) => error.field === 'sentences[2].order'));

    const whatBehind = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '당신은 보통 비 오는 날에 무엇을 하나요?',
        order: [
          { role: '한다', text: '하나요' },
          { role: '누가', text: '당신은' },
          { role: '무엇을', text: '무엇을' },
          { role: '언제', text: '보통 비 오는 날에' }
        ],
        en: 'What do you usually do on a rainy day?'
      }])
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.ok(validateGeneratedContent(whatBehind).errors.some((error) => error.field === 'sentences[2].order'));
  });

  test('rejects the ③ question laid out in statement order', () => {
    const statementOrder = normalizeGeneratedContent(Object.assign({}, QUESTION_BODY, {
      sentences: QUESTION_BODY.sentences.slice(0, 2).concat([{
        ko: '당신은 보통 비 오는 날에 무엇을 하나요?',
        order: [
          { role: '누가', text: '당신은' },
          { role: '한다', text: '하나요' },
          { role: '무엇을', text: '무엇을' },
          { role: '언제', text: '보통 비 오는 날에' }
        ],
        en: 'What do you usually do on a rainy day?'
      }])
    }), { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    assert.ok(validateGeneratedContent(statementOrder).errors.some((error) => error.field === 'sentences[2].order'));
  });

  test('requires the AAA script to be exactly Answer / Add / Ask', () => {
    const missingAsk = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      aaa: Object.assign({}, SAMPLE.aaa, { ask: { en: '', ko: '' } })
    }), {});
    assert.ok(validateGeneratedContent(missingAsk).errors.some((error) => error.field === 'aaa.ask.en'));

    const badPick = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      aaa: Object.assign({}, SAMPLE.aaa, { pick: 4 })
    }), {});
    assert.ok(validateGeneratedContent(badPick).errors.some((error) => error.field === 'aaa.pick'));

    const englishKorean = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      aaa: Object.assign({}, SAMPLE.aaa, { add: { en: 'It was cold.', ko: 'It was cold.' } })
    }), {});
    assert.ok(validateGeneratedContent(englishKorean).errors.some((error) => error.field === 'aaa.add.ko'));
  });

  test('rejects words that the sentences never use', () => {
    const detached = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      words: [
        { en: 'warm coffee', ko: '따뜻한 커피' },
        { en: 'umbrella', ko: '우산' },
        { en: 'subway line', ko: '지하철 노선' }
      ]
    }), {});
    const result = validateGeneratedContent(detached);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((error) => error.field === 'words'));
  });

  test('rejects an Answer that has nothing to do with the picked sentence', () => {
    const unrelated = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      aaa: Object.assign({}, SAMPLE.aaa, {
        answer: { en: 'My sister lives in Canada.', ko: '제 여동생은 캐나다에 살아요.' }
      })
    }), {});
    assert.ok(validateGeneratedContent(unrelated).errors.some((error) => error.field === 'aaa.answer'));
  });

  test('accepts an Answer rephrased in conversation as long as it keeps a content word', () => {
    const rephrased = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      aaa: Object.assign({}, SAMPLE.aaa, {
        answer: { en: 'Yeah, I grabbed a warm coffee this morning.', ko: '네, 오늘 아침 따뜻한 커피를 사서 들었어요.' }
      })
    }), {});
    assert.deepEqual(validateGeneratedContent(rephrased), { ok: true, errors: [] });
  });
});

describe('Daily Talk SEO fields — search-first title & meta description (2026-12-22)', () => {
  function content(overrides) {
    return normalizeGeneratedContent(Object.assign({}, SAMPLE, overrides), { track: 'SMALL_TALK', level: 'BASIC' });
  }

  test('a complete small-talk card passes with its seoTitle and seoDescription', () => {
    assert.deepEqual(validateGeneratedContent(content({})), { ok: true, errors: [] });
  });

  test('the title must carry 뜻·영어로 (or 영어로) and no track prefix or trailing period', () => {
    const noKeyword = content({ seoTitle: '따뜻한 커피 아침 — warm coffee' });
    assert.ok(validateGeneratedContent(noKeyword).errors.some((error) => error.field === 'seoTitle'));

    const prefixed = content({ seoTitle: '[Small Talk] 따뜻한 커피 아침 영어로 — warm coffee' });
    assert.ok(validateGeneratedContent(prefixed).errors.some((error) => error.field === 'seoTitle'));

    const period = content({ seoTitle: '따뜻한 커피 아침 영어로 — warm coffee.' });
    assert.ok(validateGeneratedContent(period).errors.some((error) => error.field === 'seoTitle'));
  });

  test('the description needs Korean meanings and a real English expression on one line', () => {
    const noEnglish = content({ seoDescription: '따뜻한 커피를 세 문장으로 말해 봅니다. 오늘의 영어 표현을 연습해요.' });
    assert.ok(validateGeneratedContent(noEnglish).errors.some((error) => error.field === 'seoDescription'));

    const tooLong = content({ seoDescription: '영어로 "warm coffee"는 따뜻한 커피예요. ' + '가'.repeat(170) });
    assert.ok(validateGeneratedContent(tooLong).errors.some((error) => error.field === 'seoDescription'));

    const twoLines = Object.assign({}, content({}), { seoDescription: '"warm coffee"는 따뜻한 커피예요.\n출근길에 마시는 커피를 말해 봅니다.' });
    assert.ok(validateGeneratedContent(twoLines).errors.some((error) => error.field === 'seoDescription'));

    const missing = content({ seoDescription: '' });
    assert.ok(validateGeneratedContent(missing).errors.some((error) => error.field === 'seoDescription'));
  });

  test('the prompt asks for the search-first title and the meaning-first description', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.user, '- seoTitle: the search-first Korean title for Google and Naver');
    assert.includes(prompt.user, '뜻·영어로');
    assert.includes(prompt.user, '- seoDescription: the meta description shown under that title in search results');
    assert.includes(prompt.user, 'The FIRST sentence gives the Korean meaning and the actual English expression in double quotes');
    // BUSINESS cards do not get the small-talk SEO fields.
    assert.excludes(buildContentPrompt('BUSINESS', { news: NEWS_CANDIDATES }).user, 'seoTitle');
  });

  test('the queue row stores SEO_TITLE and SEO_DESCRIPTION in their columns', () => {
    const headerMap = { CONTENT_ID: 1, TOPIC_KO: 2, SEO_TITLE: 30, SEO_DESCRIPTION: 31 };
    const row = buildQueueRowValues(headerMap, normalizeGeneratedContent(SAMPLE, { track: 'SMALL_TALK' }), {});
    assert.equal(row[1], SAMPLE.topicKo);
    assert.equal(row[29], SAMPLE.seoTitle);
    assert.equal(row[30], SAMPLE.seoDescription);
    assert.includes(RM_DAILY_TALK_GEN.STEP_HEADERS, 'SEO_TITLE');
    assert.includes(RM_DAILY_TALK_GEN.STEP_HEADERS, 'SEO_DESCRIPTION');
  });
});

describe('buildContentId', () => {
  test('is TRACK-YYYYMMDD-topic-slug', () => {
    assert.equal(buildContentId('SMALL_TALK', '20261120', 'Warm Coffee Morning'), 'SMALL_TALK-20261120-warm-coffee-morning');
  });

  test('uses at most four slug words and strips punctuation', () => {
    assert.equal(buildContentId('BUSINESS', '20261120', "Let's Circle Back on the Deck!"), 'BUSINESS-20261120-let-s-circle-back');
  });

  test('adds a numeric suffix instead of reusing an id', () => {
    const existing = ['SMALL_TALK-20261120-warm-coffee-morning'];
    assert.equal(buildContentId('SMALL_TALK', '20261120', 'Warm coffee morning', existing), 'SMALL_TALK-20261120-warm-coffee-morning-2');
  });

  test('still produces an id for a non-Latin topic', () => {
    assert.equal(buildContentId('SMALL_TALK', '20261120', '주말 인사'), 'SMALL_TALK-20261120-daily-talk');
  });
});

describe('buildQueueRowValues', () => {
  const headerMap = {};
  RM_DAILY_TALK_GEN.QUEUE_HEADERS.forEach((header, index) => { headerMap[header] = index + 1; });
  headerMap.WORD_ORDER_JSON = 20;
  headerMap.STRUCTURE_JSON = 21;
  headerMap.SUBSTITUTIONS_JSON = 22;
  const content = normalizeGeneratedContent(SAMPLE, { track: 'SMALL_TALK', level: 'BASIC' });

  test('fills every existing 콘텐츠대기열 column by header name', () => {
    const row = buildQueueRowValues(headerMap, content, {
      contentId: 'SMALL_TALK-20261120-warm-coffee-morning',
      sendDate: '2026-11-20',
      status: 'DRAFT',
      sources: 'OPENAI:gpt-5.5',
      generatedAt: '2026-11-19T09:00:00Z'
    });
    assert.equal(row[headerMap.CONTENT_ID - 1], 'SMALL_TALK-20261120-warm-coffee-morning');
    assert.equal(row[headerMap['발송일'] - 1], '2026-11-20');
    assert.equal(row[headerMap['트랙'] - 1], 'SMALL_TALK');
    assert.equal(row[headerMap['레벨'] - 1], 'BASIC');
    assert.equal(row[headerMap['상태'] - 1], 'DRAFT');
    assert.equal(row[headerMap.TOPIC_EN - 1], SAMPLE.topicEn);
    assert.equal(row[headerMap.SNACK_KO - 1], SAMPLE.snackKo);
    assert.equal(row[headerMap.SOURCES - 1], 'OPENAI:gpt-5.5');
    assert.equal(row[headerMap['발송시각'] - 1], '');
    assert.equal(row[headerMap['오류'] - 1], '');
  });

  test('CHUNKS_JSON holds the three words of step 1', () => {
    const row = buildQueueRowValues(headerMap, content, { contentId: 'C1', sendDate: '2026-11-20' });
    const words = JSON.parse(row[headerMap.CHUNKS_JSON - 1]);
    assert.equal(words.length, 3);
    assert.deepEqual(words[0], SAMPLE.words[0]);
  });

  test('WORD_ORDER_JSON holds the three sentences with their word-order pieces', () => {
    const row = buildQueueRowValues(headerMap, content, { contentId: 'C1' });
    const rows = JSON.parse(row[19]);
    assert.equal(rows.length, 3);
    assert.equal(rows[0].ko, SAMPLE.sentences[0].ko);
    assert.equal(rows[0].order.length, 5);
    assert.deepEqual(rows[0].order[0], { role: '누가', text: '나는' });
    assert.equal(rows[1].en, SAMPLE.sentences[1].en);
  });

  test('STRUCTURE_JSON holds the picked sentence and the AAA script', () => {
    const row = buildQueueRowValues(headerMap, content, { contentId: 'C1' });
    const structure = JSON.parse(row[20]);
    assert.equal(structure.type, 'AAA');
    assert.equal(structure.pick, 1);
    assert.deepEqual(structure.steps.map((step) => step.label), ['Answer', 'Add', 'Ask']);
    assert.equal(structure.steps[0].en, SAMPLE.aaa.answer.en);
  });

  test('MODEL_EN / MODEL_KO keep the three AAA lines, and YOUR_TURN the practice cue', () => {
    const row = buildQueueRowValues(headerMap, content, { contentId: 'C1' });
    assert.equal(row[headerMap.MODEL_EN - 1],
      'Answer: ' + SAMPLE.aaa.answer.en + '\nAdd: ' + SAMPLE.aaa.add.en + '\nAsk: ' + SAMPLE.aaa.ask.en);
    assert.includes(row[headerMap.MODEL_KO - 1], 'Answer: ' + SAMPLE.aaa.answer.ko);
    assert.equal(row[headerMap.YOUR_TURN_EN - 1], RM_DAILY_TALK_PRACTICE_CUE.en);
    assert.equal(row[headerMap.YOUR_TURN_KO - 1], RM_DAILY_TALK_PRACTICE_CUE.ko);
  });

  test('writes a Kakao teaser with the ad label and without a URL yet', () => {
    const row = buildQueueRowValues(headerMap, content, { contentId: 'C1' });
    const teaser = row[headerMap['카카오본문'] - 1];
    assert.includes(teaser, '(광고) 라이언멤버스 Ryan Daily Talk');
    assert.includes(teaser, SAMPLE.topicKo);
    assert.excludes(teaser, 'http');
  });

  test('defaults the status to DRAFT and ignores unmapped headers', () => {
    const narrow = { CONTENT_ID: 1, 트랙: 2, 상태: 3 };
    const row = buildQueueRowValues(narrow, content, { contentId: 'C1' });
    assert.deepEqual(row, ['C1', 'SMALL_TALK', 'DRAFT']);
  });

  test('a question card keeps its question on the row for the next day\'s pick', () => {
    const questionCard = normalizeGeneratedContent(QUESTION_BODY, { track: 'SMALL_TALK', questionEn: LIVES_QUESTION });
    const row = buildQueueRowValues(headerMap, questionCard, { contentId: 'C3' });
    assert.deepEqual(JSON.parse(row[headerMap.SUBSTITUTIONS_JSON - 1]), { questionEn: LIVES_QUESTION });
    // A row generated before the question pool leaves the column empty.
    assert.equal(buildQueueRowValues(headerMap, content, { contentId: 'C4' })[headerMap.SUBSTITUTIONS_JSON - 1], '');
  });

  test('a business card stores its Message House in STRUCTURE_JSON and MODEL_*', () => {
    const business = normalizeGeneratedContent(BUSINESS_SAMPLE, { track: 'BUSINESS', level: 'BASIC' });
    const row = buildQueueRowValues(headerMap, business, { contentId: 'BUSINESS-20261120-one-more-day' });
    const structure = JSON.parse(row[headerMap.STRUCTURE_JSON - 1]);
    assert.equal(structure.type, 'MESSAGE_HOUSE');
    assert.equal(structure.pick, 1);
    assert.deepEqual(structure.steps.map((step) => step.label),
      ['Conclusion', 'Reason', 'Detail', 'Suggestion']);
    assert.equal(structure.steps[0].en, BUSINESS_MESSAGE_HOUSE.conclusion.en);
    assert.equal(row[headerMap.MODEL_EN - 1].split('\n')[0],
      'Conclusion: ' + BUSINESS_MESSAGE_HOUSE.conclusion.en);
    assert.includes(row[headerMap.MODEL_KO - 1], 'Suggestion: ' + BUSINESS_MESSAGE_HOUSE.suggestion.ko);
    assert.equal(row[headerMap.YOUR_TURN_EN - 1], RM_DAILY_TALK_PRACTICE_CUES.MESSAGE_HOUSE.en);
    assert.equal(row[headerMap.YOUR_TURN_KO - 1], RM_DAILY_TALK_PRACTICE_CUES.MESSAGE_HOUSE.ko);
  });

  test('a three-sentence Message House stores only its three steps', () => {
    const business = normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, {
      messageHouse: BUSINESS_MESSAGE_HOUSE_SHORT
    }), { track: 'BUSINESS' });
    const row = buildQueueRowValues(headerMap, business, { contentId: 'C2' });
    const structure = JSON.parse(row[headerMap.STRUCTURE_JSON - 1]);
    assert.equal(structure.steps.length, 3);
    assert.equal(row[headerMap.MODEL_EN - 1].split('\n').length, 3);
  });
});

describe('findMissingTracks', () => {
  const queue = [
    { contentId: 'A', track: 'SMALL_TALK', dateKey: '2026-11-20' },
    { contentId: 'B', track: 'BUSINESS', dateKey: '2026-11-19' }
  ];

  test('returns only the tracks without a row for that day', () => {
    assert.deepEqual(findMissingTracks(queue, '2026-11-20', ['SMALL_TALK', 'BUSINESS']), ['BUSINESS']);
  });

  test('returns nothing when both tracks exist (idempotent daily run)', () => {
    const both = queue.concat([{ contentId: 'C', track: 'BUSINESS', dateKey: '2026-11-20' }]);
    assert.deepEqual(findMissingTracks(both, '2026-11-20', ['SMALL_TALK', 'BUSINESS']), []);
  });

  test('ignores rows of another day', () => {
    assert.deepEqual(findMissingTracks(queue, '2026-11-21', ['SMALL_TALK']), ['SMALL_TALK']);
  });

  test('a verification TEST row does not count as the day\'s content', () => {
    const withTest = [{ contentId: 'T1', track: 'SMALL_TALK', dateKey: '2026-11-20', status: 'TEST' }];
    assert.deepEqual(findMissingTracks(withTest, '2026-11-20', ['SMALL_TALK']), ['SMALL_TALK']);
  });

  test('a failed attempt is retried, while APPROVED and DRAFT are respected', () => {
    const rows = [
      { contentId: 'F1', track: 'SMALL_TALK', dateKey: '2026-11-20', status: 'FAILED' },
      { contentId: 'D1', track: 'BUSINESS', dateKey: '2026-11-20', status: 'draft' }
    ];
    assert.deepEqual(findMissingTracks(rows, '2026-11-20', ['SMALL_TALK', 'BUSINESS']), ['SMALL_TALK']);
  });
});

describe('recentTopicsForTrack', () => {
  test('returns that track only, newest first', () => {
    const queue = [
      { track: 'SMALL_TALK', topicEn: 'Coffee order' },
      { track: 'BUSINESS', topicEn: 'Deadline update' },
      { track: 'SMALL_TALK', topicEn: 'Weekend plans' }
    ];
    assert.deepEqual(recentTopicsForTrack(queue, 'SMALL_TALK', 5), ['Weekend plans', 'Coffee order']);
  });

  test('limits the lookback', () => {
    const queue = [];
    for (let i = 0; i < 20; i += 1) queue.push({ track: 'SMALL_TALK', topicEn: 'Topic ' + i });
    assert.equal(recentTopicsForTrack(queue, 'SMALL_TALK', 3).length, 3);
  });
});

describe('the 영어입담비법서 question of the day', () => {
  test('the pool is the book\'s questions in volume · unit order', () => {
    const pool = dailyTalkQuestionPool_();
    assert.equal(pool.length, 55);
    assert.equal(pool[0], 'On rainy or sunny days, what do you like to do?');
    assert.equal(pool[pool.length - 1], 'Have you been ripped off?');
    assert.equal(new Set(pool).size, 55);
  });

  test('with nothing used yet the card starts at the book\'s first question', () => {
    assert.equal(pickDailyTalkQuestion_({}), 'On rainy or sunny days, what do you like to do?');
  });

  test('the four weather cards already sent end unit 1, so the next card opens unit 2 (food)', () => {
    // 11/20~11/23에 나간 네 문항은 1단원 날씨의 마지막 네 자리다.
    const sent = [
      'Do you like cold weather?',
      "Isn't it freezing today?",
      'Do you like rainy days?',
      'How do you feel about summer?'
    ];
    const pool = dailyTalkQuestionPool_();
    assert.equal(pool[0], 'On rainy or sunny days, what do you like to do?');
    const weather = RM_DAILY_TALK_SOCIAL_QUESTIONS[0];
    assert.deepEqual(weather.questions.slice(-4), sent);
    // 11/24 카드: 마지막으로 나간 "How do you feel about summer?" 다음은 2단원 음식 첫 질문.
    assert.equal(pickDailyTalkQuestion_({ lastQuestion: sent[3], recentQuestions: sent }),
      'What kind of food do you like?');
    assert.equal(pickDailyTalkQuestion_({ lastQuestion: sent[2], recentQuestions: sent.slice(0, 3) }),
      'How do you feel about summer?');
    // 음식 단원도 순서대로: 첫 질문 다음은 두 번째 질문.
    assert.equal(pickDailyTalkQuestion_({ lastQuestion: 'What kind of food do you like?' }),
      'Do you cook often at home?');
  });

  test('the next card takes the question after the last one, in book order', () => {
    assert.equal(pickDailyTalkQuestion_({ lastQuestion: 'Do you like cold weather?' }), "Isn't it freezing today?");
    assert.equal(pickDailyTalkQuestion_({ lastQuestion: "Isn't it freezing today?" }), 'Do you like rainy days?');
    // 1권 마지막 단원의 마지막 질문 다음은 2권 1단원 취미.
    assert.equal(pickDailyTalkQuestion_({ lastQuestion: 'What is your dream vacation?' }),
      'What do you like to do in your spare time?');
  });

  test('a recently asked question is skipped and the pool wraps around', () => {
    const last = 'Have you been ripped off?';
    assert.equal(pickDailyTalkQuestion_({ lastQuestion: last }), 'On rainy or sunny days, what do you like to do?');
    assert.equal(pickDailyTalkQuestion_({
      lastQuestion: 'On rainy or sunny days, what do you like to do?',
      recentQuestions: ["It looks like it's going to snow. What do you think?"]
    }), 'Do you like cold weather?');
  });

  test('an owner seed that is one of the book\'s questions wins, otherwise the rotation decides', () => {
    assert.equal(pickDailyTalkQuestion_({ seed: 'do you like rainy days', lastQuestion: 'Do you like cold weather?' }),
      'Do you like rainy days?');
    assert.equal(pickDailyTalkQuestion_({ seed: 'cold morning small talk with a neighbor' }),
      'On rainy or sunny days, what do you like to do?');
  });

  test('recentQuestionsForTrack reads the question kept on each small-talk row', () => {
    const queue = [
      { track: 'SMALL_TALK', substitutionsJson: JSON.stringify({ questionEn: 'How was your weekend?' }) },
      { track: 'SMALL_TALK', substitutionsJson: '' },
      { track: 'BUSINESS', substitutionsJson: JSON.stringify({ questionEn: 'Where are you from?' }) },
      { track: 'SMALL_TALK', substitutionsJson: JSON.stringify({ questionEn: 'Where are you from?' }) }
    ];
    assert.deepEqual(recentQuestionsForTrack(queue, 'SMALL_TALK'), ['How was your weekend?', 'Where are you from?']);
    assert.deepEqual(recentQuestionsForTrack(queue, 'SMALL_TALK', 1), ['Where are you from?']);
  });
});

describe('resolveModelChain', () => {
  test('puts the configured model first and de-duplicates', () => {
    const chain = resolveModelChain('gpt-5');
    assert.equal(chain[0], 'gpt-5');
    assert.equal(chain.filter((model) => model === 'gpt-5').length, 1);
    assert.includes(chain, RM_DAILY_TALK_GEN.DEFAULT_MODEL);
  });

  test('works with no configured model', () => {
    const chain = resolveModelChain('');
    assert.equal(chain[0], RM_DAILY_TALK_GEN.DEFAULT_MODEL);
  });

  test('never contains an empty entry', () => {
    assert.ok(resolveModelChain('  ').every((model) => model.length > 0));
  });
});

describe('isStorableGeneratedItem', () => {
  test('accepts a validated item with an id', () => {
    assert.equal(isStorableGeneratedItem({
      contentId: 'C1',
      content: normalizeGeneratedContent(SAMPLE, { track: 'SMALL_TALK', level: 'BASIC' })
    }), true);
  });

  test('rejects a missing id or invalid content', () => {
    assert.equal(isStorableGeneratedItem(null), false);
    assert.equal(isStorableGeneratedItem({ contentId: '', content: normalizeGeneratedContent(SAMPLE, {}) }), false);
    assert.equal(isStorableGeneratedItem({ contentId: 'C1', content: normalizeGeneratedContent({}, {}) }), false);
  });
});

describe('five-step constants', () => {
  test('the roles are the English word order the learner sees', () => {
    assert.deepEqual(RM_DAILY_TALK_ROLES.slice(), ['누가', '한다', '무엇을', '어디서', '언제', '어떻게']);
  });

  test('AAA is Answer / Add / Ask for both tracks', () => {
    assert.equal(RM_DAILY_TALK_AAA.TYPE, 'AAA');
    assert.deepEqual(RM_DAILY_TALK_AAA.STEPS.map((step) => step.label), ['Answer', 'Add', 'Ask']);
    assert.equal(RM_DAILY_TALK_AAA.STEPS[2].hint, '상대에게 되묻기');
  });

  test('legacy track scaffolding is still readable for old rows', () => {
    assert.equal(dailyTalkStructureTypeFor('SMALL_TALK'), 'AAA');
    assert.equal(dailyTalkStructureTypeFor('BUSINESS'), 'NEWS_DRILLS');
    assert.deepEqual(dailyTalkStructureLabels('MESSAGE_HOUSE'), ['Conclusion', 'Reason', 'Detail', 'Suggestion']);
    assert.deepEqual(dailyTalkStructureLabels('NEWS_DRILLS'), []);
  });
});

describe('parseNewsRssFeed', () => {
  const RSS = '<rss><channel>' +
    '<item>' +
    '<title>연준, 기준금리 동결 - 매일경제</title>' +
    '<link>https://news.google.com/rss/articles/1</link>' +
    '<pubDate>Fri, 21 Nov 2026 00:10:00 GMT</pubDate>' +
    '<source url="https://www.mk.co.kr">매일경제</source>' +
    '<description><![CDATA[<a href="x">연준</a>이 기준금리를 &amp; 동결했다.]]></description>' +
    '</item>' +
    '<item>' +
    '<title>원·달러 환율 1,380원대 마감</title>' +
    '<link>https://www.yna.co.kr/view/2</link>' +
    '<pubDate>Thu, 20 Nov 2026 22:05:00 GMT</pubDate>' +
    '<description>환율이 1,380원대에서 마감했다.</description>' +
    '</item>' +
    '</channel></rss>';

  test('reads the Google News item shape: publisher, title, date, link, summary', () => {
    const items = parseNewsRssFeed(RSS, { publisher: '연합뉴스' });
    assert.equal(items.length, 2);
    assert.equal(items[0].publisher, '매일경제');
    assert.equal(items[0].title, '연준, 기준금리 동결');
    assert.equal(items[0].url, 'https://news.google.com/rss/articles/1');
    assert.equal(items[0].dateKey, '2026-11-21');
    assert.equal(items[0].summary, '연준이 기준금리를 & 동결했다.');
  });

  test('falls back to the feed name and converts the date to Seoul time', () => {
    const items = parseNewsRssFeed(RSS, { publisher: '연합뉴스' });
    assert.equal(items[1].publisher, '연합뉴스');
    // 22:05 UTC on the 20th is 07:05 on the 21st in Seoul.
    assert.equal(items[1].dateKey, '2026-11-21');
  });

  test('ignores an item without a title', () => {
    assert.equal(parseNewsRssFeed('<rss><item><link>x</link></item></rss>', {}).length, 0);
    assert.equal(parseNewsRssFeed('', {}).length, 0);
  });
});

describe('selectNewsCandidates', () => {
  const base = { publisher: '매일경제', url: 'https://a', dateKey: '2026-11-21', summary: '' };
  const now = '2026-11-21T02:00:00Z';

  test('drops politics, sport and non-business stories', () => {
    const items = [
      Object.assign({}, base, { title: '국회 예산안 처리 놓고 여야 대립', publishedMs: Date.parse(now) }),
      Object.assign({}, base, { title: '프로야구 한국시리즈 7차전 열려', publishedMs: Date.parse(now) }),
      Object.assign({}, base, { title: '연준 기준금리 동결 결정', publishedMs: Date.parse(now) })
    ];
    const picked = selectNewsCandidates(items, { now });
    assert.equal(picked.length, 1);
    assert.equal(picked[0].title, '연준 기준금리 동결 결정');
  });

  test('keeps one copy of a story two feeds reported', () => {
    const items = [
      Object.assign({}, base, { title: '연준 기준금리 동결 결정', publishedMs: Date.parse(now) }),
      Object.assign({}, base, { title: '연준 기준금리 동결 결정!!', publisher: '연합뉴스', publishedMs: Date.parse(now) })
    ];
    assert.equal(selectNewsCandidates(items, { now }).length, 1);
  });

  test('sorts newest first, numbers the list and respects the limit', () => {
    const items = [
      Object.assign({}, base, { title: '어제 나온 수출 지표 개선', publishedMs: Date.parse('2026-11-20T03:00:00Z') }),
      Object.assign({}, base, { title: '오늘 나온 금리 동결 발표', publishedMs: Date.parse('2026-11-21T00:00:00Z') }),
      Object.assign({}, base, { title: '환율 1,380원대 마감 소식', publishedMs: Date.parse('2026-11-21T01:00:00Z') })
    ];
    const picked = selectNewsCandidates(items, { now, limit: 2 });
    assert.equal(picked.length, 2);
    assert.equal(picked[0].title, '환율 1,380원대 마감 소식');
    assert.equal(picked[0].index, 1);
    assert.equal(picked[1].index, 2);
  });

  test('leaves out a story older than the freshness window', () => {
    const items = [
      Object.assign({}, base, { title: '사흘 전 지난 소식 정리', publishedMs: Date.parse('2026-11-18T00:00:00Z') })
    ];
    assert.equal(selectNewsCandidates(items, { now, freshHours: 48 }).length, 0);
  });
});

/**
 * 2026-12-13, after the 인증 수출입 기업 card: the business card takes the
 * morning's core economy news, not the press release that repeats three
 * ordinary business words. The user's words: "비지니스는 요즘 내용이 좀 식상해.
 * 아주 핵심이 되는 경제뉴스이면 좋겠네".
 */
describe('core economy news ranking', () => {
  const base = { publisher: '매일경제', url: 'https://a', dateKey: '2026-12-13', summary: '' };
  const now = '2026-12-13T02:00:00Z';
  const story = (title, hoursAgo) => Object.assign({}, base, {
    title,
    publishedMs: Date.parse(now) - (hoursAgo === undefined ? 1 : hoursAgo) * 3600000
  });

  test('drops the press-release one-liners the feed is full of', () => {
    const items = [
      story('인증 수출입 기업 6% 늘어…수출 중소기업 지원 확대'),
      story('A사, B사와 업무협약 체결…수출 물류 협력'),
      story('C공단, 수출기업 대상 세미나 개최'),
      story('D은행, 지역 소상공인의 날 기념식 열고 상생 협약'),
      story('E재단, 스타트업 공모전 참가 기업 모집')
    ];
    assert.deepEqual(selectNewsCandidates(items, { now }), []);
  });

  test('a rate decision outranks a notice that repeats ordinary business words', () => {
    const items = [
      story('중기부, 수출 기업 금융 지원 확대…기업당 최대 3억'),
      story('연준, 기준금리 동결…내년 인하엔 신중', 5)
    ];
    const picked = selectNewsCandidates(items, { now });
    assert.equal(picked.length, 2);
    assert.equal(picked[0].title, '연준, 기준금리 동결…내년 인하엔 신중');
  });

  test('the market and big-tech words carry the most weight', () => {
    const big = story('삼성전자 4분기 영업이익 급증…HBM 수요 폭발');
    const small = story('달러 표시 채권 발행 늘어');
    assert.ok(newsTopicScore_(big.title) > newsTopicScore_(small.title) * 1.5);
  });

  test('hands the model up to 20 candidates to choose from', () => {
    assert.equal(RM_DAILY_TALK_NEWS.CANDIDATE_LIMIT, 20);
    const items = [];
    for (let i = 0; i < 25; i += 1) items.push(story('반도체 수출 단신 ' + i + '호 확대', i + 1));
    const picked = selectNewsCandidates(items, { now });
    assert.equal(picked.length, 20);
    assert.equal(picked[0].index, 1);
    assert.equal(picked[19].index, 20);
  });
});

describe('business news card', () => {
  test('the schema asks for the briefing and exactly five keywords with two drills', () => {
    const schema = buildDailyTalkContentSchema('NEWS_DRILLS');
    assert.deepEqual(schema.required, ['topicEn', 'topicKo', 'news', 'keywords']);
    assert.equal(schema.properties.keywords.minItems, 5);
    assert.equal(schema.properties.keywords.maxItems, 5);
    const keyword = schema.properties.keywords.items;
    assert.deepEqual(keyword.required, ['en', 'ko', 'usageKo', 'drills']);
    assert.equal(keyword.properties.drills.minItems, 2);
    assert.deepEqual(keyword.properties.drills.items.required, ['en', 'ko', 'highlight']);
    assert.equal(schema.properties.news.properties.summaryKo.minItems, 3);
    assert.equal(schema.properties.news.properties.summaryKo.maxItems, 4);
    assert.equal(schema.properties.news.properties.sourceIndexes.maxItems, 3);
    assert.equal(schema.properties.news.additionalProperties, false);
  });

  test('normalizes the payload and resolves the real publisher and date', () => {
    const content = normalizeGeneratedContent(NEWS_SAMPLE, { track: 'BUSINESS', level: 'basic', news: NEWS_CANDIDATES });
    assert.equal(content.structureType, 'NEWS_DRILLS');
    assert.equal(content.level, 'BASIC');
    assert.equal(content.topicEn, 'Rates On Hold');
    assert.equal(content.news.summaryKo.length, 3);
    assert.equal(content.news.sources.length, 1);
    assert.equal(content.news.sources[0].publisher, '매일경제');
    assert.equal(content.news.sources[0].date, '2026-11-21');
    assert.equal(content.news.sources[0].url, 'https://www.mk.co.kr/news/economy/1');
    assert.equal(content.keywords.length, 5);
    assert.equal(content.keywords[0].drills[1].highlight, 'holding prices steady');
  });

  test('an out-of-range sourceIndex leaves the card without a source', () => {
    const content = normalizeGeneratedContent(
      Object.assign({}, NEWS_SAMPLE, { news: Object.assign({}, NEWS_SAMPLE.news, { sourceIndexes: [9] }) }),
      { track: 'BUSINESS', news: NEWS_CANDIDATES }
    );
    assert.equal(content.news.sources.length, 0);
    const result = validateGeneratedContent(content);
    assert.ok(result.errors.some((error) => error.field === 'news.sources'));
  });

  test('accepts a complete card', () => {
    const content = normalizeGeneratedContent(NEWS_SAMPLE, { track: 'BUSINESS', news: NEWS_CANDIDATES });
    assert.deepEqual(validateGeneratedContent(content), { ok: true, errors: [] });
  });

  test('requires five keywords, two drills each and a highlighted pattern in the sentence', () => {
    const four = normalizeGeneratedContent(
      Object.assign({}, NEWS_SAMPLE, { keywords: NEWS_SAMPLE.keywords.slice(0, 4) }),
      { track: 'BUSINESS', news: NEWS_CANDIDATES }
    );
    assert.ok(validateGeneratedContent(four).errors.some((error) => error.field === 'keywords'));

    const oneDrill = normalizeGeneratedContent(Object.assign({}, NEWS_SAMPLE, {
      keywords: [Object.assign({}, NEWS_SAMPLE.keywords[0], { drills: NEWS_SAMPLE.keywords[0].drills.slice(0, 1) })].concat(NEWS_SAMPLE.keywords.slice(1))
    }), { track: 'BUSINESS', news: NEWS_CANDIDATES });
    assert.ok(validateGeneratedContent(oneDrill).errors.some((error) => error.field === 'keywords[0].drills'));

    const detached = normalizeGeneratedContent(Object.assign({}, NEWS_SAMPLE, {
      keywords: [Object.assign({}, NEWS_SAMPLE.keywords[0], {
        drills: [{ en: 'The Fed held rates steady.', ko: '연준이 금리를 동결했습니다.', highlight: 'cut rates' }, NEWS_SAMPLE.keywords[0].drills[1]]
      })].concat(NEWS_SAMPLE.keywords.slice(1))
    }), { track: 'BUSINESS', news: NEWS_CANDIDATES });
    assert.ok(validateGeneratedContent(detached).errors.some((error) => error.field === 'keywords[0].drills[0].highlight'));
  });

  test('rejects a summary that is too short, or a keyword written in Hangul', () => {
    const shortSummary = normalizeGeneratedContent(Object.assign({}, NEWS_SAMPLE, {
      news: Object.assign({}, NEWS_SAMPLE.news, { summaryKo: NEWS_SAMPLE.news.summaryKo.slice(0, 2) })
    }), { track: 'BUSINESS', news: NEWS_CANDIDATES });
    assert.ok(validateGeneratedContent(shortSummary).errors.some((error) => error.field === 'news.summaryKo'));

    const hangulKeyword = normalizeGeneratedContent(Object.assign({}, NEWS_SAMPLE, {
      keywords: [Object.assign({}, NEWS_SAMPLE.keywords[0], { en: '금리 동결' })].concat(NEWS_SAMPLE.keywords.slice(1))
    }), { track: 'BUSINESS', news: NEWS_CANDIDATES });
    assert.ok(validateGeneratedContent(hangulKeyword).errors.some((error) => error.field === 'keywords[0].en'));
  });

  test('rejects a repeated keyword and a Korean drill sentence', () => {
    const repeated = normalizeGeneratedContent(Object.assign({}, NEWS_SAMPLE, {
      keywords: [NEWS_SAMPLE.keywords[0], Object.assign({}, NEWS_SAMPLE.keywords[1], { en: 'hold rates steady' })].concat(NEWS_SAMPLE.keywords.slice(2))
    }), { track: 'BUSINESS', news: NEWS_CANDIDATES });
    assert.ok(validateGeneratedContent(repeated).errors.some((error) => error.field === 'keywords[1].en'));

    const koreanDrill = normalizeGeneratedContent(Object.assign({}, NEWS_SAMPLE, {
      keywords: [Object.assign({}, NEWS_SAMPLE.keywords[0], {
        drills: [Object.assign({}, NEWS_SAMPLE.keywords[0].drills[0], { en: '연준이 금리를 동결했다' }), NEWS_SAMPLE.keywords[0].drills[1]]
      })].concat(NEWS_SAMPLE.keywords.slice(1))
    }), { track: 'BUSINESS', news: NEWS_CANDIDATES });
    assert.ok(validateGeneratedContent(koreanDrill).errors.some((error) => error.field === 'keywords[0].drills[0].en'));
  });
});

describe('the news card in the queue', () => {
  const headerMap = {};
  RM_DAILY_TALK_GEN.QUEUE_HEADERS.forEach((header, index) => { headerMap[header] = index + 1; });
  headerMap.WORD_ORDER_JSON = 20;
  headerMap.STRUCTURE_JSON = 21;
  headerMap.SUBSTITUTIONS_JSON = 22;
  const content = normalizeGeneratedContent(NEWS_SAMPLE, { track: 'BUSINESS', level: 'BASIC', news: NEWS_CANDIDATES });
  const row = buildQueueRowValues(headerMap, content, {
    contentId: 'BUSINESS-20261121-rates-on-hold',
    sendDate: '2026-11-21',
    status: 'TEST',
    sources: 'OPENAI:gpt-5.5\nhttps://www.mk.co.kr/news/economy/1'
  });

  test('CHUNKS_JSON holds the five keywords with their Korean usage', () => {
    const words = JSON.parse(row[headerMap.CHUNKS_JSON - 1]);
    assert.equal(words.length, 5);
    assert.equal(words[0].en, 'hold rates steady');
    assert.equal(words[0].ko, '금리를 동결하다');
    assert.includes(words[0].usageKo, '연준');
  });

  test('STRUCTURE_JSON holds the briefing, its real sources and the keywords', () => {
    const structure = JSON.parse(row[headerMap.STRUCTURE_JSON - 1]);
    assert.equal(structure.type, 'NEWS_DRILLS');
    assert.equal(structure.news.headlineEn, NEWS_SAMPLE.news.headlineEn);
    assert.equal(structure.news.summaryKo.length, 3);
    assert.equal(structure.news.sources[0].publisher, '매일경제');
    assert.equal(structure.keywords.length, 5);
    assert.equal(structure.keywords[0].drills.length, 2);
    assert.equal(structure.keywords[0].drills[0].highlight, 'held rates steady');
  });

  test('WORD_ORDER_JSON stays empty and MODEL_* carries the headline and summary', () => {
    assert.equal(row[19], '');
    assert.equal(row[headerMap.MODEL_EN - 1], NEWS_SAMPLE.news.headlineEn);
    assert.equal(row[headerMap.MODEL_KO - 1], NEWS_SAMPLE.news.summaryKo.join('\n'));
    assert.equal(row[headerMap.YOUR_TURN_EN - 1], RM_DAILY_TALK_PRACTICE_CUES.NEWS_DRILLS.en);
    assert.equal(row[headerMap.YOUR_TURN_KO - 1], RM_DAILY_TALK_PRACTICE_CUES.NEWS_DRILLS.ko);
  });

  test('the Kakao teaser carries the first line, the count and the source', () => {
    const teaser = row[headerMap['카카오본문'] - 1];
    assert.includes(teaser, '(광고) 라이언멤버스 Ryan Daily Talk');
    assert.includes(teaser, NEWS_SAMPLE.topicKo);
    assert.includes(teaser, NEWS_SAMPLE.news.summaryKo[0]);
    assert.includes(teaser, '오늘의 키워드 5개 · 패턴 문장 10개');
    assert.includes(teaser, '출처: 매일경제 2026-11-21');
    assert.excludes(teaser, 'http');
  });
});

describe('buildContentRepairPrompt', () => {
  test('keeps the schema and lists the failed checks', () => {
    const prompt = buildContentPrompt('BUSINESS', { news: NEWS_CANDIDATES });
    const repair = buildContentRepairPrompt(prompt, {
      ok: false,
      errors: [{ field: 'keywords[0].drills[0].highlight', message: '패턴이 문장에 그대로 들어 있지 않습니다.' }]
    });
    assert.equal(repair.schemaName, prompt.schemaName);
    assert.deepEqual(repair.schema, prompt.schema);
    assert.includes(repair.user, prompt.user);
    assert.includes(repair.user, 'keywords[0].drills[0].highlight');
    assert.includes(repair.user, 'Return the whole JSON again');
  });
});

describe('generator safety boundary', () => {
  test('the generator module never calls a Kakao/SOLAPI send path', () => {
    const source = fs.readFileSync(path.join(ROOT, 'apps-script', 'DailyTalkContentGenerator.gs'), 'utf8');
    ['callSolapi_', 'dispatchKakaoMessages_', 'runDailyTalkPipeline', 'sendDailyTalkTestToOwner'].forEach((name) => {
      assert.excludes(source, name);
    });
  });

  test('the API key is read from Script Properties only', () => {
    const source = fs.readFileSync(path.join(ROOT, 'apps-script', 'DailyTalkContentGenerator.gs'), 'utf8');
    assert.includes(source, "getScriptProperty_('OPENAI_API_KEY')");
    assert.excludes(source, 'sk-');
  });
});


// --- LEVEL UP · 중급 MESSAGE HOUSE in the daily generator (2026-11-30) --------

/**
 * The section the owner approved for the 2026-12-01 김장 card, exactly as it
 * sat in 콘텐츠대기열 39행 LEVEL_UP_JSON: three paragraphs, seven sentences,
 * four expressions with their grammar points.
 */
const KIMJANG_LEVEL_UP = {
  lead: '같은 주제를 오픽 답변 길이로 늘려 말해 봅니다. 시제를 바꾸고 관계대명사와 분사구문을 넣었어요.',
  paragraphs: [
    'After finishing the exhausting work of kimjang, most Koreans sit down to enjoy tender boiled pork wrapped in freshly made kimchi. While traditional makgeolli or soju is always a classic choice, I have found that wine and whisky can make surprisingly great pairings as well.',
    'For instance, a crisp, off-dry Riesling offers bright acidity and a touch of sweetness, which cuts right through the richness of the pork and tames the spice of the kimchi. On the other hand, if you are in the mood for something deeper, a sherry-cask single malt whisky such as GlenDronach works wonders. Aged in sherry casks, it carries a rich, dried-fruit sweetness that brings out the savory flavor of the meat without overpowering it.',
    'I actually tried that combination with a bottle of GlenDronach last winter, and it completely changed how I think about pairing drinks with Korean food. Have you ever tried pairing wine or whisky with a traditional Korean meal like bossam?'
  ],
  points: [
    { en: 'bright acidity / cut through the richness', ko: '상큼한 산미 / 기름진 풍미를 깔끔하게 잡아주다', note: 'which 계속적 용법' },
    { en: 'Aged in sherry casks, ~', ko: '셰리 캐스크에서 숙성되어 ~', note: '수동 분사구문' },
    { en: 'dried-fruit sweetness / bring out the savory flavor', ko: '말린 과일의 단맛 / 고기의 감칠맛을 끌어올리다', note: 'that 관계대명사' },
    { en: 'work wonders / without overpowering it', ko: '환상적으로 어울리다 / 음식 맛을 누르지 않으면서', note: '' }
  ]
};

describe('Daily Talk prompt — LEVEL UP section', () => {
  test('the system prompt asks every small-talk card for the 중급 answer', () => {
    const prompt = buildContentPrompt('SMALL_TALK', {});
    assert.includes(prompt.system, 'Each card also carries one LEVEL UP section under Step 5');
    assert.includes(prompt.system, 'three paragraphs, six to eight longer sentences');
    assert.includes(prompt.system, 'the same everyday thing');
    // 2026-12-01: mid-level tense is required, not optional.
    assert.includes(prompt.system, 'at least one present perfect progressive');
    assert.includes(prompt.system, 'at least one past perfect');
    assert.includes(prompt.system, 'relative clause (which / that / who)');
    // ... and a participle phrase is a garnish used once, not a pattern.
    assert.includes(prompt.system, 'participle phrase');
    assert.includes(prompt.system, 'at most ONE');
    assert.includes(prompt.system, 'never two paragraphs opening the same way');
    // ... and the points double as a grammar sheet.
    assert.includes(prompt.system, 'as a grammar sheet');
    assert.includes(prompt.system, 'at least two notes name a grammar point');
    assert.includes(prompt.system, 'it is a longer answer, never a different one');
    assert.includes(prompt.system, 'the 16-word rule above is for Steps 1-5');
    // Still the plain, everyday voice: no essay, no literary image.
    assert.includes(prompt.system, 'no essay voice');
    assert.includes(prompt.system, 'A longer answer is not a cleverer one');
  });

  test('the user prompt spells out the fields, the paragraph jobs and the points', () => {
    const prompt = buildContentPrompt('SMALL_TALK', { questionEn: 'What kind of food do you like?' });
    assert.includes(prompt.user, '- levelUp: the same answer at OPIc length');
    assert.includes(prompt.user, '3 strings, 6-8 English sentences in total, 2-3 per paragraph');
    assert.includes(prompt.user, 'Paragraph 1 answers again in one longer sentence');
    assert.includes(prompt.user, 'Paragraph 2 is the reason, the example or the short story');
    assert.includes(prompt.user, 'Paragraph 3 says how it ends or what it means to the speaker');
    assert.includes(prompt.user, '"points" = 3-4 expressions taken from that text');
    // The grammar tag belongs in the Korean note, never inside the English expression.
    assert.includes(prompt.user, '"en" stays English only: the grammar name such as (현재완료진행) belongs in "note"');
    assert.includes(prompt.user, '"note" a Korean grammar tip that says what that expression does in the answer');
    assert.includes(prompt.user, 'Fill "note" for every point');
    assert.includes(prompt.user, 'at least one present perfect progressive');
    assert.includes(prompt.user, 'may appear ONCE in the whole section at most');
    assert.includes(prompt.user, 'it may not copy the card\'s three short sentences');
  });

  test('the hard rules repeat the shape, and a business card is never asked for it', () => {
    const small = buildContentPrompt('SMALL_TALK', {});
    assert.includes(small.user, 'The LEVEL UP is this same card said longer');
    assert.includes(small.user, '3 paragraphs, 6-8 sentences, 3-4 expressions');
    assert.includes(small.user, 'The LEVEL UP also has to teach');
    assert.includes(small.user, 'no more than 1 participle phrase in the whole section');
    assert.includes(small.user, 'at least 2 of them naming a grammar point');

    const business = buildContentPrompt('BUSINESS', { news: NEWS_CANDIDATES });
    assert.excludes(business.system, 'LEVEL UP');
    assert.excludes(business.user, 'levelUp');
    assert.excludes(JSON.stringify(business.schema), 'levelUp');
    assert.deepEqual(business.schema.required, ['topicEn', 'topicKo', 'news', 'keywords']);
  });
});

describe('Daily Talk generator — LEVEL UP normalize', () => {
  test('a small-talk answer keeps its LEVEL UP with the publisher\'s labels', () => {
    const content = normalizeGeneratedContent(SAMPLE, { track: 'SMALL_TALK' });
    assert.equal(content.structureType, 'AAA');
    assert.equal(content.levelUp.title, 'LEVEL UP · 중급 MESSAGE HOUSE');
    assert.equal(content.levelUp.pointsLabel, '핵심 표현 & 문법 포인트');
    // Six sentences across the three paragraphs of LEVEL_UP_SAMPLE.
    assert.equal(content.levelUp.englishLabel, 'ENGLISH · 6 SENTENCES');
    assert.equal(content.levelUp.paragraphs.length, 3);
    assert.equal(content.levelUp.points.length, 4);
  });

  test('the sentence count ignores decimals and abbreviations', () => {
    assert.equal(dailyTalkSentenceCount_('Aged in sherry casks, it works. It costs $3.5 there!'), 2);
    assert.equal(dailyTalkSentenceCount_('Mr. Kim met Dr. Lee, etc. Then he left.'), 2);
    assert.equal(dailyTalkSentenceCount_(''), 0);
  });

  test('an answer without the section, or an empty one, normalizes to null', () => {
    assert.equal(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: undefined }), { track: 'SMALL_TALK' }).levelUp, null);
    assert.equal(normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      levelUp: { lead: '', paragraphs: [], points: [] }
    }), { track: 'SMALL_TALK' }).levelUp, null);
  });

  test('a business card never carries a LEVEL UP, even if the model sends one', () => {
    assert.equal(normalizeGeneratedContent(Object.assign({}, NEWS_SAMPLE, { levelUp: KIMJANG_LEVEL_UP }), { track: 'BUSINESS' }).levelUp, null);
    assert.equal(normalizeGeneratedContent(Object.assign({}, BUSINESS_SAMPLE, { levelUp: KIMJANG_LEVEL_UP }), { track: 'BUSINESS' }).levelUp, null);
  });

  test('the strings are trimmed and an expression without English is dropped', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      levelUp: {
        lead: '  같은 답을 길게  ',
        paragraphs: [' One. ', 'Two.', 'Three.'],
        points: [
          { en: ' used to ', ko: ' 예전에 ', note: ' used to + 동사원형 ' },
          { en: '   ', ko: '버려질 뜻' }
        ]
      }
    }), { track: 'SMALL_TALK' });
    assert.equal(content.levelUp.lead, '같은 답을 길게');
    assert.deepEqual(content.levelUp.paragraphs, ['One.', 'Two.', 'Three.']);
    assert.equal(content.levelUp.points.length, 1);
    assert.equal(content.levelUp.points[0].note, 'used to + 동사원형');
  });
});

describe('Daily Talk validation — LEVEL UP section', () => {
  test('the approved 2026-12-02 해운대 빛축제 section passes on a small-talk card', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: LIGHT_FESTIVAL_LEVEL_UP }), { track: 'SMALL_TALK' });
    assert.deepEqual(validateGeneratedContent(content), { ok: true, errors: [] });
  });

  test('the 2026-12-01 김장 shape is asked again now: no present perfect progressive, no past perfect', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: KIMJANG_LEVEL_UP }), { track: 'SMALL_TALK' });
    const errors = validateGeneratedContent(content).errors;
    assert.ok(errors.some((error) => error.field === 'levelUp.paragraphs' && error.message.includes('현재완료진행')));
    assert.ok(errors.some((error) => error.field === 'levelUp.paragraphs' && error.message.includes('과거완료')));
  });

  test('one participle phrase is allowed, a second is not', () => {
    assert.equal(dailyTalkLevelUpParticipleCount_(LIGHT_FESTIVAL_LEVEL_UP.paragraphs), 1);

    // The rejected draft the learner read: three paragraphs, all opening the same way.
    const tooMany = Object.assign({}, LIGHT_FESTIVAL_LEVEL_UP, {
      paragraphs: [
        'Held along Gunam-ro through early January, the festival turns the quiet coastline into an open-air gallery. Stretching across the square, a 30-meter light tunnel catches your eye.',
        'When I walked through it last weekend, the interactive lights were already drawing huge crowds.',
        LIGHT_FESTIVAL_LEVEL_UP.paragraphs[2]
      ]
    });
    const errors = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: tooMany }), { track: 'SMALL_TALK' })).errors;
    assert.ok(errors.some((error) => error.field === 'levelUp.paragraphs' && error.message.includes('분사구문')));
  });

  test('a participle after a comma is counted too', () => {
    assert.equal(dailyTalkLevelUpParticipleCount_(['Lined with cafes, the street is busy, making it easy to stay.']), 2);
    // A -ing noun, an adverb and a relative clause are not participles.
    assert.equal(dailyTalkLevelUpParticipleCount_(['Nothing beats it, and indeed the walk is nice, which is why I go.']), 0);
  });

  test('the answer must carry a present perfect progressive and a past perfect', () => {
    const tenses = dailyTalkLevelUpTenses_(LIGHT_FESTIVAL_LEVEL_UP.paragraphs);
    assert.equal(tenses.presentPerfectProgressive, true);
    assert.equal(tenses.pastPerfect, true);
    // Contractions count too.
    assert.equal(dailyTalkLevelUpTenses_(['I\'ve been going there for years. I\'d never seen it so busy.']).presentPerfectProgressive, true);
    assert.equal(dailyTalkLevelUpTenses_(['I\'ve been going there for years. I\'d never seen it so busy.']).pastPerfect, true);
    assert.equal(dailyTalkLevelUpTenses_(['I have tried it once. I used to go a lot.']).presentPerfectProgressive, false);
    assert.equal(dailyTalkLevelUpTenses_(['I have tried it once. I used to go a lot.']).pastPerfect, false);
  });

  test('a card with only present and past tense is asked again', () => {
    const flat = Object.assign({}, LIGHT_FESTIVAL_LEVEL_UP, {
      paragraphs: [
        'The light festival is big and the beach is cold. I went there last year.',
        'A light tunnel catches your eye and everyone takes photos under it.',
        'The area is easy to walk around. Will you go this winter?'
      ]
    });
    const errors = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: flat }), { track: 'SMALL_TALK' })).errors;
    assert.ok(errors.some((error) => error.field === 'levelUp.paragraphs' && error.message.includes('현재완료진행')));
    assert.ok(errors.some((error) => error.field === 'levelUp.paragraphs' && error.message.includes('과거완료')));
  });

  test('every expression carries a Korean grammar note', () => {
    const emptyNote = Object.assign({}, LIGHT_FESTIVAL_LEVEL_UP, {
      points: LIGHT_FESTIVAL_LEVEL_UP.points.map((point, index) => (index === 3 ? Object.assign({}, point, { note: '' }) : point))
    });
    const errors = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: emptyNote }), { track: 'SMALL_TALK' })).errors;
    assert.ok(errors.some((error) => error.field === 'levelUp.points[3].note'));
  });

  test('at least two notes name a grammar point, not only a meaning', () => {
    const meaningsOnly = Object.assign({}, LIGHT_FESTIVAL_LEVEL_UP, {
      points: [
        { en: 'has been lighting up', ko: '계속 밝혀 오고 있다', note: '과거부터 지금까지 이어지는 행사' },
        { en: 'hadn\'t expected', ko: '예상하지 못했다', note: '방문 전 예상과 실제 경험의 차이' },
        { en: 'which is why', ko: '그래서 ~한 이유다', note: '앞 문장 전체를 받는 연결 장치' },
        { en: 'Lined with small cafes', ko: '작은 카페들이 늘어선', note: '장소 배경을 한 번만 덧붙임' }
      ]
    });
    const errors = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: meaningsOnly }), { track: 'SMALL_TALK' })).errors;
    assert.ok(errors.some((error) => error.field === 'levelUp.points' && error.message.includes('문법 포인트')));

    // Two grammar notes are enough for the other two to explain a meaning.
    const twoOfFour = Object.assign({}, meaningsOnly, {
      points: [
        Object.assign({}, meaningsOnly.points[0], { note: '현재완료진행 — 계속 이어지는 일' }),
        Object.assign({}, meaningsOnly.points[1], { note: '과거완료 — 그 전에 이미 있던 일' }),
        meaningsOnly.points[2],
        meaningsOnly.points[3]
      ]
    });
    const ok = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: twoOfFour }), { track: 'SMALL_TALK' }));
    assert.deepEqual(ok, { ok: true, errors: [] });
  });

  test('a small-talk card without the section is not storable', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: undefined }), { track: 'SMALL_TALK' });
    const result = validateGeneratedContent(content);
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((error) => error.field === 'levelUp'));
  });

  test('the paragraph count is exactly three', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, {
      levelUp: Object.assign({}, KIMJANG_LEVEL_UP, { paragraphs: KIMJANG_LEVEL_UP.paragraphs.slice(0, 2) })
    }), { track: 'SMALL_TALK' });
    assert.ok(validateGeneratedContent(content).errors.some((error) => error.field === 'levelUp.paragraphs'));
  });

  test('the answer is 6-8 sentences, not shorter and not longer', () => {
    const shorter = Object.assign({}, KIMJANG_LEVEL_UP, {
      paragraphs: [
        'I like boiled pork with fresh kimchi.',
        'It is a winter tradition in my family.',
        'Have you ever tried it?'
      ]
    });
    const short = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: shorter }), { track: 'SMALL_TALK' }));
    assert.ok(short.errors.some((error) => error.field === 'levelUp.paragraphs'));

    const longer = Object.assign({}, KIMJANG_LEVEL_UP, {
      paragraphs: [
        KIMJANG_LEVEL_UP.paragraphs[0] + ' My mother makes it every year. It takes all weekend.',
        KIMJANG_LEVEL_UP.paragraphs[1] + ' That is why I look forward to winter.',
        KIMJANG_LEVEL_UP.paragraphs[2] + ' Anyway, it is my favourite meal. Do you agree?'
      ]
    });
    const long = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: longer }), { track: 'SMALL_TALK' }));
    assert.ok(long.errors.some((error) => error.field === 'levelUp.paragraphs'));
  });

  test('English stays in the paragraphs and Korean in the guide and the meanings', () => {
    const hangul = Object.assign({}, KIMJANG_LEVEL_UP, {
      paragraphs: ['김장은 한국의 전통입니다.', KIMJANG_LEVEL_UP.paragraphs[1], KIMJANG_LEVEL_UP.paragraphs[2]]
    });
    const badText = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: hangul }), { track: 'SMALL_TALK' }));
    assert.ok(badText.errors.some((error) => error.field === 'levelUp.paragraphs[0]'));

    const englishLead = Object.assign({}, KIMJANG_LEVEL_UP, { lead: 'Say it in seven sentences.' });
    const badLead = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: englishLead }), { track: 'SMALL_TALK' }));
    assert.ok(badLead.errors.some((error) => error.field === 'levelUp.lead'));

    const englishMeaning = Object.assign({}, KIMJANG_LEVEL_UP, {
      points: [{ en: 'work wonders', ko: 'to work very well', note: '분사구문' }]
    });
    const badKo = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: englishMeaning }), { track: 'SMALL_TALK' }));
    assert.ok(badKo.errors.some((error) => error.field === 'levelUp.points[0].ko'));
    // One expression is also too few.
    assert.ok(badKo.errors.some((error) => error.field === 'levelUp.points'));
  });

  test('the expressions are 3-4, each one named once', () => {
    const five = Object.assign({}, KIMJANG_LEVEL_UP, {
      points: KIMJANG_LEVEL_UP.points.concat([{ en: 'tames the spice', ko: '매운맛을 잡아주다', note: '' }])
    });
    const tooMany = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: five }), { track: 'SMALL_TALK' }));
    assert.ok(tooMany.errors.some((error) => error.field === 'levelUp.points'));

    const twice = Object.assign({}, KIMJANG_LEVEL_UP, {
      points: [
        { en: 'work wonders', ko: '환상적으로 어울리다', note: '' },
        { en: 'Work wonders', ko: '환상적으로 어울리다', note: '' },
        { en: 'tames the spice', ko: '매운맛을 잡아주다', note: '' }
      ]
    });
    const repeated = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: twice }), { track: 'SMALL_TALK' }));
    assert.ok(repeated.errors.some((error) => error.field === 'levelUp.points[1].en'));
  });

  test('a grammar note stays Korean, and an English one is refused', () => {
    const englishNote = Object.assign({}, KIMJANG_LEVEL_UP, {
      points: [
        { en: 'work wonders', ko: '환상적으로 어울리다', note: 'participle' },
        { en: 'tames the spice', ko: '매운맛을 잡아주다', note: '' },
        { en: 'cuts through the richness', ko: '기름진 맛을 잡아주다', note: 'which 계속적 용법' }
      ]
    });
    const errors = validateGeneratedContent(normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: englishNote }), { track: 'SMALL_TALK' })).errors;
    assert.ok(errors.some((error) => error.field === 'levelUp.points[0].note'));
  });
});

describe('Daily Talk queue row — LEVEL UP section', () => {
  const headerMap = {
    CONTENT_ID: 1, 발송일: 2, 트랙: 3, 상태: 5, CHUNKS_JSON: 10, WORD_ORDER_JSON: 24,
    STRUCTURE_JSON: 25, SUBSTITUTIONS_JSON: 26, LEVEL_UP_JSON: 27, 카카오본문: 16
  };

  test('a small-talk row writes LEVEL_UP_JSON the publisher can read back', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: KIMJANG_LEVEL_UP }), { track: 'SMALL_TALK' });
    const row = buildQueueRowValues(headerMap, content, { contentId: 'SMALL_TALK-20261201-x', sendDate: '2026-12-01', status: 'APPROVED' });
    const parsed = parseDailyTalkLevelUp_(row[26]);
    assert.ok(parsed, 'the publisher must parse the cell back');
    assert.equal(parsed.title, 'LEVEL UP · 중급 MESSAGE HOUSE');
    assert.equal(parsed.paragraphs.length, 3);
    assert.equal(parsed.points.length, 4);
    assert.includes(parsed.points[0].note, 'which 계속적 용법');
    // The JSON carries the labels the magazine prints, not empty strings.
    assert.equal(parsed.englishLabel, 'ENGLISH · 7 SENTENCES');
    assert.equal(parsed.pointsLabel, '핵심 표현 & 문법 포인트');
  });

  test('a small-talk row without the section leaves the cell empty', () => {
    const content = normalizeGeneratedContent(Object.assign({}, SAMPLE, { levelUp: undefined }), { track: 'SMALL_TALK' });
    const row = buildQueueRowValues(headerMap, content, { contentId: 'SMALL_TALK-20261202-x', sendDate: '2026-12-02' });
    assert.equal(row[26], '');
  });

  test('a business row never fills the cell', () => {
    const content = normalizeGeneratedContent(Object.assign({}, NEWS_SAMPLE, { levelUp: KIMJANG_LEVEL_UP }), { track: 'BUSINESS', news: NEWS_CANDIDATES });
    const row = buildQueueRowValues(headerMap, content, { contentId: 'BUSINESS-20261201-x', sendDate: '2026-12-01' });
    assert.equal(row[26], '');
  });
});
