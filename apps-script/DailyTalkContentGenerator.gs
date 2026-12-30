/**
 * DailyTalkContentGenerator.gs
 *
 * Ryan Daily Talk content generation.
 *
 *   settings (설정)  ->  OpenAI Responses API (JSON schema, one request per track)
 *   ->  validation  ->  append a row to 콘텐츠대기열 in the existing column layout
 *   ->  the publication + send pipeline (DailyTalkWixPublisher.gs) takes it from there.
 *
 * Rules:
 *  - The OpenAI key comes only from Script Properties (OPENAI_API_KEY); it is
 *    never written to a sheet, a log line or a response.
 *  - Generation never sends a message. It only writes queue rows.
 *  - AUTO_GENERATE / TRACKS_TO_GENERATE / DEFAULT_LEVEL / OPENAI_MODEL /
 *    AUTO_APPROVE are read from the 설정 sheet; the constants here are only
 *    defaults for when a setting row is missing.
 *  - A track that already has a row for the day is not generated again
 *    (idempotent daily runs); pass force:true to override.
 *  - Meaning first, words second (2026-12-11, after the 감다살 card): the Korean
 *    is the meaning and the English is how a native speaker says that meaning,
 *    so a Korean idiom, slang word or 속뜻 never goes into English word for word
 *    (감이 살아 있다 is "your sense of style is on point", not "your sense is
 *    alive"). The model picks the native expression first and writes the Korean
 *    to explain it, adds no time adverb (today) the Korean does not say, and
 *    rereads every English field before it returns. Both card prompts carry it.
 *  - Pure helpers (prompt, schema, parsing, validation, row layout) have no
 *    Google service calls and are covered by tests/daily-talk-generator.test.js.
 *
 * Card shapes by track (2026-11-21):
 *
 * SMALL_TALK — one 영어입담비법서 question and the learner's AAA answer to it.
 * The card picks ONE question of the textbook (RM_DAILY_TALK_SOCIAL_QUESTIONS),
 * walks the pool in the book's own volume·unit order (1권 → 2권 → 3권) and skips
 * any question asked recently; the question is stored with the row (in
 * SUBSTITUTIONS_JSON) so the next day's pick can avoid it. Today's unit and its
 * textbook words travel with the prompt (see buildSmallTalkPrompt_).
 *   STEP 1  words     3 words / expressions the answer needs, with their Korean meaning
 *   STEP 2  sentences 3 Korean sentences that answer the question in order:
 *          ① Answer, ② Add (a reason or detail), ③ Ask (a question back)
 *   STEP 3  sentences[].order  the same Korean sentences cut up and laid out
 *          in the order English says them (누가 / 한다 / 무엇을 / 어디서 /
 *          언제 / 어떻게). ① and ② are statements, so they read 누가 → 한다;
 *          ③ is the question back to the other person, so it reads in English
 *          question order (2026-12-30 06:10, corrected): a WH-question puts
 *          the question word first, and the verb follows the rule of the
 *          English question itself — do/does/did: 의문사 → 누가 → 한다 → 나머지
 *          ("How do you ring…" = How → do → you → ring); be/modal/have:
 *          의문사 → 한다 → 누가 → 나머지; a Yes/No do-question reads 누가 →
 *          한다 → 나머지 and a Yes/No be/modal question 한다 → 누가 → 나머지.
 *          (The renderer adds the small 조동사 do/does/did chip in its place.)
 *          A clause or phrase is
 *          ONE piece, never half in 어디서 and half in 언제, and inside a
 *          clause piece the Korean words read in the clause's own English
 *          order (언제 / 내가 있다 실내).
 *   STEP 4  sentences[].en     the same sentences in natural English
 *   STEP 5  aaa       the same three sentences said as one answer in a real
 *          first meeting: Answer -> Add -> Ask
 *
 * BUSINESS — today's real economy/business news, read from public RSS feeds
 * (RM_DAILY_TALK_NEWS) and handed to the model:
 *   news      one English headline, 3-4 Korean summary lines and the real
 *             publisher + date of the items it is based on
 *   keywords  5 English keywords/expressions from that news, each with its
 *             Korean meaning, one Korean line on how today's news used it,
 *             and 2 pattern drills (English + Korean + the highlighted
 *             pattern) — ten drill sentences in all
 * Room is made for the story a reader must know before work (2026-12-13, after
 * "비지니스는 요즘 내용이 좀 식상해"): a press-release one-liner (a certification,
 * an MOU, an award, a recruitment drive, a local government's programme) never
 * becomes a candidate, and a headline-grade economy word weighs more than an
 * ordinary business word (see CORE_HINTS / PRESS_RELEASE_PENALTY).
 *
 * A business row generated before 2026-11-21 keeps its Message House step 5;
 * normalize/validate/render still read that shape, so old drafts publish the
 * way they were generated.
 * Storage keeps the existing queue columns: CHUNKS_JSON <- words,
 * WORD_ORDER_JSON <- sentences, STRUCTURE_JSON <- the step 5 script (type AAA
 * or MESSAGE_HOUSE), MODEL_EN/KO <- the same lines as labelled text, and
 * SUBSTITUTIONS_JSON <- {questionEn} on a small-talk row. No sheet migration is
 * needed, and rows written before today keep their AAA shape.
 */

var RM_DAILY_TALK_GEN = Object.freeze({
  OPENAI_RESPONSES_URL: 'https://api.openai.com/v1/responses',
  OPENAI_MODELS_URL: 'https://api.openai.com/v1/models',
  DEFAULT_MODEL: 'gpt-5.5',
  FALLBACK_MODELS: ['gpt-5.5', 'gpt-5.4', 'gpt-5.5-2026-04-23', 'gpt-4.1'],
  REASONING_EFFORT: 'low',
  MAX_OUTPUT_TOKENS: 4000,
  ATTEMPTS_PER_MODEL: 2,
  RETRY_DELAY_MS: 1500,
  RECENT_TOPIC_LOOKBACK: 12,
  DEFAULT_LEVEL: 'BASIC',
  STATUS_DRAFT: 'DRAFT',
  STATUS_APPROVED: 'APPROVED',
  STATUS_TEST: 'TEST',
  SOURCE_PREFIX: 'OPENAI:',
  QUEUE_HEADER_ROW: 3,
  QUEUE_HEADERS: [
    'CONTENT_ID', '발송일', '트랙', '레벨', '상태',
    'TOPIC_EN', 'TOPIC_KO', 'SNACK_EN', 'SNACK_KO', 'CHUNKS_JSON',
    'MODEL_EN', 'MODEL_KO', 'YOUR_TURN_EN', 'YOUR_TURN_KO', 'SOURCES',
    '카카오본문', '생성시각', '발송시각', '오류'
  ],
  // Columns the publication step writes; added only when a sheet lacks them.
  PUBLISH_HEADERS: ['WIX_CONTENT_URL', 'WIX_POST_ID', 'WIX_PUBLISHED_AT', 'KAKAO_LINK_SENT_AT'],
  // The Ryan Members lesson columns. These columns are added to an existing
  // 콘텐츠대기열 by ensureQueueHeaderColumns_ and read by the Wix publisher.
  // 2026-12-22: SEO_TITLE / SEO_DESCRIPTION hold the LLM's search-first title
  // and meta description for SMALL_TALK cards (the publisher prefers them).
  STEP_HEADERS: ['WORD_ORDER_JSON', 'STRUCTURE_JSON', 'SUBSTITUTIONS_JSON', 'LEVEL_UP_JSON', 'HERO_IMAGE_URL', 'SEO_TITLE', 'SEO_DESCRIPTION'],
  TEXT_FIELDS: ['topicEn', 'topicKo', 'snackEn', 'snackKo'],
  // The fields every card has; step 5 adds `aaa` (small talk) or
  // `messageHouse` (business) — see dailyTalkContentFields().
  CONTENT_FIELDS: ['topicEn', 'topicKo', 'snackEn', 'snackKo', 'words', 'sentences'],
  // Step 1 teaches three words; steps 2-4 walk the same three sentences, and
  // step 5 grows out of one of them.
  WORD_COUNT: 3,
  SENTENCE_COUNT: 3,
  MIN_ORDER_PIECES: 2,
  MAX_ORDER_PIECES: 6
});

/**
 * Today's economy/business news for the BUSINESS card.
 *
 * Apps Script reads these public RSS feeds (no key, no page scraping) and hands
 * the newest neutral business stories to the model, which picks one. The feed
 * list is ordered: Google News Korea business first, then the economy desks of
 * two Korean dailies and the national wire.
 */
var RM_DAILY_TALK_NEWS = Object.freeze({
  FEEDS: [
    { publisher: 'Google News', url: 'https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=ko&gl=KR&ceid=KR:ko' },
    { publisher: '연합뉴스', url: 'https://www.yna.co.kr/rss/economy.xml' },
    { publisher: '매일경제', url: 'https://www.mk.co.kr/rss/30000001/' },
    { publisher: '한국경제', url: 'https://www.hankyung.com/feed/economy' }
  ],
  // 2026-12-13: 10 candidates was too narrow a choice — the model could only
  // pick from the same handful of stories, so a press-release one-liner that
  // happened to repeat economy words won the day. Hand it 20 instead.
  CANDIDATE_LIMIT: 20,
  FRESH_HOURS: 48,
  KEYWORD_COUNT: 5,
  DRILL_COUNT: 2,
  MIN_SUMMARY_LINES: 3,
  MAX_SUMMARY_LINES: 4,
  MAX_SOURCE_PICKS: 3,
  SUMMARY_TEXT_MAX_CHARS: 240,
  USAGE_MAX_CHARS: 160,
  HEADLINE_MAX_WORDS: 24,
  KEYWORD_MAX_WORDS: 6,
  DRILL_MAX_WORDS: 22,
  SUMMARY_LINE_MAX_CHARS: 220,
  // Asia/Seoul has no daylight saving time, so a fixed offset is exact.
  TIMEZONE_OFFSET_MINUTES: 540,
  // Stories this card never teaches: the lesson has to stay neutral.
  BLOCKED_TITLE: /(국회|대통령|여당|야당|정당|총선|대선|선거|탄핵|검찰|경찰|구속|영장|피의자|재판|살인|성범죄|성폭행|마약|복권|시험|입시|수능|생도|사망|부고|부상|화재|전쟁|미사일|북한|우크라|푸틴|이스라엘|하마스|프로야구|KBO|축구|야구|배구|농구|올림픽|연예|아이돌|드라마|음주운전)/,
  // Stories that are business/economy (one hit is enough to become a candidate).
  TOPIC_HINTS: /(금리|환율|물가|인상|인하|수출|수입|무역|관세|반도체|반도체|배터리|전기차|조선|자동차|항공|물류|항만|유가|원유|에너지|원전|재생에너지|전력|증시|코스피|주가|실적|영업이익|매출|투자|펀드|채권|국채|가계부채|부동산|집값|전세|월세|고용|취업|임금|최저임금|소비|매출|기업|그룹|공장|생산|제조|수주|계약|인수|합병|구조조정|감원|연준|Fed|ECB|GDP|성장률|경제|산업|통상|공급망|데이터센터|AI|인공지능|클라우드|스타트업|벤처|은행|보험|카드|결제|핀테크|가상자산|비트코인|달러|엔화|위안|브렉시트|EU|OECD|IEA|IMF|수출입은행|한국은행|기획재정부|산업부)/,
  /**
   * Headline-grade economy words and what each is worth (2026-12-13).
   *
   * The user read a card about an export-certification notice and said
   * "비지니스는 요즘 내용이 좀 식상해. 아주 핵심이 되는 경제뉴스이면 좋겠네". Counting
   * business words treated 인증·수출·기업 in that notice exactly like
   * 기준금리·환율·반도체, so a notice that repeats three ordinary words ranked
   * with the Fed's rate decision. These are the words an office worker must
   * know before work: rates, the exchange rate, prices, the Fed and the Bank of
   * Korea, the market, big tech, semiconductors and AI, exports and tariffs,
   * energy. A word counts once per story, whatever its count, and its weight is
   * added to the plain TOPIC_HINTS count.
   */
  CORE_HINTS: [
    { pattern: '기준금리', weight: 5 },
    { pattern: '환율|원·달러|원달러', weight: 5 },
    { pattern: '금리', weight: 3 },
    { pattern: '물가|인플레이션', weight: 4 },
    { pattern: '연준|Fed|연방준비제도', weight: 4 },
    { pattern: '한국은행|한은', weight: 3 },
    { pattern: '반도체|HBM|D램', weight: 4 },
    { pattern: '인공지능|\\bAI\\b', weight: 4 },
    { pattern: '빅테크|엔비디아|테슬라|오픈AI|마이크로소프트|애플|구글|메타', weight: 4 },
    { pattern: '삼성전자|SK하이닉스|현대차|기아|포스코|LG에너지솔루션|삼성SDI|한화', weight: 4 },
    { pattern: '코스피|코스닥|나스닥|증시|주가|시가총액', weight: 4 },
    { pattern: '영업이익|실적|매출', weight: 3 },
    { pattern: '\\bGDP\\b|성장률', weight: 3 },
    { pattern: '관세|통상|무역', weight: 3 },
    { pattern: '공급망', weight: 3 },
    { pattern: '유가|원유|OPEC|감산', weight: 3 },
    { pattern: '국채|채권', weight: 3 },
    { pattern: '수출|수입|무역수지', weight: 2 },
    { pattern: '달러|엔화|위안', weight: 2 },
    { pattern: '부동산|집값', weight: 2 }
  ],
  /**
   * A press-release one-liner is not the morning news, so it never becomes a
   * candidate: a certification notice, a signing ceremony (MOU), an award or a
   * launch event, a recruitment or a donation drive, a local government's
   * support programme. These markers never head a core economy story, so they
   * are removed outright; the softer clues that a real story can carry (seminar,
   * forum, exhibition, 지역, 인증) subtract in PRESS_RELEASE_PENALTY instead.
   */
  PRESS_RELEASE_TITLE: /(인증\s*(?:수출입|수출|기업)|수출입\s*인증|업무\s*협약|협약\s*체결|MOU|양해각서|발대식|출범식|기념식|시상식|표창|캠페인|봉사|(?:^|[^중])기부|성금|후원금|공모전|공모\s*사업|(?:참가|참여|직원|수강생|신청자|회원)\s*모집|모집\s*공고|지자체|구청|군청|도청|지원\s*사업)/,
  /** How much a story smells of a press release; subtracted from its score. */
  PRESS_RELEASE_PENALTY: [
    { pattern: '세미나|포럼|박람회|전시회|설명회|워크숍|간담회', weight: 4 },
    { pattern: '수료|발대|출범', weight: 4 },
    { pattern: '어워즈|시상식|시상|감사패|공로패|최우수|우수\s*(?:기업|사례)', weight: 4 },
    { pattern: '수상(?!한)|수상자', weight: 3 },
    { pattern: '선정|위촉|임명|취임', weight: 3 },
    { pattern: '인증', weight: 2 },
    { pattern: '행사|축제|개최|참석', weight: 2 },
    { pattern: '지역|소상공인|전통시장|재단', weight: 3 },
    { pattern: '무료|나눔|기증|후원', weight: 3 },
    { pattern: '모집', weight: 2 },
    // A politician's remark around the economy (a Fed official's email, a
    // White House comment) is not a market fact. 관세·무역 still carry a tariff
    // story on its own weight, so the penalty only ranks it below the market news.
    { pattern: '트럼프|백악관', weight: 3 }
  ]
});

/**
 * STEP 3 splits a Korean sentence into meaning pieces and lays them out in
 * English word order: 누가 (who) / 한다 (does) / 무엇을 (what) / 어디서 (where) /
 * 언제 (when) / 어떻게 (how).
 *
 * A statement (① and ②) reads 누가 → 한다; the question back (③) reads in
 * English question order. A WH-question opens with its question word, then the
 * main verb stays AFTER the subject when English uses do/does/did — "What do
 * you usually do on a rainy day?" is 무엇을/무엇을, 누가/당신, 한다/하나요,
 * 언제/보통 비 오는 날에, and "How do you usually ring in the new year?" is
 * 어떻게/뭐 하면서, 누가/그쪽은, 한다/보내요, 무엇을/새해를 (never 한다 before
 * 누가 — that read "How ring in you the new year"). With be / can / will /
 * have the verb comes right after the question word: "What are you looking for
 * today?" is 무엇을/뭐, 한다/찾고 계세요, 언제/오늘. A Yes/No question reads
 * 누가 → 한다 with do/does/did ("Do you enjoy winter?" is 누가/당신은,
 * 한다/즐기나요, 무엇을/겨울을) and 한다 → 누가 with be/can/have ("Are you the
 * type…?" is 한다/…, 누가/당신은, …).
 *
 * The cut runs between meaning blocks, never through one: a whole clause or
 * phrase (when I'm indoors, because it was cold, on a rainy day) is a single
 * piece, and inside that piece the Korean words follow the clause's own English
 * order — subject, then verb, then object / place / complement — not the Korean
 * order. So "저는 실내에 있을 때 비 오는 날을 좋아해요." becomes
 * 누가/저는, 한다/좋아해요, 무엇을/비 오는 날을, 언제/내가 있다 실내 — not
 * 어디서/실내에 + 언제/있을 때.
 */
var RM_DAILY_TALK_ROLES = Object.freeze(['누가', '한다', '무엇을', '어디서', '언제', '어떻게']);

/** STEP 5 for SMALL_TALK: Answer -> Add -> Ask. */
var RM_DAILY_TALK_AAA = Object.freeze({
  TYPE: 'AAA',
  STEPS: [
    { key: 'answer', label: 'Answer', hint: '한 문장으로 먼저 답하기' },
    { key: 'add', label: 'Add', hint: '이유나 디테일을 한 문장 더하기' },
    { key: 'ask', label: 'Ask', hint: '상대에게 되묻기' }
  ]
});

/**
 * STEP 5 for BUSINESS: a Top-Down Message House. Conclusion first, then the
 * reason it holds, one concrete detail, and — only when the situation needs a
 * next step — a suggestion. Suggestion is asked for but may come back empty,
 * so a business card is 3 or 4 sentences.
 */
var RM_DAILY_TALK_MESSAGE_HOUSE = Object.freeze({
  TYPE: 'MESSAGE_HOUSE',
  STEPS: [
    { key: 'conclusion', label: 'Conclusion', hint: '핵심 결론부터 말하기' },
    { key: 'reason', label: 'Reason', hint: '근거 기둥 세우기' },
    { key: 'detail', label: 'Detail', hint: '구체적인 디테일 붙이기' },
    { key: 'suggestion', label: 'Suggestion', hint: '다음 행동 제안하기', optional: true }
  ]
});

/**
 * LEVEL UP · 중급 MESSAGE HOUSE — the middle-level section a SMALL_TALK card
 * carries under STEP 5 (2026-11-30).
 *
 * The learner has answered today's question in three short lines. This section
 * says the same everyday answer the way an OPIc answer is said: three
 * paragraphs, six to eight longer sentences, a relative clause (which / that /
 * who) in place, at most one participle phrase, plus one or two intermediate
 * words of the textbook unit. Same speaker, same scene, same story as Steps
 * 1-5 — a longer answer, not a different one, and still plain spoken English.
 *
 * Three rules the learner asked for on 2026-12-01, after reading a draft whose
 * three paragraphs all opened with a participle phrase:
 *   1. One participle phrase at most in the whole section (never opening two
 *      paragraphs with one) — the model may otherwise turn a garnish into a
 *      pattern that sounds written, not spoken.
 *   2. Mid-level tense is required, not optional: at least one present perfect
 *      progressive (has/have been -ing) and one past perfect (had + p.p.).
 *   3. Every expression's `note` is a Korean grammar tip naming what that
 *      expression does in an answer, so the section is also a study sheet; at
 *      least two of them name a grammar point, and the grammar name stays out
 *      of the English `en`.
 *
 * The publisher (`parseDailyTalkLevelUp_`) and the magazine script
 * (`parseLevelUp` / `renderLevelUp`) read this shape. A row without it renders
 * exactly as it did before, so days before 2026-12-01 keep their article.
 */
var RM_DAILY_TALK_LEVEL_UP = Object.freeze({
  TITLE: 'LEVEL UP · 중급 MESSAGE HOUSE',
  POINTS_LABEL: '핵심 표현 & 문법 포인트',
  PARAGRAPH_COUNT: 3,
  MIN_SENTENCES: 6,
  MAX_SENTENCES: 8,
  MIN_POINTS: 3,
  MAX_POINTS: 4,
  POINT_MAX_WORDS: 10,
  // 2026-12-01: the learner read a draft that opened all three paragraphs with a
  // participle phrase and could not see a mid-level tense in the answer.
  MAX_PARTICIPLE_PHRASES: 1,
  MIN_GRAMMAR_NOTES: 2
});

/**
 * Words that end in -ing / -ed / -en but do not open a participle phrase, so a
 * plain adverb or noun at the head of a sentence is not counted as one.
 */
var RM_DAILY_TALK_NON_PARTICIPLE_WORDS = Object.freeze({
  indeed: true, instead: true, ahead: true, need: true, speed: true, feed: true,
  bed: true, red: true, shed: true, hundred: true, weekend: true, friend: true,
  morning: true, evening: true, nothing: true, something: true, everything: true,
  anything: true, during: true, wedding: true, ending: true, building: true,
  meeting: true, feeling: true, shopping: true, cooking: true, coming: true,
  going: true, thing: true, spring: true, king: true, ring: true, string: true
});

/**
 * The English past participles that do not end in -ed / -en (held, built, made
 * ...), so "Held along the beach, it ..." is still seen as a participle phrase
 * and "had built" as a past perfect.
 */
var RM_DAILY_TALK_IRREGULAR_PARTICIPLES = '(?:been|gone|done|seen|taken|given|written|spoken|broken|chosen|known|shown|grown|' +
  'thrown|flown|drawn|eaten|fallen|forgotten|gotten|hidden|ridden|risen|shaken|stolen|sworn|torn|worn|begun|' +
  'drunk|sung|swum|rung|run|come|become|made|said|told|found|held|kept|left|lost|met|paid|sold|sent|spent|built|' +
  'caught|taught|thought|brought|bought|fought|sought|felt|heard|meant|slept|stood|understood|won|got|put|set|cut|' +
  'hit|read|shut|let|cost|hurt|hung|struck|stuck|led|fed|bled|dealt|woken)';

