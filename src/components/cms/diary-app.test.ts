import { expect, test } from 'vitest';
import { isVideoSrc } from '../../lib/image-files';
import {
  diaryCover,
  diaryDateLine,
  diaryMonths,
  diaryPeriods,
  diaryPhotos,
  diaryRuler,
  diarySegments,
  diaryText,
  diaryWeeks,
  diaryYearGrid,
  highlightEntries,
  latestDate,
  monthGrid,
  needsDiaryTime,
  pastYears,
  randomDay,
  reviewStats,
  searchSnippet,
  timedBlocks,
  weekStart,
  yearReviewYears,
} from './DiaryApp';
import { recapSlides, reviewSlides } from './DiaryStory';

const entry = (day: string) => ({
  day,
  path: `${day}.mdx`,
  id: day,
  markdown: 'x',
});

test('pastYears lists every earlier year back to the first written, newest first', () => {
  expect(
    pastYears('2026-12-24', [entry('2025-12-24'), entry('2022-12-24')]).map(
      ({ year, day, entry }) => [year, day, Boolean(entry)]
    )
  ).toEqual([
    [2025, '2025-12-24', true],
    [2024, '2024-12-24', false],
    [2023, '2023-12-24', false],
    [2022, '2022-12-24', true],
  ]);
  // Nothing earlier written: no strip.
  expect(pastYears('2026-12-24', [entry('2026-12-24')])).toEqual([]);
});

test('diaryDateLine shows the weekday and the lunar date', () => {
  expect(diaryDateLine('2026-12-24')).toBe('12月24日 星期四 · 農曆冬月16日');
});

test('diary photos come out of the words and resolve beside the page', () => {
  const markdown =
    '<br />\n\n早上去海邊。\n\n<NoteImage src="2026-12-24/sea.jpg" alt="海" />\n\n![](./cat.png)\n';
  expect(diaryPhotos(markdown, 'diary/每日筆記/2026-12-24.mdx')).toEqual([
    `/api/workspace/assets?path=${encodeURIComponent('diary/每日筆記/2026-12-24/sea.jpg')}`,
    `/api/workspace/assets?path=${encodeURIComponent('diary/每日筆記/cat.png')}`,
  ]);
  expect(diaryText(markdown)).toBe('早上去海邊。');
});

test('search snippets centre on the first match', () => {
  const text = `${'甲'.repeat(60)}平安夜${'乙'.repeat(60)}`;
  const snippet = searchSnippet(text, '平安');
  expect(snippet.startsWith('…')).toBe(true);
  expect(snippet.endsWith('…')).toBe(true);
  expect(snippet).toContain('平安夜');
  expect(searchSnippet('短短一句', '找不到')).toBe('短短一句');
});

test('diaryMonths groups days by year and month, newest first', () => {
  expect(
    diaryMonths(['2025-12-24', '2026-12-25', '2026-09-27', '2026-12-24'])
  ).toEqual([
    {
      year: '2026',
      months: [
        { month: '12', days: ['2026-12-25', '2026-12-24'] },
        { month: '09', days: ['2026-09-27'] },
      ],
    },
    { year: '2025', months: [{ month: '12', days: ['2025-12-24'] }] },
  ]);
});

test('written days group into Monday-to-Sunday weeks, newest week first', () => {
  expect(weekStart('2026-12-27')).toBe('2026-12-21');
  expect(weekStart('2026-12-21')).toBe('2026-12-21');
  expect(weekStart('2027-01-01')).toBe('2026-12-28');
  const weeks = diaryWeeks(
    ['2026-12-25', '2026-12-21', '2027-01-02', '2026-12-14'].map((day) =>
      entry(day)
    )
  );
  expect(
    weeks.map((week) => [week.from, week.to, week.entries.map((e) => e.day)])
  ).toEqual([
    ['2026-12-28', '2027-01-03', ['2027-01-02']],
    ['2026-12-21', '2026-12-27', ['2026-12-21', '2026-12-25']],
    ['2026-12-14', '2026-12-20', ['2026-12-14']],
  ]);
});

test('diary text shows bookmarks as links and drops other component tags', () => {
  expect(
    diaryText(
      '去 <Mark bg="blue">淞Pinesteak</Mark> 吃飯\n\n<Bookmark url="https://maps.app.goo.gl/x" title="淞Pinesteak" description="" />\n\n<Bookmark url="https://a.example/" />'
    )
  ).toBe(
    '去 淞Pinesteak 吃飯\n\n[淞Pinesteak](https://maps.app.goo.gl/x)\n\n[https://a.example/](https://a.example/)'
  );
});

