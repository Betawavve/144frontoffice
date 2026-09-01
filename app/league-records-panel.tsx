'use client';

import type {
  GameState,
  PeopleSnapshot,
  PlayerId,
  PlayerSeasonStat,
  PlayerStatScope,
  TeamState,
} from '@fo144/domain';
import { useMemo, useState } from 'react';

interface LeagueRecordsPanelProps {
  readonly game: GameState;
  readonly peopleSnapshot: PeopleSnapshot;
  readonly compact?: boolean;
}

interface LeaderMetric {
  readonly key: string;
  readonly label: string;
  readonly unit: string;
  readonly direction: 'ASC' | 'DESC';
  readonly eligible: (stat: PlayerSeasonStat) => boolean;
  readonly value: (stat: PlayerSeasonStat) => number;
  readonly format: (value: number) => string;
}

export default function LeagueRecordsPanel({
  game,
  peopleSnapshot,
  compact = false,
}: LeagueRecordsPanelProps) {
  const [scope, setScope] = useState<PlayerStatScope>('REGULAR_SEASON');
  const names = useMemo(() => playerNames(game, peopleSnapshot), [game, peopleSnapshot]);
  const stats = useMemo(
    () =>
      (game.playerSeasonStats ?? []).filter(
        (stat) => stat.season === game.season && stat.scope === scope,
      ),
    [game.playerSeasonStats, game.season, scope],
  );
  const regularTeamGames = Math.max(0, ...game.teams.map((team) => team.games));
  const battingQualification =
    scope === 'REGULAR_SEASON' ? Math.max(1, Math.floor(regularTeamGames * 2.7)) : 1;
  const pitchingQualificationOuts =
    scope === 'REGULAR_SEASON' ? Math.max(3, regularTeamGames * 3) : 3;
  const metrics = leaderMetrics(battingQualification, pitchingQualificationOuts);
  const visibleMetrics = compact
    ? metrics.filter((metric) => ['AVG', 'HR', 'ERA', 'W'].includes(metric.key))
    : metrics;

  if (compact) {
    return (
      <section className="panel">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="panel-kicker">LEAGUE LEADERS</p>
            <h2 className="mt-1 text-xl font-black">개인 기록 TOP 5</h2>
          </div>
          <span className="source-badge">게임 생성 기록</span>
        </div>
        <LeaderGrid metrics={visibleMetrics} stats={stats} names={names} game={game} compact />
      </section>
    );
  }

  const standings = rankTeams(game.teams);
  const selectedBatters = stats
    .filter((stat) => stat.teamId === game.selectedTeamId && stat.plateAppearances > 0)
    .sort(
      (left, right) => right.plateAppearances - left.plateAppearances || right.hits - left.hits,
    );
  const selectedPitchers = stats
    .filter((stat) => stat.teamId === game.selectedTeamId && stat.pitchingAppearances > 0)
    .sort((left, right) => right.inningsOuts - left.inningsOuts || right.wins - left.wins);

  return (
    <div className="mt-5 space-y-4">
      <section className="office-view-header">
        <p className="panel-kicker">KBO RECORD BOOK</p>
        <h2>리그 기록실</h2>
        <p>
          경기 엔진이 만든 개인 기록과 순위를 한곳에서 확인합니다. 포스트시즌 기록은 정규시즌과
          섞이지 않습니다.
        </p>
      </section>

      <section className="panel">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="panel-kicker">{game.season} KBO</p>
            <h2 className="mt-1 text-xl font-black">개인 부문 리더</h2>
            <p className="mt-2 text-xs leading-5 text-[#77808f]">
              타율·ERA는 현재 팀 경기 수에 맞춘 규정 타석·이닝을 적용합니다.
            </p>
          </div>
          <fieldset className="flex gap-2">
            <legend className="sr-only">기록 구분</legend>
            <ScopeButton
              active={scope === 'REGULAR_SEASON'}
              onClick={() => setScope('REGULAR_SEASON')}
            >
              정규시즌
            </ScopeButton>
            <ScopeButton active={scope === 'POSTSEASON'} onClick={() => setScope('POSTSEASON')}>
              포스트시즌
            </ScopeButton>
          </fieldset>
        </div>
        <LeaderGrid metrics={visibleMetrics} stats={stats} names={names} game={game} />
      </section>

      <div className="grid gap-4 xl:grid-cols-[0.72fr_1.28fr]">
        <section className="panel">
          <p className="panel-kicker">TEAM STANDINGS</p>
          <h2 className="mt-1 text-xl font-black">정규시즌 순위</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="standings-table">
              <thead>
                <tr>
                  <th>순위</th>
                  <th>팀</th>
                  <th>경기</th>
                  <th>승-패-무</th>
                  <th>승률</th>
                  <th>게임차</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((team, index) => (
                  <tr
                    key={team.id}
                    className={team.id === game.selectedTeamId ? 'standings-selected' : ''}
                  >
                    <td>{index + 1}</td>
                    <td className="font-bold">{team.shortName}</td>
                    <td>{team.games}</td>
                    <td>
                      {team.wins}-{team.losses}-{team.draws}
                    </td>
                    <td>{winningPercentage(team).toFixed(3).replace(/^0/, '')}</td>
                    <td>{gamesBehind(standings[0], team)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="panel-kicker">MY CLUB RECORDS</p>
              <h2 className="mt-1 text-xl font-black">
                {teamName(game, game.selectedTeamId)}{' '}
                {scope === 'REGULAR_SEASON' ? '정규시즌' : '포스트시즌'}
              </h2>
            </div>
            <span className="source-badge">게임 생성 기록</span>
          </div>
          {stats.length === 0 ? (
            <EmptyRecords />
          ) : (
            <div className="mt-4 grid gap-5 lg:grid-cols-2">
              <PlayerRecordTable type="BATTER" stats={selectedBatters} names={names} />
              <PlayerRecordTable type="PITCHER" stats={selectedPitchers} names={names} />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function LeaderGrid({
  metrics,
  stats,
  names,
  game,
  compact = false,
}: {
  readonly metrics: readonly LeaderMetric[];
  readonly stats: readonly PlayerSeasonStat[];
  readonly names: ReadonlyMap<PlayerId, string>;
  readonly game: GameState;
  readonly compact?: boolean;
}) {
  return (
    <div
      className={`mt-4 grid gap-3 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 xl:grid-cols-4'}`}
    >
      {metrics.map((metric) => {
        const leaders = [...stats]
          .filter(metric.eligible)
          .sort((left, right) => {
            const difference = metric.value(right) - metric.value(left);
            return metric.direction === 'ASC' ? -difference : difference;
          })
          .slice(0, 5);
        return (
          <article key={metric.key} className="leader-card">
            <div className="flex items-baseline justify-between gap-3">
              <h3>{metric.label}</h3>
              <span>{metric.unit}</span>
            </div>
            {leaders.length > 0 ? (
              <ol className="mt-3 space-y-2">
                {leaders.map((stat, index) => (
                  <li key={stat.playerId} className="flex items-center gap-2 text-xs">
                    <span className="leader-rank">{index + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-bold">
                      {names.get(stat.playerId) ?? '이름 미확인'}
                    </span>
                    <span className="text-[10px] font-semibold text-[#8a92a0]">
                      {teamName(game, stat.teamId)}
                    </span>
                    <strong>{metric.format(metric.value(stat))}</strong>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-5 text-xs leading-5 text-[#8a92a0]">
                경기를 진행하면 순위가 열립니다.
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}

function PlayerRecordTable({
  type,
  stats,
  names,
}: {
  readonly type: 'BATTER' | 'PITCHER';
  readonly stats: readonly PlayerSeasonStat[];
  readonly names: ReadonlyMap<PlayerId, string>;
}) {
  return (
    <div>
      <h3 className="text-sm font-black">{type === 'BATTER' ? '타자 기록' : '투수 기록'}</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="records-table">
          <thead>
            <tr>
              <th>선수</th>
              {type === 'BATTER' ? (
                <>
                  <th>G</th>
                  <th>AVG</th>
                  <th>HR</th>
                  <th>RBI</th>
                  <th>SB</th>
                </>
              ) : (
                <>
                  <th>G</th>
                  <th>W</th>
                  <th>ERA</th>
                  <th>SO</th>
                  <th>SV</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {stats.slice(0, 14).map((stat) => (
              <tr key={stat.playerId}>
                <td>{names.get(stat.playerId) ?? '이름 미확인'}</td>
                {type === 'BATTER' ? (
                  <>
                    <td>{stat.games}</td>
                    <td>{formatAverage(battingAverage(stat))}</td>
                    <td>{stat.homeRuns}</td>
                    <td>{stat.runsBattedIn}</td>
                    <td>{stat.stolenBases}</td>
                  </>
                ) : (
                  <>
                    <td>{stat.pitchingAppearances}</td>
                    <td>{stat.wins}</td>
                    <td>{formatEra(earnedRunAverage(stat))}</td>
                    <td>{stat.strikeoutsPitched}</td>
                    <td>{stat.saves}</td>
                  </>
                )}
              </tr>
            ))}
            {stats.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-5 text-center text-[#8a92a0]">
                  기록 없음
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ScopeButton({
  active,
  onClick,
  children,
}: {
  readonly active: boolean;
  readonly onClick: () => void;
  readonly children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`roster-tab ${active ? 'roster-tab-active' : ''}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function EmptyRecords() {
  return (
    <div className="mt-4 rounded-xl border border-dashed border-[#172238]/15 bg-white/45 px-4 py-6 text-center">
      <p className="text-sm font-black">아직 누적된 개인 기록이 없습니다.</p>
      <p className="mt-1 text-xs text-[#77808f]">
        다음 주 경기를 진행하면 선수별 기록이 자동으로 반영됩니다.
      </p>
    </div>
  );
}

function leaderMetrics(battingPa: number, pitchingOuts: number): readonly LeaderMetric[] {
  const hasBatting = (stat: PlayerSeasonStat) => stat.plateAppearances > 0;
  const hasPitching = (stat: PlayerSeasonStat) => stat.pitchingAppearances > 0;
  return [
    {
      key: 'AVG',
      label: '타율',
      unit: 'AVG',
      direction: 'DESC',
      eligible: (stat) => stat.plateAppearances >= battingPa && stat.atBats > 0,
      value: battingAverage,
      format: formatAverage,
    },
    {
      key: 'HR',
      label: '홈런',
      unit: 'HR',
      direction: 'DESC',
      eligible: hasBatting,
      value: (stat) => stat.homeRuns,
      format: String,
    },
    {
      key: 'RBI',
      label: '타점',
      unit: 'RBI',
      direction: 'DESC',
      eligible: hasBatting,
      value: (stat) => stat.runsBattedIn,
      format: String,
    },
    {
      key: 'SB',
      label: '도루',
      unit: 'SB',
      direction: 'DESC',
      eligible: hasBatting,
      value: (stat) => stat.stolenBases,
      format: String,
    },
    {
      key: 'ERA',
      label: '평균자책점',
      unit: 'ERA',
      direction: 'ASC',
      eligible: (stat) => stat.inningsOuts >= pitchingOuts,
      value: earnedRunAverage,
      format: formatEra,
    },
    {
      key: 'W',
      label: '승리',
      unit: 'W',
      direction: 'DESC',
      eligible: hasPitching,
      value: (stat) => stat.wins,
      format: String,
    },
    {
      key: 'SO',
      label: '탈삼진',
      unit: 'SO',
      direction: 'DESC',
      eligible: hasPitching,
      value: (stat) => stat.strikeoutsPitched,
      format: String,
    },
    {
      key: 'SV',
      label: '세이브',
      unit: 'SV',
      direction: 'DESC',
      eligible: hasPitching,
      value: (stat) => stat.saves,
      format: String,
    },
  ];
}

function playerNames(game: GameState, snapshot: PeopleSnapshot): Map<PlayerId, string> {
  const names = new Map<PlayerId, string>();
  for (const team of snapshot.teams) {
    for (const person of team.people) {
      if (person.kind === 'PLAYER') names.set(person.id as unknown as PlayerId, person.displayName);
    }
  }
  for (const player of game.generatedPlayers ?? []) names.set(player.playerId, player.displayName);
  return names;
}

function battingAverage(stat: PlayerSeasonStat): number {
  return stat.atBats > 0 ? stat.hits / stat.atBats : 0;
}

function earnedRunAverage(stat: PlayerSeasonStat): number {
  return stat.inningsOuts > 0 ? (stat.earnedRuns * 27) / stat.inningsOuts : 0;
}

function formatAverage(value: number): string {
  return value.toFixed(3).replace(/^0/, '');
}

function formatEra(value: number): string {
  return value.toFixed(2);
}

function rankTeams(teams: readonly TeamState[]): TeamState[] {
  return [...teams].sort(
    (left, right) =>
      winningPercentage(right) - winningPercentage(left) ||
      right.wins - left.wins ||
      left.losses - right.losses ||
      left.id.localeCompare(right.id),
  );
}

function winningPercentage(team: TeamState): number {
  const decisions = team.wins + team.losses;
  return decisions === 0 ? 0 : team.wins / decisions;
}

function gamesBehind(leader: TeamState | undefined, team: TeamState): string {
  if (!leader) return '-';
  const value = (leader.wins - team.wins + team.losses - leader.losses) / 2;
  return value === 0 ? '-' : value.toFixed(1).replace('.0', '');
}

function teamName(game: GameState, teamId: TeamState['id']): string {
  return game.teams.find((team) => team.id === teamId)?.shortName ?? '미정';
}