/** The practice cue stored in YOUR_TURN_* (the CMS keeps the field non-empty). */
var RM_DAILY_TALK_PRACTICE_CUE = Object.freeze({
  en: 'Say your Answer, Add and Ask out loud three times today.',
  ko: '오늘 Answer → Add → Ask 세 문장을 소리 내어 세 번 말해 보세요.'
});

var RM_DAILY_TALK_PRACTICE_CUES = Object.freeze({
  AAA: RM_DAILY_TALK_PRACTICE_CUE,
  MESSAGE_HOUSE: Object.freeze({
    en: 'Say your business message out loud three times today: Conclusion first, then Reason, Detail and Suggestion.',
    ko: '오늘 업무 메시지를 소리 내어 세 번 말해 보세요. 결론 → 근거 → 디테일, 필요하면 제안까지.'
  }),
  NEWS_DRILLS: Object.freeze({
    en: 'Say all ten sentences out loud today: two pattern drills for each of the five keywords.',
    ko: '오늘 문장 10개를 소리 내어 말해 보세요. 키워드 다섯 개마다 두 문장씩입니다.'
  })
});

/**
 * Step 5 labels by structure type. Kept as one table because the queue's
 * STRUCTURE_JSON, the CMS body and the article renderer all read it.
 */
var RM_DAILY_TALK_STRUCTURE_LABELS = Object.freeze({
  AAA: RM_DAILY_TALK_AAA.STEPS.map(function (step) { return step.label; }),
  MESSAGE_HOUSE: RM_DAILY_TALK_MESSAGE_HOUSE.STEPS.map(function (step) { return step.label; })
});

function dailyTalkStructureTypeFor(track) {
  return normalizeTrack(track) === RM_TRACKS.BUSINESS ? 'NEWS_DRILLS' : 'AAA';
}

function dailyTalkStructureLabels(type) {
  // A news card has no Answer/Add/Ask or Message House steps; the keywords are
  // its structure. Callers that only draw step 5 get an empty list.
  if (type === 'NEWS_DRILLS') return [];
  return RM_DAILY_TALK_STRUCTURE_LABELS[type === 'MESSAGE_HOUSE' ? 'MESSAGE_HOUSE' : 'AAA'];
}

/** STEP 5 steps of a structure type: [{key, label, hint, optional?}]. */
function dailyTalkStructureSteps(type) {
  if (type === 'NEWS_DRILLS') return [];
  return (type === 'MESSAGE_HOUSE' ? RM_DAILY_TALK_MESSAGE_HOUSE : RM_DAILY_TALK_AAA).STEPS;
}

/**
 * 《영어입담비법서》의 권·단원 순서대로 놓은 스몰톡 질문 풀.
 *
 * 순서: 1권(왕초보판) 4단원 → 2권 5단원 → 3권 5단원. 단원마다 교재에서
 * 확인된 질문만 넣었고, 교재에 없는 질문은 만들지 않았다. 어느 쪽이든
 * `book`(권·단원)과 `pages`(원본 PDF 쪽)를 함께 적어 두어 나중에 원본과
 * 대조할 수 있게 했다.
 *
 * - 1·2권 단원은 원본 PDF/재조판본에서 질문 문장을 그대로 옮겼다. 2·3권은
 *   부분복원본이라 "원본 질문"으로 적힌 문장만 썼다. 2권 취미·직업·여행·상상
 *   단원처럼 교재가 질문 대신 표현 틀("My hobby is ~")만 남긴 곳은 그 틀을
 *   질문으로 바꾼 문장을 쓰고 주석에 근거를 남겼다.
 * - 1단원 날씨는 이미 11/20~11/23에 네 장이 나갔다("Do you like cold weather?",
 *   "Isn't it freezing today?", "Do you like rainy days?", "How do you feel about
 *   summer?"). 그 네 문장을 이 단원의 마지막 네 자리에 그대로 두어, 발송
 *   기록을 보고 다음 차례를 고를 때 2단원 음식 첫 질문으로 넘어가게 한다.
 * - vocabHints는 그 단원 교재의 핵심 어휘·표현(뜻 포함)이다. 카드가 그 단어를
 *   반드시 쓰게 하는 규칙은 아니고, 오늘 답에 어울리면 하나둘 골라 쓰라고
 *   프롬프트에 실어 보내는 힌트다.
 *
 * A SMALL_TALK card is ONE of these questions and the learner's Answer → Add →
 * Ask answer to it. The pool is walked in book order so the week covers the
 * textbook instead of inventing a scene of the day, and a question that was
 * asked recently is skipped (see pickDailyTalkQuestion_).
 */
var RM_DAILY_TALK_SOCIAL_QUESTIONS = Object.freeze([
  {
    book: '1권 1단원',
    ko: '날씨·계절', en: 'weather and seasons',
    pages: '왕초보판 PDF 48–59쪽 · 1권 PDF 46–55쪽',
    vocabHints: [
      'freezing (꽁꽁 얼 정도로 추운)',
      'chilly (쌀쌀한)',
      'overcast (구름이 뒤덮인)',
      'breeze (산들바람)',
      'wind chill (칼바람)',
      'save it for a rainy day (미래를 위해 미리 대비하다)'
    ],
    questions: [
      // 교재 빈출 대화(왕초보판 p54 · 1권 p51)
      'On rainy or sunny days, what do you like to do?',
      "It looks like it's going to snow. What do you think?",
      // 이미 11/20~11/23에 발송된 1단원 카드. 단원의 마지막에 두어 다음 차례가 2단원이 되게 한다.
      'Do you like cold weather?',
      "Isn't it freezing today?",
      'Do you like rainy days?',
      'How do you feel about summer?'
    ]
  },
  {
    book: '1권 2단원',
    ko: '음식·요리', en: 'food and cooking',
    pages: '왕초보판 PDF 66–79쪽 · 1권 PDF 62–73쪽',
    vocabHints: [
      'savory (짭짤한)',
      'crispy (바삭바삭한)',
      'bland (밋밋한)',
      'ingredient (재료)',
      'eat out (외식하다)',
      "It's on the house (서비스예요)"
    ],
    questions: [
      // 교재 AAA 예시 질문(왕초보판 p67) → 빈출 대화(p73 · 1권 p68)
      'What kind of food do you like?',
      'Do you cook often at home?',
      'What kind of Korean food do you like?',
      'What kind of food do you want me to try?'
    ]
  },
  {
    book: '1권 3단원',
    ko: '가족', en: 'family',
    pages: '왕초보판 PDF 81–95쪽 · 1권 PDF 74–85쪽',
    vocabHints: [
      'sibling (형제자매)',
      'only child (외동)',
      'nuclear family (핵가족)',
      'easygoing (태평한)',
      'affectionate (다정한)',
      'stubborn (고집이 센)'
    ],
    questions: [
      // 1권 p74 · 왕초보판 p89 빈출 대화
      'How many family members do you have?',
      'What does your family like to do?',
      'What is your favorite childhood memory with your family?',
      'Does your family have any pets?',
      'If you could have another sibling, what kind of person would you want? Why?'
    ]
  },
  {
    book: '1권 4단원',
    ko: '지리·출신지·지역 정보', en: 'hometown, geography and the area',
    pages: '왕초보판 PDF 111–125쪽 · 1권 PDF 94–105쪽',
    vocabHints: [
      'sightseeing (관광)',
      'tourist attractions (관광명소)',
      'cost of living (물가)',
      'suburbs (교외)',
      'lively (활기찬)',
      'be held (개최되다)'
    ],
    questions: [
      // 1권 p94 빈출 대화 → p100(왕초보판 p119)
      'Where is your hometown?',
      'What do you like about Korea?',
      'Why did you decide to live here?',
      'What are some of your favorite places in the world?',
      'What is your dream vacation?'
    ]
  },
  {
    book: '2권 1단원',
    ko: '취미·자유시간', en: 'hobbies and free time',
    pages: '2권 원본 PDF 28·30쪽',
    vocabHints: [
      'hang out (어울려 놀다)',
      'work out (운동하다)',
      'hiking (등산·하이킹)',
      'arts and crafts (예술과 공예)',
      'low-key night (조용히 보내는 밤)'
    ],
    questions: [
      // 교재 표현 틀: "In my spare time, I like to do ~" / "My hobby is ~"
      'What do you like to do in your spare time?',
      'What is your hobby?',
      // 교재 연습 순서의 첫 칸: 취미를 시작한 계기
      'How did you get into it?'
    ]
  },
  {
    book: '2권 2단원',
    ko: '직업·전공', en: 'job and major',
    pages: '2권 원본 PDF 50·52쪽',
    vocabHints: [
      'colleague (직장 동료)',
      'self-employed (자영업자)',
      'commute (통근하다)',
      'salary (월급)',
      'promotion (승진)',
      'learn the ropes (일을 익히다)',
      'have a lot on my plate (현재 일이 많다)'
    ],
    questions: [
      // 교재 표현 틀: "My job is ~" / "I major in ~" / "I'm interested in ~"
      'What do you do for a living?',
      'What did you major in?',
      'What are you interested in these days?'
    ]
  },
  {
    book: '2권 3단원',
    ko: '해외여행·한국 안내', en: 'travel and recommending Korea',
    pages: '2권 원본 PDF 70·72쪽',
    vocabHints: [
      'sightseeing (관광)',
      'destination (목적지)',
      'direct flight (직항)',
      'connecting flight (경유 항공편)',
      'make a reservation (예약하다)',
      'hit the road (출발하자)'
    ],
    questions: [
      // 교재 원본 질문
      'Where was the last place you traveled to?',
      'What city or country would you recommend I travel to, and why?',
      // 교재 표현 틀: "My best travel ever is ~"
      'What was your best trip ever?'
    ]
  },
  {
    book: '2권 4단원',
    ko: '공유경험·주변 상황', en: 'shared moments and what is happening around you',
    pages: '2권 원본 PDF 84·86쪽',
    vocabHints: [
      'current event (최근 사건)',
      'headline (기사 제목)',
      'credible (신뢰할 수 있는)',
      'it went viral (온라인에서 빠르게 확산됐다)',
      'get your wires crossed (의사소통이 어긋나다)'
    ],
    questions: [
      // 교재 원본 질문(파티·행사에서 만난 사람에게)
      'Do you know the host?',
      'How do you know the host?'
    ]
  },
  {
    book: '2권 5단원',
    ko: '상상 질문·가치관', en: 'imaginative questions and values',
    pages: '2권 원본 PDF 98·100쪽',
    vocabHints: [
      'what if (만약 ~라면)',
      'imaginative (상상력이 풍부한)',
      'thought-provoking (생각을 자극하는)',
      'introspection (자기성찰)',
      'pursue (추구하다)'
    ],
    questions: [
      // 교재 원본 질문 넷
      'If you could choose a place anywhere in the world to live for a year, where would it be?',
      'If you could try any kind of activity, what activity would you try?',
      'What superpower would you most like to have, and why?',
      'If you could become a teenager again, what would you do?'
    ]
  },
  {
    book: '3권 1단원',
    ko: '관계·친밀감', en: 'relationships and closeness',
    pages: '3권 원본 PDF 33쪽',
    questions: [
      // 교재 원본 질문
      'Who was your first love?',
      'What is your ideal type in a relationship?',
      'Tell me about the traditional wedding ceremonies in Korea.',
      'Do you have a pickup line? If not, make one up for fun!'
    ]
  },
  {
    book: '3권 2단원',
    ko: '대학 경험·회상', en: 'college memories',
    pages: '3권 원본 PDF 59쪽',
    vocabHints: [
      'How did that happen? (어떻게 그런 일이 있었어요?)',
      'No way! (말도 안 돼!)'
    ],
    questions: [
      // 교재 원본 질문
      'How did you decide which college to attend?',
      'What is your worst or fondest memory of your college experience?',
      'Did you have any college romances?'
    ]
  },
  {
    book: '3권 3단원',
    ko: '외모·매력·사회적 기준', en: 'looks, attractiveness and social standards',
    pages: '3권 원본 PDF 70쪽',
    vocabHints: [
      'What did you say? (뭐라고요?)',
      'Uh-huh. (그렇구나.)'
    ],
    questions: [
      // 교재 원본 질문
      'Are plastic surgeries common in your country?',
      'How do people perceive plastic surgery generally?',
      'Who is the most beautiful person alive? Male or female?',
      'Is beauty related to success?'
    ]
  },
  {
    book: '3권 4단원',
    ko: '자동차·운전', en: 'cars and driving',
    pages: '3권 원본 PDF 95쪽',
    vocabHints: [
      'How did you react? (어떻게 반응했어요?)',
      'That must have been fun! (재밌었겠네요!)'
    ],
    questions: [
      // 교재 원본 질문
      'Tell me about your first road test.',
      'In your country, when do people start driving?',
      'What do you think are the advantages or disadvantages of owning a car?',
      'What are the penalties for drunk driving in your country?'
    ]
  },
  {
    book: '3권 5단원',
    ko: '쇼핑·소비·가치관', en: 'shopping, spending and values',
    pages: '3권 원본 PDF 118·128쪽',
    questions: [
      // 교재 원본 질문 가운데 대화로 이어가기 좋은 다섯
      'What is your favorite shopping mall?',
      'When is the biggest sale season in your country?',
      'Do you know Boxing Day and Black Friday?',
      'What are your shopping strategies?',
      'Have you been ripped off?'
    ]
  }
]);

/** The book's questions, in unit order, as plain strings. */
function dailyTalkQuestionPool_() {
  var pool = [];
  RM_DAILY_TALK_SOCIAL_QUESTIONS.forEach(function (group) {
    (group.questions || []).forEach(function (question) {
      var text = String(question === null || question === undefined ? '' : question).trim();
      if (text) pool.push(text);
    });
  });
  return pool;
}

/** The unit a question belongs to (null when it is not in the pool). */
function dailyTalkQuestionUnit_(question) {
  var wanted = normalizeDailyTalkQuestion_(question);
  if (!wanted) return null;
  for (var i = 0; i < RM_DAILY_TALK_SOCIAL_QUESTIONS.length; i += 1) {
    var group = RM_DAILY_TALK_SOCIAL_QUESTIONS[i];
    var questions = group.questions || [];
    for (var q = 0; q < questions.length; q += 1) {
      if (normalizeDailyTalkQuestion_(questions[q]) === wanted) return group;
    }
  }
  return null;
}

/** '1권 2단원' + '음식·요리' + 'food and cooking' -> '1권 2단원 음식·요리 / food and cooking'. */
function dailyTalkUnitLabel_(group) {
  if (!group) return '';
  var book = String(group.book || '').trim();
  var ko = String(group.ko || '').trim();
  var en = String(group.en || '').trim();
  return [book, ko].join(' ').trim() + (en ? ' / ' + en : '');
}

/** The book's words for one unit as the prompt prints them, or ''. */
function dailyTalkUnitHintLine_(group) {
  if (!group) return '';
  var hints = (group.vocabHints || []).filter(Boolean);
  if (!hints.length) return '';
  return hints.join(' · ');
}

/** One form to compare questions with: case, quotes and punctuation dropped. */
function normalizeDailyTalkQuestion_(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The book's questions as the prompt prints them, one textbook unit a line. */
function dailyTalkSocialQuestionLines_() {
  return RM_DAILY_TALK_SOCIAL_QUESTIONS.map(function (group, index) {
    var number = (index < 9 ? '0' : '') + (index + 1);
    return '  ' + number + ' ' + dailyTalkUnitLabel_(group) + ': ' + (group.questions || []).join(' | ');
  });
}

/**
 * Today's question.
 * options: { seed, recentQuestions: [oldest...newest], lastQuestion }
 *
 * A seed that is one of the book's questions wins (the owner's manual pick).
 * Otherwise the pool is walked from the question after the last card's one and
 * the first question nobody asked recently is taken, so the textbook is covered
 * unit by unit in order and no question comes back the next day.
 */
function pickDailyTalkQuestion_(options) {
  var opts = options || {};
  var pool = dailyTalkQuestionPool_();
  if (!pool.length) return '';
  var seed = String(opts.seed || '').trim();
  if (seed) {
    var wanted = normalizeDailyTalkQuestion_(seed);
    for (var s = 0; s < pool.length; s += 1) {
      if (normalizeDailyTalkQuestion_(pool[s]) === wanted) return pool[s];
    }
  }
  var recent = (opts.recentQuestions || []).map(function (question) {
    return normalizeDailyTalkQuestion_(question);
  });
  var start = 0;
  var last = normalizeDailyTalkQuestion_(opts.lastQuestion || (recent.length ? recent[recent.length - 1] : ''));
  if (last) {
    for (var i = 0; i < pool.length; i += 1) {
      if (normalizeDailyTalkQuestion_(pool[i]) === last) {
        start = (i + 1) % pool.length;
        break;
      }
    }
  }
  for (var step = 0; step < pool.length; step += 1) {
    var candidate = pool[(start + step) % pool.length];
    if (recent.indexOf(normalizeDailyTalkQuestion_(candidate)) === -1) return candidate;
  }
  return pool[start];
}

var RM_DAILY_TALK_TRACK_BRIEFS = Object.freeze({
  // A small-talk card is one textbook question and the learner's answer to it,
  // in the words they say to the person in front of them.
  SMALL_TALK: 'Daily Small Talk — real first-meeting social English: one question from the academy\'s 영어입담비법서 ' +
    'answered the way an adult learner answers it to someone they have just met at a gathering, an event or conference, a café, a networking meeting, a class or on a trip — ' +
    'Answer, Add and Ask. The questions run in the textbook\'s own order: 1권 weather, food, family, hometown and the area, ' +
    '2권 hobbies, job and major, travel, shared moments and imagination, 3권 relationships, college, looks, cars and shopping. ' +
    'Never a solo description of daily life such as receiving a parcel or doing chores at home.',
  BUSINESS: 'Daily Business Talk: today\'s real economy and business news, its five English keywords and ten pattern drills.'
});

// ---------------------------------------------------------------------------
// Pure layer — no Google services, safe to unit test
// ---------------------------------------------------------------------------

/** 'SMALL_TALK,BUSINESS' -> ['SMALL_TALK','BUSINESS']; BOTH means both tracks. */
function parseTrackList(value) {
  var raw = String(value === null || value === undefined ? '' : value).trim();
  if (!raw) return [RM_TRACKS.SMALL_TALK, RM_TRACKS.BUSINESS];
  var out = [];
  raw.split(/[,/|;]+/).forEach(function (token) {
    var track = normalizeTrack(token);
    if (!track) return;
    if (track === RM_TRACKS.BOTH) {
      if (out.indexOf(RM_TRACKS.SMALL_TALK) === -1) out.push(RM_TRACKS.SMALL_TALK);
      if (out.indexOf(RM_TRACKS.BUSINESS) === -1) out.push(RM_TRACKS.BUSINESS);
      return;
    }
    if (out.indexOf(track) === -1) out.push(track);
  });
  return out.length ? out : [RM_TRACKS.SMALL_TALK, RM_TRACKS.BUSINESS];
}

/**
 * Today's real business news: read the public RSS feeds, keep the newest
 * neutral stories, and give the model a numbered list to choose from.
 * Everything below the fetch call is pure (no Google services) and unit tested.
 */

/** XML/HTML entities and CDATA out of one RSS field. */
function decodeNewsText_(value) {
  var text = String(value === null || value === undefined ? '' : value);
  text = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  text = text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
  return text.replace(/&#(\d+);/g, function (match, code) {
    return String.fromCharCode(Number(code));
  });
}

/** The first text inside a tag, attributes ignored. */
function newsTagText_(block, tag) {
  var matched = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '>', 'i').exec(String(block || ''));
  return matched ? matched[1] : '';
}

