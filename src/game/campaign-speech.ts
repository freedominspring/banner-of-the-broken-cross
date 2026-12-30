import type { CampaignSim } from './campaign-sim';
import { canonicalSpeaker } from './voice-catalog';
import type { SpeechCue, SpeechPosition } from './voice-playback';

// Staging aliases only, never voice/cast aliases. Some old scene actor labels
// differ from the exact spoken role (e.g. "A councilor"), and different roles
// can reuse a sprite without sharing either an actor recording or identity.
const ROLE_ACTOR: Readonly<Record<string, string>> = {
  skeptical_councilor: 'councilor', kings_adviser: 'councilor', teenager: 'basement_youth',
  another_friend: 'basement_friend', friend: 'basement_friend', machinist: 'basement_machinist',
  young_machinist: 'basement_machinist', older_woman: 'basement_elder',
};

/** Actor names are narrative roles, not interchangeable sprite/model IDs. */
export function campaignSpeakerPosition(sim: CampaignSim, speaker: string): SpeechPosition | undefined {
  const role = canonicalSpeaker(speaker);
  if (role === 'narrator') return undefined;
  if (role === canonicalSpeaker(sim.storyScene?.playerModel ?? sim.player.hero)) {
    const t = sim.playerTf; return { x: t.x, y: t.y + 1.5, z: t.z };
  }
  const actorId = ROLE_ACTOR[role];
  const actor = sim.storyActors.find(actor => !actor.hidden && canonicalSpeaker(actor.name) === role)
    ?? (actorId ? sim.storyActors.find(actor => !actor.hidden && actor.id === actorId) : undefined);
  if (!actor) return undefined;
  return { x: actor.x, y: (actor.y ?? sim.arena.terrainHeight?.(actor.x, actor.z) ?? 0) + 1.5, z: actor.z };
}

/** Visions replace their parent caption, not a second simultaneous narrator.
 * Namespace includes the parent beat and vision kind: stage 0/blackout in
 * Natalie's encounter must never reuse the Teacher encounter's completion. */
export function campaignSpeechCue(sim: CampaignSim): SpeechCue | null {
  const beat = sim.storyBeat, vision = sim.vision;
  if (beat.vision) {
    if (!vision.active) return null;
    return { key: vision.voiceKey, speaker: 'Narrator', text: vision.stage.text, required: true };
  }
  return { key: sim.beatKey, speaker: beat.speaker, text: beat.text, required: true, position: () => campaignSpeakerPosition(sim, beat.speaker) };
}
