/**
 * /rm-magazine/{slug} footer navigation: past Daily Talk articles + the
 * academy's class-information page (wix/rm-magazine/rm-daily-talk.js).
 *
 * The reader this serves already gets the daily Kakao card, so the footer has
 * to (1) offer earlier articles without a CMS call or a build step, and (2)
 * point at the paid 1:1 class page that already exists. The two things that
 * break silently on a live page are the archive source and the link the class
 * button points at, so both are pinned here, together with the ordering rules
 * that decide which three articles a reader is shown.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = path.join(ROOT, 'wix', 'rm-magazine');
const js = fs.readFileSync(path.join(DIR, 'rm-daily-talk.js'), 'utf8');
const css = fs.readFileSync(path.join(DIR, 'rm-daily-talk.css'), 'utf8');

/** Loads the renderer with a bare window/document so its helpers are reachable. */
function loadRenderer(options) {
  const settings = options || {};
  const listeners = [];
  const sandbox = {
    console,
    Promise,
    JSON,
    Math,
    Date,
    String,
    Number,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    TypeError,
    isFinite,
    isNaN,
    parseInt,
    parseFloat,
    encodeURIComponent,
    decodeURIComponent,
    fetch: settings.fetch,
    document: {
      readyState: 'loading',
      querySelector: () => null,
      getElementById: () => null,
      addEventListener: (name, handler) => listeners.push({ name, handler })
    },
    window: {
      setInterval: () => 0,
      clearInterval: () => {},
      location: { pathname: settings.pathname || '/rm-magazine/small-talk-2026-12-04-catching-feelings-fast' }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(js, sandbox, { filename: 'wix/rm-magazine/rm-daily-talk.js' });
  return sandbox;
}

describe('rm-daily-talk footer navigation — source', () => {
  test('reads the article archive from the magazine sitemap the site already serves', () => {
    assert.includes(js, "sitemap: '/sitemap.xml'");
    assert.includes(js, "return /rm-magazine/i.test(url) && /sitemap\\.xml/i.test(url);");
    // no CMS key, no API token, no build step: the list must stay current alone
    assert.excludes(js, 'RyanDailyTalkContent');
  });

  test('points the archive link at the existing magazine list page', () => {
    assert.includes(js, "listUrl: 'https://www.ryanmembers.com/rm-magazine'");
    assert.includes(js, "all.setAttribute('href', NAV.listUrl)");
    assert.includes(js, "'전체 데일리톡 보기'");
    assert.includes(js, "'지난 데일리톡 더 보기'");
  });

  test('points the class button at the main page instead of a new form', () => {
    assert.includes(js, "classUrl: 'https://www.ryanmembers.com'");
    assert.includes(js, "button.setAttribute('href', NAV.classUrl)");
    assert.includes(js, "'라이언멤버스 수업 알아보기'");
    assert.excludes(js, 'classUrl: \'https://www.ryanmembers.com/?dailytalk=1\'');
  });

  test('keeps article links on the live magazine path', () => {
    assert.includes(js, "articleBase: 'https://www.ryanmembers.com/rm-magazine/'");
    assert.includes(js, 'link.setAttribute(\'href\', NAV.articleBase + item.slug)');
  });

  test('orders past articles, then the class offer, then the free sign-up', () => {
    const archive = js.indexOf('article.appendChild(renderArchiveCard())');
    const classCard = js.indexOf('article.appendChild(renderClassCard())');
    const tailor = js.indexOf('article.appendChild(renderTailorCard())');
    const cta = js.indexOf('article.appendChild(renderCta())');
    assert.ok(archive !== -1 && classCard !== -1 && cta !== -1, 'all four cards are appended');
    assert.ok(archive < classCard, 'the archive sits above the class offer');
    assert.ok(classCard < cta, 'the class offer sits above the free sign-up');
    assert.ok(classCard < tailor, 'the placement test follows the class offer');
    assert.ok(tailor < cta, 'the sign-up card keeps the last word');
    assert.ok(js.indexOf('if (!rendered) return null;') < archive, 'cards live inside #rmdt-root');
  });

  test('never claims a subscription, a level or a price on the reader\'s behalf', () => {
    assert.excludes(js, 'kakaoChannelAdded');
    assert.excludes(js, '수강 신청이 완료');
    assert.excludes(js, '무료 체험');
  });
});

describe('rm-daily-talk footer navigation — article selection', () => {
  const page = loadRenderer();
  const nav = page.window.__rmdtArchive;

  test('exposes the pure helpers for the tests', () => {
    assert.ok(nav && typeof nav.parseSlug === 'function', 'expected window.__rmdtArchive.parseSlug');
    assert.ok(typeof nav.pickPrevious === 'function', 'expected window.__rmdtArchive.pickPrevious');
  });

  test('reads track, date and topic out of a magazine slug', () => {
    const item = nav.parseSlug('small-talk-2026-12-04-catching-feelings-fast');
    assert.equal(item.track, 'small-talk');
    assert.equal(item.trackLabel, 'Small Talk');
    assert.equal(item.date, '2026-12-04');
    assert.equal(item.month, 12);
    assert.equal(item.day, 4);
    assert.equal(item.topic, 'Catching Feelings Fast');

    const business = nav.parseSlug('business-talk-2026-12-05-growth-outlook-raised');
    assert.equal(business.trackLabel, 'Business');
    assert.equal(business.topic, 'Growth Outlook Raised');
  });

  test('leaves test items and hand-named slugs out of the list', () => {
    assert.equal(nav.parseSlug('TEST_OWNER_001'), null);
    assert.equal(nav.parseSlug('small-talk-2026-08-10-test-small-talk-sample'), null);
    assert.equal(nav.parseSlug('small-talk-2026-07-24-draft-copy'), null);
    assert.equal(nav.parseSlug(''), null);
  });

  test('keeps small words lower-case and acronyms upper-case', () => {
    assert.equal(nav.humanTitle('ai-trade-growth'), 'AI Trade Growth');
    assert.equal(nav.humanTitle('eu-recycling-rules'), 'EU Recycling Rules');
    assert.equal(nav.humanTitle('weather-fairy-or-jinx'), 'Weather Fairy or Jinx');
  });

  test('offers the same track first, newest first, never the article being read', () => {
    const items = [
      nav.parseSlug('business-talk-2026-12-05-growth-outlook-raised'),
      nav.parseSlug('business-talk-2026-12-04-future-car-plant'),
      nav.parseSlug('small-talk-2026-12-04-catching-feelings-fast'),
      nav.parseSlug('small-talk-2026-12-03-weather-fairy-or-jinx'),
      nav.parseSlug('small-talk-2026-12-02-haeundae-light-festival'),
      nav.parseSlug('small-talk-2026-12-01-kimjang-and-boiled-pork')
    ];
    const picked = nav.pickPrevious(items, 'small-talk-2026-12-04-catching-feelings-fast', 'small-talk', 3);
    assert.deepEqual(picked.map((item) => item.slug), [
      'small-talk-2026-12-03-weather-fairy-or-jinx',
      'small-talk-2026-12-02-haeundae-light-festival',
      'small-talk-2026-12-01-kimjang-and-boiled-pork'
    ]);
  });

  test('never jumps forward past the article being read', () => {
    const items = [
      nav.parseSlug('small-talk-2026-12-05-our-dog-comes-up'),
      nav.parseSlug('small-talk-2026-12-03-weather-fairy-or-jinx')
    ];
    const picked = nav.pickPrevious(items, 'small-talk-2026-12-04-catching-feelings-fast', 'small-talk', 3);
    assert.deepEqual(picked.map((item) => item.slug), ['small-talk-2026-12-03-weather-fairy-or-jinx']);
  });

  test('fills from the other track when this track has nothing older', () => {
    const items = [
      nav.parseSlug('small-talk-2026-12-04-catching-feelings-fast'),
      nav.parseSlug('business-talk-2026-12-04-future-car-plant'),
      nav.parseSlug('business-talk-2026-12-03-ai-trade-growth')
    ];
    const picked = nav.pickPrevious(items, 'small-talk-2026-12-04-catching-feelings-fast', 'small-talk', 3);
    assert.deepEqual(picked.map((item) => item.slug), [
      'business-talk-2026-12-04-future-car-plant',
      'business-talk-2026-12-03-ai-trade-growth'
    ]);
  });

  test('lists the newest articles when the page has no readable slug', () => {
    const items = [
      nav.parseSlug('small-talk-2026-12-01-kimjang-and-boiled-pork'),
      nav.parseSlug('business-talk-2026-12-05-growth-outlook-raised'),
      nav.parseSlug('small-talk-2026-12-03-weather-fairy-or-jinx')
    ];
    const picked = nav.pickPrevious(items, 'TEST_OWNER_001', '', 2);
    assert.deepEqual(picked.map((item) => item.slug), [
      'business-talk-2026-12-05-growth-outlook-raised',
      'small-talk-2026-12-03-weather-fairy-or-jinx'
    ]);
  });

  test('reads <loc> entries out of a Wix sitemap', () => {
    const xml = [
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      '  <sitemap><loc>https://www.ryanmembers.com/pages-sitemap.xml</loc></sitemap>',
      '  <sitemap>',
      '    <loc>https://www.ryanmembers.com/dynamic-rm-magazine_p_x_0_5000-sitemap.xml</loc>',
      '  </sitemap>',
      '</sitemapindex>'
    ].join('\n');
    assert.deepEqual(nav.parseSitemapLocs(xml), [
      'https://www.ryanmembers.com/pages-sitemap.xml',
      'https://www.ryanmembers.com/dynamic-rm-magazine_p_x_0_5000-sitemap.xml'
    ]);
    assert.deepEqual(nav.parseSitemapLocs(''), []);
  });
});

describe('rm-daily-talk footer navigation — styles', () => {
  test('styles every class the two new cards create', () => {
    const classes = new Set();
    const regex = /make\('(?:section|a|p|span|h3|ul|ol|li)', '([^']+)'/g;
    let match = regex.exec(js);
    while (match) {
      match[1].split(/\s+/).filter(Boolean).forEach((name) => {
        if (/^rmdt-(archive|class|nav|tailor)-/.test(name)) classes.add(name);
      });
      match = regex.exec(js);
    }
    assert.ok(classes.size >= 12, 'expected the footer class list, got ' + [...classes].join(', '));
    classes.forEach((name) => {
      assert.includes(css, '#rmdt-root .' + name, 'missing CSS rule for .' + name);
    });
    assert.includes(css, '#rmdt-root .rmdt-card.is-archive');
    assert.includes(css, '#rmdt-root .rmdt-card.is-class');
    assert.includes(css, '#rmdt-root .rmdt-card.is-tailor');
  });

  test('points the placement-test card at the live diagnostic page', () => {
    assert.includes(js, "tailorUrl: 'https://www.ryanmembers.com/rmtailor-psy'");
    assert.includes(js, "button.setAttribute('href', NAV.tailorUrl)");
    assert.includes(js, "'내 유형 찾기'");
    // the test describes itself; the card must not invent a level or a price
    assert.excludes(js, '무료 체험 수업');
  });

  test('makes the class card the strong offer and the sign-up the quiet one', () => {
    assert.match(css, /#rmdt-root \.rmdt-card\.is-class \{[^}]*background: linear-gradient/);
    assert.match(css, /#rmdt-root \.rmdt-class-btn \{[^}]*background: #ffffff/);
    assert.match(css, /#rmdt-root \.rmdt-class-btn \{[^}]*color: var\(--rmdt-green\) !important/);
    // the sign-up button keeps white-on-green but loses its shadow and width
    assert.match(css, /#rmdt-root \.rmdt-cta-btn \{[^}]*max-width: 280px/);
    assert.match(css, /#rmdt-root \.rmdt-cta-btn \{[^}]*box-shadow: none/);
    assert.match(css, /#rmdt-root \.rmdt-cta-btn \{[^}]*color: #ffffff !important/);
  });

  test('keeps the article links readable against Wix link styles', () => {
    assert.match(css, /#rmdt-root \.rmdt-archive-link \{[^}]*text-decoration: none !important/);
    assert.match(css, /#rmdt-root \.rmdt-archive-all \{[^}]*color: var\(--rmdt-green\) !important/);
    assert.match(css, /#rmdt-root \.rmdt-class-btn \{[^}]*text-decoration: none !important/);
  });
});
