const CORE_NAMES = new Set([
  "程龙",
  "程鹏",
  "樱木花道",
  "流川枫",
  "三井寿",
  "仙道彰",
  "泽北荣治",
  "牧绅一",
  "森重宽",
  "诸星大",
  "土屋淳"
]);

const ATTR_LABELS = {
  speed: "速度",
  strength: "力量",
  jump: "弹跳",
  stamina: "耐力",
  shooting: "投篮",
  three: "三分",
  dribble: "运球",
  passing: "传球",
  rebound: "篮板",
  block: "盖帽",
  steal: "抢断",
  morale: "士气"
};

const OFFENSE_ATTRS = {
  快攻反击: ["speed", "stamina", "passing", "rebound", "jump"],
  高速跑轰: ["speed", "stamina", "three", "passing", "morale"],
  王牌单打: ["shooting", "dribble", "strength", "jump", "morale"],
  低位强攻: ["strength", "rebound", "shooting", "block", "morale"],
  挡拆外切: ["dribble", "passing", "shooting", "speed", "three"],
  外线炮轰: ["three", "shooting", "passing", "speed", "stamina"],
  高位策应: ["passing", "dribble", "shooting", "morale", "stamina"],
  长人阵地: ["height_cm", "rebound", "strength", "block", "shooting"],
  全员跑动: ["stamina", "passing", "speed", "shooting", "morale"],
  耐心传导: ["passing", "shooting", "morale", "stamina", "dribble"],
  双核联动: ["passing", "shooting", "strength", "rebound", "morale"],
  均衡进攻: ["ovr", "passing", "shooting", "morale", "stamina"]
};

const DEFENSE_COUNTERS = {
  二三联防: ["低位强攻", "王牌单打", "长人阵地"],
  收缩护筐: ["低位强攻", "长人阵地", "快攻反击"],
  内线收缩: ["低位强攻", "长人阵地", "快攻反击"],
  外线贴防: ["外线炮轰", "挡拆外切", "全员跑动"],
  全场紧逼: ["耐心传导", "外线炮轰", "挡拆外切"],
  人盯人压迫: ["耐心传导", "均衡进攻"],
  半场压迫: ["耐心传导", "外线炮轰", "挡拆外切"],
  重点包夹: ["王牌单打", "双核联动"],
  换防延误: ["挡拆外切", "高位策应"],
  篮板保护: ["长人阵地", "快攻反击"]
};

const STAT_KEYS = ["pts", "reb", "ast", "stl", "blk", "tov", "threeMade", "threeAtt", "ftMade", "ftAtt", "fouls", "skillTriggers"];

export { ATTR_LABELS, CORE_NAMES };

export function emptyStats() {
  return {
    pts: 0,
    reb: 0,
    ast: 0,
    stl: 0,
    blk: 0,
    tov: 0,
    threeMade: 0,
    threeAtt: 0,
    ftMade: 0,
    ftAtt: 0,
    fouls: 0,
    skillTriggers: 0
  };
}

export function clone(value) {
  return structuredClone(value);
}

export function buildMaps(teams, skills) {
  const teamsById = {};
  const playersById = {};
  const teamByPlayerId = {};
  const skillsById = {};
  teams.forEach((team) => {
    teamsById[team.team_id] = team;
    team.players.forEach((player) => {
      playersById[player.player_id] = player;
      teamByPlayerId[player.player_id] = team;
    });
  });
  skills.forEach((skill) => {
    skillsById[skill.skill_id] = skill;
  });
  return { teamsById, playersById, teamByPlayerId, skillsById };
}

export function buildLineup(team) {
  const order = ["PG", "SG", "SF", "PF", "C"];
  const selected = [];
  order.forEach((position) => {
    const best = team.players
      .filter((player) => player.position === position && !selected.includes(player.player_id))
      .sort((a, b) => b.ovr - a.ovr)[0];
    if (best) selected.push(best.player_id);
  });
  team.players
    .filter((player) => !selected.includes(player.player_id))
    .sort((a, b) => b.ovr - a.ovr)
    .forEach((player) => {
      if (selected.length < 5) selected.push(player.player_id);
    });
  return selected;
}

export function createTournamentState(teams, selectedTeamId) {
  const groups = buildTournamentGroups(teams);
  const standings = {};
  teams.forEach((team) => {
    standings[team.team_id] = {
      teamId: team.team_id,
      w: 0,
      l: 0,
      pf: 0,
      pa: 0,
      diff: 0,
      points: 0,
      rank: 0,
      qualified: false
    };
  });
  const schedule = buildGroupSchedule(groups);
  const firstPlayerGame = findNextPlayerGame({ schedule, currentPhase: { type: "group", roundIndex: 0 }, selectedTeamId });
  const team = teams.find((item) => item.team_id === selectedTeamId);
  return recalcDerived({
    selectedTeamId,
    currentPhase: { type: "group", roundIndex: 0, label: "小组赛第1轮" },
    groups,
    schedule,
    standings,
    bracket: buildEmptyBracket(),
    currentGameId: firstPlayerGame?.gameId || null,
    activeGameState: null,
    completedGames: [],
    gameResults: {},
    boxScores: {},
    playerTotals: createInitialPlayerTotals(teams),
    teamTotals: createInitialTeamTotals(teams),
    leaderboards: {},
    currentScreen: "tournament",
    lineup: {
      starters: buildLineup(team),
      offense: team.main_offense,
      backup: team.backup_offense,
      defense: team.main_defense,
      focusOpponentId: "",
      focusPlayerId: "",
      foulStrategy: "正常防守",
      rotation: "balanced"
    },
    lastRoundGameIds: [],
    postGameId: null,
    ending: null,
    createdAt: Date.now()
  }, teams);
}

function buildTournamentGroups(teams) {
  const groupIds = ["A", "B", "C", "D"];
  const groups = groupIds.map((groupId) => ({
    id: groupId,
    name: `${groupId}组`,
    teamIds: []
  }));
  const byTier = teams.reduce((map, team) => {
    const tier = team.tier || "D";
    if (!map[tier]) map[tier] = [];
    map[tier].push(team);
    return map;
  }, {});
  ["S", "A", "B", "C", "D"].forEach((tier) => shuffleInPlace(byTier[tier] || []));
  assignTeamsToGroups(groups, byTier.S || []);
  assignTeamsToGroups(groups, byTier.A || []);
  assignTeamsToGroups(groups, byTier.B || []);
  assignTeamsToGroups(groups, [...(byTier.C || []), ...(byTier.D || [])]);
  return groups.map((group, index) => ({
    ...group,
    id: groupIds[index],
    name: `${groupIds[index]}组`
  }));
}

function assignTeamsToGroups(groups, teams) {
  const order = shuffleInPlace([...groups]);
  teams.forEach((team, index) => {
    const candidates = order
      .filter((group) => group.teamIds.length < 4)
      .sort((a, b) => a.teamIds.length - b.teamIds.length || Math.random() - 0.5);
    const target = teams.length <= groups.length ? order[index % order.length] : candidates[0];
    (target?.teamIds.length < 4 ? target : candidates[0])?.teamIds.push(team.team_id);
  });
}

function shuffleInPlace(list) {
  for (let index = list.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [list[index], list[swapIndex]] = [list[swapIndex], list[index]];
  }
  return list;
}

function buildGroupSchedule(groups) {
  const pairings = [
    [[0, 3], [1, 2]],
    [[0, 2], [3, 1]],
    [[0, 1], [2, 3]]
  ];
  return pairings.map((roundPairs, roundIndex) => ({
    id: `group-${roundIndex + 1}`,
    type: "group",
    roundIndex,
    label: `小组赛第${roundIndex + 1}轮`,
    games: groups.flatMap((group) =>
      roundPairs.map(([homeIndex, awayIndex], gameIndex) => ({
        gameId: `G-${group.id}-${roundIndex + 1}-${gameIndex + 1}`,
        groupId: group.id,
        phase: "group",
        roundIndex,
        roundLabel: `小组赛第${roundIndex + 1}轮`,
        homeId: group.teamIds[homeIndex],
        awayId: group.teamIds[awayIndex],
        status: "未开始",
        homeScore: null,
        awayScore: null,
        winnerId: null
      }))
    )
  }));
}

