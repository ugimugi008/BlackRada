import type { Avatar } from './avatars';
import type { LogEntry } from './gameLog';

export type MafiaRole = 'mafia' | 'don' | 'sheriff' | 'doctor' | 'maniac' | 'lover' | 'villager';

export type GamePhase = 'LOBBY' | 'NIGHT' | 'DAY' | 'VOTING' | 'ENDED';

export type NightStep = 'SLEEP' | 'LOVER' | 'MAFIA' | 'DON' | 'MANIAC' | 'SHERIFF' | 'DOCTOR' | 'RESOLVE';

export const ALL_NIGHT_STEPS: NightStep[] = ['SLEEP', 'LOVER', 'MAFIA', 'DON', 'MANIAC', 'SHERIFF', 'DOCTOR', 'RESOLVE'];

export type WinnerSide = 'MAFIA' | 'TOWN' | 'MANIAC' | null;

/**
 * What Повія's night visit does (the moderator picks the house rule):
 *  - blockCancelsMafia: the visited player's ability fails tonight; visiting any
 *    Mafia member also cancels the Mafia's shot
 *  - blockOnly: the visited player's ability fails; the Mafia still shoots
 *  - blockAlibi: the visited player's ability fails AND they can't be killed tonight
 */
export type LoverMode = 'blockCancelsMafia' | 'blockOnly' | 'blockAlibi';
export const LOVER_MODES: LoverMode[] = ['blockCancelsMafia', 'blockOnly', 'blockAlibi'];

/** Whether the living see a dead player's role. */
export type DeadRoleReveal = 'hide' | 'reveal';

export interface RoleConfig {
  mafiaCount: number;
  hasDon: boolean;
  hasSheriff: boolean;
  hasDoctor: boolean;
  hasManiac: boolean;
  hasLover: boolean;
  loverMode: LoverMode;
  deadRoleReveal: DeadRoleReveal;
}

/** Fill in / clean up a role config (older rooms and clients don't send the newer fields). */
export function normalizeRoleConfig(raw: Partial<RoleConfig> | null | undefined, fallback: RoleConfig): RoleConfig {
  const r = raw ?? {};
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const count = Number(r.mafiaCount);
  return {
    mafiaCount: Number.isFinite(count) ? Math.max(0, Math.min(8, Math.round(count))) : fallback.mafiaCount,
    hasDon: bool(r.hasDon, fallback.hasDon),
    hasSheriff: bool(r.hasSheriff, fallback.hasSheriff),
    hasDoctor: bool(r.hasDoctor, fallback.hasDoctor),
    hasManiac: bool(r.hasManiac, fallback.hasManiac),
    hasLover: bool(r.hasLover, fallback.hasLover),
    loverMode: LOVER_MODES.includes(r.loverMode as LoverMode) ? (r.loverMode as LoverMode) : fallback.loverMode,
    deadRoleReveal: r.deadRoleReveal === 'reveal' || r.deadRoleReveal === 'hide' ? r.deadRoleReveal : fallback.deadRoleReveal,
  };
}

export interface PlayerRecord {
  id: string;
  nickname: string;
  /** Shown on the tile when the camera is off; null = show the initial letter. */
  avatar?: Avatar | null;
  seatNumber: number; // 1-based for seated players, 0 for Moderator
  isModerator: boolean;
  isAlive: boolean;
  isConnected: boolean;
  role: MafiaRole | null;
  micMuted: boolean;
  camOff: boolean;
  modForceMuted: boolean;
  modForceCamHidden: boolean;
}

export interface NightActions {
  mafiaTargetId: string | null;
  donCheckId: string | null;
  sheriffCheckId: string | null;
  doctorSaveId: string | null;
  maniacTargetId: string | null;
  loverVisitId: string | null;
}

/** Which night pick the moderator is recording. */
export type NightActionType = 'mafia' | 'don' | 'sheriff' | 'doctor' | 'maniac' | 'lover';

export function emptyNightActions(): NightActions {
  return {
    mafiaTargetId: null,
    donCheckId: null,
    sheriffCheckId: null,
    doctorSaveId: null,
    maniacTargetId: null,
    loverVisitId: null,
  };
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  /** 'dead' = the Graveyard chat: only eliminated players and the Moderator see it. */
  channel: 'public' | 'mafia' | 'system' | 'dead';
  /** System messages carry a language-neutral entry; `text` is the English fallback. */
  log?: LogEntry;
}

/** An eliminated player's final speech: everyone sees and hears them until it ends. */
export interface LastWords {
  playerId: string;
  secondsLeft: number;
}

