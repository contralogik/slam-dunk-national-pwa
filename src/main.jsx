import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  BarChart3,
  ClipboardList,
  Eye,
  History,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Save,
  Trophy,
  Users,
  Zap
} from "lucide-react";
import {
  ATTR_LABELS,
  CORE_NAMES,
  applyPlayerInstruction,
  applyLiveSettings,
  buildMaps,
  clone,
  createActiveGame,
  createTournamentState,
  emptyStats,
  finishActiveGameAndRound,
  getCurrentRound,
  getGamePlayerStats,
  getGroupRankings,
  getLivePlayer,
  getNextOpponent,
  getNextPlayerGame,
  getPlayerTotal,
  getTacticAdvice,
  manualSubstitution,
  recalcDerived,
  resumeSecondHalf,
  simulateCurrentRound,
  simulateSegment,
  tacticFit,
  teamTalk
} from "./sim.js";
import "./styles.css";

const SAVE_KEY = "slam_dunk_national_v8_tournament_state";

function loadStoredState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function App() {
  const [data, setData] = useState(null);
  const [tournamentState, setTournamentState] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1100);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [showReset, setShowReset] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [showCoachPanel, setShowCoachPanel] = useState(false);
  const [showDataPanel, setShowDataPanel] = useState(false);
  const [bgmEnabled, setBgmEnabled] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch(`${import.meta.env.BASE_URL}data/teams-v4.json`).then((res) => res.json()),
      fetch(`${import.meta.env.BASE_URL}data/commentary-v3.json`).then((res) => res.json())
    ]).then(([teamData, commentary]) => {
      setData({ ...teamData, commentary });
      const stored = loadStoredState();
      if (stored) {
        setTournamentState(stored);
        setIntroDone(true);
      }
    });
  }, []);

  const maps = useMemo(() => {
    if (!data) return null;
    return buildMaps(data.teams, data.skills || []);
  }, [data]);

  useEffect(() => {
    if (!tournamentState) return;
    localStorage.setItem(SAVE_KEY, JSON.stringify(tournamentState));
  }, [tournamentState]);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [tournamentState?.currentScreen]);

  useEffect(() => {
    if (!playing || !tournamentState?.activeGameState || tournamentState.activeGameState.finished) return undefined;
    const timer = window.setTimeout(() => {
      setTournamentState((current) => {
        if (!current?.activeGameState) return current;
        const activeGameState = simulateSegment(current.activeGameState, data.commentary);
        const next = { ...current, activeGameState, currentScreen: "match" };
        if (activeGameState.inHalftime) {
          setPlaying(false);
          return { ...next, currentScreen: "halftime" };
        }
        if (activeGameState.finished) {
          setPlaying(false);
          return finishActiveGameAndRound(next, maps.teamsById, data.commentary);
        }
        return next;
      });
    }, speed);
    return () => window.clearTimeout(timer);
  }, [playing, tournamentState?.activeGameState, speed, data, maps]);

  function startTournament(teamId) {
    const next = createTournamentState(data.teams, teamId);
    setTournamentState(next);
    setIntroDone(true);
    setBgmEnabled(true);
  }

  function updateState(patch) {
    setTournamentState((current) => {
      const next = { ...current, ...patch };
      return recalcDerived(next, data.teams);
    });
  }

  function updateLineup(patch) {
    setTournamentState((current) => ({
      ...current,
      lineup: { ...current.lineup, ...patch },
      currentScreen: "pregame"
    }));
  }

  function startOrContinueGame() {
    setTournamentState((current) => {
      if (current.activeGameState) return { ...current, currentScreen: "match" };
      return createActiveGame({ ...current, currentScreen: "match" }, maps.teamsById, data.commentary);
    });
    setPlaying(false);
  }

  function go(screen) {
    setShowCoachPanel(false);
    setShowDataPanel(false);
    setTournamentState((current) => current ? { ...current, currentScreen: screen } : current);
  }

  function resetTournament() {
    localStorage.removeItem(SAVE_KEY);
    setTournamentState(null);
    setPlaying(false);
    setShowReset(false);
    setShowCoachPanel(false);
    setShowDataPanel(false);
    setBgmEnabled(false);
    setIntroDone(false);
  }

  function stepOnce() {
    setTournamentState((current) => {
      if (!current?.activeGameState) return current;
      if (current.activeGameState.inHalftime) return { ...current, currentScreen: "halftime" };
      const activeGameState = simulateSegment(current.activeGameState, data.commentary);
      const next = { ...current, activeGameState, currentScreen: "match" };
      if (activeGameState.inHalftime) return { ...next, currentScreen: "halftime" };
      return activeGameState.finished ? finishActiveGameAndRound(next, maps.teamsById, data.commentary) : next;
    });
  }

  function resumeAfterHalftime() {
    setTournamentState((current) => ({
      ...current,
      activeGameState: resumeSecondHalf(current.activeGameState),
      currentScreen: "match"
    }));
  }

  function simulateRound() {
    setTournamentState((current) => simulateCurrentRound(current, maps.teamsById, data.commentary));
    setPlaying(false);
  }

  function updateActiveGame(updater) {
    setTournamentState((current) => ({
      ...current,
      activeGameState: updater(current.activeGameState),
      currentScreen: current.currentScreen === "halftime" ? "halftime" : "match"
    }));
  }

  if (!data || !maps) {
    return <Shell><div className="loading">正在读取 V4 球员数据和 560句解说模板...</div></Shell>;
  }

  if (!tournamentState) {
    return (
      <Shell wide>
        {!introDone ? <OpeningIntro onSkip={() => setIntroDone(true)} /> : <Home teams={data.teams} maps={maps} onStart={startTournament} />}
      </Shell>
    );
  }

  const selectedTeam = maps.teamsById[tournamentState.selectedTeamId];
  const opponent = getNextOpponent(tournamentState, maps.teamsById);
  const allowedScreens = new Set(["tournament", "pregame", "match", "halftime", "postgame", "ending"]);
  const screen = allowedScreens.has(tournamentState.currentScreen) ? tournamentState.currentScreen : "tournament";

  return (
    <Shell wide={["match", "tournament", "halftime", "ending"].includes(screen)}>
      <BgmPlayer enabled={bgmEnabled} onToggle={() => setBgmEnabled((value) => !value)} />
      {screen === "tournament" && (
        <TournamentCenter
          state={tournamentState}
          data={data}
          maps={maps}
          selectedTeam={selectedTeam}
          opponent={opponent}
          showReset={showReset}
          onPregame={() => go("pregame")}
          onContinue={startOrContinueGame}
          onPostgame={() => go("postgame")}
          onSimRound={simulateRound}
          onShowReset={() => setShowReset((value) => !value)}
          onReset={resetTournament}
        />
      )}
      {screen === "pregame" && (
        <Pregame
          state={tournamentState}
          data={data}
          maps={maps}
          selectedTeam={selectedTeam}
          opponent={opponent}
          selectedSlot={selectedSlot}
          onSelectedSlot={setSelectedSlot}
          onLineup={updateLineup}
          onBack={() => go("tournament")}
          onStart={startOrContinueGame}
        />
      )}
      {screen === "match" && tournamentState.activeGameState && (
        <MatchScreen
          state={tournamentState}
          data={data}
          maps={maps}
          playing={playing}
          speed={speed}
          onStep={stepOnce}
          onSaveExit={() => {
            setPlaying(false);
            go("tournament");
          }}
          onOpenCoach={() => {
            setPlaying(false);
            setShowCoachPanel(true);
          }}
          onOpenData={() => setShowDataPanel(true)}
          onLiveSettings={(patch) => updateActiveGame((game) => applyLiveSettings(game, tournamentState.selectedTeamId, patch))}
          onTalk={(mode) => updateActiveGame((game) => teamTalk(game, tournamentState.selectedTeamId, mode))}
          onInstruction={(playerId, instruction) => updateActiveGame((game) => applyPlayerInstruction(game, tournamentState.selectedTeamId, playerId, instruction))}
          onSub={(side, outId, inId) => updateActiveGame((game) => manualSubstitution(game, side, outId, inId))}
        />
      )}
      {screen === "halftime" && tournamentState.activeGameState && (
        <HalftimeScreen
          state={tournamentState}
          data={data}
          maps={maps}
          onOpenCoach={() => setShowCoachPanel(true)}
          onResume={resumeAfterHalftime}
          onLiveSettings={(patch) => updateActiveGame((game) => applyLiveSettings(game, tournamentState.selectedTeamId, patch))}
        />
      )}
      {screen === "postgame" && (
        <Postgame
          state={tournamentState}
          maps={maps}
          data={data}
          onNext={() => go(tournamentState.currentGameId ? "pregame" : "tournament")}
          onCenter={() => go("tournament")}
        />
      )}
      {screen === "ending" && (
        <EndingSummary
          state={tournamentState}
          maps={maps}
          onReset={() => setShowReset(true)}
          onCenter={() => go("tournament")}
        />
      )}
      {showCoachPanel && tournamentState.activeGameState && (
        <CoachPanel
          state={tournamentState}
          data={data}
          maps={maps}
          onClose={() => setShowCoachPanel(false)}
          onSub={(side, outId, inId) => updateActiveGame((game) => manualSubstitution(game, side, outId, inId))}
          onLiveSettings={(patch) => updateActiveGame((game) => applyLiveSettings(game, tournamentState.selectedTeamId, patch))}
          onTalk={(mode) => updateActiveGame((game) => teamTalk(game, tournamentState.selectedTeamId, mode))}
        />
      )}
      {showDataPanel && tournamentState.activeGameState && (
        <LiveDataPanel state={tournamentState} maps={maps} onClose={() => setShowDataPanel(false)} />
      )}
      {showReset && (
        <ResetConfirm
          hasActive={Boolean(tournamentState.activeGameState)}
          onCancel={() => setShowReset(false)}
          onConfirm={resetTournament}
        />
      )}
    </Shell>
  );
}

