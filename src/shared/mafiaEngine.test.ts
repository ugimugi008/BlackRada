import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignRolesToPlayers,
  buildRoleDeck,
  checkWinCondition,
  formatSeatNumber,
  getNextNightStep,
  isPlayerAwakeDuringNight,
  redactRoomForViewer,
  resolveNightOutcome,
  sanitizeNickname,
  tallyVotes,
  emptyNightActions,
  getActiveNightSteps,
  normalizeRoleConfig,
  type PlayerRecord,
  type RoleConfig,
} from './mafiaEngine';

const EXTRAS = { hasManiac: false, hasLover: false, loverMode: 'blockCancelsMafia', deadRoleReveal: 'hide' } as const;
const cfg = (c: Partial<RoleConfig>): RoleConfig => ({ mafiaCount: 1, hasDon: false, hasSheriff: false, hasDoctor: false, ...EXTRAS, ...c });

function makePlayer(overrides: Partial<PlayerRecord> & { id: string }): PlayerRecord {
  return {
    nickname: overrides.id,
    seatNumber: 1,
    isModerator: false,
    isAlive: true,
    isConnected: true,
    role: null,
    micMuted: false,
    camOff: false,
    modForceMuted: false,
    modForceCamHidden: false,
    ...overrides,
  };
}

test('sanitizeNickname trims whitespace, removes newlines, and caps length', () => {
  assert.equal(sanitizeNickname('  Alex\n\tM  '), 'Alex M');
  assert.equal(sanitizeNickname('   ', 'Guest'), 'Guest');
  assert.equal(sanitizeNickname('A'.repeat(40)).length, 24);
});

test('formatSeatNumber formats Moderator and zero-padded seats', () => {
  assert.equal(formatSeatNumber(0), 'MOD');
  assert.equal(formatSeatNumber(1), '01');
  assert.equal(formatSeatNumber(12), '12');
});

test('buildRoleDeck and assignRolesToPlayers preserve Moderator role=null and exact role counts', () => {
  const deck = buildRoleDeck(7, cfg({ mafiaCount: 1, hasDon: true, hasSheriff: true, hasDoctor: true }));
  assert.equal(deck.length, 7);
  assert.equal(deck.filter((r) => r === 'don').length, 1);
  assert.equal(deck.filter((r) => r === 'mafia').length, 1);
  assert.equal(deck.filter((r) => r === 'sheriff').length, 1);
  assert.equal(deck.filter((r) => r === 'doctor').length, 1);
  assert.equal(deck.filter((r) => r === 'villager').length, 3);

  const players: PlayerRecord[] = [
    makePlayer({ id: 'mod', seatNumber: 0, isModerator: true }),
    makePlayer({ id: 'p1', seatNumber: 1 }),
    makePlayer({ id: 'p2', seatNumber: 2 }),
    makePlayer({ id: 'p3', seatNumber: 3 }),
    makePlayer({ id: 'p4', seatNumber: 4 }),
  ];

  const assigned = assignRolesToPlayers(players, cfg({ mafiaCount: 1, hasSheriff: true }));

  assert.equal(assigned[0].role, null);
  const seatedRoles = assigned.slice(1).map((p) => p.role);
  assert.equal(seatedRoles.filter((r) => r === 'mafia').length, 1);
  assert.equal(seatedRoles.filter((r) => r === 'sheriff').length, 1);
  assert.equal(seatedRoles.filter((r) => r === 'villager').length, 2);
});

test('night steps skip eliminated or unused roles and wake only matching roles', () => {
  const players: PlayerRecord[] = [
    makePlayer({ id: 'mod', seatNumber: 0, isModerator: true }),
    makePlayer({ id: 'p1', seatNumber: 1, role: 'mafia', isAlive: true }),
    makePlayer({ id: 'p2', seatNumber: 2, role: 'sheriff', isAlive: false }),
    makePlayer({ id: 'p3', seatNumber: 3, role: 'doctor', isAlive: true }),
    makePlayer({ id: 'p4', seatNumber: 4, role: 'villager', isAlive: true }),
  ];

  assert.equal(getNextNightStep('SLEEP', players), 'MAFIA');
  assert.equal(getNextNightStep('MAFIA', players), 'DOCTOR');
  assert.equal(getNextNightStep('DOCTOR', players), 'RESOLVE');

  assert.equal(isPlayerAwakeDuringNight(players[0], 'SLEEP'), true);
  assert.equal(isPlayerAwakeDuringNight(players[1], 'MAFIA'), true);
  assert.equal(isPlayerAwakeDuringNight(players[4], 'MAFIA'), false);
  assert.equal(isPlayerAwakeDuringNight(players[2], 'SHERIFF'), false); // dead
});

