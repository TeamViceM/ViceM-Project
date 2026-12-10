// The badge pictures — drawings on a 48-unit grid. Each is a stack of CLOSED
// shapes that name their TONE; the emblem paints the tones (the palette's
// gradient, white, a shade, gold) and, for a badge not earned yet, strokes
// every shape hollow instead. Every picture keeps within ~13.7 units of the
// centre (24, 24), so the level's ring (radius 15.5) clears it. No shape
// carries its own fill — the emblem decides.

import type { EventTag } from '../types/server';
import type { BadgeArt } from '../types/badge';

export type Tone = 'body' | 'light' | 'glass' | 'deep' | 'gold';

export interface Shape {
  d: string;
  tone: Tone;
  /** a shape with a hole in it (the map pin) */
  evenodd?: boolean;
  /** left out of the hollow outline — a glint, a tick, a stream */
  detail?: boolean;
}

/** A circle as one closed path, so the hollow outline strokes it like the rest. */
const circle = (cx: number, cy: number, r: number): string => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 -${r * 2} 0`;

export const ART: Record<BadgeArt, Shape[]> = {
  // Explorer — a compass: the case, the dark face, the ticks, the needle
  compass: [
    { d: circle(24, 24, 13.4), tone: 'body' },
    { d: circle(24, 24, 10.2), tone: 'deep' },
    { d: 'M23.2 11.3h1.6v2.1h-1.6zM23.2 34.6h1.6v2.1h-1.6zM11.3 23.2h2.1v1.6h-2.1zM34.6 23.2h2.1v1.6h-2.1z', tone: 'deep', detail: true },
    { d: 'M24 14.2L27.9 24L24 33.8L20.1 24Z', tone: 'body' },
    { d: 'M24 14.2L27.9 24H20.1Z', tone: 'light' },
    { d: circle(24, 24, 1.6), tone: 'gold', detail: true },
  ],
  // Devoted — a bolt
  bolt: [
    { d: 'M26.2 10.6L15.6 26.6H22.6L21.4 37.4L32.4 20.8H25.2Z', tone: 'body' },
    { d: 'M26.2 10.6L21 18.4L24.8 20.2Z', tone: 'light', detail: true },
  ],
  // Marathon — an hourglass: the caps, the glass, the sand
  hourglass: [
    { d: 'M18.8 12.4h10.4a1.3 1.3 0 0 1 0 2.6H18.8a1.3 1.3 0 0 1 0-2.6z', tone: 'body' },
    { d: 'M18.8 33h10.4a1.3 1.3 0 0 1 0 2.6H18.8a1.3 1.3 0 0 1 0-2.6z', tone: 'body' },
    { d: 'M19.2 15h9.6c0 4.2-3.6 6.2-4.5 8.2v1.6c0.9 2 4.5 4 4.5 8.2h-9.6c0-4.2 3.6-6 4.5-8.2v-1.6c-0.9-2-4.5-4-4.5-8.2z', tone: 'glass' },
    { d: 'M21.4 18.6h5.2c-0.8 1.7-1.9 2.6-2.4 3.8h-0.4c-0.5-1.2-1.6-2.1-2.4-3.8z', tone: 'gold' },
    { d: 'M20.4 33c0-2.6 2.2-3.4 3.2-5.6h0.8c1 2.2 3.2 3 3.2 5.6z', tone: 'gold' },
    { d: 'M23.6 24.4h0.8v4.6h-0.8z', tone: 'gold', detail: true },
  ],
  // Voice — a speech bubble, three dots
  speech: [
    { d: 'M16.6 15h15A3.9 3.9 0 0 1 35.5 18.9v6.6a3.9 3.9 0 0 1-3.9 3.9h-7.7l-5.3 5.6l1-5.6h-3a3.9 3.9 0 0 1-3.9-3.9v-6.6A3.9 3.9 0 0 1 16.6 15z', tone: 'body' },
    { d: circle(18.3, 22.2, 1.75), tone: 'light' },
    { d: circle(24.1, 22.2, 1.75), tone: 'light' },
    { d: circle(29.9, 22.2, 1.75), tone: 'light' },
  ],
  // Anniversary — a candle: the flame, its core, the wick, the wax, a shine
  candle: [
    { d: 'M24 10.4c2.9 3.2 4.4 5.5 4.4 7.8a4.4 4.4 0 0 1-8.8 0c0-2.3 1.5-4.6 4.4-7.8z', tone: 'gold' },
    { d: 'M24 14.8c1.5 1.9 2.2 3 2.2 4.1a2.2 2.2 0 0 1-4.4 0c0-1.1 0.7-2.2 2.2-4.1z', tone: 'light', detail: true },
    { d: 'M23.5 21.4h1v1.8h-1z', tone: 'deep', detail: true },
    { d: 'M18.6 23a1.7 1.7 0 0 1 1.7-1.7h7.4a1.7 1.7 0 0 1 1.7 1.7v11.7a1.7 1.7 0 0 1-1.7 1.7h-7.4a1.7 1.7 0 0 1-1.7-1.7z', tone: 'body' },
    { d: 'M20 23.8h1.3v10.6H20z', tone: 'light', detail: true },
  ],
  // race — a pennant on its pole
  flag: [
    { d: 'M17.6 13h1.7v23.4h-1.7z', tone: 'light' },
    { d: 'M19.3 14h14.2l-4 5.1l4 5.1H19.3z', tone: 'body' },
  ],
  // rp — the comedy mask
  mask: [
    { d: 'M24 11.6c5.6 0 10 2.2 10 8.2c0 8-4.4 15.6-10 16.6c-5.6-1-10-8.6-10-16.6c0-6 4.4-8.2 10-8.2z', tone: 'body' },
    { d: 'M17.4 20.6c1.4-1.5 3.7-1.5 5 0c-1.3 1.5-3.6 1.5-5 0z', tone: 'deep' },
    { d: 'M25.6 20.6c1.3-1.5 3.6-1.5 5 0c-1.4 1.5-3.7 1.5-5 0z', tone: 'deep' },
    { d: 'M18.8 26.4c2.3-1.4 8.1-1.4 10.4 0c-0.8 4-2.8 5.4-5.2 5.4s-4.4-1.4-5.2-5.4z', tone: 'deep' },
  ],
  // meetup — a map pin (a shape with a hole)
  pin: [{ d: `M24 10.6c6.2 0 11 4.8 11 10.7c0 7.4-7.6 13.4-11 16.1c-3.4-2.7-11-8.7-11-16.1c0-5.9 4.8-10.7 11-10.7z${circle(24, 21.2, 4.5)}`, tone: 'body', evenodd: true }],
  // tournament — a trophy with its handles
  trophy: [
    { d: 'M17.2 12.4h13.6v7.2c0 4.5-2.7 7.2-5.6 7.9v3.4h3.4a1.5 1.5 0 0 1 1.5 1.5v1.6H17.9v-1.6a1.5 1.5 0 0 1 1.5-1.5h3.4v-3.4c-2.9-0.7-5.6-3.4-5.6-7.9z', tone: 'body' },
    { d: 'M17.2 14.6h-2.9a1.5 1.5 0 0 0-1.5 1.5v2.4c0 2.6 1.6 4.2 4.5 4.5l-0.4-2c-1.3-0.3-2.1-1.2-2.1-2.7v-1.2h2.4z', tone: 'body' },
    { d: 'M30.8 14.6h2.9a1.5 1.5 0 0 1 1.5 1.5v2.4c0 2.6-1.6 4.2-4.5 4.5l0.4-2c1.3-0.3 2.1-1.2 2.1-2.7v-1.2h-2.4z', tone: 'body' },
    { d: 'M19.4 13.6h1.6v6c-0.6-0.3-1.6-1.4-1.6-3z', tone: 'light', detail: true },
  ],
  // update — a rocket: the fins, the flame, the hull, the porthole
  rocket: [
    { d: 'M18.3 23.6l-3.8 4.4l-0.3 5l5.6-2.9z', tone: 'body' },
    { d: 'M29.7 23.6l3.8 4.4l0.3 5l-5.6-2.9z', tone: 'body' },
    { d: 'M21.6 31.6h4.8c0 2.6-0.9 4.2-2.4 5.6c-1.5-1.4-2.4-3-2.4-5.6z', tone: 'gold' },
    { d: 'M24 10.4c4.2 3.4 5.9 7.5 5.9 12.2c0 3.8-1.3 6.6-3.2 8.8h-5.4c-1.9-2.2-3.2-5-3.2-8.8c0-4.7 1.7-8.8 5.9-12.2z', tone: 'body' },
    { d: circle(24, 21.4, 2.7), tone: 'deep' },
    { d: circle(24, 21.4, 1.6), tone: 'light', detail: true },
  ],
};

/** The picture an event badge wears, by its tag. */
export const ART_OF_TAG: Record<EventTag, BadgeArt> = { race: 'flag', rp: 'mask', meetup: 'pin', tournament: 'trophy', update: 'rocket' };

/** Each picture's horizontal reach from the centre, in grid units — a box
 *  beside a handle is only as wide as what its picture draws (BadgeEmblem's
 *  `tight`), so two narrow marks sit next to each other instead of floating
 *  apart. */
export const INK_HALF: Record<BadgeArt, number> = { compass: 13.4, bolt: 8.4, hourglass: 6.5, speech: 11.5, candle: 5.4, flag: 9.5, mask: 10, pin: 11, trophy: 11.2, rocket: 9.8 };
