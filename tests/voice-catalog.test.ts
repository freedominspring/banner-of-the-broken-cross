import { beforeAll, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { canonicalSpeaker, ENEMY_VOICE_BARKS, voiceSynthesisText, voiceTextKey } from '../src/game/voice-catalog';
import { CAMPAIGN_ROUTE, type StoryBeat } from '../src/game/campaign-story';
import { MISSION_TWO_ROUTE, chapterTwoBeats } from '../src/game/mission-two-story';
import { MISSION_THREE_ROUTE, chapterThreeBeats } from '../src/game/mission-three-story';
import { CHAPTER_TWO_SOURCE } from '../src/game/data/chapter-two-source';
import { CHAPTER_THREE_SOURCE } from '../src/game/data/chapter-three-source';
import { normalizeWriting } from '../src/game/writing';
import barks from '../content/writing/barks.json';
import intro from '../assets/cinematics/intro/intro.json';
import stored from '../assets/audio/voices/catalog.json';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const catalog: any = stored;
const occurrences: any[] = catalog.lines.flatMap((line: any) => line.occurrences.map((occurrence: any) => ({ ...occurrence, key: line.key, actor: line.actor, text: line.text })));
const lines = new Map<string, any>(catalog.lines.map((line: any) => [line.key, line]));

describe('shared voice identity contract', () => {
  it('uses explicit role aliases while retaining ambiguous identities', () => {
    expect(voiceTextKey('The Bard-Prophet', 'Yes.')).toBe(voiceTextKey('bard', 'Yes.'));
    expect(voiceTextKey('Wayward Prince', 'Hold.')).toBe(voiceTextKey('wayward', 'Hold.'));
    expect(canonicalSpeaker('Narration')).toBe('narrator');
    expect(canonicalSpeaker('Christian’s vision')).toBe('narrator');
    expect(canonicalSpeaker('Ship-wrecked Soul')).toBe('shipwrecked_soul');
    const distinct = ['Tomas', 'Brother Tomas', 'Thomas Eionling', 'disciple Thomas', 'The machinist', 'The young machinist',
      'A friend', 'Another friend', 'A skeptical councilor', "The King's adviser", 'Christian', 'Paimon imitating Christian'];
    expect(new Set(distinct.map(canonicalSpeaker)).size).toBe(distinct.length);
    for (const speaker of [...distinct, 'Uncast visitor?!', 'Uncast visitor', 'Unknown Ω']) {
      expect(canonicalSpeaker(canonicalSpeaker(speaker))).toBe(canonicalSpeaker(speaker));
    }
    expect(canonicalSpeaker('Uncast visitor?!')).not.toBe(canonicalSpeaker('Uncast visitor'));
  });

  it('binds exact text, not normalized punctuation, whitespace or speaker', () => {
    const texts = ['Hold.', 'Hold!', ' Hold.', 'Hold. ', '“Hold.”', '"Hold."', 'Hold.\n', 'Hold.\r\n', 'Hold. 🗡️'];
    expect(new Set(texts.map(text => voiceTextKey('Christian', text))).size).toBe(texts.length);
    expect(voiceTextKey('Christian', 'Yes.')).not.toBe(voiceTextKey('Natalie', 'Yes.'));
    expect(voiceTextKey('Christian', '')).toMatch(/^v1_christian_[0-9a-f]{16}$/);
    expect(voiceTextKey('Christian', 'Yes.')).toBe('v1_christian_6d676ce7d9c8c45f');
  });

  it('applies only the author-approved Lothen pronunciation, retaining possessives and subtitles', () => {
    const text = "Lothen’s light; lothen's case; LOTHEN. NotLothen and Lothenlight remain untouched.  Ω\n";
    expect(voiceSynthesisText(text)).toBe("loathe-en’s light; loathe-en's case; loathe-en. NotLothen and Lothenlight remain untouched.  Ω\n");
    expect(voiceTextKey('Natalie', text)).not.toBe(voiceTextKey('Natalie', voiceSynthesisText(text)));
    expect(voiceSynthesisText('  Keep “every” mark.\r\n')).toBe('  Keep “every” mark.\r\n');
  });
});

describe('complete exact runtime dialogue catalog', () => {
  let generated: any;
  beforeAll(async () => {
    const { buildVoiceCatalog } = await import('../scripts/' + 'voice-catalog.mjs');
    generated = await buildVoiceCatalog();
  });

  it('is reproducible from current live route exports and source ASTs', () => {
    expect(generated).toEqual(stored);
    expect(catalog.version).toBe(1);
    expect(catalog.status).toBe('text-only-no-audio');
    expect(catalog.summary.occurrences).toBe(occurrences.length);
    expect(catalog.summary.lines).toBe(lines.size);
    expect(new Set(occurrences.map(o => o.id)).size).toBe(occurrences.length);
    expect(catalog.summary.campaignScenes).toBe(CAMPAIGN_ROUTE.length + MISSION_TWO_ROUTE.length + MISSION_THREE_ROUTE.length);
  });

  it('covers all campaign beats and every mutually exclusive branch exactly once', () => {
    for (const [mission, scenes] of [[1, CAMPAIGN_ROUTE], [2, MISSION_TWO_ROUTE], [3, MISSION_THREE_ROUTE]] as const) {
      let expected = 0;
      for (const scene of scenes) {
        const walk = (beats: StoryBeat[], branch: { choice: string; option: string }[] = []) => {
          for (const beat of beats) {
            if (beat.text.trim()) {
              expected++;
              const match = occurrences.filter(o => o.route === `campaign-${mission}` && o.scene === scene.id && o.text === beat.text
                && o.speaker === beat.speaker && (!beat.id || o.beat === beat.id) && JSON.stringify(o.branch) === JSON.stringify(branch));
              expect(match, `${scene.id}/${beat.id ?? beat.text}`).toHaveLength(1);
              expect(match[0].key).toBe(voiceTextKey(beat.speaker, beat.text));
            }
            for (const option of beat.choice?.options ?? []) walk(option.beats, [...branch, { choice: beat.id!, option: option.id }]);
          }
        };
        walk(scene.beats);
      }
      expect(catalog.summary.routes[`campaign-${mission}`]).toBe(expected);
    }
    const inserted = occurrences.filter(o => o.scene === 'chapter-one-ontario' && ['guard-release-order', 'christian-brace-explanation', 'guard-the-stone'].includes(o.beat));
    expect(inserted).toHaveLength(3);
    expect(occurrences.filter(o => o.branch?.length)).toHaveLength(catalog.summary.branchOccurrences);
  });

  it('preserves all original Word paragraph slices, including exact spaces and quotation marks', () => {
    for (const [chapter, paragraphs, split] of [[2, CHAPTER_TWO_SOURCE, chapterTwoBeats], [3, CHAPTER_THREE_SOURCE, chapterThreeBeats]] as const) {
      const partOccurrences = occurrences.filter(o => o.source.chapter === chapter);
      for (const paragraph of paragraphs) {
        const parts = split(paragraph.p, paragraph.p);
        for (const part of parts.filter(p => p.text.trim())) {
          const match = partOccurrences.filter(o => o.source.paragraph === paragraph.p && o.source.part === part.source!.part);
          expect(match, `Chapter ${chapter} P${paragraph.p} part ${part.source!.part}`).toHaveLength(1);
          const source = match[0].source;
          expect(paragraph.text.slice(source.sliceStartUTF16, source.sliceEndUTF16)).toBe(part.text);
          expect(source.paragraphTextSha256).toBe(hash(paragraph.text));
        }
      }
    }
    expect(catalog.emptySourceParts).toEqual([expect.objectContaining({ id: 'book1:chapter3:p652:part0' })]);
  });

  it('covers every existing Horde bark and intro subtitle without rewriting text', () => {
    const existing = normalizeWriting(barks, 'barks').lines;
    expect(occurrences.filter(o => o.route === 'horde-bark')).toHaveLength(existing.length);
    for (const bark of existing) {
      const occurrence = occurrences.find(o => o.id === `horde:${bark.id}`);
      expect(occurrence).toMatchObject({ text: bark.text, trigger: bark.trigger, key: voiceTextKey(bark.speaker, bark.text) });
    }
    const subtitles = intro.filter(slide => slide.subtitle?.text?.trim());
    expect(occurrences.filter(o => o.route === 'intro')).toHaveLength(subtitles.length);
    for (const slide of subtitles) expect(occurrences.find(o => o.route === 'intro' && o.image === slide.image))
      .toMatchObject({ text: slide.subtitle!.text, key: voiceTextKey(slide.subtitle!.speaker, slide.subtitle!.text) });
  });

  it('namespaces vision stages by their parent scene and vision kind', () => {
    const visions = occurrences.filter(o => o.route === 'vision');
    expect(visions).toHaveLength(12);
    expect(new Set(visions.map(o => o.id)).size).toBe(visions.length);
    for (const vision of visions) {
      expect(vision.id).toContain(`${vision.scene}:`);
      expect(vision.id).toContain(`:vision:${vision.vision}:${vision.phase}:${vision.stage}`);
      expect(vision.actor).toBe('narrator');
      expect(occurrences.find(o => o.id === vision.parent)).toMatchObject({ presentation: 'replaced-by-vision-stages', vision: vision.vision });
    }
    expect(visions.filter(o => o.phase === 'portal' && o.stage === 4)).toHaveLength(2);
    expect(visions.filter(o => o.phase === 'blackout' && o.stage === 5)).toHaveLength(2);
  });

  it('adds varied original enemy barks through an importable shared runtime export', () => {
    expect(ENEMY_VOICE_BARKS).toHaveLength(12);
    expect(new Set(ENEMY_VOICE_BARKS.map(b => b.text)).size).toBe(12);
    expect(new Set(ENEMY_VOICE_BARKS.map(b => b.speaker)).size).toBe(3);
    for (const bark of ENEMY_VOICE_BARKS) expect(occurrences.find(o => o.id === `enemy:${bark.id}`))
      .toMatchObject({ route: 'enemy-bark', text: bark.text, actor: bark.speaker, trigger: bark.trigger });
  });

  it('has matching source/text hashes and no invented audio/take assertions', () => {
    for (const [file, sha] of Object.entries(catalog.sources)) expect(hash(readFileSync(resolve(file), 'utf8')), file).toBe(sha);
    for (const line of catalog.lines) {
      expect(line.id).toBe(line.key);
      expect(line.key).toBe(voiceTextKey(line.actor, line.text));
      expect(line.textSha256).toBe(hash(line.text));
      expect(line.synthesisText).toBe(voiceSynthesisText(line.text));
      if (/\bLothen\b/i.test(line.text)) {
        expect(line.pronunciationOverlay).toMatchObject({ id: 'author-approved-lothen-loathe-en', replacement: 'loathe-en', flags: 'gi' });
        expect(line.pronunciationOverlay.matches).toBe([...line.text.matchAll(/\bLothen\b/gi)].length);
      } else expect(line.pronunciationOverlay).toBeUndefined();
      expect(line.path).toBeUndefined(); expect(line.duration).toBeUndefined(); expect(line.take).toBeUndefined();
      for (const occurrence of line.occurrences) {
        expect(occurrence.source.line).toBeGreaterThan(0); expect(occurrence.source.column).toBeGreaterThan(0);
        expect(occurrence.source.endUTF16).toBeGreaterThan(occurrence.source.startUTF16);
        expect(line.key).toBe(voiceTextKey(occurrence.speaker, line.text));
      }
    }
    const actors = catalog.actors.map((actor: any) => actor.id);
    expect(actors).toContain('ontario_tomas'); expect(actors).toContain('thomas_eionling');
    expect(actors).toContain('machinist'); expect(actors).toContain('young_machinist');
    expect(actors).not.toContain('brother_tomas');
  });
});
