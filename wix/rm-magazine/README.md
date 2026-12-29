# /rm-magazine/{slug} — Ryan Daily Talk 기사 화면

Wix CMS 컬렉션 `RyanDailyTalkContent`의 `contentRich`(리치 텍스트)를 라이언멤버스
5단계 레슨 카드로 다시 그리는 프론트엔드 조각입니다. 2026-11-20 이전에 발행된 4단계 기사도
같은 스크립트가 예전 카드 모양으로 그립니다. Wix 사이트는 Velo가 꺼져 있어
(커스텀 코드만 사용) **사용자 지정 코드(Custom Code)** 스니펫 두 줄로 이 파일들을 불러옵니다.

## 구성

| 파일 | 역할 |
| --- | --- |
| `rm-daily-talk.css` | 기사 카드·타이포·간격, 상단 3줄 AAA·일러스트, 문장 빌더·어순 칩(긴 칩 줄바꿈), 먼저/다시 듣기 카드, 본문 전 워밍업 퀴즈와 하단 복습 퀴즈, 하단 CTA 카드, 하단 여백, 플로팅 수수료 계산기 버튼 크기 조정 |
| `rm-daily-talk.js` | 리치 텍스트를 비즈니스 뉴스 카드·스몰톡 3단계(SENTENCE BUILDER)·Message House 5단계·옛 4단계·LEVEL UP으로 파싱해 카드로 재구성, 워밍업 1문제와 복습 퀴즈(단어 뜻·빈칸·AAA 순서) 생성, `contentId`/`slug` 노출 숨김, 상단 일러스트 주소줄을 그림으로 올리고, 글 맨 아래 Daily Talk CTA 삽입 |

동작 원리:

1. `contentRich`는 비즈니스 뉴스 카드(`TODAY'S BUSINESS NEWS` + `KEYWORD 1 · …`),
   `STEP 1 · KEY WORDS` … `STEP 5 · AAA IN ACTION`(스몰톡),
   또는 옛 `STEP 5 · MESSAGE HOUSE`(2026-11-21 이전 비즈니스) 제목과 문단으로 게시됩니다
   (`DailyTalkWixPublisher.gs`의 `buildDailyTalkNewsBlocks_` / `buildDailyTalkFiveStepBlocks_`).
