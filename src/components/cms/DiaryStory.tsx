import { Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { diaryTags } from '../../lib/diary-tags';
import { isVideoSrc } from '../../lib/image-files';
import {
  type DiaryEntry,
  diaryCover,
  diaryDateLine,
  diarySegments,
} from './DiaryApp';

export type StorySlide =
  | { day: string; kind: 'photo' | 'video'; src: string }
  | { day: string; kind: 'text'; text: string };

/** Plain words for a text card: links keep their label, marks are dropped. */
const plain = (text: string) =>
  text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/^#{1,6}\s+/gm, '');

/** Entries as story slides, in the order given: every photo, then each passage. */
export function storySlides(entries: DiaryEntry[]): StorySlide[] {
  return entries.flatMap((entry) => {
    const slides = diarySegments(entry.markdown, entry.path).flatMap(
      (segment): StorySlide[] =>
        segment.kind === 'photos'
          ? segment.urls.map((src) => ({
              day: entry.day,
              kind: isVideoSrc(src) ? 'video' : 'photo',
              src,
            }))
          : entry.summary
            ? []
            : [{ day: entry.day, kind: 'text', text: plain(segment.text) }]
    );
    // A summarized day tells its story in one card, after its photos.
    return entry.summary
      ? [
          ...slides,
          {
            day: entry.day,
            kind: 'text',
            text: [entry.summaryTitle, entry.summary]
              .filter(Boolean)
              .join('\n'),
          },
        ]
      : slides;
  });
}

/**
 * A month's or year's recap: a summary card (days, photos, top #tags), then
 * one slide per day, its chosen photo or else its first passage.
 */
export function recapSlides(given: DiaryEntry[], title: string): StorySlide[] {
  const entries = [...given].sort((a, b) => a.day.localeCompare(b.day));
  const days = storySlides(entries);
  const photos = days.filter((slide) => slide.kind !== 'text').length;
  const counts = new Map<string, number>();
  for (const entry of entries)
    for (const tag of new Set(diaryTags(entry.markdown)))
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const top = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([tag]) => `#${tag}`);
  const summary = [
    title,
    `寫了 ${entries.length} 天 · ${photos} 張照片`,
    ...(top.length ? [`最常寫 ${top.join(' ')}`] : []),
  ].join('\n');
  return [
    // No day: the summary shows the recap's name and has no day to open.
    { day: '', kind: 'text', text: summary },
    ...entries.flatMap((entry): StorySlide[] => {
      const cover = diaryCover(entry);
      if (cover) return [{ day: entry.day, kind: 'photo', src: cover }];
      const first = days.find(
        (slide) => slide.day === entry.day && slide.kind === 'text'
      );
      return first ? [first] : [];
    }),
  ];
}

/**
 * A 年度回顧 as a story: its videos and photos first (the reel is the point),
 * then its passages. No day: the header shows the story's name.
 */
export function reviewSlides(entry: DiaryEntry): StorySlide[] {
  const all = storySlides([entry]).map((slide) => ({ ...slide, day: '' }));
  return [
    ...all.filter((slide) => slide.kind !== 'text'),
    ...all.filter((slide) => slide.kind === 'text'),
  ];
}

/** How long a slide stays: 5 s for a photo, longer for more words (4–10 s). */
export function slideDuration(slide: StorySlide) {
  if (slide.kind !== 'text') return 5000;
  return Math.min(10000, Math.max(4000, slide.text.length * 60));
}

/**
 * Instagram-style story player: tap right / left for the next / previous
 * slide, hold to pause, swipe down or ✕ to close. Videos play to their end.
 */