function buildEmptyBracket() {
  return [
    { id: "qf", label: "八强赛", games: [
      { gameId: "QF-1", phase: "knockout", roundIndex: 0, roundLabel: "八强赛", seedLabel: "A1 vs B2", homeSeed: "A1", awaySeed: "B2", homeId: null, awayId: null, status: "未开始", homeScore: null, awayScore: null, winnerId: null },
      { gameId: "QF-2", phase: "knockout", roundIndex: 0, roundLabel: "八强赛", seedLabel: "C1 vs D2", homeSeed: "C1", awaySeed: "D2", homeId: null, awayId: null, status: "未开始", homeScore: null, awayScore: null, winnerId: null },
      { gameId: "QF-3", phase: "knockout", roundIndex: 0, roundLabel: "八强赛", seedLabel: "B1 vs A2", homeSeed: "B1", awaySeed: "A2", homeId: null, awayId: null, status: "未开始", homeScore: null, awayScore: null, winnerId: null },
      { gameId: "QF-4", phase: "knockout", roundIndex: 0, roundLabel: "八强赛", seedLabel: "D1 vs C2", homeSeed: "D1", awaySeed: "C2", homeId: null, awayId: null, status: "未开始", homeScore: null, awayScore: null, winnerId: null }
    ] },
    { id: "sf", label: "半决赛", games: [
      { gameId: "SF-1", phase: "knockout", roundIndex: 1, roundLabel: "半决赛", seedLabel: "QF1胜者 vs QF2胜者", homeId: null, awayId: null, status: "未开始", homeScore: null, awayScore: null, winnerId: null },
      { gameId: "SF-2", phase: "knockout", roundIndex: 1, roundLabel: "半决赛", seedLabel: "QF3胜者 vs QF4胜者", homeId: null, awayId: null, status: "未开始", homeScore: null, awayScore: null, winnerId: null }
    ] },
    { id: "final", label: "决赛", games: [
      { gameId: "F-1", phase: "knockout", roundIndex: 2, roundLabel: "决赛", seedLabel: "半决赛胜者", homeId: null, awayId: null, status: "未开始", homeScore: null, awayScore: null, winnerId: null }
    ] }
  ];
}

function createInitialPlayerTotals(teams) {
  const totals = {};
  teams.forEach((team) => {
    team.players.forEach((player) => {
      totals[player.player_id] = {
        playerId: player.player_id,
        teamId: team.team_id,
        name: player.name,
        position: player.position,
        isCore: isCorePlayer(player),
        games: 0,
        stats: emptyStats()
      };
    });
  });
  return totals;
}

function createInitialTeamTotals(teams) {
  const totals = {};
  teams.forEach((team) => {
    totals[team.team_id] = {
      teamId: team.team_id,
      games: 0,
      w: 0,
      l: 0,
      pf: 0,
      pa: 0
    };
  });
  return totals;
}

export function getCurrentRound(state) {
  if (state.currentPhase.type === "group") return state.schedule[state.currentPhase.roundIndex];
  if (state.currentPhase.type === "knockout") return state.bracket[state.currentPhase.roundIndex];
  return null;
}

export function getAllGames(state) {
  return [...state.schedule.flatMap((round) => round.games), ...state.bracket.flatMap((round) => round.games)];
}

export function findGame(state, gameId) {
  return getAllGames(state).find((game) => game.gameId === gameId) || null;
}

export function getNextPlayerGame(state) {
  return findNextPlayerGame(state);
}

function findNextPlayerGame(state) {
  const round = getCurrentRound(state) || state.schedule?.[state.currentPhase?.roundIndex || 0];
  if (!round) return null;
  return round.games.find((game) =>
    game.status !== "已结束" &&
    (game.homeId === state.selectedTeamId || game.awayId === state.selectedTeamId)
  ) || null;
}

export function getNextOpponent(state, teamsById) {
  const game = state.activeGameState ? findGame(state, state.activeGameState.gameId) : getNextPlayerGame(state);
  if (!game) return null;
  const opponentId = game.homeId === state.selectedTeamId ? game.awayId : game.homeId;
  return teamsById[opponentId] || null;
}

export function createActiveGame(state, teamsById, commentary) {
  if (state.activeGameState) return state;
  const game = findGame(state, state.currentGameId) || getNextPlayerGame(state);
  if (!game || !game.homeId || !game.awayId) return state;
  const active = createGameState({
    game,
    home: teamsById[game.homeId],
    away: teamsById[game.awayId],
    selectedTeamId: state.selectedTeamId,
    lineup: state.lineup,
    commentary
  });
  const next = clone(state);
  next.currentGameId = game.gameId;
  next.activeGameState = active;
  next.currentScreen = "match";
  markGameStatus(next, game.gameId, "进行中");
  return next;
}

function createGameState({ game, home, away, selectedTeamId, lineup }) {
  const homeSettings = home.team_id === selectedTeamId ? lineup : defaultLineup(home);
  const awaySettings = away.team_id === selectedTeamId ? lineup : defaultLineup(away);
  const gameState = {
    gameId: game.gameId,
    phase: game.phase,
    groupId: game.groupId || null,
    roundLabel: game.roundLabel,
    homeId: home.team_id,
    awayId: away.team_id,
    selectedTeamId,
    quarter: 1,
    segmentInQuarter: 0,
    period: "H1",
    periodLabel: "上半场",
    periodIndex: 0,
    node: 0,
    nodeInPeriod: 0,
    totalRegulationNodes: 40,
    periodLength: 20,
    overtimeIndex: 0,
    clock: "20:00",
    possession: home.team_id,
    homeScore: 0,
    awayScore: 0,
    homePeriods: [0, 0],
    awayPeriods: [0, 0],
    periodLabels: ["上半场", "下半场"],
    homeQuarters: [0, 0],
    awayQuarters: [0, 0],
    homeState: createTeamGameState(home, homeSettings),
    awayState: createTeamGameState(away, awaySettings),
    playerStats: {},
    log: [],
    keyEvents: [],
    latestEvent: "比赛准备开始。",
    latestScoreSwing: "0-0",
    feedback: "赛前布置已确认，上半场会按当前战术推进。",
    coachTip: {
      issue: "开局观察双方阵容对位。",
      advice: "先用预设战术打两个节点，观察体力和犯规走势。",
      risk: "过早大幅调整可能影响球员执行度。"
    },
    inHalftime: false,
    halftimeComplete: false,
    paused: false,
    finished: false,
    winnerId: null,
    mvp: null
  };
  [...home.players, ...away.players].forEach((player) => {
    const team = home.players.some((item) => item.player_id === player.player_id) ? home : away;
    gameState.playerStats[player.player_id] = {
      playerId: player.player_id,
      teamId: team.team_id,
      name: player.name,
      position: player.position,
      isCore: isCorePlayer(player),
      stats: emptyStats()
    };
  });
  syncStats(gameState.homeState, gameState);
  syncStats(gameState.awayState, gameState);
  return gameState;
}

function defaultLineup(team) {
  return {
    starters: buildLineup(team),
    offense: team.main_offense || "均衡进攻",
    backup: team.backup_offense || "耐心传导",
    defense: team.main_defense || "人盯人压迫",
    focusOpponentId: "",
    focusPlayerId: "",
    foulStrategy: "正常防守",
    rotation: "balanced"
  };
}

function createTeamGameState(team, settings) {
  const players = {};
  const initialOffense = settings.offense || team.main_offense || "均衡进攻";
  team.players.forEach((player) => {
    players[player.player_id] = {
      ...player,
      staminaNow: 100,
      moraleNow: clamp(player.morale || 70, 35, 100),
      fouls: 0,
      fouledOut: false,
      stats: emptyStats(),
      skillCooldown: 0
    };
  });
  return {
    teamId: team.team_id,
    offense: initialOffense,
    backup: settings.backup || team.backup_offense || "耐心传导",
    defense: settings.defense || team.main_defense || "人盯人压迫",
    focusOpponentId: settings.focusOpponentId || "",
    focusPlayerId: settings.focusPlayerId || "",
    foulStrategy: settings.foulStrategy || "正常防守",
    onCourt: settings.starters?.length === 5 ? settings.starters : buildLineup(team),
    players,
    morale: 70,
    execution: 70,
    avgStamina: 100,
    adaptation: 0,
    timeouts: 3,
    teamFouls: [0, 0, 0, 0],
    turnoversByQuarter: [0, 0, 0, 0],
    reboundsByQuarter: [0, 0, 0, 0],
    threesByQuarter: [0, 0, 0, 0],
    tacticUse: {},
    tacticMastery: { [initialOffense]: 1 },
    talksLeft: 3,
    aiAdjustments: 0,
    instructions: {},
    pendingSettings: {}
  };
}

