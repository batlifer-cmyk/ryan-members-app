/**
 * Local DOM check for the /rm-magazine/{slug} article renderer (not part of CI).
 *
 * It publishes a queue row through the real publisher code (the same
 * DailyTalkWixPublisher.gs that runs in Apps Script), turns the resulting
 * contentHtml into the rich-text DOM Wix serves, and lets rm-daily-talk.js
 * rebuild it — so the publisher -> article -> card contract is exercised end
 * to end without a browser.
 *
 * Run: node .domtest/magazine-dom.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const RENDERER = fs.readFileSync(path.join(ROOT, 'wix', 'rm-magazine', 'rm-daily-talk.js'), 'utf8');
const RENDERER_CSS = fs.readFileSync(path.join(ROOT, 'wix', 'rm-magazine', 'rm-daily-talk.css'), 'utf8');

// --- the Apps Script sources, so the article text is the real one ----------
const sandbox = {
  console, JSON, Math, Date, String, Number, Boolean, Array, Object, RegExp, Error, TypeError,
  isFinite, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent
};
vm.createContext(sandbox);
['PassportCore.gs', 'DailyTalkContentGenerator.gs', 'DailyTalkWixPublisher.gs'].forEach((name) => {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', name), 'utf8'), sandbox, { filename: name });
});

const FIVE_STEP_ITEM = {
  contentId: 'SMALL_TALK-20261120-warm-coffee-morning',
  sendDate: '2026-11-20',
  track: 'SMALL_TALK',
  level: 'BASIC',
  topicEn: 'Warm Coffee Morning',
  topicKo: '따뜻한 커피 아침',
  snackEn: 'You walk to work on a cold morning and stop for a coffee.',
  snackKo: '추운 아침에 걸어서 출근하다가 커피를 사요.',
  chunksJson: JSON.stringify([
    { en: 'warm coffee', ko: '따뜻한 커피' },
    { en: 'on my way to work', ko: '출근길에' },
    { en: 'grab', ko: '(음료를) 사서 들다' }
  ]),
  wordOrderJson: JSON.stringify([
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
  ]),
  structureJson: JSON.stringify({
    type: 'AAA',
    pick: 1,
    steps: [
      { label: 'Answer', en: 'Yeah, I had a warm coffee on my way to work.', ko: '네, 출근길에 따뜻한 커피를 마셨어요.' },
      { label: 'Add', en: 'It was freezing outside.', ko: '밖이 정말 추웠거든요.' },
      { label: 'Ask', en: 'How about you?', ko: '당신은요?' }
    ]
  }),
  sources: 'OPENAI:gpt-5.5'
};

/**
 * 2026-12-30 05:05: the 12/29 ③ as it was published — the CMS lists a
 * question's pieces as 한다 → 누가 → 무엇을 → 어떻게. The renderer must put the
 * question in ENGLISH question order (corrected 06:10): 의문사(뭐 하면서) →
 * 조동사(do) → 누가(그쪽은) → 한다(보내요) → 무엇을(새해를) — the main verb never
 * jumps in front of the subject.
 */
function withThirdRow(third) {
  const rows = JSON.parse(FIVE_STEP_ITEM.wordOrderJson);
  rows[2] = third;
  return Object.assign({}, FIVE_STEP_ITEM, { wordOrderJson: JSON.stringify(rows) });
}

const WH_QUESTION_ITEM = withThirdRow({
  ko: '그쪽은 새해를 뭐 하면서 보내요?',
  order: [
    { role: '한다', text: '보내요' },
    { role: '누가', text: '그쪽은' },
    { role: '무엇을', text: '새해를' },
    { role: '어떻게', text: '뭐 하면서' }
  ],
  en: 'How do you usually ring in the new year?'
});

const WHAT_QUESTION_ITEM = withThirdRow({
  ko: '이번 주말에는 뭐 하면서 텐션이 올라가요?',
  order: [
    { role: '한다', text: '올라가요' },
    { role: '누가', text: '텐션이' },
    { role: '언제', text: '이번 주말에는' },
    { role: '어떻게', text: '뭐 하면서' }
  ],
  en: 'What gets your energy up on the weekend?'
});

const YESNO_QUESTION_ITEM = withThirdRow({
  ko: '당신은 추운 날씨를 좋아하세요?',
  order: [
    { role: '누가', text: '당신은' },
    { role: '한다', text: '좋아하세요' },
    { role: '무엇을', text: '추운 날씨를' }
  ],
  en: 'Do you like cold weather?'
});

// 12/28: "What's one thing you're proud of this year?" has no separate question
// word chip — the 누가 piece (스스로 잘했다 싶은 거) is the question word.
const WH_SUBJECT_QUESTION_ITEM = withThirdRow({
  ko: '올해 스스로 제일 잘했다 싶은 거 있어요?',
  order: [
    { role: '한다', text: '있어요' },
    { role: '누가', text: '스스로 제일 잘했다 싶은 거' },
    { role: '언제', text: '올해' }
  ],
  en: "What's one thing you're proud of this year?"
});

// 12/04: a Yes/No question with be — English puts be before the subject (Are you →
// 한다 → 누가), unlike "Do you..." which puts the subject after do.
const BE_YESNO_QUESTION_ITEM = withThirdRow({
  ko: '당신은 마음을 열기까지 시간을 오래 들이는 편인가요?',
  order: [
    { role: '한다', text: '당신은 그런 사람인가요' },
    { role: '누가', text: '당신은' },
    { role: '무엇을', text: '시간을 들이는' },
    { role: '언제', text: '마음을 열기까지' }
  ],
  en: 'Are you someone who takes time to open up?'
});

// 12/13: a WH question with do after the question word — "Where do you..." —
// 의문사 → 조동사(do) → 누가 → 한다 → 나머지.
const WHERE_DO_QUESTION_ITEM = withThirdRow({
  ko: '요즘은 어디에 자주 와져요?',
  order: [
    { role: '어디서', text: '어디에' },
    { role: '한다', text: '자주 와져요' },
    { role: '누가', text: '선생님은' },
    { role: '언제', text: '요즘은' }
  ],
  en: 'Where do you keep ending up these days?'
});

/** A business card: same five steps, step 5 is a Message House. */
const BUSINESS_MESSAGE_HOUSE_ITEM = {
  contentId: 'BUSINESS-20261121-one-more-day',
  sendDate: '2026-11-21',
  track: 'BUSINESS',
  level: 'BASIC',
  topicEn: 'One More Day',
  topicKo: '하루 더 필요한 상황',
  snackEn: 'The final check found two bugs. Today you tell your team the launch needs one more day.',
  snackKo: '마지막 점검에서 오류 두 개가 나왔습니다. 오늘은 팀에 출시가 하루 더 필요하다고 말합니다.',
  chunksJson: JSON.stringify([
    { en: 'one more day', ko: '하루 더' },
    { en: 'push the launch', ko: '출시를 미루다' },
    { en: 'keep you posted', ko: '계속 알려 주다' }
  ]),
  wordOrderJson: JSON.stringify([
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
  ]),
  structureJson: JSON.stringify({
    type: 'MESSAGE_HOUSE',
    pick: 1,
    steps: [
      { label: 'Conclusion', en: 'We need one more day for the launch.', ko: '출시에 하루가 더 필요합니다.' },
      { label: 'Reason', en: 'The final check found two bugs.', ko: '마지막 점검에서 오류 두 개가 나왔습니다.' },
      { label: 'Detail', en: 'Both are on the payment screen.', ko: '둘 다 결제 화면에 있습니다.' },
      { label: 'Suggestion', en: 'Could we push the launch to Friday?', ko: '출시를 금요일로 미룰 수 있을까요?' }
    ]
  }),
  sources: 'OPENAI:gpt-5.5'
};

