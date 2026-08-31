'use client';

import type {
  KboSeasonRules,
  OrganizationLevel,
  PlayerAvailability,
  PlayerId,
  PlayerPosition,
  RatingRange,
} from '@fo144/domain';
import { useState } from 'react';

export interface RosterManagementPlayer {
  readonly playerId: PlayerId;
  readonly name: string;
  readonly position: PlayerPosition;
  readonly level: OrganizationLevel;
  readonly availability: PlayerAvailability;
  readonly fatigue: number;
  readonly overallRange?: RatingRange;
}

type RosterGroup = 'FIRST_TEAM' | 'FUTURES' | 'REHAB' | 'POOL';

const GROUPS: readonly { readonly id: RosterGroup; readonly label: string }[] = [
  { id: 'FIRST_TEAM', label: '1군' },
  { id: 'FUTURES', label: '2군' },
  { id: 'REHAB', label: '재활군' },
  { id: 'POOL', label: '등록 풀' },
];

export default function RosterManagementPanel({
  players,
  rules,
  onMoveToFutures,
  onRequestCallUp,
  onApproveReturn,
}: {
  readonly players: readonly RosterManagementPlayer[];
  readonly rules: KboSeasonRules;
  readonly onMoveToFutures: (playerId: PlayerId) => Promise<void>;
  readonly onRequestCallUp: (playerId: PlayerId) => Promise<void>;
  readonly onApproveReturn: (playerId: PlayerId) => Promise<void>;
}) {
  const [group, setGroup] = useState<RosterGroup>('FIRST_TEAM');
  const grouped = groupPlayers(players);
  const visible = grouped[group];
  return (
    <section className="panel mt-4" aria-label="1군 2군 재활군 관리">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="panel-kicker">ROSTER CONTROL</p>
          <h2 className="mt-1 text-2xl font-black">1군·2군·재활군 관리</h2>
          <p className="mt-2 max-w-3xl text-xs leading-5 text-[#667085]">
            2군 배치와 1군 말소는 단장이 결정합니다. 2군 콜업은 감독에게 의견을 요청하고, 거절되면
            감독실 협의에서 강행할 수 있습니다. 부상 선수는 자동으로 재활군에 분류됩니다.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
          <RosterLimit
            label="1군 등록"
            value={grouped.FIRST_TEAM.length}
            limit={rules.roster.activeRosterLimit}
          />
          <RosterLimit
            label="당일 출장"
            value={Math.min(grouped.FIRST_TEAM.length, rules.roster.gameEligibleLimit)}
            limit={rules.roster.gameEligibleLimit}
          />
          <RosterLimit
            label="보유 정원"
            value={players.length}
            limit={rules.roster.organizationPlayerLimit}
          />
        </div>
      </div>

      <div className="mt-5 grid grid-cols-4 gap-2 border-b border-[#172238]/10 pb-3">
        {GROUPS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={group === entry.id}
            className={`roster-tab ${group === entry.id ? 'roster-tab-active' : ''}`}
            onClick={() => setGroup(entry.id)}
          >
            {entry.label} {grouped[entry.id].length}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((player) => (
          <RosterRow
            key={player.playerId}
            player={player}
            group={group}
            onMoveToFutures={onMoveToFutures}
            onRequestCallUp={onRequestCallUp}
            onApproveReturn={onApproveReturn}
          />
        ))}
      </div>
      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#77808f]">{emptyGroupMessage(group)}</p>
      ) : null}
      <p className="mt-4 text-[10px] leading-4 text-[#8a92a0]">
        2026 공식 기준: 보유 68명, 1군 등록 29명, 당일 출장 28명. 최초 1군·2군 분류는 공식 개막
        엔트리가 아닌 게임 생성 시뮬레이션 상태입니다.
      </p>
    </section>
  );
}

