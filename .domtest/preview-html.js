/**
 * Local preview of one queue card, using the real publisher + renderer.
 *
 *   node .domtest/preview-html.js <out.html> <title> [image-url]
 *
 * The 2026-12-06 three-line intro card (느좋) is the sample. The page shell is
 * the minimum Wix leaves around a CMS item: the h1 and the rich content viewer.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const out = process.argv[2] || '/tmp/dt-preview.html';
const title = process.argv[3] || '[Small Talk] 느좋 · 분위기 좋은 카페';
const imageUrl = process.argv[4] || 'file:///workspace/work/dt-heroes/small-talk-2026-12-07-neukkot.jpg';

const sandbox = {
  console, JSON, Math, Date, String, Number, Boolean, Array, Object, RegExp, Error, TypeError,
  isFinite, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent
};
vm.createContext(sandbox);
['PassportCore.gs', 'DailyTalkContentGenerator.gs', 'DailyTalkWixPublisher.gs'].forEach((name) => {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'apps-script', name), 'utf8'), sandbox, { filename: name });
});

const item = {
  contentId: 'SMALL_TALK-20261207-neukkot',
  sendDate: '2026-12-07',
  track: 'SMALL_TALK',
  level: 'BASIC',
  topicEn: 'Neukkot · Good Vibe Cafe',
  topicKo: '느좋 · 분위기 좋은 카페',
  snackEn: '"Neukkot" is short for "neukkim jotda" — "the feeling is good."\nKoreans use it for places, clothes and photos that simply feel nice.\nWhat is your favorite cafe in your neighborhood?',
  snackKo: '느좋은 "느낌 좋다"를 줄인 말이에요.\n카페, 옷, 사진처럼 그냥 기분이 좋은 것에 써요.\n우리 동네에서 제일 좋아하는 카페는 어디예요?',
  heroImageUrl: imageUrl,
  chunksJson: JSON.stringify([
    { en: 'neukkot', ko: '느낌 좋다(느좋)' },
    { en: 'good vibe', ko: '좋은 분위기' },
    { en: 'cozy spot', ko: '아늑한 곳' }
  ]),
  wordOrderJson: JSON.stringify([
    {
      ko: '나는 우리 동네 작은 카페를 제일 좋아해요',
      order: [
        { role: '누가', text: '나는' },
        { role: '한다', text: '좋아해요' },
        { role: '무엇을', text: '작은 카페를' },
        { role: '어디서', text: '우리 동네에서' },
        { role: '어떻게', text: '제일' }
      ],
      en: 'I like a small cafe in my neighborhood the most.'
    },
    {
      ko: '분위기가 정말 좋아서 자주 가요',
      order: [
        { role: '누가', text: '분위기가' },
        { role: '한다', text: '좋아서' },
        { role: '어떻게', text: '자주 가요' }
      ],
      en: 'The vibe is so good that I go there often.'
    },
    {
      ko: '조용해서 일하기도 편해요',
      order: [
        { role: '누가', text: '조용해서' },
        { role: '한다', text: '편해요' },
        { role: '무엇을', text: '일하기도' }
      ],
      en: 'It is quiet, so it is easy to work there too.'
    }
  ]),
  structureJson: JSON.stringify({
    type: 'AAA',
    pick: 1,
    steps: [
      { label: 'Answer', en: 'I like a small cafe near my place the most.', ko: '집 근처 작은 카페를 제일 좋아해요.' },
      { label: 'Add', en: 'The vibe is really nice, so I go there often.', ko: '분위기가 정말 좋아서 자주 가요.' },
      { label: 'Ask', en: 'How about you? Where do you go?', ko: '당신은요? 어디 가요?' }
    ]
  }),
  sources: 'OPENAI:gpt-5.5'
};

const data = sandbox.buildDailyTalkCmsData_(item);
const body = data.contentHtml.split('<br>').join('\n');

const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="file:///workspace/work/ryan-members-app/wix/rm-magazine/rm-daily-talk.css">
<style>
  body { margin:0; background:#fff; color:#16241f; font-family:"Pretendard","Apple SD Gothic Neo","Noto Sans KR",-apple-system,sans-serif; }
  .page { max-width: 980px; margin: 0 auto; padding: 24px 20px 60px; }
  .wixui-rich-text h1 { font-size: 30px; line-height:1.35; margin: 0 0 18px; font-weight: 700; }
  .wixui-rich-content-viewer p { margin: 0 0 10px; line-height: 1.7; }
  .wixui-rich-content-viewer h2 { font-size: 27px; margin: 18px 0 6px; }
  .wixui-rich-content-viewer h3 { font-size: 18px; margin: 22px 0 8px; }
</style>
</head><body>
<main class="page">
  <div class="wixui-rich-text"><h1>${title}</h1></div>
  <div class="wixui-rich-content-viewer"><div class="rich">${body}</div></div>
</main>
<script src="file:///workspace/work/ryan-members-app/wix/rm-magazine/rm-daily-talk.js"></script>
</body></html>`;

fs.writeFileSync(out, html);
console.log('wrote', out);
