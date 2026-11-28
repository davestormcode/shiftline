const londonFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function parts(date: Date) {
  return Object.fromEntries(
    londonFormatter.formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)])
  ) as Record<"year" | "month" | "day" | "hour" | "minute", number>;
}

export function londonInputToIso(value: unknown) {
  if (value === null || value === "") return null;
  if (typeof value !== "string") throw new Error("Choose a valid ready-by date and time.");
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) throw new Error("Choose a valid ready-by date and time.");
  const [, year, month, day, hour, minute] = match.map(Number);
  const desiredUtc = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = desiredUtc;
  for (let pass = 0; pass < 3; pass += 1) {
    const shown = parts(new Date(candidate));
    const shownUtc = Date.UTC(shown.year, shown.month - 1, shown.day, shown.hour, shown.minute);
    candidate += desiredUtc - shownUtc;
  }
  const shown = parts(new Date(candidate));
  if (shown.year !== year || shown.month !== month || shown.day !== day || shown.hour !== hour || shown.minute !== minute) {
    throw new Error("Choose a valid date and London time. That local time does not exist.");
  }
  return new Date(candidate).toISOString();
}

export function isoToLondonInput(value: string | null) {
  if (!value) return "";
  const shown = parts(new Date(value));
  const pad = (number: number) => String(number).padStart(2, "0");
  return `${shown.year}-${pad(shown.month)}-${pad(shown.day)}T${pad(shown.hour)}:${pad(shown.minute)}`;
}

export function londonLeaveTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));
}

const readyByFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function formatReadyBy(value: string) {
  return readyByFormatter.format(new Date(value));
}
