'use client';

import type { GameState, PeopleSnapshot, PlayerId } from '@fo144/domain';

export default function FuturesLeaguePanel({
  game,
  peopleSnapshot,
}: {
  readonly game: GameState;
  readonly peopleSnapshot: PeopleSnapshot;
}) {
  const standings = [...(game.futuresStandings ?? [])].sort(
    (left, right) =>
      winningPercentage(right) - winningPercentage(left) ||
      right.wins - left.wins ||
      left.teamId.localeCompare(right.teamId),
  );
  const selected = standings.find((entry) => entry.teamId === game.selectedTeamId);
  const rank = standings.findIndex((entry) => entry.teamId === game.selectedTeamId) + 1;
  const names = playerNames(game, peopleSnapshot);
  const selectedStats = (game.futuresPlayerStats ?? [])
    .filter((stat) => stat.teamId === game.selectedTeamId)
    .sort(
      (left, right) =>
        performancePerGame(right.performancePoints, right.games) -
          performancePerGame(left.performancePoints, left.games) ||
        right.developmentGain - left.developmentGain,
    )
    .slice(0, 5);
  if (!selected) return null;

  return (
    <section className="panel" aria-label="퓨처스리그 현황">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="panel-kicker">FUTURES LEAGUE</p>
          <h2 className="mt-1 text-xl font-black">2군 경기·성장 리포트</h2>
          <p className="mt-2 text-xs text-[#667085]">
            {selected.games > 0
              ? `${rank}위 · ${selected.wins}승 ${selected.losses}패 ${selected.draws}무`
              : '아직 진행한 퓨처스 경기가 없습니다.'}
          </p>
        </div>
        <span className="source-badge">주 3경기 경량 시뮬레이션</span>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="overflow-hidden rounded-xl border border-[#172238]/10 bg-white/55">
          {standings.slice(0, 10).map((team, index) => (
            <div
              key={team.teamId}
              className={`grid grid-cols-[28px_1fr_auto] gap-2 border-b border-[#172238]/8 px-3 py-2 text-xs last:border-b-0 ${team.teamId === game.selectedTeamId ? 'bg-[#a13d2d]/8 font-black' : ''}`}
            >
              <span>{index + 1}</span>
              <span>{game.teams.find((entry) => entry.id === team.teamId)?.shortName}</span>
              <span>
                {team.wins}-{team.losses}-{team.draws}
              </span>
            </div>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {selectedStats.length > 0 ? (
            selectedStats.map((stat) => (
              <article key={stat.playerId} className="person-card min-h-0">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-black">{names.get(stat.playerId) ?? '선수 정보 확인 중'}</h3>
                  <span className="source-badge">
                    {performanceLabel(stat.performancePoints, stat.games)}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#667085]">
                  {stat.games}경기 ·{' '}
                  {stat.plateAppearances > 0
                    ? `${stat.plateAppearances}타석`
                    : `${(stat.inningsOuts / 3).toFixed(1)}이닝`}
                  <br />
                  성장 반영 +{stat.developmentGain}
                </p>
              </article>
            ))
          ) : (
            <p className="rounded-xl bg-[#f7f3ea] px-4 py-4 text-xs text-[#77808f] sm:col-span-2">
              시즌을 진행하면 2군·육성군 선수의 출장과 성장 기록이 쌓입니다.
            </p>
          )}
        </div>
      </div>
      <p className="mt-4 text-[10px] leading-4 text-[#8a92a0]">
        퓨처스 일정·결과·성장 신호는 현재 세이브 전용 게임 생성값입니다. 실제 선수 성적이나 평가를
        뜻하지 않습니다.
      </p>
    </section>
  );
}

function playerNames(game: GameState, peopleSnapshot: PeopleSnapshot): Map<PlayerId, string> {
  const names = new Map<PlayerId, string>();
  for (const team of peopleSnapshot.teams) {
    for (const person of team.people) {
      if (person.kind === 'PLAYER') names.set(person.id as unknown as PlayerId, person.displayName);
    }
  }
  for (const player of game.generatedPlayers ?? []) names.set(player.playerId, player.displayName);
  return names;
}

function winningPercentage(team: NonNullable<GameState['futuresStandings']>[number]): number {
  return team.games > 0 ? team.wins / team.games : 0;
}

function performancePerGame(points: number, games: number): number {
  return points / Math.max(1, games);
}

function performanceLabel(points: number, games: number): string {
  const value = performancePerGame(points, games);
  if (value >= 8) return '상승세';
  if (value <= -8) return '조정 중';
  return '안정적';
}
