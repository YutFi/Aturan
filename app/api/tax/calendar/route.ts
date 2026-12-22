import { isIsoDay, taxCalendar } from "@/lib/malaysia/tax-deadlines";

/**
 * Downloads the income tax reminder as an .ics calendar file (opens in Apple Calendar, Google Calendar, Outlook).
 * It holds only the year and the due date, nothing about the person, so it needs no sign-in.
 */
export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const year = Number(params.get("year"));
  const due = params.get("due");
  if (!Number.isInteger(year) || year < 2023 || year > 2100 || !isIsoDay(due)) {
    return new Response("Give a year (2023 to 2100) and a due date like 2027-05-15.", { status: 400 });
  }
  return new Response(taxCalendar(year, due, new Date().toISOString()), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": `attachment; filename="aturan-income-tax-ya${year}.ics"`,
      "cache-control": "no-store",
    },
  });
}
