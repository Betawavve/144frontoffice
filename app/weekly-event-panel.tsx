'use client';

import type { WeeklyOfficeEvent } from '@fo144/domain';

export default function WeeklyEventPanel({
  event,
  targetPlayerName,
  relatedTeamName,
  onResolve,
}: {
  readonly event: WeeklyOfficeEvent;
  readonly targetPlayerName?: string;
  readonly relatedTeamName?: string;
  readonly onResolve: (eventId: string, optionId: string) => Promise<void>;
}) {
  return (
    <section className="panel border-[#a13d2d]/25" aria-label="이번 주 단장실 핵심 안건">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="panel-kicker">WEEKLY FRONT OFFICE EVENT</p>
          <h2 className="mt-1 text-xl font-black">{event.title}</h2>
        </div>
        <span className="source-badge shrink-0">{urgencyName(event.urgency)}</span>
      </div>
      {targetPlayerName || relatedTeamName ? (
        <p className="mt-3 text-[10px] font-black tracking-[0.08em] text-[#a13d2d]">
          {targetPlayerName ? `대상 선수 · ${targetPlayerName}` : null}
          {targetPlayerName && relatedTeamName ? ' / ' : null}
          {relatedTeamName ? `연락 구단 · ${relatedTeamName}` : null}
        </p>
      ) : null}
      <p className="mt-3 text-sm leading-6 text-[#526077]">{event.body}</p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {event.options.map((option) => (
          <button
            key={option.id}
            type="button"
            className="decision-card text-left"
            onClick={() => void onResolve(event.id, option.id)}
          >
            <strong>{option.label}</strong>
            <span>{option.description}</span>
            {option.followUp ? (
              <small className="mt-2 block text-[9px] font-black tracking-[0.08em] text-[#a13d2d]">
                후속 업무 연결 · {followUpName(option.followUp)}
              </small>
            ) : null}
          </button>
        ))}
      </div>
      <p className="mt-4 text-[10px] leading-4 text-[#8a92a0]">
        이 사건과 결과는 실제 인물에 대한 사실이 아니라 현재 세이브에서만 발생한 게임 생성
        시뮬레이션입니다. 결정을 내려야 다음 주로 진행됩니다.
      </p>
    </section>
  );
}

function urgencyName(urgency: WeeklyOfficeEvent['urgency']): string {
  return { NORMAL: '일반 안건', IMPORTANT: '중요 결정', STOP: '자동 일시정지' }[urgency];
}

function followUpName(followUp: NonNullable<WeeklyOfficeEvent['options'][number]['followUp']>) {
  return {
    FOREIGN_REPLACEMENT_SCOUT: '외국인 교체 후보',
    TEMP_FOREIGN_SCOUT: '6주 임시 대체 후보',
    TRADE_TALKS: '트레이드 협상',
    AMATEUR_LIVE_SCOUT: '아마추어 스카우팅',
    POSTING_MEETING: '포스팅 면담',
    EXTENSION_TALKS: '장기계약 협상',
    COACH_REVIEW: '코칭스태프 인사',
    CALL_UP_MEETING: '감독 콜업 협의',
  }[followUp];
}