export interface RoomPublicState {
  code: string;
  roomName: string;
  phase: GamePhase;
  nightNumber: number;
  dayNumber: number;
  nightStep: NightStep;
  roleConfig: RoleConfig;
  players: Array<Omit<PlayerRecord, 'role'> & { role: MafiaRole | null }>;
  votes: Record<string, string | 'SKIP'>; // voterId -> targetPlayerId | 'SKIP'
  nightActions: NightActions | null; // Only sent to Moderator (or filtered)
  lastMorningSummary: LogEntry | null;
  winner: WinnerSide;
  timerSecondsLeft: number;
  timerRunning: boolean;
  lastWords: LastWords | null;
  /** Length of last words for this table; 0 = off. */
  lastWordsSeconds: number;
  /** Players called out to speak this round ("На розмову"), in call order. */
  talkList: Array<{ playerId: string; done: boolean }>;
  /** A called player's speech in progress. */
  talk: LastWords | null;
  talkSeconds: number;
  myPlayerId: string;
  myRole: MafiaRole | null;
  isMeModerator: boolean;
  messages: ChatMessage[];
}

export const ROLE_META: Record<
  MafiaRole,
  {
    label: string;
    /** SOLO = plays for himself (Маніяк). */
    team: 'MAFIA' | 'TOWN' | 'SOLO';
    shortDesc: string;
    nightPrompt: string;
  }
> = {
  mafia: {
    label: 'Mafia',
    team: 'MAFIA',
    shortDesc: 'Eliminate town members under cover of night and blend in during the day.',
    nightPrompt: 'Choose a town member to eliminate tonight.',
  },
  don: {
    label: 'Mafia Don',
    team: 'MAFIA',
    shortDesc: 'Leads the Mafia kill and can inspect one player each night to find the Sheriff.',
    nightPrompt: 'Coordinate the Mafia kill and inspect a player to locate the Sheriff.',
  },
  sheriff: {
    label: 'Sheriff',
    team: 'TOWN',
    shortDesc: 'Investigate one player each night to learn whether they belong to the Mafia.',
    nightPrompt: 'Select one player to investigate tonight.',
  },
  doctor: {
    label: 'Doctor',
    team: 'TOWN',
    shortDesc: 'Protect one player each night from being eliminated by the Mafia.',
    nightPrompt: 'Select one player to protect tonight.',
  },
  maniac: {
    label: 'Maniac',
    team: 'SOLO',
    shortDesc: 'Plays alone and kills one player each night. Wins when he is one of the last two alive.',
    nightPrompt: 'Choose one player to kill tonight.',
  },
  lover: {
    label: 'Lover',
    team: 'TOWN',
    shortDesc: 'Wakes first and visits one player; their night ability does not work tonight.',
    nightPrompt: 'Choose one player to visit tonight.',
  },
  villager: {
    label: 'Townsperson',
    team: 'TOWN',
    shortDesc: 'Observe discussions, spot contradictions, and vote out Mafia during the day.',
    nightPrompt: 'Rest quietly until morning.',
  },
};

export function sanitizeNickname(raw: string, fallback = 'Player'): string {
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, 24);
}

export function formatSeatNumber(seatNumber: number): string {
  if (seatNumber <= 0) return 'MOD';
  return String(seatNumber).padStart(2, '0');
}

/** New roles start switched off; the moderator adds them. */
const ROLE_EXTRAS_OFF = {
  hasManiac: false,
  hasLover: false,
  loverMode: 'blockCancelsMafia' as LoverMode,
  deadRoleReveal: 'hide' as DeadRoleReveal,
};

export function getRecommendedRoleConfig(seatedPlayerCount: number): RoleConfig {
  if (seatedPlayerCount <= 4) {
    return { ...ROLE_EXTRAS_OFF, mafiaCount: 1, hasDon: false, hasSheriff: true, hasDoctor: false };
  }
  if (seatedPlayerCount <= 6) {
    return { ...ROLE_EXTRAS_OFF, mafiaCount: 1, hasDon: false, hasSheriff: true, hasDoctor: true };
  }
  if (seatedPlayerCount <= 9) {
    return { ...ROLE_EXTRAS_OFF, mafiaCount: 1, hasDon: true, hasSheriff: true, hasDoctor: true };
  }
  return {
    ...ROLE_EXTRAS_OFF,
    mafiaCount: Math.max(2, Math.floor(seatedPlayerCount / 3) - 1),
    hasDon: true,
    hasSheriff: true,
    hasDoctor: true,
  };
}