function RosterRow({
  player,
  group,
  onMoveToFutures,
  onRequestCallUp,
  onApproveReturn,
}: {
  readonly player: RosterManagementPlayer;
  readonly group: RosterGroup;
  readonly onMoveToFutures: (playerId: PlayerId) => Promise<void>;
  readonly onRequestCallUp: (playerId: PlayerId) => Promise<void>;
  readonly onApproveReturn: (playerId: PlayerId) => Promise<void>;
}) {
  return (
    <article className="flex items-center justify-between gap-3 rounded-xl bg-[#f7f3ea] px-3 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <strong className="truncate text-sm">{player.name}</strong>
          <span className="text-[9px] font-bold text-[#77808f]">
            {positionName(player.position)}
          </span>
        </div>
        <p className="mt-1 text-[10px] text-[#667085]">
          우리 평가{' '}
          {player.overallRange
            ? `${player.overallRange.low}–${player.overallRange.high}`
            : '확인 중'}
          {' · '}피로 {player.fatigue} · {availabilityName(player.availability)}
        </p>
      </div>
      {group === 'FIRST_TEAM' ? (
        <button
          type="button"
          className="secondary-action shrink-0"
          onClick={() => void onMoveToFutures(player.playerId)}
        >
          2군 이동
        </button>
      ) : null}
      {group === 'FUTURES' ? (
        <button
          type="button"
          className="primary-action shrink-0"
          onClick={() => void onRequestCallUp(player.playerId)}
        >
          콜업 요청
        </button>
      ) : null}
      {group === 'REHAB' && player.availability === 'REHAB' ? (
        <button
          type="button"
          className="primary-action shrink-0"
          onClick={() => void onApproveReturn(player.playerId)}
        >
          복귀 승인
        </button>
      ) : null}
      {group === 'POOL' ? (
        <button
          type="button"
          className="secondary-action shrink-0"
          onClick={() => void onMoveToFutures(player.playerId)}
        >
          2군 배치
        </button>
      ) : null}
    </article>
  );
}

function groupPlayers(
  players: readonly RosterManagementPlayer[],
): Readonly<Record<RosterGroup, RosterManagementPlayer[]>> {
  const groups: Record<RosterGroup, RosterManagementPlayer[]> = {
    FIRST_TEAM: [],
    FUTURES: [],
    REHAB: [],
    POOL: [],
  };
  for (const player of players) {
    if (player.level === 'REHAB' || ['INJURED', 'REHAB'].includes(player.availability)) {
      groups.REHAB.push(player);
    } else if (player.level === 'KBO_ACTIVE') {
      groups.FIRST_TEAM.push(player);
    } else if (player.level === 'FUTURES' || player.level === 'DEVELOPMENT') {
      groups.FUTURES.push(player);
    } else if (!['OVERSEAS', 'MILITARY', 'FREE_AGENT'].includes(player.level)) {
      groups.POOL.push(player);
    }
  }
  for (const group of Object.values(groups)) {
    group.sort(
      (a, b) =>
        positionName(a.position).localeCompare(positionName(b.position), 'ko-KR') ||
        a.name.localeCompare(b.name, 'ko-KR'),
    );
  }
  return groups;
}

function RosterLimit({
  label,
  value,
  limit,
}: {
  readonly label: string;
  readonly value: number;
  readonly limit: number;
}) {
  return (
    <span className="rounded-lg bg-[#f7f3ea] px-3 py-2">
      <strong className="block text-sm">
        {value}/{limit}
      </strong>
      <span className="text-[#77808f]">{label}</span>
    </span>
  );
}

function emptyGroupMessage(group: RosterGroup): string {
  return {
    FIRST_TEAM: '아직 1군 등록 선수가 없습니다. 등록 풀 선수를 2군에 배치한 뒤 콜업을 요청하세요.',
    FUTURES: '현재 2군 선수가 없습니다.',
    REHAB: '현재 재활군 선수가 없습니다.',
    POOL: '분류를 기다리는 선수가 없습니다.',
  }[group];
}

function positionName(position: PlayerPosition): string {
  return { PITCHER: '투수', CATCHER: '포수', INFIELDER: '내야', OUTFIELDER: '외야' }[position];
}

function availabilityName(availability: PlayerAvailability): string {
  return { AVAILABLE: '출전 가능', DAY_TO_DAY: '당일 판단', INJURED: '부상', REHAB: '재활' }[
    availability
  ];
}