2. 스크립트가 그 텍스트를 읽어 카드로 다시 그립니다.
   * 비즈니스 뉴스 카드 — ① `TODAY'S BUSINESS NEWS`(영어 헤드라인·한국어 요약 3~4줄·출처와 날짜)
     ② 카드 아래 `오늘의 키워드 5` 점프 칩 ③ `KEYWORD 1`~`KEYWORD 5` 카드(표현 → 한글 뜻 →
     `뉴스 속 쓰임` → `DRILL 1`·`DRILL 2`: 영어 문장 + 형광펜 패턴 + 한글 해석 + 패턴 칩)
   * 스몰톡 3단계(2026-12-30 개편, 같은 날 05:05 수정, 06:10 의문문 어순 교정) — ① `STEP 1 · KEY WORDS` 단어 3개 ② `STEP 2 · SENTENCE BUILDER`
     문장별 블록(**자연스러운 한국어 문장은 작은 회색 캡션 → 영어 어순 칩을 항상 보이게 → 칩 바로 아래 그 문장의 영어 문장**,
     ①→②→③ 반복. `어순 힌트 보기` 접힘은 없앰. ③ 의문문 칩은 **영어 의문문 구조 그대로** 렌더러가 재정렬하고 ①·② 문장은 건드리지 않음(긴 칩은 카드 안에서 줄바꿈):
     · WH + do/does/did: 의문사 → **조동사(do/does/did) 칩** → 누가(주어) → 한다(본동사) → 나머지 — 12/29 ③ `어떻게(뭐 하면서) → 조동사(do) → 누가(그쪽은) → 한다(보내요) → 무엇을(새해를)`
     · WH + be/조동사/have: 의문사 → 한다 → 누가 → 나머지 · Yes/No do: 조동사 → 누가 → 한다 → 나머지 · Yes/No be/조동사: 한다 → 누가 → 나머지
     · What's/Who's와 주어 의문문(What gets…): 누가/의문사 → 한다 → 나머지. 한국어에 없는 do/does/did는 작은 `조동사` 칩으로 영어 자리에 표시합니다.
     원문의 옛 `STEP 2 KOREAN SENTENCES`·`STEP 3 ENGLISH WORD ORDER`·`STEP 4 ENGLISH SENTENCES` 제목은
     그대로 읽어 새 카드로 다시 그립니다(원문·시트·Apps Script 변경 없음).
   * 비즈니스 Message House 5단계(2026-11-21 이전 비즈니스) — 단어 3개 / 한국어 문장 3개 /
     어순 칩 / 영어 문장 3개 / Conclusion·Reason·Detail·Suggestion (그대로 5단계)
   * LEVEL UP(2026-11-30, 그날 데이터가 있을 때만) — `LEVEL UP · 중급 MESSAGE HOUSE` 제목 아래
     안내 한 줄, `ENGLISH · 7 SENTENCES` 문단들, `핵심 표현 & 문법 포인트` 표현 목록
   * 상단 일러스트(2026-12-06) — `contentRich` 맨 앞의 그림 주소 한 줄을 히어로 카드의 `<img>`로
     올립니다. 주소는 `콘텐츠대기열`의 `HERO_IMAGE_URL`에서 오고(`daily-talk/hero/README.md`),
     주소가 없으면 예전 글과 똑같이 그립니다. 안내문(`SNACK_EN`/`SNACK_KO`)의 줄바꿈은
     `white-space: pre-line`으로 살려, 3줄 AAA 스냅샷이 줄마다 따로 읽힙니다.
   * 옛 비즈니스(2026-11-21 이전) — Conclusion·Reason·Detail·Suggestion 배지 카드
   파싱에 실패하면 **원래 리치 텍스트를 그대로 둡니다**(안전한 기본값).
3. 원문을 숨긴 뒤에만 카드가 보이므로, 스크립트가 없거나 실패해도 글은 읽힙니다.
4. 카드 아래에는 네 장이 이 순서로 붙습니다 — ① **지난 데일리톡 더 보기**, ② **라이언멤버스
   1:1 수업 안내**, ③ **내 영어 유형 찾기**(심리형 진단기 `/rmtailor-psy`), ④ `Ryan Daily Talk`
   무료 신청 CTA. 읽는 사람은 평일 아침 카톡으로 매거진을 열어 본 구독자이므로, 지난 자료로 체류를
   늘리고 실수강 안내를 그 아래에 두며, 아직 결심이 안 선 독자를 위해 무료 진단 카드를 수업 안내
   바로 아래에 두고, 무료 신청 카드는 가장 조용한 마지막 자리로 내렸습니다. 넷 다 **이미 있는
   실서비스 주소**만 가리킵니다(새 도메인·새 폼을 만들지 않음).
5. 퀴즈(2026-12-13) — 본문 **앞**에는 워밍업 1문제, LEVEL UP **뒤**(지난 글 목록 위)에는 복습
   퀴즈를 그립니다. 둘 다 이미 파싱한 카드 데이터만 읽으므로 CMS 칸·시트·서버를 건드리지 않고,
   과거 글과 앞으로 발행될 글 모두 스니펫 SHA만 올리면 함께 생깁니다.
   * **워밍업** — 인트로(3줄 AAA)와 히어로 그림 사이. 스몰톡은 페이지 제목의 밈 이름(`[Small Talk]
     ○○ 와졌어 · …`)을, 비즈니스는 `KEYWORD 1`의 한글 뜻을 크게 보여 주고 "영어로는 뭐라고
     할까요?" 4지선다 1문제. 정답은 STEP 1 첫 단어(비즈니스는 KEYWORD 1 표현)이고, 오답 3개는
     그 글의 다른 단어 → 트랙별 표현 풀 순서로 채웁니다. 고르면 정답 표시와 함께
     `end up · 결국 ~하게 되다`처럼 한 줄 해설이 붙습니다.
   * **복습 퀴즈** — `QUIZ · 오늘의 복습 퀴즈` 카드 하나에 단계별 블록. ①단어 뜻(스몰톡 3개,
     비즈니스는 키워드 5개 중 3개) ②빈칸 채우기(STEP 2 SENTENCE BUILDER 문장에서 그 단어를 `________`로 지우고
     한글 해석과 4지선다 — 비즈니스는 같은 3개 키워드의 패턴 드릴 문장) ③문장 순서(스몰톡 전용:
     Answer·Add·Ask 세 문장을 섞어 놓고 ①②③ 슬롯에 끼워 넣기, 다시 풀기 가능). 블록마다 `0/3`,
     카드 하단에 `3/3 완료` 배지가 채워집니다. 말이 안 되게 얇은 글은 4지선다를 못 채우면
     그 블록을 그리지 않습니다(비즈니스 메시지 하우스 글은 ②까지).
   * 보기 순서는 글 주소와 정답으로 만든 시드로 정해져 **같은 글에서는 항상 같고** 글마다
     다릅니다(새로고침해도 보기가 바뀌지 않음).
6. 대화 음성(2026-12-30) — 스몰톡 글에서 같은 `{slug}.mp3`를 **두 번** 들려줍니다.
   * **LISTEN 1 · `🎧 먼저 들어보기`** — 히어로(3줄 인트로·워밍업·그림) 바로 아래, `STEP 1` 위.
     자막 없이 먼저 가볍게 듣는 블라인드 리스닝 카드(연한 파랑).
   * **LISTEN 2 · `🎧 다시 들어보기 (AAA)`** — `STEP 3 · AAA IN ACTION` 카드 바로 아래.
     방금 본 문장을 대본으로 확인하며 따라 말하는 쉐도잉 카드(AAA와 같은 로즈).
   * 두 카드 모두 재생/일시정지, 진행 바, 0.8x·1.0x 속도, `화자 대본 보기` 토글(기본은 접힘,
     열 때만 `.txt`를 불러옴). 한쪽을 재생하면 다른 쪽은 자동으로 일시정지됩니다.
   * 파일은 `daily-talk/audio/{slug}.mp3`와 같은 이름의 `.txt`(화자 스크립트)이고, 카드는
     `HEAD` 요청 **한 번**이 200일 때만 두 장을 그립니다. 그래서 음성이 없는 옛 글·비즈니스 글은 그대로입니다.
   * 음성 주소는 스크립트와 달리 **커밋 고정이 아니라 브랜치**(`@claude/daily-talk-go-live`)를
     읽으므로, 매일 아침 새 mp3를 올려도 Wix 스니펫 SHA를 다시 바꿀 필요가 없습니다.
   * 자세한 규칙과 생성 명령은 `daily-talk/audio/README.md`에 있습니다.

| 요소 | 링크·데이터 | 이유 |
| --- | --- | --- |
| `지난 데일리톡 더 보기` 목록 | `/sitemap.xml` → 매거진 사이트맵의 `/rm-magazine/{slug}` | CMS 키도 빌드도 없이 지금 발행된 글을 그대로 읽는다. 같은 트랙 우선, 이미 읽는 글과 앞날 글은 제외하고 3개까지 |
| `전체 데일리톡 보기` | `https://www.ryanmembers.com/rm-magazine` | Wix 컬렉션 목록 페이지(제목 그대로 전체 글) |
| `라이언멤버스 수업 알아보기` | `https://www.ryanmembers.com` | 1:1 수업·수강료·시간표·위치·상담이 있는 메인페이지 |
| `내 유형 찾기` (심리형 진단기) | `https://www.ryanmembers.com/rmtailor-psy` | `RM Tailoring System · v2` — 원하는 커리큘럼을 고르고 5가지 상황 반응으로 영어 유형과 처방을 찾는 무료 진단 페이지(이미 라이브). 결과에서 수업 방향이 나오므로 실수강 안내 바로 아래에 둔다 |

지난 글 목록은 사이트맵에서 슬러그(`small-talk-2026-12-04-catching-feelings-fast`)를 읽어
`12.04 · Small Talk · Catching Feelings Fast`로 보여 줍니다. 제목은 그날 기사의 영어 제목 규칙을
그대로 따르고(슬러그 토픽), 사이트맵이 아직 새 글을 못 담았거나 요청이 실패하면 목록 없이
`전체 데일리톡 보기`만 남습니다(글은 그대로 읽힘).

| 요소 | 링크 | 이유 |
| --- | --- | --- |
| `Daily Talk 무료로 받기` (메인 버튼) | `https://www.ryanmembers.com/?dailytalk=1` | 이름·휴대폰·트랙만 받는 전용 화면(`/exec?mode=dailytalk`). 비수강생도 바로 신청할 수 있고 `_DB_등록신청`에 기록을 남기지 않는다 |
| `트랙 변경` | 같은 전용 주소 | 같은 번호로 제출하면 `학생연락처`의 Daily Talk 셀만 바뀐다(`submitDailyTalkOnly`) |
| `카카오톡 채널 추가` | `https://pf.kakao.com/_xkFxexfX/friend` | `BMS_TARGETING=I`라 채널 친구가 아니면 발송되지 않음 |

## Wix 설정 (사용자 지정 코드)

`manage.wix.com → 설정 → 사용자 지정 코드`에서 두 개를 추가합니다.

| 이름 | 위치 | 적용 페이지 | 코드 |
| --- | --- | --- | --- |
| `RM Daily Talk · 기사 스타일` | Head | 선택 페이지 → **Ryan Daily Talk 콘텐츠 (Item)** | `<link>` 한 줄 |
| `RM Daily Talk · 기사 4단계 카드` | Body - 끝 | 선택 페이지 → **Ryan Daily Talk 콘텐츠 (Item)** | `<script>` 한 줄 |

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/batlifer-cmyk/ryan-members-app@<COMMIT_SHA>/wix/rm-magazine/rm-daily-talk.css">
<script src="https://cdn.jsdelivr.net/gh/batlifer-cmyk/ryan-members-app@<COMMIT_SHA>/wix/rm-magazine/rm-daily-talk.js" defer></script>
```

`<COMMIT_SHA>`는 이 파일이 들어 있는 커밋입니다. 스타일을 고칠 때는 커밋을 올리고
스니펫의 SHA만 바꿉니다(커밋 고정 URL이라 캐시가 안전합니다).

현재 라이브(2026-12-30 06:10):

| 파일 | 스니펫 | SHA |
| --- | --- | --- |
| `rm-daily-talk.js` (비즈니스 뉴스 카드 + 스몰톡 3단계(SENTENCE BUILDER, 어순 칩 항상 보임·영어 의문문 어순) + Message House 5단계 + LEVEL UP + 3줄 AAA·일러스트 + 먼저/다시 듣기 카드 + 지난 글·수업 안내·심리형 진단기·CTA) | `RM Daily Talk · 기사 4단계 카드` | `d8e5b0c4082484ce381d66fbcfbc0604de27c1b1` |
| `rm-daily-talk.css` (비즈니스 뉴스/키워드 카드 + LEVEL UP + 히어로 일러스트 + 먼저/다시 듣기 카드 + 문장 빌더·어순 칩 + 하단 지난글·수업·진단기 카드) | `RM Daily Talk · 기사 스타일` | `d8e5b0c4082484ce381d66fbcfbc0604de27c1b1` |

직전 라이브 SHA(2026-12-30 05:30, v2.1 의문사 우선)는 `0a2abc166e7d86e55c12ea0f4db9d3ebb4b016c7`, 그 전(2026-12-30 04:30, 학습 동선 개편 v2)은 `6b634374982434fd3a7a7e182a5846d51d1913e1`, 그 전(2026-12-30 00:56, 대화 음성 카드)은 `3fa9b72affde6280ca581cae5867cd748d28180b`, 그 전(2026-12-13~12-29)은
`b6b93b8bdd5b27fb381dd7c99cd4156f027a422c`, 그 전(2026-12-06)은 `ad97de9504c2a9a6afa6d1e63d613c6d9a3a4715`이다.

2026-12-30 학습 동선 개편이 들어간 커밋은 `6b634374982434fd3a7a7e182a5846d51d1913e1`(`claude/daily-talk-go-live`;
그 직전 코드 커밋 `ca65a9e`는 어순 힌트 탭 영역만 넓힌 CSS 수정)이고, 같은 날 05:05 대표 피드백으로 v2.1
커밋 `e86a3fe`·`0a2abc166e7d86e55c12ea0f4db9d3ebb4b016c7`을 올렸다가, 05:56 대표가 12/29 ③의
`어떻게 → 한다(보내요) → 누가(그쪽은)`가 "How ring in you the new year" 같은 어순이라고 짚어 주어 **v2.2**
커밋 `d8e5b0c4082484ce381d66fbcfbc0604de27c1b1`으로 ③ 의문문 칩 정렬을 영어 의문문 구조(do/does/did는
누가 → 한다, be/조동사는 한다 → 누가, do/does/did는 작은 `조동사` 칩으로 표시)로 고쳐 두 스니펫 SHA를
`d8e5b0c…`로 바꿨다. 라이브(12/29 스몰톡, iPhone UA 320 레이아웃)에서 ③ `어떻게(뭐 하면서) →
조동사(do) → 누가(그쪽은) → 한다(보내요) → 무엇을(새해를)`·넘침 0을 확인했다(자세한 수치는
`work/dailytalk-layout-v2/v2.2-mobile-check.md`). 음성 mp3는 스니펫 SHA가 아니라 브랜치를 읽으므로 새 날의
음성을 올려도 스니펫을 다시 바꾸지 않는다.

같은 날 Apps Script `DailyTalkContentGenerator` v91(2026-12-30 06:08 KST)의 ③ 의문문 규칙도 영어 어순으로
고쳤다 — WH+do/does/did는 의문사 → 누가 → 한다 → 나머지, WH+be/조동사는 의문사 → 한다 → 누가 → 나머지,
Yes/No do 질문은 누가 → 한다, Yes/No be 질문은 한다 → 누가. 검증기도 do 질문에서 `한다`가 `누가` 앞에
오면 거부(v2.1의 "모든 의문문은 한다가 먼저" 규칙 제거). 프롬프트와 검증기 모두 같은 규칙이다.

스니펫 이름(`RM Daily Talk · 기사 4단계 카드`)은 2026-11-20 5단계 개편, 2026-11-21 비즈니스
Message House 개편, 같은 날 비즈니스 뉴스 카드 개편 뒤에도 바꾸지 않고 SHA만 올렸습니다. 이 스니펫 하나가
비즈니스 뉴스 카드(뉴스 브리핑 + 키워드 5 + 드릴 10문장), 5단계 AAA 스몰톡 기사, Message House
비즈니스 기사, 옛 4단계 기사를 모두 그립니다.
| — | `Ryan Members English Passport Preview` | `wix/custom-code/rm-overlay.html` (`?passport=1` / `?dailytalk=1` 전체화면 오버레이) |

## 확인

```bash
# 390×844 모바일 화면으로 실제 페이지 확인
node .scratch/pw/inject.js <url> out.png 390   # 로컬 주입 확인(개발용)
```

실서비스 확인은 `https://www.ryanmembers.com/rm-magazine/{slug}` 를 휴대폰으로 열어
① 카드 흐름(먼저 들어보기 → STEP 1~3 → 다시 들어보기) ② 제목 아래 `contentId`/`slug` 미노출
③ 하단 문단이 플로팅 버튼에 가리지 않는지를 봅니다.

로컬에서는 게시 코드와 렌더러를 그대로 붙여 확인합니다(브라우저 없이 jsdom):

```bash
node .domtest/magazine-dom.js      # 5단계·4단계·비즈니스 뉴스·STEP 없는 글 렌더 + 퀴즈 클릭 검사
```

## SEO·GEO (2026-12-07)

검색엔진과 AI 검색이 읽는 값은 Velo 없이 **Wix 대시보드의 「SEO 설정 → Ryan Daily Talk 콘텐츠 (Item)」**
에서 동적 필드 변수로 붙습니다. 서버가 그리는 초기 HTML(`<head>`)에 그대로 실리므로 크롤러가
자바스크립트를 실행하지 않아도 읽힙니다.

| 위치 | 설정 | 쓰는 값 |
| --- | --- | --- |
| 기본 설정 및 SNS 공유 → 메타 설명 | `seoDescription` 변수 | 그 글의 120~155자 요약 |
| 〃 → og:description | 메타 설명을 그대로 따름 | 〃 |
| 〃 → og:image | `heroImageUrl` 변수 | 히어로 일러스트(없으면 브랜드 이미지) |
| 구조화된 데이터 마크업 | `Ryan Daily Talk Article` (Article) | 제목·요약·이미지·발행일·발행자·원문 URL |
| 〃 | `Ryan Daily Talk FAQ topic` (FAQPage) | "오늘의 데일리톡 표현은 무엇인가요?" → `topicKo` |
| 〃 | `Ryan Daily Talk FAQ english` (FAQPage) | "오늘의 표현은 영어로 어떻게 말하나요?" → `snackEn` |

`seoDescription`·`heroImageUrl`·`publishedIso`는 컬렉션의 텍스트 입력란으로, `DailyTalkWixPublisher`가
발행할 때 자동으로 채웁니다(발행일은 날짜 입력란이라 SEO 변수에 나오지 않아 `publishedIso`를 따로 씁니다).
비즈니스 카드는 스낵 칸이 비어 있어 발행기가 뉴스 카드의 영어 헤드라인과 한국어 요약 3줄로 채웁니다.

주의: Wix CMS 「아이템 가져오기」는 **ID가 같은 항목을 통째로 덮어씁니다**(부분 수정 아님).
여러 입력란을 고칠 때는 내보낸 CSV 전체에 값을 채워 다시 가져와야 다른 값이 지워지지 않습니다.