test('resolveNightOutcome handles doctor save vs mafia elimination', () => {
  const players: PlayerRecord[] = [
    makePlayer({ id: 'p1', nickname: 'Alice', seatNumber: 1, role: 'mafia' }),
    makePlayer({ id: 'p2', nickname: 'Bob', seatNumber: 2, role: 'sheriff' }),
    makePlayer({ id: 'p3', nickname: 'Cara', seatNumber: 3, role: 'doctor' }),
  ];

  const savedResult = resolveNightOutcome(players, {
    ...emptyNightActions(),
    mafiaTargetId: 'p2',
    sheriffCheckId: 'p1',
    doctorSaveId: 'p2',
  });
  assert.equal(savedResult.eliminatedPlayerId, null);
  assert.equal(savedResult.savedByDoctor, true);
  assert.equal(savedResult.sheriffFoundMafia, true);

  const killResult = resolveNightOutcome(players, {
    ...emptyNightActions(),
    mafiaTargetId: 'p2',
    doctorSaveId: 'p3',
  });
  assert.equal(killResult.eliminatedPlayerId, 'p2');
  assert.equal(killResult.savedByDoctor, false);
});

test('tallyVotes identifies clear leader, ties, and skips', () => {
  const alive = new Set(['p1', 'p2', 'p3', 'p4']);
  const clear = tallyVotes({ p1: 'p2', p3: 'p2', p4: 'p1' }, alive);
  assert.equal(clear.leaderId, 'p2');
  assert.equal(clear.isTie, false);

  const tie = tallyVotes({ p1: 'p2', p2: 'p1', p3: 'SKIP', p4: 'SKIP' }, alive);
  assert.equal(tie.leaderId, null);
  assert.equal(tie.isTie, false); // SKIP beat or tied; no elimination
});

test('checkWinCondition detects TOWN and MAFIA victory accurately', () => {
  const townWins = [
    makePlayer({ id: 'p1', role: 'mafia', isAlive: false }),
    makePlayer({ id: 'p2', role: 'villager', isAlive: true }),
    makePlayer({ id: 'p3', role: 'doctor', isAlive: true }),
  ];
  assert.equal(checkWinCondition(townWins), 'TOWN');

  const mafiaWins = [
    makePlayer({ id: 'p1', role: 'don', isAlive: true }),
    makePlayer({ id: 'p2', role: 'villager', isAlive: true }),
  ];
  assert.equal(checkWinCondition(mafiaWins), 'MAFIA');
});

test('redactRoomForViewer hides secret roles from non-moderator villagers', () => {
  const players: PlayerRecord[] = [
    makePlayer({ id: 'mod', seatNumber: 0, isModerator: true }),
    makePlayer({ id: 'p1', seatNumber: 1, role: 'mafia' }),
    makePlayer({ id: 'p2', seatNumber: 2, role: 'villager' }),
    makePlayer({ id: 'p3', seatNumber: 3, role: 'sheriff' }),
  ];

  const baseRoom = {
    code: 'ABCD',
    roomName: 'Friday Mafia',
    phase: 'NIGHT' as const,
    nightNumber: 1,
    dayNumber: 0,
    nightStep: 'MAFIA' as const,
    roleConfig: cfg({ mafiaCount: 1, hasSheriff: true }),
    players,
    votes: {},
    nightActions: { ...emptyNightActions(), mafiaTargetId: 'p3' },
    lastMorningSummary: null,
    winner: null,
    timerSecondsLeft: 0,
    timerRunning: false,
    messages: [
      { id: 'm1', senderId: 'p1', senderName: 'p1', text: 'Target 3', timestamp: 1, channel: 'mafia' as const },
      { id: 'm2', senderId: 'mod', senderName: 'mod', text: 'Night begins', timestamp: 2, channel: 'system' as const },
    ],
  };

  const villagerView = redactRoomForViewer(baseRoom, 'p2');
  assert.equal(villagerView.myRole, 'villager');
  assert.equal(villagerView.nightActions, null);
  assert.equal(villagerView.players.find((p) => p.id === 'p1')?.role, null);
  assert.equal(villagerView.players.find((p) => p.id === 'p3')?.role, null);
  assert.equal(villagerView.messages.length, 1);

  const modView = redactRoomForViewer(baseRoom, 'mod');
  assert.equal(modView.isMeModerator, true);
  assert.equal(modView.players.find((p) => p.id === 'p1')?.role, 'mafia');
  assert.equal(modView.nightActions?.mafiaTargetId, 'p3');
  assert.equal(modView.messages.length, 2);
});

