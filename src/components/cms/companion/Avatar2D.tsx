import { useEffect, useState } from 'react';

export type Emotion =
  | 'neutral'
  | 'happy'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'shy'
  | 'thinking';
export type TouchPart = 'head' | 'face' | 'body';

/**
 * What any renderer of the character takes. The SVG one is first; a three.js
 * (VRM) one can take the same props later.
 */
export type AvatarProps = {
  emotion: Emotion;
  /** How open the mouth is, 0–1 (speech drives it). */
  mouth: number;
  /** Where to look, -1–1 on each axis. */
  look: { x: number; y: number };
  onTouch?: (part: TouchPart) => void;
};

// Brow tilt (deg, inner end) and lift per emotion.
const BROWS: Record<Emotion, [number, number]> = {
  neutral: [0, 0],
  happy: [-4, -3],
  sad: [-14, -2],
  angry: [16, 4],
  surprised: [0, -10],
  shy: [-8, 0],
  thinking: [6, -2],
};

/** An original 2D character drawn in SVG: blinks, breathes, follows a look. */
export function Avatar2D({ emotion, mouth, look, onTouch }: AvatarProps) {
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    let timer = 0;
    const next = () => {
      timer = window.setTimeout(
        () => {
          setBlink(true);
          window.setTimeout(() => setBlink(false), 120);
          next();
        },
        2500 + Math.random() * 3000
      );
    };
    next();
    return () => window.clearTimeout(timer);
  }, []);

  const gaze =
    emotion === 'thinking'
      ? { x: -0.6, y: -0.7 }
      : emotion === 'shy'
        ? { x: 0.3, y: 0.6 }
        : look;
  const ix = gaze.x * 7;
  const iy = gaze.y * 5;
  const [tilt, lift] = BROWS[emotion];
  const closedEyes = emotion === 'happy' && mouth < 0.1;
  const eyeScale = blink ? 0.08 : emotion === 'surprised' ? 1.15 : 1;
  const blush = emotion === 'shy' ? 0.85 : emotion === 'happy' ? 0.5 : 0.25;
  const open = Math.max(0, Math.min(1, mouth));
  // Closed mouth: a smile, flat or a frown.
  const curve =
    emotion === 'sad' || emotion === 'angry'
      ? -6
      : emotion === 'thinking' || emotion === 'surprised'
        ? 0
        : 7;
  const touch = (part: TouchPart) => () => onTouch?.(part);

  const eye = (cx: number, side: 1 | -1) =>
    closedEyes ? (
      <path
        d={`M${cx - 20} 262 q20 -18 40 0`}
        stroke="#3a2d5a"
        strokeWidth="6"
        fill="none"
        strokeLinecap="round"
      />
    ) : (
      <g
        style={{
          transform: `scaleY(${eyeScale})`,
          transformOrigin: `${cx}px 262px`,
          transition: 'transform 80ms',
        }}
      >
        <ellipse cx={cx} cy={262} rx={21} ry={27} fill="#fff" />
        <ellipse cx={cx + ix} cy={264 + iy} rx={15} ry={20} fill="#5b4a8a" />
        <ellipse cx={cx + ix} cy={266 + iy} rx={8} ry={11} fill="#2c2147" />
        <circle cx={cx + ix + 5 * side} cy={255 + iy} r={5} fill="#fff" />
        <path
          d={`M${cx - 23} 240 q23 -12 46 0`}
          stroke="#3a2d5a"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    );

  return (
    <svg
      className="companion-avatar"
      viewBox="0 0 400 560"
      role="img"
      aria-label={`角色，表情：${emotion}`}
    >
      <g className="companion-breath">
        {/* Back hair and body */}
        <path
          d="M78 300c0-150 56-236 122-236s122 86 122 236v200H78z"
          fill="#4a3a6e"
        />
        <path
          d="M60 560c6-88 60-130 140-130s134 42 140 130z"
          fill="#8f7fe0"
          onClick={touch('body')}
          data-touch="body"
        />
        <path d="M150 440l50 46 50-46z" fill="#fff" />
        <rect x="182" y="370" width="36" height="70" rx="14" fill="#f8dccf" />
        {/* Face */}
        <ellipse
          cx="200"
          cy="270"
          rx="112"
          ry="124"
          fill="#ffe9de"
          onClick={touch('face')}
          data-touch="face"
        />
        <ellipse
          cx="146"
          cy="312"
          rx="20"
          ry="10"
          fill="#f6a6b2"
          opacity={blush}
        />
        <ellipse
          cx="254"
          cy="312"
          rx="20"
          ry="10"
          fill="#f6a6b2"
          opacity={blush}
        />
        {eye(156, 1)}
        {eye(244, -1)}
        {/* Brows: the inner ends tilt with the mood */}
        <path
          d="M132 214 q24 -10 46 0"
          stroke="#3a2d5a"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          style={{
            transform: `translateY(${lift}px) rotate(${tilt}deg)`,
            transformOrigin: '178px 214px',
            transition: 'transform 200ms',
          }}
        />
        <path
          d="M222 214 q24 -10 46 0"
          stroke="#3a2d5a"
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
          style={{
            transform: `translateY(${lift}px) rotate(${-tilt}deg)`,
            transformOrigin: '222px 214px',
            transition: 'transform 200ms',
          }}
        />
        {/* Mouth */}
        {open > 0.05 ? (
          <ellipse
            cx="200"
            cy={334}
            rx={10 + open * 5}
            ry={3 + open * 13}
            fill="#c0566a"
          />
        ) : (
          <path
            d={`M186 332 q14 ${curve} 28 0`}
            stroke="#c0566a"
            strokeWidth="5"
            fill="none"
            strokeLinecap="round"
          />
        )}
        {/* Bangs: touching the hair is a pat on the head */}
        <path
          d="M84 260c10-120 60-180 116-180s106 60 116 180c-40-26-70-70-84-110-26 54-90 96-148 110z"
          fill="#4a3a6e"
          onClick={touch('head')}
          data-touch="head"
        />
        <path d="M200 82c-4-30 14-46 30-40-18 6-22 22-20 40z" fill="#4a3a6e" />
        <path
          d="M292 120c0-12 16-18 22-6 6-12 22-6 22 6 0 14-22 26-22 26s-22-12-22-26z"
          fill="#ff8fab"
        />
      </g>
    </svg>
  );
}
