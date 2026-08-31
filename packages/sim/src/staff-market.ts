import type {
  GameGeneratedReport,
  GameState,
  GeneratedStaffAppointment,
  GeneratedStaffRole,
} from '@fo144/domain';

const FAMILY_NAMES = ['한', '문', '백', '서', '노', '진', '유', '남'] as const;
const GIVEN_NAMES = ['성민', '재훈', '태호', '준석', '동현', '상우', '민철', '영호'] as const;

export function replaceGeneratedStaff(
  state: GameState,
  roles: readonly GeneratedStaffRole[],
  reason: GeneratedStaffAppointment['reason'],
): GameState {
  if (roles.length === 0) return state;
  const roleSet = new Set(roles);
  const existing = state.staffAppointments ?? [];
  const appointments: GeneratedStaffAppointment[] = existing.map((appointment) =>
    appointment.teamId === state.selectedTeamId &&
    appointment.status === 'ACTIVE' &&
    roleSet.has(appointment.role)
      ? { ...appointment, status: 'REPLACED' as const, endSeason: state.season }
      : appointment,
  );
  for (const [index, role] of roles.entries()) {
    const ordinal =
      existing.filter(
        (appointment) => appointment.teamId === state.selectedTeamId && appointment.role === role,
      ).length + 1;
    appointments.push({
      id: `staff-appointment:${state.season}:${state.week}:${state.selectedTeamId}:${role}:${ordinal}`,
      teamId: state.selectedTeamId,
      displayName: generatedStaffName(state.season, state.week, index + ordinal),
      role,
      startSeason: reason === 'OFFSEASON_CHANGE' ? state.season + 1 : state.season,
      status: 'ACTIVE',
      reason,
      sourceStatus: 'GAME_GENERATED',
      gameGenerated: true,
    });
  }
  return {
    ...state,
    staffAppointments: appointments,
    reports: [
      {
        id: `staff-replacement:${state.season}:${state.week}:${roles.join('-')}`,
        category: 'ROSTER',
        severity: 'ACTION',
        title: roles.includes('MANAGER') ? '신임 감독 선임 완료' : '코칭스태프 인사 완료',
        body: `${roles.map(staffRoleName).join('·')} 인사를 게임 생성 스태프로 확정했습니다. 실제 인물 평가나 실제 인사와 무관합니다.`,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
  };
}

function generatedStaffName(season: number, week: number, ordinal: number): string {
  const family = FAMILY_NAMES[(season + week + ordinal) % FAMILY_NAMES.length];
  const given = GIVEN_NAMES[(season * 3 + week + ordinal * 2) % GIVEN_NAMES.length];
  return `${family}${given}`;
}

function staffRoleName(role: GeneratedStaffRole): string {
  return {
    MANAGER: '감독',
    PITCHING_COACH: '투수코치',
    HITTING_COACH: '타격코치',
    DEVELOPMENT_COACH: '육성코치',
  }[role];
}
