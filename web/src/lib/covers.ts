import type { Category, EventItem } from "./types";

/**
 * Cover photographs. Events carry no image of their own, so each one is shown
 * with a photograph of its kind: a fixed pick for the demo programme, and for
 * anything the box office adds, a stable pick from its category's set (the
 * same event always gets the same photograph).
 *
 * Files live in public/covers at 800 and 1600 px wide; credits.json there
 * lists the photographer and licence of each.
 */
const BY_CATEGORY: Record<Category, string[]> = {
  concert: ["concert-arena", "concert-band", "concert-beams", "concert-sax"],
  conference: ["conference-speaker", "conference-audience"],
  sports: ["sports-stadium", "sports-floodlights"],
  theatre: ["theatre-stage", "theatre-duo"],
  workshop: ["workshop-wheel"],
  festival: ["festival-powder", "festival-petals"],
};

const BY_CODE: Record<string, string> = {
  "RAGA-MID": "concert-beams",
  MONSOON: "concert-sax",
  "SHIP-SML": "conference-speaker",
  "DATA-AMD": "conference-audience",
  "WZ-SZ-T1": "sports-stadium",
  "NGT-RUN": "sports-floodlights",
  LANTERN: "theatre-stage",
  TAMASHA: "theatre-duo",
  "KILN-LAB": "workshop-wheel",
  "RANN-FM": "festival-powder",
};

function hash(text: string): number {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

export interface Cover {
  src: string;
  srcSet: string;
}

export function coverFor(event: Pick<EventItem, "code" | "category">): Cover {
  const pool = BY_CATEGORY[event.category];
  const name = BY_CODE[event.code.toUpperCase()] ?? pool[hash(event.code.toUpperCase()) % pool.length];
  const base = `/covers/${name}`;
  return { src: `${base}-800.webp`, srcSet: `${base}-800.webp 800w, ${base}-1600.webp 1600w` };
}

/** The photograph behind the sign-in screen. */
export const HOUSE_PHOTO: Cover = {
  src: "/covers/concert-arena-1600.webp",
  srcSet: "/covers/concert-arena-800.webp 800w, /covers/concert-arena-1600.webp 1600w",
};
