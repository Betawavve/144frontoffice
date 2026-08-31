'use client';

import type {
  GameState,
  ManagerDirective,
  OrganizationLevel,
  PlayerId,
  PlayerPosition,
  PlayerUsageIntent,
} from '@fo144/domain';
import { type ReactNode, useState } from 'react';

const LINEUP_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export interface ManagerPlayerOption {
  readonly playerId: PlayerId;
  readonly name: string;
  readonly position: PlayerPosition;
  readonly level: OrganizationLevel;
}

export default function ManagerDirectivePanel({
  game,
  players,
  onCallUp,
  onBattingOrder,
  onUsage,
  onForce,
}: {
  readonly game: GameState;
  readonly players: readonly ManagerPlayerOption[];
  readonly onCallUp: (playerId: PlayerId) => Promise<void>;
  readonly onBattingOrder: (playerId: PlayerId, lineupSlot: number) => Promise<void>;
  readonly onUsage: (playerId: PlayerId, usage: PlayerUsageIntent) => Promise<void>;
  readonly onForce: (directiveId: string) => Promise<void>;
}) {
  const [callUpPlayerId, setCallUpPlayerId] = useState('');
  const [battingPlayerId, setBattingPlayerId] = useState('');
  const [lineupSlot, setLineupSlot] = useState(1);
  const [usagePlayerId, setUsagePlayerId] = useState('');
  const [usage, setUsage] = useState<PlayerUsageIntent>('START');
  const futures = players.filter((player) => player.level === 'FUTURES');
  const activeHitters = players.filter(
    (player) =>
      player.position !== 'PITCHER' && ['REGISTERED', 'KBO_ACTIVE'].includes(player.level),
  );
  const usagePlayers = players.filter((player) =>
    ['REGISTERED', 'KBO_ACTIVE'].includes(player.level),
  );
  const directives = (game.managerDirectives ?? []).filter(
    (directive) =>
      directive.teamId === game.selectedTeamId &&
      directive.season === game.season &&
      directive.week === game.week,
  );
  const relationship = game.managerRelationships?.find(
    (entry) => entry.teamId === game.selectedTeamId,
  );
  const rookieGm = (game.career?.history.length ?? 0) === 0;
  const playerNames = new Map(players.map((player) => [player.playerId, player.name]));

  return (
    <section className="panel">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="panel-kicker">MANAGER MEETING</p>
          <h2 className="mt-1 text-xl font-black">이번 주 타순·기용·콜업 협의</h2>
          <p className="mt-2 text-xs leading-5 text-[#667085]">
            감독은 의견을 받아들이거나 거절합니다. 거절안을 강행하면 그 주에는 적용되지만 감독
            신뢰와 관계가 악화됩니다.
          </p>
          {rookieGm ? (
            <p className="mt-2 text-[10px] font-black text-[#a13d2d]">
              초임 단장 · 아직 감독 장악력이 낮습니다. 신뢰와 명성이 쌓이면 개선됩니다.
            </p>
          ) : null}
        </div>
        <div className="flex gap-2 text-center text-[10px]">
          <RelationshipMetric
            label="감독 신뢰"
            value={game.teams.find((team) => team.id === game.selectedTeamId)?.managerTrust ?? 50}
          />
          <RelationshipMetric label="갈등" value={relationship?.conflictLevel ?? 0} />
          <RelationshipMetric label="강행" value={relationship?.forcedDirectiveCount ?? 0} />
        </div>
      </div>

      <details className="mt-4 rounded-xl border border-[#172238]/10 bg-white/50 px-4 py-3">
        <summary className="cursor-pointer text-sm font-black text-[#667085]">
          이번 주 감독에게 의견 내기 · 선택 업무
        </summary>
        <p className="mt-2 text-[10px] leading-4 text-[#8a92a0]">
          특별히 바꾸고 싶은 선수가 있을 때만 여세요. 아무 의견을 내지 않아도 감독이 기본 운영을
          맡습니다.
        </p>
        <div className="mt-3 grid gap-3 lg:grid-cols-3">
          <DirectiveForm title="2군 콜업 요청" description="감독이 현재 1군 구성을 보고 답합니다.">
            <select
              className="roster-control w-full"
              value={callUpPlayerId}
              onChange={(event) => setCallUpPlayerId(event.target.value)}
            >
              <option value="">2군 선수 선택</option>
              {futures.map((player) => (
                <option key={player.playerId} value={player.playerId}>
                  {player.name} · {positionName(player.position)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="primary-action mt-2 w-full"
              disabled={!callUpPlayerId || hasDirective(directives, 'CALL_UP')}
              onClick={() => void onCallUp(callUpPlayerId as PlayerId)}
            >
              콜업 의견 전달
            </button>
          </DirectiveForm>

          <DirectiveForm
            title="타순 조정 의견"
            description="선택한 야수를 희망 타순에 배치해 달라고 요청합니다."
          >
            <div className="grid grid-cols-[1fr_80px] gap-2">
              <select
                className="roster-control w-full"
                value={battingPlayerId}
                onChange={(event) => setBattingPlayerId(event.target.value)}
              >
                <option value="">야수 선택</option>
                {activeHitters.map((player) => (
                  <option key={player.playerId} value={player.playerId}>
                    {player.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="희망 타순"
                className="roster-control w-full"
                value={lineupSlot}
                onChange={(event) => setLineupSlot(Number(event.target.value))}
              >
                {LINEUP_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}번
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="primary-action mt-2 w-full"
              disabled={!battingPlayerId || hasDirective(directives, 'BATTING_ORDER')}
              onClick={() => void onBattingOrder(battingPlayerId as PlayerId, lineupSlot)}
            >
              타순 의견 전달
            </button>
          </DirectiveForm>

          <DirectiveForm
            title="선수 기용 의견"
            description="선발 기용 또는 이번 주 휴식을 요청합니다."
          >
            <div className="grid grid-cols-[1fr_90px] gap-2">
              <select
                className="roster-control w-full"
                value={usagePlayerId}
                onChange={(event) => setUsagePlayerId(event.target.value)}
              >
                <option value="">선수 선택</option>
                {usagePlayers.map((player) => (
                  <option key={player.playerId} value={player.playerId}>
                    {player.name} · {positionName(player.position)}
                  </option>
                ))}
              </select>
              <select
                aria-label="기용 의견"
                className="roster-control w-full"
                value={usage}
                onChange={(event) => setUsage(event.target.value as PlayerUsageIntent)}
              >
                <option value="START">선발</option>
                <option value="REST">휴식</option>
              </select>
            </div>
            <button
              type="button"
              className="primary-action mt-2 w-full"
              disabled={!usagePlayerId || hasDirective(directives, 'PLAYER_USAGE')}
              onClick={() => void onUsage(usagePlayerId as PlayerId, usage)}
            >
              기용 의견 전달
            </button>
          </DirectiveForm>
        </div>
      </details>

      {directives.length > 0 ? (
        <div className="mt-4 space-y-2 border-t border-[#172238]/10 pt-4">
          {directives.map((directive) => (
            <DirectiveResult
              key={directive.id}
              directive={directive}
              playerName={playerNames.get(directive.playerId) ?? '선수'}
              onForce={onForce}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function DirectiveForm({
  title,
  description,
  children,
}: {
  readonly title: string;
  readonly description: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="rounded-xl bg-[#f7f3ea] p-3">
      <h3 className="text-sm font-black">{title}</h3>
      <p className="mb-3 mt-1 min-h-8 text-[10px] leading-4 text-[#77808f]">{description}</p>
      {children}
    </div>
  );
}

function DirectiveResult({
  directive,
  playerName,
  onForce,
}: {
  readonly directive: ManagerDirective;
  readonly playerName: string;
  readonly onForce: (directiveId: string) => Promise<void>;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#172238]/8 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-[10px] font-black text-[#a13d2d]">
          {directiveTypeName(directive)} · {playerName} · {directiveStatusName(directive)}
        </p>
        <p className="mt-1 text-xs text-[#667085]">{directive.managerResponse}</p>
      </div>
      {directive.status === 'REJECTED' ? (
        <button
          type="button"
          className="secondary-action shrink-0 text-[#a13d2d]"
          onClick={() => void onForce(directive.id)}
        >
          단장 권한으로 강행
        </button>
      ) : null}
    </div>
  );
}

function RelationshipMetric({ label, value }: { readonly label: string; readonly value: number }) {
  return (
    <span className="rounded-lg bg-[#f7f3ea] px-2.5 py-2">
      <strong className="block text-sm">{value}</strong>
      <span className="text-[#77808f]">{label}</span>
    </span>
  );
}

function hasDirective(
  directives: readonly ManagerDirective[],
  type: ManagerDirective['type'],
): boolean {
  return directives.some((directive) => directive.type === type);
}

function directiveTypeName(directive: ManagerDirective): string {
  if (directive.type === 'CALL_UP') return '콜업';
  if (directive.type === 'BATTING_ORDER') return `${directive.requestedLineupSlot}번 타순`;
  return directive.requestedUsage === 'REST' ? '휴식 기용' : '선발 기용';
}

function directiveStatusName(directive: ManagerDirective): string {
  return { ACCEPTED: '감독 수용', REJECTED: '감독 거절', FORCED: '단장 강행' }[directive.status];
}

function positionName(position: PlayerPosition): string {
  return { PITCHER: '투수', CATCHER: '포수', INFIELDER: '내야', OUTFIELDER: '외야' }[position];
}