/** A description with its tags and entities flattened into one line. */
function stripNewsHtml_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    // Block tags and line breaks separate words; inline tags (a, b, span) do
    // not, so a Korean sentence keeps its spacing.
    .replace(/<\/?(p|div|li|ul|ol|tr|td|h[1-6]|blockquote)\b[^>]*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 'YYYY-MM-DD' in Asia/Seoul from a Date (no Utilities, so tests can call it). */
function newsDateKey_(value) {
  if (!value) return '';
  var date = Object.prototype.toString.call(value) === '[object Date]' ? value : new Date(value);
  if (isNaN(date.getTime())) return '';
  var shifted = new Date(date.getTime() + RM_DAILY_TALK_NEWS.TIMEZONE_OFFSET_MINUTES * 60000);
  var month = shifted.getUTCMonth() + 1;
  var day = shifted.getUTCDate();
  return shifted.getUTCFullYear() + '-' + (month < 10 ? '0' : '') + month + '-' + (day < 10 ? '0' : '') + day;
}

/**
 * RSS 2.0 -> [{title, publisher, url, publishedAt, publishedMs, dateKey, summary}].
 * Google News and the Korean newspaper feeds share the item shape; Google News
 * also names the publisher in <source> and repeats it after " - " in the title.
 */
function parseNewsRssFeed(xml, options) {
  var feed = options || {};
  var text = String(xml === null || xml === undefined ? '' : xml);
  var items = [];
  var re = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  var match;
  while ((match = re.exec(text))) {
    var block = match[1];
    var publisher = decodeNewsText_(newsTagText_(block, 'source')).replace(/\s+/g, ' ').trim() ||
      String(feed.publisher || '').trim();
    var title = decodeNewsText_(newsTagText_(block, 'title')).replace(/\s+/g, ' ').trim();
    if (publisher && title.slice(-1 * (publisher.length + 3)) === ' - ' + publisher) {
      title = title.slice(0, -1 * (publisher.length + 3)).trim();
    }
    if (!title) continue;

    var rawDescription = decodeNewsText_(newsTagText_(block, 'description'));
    var published = new Date(decodeNewsText_(newsTagText_(block, 'pubDate')).trim());
    var valid = !isNaN(published.getTime());
    items.push({
      title: title,
      publisher: publisher,
      url: decodeNewsText_(newsTagText_(block, 'link')).trim(),
      publishedAt: valid ? published.toISOString() : '',
      publishedMs: valid ? published.getTime() : 0,
      dateKey: valid ? newsDateKey_(published) : '',
      // Google News fills the description with a list of related headlines
      // (an <ol>), not the story's lede; keeping it would only add noise.
      summary: /<ol[\s>]/i.test(rawDescription) ? '' : stripNewsHtml_(rawDescription)
    });
  }
  return items;
}

/** A title stripped to its letters and digits, for duplicate detection. */
function newsTitleKey_(title) {
  return String(title === null || title === undefined ? '' : title)
    .toLowerCase()
    .replace(/[^0-9a-z\uac00-\ud7a3]/g, '');
}

/**
 * Keeps the newest, neutral, distinct stories and numbers them 1..n so the
 * model can cite the ones it used without inventing a publisher or a date.
 *
 * The Google News business feed also carries crime, exam and war stories, so a
 * candidate must read like economy/business news: it needs at least one
 * business word in the title or summary, and the plain filter above still
 * rejects the obviously off-topic ones. A press-release one-liner (certification,
 * MOU, ceremony, recruitment, local government support) is dropped before it is
 * scored, and the rest are ranked by how big a story they are (newsTopicScore_).
 */
function selectNewsCandidates(items, options) {
  var opts = options || {};
  var limit = Number(opts.limit) || RM_DAILY_TALK_NEWS.CANDIDATE_LIMIT;
  var nowMs = opts.now ? new Date(opts.now).getTime() : Date.now();
  var freshMs = (Number(opts.freshHours) || RM_DAILY_TALK_NEWS.FRESH_HOURS) * 3600000;
  var requireTopic = opts.requireTopicMatch !== false;
  var seen = {};
  var kept = [];

  (items || []).forEach(function (item) {
    if (!item) return;
    var title = String(item.title || '').replace(/\s+/g, ' ').trim();
    if (title.length < 8) return;
    if (RM_DAILY_TALK_NEWS.BLOCKED_TITLE.test(title)) return;
    if (RM_DAILY_TALK_NEWS.PRESS_RELEASE_TITLE.test(title)) return;
    if (item.publishedMs && nowMs && nowMs - item.publishedMs > freshMs) return;
    var summary = String(item.summary || '').trim().slice(0, RM_DAILY_TALK_NEWS.SUMMARY_TEXT_MAX_CHARS);
    var score = newsTopicScore_(title + ' ' + summary);
    if (requireTopic && !score) return;
    var key = newsTitleKey_(title).slice(0, 40);
    if (!key || seen[key]) return;
    seen[key] = true;
    kept.push({
      title: title,
      publisher: String(item.publisher || '').replace(/\s+/g, ' ').trim(),
      url: String(item.url || '').trim(),
      publishedAt: String(item.publishedAt || ''),
      publishedMs: Number(item.publishedMs) || 0,
      dateKey: String(item.dateKey || ''),
      summary: summary,
      score: score
    });
  });

  // Best business fit first (how big a story it is, see newsTopicScore_); the
  // newest story wins among equals.
  kept.sort(function (left, right) {
    if (left.score !== right.score) return right.score - left.score;
    if (left.publishedMs !== right.publishedMs) return right.publishedMs - left.publishedMs;
    return String(left.title).localeCompare(String(right.title));
  });

  return kept.slice(0, limit).map(function (item, index) {
    return {
      index: index + 1,
      title: item.title,
      publisher: item.publisher,
      url: item.url,
      publishedAt: item.publishedAt,
      dateKey: item.dateKey,
      summary: item.summary
    };
  });
}

/**
 * How strongly a story reads as the morning's core economy news (2026-12-13).
 *
 *   plain business words (TOPIC_HINTS, each counted once)
 * + headline-grade words (CORE_HINTS) at their own weight
 * - press-release clues (PRESS_RELEASE_PENALTY)
 *
 * A story that comes out at zero or below is not today's news, so the caller
 * drops it. Counting occurrences let a notice that repeats 인증·수출·기업 climb
 * past the Fed's rate decision; a distinct headline word and its weight cannot.
 */
function newsTopicScore_(text) {
  var source = String(text === null || text === undefined ? '' : text);
  var score = newsHintCount_(source, RM_DAILY_TALK_NEWS.TOPIC_HINTS) +
    newsHintWeight_(source, RM_DAILY_TALK_NEWS.CORE_HINTS) -
    newsHintWeight_(source, RM_DAILY_TALK_NEWS.PRESS_RELEASE_PENALTY);
  return Math.max(0, score);
}

/** How many DIFFERENT hints of a pattern the text carries (a repeat counts once). */
function newsHintCount_(text, pattern) {
  var source = String(text === null || text === undefined ? '' : text);
  var hits = source.match(new RegExp(pattern.source, 'g'));
  if (!hits) return 0;
  var seen = {};
  var count = 0;
  hits.forEach(function (hit) {
    if (seen[hit]) return;
    seen[hit] = true;
    count += 1;
  });
  return count;
}

/** The summed weight of the [{pattern, weight}] hints the text carries. */
function newsHintWeight_(text, hints) {
  var source = String(text === null || text === undefined ? '' : text);
  var total = 0;
  (hints || []).forEach(function (hint) {
    if (!hint || !hint.pattern) return;
    if (new RegExp(hint.pattern, 'i').test(source)) total += Number(hint.weight) || 0;
  });
  return total;
}

/** The numbered news list the prompt shows the model. */
function formatNewsCandidatesForPrompt(candidates) {
  return (candidates || []).map(function (item) {
    var meta = [item.dateKey, item.publisher].filter(Boolean).join(' · ');
    return '[' + item.index + '] ' + meta + '\n' + item.title + (item.summary ? '\n' + item.summary : '');
  }).join('\n\n');
}

/**
 * sourceIndexes -> the real publisher/date/URL of those candidates. The model
 * never supplies a publisher or a URL, so the card cannot cite a story that
 * does not exist.
 */
function resolveNewsSources(indexes, candidates) {
  var list = candidates || [];
  var seen = {};
  var out = [];
  (Array.isArray(indexes) ? indexes : []).forEach(function (raw) {
    var index = Number(raw);
    var item = null;
    list.forEach(function (candidate) {
      if (!item && Number(candidate && candidate.index) === index) item = candidate;
    });
    if (!item) return;
    var key = String(item.url || item.title || '');
    if (!key || seen[key]) return;
    seen[key] = true;
    out.push({
      index: index,
      title: String(item.title || ''),
      publisher: String(item.publisher || ''),
      date: String(item.dateKey || ''),
      url: String(item.url || '')
    });
  });
  return out.slice(0, RM_DAILY_TALK_NEWS.MAX_SOURCE_PICKS);
}

/** Pairs of {"en", "ko"} — a word (STEP 1) or one AAA line (STEP 5). */
function buildDailyTalkPairSchema_() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['en', 'ko'],
    properties: {
      en: { type: 'string' },
      ko: { type: 'string' }
    }
  };
}

/** Required JSON fields of a card for a structure type. */
function dailyTalkContentFields(structureType) {
  if (structureType === 'NEWS_DRILLS') return ['topicEn', 'topicKo', 'news', 'keywords'];
  var step5 = structureType === 'MESSAGE_HOUSE' ? 'messageHouse' : 'aaa';
  var fields = RM_DAILY_TALK_GEN.CONTENT_FIELDS.concat([step5]);
  // A SMALL_TALK card also carries its 중급 LEVEL UP section (2026-11-30) and
  // its search-first SEO title / meta description (2026-12-22). A business
  // card does not: NEWS_DRILLS and the old MESSAGE_HOUSE keep the fields they
  // always had.
  return step5 === 'aaa' ? fields.concat(['levelUp', 'seoTitle', 'seoDescription']) : fields;
}

/**
 * JSON schema for the business news card: today's news briefing, then five
 * keywords with two pattern drills each.
 */
function buildDailyTalkNewsSchema_() {
  var keywordItem = {
    type: 'object',
    additionalProperties: false,
    required: ['en', 'ko', 'usageKo', 'drills'],
    properties: {
      en: { type: 'string' },
      ko: { type: 'string' },
      usageKo: { type: 'string' },
      drills: {
        type: 'array',
        minItems: RM_DAILY_TALK_NEWS.DRILL_COUNT,
        maxItems: RM_DAILY_TALK_NEWS.DRILL_COUNT,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['en', 'ko', 'highlight'],
          properties: {
            en: { type: 'string' },
            ko: { type: 'string' },
            highlight: { type: 'string' }
          }
        }
      }
    }
  };

  return {
    type: 'object',
    additionalProperties: false,
    required: dailyTalkContentFields('NEWS_DRILLS'),
    properties: {
      topicEn: { type: 'string' },
      topicKo: { type: 'string' },
      news: {
        type: 'object',
        additionalProperties: false,
        required: ['headlineEn', 'summaryKo', 'sourceIndexes'],
        properties: {
          headlineEn: { type: 'string' },
          summaryKo: {
            type: 'array',
            minItems: RM_DAILY_TALK_NEWS.MIN_SUMMARY_LINES,
            maxItems: RM_DAILY_TALK_NEWS.MAX_SUMMARY_LINES,
            items: { type: 'string' }
          },
          sourceIndexes: {
            type: 'array',
            minItems: 1,
            maxItems: RM_DAILY_TALK_NEWS.MAX_SOURCE_PICKS,
            items: { type: 'integer', minimum: 1 }
          }
        }
      },
      keywords: {
        type: 'array',
        minItems: RM_DAILY_TALK_NEWS.KEYWORD_COUNT,
        maxItems: RM_DAILY_TALK_NEWS.KEYWORD_COUNT,
        items: keywordItem
      }
    }
  };
}

/**
 * JSON schema for one Daily Talk item (Responses API structured output).
 * structureType picks the step 5 object: `aaa` (Answer / Add / Ask) or
 * `messageHouse` (Conclusion / Reason / Detail / Suggestion).
 */
function buildDailyTalkContentSchema(structureType) {
  if (structureType === 'NEWS_DRILLS') return buildDailyTalkNewsSchema_();
  var pieceSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['role', 'text'],
    properties: {
      role: { type: 'string', enum: RM_DAILY_TALK_ROLES.slice() },
      text: { type: 'string' }
    }
  };
  var sentenceSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['ko', 'order', 'en'],
    properties: {
      ko: { type: 'string' },
      order: {
        type: 'array',
        minItems: RM_DAILY_TALK_GEN.MIN_ORDER_PIECES,
        maxItems: RM_DAILY_TALK_GEN.MAX_ORDER_PIECES,
        items: pieceSchema
      },
      en: { type: 'string' }
    }
  };
  var pair = buildDailyTalkPairSchema_();
  var type = structureType === 'MESSAGE_HOUSE' ? 'MESSAGE_HOUSE' : 'AAA';

  var properties = {
    topicEn: { type: 'string' },
    topicKo: { type: 'string' },
    snackEn: { type: 'string' },
    snackKo: { type: 'string' },
    words: {
      type: 'array',
      minItems: RM_DAILY_TALK_GEN.WORD_COUNT,
      maxItems: RM_DAILY_TALK_GEN.WORD_COUNT,
      items: pair
    },
    sentences: {
      type: 'array',
      minItems: RM_DAILY_TALK_GEN.SENTENCE_COUNT,
      maxItems: RM_DAILY_TALK_GEN.SENTENCE_COUNT,
      items: sentenceSchema
    }
  };

  if (type === 'MESSAGE_HOUSE') {
    properties.messageHouse = {
      type: 'object',
      additionalProperties: false,
      required: ['pick', 'conclusion', 'reason', 'detail', 'suggestion'],
      properties: {
        pick: { type: 'integer', minimum: 1, maximum: RM_DAILY_TALK_GEN.SENTENCE_COUNT },
        conclusion: pair,
        reason: pair,
        detail: pair,
        // Required by the schema, but both strings are empty when a next step
        // is not needed; normalizeGeneratedContent drops empty pairs.
        suggestion: pair
      }
    };
  } else {
    properties.aaa = {
      type: 'object',
      additionalProperties: false,
      required: ['pick', 'answer', 'add', 'ask'],
      properties: {
        pick: { type: 'integer', minimum: 1, maximum: RM_DAILY_TALK_GEN.SENTENCE_COUNT },
        answer: pair,
        add: pair,
        ask: pair
      }
    };
    // 2026-12-22: search-first title and meta description (prompt rules below).
    properties.seoTitle = { type: 'string' };
    properties.seoDescription = { type: 'string' };
    // LEVEL UP · 중급 MESSAGE HOUSE — the same answer at OPIc length. Small talk
    // only; the JSON is stored in LEVEL_UP_JSON and rendered under STEP 5.
    properties.levelUp = {
      type: 'object',
      additionalProperties: false,
      required: ['lead', 'paragraphs', 'points'],
      properties: {
        lead: { type: 'string' },
        paragraphs: {
          type: 'array',
          minItems: RM_DAILY_TALK_LEVEL_UP.PARAGRAPH_COUNT,
          maxItems: RM_DAILY_TALK_LEVEL_UP.PARAGRAPH_COUNT,
          items: { type: 'string' }
        },
        points: {
          type: 'array',
          minItems: RM_DAILY_TALK_LEVEL_UP.MIN_POINTS,
          maxItems: RM_DAILY_TALK_LEVEL_UP.MAX_POINTS,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['en', 'ko', 'note'],
            properties: {
              en: { type: 'string' },
              ko: { type: 'string' },
              note: { type: 'string' }
            }
          }
        }
      }
    };
  }

  return {
    type: 'object',
    additionalProperties: false,
    required: dailyTalkContentFields(type),
    properties: properties
  };
}

/**
 * Builds the system/user prompt for one track.
 * options: { date, level, recentTopics: ['topic', ...], seed, news: [candidate] }
 *
 * SMALL_TALK writes the academy's five steps. BUSINESS writes today's news
 * card and needs the numbered news candidates in `options.news`.
 */
function buildContentPrompt(track, options) {
  var normalizedTrack = normalizeTrack(track) === RM_TRACKS.BUSINESS ? RM_TRACKS.BUSINESS : RM_TRACKS.SMALL_TALK;
  if (normalizedTrack === RM_TRACKS.BUSINESS) return buildBusinessNewsPrompt_(options);
  return buildSmallTalkPrompt_(options);
}