export function simulateSegment(gameState, commentary) {
  const game = clone(gameState);
  if (game.finished || game.inHalftime) return game;
  applyPending(game.homeState);
  applyPending(game.awayState);
  ensurePeriodSlot(game);
  updateExecution(game.homeState, game.awayState);
  updateExecution(game.awayState, game.homeState);

  game.node += 1;
  game.nodeInPeriod += 1;
  game.segmentInQuarter = game.nodeInPeriod;
  game.quarter = game.periodIndex + 1;
  game.clock = segmentClock(game);
  const possessions = randInt(1, 3);
  for (let i = 0; i < possessions; i += 1) {
    simulatePossession(game, "home", commentary);
    simulatePossession(game, "away", commentary);
  }
  handleTacticalFouls(game, commentary);
  updateStamina(game.homeState);
  updateStamina(game.awayState);
  autoCoach(game.homeState, game.awayState, game.homeId !== game.selectedTeamId, game);
  autoCoach(game.awayState, game.homeState, game.awayId !== game.selectedTeamId, game);
  syncStats(game.homeState, game);
  syncStats(game.awayState, game);
  updateFeedback(game);

  if (game.node === 20 && !game.halftimeComplete) {
    game.inHalftime = true;
    game.clock = "00:00";
    addLog(game, "summary", `上半场结束，比分 ${game.homeScore}-${game.awayScore}。`);
    return game;
  }

  if (game.period === "H2" && game.node >= 40 && game.nodeInPeriod >= 20) {
    if (game.homeScore === game.awayScore) startOvertime(game);
    else finishGame(game);
    return game;
  }

  if (game.period.startsWith("OT") && game.nodeInPeriod >= 5) {
    if (game.homeScore === game.awayScore) startOvertime(game);
    else finishGame(game);
  }
  return game;
}

export function resumeSecondHalf(gameState) {
  const game = clone(gameState);
  if (!game.inHalftime) return game;
  game.inHalftime = false;
  game.halftimeComplete = true;
  game.period = "H2";
  game.periodLabel = "下半场";
  game.periodIndex = 1;
  game.periodLength = 20;
  game.nodeInPeriod = 0;
  game.segmentInQuarter = 0;
  game.quarter = 2;
  game.clock = "20:00";
  quarterRest(game.homeState, 9);
  quarterRest(game.awayState, 9);
  addLog(game, "summary", "中场调整结束，下半场开始。");
  return game;
}

function startOvertime(game) {
  game.overtimeIndex = (game.overtimeIndex || 0) + 1;
  game.period = `OT${game.overtimeIndex}`;
  game.periodLabel = `加时赛${game.overtimeIndex}`;
  game.periodIndex = game.homePeriods.length;
  game.periodLength = 5;
  game.nodeInPeriod = 0;
  game.segmentInQuarter = 0;
  game.quarter = game.periodIndex + 1;
  game.clock = "05:00";
  game.periodLabels.push(game.periodLabel);
  game.homePeriods.push(0);
  game.awayPeriods.push(0);
  game.homeQuarters = game.homePeriods;
  game.awayQuarters = game.awayPeriods;
  quarterRest(game.homeState, 4);
  quarterRest(game.awayState, 4);
  addLog(game, "summary", `常规时间战平，进入${game.periodLabel}。`);
}

function segmentClock(game) {
  const remaining = Math.max(0, game.periodLength - game.nodeInPeriod);
  return `${String(remaining).padStart(2, "0")}:00`;
}

function ensurePeriodSlot(game) {
  while (game.homePeriods.length <= game.periodIndex) game.homePeriods.push(0);
  while (game.awayPeriods.length <= game.periodIndex) game.awayPeriods.push(0);
  while (game.periodLabels.length <= game.periodIndex) game.periodLabels.push(game.periodLabel);
  while (game.homeState.teamFouls.length <= game.periodIndex) game.homeState.teamFouls.push(0);
  while (game.awayState.teamFouls.length <= game.periodIndex) game.awayState.teamFouls.push(0);
  while (game.homeState.turnoversByQuarter.length <= game.periodIndex) game.homeState.turnoversByQuarter.push(0);
  while (game.awayState.turnoversByQuarter.length <= game.periodIndex) game.awayState.turnoversByQuarter.push(0);
  while (game.homeState.reboundsByQuarter.length <= game.periodIndex) game.homeState.reboundsByQuarter.push(0);
  while (game.awayState.reboundsByQuarter.length <= game.periodIndex) game.awayState.reboundsByQuarter.push(0);
  while (game.homeState.threesByQuarter.length <= game.periodIndex) game.homeState.threesByQuarter.push(0);
  while (game.awayState.threesByQuarter.length <= game.periodIndex) game.awayState.threesByQuarter.push(0);
}

function periodIndex(game) {
  return game.periodIndex ?? Math.max(0, (game.quarter || 1) - 1);
}

function simulatePossession(game, side, commentary, clutch = false) {
  const offense = side === "home" ? game.homeState : game.awayState;
  const defense = side === "home" ? game.awayState : game.homeState;
  const offenseTeamId = side === "home" ? game.homeId : game.awayId;
  const defenseTeamId = side === "home" ? game.awayId : game.homeId;
  game.possession = offenseTeamId;

  const tactic = chooseTactic(offense);
  const shooter = chooseShooter(offense, tactic);
  const passer = choosePasser(offense, shooter.player_id);
  const defender = chooseDefender(defense, shooter.position);
  const skill = maybeTriggerSkill(shooter, offense);
  const shotType = chooseShotType(tactic, shooter);
  const countered = (DEFENSE_COUNTERS[defense.defense] || []).includes(tactic);
  const executionBonus = (offense.execution - 70) / 100;
  const fatiguePenalty = shooter.staminaNow < 30 ? -0.12 : shooter.staminaNow < 45 ? -0.06 : shooter.staminaNow < 65 ? -0.03 : 0;
  const turnoverChance = clamp(0.08 + (countered ? 0.04 : 0) - executionBonus * 0.08 - fatiguePenalty * 0.25, 0.03, 0.22);

  if (Math.random() < turnoverChance) {
    shooter.stats.tov += 1;
    offense.turnoversByQuarter[periodIndex(game)] += 1;
    if (Math.random() < 0.55) defender.stats.stl += 1;
    offense.morale = clamp(offense.morale - 1, 35, 100);
    defense.morale = clamp(defense.morale + 1, 35, 100);
    addLog(game, "turnover", `${shooter.name}处理球失误，${defender.name}给了他很大压力。`);
    return;
  }

  let foulChance = foulProbability(tactic, defense.defense, shooter, defender, defense.morale, clutch);
  if (defense.foulStrategy === "保守防守") foulChance *= 0.72;
  if (defense.foulStrategy === "强硬防守") foulChance *= 1.28;
  if (defense.foulStrategy === "最后两分钟战术犯规") foulChance *= 1.5;
  if (Math.random() < foulChance) {
    const offensive = Math.random() < (tactic === "王牌单打" ? 0.11 : 0.05);
    if (offensive) {
      shooter.fouls += 1;
      shooter.stats.fouls += 1;
      addLog(game, "foul", pickTemplate(commentary, "freeThrowFoulEvents", {
        player: shooter.name,
        defender: defender.name,
        fouls: shooter.fouls
      }) || `${shooter.name}被吹进攻犯规，球权转换。`);
      checkFoulOut(game, offense, shooter);
      return;
    }

    defender.fouls += 1;
    defender.stats.fouls += 1;
    defense.teamFouls[periodIndex(game)] += 1;
    const andOne = Math.random() < 0.18;
    const freeThrows = shotType === "three" ? 3 : andOne ? 1 : 2;
    if (andOne) {
      addPoints(game, side, shooter, shotType === "three" ? 3 : 2);
      if (shotType === "three") shooter.stats.threeMade += 1;
      addLog(game, "foul", pickTemplate(commentary, "freeThrowFoulEvents", { player: shooter.name, defender: defender.name, fouls: defender.fouls }) || `${shooter.name}打成还造成犯规，获得加罚。`);
    } else {
      addLog(game, "foul", pickTemplate(commentary, "freeThrowFoulEvents", { player: shooter.name, defender: defender.name, fouls: defender.fouls }) || `${shooter.name}造成投篮犯规，获得${freeThrows}次罚球。`);
    }
    if (defense.teamFouls[periodIndex(game)] === 5) {
      addLog(game, "foul", `团队犯规到数，${defenseTeamId}本节之后进入加罚。`);
    }
    shootFreeThrows(game, side, shooter, freeThrows, commentary, clutch);
    checkFoulOut(game, defense, defender);
    return;
  }

  if (shotType === "three") shooter.stats.threeAtt += 1;
  const base = shotType === "three" ? shooter.three * 0.0042 : shooter.shooting * 0.0048;
  const skillBonus = skill ? (skill.type === "featured" ? 0.08 : 0.04) : 0;
  const makeChance = clamp(base + executionBonus + fatiguePenalty + skillBonus + (countered ? -0.08 : 0.02), 0.18, shotType === "three" ? 0.55 : 0.68);
  if (skill) {
    shooter.stats.skillTriggers += 1;
    addLog(game, "skill", `技能触发：${shooter.name}「${skill.name}」。${skill.effect}`);
  }

  if (Math.random() < makeChance) {
    const points = shotType === "three" ? 3 : 2;
    addPoints(game, side, shooter, points);
    if (shotType === "three") {
      shooter.stats.threeMade += 1;
      offense.threesByQuarter[periodIndex(game)] += 1;
    }
    if (passer) passer.stats.ast += 1;
    offense.morale = clamp(offense.morale + (points === 3 ? 2 : 1), 35, 100);
    defense.morale = clamp(defense.morale - 1, 35, 100);
    const event = pickTemplate(commentary, shotType === "three" || tactic === "外线炮轰" ? "tacticEvents" : "normalEvents", {
      player: shooter.name,
      assist: passer?.name || shooter.name,
      defender: defender.name,
      tactic,
      score: `${game.homeScore}-${game.awayScore}`
    });
    addLog(game, "score", event || `${shooter.name}完成${points}分进攻。`);
  } else {
    const blockChance = clamp((defender.block - 55) * 0.003 + (shotType === "two" ? 0.055 : 0.018), 0.02, 0.24);
    if (Math.random() < blockChance) {
      defender.stats.blk += 1;
      defense.morale = clamp(defense.morale + 2, 35, 100);
      offense.morale = clamp(offense.morale - 1, 35, 100);
      addLog(game, "block", `${defender.name}判断准确，封盖了${shooter.name}的出手。`);
      return;
    }
    const reboundOwner = Math.random() < reboundEdge(offense, defense, tactic) ? offense : defense;
    const rebounder = chooseRebounder(reboundOwner);
    rebounder.stats.reb += 1;
    if (reboundOwner.reboundsByQuarter) reboundOwner.reboundsByQuarter[periodIndex(game)] += 1;
    addLog(game, "rebound", `${shooter.name}出手不中，${rebounder.name}保护篮板。`);
  }
}

