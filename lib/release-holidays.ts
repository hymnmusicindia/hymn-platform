// Reviewed against the Government of India 2027 gazetted/restricted holiday list:
// https://surveyofindia.gov.in/documents/circulars/document-12720-SoIPP-List%20of%20Holidays-2027.pdf
// Lunar observances can be revised. Update this versioned calendar when notified;
// never infer next year's lunar festival dates from this year's dates.
export const RELEASE_HOLIDAY_CALENDAR_THROUGH = "2027-12-31";
export const releaseFestivals = [
  ["2027-01-14", "Makar Sankranti / Magh Bihu"], ["2027-01-15", "Pongal"],
  ["2027-03-06", "Maha Shivratri"], ["2027-03-10", "Eid-ul-Fitr"],
  ["2027-03-23", "Holi"], ["2027-03-26", "Good Friday"],
  ["2027-04-07", "Ugadi / Gudi Padwa"], ["2027-04-14", "Vaisakhi / Vishu"],
  ["2027-04-15", "Ram Navami / Bihu"], ["2027-04-19", "Mahavir Jayanti"],
  ["2027-05-17", "Eid-ul-Adha"], ["2027-05-20", "Buddha Purnima"],
  ["2027-06-16", "Muharram"], ["2027-07-05", "Rath Yatra"],
  ["2027-08-15", "Milad-un-Nabi"], ["2027-08-17", "Raksha Bandhan"],
  ["2027-08-25", "Janmashtami"], ["2027-09-04", "Ganesh Chaturthi"],
  ["2027-09-12", "Onam"], ["2027-10-09", "Dussehra"],
  ["2027-10-29", "Diwali"], ["2027-11-04", "Chhath Puja"],
  ["2027-11-14", "Guru Nanak Jayanti"], ["2027-12-25", "Christmas"]
] as const;

export function validReleaseCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
export function shiftReleaseCalendarDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate()+days);
  return date.toISOString().slice(0,10);
}
export function releaseDateRestriction(value: string): string | null {
  if (!validReleaseCalendarDate(value)) return "Choose a valid release date.";
  const monthDay = value.slice(5);
  if (monthDay >= "12-20" || monthDay <= "01-04") return "New Year break: releases cannot be scheduled from 20 December through 4 January (inclusive).";
  if (value > RELEASE_HOLIDAY_CALENDAR_THROUGH) return "The festival calendar after 2027 is awaiting confirmation. Please choose a date in the published calendar.";
  const festival = releaseFestivals.find(([date]) => value >= shiftReleaseCalendarDate(date,-1) && value <= shiftReleaseCalendarDate(date,1));
  return festival ? `${festival[1]} break: the day before, festival day and day after are unavailable for releases.` : null;
}
export function nextAvailableReleaseDate(value: string): string {
  if (!validReleaseCalendarDate(value)) return "";
  let candidate = value;
  while (candidate <= RELEASE_HOLIDAY_CALENDAR_THROUGH) {
    if (!releaseDateRestriction(candidate)) return candidate;
    candidate = shiftReleaseCalendarDate(candidate,1);
  }
  return "";
}
/** Compute lead time on the India calendar rather than the browser/server timezone. */
export function earliestAvailableReleaseDate(days: number, now = new Date()) {
  const indiaToday = new Date(now.getTime()+330*60*1000).toISOString().slice(0,10);
  return nextAvailableReleaseDate(shiftReleaseCalendarDate(indiaToday,days));
}