function Shell({ children, wide }) {
  return (
    <main className={`app-shell ${wide ? "wide-shell" : ""}`}>
      <div className="app-frame">{children}</div>
    </main>
  );
}

const BGM_TRACKS = [
  "audio/track-1.ogg",
  "audio/track-2.ogg",
  "audio/track-3.ogg",
  "audio/track-4.ogg",
  "audio/track-5.ogg"
];

function BgmPlayer({ enabled, onToggle }) {
  const [trackIndex, setTrackIndex] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const audioRef = React.useRef(null);
  const src = `${import.meta.env.BASE_URL}${BGM_TRACKS[trackIndex]}`;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.38;
    if (enabled) {
      audio.play().then(() => setBlocked(false)).catch(() => setBlocked(true));
    } else {
      audio.pause();
    }
  }, [enabled, src]);

  return (
    <div className="bgm-widget">
      <audio
        ref={audioRef}
        src={src}
        preload="none"
        onEnded={() => setTrackIndex((value) => (value + 1) % BGM_TRACKS.length)}
      />
      <button className={`ghost-btn ${enabled ? "is-on" : ""}`} onClick={onToggle}>
        音乐{enabled ? "开" : "关"}
      </button>
      {blocked && <small>点一下开启</small>}
    </div>
  );
}

function OpeningIntro({ onSkip }) {
  return (
    <section className="screen intro-screen" onClick={onSkip}>
      <img className="intro-cover" src="./images/cover.png" alt="灌篮高手全国制霸开场封面" />
      <div className="intro-copy">
        <p>全国大赛的哨声即将吹响。</p>
        <p>十六支球队齐聚赛场，王者、黑马、天才与挑战者都站在同一条起跑线上。</p>
        <p>你将作为主教练接管其中一支球队，安排阵容，制定战术，在每一次暂停、每一次换人、每一次关键球中决定命运。</p>
        <p>是带领豪强完成制霸，还是让弱旅掀翻王者，冠军之路从这一刻开始。</p>
        <button className="primary-btn">进入选队</button>
      </div>
    </section>
  );
}