function chooseTactic(state) {
  const roll = Math.random();
  if (roll < 0.68) return state.offense;
  if (roll < 0.84) return state.backup;
  return "均衡进攻";
}

function chooseShooter(state, tactic) {
  const attrs = OFFENSE_ATTRS[tactic] || OFFENSE_ATTRS["均衡进攻"];
  const candidates = state.onCourt.map((id) => state.players[id]).filter((player) => !player.fouledOut);
  return weightedPick(candidates.map((player) => {
    let score = attrs.reduce((sum, attr) => sum + (player[attr] || player.ovr || 60), 0) / attrs.length;
    if (isCorePlayer(player)) score += 18;
    if (player.is_featured) score += 16;
    if (tactic === "王牌单打" && isCorePlayer(player)) score += 30;
    if (state.focusPlayerId === player.player_id) score += 22;
    if (state.instructions?.[player.player_id] === "降低出手") score -= 22;
    if (state.instructions?.[player.player_id] === "重点保护") score -= 10;
    if (tactic === "双核联动" && isCorePlayer(player)) score += 22;
    if (tactic === "低位强攻" && ["PF", "C"].includes(player.position)) score += 14;
    if (tactic === "外线炮轰" && ["PG", "SG", "SF"].includes(player.position)) score += 10;
    score *= clamp(player.staminaNow / 85, 0.55, 1.1);
    return { item: player, weight: Math.max(1, score) };
  }));
}

function choosePasser(state, shooterId) {
  const passers = state.onCourt
    .map((id) => state.players[id])
    .filter((player) => player.player_id !== shooterId && !player.fouledOut);
  if (!passers.length) return null;
  return weightedPick(passers.map((player) => ({ item: player, weight: player.passing + (player.position === "PG" ? 12 : 0) })));
}

function chooseDefender(state, position) {
  return state.onCourt
    .map((id) => state.players[id])
    .find((player) => player.position === position && !player.fouledOut) ||
    state.onCourt.map((id) => state.players[id]).find((player) => !player.fouledOut) ||
    Object.values(state.players)[0];
}

function chooseRebounder(state) {
  return weightedPick(state.onCourt
    .map((id) => state.players[id])
    .filter((player) => !player.fouledOut)
    .map((player) => ({ item: player, weight: player.rebound + player.jump * 0.3 + (["PF", "C"].includes(player.position) ? 20 : 0) })));
}

function chooseShotType(tactic, shooter) {
  if (tactic === "外线炮轰") return Math.random() < 0.72 ? "three" : "two";
  if (["高速跑轰", "挡拆外切"].includes(tactic)) return Math.random() < 0.38 ? "three" : "two";
  if (shooter.three > 78 && ["PG", "SG", "SF"].includes(shooter.position)) return Math.random() < 0.42 ? "three" : "two";
  return "two";
}

function foulProbability(tactic, defense, shooter, defender, morale, clutch) {
  let chance = 0.08;
  if (["低位强攻", "王牌单打", "快攻反击"].includes(tactic)) chance += 0.045;
  if (["全场紧逼", "人盯人压迫", "半场压迫", "外线贴防"].includes(defense)) chance += 0.035;
  if (defender.staminaNow < 45) chance += 0.035;
  if (morale < 55) chance += 0.02;
  if (shooter.strength > 82) chance += 0.018;
  if (clutch) chance += 0.025;
  return clamp(chance, 0.03, 0.24);
}

function shootFreeThrows(game, side, shooter, attempts, commentary, clutch) {
  for (let i = 1; i <= attempts; i += 1) {
    let rate = (shooter.shooting * 0.45 + shooter.morale * 0.35 + shooter.staminaNow * 0.2) / 100;
    if (shooter.is_featured || (shooter.primary_skill || "").includes("射手")) rate += 0.04;
    if (["PF", "C"].includes(shooter.position) && shooter.shooting < 65) rate -= 0.045;
    if (clutch && shooter.moraleNow > 85) rate += 0.025;
    if (clutch && shooter.moraleNow < 60) rate -= 0.035;
    shooter.stats.ftAtt += 1;
    if (Math.random() < clamp(rate, 0.42, 0.92)) {
      shooter.stats.ftMade += 1;
      addPoints(game, side, shooter, 1);
      addLog(game, "freeThrow", pickTemplate(commentary, "freeThrowFoulEvents", { player: shooter.name, freeThrowState: `第${i}罚命中` }) || `${shooter.name}第${i}罚命中。`);
    } else {
      addLog(game, "freeThrow", pickTemplate(commentary, "freeThrowFoulEvents", { player: shooter.name, freeThrowState: `第${i}罚不中` }) || `${shooter.name}第${i}罚不中。`);
    }
  }
}

function checkFoulOut(game, state, player) {
  if (player.fouls === 3 || player.fouls === 4) addLog(game, "foul", `${player.name}已经${player.fouls}犯，犯规风险升高。`);
  if (player.fouls >= 5) {
    player.fouledOut = true;
    addLog(game, "foul", `${player.name}五犯离场。`);
    substitute(state, player.player_id);
  }
}

function substitute(state, outId) {
  const index = state.onCourt.indexOf(outId);
  if (index < 0) return;
  const bench = Object.values(state.players)
    .filter((player) => !state.onCourt.includes(player.player_id) && !player.fouledOut)
    .sort((a, b) => b.ovr + b.staminaNow * 0.15 - (a.ovr + a.staminaNow * 0.15))[0];
  if (bench) state.onCourt[index] = bench.player_id;
}