/** The five-step small talk card: one textbook question, answered in AAA. */
function buildSmallTalkPrompt_(options) {
  var opts = options || {};
  var level = String(opts.level || RM_DAILY_TALK_GEN.DEFAULT_LEVEL).trim().toUpperCase();
  var recent = (opts.recentTopics || []).filter(Boolean).slice(0, RM_DAILY_TALK_GEN.RECENT_TOPIC_LOOKBACK);
  var recentQuestions = (opts.recentQuestions || []).filter(Boolean).slice(0, RM_DAILY_TALK_GEN.RECENT_TOPIC_LOOKBACK);
  var seed = String(opts.seed || '').trim();
  var question = String(opts.questionEn || '').trim();

  var system = [
    'You write Ryan Daily Talk, the weekday English-learning card that Ryan Members, an English conversation academy in Busan,',
    'sends to Korean adult learners on KakaoTalk. Brand line: "English Opens a New World."',
    'The reader is a busy Korean adult at ' + level + ' level (CEFR A2-B1): they understand everyday English but',
    'freeze when they have to speak. Write warm, practical, natural English they can actually say today.',
    '',
    'Voice: the easy-going coworker everyone likes talking to at a meetup — natural, plain, warm, never a textbook and never a copywriter.',
    'A small smile is welcome, as long as it is the smile of recognition: the reader nods and thinks "that is exactly my life, I am saying that tomorrow".',
    'The smile comes from a real, ordinary situation said the way people really say it, for example:',
    '  "I cook at home, but after work I keep it to five minutes." / "Rainy days are dangerous for me — I can finish a whole plate of jeon by myself."',
    '  "My weekends? Mostly sleeping, and I am not sorry about it." / "I order delivery more than I should, so I try to cook twice a week."',
    'Keep every sentence at the level of a real conversation: contractions, everyday verbs, 16 words or fewer, so the reader can say the line',
    'out loud in one breath without stopping to work it out.',
    'Never write a forced or literary image, an exaggeration that only works on paper, or an object doing something a Korean speaker would never say:',
    'no "my magic ingredient is eggs", no "I love jeon enough to guard the first piece", no "my hand moves before my English does".',
    'When a line would make the reader stop and ask what it means, drop it and say the plain thing instead ("I always end up eating the last piece").',
    'Never translate Korean word for word into English that no native speaker says, and never write Korean sentences Koreans do not speak out loud:',
    '  "Do you know a good jeon place near here?" is natural English; "근처에 맛있는 전집 아세요?" is spoken Korean, "당신은 이 근처에 맛있는 전집을 아세요?" is not.',
    '',
    'Meaning first, words second: the Korean is the meaning, and the English is how a native speaker says that meaning at a first meeting.',
    'So never walk a Korean idiom, a slang word or a 속뜻 into English word for word — in those lines a literal translation lands on nothing:',
    '  감이 살아 있다 is not "your sense is alive" but "your sense of style is on point"; 눈에 띄다 is not "caught by the eye" but "really stands out";',
    '  마음이 넓다 is not "your mind is wide" but "you\'re big-hearted"; 손이 크다 is not "your hands are big" but "you\'re generous with food".',
    'Pick the native expression FIRST — on point, spot-on, have an eye for, stands out, big-hearted, generous — then write the Korean',
    '"ko" lines so they explain that expression in plain spoken Korean. The English leads and the Korean explains it, never the other way round.',
    'No English field may hold a Korean word order kept on purpose, a dictionary gloss of a Korean word, or a coined English word made from',
    'a Korean one. When no native expression carries the meaning, say the plain everyday thing instead of the clever literal one.',
    'Keep the time the Korean keeps: no today / these days / right now that the Korean does not say. A general remark stays general —',
    '"your sense of style is on point" never becomes "your sense of style is on point today".',
    'Before you return, reread every English field on its own — snackEn, words[].en, sentences[].en, aaa.answer/add/ask, levelUp.paragraphs,',
    'points[].en — and ask of each line: would a native speaker say this at a meetup, with no Korean in mind? Where a line reads like Korean',
    'in English clothes, replace it with the native expression, then fix that field\'s Korean (and a point\'s "note") so the two still say the same thing.',
    'The humour is gently self-deprecating about the reader\'s own ordinary life (too tired to cook, eating too much on a rainy day, another delivery order);',
    'it is never about the person in front of them, and never a pun that needs explaining.',
    'Never: textbook clichés and empty adjectives (It\'s very nice, I like summer because the weather is good), puns that need explaining,',
    'sarcasm aimed at the person in front of you, or a laugh at the listener\'s expense (age, looks, body, money, job title, nationality).',
    'The smile has a place: ① answers the question plainly and specifically, ② adds one everyday detail the reader really lives,',
    '③ stays a real question the learner actually wants answered. The Korean carries the same warmth — the feeling, not only the words.',
    'Funny still has to be safe to say out loud to a stranger at a first meeting: warm, light, and impossible to take the wrong way.',
    '',
    'Every SMALL TALK card teaches ONE answer to ONE question from the academy\'s own textbook, 영어입담비법서,',
    'walked in its volume and unit order: the small-talk questions an adult learner is really asked in a first conversation.',
    'The card\'s question is handed to you below. Use it word for word in snackEn; never swap it for a question of your own,',
    'and never turn the card into a made-up scene of the day.',
    '',
    'Every card teaches that answer in five steps, in this exact order:',
    'Step 1 Key words: three words or expressions the learner needs to answer today\'s question, each with its Korean meaning.',
    'Step 2 Korean sentences: three Korean sentences that answer today\'s question in the order the learner says them —',
    '① Answer answers the question in one sentence, ② Add adds the reason, the detail or the example,',
    '③ Ask asks the other person a fitting question on the same topic and hands the turn over — never today\'s question said again.',
    'Step 3 English word order: the same three Korean sentences, cut into meaning pieces and rearranged into English word order',
    '(누가 / 한다 / 무엇을 / 어디서 / 언제 / 어떻게), so the learner stops translating word for word from Korean.',
    'A statement (① and ②) reads 누가 → 한다. The question back (③) reads in ENGLISH question order:',
    'a WH-question always opens with the piece that carries its question word, then do/does/did keeps the main verb AFTER the subject —',
    '의문사 → 누가 → 한다 → the rest (how do you ring… = 어떻게 · 누가 · 한다), and a Yes/No do-question reads 누가 → 한다 → the rest;',
    'be / can / will / have puts the verb BEFORE the subject — 의문사 → 한다 → 누가 → the rest, and a Yes/No question reads 한다 → 누가.',
    'The cut always falls between meaning blocks: a whole clause or phrase (when I\'m indoors, because it was cold, on a rainy day) stays ONE piece,',
    'never split in half across two roles, and inside that piece the Korean words are read the way English says the clause.',
    'Keep each chip short enough to read in one glance (about 12 Korean syllables or fewer): a long clause that runs past that',
    'is cut between its meaning blocks (a time, place or purpose block apart from the object) into two shorter chips, never mid-phrase.',
    'Step 4 English sentences: the same three sentences translated into natural spoken English.',
    'Step 5 AAA: the same three sentences said as one answer to today\'s question in a real conversation —',
    'Answer (answer in one sentence), Add (one reason or detail), Ask (ask back and hand the turn over).',
    'This card is SMALL TALK: real first-meeting social English, the words the learner says to someone they have just met.',
    '',
    'The scene of every SMALL TALK card is a first meeting. The reader is at a meetup, a conference or workshop, a class, a café, a building party,',
    'a networking event or a trip, has just met one person there, and that person asks today\'s question, or the learner answers it while they talk.',
    'So ① is the answer the learner gives, ② is the reason or detail that keeps it alive, and ③ is the question they ask back',
    '(What about you? / Do you live near here? / Have you tried the food here?) — the one line that gives the turn back.',
    '③ never repeats today\'s question back word for word: the other person has just said it, and answering it with the same sentence',
    'makes the learner sound like they were not listening. Take the same topic from a new angle instead — another verb, another detail,',
    'or the other person\'s answer turned back on them. After "Do you like cold weather?" a natural ③ is "Do you enjoy winter?"',
    'or "What do you do to stay warm in winter?", not "Do you like cold weather?".',
    'Step 5 AAA is how that same answer really comes out: Answer says ① as the learner\'s own answer,',
    'Add says ② so the answer is not a dead end, and Ask says ③ to give the turn back to the other person.',
    '',
    'Each card also carries one LEVEL UP section under Step 5: the same answer to the same question, said the way a learner',
    'answers an OPIc question — three paragraphs, six to eight longer sentences (two or three per paragraph), one person talking',
    'a little longer about the same everyday thing.',
    'It is still the same speaker, the same scene and the same story as Steps 1-5; it is a longer answer, never a different one,',
    'and it never repeats the three short sentences word for word.',
    'What makes it 중급 is the grammar it can hold, not fancier words: the tense moves where the story needs it,',
    'and the answer always carries mid-level tense, not just present and past — at least one present perfect progressive',
    '(has been -ing / I\'ve been -ing: something that started before and is still going) and at least one past perfect',
    '(had + p.p. / hadn\'t + p.p.: what was already true before the moment being told), each where the story needs it.',
    'Two ideas join through a relative clause (which / that / who) or a time clause (when I was a kid, ...), and one or two',
    'of the unit\'s intermediate words sit naturally in it.',
    'A participle phrase (Aged in sherry casks, it ... / Lined with cafes, ...) is one garnish, not a pattern: at most ONE',
    'in the whole section, never two paragraphs opening the same way, and every other sentence starts with its subject.',
    'Below the answer sit three or four expressions from it, and each one\'s Korean note names the grammar that',
    'expression does in an answer (현재완료진행 / 과거완료 / which 계속적 용법 / 분사구문 ...), so the section also works',
    'as a grammar sheet: at least two notes name a grammar point, and the grammar name never goes inside the English expression.',
    'About 25 words is the ceiling for one LEVEL UP sentence; the 16-word rule above is for Steps 1-5.',
    'It is still spoken English, said out loud: no essay voice, no “in conclusion”, no literary image, no personified object,',
    'no exaggeration that only works on paper. A longer answer is not a cleverer one.',
    'Its last line hands the turn back with a longer question than the card\'s ③ (Have you ever tried ...? / What about you —',
    'do you ...?), because a learner who can say all of this can also ask all of this.',
    'A card is not a diary or a self-talk script: no narrating chores, no receiving a parcel or a delivery at home, no describing the rooms of the learner\'s own house,',
    'no instructions or labels the learner would never say out loud.',
    '',
    'The five steps must all point at the same question: the words of Step 1 are the words used in Steps 2-4,',
    'Steps 2-4 are exactly the Answer, the Add and the Ask, and Step 5 says those same three sentences as one answer.',
    'Never use markdown, emoji, hashtags or quotation marks around whole fields. Return JSON only.'
  ].join('\n');

  // Today's question belongs to one textbook unit; carry that unit's name and
  // its book words into the prompt so the card can use them when they fit.
  var unit = question ? dailyTalkQuestionUnit_(question) : null;
  var unitHintLine = dailyTalkUnitHintLine_(unit);

  var lines = [
    'Track: ' + RM_DAILY_TALK_TRACK_BRIEFS.SMALL_TALK,
    'Learner level: ' + level,
    (opts.date ? 'Send date: ' + opts.date : ''),
    (question ? 'Today\'s question (from 영어입담비법서) — use it word for word: "' + question + '"' : ''),
    (unit ? 'Today\'s textbook unit: ' + dailyTalkUnitLabel_(unit) +
      (unit.pages ? ' (' + unit.pages + ')' : '') : ''),
    (unitHintLine ? 'Textbook words of this unit: ' + unitHintLine : ''),
    (unitHintLine ? 'These are the academy\'s own words for this unit. Use one or two of them only where they make today\'s answer better\n' +
      'or more natural, so Step 1 can teach a word the learner actually says; never force a word in or swap today\'s question for a word list.' : ''),
    (recentQuestions.length ? 'Do NOT use these questions, they were asked recently: ' + recentQuestions.join(' | ') : ''),
    (seed ? 'Topic seed (use it or a close variation): ' + seed : ''),
    recent.length ? 'Do NOT reuse these recent topics: ' + recent.join(' | ') : '',
    '',
    (question
      ? 'The question is fixed. Build the whole card as this reader\'s answer to it.'
      : 'Today\'s question — choose ONE of the academy\'s 영어입담비법서 small-talk questions below, given in the book\'s volume · unit order, and walk the list from day to day;\n' +
        'do not stay on the same question two days running, and never repeat a recent question:\n' +
        dailyTalkSocialQuestionLines_().join('\n')),
    '',
    'The scene: one real first meeting. The learner has just met one person — at a meetup, a conference or workshop, a class, a café,',
    'a building party, a networking event, or on a trip — and that person asks today\'s question. Everything on this card happens inside that one conversation.',
    '',
    'One question, one answer. Fill every field of the JSON schema:',
    '- topicEn: a short catchy English title, 2-6 words, naming what today\'s question is about (no ending period). A light wink is',
    '  welcome ("Summer and I Have History"), but no wordplay that needs explaining.',
    '- topicKo: the same title in natural Korean (no English parentheses).',
    '- seoTitle: the search-first Korean title for Google and Naver, WITHOUT the "[Small Talk] " prefix (the publisher adds it), no quotes,',
    '  no ending period, 12-40 Korean characters. Put the search phrase first: a learner who does not know today\'s words would type it into Google.',
    '  When today\'s card teaches a Korean word, slang or expression people look up, use "<표현> 뜻·영어로 — <짧은 한국어 뜻/설명>"',
    '  (e.g. "억까 뜻·영어로 — 이유 없는 비난", "테토 vs 에겐 뜻·영어로 — 성향 표현", "야르·아자스 뜻·영어로 — Big W / Preciate it").',
    '  When the card is about a situation or a question, use "<상황> 영어로 — <핵심 영어 표현>"',
    '  (e.g. "추운 날씨 대화 영어로 — cold weather", "점심 약속 잡기 영어로 — grab lunch").',
    '  The exact string "뜻·영어로" or "영어로" must appear near the front, and the part after the dash is a real English word or expression from today\'s card.',
    '- seoDescription: the meta description shown under that title in search results — ONE line, no newline, 70-150 characters, no brand name.',
    '  The FIRST sentence gives the Korean meaning and the actual English expression in double quotes:',
    '  e.g. "억까"는 이유 없는 비난이에요. 영어로는 "hate for no reason"이라고 해요. — start with the Korean term in double quotes, then its meaning, then the English expression in double quotes.',
    '  For a situation card: "추운 날씨 대화" — "It\'s freezing this morning."은 "오늘 아침 정말 춥네요"라는 뜻이에요.',
    '  Then one short sentence on what the learner practices today (e.g. "카페에서 주문할 때 바로 쓰는 세 문장을 익혀 봅니다.").',
    '  Never open with a question, never open with "오늘은", and no emoji.',
    '- snackEn: 2 sentences (max 40 words) in this shape: Someone asks: "<today\'s question>" Here is how to answer naturally with Answer, Add and Ask.',
    '  Add where the learner is when it fits (at a workshop / at a café), and copy today\'s question exactly as given, inside double quotation marks.',
    '- snackKo: a faithful, natural Korean translation of snackEn, including the question.',
    '- words: exactly ' + RM_DAILY_TALK_GEN.WORD_COUNT + ' items. Each has "en" (the word or expression as it is said, max 5 words)',
    '  and "ko" (its meaning in Korean, dictionary style: 나는 마신다 / 따뜻한 커피 / 출근길에).',
    '  Pick the words today\'s answer really needs, ones the learner can reuse in other sentences today.',
    '- sentences: exactly ' + RM_DAILY_TALK_GEN.SENTENCE_COUNT + ' items, the answer to today\'s question in the order the learner says it:',
    '  ① Answer = a statement that answers the question, ② Add = one more statement with the reason, the detail or the example,',
    '  ③ Ask = one question to the other person, ending with a question mark, about the same topic from a new angle —',
    '  never today\'s question repeated.',
    '  "ko" = that sentence in natural Korean (max 20 words) that uses at least one of the words — something the learner says TO the other person.',
    '  "order" = the SAME Korean sentence cut into meaning pieces and rearranged into English word order.',
    '  Each piece is {role / text}: role is one of 누가 (who), 한다 (does), 무엇을 (what), 어디서 (where),',
    '  언제 (when), 어떻게 (how); text is that piece in the Korean words of "ko".',
    '  Cut between meaning blocks, never through one. A whole clause or phrase is ONE piece:',
    '  a time clause or time phrase (when / while / before / after / until, 지난 주말, 아침에) → 언제;',
    '  a place or prepositional phrase (바닷가에서, 이 근처에) → 어디서;',
    '  a reason, condition or manner clause (because / since / if / so that, ~기 때문에, ~면, ~하도록) → 어떻게.',
    '  Never split one clause into an 어디서 piece and an 언제 piece: 실내에 있을 때 is not 실내에 + 있을 때.',
    '  Inside a clause piece, write the Korean words in the order ENGLISH says that clause — subject → verb → object / place / complement —',
    '  not in Korean order, because the chip is there to show the learner the English order of that whole block.',
    '  Example: 저는 실내에 있을 때 비 오는 날을 좋아해요. (I like rainy days when I\'m indoors.)',
    '  → 누가/저는, 한다/좋아해요, 무엇을/비 오는 날을, 언제/내가 있다 실내.',
    '  Example for 나는 지난 주말에 바닷가를 걸었다: 누가/나는, 한다/걸었다, 무엇을/바닷가를, 언제/지난 주말.',
    '  Use ' + RM_DAILY_TALK_GEN.MIN_ORDER_PIECES + '-' + RM_DAILY_TALK_GEN.MAX_ORDER_PIECES + ' pieces and always include 누가 and 한다.',
    '  The piece order follows the kind of sentence:',
    '  - ① and ② are statements: 누가 → 한다 → 무엇을 → 어디서 → 언제 → 어떻게.',
    '  - ③ is the question back to the other person — never lay ③ out like a statement. Lay it out in ENGLISH question order,',
    '    which depends on how the English question is built:',
    '    · WH + do/does/did (How do you…, What did your family…, Where do you…): 의문사 → 누가(주어) → 한다(본동사) → 나머지.',
    '      Example: "How do you usually ring in the new year?" → 어떻게/뭐 하면서, 누가/그쪽은, 한다/보내요, 무엇을/새해를.',
    '      Example: "What do you usually do on a rainy day?" → 무엇을/무엇을, 누가/당신, 한다/하나요, 언제/보통 비 오는 날에.',
    '      Example: "Where do you keep ending up these days?" → 어디서/어디에, 누가/선생님은, 한다/자주 와져요, 언제/요즘은.',
    '      NEVER put 한다 in front of 누가 for a do/does/did question: "How do you…" is How → do → you → ring, not "How ring in you".',
    '    · WH + be / can / will / have (What are you…, Can you…): 의문사 → 한다(be/조동사) → 누가(주어) → 나머지.',
    '      Example: "What are you looking for today?" → 무엇을/뭐, 한다/찾고 계세요, 언제/오늘.',
    '    · Yes/No + do/does/did (Do you…, Did your parents…, Does tipping…): 누가(주어) → 한다(본동사) → 나머지.',
    '      Example: "Do you like cold weather?" → 누가/당신은, 한다/좋아하세요, 무엇을/추운 날씨를.',
    '    · Yes/No + be / can / will / have (Are you…, Can you…, Have you…): 한다(be/조동사) → 누가(주어) → 나머지.',
    '      Example: "Are you someone who takes time to open up?" → 한다/당신은 그런 사람인가요, 누가/당신은, 무엇을/시간을 들이는, 언제/마음을 열기까지.',
    '    · WH whose question word is the subject (What\'s one thing…, What gets your energy up…): 누가/의문사 → 한다 → 나머지.',
    '      Example: "What\'s one thing you\'re proud of this year?" → 누가/스스로 제일 잘했다 싶은 거, 한다/있어요, 언제/올해.',
    '    Never leave the question-word piece at the end, and never start a WH-question with 한다 when the question word is elsewhere.',
    '    Do NOT write a 조동사 piece yourself — the card adds the small do/does/did chip in its English place.',
    '  Keep every chip short enough to read in one glance (about 12 Korean syllables or fewer). When a clause would run longer,',
    '  cut between its meaning blocks (a time, place or purpose block apart from the object) so it becomes two shorter chips — never mid-phrase.',
    '  Never use the "/" character inside a piece.',
    '  A linking word the English puts first (But / So / And) belongs inside the clause it opens — never a separate chip at the end.',
    '  "en" = that same sentence in natural spoken English (max 16 words, contractions).',
    '- aaa: "pick": 1 — the ① Answer sentence opens the answer. Then write those same three sentences as one spoken answer:',
    '  "answer" = Answer: ① said as the learner\'s own answer to today\'s question;',
    '  "add" = Add: ② with the reason, the detail or the example, so the answer is not a dead end;',
    '  "ask" = Ask: ③, one natural question back to the other person that fits what was just said, ends with a question mark,',
    '  and is not today\'s question again in other punctuation.',
    '  Each of answer / add / ask has "en" and "ko".',
    '- levelUp: the same answer at OPIc length — the card\'s 중급 MESSAGE HOUSE. Write English, in the learner\'s own voice,',
    '  on today\'s same question and the same everyday story:',
    '  "paragraphs" = exactly ' + RM_DAILY_TALK_LEVEL_UP.PARAGRAPH_COUNT + ' strings, ' + RM_DAILY_TALK_LEVEL_UP.MIN_SENTENCES + '-' +
      RM_DAILY_TALK_LEVEL_UP.MAX_SENTENCES + ' English sentences in total, 2-3 per paragraph.',
    '  Paragraph 1 answers again in one longer sentence and adds the concrete detail that makes it real.',
    '  Paragraph 2 is the reason, the example or the short story — that is where a sentence grows:',
    '  join two ideas with which / that / who or a time clause (when I was a kid, ...).',
    '  Paragraph 3 says how it ends or what it means to the speaker, then hands the turn back with a question',
    '  (Have you ever tried ...? / What about you — do you ...?).',
    '  The section must show mid-level tense, not only present and past: at least one present perfect progressive',
    '  (has been -ing: something that started before and is still going) and at least one past perfect',
    '  (had + p.p. or hadn\'t + p.p.: what was already true before the moment being told), each where the story needs it.',
    '  A participle phrase (Lined with cafes, ... / Aged in sherry casks, it ...) may appear ONCE in the whole section at most:',
    '  never start more than one paragraph with one, and let every other sentence open with its subject (The street, We, It).',
    '  "lead" = one Korean line telling the learner what this section is: 같은 주제를 오픽 답변 길이로 늘려 말해 봅니다,',
    '  followed by what got added (현재완료진행·과거완료·관계대명사·분사구문·중급 단어).',
    '  "points" = ' + RM_DAILY_TALK_LEVEL_UP.MIN_POINTS + '-' + RM_DAILY_TALK_LEVEL_UP.MAX_POINTS +
      ' expressions taken from that text: "en" is the expression as it appears in a paragraph (a few words, max ' +
      RM_DAILY_TALK_LEVEL_UP.POINT_MAX_WORDS + '),',
    '  "ko" its Korean meaning, "note" a Korean grammar tip that says what that expression does in the answer',
    '  (현재완료진행으로 계속 이어지는 일 / 과거완료로 그 전에 이미 있던 일 / which 계속적 용법 / 분사구문 ... — not just the meaning).',
    '  "en" stays English only: the grammar name such as (현재완료진행) belongs in "note", never inside "en".',
    '  Fill "note" for every point, and let at least two of them name a grammar point.',
    '  LEVEL UP keeps English in "paragraphs" and "points[].en", and Korean in "lead", "points[].ko" and "points[].note".',
    '  It may not start a new topic, a new person or a new scene, and it may not copy the card\'s three short sentences;',
    '  it says the same thing, longer.',
    '',
    'Hard rules:',
    '- Natural first, warm second: every line has to sound like something a real person says out loud at a meetup — plain, everyday,',
    '  16 words or fewer per English sentence, contractions, A2-B1. ① answers plainly and specifically (never a neutral textbook verdict such as It\'s okay / I\'m fine with it,',
    '  and never a clever image), ② adds one concrete everyday detail from the reader\'s own day.',
    '- No metaphor, no exaggeration, no literary image, no personified object, no word-for-word Korean put into English.',
    '  If a line needs explaining, it is the wrong line: say the plain thing instead.',
    '- Meaning first, words second: a Korean idiom, slang word or 속뜻 never goes into English word for word. Choose the native expression',
    '  first (on point / spot-on / have an eye for / stands out / big-hearted) and write the Korean meaning to match it — "your sense is',
    '  alive" for 감이 살아 있다 fails the card, and so does a coined English word built from a Korean one.',
    '- No time adverb the Korean does not say: no today / these days / now added out of habit, because it narrows a general remark into one',
    '  day ("your sense of style is on point", never "on point today").',
    '- Self-check before returning: reread every English field as English only and rewrite the line that only lands if the reader knows the',
    '  Korean; then keep snackKo, ko and note true to the English you kept.',
    '- The Korean is spoken Korean too: write what a Korean person says out loud (근처에 맛있는 전집 아세요?), never a written-style',
    '  translation (당신은 ~하나요?), and keep the same warmth in both languages.',
    '- ① answers and ② adds one everyday detail; ③ stays a genuine question, at most lightly warm.',
    '- One everyday detail per card: ① and ② must not both turn on the same detail, and everyday things keep the name people really say',
    '  (eggs, jeon, delivery, the air conditioner).',
    '- Funny never means rude: no sarcasm aimed at the other person, no jokes about age, looks, body, money, job title or nationality,',
    '  and nothing that a stranger could take the wrong way.',
    '- Every sentence answers today\'s question the way a real person would: no talking to oneself, no narrating chores,',
    '  no receiving a parcel or a delivery at home, no describing the rooms of the learner\'s own house.',
    '- Sentence ③ is the only question and ends with "?", while ① and ② are statements.',
    '- ③ Ask is never today\'s question handed back as it was asked (not "Do you like cold weather?" after "Do you like cold weather?",',
    '  and not the same words with "so" or "too" added): ask about the same topic in wording the learner has not just heard.',
    '- The three sentences each do a different job and never repeat each other: ① answers, ② adds a detail or a short story,',
    '  ③ asks the other person — not two sentences that say the same thing in other words.',
    '- The three sentences follow one answer in order (① answers, ② adds, ③ hands the turn over),',
    '  and the Step 5 answer, add and ask are that same answer.',
    '- At least two of the three words must visibly appear in the three English sentences (sentences[].en).',
    '- The answer must be built on the ① sentence: keep its key words so the learner hears the same expression again.',
    '- The pieces of "order" use the words of "ko" and say nothing new — no idea added, none dropped, the meaning does not change.',
    '  What changes is the layout: between pieces the English word order, and inside a clause piece the order of that clause itself',
    '  (when I\'m indoors → 언제 / 내가 있다 실내).',
    '- Each "en" is the translation of its own "ko": same meaning, same length, no extra ideas.',
    '- Write spoken English: use contractions (I\'m, it\'s, we\'ll, don\'t) and avoid textbook stiffness.',
    '- English fields contain English only (no Hangul). Korean fields contain Korean (Hangul) only.',
    '- snackEn carries today\'s question word for word inside double quotation marks.',
    '- Keep every expression polite and safe for a workplace and a family chat.',
    '- No brand names, no prices, no politics, no religion, no medical or legal advice.',
    '- Nothing too personal for a first meeting: no questions about age, salary, religion, politics, health or relationship status.',
    '- The topic must be different from the recent topics above and useful this week.',
    '- The LEVEL UP is this same card said longer, so it keeps today\'s question, the same story and the same speaker:',
    '  ' + RM_DAILY_TALK_LEVEL_UP.PARAGRAPH_COUNT + ' paragraphs, ' + RM_DAILY_TALK_LEVEL_UP.MIN_SENTENCES + '-' +
      RM_DAILY_TALK_LEVEL_UP.MAX_SENTENCES + ' sentences, ' + RM_DAILY_TALK_LEVEL_UP.MIN_POINTS + '-' +
      RM_DAILY_TALK_LEVEL_UP.MAX_POINTS + ' expressions. A shorter or longer answer fails the card.',
    '- The LEVEL UP also has to teach: no more than ' + RM_DAILY_TALK_LEVEL_UP.MAX_PARTICIPLE_PHRASES +
      ' participle phrase in the whole section, at least one',
    '  present perfect progressive (has/have been -ing), at least one past perfect (had p.p.), and a Korean grammar',
    '  note on every point (at least ' + RM_DAILY_TALK_LEVEL_UP.MIN_GRAMMAR_NOTES + ' of them naming a grammar point).',
    '  A section that misses any of these fails the card.'
  ].filter(function (line, index, all) { return line !== '' || all[index - 1] !== ''; });

  return {
    track: RM_TRACKS.SMALL_TALK,
    level: level,
    structureType: 'AAA',
    schemaName: 'ryan_daily_talk_small_talk',
    schema: buildDailyTalkContentSchema('AAA'),
    system: system,
    user: lines.join('\n')
  };
}

/**
 * The business news card: one story from today's real economy/business news,
 * five English keywords from it, and two pattern drills for each keyword.
 */