/** A business news card (2026-11-21): news briefing + 5 keywords x 2 drills. */
const NEWS_KEYWORDS = [
  { en: 'hold rates steady', ko: '금리를 동결하다', usageKo: '연준이 기준금리를 그대로 두었다는 뜻으로 쓰였습니다.',
    drills: [
      { en: 'The Fed held rates steady at its November meeting.', ko: '연준은 11월 회의에서 금리를 동결했습니다.', highlight: 'held rates steady' },
      { en: "We're holding prices steady through the quarter.", ko: '우리는 이번 분기 동안 가격을 동결하고 있습니다.', highlight: 'holding prices steady' }
    ] },
  { en: 'signal a cut', ko: '인하 신호를 보내다', usageKo: '다음 회의에서 금리를 내릴 수 있다는 신호를 줬습니다.',
    drills: [
      { en: 'The Fed signaled a cut in December.', ko: '연준은 12월 인하 신호를 보냈습니다.', highlight: 'signaled a cut' },
      { en: 'The report signals a cut in our budget.', ko: '그 보고서는 예산 축소 신호를 보여 줍니다.', highlight: 'signals a cut' }
    ] },
  { en: 'inflation report', ko: '물가 보고서', usageKo: '금리 결정 전에 나온 물가 보고서가 근거로 언급되었습니다.',
    drills: [
      { en: 'The inflation report came out before the meeting.', ko: '물가 보고서는 회의 전에 나왔습니다.', highlight: 'inflation report' },
      { en: 'I read the inflation report on my commute.', ko: '출근길에 물가 보고서를 읽었습니다.', highlight: 'inflation report' }
    ] },
  { en: 'policy meeting', ko: '정책 회의', usageKo: '연준의 정책 회의 결과가 시장의 관심을 모았습니다.',
    drills: [
      { en: 'The policy meeting ended at two oclock.', ko: '정책 회의는 두 시에 끝났습니다.', highlight: 'policy meeting' },
      { en: 'Our policy meeting is on Thursday.', ko: '우리 정책 회의는 목요일에 있습니다.', highlight: 'policy meeting' }
    ] },
  { en: 'rate cut', ko: '금리 인하', usageKo: '연내 금리 인하 가능성이 낮아졌다는 해석이 나왔습니다.',
    drills: [
      { en: 'Investors expect one more rate cut this year.', ko: '투자자들은 올해 금리 인하가 한 번 더 있을 것으로 봅니다.', highlight: 'rate cut' },
      { en: 'A rate cut would help our loan.', ko: '금리 인하면 우리 대출에 도움이 됩니다.', highlight: 'rate cut' }
    ] }
];

const NEWS_SUMMARY = [
  '미 연방준비제도가 기준금리를 3.75%로 동결했습니다.',
  '물가가 목표치에 가까워졌지만 인하 시점은 더 지켜보겠다고 발표했습니다.',
  '한국은행도 당분간 금리를 유지할 가능성이 커졌습니다.'
];

const NEWS_ITEM = {
  contentId: 'BUSINESS-20261121-rates-on-hold',
  sendDate: '2026-11-21',
  track: 'BUSINESS',
  level: 'BASIC',
  topicEn: 'Rates On Hold',
  topicKo: '금리 동결',
  chunksJson: JSON.stringify(NEWS_KEYWORDS.map((word) => ({ en: word.en, ko: word.ko, usageKo: word.usageKo }))),
  wordOrderJson: '',
  structureJson: JSON.stringify({
    type: 'NEWS_DRILLS',
    news: {
      headlineEn: 'Fed holds rates steady, signals one more cut',
      summaryKo: NEWS_SUMMARY,
      sources: [{ title: '연준, 기준금리 동결', publisher: '매일경제', date: '2026-11-21', url: 'https://www.mk.co.kr/news/economy/1' }]
    },
    keywords: NEWS_KEYWORDS
  }),
  modelEn: 'Fed holds rates steady, signals one more cut',
  modelKo: NEWS_SUMMARY.join('\n'),
  yourTurnEn: 'Say all ten sentences out loud today: two pattern drills for each of the five keywords.',
  yourTurnKo: '오늘 문장 10개를 소리 내어 말해 보세요. 키워드 다섯 개마다 두 문장씩입니다.',
  sources: 'OPENAI:gpt-5.5'
};

const LEGACY_ITEM = {
  contentId: 'SMALL_TALK-20261119-cold-morning-chat',
  track: 'SMALL_TALK',
  topicEn: 'Frosty Elevator Hello',
  topicKo: '쌀쌀한 엘리베이터 인사',
  snackEn: 'You meet a neighbor in the elevator on a very cold morning.',
  snackKo: '아주 추운 아침에 엘리베이터에서 이웃을 만났어요.',
  chunksJson: JSON.stringify([{ en: "It's freezing this morning.", ko: '오늘 아침 정말 춥네요.' }]),
  wordOrderJson: JSON.stringify([
    { thoughtKo: '오늘 아침은 / 정말 / 춥다', orderKo: '오늘 아침은 / 추운 / 정말', en: "It's really cold this morning." }
  ]),
  structureJson: JSON.stringify({
    type: 'AAA',
    steps: [
      { label: 'Answer', en: "Yeah, it's really cold.", ko: '네, 정말 춥네요.' },
      { label: 'Add', en: 'I need warmer gloves.', ko: '더 따뜻한 장갑이 필요해요.' },
      { label: 'Ask back', en: 'Are you staying warm?', ko: '따뜻하게 지내세요?' }
    ]
  }),
  substitutionsJson: JSON.stringify([{ en: 'I need warmer gloves.', ko: '더 따뜻한 장갑이 필요하겠어요.' }]),
  modelEn: "A: Good morning. It's freezing this morning.\nB: Yeah, it's really cold.",
  modelKo: 'A: 좋은 아침이에요. 오늘 아침 정말 춥네요.\nB: 네, 정말 추워요.',
  yourTurnEn: "Try saying, It's freezing this morning, to a neighbor.",
  yourTurnKo: '오늘 이웃에게 오늘 아침 정말 춥네요라고 말해 보세요.',
  sources: 'OPENAI:gpt-5.5'
};

/** The article body Wix renders, with <br> turned into real line breaks. */
function articleHtml(item) {
  const data = sandbox.buildDailyTalkCmsData_(item);
  return data.contentHtml.split('<br>').join('\n');
}

function renderPage(item, title, options) {
  const opts = options || {};
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => {
    if (!/Not implemented/.test(String(error))) console.error('jsdom', error.message);
  });
  const dom = new JSDOM(
    '<!doctype html><html><body>' +
    '<main class="page"><div class="wixui-rich-text"><h1>' + title + '</h1></div>' +
    '<div class="wixui-rich-content-viewer"><div class="rich">' + articleHtml(item) + '</div></div></main>' +
    '</body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true, url: opts.url || 'https://www.ryanmembers.com/rm-magazine/test', virtualConsole }
  );
  if (opts.fetch) dom.window.fetch = opts.fetch;
  if (opts.beforeScript) opts.beforeScript(dom.window);
  dom.window.eval(RENDERER);
  return dom;
}