test('a day reads as words and photo groups in written order', () => {
  const asset = (name: string) =>
    `/api/workspace/assets?path=${encodeURIComponent(`d/${name}`)}`;
  expect(
    diarySegments(
      '去吃飯\n\n<ImageCarousel>\n<NoteImage src="a.jpg" />\n<NoteImage src="b.jpg" />\n</ImageCarousel>\n\n很好吃\n\n![](c.jpg)\n',
      'd/2026-12-24.mdx'
    )
  ).toEqual([
    { kind: 'text', text: '去吃飯' },
    { kind: 'photos', urls: [asset('a.jpg'), asset('b.jpg')] },
    { kind: 'text', text: '很好吃' },
    { kind: 'photos', urls: [asset('c.jpg')] },
  ]);
});

test('a video slide is kept with the photos and recognised as video', () => {
  const [photos] = diarySegments('<NoteImage src="clip.mp4" />', 'd/a.mdx');
  expect(photos).toEqual({
    kind: 'photos',
    urls: [`/api/workspace/assets?path=${encodeURIComponent('d/clip.mp4')}`],
  });
  expect(
    photos.kind === 'photos' && photos.urls.every((url) => isVideoSrc(url))
  ).toBe(true);
  expect(isVideoSrc('a.jpg')).toBe(false);
});

test('隨機一天 picks a written day before today', () => {
  const days = ['2026-12-26', '2026-12-25', '2025-03-01', '2024-07-09'];
  expect(randomDay(days, '2026-12-25', () => 0)).toBe('2025-03-01');
  expect(randomDay(days, '2026-12-25', () => 0.99)).toBe('2024-07-09');
  expect(randomDay(['2026-12-25'], '2026-12-25')).toBe('2026-12-25');
});

test('回顧 stats count days, characters and the usual hour, with no streaks', () => {
  const at = (h: number) => new Date(2026, 11, 1, h, 5).toISOString();
  const day = (markdown: string, h?: number) => ({
    ...entry('2026-12-01'),
    markdown,
    updatedAt: h === undefined ? undefined : at(h),
  });
  expect(
    reviewStats([
      day('今天 很好', 22),
      day('![](a.jpg)\n晚餐', 22),
      day('早', 8),
    ])
  ).toBe('寫了 3 天 · 7 字 · 多在晚上 10 點寫');
  expect(reviewStats([day('字'.repeat(12000))])).toBe('寫了 1 天 · 1.2 萬字');
});

test('paragraphs starting with a time read as timed rows', () => {
  expect(
    timedBlocks(
      '早上醒來\n\n還很睏\n\n7:40 出門\n\n12:05 午餐 **拉麵**\n\n晚上補記'
    )
  ).toEqual([
    { text: '早上醒來\n\n還很睏' },
    { time: '07:40', text: '出門' },
    { time: '12:05', text: '午餐 **拉麵**' },
    { text: '晚上補記' },
  ]);
  // A time in the middle of a sentence is just text.
  expect(timedBlocks('約 7:40 出門')).toEqual([{ text: '約 7:40 出門' }]);
});

test('a day’s representative photo is the chosen one, else its first picture', () => {
  const markdown =
    '<NoteImage src="./clip.mp4" />\n\n![](./a.jpg)\n\n![](./b.jpg)\n';
  const day = { ...entry('2026-12-20'), markdown };
  expect(diaryCover(day)).toMatch(/a\.jpg/);
  expect(diaryCover({ ...day, diaryCover: './b.jpg' })).toMatch(/b\.jpg/);
  // A cover no longer in the entry falls back to the first picture.
  expect(diaryCover({ ...day, diaryCover: './gone.jpg' })).toMatch(/a\.jpg/);
  expect(diaryCover({ ...day, markdown: '沒有照片' })).toBeUndefined();
});