// ---- Маніяк, Повія, dead-role reveal ----

const table = () => [
  makePlayer({ id: 'mod', seatNumber: 0, isModerator: true }),
  makePlayer({ id: 'maf', nickname: 'Maf', seatNumber: 1, role: 'mafia' }),
  makePlayer({ id: 'man', nickname: 'Man', seatNumber: 2, role: 'maniac' }),
  makePlayer({ id: 'lov', nickname: 'Lov', seatNumber: 3, role: 'lover' }),
  makePlayer({ id: 'sher', nickname: 'Sher', seatNumber: 4, role: 'sheriff' }),
  makePlayer({ id: 'doc', nickname: 'Doc', seatNumber: 5, role: 'doctor' }),
  makePlayer({ id: 'v1', nickname: 'V1', seatNumber: 6, role: 'villager' }),
  makePlayer({ id: 'v2', nickname: 'V2', seatNumber: 7, role: 'villager' }),
];

test('deck includes Маніяк and Повія when switched on', () => {
  const deck = buildRoleDeck(8, cfg({ mafiaCount: 1, hasSheriff: true, hasDoctor: true, hasManiac: true, hasLover: true }));
  assert.equal(deck.filter((r) => r === 'maniac').length, 1);
  assert.equal(deck.filter((r) => r === 'lover').length, 1);
  assert.equal(deck.length, 8);
});

test('night order: Повія first, Маніяк after the Mafia, and they wake alone', () => {
  const players = table();
  assert.deepEqual(getActiveNightSteps(players), ['SLEEP', 'LOVER', 'MAFIA', 'MANIAC', 'SHERIFF', 'DOCTOR', 'RESOLVE']);
  const lov = players.find((p) => p.id === 'lov')!;
  const man = players.find((p) => p.id === 'man')!;
  assert.equal(isPlayerAwakeDuringNight(lov, 'LOVER'), true);
  assert.equal(isPlayerAwakeDuringNight(man, 'LOVER'), false);
  assert.equal(isPlayerAwakeDuringNight(man, 'MANIAC'), true);
  assert.equal(isPlayerAwakeDuringNight(man, 'MAFIA'), false);
});

test('Mafia and Маніяк can both kill in one night (two deaths)', () => {
  const out = resolveNightOutcome(table(), { ...emptyNightActions(), mafiaTargetId: 'v1', maniacTargetId: 'v2' });
  assert.deepEqual(out.eliminatedPlayerIds, ['v1', 'v2']);
  assert.equal(out.summaryLog.key, 'nightKilledTwo');
});

test('same target from Mafia and Маніяк dies once; the Doctor can save one victim', () => {
  const same = resolveNightOutcome(table(), { ...emptyNightActions(), mafiaTargetId: 'v1', maniacTargetId: 'v1' });
  assert.deepEqual(same.eliminatedPlayerIds, ['v1']);
  const saved = resolveNightOutcome(table(), { ...emptyNightActions(), mafiaTargetId: 'v1', maniacTargetId: 'v2', doctorSaveId: 'v2' });
  assert.deepEqual(saved.eliminatedPlayerIds, ['v1']);
  assert.equal(saved.savedByDoctor, true);
});

test('the Шериф sees the Маніяк as not Mafia', () => {
  const out = resolveNightOutcome(table(), { ...emptyNightActions(), sheriffCheckId: 'man' });
  assert.equal(out.sheriffFoundMafia, false);
});

test('Повія blocks the visited player: Маніяк, Doctor and Sheriff abilities fail', () => {
  const man = resolveNightOutcome(table(), { ...emptyNightActions(), loverVisitId: 'man', maniacTargetId: 'v1' });
  assert.deepEqual(man.eliminatedPlayerIds, []);
  assert.equal(man.blockedPlayerId, 'man');
  const doc = resolveNightOutcome(table(), { ...emptyNightActions(), loverVisitId: 'doc', mafiaTargetId: 'v1', doctorSaveId: 'v1' });
  assert.deepEqual(doc.eliminatedPlayerIds, ['v1']);
  const sher = resolveNightOutcome(table(), { ...emptyNightActions(), loverVisitId: 'sher', sheriffCheckId: 'maf' });
  assert.equal(sher.sheriffFoundMafia, null);
});

