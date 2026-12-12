import { expect, test } from "@playwright/test";

import { admin, registerGuest, tokenFor } from "./support";

test("forty guests racing for five seats over real HTTP get exactly five", async ({ request }) => {
  const boxOffice = await tokenFor(request, admin.email, admin.password);
  const created = await request.post("/api/events", {
    headers: boxOffice,
    data: {
      code: `RACE-${String(Date.now()).slice(-6)}`,
      name: "Last Five Seats",
      venue: "Prithvi Theatre, Mumbai",
      category: "theatre",
      starts_at: "2031-01-01T19:30:00+05:30",
      price: 300,
      seats_available: 5,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const event = (await created.json()) as { id: number };
  const guests = await Promise.all(Array.from({ length: 40 }, (_, i) => registerGuest(request, `Racer ${i}`)));

  const statuses = await Promise.all(
    guests.map(async (headers) => (await request.post(`/api/events/${event.id}/book`, { headers, data: { tickets: 1 } })).status()),
  );

  expect(statuses.filter((s) => s === 201)).toHaveLength(5);
  expect(statuses.filter((s) => s === 409)).toHaveLength(35);
  const after = (await (await request.get(`/api/events/${event.id}`, { headers: boxOffice })).json()) as { seats_available: number };
  expect(after.seats_available).toBe(0);
  const overview = (await (await request.get(`/api/bookings?event_id=${event.id}`, { headers: boxOffice })).json()) as { total: number };
  expect(overview.total).toBe(5);
});
