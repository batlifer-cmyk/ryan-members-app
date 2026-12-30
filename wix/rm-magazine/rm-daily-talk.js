/**
 * Ryan Daily Talk — /rm-magazine/{slug} article renderer.
 *
 * The CMS field `contentRich` arrives as plain Wix rich text (h2 / h3 / p in a
 * fixed order). This script reads that text back into the Ryan Members lesson
 * steps and rebuilds it as spaced, labelled cards. It only hides the original
 * text after the card version rendered, so a parse failure leaves the page
 * exactly as the CMS sent it.
 *
 * Two lesson shapes live on the site right now:
 *   - five steps (2026-11-20 onward): KEY WORDS -> KOREAN SENTENCES ->
 *     ENGLISH WORD ORDER (누가 / 한다 / 무엇을 / 어디서 / 언제 chips) ->
 *     ENGLISH SENTENCES -> step 5, which is AAA IN ACTION (Answer / Add / Ask)
 *     for small talk,
 *   - a business news card (2026-11-21 onward): TODAY'S BUSINESS NEWS (one
 *     English headline, 3-4 Korean lines, source and date) then five
 *     KEYWORD cards, each with its meaning, how the news used it and two
 *     pattern drills (English + Korean + the highlighted pattern),
 *   - four steps (articles published before 2026-11-20): KEY CHUNKS ->
 *     WORD ORDER -> AAA / MESSAGE HOUSE -> MODEL & YOUR TURN.
 * Whichever the text carries is what gets drawn; nothing is guessed.
 *
 * Also hidden here: the contentId / slug lines the template prints under the
 * title. Added to the article: bottom padding so the floating price calculator
 * never covers the last lines, and four cards under the last step card, in
 * this order: the past Daily Talk articles (read from the site's magazine
 * sitemap), the academy's 1:1 class page, the psychologist-style placement
 * test (/rmtailor-psy), and the free sign-up / track change card. The reader
 * arriving from the morning Kakao link already receives the card, so the class
 * offer leads and the sign-up card stays the smaller one.
 */