function buildBusinessNewsPrompt_(options) {
  var opts = options || {};
  var level = String(opts.level || RM_DAILY_TALK_GEN.DEFAULT_LEVEL).trim().toUpperCase();
  var candidates = Array.isArray(opts.news) ? opts.news : [];
  var recent = (opts.recentTopics || []).filter(Boolean).slice(0, RM_DAILY_TALK_GEN.RECENT_TOPIC_LOOKBACK);
  var seed = String(opts.seed || '').trim();

  var system = [
    'You write Ryan Daily Talk BUSINESS, the weekday card Ryan Members, an English conversation academy in Busan, sends to Korean office workers on KakaoTalk.',
    'Brand line: "English Opens a New World." The reader is a busy Korean adult at ' + level + ' level (CEFR A2-B1) who reads the economic news every morning',
    'but freezes when the same story has to be said in English. Write short, spoken, workplace-polite English they can use the same day.',
    '',
    'One card is: today\'s real economy/business news (one Korean briefing of 3-4 lines plus one English headline)',
    '+ five English keywords or expressions taken from that news',
    '+ two pattern drills for each keyword, so ten English sentences in all.',
    '',
    'Choose ONE neutral story from the numbered news list the user gives you: interest rates, inflation, the exchange rate, exports,',
    'semiconductors and technology, energy, shipping and logistics, company earnings, hiring and wages, or global trade policy.',
    'Never choose politics, elections, partisan conflict, crime, war, sports or entertainment.',
    '',
    'Pick the story a Korean office worker must know before work, not the story that merely mentions the economy:',
    'a rate decision by the Fed or the Bank of Korea, a jump or slide in the won-dollar rate, prices and inflation, the stock market,',
    'big-tech and semiconductor earnings or investment (Nvidia, Samsung Electronics, SK Hynix, HBM, AI), a tariff or a supply-chain shift,',
    'oil and energy. The list is already ordered with the biggest story first, and its numbers are for citing — take the highest impact one, not the first.',
    'Skip the press-release one-liners a daily feed is full of. A company, a public agency or a local government announcing a certification,',
    'an award, a ceremony, a seminar, a forum, an exhibition, a memorandum of understanding, a recruitment or a donation drive is promotion,',
    'not the morning news: the reader learns nothing about the market or the economy. When the list holds both a big story and one of these,',
    'the big story is always the card.',
    'Never add an opinion, a forecast, an investment tip, or a number that is not in the news list.',
    '',
    'Meaning first, words second: the English headline and every drill sentence is how a native speaker says the story, never the Korean',
    'summary walked word by word into English. A Korean idiom or slang term in the summary gets the native expression that carries it,',
    'and the Korean "ko" / "usageKo" lines are then written to explain that English. No English line carries a time word (today / now)',
    'the story does not need, and no coined English built from a Korean word.',
    '',
    'Write the Korean for a Korean reader in the academy\'s plain, friendly tone. No markdown, no emoji, no hashtags.',
    'Return JSON only.'
  ].join('\n');

  var lines = [
    'Today\'s news candidates, biggest story first (the number in brackets is its sourceIndex):',
    (candidates.length ? formatNewsCandidatesForPrompt(candidates) : '(no candidates were provided — use the news seed below)'),
    (seed ? 'Story seed (use it when it fits one of the candidates): ' + seed : ''),
    (opts.date ? 'Send date: ' + opts.date : ''),
    recent.length ? 'Do NOT reuse these recent topics: ' + recent.join(' | ') : '',
    '',
    'Fill the JSON schema for one card:',
    '- topicEn: the lesson title in English, 2-5 words, no ending period (a short label such as Rates On Hold, not the headline).',
    '- topicKo: the same title in natural Korean, no English in parentheses.',
    '- news.headlineEn: today\'s headline in English, one line, at most 16 words, neutral and factual.',
    '- The card covers ONE story: the highest-impact candidate on the list. Do not blend a certification, an MOU or an event into it.',
    '- news.summaryKo: ' + RM_DAILY_TALK_NEWS.MIN_SUMMARY_LINES + ' or ' + RM_DAILY_TALK_NEWS.MAX_SUMMARY_LINES + ' Korean sentences that tell the story — what happened,',
    '  the number or the decision, and what it changes for a Korean worker. Facts from the news list only, no opinion.',
    '- news.sourceIndexes: the bracket numbers of the 1-' + RM_DAILY_TALK_NEWS.MAX_SOURCE_PICKS + ' news items the summary is based on.',
    '- keywords: exactly ' + RM_DAILY_TALK_NEWS.KEYWORD_COUNT + ' items, in the order the learner should study them. Each item has:',
    '  "en" = the English word or expression as it appears in the news (max ' + RM_DAILY_TALK_NEWS.KEYWORD_MAX_WORDS + ' words), a noun or verb phrase the learner can carry to the office —',
    '  never a lone common verb or function word (rise, rose, fall, said, cut, up, down) and never a bare number,',
    '  "ko" = its Korean meaning, dictionary style (금리를 동결하다 / 기준금리 / 인하 신호),',
    '  "usageKo" = one Korean sentence saying how today\'s news used it,',
    '  "drills" = exactly ' + RM_DAILY_TALK_NEWS.DRILL_COUNT + ' practice sentences with that word or expression:',
    '    "en" = a natural sentence the learner can say at work (max ' + RM_DAILY_TALK_NEWS.DRILL_MAX_WORDS + ' words, contractions welcome),',
    '    "ko" = its Korean translation,',
    '    "highlight" = the exact part of "en" that carries the keyword, copied letter for letter from "en".',
    '  The first drill may restate today\'s news; the second moves the same expression into the learner\'s own work.',
    '',
    'Hard rules:',
    '- Korean fields are Hangul (numbers, and company names that came from the news list, may be Latin). English fields are English only.',
    '- Every English line reads as English first, not as translated Korean: no word-for-word gloss of a Korean idiom or slang term,',
    '  no coined English made from a Korean word, and no time adverb the story does not need.',
    '- Before returning, reread the headline and all ten drill sentences on their own as a native reader would, and rewrite the one that',
    '  only lands if you know the Korean.',
    '- The five keywords are different from each other and are actually used in their own drills.',
    '- "highlight" is a substring of its own "en" sentence, exactly as written there.',
    '- News facts only: no political opinion, no stock tip, no investment advice, no prediction stated as fact.',
    '- The card must work for a learner who did not read the news: every drill sentence stands on its own.',
    '- Keep every expression polite and safe for a Korean office.'
  ].filter(function (line, index, all) { return line !== '' || all[index - 1] !== ''; });

  return {
    track: RM_TRACKS.BUSINESS,
    level: level,
    structureType: 'NEWS_DRILLS',
    schemaName: 'ryan_daily_talk_business_news',
    schema: buildDailyTalkContentSchema('NEWS_DRILLS'),
    system: system,
    user: lines.join('\n')
  };
}

/**
 * One more request when the first answer failed validation: the same prompt
 * plus the failed checks, so the model fixes those instead of guessing again.
 */
function buildContentRepairPrompt(prompt, validation) {
  var base = prompt || {};
  var errors = (validation && validation.errors) || [];
  var copy = {
    track: base.track,
    level: base.level,
    structureType: base.structureType,
    schemaName: base.schemaName,
    schema: base.schema,
    system: base.system,
    user: ''
  };
  var notes = errors.slice(0, 8).map(function (error) {
    return '- ' + error.field + ': ' + error.message;
  });
  copy.user = [
    base.user,
    '',
    'Your previous answer failed these checks:',
    notes.join('\n'),
    '',
    'Return the whole JSON again, keeping what passed and fixing only these. Every check above must hold.'
  ].join('\n');
  return copy;
}

/** Pulls the assistant text out of a Responses API (or Chat Completions) body. */
function extractOpenAiText(payload) {
  if (!payload) return '';
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) return payload.output_text.trim();

  if (Array.isArray(payload.choices) && payload.choices.length) {
    var message = payload.choices[0] && payload.choices[0].message;
    if (message && typeof message.content === 'string') return message.content.trim();
    if (message && Array.isArray(message.content)) {
      return message.content.map(function (part) { return part && part.text ? part.text : ''; }).join('').trim();
    }
  }

  var parts = [];
  (payload.output || []).forEach(function (item) {
    if (!item) return;
    if (Array.isArray(item.content)) {
      item.content.forEach(function (part) {
        if (part && typeof part.text === 'string') parts.push(part.text);
      });
    } else if (typeof item.text === 'string') {
      parts.push(item.text);
    }
  });
  return parts.join('').trim();
}

/** Parses model JSON, tolerating code fences and stray prose. */
function parseGeneratedContent(text) {
  var raw = String(text === null || text === undefined ? '' : text).trim();
  if (!raw) return null;
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  var direct = safeJsonParse(raw, null);
  if (direct && typeof direct === 'object') return direct;
  var start = raw.indexOf('{');
  var end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  return safeJsonParse(raw.slice(start, end + 1), null);
}

function cleanText_(value, options) {
  var keepLines = !!(options && options.keepLines);
  var text = String(value === null || value === undefined ? '' : value).replace(/\r\n?/g, '\n');
  var lines = text.split('\n').map(function (line) {
    return line.replace(/[ \t\u00a0]+/g, ' ').trim();
  });
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  var joined = (keepLines ? lines.join('\n').replace(/\n{2,}/g, '\n') : lines.join(' ')).trim();
  return joined.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
}

/** Trims and coerces a parsed model object into the queue's field shape. */
function normalizeGeneratedContent(parsed, context) {
  var raw = parsed || {};
  var ctx = context || {};
  var track = normalizeTrack(ctx.track) === RM_TRACKS.BUSINESS ? RM_TRACKS.BUSINESS : RM_TRACKS.SMALL_TALK;
  var newsCandidates = Array.isArray(ctx.news) ? ctx.news : [];
  var sentences = (Array.isArray(raw.sentences) ? raw.sentences : []).map(function (row) {
    if (typeof row === 'string') return { ko: cleanText_(row), order: [], en: '' };
    return {
      ko: cleanText_(row && row.ko),
      order: parseOrderPieces_(row && row.order),
      en: cleanText_(row && row.en)
    };
  });

  // The shape follows the payload, so a business row generated before
  // 2026-11-21 (Message House), a news card, and a small-talk card all
  // normalize and validate the way they were written.
  var hasNews = !!(raw.news && typeof raw.news === 'object');
  var hasMessageHouse = !!(raw.messageHouse && typeof raw.messageHouse === 'object');
  var hasAaa = !!(raw.aaa && typeof raw.aaa === 'object');
  var structureType = hasNews
    ? 'NEWS_DRILLS'
    : (hasMessageHouse ? 'MESSAGE_HOUSE' : (hasAaa ? 'AAA' : dailyTalkStructureTypeFor(track)));

  return {
    track: track,
    level: String(ctx.level || RM_DAILY_TALK_GEN.DEFAULT_LEVEL).trim().toUpperCase(),
    structureType: structureType,
    questionEn: cleanText_(ctx.questionEn || raw.questionEn),
    topicEn: cleanText_(raw.topicEn),
    topicKo: cleanText_(raw.topicKo),
    snackEn: cleanText_(raw.snackEn),
    snackKo: cleanText_(raw.snackKo),
    seoTitle: normalizeDailyTalkSeoText_(raw.seoTitle),
    seoDescription: normalizeDailyTalkSeoText_(raw.seoDescription),
    words: (Array.isArray(raw.words) ? raw.words : []).map(function (word) {
      return normalizeDailyTalkPair_(word);
    }),
    sentences: sentences,
    aaa: {
      pick: Number((raw.aaa && raw.aaa.pick) || 0) || 0,
      answer: normalizeDailyTalkPair_(raw.aaa && raw.aaa.answer),
      add: normalizeDailyTalkPair_(raw.aaa && raw.aaa.add),
      ask: normalizeDailyTalkPair_(raw.aaa && raw.aaa.ask)
    },
    messageHouse: normalizeDailyTalkMessageHouse_(raw.messageHouse),
    // A SMALL_TALK card carries its LEVEL UP section; a business card never does
    // (NEWS_DRILLS and the old MESSAGE_HOUSE keep exactly the fields they had).
    levelUp: structureType === 'AAA' ? normalizeDailyTalkLevelUp_(raw.levelUp) : null,
    news: normalizeDailyTalkNews_(raw.news, newsCandidates),
    keywords: normalizeDailyTalkKeywords_(raw.keywords)
  };
}

/**
 * news: {headlineEn, summaryKo:[...], sources:[...]} — the sources come from
 * the real news candidates the model pointed at, never from the model itself.
 */
function normalizeDailyTalkNews_(raw, candidates) {
  var value = raw && typeof raw === 'object' ? raw : {};
  var summary = (Array.isArray(value.summaryKo) ? value.summaryKo : []).map(function (line) {
    return cleanText_(line);
  }).filter(Boolean);
  var indexes = (Array.isArray(value.sourceIndexes) ? value.sourceIndexes : []).map(function (index) {
    return Number(index) || 0;
  }).filter(function (index) { return index > 0; });
  return {
    headlineEn: cleanText_(value.headlineEn),
    summaryKo: summary,
    sourceIndexes: indexes,
    sources: resolveNewsSources(indexes, candidates)
  };
}

/** keywords: 5 x {en, ko, usageKo, drills:[{en, ko, highlight}]}. */
function normalizeDailyTalkKeywords_(rows) {
  return (Array.isArray(rows) ? rows : []).map(function (word) {
    var value = word && typeof word === 'object' ? word : {};
    return {
      en: cleanText_(value.en),
      ko: cleanText_(value.ko),
      usageKo: cleanText_(value.usageKo || value.usage),
      drills: (Array.isArray(value.drills) ? value.drills : []).map(function (drill) {
        var row = drill && typeof drill === 'object' ? drill : {};
        return {
          en: cleanText_(row.en),
          ko: cleanText_(row.ko),
          highlight: cleanText_(row.highlight || row.pattern)
        };
      })
    };
  });
}


/** {pick, conclusion, reason, detail, suggestion} — every pair trimmed. */
function normalizeDailyTalkMessageHouse_(raw) {
  var value = raw && typeof raw === 'object' ? raw : {};
  return {
    pick: Number(value.pick || 0) || 0,
    conclusion: normalizeDailyTalkPair_(value.conclusion),
    reason: normalizeDailyTalkPair_(value.reason),
    detail: normalizeDailyTalkPair_(value.detail),
    suggestion: normalizeDailyTalkPair_(value.suggestion)
  };
}

/**
 * levelUp of a SMALL_TALK card -> {title, lead, englishLabel, pointsLabel,
 * paragraphs, points}; null when there is nothing to show — a business card, a
 * row written before 2026-12-01, or an answer that came back without it. The
 * title and the two sub labels fall back to the publisher's own defaults, so
 * LEVEL_UP_JSON carries only what the day actually changes.
 */
function normalizeDailyTalkLevelUp_(raw) {
  var value = raw && typeof raw === 'object' ? raw : null;
  if (!value) return null;
  var paragraphs = (Array.isArray(value.paragraphs) ? value.paragraphs : []).map(function (paragraph) {
    return cleanText_(paragraph);
  }).filter(Boolean);
  var points = (Array.isArray(value.points) ? value.points : []).map(function (point) {
    var row = point && typeof point === 'object' ? point : {};
    return { en: cleanText_(row.en), ko: cleanText_(row.ko), note: cleanText_(row.note) };
  }).filter(function (point) { return point.en; });
  if (!paragraphs.length && !points.length) return null;
  return {
    title: cleanText_(value.title) || RM_DAILY_TALK_LEVEL_UP.TITLE,
    lead: cleanText_(value.lead),
    englishLabel: cleanText_(value.englishLabel) || dailyTalkLevelUpEnglishLabel_(paragraphs),
    pointsLabel: cleanText_(value.pointsLabel) || RM_DAILY_TALK_LEVEL_UP.POINTS_LABEL,
    paragraphs: paragraphs,
    points: points
  };
}

/**
 * How many sentences a block of English holds. Used for the 'ENGLISH · 7
 * SENTENCES' label and for the 6-8 check. A sentence ends at . ! ? followed by
 * a space and a capital letter or by the end of the paragraph; a full stop
 * inside a number or after a title (Mr. / Dr.) does not end a sentence.
 */
