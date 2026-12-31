import { emptyLeaderboards, LB_BOARDS, recordRun, type LbResult } from './leaderboard';
import { BUILD_ID } from '../../version';
export { BUILD_ID } from '../../version';
// End of run → profile: XP to Warden Rank and the hero's Mastery, Pilgrim Marks, both purses, the Pack
// banked into the stash (salvaged overflow becomes Battle-Dust), stats, a market tick and newly earned skins.
import { bankPilgrimage } from './pilgrimage';
import { grantExtractionCommission, tickCommissions } from './commissions';
import { trackRun, type RunStatsLite } from './challenges';
import type { HeroId } from '../data/heroes';
import { trialsPassed, addXp, wardenXpToNext, masteryXpToNext, MAX_MASTERY, MAX_RANK, runXp, runSilver, grantCharacterXp, hordeRewardMultiplier, hordeDifficultyGold } from './progression';
import { marketTick } from './market';
import { rewardMul, companionSlots } from '../companions';
import { omenMul } from './omens';
import { skinsFor, skinUnlocked } from './skins';
import { itemLevel, type Item } from './loot';
import type { Profile } from './save';
import type { HordeExtractionMilestone } from '../horde-extraction';
import type { HordeKillBreakdown } from '../horde-kills';
import type { HordeBankedGold } from '../horde-run-receipt';
import { compactHordeReceipts, endHordeRun, modeInventories, hordeRunReceipt } from './mode-inventory';
export interface RunOutcome { hero: HeroId; rounds: number; kills: number; extracted: boolean; difficulty: string; bestCombo: number; pack: Item[]; salvaged: number; stats?: Partial<RunStatsLite>; codex?: string[]; now?: number; /** round the run was in when it ended (leaderboard) */ reached?: number; seed?: number; /** §7 companions brought */ companions?: HeroId[]; /** §16 Omens taken */ omens?: string[]; /** §17.2 Map Secrets completed this run */ secrets?: string[]; /** Weekly Pilgrimage week this run counted for */ pilgrimage?: string; /** §6 set pieces completed */ setPieces?: string[] }
export interface Banked { /** Weekly Pilgrimage */ pilgrimage?: { best: number; newBest: boolean; reward?: { silver: number; xp: number } }; /** §13.3 commissions delivered */ commissions?: Item[]; /** §17.2 secrets newly completed */ secrets?: string[]; /** §7 reward multiplier applied (Lone Vigil 1.25, −10% per companion) */ companionMul?: number; gold?: number; enemySilver?: number; xpSources?: { run: number; floor: number; record: number; catchUp: number }; signatureFeat?: string; extractionReward?: Item; xp: number; silver: number; dust: number; record: { rounds: number; xp: number; silver?: number; gold?: number }; rankUps: number; rank: number; masteryUps: number; mastery: number; items: Item[]; skins: string[]; sold: number; challenges: string[]; recruited: string[]; leaderboard: LbResult }
export interface Banked { goldBreakdown?: HordeBankedGold; masteryGains?: Partial<Record<HeroId, number>>; savedValor?: number }
export interface RunOutcome { challengeXp?: number; hordeBonusXp?: number; enemySilver?: number; savedValorEarned?: number; enemyKills?: HordeKillBreakdown; contractsCompleted?: number; extractionMilestone?: HordeExtractionMilestone; personalRecordEligible?: boolean;
  /** A guest's earned progress may bank without creating a personal leaderboard entry. */
  leaderboardEligible?: boolean; /** Stable id from beginHordeRun; required for persistence/reload idempotency. */ runId?: string; training?: boolean; endReason?: 'dead' | 'extracted' | 'abandoned' | 'exit' | 'recovery'; }
const legacyRunIds = new WeakMap<RunOutcome, string>();
/** Receipts retain the original results summary, but retries are not fresh
 * unlock/delivery events. Never mutate the persisted first-commit receipt. */