const results = [];
function check(name, fn) {
  try {
    fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push(['FAIL', name + ' :: ' + error.message]);
  }
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function texts(root, selector) {
  return Array.from(root.querySelectorAll(selector)).map((el) => el.textContent.trim());
}

(async () => {
  // --- the five steps -----------------------------------------------------
  const five = renderPage(FIVE_STEP_ITEM, '[Small Talk] 따뜻한 커피 아침');
  await wait(600);
  const doc = five.window.document;
  const article = doc.getElementById('rmdt-root');

  check('draws the article and hides the raw CMS text', () => {
    if (!article) throw new Error('no #rmdt-root');
    const viewer = doc.querySelector('[class*="wixui-rich-content-viewer"]');
    if (five.window.getComputedStyle(viewer).display !== 'none') throw new Error('viewer not hidden');
  });

  check('renders three step cards in order: KEY WORDS, SENTENCE BUILDER, AAA IN ACTION', () => {
    const cards = Array.from(doc.querySelectorAll('.rmdt-card[data-step]'));
    const steps = cards.map((card) => card.dataset.step).join(',');
    if (steps !== '1,2,3') throw new Error('steps: ' + steps);
    const names = cards.map((card) => card.querySelector('.rmdt-name').textContent.trim()).join('|');
    if (names !== 'KEY WORDS|SENTENCE BUILDER|AAA IN ACTION') {
      throw new Error('names: ' + names);
    }
    const subs = cards.map((card) => card.querySelector('.rmdt-sub').textContent.trim()).join('|');
    if (subs !== '오늘의 단어 3개|한국어 문장 → 바로 아래 영어 문장|실제 대화 3문장') {
      throw new Error('subs: ' + subs);
    }
    if (!cards[2].classList.contains('is-aaa')) throw new Error('the third card is not the AAA card');
  });

  check('step 1 shows the three words with their meanings', () => {
    const card = doc.querySelector('.rmdt-card[data-step="1"]');
    const words = texts(card, '.rmdt-word-en');
    if (words.join('|') !== 'warm coffee|on my way to work|grab') throw new Error('words: ' + words.join('|'));
    const meanings = texts(card, '.rmdt-word-ko');
    if (meanings[0] !== '따뜻한 커피') throw new Error('meanings: ' + meanings.join('|'));
  });

  check('step 2 shows the natural Korean as a muted caption, then the always-visible word-order chips, then the English right under them', () => {
    const card = doc.querySelector('.rmdt-card[data-step="2"]');
    const rows = Array.from(card.querySelectorAll('.rmdt-builder-row'));
    if (rows.length !== 3) throw new Error('rows: ' + rows.length);
    const marks = rows.map((row) => row.querySelector('.rmdt-mark').textContent).join('');
    if (marks !== '①②③') throw new Error('marks: ' + marks);
    if (rows[1].querySelector('.rmdt-builder-ko').textContent.trim() !== '나는 출근길에 커피를 사서 들었다') {
      throw new Error('ko: ' + rows[1].textContent);
    }
    if (rows[1].querySelector('.rmdt-builder-en').textContent.trim() !== 'I grabbed a coffee on my way to work.') {
      throw new Error('en: ' + rows[1].textContent);
    }
    if (card.querySelector('details') || card.querySelector('.rmdt-order-hint') || card.querySelector('.rmdt-order-summary')) {
      throw new Error('the collapsed 어순 힌트 보기 is still drawn');
    }
    if (/어순\s*힌트\s*보기/.test(card.textContent)) throw new Error('hidden-hint label is still on the card');
    rows.forEach((row, index) => {
      const ko = row.querySelector('.rmdt-builder-ko');
      const chips = row.querySelector('.rmdt-builder-chips');
      const en = row.querySelector('.rmdt-builder-en');
      if (!ko || !chips || !en) throw new Error('row ' + index + ' is missing Korean, chips or English');
      const body = row.querySelector('.rmdt-builder-body');
      const order = Array.from(body.children).map((el) => el.className);
      if (order.join('|') !== 'rmdt-builder-ko|rmdt-chips rmdt-builder-chips|rmdt-builder-en') {
        throw new Error('row ' + index + ' layout: ' + order.join('|'));
      }
      if (chips.nextElementSibling !== en) throw new Error('row ' + index + ': English is not directly under the chips');
      if (chips.querySelectorAll('.rmdt-chip').length !== (index === 0 ? 5 : index === 1 ? 4 : 4)) {
        throw new Error('row ' + index + ' chips: ' + chips.querySelectorAll('.rmdt-chip').length);
      }
    });
  });

  check('every word-order chip is always visible in English word order (no details wrapper)', () => {
    const card = doc.querySelector('.rmdt-card[data-step="2"]');
    if (card.querySelector('.rmdt-order')) throw new Error('the old word-order card is still drawn');
    const chipsBoxes = Array.from(card.querySelectorAll('.rmdt-builder-chips'));
    if (chipsBoxes.length !== 3) throw new Error('chip boxes: ' + chipsBoxes.length);
    chipsBoxes.forEach((box) => {
      if (box.closest('details')) throw new Error('a chip box is inside details');
      if (box.hidden) throw new Error('a chip box is hidden');
    });
    const first = chipsBoxes[0];
    const roles = texts(first, '.rmdt-chip-role').join('/');
    if (roles !== '누가/한다/무엇을/어디서/언제') throw new Error('roles: ' + roles);
    const pieces = texts(first, '.rmdt-chip-text').join('/');
    if (pieces !== '나는/마셨다/따뜻한 커피를/출근길에/오늘 아침') throw new Error('pieces: ' + pieces);
    if (first.querySelectorAll('.rmdt-chip-sep').length !== 4) throw new Error('separators: ' + first.querySelectorAll('.rmdt-chip-sep').length);
  });

  check('the mobile CSS lets a long Korean chip wrap inside the card instead of overflowing', () => {
    const rule = /#rmdt-root \.rmdt-chip-text\s*\{([^}]*)\}/.exec(RENDERER_CSS);
    if (!rule) throw new Error('no .rmdt-chip-text rule');
    const body = rule[1];
    if (!/white-space:\s*normal/.test(body)) throw new Error('chip text does not wrap');
    if (/white-space:\s*nowrap/.test(body)) throw new Error('chip text still has nowrap');
    if (!/overflow-wrap:\s*anywhere/.test(body)) throw new Error('no overflow-wrap: anywhere');
    if (!/word-break:\s*keep-all/.test(body)) throw new Error('no word-break: keep-all');
    if (!/max-width:\s*100%/.test(body)) throw new Error('no max-width: 100% on chip text');
    const chipRule = /#rmdt-root \.rmdt-chip\s*\{([^}]*)\}/.exec(RENDERER_CSS);
    if (!chipRule || !/max-width:\s*100%/.test(chipRule[1]) || !/min-width:\s*0/.test(chipRule[1])) {
      throw new Error('.rmdt-chip is not allowed to shrink inside the card');
    }
    const unitRule = /#rmdt-root \.rmdt-chip-unit\s*\{([^}]*)\}/.exec(RENDERER_CSS);
    if (!unitRule || !/max-width:\s*100%/.test(unitRule[1])) throw new Error('.rmdt-chip-unit has no max-width');
  });

  check('the separate KOREAN SENTENCES / ENGLISH WORD ORDER / ENGLISH SENTENCES cards are gone', () => {
    const names = Array.from(doc.querySelectorAll('.rmdt-card .rmdt-name')).map((el) => el.textContent.trim());
    ['KOREAN SENTENCES', 'ENGLISH WORD ORDER', 'ENGLISH SENTENCES'].forEach((name) => {
      if (names.indexOf(name) !== -1) throw new Error('old card still drawn: ' + name);
    });
    if (doc.querySelector('.rmdt-orders') || doc.querySelector('.rmdt-sentences') || doc.querySelector('.rmdt-english')) {
      throw new Error('an old sentence list is still drawn');
    }
  });

  // --- 2026-12-30 05:05: English question word order (③) -------------------
  const whPage = renderPage(WH_QUESTION_ITEM, '[Small Talk] 새해 결심 vs 해돋이');
  await wait(600);
  const whDoc = whPage.window.document;

  check('a WH do question ③ reads 의문사 → 조동사(do) → 누가 → 한다 → 무엇을 (12/29 How question)', () => {
    const card = whDoc.querySelector('.rmdt-card[data-step="2"]');
    const row = card.querySelector('.rmdt-builder-row[data-index="2"]');
    const roles = texts(row, '.rmdt-chip-role').join('/');
    if (roles !== '어떻게/조동사/누가/한다/무엇을') throw new Error('roles: ' + roles);
    const pieces = texts(row, '.rmdt-chip-text').join('/');
    if (pieces !== '뭐 하면서/do/그쪽은/보내요/새해를') throw new Error('pieces: ' + pieces);
    // The main verb (한다) comes AFTER the subject — never "How ring in you..."
    const roleList = texts(row, '.rmdt-chip-role');
    if (roleList.indexOf('한다') < roleList.indexOf('누가')) throw new Error('한다 before 누가: ' + roles);
    if (row.querySelectorAll('.rmdt-chip').length !== 5) throw new Error('chips: ' + row.querySelectorAll('.rmdt-chip').length);
    if (row.querySelectorAll('.rmdt-chip-sep').length !== 4) throw new Error('separators');
    if (row.querySelector('.rmdt-builder-en').textContent.trim() !== 'How do you usually ring in the new year?') {
      throw new Error('en: ' + row.querySelector('.rmdt-builder-en').textContent);
    }
    // ① and ② are statements and keep 누가 → 한다 untouched.
    const first = card.querySelector('.rmdt-builder-row[data-index="0"]');
    if (texts(first, '.rmdt-chip-role').join('/') !== '누가/한다/무엇을/어디서/언제') {
      throw new Error('statement ① was reordered: ' + texts(first, '.rmdt-chip-role').join('/'));
    }
    const second = card.querySelector('.rmdt-builder-row[data-index="1"]');
    if (texts(second, '.rmdt-chip-role').join('/') !== '누가/한다/무엇을/어디서') {
      throw new Error('statement ② was reordered: ' + texts(second, '.rmdt-chip-role').join('/'));
    }
  });
  whPage.window.close();

  const whatPage = renderPage(WHAT_QUESTION_ITEM, '[Small Talk] 주말 텐션');
  await wait(600);
  check('a What question ③ with the question word as subject (What gets...) leads with 의문사 then 한다', () => {
    const row = whatPage.window.document.querySelector('.rmdt-card[data-step="2"] .rmdt-builder-row[data-index="2"]');
    const roles = texts(row, '.rmdt-chip-role').join('/');
    if (roles !== '어떻게/한다/누가/언제') throw new Error('roles: ' + roles);
    const pieces = texts(row, '.rmdt-chip-text').join('/');
    if (pieces !== '뭐 하면서/올라가요/텐션이/이번 주말에는') throw new Error('pieces: ' + pieces);
    if (row.querySelector('.rmdt-chip-role').textContent.trim() !== '어떻게') throw new Error('no 조동사 chip for a subject question');
  });
  whatPage.window.close();

  const yesNoPage = renderPage(YESNO_QUESTION_ITEM, '[Small Talk] 추운 날씨');
  await wait(600);
  check('a Yes/No "Do you..." question ③ reads 조동사(do) → 누가 → 한다 → 무엇을', () => {
    const row = yesNoPage.window.document.querySelector('.rmdt-card[data-step="2"] .rmdt-builder-row[data-index="2"]');
    const roles = texts(row, '.rmdt-chip-role').join('/');
    if (roles !== '조동사/누가/한다/무엇을') throw new Error('roles: ' + roles);
    const pieces = texts(row, '.rmdt-chip-text').join('/');
    if (pieces !== 'do/당신은/좋아하세요/추운 날씨를') throw new Error('pieces: ' + pieces);
  });
  yesNoPage.window.close();

  const beYesNoPage = renderPage(BE_YESNO_QUESTION_ITEM, '[Small Talk] 마음을 여는 시간');
  await wait(600);
  check('a Yes/No "Are you..." question ③ puts 한다 first, then 누가', () => {
    const row = beYesNoPage.window.document.querySelector('.rmdt-card[data-step="2"] .rmdt-builder-row[data-index="2"]');
    const roles = texts(row, '.rmdt-chip-role').join('/');
    if (roles !== '한다/누가/무엇을/언제') throw new Error('roles: ' + roles);
    const pieces = texts(row, '.rmdt-chip-text').join('/');
    if (pieces !== '당신은 그런 사람인가요/당신은/시간을 들이는/마음을 열기까지') throw new Error('pieces: ' + pieces);
  });
  beYesNoPage.window.close();

  const whereDoPage = renderPage(WHERE_DO_QUESTION_ITEM, '[Small Talk] 와져요');
  await wait(600);
  check('a Where do question ③ reads 어디서 → 조동사(do) → 누가 → 한다 → 언제', () => {
    const row = whereDoPage.window.document.querySelector('.rmdt-card[data-step="2"] .rmdt-builder-row[data-index="2"]');
    const roles = texts(row, '.rmdt-chip-role').join('/');
    if (roles !== '어디서/조동사/누가/한다/언제') throw new Error('roles: ' + roles);
    const pieces = texts(row, '.rmdt-chip-text').join('/');
    if (pieces !== '어디에/do/선생님은/자주 와져요/요즘은') throw new Error('pieces: ' + pieces);
  });
  whereDoPage.window.close();

  const whSubjectPage = renderPage(WH_SUBJECT_QUESTION_ITEM, '[Small Talk] 올해 잘한 것');
  await wait(600);
  check('a What\'s question whose subject is the question word leads with 누가, then 한다', () => {
    const row = whSubjectPage.window.document.querySelector('.rmdt-card[data-step="2"] .rmdt-builder-row[data-index="2"]');
    const roles = texts(row, '.rmdt-chip-role').join('/');
    if (roles !== '누가/한다/언제') throw new Error('roles: ' + roles);
    const pieces = texts(row, '.rmdt-chip-text').join('/');
    if (pieces !== '스스로 제일 잘했다 싶은 거/있어요/올해') throw new Error('pieces: ' + pieces);
  });
  whSubjectPage.window.close();

  check('step 3 is AAA IN ACTION with the picked sentence and Answer / Add / Ask badges', () => {
    const card = doc.querySelector('.rmdt-card[data-step="3"]');
    if (!card.classList.contains('is-aaa')) throw new Error('step 3 is not the AAA card');
    const pick = card.querySelector('.rmdt-pick');
    if (!pick) throw new Error('no pick box');
    if (pick.querySelector('.rmdt-pick-label').textContent.trim() !== '오늘 고른 문장 ①') {
      throw new Error('pick label: ' + pick.textContent);
    }
    if (pick.querySelector('.rmdt-pick-en').textContent.trim() !== 'I had a warm coffee on my way to work this morning.') {
      throw new Error('pick en: ' + pick.textContent);
    }
    const blocks = Array.from(card.querySelectorAll('.rmdt-aaa-block'));
    if (blocks.length !== 3) throw new Error('blocks: ' + blocks.length);
    const badges = blocks.map((block) => block.querySelector('.rmdt-aaa-badge').textContent.trim()).join('|');
    if (badges !== 'ANSWER|ADD|ASK') throw new Error('badges: ' + badges);
    const hints = blocks.map((block) => block.querySelector('.rmdt-aaa-hint').textContent.trim()).join('|');
    if (hints !== '한 문장으로 먼저 답하기|이유나 디테일을 한 문장 더하기|상대에게 되묻기') throw new Error('hints: ' + hints);
    if (blocks[1].querySelector('.rmdt-aaa-ko').textContent.trim() !== '밖이 정말 추웠거든요.') throw new Error('add ko');
  });

  check('keeps the closing CTA card with its three live links', () => {
    const cta = article.querySelector('.rmdt-cta');
    if (!cta) throw new Error('no CTA');
    const button = cta.querySelector('.rmdt-cta-btn');
    if (button.getAttribute('href') !== 'https://www.ryanmembers.com/?dailytalk=1') throw new Error('href: ' + button.getAttribute('href'));
    if (button.textContent.replace(/\s+/g, '') !== '무료로받기→') throw new Error('label: ' + button.textContent);
    const links = Array.from(cta.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    if (links.length !== 3) throw new Error('links: ' + links.join(','));
    if (links[2] !== 'https://pf.kakao.com/_xkFxexfX/friend') throw new Error('kakao: ' + links[2]);
  });

  check('offers the placement test under the class card, before the sign-up', () => {
    const cards = Array.from(article.querySelectorAll('.rmdt-card'))
      .map((card) => card.getAttribute('data-nav') || card.getAttribute('data-step'))
      .filter(Boolean);
    const classAt = cards.indexOf('class');
    const tailorAt = cards.indexOf('tailor');
    if (classAt === -1 || tailorAt !== classAt + 1) throw new Error('order: ' + cards.join(','));
    const tailor = article.querySelector('.rmdt-card[data-nav="tailor"]');
    const button = tailor.querySelector('.rmdt-tailor-btn');
    if (button.getAttribute('href') !== 'https://www.ryanmembers.com/rmtailor-psy') {
      throw new Error('href: ' + button.getAttribute('href'));
    }
    if (button.textContent.replace(/\s+/g, '') !== '내유형찾기→') throw new Error('label: ' + button.textContent);
    if (tailor.querySelectorAll('.rmdt-tailor-step').length !== 3) throw new Error('steps');
    if (tailor.nextElementSibling !== article.querySelector('.rmdt-cta')) throw new Error('the sign-up is not last');
  });

  check('sits directly under the page title and does not repeat the Korean topic', () => {
    const heading = doc.querySelector('h1');
    const titleBox = heading.closest('.wixui-rich-text') || heading;
    if (titleBox.nextElementSibling !== article) throw new Error('article is not under the page title');
    if (article.querySelector('.rmdt-title-ko')) throw new Error('hero repeats the Korean title');
    if (article.querySelector('.rmdt-title-en').textContent.trim() !== 'Warm Coffee Morning') throw new Error('hero title');
  });
  check('the warm-up asks the day\'s expression in English with four choices', () => {
    const warm = doc.querySelector('#rmdt-root .rmdt-warmup');
    if (!warm) throw new Error('no warm-up');
    if (warm.querySelector('.rmdt-warmup-label').textContent.trim() !== '오늘의 표현') throw new Error('label');
    if (warm.querySelector('.rmdt-warmup-topic').textContent.trim() !== '따뜻한 커피') throw new Error('topic');
    const options = texts(warm, '.rmdt-option');
    if (options.length !== 4) throw new Error('options: ' + options.length);
    if (options.indexOf('warm coffee') === -1) throw new Error('answer missing: ' + options.join('|'));
    const wrong = Array.from(warm.querySelectorAll('.rmdt-option')).filter((b) => b.textContent.trim() !== 'warm coffee')[0];
    wrong.dispatchEvent(new five.window.MouseEvent('click', { bubbles: true }));
    if (!wrong.classList.contains('is-wrong')) throw new Error('wrong not marked');
    if (warm.querySelector('.rmdt-feedback').textContent.indexOf('warm coffee') === -1) throw new Error('no feedback');
  });

  check('the review quiz under LEVEL UP fills to 3/3 완료 when solved', () => {
    const quiz = doc.querySelector('#rmdt-root .rmdt-card[data-quiz="review"]');
    if (!quiz) throw new Error('no review quiz');
    if (quiz.previousElementSibling.getAttribute('data-step') !== 'levelup' && quiz.previousElementSibling.classList.contains('rmdt-card') === false) {
      throw new Error('not under the last lesson card');
    }
    const titles = texts(quiz, '.rmdt-part-title').join('|');
    if (titles !== '단어 뜻|빈칸 채우기|문장 순서') throw new Error('parts: ' + titles);
    const dash = quiz.querySelector('.rmdt-quiz-badge').textContent.trim();
    if (dash !== '0/3 완료') throw new Error('badge: ' + dash);

    const answers = { 'warm coffee': '따뜻한 커피', 'on my way to work': '출근길에', 'grab': '(음료를) 사서 들다' };
    Array.from(quiz.querySelectorAll('[data-part="words"] .rmdt-q')).forEach((q) => {
      const wanted = answers[q.querySelector('.rmdt-q-prompt').textContent.trim()];
      const button = Array.from(q.querySelectorAll('.rmdt-option')).filter((b) => b.textContent.trim() === wanted)[0];
      if (!button) throw new Error('no answer for ' + q.textContent);
      button.dispatchEvent(new five.window.MouseEvent('click', { bubbles: true }));
    });
    Array.from(quiz.querySelectorAll('[data-part="blank"] .rmdt-q')).forEach((q) => {
      const options = Array.from(q.querySelectorAll('.rmdt-option'));
      const button = options.filter((b) => Object.keys(answers).indexOf(b.textContent.trim()) !== -1)[0];
      if (!button) throw new Error('no word among ' + options.map((b) => b.textContent).join('|'));
      button.dispatchEvent(new five.window.MouseEvent('click', { bubbles: true }));
      if (!q.querySelector('.rmdt-blank').classList.contains('is-filled')) throw new Error('blank not filled');
    });
    const order = quiz.querySelector('[data-part="order"]');
    [0, 1, 2].forEach(() => {
      const next = Array.from(order.querySelectorAll('.rmdt-order-pool .rmdt-order-card'))
        .sort((a, b) => Number(a.getAttribute('data-order')) - Number(b.getAttribute('data-order')))[0];
      next.dispatchEvent(new five.window.MouseEvent('click', { bubbles: true }));
    });
    if (!order.querySelector('.rmdt-q').classList.contains('is-correct')) throw new Error('order not solved');
    if (texts(order, '.rmdt-slot-role').join('|') !== 'Answer|Add|Ask') throw new Error('roles');
    if (quiz.querySelector('.rmdt-quiz-badge').textContent.trim() !== '3/3 완료') throw new Error('badge end: ' + quiz.querySelector('.rmdt-quiz-badge').textContent);
  });
  five.window.close();

  // --- a business card: step 5 is the Message House -------------------------
  const business = renderPage(BUSINESS_MESSAGE_HOUSE_ITEM, '[Business Talk] 하루 더 필요한 상황');
  await wait(600);
  const businessDoc = business.window.document;

  check('a business card draws the same five steps, with MESSAGE HOUSE as step 5', () => {
    const cards = Array.from(businessDoc.querySelectorAll('.rmdt-card[data-step]'));
    if (cards.map((card) => card.dataset.step).join(',') !== '1,2,3,4,5') {
      throw new Error('steps: ' + cards.map((c) => c.dataset.step).join(','));
    }
    const names = cards.map((card) => card.querySelector('.rmdt-name').textContent.trim()).join('|');
    if (names !== 'KEY WORDS|KOREAN SENTENCES|ENGLISH WORD ORDER|ENGLISH SENTENCES|MESSAGE HOUSE') {
      throw new Error('names: ' + names);
    }
    const subs = cards[4].querySelector('.rmdt-sub').textContent.trim();
    if (subs !== '결론 → 근거 → 디테일') throw new Error('step 5 sub: ' + subs);
  });

  check('step 5 shows the picked sentence and the four Message House blocks', () => {
    const card = businessDoc.querySelector('.rmdt-card[data-step="5"]');
    if (!card.classList.contains('is-message-house')) throw new Error('no is-message-house class');
    const pick = card.querySelector('.rmdt-pick');
    if (!pick) throw new Error('no pick box');
    if (pick.querySelector('.rmdt-pick-label').textContent.trim() !== '오늘 고른 문장 ①') {
      throw new Error('pick label: ' + pick.textContent);
    }
    if (pick.querySelector('.rmdt-pick-ko').textContent.trim() !== '우리는 출시에 하루가 더 필요합니다') {
      throw new Error('pick ko: ' + pick.textContent);
    }
    const blocks = Array.from(card.querySelectorAll('.rmdt-aaa-block'));
    if (blocks.length !== 4) throw new Error('blocks: ' + blocks.length);
    const roles = blocks.map((block) => block.getAttribute('data-role')).join('|');
    if (roles !== 'conclusion|reason|detail|suggestion') throw new Error('roles: ' + roles);
    const badges = blocks.map((block) => block.querySelector('.rmdt-aaa-badge').textContent.trim()).join('|');
    if (badges !== 'CONCLUSION|REASON|DETAIL|SUGGESTION') throw new Error('badges: ' + badges);
    const hints = blocks.map((block) => block.querySelector('.rmdt-aaa-hint').textContent.trim()).join('|');
    if (hints !== '핵심 결론부터 말하기|근거 기둥 세우기|구체적인 디테일 붙이기|다음 행동 제안하기') {
      throw new Error('hints: ' + hints);
    }
    if (blocks[2].querySelector('.rmdt-aaa-ko').textContent.trim() !== '둘 다 결제 화면에 있습니다.') {
      throw new Error('detail ko');
    }
  });

  check('the business card keeps the closing CTA and its live links', () => {
    const cta = businessDoc.querySelector('.rmdt-cta');
    if (!cta) throw new Error('no CTA');
    if (cta.querySelector('.rmdt-cta-btn').getAttribute('href') !== 'https://www.ryanmembers.com/?dailytalk=1') {
      throw new Error('CTA href');
    }
  });
  business.window.close();

  // --- a business card with no next step: three sentences -------------------
  const shortItem = Object.assign({}, BUSINESS_MESSAGE_HOUSE_ITEM, {
    structureJson: JSON.stringify({ type: 'MESSAGE_HOUSE', pick: 1, steps: JSON.parse(BUSINESS_MESSAGE_HOUSE_ITEM.structureJson).steps.slice(0, 3) })
  });
  const shortHouse = renderPage(shortItem, '[Business Talk] 하루 더 필요한 상황');
  await wait(600);
  check('a Message House with no Suggestion draws three blocks', () => {
    const card = shortHouse.window.document.querySelector('.rmdt-card[data-step="5"]');
    const blocks = Array.from(card.querySelectorAll('.rmdt-aaa-block'));
    if (blocks.length !== 3) throw new Error('blocks: ' + blocks.length);
    if (blocks.map((block) => block.querySelector('.rmdt-aaa-badge').textContent.trim()).join('|') !== 'CONCLUSION|REASON|DETAIL') {
      throw new Error('badges: ' + blocks.map((block) => block.textContent).join(' / '));
    }
  });
  shortHouse.window.close();

  // --- a business news card: briefing + 5 keyword cards ---------------------
  const newsPage = renderPage(NEWS_ITEM, '[Business Talk] 금리 동결');
  await wait(600);
  const newsDoc = newsPage.window.document;

  check('a news card draws the briefing first, then five keyword cards', () => {
    const cards = Array.from(newsDoc.querySelectorAll('.rmdt-card[data-step]'));
    const steps = cards.map((card) => card.dataset.step).join(',');
    if (steps !== 'news,keyword,keyword,keyword,keyword,keyword') throw new Error('steps: ' + steps);
    const newsCard = cards[0];
    if (newsCard.querySelector('.rmdt-name').textContent.trim() !== "TODAY'S BUSINESS NEWS") {
      throw new Error('news name: ' + newsCard.textContent.slice(0, 80));
    }
    if (newsCard.querySelector('.rmdt-news-headline').textContent.trim() !== 'Fed holds rates steady, signals one more cut') {
      throw new Error('headline');
    }
    const lines = texts(newsCard, '.rmdt-news-line');
    if (lines.join('|') !== NEWS_SUMMARY.join('|')) throw new Error('lines: ' + lines.join('|'));
    if (newsCard.querySelector('.rmdt-news-source-text').textContent.trim() !== '매일경제 · 2026-11-21') {
      throw new Error('source: ' + newsCard.querySelector('.rmdt-news-source').textContent);
    }
  });

  check('the briefing lists the five keywords as jump links to their cards', () => {
    const newsCard = newsDoc.querySelector('.rmdt-card[data-step="news"]');
    const links = Array.from(newsCard.querySelectorAll('.rmdt-kw-index-link'));
    if (links.length !== 5) throw new Error('links: ' + links.length);
    if (links[0].getAttribute('href') !== '#rmdt-keyword-1') throw new Error('href: ' + links[0].getAttribute('href'));
    if (links[4].querySelector('.rmdt-kw-index-text').textContent.trim() !== 'rate cut') throw new Error('last label');
    if (!newsDoc.getElementById('rmdt-keyword-5')) throw new Error('no keyword 5 anchor');
  });

  check('each keyword card shows the expression, meaning, usage and two drills', () => {
    const cards = Array.from(newsDoc.querySelectorAll('.rmdt-card[data-step="keyword"]'));
    if (cards.length !== 5) throw new Error('cards: ' + cards.length);
    cards.forEach((card, index) => {
      const word = NEWS_KEYWORDS[index];
      if (card.querySelector('.rmdt-step').textContent.trim() !== 'KEYWORD ' + (index + 1)) throw new Error('badge ' + index);
      if (card.querySelector('.rmdt-kw-title').textContent.trim() !== word.en) throw new Error('title ' + index);
      if (card.querySelector('.rmdt-kw-ko').textContent.trim() !== word.ko) throw new Error('meaning ' + index);
      if (card.querySelector('.rmdt-kw-usage-text').textContent.trim() !== word.usageKo) throw new Error('usage ' + index);
      const drills = Array.from(card.querySelectorAll('.rmdt-drill'));
      if (drills.length !== 2) throw new Error('drills ' + index + ': ' + drills.length);
      drills.forEach((drill, drillIndex) => {
        if (drill.querySelector('.rmdt-drill-badge').textContent.trim() !== 'DRILL ' + (drillIndex + 1)) throw new Error('badge');
        if (drill.querySelector('.rmdt-drill-en').textContent.trim() !== word.drills[drillIndex].en) throw new Error('en ' + index + '/' + drillIndex);
        if (drill.querySelector('.rmdt-drill-ko').textContent.trim() !== word.drills[drillIndex].ko) throw new Error('ko');
      });
    });
  });

  check('each drill marks its pattern inside the English sentence', () => {
    const newsCards = Array.from(newsDoc.querySelectorAll('.rmdt-card[data-step="keyword"]'));
    const marks = [];
    newsCards.forEach((card) => {
      Array.from(card.querySelectorAll('.rmdt-hl')).forEach((mark) => marks.push(mark.textContent));
    });
    if (marks.length !== 10) throw new Error('highlights: ' + marks.length);
    if (marks[0] !== 'held rates steady') throw new Error('first highlight: ' + marks[0]);
    if (marks[1] !== 'holding prices steady') throw new Error('second highlight: ' + marks[1]);
    marks.forEach((mark, index) => {
      const word = NEWS_KEYWORDS[Math.floor(index / 2)];
      const expected = word.drills[index % 2].highlight;
      if (mark !== expected) throw new Error('highlight ' + index + ': ' + mark + ' != ' + expected);
    });
  });

  check('the news card keeps the closing CTA and its live links', () => {
    const cta = newsDoc.querySelector('.rmdt-cta');
    if (!cta) throw new Error('no CTA');
    if (cta.querySelector('.rmdt-cta-btn').getAttribute('href') !== 'https://www.ryanmembers.com/?dailytalk=1') {
      throw new Error('CTA href');
    }
    if (cta.querySelectorAll('a').length !== 3) throw new Error('CTA links');
  });

  check('the news card does not draw the five-step cards', () => {
    if (newsDoc.querySelector('.rmdt-card[data-step="1"]')) throw new Error('unexpected step 1');
    if (newsDoc.querySelector('.rmdt-snack')) throw new Error('unexpected snack block');
  });
  check('a news card gets a keyword warm-up and two review parts, no AAA reorder', () => {
    const warm = newsDoc.querySelector('#rmdt-root .rmdt-warmup');
    if (!warm) throw new Error('no warm-up');
    if (warm.querySelector('.rmdt-warmup-topic').textContent.trim() !== '금리를 동결하다') throw new Error('prompt: ' + warm.textContent);
    if (texts(warm, '.rmdt-option').indexOf('hold rates steady') === -1) throw new Error('answer missing');
    const quiz = newsDoc.querySelector('#rmdt-root .rmdt-card[data-quiz="review"]');
    if (texts(quiz, '.rmdt-part-title').join('|') !== '단어 뜻|빈칸 채우기') throw new Error('parts: ' + texts(quiz, '.rmdt-part-title').join('|'));
    const words = texts(quiz.querySelector('[data-part="words"]'), '.rmdt-q-prompt');
    if (words.length !== 3) throw new Error('three of five keywords expected: ' + words.join('|'));
    const answers = words.map((word) => quiz.querySelector('[data-part="blank"] .rmdt-q-hint'));
    if (!answers.length) throw new Error('no blank rows');
  });
  newsPage.window.close();

  // --- articles published before 2026-11-20 -------------------------------
  const legacy = renderPage(LEGACY_ITEM, '[Small Talk] 쌀쌀한 엘리베이터 인사');
  await wait(600);
  const legacyDoc = legacy.window.document;
  check('an older four-step article still renders its four cards and the CTA', () => {
    const cards = Array.from(legacyDoc.querySelectorAll('.rmdt-card[data-step]'));
    if (cards.map((card) => card.dataset.step).join(',') !== '1,2,3,4') throw new Error('steps: ' + cards.map((c) => c.dataset.step).join(','));
    const names = cards.map((card) => card.querySelector('.rmdt-name').textContent.trim()).join('|');
    if (names !== 'KEY CHUNKS|WORD ORDER|AAA|MODEL & YOUR TURN') throw new Error('names: ' + names);
    if (!legacyDoc.querySelector('.rmdt-card[data-step="3"] .rmdt-stage-en')) throw new Error('no stage text');
    if (!legacyDoc.querySelector('.rmdt-cta')) throw new Error('no CTA');
  });
  legacy.window.close();

  // --- an article with no STEP headings ------------------------------------
  const plainDom = new JSDOM(
    '<!doctype html><html><body><h1>[Small Talk] 옛 기사</h1>' +
    '<div class="wixui-rich-content-viewer"><p>예전 글 본문입니다.</p><p>STEP 없이 그냥 문단만 있습니다.</p></div></body></html>',
    { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://www.ryanmembers.com/rm-magazine/old', virtualConsole: new VirtualConsole() }
  );
  plainDom.window.eval(RENDERER);
  await wait(600);
  check('leaves an article without STEP headings exactly as the CMS sent it', () => {
    const plainDoc = plainDom.window.document;
    if (plainDoc.getElementById('rmdt-root')) throw new Error('unexpected article');
    const viewer = plainDoc.querySelector('[class*="wixui-rich-content-viewer"]');
    if (plainDom.window.getComputedStyle(viewer).display === 'none') throw new Error('viewer was hidden');
  });
  plainDom.window.close();

  // --- 2026-12-06: three-line intro + hero illustration ---------------------
  const THREE_LINE_ITEM = Object.assign({}, FIVE_STEP_ITEM, {
    contentId: 'SMALL_TALK-20261207-neukkot',
    sendDate: '2026-12-07',
    topicEn: 'Neukkot · Good Vibe Cafe',
    snackEn: '"Neukkot" is short for "neukkim jotda" — "the feeling is good."\nKoreans use it for places, clothes and photos that simply feel nice.\nWhat is your favorite cafe in your neighborhood?',
    snackKo: '느좋은 "느낌 좋다"를 줄인 말이에요.\n카페, 옷, 사진처럼 그냥 기분이 좋은 것에 써요.\n우리 동네에서 제일 좋아하는 카페는 어디예요?',
    heroImageUrl: 'https://cdn.jsdelivr.net/gh/batlifer-cmyk/ryan-members-app@abc1234/daily-talk/hero/small-talk-2026-12-07-neukkot.jpg'
  });
  const threeLine = renderPage(THREE_LINE_ITEM, '[Small Talk] 느좋 · 분위기 좋은 카페');
  await wait(600);
  const tlDoc = threeLine.window.document;

  check('the illustration becomes a hero picture, not a line of text', () => {
    const image = tlDoc.querySelector('.rmdt-hero-img');
    if (!image) throw new Error('no hero image');
    if (image.getAttribute('src') !== THREE_LINE_ITEM.heroImageUrl) throw new Error('src: ' + image.getAttribute('src'));
    if (!/Neukkot/.test(image.getAttribute('alt') || '')) throw new Error('alt: ' + image.getAttribute('alt'));
    const articleText = tlDoc.getElementById('rmdt-root').textContent;
    if (articleText.indexOf('cdn.jsdelivr.net') !== -1) throw new Error('the address is printed as text');
  });

  check('the hero picture sits under the intro and the warm-up, before STEP 1', () => {
    const hero = tlDoc.querySelector('.rmdt-hero');
    const order = Array.from(hero.children).map((el) => el.className);
    // 2026-12-13: the warm-up question stands between the three-line intro and
    // the illustration, so the reader answers one word before the lesson.
    if (order.join('|') !== 'rmdt-kicker|rmdt-title-en|rmdt-snack|rmdt-warmup|rmdt-hero-figure') throw new Error('hero order: ' + order.join('|'));
    if (hero.nextElementSibling !== tlDoc.querySelector('.rmdt-card[data-step="1"]')) throw new Error('hero is not followed by STEP 1');
  });

  check('the three-line intro keeps one thought per line in both languages', () => {
    const en = tlDoc.querySelector('.rmdt-snack-en').textContent.trim();
    const ko = tlDoc.querySelector('.rmdt-snack-ko').textContent.trim();
    if (en.split('\n').length !== 3) throw new Error('en lines: ' + en.split('\n').length);
    if (ko.split('\n').length !== 3) throw new Error('ko lines: ' + ko.split('\n').length);
    if (en.split('\n')[2] !== 'What is your favorite cafe in your neighborhood?') throw new Error('en line 3: ' + en.split('\n')[2]);
  });
  threeLine.window.close();

  // --- a card without an illustration keeps the old hero ---------------------
  const noHero = renderPage(FIVE_STEP_ITEM, '[Small Talk] 따뜻한 커피 아침');
  await wait(600);
  check('a card without an illustration draws no picture and no empty figure', () => {
    const d = noHero.window.document;
    if (d.querySelector('.rmdt-hero-img')) throw new Error('unexpected hero image');
    if (d.querySelector('.rmdt-hero-figure')) throw new Error('unexpected empty figure');
  });
  noHero.window.close();

  // --- 2026-12-30: AAA dialogue audio card ---------------------------------
  const AUDIO_SLUG = 'small-talk-2026-12-29-resolution-vs-first-sunrise';
  const AUDIO_BASE = 'https://cdn.jsdelivr.net/gh/batlifer-cmyk/ryan-members-app@claude/daily-talk-go-live/daily-talk/audio/' + AUDIO_SLUG;
  const AUDIO_SCRIPT = 'Mike: Do you make a New Year\'s resolution?\n' +
    'Emma: <laugh> I make one every year. <short pause> This year I\'m going to the beach. How do you usually ring in the new year?\n' +
    'Mike: Oh, nice! I usually just stay up for the countdown.\n';
  const audioItem = Object.assign({}, FIVE_STEP_ITEM, {
    contentId: 'SMALL_TALK-20261229-resolution-vs-first-sunrise',
    sendDate: '2026-12-29'
  });
  const okAudioFetch = (url, init) => {
    if (url === AUDIO_BASE + '.mp3' && init && init.method === 'HEAD') return Promise.resolve({ ok: true, status: 200 });
    if (url === AUDIO_BASE + '.txt') return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(AUDIO_SCRIPT) });
    return Promise.resolve({ ok: false, status: 404 });
  };
  const audioPage = renderPage(audioItem, '[Small Talk] 새해 결심 vs 해돋이', {
    url: 'https://www.ryanmembers.com/rm-magazine/' + AUDIO_SLUG,
    fetch: okAudioFetch,
    beforeScript: (win) => {
      win.HTMLMediaElement.prototype.play = function () { this.dispatchEvent(new win.Event('play')); return Promise.resolve(); };
      win.HTMLMediaElement.prototype.pause = function () { this.dispatchEvent(new win.Event('pause')); };
    }
  });
  await wait(600);
  const audioDoc = audioPage.window.document;

  check('the recording is heard twice: LISTEN 1 right above STEP 1 and LISTEN 2 right under AAA', () => {
    const root = audioDoc.getElementById('rmdt-root');
    const first = root.querySelector('.rmdt-card.is-audio[data-audio="first"]');
    const again = root.querySelector('.rmdt-card.is-audio[data-audio="second"]');
    const hero = root.querySelector('.rmdt-hero');
    const step1 = root.querySelector('.rmdt-card[data-step="1"]');
    const aaa = root.querySelector('.rmdt-card[data-step="3"].is-aaa');
    if (!first || !again) throw new Error('missing one of the two listening cards');
    if (first.previousElementSibling !== hero) throw new Error('LISTEN 1 is not right under the hero');
    if (first.nextElementSibling !== step1) throw new Error('LISTEN 1 is not right above STEP 1');
    if (again.previousElementSibling !== aaa) throw new Error('LISTEN 2 is not right under the AAA card');
    if (first.querySelector('.rmdt-step').textContent.trim() !== 'LISTEN 1') throw new Error('first badge');
    if (first.querySelector('.rmdt-name').textContent.trim() !== '🎧 먼저 들어보기') throw new Error('first title');
    if (first.querySelector('.rmdt-sub').textContent.trim() !== '무슨 이야기일까요? 자막 없이 먼저 가볍게 들어 보세요') throw new Error('first sub');
    if (again.querySelector('.rmdt-step').textContent.trim() !== 'LISTEN 2') throw new Error('second badge');
    if (again.querySelector('.rmdt-name').textContent.trim() !== '🎧 다시 들어보기 (AAA)') throw new Error('second title');
    if (again.querySelector('.rmdt-sub').textContent.trim() !== '방금 본 문장이 다 들리나요? 대본을 열어 따라 말해 보세요') throw new Error('second sub');
    const mp3s = Array.from(root.querySelectorAll('.rmdt-audio-el')).map((el) => el.getAttribute('src'));
    if (mp3s.length !== 2 || mp3s[0] !== AUDIO_BASE + '.mp3' || mp3s[1] !== AUDIO_BASE + '.mp3') throw new Error('sources: ' + mp3s.join('|'));
  });

  check('both listening cards start with the speaker script folded and have speed buttons', () => {
    const root = audioDoc.getElementById('rmdt-root');
    Array.from(root.querySelectorAll('.rmdt-card.is-audio')).forEach((card) => {
      const panel = card.querySelector('.rmdt-audio-script');
      const button = card.querySelector('.rmdt-audio-script-btn');
      if (!panel.hidden) throw new Error('script panel is open by default');
      if (button.getAttribute('aria-expanded') !== 'false') throw new Error('aria-expanded default');
      if (!card.querySelector('.rmdt-audio-range')) throw new Error('no progress bar');
      if (!card.querySelector('.rmdt-audio-speed[data-rate="0.8"]') || !card.querySelector('.rmdt-audio-speed[data-rate="1"]')) throw new Error('no speed buttons');
    });
  });

  check('the audio player toggles play, speed and the speaker script', () => {
    const card = audioDoc.querySelector('#rmdt-root .rmdt-card[data-audio="second"]');
    const play = card.querySelector('.rmdt-audio-play');
    play.click();
    if (play.textContent.indexOf('일시정지') === -1) throw new Error('play did not switch to pause: ' + play.textContent);
    const slow = card.querySelector('.rmdt-audio-speed[data-rate="0.8"]');
    slow.click();
    if (slow.getAttribute('aria-pressed') !== 'true') throw new Error('0.8x not selected');
    if (card.querySelector('.rmdt-audio-el').playbackRate !== 0.8) throw new Error('playbackRate: ' + card.querySelector('.rmdt-audio-el').playbackRate);
    if (card.querySelector('.rmdt-audio-speed[data-rate="1"]').getAttribute('aria-pressed') !== 'false') throw new Error('1.0x still selected');
  });

  check('starting one listening card pauses the other', () => {
    const first = audioDoc.querySelector('#rmdt-root .rmdt-card[data-audio="first"]');
    const again = audioDoc.querySelector('#rmdt-root .rmdt-card[data-audio="second"]');
    if (!again.classList.contains('is-playing')) throw new Error('second was not playing before the check');
    first.querySelector('.rmdt-audio-play').click();
    if (!first.classList.contains('is-playing')) throw new Error('first did not start playing');
    if (again.classList.contains('is-playing')) throw new Error('second kept playing after the first started');
    again.querySelector('.rmdt-audio-play').click();
    if (!again.classList.contains('is-playing')) throw new Error('second did not start playing');
    if (first.classList.contains('is-playing')) throw new Error('first kept playing after the second started');
  });

  const scriptButton = audioDoc.querySelector('#rmdt-root .rmdt-card[data-audio="second"] .rmdt-audio-script-btn');
  scriptButton.click();
  await wait(50);
  check('화자 대본 보기 opens the speaker script without stage marks', () => {
    const card = audioDoc.querySelector('#rmdt-root .rmdt-card[data-audio="second"]');
    const panel = card.querySelector('.rmdt-audio-script');
    if (panel.hidden) throw new Error('script panel still hidden');
    if (scriptButton.getAttribute('aria-expanded') !== 'true') throw new Error('aria-expanded');
    if (scriptButton.textContent !== '화자 대본 접기') throw new Error('button: ' + scriptButton.textContent);
    const lines = panel.querySelectorAll('.rmdt-audio-line');
    if (lines.length !== 3) throw new Error('lines: ' + lines.length);
    const text = panel.textContent;
    if (text.indexOf('<laugh>') !== -1 || text.indexOf('<short pause>') !== -1) throw new Error('stage marks shown');
    if (lines[1].getAttribute('data-who') !== 'emma') throw new Error('speaker: ' + lines[1].getAttribute('data-who'));
    scriptButton.click();
    if (!panel.hidden) throw new Error('script did not close');
  });

  const firstScriptButton = audioDoc.querySelector('#rmdt-root .rmdt-card[data-audio="first"] .rmdt-audio-script-btn');
  firstScriptButton.click();
  await wait(50);
  check('the LISTEN 1 card also opens its speaker script on demand', () => {
    const card = audioDoc.querySelector('#rmdt-root .rmdt-card[data-audio="first"]');
    const panel = card.querySelector('.rmdt-audio-script');
    if (panel.hidden) throw new Error('script panel still hidden');
    if (panel.querySelectorAll('.rmdt-audio-line').length !== 3) throw new Error('lines: ' + panel.querySelectorAll('.rmdt-audio-line').length);
    firstScriptButton.click();
    if (!panel.hidden) throw new Error('script did not close');
  });
  audioPage.window.close();

  const noAudio = renderPage(audioItem, '[Small Talk] 새해 결심 vs 해돋이', {
    url: 'https://www.ryanmembers.com/rm-magazine/' + AUDIO_SLUG,
    fetch: () => Promise.resolve({ ok: false, status: 404 })
  });
  await wait(600);
  check('a small talk without a recording draws neither listening card', () => {
    const d = noAudio.window.document;
    if (d.querySelector('.rmdt-card.is-audio') || d.querySelector('[data-audio]')) throw new Error('unexpected audio card');
  });
  noAudio.window.close();

  const houseAudio = renderPage(BUSINESS_MESSAGE_HOUSE_ITEM, '[Business Talk] 하루 더 필요한 상황', {
    url: 'https://www.ryanmembers.com/rm-magazine/' + AUDIO_SLUG,
    fetch: okAudioFetch
  });
  await wait(600);
  check('a Message House business card draws no audio card even on a small-talk slug', () => {
    const d = houseAudio.window.document;
    if (d.querySelector('.rmdt-card.is-audio') || d.querySelector('[data-audio]')) throw new Error('unexpected audio card');
  });
  houseAudio.window.close();

  const failed = results.filter((row) => row[0] === 'FAIL');
  results.forEach((row) => console.log(row[0] + '  ' + row[1]));
  console.log('\n' + (results.length - failed.length) + ' passed, ' + failed.length + ' failed');
  process.exit(failed.length ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
