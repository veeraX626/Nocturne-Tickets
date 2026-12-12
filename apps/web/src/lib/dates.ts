const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" });
const shortDate = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** "7:30 pm" */
export const formatTime = (iso: string) => time.format(new Date(iso)).replace(" ", " ");
/** "Saturday 16 January, 7:30 pm" */
export const formatWhen = (iso: string) => `${longDate.format(new Date(iso)).replace(",", "")}, ${formatTime(iso)}`;
/** "Sat 16 Jan 2027" */
export const formatDay = (iso: string) => shortDate.format(new Date(iso)).replace(",", "");

/** ISO instant → value for <input type="datetime-local"> in the viewer's zone. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value → ISO instant with the viewer's offset applied. */
export const fromLocalInput = (value: string) => new Date(value).toISOString();

/** "just now", "5 min ago", "3 h ago", "yesterday", then the date. */
export function formatAgo(iso: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  if (hours < 48) return "yesterday";
  return formatDay(iso);
}