function Home({ teams, onStart }) {
  const difficulty = (team) => team.tier === "S" ? "争冠压力" : team.tier === "A" ? "强队挑战" : team.tier === "B" ? "黑马路线" : "高难逆袭";
  const coreNames = (team) => team.players.filter((player) => player.is_featured || CORE_NAMES.has(player.name)).slice(0, 3).map((player) => player.name).join(" / ") || team.ace;
  return (
    <section className="screen select-screen">
      <header className="top-hero">
        <div>
          <h1>选择执教球队</h1>
          <p>16队全国大赛 · V4 球员数据 · 重新生成完整赛程</p>
        </div>
        <Trophy size={34} />
      </header>
      <div className="section-head">
        <h2>参赛球队</h2>
        <span>{teams.length} 队</span>
      </div>
      <div className="team-grid">
        {teams.map((team) => (
          <button className="team-card" key={team.team_id} onClick={() => onStart(team.team_id)}>
            <span className={`tier tier-${team.tier}`}>{team.tier}</span>
            <strong>{team.team}</strong>
            <small>核心：{coreNames(team)}</small>
            <p>{team.description}</p>
            <div className="team-card-facts">
              <span>主战术 <b>{team.main_offense}</b></span>
              <span>难度 <b>{difficulty(team)}</b></span>
              <span>优势 <b>{team.style}</b></span>
              <span>弱点 <b>{team.weakness}</b></span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function TournamentCenter({ state, data, maps, selectedTeam, opponent, showReset, onPregame, onContinue, onPostgame, onSimRound, onShowReset }) {
  const active = state.activeGameState;
  const nextGame = getNextPlayerGame(state);
  const lastRoundResults = state.lastRoundGameIds.map((id) => state.gameResults[id]).filter(Boolean);
  const activeText = active ? `${active.periodLabel} 第${active.nodeInPeriod}/${active.periodLength}节点 · 全场${Math.min(active.node, 40)}/40 · ${active.clock}` : "未进行";
  return (
    <section className="screen tournament-screen">
      <Header title="赛事中心" subtitle={`${state.currentPhase.label} · ${selectedTeam.team}`} />
      <div className="dashboard-grid">
        <div className="primary-panel status-panel">
          <div className="panel-title"><Trophy size={16} /> 当前赛事状态</div>
          <dl className="info-list">
            <div><dt>阶段</dt><dd>{state.currentPhase.label}</dd></div>
            <div><dt>执教</dt><dd>{selectedTeam.team}</dd></div>
            <div><dt>下一场</dt><dd>{opponent ? opponent.team : "暂无"}</dd></div>
            <div><dt>当前比赛</dt><dd>{activeText}</dd></div>
          </dl>
          <div className="row-actions">
            {active && <button className="primary-btn" onClick={onContinue}>继续当前比赛</button>}
            {!active && nextGame && <button className="primary-btn" onClick={onPregame}>进入下一场赛前</button>}
            {!active && !nextGame && state.postGameId && <button className="primary-btn" onClick={onPostgame}>查看赛后报告</button>}
            {!active && !nextGame && state.currentPhase.type !== "complete" && <button className="ghost-btn" onClick={onSimRound}>模拟本轮</button>}
            <button className="ghost-btn" onClick={onShowReset}><Settings size={16} /> 设置</button>
          </div>
        </div>
        <GroupsPanel state={state} maps={maps} />
        <SchedulePanel state={state} maps={maps} onPregame={onPregame} onContinue={onContinue} />
        <BracketPanel state={state} maps={maps} />
        <TeamOverviewPanel team={selectedTeam} state={state} maps={maps} />
        <PlayerDatabasePanel teams={data.teams} state={state} maps={maps} />
        <ResultsPanel results={lastRoundResults} maps={maps} state={state} />
        <Leaderboards state={state} selectedTeamId={state.selectedTeamId} defaultOpen />
      </div>
    </section>
  );
}

function GroupsPanel({ state, maps }) {
  const rankings = getGroupRankings(state);
  return (
    <section className="primary-panel">
      <div className="panel-title"><Users size={16} /> 小组分组</div>
      <div className="groups-grid">
        {state.groups.map((group) => (
          <div className="group-table" key={group.id}>
            <h3>{group.name}</h3>
            {rankings[group.id].map((standing) => {
              const team = maps.teamsById[standing.teamId];
              return (
                <div className={`standing-row ${team.team_id === state.selectedTeamId ? "is-player" : ""}`} key={team.team_id}>
                  <b>{standing.rank}</b>
                  <span className={`tier tier-${team.tier}`}>{team.tier}</span>
                  <strong>{team.team}</strong>
                  <small>{standing.w}-{standing.l}</small>
                  <small>净{standing.diff}</small>
                  <small>{standing.points}分</small>
                  {standing.qualified && <em>晋级</em>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function SchedulePanel({ state, maps, onPregame, onContinue }) {
  return (
    <section className="primary-panel">
      <div className="panel-title"><ClipboardList size={16} /> 小组赛程</div>
      <div className="round-list">
        {state.schedule.map((round) => (
          <details key={round.id} open={round.roundIndex === state.currentPhase.roundIndex || round.games.some((game) => game.status !== "未开始")}>
            <summary>{round.label}</summary>
            {round.games.map((game) => (
              <GameRow
                key={game.gameId}
                game={game}
                maps={maps}
                selectedTeamId={state.selectedTeamId}
                activeGameId={state.activeGameState?.gameId}
                onPregame={onPregame}
                onContinue={onContinue}
              />
            ))}
          </details>
        ))}
      </div>
    </section>
  );
}

function GameRow({ game, maps, selectedTeamId, activeGameId, onPregame, onContinue }) {
  const isPlayer = game.homeId === selectedTeamId || game.awayId === selectedTeamId;
  const isActive = game.gameId === activeGameId;
  return (
    <div className={`game-row ${isPlayer ? "is-player" : ""} ${isActive ? "is-active" : ""}`}>
      <span>{maps.teamsById[game.homeId]?.team || game.homeSeed || "待定"}</span>
      <b>{game.status === "已结束" ? `${game.homeScore}-${game.awayScore}` : "vs"}</b>
      <span>{maps.teamsById[game.awayId]?.team || game.awaySeed || "待定"}</span>
      <small>{isActive ? "进行中" : game.status}</small>
      {isPlayer && game.status !== "已结束" && (
        <button className="mini-btn" onClick={isActive ? onContinue : onPregame}>{isActive ? "继续比赛" : "进入比赛"}</button>
      )}
    </div>
  );
}

function BracketPanel({ state, maps }) {
  return (
    <section className="primary-panel">
      <div className="panel-title"><Trophy size={16} /> 淘汰赛图</div>
      <div className="bracket-grid">
        {state.bracket.map((round) => (
          <div className="bracket-round" key={round.id}>
            <h3>{round.label}</h3>
            {round.games.map((game) => (
              <div className="bracket-game" key={game.gameId}>
                <span>{maps.teamsById[game.homeId]?.team || game.homeSeed || "待定"}</span>
                <b>{game.status === "已结束" ? `${game.homeScore}-${game.awayScore}` : game.seedLabel}</b>
                <span>{maps.teamsById[game.awayId]?.team || game.awaySeed || "待定"}</span>
                {game.winnerId && <em>晋级：{maps.teamsById[game.winnerId]?.team}</em>}
              </div>
            ))}
          </div>
        ))}
      </div>
      {state.currentPhase.type === "complete" && <div className="champion-banner">{state.currentPhase.label}</div>}
    </section>
  );
}

function TeamOverviewPanel({ team, state, maps }) {
  const corePlayers = team.players.filter((player) => player.is_featured || CORE_NAMES.has(player.name)).slice(0, 3);
  return (
    <section className="primary-panel team-overview-panel">
      <div className="panel-title"><Shield size={16} /> 球队概况</div>
      <div className="team-overview-head">
        <span className={`tier tier-${team.tier}`}>{team.tier}</span>
        <strong>{team.team}</strong>
        <small>主战术 {team.main_offense} · 防守 {team.main_defense}</small>
      </div>
      <div className="detail-grid">
        <span>阵容深度 <b>{team.bench_avg_ovr}</b></span>
        <span>首发均值 <b>{team.top5_avg_ovr}</b></span>
        <span>优势 <b>{team.style}</b></span>
        <span>弱点 <b>{team.weakness}</b></span>
      </div>
      <div className="compact-player-list">
        {team.players.map((player) => (
          <PlayerCard key={player.player_id} player={player} team={team} state={state} maps={maps} context="database" compact />
        ))}
      </div>
      <p className="muted">核心：{corePlayers.map((player) => player.name).join(" / ") || team.ace}</p>
    </section>
  );
}

function PlayerDatabasePanel({ teams, state, maps }) {
  return (
    <section className="primary-panel player-db-panel">
      <div className="panel-title"><Users size={16} /> 球员数据库</div>
      <div className="database-teams">
        {teams.map((team) => (
          <details key={team.team_id} open={team.team_id === state.selectedTeamId}>
            <summary>{team.team} · {team.tier}档 · {team.players.length}人</summary>
            <div className="compact-player-list">
              {team.players.map((player) => (
                <PlayerCard key={player.player_id} player={player} team={team} state={state} maps={maps} context="database" compact />
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

function ResultsPanel({ results, maps, state }) {
  return (
    <section className="primary-panel">
      <div className="panel-title"><History size={16} /> 其他场次结果</div>
      {!results.length && <p className="muted">玩家比赛结束后，同轮其他场次会显示在这里。</p>}
      <div className="results-list">
        {results.map((result) => (
          <details className="result-detail" key={result.gameId}>
            <summary>{maps.teamsById[result.homeId].team} {result.homeScore}-{result.awayScore} {maps.teamsById[result.awayId].team}</summary>
            <BoxScore result={result} maps={maps} state={state} />
          </details>
        ))}
      </div>
    </section>
  );
}

function Pregame({ state, data, maps, selectedTeam, opponent, selectedSlot, onSelectedSlot, onLineup, onBack, onStart }) {
  const offenseTactics = data.tactics.filter((tactic) => tactic.category === "进攻");
  const defenseTactics = data.tactics.filter((tactic) => tactic.category === "防守");
  const starters = state.lineup.starters;
  const bench = selectedTeam.players.filter((player) => !starters.includes(player.player_id));
  const swapStarter = (benchId) => {
    const next = [...starters];
    next[selectedSlot] = benchId;
    onLineup({ starters: next });
  };
  return (
    <section className="screen pregame-screen">
      <Header title="赛前布阵" subtitle={`${selectedTeam.team} vs ${opponent?.team || "待定"}`} onBack={onBack} />
      <div className="pregame-layout">
        <section className="primary-panel">
          <div className="panel-title"><Eye size={16} /> 对手情报</div>
          <dl className="info-list">
            <div><dt>王牌</dt><dd>{opponent?.ace}</dd></div>
            <div><dt>主攻战术</dt><dd>{opponent?.main_offense}</dd></div>
            <div><dt>防守战术</dt><dd>{opponent?.main_defense}</dd></div>
            <div><dt>优势</dt><dd>{opponent?.style || "阵容特点明确"}</dd></div>
            <div><dt>弱点</dt><dd>{opponent?.weakness}</dd></div>
            <div><dt>推荐进攻</dt><dd>{selectedTeam.main_offense} / {selectedTeam.backup_offense}</dd></div>
            <div><dt>推荐防守</dt><dd>{opponent?.ace ? `重点限制 ${opponent.ace}` : state.lineup.defense}</dd></div>
            <div><dt>关键风险</dt><dd>核心犯规、体力下降和对手适应度上升。</dd></div>
          </dl>
        </section>
        <section className="primary-panel">
          <div className="panel-title"><Users size={16} /> 首发五人</div>
          <div className="lineup-slots">
            {starters.map((playerId, index) => {
              const player = maps.playersById[playerId];
              return (
                <button className={`lineup-slot ${index === selectedSlot ? "selected" : ""}`} key={playerId} onClick={() => onSelectedSlot(index)}>
                  <strong>{player.position} {player.name}</strong>
                  <small>OVR {player.ovr} · {player.primary_skill}</small>
                  <small>战术适配 {tacticFit(selectedTeam, state.lineup.offense)} · 体力100 · 士气{player.morale}</small>
                </button>
              );
            })}
          </div>
          <div className="section-head compact"><h2>替补点选替换</h2><span>替换第 {selectedSlot + 1} 位</span></div>
          <div className="bench-grid">
            {bench.map((player) => (
              <PlayerCard
                key={player.player_id}
                player={player}
                team={selectedTeam}
                state={state}
                maps={maps}
                context="pregame"
                onAction={() => swapStarter(player.player_id)}
                actionLabel={`替换第${selectedSlot + 1}位`}
              />
            ))}
          </div>
        </section>
        <section className="primary-panel tactics-panel">
          <div className="panel-title"><Zap size={16} /> 战术选择</div>
          <TacticSelect label="进攻战术" value={state.lineup.offense} tactics={offenseTactics} team={selectedTeam} opponent={opponent} onChange={(offense) => onLineup({ offense })} />
          <TacticSelect label="备用战术" value={state.lineup.backup} tactics={offenseTactics} team={selectedTeam} opponent={opponent} onChange={(backup) => onLineup({ backup })} />
          <TacticSelect label="防守战术" value={state.lineup.defense} tactics={defenseTactics} team={selectedTeam} opponent={opponent} onChange={(defense) => onLineup({ defense })} />
        </section>
      </div>
      <button className="primary-btn full sticky-action" onClick={onStart}>开始比赛</button>
    </section>
  );
}

function TacticSelect({ label, value, tactics, team, opponent, onChange }) {
  const selected = tactics.find((tactic) => tactic.name === value) || tactics[0];
  const advice = selected ? getTacticAdvice(team, opponent, selected) : null;
  return (
    <div className="tactic-select">
      <label className="field-label">{label}</label>
      <select className="select" value={value} onChange={(event) => onChange(event.target.value)}>
        {tactics.map((tactic) => <option value={tactic.name} key={tactic.tactic_id}>{tactic.name}</option>)}
      </select>
      {selected && (
        <div className="tactic-card">
          <strong>{selected.name}</strong>
          <p>{selected.short_desc}</p>
          <div className="tactic-facts">
            <span>契合度 {advice.fit}</span>
            <span>推荐 {advice.recommendation}</span>
            <span>体力消耗 {advice.staminaCost}</span>
            <span>失误风险 {advice.turnoverRisk}</span>
            <span>克制 {selected.counters}</span>
            <span>被克制 {selected.countered_by}</span>
            <span>适合 {selected.best_for}</span>
            <span>AI建议 {advice.advice}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function MatchScreen({ state, data, maps, onStep, onSaveExit, onOpenCoach, onOpenData, onInstruction, onSub }) {
  const game = state.activeGameState;
  const home = maps.teamsById[game.homeId];
  const away = maps.teamsById[game.awayId];
  const diff = game.homeScore - game.awayScore;
  return (
    <section className="screen match-screen">
      <div className="match-topline">
        <button className="ghost-btn save-exit" onClick={onSaveExit}><Save size={15} /> 保存退出</button>
      </div>
      <div className="match-layout">
        <RosterColumn title={home.team} team={home} teamState={game.homeState} game={game} state={state} maps={maps} side="home" canCoach={home.team_id === state.selectedTeamId} onSub={onSub} onInstruction={onInstruction} />
        <main className="match-center">
          <div className="scoreboard live-scoreboard">
            <TeamScore team={home.team} score={game.homeScore} accent="home" />
            <div className="game-clock">
              <strong>{game.periodLabel} {game.clock}</strong>
              <span>{game.periodLabel} 第{game.nodeInPeriod}/{game.periodLength}节点 · 全场 {Math.min(game.node, 40)}/40</span>
              <span>球权 {maps.teamsById[game.possession]?.team} · 分差 {diff > 0 ? `+${diff}` : diff}</span>
              <span>本半场犯规 {game.homeState.teamFouls[game.periodIndex] || 0}-{game.awayState.teamFouls[game.periodIndex] || 0} · 暂停 {game.homeState.timeouts}-{game.awayState.timeouts}</span>
            </div>
            <TeamScore team={away.team} score={game.awayScore} accent="away" />
          </div>
          <div className="segment-card">
            <span>当前推进节点</span>
            <strong>{game.latestEvent}</strong>
            <small>比分变化 {game.latestScoreSwing}</small>
          </div>
          <div className="feedback">{game.feedback}</div>
          <CoachTipCard tip={game.coachTip} />
          <div className="log-panel live-log">
            {game.log.slice(-18).reverse().map((entry) => (
              <div className={`log-row ${entry.type}`} key={entry.id}>{entry.text}</div>
            ))}
          </div>
        </main>
        <RosterColumn title={away.team} team={away} teamState={game.awayState} game={game} state={state} maps={maps} side="away" canCoach={away.team_id === state.selectedTeamId} onSub={onSub} onInstruction={onInstruction} />
      </div>
      <nav className="bottom-bar match-actions">
        <button className="icon-action primary-action" onClick={onStep}><Play size={20} /><span>继续比赛</span></button>
        <button className="icon-action" onClick={onOpenCoach}><ClipboardList size={20} /><span>暂停调整</span></button>
        <button className="icon-action" onClick={onOpenData}><BarChart3 size={20} /><span>数据面板</span></button>
      </nav>
    </section>
  );
}

function CoachTipCard({ tip }) {
  if (!tip) return null;
  return (
    <div className="coach-tip-card">
      <strong>教练提示</strong>
      <p><b>问题：</b>{tip.issue}</p>
      <p><b>建议：</b>{tip.advice}</p>
      <p><b>风险：</b>{tip.risk}</p>
    </div>
  );
}

function RosterColumn({ title, team, teamState, game, state, maps, side, canCoach, onSub, onInstruction }) {
  const bench = team.players.filter((player) => !teamState.onCourt.includes(player.player_id) && !teamState.players[player.player_id]?.fouledOut);
  const focusId = Object.prototype.hasOwnProperty.call(teamState.pendingSettings || {}, "focusPlayerId") ? teamState.pendingSettings.focusPlayerId : teamState.focusPlayerId;
  const focusName = focusId ? teamState.players[focusId]?.name : "未指定";
  const activeOffense = teamState.pendingSettings?.offense || teamState.offense;
  const activeDefense = teamState.pendingSettings?.defense || teamState.defense;
  const activeFoul = teamState.pendingSettings?.foulStrategy || teamState.foulStrategy || "正常防守";
  const activeMastery = teamState.tacticMastery?.[activeOffense] || 0;
  return (
    <aside className="roster-column">
      <h2>{title}</h2>
      <div className="team-status-line">进攻 {activeOffense} · 防守 {activeDefense} · 犯规 {activeFoul} · 主攻 {focusName}</div>
      <div className="team-status-line">执行 {teamState.execution} · 熟练 {activeMastery.toFixed(1)} · 士气 {teamState.morale} · 平均体力 {teamState.avgStamina}</div>
      {teamState.onCourt.map((playerId) => {
        const live = teamState.players[playerId];
        return (
          <PlayerCard
            key={playerId}
            player={maps.playersById[playerId]}
            team={team}
            state={state}
            maps={maps}
            game={game}
            live={live}
            context="match"
            canCoach={canCoach}
            onInstruction={canCoach ? (instruction) => onInstruction(playerId, instruction) : null}
          />
        );
      })}
      {canCoach && <details className="sub-panel">
        <summary>换人</summary>
        {teamState.onCourt.map((outId) => (
          <div className="sub-row" key={outId}>
            <span>{teamState.players[outId].name}</span>
            <select onChange={(event) => event.target.value && onSub(side, outId, event.target.value)} defaultValue="">
              <option value="">选择替补</option>
              {bench.map((player) => <option value={player.player_id} key={player.player_id}>{player.name}</option>)}
            </select>
          </div>
        ))}
      </details>}
    </aside>
  );
}

function HalftimeScreen({ state, data, maps, onOpenCoach, onResume, onLiveSettings }) {
  const game = state.activeGameState;
  const home = maps.teamsById[game.homeId];
  const away = maps.teamsById[game.awayId];
  const playerSide = game.homeId === state.selectedTeamId ? "homeState" : "awayState";
  const playerState = game[playerSide];
  const mvp = pickRows(game.playerStats, 1)[0];
  return (
    <section className="screen halftime-screen">
      <Header title="中场休息" subtitle={`${home.team} ${game.homeScore} - ${game.awayScore} ${away.team}`} />
      <div className="dashboard-grid">
        <section className="primary-panel">
          <div className="panel-title"><Trophy size={16} /> 半场比分</div>
          <div className="post-score"><strong>{home.team}</strong><span>{game.homeScore} - {game.awayScore}</span><strong>{away.team}</strong></div>
          <div className="quarter-scores post"><span>上半场 {game.homePeriods[0]}-{game.awayPeriods[0]}</span></div>
          <div className="mvp-card">上半场 MVP：{mvp?.name} · {mvp?.stats.pts || 0}分 {mvp?.stats.reb || 0}板 {mvp?.stats.ast || 0}助</div>
        </section>
        <section className="primary-panel">
          <div className="panel-title"><BarChart3 size={16} /> 上半场技术统计</div>
          <TeamMiniStats label={home.team} stats={sumRows(game, game.homeId)} />
          <TeamMiniStats label={away.team} stats={sumRows(game, game.awayId)} />
        </section>
        <section className="primary-panel">
          <div className="panel-title"><Zap size={16} /> 关键转折点</div>
          {game.keyEvents.slice(-8).map((event) => <div className={`log-row ${event.type}`} key={event.id}>{event.text}</div>)}
        </section>
        <section className="primary-panel">
          <div className="panel-title"><Activity size={16} /> 体力与犯规</div>
          <p>{home.team} 团犯 {game.homeState.teamFouls[0] || 0} · 平均体力 {game.homeState.avgStamina}</p>
          <p>{away.team} 团犯 {game.awayState.teamFouls[0] || 0} · 平均体力 {game.awayState.avgStamina}</p>
          <p>战术效果：{playerState.offense} 执行度 {playerState.execution}，防守 {playerState.defense}</p>
        </section>
        <section className="primary-panel coach-advice-panel">
          <CoachTipCard tip={game.coachTip} />
          <div className="row-actions">
            <button className="primary-btn" onClick={onOpenCoach}>下半场战术调整</button>
            <button className="ghost-btn" onClick={onResume}>进入下半场</button>
          </div>
        </section>
      </div>
    </section>
  );
}

function CoachPanel({ state, data, maps, onClose, onSub, onLiveSettings, onTalk }) {
  const [tab, setTab] = useState("换人");
  const [outId, setOutId] = useState("");
  const [inId, setInId] = useState("");
  const game = state.activeGameState;
  const playerSide = game.homeId === state.selectedTeamId ? "home" : "away";
  const teamState = playerSide === "home" ? game.homeState : game.awayState;
  const team = maps.teamsById[state.selectedTeamId];
  const opponent = getNextOpponent(state, maps.teamsById);
  const bench = team.players.filter((player) => !teamState.onCourt.includes(player.player_id) && !teamState.players[player.player_id]?.fouledOut);
  const offenseTactics = data.tactics.filter((tactic) => tactic.category === "进攻");
  const defenseTactics = data.tactics.filter((tactic) => tactic.category === "防守");
  const pending = teamState.pendingSettings || {};
  const currentOffense = pending.offense || teamState.offense;
  const currentDefense = pending.defense || teamState.defense;
  const currentFoulStrategy = pending.foulStrategy || teamState.foulStrategy || "正常防守";
  const currentFocusId = Object.prototype.hasOwnProperty.call(pending, "focusPlayerId") ? pending.focusPlayerId : teamState.focusPlayerId;
  const currentFocusName = currentFocusId ? teamState.players[currentFocusId]?.name : "";
  const talksLeft = teamState.talksLeft ?? 3;
  const tabs = ["换人", "进攻战术", "防守战术", "喊话", "犯规策略", "主攻点"];
  return (
    <div className="modal-backdrop">
      <section className="coach-panel">
        <header className="modal-head">
          <strong>暂停调整</strong>
          <button className="ghost-btn" onClick={onClose}>返回</button>
        </header>
        <div className="coach-current-line">
          <span>进攻：<b>{currentOffense}</b></span>
          <span>防守：<b>{currentDefense}</b></span>
          <span>犯规：<b>{currentFoulStrategy}</b></span>
          <span>主攻：<b>{currentFocusName || "未指定"}</b></span>
          <span>喊话：<b>{talksLeft}次</b></span>
        </div>
        <div className="tab-row">{tabs.map((item) => <button className={tab === item ? "active" : ""} key={item} onClick={() => setTab(item)}>{item}</button>)}</div>
        {tab === "换人" && (
          <div className="coach-grid">
            <div>
              <h3>场上</h3>
              {teamState.onCourt.map((id) => <button className={`choice-card ${outId === id ? "selected" : ""}`} key={id} onClick={() => setOutId(id)}>{teamState.players[id].name}<small>{teamState.players[id].position} · 体力{Math.round(teamState.players[id].staminaNow)} · {teamState.players[id].fouls}犯</small></button>)}
            </div>
            <div>
              <h3>替补</h3>
              {bench.map((player) => <button className={`choice-card ${inId === player.player_id ? "selected" : ""}`} key={player.player_id} onClick={() => setInId(player.player_id)}>{player.name}<small>{player.position} · OVR {player.ovr}</small></button>)}
            </div>
            <button className="primary-btn full" disabled={!outId || !inId} onClick={() => { onSub(playerSide, outId, inId); setOutId(""); setInId(""); }}>确认换人</button>
          </div>
        )}
        {tab === "进攻战术" && <TacticCardGrid tactics={offenseTactics} team={team} opponent={opponent} selected={currentOffense} masteryMap={teamState.tacticMastery} onPick={(offense) => onLiveSettings({ offense })} />}
        {tab === "防守战术" && <TacticCardGrid tactics={defenseTactics} team={team} opponent={opponent} selected={currentDefense} masteryMap={teamState.tacticMastery} onPick={(defense) => onLiveSettings({ defense })} />}
        {tab === "喊话" && <div><p className="panel-note">本场还可喊话 {talksLeft} 次。</p><ChoiceGrid items={["鼓励全队", "冷静下来", "加强防守", "保护犯规球员", "提速冲击"]} onPick={onTalk} /></div>}
        {tab === "犯规策略" && <ChoiceGrid items={["正常防守", "保守防守", "强硬防守", "最后两分钟战术犯规"]} selected={currentFoulStrategy} onPick={(foulStrategy) => onLiveSettings({ foulStrategy })} />}
        {tab === "主攻点" && <ChoiceGrid items={["取消主攻点", ...teamState.onCourt.map((id) => teamState.players[id].name)]} selected={currentFocusName || "取消主攻点"} onPick={(name) => {
          if (name === "取消主攻点") {
            onLiveSettings({ focusPlayerId: "" });
            return;
          }
          const player = Object.values(teamState.players).find((item) => item.name === name);
          if (player) onLiveSettings({ focusPlayerId: player.player_id });
        }} />}
        <button className="primary-btn full" onClick={onClose}>确认调整</button>
      </section>
    </div>
  );
}

function TacticCardGrid({ tactics, team, opponent, selected, masteryMap, onPick }) {
  return (
    <div className="tactic-card-grid">
      {tactics.map((tactic) => {
        const advice = getTacticAdvice(team, opponent, tactic);
        const mastery = masteryMap?.[tactic.name] || 0;
        return (
          <button className={`choice-card tactic-choice-card ${selected === tactic.name ? "selected" : ""}`} key={tactic.tactic_id} onClick={() => onPick(tactic.name)}>
            <strong>{tactic.name}</strong>
            <small>契合度 {advice.fit} · 熟练 {mastery.toFixed(1)} · 推荐 {advice.recommendation}</small>
            <small>体力消耗 {advice.staminaCost} · 失误风险 {advice.turnoverRisk}</small>
            <small>适合 {tactic.best_for}</small>
            <small>克制 {tactic.counters} · 风险 {tactic.countered_by}</small>
          </button>
        );
      })}
    </div>
  );
}

function ChoiceGrid({ items, selected, onPick }) {
  return <div className="choice-grid">{items.map((item) => <button className={`choice-card ${selected === item ? "selected" : ""}`} key={item} onClick={() => onPick(item)}>{item}</button>)}</div>;
}

function LiveDataPanel({ state, maps, onClose }) {
  const game = state.activeGameState;
  const result = { ...game, mvp: pickRows(game.playerStats, 1)[0] };
  return (
    <div className="modal-backdrop">
      <section className="coach-panel data-panel">
        <header className="modal-head"><strong>比赛数据</strong><button className="ghost-btn" onClick={onClose}>返回</button></header>
        <BoxScore result={result} maps={maps} state={state} />
      </section>
    </div>
  );
}

function ResetConfirm({ hasActive, onCancel, onConfirm }) {
  return (
    <div className="modal-backdrop">
      <section className="confirm-panel">
        <h2>确认重新开始赛事？</h2>
        {hasActive && <p className="danger-text">当前有一场比赛正在进行中，重新开始会丢失这场比赛进度。</p>}
        <p>当前赛事进度将被清除，包括当前比赛、全部赛程结果、排行榜、球员累计数据、小组排名和淘汰赛进度。是否确认重新开始？</p>
        <div className="row-actions">
          <button className="ghost-btn" onClick={onCancel}>取消</button>
          <button className="danger-btn" onClick={onConfirm}><RotateCcw size={16} /> 确认重新开始</button>
        </div>
      </section>
    </div>
  );
}

function EndingSummary({ state, maps, onReset, onCenter }) {
  const team = maps.teamsById[state.selectedTeamId];
  const total = state.teamTotals[state.selectedTeamId];
  const rows = Object.values(state.playerTotals).filter((row) => row.teamId === state.selectedTeamId);
  const leader = (key) => rows.slice().sort((a, b) => b.stats[key] - a.stats[key])[0];
  const games = Object.values(state.gameResults).filter((game) => game.homeId === state.selectedTeamId || game.awayId === state.selectedTeamId);
  const best = games.slice().sort((a, b) => Math.abs((a.homeId === state.selectedTeamId ? a.homeScore - a.awayScore : a.awayScore - a.homeScore)) - Math.abs((b.homeId === state.selectedTeamId ? b.homeScore - b.awayScore : b.awayScore - b.homeScore))).reverse()[0];
  const regretted = games.find((game) => game.winnerId !== state.selectedTeamId) || games[games.length - 1];
  const champion = state.ending?.type === "champion";
  const weakChampion = champion && !["S", "A"].includes(team.tier);
  const text = champion
    ? weakChampion
      ? "没有人把你们放在冠军候选里。可从第一场开始，你们就用防守、篮板、冷静的战术调整和一次次关键球回应所有质疑。现在，冠军属于你们。"
      : "终场哨响，全国制霸完成了。这一路没有轻松的胜利，只有一次次暂停后的选择、换人后的坚持和关键球前的判断。"
    : state.ending?.stage === "小组赛"
      ? "全国大赛的旅程提前结束了。你们曾经看到过胜利的机会，可惜阵容深度、犯规控制和关键球处理最终拖住了球队。"
      : state.ending?.stage === "决赛"
        ? "距离全国制霸只差最后一步。冠军只属于细节更稳的球队，这场失利会留下遗憾，也会留下下一次重来的理由。"
        : "你们已经走得足够远。更高强度的比赛里，每一次换人、暂停和篮板都被放大，全国制霸没有完成，但这段征程证明了球队的资格。";
  return (
    <section className="screen ending-screen">
      <Header title={champion ? "冠军总结" : "出局总结"} subtitle={team.team} />
      <div className="primary-panel">
        <p className="ending-copy">{text}</p>
        <div className="detail-grid">
          <span>最终成绩 <b>{champion ? "全国冠军" : `${state.ending?.stage || "赛事"}出局`}</b></span>
          <span>总战绩 <b>{total.w}-{total.l}</b></span>
          <span>场均得分 <b>{avg(total.pf, total.games)}</b></span>
          <span>场均失分 <b>{avg(total.pa, total.games)}</b></span>
          <span>得分王 <b>{leader("pts")?.name} {leader("pts")?.stats.pts}分</b></span>
          <span>篮板王 <b>{leader("reb")?.name} {leader("reb")?.stats.reb}板</b></span>
          <span>助攻王 <b>{leader("ast")?.name} {leader("ast")?.stats.ast}助</b></span>
          <span>最佳一战 <b>{best ? `${maps.teamsById[best.homeId].team} ${best.homeScore}-${best.awayScore} ${maps.teamsById[best.awayId].team}` : "暂无"}</b></span>
          <span>最遗憾一战 <b>{regretted ? `${maps.teamsById[regretted.homeId].team} ${regretted.homeScore}-${regretted.awayScore} ${maps.teamsById[regretted.awayId].team}` : "暂无"}</b></span>
          <span>战术评价 <b>{team.main_offense}体系执行到{Math.round((total.w / Math.max(1, total.games)) * 100)}%</b></span>
          <span>核心表现 <b>{leader("pts")?.name}承担主要产量</b></span>
        </div>
        <div className="row-actions">
          <button className="danger-btn" onClick={onReset}>重新开赛并重新选队</button>
          <button className="ghost-btn" onClick={onCenter}>返回赛事中心查看完整数据</button>
        </div>
      </div>
    </section>
  );
}

function Postgame({ state, maps, data, onNext, onCenter }) {
  const result = state.gameResults[state.postGameId] || state.gameResults[state.lastRoundGameIds[0]];
  return (
    <section className="screen postgame-screen">
      <Header title="赛后统计" subtitle={state.currentPhase.label} />
      {result && (
        <div className="postgame-grid">
          <section className="primary-panel">
            <div className="post-score">
              <strong>{maps.teamsById[result.homeId].team}</strong>
              <span>{result.homeScore} - {result.awayScore}</span>
              <strong>{maps.teamsById[result.awayId].team}</strong>
            </div>
            <div className="quarter-scores post">
              {(result.periodLabels || ["上半场", "下半场"]).map((label, index) => <span key={label}>{label} {(result.homePeriods || result.homeQuarters)[index]}-{(result.awayPeriods || result.awayQuarters)[index]}</span>)}
            </div>
            <div className="mvp-card"><Trophy size={18} /> MVP：{result.mvp.name} · {result.mvp.stats.pts}分 {result.mvp.stats.reb}板 {result.mvp.stats.ast}助</div>
          </section>
          <section className="primary-panel">
            <div className="panel-title"><Zap size={16} /> 关键转折点</div>
            {result.keyEvents.slice(-8).map((event) => <div className={`log-row ${event.type}`} key={event.id}>{event.text}</div>)}
          </section>
          <section className="primary-panel box-panel">
            <div className="panel-title"><BarChart3 size={16} /> 双方 Box Score</div>
            <BoxScore result={result} maps={maps} state={state} />
          </section>
          <section className="primary-panel">
            <div className="panel-title"><History size={16} /> 赛事中心已更新</div>
            <p className="muted">同轮其他场次、小组积分和球员排行榜已经自动写入赛事中心，可返回后集中查看。</p>
            <div className="row-actions">
              <button className="ghost-btn" onClick={onCenter}>查看赛事中心</button>
            </div>
          </section>
        </div>
      )}
      <div className="row-actions sticky-action">
        <button className="primary-btn" onClick={onNext}>{state.currentGameId ? "下一场比赛" : "返回赛事中心"}</button>
        <button className="ghost-btn" onClick={onCenter}>赛事中心</button>
      </div>
    </section>
  );
}

function BoxScore({ result, maps, state }) {
  return (
    <div className="box-score-grid">
      {[result.homeId, result.awayId].map((teamId) => (
        <div key={teamId}>
          <h3>{maps.teamsById[teamId].team}</h3>
          {Object.values(result.playerStats).filter((row) => row.teamId === teamId).sort((a, b) => b.stats.pts - a.stats.pts).map((row) => (
            <PlayerStatLine key={row.playerId} row={row} team={maps.teamsById[teamId]} state={state} maps={maps} result={result} />
          ))}
        </div>
      ))}
    </div>
  );
}

function PlayerStatLine({ row, team, state, maps, result }) {
  const player = maps.playersById[row.playerId];
  return (
    <details className="box-player">
      <summary><strong>{row.name}</strong><span>{row.position}</span><b>{row.stats.pts}分 {row.stats.reb}板 {row.stats.ast}助</b></summary>
      <PlayerDetail player={player} team={team} state={state} maps={maps} result={result} context="postgame" />
    </details>
  );
}

function Leaderboards({ state, selectedTeamId, defaultOpen }) {
  const groups = [
    ["得分榜", state.leaderboards.points, true],
    ["效率榜", state.leaderboards.efficiency, true],
    ["篮板榜", state.leaderboards.rebounds],
    ["助攻榜", state.leaderboards.assists],
    ["抢断榜", state.leaderboards.steals],
    ["盖帽榜", state.leaderboards.blocks],
    ["三分榜", state.leaderboards.threes],
    ["罚球榜", state.leaderboards.freeThrows]
  ];
  return (
    <section className="primary-panel leaderboards-panel">
      <div className="panel-title"><BarChart3 size={16} /> 球员排行榜</div>
      <div className="leaderboard-grid">
        {groups.map(([label, rows, forceOpen]) => (
          <details className="leaderboard-board" key={label} open={forceOpen || !defaultOpen ? forceOpen : false}>
            <summary>{label}</summary>
            <div className="leaderboard-rows">
              {rows.map((row, index) => (
                <div className={`leaderboard-row ${row.teamId === selectedTeamId ? "is-player" : ""}`} key={`${label}-${row.playerId}`}>
                  <b>{index + 1}</b>
                  <strong>{row.name}{row.isCore && <em>核心</em>}</strong>
                  <span>{row.team}</span>
                  <span>{row.position}</span>
                  <strong>{row.displayValue}</strong>
                  <small>{row.average}</small>
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}

function PlayerCard({ player, team, state, maps, game, live, context, onAction, actionLabel, canCoach, onInstruction, compact }) {
  const totals = getPlayerTotal(state, player.player_id);
  const liveInfo = live || getLivePlayer(game, player.player_id);
  const currentStats = game ? getGamePlayerStats(game, player.player_id) : emptyStats();
  const fg = `${currentStats.threeMade}/${currentStats.threeAtt}三分 · 罚${currentStats.ftMade}/${currentStats.ftAtt}`;
  return (
    <details className={`player-card ${compact ? "compact" : ""} ${player.is_featured || CORE_NAMES.has(player.name) ? "core-player" : ""}`}>
      <summary>
        <span>{player.position}</span>
        <strong>{player.name}</strong>
        <small>OVR {player.ovr} · {player.primary_skill}</small>
        {context === "match" ? (
          <>
            <small>{currentStats.pts}分 {currentStats.reb}板 {currentStats.ast}助 {currentStats.stl}断 {currentStats.blk}帽 {currentStats.fouls}犯</small>
            <small>体力 {Math.round(liveInfo?.staminaNow ?? 100)} · 士气 {Math.round(liveInfo?.moraleNow ?? player.morale)} · {fg} · 技能{currentStats.skillTriggers}</small>
          </>
        ) : (
          <small>体力 {Math.round(liveInfo?.staminaNow ?? 100)} · 士气 {Math.round(liveInfo?.moraleNow ?? player.morale)} · 适配 {tacticFit(team, state.lineup?.offense || team.main_offense)}</small>
        )}
        {onAction && (
          <button className="mini-btn inline-action" onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onAction();
          }}>{actionLabel || "选择"}</button>
        )}
      </summary>
      <PlayerDetail player={player} team={team} state={state} maps={maps} game={game} live={liveInfo} context={context} />
      {canCoach && (
        <div className="player-command-row">
          {["设为主攻点", "降低出手", "重点保护", "犯规保守"].map((label) => (
            <button className="mini-btn" key={label} onClick={() => onInstruction(label)}>{label}</button>
          ))}
        </div>
      )}
    </details>
  );
}

function PlayerDetail({ player, team, state, maps, game, live, result, context }) {
  const totals = state ? getPlayerTotal(state, player.player_id) : { games: 0, stats: emptyStats() };
  const averages = averageStats(totals.stats, totals.games);
  const currentStats = game ? getGamePlayerStats(game, player.player_id) : result ? getGamePlayerStats(result, player.player_id) : emptyStats();
  const skills = (player.skill_ids || []).map((id) => maps.skillsById[id]).filter(Boolean);
  return (
    <div className="player-detail">
      <div className="detail-grid">
        <span>球队 <b>{team.team}</b></span>
        <span>位置 <b>{player.position}</b></span>
        <span>身高 <b>{player.height_cm}cm</b></span>
        <span>OVR <b>{player.ovr}</b></span>
        <span>角色 <b>{player.role}</b></span>
        <span>当前体力 <b>{Math.round(live?.staminaNow ?? 100)}</b></span>
        <span>当前士气 <b>{Math.round(live?.moraleNow ?? player.morale)}</b></span>
        <span>当前犯规 <b>{live?.fouls ?? currentStats.fouls}</b></span>
      </div>
      <div className="attrs-grid">
        {Object.entries(ATTR_LABELS).map(([key, label]) => <span key={key}>{label}<b>{player[key]}</b></span>)}
      </div>
      <div className="skills-list">
        {skills.map((skill) => (
          <div className={`skill-chip ${skill.type !== "generic" ? "featured" : ""}`} key={skill.skill_id}>
            <strong>{skill.name}</strong>
            <span>{skill.trigger}</span>
            <p>{skill.effect}</p>
          </div>
        ))}
      </div>
      <div className="stats-grid">
        <span>本场 <b>{formatStats(currentStats)}</b></span>
        <span>命中 <b>三分{currentStats.threeMade}/{currentStats.threeAtt} · 罚球{currentStats.ftMade}/{currentStats.ftAtt} · 技能{currentStats.skillTriggers}</b></span>
        <span>赛事累计 <b>{formatStats(totals.stats)} · {totals.games}场</b></span>
        <span>赛事场均 <b>{formatStats(averages)}</b></span>
      </div>
    </div>
  );
}

function Header({ title, subtitle, onBack }) {
  return (
    <header className="header-bar">
      {onBack && <button className="icon-btn" onClick={onBack}>‹</button>}
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
    </header>
  );
}

function TeamScore({ team, score, accent }) {
  return (
    <div className={`team-score ${accent}`}>
      <span>{team}</span>
      <strong>{score}</strong>
    </div>
  );
}

function pickRows(playerStats, count = 5) {
  return Object.values(playerStats || {})
    .map((row) => ({ ...row, eff: row.stats.pts + row.stats.reb * 1.2 + row.stats.ast * 1.5 + row.stats.stl * 2 + row.stats.blk * 2 - row.stats.tov }))
    .sort((a, b) => b.eff - a.eff)
    .slice(0, count);
}

function sumRows(game, teamId) {
  return Object.values(game.playerStats || {}).filter((row) => row.teamId === teamId).reduce((sum, row) => {
    Object.keys(sum).forEach((key) => {
      sum[key] += row.stats[key] || 0;
    });
    return sum;
  }, emptyStats());
}

function TeamMiniStats({ label, stats }) {
  return <p className="mini-stat-line"><strong>{label}</strong> {formatStats(stats)}</p>;
}

function avg(value, games) {
  return games ? (value / games).toFixed(1) : "0.0";
}

function averageStats(stats, games) {
  const base = emptyStats();
  if (!games) return base;
  Object.keys(base).forEach((key) => {
    base[key] = Number(((stats?.[key] || 0) / games).toFixed(1));
  });
  return base;
}

function formatStats(stats) {
  return `${stats.pts}分 ${stats.reb}板 ${stats.ast}助 ${stats.stl}断 ${stats.blk}帽 ${stats.fouls}犯 罚球${stats.ftMade}/${stats.ftAtt} 技能${stats.skillTriggers || 0}`;
}

createRoot(document.getElementById("root")).render(<App />);