function replayBanked(banked: Banked): Banked {
  return { ...banked, secrets: [], skins: [], challenges: [], recruited: [], commissions: [], signatureFeat: undefined, sold: 0,
    ...(banked.pilgrimage ? { pilgrimage: { best: banked.pilgrimage.best, newBest: false } } : {}) };
}
export function emptyBanked(p: Profile, hero: HeroId): Banked {
  // Construct a display-only result on a detached leaderboard. Training never
  // mutates progression, stats, market, currencies, gear or actual boards.
  const leaderboard = recordRun({ v: p.leaderboards.v, boards: { round: [], kills: [], score: [] } }, { profileId: p.profileId, build: BUILD_ID, arena: 'library', seed: 0, omens: [], hero, difficulty: 'pilgrim', round: 0, kills: 0, bestCombo: 0, extracted: false, date: 0, score: 0 });
  return { xp: 0, silver: 0, dust: 0, record: { rounds: 0, xp: 0, silver: 0 }, rankUps: 0, rank: p.rank, masteryUps: 0, mastery: p.heroes[hero].level, items: [], skins: [], sold: 0, challenges: [], recruited: [], leaderboard };
}
type HordeRewardQuote = Pick<RunOutcome, 'rounds' | 'kills' | 'extracted' | 'difficulty' | 'challengeXp' | 'hordeBonusXp' | 'companions' | 'omens' | 'leaderboardEligible' | 'personalRecordEligible'>;
const firstClearXp = 150;
const tracksPersonalRecord = (run: Pick<RunOutcome, 'personalRecordEligible' | 'leaderboardEligible'>) =>
  run.personalRecordEligible ?? run.leaderboardEligible !== false;

function quoteHordeRewards(p: Profile, run: HordeRewardQuote) {
  const savedBest = p.stats.bestRound;
  const previous = Number.isFinite(savedBest) ? Math.max(0, Math.floor(savedBest)) : 0;
  const best = tracksPersonalRecord(run) ? Math.max(previous, run.rounds) : previous;
  const newRounds = best - previous;
  const bonusMultiplier = Math.max(1, hordeRewardMultiplier(run.difficulty));
  const recordXp = Math.round((20 * newRounds * (previous + best + 1) + (previous === 0 && newRounds > 0 ? firstClearXp : 0)) * bonusMultiplier);
  const cm = rewardMul(run.companions?.length ?? 0, companionSlots(p.rank)) * omenMul(run.omens ?? []);
  const runXpBeforeMultiplier = runXp(run), floorXp = Math.max(0, run.hordeBonusXp ?? 0) * bonusMultiplier;
  const basic = Math.round(runXpBeforeMultiplier * cm);
  const withFloor = Math.round((runXpBeforeMultiplier + floorXp) * cm);
  const silver = Math.round(runSilver(run) * cm);
  const recordGold = Math.round(60 * newRounds * bonusMultiplier);
  const difficultyGold = hordeDifficultyGold(run.difficulty, run.rounds);
  return { xp: withFloor + recordXp, xpSources: { run: basic, floor: withFloor - basic, record: recordXp }, silver, gold: recordGold + difficultyGold, difficultyGold, cm,
    record: { rounds: newRounds, xp: recordXp, gold: recordGold } };
}

/** Compare the actual banked totals, including modifiers and rounding. Live
 * enemy Silver is already saved and is never part of the extraction bonus. */
export function previewBankedHordeExtraction(p: Profile, run: Omit<HordeRewardQuote, 'extracted'>) {
  const ordinary = quoteHordeRewards(p, { ...run, extracted: false });
  const extracted = quoteHordeRewards(p, { ...run, extracted: true });
  return { xp: extracted.xp - ordinary.xp, silver: extracted.silver - ordinary.silver };
}