test('a story plays each photo, then each passage, day by day', async () => {
  const { storySlides, slideDuration } = await import('./DiaryStory');
  const slides = storySlides([
    {
      ...entry('2024-12-25'),
      markdown:
        '早上\n\n![](./a.jpg)\n\n<NoteImage src="./b.mp4" />\n\n晚上 [連結](https://x.y)',
    },
    { ...entry('2025-12-25'), markdown: '只有字' },
  ]);
  expect(slides.map((s) => [s.day.slice(0, 4), s.kind])).toEqual([
    ['2024', 'text'],
    ['2024', 'photo'],
    ['2024', 'video'],
    ['2024', 'text'],
    ['2025', 'text'],
  ]);
  expect(slides[3]).toMatchObject({ text: '晚上 連結' });
  expect(slideDuration({ day: 'x', kind: 'photo', src: 'a' })).toBe(5000);
  expect(slideDuration({ day: 'x', kind: 'text', text: '短' })).toBe(4000);
});

test('a month grid starts on Monday and pads to whole weeks', () => {
  const cells = monthGrid('2026-12');
  // 2026-12-01 is a Tuesday: one blank before it.
  expect(cells.slice(0, 2)).toEqual(['', '2026-12-01']);
  expect(cells.filter(Boolean)).toHaveLength(31);
  expect(cells.length % 7).toBe(0);
  expect(monthGrid('2027-02').filter(Boolean).at(-1)).toBe('2027-02-28');
});

test('a highlight plays the days carrying its #tag, oldest first', () => {
  const day = (d: string, markdown: string) =>
    ({ day: d, markdown, path: `${d}.mdx` }) as Parameters<
      typeof highlightEntries
    >[0][number];
  const list = highlightEntries(
    [
      day('2026-03-02', '去 #京都'),
      day('2025-01-01', '#京都 初詣'),
      day('2026-03-03', '在家'),
    ],
    '京都'
  );
  expect(list.map((entry) => entry.day)).toEqual(['2025-01-01', '2026-03-02']);
});

test('a recap opens with a summary, then one slide per day', () => {
  const entry = (day: string, markdown: string) =>
    ({ day, markdown, path: `d/${day}.mdx` }) as Parameters<
      typeof recapSlides
    >[0][number];
  const slides = recapSlides(
    [
      entry(
        '2026-12-01',
        '早上 #跑步\n\n<NoteImage src="a.jpg" alt="" />\n\n晚上'
      ),
      entry('2026-12-02', '只有字 #跑步 #讀書'),
    ],
    '2026 年 12 月'
  );
  expect(slides[0]).toMatchObject({
    kind: 'text',
    text: '2026 年 12 月\n寫了 2 天 · 1 張照片\n最常寫 #跑步 #讀書',
  });
  expect(slides.slice(1).map((slide) => slide.kind)).toEqual(['photo', 'text']);
});

test('回顧 groups written days by month or year, newest first', () => {
  const entry = (day: string) =>
    ({ day, markdown: day, path: `d/${day}.mdx` }) as Parameters<
      typeof diaryPeriods
    >[0][number];
  const days = ['2025-12-24', '2026-12-20', '2026-11-03', '2026-12-01'].map(
    entry
  );
  expect(
    diaryPeriods(days, 'month').map((item) => [
      item.year,
      item.title,
      item.entries.length,
    ])
  ).toEqual([
    ['2026', '12 月', 2],
    ['2026', '11 月', 1],
    ['2025', '12 月', 1],
  ]);
  expect(diaryPeriods(days, 'day').map((item) => item.title)).toEqual([
    '12/20 週日',
    '12/1 週二',
    '11/3 週二',
    '12/24 週三',
  ]);
  expect(diaryPeriods(days, 'year').map((item) => item.title)).toEqual([
    '2026 年',
    '2025 年',
  ]);
  // A week keeps its year, so 2025's December is not mixed into 2026's.
  expect(diaryPeriods(days, 'week').map((item) => item.year)).toEqual([
    '2026',
    '2026',
    '2026',
    '2025',
  ]);
});

test('diaryRuler lists this year and every earlier one with written and empty counts', () => {
  const ruler = diaryRuler('2026-12-24', [
    entry('2026-12-24'),
    entry('2025-12-24'),
    entry('2022-12-24'),
  ]);
  expect(ruler.rows.map((row) => [row.year, Boolean(row.entry)])).toEqual([
    [2026, true],
    [2025, true],
    [2024, false],
    [2023, false],
    [2022, true],
  ]);
  expect([ruler.written, ruler.empty, ruler.from, ruler.to]).toEqual([
    3, 2, 2022, 2026,
  ]);
});