export function buildRoleDeck(seatedCount: number, config: RoleConfig): MafiaRole[] {
  if (seatedCount <= 0) return [];
  const deck: MafiaRole[] = [];

  if (config.hasDon && deck.length < seatedCount) {
    deck.push('don');
  }

  for (let i = 0; i < config.mafiaCount && deck.length < seatedCount; i++) {
    deck.push('mafia');
  }

  if (config.hasSheriff && deck.length < seatedCount) {
    deck.push('sheriff');
  }

  if (config.hasDoctor && deck.length < seatedCount) {
    deck.push('doctor');
  }

  if (config.hasManiac && deck.length < seatedCount) {
    deck.push('maniac');
  }

  if (config.hasLover && deck.length < seatedCount) {
    deck.push('lover');
  }

  while (deck.length < seatedCount) {
    deck.push('villager');
  }

  return deck;
}

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function assignRolesToPlayers(
  players: PlayerRecord[],
  config: RoleConfig,
  rng: () => number = Math.random
): PlayerRecord[] {
  const seated = players.filter((p) => !p.isModerator);
  const deck = shuffleArray(buildRoleDeck(seated.length, config), rng);
  let idx = 0;
  return players.map((player) => {
    if (player.isModerator) {
      return { ...player, role: null, isAlive: true };
    }
    const role = deck[idx++] ?? 'villager';
    return { ...player, role, isAlive: true };
  });
}

export function getActiveNightSteps(players: PlayerRecord[]): NightStep[] {
  const aliveSeated = players.filter((p) => !p.isModerator && p.isAlive);
  const steps: NightStep[] = ['SLEEP'];
  // Повія wakes first: her visit decides whose ability works tonight.
  if (aliveSeated.some((p) => p.role === 'lover')) steps.push('LOVER');
  const hasMafiaTeam = aliveSeated.some((p) => p.role === 'mafia' || p.role === 'don');
  if (hasMafiaTeam) steps.push('MAFIA');
  if (aliveSeated.some((p) => p.role === 'don')) steps.push('DON');
  if (aliveSeated.some((p) => p.role === 'maniac')) steps.push('MANIAC');
  if (aliveSeated.some((p) => p.role === 'sheriff')) steps.push('SHERIFF');
  if (aliveSeated.some((p) => p.role === 'doctor')) steps.push('DOCTOR');
  steps.push('RESOLVE');
  return steps;
}

export function getNextNightStep(current: NightStep, players: PlayerRecord[]): NightStep {
  const steps = getActiveNightSteps(players);
  const idx = steps.indexOf(current);
  if (idx === -1 || idx >= steps.length - 1) return 'RESOLVE';
  return steps[idx + 1];
}

export function isPlayerAwakeDuringNight(player: PlayerRecord, nightStep: NightStep): boolean {
  if (player.isModerator) return true;
  if (!player.isAlive) return false;
  if (nightStep === 'LOVER') return player.role === 'lover';
  if (nightStep === 'MAFIA') return player.role === 'mafia' || player.role === 'don';
  if (nightStep === 'MANIAC') return player.role === 'maniac';
  if (nightStep === 'DON') return player.role === 'don';
  if (nightStep === 'SHERIFF') return player.role === 'sheriff';
  if (nightStep === 'DOCTOR') return player.role === 'doctor';
  return false;
}

export interface NightOutcome {
  /** Everyone who dies tonight (Mafia and/or Маніяк victims), in seat order. */
  eliminatedPlayerIds: string[];
  /** First victim, or null (kept for callers that only need one). */
  eliminatedPlayerId: string | null;
  savedByDoctor: boolean;
  /** null = no check made, or the checker was blocked by Повія. */
  donFoundSheriff: boolean | null;
  sheriffFoundMafia: boolean | null;
  /** Who Повія visited (their ability failed tonight). */
  blockedPlayerId: string | null;
  summary: string;
  /** Language-neutral version of `summary` (the server adds the day number). */
  summaryLog: LogEntry;
}

