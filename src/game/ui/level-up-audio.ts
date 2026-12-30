import { levelUpSounds, type EndLevelReport } from '../meta/end-level-progression';

/** The run owns this sequence, not the summary panel. Opening required training
 * must not cut off the second/third earned-level chime. Teardown cancels it. */
export function announceLevelUps(report: EndLevelReport, sound: (id: string) => void) {
  const cues = levelUpSounds(report), interval = Math.max(140, Math.min(550, 15000 / Math.max(1, cues.length)));
  let stopped = false;
  const timers = cues.map((id, i) => setTimeout(() => { if (!stopped) sound(id); }, i * interval));
  return { stop() { if (stopped) return; stopped = true; timers.forEach(clearTimeout); } };
}