export function bankRun(p: Profile, r: RunOutcome): Banked {
  if (r.training) return emptyBanked(p, r.hero);
  const inventory = modeInventories(p);
  const runId = r.runId ?? inventory.horde[r.hero]?.runId ?? legacyRunIds.get(r) ?? `legacy-${p.profileId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  legacyRunIds.set(r, runId);
  const previous = hordeRunReceipt(p, r.hero, runId);
  if (previous?.hero && previous.hero !== r.hero) return emptyBanked(p, r.hero);
  if (previous?.banked) {
    const paid = previous.banked;
    const leaderboard = paid.leaderboard ?? emptyBanked(p, r.hero).leaderboard;
    return replayBanked({ ...paid, leaderboard });
  }
  if (inventory.horde[r.hero] && inventory.horde[r.hero]!.runId !== runId) return emptyBanked(p, r.hero);
  const deposited = endHordeRun(p, r.hero, runId, r.pack);
  const bankedItems = previous ? previous.items.map(uid => p.stash.find(it => it.uid === uid)).filter((it): it is Item => !!it) : deposited;
  const { xp, xpSources, silver, gold, difficultyGold, record, cm } = quoteHordeRewards(p, r);
  const qualifiesForCommerce = r.rounds > 0 || r.kills >= 5;
  const leaderboardEligible = r.leaderboardEligible !== false && (r.rounds > 0 || r.kills > 0);
  const before = skinsFor(r.hero).filter(s => skinUnlocked(s, p.heroes[r.hero].level, p.skins)).map(s => s.id);
  const { rankUps, masteryUps, catchUpXp } = grantCharacterXp(p, r.hero, xp, true);
  const hp = p.heroes[r.hero];
  const masteryGains: NonNullable<Banked['masteryGains']> = masteryUps ? { [r.hero]: masteryUps } : {};
  for (const ch of r.companions ?? []) {
    const cp = p.heroes[ch];
    if (!cp || ch === r.hero) continue;
    const cmx = { level: cp.level, xp: cp.xp };
    const ups = addXp(cmx, Math.round(xp * 0.5), masteryXpToNext, MAX_MASTERY);
    cp.marks += ups; cp.attributePoints += ups; cp.level = cmx.level; cp.xp = cmx.xp;
    if (ups) masteryGains[ch] = (masteryGains[ch] ?? 0) + ups;
  }
  hp.silver += silver; p.silver += gold; const dust = r.salvaged * 8; p.dust += dust;
  if (qualifiesForCommerce) p.stats.runs++;
  if (r.extracted) p.stats.extractions++;
  if (tracksPersonalRecord(r)) p.stats.bestRound = Math.max(p.stats.bestRound, r.rounds);
  p.stats.kills += r.kills; p.stats.bestCombo = Math.max(p.stats.bestCombo, r.bestCombo);
  p.stats.revealedKills = (p.stats.revealedKills ?? 0) + (r.stats?.revealedKills ?? 0); p.stats.backstabs = (p.stats.backstabs ?? 0) + (r.stats?.backstabs ?? 0);
  const recruited = leaderboardEligible ? trialsPassed(p.rank, p.recruits, { repairs: r.stats?.repairs ?? 0, rounds: r.rounds, reached: r.reached, difficulty: r.difficulty, bestHoldStreak: r.stats?.bestHoldStreak ?? 0, lampsLit: r.stats?.lampsLit ?? 0, setPieces: r.setPieces ?? [] }, p) : []; p.recruits.push(...recruited);
  const beforeMarket = p.silver;
  const { sold } = qualifiesForCommerce ? marketTick(p) : { sold: [] };
  const marketGold = p.silver - beforeMarket;
  for (const id of r.codex ?? []) if (!p.codex.includes(id)) p.codex.push(id);
  // §17.2 Map Secrets: first completion pays out (skin, Catalogue Wonder, codex)
  const secrets: string[] = []; p.secrets ??= [];
  for (const id of r.secrets ?? []) { if (p.secrets.includes(id)) continue; p.secrets.push(id); secrets.push(id);
    if (id === 'dispersed') { if (!p.skins.includes('bard_dispersed')) p.skins.push('bard_dispersed'); if (!p.codex.includes('codex_feature_dispersed_word')) p.codex.push('codex_feature_dispersed_word'); }
    if (id === 'strip_library' && !p.codex.includes('codex_feature_caiaphas_strip')) p.codex.push('codex_feature_caiaphas_strip'); }
  // Weekly Pilgrimage and §13.3 Commissions (one qualifying run = one step closer)
  let pilgrimage: Banked['pilgrimage']; if (r.pilgrimage) { pilgrimage = bankPilgrimage(p, r.pilgrimage, r.rounds); if (pilgrimage.reward) { const pw = { level: p.rank, xp: p.xp }; addXp(pw, pilgrimage.reward.xp, wardenXpToNext, MAX_RANK); p.rank = pw.level; p.xp = pw.xp; } }
  const commissions = tickCommissions(p, itemLevel(Math.max(10, p.stats.bestRound), 'vigil'), undefined,
    { hero: r.hero, rounds: r.rounds, contracts: r.contractsCompleted ?? 0 });
  const milestone = r.extractionMilestone;
  let extractionReward: Item | undefined;
  if (r.extracted && milestone && (milestone.round === 5 || milestone.round === 10) && r.rounds >= milestone.round
    && (p.stats.hordeExtractionClaims?.[r.hero] ?? 0) < milestone.round) {
    extractionReward = grantExtractionCommission(p, r.hero, milestone.slot, milestone.round, itemLevel(milestone.round, r.difficulty));
    if (extractionReward) (p.stats.hordeExtractionClaims ??= {})[r.hero] = milestone.round;
  }
  const ch = trackRun(p.challenges, r.hero, { kills: r.kills, meleeKills: 0, gunKills: 0, magicKills: 0, finishers: 0, perfectParries: 0, bestCombo: r.bestCombo, ...r.stats, rounds: r.rounds, extracted: r.extracted }, r.now);
  const skins = skinsFor(r.hero).filter(s => skinUnlocked(s, hp.level, p.skins) && !before.includes(s.id)).map(s => s.id);
  const leaderboard = recordRun(leaderboardEligible ? p.leaderboards : emptyLeaderboards(), { profileId: p.profileId, build: BUILD_ID, arena: 'library', seed: r.seed ?? 0, omens: r.omens ?? [], hero: r.hero, difficulty: r.difficulty, round: Math.max(r.reached ?? r.rounds, r.rounds), kills: r.kills, enemyKills: r.enemyKills, bestCombo: r.bestCombo, extracted: r.extracted, date: r.now ?? Date.now() });
  if (!leaderboardEligible) for (const { id } of LB_BOARDS) {
    leaderboard.rank[id] = leaderboard.heroRank[id] = null;
    leaderboard.best[id] = leaderboard.heroBest[id] = false;
  }
  p.lastRun = { xp, silver, rankUps, items: bankedItems.map(i => i.uid), masteryUps };
  const goldBreakdown = { newRecords: record.gold, ...(difficultyGold ? { difficulty: difficultyGold } : {}), pilgrimage: pilgrimage?.reward?.silver ?? 0, market: marketGold };
  const earned = r.savedValorEarned ?? 0;
  const savedValor = Number.isSafeInteger(earned) && earned > 0 ? Math.min(earned, Number.MAX_SAFE_INTEGER - p.stats.savedValor) : 0;
  p.stats.savedValor += savedValor;
  const banked = { pilgrimage, commissions, extractionReward, secrets, companionMul: cm, xp, xpSources: { ...xpSources, catchUp: catchUpXp }, silver, gold, goldBreakdown, masteryGains, enemySilver: r.enemySilver, savedValor, dust, record, rankUps, rank: p.rank, masteryUps, mastery: hp.level, items: bankedItems, skins, sold: sold.length, challenges: ch.filter(c => !c.signatureFeat).map(c => c.label), signatureFeat: ch.find(c => c.signatureFeat)?.label, recruited, leaderboard };
  hordeRunReceipt(p, r.hero, runId)!.banked = banked;
  compactHordeReceipts(inventory);
  return banked;
}