export function resolveNightOutcome(
  players: PlayerRecord[],
  actions: NightActions,
  loverMode: LoverMode = 'blockCancelsMafia'
): NightOutcome {
  const alive = (id: string | null | undefined) =>
    players.find((p) => p.id === id && !p.isModerator && p.isAlive) ?? null;
  const aliveWithRole = (role: MafiaRole) => players.some((p) => !p.isModerator && p.isAlive && p.role === role);

  // Повія's visit: the visited player's ability fails tonight.
  const lover = aliveWithRole('lover') ? alive(actions.loverVisitId) : null;
  const blocked = lover && lover.role !== 'lover' ? lover : null;
  const isBlocked = (role: MafiaRole) => blocked?.role === role;
  const mafiaBlocked =
    loverMode === 'blockCancelsMafia' && (blocked?.role === 'mafia' || blocked?.role === 'don');

  const mafiaTarget = mafiaBlocked ? null : alive(actions.mafiaTargetId);
  const maniacTarget = aliveWithRole('maniac') && !isBlocked('maniac') ? alive(actions.maniacTargetId) : null;
  const doctorSave = aliveWithRole('doctor') && !isBlocked('doctor') ? actions.doctorSaveId : null;
  const alibi = loverMode === 'blockAlibi' ? blocked?.id ?? null : null;

  const donTarget = aliveWithRole('don') && !isBlocked('don') ? players.find((p) => p.id === actions.donCheckId) ?? null : null;
  const sheriffTarget =
    aliveWithRole('sheriff') && !isBlocked('sheriff') ? players.find((p) => p.id === actions.sheriffCheckId) ?? null : null;
  const donFoundSheriff = donTarget ? donTarget.role === 'sheriff' : null;
  // The Маніяк is not Mafia: the Sheriff sees him as a peaceful player.
  const sheriffFoundMafia = sheriffTarget ? sheriffTarget.role === 'mafia' || sheriffTarget.role === 'don' : null;

  const attempted = [mafiaTarget, maniacTarget].filter((p): p is PlayerRecord => Boolean(p));
  let savedByDoctor = false;
  const dead: PlayerRecord[] = [];
  for (const victim of attempted) {
    if (dead.some((d) => d.id === victim.id)) continue;
    if (victim.id === alibi) continue;
    if (doctorSave && victim.id === doctorSave) {
      savedByDoctor = true;
      continue;
    }
    dead.push(victim);
  }
  dead.sort((a, b) => a.seatNumber - b.seatNumber);

  const base = {
    eliminatedPlayerIds: dead.map((p) => p.id),
    eliminatedPlayerId: dead[0]?.id ?? null,
    savedByDoctor,
    donFoundSheriff,
    sheriffFoundMafia,
    blockedPlayerId: blocked?.id ?? null,
  };

  if (dead.length === 2) {
    const [a, b] = dead;
    return {
      ...base,
      summary: `Seats ${formatSeatNumber(a.seatNumber)} (${a.nickname}) and ${formatSeatNumber(b.seatNumber)} (${b.nickname}) were eliminated during the night.`,
      summaryLog: {
        key: 'nightKilledTwo',
        params: {
          seat: formatSeatNumber(a.seatNumber),
          name: a.nickname,
          seat2: formatSeatNumber(b.seatNumber),
          name2: b.nickname,
        },
      },
    };
  }
  if (dead.length === 1) {
    const target = dead[0];
    return {
      ...base,
      summary: `Seat ${formatSeatNumber(target.seatNumber)} (${target.nickname}) was eliminated during the night.`,
      summaryLog: {
        key: 'nightKilled',
        params: { seat: formatSeatNumber(target.seatNumber), name: target.nickname },
      },
    };
  }
  if (savedByDoctor) {
    return {
      ...base,
      summary: 'The town wakes up intact — the Doctor saved the targeted player.',
      summaryLog: { key: 'nightSaved' },
    };
  }
  return {
    ...base,
    summary: 'Night ended quietly. No one was targeted.',
    summaryLog: { key: 'nightQuiet' },
  };
}

export function tallyVotes(
  votes: Record<string, string | 'SKIP'>,
  alivePlayerIds: Set<string>
): {
  counts: Record<string, number>;
  skipCount: number;
  leaderId: string | null;
  isTie: boolean;
} {
  const counts: Record<string, number> = {};
  let skipCount = 0;

  for (const [voterId, target] of Object.entries(votes)) {
    if (!alivePlayerIds.has(voterId)) continue;
    if (target === 'SKIP') {
      skipCount += 1;
      continue;
    }
    if (!alivePlayerIds.has(target)) continue;
    counts[target] = (counts[target] ?? 0) + 1;
  }

  let maxVotes = 0;
  let leaders: string[] = [];

  for (const [targetId, count] of Object.entries(counts)) {
    if (count > maxVotes) {
      maxVotes = count;
      leaders = [targetId];
    } else if (count === maxVotes) {
      leaders.push(targetId);
    }
  }

  if (maxVotes === 0 || skipCount >= maxVotes) {
    return {
      counts,
      skipCount,
      leaderId: null,
      isTie: skipCount > 0 && skipCount === maxVotes,
    };
  }

  return {
    counts,
    skipCount,
    leaderId: leaders.length === 1 ? leaders[0] : null,
    isTie: leaders.length > 1,
  };
}

