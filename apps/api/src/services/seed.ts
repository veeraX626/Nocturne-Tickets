/**
 * The house admin and a demo programme, so a fresh install has something
 * worth browsing. Dates are relative to "today" in Indian time, so the demo
 * never goes stale. The programme is only loaded into an empty catalogue.
 */
import type { Container } from "../container.js";
import type { Category } from "../domain/event.js";

interface DemoEvent {
  code: string;
  name: string;
  venue: string;
  category: Category;
  daysAhead: number;
  /** Local (IST) start time. */
  at: [hour: number, minute: number];
  rupees: number;
  seats: number;
  capacity: number;
  description: string;
}

// The web app picks each demo event's photograph by its code.
export const DEMO_PROGRAMME: readonly DemoEvent[] = [
  { code: "RAGA-MID", name: "Ragas After Midnight", venue: "Tata Theatre, NCPA, Mumbai", category: "concert", daysAhead: 3, at: [22, 30], rupees: 1250, seats: 86, capacity: 320, description: "A late-night Hindustani classical set: sarod, tabla and a single lamp on stage." },
  { code: "SHIP-SML", name: "Build Small, Ship Often", venue: "Jio World Convention Centre, Mumbai", category: "conference", daysAhead: 9, at: [9, 30], rupees: 4999, seats: 410, capacity: 600, description: "One day of talks on small teams, short feedback loops and boring technology." },
  { code: "WZ-SZ-T1", name: "West Zone v South Zone, Day 1", venue: "Wankhede Stadium, Mumbai", category: "sports", daysAhead: 5, at: [9, 0], rupees: 600, seats: 0, capacity: 2000, description: "Opening day of the zonal final. Gates open at eight; bring a hat." },
  { code: "LANTERN", name: "The Lantern Keeper", venue: "Ranga Shankara, Bengaluru", category: "theatre", daysAhead: 14, at: [19, 30], rupees: 450, seats: 3, capacity: 280, description: "A two-hander about a lighthouse, a storm and a letter that never arrives." },
  { code: "KILN-LAB", name: "Clay & Kiln: Wheel-throwing Basics", venue: "Kala Ghoda Studio, Mumbai", category: "workshop", daysAhead: 7, at: [11, 0], rupees: 2200, seats: 12, capacity: 16, description: "Three hours at the wheel. Aprons, clay and firing included; you keep two pieces." },
  { code: "RANN-FM", name: "Full Moon over the Rann", venue: "Dhordo, Kutch", category: "festival", daysAhead: 30, at: [18, 0], rupees: 0, seats: 900, capacity: 1500, description: "Folk music, craft stalls and a walk onto the white salt desert at moonrise." },
  { code: "MONSOON", name: "Monsoon Jazz Sessions", venue: "The Quarter, Royal Opera House, Mumbai", category: "concert", daysAhead: 18, at: [20, 0], rupees: 1800, seats: 140, capacity: 180, description: "A quartet working through Coltrane and Indian film songs, two sets, no phones." },
  { code: "DATA-AMD", name: "Ahmedabad Data Summit", venue: "IIM Ahmedabad Auditorium", category: "conference", daysAhead: 24, at: [10, 0], rupees: 1500, seats: 260, capacity: 400, description: "Practitioners on forecasting, pricing and the data that never made it to a slide." },
  { code: "NGT-RUN", name: "Sabarmati Night 10K", venue: "Sabarmati Riverfront, Ahmedabad", category: "sports", daysAhead: 12, at: [21, 0], rupees: 799, seats: 1200, capacity: 3000, description: "A flat, floodlit 10K along the river. Timing chips and a medal for finishers." },
  { code: "TAMASHA", name: "Tamasha: A Marathi Folk Revue", venue: "Shanmukhananda Hall, Mumbai", category: "theatre", daysAhead: 40, at: [18, 30], rupees: 350, seats: 520, capacity: 1200, description: "Lavani, powada and sharp political comedy from a touring troupe of twelve." },
];

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

/** `daysAhead` days after today's date in IST, at `hour:minute` IST, as a UTC instant. */
export function istStart(today: Date, daysAhead: number, [hour, minute]: [number, number]): Date {
  const local = new Date(today.getTime() + IST_OFFSET_MS);
  const utcMidnightOfLocalDay = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + daysAhead);
  return new Date(utcMidnightOfLocalDay + (hour * 60 + minute) * 60_000 - IST_OFFSET_MS);
}

export interface AdminSeed {
  email: string;
  password: string;
  fullName: string;
}

export async function seed(
  container: Pick<Container, "auth" | "uow" | "clock">,
  admin: AdminSeed | undefined,
): Promise<{ admin: string | null; eventsAdded: number }> {
  const house = admin ? await container.auth.ensureAdmin(admin) : undefined;

  let eventsAdded = 0;
  await container.uow.transaction(async (repos) => {
    if ((await repos.events.countAll()) > 0) return;
    const today = container.clock.now();
    for (const item of DEMO_PROGRAMME) {
      const event = await repos.events.insert({
        code: item.code,
        name: item.name,
        venue: item.venue,
        category: item.category,
        description: item.description,
        startsAt: istStart(today, item.daysAhead, item.at),
        pricePaise: item.rupees * 100,
        seatsAvailable: item.capacity,
      });
      // Some demo seats are already sold, so the programme looks lived-in.
      const sold = item.capacity - item.seats;
      if (sold > 0) await repos.events.takeSeats(event.id, sold, today);
      eventsAdded++;
    }
  });
  return { admin: house?.email ?? null, eventsAdded };
}
