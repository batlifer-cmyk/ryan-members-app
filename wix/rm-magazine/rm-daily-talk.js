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
  var STEP_INFO = {
    1: { name: 'KEY WORDS', ko: '오늘의 단어 3개' },
    2: { name: 'KOREAN SENTENCES', ko: '그 단어로 만든 한국어 문장' },
    3: { name: 'ENGLISH WORD ORDER', ko: '영어 어순으로 재정렬' },
    4: { name: 'ENGLISH SENTENCES', ko: '통번역한 영어 문장' },
    5: { name: 'AAA IN ACTION', ko: '실제 대화 3문장' }
  };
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
  var ROLE_LABELS = { '누가': '누가', '한다': '한다', '무엇을': '무엇을', '어디서': '어디서', '언제': '언제', '어떻게': '어떻게' };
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

  function renderHero(hero) {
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

  /** STEP 3 — the Korean pieces of each sentence as role chips, in English order. */
  function renderOrder(data) {
    if (!data.rows.length) return null;
    var card = renderCard(3, data.lead);
    var list = make('div', 'rmdt-orders');
    data.rows.forEach(function (row, rowIndex) {
      var box = make('div', 'rmdt-order');
      box.appendChild(markBadge(row.index >= 0 ? row.index : rowIndex));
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
      box.appendChild(chips);
      list.appendChild(box);
    });
    card.appendChild(list);
    return card;
  }

  /** STEP 5 — the picked sentence, then Answer / Add / Ask or the Message House. */
  function renderAaa(data, context, info) {
    if (!data.steps.length) return null;
    var card = renderCard(5, data.lead, info || (data.messageHouse ? MESSAGE_HOUSE_INFO : STEP_INFO[5]));
    if (data.messageHouse) card.classList.add('is-message-house');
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
  function buildNewsDrillCards(newsSections, keywordSections) {
    var keywords = keywordSections.map(parseKeywordSection)
      .filter(function (keyword) { return keyword.expression || keyword.drills.length; })
      .sort(function (left, right) { return left.index - right.index; });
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
    if (hero.titleEn || hero.titleKo || hero.snackEn) article.appendChild(renderHero(hero));

    var cards;
    if (keywordSections.length) {
      cards = buildNewsDrillCards(newsSections, keywordSections);
    } else {
      cards = fiveStep ? buildFiveStepCards(lesson) : buildFourStepCards(lesson);
    }
    var rendered = cards.filter(Boolean).length;
    cards.forEach(function (card) { if (card) article.appendChild(card); });
    if (!rendered) return null;

    // LEVEL UP sits under STEP 5 (2026-11-30); a day without one adds nothing.
    if (levelUpSection) {
      var levelUpCard = renderLevelUp(parseLevelUp(levelUpSection.nodes), levelUpSection.title);
      if (levelUpCard) article.appendChild(levelUpCard);
    }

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

  function buildFiveStepCards(lesson) {
    var byStep = {};
    lesson.forEach(function (section) { byStep[section.step] = section; });
    var words = byStep[1] ? parseWords(byStep[1].nodes) : { lead: '', words: [] };
    var korean = byStep[2] ? parseNumbered(byStep[2].nodes) : { lead: '', rows: [] };
    var order = byStep[3] ? parseOrder(byStep[3].nodes) : { lead: '', rows: [] };
    var english = byStep[4] ? parseNumbered(byStep[4].nodes) : { lead: '', rows: [] };
    var aaa = byStep[5] ? parseAaa(byStep[5].nodes) : { lead: '', pick: 0, steps: [], messageHouse: false };
    var messageHouse = aaa.messageHouse || /MESSAGE\s*HOUSE/i.test((byStep[5] && byStep[5].title) || '');

    return [
      renderWords(words),
      renderSentences(korean, 2, 'rmdt-sentences', 'rmdt-sentence-text'),
      renderOrder(order),
      renderSentences(english, 4, 'rmdt-english', 'rmdt-english-text'),
      renderAaa(aaa, { korean: korean, english: english }, messageHouse ? MESSAGE_HOUSE_INFO : STEP_INFO[5])
    ];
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
})();
