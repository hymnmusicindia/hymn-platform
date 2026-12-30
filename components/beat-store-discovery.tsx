"use client";

import { ArrowDownRight, ArrowRight, AudioLines, Compass, Gauge, Sparkles } from "lucide-react";
import { splitBeatMoods } from "@/lib/beat-metadata";
import type { StorefrontBeat } from "@/lib/beat-store";
import styles from "./beat-store-discovery.module.css";

export type DiscoveryChoice = { genre?: string; mood?: string; min?: number; max?: number; sort?: string; budget?: number };

export function BeatStoreDiscovery({ beats, onExplore }: { beats: StorefrontBeat[]; onExplore: (choice: DiscoveryChoice) => void }) {
  if (!beats.length) return null;
  const counts = (values: string[]) => [...values.reduce((map, value) => {
    const clean = value.trim();
    if (clean) map.set(clean, (map.get(clean) ?? 0) + 1);
    return map;
  }, new Map<string, number>())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const genres = counts(beats.map(beat => beat.genre || "")).slice(0, 6);
  const moods = counts(beats.flatMap(beat => [...new Set(splitBeatMoods(beat.mood))])).slice(0, 8);
  const tempos = [{ label: "Slow burn", note: "Space for every word", min: 40, max: 89 }, { label: "In the pocket", note: "Find your natural flow", min: 90, max: 119 }, { label: "Full energy", note: "Take the tempo up", min: 120, max: 300 }]
    .map(room => ({ ...room, count: beats.filter(beat => beat.bpm >= room.min && beat.bpm <= room.max).length })).filter(room => room.count > 0);
  const affordable = beats.filter(beat => Number.isFinite(beat.startingPrice) && beat.startingPrice > 0 && beat.startingPrice <= 500).length;
  return <section className={styles.discovery} aria-labelledby="sound-rooms-heading">
    <header className={styles.heading}><div><span className={styles.eyebrow}><Compass size={14} /> A different way in</span><h2 id="sound-rooms-heading">Follow your sound.</h2><p>Start with a world you know. Find something you didn’t expect.</p></div><button onClick={() => onExplore({ sort: "newest" })} className={styles.textLink}>Explore new arrivals <ArrowRight size={17} /></button></header>
    {genres.length > 0 && <div className={styles.rooms} aria-label="Sound rooms">{genres.map(([genre, count], index) => <button key={genre} className={styles.room} data-tone={index % 6} onClick={() => onExplore({ genre })} aria-label={`Explore ${genre}, ${count} ${count === 1 ? "beat" : "beats"}`}><span className={styles.roomTop}><span>Sound room / {String(index + 1).padStart(2, "0")}</span><ArrowDownRight size={19} /></span><span className={styles.orbit} aria-hidden="true"><i /><i /><i /></span><span className={styles.roomBottom}><strong>{genre}</strong><small>{count} {count === 1 ? "beat" : "beats"} to discover</small></span></button>)}</div>}
    <div className={styles.lower}>
      {moods.length > 0 && <div className={styles.moodPanel}><span className={styles.eyebrow}><Sparkles size={14} /> Set the feeling</span><h3>What’s the mood?</h3><div className={styles.moods}>{moods.map(([mood, count]) => <button key={mood} onClick={() => onExplore({ mood })}>{mood}<small>{count}</small><ArrowRight size={14} /></button>)}</div></div>}
      {tempos.length > 0 && <div className={styles.tempoPanel}><span className={styles.eyebrow}><Gauge size={14} /> Find your pace</span><div className={styles.tempos}>{tempos.map(room => <button key={room.label} onClick={() => onExplore({ min: room.min, max: room.max })}><AudioLines size={21} /><span><strong>{room.label}</strong><small>{room.min}–{room.max} BPM · {room.count} {room.count === 1 ? "beat" : "beats"}</small></span><ArrowRight size={16} /></button>)}</div></div>}
    </div>
    {affordable > 0 && <button className={styles.budget} onClick={() => onExplore({ budget: 500, sort: "price-asc" })}><span><strong>Big ideas. Smaller budget.</strong><small>Explore {affordable} {affordable === 1 ? "beat" : "beats"} starting at ₹500 or less.</small></span><span>Explore the collection <ArrowRight size={17} /></span></button>}
  </section>;
}
