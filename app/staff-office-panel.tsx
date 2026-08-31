'use client';

import type { GameState, GeneratedStaffRole } from '@fo144/domain';

export default function StaffOfficePanel({ game }: { readonly game: GameState }) {
  const appointments = (game.staffAppointments ?? []).filter(
    (appointment) => appointment.teamId === game.selectedTeamId && appointment.status === 'ACTIVE',
  );
  return (
    <section className="panel">
      <p className="panel-kicker">FIELD STAFF</p>
      <h2 className="mt-1 text-xl font-black">감독·코치 인사</h2>
      {appointments.length > 0 ? (
        <div className="mt-4 space-y-2">
          {appointments.map((appointment) => (
            <div
              key={appointment.id}
              className="flex items-center justify-between gap-3 rounded-xl bg-[#f7f3ea] px-3 py-3"
            >
              <div>
                <strong className="text-sm">{appointment.displayName}</strong>
                <p className="mt-1 text-[10px] text-[#77808f]">
                  {staffRoleName(appointment.role)} · {appointment.startSeason}시즌 선임
                </p>
              </div>
              <span className="source-badge">게임 생성</span>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs leading-5 text-[#667085]">
          현재는 시작 스냅샷의 공식 감독·코치 체제를 유지 중입니다. 시즌 중 인사 검토나
          스토브리그에서 교체할 수 있습니다.
        </p>
      )}
    </section>
  );
}

function staffRoleName(role: GeneratedStaffRole): string {
  return {
    MANAGER: '감독',
    PITCHING_COACH: '투수코치',
    HITTING_COACH: '타격코치',
    DEVELOPMENT_COACH: '육성코치',
  }[role];
}
