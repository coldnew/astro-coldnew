import { useEffect, useState } from 'react';

export type Emotion =
  | 'neutral'
  | 'happy'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'shy'
  | 'thinking';
export type Action = 'nod' | 'tilt' | 'wave';
export type Viseme = 'aa' | 'ih' | 'ou';
export type TouchPart = 'head' | 'face' | 'body';
export type Appearance = {
  hair: 'long' | 'bob' | 'twintails' | 'ponytail' | 'short';
  hairColor: string;
  eyeColor: string;
  skin: string;
  renderer: 'svg' | '3d' | 'vrm';
  outfit: 'vneck' | 'hoodie' | 'sailor';
  outfitColor: string;
  accessory: 'heart' | 'ribbon' | 'glasses' | 'flower' | 'none';
};
export const DEFAULT_APPEARANCE: Appearance = {
  hair: 'long',
  hairColor: '#4a3a6e',
  eyeColor: '#5b4a8a',
  skin: '#ffe9de',
  renderer: 'svg',
  outfit: 'vneck',
  outfitColor: '#8f7fe0',
  accessory: 'heart',
};

/** Shared by the SVG and VRM renderers. */
export type AvatarProps = {
  emotion: Emotion;
  /** How strong the face is, 0–1. Missing means a full face. */
  intensity?: number;
  /** How open the mouth is, 0–1 (speech drives it). */
  mouth: number;
  /** Vowel shape while the mouth is open. */
  shape?: Viseme;
  /** Where to look, -1–1 on each axis. */
  gaze: { x: number; y: number };
  appearance?: Appearance;
  onTouch?: (part: TouchPart) => void;
  /** A small, decorative face (lists, headers): no blinking or breathing. */
  still?: boolean;
  /** A call gesture, separate from the face. */
  action?: Action;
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

// Hair behind the head, per style.
const BACK_HAIR: Record<Appearance['hair'], string> = {
  long: 'M78 300c0-150 56-236 122-236s122 86 122 236v200H78z',
  bob: 'M80 290c0-140 56-226 120-226s120 86 120 226c0 60-10 96-24 110H104c-14-14-24-50-24-110z',
  twintails:
    'M88 280c0-140 52-216 112-216s112 76 112 216v60H88zM70 220c-40 40-50 160-20 260 10 30 30 40 44 20 20-60 16-180-24-280zM330 220c40 40 50 160 20 260-10 30-30 40-44 20-20-60-16-180 24-280z',
  ponytail:
    'M88 280c0-140 52-216 112-216s112 76 112 216v60H88zM300 150c70 30 90 150 60 280-8 30-30 34-40 10 10-90 0-190-40-250z',
  short: 'M86 270c0-130 54-206 114-206s114 76 114 206v40H86z',
};

/** An original 2D character drawn in SVG: blinks, breathes, follows a gaze. */
export function Avatar2D({
  emotion,
  intensity = 1,
  mouth,
  gaze,
  appearance = DEFAULT_APPEARANCE,
  onTouch,
  still = false,
  action,
  shape = 'aa',
}: AvatarProps) {
  const [blink, setBlink] = useState(false);
  useEffect(() => {
    if (still) return;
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
  }, [still]);
  // Now and then a small head tilt, left or right, so she is never frozen.
  const [tiltSide, setTiltSide] = useState<'left' | 'right'>();
  useEffect(() => {
    if (still || action) return;
    let timer = 0;
    const next = () => {
      timer = window.setTimeout(
        () => {
          setTiltSide(Math.random() < 0.5 ? 'left' : 'right');
          timer = window.setTimeout(() => {
            setTiltSide(undefined);
            next();
          }, 1600);
        },
        6000 + Math.random() * 6000
      );
    };
    next();
    return () => window.clearTimeout(timer);
  }, [still, action]);

  const { hair, hairColor, eyeColor, skin, outfit, outfitColor, accessory } =
    appearance;
  const look =
    emotion === 'thinking'
      ? { x: -0.6, y: -0.7 }
      : emotion === 'shy'
        ? { x: 0.3, y: 0.6 }
        : gaze;
  const ix = look.x * 7;
  const iy = look.y * 5;
  const strength =
    emotion === 'neutral' ? 0 : Math.max(0, Math.min(1, intensity));
  const [fullTilt, fullLift] = BROWS[emotion];
  const tilt = fullTilt * strength;
  const lift = fullLift * strength;
  const closedEyes = emotion === 'happy' && mouth < 0.1 && strength >= 0.7;
  const eyeScale = blink
    ? 0.08
    : emotion === 'surprised'
      ? 1 + 0.15 * strength
      : 1;
  const blushTarget =
    emotion === 'shy' ? 0.85 : emotion === 'happy' ? 0.5 : 0.25;
  const blush = 0.25 + (blushTarget - 0.25) * strength;
  const open = Math.max(0, Math.min(1, mouth));
  // Closed mouth: a smile, flat or a frown.
  const fullCurve =
    emotion === 'sad' || emotion === 'angry'
      ? -6
      : emotion === 'thinking' || emotion === 'surprised'
        ? 0
        : 7;
  const curve = 7 + (fullCurve - 7) * strength;
  const touch = (part: TouchPart) => () => onTouch?.(part);
  const line = '#3a2d5a';

  const eye = (cx: number, side: 1 | -1) =>
    closedEyes ? (
      <path
        d={`M${cx - 20} 262 q20 -18 40 0`}
        stroke={line}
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
        <ellipse cx={cx + ix} cy={264 + iy} rx={15} ry={20} fill={eyeColor} />
        <ellipse cx={cx + ix} cy={266 + iy} rx={8} ry={11} fill="#2c2147" />
        <circle cx={cx + ix + 5 * side} cy={255 + iy} r={5} fill="#fff" />
        <path
          d={`M${cx - 23} 240 q23 -12 46 0`}
          stroke={line}
          strokeWidth="5"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    );
  const brow = (d: string, origin: string, sign: 1 | -1) => (
    <path
      d={d}
      stroke={line}
      strokeWidth="5"
      fill="none"
      strokeLinecap="round"
      style={{
        transform: `translateY(${lift}px) rotate(${sign * tilt}deg)`,
        transformOrigin: origin,
        transition: 'transform 200ms',
      }}
    />
  );

  return (
    <svg
      className="companion-avatar"
      viewBox="0 0 400 560"
      role={still ? 'presentation' : 'img'}
      aria-hidden={still || undefined}
      aria-label={still ? undefined : `角色，表情：${emotion}`}
      data-intensity={strength.toFixed(1)}
    >
      <g
        className="companion-idle"
        data-tilt={action ? undefined : tiltSide}
        data-action={action}
      >
        <g className={still ? undefined : 'companion-breath'}>
          <path d={BACK_HAIR[hair]} fill={hairColor} />
          <path
            d="M60 560c6-88 60-130 140-130s134 42 140 130z"
            fill={outfitColor}
            onClick={touch('body')}
            data-touch="body"
          />
          <rect x="182" y="370" width="36" height="70" rx="14" fill={skin} />
          <g pointerEvents="none" data-outfit={outfit}>
            {outfit === 'hoodie' ? (
              <>
                <path
                  d="M200 476 Q98 453 124 414 Q140 391 200 443 Q260 391 276 414 Q302 453 200 476"
                  fill={outfitColor}
                  stroke="#0002"
                  strokeWidth="5"
                />
                <path
                  d="M180 465l-5 57 M220 465l5 47"
                  fill="none"
                  stroke="#fff"
                  strokeWidth="6"
                  strokeLinecap="round"
                />
                <path d="M121 560l24-29h110l24 29" fill="#0001" />
              </>
            ) : outfit === 'sailor' ? (
              <>
                <path d="M122 448l36-16 42 48 42-48 36 16-78 62z" fill="#fff" />
                <path
                  d="M132 445l68 55 68-55"
                  fill="none"
                  stroke={outfitColor}
                  strokeWidth="5"
                />
                <path d="M200 498l-37-15v31l37-11 37 11v-31z" fill="#dc546c" />
                <circle cx="200" cy="500" r="10" fill="#ff8994" />
              </>
            ) : (
              <path d="M150 440l50 46 50-46z" fill="#fff" />
            )}
          </g>
          <ellipse
            cx="200"
            cy="270"
            rx="112"
            ry="124"
            fill={skin}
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
          {brow('M132 214 q24 -10 46 0', '178px 214px', 1)}
          {brow('M222 214 q24 -10 46 0', '222px 214px', -1)}
          {open > 0.05 ? (
            <ellipse
              cx="200"
              cy={334}
              rx={
                shape === 'ih'
                  ? 14 + open * 8
                  : shape === 'ou'
                    ? 6 + open * 4
                    : 10 + open * 5
              }
              ry={
                shape === 'ih'
                  ? 2 + open * 6
                  : shape === 'ou'
                    ? 4 + open * 12
                    : 3 + open * 13
              }
              fill="#c0566a"
              data-shape={shape}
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
          {accessory === 'glasses' && (
            <g stroke={line} strokeWidth="4" fill="none">
              <circle cx="156" cy="262" r="32" />
              <circle cx="244" cy="262" r="32" />
              <path d="M188 258 q12 -6 24 0" />
            </g>
          )}
          {/* Bangs: touching the hair is a pat on the head */}
          <path
            d={
              hair === 'short' || hair === 'bob'
                ? 'M86 250c6-110 56-172 114-172s108 62 114 172c-30-30-54-60-66-90-30 40-100 76-162 90z'
                : 'M84 260c10-120 60-180 116-180s106 60 116 180c-40-26-70-70-84-110-26 54-90 96-148 110z'
            }
            fill={hairColor}
            onClick={touch('head')}
            data-touch="head"
          />
          <path
            d="M200 82c-4-30 14-46 30-40-18 6-22 22-20 40z"
            fill={hairColor}
          />
          {accessory === 'heart' && (
            <path
              d="M292 120c0-12 16-18 22-6 6-12 22-6 22 6 0 14-22 26-22 26s-22-12-22-26z"
              fill="#ff8fab"
            />
          )}
          {accessory === 'ribbon' && (
            <path
              d="M200 84l-40-24v48zM200 84l40-24v48z"
              fill="#ff6f91"
              stroke="#d94f74"
              strokeWidth="3"
            />
          )}
          {accessory === 'flower' && (
            <g transform="translate(300 150)">
              {[0, 72, 144, 216, 288].map((angle) => (
                <ellipse
                  key={angle}
                  cx="0"
                  cy="-12"
                  rx="8"
                  ry="12"
                  fill="#ffd1dc"
                  transform={`rotate(${angle})`}
                />
              ))}
              <circle r="7" fill="#ffc94d" />
            </g>
          )}
        </g>
      </g>
    </svg>
  );
}