export function checkWinCondition(players: PlayerRecord[]): WinnerSide {
  const aliveSeated = players.filter((p) => !p.isModerator && p.isAlive && p.role !== null);
  if (aliveSeated.length === 0) return null;

  const mafiaAlive = aliveSeated.filter((p) => p.role === 'mafia' || p.role === 'don').length;
  const maniacAlive = aliveSeated.some((p) => p.role === 'maniac');
  const othersAlive = aliveSeated.length - mafiaAlive;

  // Маніяк wins when he is one of the last two alive.
  if (maniacAlive && aliveSeated.length <= 2) return 'MANIAC';
  if (mafiaAlive === 0 && !maniacAlive) return 'TOWN';
  if (mafiaAlive > 0 && mafiaAlive >= othersAlive) return 'MAFIA';
  return null;
}

export function redactRoomForViewer(
  room: {
    code: string;
    roomName: string;
    phase: GamePhase;
    nightNumber: number;
    dayNumber: number;
    nightStep: NightStep;
    roleConfig: RoleConfig;
    players: PlayerRecord[];
    votes: Record<string, string | 'SKIP'>;
    nightActions: NightActions;
    lastMorningSummary: LogEntry | null;
    winner: WinnerSide;
    timerSecondsLeft: number;
    timerRunning: boolean;
    lastWords?: LastWords | null;
    lastWordsSeconds?: number;
    talkList?: Array<{ playerId: string; done: boolean }>;
    talk?: LastWords | null;
    talkSeconds?: number;
    messages: ChatMessage[];
  },
  viewerId: string
): RoomPublicState {
  const viewer = room.players.find((p) => p.id === viewerId);
  const isMeModerator = Boolean(viewer?.isModerator);
  const gameRunning = room.phase === 'NIGHT' || room.phase === 'DAY' || room.phase === 'VOTING';
  // Eliminated players spectate from the Graveyard and see every role.
  // Someone giving last words is still heard by the living, so they don't get the
  // Graveyard's knowledge (roles, Mafia/Graveyard chat) until their speech ends.
  const givingLastWords = Boolean(viewer && room.lastWords?.playerId === viewer.id);
  const viewerInGraveyard = Boolean(
    viewer && !viewer.isModerator && !viewer.isAlive && gameRunning && !givingLastWords
  );
  const revealAll = isMeModerator || room.phase === 'ENDED' || viewerInGraveyard;

  const playersForViewer = room.players.map((p) => {
    const isSelf = p.id === viewerId;
    const isMafiaAlly =
      (viewer?.role === 'mafia' || viewer?.role === 'don') &&
      (p.role === 'mafia' || p.role === 'don');

    // Table setting "Роль загиблого": reveal the dead's roles to everyone.
    const revealedDead = room.roleConfig.deadRoleReveal === 'reveal' && !p.isModerator && !p.isAlive && room.phase !== 'LOBBY';
    const canSeeRole = revealAll || isSelf || isMafiaAlly || revealedDead;
    return {
      ...p,
      role: canSeeRole ? p.role : null,
    };
  });

  const visibleMessages = room.messages.filter((msg) => {
    if (msg.channel === 'mafia') {
      return (
        isMeModerator ||
        viewer?.role === 'mafia' ||
        viewer?.role === 'don' ||
        viewerInGraveyard ||
        room.phase === 'ENDED'
      );
    }
    if (msg.channel === 'dead') {
      // Hidden from the living while a game runs; everyone may read it afterwards.
      return isMeModerator || viewerInGraveyard || !gameRunning;
    }
    return true;
  });

  return {
    code: room.code,
    roomName: room.roomName,
    phase: room.phase,
    nightNumber: room.nightNumber,
    dayNumber: room.dayNumber,
    nightStep: room.nightStep,
    roleConfig: room.roleConfig,
    players: playersForViewer,
    votes: room.votes,
    nightActions: isMeModerator ? room.nightActions : null,
    lastMorningSummary: room.lastMorningSummary,
    winner: room.winner,
    timerSecondsLeft: room.timerSecondsLeft,
    timerRunning: room.timerRunning,
    lastWords: room.lastWords ?? null,
    lastWordsSeconds: room.lastWordsSeconds ?? 60,
    talkList: room.talkList ?? [],
    talk: room.talk ?? null,
    talkSeconds: room.talkSeconds ?? 30,
    myPlayerId: viewerId,
    myRole: viewer?.role ?? null,
    isMeModerator,
    messages: visibleMessages,
  };
}