test('diaryYearGrid counts the years written on each date, up to today', () => {
  const grid = diaryYearGrid(
    ['2024-12-24', '2025-12-24', '2026-12-24', '2025-03-01', '2026-12-30'],
    '2026-12-26'
  );
  expect(grid.years).toBe(3);
  expect(grid.counts.get('12-24')).toBe(3);
  expect(grid.counts.get('03-01')).toBe(1);
  expect(grid.counts.has('12-30')).toBe(false);
});

test('latestDate picks the latest occurrence up to today', () => {
  expect(latestDate('12-24', '2026-12-26')).toBe('2026-12-24');
  expect(latestDate('12-30', '2026-12-26')).toBe('2025-12-30');
  expect(latestDate('02-29', '2026-12-26')).toBe('2024-02-29');
});

test('年度回顧 buttons: years with one, this year, and last year in January', () => {
  expect(yearReviewYears([2024], '2026-12-26')).toEqual([2026, 2024]);
  expect(yearReviewYears([2026], '2026-12-26')).toEqual([2026]);
  expect(yearReviewYears([], '2027-01-03')).toEqual([2027, 2026]);
});

test('a 年度回顧 story plays its videos and photos first, then its words', () => {
  const slides = reviewSlides({
    day: '',
    id: 'r',
    path: 'ws/2026-年度回顧.mdx',
    markdown:
      '今年很忙。\n\n<NoteImage src="2026-年度回顧/a.jpg" alt="" />\n\n最後一段。\n\n<NoteImage src="2026-年度回顧/reel.mp4" alt="" />',
  });
  expect(slides.map((slide) => slide.kind)).toEqual([
    'photo',
    'video',
    'text',
    'text',
  ]);
  expect(slides.every((slide) => slide.day === '')).toBe(true);
});

test('coming back after 30 minutes starts a timed line', () => {
  const now = new Date('2026-12-26T21:00:00+08:00');
  expect(needsDiaryTime('早上的事', '2026-12-26T20:00:00+08:00', now)).toBe(
    true
  );
  expect(needsDiaryTime('早上的事', '2026-12-26T20:45:00+08:00', now)).toBe(
    false
  );
  expect(needsDiaryTime('', '2026-12-26T08:00:00+08:00', now)).toBe(false);
});

test('a summarized day plays its photos, then one card with its title and summary', async () => {
  const { storySlides } = await import('./DiaryStory');
  const slides = storySlides([
    {
      ...entry('2024-12-25'),
      markdown: '早上\n\n![](./a.jpg)\n\n晚上',
      summary: '吃了拉麵。',
      summaryTitle: '拉麵',
    },
  ]);
  expect(slides.map((s) => s.kind)).toEqual(['photo', 'text']);
  expect(slides[1]).toMatchObject({ text: '拉麵\n吃了拉麵。' });
});

test('the greeting picks the newest open follow-up from the last 7 days', async () => {
  const { pickFollowUp } = await import('./DiaryApp');
  const days = [
    { ...entry('2026-12-20'), followUp: '太舊' },
    { ...entry('2026-12-25'), followUp: '舊一點' },
    { ...entry('2026-12-27'), followUp: '最新' },
    { ...entry('2026-12-28') },
  ];
  expect(pickFollowUp(days, '2026-12-28', [])).toEqual({
    day: '2026-12-27',
    question: '最新',
  });
  expect(pickFollowUp(days, '2026-12-28', ['2026-12-27'])?.question).toBe(
    '舊一點'
  );
  expect(
    pickFollowUp(days, '2026-12-28', ['2026-12-27', '2026-12-25'])
  ).toBeUndefined();
});

test('an AI answer shows its source dates as links', async () => {
  const { answerParts } = await import('./DiaryAi');
  expect(answerParts('**一蘭** [2026-12-20]，還有 [2026-12-21]')).toEqual([
    { text: '一蘭 ' },
    { day: '2026-12-20' },
    { text: '，還有 ' },
    { day: '2026-12-21' },
    { text: '' },
  ]);
});

test('an answer read back from its chat file loses the MDX escapes', async () => {
  const { answerParts } = await import('./DiaryAi');
  expect(answerParts('a \\<b\\> \\{c\\}')).toEqual([{ text: 'a <b> {c}' }]);
});
