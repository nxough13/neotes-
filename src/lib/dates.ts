/** "In 12 days", counted in whole calendar days. `date` is yyyy-mm-dd. */
export function examCountdown(date: string, today = new Date()): string {
  const [year, month, day] = date.split("-").map(Number);
  const days = Math.round(
    (Date.UTC(year, month - 1, day) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86_400_000,
  );
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return days > 0 ? `In ${days} days` : "Done";
}