(function () {
  'use strict';
  if (window.__rmdtBooted) return;
  window.__rmdtBooted = true;

  var ROOT_SEL = '[class*="wixui-rich-content-viewer"]';
  var HERO_KICKER = 'Ryan Daily Talk';
  var HANGUL = /[\uAC00-\uD7A3]/;
  var ID_LINE = /^(SMALL_TALK|BUSINESS)-\d{8}-[a-z0-9-]+$/i;
  var SLUG_LINE = /^(small-talk|business-talk)-\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/i;
  // The card's illustration (2026-12-06) travels as its own address line at the
  // top of contentRich; it becomes the hero picture, never a line of text.
  var IMAGE_LINE = /^https?:\/\/\S+\.(?:png|jpe?g|webp|gif)(?:\?\S*)?$/i;

  // STEP n: the label printed in the head, and the Korean line under it.
  // Used as-is by the business Message House five-step card (below).
  var STEP_INFO = {
    1: { name: 'KEY WORDS', ko: '오늘의 단어 3개' },
    2: { name: 'KOREAN SENTENCES', ko: '그 단어로 만든 한국어 문장' },
    3: { name: 'ENGLISH WORD ORDER', ko: '영어 어순으로 재정렬' },
    4: { name: 'ENGLISH SENTENCES', ko: '통번역한 영어 문장' },
    5: { name: 'AAA IN ACTION', ko: '실제 대화 3문장' }
  };
  // 2026-12-30: the small-talk five-step article now reads as three steps —
  // STEP 1 KEY WORDS → STEP 2 SENTENCE BUILDER (each block shows the
  // word-order Korean chips always visible, with the English sentence right
  // below them) → STEP 3 AAA IN ACTION. The old STEP 2 KOREAN SENTENCES /
  // STEP 3 ENGLISH WORD ORDER / STEP 4 ENGLISH SENTENCES cards are no longer
  // drawn for small talk; the business Message House card keeps the five-step
  // shape and its STEP_INFO labels.
  var BUILDER_INFO = { name: 'SENTENCE BUILDER', ko: '한국어 문장 → 바로 아래 영어 문장' };
  var AAA_INFO = { name: 'AAA IN ACTION', ko: '실제 대화 3문장' };
  // STEP 5 for a business card: the same card slot, a different structure.
  var MESSAGE_HOUSE_INFO = { name: 'MESSAGE HOUSE', ko: '결론 → 근거 → 디테일' };
  // The business news card (2026-11-21 onward).
  var NEWS_INFO = { name: 'TODAY\'S BUSINESS NEWS', ko: '오늘의 경제·비즈니스 뉴스' };
  // The LEVEL UP section (2026-11-30 onward): the same topic said longer, at
  // an upper level. Only days that carry it show the card.
  var CONTENT_LEVEL_UP = {
    name: 'LEVEL UP',
    sub: '중급 · 오픽 답변형',
    pointsLabel: '핵심 표현 & 문법 포인트'
  };
  var KEYWORD_SUB = '표현 + 드릴 2문장';
  var MARKS = '①②③④';
  var ROLE_LABELS = { '누가': '누가', '한다': '한다', '무엇을': '무엇을', '어디서': '어디서', '언제': '언제', '어떻게': '어떻게', '조동사': '조동사' };
  var CTA_LINKS = {
    signup: 'https://www.ryanmembers.com/?dailytalk=1',
    kakao: 'https://pf.kakao.com/_xkFxexfX/friend'
  };
  // The footer navigation under the lesson: past Daily Talk articles and the
  // academy's class-information page. Both are pages that already exist; the
  // archive list is read from the site's own sitemap so it never needs editing.
  var NAV = {
    sitemap: '/sitemap.xml',
    listUrl: 'https://www.ryanmembers.com/rm-magazine',
    articleBase: 'https://www.ryanmembers.com/rm-magazine/',
    classUrl: 'https://www.ryanmembers.com',
    tailorUrl: 'https://www.ryanmembers.com/rmtailor-psy',
    limit: 3
  };
  // The AAA dialogue recording (2026-12-30): one mp3 per small-talk day at
  // daily-talk/audio/{slug}.mp3, with its speaker script beside it as a .txt.
  // The page script itself stays pinned to a commit, while the recording is
  // read from the branch so a new morning's file appears without moving the
  // snippet SHA. A day without the file simply draws no player.
  var AUDIO = {
    base: 'https://cdn.jsdelivr.net/gh/batlifer-cmyk/ryan-members-app@claude/daily-talk-go-live/daily-talk/audio/',
    slug: /^small-talk-\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/i,
    rates: [0.8, 1.0]
  };
  var audioProbe = {};
  // The same recording is heard twice on a small-talk day (2026-12-30): first
  // blind, right under the hero picture and above STEP 1 (LISTEN 1), then
  // again under the AAA card while shadowing (LISTEN 2). Both cards share the
  // one HEAD probe below, and starting one pauses the other.
  var LISTEN_VARIANTS = {
    first: {
      step: 'LISTEN 1',
      name: '🎧 먼저 들어보기',
      sub: '무슨 이야기일까요? 자막 없이 먼저 가볍게 들어 보세요',
      cardClass: 'is-listen-first',
      play: '대화 먼저 듣기',
      pause: '대화 먼저 듣기 일시정지'
    },
    second: {
      step: 'LISTEN 2',
      name: '🎧 다시 들어보기 (AAA)',
      sub: '방금 본 문장이 다 들리나요? 대본을 열어 따라 말해 보세요',
      cardClass: 'is-listen-again',
      play: '대화 다시 듣기',
      pause: '대화 다시 듣기 일시정지'
    }
  };

  var STAGE_LABELS = {
    'Answer': '한 문장으로 먼저 답하기',
    'Add': '이유나 정보를 한두 문장 더하기',
    'Ask back': '상대에게 되묻기',
    'Conclusion': '핵심 결론부터 말하기',
    'Reason': '근거 기둥 세우기',
    'Detail': '구체적인 디테일 붙이기',
    'Suggestion': '다음 행동 제안하기'
  };
  var AAA_HINTS = {
    'Answer': '한 문장으로 먼저 답하기',
    'Add': '이유나 디테일을 한 문장 더하기',
    'Ask': '상대에게 되묻기',
    'Conclusion': '핵심 결론부터 말하기',
    'Reason': '근거 기둥 세우기',
    'Detail': '구체적인 디테일 붙이기',
    'Suggestion': '다음 행동 제안하기'
  };
  var MESSAGE_HOUSE_LABELS = ['Conclusion', 'Reason', 'Detail', 'Suggestion'];

  function clean(value) {
    return String(value == null ? '' : value)
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function nodeText(el) {
    // Wix renders the CMS line breaks as real newlines inside one <span>, and
    // its rich text keeps white-space: pre-wrap, so innerText carries them.
    // Should a template ever drop pre-wrap, textContent still has the newline:
    // prefer it then, or "warm coffee / 따뜻한 커피" would read as one line.
    var rendered = clean(el.innerText || '');
    var raw = clean(el.textContent || '');
    if (raw.indexOf('\n') !== -1 && rendered.indexOf('\n') === -1) return raw;
    return rendered || raw;
  }

  function textLines(text) {
    return clean(text).split('\n').map(function (line) { return line.trim(); }).filter(Boolean);
  }

  function make(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }

  function hasHangul(text) { return HANGUL.test(String(text || '')); }

  function isImageLine(text) { return IMAGE_LINE.test(clean(text)); }

  /** Every leaf text node of the rich content, in document order. */
  function collectNodes(root) {
    var found = root.querySelectorAll('h2,h3,h4,p');
    var out = [];
    for (var i = 0; i < found.length; i += 1) {
      var el = found[i];
      if (el.querySelector('h2,h3,h4,p')) continue;
      var text = nodeText(el);
      if (!text) continue;
      out.push({ tag: el.tagName.toLowerCase(), text: text, lines: textLines(text) });
    }
    return out;
  }

  function splitSections(nodes) {
    var sections = [];
    var current = { kind: 'hero', step: 0, index: 0, title: '', nodes: [] };
    nodes.forEach(function (node) {
      var head = (node.tag === 'h3' || node.tag === 'h2') ? headingKind(node.text) : null;
      if (head) {
        sections.push(current);
        current = { kind: head.kind, step: head.step, index: head.index || 0, title: node.text, nodes: [] };
      } else {
        current.nodes.push(node);
      }
    });
    sections.push(current);
    return sections;
  }

  /**
   * What a heading starts: a STEP card, the business news briefing, one
   * KEYWORD card, or the optional LEVEL UP section under STEP 5. Any other
   * heading keeps the paragraph in its section.
   */
  function headingKind(text) {
    var value = String(text || '');
    var step = /^STEP\s*([1-6])\b/i.exec(value);
    if (step) return { kind: 'step', step: Number(step[1]) };
    if (/^LEVEL\s*UP\b/i.test(value)) return { kind: 'levelup', step: 0 };
    if (/^TODAY'?S\s+(?:BUSINESS\s+)?NEWS\b/i.test(value)) return { kind: 'news', step: 0 };
    var keyword = /^KEYWORD\s*([1-9])\b/i.exec(value);
    if (keyword) return { kind: 'keyword', step: 0, index: Number(keyword[1]) };
    return null;
  }

  /** "[Small Talk] 주제" -> "Small Talk". */
  function trackFromTitle() {
    var heading = document.querySelector('h1');
    var match = heading ? /^\[([^\]]+)\]/.exec(String(heading.textContent || '').trim()) : null;
    return match ? match[1] : '';
  }

  // --- section parsers (five steps) ---------------------------------------

  /** STEP 1: "<word>\n<meaning>" paragraphs; the single-line one is the lead. */
  function parseWords(nodes) {
    var lead = '';
    var words = [];
    nodes.forEach(function (node) {
      if (node.lines.length >= 2) {
        words.push({ en: node.lines[0], ko: node.lines.slice(1).join(' ') });
      } else if (!lead) {
        lead = node.text;
      } else if (!hasHangul(node.text)) {
        words.push({ en: node.text, ko: '' });
      }
    });
    return { lead: lead, words: words };
  }

  /** STEP 2 and STEP 4: "① sentence" paragraphs. */
  function parseNumbered(nodes) {
    var lead = '';
    var rows = [];
    nodes.forEach(function (node) {
      var first = node.lines[0] || '';
      var marked = /^([①②③④]|\d[.)])\s*(.*)$/.exec(first);
      if (marked) {
        rows.push({
          index: MARKS.indexOf(marked[1]) >= 0 ? MARKS.indexOf(marked[1]) : Number(String(marked[1]).replace(/\D/g, '')) - 1,
          text: marked[2].trim()
        });
        return;
      }
      if (!lead) lead = node.text;
    });
    return { lead: lead, rows: rows };
  }

  /** STEP 3: "① 누가: 나는 / 한다: 마셨다 / …" — one row of role chips. */
  function parseOrder(nodes) {
    var lead = '';
    var rows = [];
    nodes.forEach(function (node) {
      var first = node.lines[0] || '';
      var marked = /^([①②③④]|\d[.)])\s*(.*)$/.exec(first);
      if (!marked) {
        if (!lead) lead = node.text;
        return;
      }
      var index = MARKS.indexOf(marked[1]) >= 0 ? MARKS.indexOf(marked[1]) : Number(String(marked[1]).replace(/\D/g, '')) - 1;
      var pieces = marked[2].split(/\s*\/\s*/).map(function (part) {
        var piece = /^(누가|한다|무엇을|어디서|언제|어떻게)\s*[:：]\s*(.+)$/.exec(part.trim());
        if (piece) return { role: piece[1], text: piece[2].trim() };
        return { role: '', text: part.trim() };
      }).filter(function (piece) { return piece.text; });
      if (pieces.length) rows.push({ index: index, pieces: pieces });
    });
    return { lead: lead, rows: rows };
  }

  /**
   * STEP 5: "Answer — hint\n<en>\n<ko>" paragraphs plus the picked sentence.
   * Business cards use the same paragraph shape with the Message House labels.
   */
  function parseAaa(nodes) {
    var first = { lead: '', pick: 0, steps: [], messageHouse: false };
    var current = null;
    nodes.forEach(function (node) {
      var head = node.lines[0] || '';
      var label = /^(Answer|Add|Ask(?:\s*back)?|Conclusion|Reason|Detail|Suggestion)\s*(?:[—–-]\s*(.*))?$/i.exec(head);
      if (label) {
        var name = /^ask/i.test(label[1]) ? 'Ask' : label[1].charAt(0).toUpperCase() + label[1].slice(1).toLowerCase();
        if (MESSAGE_HOUSE_LABELS.indexOf(name) !== -1) first.messageHouse = true;
        current = {
          label: name,
          hint: (label[2] || '').trim() || AAA_HINTS[name] || '',
          en: node.lines[1] || '',
          ko: node.lines.slice(2).join(' ') || ''
        };
        first.steps.push(current);
        return;
      }
      if (!first.lead) {
        first.lead = node.text;
        // The lead names the picked sentence as "문장 ①" (the step-5 line written
        // since 2026-11-20) or "① 문장" (the 2026-12-06 card), so read both.
        var picked = /문장\s*([①②③④])|([①②③④])\s*문장/.exec(node.text);
        // 1-based: the mark the lead names (① -> 1).
        if (picked) first.pick = MARKS.indexOf(picked[1] || picked[2]) + 1;
      }
    });
    return first;
  }

  // --- section parsers (four steps, published before 2026-11-20) ----------

  function parseHero(nodes) {
    var hero = { titleEn: '', titleKo: '', snackEn: '', snackKo: '', image: '' };
    var koSeen = 0;
    nodes.forEach(function (node) {
      if (node.tag === 'h2' && !hero.titleEn) { hero.titleEn = node.text; return; }
      if (node.tag !== 'p') return;
      // The illustration address line comes before the snack; keep it out of
      // both the Korean and English intro paragraphs.
      if (!hero.image && isImageLine(node.text)) { hero.image = clean(node.text); return; }
      if (hasHangul(node.text)) {
        koSeen += 1;
        if (koSeen === 1 && !hero.titleKo) hero.titleKo = node.text;
        else if (!hero.snackKo) hero.snackKo = node.text;
      } else if (!hero.snackEn) {
        hero.snackEn = node.text;
      }
    });
    return hero;
  }

  function parseChunks(nodes) {
    var lead = '';
    var chunks = [];
    nodes.forEach(function (node) {
      if (node.lines.length >= 2) {
        chunks.push({ en: node.lines[0], ko: node.lines.slice(1).join(' ') });
      } else if (!lead && node.text.length <= 120) {
        lead = node.text;
      } else if (node.text) {
        chunks.push({ en: '', ko: node.text });
      }
    });
    return { lead: lead, chunks: chunks };
  }

  function parseWordOrder(nodes) {
    var lead = '';
    var rows = [];
    var current = null;
    nodes.forEach(function (node) {
      var text = node.lines[0] || node.text;
      var marked = /^([①②③])\s*(.*)$/.exec(text);
      if (!marked) {
        if (!lead) lead = node.text;
        return;
      }
      var body = marked[2];
      var split = body.split(/\s*[—–]\s*/);
      var value = (split.length > 1 ? split.slice(1).join(' — ') : body).trim();
      var index = '①②③'.indexOf(marked[1]) + 1;
      if (index === 1 || !current) {
        current = { thought: '', order: '', en: '' };
        rows.push(current);
      }
      if (index === 1) current.thought = value;
      else if (index === 2) current.order = value;
      else current.en = value;
    });
    return { lead: lead, rows: rows };
  }

  function parseStages(nodes) {
    var lead = '';
    var stages = [];
    var current = null;
    nodes.forEach(function (node) {
      var first = node.lines[0] || '';
      var labelMatch = /^(Answer|Add|Ask back|Conclusion|Reason|Detail|Suggestion)\s*(?:[—–]\s*(.*))?$/.exec(first);
      if (labelMatch) {
        current = {
          label: labelMatch[1],
          hint: (labelMatch[2] || '').trim() || STAGE_LABELS[labelMatch[1]] || '',
          en: node.lines[1] || '',
          ko: node.lines[2] || ''
        };
        stages.push(current);
        return;
      }
      if (!current) {
        if (!lead) lead = node.text;
        return;
      }
      if (!current.en) current.en = node.text;
      else if (!current.ko) current.ko = node.text;
    });
    return { lead: lead, stages: stages };
  }

  function parseYourTurn(nodes) {
    var lead = '';
    var dialogueEn = [];
    var dialogueKo = [];
    var swaps = [];
    var mission = null;
    var subhead = '';
    nodes.forEach(function (node) {
      var first = node.lines[0] || '';
      if (/^오늘의\s*미션/.test(node.text)) {
        mission = {
          en: node.lines[1] || '',
          ko: node.lines.slice(2).join(' ') || ''
        };
        return;
      }
      if (/^[AB]\s*:/.test(first)) {
        if (hasHangul(node.text)) dialogueKo = node.lines;
        else dialogueEn = node.lines;
        return;
      }
      var swap = /^\d{1,2}[.)]\s*/.test(first);
      if (swap) {
        swaps.push({
          en: first.replace(/^\d{1,2}[.)]\s*/, ''),
          ko: node.lines.slice(1).join(' ')
        });
        return;
      }
      if (/바꿔\s*말하기/.test(node.text)) { subhead = node.text; return; }
      if (!lead) lead = node.text;
    });
    return { lead: lead, dialogueEn: dialogueEn, dialogueKo: dialogueKo, swaps: swaps, mission: mission, subhead: subhead };
  }

  // --- renderers -----------------------------------------------------------

  function renderHero(hero, warmup) {
    var box = make('div', 'rmdt-hero');
    box.appendChild(make('span', 'rmdt-kicker', HERO_KICKER));
    if (hero.titleEn) box.appendChild(make('h2', 'rmdt-title-en', hero.titleEn));
    // The page h1 already prints the Korean topic, so the hero repeats only
    // the English title and keeps the Korean line for pages without an h1.
    if (hero.titleKo && !document.querySelector('h1')) box.appendChild(make('p', 'rmdt-title-ko', hero.titleKo));
    if (hero.snackEn || hero.snackKo) {
      var snack = make('div', 'rmdt-snack');
      if (hero.snackEn) snack.appendChild(make('p', 'rmdt-snack-en', hero.snackEn));
      if (hero.snackKo) snack.appendChild(make('p', 'rmdt-snack-ko', hero.snackKo));
      box.appendChild(snack);
    }
    // The warm-up question sits under the intro and above the picture, so the
    // reader meets one word before the lesson and the illustration still opens
    // STEP 1 (2026-12-13).
    if (warmup) box.appendChild(warmup);
    // The illustration closes the hero: the three-line intro is what the reader
    // came for, so the picture sits under it and leads into STEP 1.
    if (hero.image) {
      var figure = make('figure', 'rmdt-hero-figure');
      var picture = make('img', 'rmdt-hero-img');
      picture.setAttribute('src', hero.image);
      picture.setAttribute('alt', hero.titleEn ? hero.titleEn + ' — 오늘의 데일리톡 그림' : '오늘의 데일리톡 그림');
      picture.setAttribute('decoding', 'async');
      figure.appendChild(picture);
      box.appendChild(figure);
    }
    return box;
  }

  function renderCard(step, lead, info) {
    var meta = info || STEP_INFO[step] || { name: '', ko: '' };
    var card = make('section', 'rmdt-card');
    card.setAttribute('data-step', String(step));
    var head = make('div', 'rmdt-head');
    head.appendChild(make('span', 'rmdt-step', 'STEP ' + step));
    var names = make('div', 'rmdt-names');
    names.appendChild(make('h3', 'rmdt-name', meta.name));
    if (meta.ko) names.appendChild(make('span', 'rmdt-sub', meta.ko));
    head.appendChild(names);
    card.appendChild(head);
    if (lead) card.appendChild(make('p', 'rmdt-lead', lead));
    return card;
  }

  /** "STEP 2 · WORD ORDER" -> "WORD ORDER" (legacy titles). */
  function sectionName(title, fallback) {
    var parts = String(title || '').split('·');
    var name = parts.length > 1 ? parts.slice(1).join('·').trim() : String(title || '').trim();
    return (name || fallback).toUpperCase();
  }

  function markBadge(index) {
    return make('span', 'rmdt-mark', MARKS.charAt(index) || String(index + 1));
  }

  /** STEP 1 — three words, each with its Korean meaning. */
  function renderWords(data) {
    if (!data.words.length) return null;
    var card = renderCard(1, data.lead);
    var list = make('ul', 'rmdt-words');
    data.words.forEach(function (word, index) {
      var item = make('li', 'rmdt-word');
      item.appendChild(make('span', 'rmdt-word-num', String(index + 1)));
      var body = make('div', 'rmdt-word-body');
      body.appendChild(make('span', 'rmdt-word-en', word.en));
      if (word.ko) body.appendChild(make('span', 'rmdt-word-ko', word.ko));
      item.appendChild(body);
      list.appendChild(item);
    });
    card.appendChild(list);
    return card;
  }

  /** STEP 2 / STEP 4 — numbered sentences, aligned by the same mark. */
  function renderSentences(data, step, rowClass, textClass) {
    if (!data.rows.length) return null;
    var card = renderCard(step, data.lead);
    var list = make('ol', rowClass);
    data.rows.forEach(function (row) {
      var item = make('li', rowClass + '-row');
      item.appendChild(markBadge(row.index >= 0 ? row.index : list.children.length));
      item.appendChild(make('span', textClass, row.text));
      list.appendChild(item);
    });
    card.appendChild(list);
    return card;
  }

  // For a WH-question, which piece carries the question word (의문사) that
  // English puts first: the role to look for and the Korean word forms it can
  // take. who/whose prefer a 누구 text over the plain 누가 subject.
  var WH_CHIP_RULES = {
    what: { role: '무엇을', text: /(뭐|무엇|무슨|어느|몇|얼마)/ },
    which: { role: '무엇을', text: /(어느|뭐|무엇|무슨|몇)/ },
    how: { role: '어떻게', text: /(어떻게|뭐|무슨|얼마)/ },
    where: { role: '어디서', text: /(어디)/ },
    when: { role: '언제', text: /(언제)/ },
    why: { role: '어떻게', text: /(왜)/ },
    who: { role: '누가', text: /(누구|누가|뉘)/, textFirst: true },
    whom: { role: '누가', text: /(누구|누가|뉘)/, textFirst: true },
    whose: { role: '누가', text: /(누구|누가|뉘)/, textFirst: true }
  };
  var WH_WORD = /^(what|where|when|why|who|whom|whose|which|how)(?:'s|'re)?$/;
  var DO_AUX = /^(do|does|did|don't|doesn't|didn't)$/;
  var BE_AUX = /^(am|is|are|was|were|isn't|aren't|wasn't|weren't)$/;
  var MODAL_AUX = /^(have|has|had|haven't|hasn't|hadn't|can|could|will|would|shall|should|may|might|must|can't|couldn't|won't|wouldn't|shouldn't|ought)$/;

  function isQuestionSentence(korean, english) {
    return /[?？]\s*$/.test(String(english || '').trim()) || /[?？]\s*$/.test(String(korean || '').trim());
  }

  function questionTokens(english) {
    return String(english || '').trim()
      .replace(/[\u201c\u201d\u2018\u2019"()\[\]]/g, ' ')
      .replace(/[?!.,;:]+\s*$/g, '')
      .split(/\s+/)
      .map(function (word) { return word.toLowerCase().replace(/^[^a-z0-9']+/, '').replace(/[^a-z0-9']+$/, ''); })
      .filter(Boolean);
  }

  /**
   * How English builds the question (2026-12-30 06:10). Korean lumps do/does/did,
   * be and modal verbs into one 한다 chip, so the English word itself tells us
   * where the subject goes:
   *   - do family (do/does/did): the main verb is the bare verb, so English puts
   *     the subject straight after do: "How do you ring in..." = How → do → you
   *     → ring → ...; "Does tipping make..." = Does → tipping → make → ...
   *   - be / modal / have family: the verb (한다) itself moves before the subject:
   *     "Are you..." = Are → you → ...; "Can you..." = Can → you → ...
   *   - WH word fused with be (What's / Who's) or a WH word followed by a bare
   *     verb ("What gets your energy up"): the question word is the subject, so
   *     the 누가 piece leads, then 한다.
   */
  function englishQuestionShape(english) {
    var words = questionTokens(english);
    var none = { wh: '', family: '', subjectWh: false, auxWord: '' };
    if (!words.length) return none;
    var head = words[0];
    var whMatch = WH_WORD.exec(head);
    if (whMatch) {
      var wh = whMatch[1];
      if (head.indexOf("'") !== -1) return { wh: wh, family: 'fused', subjectWh: true, auxWord: '' };
      // The operator may follow a noun phrase: "Which side do you like...",
      // "What new slang did you hear..." — look for it in the next few words.
      for (var k = 1; k < words.length && k <= 5; k += 1) {
        var next = words[k];
        if (DO_AUX.test(next)) return { wh: wh, family: 'do', subjectWh: false, auxWord: next };
        if (BE_AUX.test(next) || MODAL_AUX.test(next)) return { wh: wh, family: 'verb', subjectWh: false, auxWord: next };
      }
      // No operator: the question word itself is the subject ("What gets...", "What made...")
      return { wh: wh, family: 'subject', subjectWh: true, auxWord: '' };
    }
    if (DO_AUX.test(head)) return { wh: '', family: 'do', subjectWh: false, auxWord: head };
    if (BE_AUX.test(head) || MODAL_AUX.test(head)) return { wh: '', family: 'verb', subjectWh: false, auxWord: head };
    return none;
  }

  function findQuestionPieceIndex(pieces, wh) {
    var rule = WH_CHIP_RULES[wh];
    if (!rule) return -1;
    var i;
    if (rule.textFirst) {
      for (i = 0; i < pieces.length; i += 1) { if (rule.text.test(pieces[i].text)) return i; }
    }
    for (i = 0; i < pieces.length; i += 1) { if (pieces[i].role === rule.role) return i; }
    for (i = 0; i < pieces.length; i += 1) { if (rule.text.test(pieces[i].text)) return i; }
    return -1;
  }

  function roleIndex(pieces, role) {
    for (var i = 0; i < pieces.length; i += 1) { if (pieces[i].role === role) return i; }
    return -1;
  }

  /** Pick the named pieces first (in that order), then the rest untouched. */
  function leadPieces(pieces, firstIndices) {
    var used = {};
    var out = [];
    firstIndices.forEach(function (at) {
      if (at < 0 || at >= pieces.length || used[at]) return;
      used[at] = true;
      out.push(pieces[at]);
    });
    pieces.forEach(function (piece, at) { if (!used[at]) out.push(piece); });
    return out;
  }

  function auxChip(word) {
    return { role: '조동사', text: word };
  }

  /**
   * English question order for ③ (2026-12-30, corrected 06:10). The CMS lists a
   * question's pieces roughly as 한다 → 누가, and v2.1 put 한다 before 누가 for
   * every question — "How do you ring..." came out 어떻게 → 한다(보내요) →
   * 누가(그쪽은) → 무엇을, the wrong "How ring in you..." order. Now the English
   * question itself decides:
   *   - WH + do/does/did: 의문사 → 조동사(do/does/did) → 누가(주어) → 한다(본동사) → 나머지
   *   - WH + be/modal/have: 의문사 → 한다 → 누가 → 나머지
   *   - WH + bare verb, or What's/Who's (question word is the subject): 누가/의문사 → 한다 → 나머지
   *   - Yes/No + do/does/did: 조동사(do/does/did) → 누가 → 한다 → 나머지
   *   - Yes/No + be/modal/have: 한다 → 누가 → 나머지
   * The do/does/did chip is the one word Korean never says, so the card adds it
   * as a small 조동사 chip in the exact place English puts it. Statements are
   * never touched.
   */
  function questionOrderPieces(pieces, korean, english) {
    if (!pieces || pieces.length < 2) return pieces ? pieces.slice() : [];
    if (!isQuestionSentence(korean, english)) return pieces.slice();
    var shape = englishQuestionShape(english);
    var who = roleIndex(pieces, '누가');
    var does = roleIndex(pieces, '한다');

    if (shape.wh) {
      var qAt;
      if (shape.family === 'fused') {
        // What's / Who's: the question word is fused with be; the 누가 piece is the subject it asks about.
        qAt = who !== -1 ? who : findQuestionPieceIndex(pieces, shape.wh);
        return leadPieces(pieces, [qAt, does, who]);
      }
      if (shape.family === 'subject') {
        // "What gets your energy up..." — no do-support. If a separate question-word piece
        // exists, it leads; when the 누가 piece itself is the question word, 누가 leads.
        qAt = findQuestionPieceIndex(pieces, shape.wh);
        if (qAt !== -1 && qAt !== who) return leadPieces(pieces, [qAt, does, who]);
        return leadPieces(pieces, [who, does]);
      }
      qAt = findQuestionPieceIndex(pieces, shape.wh);
      if (shape.family === 'do') {
        var ledDoWh;
        if (qAt === -1 || qAt === who) {
          // No separate question-word piece ("What do you do..."): the 누가 piece
          // holds the question word, so just 조동사 → 누가 → 한다 → 나머지.
          ledDoWh = leadPieces(pieces, [who, does]);
          if (shape.auxWord) ledDoWh.unshift(auxChip(shape.auxWord));
          return ledDoWh;
        }
        // 의문사 → 조동사(do/does/did) → 누가(주어) → 한다(본동사) → 나머지
        ledDoWh = leadPieces(pieces, [qAt, who, does]);
        if (shape.auxWord) ledDoWh.splice(1, 0, auxChip(shape.auxWord));
        return ledDoWh;
      }
      // be / modal / have — the verb itself comes right after the question word
      return leadPieces(pieces, [qAt, does, who]);
    }

    if (shape.family === 'do') {
      var ledDo = leadPieces(pieces, [who, does]);
      if (shape.auxWord) ledDo.unshift(auxChip(shape.auxWord));
      return ledDo;
    }
    // Yes/No with be / modal / have (or an unreadable question): 한다 → 누가 → rest
    return leadPieces(pieces, [does, who]);
  }

  /** The role chips of one word-order row (STEP 2 builder, and the business Message House card). */
  function renderChips(row) {
    var chips = make('div', 'rmdt-chips');
    row.pieces.forEach(function (piece, pieceIndex) {
      // The slash travels with the chip after it, so a wrapped line never
      // ends on a dangling "/".
      var unit = make('span', 'rmdt-chip-unit');
      if (pieceIndex) unit.appendChild(make('span', 'rmdt-chip-sep', '/'));
      var chip = make('span', 'rmdt-chip');
      if (piece.role) chip.appendChild(make('span', 'rmdt-chip-role', ROLE_LABELS[piece.role] || piece.role));
      chip.appendChild(make('span', 'rmdt-chip-text', piece.text));
      unit.appendChild(chip);
      chips.appendChild(unit);
    });
    return chips;
  }

  /** STEP 3 — the Korean pieces of each sentence as role chips, in English order. */
  function renderOrder(data) {
    if (!data.rows.length) return null;
    var card = renderCard(3, data.lead);
    var list = make('div', 'rmdt-orders');
    data.rows.forEach(function (row, rowIndex) {
      var box = make('div', 'rmdt-order');
      box.appendChild(markBadge(row.index >= 0 ? row.index : rowIndex));
      box.appendChild(renderChips(row));
      list.appendChild(box);
    });
    card.appendChild(list);
    return card;
  }

  /**
   * STEP 2 — SENTENCE BUILDER (2026-12-30, updated 05:05): one block per
   * sentence. The natural Korean sentence stays as a small muted reference
   * line; right under it the English word-order Korean chips are ALWAYS
   * shown (never folded behind “어순 힌트 보기”), and the English sentence sits
   * directly below the chips — repeated for ① ② ③.
   */
  function renderBuilder(five) {
    var koreanBy = {};
    var englishBy = {};
    var orderBy = {};
    five.korean.rows.forEach(function (row) { koreanBy[row.index] = row; });
    five.english.rows.forEach(function (row) { englishBy[row.index] = row; });
    five.order.rows.forEach(function (row) { orderBy[row.index] = row; });

    var indices = [];
    function add(index) { if (indices.indexOf(index) === -1) indices.push(index); }
    five.korean.rows.forEach(function (row) { add(row.index); });
    five.english.rows.forEach(function (row) { add(row.index); });
    if (!indices.length) return null;
    indices.sort(function (left, right) { return left - right; });

    var card = renderCard(2, five.korean.lead || five.english.lead, BUILDER_INFO);
    var list = make('ol', 'rmdt-builder');

    indices.forEach(function (index) {
      var korean = koreanBy[index];
      var english = englishBy[index];
      var order = orderBy[index];
      var item = make('li', 'rmdt-builder-row');
      item.setAttribute('data-index', String(index));
      item.appendChild(markBadge(index));
      var body = make('div', 'rmdt-builder-body');
      if (korean) body.appendChild(make('p', 'rmdt-builder-ko', korean.text));
      if (order && order.pieces.length) {
        var pieces = questionOrderPieces(order.pieces, korean && korean.text, english && english.text);
        var chips = renderChips({ pieces: pieces });
        chips.classList.add('rmdt-builder-chips');
        body.appendChild(chips);
      }
      if (english) body.appendChild(make('p', 'rmdt-builder-en', english.text));
      item.appendChild(body);
      list.appendChild(item);
    });

    card.appendChild(list);
    return card;
  }

  /** STEP 5 — the picked sentence, then Answer / Add / Ask or the Message House. */
  function renderAaa(data, context, info, stepNo) {
    if (!data.steps.length) return null;
    var card = renderCard(stepNo || 5, data.lead, info || (data.messageHouse ? MESSAGE_HOUSE_INFO : STEP_INFO[5]));
    if (data.messageHouse) card.classList.add('is-message-house');
    else card.classList.add('is-aaa');
    var picked = null;
    var index = data.pick > 0 ? data.pick - 1 : -1;
    if (index >= 0 && context) {
      var koreanRow = context.korean.rows.filter(function (row) { return row.index === index; })[0];
      var englishRow = context.english.rows.filter(function (row) { return row.index === index; })[0];
      if (koreanRow || englishRow) {
        picked = make('div', 'rmdt-pick');
        picked.appendChild(make('span', 'rmdt-pick-label', '오늘 고른 문장 ' + MARKS.charAt(index)));
        if (koreanRow) picked.appendChild(make('span', 'rmdt-pick-ko', koreanRow.text));
        if (englishRow) picked.appendChild(make('span', 'rmdt-pick-en', englishRow.text));
        card.appendChild(picked);
      }
    }

    var list = make('div', 'rmdt-aaa');
    data.steps.forEach(function (step, stepIndex) {
      var block = make('div', 'rmdt-aaa-block');
      block.setAttribute('data-role', step.label.toLowerCase());
      var head = make('div', 'rmdt-aaa-head');
      head.appendChild(make('span', 'rmdt-aaa-num', String(stepIndex + 1)));
      head.appendChild(make('span', 'rmdt-aaa-badge', step.label.toUpperCase()));
      if (step.hint) head.appendChild(make('span', 'rmdt-aaa-hint', step.hint));
      block.appendChild(head);
      if (step.en) block.appendChild(make('p', 'rmdt-aaa-en', step.en));
      if (step.ko) block.appendChild(make('p', 'rmdt-aaa-ko', step.ko));
      list.appendChild(block);
    });
    card.appendChild(list);
    return card;
  }

  // --- AAA dialogue audio (2026-12-30) -------------------------------------

  function audioUrlFor(slug, ext) {
    return AUDIO.base + slug + ext;
  }

  /** Probe {slug}.mp3 once per page; only a real file earns a player. */
  function probeAudio(slug, done) {
    var entry = audioProbe[slug];
    if (entry && entry.state !== 'pending') { done(entry.state === 'yes'); return; }
    if (entry) { entry.waiters.push(done); return; }
    entry = audioProbe[slug] = { state: 'pending', waiters: [done] };
    if (typeof window.fetch !== 'function') { settleAudio(slug, false); return; }
    try {
      window.fetch(audioUrlFor(slug, '.mp3'), { method: 'HEAD', cache: 'no-store' })
        .then(function (response) { return !!(response && response.ok); })
        .catch(function () { return false; })
        .then(function (ok) { settleAudio(slug, ok); });
    } catch (error) {
      settleAudio(slug, false);
    }
  }

  function settleAudio(slug, ok) {
    var entry = audioProbe[slug];
    if (!entry) return;
    entry.state = ok ? 'yes' : 'no';
    var waiters = entry.waiters;
    entry.waiters = [];
    for (var i = 0; i < waiters.length; i += 1) {
      try { waiters[i](ok); } catch (error) { /* one page render failing must not stop the next */ }
    }
  }

  /** "0:22" — a clock label for the progress row. */
  function audioClock(seconds) {
    if (!isFinite(seconds) || seconds < 0) seconds = 0;
    var total = Math.floor(seconds);
    var minutes = Math.floor(total / 60);
    var rest = total % 60;
    return minutes + ':' + (rest < 10 ? '0' : '') + rest;
  }

  /** Speaker lines of the script file: '<name>: <words>' with stage marks removed. */
  function parseAudioScript(text) {
    var lines = [];
    String(text || '').split(/\r?\n/).forEach(function (raw) {
      var line = String(raw || '').trim();
      if (!line) return;
      var match = /^([A-Za-z][A-Za-z .'-]{0,19}):\s*(.*)$/.exec(line);
      var who = match ? match[1] : '';
      var said = String(match ? match[2] : line).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (said) lines.push({ who: who, said: said });
    });
    return lines;
  }

  /**
   * One of the two listening cards (2026-12-30): play/pause, progress, speed and
   * the speaker script (folded by default). `variantKey` is `first` (blind
   * listening above STEP 1) or `second` (shadowing under the AAA card); both
   * play the same {slug}.mp3.
   */
  function renderAudioCard(slug, variantKey) {
    var variant = LISTEN_VARIANTS[variantKey] || LISTEN_VARIANTS.second;
    var card = make('section', 'rmdt-card is-audio ' + variant.cardClass);
    card.setAttribute('data-audio', variantKey);
    var head = make('div', 'rmdt-head');
    head.appendChild(make('span', 'rmdt-step', variant.step));
    var names = make('div', 'rmdt-names');
    names.appendChild(make('h3', 'rmdt-name', variant.name));
    names.appendChild(make('span', 'rmdt-sub', variant.sub));
    head.appendChild(names);
    card.appendChild(head);

    var audio = make('audio', 'rmdt-audio-el');
    audio.setAttribute('preload', 'metadata');
    audio.setAttribute('src', audioUrlFor(slug, '.mp3'));
    audio.hidden = true;
    card.appendChild(audio);

    var top = make('div', 'rmdt-audio-top');
    var play = make('button', 'rmdt-audio-play');
    play.type = 'button';
    var playIcon = make('span', 'rmdt-audio-play-icon', '▶');
    var playLabel = make('span', 'rmdt-audio-play-label', '재생');
    play.appendChild(playIcon);
    play.appendChild(playLabel);
    play.setAttribute('aria-label', variant.play);

    var mid = make('div', 'rmdt-audio-mid');
    var range = make('input', 'rmdt-audio-range');
    range.type = 'range';
    range.min = '0';
    range.max = '1000';
    range.step = '1';
    range.value = '0';
    range.setAttribute('aria-label', '재생 위치');
    var clock = make('div', 'rmdt-audio-time', '0:00 / 0:00');
    mid.appendChild(range);
    mid.appendChild(clock);
    top.appendChild(play);
    top.appendChild(mid);
    card.appendChild(top);

    var bottom = make('div', 'rmdt-audio-bottom');
    var speeds = make('div', 'rmdt-audio-speeds');
    speeds.appendChild(make('span', 'rmdt-audio-speed-label', '속도'));
    var speedButtons = [];
    AUDIO.rates.forEach(function (rate) {
      var button = make('button', 'rmdt-audio-speed', rate.toFixed(1) + 'x');
      button.type = 'button';
      button.setAttribute('data-rate', String(rate));
      button.setAttribute('aria-label', '재생 속도 ' + rate + '배');
      button.setAttribute('aria-pressed', rate === 1 ? 'true' : 'false');
      if (rate === 1) button.classList.add('is-on');
      button.addEventListener('click', function () {
        try { audio.playbackRate = rate; } catch (error) { /* older players keep their rate */ }
        speedButtons.forEach(function (other) {
          var on = other === button;
          if (on) other.classList.add('is-on'); else other.classList.remove('is-on');
          other.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
      speedButtons.push(button);
      speeds.appendChild(button);
    });
    bottom.appendChild(speeds);

    var scriptButton = make('button', 'rmdt-audio-script-btn', '화자 대본 보기');
    scriptButton.type = 'button';
    scriptButton.setAttribute('aria-expanded', 'false');
    bottom.appendChild(scriptButton);
    card.appendChild(bottom);

    var scriptPanel = make('div', 'rmdt-audio-script');
    scriptPanel.hidden = true;
    card.appendChild(scriptPanel);

    function showPlaying(playing) {
      playIcon.textContent = playing ? '❚❚' : '▶';
      playLabel.textContent = playing ? '일시정지' : '재생';
      play.setAttribute('aria-label', playing ? variant.pause : variant.play);
      card.classList.toggle('is-playing', playing);
    }

    function paintClock() {
      var duration = audio.duration;
      var known = isFinite(duration) && duration > 0;
      clock.textContent = audioClock(audio.currentTime) + ' / ' + (known ? audioClock(duration) : '0:00');
      if (known && document.activeElement !== range) {
        range.value = String(Math.round((audio.currentTime / duration) * 1000));
      }
    }

    play.addEventListener('click', function () {
      if (audio.paused) {
        var attempt = audio.play();
        if (attempt && typeof attempt.catch === 'function') attempt.catch(function () { showPlaying(false); });
      } else {
        audio.pause();
      }
    });
    range.addEventListener('input', function () {
      var duration = audio.duration;
      if (isFinite(duration) && duration > 0) {
        audio.currentTime = duration * (Number(range.value) / 1000);
        paintClock();
      }
    });
    audio.addEventListener('loadedmetadata', paintClock);
    audio.addEventListener('durationchange', paintClock);
    audio.addEventListener('timeupdate', paintClock);
    audio.addEventListener('play', function () {
      // Only one copy talks at a time: the moment this card starts, the other
      // listening card on the page (if any) pauses.
      var others = document.querySelectorAll('.rmdt-audio-el');
      for (var i = 0; i < others.length; i += 1) {
        if (others[i] === audio) continue;
        try { others[i].pause(); } catch (error) { /* keep this one playing */ }
      }
      showPlaying(true);
    });
    audio.addEventListener('pause', function () { showPlaying(false); });
    audio.addEventListener('ended', function () { showPlaying(false); paintClock(); });

    var scriptLoaded = false;
    function loadScript() {
      if (scriptLoaded) return;
      scriptLoaded = true;
      if (typeof window.fetch !== 'function') { showScriptNote(); return; }
      try {
        window.fetch(audioUrlFor(slug, '.txt'))
          .then(function (response) { return response && response.ok ? response.text() : ''; })
          .catch(function () { return ''; })
          .then(function (text) {
            var lines = parseAudioScript(text);
            if (!lines.length) { showScriptNote(); return; }
            scriptPanel.innerHTML = '';
            lines.forEach(function (line) {
              var row = make('p', 'rmdt-audio-line');
              if (line.who) row.setAttribute('data-who', line.who.toLowerCase());
              if (line.who) row.appendChild(make('span', 'rmdt-audio-who', line.who));
              row.appendChild(make('span', 'rmdt-audio-said', line.said));
              scriptPanel.appendChild(row);
            });
          });
      } catch (error) {
        showScriptNote();
      }
    }
    function showScriptNote() {
      scriptPanel.innerHTML = '';
      scriptPanel.appendChild(make('p', 'rmdt-audio-script-note', '대본을 불러오지 못했어요. 잠시 뒤 다시 열어 보세요.'));
    }
    scriptButton.addEventListener('click', function () {
      var open = scriptPanel.hidden;
      scriptPanel.hidden = !open;
      scriptButton.textContent = open ? '화자 대본 접기' : '화자 대본 보기';
      scriptButton.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) loadScript();
    });

    return card;
  }

  /**
   * 2026-12-30: once one HEAD probe says today's recording exists, the same mp3
   * is put in two places — "먼저 들어보기" right above STEP 1 and "다시
   * 들어보기 (AAA)" right under the AAA card. A day without the file draws
   * neither, so older days and business cards stay as they are. Inserting by
   * the card elements themselves also lets a re-rendered article pick the
   * players back up from the cached probe result.
   */
  function mountAudio(article, slots) {
    if (!slots || !slots.first || !slots.aaa) return;
    var slug = currentSlug();
    if (!AUDIO.slug.test(slug)) return;
    probeAudio(slug, function (ok) {
      if (!ok) return;
      try {
        if (slots.first.parentNode === article && !article.querySelector('[data-audio="first"]')) {
          article.insertBefore(renderAudioCard(slug, 'first'), slots.first);
        }
        if (slots.aaa.parentNode === article && !article.querySelector('[data-audio="second"]')) {
          article.insertBefore(renderAudioCard(slug, 'second'), slots.aaa.nextSibling);
        }
      } catch (error) { /* the page keeps the lesson without the player */ }
    });
  }

  // --- LEVEL UP section (2026-11-30 onward) --------------------------------

  /**
   * LEVEL UP: the Korean guide line, the longer answer's paragraphs under a
   * sub label, and one paragraph per expression ('<expression>' then
   * '<meaning> (<grammar point>)') under the points label.
   */
  function parseLevelUp(nodes) {
    var data = { lead: '', paragraphs: [], points: [] };
    var mode = 'lead';
    nodes.forEach(function (node) {
      if (node.tag === 'h2' || node.tag === 'h3' || node.tag === 'h4') {
        // Any sub label other than the expressions one starts the answer text.
        mode = /핵심\s*표현|KEY\s*EXPRESSIONS/i.test(node.text) ? 'points' : 'body';
        return;
      }
      var text = node.text;
      if (!text) return;
      if (mode === 'lead') {
        data.lead = data.lead ? data.lead + ' ' + text : text;
        return;
      }
      if (mode === 'points') {
        var meaning = node.lines.slice(1).join(' ').trim();
        var note = /\s*\(([^()]+)\)\s*$/.exec(meaning);
        var cleanMeaning = note ? meaning.slice(0, note.index).trim() : meaning;
        data.points.push({ en: node.lines[0] || '', ko: cleanMeaning, note: note ? note[1].trim() : '' });
        return;
      }
      data.paragraphs.push(text);
    });
    return data;
  }

  /** LEVEL UP — a plum card under STEP 5, only when the day carries one. */
  function renderLevelUp(data, title) {
    if (!data.paragraphs.length && !data.points.length) return null;
    var card = make('section', 'rmdt-card is-levelup');
    card.setAttribute('data-step', 'levelup');
    var head = make('div', 'rmdt-head');
    head.appendChild(make('span', 'rmdt-step', 'LEVEL UP'));
    var names = make('div', 'rmdt-names');
    names.appendChild(make('h3', 'rmdt-name', sectionName(title, 'MESSAGE HOUSE')));
    names.appendChild(make('span', 'rmdt-sub', CONTENT_LEVEL_UP.sub));
    head.appendChild(names);
    card.appendChild(head);
    if (data.lead) card.appendChild(make('p', 'rmdt-lead', data.lead));

    if (data.paragraphs.length) {
      var body = make('div', 'rmdt-lvl-body');
      data.paragraphs.forEach(function (paragraph) {
        body.appendChild(make('p', 'rmdt-lvl-para', paragraph));
      });
      card.appendChild(body);
    }

    if (data.points.length) {
      card.appendChild(make('h3', 'rmdt-lvl-sub', CONTENT_LEVEL_UP.pointsLabel));
      var list = make('ul', 'rmdt-lvl-points');
      data.points.forEach(function (point) {
        var item = make('li', 'rmdt-lvl-point');
        item.appendChild(make('span', 'rmdt-lvl-exp', point.en));
        if (point.ko) item.appendChild(make('span', 'rmdt-lvl-mean', point.ko));
        if (point.note) item.appendChild(make('span', 'rmdt-lvl-note', point.note));
        list.appendChild(item);
      });
      card.appendChild(list);
    }

    return card;
  }

  // --- section parsers (business news card, 2026-11-21 onward) -------------

  /**
   * TODAY'S BUSINESS NEWS: one English headline, the Korean lines, and the
   * closing '출처 · 매일경제 · 2026-11-21' line.
   */
  function parseNews(nodes) {
    var data = { headline: '', lines: [], source: '' };
    nodes.forEach(function (node) {
      var text = node.text;
      if (/^출처\s*·/.test(text)) {
        data.source = text.replace(/^출처\s*·\s*/, '').trim();
        return;
      }
      if (!data.headline && !hasHangul(text)) {
        data.headline = text;
        return;
      }
      if (text) data.lines.push(text);
    });
    return data;
  }

  /**
   * 'KEYWORD 3 · hold rates steady' plus its paragraphs:
   *   뜻 · 금리를 동결하다
   *   뉴스 속 쓰임 · …
   *   패턴 드릴 1 / <en> / <ko> / 패턴 · <highlight>
   */
  function parseKeywordSection(section) {
    var title = String((section && section.title) || '');
    var head = /^KEYWORD\s*(\d+)\s*(?:[·.\-–—:]\s*)?(.*)$/i.exec(title);
    var data = {
      index: (section && section.index) || (head ? Number(head[1]) : 0),
      expression: head ? head[2].trim() : title,
      meaning: '',
      usage: '',
      drills: []
    };

    (section.nodes || []).forEach(function (node) {
      var first = node.lines[0] || '';
      var meaning = /^뜻\s*·\s*(.*)$/.exec(first);
      if (meaning) { data.meaning = meaning[1].trim(); return; }
      var usage = /^뉴스\s*속\s*쓰임\s*·\s*(.*)$/.exec(first);
      if (usage) { data.usage = usage[1].trim(); return; }
      var drill = /^패턴\s*드릴\s*(\d+)\s*$/.exec(first);
      if (drill) {
        var patternLine = '';
        var lines = node.lines.slice(1);
        // '패턴 · <highlight>' closes the drill paragraph.
        var last = lines.length ? lines[lines.length - 1] : '';
        var pattern = /^패턴\s*·\s*(.*)$/.exec(last);
        if (pattern) {
          patternLine = pattern[1].trim();
          lines = lines.slice(0, -1);
        }
        data.drills.push({
          index: Number(drill[1]),
          en: lines[0] || '',
          ko: lines.slice(1).join(' ') || '',
          pattern: patternLine
        });
      }
    });
    return data;
  }

  // --- renderers (business news card) --------------------------------------

  /** Marks the first occurrence(s) of the pattern inside the English sentence. */
  function highlighted(text, pattern) {
    var fragment = document.createDocumentFragment();
    var source = String(text || '');
    var needle = String(pattern || '').trim();
    if (!needle) {
      fragment.appendChild(document.createTextNode(source));
      return fragment;
    }
    var haystack = source.toLowerCase();
    var target = needle.toLowerCase();
    var from = 0;
    var found = -1;
    while ((found = haystack.indexOf(target, from)) !== -1) {
      if (found > from) fragment.appendChild(document.createTextNode(source.slice(from, found)));
      fragment.appendChild(make('span', 'rmdt-hl', source.slice(found, found + needle.length)));
      from = found + needle.length;
    }
    if (from < source.length) fragment.appendChild(document.createTextNode(source.slice(from)));
    return fragment;
  }

  function renderNewsCard(data, keywords) {
    var card = make('section', 'rmdt-card is-news');
    card.setAttribute('data-step', 'news');

    var head = make('div', 'rmdt-head');
    head.appendChild(make('span', 'rmdt-step', 'NEWS'));
    var names = make('div', 'rmdt-names');
    names.appendChild(make('h3', 'rmdt-name', NEWS_INFO.name));
    names.appendChild(make('span', 'rmdt-sub', NEWS_INFO.ko));
    head.appendChild(names);
    card.appendChild(head);

    if (data.headline) card.appendChild(make('p', 'rmdt-news-headline', data.headline));

    if (data.lines.length) {
      var list = make('ul', 'rmdt-news-lines');
      data.lines.forEach(function (line) {
        list.appendChild(make('li', 'rmdt-news-line', line));
      });
      card.appendChild(list);
    }

    if (data.source) {
      var source = make('p', 'rmdt-news-source');
      source.appendChild(make('span', 'rmdt-news-source-label', '출처'));
      source.appendChild(make('span', 'rmdt-news-source-text', data.source));
      card.appendChild(source);
    }

    if (keywords.length) {
      var index = make('div', 'rmdt-kw-index');
      index.appendChild(make('span', 'rmdt-kw-index-label', '오늘의 키워드 ' + keywords.length));
      var chips = make('ol', 'rmdt-kw-index-list');
      keywords.forEach(function (keyword) {
        var item = make('li', 'rmdt-kw-index-item');
        var link = make('a', 'rmdt-kw-index-link');
        link.setAttribute('href', '#rmdt-keyword-' + keyword.index);
        link.appendChild(make('span', 'rmdt-kw-index-num', String(keyword.index)));
        link.appendChild(make('span', 'rmdt-kw-index-text', keyword.expression));
        item.appendChild(link);
        chips.appendChild(item);
      });
      index.appendChild(chips);
      card.appendChild(index);
    }

    return card;
  }

  function renderKeywordCard(data) {
    var card = make('section', 'rmdt-card is-keyword');
    card.setAttribute('data-step', 'keyword');
    card.setAttribute('data-keyword', String(data.index));
    card.id = 'rmdt-keyword-' + data.index;

    var head = make('div', 'rmdt-head');
    head.appendChild(make('span', 'rmdt-step', 'KEYWORD ' + data.index));
    var names = make('div', 'rmdt-names');
    names.appendChild(make('h3', 'rmdt-name rmdt-kw-title', data.expression));
    names.appendChild(make('span', 'rmdt-sub', KEYWORD_SUB));
    head.appendChild(names);
    card.appendChild(head);

    if (data.meaning) card.appendChild(make('p', 'rmdt-kw-ko', data.meaning));

    if (data.usage) {
      var usage = make('p', 'rmdt-kw-usage');
      usage.appendChild(make('span', 'rmdt-kw-usage-label', '뉴스 속 쓰임'));
      usage.appendChild(make('span', 'rmdt-kw-usage-text', data.usage));
      card.appendChild(usage);
    }

    if (data.drills.length) {
      var drills = make('div', 'rmdt-drills');
      data.drills.forEach(function (drill) {
        var block = make('div', 'rmdt-drill');
        block.setAttribute('data-drill', String(drill.index));
        var drillHead = make('div', 'rmdt-drill-head');
        drillHead.appendChild(make('span', 'rmdt-drill-badge', 'DRILL ' + drill.index));
        if (drill.pattern) drillHead.appendChild(make('span', 'rmdt-drill-pattern', drill.pattern));
        block.appendChild(drillHead);

        var english = make('p', 'rmdt-drill-en');
        english.appendChild(highlighted(drill.en, drill.pattern));
        block.appendChild(english);

        if (drill.ko) block.appendChild(make('p', 'rmdt-drill-ko', drill.ko));
        drills.appendChild(block);
      });
      card.appendChild(drills);
    }

    return card;
  }

  /** The whole business news card: briefing first, then KEYWORD 1..5. */
  function parseKeywords(keywordSections) {
    return keywordSections.map(parseKeywordSection)
      .filter(function (keyword) { return keyword.expression || keyword.drills.length; })
      .sort(function (left, right) { return left.index - right.index; });
  }

  function buildNewsDrillCards(newsSections, keywords) {
    if (!keywords.length) return [];

    var cards = [];
    if (newsSections.length) {
      var news = parseNews(newsSections[0].nodes);
      if (news.headline || news.lines.length) cards.push(renderNewsCard(news, keywords));
    }
    keywords.forEach(function (keyword) { cards.push(renderKeywordCard(keyword)); });
    return cards;
  }

  // --- four-step renderers (kept for articles published before 2026-11-20) -

  function renderChunks(section) {
    var data = parseChunks(section.nodes);
    if (!data.chunks.length) return null;
    var card = renderCard(1, data.lead, { name: sectionName(section.title, 'KEY CHUNKS'), ko: '' });
    var list = make('ol', 'rmdt-chunks');
    data.chunks.forEach(function (chunk, index) {
      var item = make('li', 'rmdt-chunk');
      item.appendChild(make('span', 'rmdt-num', String(index + 1)));
      var body = make('div', 'rmdt-chunk-body');
      if (chunk.en) body.appendChild(make('span', 'rmdt-en', chunk.en));
      if (chunk.ko) body.appendChild(make('span', 'rmdt-ko', chunk.ko));
      item.appendChild(body);
      list.appendChild(item);
    });
    card.appendChild(list);
    return card;
  }

  function renderWordOrder(section) {
    var data = parseWordOrder(section.nodes);
    if (!data.rows.length) return null;
    var card = renderCard(2, data.lead, { name: sectionName(section.title, 'WORD ORDER'), ko: '' });
    data.rows.forEach(function (row) {
      var box = make('div', 'rmdt-wo');
      [
        { cls: 'thought', tag: '한국어 생각', value: row.thought },
        { cls: 'order', tag: '영어식 어순', value: row.order },
        { cls: 'final', tag: '영어 문장', value: row.en }
      ].forEach(function (line) {
        if (!line.value) return;
        var wrap = make('div', 'rmdt-wo-line is-' + line.cls);
        wrap.appendChild(make('span', 'rmdt-wo-tag', line.tag));
        wrap.appendChild(make('span', 'rmdt-wo-text', line.value));
        box.appendChild(wrap);
      });
      card.appendChild(box);
    });
    return card;
  }

  function renderStages(section) {
    var data = parseStages(section.nodes);
    if (!data.stages.length) return null;
    var card = renderCard(3, data.lead, { name: sectionName(section.title, 'AAA'), ko: '' });
    data.stages.forEach(function (stage, index) {
      var block = make('div', 'rmdt-stage');
      var label = make('div', 'rmdt-stage-label');
      label.appendChild(make('span', 'rmdt-stage-num', String(index + 1)));
      label.appendChild(make('span', 'rmdt-stage-name', stage.label));
      block.appendChild(label);
      if (stage.hint) block.appendChild(make('span', 'rmdt-stage-hint', stage.hint));
      if (stage.en) block.appendChild(make('p', 'rmdt-stage-en', stage.en));
      if (stage.ko) block.appendChild(make('p', 'rmdt-stage-ko', stage.ko));
      card.appendChild(block);
    });
    return card;
  }

  function renderBubbles(lines, extraClass) {
    var wrap = make('div', 'rmdt-dialogue' + (extraClass ? ' ' + extraClass : ''));
    lines.forEach(function (line) {
      var side = /^B\s*:/.test(line) ? 'is-b' : 'is-a';
      wrap.appendChild(make('div', 'rmdt-bubble ' + side, line.replace(/^[AB]\s*:\s*/, '')));
    });
    return wrap;
  }

  function renderYourTurn(section) {
    var data = parseYourTurn(section.nodes);
    if (!data.dialogueEn.length && !data.swaps.length && !data.mission) return null;
    var card = renderCard(4, data.lead, { name: sectionName(section.title, 'MODEL & YOUR TURN'), ko: '' });
    if (data.dialogueEn.length) card.appendChild(renderBubbles(data.dialogueEn));
    if (data.dialogueKo.length) {
      var toggle = make('details', 'rmdt-ko-toggle');
      toggle.appendChild(make('summary', '', '한글 해석 보기'));
      toggle.appendChild(renderBubbles(data.dialogueKo));
      card.appendChild(toggle);
    }
    if (data.swaps.length) {
      card.appendChild(make('div', 'rmdt-subhead', data.subhead || '내 말로 바꿔 말하기'));
      data.swaps.forEach(function (swap, index) {
        var row = make('div', 'rmdt-swap');
        row.appendChild(make('span', 'rmdt-num', String(index + 1)));
        var body = make('div', 'rmdt-swap-body');
        if (swap.en) body.appendChild(make('span', 'rmdt-en', swap.en));
        if (swap.ko) body.appendChild(make('span', 'rmdt-ko', swap.ko));
        row.appendChild(body);
        card.appendChild(row);
      });
    }
    if (data.mission && data.mission.en) {
      var mission = make('div', 'rmdt-mission');
      mission.appendChild(make('span', 'rmdt-mission-label', '오늘의 미션'));
      mission.appendChild(make('span', 'rmdt-mission-en', data.mission.en));
      if (data.mission.ko) mission.appendChild(make('span', 'rmdt-mission-ko', data.mission.ko));
      card.appendChild(mission);
    }
    return card;
  }

  // --- closing CTA ---------------------------------------------------------

  function renderCta() {
    var box = make('aside', 'rmdt-cta');
    box.setAttribute('aria-label', 'Ryan Daily Talk 무료 신청');
    box.appendChild(make('span', 'rmdt-cta-kicker', 'Ryan Daily Talk'));
    box.appendChild(make('p', 'rmdt-cta-title', '매일 아침, 영어 한 조각.'));
    box.appendChild(make('p', 'rmdt-cta-copy', '오늘 같은 레슨을 평일 아침 카카오톡으로 무료로 보내드립니다.'));

    var button = make('a', 'rmdt-cta-btn', null);
    button.setAttribute('href', CTA_LINKS.signup);
    // Korean-only label: the site's Latin type is a serif, and mixing it with
    // the Korean sans inside a button reads as two fonts in one word.
    button.appendChild(make('span', 'rmdt-cta-btn-label', '무료로 받기'));
    button.appendChild(make('span', 'rmdt-cta-btn-arrow', '→'));
    box.appendChild(button);

    box.appendChild(make('p', 'rmdt-cta-note', '이름과 휴대폰 번호만 있으면 바로 신청됩니다.'));

    var sub = make('p', 'rmdt-cta-sub', null);
    sub.appendChild(make('span', 'rmdt-cta-sub-label', '이미 신청했다면 '));
    var trackLink = make('a', '', '트랙 변경');
    trackLink.setAttribute('href', CTA_LINKS.signup);
    sub.appendChild(trackLink);
    sub.appendChild(make('span', 'rmdt-cta-sep', ' · '));
    var kakaoLink = make('a', '', '카카오톡 채널 추가');
    kakaoLink.setAttribute('href', CTA_LINKS.kakao);
    kakaoLink.setAttribute('target', '_blank');
    kakaoLink.setAttribute('rel', 'noopener noreferrer');
    sub.appendChild(kakaoLink);
    box.appendChild(sub);

    return box;
  }

  // --- footer navigation (past articles · class information) ---------------

  /**
   * A magazine slug carries the track, the send date and the English topic:
   * "small-talk-2026-12-04-catching-feelings-fast". Anything else (a test item,
   * an older hand-named slug) is not offered as a past article.
   */
  var SLUG_PARTS = /^(small-talk|business-talk)-(\d{4})-(\d{2})-(\d{2})-([a-z0-9-]+)$/i;

  function parseArchiveSlug(slug) {
    var match = SLUG_PARTS.exec(String(slug || ''));
    if (!match) return null;
    if (/test|sample|draft|temp/i.test(match[5])) return null;
    var track = match[1].toLowerCase();
    return {
      slug: String(slug),
      track: track,
      trackLabel: track === 'business-talk' ? 'Business' : 'Small Talk',
      date: match[2] + '-' + match[3] + '-' + match[4],
      month: Number(match[3]),
      day: Number(match[4]),
      topic: humanTitle(match[5])
    };
  }

  /** "catching-feelings-fast" -> "Catching Feelings Fast". */
  function humanTitle(tail) {
    return String(tail || '').split('-').filter(Boolean).map(function (word) {
      if (/^(vs|and|or|of|the|a|an|to|in|on|at|for|by)$/i.test(word)) return word.toLowerCase();
      if (/^(ai|eu|us|uk|it)$/i.test(word)) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    }).join(' ').replace(/^./, function (first) { return first.toUpperCase(); });
  }

  function twoDigits(value) { return (value < 10 ? '0' : '') + value; }

  /** Every <loc> in a Wix sitemap or sitemap index. */
  function parseSitemapLocs(xml) {
    var out = [];
    var pattern = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
    var match = pattern.exec(String(xml || ''));
    while (match) {
      out.push(match[1]);
      match = pattern.exec(String(xml || ''));
    }
    return out;
  }

  function fetchText(url) {
    return fetch(url, { credentials: 'same-origin' }).then(function (response) {
      return response && response.ok ? response.text() : '';
    }).catch(function () { return ''; });
  }

  // One request for the page: the index is ~1 KB and the magazine sitemap is
  // under 2 KB, so the list stays current without a CMS call or a build step.
  var archivePromise = null;

  function loadArchive() {
    if (archivePromise) return archivePromise;
    if (typeof fetch !== 'function') { archivePromise = Promise.resolve([]); return archivePromise; }
    archivePromise = fetchText(NAV.sitemap).then(function (indexXml) {
      var magazineSitemap = parseSitemapLocs(indexXml).filter(function (url) {
        return /rm-magazine/i.test(url) && /sitemap\.xml/i.test(url);
      })[0];
      return magazineSitemap ? fetchText(magazineSitemap) : '';
    }).then(function (xml) {
      return parseSitemapLocs(xml).map(function (url) {
        if (!/\/rm-magazine\//i.test(url)) return null;
        var slug = String(url).split(/[?#]/)[0].split('/').filter(Boolean).pop();
        return parseArchiveSlug(slug);
      }).filter(Boolean);
    }).catch(function () { return []; });
    return archivePromise;
  }

  function sortByDateDesc(left, right) {
    if (left.date === right.date) return 0;
    return left.date < right.date ? 1 : -1;
  }

  /**
   * The reader came from today's card, so the list keeps the same track first
   * (a small-talk reader gets small talk), never offers the article being read,
   * and never jumps forward to a newer post.
   */
  function pickPrevious(items, currentSlug, track, limit) {
    var current = parseArchiveSlug(currentSlug);
    var wanted = (current && current.track) || String(track || '').toLowerCase().replace(/\s+/g, '-');
    var same = [];
    var other = [];
    (items || []).forEach(function (item) {
      if (!item || (currentSlug && item.slug === currentSlug)) return;
      if (current && item.date > current.date) return;
      if (wanted && item.track === wanted) same.push(item); else other.push(item);
    });
    same.sort(sortByDateDesc);
    other.sort(sortByDateDesc);
    return same.concat(other).slice(0, limit || NAV.limit);
  }

  function currentSlug() {
    var parts = String((window.location && window.location.pathname) || '').split('/').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : '';
  }

  /** The article being read: "[Small Talk] 금사빠의 연애" -> small-talk. */
  function currentTrack() {
    var track = trackFromTitle();
    return track ? track.toLowerCase().replace(/\s+/g, '-') : '';
  }

  /** "지난 데일리톡 더 보기" — the last few articles, then the whole archive. */
  function renderArchiveCard() {
    var card = make('section', 'rmdt-card is-archive');
    card.setAttribute('data-nav', 'archive');
    var head = make('div', 'rmdt-nav-head');
    head.appendChild(make('h3', 'rmdt-nav-name', '지난 데일리톡 더 보기'));
    head.appendChild(make('span', 'rmdt-nav-sub', '오늘 레슨과 이어지는 지난 글을 한 번 더 풀어볼 수 있어요.'));
    card.appendChild(head);

    var list = make('ul', 'rmdt-archive-list');
    list.hidden = true;
    card.appendChild(list);

    var all = make('a', 'rmdt-archive-all');
    all.setAttribute('href', NAV.listUrl);
    all.appendChild(make('span', 'rmdt-archive-all-label', '전체 데일리톡 보기'));
    all.appendChild(make('span', 'rmdt-archive-all-arrow', '→'));
    card.appendChild(all);

    loadArchive().then(function (items) {
      var picked = pickPrevious(items, currentSlug(), currentTrack(), NAV.limit);
      if (!picked.length) return;
      picked.forEach(function (item) {
        var row = make('li', 'rmdt-archive-item');
        var link = make('a', 'rmdt-archive-link');
        link.setAttribute('href', NAV.articleBase + item.slug);
        link.appendChild(make('span', 'rmdt-archive-date', item.month + '.' + twoDigits(item.day)));
        var body = make('span', 'rmdt-archive-body');
        body.appendChild(make('span', 'rmdt-archive-track', item.trackLabel));
        body.appendChild(make('span', 'rmdt-archive-title', item.topic));
        link.appendChild(body);
        link.appendChild(make('span', 'rmdt-archive-arrow', '→'));
        row.appendChild(link);
        list.appendChild(row);
      });
      list.hidden = false;
    });

    return card;
  }

  /**
   * "라이언멤버스 1:1 수업" — the reader already gets the free card every
   * morning, so the closing offer is the paid class, not another sign-up.
   */
  function renderClassCard() {
    var card = make('section', 'rmdt-card is-class');
    card.setAttribute('data-nav', 'class');
    card.appendChild(make('span', 'rmdt-class-kicker', 'RYAN MEMBERS · 1:1 영어회화'));
    card.appendChild(make('h3', 'rmdt-class-title', '데일리톡의 표현을, 수업에서는 내 이야기로'));
    card.appendChild(make('p', 'rmdt-class-copy', '매일 받는 표현을 눈과 입에 익혔다면, 이제는 내 상황으로 바꿔 말할 차례예요. 1:1 수업에서는 말한 문장을 그 자리에서 바로 잡아 드립니다.'));

    var points = make('ul', 'rmdt-class-points');
    [
      '왕초보 기초 회화부터 비즈니스·면접 준비까지',
      '해운대 마린시티 본원 대면 · 줌 온라인',
      '상담에서 수준과 목표를 확인한 뒤 담당 강사 배정'
    ].forEach(function (text) {
      points.appendChild(make('li', 'rmdt-class-point', text));
    });
    card.appendChild(points);

    var button = make('a', 'rmdt-class-btn');
    button.setAttribute('href', NAV.classUrl);
    button.appendChild(make('span', 'rmdt-class-btn-label', '라이언멤버스 수업 알아보기'));
    button.appendChild(make('span', 'rmdt-class-btn-arrow', '→'));
    card.appendChild(button);

    card.appendChild(make('p', 'rmdt-class-note', '수강료·시간표·위치는 메인페이지에서 확인하실 수 있어요.'));
    return card;
  }

  /**
   * "내 영어 유형 찾기" — the academy's psychologist-style placement test
   * (https://www.ryanmembers.com/rmtailor-psy, RM Tailoring System v2).
   * The class card asks for the larger commitment, so the reader who scrolled
   * past it still gets a free next step: choose the curriculum they want,
   * answer five situation questions, and read their English type with a
   * prescription. The test's own result is where the class conversation
   * starts, so the card only describes what the test does and never claims a
   * level, a price or an outcome for the reader.
   */
  function renderTailorCard() {
    var card = make('section', 'rmdt-card is-tailor');
    card.setAttribute('data-nav', 'tailor');
    card.appendChild(make('span', 'rmdt-tailor-kicker', 'RM TAILORING SYSTEM · 무료 진단'));
    card.appendChild(make('h3', 'rmdt-tailor-title', '내 영어 유형은 무엇일까요?'));
    card.appendChild(make('p', 'rmdt-tailor-copy', '원하는 커리큘럼을 고르고, 다섯 가지 상황에서 진짜 반응을 고르면 나만의 영어 설계도를 찾아 드려요.'));

    var steps = make('ol', 'rmdt-tailor-steps');
    ['커리큘럼 고르기', '상황 5문항', '나의 처방 확인'].forEach(function (text) {
      steps.appendChild(make('li', 'rmdt-tailor-step', text));
    });
    card.appendChild(steps);

    var button = make('a', 'rmdt-tailor-btn');
    button.setAttribute('href', NAV.tailorUrl);
    button.appendChild(make('span', 'rmdt-tailor-btn-label', '내 유형 찾기'));
    button.appendChild(make('span', 'rmdt-tailor-btn-arrow', '→'));
    card.appendChild(button);

    card.appendChild(make('p', 'rmdt-tailor-note', '상담 전에 내 유형부터 확인해 보세요.'));
    return card;
  }

  // --- article -------------------------------------------------------------

  function buildArticle(root) {
    var nodes = collectNodes(root);
    if (nodes.length < 3) return null;
    var sections = splitSections(nodes);
    var heroNodes = sections[0].kind === 'hero' ? sections[0].nodes : [];
    var lesson = sections.filter(function (section) { return section.kind === 'step'; });
    var keywordSections = sections.filter(function (section) { return section.kind === 'keyword'; });
    var newsSections = sections.filter(function (section) { return section.kind === 'news'; });
    var levelUpSection = sections.filter(function (section) { return section.kind === 'levelup'; })[0] || null;
    if (!lesson.length && !keywordSections.length) return null;

    var fiveStep = lesson.some(function (section) { return section.step >= 5; });
    var article = make('div', '', null);
    article.id = 'rmdt-root';
    var hero = parseHero(heroNodes);

    var cards;
    var quiz;
    var listenSlots = null;
    if (keywordSections.length) {
      var keywords = parseKeywords(keywordSections);
      cards = buildNewsDrillCards(newsSections, keywords);
      quiz = newsQuizModel(keywords);
    } else if (fiveStep) {
      var five = parseFiveStep(lesson);
      cards = buildFiveStepCards(five);
      quiz = fiveStepQuizModel(five);
      listenSlots = fiveStepListenSlots(cards, five);
    } else {
      cards = buildFourStepCards(lesson);
      quiz = legacyQuizModel(lesson);
    }
    var rendered = cards.filter(Boolean).length;
    if (!rendered) return null;

    var warmup = quiz ? renderWarmup(quiz) : null;
    if (hero.titleEn || hero.titleKo || hero.snackEn) article.appendChild(renderHero(hero, warmup));
    else if (warmup) article.appendChild(warmup);
    cards.forEach(function (card) { if (card) article.appendChild(card); });

    // 2026-12-30: on a small-talk day with a recording, the same mp3 is heard
    // twice — "먼저 들어보기" above STEP 1 and "다시 들어보기" under the AAA
    // card. The file is probed once; older days and the business Message House
    // card carry no slot, so they draw no player.
    if (listenSlots) mountAudio(article, listenSlots);

    // LEVEL UP sits under STEP 5 (2026-11-30); a day without one adds nothing.
    if (levelUpSection) {
      var levelUpCard = renderLevelUp(parseLevelUp(levelUpSection.nodes), levelUpSection.title);
      if (levelUpCard) article.appendChild(levelUpCard);
    }

    // The review quiz closes the lesson, before the past-article list.
    var review = quiz ? renderReview(quiz) : null;
    if (review) article.appendChild(review);

    // The reader already receives the daily card, so the past-article list
    // comes first, then the class offer, then the free placement test for the
    // reader who is not ready to commit, then the free sign-up for a friend.
    article.appendChild(renderArchiveCard());
    article.appendChild(renderClassCard());
    article.appendChild(renderTailorCard());
    article.appendChild(renderCta());

    var track = trackFromTitle();
    if (track) article.setAttribute('data-track', track.toLowerCase().replace(/\s+/g, '-'));
    return article;
  }

  function parseFiveStep(lesson) {
    var byStep = {};
    lesson.forEach(function (section) { byStep[section.step] = section; });
    var words = byStep[1] ? parseWords(byStep[1].nodes) : { lead: '', words: [] };
    var korean = byStep[2] ? parseNumbered(byStep[2].nodes) : { lead: '', rows: [] };
    var order = byStep[3] ? parseOrder(byStep[3].nodes) : { lead: '', rows: [] };
    var english = byStep[4] ? parseNumbered(byStep[4].nodes) : { lead: '', rows: [] };
    var aaa = byStep[5] ? parseAaa(byStep[5].nodes) : { lead: '', pick: 0, steps: [], messageHouse: false };
    var messageHouse = aaa.messageHouse || /MESSAGE\s*HOUSE/i.test((byStep[5] && byStep[5].title) || '');
    return { words: words, korean: korean, order: order, english: english, aaa: aaa, messageHouse: messageHouse };
  }

  function buildFiveStepCards(five) {
    if (five.messageHouse) {
      // Business Message House keeps its five-step shape (no change).
      return [
        renderWords(five.words),
        renderSentences(five.korean, 2, 'rmdt-sentences', 'rmdt-sentence-text'),
        renderOrder(five.order),
        renderSentences(five.english, 4, 'rmdt-english', 'rmdt-english-text'),
        renderAaa(five.aaa, { korean: five.korean, english: five.english }, MESSAGE_HOUSE_INFO)
      ];
    }
    // 2026-12-30 small-talk: STEP 1 KEY WORDS → STEP 2 SENTENCE BUILDER →
    // STEP 3 AAA IN ACTION. No gaps in the numbering, no duplicated lists.
    return [
      renderWords(five.words),
      renderBuilder(five),
      renderAaa(five.aaa, { korean: five.korean, english: five.english }, AAA_INFO, 3)
    ];
  }

  /** Where the two listening cards go: above STEP 1 and right under AAA. */
  function fiveStepListenSlots(cards, five) {
    if (!five || five.messageHouse) return null;
    var first = null;
    var aaa = null;
    cards.forEach(function (card) {
      if (!card) return;
      if (card.getAttribute('data-step') === '1') first = card;
      if (card.classList.contains('is-aaa')) aaa = card;
    });
    if (!first || !aaa) return null;
    return { first: first, aaa: aaa };
  }

  // --- quiz models (the quiz engine reads these, never the DOM again) -------

  /** STEP 1..5 article: words, the English sentences with their Korean. */
  function fiveStepQuizModel(five) {
    var track = /business/i.test(trackFromTitle()) ? 'business' : 'smalltalk';
    var sentences = five.english.rows.map(function (row) {
      var korean = five.korean.rows.filter(function (item) { return item.index === row.index; })[0];
      return { en: row.text, ko: korean ? korean.text : '' };
    });
    return {
      kind: 'steps',
      track: track,
      words: five.words.words.filter(function (word) { return word.en && word.ko; }),
      sentences: sentences,
      drills: [],
      keywords: [],
      aaa: five.aaa.steps,
      wordLabel: 'STEP 1 · KEY WORDS',
      blankLabel: five.messageHouse ? 'STEP 5 · MESSAGE HOUSE' : 'STEP 2 · SENTENCE BUILDER'
    };
  }

  /** Business news card: the five keywords and their drill sentences. */
  function newsQuizModel(keywords) {
    var drills = [];
    keywords.forEach(function (keyword) {
      (keyword.drills || []).forEach(function (drill) {
        drills.push({ en: drill.en, ko: drill.ko, expression: keyword.expression, index: drill.index });
      });
    });
    return {
      kind: 'news',
      track: 'business',
      words: keywords.filter(function (keyword) { return keyword.expression && keyword.meaning; })
        .map(function (keyword) { return { en: keyword.expression, ko: keyword.meaning }; }),
      sentences: [],
      drills: drills,
      keywords: keywords,
      aaa: [],
      wordLabel: 'KEYWORD ' + keywords.length + '개 중 3개',
      blankLabel: '오늘의 패턴 드릴'
    };
  }

  /** Articles published before 2026-11-20: chunks, then the AAA stages. */
  function legacyQuizModel(lesson) {
    var chunksSection = lesson.filter(function (section) { return section.step === 1; })[0];
    var stagesSection = lesson.filter(function (section) { return section.step === 3; })[0];
    var chunks = chunksSection ? parseChunks(chunksSection.nodes).chunks : [];
    var stages = stagesSection ? parseStages(stagesSection.nodes).stages : [];
    return {
      kind: 'legacy',
      track: /business/i.test(trackFromTitle()) ? 'business' : 'smalltalk',
      words: chunks.filter(function (chunk) { return chunk.en && chunk.ko; })
        .map(function (chunk) { return { en: chunk.en, ko: chunk.ko }; }),
      sentences: stages.filter(function (stage) { return stage.en; })
        .map(function (stage) { return { en: stage.en, ko: stage.ko || '' }; }),
      drills: [],
      keywords: [],
      aaa: stages.map(function (stage) { return { label: stage.label, en: stage.en, ko: stage.ko }; }),
      wordLabel: 'STEP 1 · KEY CHUNKS',
      blankLabel: 'STEP 3 · AAA'
    };
  }

  function buildFourStepCards(lesson) {
    return lesson.map(function (section) {
      if (section.step === 1) return renderChunks(section);
      if (section.step === 2) return renderWordOrder(section);
      if (section.step === 3) return renderStages(section);
      if (section.step === 4) return renderYourTurn(section);
      return null;
    });
  }

  // --- practice quizzes (2026-12-13) ---------------------------------------
  // Two quizzes wrap the lesson, both read from the same parsed article: one
  // warm-up question above the body (the day's meme or keyword, asked in
  // English) and the review questions under LEVEL UP (word meaning, blank,
  // and the AAA order). Nothing here needs a CMS field, a sheet column or a
  // server call, so every article already published draws them as soon as the
  // snippet SHA moves. A day too thin to fill four choices draws nothing.

  // Distractors keep the register of the answer: an everyday expression for a
  // small-talk word, a trade term for a keyword, ordinary Korean meanings for
  // the meaning quiz. The article's own other words are used first, so the
  // options are about today's text rather than a random list.
  var QUIZ_POOL = {
    smallTalk: ['show up', 'drop by', 'settle in', 'tag along', 'hang out', 'stop by', 'come around', 'run into', 'turn out', 'head out', 'stay up', 'look around', 'come along', 'feel like it', 'get away', 'put up with'],
    business: ['trade surplus', 'market share', 'cash flow', 'due diligence', 'bottom line', 'break even', 'red tape', 'supply chain', 'cost leadership', 'letter of credit', 'stakeholder', 'benchmark', 'quarterly earnings', 'risk exposure', 'trade deficit', 'working capital'],
    meaning: ['어쩌다 그렇게 되다', '정신없이 바쁘다', '마음이 급해지다', '대충 넘어가다', '눈치를 보다', '기분이 좋아지다', '자리를 잡다', '일이 꼬이다', '약속을 미루다', '틈을 내다', '짐을 챙기다', '억울하다', '어색하다', '지나치게 하다', '빠듯하다', '되돌리다']
  };
  var ANSWER_ORDER = ['Answer', 'Add', 'Ask'];

  /** Letters and digits only, so "End up" and "end  up." count as one option. */
  function normText(value) {
    return String(value == null ? '' : value).toLowerCase().replace(/[^0-9a-z\uAC00-\uD7A3]+/g, '');
  }

  function sameText(left, right) { return normText(left) === normText(right); }

  /** FNV-1a: the same article always deals the same options, on every visit. */
  function seedOf(text) {
    var value = 2166136261;
    var source = String(text || '');
    for (var i = 0; i < source.length; i += 1) {
      value ^= source.charCodeAt(i);
      value = Math.imul(value, 16777619) >>> 0;
    }
    return value >>> 0;
  }

  function randomFrom(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      var mix = Math.imul(state ^ (state >>> 15), 1 | state);
      mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
      return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(items, random) {
    var out = (items || []).slice();
    for (var i = out.length - 1; i > 0; i -= 1) {
      var j = Math.floor(random() * (i + 1));
      var swap = out[i];
      out[i] = out[j];
      out[j] = swap;
    }
    return out;
  }

  /**
   * The answer plus three options of the same register: the page's own other
   * words first (the day's other keywords make the best distractors), then the
   * track's pool. Null when four cannot be filled.
   */
  function fourOptions(correct, pageItems, pool, seedText) {
    var answer = String(correct == null ? '' : correct).trim();
    if (!answer) return null;
    var taken = {};
    taken[normText(answer)] = true;
    var random = randomFrom(seedOf(seedText));
    var options = [answer];
    function fill(candidate) {
      var text = String(candidate == null ? '' : candidate).trim();
      var key = normText(text);
      if (!key || taken[key] || options.length >= 4) return;
      taken[key] = true;
      options.push(text);
    }
    shuffled(pageItems, random).forEach(function (item) {
      if (options.length < 4) fill(item);
    });
    shuffled(pool, random).forEach(fill);
    if (options.length < 4) return null;
    return shuffled(options, random);
  }

  /**
   * "[Small Talk] ○○ 와졌어 · 정신 차려 보니 와 있는 밈" -> the meme and its
   * subtitle. The bracket is the track, so it is dropped first.
   */
  function titleTopic() {
    var heading = document.querySelector('h1');
    var text = heading ? clean(heading.textContent) : '';
    var body = text.replace(/^\s*\[[^\]]*\]\s*/, '');
    var parts = body.split(/\s*·\s*/);
    return { main: (parts[0] || '').trim(), sub: parts.slice(1).join(' · ').trim() };
  }

  /** The one warm-up question: today's meme (small talk) or key word (business). */
  function warmupItem(model) {
    var business = model.track === 'business';
    var pool = business ? QUIZ_POOL.business : QUIZ_POOL.smallTalk;
    var topic = titleTopic();

    if (business && model.keywords.length) {
      var keyword = model.keywords[0];
      if (!keyword.expression || !keyword.meaning) return null;
      return {
        label: '오늘의 키워드',
        prompt: keyword.meaning,
        sub: '',
        question: '이 키워드, 영어로는 뭐라고 할까요?',
        answer: keyword.expression,
        answerKo: keyword.meaning,
        page: model.keywords.slice(1).map(function (item) { return item.expression; }),
        pool: pool,
        foot: '본문 KEYWORD 1에서 드릴 문장 두 개로 다시 만나요.'
      };
    }

    var word = model.words[0];
    if (!word || !word.en) return null;
    var isMeme = /밈/.test(topic.main) || /밈/.test(topic.sub);
    var useTopic = isMeme && !!topic.main;
    return {
      label: useTopic ? '오늘의 밈' : '오늘의 표현',
      prompt: useTopic ? topic.main : (word.ko || word.en),
      sub: useTopic ? topic.sub : '',
      question: useTopic ? '이 밈, 영어로는 뭐라고 할까요?' : '영어로는 뭐라고 할까요?',
      answer: word.en,
      answerKo: word.ko || '',
      page: model.words.slice(1).map(function (item) { return item.en; }),
      pool: pool,
      foot: '본문 STEP 1에서 뜻과 함께 다시 만나요.'
    };
  }

  function renderWarmup(model) {
    var item = warmupItem(model);
    if (!item) return null;
    var options = fourOptions(item.answer, item.page, item.pool,
      (currentSlug() || 'rmdt') + '|warmup|' + item.answer);
    if (!options) return null;

    var card = make('section', 'rmdt-warmup');
    card.setAttribute('data-quiz', 'warmup');
    var head = make('div', 'rmdt-warmup-head');
    head.appendChild(make('span', 'rmdt-warmup-kicker', 'WARM-UP'));
    head.appendChild(make('span', 'rmdt-warmup-note', '본문 전 30초'));
    card.appendChild(head);
    card.appendChild(make('p', 'rmdt-warmup-label', item.label));
    card.appendChild(make('p', 'rmdt-warmup-topic', item.prompt));
    if (item.sub) card.appendChild(make('p', 'rmdt-warmup-sub', item.sub));
    card.appendChild(make('p', 'rmdt-warmup-ask', item.question));

    var list = make('div', 'rmdt-options');
    var feedback = make('p', 'rmdt-feedback');
    feedback.setAttribute('aria-live', 'polite');
    options.forEach(function (text) {
      var button = make('button', 'rmdt-option', text);
      button.type = 'button';
      button.addEventListener('click', function () {
        if (card.classList.contains('is-answered')) return;
        card.classList.add('is-answered');
        var right = sameText(text, item.answer);
        for (var i = 0; i < list.children.length; i += 1) {
          if (sameText(list.children[i].textContent, item.answer)) list.children[i].classList.add('is-answer');
        }
        button.classList.add(right ? 'is-right' : 'is-wrong');
        card.classList.add(right ? 'is-correct' : 'is-incorrect');
        feedback.textContent = (right ? '정답이에요! ' : '아쉬워요, 정답은 ') + item.answer +
          (item.answerKo ? ' · ' + item.answerKo : '');
      });
      list.appendChild(button);
    });
    card.appendChild(list);
    card.appendChild(feedback);
    card.appendChild(make('p', 'rmdt-warmup-foot', item.foot));
    return card;
  }

  /** Three of the day's items, spread over the list, always in page order. */
  function pickThree(items, seedText) {
    var list = (items || []).slice();
    if (list.length <= 3) return list;
    var order = shuffled(list.map(function (item, index) { return index; }), randomFrom(seedOf(seedText + '|pick')))
      .slice(0, 3)
      .sort(function (left, right) { return left - right; });
    return order.map(function (index) { return list[index]; });
  }

  /**
   * 'end up' has to match 'ended up' inside the lesson's own sentence, so each
   * word may take the regular endings the generator writes.
   */
  function expressionPattern(expression) {
    var tokens = String(expression || '').trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return null;
    var body = tokens.map(function (token) {
      var word = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (/[a-z]$/i.test(word)) word += '(?:s|es|ed|d|ing)?';
      return word;
    }).join('\\s+');
    try { return new RegExp('\\b' + body + '\\b', 'i'); } catch (error) { return null; }
  }

  /** The longest content word of a sentence, for a blank with no key word in it. */
  function longestWord(text) {
    var skip = { this: 1, that: 1, with: 1, have: 1, will: 1, your: 1, from: 1, they: 1, them: 1, than: 1, then: 1, what: 1, when: 1, where: 1, here: 1, there: 1, been: 1, were: 1, was: 1, are: 1, our: 1, into: 1, about: 1, would: 1, could: 1, should: 1, just: 1, very: 1, also: 1, keep: 1, does: 1 };
    var found = String(text || '').match(/[A-Za-z][A-Za-z'-]{3,}/g) || [];
    var best = '';
    found.forEach(function (word) {
      if (skip[word.toLowerCase()]) return;
      if (word.length > best.length) best = word;
    });
    return best;
  }

  /**
   * Part 2: one sentence per row with the day's expression cut out, its Korean
   * beside it, and the expression offered among four English choices.
   */
  function blankItems(model, sentences, seedText) {
    var items = [];
    var used = {};
    (sentences || []).forEach(function (sentence) {
      if (items.length >= 3) return;
      var en = String((sentence && sentence.en) || '').trim();
      if (en.length < 14) return;
      var phrase = sentence.expression && !used[normText(sentence.expression)] ? sentence.expression : '';
      if (!phrase) {
        for (var i = 0; i < model.words.length; i += 1) {
          var word = model.words[i];
          var test = expressionPattern(word.en);
          if (!test || !test.test(en)) continue;
          if (!phrase) phrase = word.en;
          if (!used[normText(word.en)]) { phrase = word.en; break; }
        }
      }
      var pattern = phrase ? expressionPattern(phrase) : null;
      if (!pattern || !pattern.test(en)) {
        phrase = longestWord(en);
        pattern = phrase
          ? new RegExp('\\b' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i')
          : null;
      }
      if (!pattern) return;
      var match = pattern.exec(en);
      if (!match) return;
      var pageWords = model.words.map(function (word) { return word.en; });
      var options = fourOptions(phrase, pageWords, QUIZ_POOL[model.track === 'business' ? 'business' : 'smallTalk'],
        seedText + '|blank|' + en);
      if (!options) return;
      items.push({
        prompt: en.slice(0, match.index) + '________' + en.slice(match.index + match[0].length),
        hint: sentence.ko || '',
        answer: phrase,
        options: options
      });
      if (model.words.some(function (word) { return sameText(word.en, phrase); })) used[normText(phrase)] = true;
    });
    return items;
  }

  /** Answer / Add / Ask, in that order, or nothing to reorder. */
  function orderSteps(steps) {
    var out = [];
    ANSWER_ORDER.forEach(function (label) {
      var found = (steps || []).filter(function (step) {
        if (!step || !step.en) return false;
        return label === 'Ask' ? /^ask/i.test(step.label || '') : sameText(step.label, label);
      })[0];
      if (found) out.push({ label: label, en: found.en, ko: found.ko || '' });
    });
    return out.length === 3 ? out : [];
  }

  /** Everything the two quizzes need, from one parsed article. */
  function quizParts(model) {
    var seed = (currentSlug() || 'rmdt') + '|' + (model.keywords && model.keywords.length
      ? model.keywords[0].expression
      : (model.words[0] && model.words[0].en) || '');
    var parts = [];

    var words = pickThree(model.words.filter(function (word) { return word.en && word.ko; }), seed);
    if (words.length) {
      var meanings = model.words.map(function (word) { return word.ko; }).filter(Boolean);
      var questions = [];
      words.forEach(function (word) {
        var options = fourOptions(word.ko,
          meanings.filter(function (ko) { return !sameText(ko, word.ko); }),
          QUIZ_POOL.meaning, seed + '|meaning|' + word.en);
        if (options) questions.push({ prompt: word.en, answer: word.ko, options: options });
      });
      if (questions.length) {
        parts.push({ key: 'words', title: '단어 뜻', sub: model.wordLabel, kind: 'choice', questions: questions });
      }
    }

    var sentences = model.sentences;
    if (model.kind === 'news') {
      // The same keywords as part 1, one drill sentence each, so the reader
      // meets the word in the news card and then in a sentence of their own.
      sentences = [];
      words.forEach(function (word) {
        var drill = (model.drills || []).filter(function (item) { return sameText(item.expression, word.en); })[0];
        if (drill) sentences.push(drill);
      });
    }
    var blanks = blankItems(model, sentences, seed);
    if (blanks.length) {
      parts.push({ key: 'blank', title: '빈칸 채우기', sub: model.blankLabel, kind: 'choice', questions: blanks });
    }

    // The AAA reorder is the small-talk card's shape; a business Message House
    // keeps its own four labels and gets no reorder here.
    if (model.track !== 'business') {
      var order = orderSteps(model.aaa);
      if (order.length) parts.push({ key: 'order', title: '문장 순서', sub: 'Answer → Add → Ask', kind: 'order', steps: order });
    }

    return { parts: parts, seed: seed };
  }

  function renderChoiceQuestion(question, settle) {
    var box = make('div', 'rmdt-q');
    var prompt = make('p', 'rmdt-q-prompt');
    var pieces = String(question.prompt).split('________');
    var blank = null;
    if (pieces.length > 1) {
      prompt.appendChild(document.createTextNode(pieces[0]));
      for (var i = 1; i < pieces.length; i += 1) {
        blank = make('span', 'rmdt-blank', '________');
        prompt.appendChild(blank);
        prompt.appendChild(document.createTextNode(pieces[i]));
      }
    } else {
      prompt.textContent = question.prompt;
    }
    box.appendChild(prompt);
    if (question.hint) box.appendChild(make('p', 'rmdt-q-hint', question.hint));

    var list = make('div', 'rmdt-options');
    var feedback = make('p', 'rmdt-feedback');
    feedback.setAttribute('aria-live', 'polite');
    var done = false;
    question.options.forEach(function (text) {
      var button = make('button', 'rmdt-option', text);
      button.type = 'button';
      button.addEventListener('click', function () {
        if (done) return;
        done = true;
        var right = sameText(text, question.answer);
        for (var i = 0; i < list.children.length; i += 1) {
          if (sameText(list.children[i].textContent, question.answer)) list.children[i].classList.add('is-answer');
        }
        button.classList.add(right ? 'is-right' : 'is-wrong');
        box.classList.add(right ? 'is-correct' : 'is-incorrect');
        if (blank) {
          blank.textContent = question.answer;
          blank.classList.add('is-filled');
        }
        feedback.textContent = right ? '정답!' : '정답은 ' + question.answer;
        settle(right);
      });
      list.appendChild(button);
    });
    box.appendChild(list);
    box.appendChild(feedback);
    return box;
  }

  /** Part 3: tap the three sentences into ① → ② → ③; tap a placed one to take it back. */
  function renderOrderQuestion(steps, seedText, settle) {
    var box = make('div', 'rmdt-q is-order');
    box.appendChild(make('p', 'rmdt-q-hint', '세 문장을 Answer → Add → Ask 순서로 눌러 보세요. 놓은 카드를 다시 누르면 빠집니다.'));
    var slots = make('div', 'rmdt-slots');
    var pool = make('div', 'rmdt-order-pool');
    var feedback = make('p', 'rmdt-feedback');
    feedback.setAttribute('aria-live', 'polite');
    var reset = make('button', 'rmdt-quiz-reset', '다시 풀기');
    reset.type = 'button';
    var solved = false;

    var deal = shuffled([0, 1, 2], randomFrom(seedOf(seedText + '|order')));
    if (deal.join(',') === '0,1,2') deal = [deal[1], deal[2], deal[0]];

    function slotList() { return Array.prototype.slice.call(slots.children); }

    function check() {
      var slotsList = slotList();
      var filled = 0;
      slotsList.forEach(function (slot) {
        if (slot.classList.contains('is-filled')) filled += 1;
      });
      // While cards are still being placed nothing is judged: a half-built
      // order is not a wrong one.
      if (filled < 3) {
        slotsList.forEach(function (slot) { slot.classList.remove('is-right', 'is-wrong'); });
        feedback.textContent = '';
        return;
      }
      var right = 0;
      slotsList.forEach(function (slot, index) {
        if (Number(slot.getAttribute('data-filled')) === index) {
          right += 1;
          slot.classList.add('is-right');
        } else {
          slot.classList.add('is-wrong');
        }
      });
      if (right === 3) {
        solved = true;
        box.classList.add('is-correct');
        slotsList.forEach(function (slot, index) {
          slot.querySelector('.rmdt-slot-role').textContent = steps[index].label;
        });
        feedback.textContent = '정답! Answer → Add → Ask 순서예요.';
        reset.hidden = true;
        settle(true);
        return;
      }
      feedback.textContent = right
        ? right + '개는 제자리에 있어요. 나머지를 바꿔 보세요.'
        : '순서가 조금 달라요. 카드를 눌러 빼고 다시 놓아 보세요.';
    }

    function place(button) {
      for (var i = 0; i < slots.children.length; i += 1) {
        var slot = slots.children[i];
        if (slot.classList.contains('is-filled')) continue;
        slot.appendChild(button);
        slot.classList.add('is-filled');
        slot.setAttribute('data-filled', button.getAttribute('data-order'));
        check();
        return;
      }
    }

    function takeBack(slot, button) {
      if (solved) return;
      pool.appendChild(button);
      slot.classList.remove('is-filled', 'is-right', 'is-wrong');
      slot.removeAttribute('data-filled');
      slot.querySelector('.rmdt-slot-role').textContent = '';
      check();
    }

    for (var s = 0; s < steps.length; s += 1) {
      var slot = make('div', 'rmdt-slot');
      slot.setAttribute('data-slot', String(s));
      slot.appendChild(make('span', 'rmdt-slot-num', String(s + 1)));
      slot.appendChild(make('span', 'rmdt-slot-role', ''));
      slots.appendChild(slot);
    }
    box.appendChild(slots);
    box.appendChild(pool);

    deal.forEach(function (index) {
      var step = steps[index];
      var button = make('button', 'rmdt-order-card');
      button.type = 'button';
      button.setAttribute('data-order', String(index));
      button.appendChild(make('span', 'rmdt-order-en', step.en));
      if (step.ko) button.appendChild(make('span', 'rmdt-order-ko', step.ko));
      button.addEventListener('click', function () {
        if (solved) return;
        var parent = button.parentNode;
        if (parent && parent.classList && parent.classList.contains('rmdt-slot')) takeBack(parent, button);
        else place(button);
      });
      pool.appendChild(button);
    });

    reset.addEventListener('click', function () {
      slotList().forEach(function (slot) {
        var button = slot.querySelector('.rmdt-order-card');
        if (button) pool.appendChild(button);
        slot.classList.remove('is-filled', 'is-right', 'is-wrong');
        slot.removeAttribute('data-filled');
        slot.querySelector('.rmdt-slot-role').textContent = '';
      });
      box.classList.remove('is-correct');
      feedback.textContent = '';
    });

    box.appendChild(feedback);
    box.appendChild(reset);
    return box;
  }

  /** QUIZ · 오늘의 복습 퀴즈 — three parts under LEVEL UP, above the archive. */
  function renderReview(model) {
    var built = quizParts(model);
    var parts = built.parts;
    if (!parts.length) return null;

    var card = make('section', 'rmdt-card is-quiz');
    card.setAttribute('data-quiz', 'review');
    var head = make('div', 'rmdt-head');
    head.appendChild(make('span', 'rmdt-step', 'QUIZ'));
    var names = make('div', 'rmdt-names');
    names.appendChild(make('h3', 'rmdt-name', '오늘의 복습 퀴즈'));
    names.appendChild(make('span', 'rmdt-sub', parts.length + '단계로 한 번 더'));
    head.appendChild(names);
    card.appendChild(head);
    card.appendChild(make('p', 'rmdt-lead', '방금 읽은 단어와 문장을 그대로 다시 확인해요. 틀려도 괜찮으니 먼저 풀어 보세요.'));

    var status = [];
    var badge = make('span', 'rmdt-quiz-badge', '0/' + parts.length + ' 완료');
    var hint = make('span', 'rmdt-quiz-hint', '');

    function refresh() {
      var done = 0;
      status.forEach(function (item) {
        if (item.total && item.answered >= item.total) done += 1;
      });
      badge.textContent = done + '/' + parts.length + ' 완료';
      if (done === parts.length) {
        badge.classList.add('is-done');
        hint.textContent = '오늘 표현은 다 훑었어요.';
      } else {
        badge.classList.remove('is-done');
        hint.textContent = '';
      }
    }

    parts.forEach(function (part, index) {
      var state = { total: part.kind === 'order' ? 1 : part.questions.length, answered: 0 };
      status.push(state);

      var box = make('div', 'rmdt-quiz-part');
      box.setAttribute('data-part', part.key);
      var partHead = make('div', 'rmdt-part-head');
      partHead.appendChild(make('span', 'rmdt-part-num', String(index + 1)));
      var partNames = make('div', 'rmdt-part-names');
      partNames.appendChild(make('span', 'rmdt-part-title', part.title));
      if (part.sub) partNames.appendChild(make('span', 'rmdt-part-sub', part.sub));
      partHead.appendChild(partNames);
      var count = make('span', 'rmdt-part-count', part.kind === 'order' ? '1문제' : '0/' + state.total);
      partHead.appendChild(count);
      box.appendChild(partHead);

      var settle = function () {
        state.answered += 1;
        count.textContent = part.kind === 'order' ? '완료' : state.answered + '/' + state.total;
        refresh();
      };

      if (part.kind === 'order') box.appendChild(renderOrderQuestion(part.steps, built.seed, settle));
      else part.questions.forEach(function (question) { box.appendChild(renderChoiceQuestion(question, settle)); });
      card.appendChild(box);
    });

    var foot = make('div', 'rmdt-quiz-foot');
    foot.appendChild(badge);
    foot.appendChild(hint);
    card.appendChild(foot);
    refresh();
    return card;
  }

  // --- page wiring ---------------------------------------------------------

  function hideIdentifierLines() {
    var boxes = document.querySelectorAll('[class*="wixui-rich-text"]');
    for (var i = 0; i < boxes.length; i += 1) {
      var text = clean(boxes[i].textContent);
      if (!text || text.length > 120) continue;
      if (ID_LINE.test(text) || SLUG_LINE.test(text)) {
        boxes[i].style.setProperty('display', 'none', 'important');
      }
    }
  }

  function apply() {
    hideIdentifierLines();
    if (document.getElementById('rmdt-root')) return true;
    var root = document.querySelector(ROOT_SEL);
    if (!root || !root.parentNode) return false;
    var article = null;
    try {
      article = buildArticle(root);
    } catch (error) {
      return false;
    }
    if (!article) return false;
    // Sit right under the page title: the template leaves the height of the old
    // contentId/slug lines as blank space above the article otherwise.
    var heading = document.querySelector('h1');
    var headingBox = heading && (heading.closest('[class*="wixui-rich-text"]') || heading.parentElement);
    var host = headingBox && headingBox.parentElement;
    if (host && host !== root && !root.contains(headingBox)) {
      host.insertBefore(article, headingBox.nextSibling);
    } else {
      root.parentNode.insertBefore(article, root);
    }
    root.style.setProperty('display', 'none', 'important');
    return true;
  }

  var attempts = 0;
  function tick() {
    attempts += 1;
    // Wix re-renders the CMS item once or twice while the page settles, which
    // drops the inserted article. Keep checking (cheap when all is well) so the
    // card version comes back instead of the raw rich text staying on screen.
    if (!document.getElementById('rmdt-root')) {
      try { apply(); } catch (error) { /* keep the CMS text as it is */ }
    } else if (attempts > 120) {
      window.clearInterval(timer);
    }
  }

  var timer = window.setInterval(tick, 350);
  if (document.readyState === 'complete' || document.readyState === 'interactive') tick();

  // The pure helpers behind the footer navigation, so the local tests can
  // exercise them without a live site (tests/magazine-footer-nav.test.js).
  window.__rmdtArchive = {
    parseSlug: parseArchiveSlug,
    humanTitle: humanTitle,
    pickPrevious: pickPrevious,
    parseSitemapLocs: parseSitemapLocs
  };

  // The quiz helpers, so the local DOM tests can read the option building
  // without a published article (tests read them through .domtest).
  window.__rmdtQuiz = {
    seedOf: seedOf,
    fourOptions: fourOptions,
    expressionPattern: expressionPattern,
    pickThree: pickThree
  };
})();