test('Повія visiting a Mafia member: the three house rules', () => {
  const acts = { ...emptyNightActions(), loverVisitId: 'maf', mafiaTargetId: 'v1' };
  assert.deepEqual(resolveNightOutcome(table(), acts, 'blockCancelsMafia').eliminatedPlayerIds, []);
  assert.deepEqual(resolveNightOutcome(table(), acts, 'blockOnly').eliminatedPlayerIds, ['v1']);
  assert.deepEqual(resolveNightOutcome(table(), acts, 'blockAlibi').eliminatedPlayerIds, ['v1']);
});

test('Повія alibi: the visited player cannot be killed that night', () => {
  const acts = { ...emptyNightActions(), loverVisitId: 'v1', mafiaTargetId: 'v1', maniacTargetId: 'v1' };
  assert.deepEqual(resolveNightOutcome(table(), acts, 'blockAlibi').eliminatedPlayerIds, []);
  assert.deepEqual(resolveNightOutcome(table(), acts, 'blockOnly').eliminatedPlayerIds, ['v1']);
});

test('a dead Повія blocks nobody', () => {
  const players = table().map((p) => (p.id === 'lov' ? { ...p, isAlive: false } : p));
  const out = resolveNightOutcome(players, { ...emptyNightActions(), loverVisitId: 'man', maniacTargetId: 'v1' });
  assert.deepEqual(out.eliminatedPlayerIds, ['v1']);
});

test('Маніяк wins when he is one of the last two alive', () => {
  const two = [
    makePlayer({ id: 'man', seatNumber: 1, role: 'maniac' }),
    makePlayer({ id: 'v1', seatNumber: 2, role: 'villager' }),
  ];
  assert.equal(checkWinCondition(two), 'MANIAC');
  const vsMafia = [
    makePlayer({ id: 'man', seatNumber: 1, role: 'maniac' }),
    makePlayer({ id: 'maf', seatNumber: 2, role: 'mafia' }),
  ];
  assert.equal(checkWinCondition(vsMafia), 'MANIAC');
});

test('town only wins once the Mafia AND the Маніяк are gone', () => {
  const players = [
    makePlayer({ id: 'man', seatNumber: 1, role: 'maniac' }),
    makePlayer({ id: 'v1', seatNumber: 2, role: 'villager' }),
    makePlayer({ id: 'v2', seatNumber: 3, role: 'villager' }),
  ];
  assert.equal(checkWinCondition(players), null);
  assert.equal(checkWinCondition(players.map((p) => (p.id === 'man' ? { ...p, isAlive: false } : p))), 'TOWN');
});

test('Mafia win counts the Маніяк as one of the others', () => {
  const players = [
    makePlayer({ id: 'm1', seatNumber: 1, role: 'mafia' }),
    makePlayer({ id: 'man', seatNumber: 2, role: 'maniac' }),
    makePlayer({ id: 'v1', seatNumber: 3, role: 'villager' }),
  ];
  assert.equal(checkWinCondition(players), null);
  const twoMafia = [...players, makePlayer({ id: 'm2', seatNumber: 4, role: 'mafia' })];
  assert.equal(checkWinCondition(twoMafia), 'MAFIA');
});

test('Роль загиблого: living players see dead roles only when set to reveal', () => {
  const players = table().map((p) => (p.id === 'maf' ? { ...p, isAlive: false } : p));
  const room = (deadRoleReveal: 'hide' | 'reveal') => ({
    code: 'X', roomName: 'r', phase: 'DAY' as const, nightNumber: 1, dayNumber: 1, nightStep: 'SLEEP' as const,
    roleConfig: cfg({ deadRoleReveal }), players, votes: {}, nightActions: emptyNightActions(),
    lastMorningSummary: null, winner: null, timerSecondsLeft: 0, timerRunning: false, messages: [],
  });
  assert.equal(redactRoomForViewer(room('hide'), 'v1').players.find((p) => p.id === 'maf')?.role, null);
  assert.equal(redactRoomForViewer(room('reveal'), 'v1').players.find((p) => p.id === 'maf')?.role, 'mafia');
  // living players' roles stay secret either way
  assert.equal(redactRoomForViewer(room('reveal'), 'v1').players.find((p) => p.id === 'man')?.role, null);
});

test('older role configs get safe defaults', () => {
  const fb = cfg({ mafiaCount: 2, hasSheriff: true });
  const n = normalizeRoleConfig({ mafiaCount: 3, hasDon: true, loverMode: 'nonsense' as never }, fb);
  assert.equal(n.mafiaCount, 3);
  assert.equal(n.hasManiac, false);
  assert.equal(n.loverMode, 'blockCancelsMafia');
  assert.equal(n.deadRoleReveal, 'hide');
});
