"use client";
import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { RELEASE_HOLIDAY_CALENDAR_THROUGH, releaseDateRestriction, shiftReleaseCalendarDate, validReleaseCalendarDate } from "@/lib/release-holidays";
import styles from "./release-date-calendar.module.css";

export function ReleaseDateCalendar({ value, min, onChange, inputRef, invalid, preservedDate }: {
  value: string; min: string; onChange: (date: string) => void; inputRef?: (node: HTMLElement | null) => void; invalid?: boolean; preservedDate?: string;
}) {
  const initial = validReleaseCalendarDate(value) && value >= min ? value : min || RELEASE_HOLIDAY_CALENDAR_THROUGH;
  const [month, setMonth] = useState(initial.slice(0,7));
  const id = useId();
  useEffect(() => { if(validReleaseCalendarDate(value)) setMonth((value >= min ? value : min || value).slice(0,7)); },[value,min]);
  const start = `${month}-01`;
  const date = new Date(`${start}T00:00:00Z`);
  const days = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  const offset = (date.getUTCDay()+6)%7;
  const previous = shiftReleaseCalendarDate(start,-1).slice(0,7);
  const next = shiftReleaseCalendarDate(start,32).slice(0,7);
  const restriction = value && value !== preservedDate ? releaseDateRestriction(value) : null;
  const monthLabel = new Intl.DateTimeFormat("en-IN",{month:"long",year:"numeric",timeZone:"UTC"}).format(date);
  const monthBreaks = [...new Set(Array.from({length:days},(_,i)=>releaseDateRestriction(`${month}-${String(i+1).padStart(2,"0")}`)?.split(" break:")[0]).filter(Boolean))];
  return <div className={styles.calendar}>
    <div className={styles.selection}><CalendarDays size={17} aria-hidden="true"/><span>{validReleaseCalendarDate(value) ? new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(`${value}T00:00:00Z`)) : "Choose a release date"}</span></div>
    <div className={styles.heading}><button type="button" aria-label="Previous month" disabled={previous < min.slice(0,7)} onClick={()=>setMonth(previous)}><ChevronLeft size={16}/></button><h4 id={id} aria-live="polite">{monthLabel}</h4><button type="button" aria-label="Next month" disabled={next > RELEASE_HOLIDAY_CALENDAR_THROUGH.slice(0,7)} onClick={()=>setMonth(next)}><ChevronRight size={16}/></button></div>
    <div className={styles.week} aria-hidden="true">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(day=><span key={day}>{day}</span>)}</div>
    <div className={styles.days} role="group" aria-labelledby={id} ref={inputRef} tabIndex={-1} aria-invalid={invalid || Boolean(restriction)}>
      {Array.from({length:offset},(_,i)=><span key={`empty-${i}`} aria-hidden="true"/>)}
      {Array.from({length:days},(_,i)=>{
        const day=`${month}-${String(i+1).padStart(2,"0")}`;
        const reason=releaseDateRestriction(day);
        const tooEarly=!min || day<min;
        const disabled=tooEarly || Boolean(reason);
        const label=new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(`${day}T00:00:00Z`));
        return <button key={day} type="button" disabled={disabled} data-holiday={Boolean(reason)} data-selected={day===value} aria-pressed={day===value} aria-label={`${label}${reason ? `: ${reason}` : tooEarly ? ": Before the earliest available release date" : ""}`} title={reason ?? (tooEarly ? "Before the earliest available release date" : label)} onClick={()=>onChange(day)}>{i+1}</button>;
      })}
    </div>
    <p className={styles.note}><i aria-hidden="true"/>Holiday break · unavailable</p>
    {monthBreaks.length > 0 && <p className={styles.note}>This month: {monthBreaks.join(", ")}.</p>}
    <p className={styles.note}>20 December–4 January is closed every year. Major festival breaks cover the day before, festival day and day after. Festival dates are confirmed through 2027.</p>
    {restriction && <p className={styles.error} role="alert">{restriction} Choose another date.</p>}
    {value && value === preservedDate && <p className={styles.note}>Your existing release date is retained. Holiday restrictions apply if you choose a new date.</p>}
    {!min && <p className={styles.error} role="alert">No dates are currently available within the confirmed calendar. Please contact HYMN.</p>}
  </div>;
}
