import type { GameGeneratedReport, GameState, WeeklyOfficeEvent } from '@fo144/domain';
import { scoutForeignPlayerMarket } from './foreign-market';
import { createPostingCase } from './posting-market';
import { replaceGeneratedStaff } from './staff-market';
import { createIncomingTradeProposal } from './trade-market';

export function resolveWeeklyOfficeEvent(
  state: GameState,
  eventId: string,
  optionId: string,
): GameState {
  const event = state.weeklyEvents?.find((entry) => entry.id === eventId);
  if (!event || event.teamId !== state.selectedTeamId) {
    throw new Error('우리 구단의 이번 주 안건을 찾을 수 없습니다.');
  }
  if (event.status !== 'OPEN') throw new Error('이미 결정한 주간 안건입니다.');
  if (event.season !== state.season || event.week !== state.week) {
    throw new Error('현재 주차의 안건만 결정할 수 있습니다.');
  }
  const option = event.options.find((entry) => entry.id === optionId);
  if (!option) throw new Error('선택할 수 없는 대응안입니다.');

  const resolvedEvent: WeeklyOfficeEvent = {
    ...event,
    status: 'RESOLVED',
    selectedOptionId: option.id,
    resolution: option.resolution,
    resolvedDate: state.currentDate,
  };
  let next: GameState = {
    ...state,
    teams: state.teams.map((team) =>
      team.id === state.selectedTeamId
        ? {
            ...team,
            fanTrust: clamp(team.fanTrust + (option.effects.fanTrust ?? 0)),
            managerTrust: clamp(team.managerTrust + (option.effects.managerTrust ?? 0)),
            developmentFocus: clamp(team.developmentFocus + (option.effects.developmentFocus ?? 0)),
            medicalReadiness: clamp(team.medicalReadiness + (option.effects.medicalReadiness ?? 0)),
          }
        : team,
    ),
    career: state.career
      ? {
          ...state.career,
          ownerConfidence: clamp(
            state.career.ownerConfidence + (option.effects.ownerConfidence ?? 0),
          ),
        }
      : undefined,
    weeklyEvents: state.weeklyEvents?.map((entry) =>
      entry.id === eventId ? resolvedEvent : entry,
    ),
    reports: [
      {
        id: `weekly-event-resolution:${event.id}`,
        category: 'ROSTER',
        severity: option.followUp ? 'ACTION' : 'INFO',
        title: `${event.title} · 결정 완료`,
        body: option.resolution,
        gameGenerated: true,
      } satisfies GameGeneratedReport,
      ...state.reports,
    ].slice(0, 6),
    updatedAt: `${state.currentDate}T00:00:00.000Z`,
  };

  if (option.followUp === 'AMATEUR_LIVE_SCOUT') {
    next.amateurScoutingBonus = Math.min(15, (state.amateurScoutingBonus ?? 0) + 5);
  }
  if (option.followUp === 'COACH_REVIEW') {
    next = replaceGeneratedStaff(next, ['DEVELOPMENT_COACH'], 'IN_SEASON_REVIEW');
  }

  if (option.followUp === 'FOREIGN_REPLACEMENT_SCOUT' || option.followUp === 'TEMP_FOREIGN_SCOUT') {
    const targetContract = state.playerContracts?.find(
      (contract) => contract.playerId === event.targetPlayerId && contract.kind !== 'DOMESTIC',
    );
    const preferredPosition = state.truePlayerRatings?.find(
      (rating) => rating.playerId === event.targetPlayerId,
    )?.position;
    next = scoutForeignPlayerMarket(
      next,
      targetContract?.kind === 'ASIAN_QUOTA' ? 'ASIAN_QUOTA' : 'STANDARD_FOREIGN',
      preferredPosition,
      option.followUp === 'TEMP_FOREIGN_SCOUT' && event.targetPlayerId
        ? { replacementForPlayerId: event.targetPlayerId, temporaryWeeks: 6 }
        : {},
    );
  } else if (option.followUp === 'TRADE_TALKS' && event.relatedTeamId) {
    next = createIncomingTradeProposal(next, event.relatedTeamId);
  } else if (option.followUp === 'POSTING_MEETING' && event.targetPlayerId) {
    next = createPostingCase(next, event.targetPlayerId);
  }
  return next;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(100, value));
}