export function DiaryStory({
  entries,
  label,
  recap,
  given,
  onOpenPage,
  onOpenDay,
  onClose,
}: {
  entries: DiaryEntry[];
  label: string;
  /** A recap title: play a summary, then one slide per day. */
  recap?: string;
  /** Slides made elsewhere (a 年度回顧). */
  given?: StorySlide[];
  /** Slides without a day open this page instead (開啟年度回顧). */
  onOpenPage?: () => void;
  onOpenDay: (day: string) => void;
  onClose: () => void;
}) {
  const [slides] = useState(
    () => given ?? (recap ? recapSlides(entries, recap) : storySlides(entries))
  );
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const press = useRef<{ x: number; y: number; at: number }>(undefined);
  const slide = slides[index];

  useEffect(() => {
    dialog.current?.showModal();
    // Focus the story, not its ✕, so no focus ring shows on open.
    dialog.current?.focus();
  }, []);

  const go = (step: number) => {
    const next = index + step;
    if (next >= slides.length) dialog.current?.close();
    else {
      setIndex(Math.max(0, next));
      setProgress(0);
    }
  };
  const goRef = useRef(go);
  goRef.current = go;

  // A photo or text card advances on a timer that pausing holds.
  // biome-ignore lint/correctness/useExhaustiveDependencies: progress is read once when the timer (re)starts.
  useEffect(() => {
    if (!slide || slide.kind === 'video' || paused) return;
    const total = slideDuration(slide);
    const start = performance.now() - progress * total;
    let frame = 0;
    const tick = (now: number) => {
      const done = (now - start) / total;
      if (done >= 1) return goRef.current(1);
      setProgress(done);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [slide, paused]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new slide mounts a new video to start.
  useEffect(() => {
    const node = video.current;
    if (!node) return;
    if (paused) node.pause();
    else void node.play().catch(() => {});
  }, [paused, index]);

  // Load the next photo early so the change is instant.
  useEffect(() => {
    const next = slides[index + 1];
    if (next?.kind === 'photo') new Image().src = next.src;
  }, [slides, index]);

  if (!slide) return null;
  const group = slides
    .map((item, at) => ({ item, at }))
    .filter(({ item }) => item.day === slide.day);
  return (
    <dialog
      ref={dialog}
      className="diary-story"
      aria-label={label}
      tabIndex={-1}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') go(1);
        else if (event.key === 'ArrowLeft') go(-1);
        else if (event.key === ' ') setPaused((value) => !value);
        else return;
        event.preventDefault();
      }}
    >
      <div className="diary-story-bars" aria-hidden="true">
        {group.map(({ at }) => (
          <span key={at}>
            <i
              style={{
                width: `${at < index ? 100 : at > index ? 0 : progress * 100}%`,
              }}
            />
          </span>
        ))}
      </div>
      <header className="diary-story-head">
        <strong>
          {slide.day
            ? `${slide.day.slice(0, 4)} 年 ${diaryDateLine(slide.day).split(' · ')[0]}`
            : label}
        </strong>
        {slide.kind === 'video' && (
          <button
            type="button"
            aria-label={muted ? '開啟聲音' : '關閉聲音'}
            onClick={() => setMuted((value) => !value)}
          >
            {muted ? (
              <VolumeX size={20} aria-hidden="true" />
            ) : (
              <Volume2 size={20} aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="button"
          aria-label="關閉"
          onClick={() => dialog.current?.close()}
        >
          <X size={22} aria-hidden="true" />
        </button>
      </header>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: taps mirror the keyboard arrows and the buttons. */}
      <div
        className="diary-story-stage"
        aria-live="polite"
        onPointerDown={(event) => {
          press.current = {
            x: event.clientX,
            y: event.clientY,
            at: performance.now(),
          };
          setPaused(true);
        }}
        onPointerCancel={() => setPaused(false)}
        onPointerUp={(event) => {
          const start = press.current;
          press.current = undefined;
          setPaused(false);
          if (!start) return;
          if (event.clientY - start.y > 80) return dialog.current?.close();
          // A long press only pauses.
          if (performance.now() - start.at > 300) return;
          const width = event.currentTarget.clientWidth;
          go(event.clientX < width / 3 ? -1 : 1);
        }}
      >
        {slide.kind === 'text' ? (
          <p key={index} className="diary-story-text">
            {slide.text}
          </p>
        ) : slide.kind === 'photo' ? (
          <img
            key={index}
            src={slide.src}
            alt={`${slide.day} 的照片`}
            draggable={false}
          />
        ) : (
          // biome-ignore lint/a11y/useMediaCaption: personal videos have no captions
          <video
            key={index}
            ref={video}
            src={slide.src}
            aria-label={`${slide.day} 的影片`}
            autoPlay
            playsInline
            muted={muted}
            onTimeUpdate={(event) =>
              setProgress(
                event.currentTarget.currentTime /
                  (event.currentTarget.duration || 1)
              )
            }
            onEnded={() => go(1)}
          />
        )}
      </div>
      <footer className="diary-story-foot" hidden={!slide.day && !onOpenPage}>
        <button
          type="button"
          onClick={() => {
            if (slide.day) onOpenDay(slide.day);
            else onOpenPage?.();
            dialog.current?.close();
          }}
        >
          {slide.day ? '開啟這天' : '開啟全文'}
        </button>
      </footer>
    </dialog>
  );
}