export function manualSubstitution(gameState, teamSide, outId, inId) {
  const game = clone(gameState);
  const state = teamSide === "home" ? game.homeState : game.awayState;
  const index = state.onCourt.indexOf(outId);
  const incoming = state.players[inId];
  if (index >= 0 && incoming && !incoming.fouledOut && !state.onCourt.includes(inId)) {
    state.onCourt[index] = inId;
    addLog(game, "rotation", `${incoming.name}替换上场，轮换调整完成。`);
  }
  return game;
}

export function applyLiveSettings(gameState, selectedTeamId, patch) {
  const game = clone(gameState);
  const side = game.homeId === selectedTeamId ? "homeState" : "awayState";
  game[side].pendingSettings = { ...game[side].pendingSettings, ...patch };
  game.feedback = "教练调整已记录，会从下一个节点开始生效。";
  return game;
}

export function teamTalk(gameState, selectedTeamId, mode = "鼓励全队") {
  const game = clone(gameState);
  const state = game.homeId === selectedTeamId ? game.homeState : game.awayState;
  state.talksLeft = state.talksLeft ?? 3;
  if (state.talksLeft <= 0) {
    game.feedback = "本场喊话次数已经用完，请通过换人和战术调整改变比赛。";
    addLog(game, "coach", "本场喊话次数已经用完，教练组保留最后的战术布置。");
    return game;
  }
  const profiles = {
    鼓励全队: { morale: 5, execution: 1, text: "教练鼓励全队，场上球员士气小幅提升。" },
    冷静下来: { morale: 1, execution: 5, text: "教练要求冷静处理球，失误风险下降但节奏放慢。" },
    加强防守: { morale: 3, execution: 2, defenseBoost: 4, text: "教练强调防守强度，体力消耗会随之上升。" },
    保护犯规球员: { morale: 1, execution: 3, text: "教练要求保护犯规球员，防守压迫会有所下降。" },
    提速冲击: { morale: 4, execution: 2, text: "教练要求提速冲击，快攻概率上升但体力消耗增加。" }
  };
  const profile = profiles[mode] || profiles.鼓励全队;
  state.talksLeft -= 1;
  state.morale = clamp(state.morale + profile.morale, 35, 100);
  state.execution = clamp(state.execution + profile.execution, 35, 100);
  state.onCourt.forEach((id) => {
    const player = state.players[id];
    player.moraleNow = clamp(player.moraleNow + profile.morale, 35, 100);
    if (mode === "提速冲击" || mode === "加强防守") player.staminaNow = clamp(player.staminaNow - 2, 18, 100);
  });
  addLog(game, "morale", profile.text);
  return game;
}

export function applyPlayerInstruction(gameState, selectedTeamId, playerId, instruction) {
  const game = clone(gameState);
  const state = game.homeId === selectedTeamId ? game.homeState : game.awayState;
  if (!state.players[playerId]) return game;
  if (!state.instructions) state.instructions = {};
  state.instructions[playerId] = instruction;
  if (instruction === "设为主攻点") state.pendingSettings = { ...state.pendingSettings, focusPlayerId: playerId };
  if (instruction === "降低出手") state.players[playerId].moraleNow = clamp(state.players[playerId].moraleNow - 1, 35, 100);
  if (instruction === "重点保护") state.players[playerId].staminaNow = clamp(state.players[playerId].staminaNow + 2, 18, 100);
  addLog(game, "coach", `${state.players[playerId].name}执行指令：${instruction}。`);
  return game;
}

function handleTacticalFouls(game, commentary) {
  const lastTwoMinutes = (game.period === "H2" && game.nodeInPeriod >= 18) || (game.period.startsWith("OT") && game.nodeInPeriod >= 3);
  if (!lastTwoMinutes) return;
  const diff = game.homeScore - game.awayScore;
  if (Math.abs(diff) < 1 || Math.abs(diff) > 8 || Math.random() > 0.45) return;
  const leadingSide = diff > 0 ? "home" : "away";
  const trailingSide = diff > 0 ? "away" : "home";
  const leading = leadingSide === "home" ? game.homeState : game.awayState;
  const trailing = trailingSide === "home" ? game.homeState : game.awayState;
  const target = leading.onCourt.map((id) => leading.players[id]).sort((a, b) => freeThrowRate(a) - freeThrowRate(b))[0];
  const fouler = trailing.onCourt.map((id) => trailing.players[id]).sort((a, b) => a.fouls - b.fouls)[0];
  if (!target || !fouler) return;
  fouler.fouls += 1;
  fouler.stats.fouls += 1;
  trailing.teamFouls[periodIndex(game)] += 1;
  addLog(game, "foul", pickTemplate(commentary, "freeThrowFoulEvents", { player: target.name, defender: fouler.name }) || `${fouler.name}执行战术犯规，${target.name}站上罚球线。`);
  shootFreeThrows(game, leadingSide, target, 2, commentary, true);
}

function updateExecution(state, opponent) {
  const attrs = OFFENSE_ATTRS[state.offense] || OFFENSE_ATTRS["均衡进攻"];
  const players = state.onCourt.map((id) => state.players[id]).filter((player) => !player.fouledOut);
  const attrAvg = average(players.map((player) => average(attrs.map((attr) => player[attr] || player.ovr || 60))));
  const staminaAvg = average(players.map((player) => player.staminaNow));
  const counter = (DEFENSE_COUNTERS[opponent.defense] || []).includes(state.offense) ? 8 : 0;
  const repeat = state.tacticUse[state.offense] || 0;
  if (!state.tacticMastery) state.tacticMastery = {};
  const mastery = state.tacticMastery[state.offense] || 0;
  const masteryBonus = Math.min(8, mastery * 1.15);
  state.avgStamina = Math.round(staminaAvg);
  state.execution = Math.round(clamp(attrAvg * 0.72 + staminaAvg * 0.14 + state.morale * 0.14 + masteryBonus - counter - (repeat >= 4 ? 5 : repeat >= 3 ? 2 : 0) - opponent.adaptation * 0.08, 42, 96));
  state.adaptation = Math.round(clamp(state.adaptation + (repeat >= 2 ? 3 : 1), 0, 85));
  state.tacticUse[state.offense] = repeat + 1;
  state.tacticMastery[state.offense] = Math.min(8, mastery + 0.45);
  state.tacticMastery[state.defense] = Math.min(8, (state.tacticMastery[state.defense] || 0) + 0.25);
}

function updateStamina(state) {
  const cost = tacticCost(state.offense) + tacticCost(state.defense) * 0.45;
  const repeat = state.tacticUse[state.offense] || 0;
  const adjustedCost = cost * (repeat >= 3 ? 1.06 : 1);
  Object.values(state.players).forEach((player) => {
    if (state.onCourt.includes(player.player_id) && !player.fouledOut) {
      player.staminaNow = clamp(player.staminaNow - adjustedCost + player.stamina * 0.012, 18, 100);
      if (player.name.includes("三井")) player.staminaNow = clamp(player.staminaNow - 0.28, 18, 100);
    } else if (!player.fouledOut) {
      player.staminaNow = clamp(player.staminaNow + 2.2, 18, 100);
    }
    if (player.skillCooldown > 0) player.skillCooldown -= 1;
  });
}

function tacticCost(name) {
  if (["高速跑轰", "全场紧逼"].includes(name)) return 1.72;
  if (["王牌单打", "全员跑动", "外线炮轰", "快攻反击"].includes(name)) return 1.42;
  if (["耐心传导", "收缩护筐", "篮板保护", "安全退防"].includes(name)) return 0.88;
  return 1.15;
}

function quarterRest(state, recovery = 6) {
  state.adaptation = Math.max(0, state.adaptation - 12);
  state.tacticUse = {};
  Object.values(state.players).forEach((player) => {
    if (!player.fouledOut) player.staminaNow = clamp(player.staminaNow + recovery, 18, 100);
  });
}