function dailyTalkSentenceCount_(text) {
  var body = String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
  if (!body) return 0;
  var prepared = body
    .replace(/([.!?])["'”’)\]]+(?=\s|$)/g, '$1')
    .replace(/\b(Mr|Mrs|Ms|Dr|St|e\.g|i\.e)\./gi, '$1')
    .replace(/(\d)\.(\d)/g, '$1$2');
  var marks = prepared.match(/[.!?]+(?=\s+[A-Z“"'(]|\s*$)/g);
  return marks ? marks.length : (prepared ? 1 : 0);
}

/** 'ENGLISH · 7 SENTENCES' — the sub label the magazine prints over the answer. */
function dailyTalkLevelUpEnglishLabel_(paragraphs) {
  var count = 0;
  (paragraphs || []).forEach(function (paragraph) { count += dailyTalkSentenceCount_(paragraph); });
  return 'ENGLISH · ' + (count || RM_DAILY_TALK_LEVEL_UP.MIN_SENTENCES) + ' SENTENCES';
}

/** Words in a block of text; 0 for an empty one. */
function dailyTalkWordCount_(text) {
  var body = String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
  return body ? body.split(' ').filter(Boolean).length : 0;
}

/**
 * The adverbial participle phrases in a block of English — the garnish the
 * 2026-12-01 rule allows once in a whole LEVEL UP section.
 *
 * Two shapes are counted: a sentence that opens with one ("Lined with small
 * cafes, ...", "Stretching across the square, ...", "Having lived here for
 * years, ...") and a clause after a comma inside a sentence ("..., making it
 * easy to walk home."). A phrase has to be clause-shaped — at most 14 words up
 * to its comma — and the head word has to be a real participle, so a -ing noun
 * or a -ly adverb that happens to end the same way is not counted. Relative
 * clauses (which / that / who) and coordinated clauses (and / but / so) are not
 * participles either. Returns what it found, so a failure can show the model
 * exactly which phrases broke the rule.
 */
function dailyTalkLevelUpParticiplePhrases_(text) {
  var body = String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
  if (!body) return [];
  var found = [];
  // An -ing / -ed word, or one of the participles that end some other way
  // (held, built, made ...). A bare -en ending is not enough: "When ..." and
  // "Then ..." end the same way and open plenty of ordinary sentences.
  var openerHead = '(?:Having|Being|Not|Never)\\s+[A-Za-z]+(?:ing|ed|en)|[A-Z][a-z]*(?:ing|ed)|' + RM_DAILY_TALK_IRREGULAR_PARTICIPLES;
  var opener = new RegExp('(?:^|[.!?]\\s+)(' + openerHead + ')([^.!?,;]*?),', 'gi');
  var match;
  while ((match = opener.exec(body))) {
    var head = match[1];
    var tail = match[2] || '';
    if (RM_DAILY_TALK_NON_PARTICIPLE_WORDS[head.toLowerCase()]) continue;
    if (dailyTalkWordCount_(head + tail) > 14) continue;
    found.push((head + tail + ',').trim());
  }
  var clauseHead = '[a-z]+(?:ing|ed)|' + RM_DAILY_TALK_IRREGULAR_PARTICIPLES;
  var trailing = new RegExp(',\\s+(?!and\\b|but\\b|so\\b|or\\b|yet\\b|which\\b|that\\b|who\\b|whom\\b|whose\\b|where\\b|when\\b|while\\b|if\\b|because\\b|though\\b|although\\b|including\\b|according\\b|regarding\\b|considering\\b|despite\\b|unlike\\b|instead\\b)(' + clauseHead + ')\\b([^.!?,;]*)', 'g');
  while ((match = trailing.exec(body))) {
    var word = match[1];
    var rest = match[2] || '';
    if (RM_DAILY_TALK_NON_PARTICIPLE_WORDS[word]) continue;
    if (!rest.trim()) continue;
    found.push((word + rest).trim());
  }
  return found;
}

/**
 * How many participle phrases the three paragraphs hold together.
 */
function dailyTalkLevelUpParticipleCount_(paragraphs) {
  return (paragraphs || []).reduce(function (total, paragraph) {
    return total + dailyTalkLevelUpParticiplePhrases_(paragraph).length;
  }, 0);
}

/**
 * Which mid-level tenses the answer actually uses (2026-12-01 rule):
 * present perfect progressive (has been -ing / I've been -ing) for something
 * that started earlier and is still going, and past perfect (had + p.p. /
 * hadn't + p.p. / I'd + p.p.) for what was already true before the moment
 * being told.
 */
function dailyTalkLevelUpTenses_(paragraphs) {
  var text = (paragraphs || []).join(' ');
  var participle = '(?:\\w+(?:ed|en)|' + RM_DAILY_TALK_IRREGULAR_PARTICIPLES + ')';
  // An adverb may sit between had and its participle (had already grabbed,
  // I'd never seen) — only a known adverb, so "had the baked potato" stays a
  // plain verb phrase.
  var adverb = '(?:(?:not|never|already|just|ever|still|also|only|always|once|even|almost|actually|probably|certainly|recently|suddenly|barely|hardly|simply|truly|nearly|finally|originally|previously|really|mostly|mainly|both|all)\\s+){0,2}';
  var pastPerfect = new RegExp('(?:\\bhad(?:n[\'’]t)?\\b|[\'’]d)\\s+' + adverb + participle + '\\b', 'i');
  return {
    presentPerfectProgressive: /(?:\b(?:has|have)\b|['’](?:ve|s))\s+been\s+[a-z]+ing\b/i.test(text),
    pastPerfect: pastPerfect.test(text)
  };
}

/**
 * A Korean grammar note names the grammar the answer uses (현재완료진행, 과거완료,
 * which 계속적 용법, 분사구문 ...) instead of only the meaning of the expression —
 * what makes the LEVEL UP section a study sheet (2026-12-01 rule).
 */
var RM_DAILY_TALK_GRAMMAR_NOTE_PATTERN = /현재완료|과거완료|완료진행|관계대명사|관계부사|분사구문|수동태|가정법|동명사|부정사|의문문|도치|비교급|최상급|접속사|전치사|시제|has been|have been|had\s*\+|p\.p\./i;

/** The notes that name a grammar point, among a card's 3-4 expressions. */
function dailyTalkLevelUpGrammarNotes_(points) {
  return (points || []).filter(function (point) {
    var note = String((point && point.note) || '').trim();
    return !!note && RM_DAILY_TALK_GRAMMAR_NOTE_PATTERN.test(note);
  });
}

/** {en, ko} from an object, or an English-only string. */
function normalizeDailyTalkPair_(value) {
  if (typeof value === 'string') return { en: cleanText_(value), ko: '' };
  return { en: cleanText_(value && value.en), ko: cleanText_(value && value.ko) };
}

/**
 * STEP 3 pieces: [{role, text}]. Accepts the array the schema asks for and,
 * as a fallback, the "누가: 나는 / 한다: 마셨다" string a model sometimes sends.
 */
function parseOrderPieces_(value) {
  if (Array.isArray(value)) {
    return value.map(function (piece) {
      if (typeof piece === 'string') return { role: '', text: cleanText_(piece) };
      return {
        role: cleanText_(piece && piece.role),
        text: cleanText_(piece && piece.text)
      };
    }).filter(function (piece) { return piece.role || piece.text; });
  }
  var text = String(value === null || value === undefined ? '' : value);
  if (!text.trim()) return [];
  return text.split(/\s*\/\s*|\s*\|\s*/).map(function (part) {
    var matched = new RegExp('^(' + RM_DAILY_TALK_ROLES.join('|') + ')\\s*[:：]\\s*(.+)$').exec(part.trim());
    if (matched) return { role: matched[1], text: cleanText_(matched[2]) };
    return { role: '', text: cleanText_(part) };
  }).filter(function (piece) { return piece.role || piece.text; });
}

var RM_HANGUL_PATTERN = /[\uAC00-\uD7A3]/;
var RM_LATIN_PATTERN = /[A-Za-z]/;

/** Words that say nothing about which sentence a piece belongs to. */
var RM_ENGLISH_LINK_STOPWORDS = {
  this: true, that: true, with: true, have: true, has: true, had: true, what: true,
  your: true, you: true, from: true, they: true, them: true, there: true, here: true,
  just: true, like: true, some: true, very: true, really: true, because: true, about: true,
  would: true, could: true, should: true, been: true, were: true, will: true, going: true,
  want: true, that_s: true
};

/** Lowercase words of English text, punctuation dropped. */
function dailyTalkEnglishTokens_(value) {
  return String(value === null || value === undefined ? '' : value)
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Does this word (or its stem) appear in the English sentences? */
function dailyTalkWordAppearsIn_(word, text) {
  var tokens = dailyTalkEnglishTokens_(word);
  if (!tokens.length) return true;
  var head = tokens[0];
  var stem = head.length > 4 ? head.slice(0, Math.max(4, head.length - 2)) : head;
  if (!stem) return true;
  return (' ' + dailyTalkEnglishTokens_(text).join(' ') + ' ').indexOf(' ' + stem) !== -1;
}

/** Two sentences share a content word (4+ letters, not a stopword). */
function dailyTalkSentencesShareWord_(left, right) {
  var rightWords = {};
  dailyTalkEnglishTokens_(right).forEach(function (token) {
    if (token.length < 4 || RM_ENGLISH_LINK_STOPWORDS[token]) return;
    rightWords[token] = true;
    rightWords[token.replace(/s$/, '')] = true;
  });
  return dailyTalkEnglishTokens_(left).some(function (token) {
    if (token.length < 4 || RM_ENGLISH_LINK_STOPWORDS[token]) return false;
    return !!rightWords[token] || !!rightWords[token.replace(/s$/, '')];
  });
}

function normalizeDailyTalkSeoText_(value) {
  // The SEO description opens with the Korean term in double quotes ("억까"는 ...),
  // so unlike cleanText_ this keeps leading quotes and only collapses whitespace.
  return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
}

/** Field-level validation; returns {ok, errors:[{field, message}]}. */
function validateGeneratedContent(content) {
  var value = content || {};
  if (dailyTalkStructureTypeOf_(value) === 'NEWS_DRILLS') return validateDailyTalkNewsCard_(value);
  var errors = [];
  function fail(field, message) { errors.push({ field: field, message: message }); }

  RM_DAILY_TALK_GEN.TEXT_FIELDS.forEach(function (field) {
    if (!String(value[field] || '').trim()) fail(field, '비어 있습니다.');
  });

  ['topicEn', 'snackEn'].forEach(function (field) {
    var text = String(value[field] || '');
    if (text && RM_HANGUL_PATTERN.test(text)) fail(field, '영어 필드에 한글이 있습니다.');
    if (text && !RM_LATIN_PATTERN.test(text)) fail(field, '영어 필드에 영어가 없습니다.');
  });

  ['topicKo', 'snackKo'].forEach(function (field) {
    var text = String(value[field] || '');
    if (text && !RM_HANGUL_PATTERN.test(text)) fail(field, '한글 필드에 한글이 없습니다.');
  });

  if (String(value.topicEn || '').length > 70) fail('topicEn', '제목이 너무 깁니다.');
  if (String(value.topicKo || '').length > 60) fail('topicKo', '제목이 너무 깁니다.');
  if (String(value.snackEn || '').split(/\s+/).filter(Boolean).length > 70) fail('snackEn', '스낵 설명이 너무 깁니다.');

  validateDailyTalkWords_(value.words, fail);
  validateDailyTalkSentences_(value.sentences, fail);
  if (dailyTalkStructureTypeOf_(value) === 'MESSAGE_HOUSE') {
    validateDailyTalkMessageHouse_(value.messageHouse, fail);
  } else {
    validateDailyTalkAaa_(value.aaa, fail);
    validateDailyTalkLevelUp_(value.levelUp, fail);
    validateDailyTalkSeoFields_(value, fail);
  }
  validateDailyTalkStepLinks_(value, fail);
  validateDailyTalkQuestionLink_(value, fail);

  return { ok: errors.length === 0, errors: errors };
}

/**
 * 2026-12-22: the SMALL_TALK card carries its search-first title and meta
 * description so the Wix publisher writes them to the CMS when the card is
 * published. The title leads with "뜻·영어로" (or "영어로" for a situation
 * card) and the description opens with the Korean meaning plus the English
 * expression — matching what learners type into Google and Naver.
 */
function validateDailyTalkSeoFields_(value, fail) {
  var content = value || {};
  var seoTitle = String(content.seoTitle || '').trim();
  var seoDescription = String(content.seoDescription || '').trim();

  if (!seoTitle) {
    fail('seoTitle', '비어 있습니다.');
  } else {
    if (!RM_HANGUL_PATTERN.test(seoTitle)) fail('seoTitle', '한글 필드에 한글이 없습니다.');
    if (seoTitle.length > 70) fail('seoTitle', '제목이 너무 깁니다.');
    if (seoTitle.indexOf('뜻·영어로') === -1 && seoTitle.indexOf('영어로') === -1) {
      fail('seoTitle', '"뜻·영어로" 또는 "영어로" 검색어가 앞부분에 있어야 합니다.');
    }
    if (/^\s*\[/.test(seoTitle)) fail('seoTitle', '[Small Talk] 머리말은 넣지 않습니다.');
    if (/\.\s*$/.test(seoTitle)) fail('seoTitle', '끝에 마침표를 찍지 않습니다.');
    if (seoTitle.indexOf('\n') !== -1) fail('seoTitle', '한 줄이어야 합니다.');
  }

  if (!seoDescription) {
    fail('seoDescription', '비어 있습니다.');
  } else {
    if (!RM_HANGUL_PATTERN.test(seoDescription)) fail('seoDescription', '한글 필드에 한글이 없습니다.');
    if (!RM_LATIN_PATTERN.test(seoDescription)) fail('seoDescription', '실제 영어 표현이 없습니다.');
    if (seoDescription.length > 160) fail('seoDescription', '메타 설명이 너무 깁니다.');
    if (seoDescription.indexOf('\n') !== -1) fail('seoDescription', '한 줄이어야 합니다.');
  }
}

/** The structure type a content object carries; AAA when it is unset. */
function dailyTalkStructureTypeOf_(content) {
  var value = content || {};
  if (value.structureType === 'NEWS_DRILLS') return 'NEWS_DRILLS';
  if (value.structureType === 'MESSAGE_HOUSE') return 'MESSAGE_HOUSE';
  if (value.structureType === 'AAA') return 'AAA';
  if (value.news && typeof value.news === 'object') return 'NEWS_DRILLS';
  if (value.messageHouse && !value.aaa) return 'MESSAGE_HOUSE';
  return 'AAA';
}

/** Does the highlighted pattern appear in the English sentence, as written? */
function dailyTalkHighlightAppears_(sentence, highlight) {
  function normalized(text) {
    return String(text === null || text === undefined ? '' : text)
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }
  var needle = normalized(highlight);
  if (!needle) return false;
  return normalized(sentence).indexOf(needle) !== -1;
}

/**
 * The business news card: a neutral Korean briefing with a real source and
 * date, then five keywords, each with exactly two pattern drills.
 */
function validateDailyTalkNewsCard_(value) {
  var content = value || {};
  var errors = [];
  function fail(field, message) { errors.push({ field: field, message: message }); }

  var topicEn = String(content.topicEn || '').trim();
  var topicKo = String(content.topicKo || '').trim();
  if (!topicEn) {
    fail('topicEn', '비어 있습니다.');
  } else {
    if (RM_HANGUL_PATTERN.test(topicEn)) fail('topicEn', '영어 필드에 한글이 있습니다.');
    if (!RM_LATIN_PATTERN.test(topicEn)) fail('topicEn', '영어 필드에 영어가 없습니다.');
    if (topicEn.length > 70) fail('topicEn', '제목이 너무 깁니다.');
  }
  if (!topicKo) {
    fail('topicKo', '비어 있습니다.');
  } else {
    if (!RM_HANGUL_PATTERN.test(topicKo)) fail('topicKo', '한글 필드에 한글이 없습니다.');
    if (topicKo.length > 60) fail('topicKo', '제목이 너무 깁니다.');
  }

  var news = content.news || {};
  var headline = String(news.headlineEn || '').trim();
  if (!headline) {
    fail('news.headlineEn', '비어 있습니다.');
  } else {
    if (RM_HANGUL_PATTERN.test(headline)) fail('news.headlineEn', '영어 필드에 한글이 있습니다.');
    if (!RM_LATIN_PATTERN.test(headline)) fail('news.headlineEn', '영어 필드에 영어가 없습니다.');
    if (headline.split(/\s+/).filter(Boolean).length > RM_DAILY_TALK_NEWS.HEADLINE_MAX_WORDS) {
      fail('news.headlineEn', '헤드라인이 너무 깁니다.');
    }
  }

  var summary = Array.isArray(news.summaryKo) ? news.summaryKo : [];
  if (summary.length < RM_DAILY_TALK_NEWS.MIN_SUMMARY_LINES || summary.length > RM_DAILY_TALK_NEWS.MAX_SUMMARY_LINES) {
    fail('news.summaryKo', '요약은 ' + RM_DAILY_TALK_NEWS.MIN_SUMMARY_LINES + '~' + RM_DAILY_TALK_NEWS.MAX_SUMMARY_LINES + '줄이어야 합니다.');
  }
  summary.forEach(function (line, index) {
    var text = String(line || '').trim();
    var at = 'news.summaryKo[' + index + ']';
    if (!text) { fail(at, '비어 있습니다.'); return; }
    if (!RM_HANGUL_PATTERN.test(text)) fail(at, '한글이 없습니다.');
    if (text.length > RM_DAILY_TALK_NEWS.SUMMARY_LINE_MAX_CHARS) fail(at, '한 줄이 너무 깁니다.');
  });

  var sources = Array.isArray(news.sources) ? news.sources : [];
  if (!sources.length) {
    fail('news.sources', '출처가 없습니다. 뉴스 후보의 sourceIndexes를 지정해야 합니다.');
  }
  sources.forEach(function (source, index) {
    var at = 'news.sources[' + index + ']';
    if (!String((source && source.publisher) || '').trim()) fail(at + '.publisher', '언론사가 없습니다.');
    if (!String((source && source.date) || '').trim()) fail(at + '.date', '날짜가 없습니다.');
  });

  var keywords = Array.isArray(content.keywords) ? content.keywords : [];
  if (keywords.length !== RM_DAILY_TALK_NEWS.KEYWORD_COUNT) {
    fail('keywords', '키워드는 ' + RM_DAILY_TALK_NEWS.KEYWORD_COUNT + '개여야 합니다.');
  }
  var seen = {};
  keywords.forEach(function (word, index) {
    var at = 'keywords[' + index + ']';
    var en = String((word && word.en) || '').trim();
    var ko = String((word && word.ko) || '').trim();
    var usage = String((word && word.usageKo) || '').trim();

    if (!en) {
      fail(at + '.en', '비어 있습니다.');
    } else {
      if (RM_HANGUL_PATTERN.test(en)) fail(at + '.en', '영어 표현에 한글이 있습니다.');
      if (!RM_LATIN_PATTERN.test(en)) fail(at + '.en', '영어 표현에 영어가 없습니다.');
      if (en.split(/\s+/).filter(Boolean).length > RM_DAILY_TALK_NEWS.KEYWORD_MAX_WORDS) fail(at + '.en', '키워드가 너무 깁니다.');
      var key = en.toLowerCase();
      if (seen[key]) fail(at + '.en', '키워드가 중복됩니다.');
      seen[key] = true;
    }
    if (!ko) {
      fail(at + '.ko', '비어 있습니다.');
    } else if (!RM_HANGUL_PATTERN.test(ko)) {
      fail(at + '.ko', '한글 뜻이 없습니다.');
    }
    if (!usage) {
      fail(at + '.usageKo', '비어 있습니다.');
    } else if (!RM_HANGUL_PATTERN.test(usage)) {
      fail(at + '.usageKo', '한글 설명이 없습니다.');
    } else if (usage.length > RM_DAILY_TALK_NEWS.USAGE_MAX_CHARS) {
      fail(at + '.usageKo', '설명이 너무 깁니다.');
    }

    var drills = Array.isArray(word && word.drills) ? word.drills : [];
    if (drills.length !== RM_DAILY_TALK_NEWS.DRILL_COUNT) {
      fail(at + '.drills', '패턴 드릴은 ' + RM_DAILY_TALK_NEWS.DRILL_COUNT + '문장이어야 합니다.');
    }
    drills.forEach(function (drill, drillIndex) {
      var where = at + '.drills[' + drillIndex + ']';
      var sentence = String((drill && drill.en) || '').trim();
      var meaning = String((drill && drill.ko) || '').trim();
      var highlight = String((drill && drill.highlight) || '').trim();

      if (!sentence) {
        fail(where + '.en', '비어 있습니다.');
      } else {
        if (RM_HANGUL_PATTERN.test(sentence)) fail(where + '.en', '영어 문장에 한글이 있습니다.');
        if (!RM_LATIN_PATTERN.test(sentence)) fail(where + '.en', '영어 문장에 영어가 없습니다.');
        if (sentence.split(/\s+/).filter(Boolean).length > RM_DAILY_TALK_NEWS.DRILL_MAX_WORDS) fail(where + '.en', '문장이 너무 깁니다.');
      }
      if (!meaning) {
        fail(where + '.ko', '비어 있습니다.');
      } else if (!RM_HANGUL_PATTERN.test(meaning)) {
        fail(where + '.ko', '한글 해석이 없습니다.');
      }
      if (!highlight) {
        fail(where + '.highlight', '하이라이트할 패턴이 비어 있습니다.');
      } else if (sentence && !dailyTalkHighlightAppears_(sentence, highlight)) {
        fail(where + '.highlight', '패턴이 문장에 그대로 들어 있지 않습니다: ' + highlight);
      }
    });
  });

  return { ok: errors.length === 0, errors: errors };
}

/** STEP 1: exactly three words, each an English word/expression with a Korean meaning. */
function validateDailyTalkWords_(rows, fail) {
  var list = Array.isArray(rows) ? rows : [];
  if (list.length !== RM_DAILY_TALK_GEN.WORD_COUNT) {
    fail('words', '단어는 ' + RM_DAILY_TALK_GEN.WORD_COUNT + '개여야 합니다.');
  }
  list.forEach(function (row, index) {
    var prefix = 'words[' + index + ']';
    var en = String((row && row.en) || '');
    var ko = String((row && row.ko) || '');
    if (!en.trim()) fail(prefix + '.en', '영어 단어가 비어 있습니다.');
    if (!ko.trim()) fail(prefix + '.ko', '한글 뜻이 비어 있습니다.');
    if (en && RM_HANGUL_PATTERN.test(en)) fail(prefix + '.en', '영어 단어에 한글이 있습니다.');
    if (en && !RM_LATIN_PATTERN.test(en)) fail(prefix + '.en', '영어 단어에 영어가 없습니다.');
    if (en && en.split(/\s+/).filter(Boolean).length > 5) fail(prefix + '.en', '단어가 너무 깁니다.');
    if (ko && !RM_HANGUL_PATTERN.test(ko)) fail(prefix + '.ko', '한글 뜻에 한글이 없습니다.');
  });
}

/**
 * How English builds a question, from its first words (2026-12-30 06:10). Korean
 * folds do/does/did, be and modal verbs into the single 한다 chip, so the
 * English itself decides where the subject goes:
 *   - do  : do/does/did (also after a WH noun phrase: "Which side do you…")
 *   - verb: be (is/are/was/were) or a modal/have after the WH word
 *   - fused: What's / Who's (question word fused with be)
 *   - subject: a WH word followed by a bare verb ("What gets your energy up")
 *   - ''   : a Yes/No question with be/modal/have ("Are you…", "Can you…")
 */
function dailyTalkQuestionShape_(english) {
  var tokens = String(english || '').trim()
    .replace(/[\u201c\u201d\u2018\u2019"()\[\]]/g, ' ')
    .replace(/[?!.,;:]+\s*$/g, '')
    .split(/\s+/)
    .map(function (word) { return word.toLowerCase().replace(/^[^a-z0-9']+/, '').replace(/[^a-z0-9']+$/, ''); })
    .filter(Boolean);
  var shape = { wh: '', family: '', auxWord: '' };
  if (!tokens.length) return shape;
  var DO = /^(do|does|did|don't|doesn't|didn't)$/;
  var BE = /^(am|is|are|was|were|isn't|aren't|wasn't|weren't)$/;
  var MODAL = /^(have|has|had|haven't|hasn't|hadn't|can|could|will|would|shall|should|may|might|must|can't|couldn't|won't|wouldn't|shouldn't|ought)$/;
  var head = tokens[0];
  var wh = /^(what|where|when|why|who|whom|whose|which|how)(?:'s|'re)?$/.exec(head);
  if (wh) {
    shape.wh = wh[1];
    if (head.indexOf("'") !== -1) { shape.family = 'fused'; return shape; }
    for (var k = 1; k < tokens.length && k <= 5; k += 1) {
      if (DO.test(tokens[k])) { shape.family = 'do'; shape.auxWord = tokens[k]; return shape; }
      if (BE.test(tokens[k]) || MODAL.test(tokens[k])) { shape.family = 'verb'; shape.auxWord = tokens[k]; return shape; }
    }
    shape.family = 'subject';
    return shape;
  }
  if (DO.test(head)) { shape.family = 'do'; shape.auxWord = head; return shape; }
  if (BE.test(head) || MODAL.test(head)) { shape.family = 'verb'; shape.auxWord = head; return shape; }
  return shape;
}

/** STEP 2-4: three sentences, each Korean -> English word order -> English. */
function validateDailyTalkSentences_(rows, fail) {
  var list = Array.isArray(rows) ? rows : [];
  if (list.length !== RM_DAILY_TALK_GEN.SENTENCE_COUNT) {
    fail('sentences', '문장은 ' + RM_DAILY_TALK_GEN.SENTENCE_COUNT + '개여야 합니다.');
  }
  list.forEach(function (row, index) {
    var prefix = 'sentences[' + index + ']';
    var ko = String((row && row.ko) || '');
    var en = String((row && row.en) || '');
    if (!ko.trim()) fail(prefix + '.ko', '한국어 문장이 비어 있습니다.');
    if (!en.trim()) fail(prefix + '.en', '영어 문장이 비어 있습니다.');
    if (ko && !RM_HANGUL_PATTERN.test(ko)) fail(prefix + '.ko', '한국어 문장에 한글이 없습니다.');
    if (en && RM_HANGUL_PATTERN.test(en)) fail(prefix + '.en', '영어 문장에 한글이 있습니다.');
    if (en && !RM_LATIN_PATTERN.test(en)) fail(prefix + '.en', '영어 문장에 영어가 없습니다.');
    if (en && en.split(/\s+/).filter(Boolean).length > 20) fail(prefix + '.en', '영어 문장이 너무 깁니다.');

    var pieces = Array.isArray(row && row.order) ? row.order : [];
    if (pieces.length < RM_DAILY_TALK_GEN.MIN_ORDER_PIECES || pieces.length > RM_DAILY_TALK_GEN.MAX_ORDER_PIECES) {
      fail(prefix + '.order', '어순 조각은 ' + RM_DAILY_TALK_GEN.MIN_ORDER_PIECES + '~' + RM_DAILY_TALK_GEN.MAX_ORDER_PIECES + '개여야 합니다.');
    }
    var roleSeen = {};
    var roleIndex = [];
    pieces.forEach(function (piece, pieceIndex) {
      var at = prefix + '.order[' + pieceIndex + ']';
      var role = String((piece && piece.role) || '').trim();
      var text = String((piece && piece.text) || '').trim();
      if (RM_DAILY_TALK_ROLES.indexOf(role) === -1) {
        fail(at + '.role', '역할은 ' + RM_DAILY_TALK_ROLES.join('/') + ' 중 하나여야 합니다.');
      }
      if (!text) fail(at + '.text', '조각이 비어 있습니다.');
      if (text && !RM_HANGUL_PATTERN.test(text)) fail(at + '.text', '조각에 한글이 없습니다.');
      if (text && text.indexOf('/') !== -1) fail(at + '.text', '조각에 "/"가 있습니다.');
      roleSeen[role] = true;
      roleIndex.push(RM_DAILY_TALK_ROLES.indexOf(role));
    });
    if (pieces.length) {
      if (!roleSeen['누가']) fail(prefix + '.order', '누가 조각이 없습니다.');
      if (!roleSeen['한다']) fail(prefix + '.order', '한다 조각이 없습니다.');
      var who = roleIndex.indexOf(0);
      var does = roleIndex.indexOf(1);
      // ① and ② are statements and read 누가 -> 한다. ③ is the question back to
      // the other person and reads in ENGLISH question order (2026-12-30 06:10;
      // v2.1's "한다 before 누가 for every question" made "How ring in you…"):
      //   - WH + do/does/did: 의문사 → 누가 → 한다 → 나머지 (the main verb stays AFTER the subject)
      //   - WH + be/modal/have: 의문사 → 한다 → 누가 → 나머지
      //   - Yes/No + do/does/did: 누가 → 한다 → 나머지
      //   - Yes/No + be/modal/have: 한다 → 누가 → 나머지
      //   - What's/Who's (fused) : 누가 → 한다 → 나머지
      //   - WH whose question word is the subject ("What gets…"): 의문사/누가 → 한다 → 나머지
      // A WH-question's question-word piece may not sit behind 한다/누가.
      var isQuestion = index === 2 && (/[?？]\s*$/.test(ko) || /\?\s*$/.test(en));
      if (who !== -1 && does !== -1) {
        if (isQuestion) {
          var shape = dailyTalkQuestionShape_(en);
          if (shape.wh) {
            var whAt = -1;
            for (var w = 0; w < pieces.length; w += 1) {
              var wtext = String((pieces[w] && pieces[w].text) || '');
              if (/(뭐|무엇|무슨|어떻게|어디|언제|왜|누구|누가|얼마나|몇|어느|얼마)/.test(wtext)) { whAt = w; break; }
            }
            if (whAt > 0) {
              fail(prefix + '.order', '③번 의문문(' + shape.wh + ')은 의문사가 들어간 조각이 맨 앞에 와야 합니다: ' + pieces[whAt].text);
            }
          }
          if (shape.family === 'do') {
            if (does < who) fail(prefix + '.order', '③번 일반동사 의문문(do/does/did)은 누가(주어)가 한다(본동사)보다 먼저 와야 합니다: 의문사 → 누가 → 한다 → 나머지.');
          } else if (shape.family === 'verb') {
            if (who < does) fail(prefix + '.order', '③번 be/조동사 의문문은 한다가 누가보다 먼저 와야 합니다: 의문사 → 한다 → 누가 → 나머지.');
          } else if (shape.family === 'fused') {
            if (who > does) fail(prefix + '.order', '③번 What\'s/Who\'s 의문문은 누가(의문사)가 한다보다 먼저 와야 합니다.');
          } else if (shape.family !== 'subject') {
            if (does > who) fail(prefix + '.order', '③번 의문문은 한다가 누가보다 먼저 와야 합니다(be/조동사 의문문 어순).');
          }
        } else if (who > does) {
          fail(prefix + '.order', '누가가 한다보다 먼저 와야 합니다.');
        }
      }
    }
  });
}

/**
 * LEVEL UP · 중급 MESSAGE HOUSE: three paragraphs of English that add up to 6-8
 * sentences, a Korean guide line, and 3-4 expressions with a Korean meaning and
 * a Korean grammar note. Every SMALL_TALK card from 2026-12-01 carries one, so
 * a card without it is not stored — the repair pass asks for the section again.
 */
function validateDailyTalkLevelUp_(value, fail) {
  var levelUp = value && typeof value === 'object' ? value : null;
  if (!levelUp) {
    fail('levelUp', '중급 LEVEL UP 섹션이 없습니다.');
    return;
  }

  var lead = String(levelUp.lead || '').trim();
  if (!lead) {
    fail('levelUp.lead', '안내 문장이 비어 있습니다.');
  } else if (!RM_HANGUL_PATTERN.test(lead)) {
    fail('levelUp.lead', '한글 안내 문장이 없습니다.');
  }

  var paragraphs = Array.isArray(levelUp.paragraphs) ? levelUp.paragraphs : [];
  var count = RM_DAILY_TALK_LEVEL_UP.PARAGRAPH_COUNT;
  if (paragraphs.length !== count) {
    fail('levelUp.paragraphs', '영어 문단은 ' + count + '개여야 합니다.');
  }
  var sentences = 0;
  paragraphs.forEach(function (paragraph, index) {
    var at = 'levelUp.paragraphs[' + index + ']';
    var text = String(paragraph === null || paragraph === undefined ? '' : paragraph).trim();
    if (!text) { fail(at, '비어 있습니다.'); return; }
    if (RM_HANGUL_PATTERN.test(text)) fail(at, '영어 문단에 한글이 있습니다.');
    if (!RM_LATIN_PATTERN.test(text)) fail(at, '영어 문단에 영어가 없습니다.');
    sentences += dailyTalkSentenceCount_(text);
  });
  if (paragraphs.length === count &&
    (sentences < RM_DAILY_TALK_LEVEL_UP.MIN_SENTENCES || sentences > RM_DAILY_TALK_LEVEL_UP.MAX_SENTENCES)) {
    fail('levelUp.paragraphs', '영어 문장은 ' + RM_DAILY_TALK_LEVEL_UP.MIN_SENTENCES + '~' +
      RM_DAILY_TALK_LEVEL_UP.MAX_SENTENCES + '개여야 합니다: ' + sentences + '개');
  }

  // 2026-12-01 rules, learned from a draft that opened all three paragraphs with
  // a participle phrase and never used a mid-level tense.
  if (paragraphs.length === count) {
    var phrases = dailyTalkLevelUpParticiplePhrases_(paragraphs.join(' '));
    if (phrases.length > RM_DAILY_TALK_LEVEL_UP.MAX_PARTICIPLE_PHRASES) {
      fail('levelUp.paragraphs', '분사구문은 한 편에 ' + RM_DAILY_TALK_LEVEL_UP.MAX_PARTICIPLE_PHRASES +
        '회까지만 씁니다: ' + phrases.length + '회 (' + phrases.join(' / ') + ')');
    }
    var tenses = dailyTalkLevelUpTenses_(paragraphs);
    if (!tenses.presentPerfectProgressive) {
      fail('levelUp.paragraphs', '현재완료진행(has/have been -ing)이 없습니다.');
    }
    if (!tenses.pastPerfect) {
      fail('levelUp.paragraphs', '과거완료(had p.p.)가 없습니다.');
    }
  }

  var points = Array.isArray(levelUp.points) ? levelUp.points : [];
  if (points.length < RM_DAILY_TALK_LEVEL_UP.MIN_POINTS || points.length > RM_DAILY_TALK_LEVEL_UP.MAX_POINTS) {
    fail('levelUp.points', '표현은 ' + RM_DAILY_TALK_LEVEL_UP.MIN_POINTS + '~' +
      RM_DAILY_TALK_LEVEL_UP.MAX_POINTS + '개여야 합니다.');
  }
  var seen = {};
  points.forEach(function (point, index) {
    var at = 'levelUp.points[' + index + ']';
    var en = String((point && point.en) || '').trim();
    var ko = String((point && point.ko) || '').trim();
    var note = String((point && point.note) || '').trim();

    if (!en) {
      fail(at + '.en', '영어 표현이 비어 있습니다.');
    } else {
      if (RM_HANGUL_PATTERN.test(en)) fail(at + '.en', '영어 표현에 한글이 있습니다.');
      if (!RM_LATIN_PATTERN.test(en)) fail(at + '.en', '영어 표현에 영어가 없습니다.');
      if (en.split(/\s+/).filter(Boolean).length > RM_DAILY_TALK_LEVEL_UP.POINT_MAX_WORDS * 2) {
        fail(at + '.en', '표현이 너무 깁니다.');
      }
      var key = en.toLowerCase();
      if (seen[key]) fail(at + '.en', '표현이 중복됩니다.');
      seen[key] = true;
    }
    if (!ko) {
      fail(at + '.ko', '한글 뜻이 비어 있습니다.');
    } else if (!RM_HANGUL_PATTERN.test(ko)) {
      fail(at + '.ko', '한글 뜻이 없습니다.');
    }
    // A grammar point is Korean (현재완료진행, which 계속적 용법); 2026-12-01 made it
    // required, because the points are the study sheet of the section.
    if (!note) {
      fail(at + '.note', '문법 포인트를 적어 주세요.');
    } else if (!RM_HANGUL_PATTERN.test(note)) {
      fail(at + '.note', '문법 포인트는 한글로 적습니다.');
    }
  });
  var grammarNotes = dailyTalkLevelUpGrammarNotes_(points);
  if (points.length >= RM_DAILY_TALK_LEVEL_UP.MIN_POINTS &&
    grammarNotes.length < RM_DAILY_TALK_LEVEL_UP.MIN_GRAMMAR_NOTES) {
    fail('levelUp.points', '문법 포인트(note)는 ' + RM_DAILY_TALK_LEVEL_UP.MIN_GRAMMAR_NOTES +
      '개 이상 중급 문법을 짚어야 합니다: ' + grammarNotes.length + '개');
  }
}

/**
 * STEP 5: one picked sentence said as Answer -> Add -> Ask.
 */
function validateDailyTalkAaa_(value, fail) {
  var aaa = value || {};
  var pick = Number(aaa.pick || 0);
  if (!(pick >= 1 && pick <= RM_DAILY_TALK_GEN.SENTENCE_COUNT)) {
    fail('aaa.pick', '고른 문장 번호가 1~' + RM_DAILY_TALK_GEN.SENTENCE_COUNT + '이어야 합니다.');
  }
  RM_DAILY_TALK_AAA.STEPS.forEach(function (step) {
    validateDailyTalkPair_(aaa[step.key], 'aaa.' + step.key, fail, true);
  });
}

/**
 * STEP 5 for business: Conclusion -> Reason -> Detail -> (Suggestion).
 * Suggestion may be absent (both fields empty), which makes a 3-sentence
 * message; one empty half is an error.
 */
function validateDailyTalkMessageHouse_(value, fail) {
  var house = value || {};
  var pick = Number(house.pick || 0);
  if (!(pick >= 1 && pick <= RM_DAILY_TALK_GEN.SENTENCE_COUNT)) {
    fail('messageHouse.pick', '고른 문장 번호가 1~' + RM_DAILY_TALK_GEN.SENTENCE_COUNT + '이어야 합니다.');
  }
  ['conclusion', 'reason', 'detail'].forEach(function (key) {
    validateDailyTalkPair_(house[key], 'messageHouse.' + key, fail, true);
  });

  var suggestion = house.suggestion || {};
  var hasEn = !!String(suggestion.en || '').trim();
  var hasKo = !!String(suggestion.ko || '').trim();
  if (hasEn || hasKo) validateDailyTalkPair_(suggestion, 'messageHouse.suggestion', fail, true);
}

/**
 * One {en, ko} sentence. When required, both halves must be there, in the
 * right script and a sensible length.
 */
function validateDailyTalkPair_(pair, prefix, fail, required) {
  var value = pair || {};
  var en = String(value.en || '').trim();
  var ko = String(value.ko || '').trim();
  if (required) {
    if (!en) fail(prefix + '.en', '영어 문장이 비어 있습니다.');
    if (!ko) fail(prefix + '.ko', '한글 문장이 비어 있습니다.');
  }
  if (en && RM_HANGUL_PATTERN.test(en)) fail(prefix + '.en', '영어 문장에 한글이 있습니다.');
  if (en && !RM_LATIN_PATTERN.test(en)) fail(prefix + '.en', '영어 문장에 영어가 없습니다.');
  if (en && en.split(/\s+/).filter(Boolean).length > 24) fail(prefix + '.en', '영어 문장이 너무 깁니다.');
  if (ko && !RM_HANGUL_PATTERN.test(ko)) fail(prefix + '.ko', '한글 문장에 한글이 없습니다.');
}

/**
 * The five steps must talk about the same three sentences: at least two of the
 * words reappear in the English sentences, and the Answer grows out of the
 * sentence it picked.
 */
function validateDailyTalkStepLinks_(value, fail) {
  var content = value || {};
  var sentences = Array.isArray(content.sentences) ? content.sentences : [];
  var words = Array.isArray(content.words) ? content.words : [];
  var english = sentences.map(function (row) { return String((row && row.en) || ''); }).join(' ');
  var used = words.filter(function (word) { return dailyTalkWordAppearsIn_(word && word.en, english); });
  if (words.length >= 2 && used.length < 2) {
    fail('words', '단어가 문장에 쓰이지 않았습니다: ' + words.map(function (word) {
      return String((word && word.en) || '');
    }).join(', '));
  }

  var pick = Number((dailyTalkStructureTypeOf_(content) === 'MESSAGE_HOUSE'
    ? content.messageHouse && content.messageHouse.pick
    : content.aaa && content.aaa.pick));
  var picked = sentences[pick - 1];

  if (dailyTalkStructureTypeOf_(content) === 'MESSAGE_HOUSE') {
    var house = content.messageHouse || {};
    var conclusionEn = String((house.conclusion && house.conclusion.en) || '');
    var messageEn = ['conclusion', 'reason', 'detail', 'suggestion'].map(function (key) {
      return String((house[key] && house[key].en) || '').trim();
    }).filter(Boolean).join(' ');
    // The conclusion names the point; the rest of the message should still be
    // recognisably the sentence the learner picked.
    if (picked && conclusionEn && !dailyTalkSentencesShareWord_(picked.en, messageEn)) {
      fail('messageHouse.conclusion', '고른 문장과 이어지지 않습니다.');
    }
    var houseUsed = words.filter(function (word) { return dailyTalkWordAppearsIn_(word && word.en, messageEn); });
    if (words.length && !houseUsed.length) {
      fail('messageHouse', '1단계 단어가 업무 메시지에 쓰이지 않았습니다: ' + words.map(function (word) {
        return String((word && word.en) || '');
      }).join(', '));
    }
    return;
  }

  var answerEn = String((content.aaa && content.aaa.answer && content.aaa.answer.en) || '');
  if (picked && answerEn && !dailyTalkSentencesShareWord_(picked.en, answerEn)) {
    fail('aaa.answer', '고른 문장과 이어지지 않습니다.');
  }
}

/**
 * The question chain of a small-talk card: the snack shows today's question
 * word for word, the ③ sentence and the AAA Ask are questions, and the answer
 * starts from the ① sentence. Only checked when the card carries its question —
 * rows written before 2026-11-21 have none and keep validating the old way.
 */
/**
 * Does the card's Ask simply hand today's question straight back? Same words,
 * same punctuation dropped, ignoring a filler word or two (so / too / really):
 * "Do you like cold weather?", "So, do you like cold weather too?" and
 * "Do you like cold weather" all count as the same question.
 */
function dailyTalkAskRepeatsQuestion_(ask, question) {
  var FILLERS = ['so', 'and', 'but', 'oh', 'well', 'ok', 'okay', 'then', 'too', 'also', 'really'];
  function core(text) {
    return normalizeDailyTalkQuestion_(text).split(' ').filter(function (word) {
      return word && FILLERS.indexOf(word) === -1;
    }).join(' ');
  }
  var askCore = core(ask);
  var questionCore = core(question);
  if (!askCore || !questionCore) return false;
  return askCore === questionCore;
}

function validateDailyTalkQuestionLink_(value, fail) {
  var content = value || {};
  var question = String(content.questionEn || '').trim();
  if (!question) return;

  if (normalizeDailyTalkQuestion_(content.snackEn).indexOf(normalizeDailyTalkQuestion_(question)) === -1) {
    fail('snackEn', '오늘의 질문이 snackEn에 그대로 들어 있지 않습니다: ' + question);
  }

  var sentences = Array.isArray(content.sentences) ? content.sentences : [];
  var askSentence = String((sentences[2] && sentences[2].en) || '').trim();
  if (askSentence && askSentence.indexOf('?') === -1) {
    fail('sentences[2].en', '③ Ask는 물음표로 끝나는 질문이어야 합니다.');
  }
  var aaaAsk = String((content.aaa && content.aaa.ask && content.aaa.ask.en) || '').trim();
  if (aaaAsk && aaaAsk.indexOf('?') === -1) {
    fail('aaa.ask.en', 'Ask는 물음표로 끝나는 질문이어야 합니다.');
  }

  // ③ Ask는 상대가 먼저 한 질문을 그대로 되묻지 않는다: 같은 주제를 다른 표현으로.
  if (dailyTalkAskRepeatsQuestion_(askSentence, question)) {
    fail('sentences[2].en', '③ Ask가 오늘의 질문을 그대로 되묻습니다. 같은 주제를 조금 다른 표현으로 물어보세요: ' + askSentence);
  }
  if (dailyTalkAskRepeatsQuestion_(aaaAsk, question)) {
    fail('aaa.ask.en', 'Ask가 오늘의 질문을 그대로 되묻습니다. 같은 주제를 조금 다른 표현으로 물어보세요: ' + aaaAsk);
  }
}

/**
 * STEP 5 of a content object as {type, pick, steps:[{label, en, ko}]}. One
 * shape for both tracks, so STRUCTURE_JSON, MODEL_EN/KO and the CMS body are
 * written the same way; an empty Suggestion is dropped, leaving 3 sentences.
 */
function buildDailyTalkStep5_(content) {
  var value = content || {};
  var type = dailyTalkStructureTypeOf_(value);
  var source = type === 'MESSAGE_HOUSE' ? (value.messageHouse || {}) : (value.aaa || {});
  var steps = dailyTalkStructureSteps(type).map(function (step) {
    var pair = source[step.key] || {};
    return { label: step.label, en: pair.en || '', ko: pair.ko || '' };
  }).filter(function (step) { return String(step.en || '').trim(); });
  return { type: type, pick: Number(source.pick) || 1, steps: steps };
}

/** Step 5 as the plain text kept in MODEL_EN / MODEL_KO (and the CMS model fields). */
function buildStep5ScriptText_(step5, lang) {
  var key = lang === 'ko' ? 'ko' : 'en';
  var steps = (step5 && step5.steps) || [];
  return steps.map(function (step) {
    return step.label + ': ' + String(step[key] || '').trim();
  }).join('\n');
}

/** The practice cue for a structure type (YOUR_TURN_*). */
function dailyTalkPracticeCue_(structureType) {
  if (structureType === 'NEWS_DRILLS') return RM_DAILY_TALK_PRACTICE_CUES.NEWS_DRILLS;
  return RM_DAILY_TALK_PRACTICE_CUES[structureType === 'MESSAGE_HOUSE' ? 'MESSAGE_HOUSE' : 'AAA'];
}

/** Back-compat wrapper: AAA script text from a bare aaa object. */
function buildAaaScriptText_(aaa, lang) {
  return buildStep5ScriptText_(buildDailyTalkStep5_({ structureType: 'AAA', aaa: aaa }), lang);
}

/** 'How was your weekend?' -> 'how-was-your-weekend' (max 4 words). */
function slugifyTopic(text) {
  return String(text === null || text === undefined ? '' : text)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 4)
    .join('-');
}

/** CONTENT_ID = TRACK-YYYYMMDD-slug, made unique against existing ids. */
function buildContentId(track, dateKey, topicEn, existingIds) {
  var normalizedTrack = normalizeTrack(track) === RM_TRACKS.BUSINESS ? RM_TRACKS.BUSINESS : RM_TRACKS.SMALL_TALK;
  var day = String(dateKey || '').replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
  var slug = slugifyTopic(topicEn) || 'daily-talk';
  var base = normalizedTrack + '-' + day + '-' + slug;
  var taken = {};
  (existingIds || []).forEach(function (id) { if (id) taken[String(id).trim()] = true; });
  if (!taken[base]) return base;
  var suffix = 2;
  while (taken[base + '-' + suffix]) suffix += 1;
  return base + '-' + suffix;
}

/** Kakao body teaser stored in 콘텐츠대기열 before the post URL exists. */
function buildKakaoTeaser(content) {
  var value = content || {};
  var title = String(value.topicKo || value.topicEn || '오늘의 영어').trim();
  var lines = ['(광고) 라이언멤버스 Ryan Daily Talk', title, ''];

  if (dailyTalkStructureTypeOf_(value) === 'NEWS_DRILLS') {
    var news = value.news || {};
    var summary = Array.isArray(news.summaryKo) ? news.summaryKo : [];
    if (summary[0]) lines.push(String(summary[0]).trim());
    var keywords = Array.isArray(value.keywords) ? value.keywords : [];
    if (keywords.length) {
      lines.push('');
      lines.push('오늘의 키워드 ' + keywords.length + '개 · 패턴 문장 ' + (keywords.length * RM_DAILY_TALK_NEWS.DRILL_COUNT) +
        '개는 게시물에서 확인하세요.');
    }
    var sources = Array.isArray(news.sources) ? news.sources : [];
    if (sources.length) {
      lines.push('');
      lines.push('출처: ' + sources.map(function (source) {
        return [source.publisher, source.date].filter(Boolean).join(' ');
      }).filter(Boolean).join(' / '));
    }
    return lines.join('\n');
  }

  if (value.snackKo) lines.push(String(value.snackKo).trim());
  lines.push('');
  lines.push('오늘의 표현과 말하기 미션은 게시물에서 확인하세요.');
  return lines.join('\n');
}

/**
 * The news card as the STRUCTURE_JSON payload: the briefing with its real
 * sources, then the five keywords with their drills. The publisher reads it
 * back to draw the article, so the queue stays the single source of truth.
 */
function buildDailyTalkNewsStructure_(content) {
  var value = content || {};
  var news = value.news || {};
  return {
    type: 'NEWS_DRILLS',
    news: {
      headlineEn: String(news.headlineEn || '').trim(),
      summaryKo: (Array.isArray(news.summaryKo) ? news.summaryKo : []).map(function (line) {
        return String(line || '').trim();
      }).filter(Boolean),
      sources: (Array.isArray(news.sources) ? news.sources : []).map(function (source) {
        return {
          title: String((source && source.title) || '').trim(),
          publisher: String((source && source.publisher) || '').trim(),
          date: String((source && source.date) || '').trim(),
          url: String((source && source.url) || '').trim()
        };
      })
    },
    keywords: (Array.isArray(value.keywords) ? value.keywords : []).map(function (word) {
      return {
        en: String((word && word.en) || '').trim(),
        ko: String((word && word.ko) || '').trim(),
        usageKo: String((word && word.usageKo) || '').trim(),
        drills: (Array.isArray(word && word.drills) ? word.drills : []).map(function (drill) {
          return {
            en: String((drill && drill.en) || '').trim(),
            ko: String((drill && drill.ko) || '').trim(),
            highlight: String((drill && drill.highlight) || '').trim()
          };
        })
      };
    })
  };
}

/**
 * Lays a generated item out in the existing 콘텐츠대기열 columns.
 * headerMap: { headerName: 1-based column }. Returns a row array sized to the
 * sheet's widest column, with only the mapped cells filled.
 */
function buildQueueRowValues(headerMap, content, meta) {
  var map = headerMap || {};
  var value = content || {};
  var info = meta || {};
  var width = 0;
  Object.keys(map).forEach(function (header) { width = Math.max(width, Number(map[header]) || 0); });
  var row = new Array(width).fill('');

  function put(header, cellValue) {
    var column = Number(map[header]);
    if (!column) return;
    row[column - 1] = cellValue;
  }

  put('CONTENT_ID', info.contentId || '');
  put('발송일', info.sendDate || '');
  put('트랙', value.track || '');
  put('레벨', value.level || '');
  put('상태', info.status || RM_DAILY_TALK_GEN.STATUS_DRAFT);
  put('TOPIC_EN', value.topicEn || '');
  put('TOPIC_KO', value.topicKo || '');
  put('SNACK_EN', value.snackEn || '');
  put('SNACK_KO', value.snackKo || '');
  put('SEO_TITLE', value.seoTitle || '');
  put('SEO_DESCRIPTION', value.seoDescription || '');

  if (dailyTalkStructureTypeOf_(value) === 'NEWS_DRILLS') {
    var news = value.news || {};
    put('CHUNKS_JSON', JSON.stringify((value.keywords || []).map(function (word) {
      return { en: word.en || '', ko: word.ko || '', usageKo: word.usageKo || '' };
    })));
    put('WORD_ORDER_JSON', '');
    put('STRUCTURE_JSON', JSON.stringify(buildDailyTalkNewsStructure_(value)));
    put('SUBSTITUTIONS_JSON', '');
    put('MODEL_EN', String(news.headlineEn || '').trim());
    put('MODEL_KO', (Array.isArray(news.summaryKo) ? news.summaryKo : []).join('\n'));
    var newsCue = dailyTalkPracticeCue_('NEWS_DRILLS');
    put('YOUR_TURN_EN', newsCue.en);
    put('YOUR_TURN_KO', newsCue.ko);
  } else {
    put('CHUNKS_JSON', JSON.stringify(value.words || []));
    put('WORD_ORDER_JSON', JSON.stringify(value.sentences || []));
    var step5 = buildDailyTalkStep5_(value);
    put('STRUCTURE_JSON', JSON.stringify({
      type: step5.type,
      pick: step5.pick,
      steps: step5.steps
    }));
    // The question the card answers, kept on the row so tomorrow's pick can
    // skip it (no CMS field, no sheet migration).
    var questionEn = String(value.questionEn || '').trim();
    put('SUBSTITUTIONS_JSON', questionEn ? JSON.stringify({ questionEn: questionEn }) : '');
    put('MODEL_EN', buildStep5ScriptText_(step5, 'en'));
    put('MODEL_KO', buildStep5ScriptText_(step5, 'ko'));
    put('YOUR_TURN_EN', dailyTalkPracticeCue_(step5.type).en);
    put('YOUR_TURN_KO', dailyTalkPracticeCue_(step5.type).ko);
  }

  put('SOURCES', info.sources || '');
  // Optional LEVEL UP section (2026-11-30): the card carries it in `levelUp`.
  // A card without one writes an empty cell and renders exactly as before.
  var levelUp = value.levelUp && typeof value.levelUp === 'object' ? value.levelUp : null;
  put('LEVEL_UP_JSON', levelUp ? JSON.stringify(levelUp) : '');
  put('카카오본문', buildKakaoTeaser(value));
  put('생성시각', info.generatedAt || '');
  put('발송시각', '');
  put('오류', info.error || '');
  return row;
}

/** Which tracks still need content for the given day. */
function findMissingTracks(queueItems, dateKey, tracks) {
  // A verification row (TEST) or a failed attempt does not count as today's content.
  var ignoredStatuses = { TEST: true, FAILED: true };
  var have = {};
  (queueItems || []).forEach(function (item) {
    if (!item) return;
    var itemDate = String(item.dateKey || '').trim();
    if (itemDate !== dateKey) return;
    var status = String(item.status || '').trim().toUpperCase();
    if (ignoredStatuses[status]) return;
    var track = normalizeTrack(item.track);
    if (track) have[track] = true;
  });
  return (tracks || []).filter(function (track) { return !have[normalizeTrack(track)]; });
}

/** Most recent topics of a track, newest first, to keep the model from repeating. */
function recentTopicsForTrack(queueItems, track, limit) {
  var wanted = normalizeTrack(track);
  var max = Number(limit) || RM_DAILY_TALK_GEN.RECENT_TOPIC_LOOKBACK;
  var out = [];
  (queueItems || []).forEach(function (item) {
    if (!item) return;
    if (normalizeTrack(item.track) !== wanted) return;
    var topic = String(item.topicEn || item.topicKo || '').trim();
    if (topic) out.push(topic);
  });
  return out.slice(-max).reverse();
}

/**
 * The questions the recent cards of a track answered, oldest row first. The
 * question is stored on the row (SUBSTITUTIONS_JSON.questionEn); rows written
 * before 2026-11-21 have none and simply do not contribute.
 */
function recentQuestionsForTrack(queueItems, track, limit) {
  var wanted = normalizeTrack(track);
  var max = Number(limit) || RM_DAILY_TALK_GEN.RECENT_TOPIC_LOOKBACK;
  var out = [];
  (queueItems || []).forEach(function (item) {
    if (!item) return;
    if (normalizeTrack(item.track) !== wanted) return;
    var parsed = safeJsonParse(String(item.substitutionsJson || ''), null);
    var question = String((parsed && parsed.questionEn) || '').trim();
    if (question) out.push(question);
  });
  return out.slice(-max);
}

/** Model list: configured model first, then the fallbacks without duplicates. */
function resolveModelChain(configured) {
  var chain = [];
  [configured, RM_DAILY_TALK_GEN.DEFAULT_MODEL].concat(RM_DAILY_TALK_GEN.FALLBACK_MODELS).forEach(function (model) {
    var name = String(model === null || model === undefined ? '' : model).trim();
    if (name && chain.indexOf(name) === -1) chain.push(name);
  });
  return chain;
}

/** A generated item is storable when it validates and has an id. */
function isStorableGeneratedItem(item) {
  if (!item) return false;
  if (!item.contentId) return false;
  return validateGeneratedContent(item.content).ok;
}

// ---------------------------------------------------------------------------
// Service layer
// ---------------------------------------------------------------------------

/**
 * Generates today's missing Daily Talk content and appends it to 콘텐츠대기열.
 * options: { dateKey, tracks, level, status, force, dryRun, seed, model, settings, ss }
 */
function generateDailyTalkContent(options) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return { ok: false, errorCode: 'BUSY' };
  try {
    return generateDailyTalkContent_(options);
  } finally {
    lock.releaseLock();
  }
}

/** Called from the daily pipeline when AUTO_GENERATE is on (lock already held). */
function generateDailyTalkContentIfNeeded(options) {
  var opts = options || {};
  var ss = opts.ss || SpreadsheetApp.openById(rmDailyTalkOperationsSpreadsheetId_());
  var settings = opts.settings || loadDailyTalkSettings_(ss);
  if (!isAutoGenerateEnabled_(settings)) return { ok: true, skipped: 'AUTO_GENERATE_OFF', generated: [] };
  return generateDailyTalkContent_(Object.assign({}, opts, { ss: ss, settings: settings }));
}

/**
 * Workhorse. Assumes the script lock is held by the caller.
 * Never sends a Kakao message; only appends queue rows.
 */
function generateDailyTalkContent_(options) {
  var opts = options || {};
  var ss = opts.ss || SpreadsheetApp.openById(rmDailyTalkOperationsSpreadsheetId_());
  var settings = opts.settings || loadDailyTalkSettings_(ss);
  var timezone = String(settings.TIMEZONE || 'Asia/Seoul');
  var dateKey = String(opts.dateKey || formatDateKey_(new Date(), timezone, 'yyyy-MM-dd'));
  var level = String(opts.level || settings.DEFAULT_LEVEL || RM_DAILY_TALK_GEN.DEFAULT_LEVEL).trim().toUpperCase();
  var requestedTracks = parseTrackList(opts.tracks || settings.TRACKS_TO_GENERATE);
  var status = String(opts.status || (toBoolean(settings.AUTO_APPROVE) ? RM_DAILY_TALK_GEN.STATUS_APPROVED : RM_DAILY_TALK_GEN.STATUS_DRAFT)).toUpperCase();
  var dryRun = toBoolean(opts.dryRun);

  var sheet = getDailyTalkSheet_(ss, RM_DAILY_TALK_CONFIG.QUEUE_SHEET);
  ensureQueueHeaderColumns_(sheet);
  var headerMap = queueHeaderMap_(sheet);
  var items = readQueueRows_(sheet).map(function (item) {
    return Object.assign({}, item, { dateKey: formatDateKey_(item.sendDate, timezone, 'yyyy-MM-dd') });
  });
  var existingIds = items.map(function (item) { return item.contentId; });
  var pendingTracks = toBoolean(opts.force) ? requestedTracks : findMissingTracks(items, dateKey, requestedTracks);

  var generated = [];
  var failures = [];
  var modelChain = resolveModelChain(opts.model || settings.OPENAI_MODEL);

  pendingTracks.forEach(function (track) {
    try {
      // SMALL_TALK answers one 영어입담비법서 question a day: pick it here, so
      // the same question never comes twice in a row and the book is walked
      // in order. BUSINESS talks about today's real news instead.
      var isSmallTalk = normalizeTrack(track) !== RM_TRACKS.BUSINESS;
      var smallTalkQuestions = isSmallTalk ? recentQuestionsForTrack(items, track) : [];
      var smallTalkQuestion = isSmallTalk
        ? pickDailyTalkQuestion_({
            seed: opts.seed,
            recentQuestions: smallTalkQuestions,
            lastQuestion: smallTalkQuestions.length ? smallTalkQuestions[smallTalkQuestions.length - 1] : ''
          })
        : '';

      // BUSINESS talks about today's real news: read the feeds first and hand
      // the model a numbered list, so it cannot invent a story or a source.
      var news = [];
      if (normalizeTrack(track) === RM_TRACKS.BUSINESS) {
        var newsResult = fetchBusinessNewsCandidates({ limit: RM_DAILY_TALK_NEWS.CANDIDATE_LIMIT });
        news = (newsResult && newsResult.candidates) || [];
        if (!news.length) {
          throw new Error('최신 경제 뉴스 후보를 가져오지 못했습니다.' +
            ((newsResult && newsResult.errors && newsResult.errors.length)
              ? ' (' + newsResult.errors.slice(0, 2).join(' / ') + ')'
              : ''));
        }
      }

      var prompt = buildContentPrompt(track, {
        date: dateKey,
        level: level,
        recentTopics: recentTopicsForTrack(items, track),
        recentQuestions: smallTalkQuestions.slice().reverse(),
        questionEn: smallTalkQuestion,
        seed: opts.seed,
        news: news
      });
      var attempt = callOpenAiForContent_(prompt, modelChain);
      var content = normalizeGeneratedContent(parseGeneratedContent(extractOpenAiText(attempt.payload)), {
        track: track,
        level: level,
        news: news,
        questionEn: smallTalkQuestion
      });
      if (smallTalkQuestion) content.questionEn = smallTalkQuestion;
      var validation = validateGeneratedContent(content);

      // One repair pass: the same card, the failed checks spelled out.
      if (!validation.ok && !toBoolean(opts.noRepair)) {
        var repairPrompt = buildContentRepairPrompt(prompt, validation);
        var repairAttempt = callOpenAiForContent_(repairPrompt, modelChain);
        var repaired = normalizeGeneratedContent(parseGeneratedContent(extractOpenAiText(repairAttempt.payload)), {
          track: track,
          level: level,
          news: news,
          questionEn: smallTalkQuestion
        });
        if (smallTalkQuestion) repaired.questionEn = smallTalkQuestion;
        var repairedValidation = validateGeneratedContent(repaired);
        if (repairedValidation.ok) {
          content = repaired;
          attempt = repairAttempt;
          validation = repairedValidation;
        }
      }

      if (!validation.ok) {
        throw new Error('생성 결과 검증 실패: ' + validation.errors.map(function (error) {
          return error.field + ' (' + error.message + ')';
        }).slice(0, 4).join(', '));
      }

      var contentId = buildContentId(track, dateKey.replace(/-/g, ''), content.topicEn, existingIds);
      var item = {
        contentId: contentId,
        content: content,
        model: attempt.model,
        status: status,
        sendDate: dateKey,
        track: track
      };

      if (!dryRun) {
        var rowNumber = sheet.getLastRow() + 1;
        var sources = RM_DAILY_TALK_GEN.SOURCE_PREFIX + attempt.model;
        if (content.news && Array.isArray(content.news.sources) && content.news.sources.length) {
          sources += '\n' + content.news.sources.map(function (source) { return source.url; }).filter(Boolean).join('\n');
        }
        var values = buildQueueRowValues(headerMap, content, {
          contentId: contentId,
          sendDate: dateKey,
          status: status,
          sources: sources,
          generatedAt: new Date()
        });
        sheet.getRange(rowNumber, 1, 1, values.length).setValues([values]);
        item.rowNumber = rowNumber;
        items.push({
          contentId: contentId,
          track: track,
          topicEn: content.topicEn,
          topicKo: content.topicKo,
          dateKey: dateKey
        });
        existingIds.push(contentId);
      }
      generated.push(item);
    } catch (error) {
      failures.push({
        track: track,
        message: String(error && error.message ? error.message : error)
      });
    }
  });

  return {
    ok: failures.length === 0,
    dateKey: dateKey,
    level: level,
    status: status,
    dryRun: dryRun,
    requestedTracks: requestedTracks,
    generated: generated,
    failures: failures
  };
}

/**
 * Reads the public economy/business RSS feeds and returns the newest neutral
 * stories, numbered for the prompt. One failing feed does not stop the others;
 * if every feed fails the caller sees why instead of a card without news.
 * options: { feeds, limit, freshHours, now }
 */
function fetchBusinessNewsCandidates(options) {
  var opts = options || {};
  var feeds = Array.isArray(opts.feeds) && opts.feeds.length ? opts.feeds : RM_DAILY_TALK_NEWS.FEEDS;
  var items = [];
  var errors = [];

  feeds.forEach(function (feed) {
    if (!feed || !feed.url) return;
    try {
      var response = UrlFetchApp.fetch(feed.url, {
        method: 'get',
        muteHttpExceptions: true,
        followRedirects: true,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RyanMembersDailyTalk/1.0)' }
      });
      var code = response.getResponseCode();
      if (code < 200 || code >= 300) {
        errors.push(feed.publisher + ' ' + code);
        return;
      }
      var parsed = parseNewsRssFeed(response.getContentText(), { publisher: feed.publisher });
      if (!parsed.length) {
        errors.push(feed.publisher + ' 빈 피드');
        return;
      }
      items = items.concat(parsed);
    } catch (error) {
      errors.push(feed.publisher + ' ' + String(error && error.message ? error.message : error).slice(0, 80));
    }
  });

  var candidates = selectNewsCandidates(items, {
    limit: opts.limit || RM_DAILY_TALK_NEWS.CANDIDATE_LIMIT,
    freshHours: opts.freshHours,
    now: opts.now
  });
  return {
    ok: candidates.length > 0,
    candidates: candidates,
    collected: items.length,
    errors: errors
  };
}

/** One Responses API call with per-model retries, falling back across models. */
function callOpenAiForContent_(prompt, modelChain) {
  var key = getScriptProperty_('OPENAI_API_KEY');
  if (!key) throw new Error('Script Properties에 OPENAI_API_KEY가 없습니다.');

  var models = modelChain && modelChain.length ? modelChain : resolveModelChain('');
  var lastError = null;

  for (var m = 0; m < models.length; m += 1) {
    var model = models[m];
    for (var attempt = 1; attempt <= RM_DAILY_TALK_GEN.ATTEMPTS_PER_MODEL; attempt += 1) {
      var response = UrlFetchApp.fetch(RM_DAILY_TALK_GEN.OPENAI_RESPONSES_URL, {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + key },
        payload: JSON.stringify({
          model: model,
          reasoning: { effort: RM_DAILY_TALK_GEN.REASONING_EFFORT },
          max_output_tokens: RM_DAILY_TALK_GEN.MAX_OUTPUT_TOKENS,
          text: {
            format: {
              type: 'json_schema',
              name: prompt.schemaName,
              strict: true,
              schema: prompt.schema
            }
          },
          input: [
            { role: 'system', content: [{ type: 'input_text', text: prompt.system }] },
            { role: 'user', content: [{ type: 'input_text', text: prompt.user }] }
          ]
        }),
        muteHttpExceptions: true
      });

      var code = response.getResponseCode();
      var body = response.getContentText();
      if (code >= 200 && code < 300) {
        var payload = safeJsonParse(body, null);
        if (!payload) throw new Error('OpenAI 응답을 해석할 수 없습니다.');
        if (payload.status === 'incomplete') {
          var reason = payload.incomplete_details && payload.incomplete_details.reason ? payload.incomplete_details.reason : 'incomplete';
          throw new Error('OpenAI 응답이 완료되지 않았습니다: ' + reason);
        }
        return { model: model, payload: payload, attempts: attempt };
      }

      lastError = new Error('OpenAI 호출 실패 (' + code + ', ' + model + '): ' + String(body).slice(0, 400));
      if (isRetryableOpenAiStatus_(code) && attempt < RM_DAILY_TALK_GEN.ATTEMPTS_PER_MODEL) {
        Utilities.sleep(RM_DAILY_TALK_GEN.RETRY_DELAY_MS * attempt);
        continue;
      }
      break; // next model
    }
  }
  throw lastError || new Error('OpenAI 호출에 실패했습니다.');
}

function isRetryableOpenAiStatus_(code) {
  return code === 429 || code === 500 || code === 502 || code === 503 || code === 504;
}

/** Adds the publication + lesson columns the pipeline writes when a sheet lacks them. */
function ensureQueueHeaderColumns_(sheet) {
  var headerRow = RM_DAILY_TALK_GEN.QUEUE_HEADER_ROW;
  var lastColumn = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(headerRow, 1, 1, lastColumn).getDisplayValues()[0].map(function (header) {
    return String(header).trim();
  });
  var wanted = RM_DAILY_TALK_GEN.PUBLISH_HEADERS.concat(RM_DAILY_TALK_GEN.STEP_HEADERS);
  var missing = wanted.filter(function (header) {
    return headers.indexOf(header) === -1;
  });
  if (!missing.length) return headers;
  if (sheet.getMaxColumns() < headers.length + missing.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length + missing.length - sheet.getMaxColumns());
  }
  sheet.getRange(headerRow, headers.length + 1, 1, missing.length).setValues([missing]);
  return headers.concat(missing);
}

function isAutoGenerateEnabled_(settings) {
  var raw = settings && settings.AUTO_GENERATE !== undefined ? settings.AUTO_GENERATE : false;
  return toBoolean(raw);
}

/** Sheet date cells arrive as Date, text or number; normalise to a day key. */
function formatDateKey_(value, timezone, pattern) {
  if (!value) return '';
  if (value instanceof Date) {
    return Utilities.formatDate(value, timezone || 'Asia/Seoul', pattern || 'yyyy-MM-dd');
  }
  var text = String(value).trim();
  var matched = text.match(/^(\d{4})[-./]?(\d{2})[-./]?(\d{2})/);
  if (matched) {
    return pattern === 'yyyyMMdd' ? matched[1] + matched[2] + matched[3] : matched[1] + '-' + matched[2] + '-' + matched[3];
  }
  return text;
}

/** Menu entry: generate whatever today's queue is still missing. */
function generateTodayDailyTalkContent() {
  var result = generateDailyTalkContent({});
  Logger.log(JSON.stringify({
    ok: result.ok,
    dateKey: result.dateKey,
    status: result.status,
    generated: (result.generated || []).map(function (item) {
      return { contentId: item.contentId, track: item.track, model: item.model, rowNumber: item.rowNumber };
    }),
    failures: result.failures
  }));
  return result;
}

/** Owner diagnostic: which OpenAI models this key can use (no secret leaves). */
function listOpenAiModels() {
  var key = getScriptProperty_('OPENAI_API_KEY');
  if (!key) return { ok: false, error: 'OPENAI_API_KEY가 없습니다.' };
  var response = UrlFetchApp.fetch(RM_DAILY_TALK_GEN.OPENAI_MODELS_URL, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + key },
    muteHttpExceptions: true
  });
  var code = response.getResponseCode();
  var body = response.getContentText();
  if (code < 200 || code >= 300) {
    return { ok: false, status: code, error: String(body).slice(0, 300) };
  }
  var parsed = safeJsonParse(body, {});
  var ids = (parsed.data || []).map(function (model) { return model.id; }).sort();
  return { ok: true, count: ids.length, models: ids };
}

/** Non-secret status of the generator, for the owner menu and reports. */
function checkDailyTalkGeneratorSetup() {
  var ss = SpreadsheetApp.openById(rmDailyTalkOperationsSpreadsheetId_());
  var settings = loadDailyTalkSettings_(ss);
  return {
    ok: true,
    hasOpenAiKey: !!getScriptProperty_('OPENAI_API_KEY'),
    model: String(settings.OPENAI_MODEL || RM_DAILY_TALK_GEN.DEFAULT_MODEL),
    fallbacks: resolveModelChain(settings.OPENAI_MODEL),
    tracks: parseTrackList(settings.TRACKS_TO_GENERATE),
    level: String(settings.DEFAULT_LEVEL || RM_DAILY_TALK_GEN.DEFAULT_LEVEL),
    // Card shape by track: small talk is the five-step AAA card, business is
    // today's news + five keywords + ten pattern drills.
    structures: parseTrackList(settings.TRACKS_TO_GENERATE).reduce(function (map, track) {
      map[track] = dailyTalkStructureTypeFor(track);
      return map;
    }, {}),
    newsFeeds: RM_DAILY_TALK_NEWS.FEEDS.map(function (feed) { return feed.publisher; }),
    // SMALL_TALK cycles through the 영어입담비법서 questions in volume · unit order.
    smallTalkQuestions: dailyTalkQuestionPool_().length,
    autoGenerate: isAutoGenerateEnabled_(settings),
    autoApprove: toBoolean(settings.AUTO_APPROVE),
    statusOnCreate: toBoolean(settings.AUTO_APPROVE) ? RM_DAILY_TALK_GEN.STATUS_APPROVED : RM_DAILY_TALK_GEN.STATUS_DRAFT,
    testMode: isTestMode_(settings)
  };
}