function autoCoach(state, opponent, isAi, game) {
  state.onCourt.forEach((id) => {
    const player = state.players[id];
    if ((player.fouls >= 4 || player.staminaNow < 32) && (!player.is_featured || Math.random() < 0.45)) substitute(state, id);
  });
  if (state.avgStamina < 45 && ["高速跑轰", "全场紧逼"].includes(state.offense)) state.offense = state.backup || "耐心传导";
  if (!isAi || !game) return;
  state.aiAdjustments = state.aiAdjustments || 0;
  if (state.aiAdjustments >= 3) return;
  const ownScore = game.homeState === state ? game.homeScore : game.awayScore;
  const oppScore = game.homeState === state ? game.awayScore : game.homeScore;
  const losingBy = oppScore - ownScore;
  const scheduledWindow = [8, 18, 30].includes(game.node);
  const underPressure = losingBy >= 7 || state.execution < 60 || opponent.execution >= 82;
  if (!scheduledWindow && !underPressure) return;
  let nextOffense = pickAiOffense(state, losingBy);
  if (scheduledWindow && nextOffense === state.offense) nextOffense = rotateAiOffense(state);
  const nextDefense = counterDefenseFor(opponent.offense, state.defense);
  const changed = nextOffense !== state.offense || nextDefense !== state.defense;
  if (!changed) return;
  const oldOffense = state.offense;
  const oldDefense = state.defense;
  state.offense = nextOffense;
  state.defense = nextDefense;
  state.aiAdjustments += 1;
  addLog(game, "coach", `${state.teamId}教练调整：进攻 ${oldOffense}→${state.offense}，防守 ${oldDefense}→${state.defense}。`);
}

function pickAiOffense(state, losingBy) {
  if (state.avgStamina < 52) return state.backup || "耐心传导";
  if (losingBy >= 10) {
    const hasCore = state.onCourt.some((id) => isCorePlayer(state.players[id]));
    return hasCore ? "王牌单打" : state.backup || "外线炮轰";
  }
  if (state.execution < 60) return state.backup || "均衡进攻";
  return state.offense;
}

function rotateAiOffense(state) {
  const options = [state.backup, "王牌单打", "外线炮轰", "耐心传导", "均衡进攻"].filter(Boolean);
  return options.find((name) => name !== state.offense) || state.offense;
}

function counterDefenseFor(offenseName, currentDefense) {
  const entry = Object.entries(DEFENSE_COUNTERS).find(([, counters]) => counters.includes(offenseName));
  return entry?.[0] || currentDefense;
}

function applyPending(state) {
  if (!state.pendingSettings) return;
  if (state.pendingSettings.offense) state.offense = state.pendingSettings.offense;
  if (state.pendingSettings.backup) state.backup = state.pendingSettings.backup;
  if (state.pendingSettings.defense) state.defense = state.pendingSettings.defense;
  if (Object.prototype.hasOwnProperty.call(state.pendingSettings, "focusOpponentId")) state.focusOpponentId = state.pendingSettings.focusOpponentId || "";
  if (Object.prototype.hasOwnProperty.call(state.pendingSettings, "focusPlayerId")) state.focusPlayerId = state.pendingSettings.focusPlayerId || "";
  if (state.pendingSettings.foulStrategy) state.foulStrategy = state.pendingSettings.foulStrategy;
  state.pendingSettings = {};
}

function syncStats(state, game) {
  Object.values(state.players).forEach((player) => {
    if (game.playerStats[player.player_id]) {
      game.playerStats[player.player_id].stats = { ...player.stats, fouls: player.fouls };
    }
  });
}

function updateFeedback(game) {
  const playerState = game.homeId === game.selectedTeamId ? game.homeState : game.awayState;
  const opponentState = game.homeId === game.selectedTeamId ? game.awayState : game.homeState;
  const foulRisk = playerState.onCourt.map((id) => playerState.players[id]).find((player) => player.fouls >= 3);
  const tired = playerState.onCourt.map((id) => playerState.players[id]).find((player) => player.staminaNow < 45);
  const coreTired = playerState.onCourt.map((id) => playerState.players[id]).find((player) => isCorePlayer(player) && player.staminaNow < 35);
  const coreFoul = playerState.onCourt.map((id) => playerState.players[id]).find((player) => isCorePlayer(player) && player.fouls >= 4);
  const reboundGap = teamStats(opponentState).reb - teamStats(playerState).reb;
  const turnoverPressure = playerState.turnoversByQuarter[periodIndex(game)] >= 3;
  const closeLate = Math.abs(game.homeScore - game.awayScore) < 5 && ((game.period === "H2" && game.nodeInPeriod >= 18) || game.period.startsWith("OT"));
  if (foulRisk) game.feedback = `${foulRisk.name}已经${foulRisk.fouls}犯，建议换人或降低防守强度。`;
  else if (tired) game.feedback = `${tired.name}体力降到${Math.round(tired.staminaNow)}，当前战术效率会下降。`;
  else if (opponentState.adaptation > 55) game.feedback = `对手开始适应${playerState.offense}，可以考虑切换到${playerState.backup}。`;
  else if (playerState.execution >= 82) game.feedback = `${playerState.offense}执行顺畅，可以继续利用当前优势。`;
  else game.feedback = `当前执行度 ${playerState.execution}，注意体力、犯规和对手防守克制。`;

  if (coreTired) {
    game.coachTip = {
      issue: `${coreTired.name}体力已经低于35，关键球稳定性会下降。`,
      advice: "暂停后降低他的无球消耗，安排替补顶一到两个节点。",
      risk: "保护核心会短暂降低主攻质量。"
    };
  } else if (coreFoul) {
    game.coachTip = {
      issue: `${coreFoul.name}已经${coreFoul.fouls}犯，再犯就会被迫离场。`,
      advice: "改用保守防守或短暂换下，避免被对手点名冲击。",
      risk: "保守防守会给对手更多中距离和传导空间。"
    };
  } else if (reboundGap >= 5) {
    game.coachTip = {
      issue: `篮板已经落后${reboundGap}个，二次进攻压力正在增加。`,
      advice: "下个暂停可改用篮板保护或换上更强内线。",
      risk: "收缩篮板会放出部分外线机会。"
    };
  } else if (turnoverPressure) {
    game.coachTip = {
      issue: "本半场失误连续增加，进攻节奏被对手干扰。",
      advice: "使用冷静下来喊话，或改用耐心传导减少强行处理球。",
      risk: "节奏下降会减少快速追分机会。"
    };
  } else if (closeLate) {
    game.coachTip = {
      issue: "最后两分钟分差小于5分，每个回合都会放大。",
      advice: "明确主攻点，并根据罚球能力决定是否执行战术犯规。",
      risk: "过度包夹会漏掉顺下或底角投篮。"
    };
  } else if (playerState.execution < 58) {
    game.coachTip = {
      issue: `${playerState.offense}连续执行不佳，对手已经读到路线。`,
      advice: `切到${playerState.backup || "备用战术"}，让持球点换一侧发起。`,
      risk: "临场变阵需要一个节点重新建立节奏。"
    };
  } else {
    const opponentCore = opponentState.onCourt.map((id) => opponentState.players[id]).sort((a, b) => b.stats.pts + b.stats.ast * 2 - (a.stats.pts + a.stats.ast * 2))[0];
    game.coachTip = {
      issue: `${opponentCore?.name || "对手核心"}正在影响比赛节奏。`,
      advice: "观察他下一节点的出手和传球，必要时设置防守重点。",
      risk: "过早夹击可能让其他得分点获得空位。"
    };
  }
}

function teamStats(state) {
  return Object.values(state.players).reduce((sum, player) => {
    sum.pts += player.stats.pts || 0;
    sum.reb += player.stats.reb || 0;
    sum.ast += player.stats.ast || 0;
    sum.tov += player.stats.tov || 0;
    sum.blk += player.stats.blk || 0;
    return sum;
  }, { pts: 0, reb: 0, ast: 0, tov: 0, blk: 0 });
}

function maybeTriggerSkill(player, state) {
  if (!player.skill_ids?.length || player.skillCooldown > 0) return null;
  const chance = (player.is_featured ? 0.22 : 0.11) + (state.execution > 78 ? 0.04 : 0);
  if (Math.random() > chance) return null;
  player.skillCooldown = 1;
  return {
    name: player.primary_skill || player.skill_summary || "专属技能",
    type: player.is_featured ? "featured" : "generic",
    effect: player.skill_summary || "本回合判定获得加成。"
  };
}

function finishGame(game) {
  game.finished = true;
  game.winnerId = game.homeScore >= game.awayScore ? game.homeId : game.awayId;
  game.mvp = pickMvp(game);
  addLog(game, "summary", `终场，${game.winnerId === game.homeId ? "主队" : "客队"}取胜。本场MVP：${game.mvp.name}。`);
}

function addPoints(game, side, player, points) {
  player.stats.pts += points;
  const index = periodIndex(game);
  ensurePeriodSlot(game);
  if (side === "home") {
    game.homeScore += points;
    game.homePeriods[index] += points;
  } else {
    game.awayScore += points;
    game.awayPeriods[index] += points;
  }
  game.homeQuarters = game.homePeriods;
  game.awayQuarters = game.awayPeriods;
  game.latestScoreSwing = `${game.homeScore}-${game.awayScore}`;
}

function addLog(game, type, text) {
  const entry = { id: `${Date.now()}-${Math.random()}`, type, text, score: `${game.homeScore}-${game.awayScore}`, node: game.node, periodLabel: game.periodLabel };
  game.log.push(entry);
  if (isKeyEvent(type, text, game)) game.keyEvents.push(entry);
  game.latestEvent = text;
  if (game.log.length > 180) game.log.shift();
  if (game.keyEvents.length > 18) game.keyEvents.shift();
}

function isKeyEvent(type, text, game) {
  if (["skill", "block", "summary"].includes(type)) return true;
  if (type === "score") {
    const coreNamed = [...CORE_NAMES].some((name) => text.includes(name));
    const closeGame = Math.abs(game.homeScore - game.awayScore) <= 6;
    const late = game.nodeInPeriod >= Math.max(15, game.periodLength - 3);
    return coreNamed || closeGame || late;
  }
  if (type === "foul" && /3犯|4犯|五犯|团队犯规|战术犯规|加罚|罚球/.test(text)) return true;
  return false;
}

function pickMvp(game) {
  const winnerId = game.homeScore >= game.awayScore ? game.homeId : game.awayId;
  return Object.values(game.playerStats)
    .map((row) => ({ ...row, eff: efficiency(row.stats) + (row.teamId === winnerId ? 5 : 0) }))
    .sort((a, b) => b.eff - a.eff)[0];
}

function compressGame(game) {
  return {
    gameId: game.gameId,
    phase: game.phase,
    groupId: game.groupId,
    roundLabel: game.roundLabel,
    homeId: game.homeId,
    awayId: game.awayId,
    homeScore: game.homeScore,
    awayScore: game.awayScore,
    homePeriods: game.homePeriods || game.homeQuarters,
    awayPeriods: game.awayPeriods || game.awayQuarters,
    periodLabels: game.periodLabels || ["上半场", "下半场"],
    homeQuarters: game.homePeriods || game.homeQuarters,
    awayQuarters: game.awayPeriods || game.awayQuarters,
    winnerId: game.winnerId,
    mvp: game.mvp || pickMvp(game),
    keyEvents: pickKeyEvents(game.keyEvents, game.log),
    log: game.log.slice(-24),
    playerStats: game.playerStats
  };
}

function pickKeyEvents(keyEvents, log) {
  const merged = [...keyEvents];
  if (log.length) merged.push(log[log.length - 1]);
  const seen = new Set();
  return merged
    .filter((event) => {
      if (seen.has(event.id)) return false;
      seen.add(event.id);
      return true;
    })
    .slice(-10);
}

export function finishActiveGameAndRound(state, teamsById, commentary) {
  if (!state.activeGameState?.finished) return state;
  const next = clone(state);
  const mainResult = compressGame(next.activeGameState);
  applyCompletedGame(next, mainResult, teamsById);
  const round = getCurrentRound(next);
  const otherResults = [];
  round.games.forEach((game) => {
    if (game.gameId === mainResult.gameId || game.status === "已结束") return;
    const sim = quickSimGame(game, teamsById, commentary);
    applyCompletedGame(next, sim, teamsById);
    otherResults.push(sim);
  });
  next.lastRoundGameIds = [mainResult.gameId, ...otherResults.map((game) => game.gameId)];
  next.postGameId = mainResult.gameId;
  next.activeGameState = null;
  next.currentScreen = "postgame";
  advancePhase(next, teamsById);
  updateEndingState(next, mainResult, teamsById);
  return recalcDerived(next, Object.values(teamsById));
}

export function simulateCurrentRound(state, teamsById, commentary) {
  if (state.activeGameState) return state;
  const next = clone(state);
  const round = getCurrentRound(next);
  if (!round?.games?.length) return next;
  const results = [];
  round.games.forEach((game) => {
    if (game.status === "已结束" || !game.homeId || !game.awayId) return;
    const result = quickSimGame(game, teamsById, commentary);
    applyCompletedGame(next, result, teamsById);
    results.push(result);
  });
  if (!results.length) return recalcDerived(next, Object.values(teamsById));
  next.lastRoundGameIds = results.map((game) => game.gameId);
  next.postGameId = results[0].gameId;
  next.currentScreen = "postgame";
  advancePhase(next, teamsById);
  updateEndingState(next, results[0], teamsById);
  return recalcDerived(next, Object.values(teamsById));
}

function quickSimGame(scheduleGame, teamsById, commentary) {
  let game = createGameState({
    game: scheduleGame,
    home: teamsById[scheduleGame.homeId],
    away: teamsById[scheduleGame.awayId],
    selectedTeamId: null,
    lineup: {},
    commentary
  });
  let guard = 0;
  while (!game.finished && guard < 90) {
    game = simulateSegment(game, commentary);
    if (game.inHalftime) game = resumeSecondHalf(game);
    guard += 1;
  }
  return compressGame(game);
}

function applyCompletedGame(state, result, teamsById) {
  markGameStatus(state, result.gameId, "已结束", result);
  if (!state.completedGames.includes(result.gameId)) state.completedGames.push(result.gameId);
  state.gameResults[result.gameId] = result;
  state.boxScores[result.gameId] = result.playerStats;
  applyTotals(state, result);
  if (result.phase === "group") applyStanding(state, result);
}

function markGameStatus(state, gameId, status, result = null) {
  const game = getAllGames(state).find((item) => item.gameId === gameId);
  if (!game) return;
  game.status = status;
  if (result) {
    game.homeScore = result.homeScore;
    game.awayScore = result.awayScore;
    game.winnerId = result.winnerId;
  }
}

function applyTotals(state, result) {
  [result.homeId, result.awayId].forEach((teamId) => {
    const total = state.teamTotals[teamId];
    if (!total) return;
    total.games += 1;
    total.pf += teamId === result.homeId ? result.homeScore : result.awayScore;
    total.pa += teamId === result.homeId ? result.awayScore : result.homeScore;
    if (result.winnerId === teamId) total.w += 1;
    else total.l += 1;
  });
  Object.values(result.playerStats).forEach((row) => {
    const total = state.playerTotals[row.playerId];
    if (!total) return;
    total.games += 1;
    STAT_KEYS.forEach((key) => {
      total.stats[key] += row.stats[key] || 0;
    });
  });
}

function applyStanding(state, result) {
  const home = state.standings[result.homeId];
  const away = state.standings[result.awayId];
  home.pf += result.homeScore;
  home.pa += result.awayScore;
  away.pf += result.awayScore;
  away.pa += result.homeScore;
  home.diff = home.pf - home.pa;
  away.diff = away.pf - away.pa;
  if (result.homeScore >= result.awayScore) {
    home.w += 1;
    home.points += 2;
    away.l += 1;
    away.points += 1;
  } else {
    away.w += 1;
    away.points += 2;
    home.l += 1;
    home.points += 1;
  }
}

function advancePhase(state, teamsById) {
  if (state.currentPhase.type === "group") {
    if (state.currentPhase.roundIndex < 2) {
      state.currentPhase.roundIndex += 1;
      state.currentPhase.label = `小组赛第${state.currentPhase.roundIndex + 1}轮`;
      state.currentGameId = findNextPlayerGame(state)?.gameId || null;
      return;
    }
    seedBracket(state);
    state.currentPhase = { type: "knockout", roundIndex: 0, label: "八强赛" };
    state.currentGameId = findNextPlayerGame(state)?.gameId || null;
    return;
  }
  if (state.currentPhase.type === "knockout") {
    const round = state.bracket[state.currentPhase.roundIndex];
    if (state.currentPhase.roundIndex === 0) {
      state.bracket[1].games[0].homeId = round.games[0].winnerId;
      state.bracket[1].games[0].awayId = round.games[1].winnerId;
      state.bracket[1].games[1].homeId = round.games[2].winnerId;
      state.bracket[1].games[1].awayId = round.games[3].winnerId;
    }
    if (state.currentPhase.roundIndex === 1) {
      state.bracket[2].games[0].homeId = round.games[0].winnerId;
      state.bracket[2].games[0].awayId = round.games[1].winnerId;
    }
    if (state.currentPhase.roundIndex < 2) {
      state.currentPhase.roundIndex += 1;
      state.currentPhase.label = state.bracket[state.currentPhase.roundIndex].label;
      state.currentGameId = findNextPlayerGame(state)?.gameId || null;
    } else {
      state.currentPhase = { type: "complete", roundIndex: 0, label: `全国冠军：${teamsById[round.games[0].winnerId]?.team || ""}` };
      state.currentGameId = null;
    }
  }
}

function updateEndingState(state, mainResult, teamsById) {
  const selectedTeamId = state.selectedTeamId;
  const playerInGame = mainResult.homeId === selectedTeamId || mainResult.awayId === selectedTeamId;
  if (state.currentPhase.type === "knockout" && state.currentGameId && !playerInGame) return;

  if (mainResult.phase === "group" && state.currentPhase.type === "knockout") {
    const qualified = state.bracket[0].games.some((game) => game.homeId === selectedTeamId || game.awayId === selectedTeamId);
    if (!qualified) {
      state.ending = { type: "eliminated", stage: "小组赛", resultGameId: mainResult.gameId, teamId: selectedTeamId };
      state.currentScreen = "ending";
    }
    return;
  }

  if (playerInGame && mainResult.winnerId !== selectedTeamId && mainResult.phase === "knockout") {
    state.ending = { type: "eliminated", stage: mainResult.roundLabel, resultGameId: mainResult.gameId, teamId: selectedTeamId };
    state.currentScreen = "ending";
    return;
  }

  if (state.currentPhase.type === "complete") {
    const championId = state.bracket[2].games[0].winnerId;
    if (championId === selectedTeamId) {
      state.ending = { type: "champion", stage: "冠军", resultGameId: mainResult.gameId, teamId: selectedTeamId, championId };
      state.currentScreen = "ending";
    } else if (!state.ending && teamsById[championId]) {
      state.ending = state.ending || null;
    }
  }
}

function seedBracket(state) {
  const ranksByGroup = getGroupRankings(state);
  const seedToTeam = {};
  Object.entries(ranksByGroup).forEach(([groupId, rows]) => {
    seedToTeam[`${groupId}1`] = rows[0]?.teamId;
    seedToTeam[`${groupId}2`] = rows[1]?.teamId;
    rows.slice(0, 2).forEach((row) => {
      state.standings[row.teamId].qualified = true;
    });
  });
  state.bracket[0].games.forEach((game) => {
    game.homeId = seedToTeam[game.homeSeed];
    game.awayId = seedToTeam[game.awaySeed];
  });
}

export function recalcDerived(state, teams) {
  const next = clone(state);
  const groupRankings = getGroupRankings(next);
  Object.values(groupRankings).forEach((rows) => {
    rows.forEach((row, index) => {
      next.standings[row.teamId].rank = index + 1;
    });
  });
  next.leaderboards = buildLeaderboards(next, teams);
  if (!next.activeGameState && next.currentPhase.type !== "complete") {
    const nextPlayerGame = findNextPlayerGame(next);
    next.currentGameId = nextPlayerGame?.gameId || null;
  }
  return next;
}

export function getGroupRankings(state) {
  const result = {};
  state.groups.forEach((group) => {
    result[group.id] = group.teamIds
      .map((teamId) => state.standings[teamId])
      .sort((a, b) => b.points - a.points || b.diff - a.diff || b.pf - a.pf)
      .map((row, index) => ({ ...row, rank: index + 1 }));
  });
  return result;
}

function buildLeaderboards(state, teams) {
  const teamNameById = Object.fromEntries(teams.map((team) => [team.team_id, team.team]));
  const rows = Object.values(state.playerTotals).map((row) => ({
    ...row,
    team: teamNameById[row.teamId],
    avg: statAverage(row.stats.pts, row.games),
    eff: efficiency(row.stats)
  }));
  const board = (key, label, suffix, valueFn = (row) => row.stats[key], avgFn = (row) => statAverage(row.stats[key], row.games)) =>
    rows
      .map((row) => ({
        ...row,
        boardLabel: label,
        value: valueFn(row),
        displayValue: `${formatNumber(valueFn(row))}${suffix}`,
        average: `${formatNumber(avgFn(row))}${suffix}/场`
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);
  return {
    points: board("pts", "得分榜", "分"),
    efficiency: board("eff", "效率榜", "", (row) => row.eff, (row) => row.games ? row.eff / row.games : 0),
    rebounds: board("reb", "篮板榜", "板"),
    assists: board("ast", "助攻榜", "助"),
    steals: board("stl", "抢断榜", "断"),
    blocks: board("blk", "盖帽榜", "帽"),
    threes: board("threeMade", "三分榜", "记"),
    freeThrows: board("ftMade", "罚球榜", "中", (row) => row.stats.ftMade, (row) => row.games ? row.stats.ftMade / row.games : 0)
  };
}

export function getPlayerTotal(state, playerId) {
  return state.playerTotals[playerId] || { games: 0, stats: emptyStats() };
}

export function getLivePlayer(gameState, playerId) {
  if (!gameState) return null;
  return gameState.homeState.players[playerId] || gameState.awayState.players[playerId] || null;
}

export function getGamePlayerStats(gameStateOrResult, playerId) {
  return gameStateOrResult?.playerStats?.[playerId]?.stats || emptyStats();
}

export function tacticFit(team, tacticName) {
  const attrs = OFFENSE_ATTRS[tacticName] || OFFENSE_ATTRS["均衡进攻"];
  const lineup = buildLineup(team).map((id) => team.players.find((player) => player.player_id === id));
  return Math.round(clamp(average(lineup.map((player) => average(attrs.map((attr) => player[attr] || player.ovr || 60)))), 35, 98));
}

export function getTacticAdvice(team, opponent, tactic) {
  const fit = tacticFit(team, tactic.name);
  const recommended = tactic.best_for?.includes(team.team) || team.main_offense === tactic.name || team.backup_offense === tactic.name;
  return {
    fit,
    recommendation: fit >= 84 || recommended ? "高" : fit >= 72 ? "中" : "低",
    turnoverRisk: tactic.risk || "根据执行度和对手压迫变化",
    staminaCost: tactic.stamina_cost || tacticCost(tactic.name),
    advice: `${team.team}当前契合度${fit}。${opponent ? `对手${opponent.team}常用${opponent.main_defense}，注意${opponent.weakness || "轮换变化"}。` : ""}`
  };
}

function pickTemplate(commentary, category, params) {
  const templates = commentary?.templates?.[category];
  if (!templates) return "";
  if (params.player && commentary.templates?.playerSpecific?.[params.player] && Math.random() < 0.25) {
    const list = commentary.templates.playerSpecific[params.player];
    return renderTemplate(list[Math.floor(Math.random() * list.length)], params);
  }
  if (!Array.isArray(templates)) return "";
  return renderTemplate(templates[Math.floor(Math.random() * templates.length)], params);
}

function renderTemplate(template, params) {
  return template.replace(/\{(\w+)\}/g, (_, key) => params[key] ?? "");
}

function addStats(target, source) {
  STAT_KEYS.forEach((key) => {
    target[key] += source[key] || 0;
  });
}

function efficiency(stats) {
  return stats.pts + stats.reb * 1.2 + stats.ast * 1.5 + stats.stl * 2 + stats.blk * 2 - stats.tov * 1.5 - stats.fouls * 0.5;
}

function statAverage(value, games) {
  return games ? value / games : 0;
}

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function reboundEdge(offense, defense, tactic) {
  const off = offense.onCourt.reduce((sum, id) => sum + offense.players[id].rebound, 0);
  const def = defense.onCourt.reduce((sum, id) => sum + defense.players[id].rebound, 0);
  return clamp(off / Math.max(off + def, 1) + (["长人阵地", "低位强攻"].includes(tactic) ? 0.08 : 0), 0.22, 0.62);
}

function freeThrowRate(player) {
  return (player.shooting * 0.45 + player.morale * 0.35 + player.staminaNow * 0.2) / 100;
}

function isCorePlayer(player) {
  return player.is_featured || CORE_NAMES.has(player.name);
}

function weightedPick(items) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = Math.random() * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) return item.item;
  }
  return items[0]?.item;
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
