'use client';

import { enableCloudProtection, syncCloudSave } from '@fo144/cloud';
import {
  createBuildIdentity,
  type ForeignScoutCandidate,
  type GameState,
  type GmJobOffer,
  type KboFreeAgentReferenceSnapshot,
  type KboSalaryReferenceSnapshot,
  type KboSeasonRules,
  type LeagueSnapshot,
  type ManagerDirective,
  type OrganizationLevel,
  type PeopleBlurbsSnapshot,
  type PeopleSnapshot,
  type PlayerContract,
  type PlayerContractProfile,
  type PlayerContractProfileOverride,
  type PlayerHealthState,
  type PlayerId,
  type PlayerMarketScenarioSnapshot,
  type PlayerPosition,
  type PlayerScoutingReport,
  type PlayerSeasonStat,
  type PlayerSimulationSeed,
  type PlayerUsageIntent,
  type RegisteredPerson,
  type SeasonNarrativeChoice,
  type SpringCampPlan,
  type StaffPlan,
  type TeamId,
  WEEKLY_ACTIONS,
  type WeeklyActionId,
  type WeeklyOfficeEvent,
} from '@fo144/domain';
import { rulesForSeason } from '@fo144/rules';
import {
  createSaveEnvelope,
  LocalSaveRepository,
  parseSaveFile,
  serializeSaveEnvelope,
} from '@fo144/save';
import {
  acceptAllDomesticRenewalDemands,
  acceptFreeAgentCounterOffer,
  acceptGmJobOffer,
  acceptTradeProposal,
  advanceAmateurDraftPick,
  advanceOffseasonStage,
  advancePostingMarket,
  advanceWeek,
  approvePlayerReturn,
  assignPlayerToLevel,
  autoCompleteAmateurDraft,
  chooseSpringCampPlan,
  chooseStaffPlan,
  createNewGameFromStoveLeague,
  decidePostingCase,
  declineFreeAgentCounterOffer,
  ensureRegisteredPlayers,
  forceManagerDirective,
  nextSeasonNarrativeCheckpoint,
  type PostingDecision,
  rejectTradeProposal,
  releaseDomesticPlayer,
  releaseForeignPlayer,
  requestBattingOrderOpinion,
  requestCallUp,
  requestPlayerUsageOpinion,
  resolveSeasonNarrative,
  resolveWeeklyOfficeEvent,
  scoutForeignPlayerMarket,
  selectAmateurProspect,
  selectSponsorOffer,
  startNextSeason,
  submitDomesticRenewalOffer,
  submitForeignRenewalOffer,
  submitFreeAgentOffer,
  submitScoutedForeignOffer,
  submitTradeProposal,
} from '@fo144/sim';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import contractProfileOverridesJson from '@/data/game/player-contract-profile-overrides.json';
import marketScenariosJson from '@/data/game/player-market-scenarios.json';
import freeAgentReferenceJson from '@/data/snapshots/kbo-2026-season-start/fa-2026.json';
import salaryReferenceJson from '@/data/snapshots/kbo-2026-season-start/salaries.json';
import FinancePanel from './finance-panel';
import ForeignContractHub from './foreign-contract-hub';
import FuturesLeaguePanel from './futures-league-panel';
import LeagueRecordsPanel from './league-records-panel';
import ManagerDirectivePanel, { type ManagerPlayerOption } from './manager-directive-panel';
import MarketHub from './market-hub';
import RosterManagementPanel, { type RosterManagementPlayer } from './roster-management-panel';
import SeasonNarrativePanel from './season-narrative-panel';
import StaffOfficePanel from './staff-office-panel';
import StoveLeagueHub from './stove-league-hub';
import WeeklyEventPanel from './weekly-event-panel';

const build = createBuildIdentity('0.18.0');
const repository = new LocalSaveRepository();
const salaryReference = salaryReferenceJson as unknown as KboSalaryReferenceSnapshot;
const freeAgentReference = freeAgentReferenceJson as unknown as KboFreeAgentReferenceSnapshot;
const marketScenarios = marketScenariosJson as unknown as PlayerMarketScenarioSnapshot;

interface GameClientProps {
  readonly snapshot: LeagueSnapshot;
  readonly peopleSnapshot: PeopleSnapshot;
  readonly blurbsSnapshot: PeopleBlurbsSnapshot;
  readonly baseRules: KboSeasonRules;
}

type RosterTab = 'PLAYERS' | 'STAFF';
type PositionFilter = 'ALL' | PlayerPosition;
type GameView = 'HOME' | 'LEAGUE' | 'ROSTER' | 'MARKET' | 'FINANCE' | 'STOVE';

const GAME_VIEWS: readonly {
  readonly id: GameView;
  readonly label: string;
  readonly description: string;
}[] = [
  { id: 'HOME', label: '구단 홈', description: '주간 보고·경기 진행' },
  { id: 'LEAGUE', label: '리그 기록실', description: '순위·타격·투수 기록' },
  { id: 'ROSTER', label: '선수단', description: '1군·2군·재활·기용' },
  { id: 'MARKET', label: '트레이드·계약', description: '거래·연장·외국인' },
  { id: 'FINANCE', label: '재정·구단', description: '예산·스태프·단장직' },
  { id: 'STOVE', label: '스토브리그', description: '재계약·FA·캠프' },
] as const;

export default function GameClient({
  snapshot,
  peopleSnapshot,
  blurbsSnapshot,
  baseRules,
}: GameClientProps) {
  const gamePeopleSnapshot = useMemo(
    () => withSupplementalFaPeople(peopleSnapshot, freeAgentReference),
    [peopleSnapshot],
  );
  const [game, setGame] = useState<GameState>();
  const [gameView, setGameView] = useState<GameView>('HOME');
  const [selectedTeamId, setSelectedTeamId] = useState<TeamId>(snapshot.teams[0].id);
  const [selectedAction, setSelectedAction] = useState<WeeklyActionId>('ALIGN');
  const [saveStatus, setSaveStatus] = useState('저장 확인 중');
  const [cloudStatus, setCloudStatus] = useState('로컬 전용');
  const [error, setError] = useState<string>();
  const [rosterTab, setRosterTab] = useState<RosterTab>('PLAYERS');
  const [positionFilter, setPositionFilter] = useState<PositionFilter>('ALL');
  const [rosterQuery, setRosterQuery] = useState('');
  const [rosterVisible, setRosterVisible] = useState(12);
  const importInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    repository
      .load()
      .then((envelope) => {
        if (!active) return;
        if (envelope) {
          const activeRules = rulesForSeason(baseRules, envelope.payload.season);
          setGame(
            ensureRegisteredPlayers(
              envelope.payload,
              playerSeedsForLeague(gamePeopleSnapshot, freeAgentReference),
              activeRules,
              freeAgentReference,
              marketScenarios,
            ),
          );
          setGameView(envelope.payload.seasonPhase === 'OFFSEASON' ? 'STOVE' : 'HOME');
          setSaveStatus('이 기기에 저장됨');
          setCloudStatus(
            envelope.payload.cloudToken
              ? `클라우드 r${envelope.payload.cloudRevision ?? 0}`
              : '로컬 전용',
          );
        } else {
          setSaveStatus('새 게임 준비 완료');
        }
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setSaveStatus('로컬 저장 사용 불가');
        setError(
          loadError instanceof Error ? loadError.message : '저장 데이터를 확인하지 못했습니다.',
        );
      });
    return () => {
      active = false;
    };
  }, [baseRules, gamePeopleSnapshot]);

  const standings = useMemo(() => (game ? rankTeams(game) : []), [game]);
  const selectedTeam = game?.teams.find((team) => team.id === game.selectedTeamId);
  const selectedRank = standings.findIndex((team) => team.id === game?.selectedTeamId) + 1;
  const selectedGames = game?.lastWeekGames.filter(
    (fixture) =>
      fixture.homeTeamId === game.selectedTeamId || fixture.awayTeamId === game.selectedTeamId,
  );
  const blurbByPersonId = useMemo(
    () => new Map(blurbsSnapshot.entries.map((entry) => [entry.personId, entry.baseTagline])),
    [blurbsSnapshot],
  );
  const selectedOrganization = useMemo(
    () =>
      game
        ? gamePeopleSnapshot.teams.find((team) => team.teamId === game.selectedTeamId)
        : undefined,
    [game, gamePeopleSnapshot],
  );
  const assignmentByPlayerId = useMemo(
    () =>
      new Map(
        game?.organizationAssignments?.map((assignment) => [assignment.playerId, assignment]),
      ),
    [game],
  );
  const healthByPlayerId = useMemo(
    () => new Map(game?.playerHealth?.map((health) => [health.playerId, health])),
    [game],
  );
  const scoutingByPlayerId = useMemo(
    () => new Map(game?.scoutingReports?.map((report) => [report.playerId, report])),
    [game],
  );
  const contractProfileByPlayerId = useMemo(
    () => new Map(game?.playerContractProfiles?.map((profile) => [profile.playerId, profile])),
    [game],
  );
  const activeContractByPlayerId = useMemo(() => {
    const map = new Map<PlayerId, PlayerContract>();
    for (const contract of game?.playerContracts ?? []) {
      if (contract.status === 'ACTIVE') map.set(contract.playerId, contract);
    }
    return map;
  }, [game]);
  const managerPlayerOptions = useMemo<ManagerPlayerOption[]>(() => {
    if (!game) return [];
    const officialPlayers = gamePeopleSnapshot.teams.flatMap((organization) =>
      organization.people.flatMap((person) =>
        person.kind === 'PLAYER' &&
        isPlayerPosition(person.role) &&
        assignmentByPlayerId.get(person.id as unknown as PlayerId)?.teamId === game.selectedTeamId
          ? [
              {
                playerId: person.id as unknown as PlayerId,
                name: person.displayName,
                position: person.role,
                level:
                  assignmentByPlayerId.get(person.id as unknown as PlayerId)?.level ?? 'REGISTERED',
              },
            ]
          : [],
      ),
    );
    const generatedPlayers = (game.generatedPlayers ?? [])
      .filter((player) => assignmentByPlayerId.get(player.playerId)?.teamId === game.selectedTeamId)
      .map((player) => ({
        playerId: player.playerId,
        name: player.displayName,
        position: player.position,
        level: assignmentByPlayerId.get(player.playerId)?.level ?? ('REGISTERED' as const),
      }));
    return [...officialPlayers, ...generatedPlayers];
  }, [assignmentByPlayerId, game, gamePeopleSnapshot]);
  const rosterManagementPlayers = useMemo<RosterManagementPlayer[]>(
    () =>
      managerPlayerOptions.map((player) => {
        const health = healthByPlayerId.get(player.playerId);
        return {
          ...player,
          availability: health?.availability ?? 'AVAILABLE',
          fatigue: health?.fatigue ?? 0,
          overallRange: scoutingByPlayerId.get(player.playerId)?.overallRange,
        };
      }),
    [healthByPlayerId, managerPlayerOptions, scoutingByPlayerId],
  );
  const selectedPlayerHealth = useMemo(
    () => game?.playerHealth?.filter((health) => health.teamId === game.selectedTeamId) ?? [],
    [game],
  );
  const unavailablePlayers = selectedPlayerHealth.filter(
    (health) => health.availability !== 'AVAILABLE',
  ).length;
  const currentWeeklyEvent = game?.weeklyEvents?.find(
    (event) =>
      event.teamId === game.selectedTeamId &&
      event.season === game.season &&
      event.week === game.week &&
      event.status === 'OPEN',
  );
  const narrativeCheckpoint = game ? nextSeasonNarrativeCheckpoint(game) : undefined;
  const recommendedAction = game ? recommendedWeeklyAction(game) : WEEKLY_ACTIONS[3];
  const rosterPeople = useMemo(() => {
    if (!selectedOrganization) return [];
    const normalizedQuery = rosterQuery.trim().toLocaleLowerCase('ko-KR');
    const generatedPeople: RegisteredPerson[] = (game?.generatedPlayers ?? [])
      .filter(
        (player) =>
          assignmentByPlayerId.get(player.playerId)?.teamId === selectedOrganization.teamId,
      )
      .map((player, index) => ({
        id: player.playerId as unknown as RegisteredPerson['id'],
        teamId: selectedOrganization.teamId,
        kind: 'PLAYER',
        displayName: player.displayName,
        role: player.position,
        tags:
          player.foreignCategory === 'STANDARD_FOREIGN'
            ? ['FOREIGN_PLAYER']
            : player.foreignCategory === 'ASIAN_QUOTA'
              ? ['ASIAN_QUOTA']
              : [],
        sourceStatus: 'GAME_GENERATED',
        identityResolution: 'SOURCE_POSITIONAL_PROVISIONAL',
        sourceLocator: { sheet: 'GAME_GENERATED', row: index + 1, column: 1 },
      }));
    const officialPeople = gamePeopleSnapshot.teams.flatMap((organization) =>
      organization.people.filter((person) =>
        person.kind === 'PLAYER'
          ? assignmentByPlayerId.get(person.id as unknown as PlayerId)?.teamId ===
            selectedOrganization.teamId
          : organization.teamId === selectedOrganization.teamId,
      ),
    );
    return [...officialPeople, ...generatedPeople].filter((person) => {
      if (
        person.kind === 'PLAYER' &&
        assignmentByPlayerId.get(person.id as unknown as PlayerId)?.teamId !==
          selectedOrganization.teamId
      ) {
        return false;
      }
      if (rosterTab === 'PLAYERS' && person.kind !== 'PLAYER') return false;
      if (rosterTab === 'STAFF' && person.kind !== 'STAFF') return false;
      if (positionFilter !== 'ALL' && person.role !== positionFilter) return false;
      return (
        normalizedQuery.length === 0 ||
        person.displayName.toLocaleLowerCase('ko-KR').includes(normalizedQuery)
      );
    });
  }, [
    assignmentByPlayerId,
    game?.generatedPlayers,
    gamePeopleSnapshot,
    positionFilter,
    rosterQuery,
    rosterTab,
    selectedOrganization,
  ]);

  async function persist(
    nextGame: GameState,
    successMessage: string,
  ): Promise<GameState | undefined> {
    setSaveStatus('저장 중');
    setError(undefined);
    try {
      const envelope = await createSaveEnvelope(nextGame);
      await repository.save(envelope);
      setSaveStatus(successMessage);
      if (!nextGame.cloudToken) return nextGame;
      try {
        setCloudStatus('클라우드 동기화 중');
        const syncedGame = await syncCloudSave(nextGame);
        await repository.save(await createSaveEnvelope(syncedGame));
        setCloudStatus(`클라우드 r${syncedGame.cloudRevision}`);
        return syncedGame;
      } catch (cloudError) {
        setCloudStatus('클라우드 지연 · 로컬 안전');
        setError(
          cloudError instanceof Error ? cloudError.message : '클라우드 동기화가 지연됐습니다.',
        );
        return nextGame;
      }
    } catch (saveError) {
      setSaveStatus('저장 실패');
      setError(saveError instanceof Error ? saveError.message : '로컬 저장에 실패했습니다.');
      return undefined;
    }
  }

  async function startGame() {
    const nextGame = createNewGameFromStoveLeague(
      snapshot,
      selectedTeamId,
      crypto.randomUUID(),
      crypto.randomUUID(),
      build.version,
      playerSeedsForLeague(gamePeopleSnapshot, freeAgentReference),
      baseRules,
      salaryReference,
      freeAgentReference,
      marketScenarios,
    );
    const persisted = await persist(nextGame, '첫 세이브 완료');
    if (persisted) {
      setGame(persisted);
      setGameView('STOVE');
    }
  }

  async function changePlayerLevel(playerId: PlayerId, level: OrganizationLevel) {
    if (!game) return;
    setError(undefined);
    try {
      const nextGame = assignPlayerToLevel(game, playerId, level);
      if (nextGame === game) return;
      const persisted = await persist(nextGame, '선수단 변경 자동저장 완료');
      if (persisted) setGame(persisted);
    } catch (rosterError) {
      setError(
        rosterError instanceof Error ? rosterError.message : '선수단 분류를 변경하지 못했습니다.',
      );
    }
  }

  async function playNextWeek(action: WeeklyActionId = selectedAction) {
    if (!game) return;
    setError(undefined);
    try {
      const activeRules = game.seasonRules ?? rulesForSeason(baseRules, game.season);
      const nextGame = advanceWeek(game, action, activeRules);
      const persisted = await persist(nextGame, '주간 자동저장 완료');
      if (persisted) {
        setGame(persisted);
        setSelectedAction('ALIGN');
        if (persisted.seasonPhase === 'OFFSEASON') setGameView('STOVE');
      }
    } catch (simulationError) {
      setError(
        simulationError instanceof Error
          ? simulationError.message
          : '감독이 이번 주 경기 명단을 구성하지 못했습니다.',
      );
    }
  }

  async function approveReturn(playerId: PlayerId) {
    if (!game) return;
    const nextGame = approvePlayerReturn(game, playerId);
    const persisted = await persist(nextGame, '복귀 승인 자동저장 완료');
    if (persisted) setGame(persisted);
  }

  async function renewForeignPlayer(playerId: PlayerId, annualSalaryMillionsKrw: number) {
    if (!game) return;
    setError(undefined);
    try {
      const nextGame = submitForeignRenewalOffer(game, playerId, annualSalaryMillionsKrw);
      const persisted = await persist(nextGame, '외국인 재계약 협상 자동저장 완료');
      if (persisted) setGame(persisted);
    } catch (contractError) {
      setError(
        contractError instanceof Error ? contractError.message : '재계약 협상에 실패했습니다.',
      );
    }
  }

  async function releaseForeign(playerId: PlayerId) {
    if (!game) return;
    setError(undefined);
    try {
      const nextGame = releaseForeignPlayer(game, playerId);
      const persisted = await persist(nextGame, '외국인 선수 보류 해제 자동저장 완료');
      if (persisted) setGame(persisted);
    } catch (contractError) {
      setError(
        contractError instanceof Error ? contractError.message : '선수와 결별하지 못했습니다.',
      );
    }
  }

  async function scoutForeign(category: ForeignScoutCandidate['category']) {
    if (!game) return;
    setError(undefined);
    try {
      const nextGame = scoutForeignPlayerMarket(game, category);
      const persisted = await persist(nextGame, '외국인 시장 스카우팅 자동저장 완료');
      if (persisted) setGame(persisted);
    } catch (scoutError) {
      setError(
        scoutError instanceof Error ? scoutError.message : '외국인 시장을 조사하지 못했습니다.',
      );
    }
  }

  async function offerScoutedForeign(candidateId: string, annualSalaryMillionsKrw: number) {
    if (!game) return;
    setError(undefined);
    try {
      const nextGame = submitScoutedForeignOffer(game, candidateId, annualSalaryMillionsKrw);
      const persisted = await persist(nextGame, '신규 외국인 협상 자동저장 완료');
      if (persisted) setGame(persisted);
    } catch (contractError) {
      setError(
        contractError instanceof Error ? contractError.message : '신규 외국인 협상에 실패했습니다.',
      );
    }
  }

  async function requestWeeklyCallUp(playerId: PlayerId) {
    if (!game) return;
    await applyManagerConversation(() => requestCallUp(game, playerId), '콜업 협의 자동저장 완료');
  }

  async function requestWeeklyBattingOrder(playerId: PlayerId, lineupSlot: number) {
    if (!game) return;
    await applyManagerConversation(
      () => requestBattingOrderOpinion(game, playerId, lineupSlot),
      '타순 협의 자동저장 완료',
    );
  }

  async function requestWeeklyUsage(playerId: PlayerId, usage: PlayerUsageIntent) {
    if (!game) return;
    await applyManagerConversation(
      () => requestPlayerUsageOpinion(game, playerId, usage),
      '선수 기용 협의 자동저장 완료',
    );
  }

  async function forceWeeklyDirective(directiveId: ManagerDirective['id']) {
    if (!game) return;
    await applyManagerConversation(
      () => forceManagerDirective(game, directiveId),
      '단장 강행 지시 자동저장 완료',
    );
  }

  async function resolveWeeklyEvent(eventId: WeeklyOfficeEvent['id'], optionId: string) {
    if (!game) return;
    setError(undefined);
    try {
      const nextGame = resolveWeeklyOfficeEvent(game, eventId, optionId);
      const persisted = await persist(nextGame, '주간 핵심 안건 자동저장 완료');
      if (persisted) setGame(persisted);
    } catch (eventError) {
      setError(
        eventError instanceof Error ? eventError.message : '주간 안건을 결정하지 못했습니다.',
      );
    }
  }

  async function acceptTrade(proposalId: string) {
    if (!game) return;
    await applyMarketChange(
      () => acceptTradeProposal(game, proposalId),
      '트레이드 수락 자동저장 완료',
    );
  }

  async function rejectTrade(proposalId: string) {
    if (!game) return;
    await applyMarketChange(
      () => rejectTradeProposal(game, proposalId),
      '트레이드 거절 자동저장 완료',
    );
  }

  async function proposeTrade(
    targetTeamId: TeamId,
    offeredPlayerId: PlayerId,
    requestedPlayerId: PlayerId,
  ) {
    if (!game) return;
    await applyMarketChange(
      () => submitTradeProposal(game, targetTeamId, offeredPlayerId, requestedPlayerId),
      '트레이드 제안 자동저장 완료',
    );
  }

  async function decidePosting(caseId: string, decision: PostingDecision) {
    if (!game) return;
    await applyMarketChange(
      () => decidePostingCase(game, caseId, decision),
      '포스팅 결정 자동저장 완료',
    );
  }

  async function runPostingMarket(caseId: string) {
    if (!game) return;
    await applyMarketChange(
      () => advancePostingMarket(game, caseId),
      '포스팅 시장 결과 자동저장 완료',
    );
  }

  async function advanceStoveStage() {
    if (!game) return;
    await applyMarketChange(() => advanceOffseasonStage(game), '스토브리그 단계 자동저장 완료');
  }

  async function draftAmateur(playerId: PlayerId) {
    if (!game) return;
    await applyMarketChange(
      () => selectAmateurProspect(game, playerId),
      '신인드래프트 지명 자동저장 완료',
    );
  }

  async function revealCpuDraftPick() {
    if (!game) return;
    await applyMarketChange(() => advanceAmateurDraftPick(game), '다음 구단 지명 공개 완료');
  }

  async function autoCompleteDraft() {
    if (!game) return;
    await applyMarketChange(() => autoCompleteAmateurDraft(game), '3라운드 이후 자동 지명 완료');
  }

  async function renewDomestic(playerId: PlayerId, years: number, annualSalaryMillionsKrw: number) {
    if (!game) return;
    await applyMarketChange(
      () => submitDomesticRenewalOffer(game, playerId, years, annualSalaryMillionsKrw),
      '국내 선수 재계약 자동저장 완료',
    );
  }

  async function renewAllDomestic() {
    if (!game) return;
    await applyMarketChange(
      () => acceptAllDomesticRenewalDemands(game),
      '국내 선수 요구안 일괄 재계약 자동저장 완료',
    );
  }

  async function releaseDomestic(playerId: PlayerId) {
    if (!game) return;
    await applyMarketChange(
      () => releaseDomesticPlayer(game, playerId),
      '보류선수 방출 자동저장 완료',
    );
  }

  async function offerFreeAgent(
    playerId: PlayerId,
    years: number,
    annualSalaryMillionsKrw: number,
  ) {
    if (!game) return;
    await applyMarketChange(
      () => submitFreeAgentOffer(game, playerId, years, annualSalaryMillionsKrw),
      'FA 협상 자동저장 완료',
    );
  }

  async function acceptFaCounter(playerId: PlayerId) {
    if (!game) return;
    await applyMarketChange(
      () => acceptFreeAgentCounterOffer(game, playerId),
      'FA 역제안 수락 자동저장 완료',
    );
  }

  async function declineFaCounter(playerId: PlayerId) {
    if (!game) return;
    await applyMarketChange(
      () => declineFreeAgentCounterOffer(game, playerId),
      'FA 역제안 거절 자동저장 완료',
    );
  }

  async function setStaffPlan(plan: StaffPlan) {
    if (!game) return;
    await applyMarketChange(() => chooseStaffPlan(game, plan), '스태프 인사 자동저장 완료');
  }

  async function setSponsor(sponsorId: string) {
    if (!game) return;
    await applyMarketChange(
      () => selectSponsorOffer(game, sponsorId),
      '광고·스폰서 계약 자동저장 완료',
    );
  }

  async function setSpringCamp(plan: SpringCampPlan) {
    if (!game) return;
    await applyMarketChange(
      () => chooseSpringCampPlan(game, plan),
      '스프링캠프 운영안 자동저장 완료',
    );
  }

  async function resolveNarrative(choice: SeasonNarrativeChoice) {
    if (!game || !narrativeCheckpoint) return;
    await applyMarketChange(
      () => resolveSeasonNarrative(game, narrativeCheckpoint.type, choice),
      '면담·기자회견 자동저장 완료',
    );
  }

  async function applyMarketChange(createNext: () => GameState, successMessage: string) {
    setError(undefined);
    try {
      const persisted = await persist(createNext(), successMessage);
      if (persisted) setGame(persisted);
    } catch (marketError) {
      setError(
        marketError instanceof Error
          ? marketError.message
          : '선수 시장 업무를 처리하지 못했습니다.',
      );
    }
  }

  async function applyManagerConversation(createNext: () => GameState, successMessage: string) {
    setError(undefined);
    try {
      const persisted = await persist(createNext(), successMessage);
      if (persisted) setGame(persisted);
    } catch (conversationError) {
      setError(
        conversationError instanceof Error
          ? conversationError.message
          : '감독과 이번 주 운영안을 협의하지 못했습니다.',
      );
    }
  }

  async function acceptJob(offerId: string) {
    if (!game) return;
    const nextGame = acceptGmJobOffer(game, offerId);
    const persisted = await persist(nextGame, '새 단장 계약 자동저장 완료');
    if (persisted) setGame(persisted);
  }

  async function beginNextSeason() {
    if (!game) return;
    setError(undefined);
    try {
      const nextRules = rulesForSeason(baseRules, game.season + 1);
      const nextGame = startNextSeason(game, nextRules);
      const persisted = await persist(nextGame, `${nextRules.season}시즌 시작 자동저장 완료`);
      if (persisted) {
        setGame(persisted);
        setGameView('HOME');
      }
    } catch (seasonError) {
      setError(
        seasonError instanceof Error ? seasonError.message : '다음 시즌을 시작하지 못했습니다.',
      );
    }
  }

  async function protectInCloud() {
    if (!game) return;
    setError(undefined);
    setCloudStatus('클라우드 보호 설정 중');
    try {
      const protectedGame = await enableCloudProtection(game);
      await repository.save(await createSaveEnvelope(protectedGame));
      setGame(protectedGame);
      setCloudStatus(`클라우드 r${protectedGame.cloudRevision}`);
      setSaveStatus('로컬 + 클라우드 보호됨');
    } catch (cloudError) {
      setCloudStatus('클라우드 연결 실패');
      setError(
        cloudError instanceof Error ? cloudError.message : '클라우드 보호를 시작하지 못했습니다.',
      );
    }
  }

  async function exportSave() {
    if (!game) return;
    const envelope = await createSaveEnvelope(game);
    const blob = new Blob([serializeSaveEnvelope(envelope)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${game.saveId}.fo144save`;
    anchor.click();
    URL.revokeObjectURL(url);
    setSaveStatus('세이브 내보내기 완료');
  }

  async function importSave(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(undefined);
    try {
      const envelope = await parseSaveFile(file);
      await repository.save(envelope);
      const hydrated = ensureRegisteredPlayers(
        envelope.payload,
        playerSeedsForLeague(gamePeopleSnapshot, freeAgentReference),
        rulesForSeason(baseRules, envelope.payload.season),
        freeAgentReference,
        marketScenarios,
      );
      setGame(hydrated);
      setSaveStatus('가져온 세이브 저장 완료');
      setCloudStatus(
        envelope.payload.cloudToken
          ? `클라우드 r${envelope.payload.cloudRevision ?? 0}`
          : '로컬 전용',
      );
    } catch (importError) {
      setError(
        importError instanceof Error ? importError.message : '세이브를 가져오지 못했습니다.',
      );
    }
  }

  async function resetGame() {
    if (!window.confirm('현재 로컬 세이브를 지우고 구단 선택으로 돌아갈까요?')) return;
    await repository.remove();
    setGame(undefined);
    setGameView('HOME');
    setError(undefined);
    setSaveStatus('새 게임 준비 완료');
  }

  if (!game) {
    return (
      <main className="min-h-screen overflow-hidden bg-[#f4efe5] text-[#172238]">
        <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-5 pb-8 pt-5 sm:px-10 lg:px-16">
          <ProductHeader status={saveStatus} />
          <section className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[0.95fr_1.05fr] lg:py-14">
            <div className="relative z-10 max-w-3xl">
              <p className="mb-5 flex items-center gap-2 text-xs font-bold tracking-[0.18em] text-[#a13d2d]">
                <span className="h-px w-8 bg-[#a13d2d]" />
                2025년 11월, 스토브리그에서 시작합니다
              </p>
              <h1 className="font-display text-[clamp(3.7rem,9vw,8rem)] font-black leading-[0.8] tracking-[-0.075em]">
                FRONT
                <br />
                OFFICE <span className="text-[#a13d2d]">144</span>
              </h1>
              <p className="mt-7 max-w-xl text-lg font-medium leading-8 text-[#526077]">
                2026시즌을 직접 준비하는 주간 단장 시뮬레이션
              </p>
              <p className="mt-3 max-w-lg text-sm leading-6 text-[#6f7785]">
                2026 등록 명단을 기준으로 한 게임 생성 2025년 11월 시나리오에서 재계약·FA·외국인
                계약을 직접 결정합니다. 가입 없이 플레이하고 이 브라우저에 자동 저장합니다.
              </p>
              <p className="mt-3 inline-flex rounded-full bg-[#172238] px-4 py-2 text-xs font-bold text-[#f7f3ea]">
                라이트 모드 · 필수 결정은 한 번에 하나, 세부 개입은 선택
              </p>
            </div>

            <section
              aria-label="구단 선택"
              className="rounded-3xl border border-[#172238]/12 bg-white/60 p-5 shadow-[0_24px_60px_rgba(23,34,56,0.08)] sm:p-7"
            >
              <div className="mb-5 flex items-end justify-between gap-4">
                <div>
                  <p className="text-[11px] font-bold tracking-[0.16em] text-[#a13d2d]">
                    NEW CAREER
                  </p>
                  <h2 className="mt-1 text-2xl font-black tracking-[-0.04em]">
                    취임할 구단을 선택하세요
                  </h2>
                </div>
                <span className="text-xs font-semibold text-[#77808f]">10개 구단</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {snapshot.teams.map((team) => (
                  <button
                    key={team.id}
                    type="button"
                    aria-pressed={selectedTeamId === team.id}
                    onClick={() => setSelectedTeamId(team.id)}
                    className={`team-choice ${selectedTeamId === team.id ? 'team-choice-active' : ''}`}
                  >
                    <span className="text-[10px] font-bold text-[#8a92a0]">2026 NEW</span>
                    <strong>{team.shortName}</strong>
                    <span>0승 0패 · 스토브리그</span>
                  </button>
                ))}
              </div>
              <button type="button" onClick={startGame} className="primary-action mt-5 w-full">
                {snapshot.teams.find((team) => team.id === selectedTeamId)?.shortName} 단장으로 시작
              </button>
              {error ? <ErrorNotice message={error} /> : null}
            </section>
          </section>
          <ProductFooter />
        </div>
      </main>
    );
  }

  if (!selectedTeam) return null;

  return (
    <main className="min-h-screen bg-[#f4efe5] text-[#172238]">
      <div className="mx-auto max-w-[1500px] px-4 pb-10 pt-4 sm:px-7 lg:px-10">
        <ProductHeader status={saveStatus} />
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold tracking-[0.18em] text-[#a13d2d]">
              {seasonPhaseName(game)} · WEEK {game.week}
            </p>
            <h1 className="mt-1 text-3xl font-black tracking-[-0.045em] sm:text-4xl">
              {formatGameDate(game.currentDate)} 단장실
            </h1>
            <p className="mt-2 text-sm text-[#667085]">
              {selectedTeam.name} · 정규시즌 {selectedRank}위
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="secondary-action" onClick={exportSave}>
              내보내기
            </button>
            <button
              type="button"
              className="secondary-action"
              onClick={() => importInput.current?.click()}
            >
              가져오기
            </button>
            <button
              type="button"
              className="secondary-action"
              onClick={protectInCloud}
              disabled={Boolean(game.cloudToken)}
            >
              {game.cloudToken ? cloudStatus : '클라우드 보호 켜기'}
            </button>
            <button type="button" className="secondary-action text-[#a13d2d]" onClick={resetGame}>
              새 게임
            </button>
            <input
              ref={importInput}
              type="file"
              accept=".fo144save,application/json"
              className="sr-only"
              onChange={importSave}
            />
          </div>
        </div>

        {error ? <ErrorNotice message={error} /> : null}

        <nav className="office-nav mt-5" aria-label="단장실 업무 메뉴">
          <div className="office-nav-track">
            {GAME_VIEWS.map((view) => (
              <button
                key={view.id}
                type="button"
                aria-current={gameView === view.id ? 'page' : undefined}
                className={`office-nav-item ${gameView === view.id ? 'office-nav-item-active' : ''}`}
                onClick={() => setGameView(view.id)}
              >
                <strong>{view.label}</strong>
                <span>{view.description}</span>
              </button>
            ))}
          </div>
        </nav>

        {gameView === 'HOME' ? (
          <div className="mt-5 grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)_340px]">
            <aside className="space-y-4">
              <section className="panel panel-dark">
                <p className="panel-kicker text-white/55">MY CLUB</p>
                <h2 className="mt-2 text-2xl font-black">{selectedTeam.shortName}</h2>
                <div className="mt-5 grid grid-cols-3 gap-2 text-center">
                  <Metric label="승" value={selectedTeam.wins} />
                  <Metric label="패" value={selectedTeam.losses} />
                  <Metric label="무" value={selectedTeam.draws} />
                </div>
                <div className="mt-5 space-y-3">
                  <TrustBar label="팬 신뢰" value={selectedTeam.fanTrust} />
                  <TrustBar label="감독 신뢰" value={selectedTeam.managerTrust} />
                  <TrustBar label="육성 집중" value={selectedTeam.developmentFocus} />
                  <TrustBar label="의료 준비" value={selectedTeam.medicalReadiness} />
                </div>
                <p className="mt-4 border-t border-white/10 pt-3 text-xs font-bold text-white/65">
                  출전 불가·재활 {unavailablePlayers}명
                </p>
              </section>

              <section className="panel">
                <p className="panel-kicker">지난주 결과</p>
                <div className="mt-3 space-y-2">
                  {selectedGames && selectedGames.length > 0 ? (
                    selectedGames.map((fixture) => (
                      <GameLine
                        key={`${fixture.date}-${fixture.homeTeamId}-${fixture.awayTeamId}`}
                        game={game}
                        fixture={fixture}
                        peopleSnapshot={gamePeopleSnapshot}
                      />
                    ))
                  ) : (
                    <p className="text-sm text-[#77808f]">아직 진행한 경기가 없습니다.</p>
                  )}
                </div>
              </section>

              {currentWeeklyEvent ? (
                <WeeklyEventPanel
                  event={currentWeeklyEvent}
                  targetPlayerName={playerNameForEvent(
                    currentWeeklyEvent.targetPlayerId,
                    managerPlayerOptions,
                  )}
                  relatedTeamName={
                    game.teams.find((team) => team.id === currentWeeklyEvent.relatedTeamId)?.name
                  }
                  onResolve={resolveWeeklyEvent}
                />
              ) : null}
            </aside>

            <div className="space-y-4">
              {game.postseason ? <PostseasonCard game={game} /> : null}

              <LeagueRecordsPanel game={game} peopleSnapshot={gamePeopleSnapshot} compact />

              {narrativeCheckpoint?.type === 'PRESS_MIDSEASON' ? (
                <SeasonNarrativePanel
                  game={game}
                  checkpoint={narrativeCheckpoint}
                  onResolve={resolveNarrative}
                />
              ) : null}

              <section className="panel">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="panel-kicker">MONDAY BRIEF</p>
                    <h2 className="mt-1 text-xl font-black">이번 주 핵심 보고</h2>
                  </div>
                  <span className="rounded-full bg-[#f4efe5] px-3 py-1 text-xs font-bold text-[#667085]">
                    {game.reports.length}건
                  </span>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {game.reports.map((report) => (
                    <article
                      key={report.id}
                      className={`report-card report-${report.severity.toLowerCase()}`}
                    >
                      <span>{report.category}</span>
                      <h3>{report.title}</h3>
                      <p>{report.body}</p>
                    </article>
                  ))}
                </div>
              </section>

              {game.seasonPhase !== 'OFFSEASON' ? (
                <section className="panel">
                  <p className="panel-kicker">ONE BIG MOVE</p>
                  <h2 className="mt-1 text-xl font-black">
                    {game.seasonPhase === 'POSTSEASON'
                      ? '가을야구 라운드 운영 방향'
                      : '이번 주 주요 행동 1개'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => void playNextWeek(recommendedAction.id)}
                    disabled={Boolean(currentWeeklyEvent)}
                    className="primary-action mt-4 w-full sm:w-auto"
                  >
                    {currentWeeklyEvent
                      ? '핵심 안건 결정 후 진행 가능'
                      : game.seasonPhase === 'POSTSEASON'
                        ? `추천안 · ${recommendedAction.title}로 라운드 진행`
                        : `추천안 · ${recommendedAction.title}로 다음 주`}
                  </button>
                  {!currentWeeklyEvent ? (
                    <details className="mt-3 rounded-xl border border-[#172238]/10 bg-white/50 px-4 py-3">
                      <summary className="cursor-pointer text-xs font-black text-[#667085]">
                        다른 운영 방향 직접 고르기 · 선택 업무
                      </summary>
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {WEEKLY_ACTIONS.map((action) => (
                          <button
                            key={action.id}
                            type="button"
                            aria-pressed={selectedAction === action.id}
                            onClick={() => setSelectedAction(action.id)}
                            className={`decision-card ${selectedAction === action.id ? 'decision-card-active' : ''}`}
                          >
                            <strong>{action.title}</strong>
                            <span>{action.description}</span>
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => void playNextWeek(selectedAction)}
                        className="secondary-action mt-3 w-full sm:w-auto"
                      >
                        직접 선택한 방향으로 진행
                      </button>
                    </details>
                  ) : null}
                </section>
              ) : (
                <section className="panel">
                  <p className="panel-kicker">NEXT OFFICE</p>
                  <h2 className="mt-1 text-xl font-black">스토브리그 업무가 열려 있습니다</h2>
                  <p className="mt-3 text-sm leading-6 text-[#667085]">
                    재계약·FA·외국인·스태프·광고·스프링캠프는 상단 스토브리그 메뉴에서 진행하세요.
                  </p>
                  <button
                    type="button"
                    className="primary-action mt-4"
                    onClick={() => setGameView('STOVE')}
                  >
                    스토브리그로 이동
                  </button>
                </section>
              )}
            </div>

            <aside className="panel h-fit">
              <div className="flex items-end justify-between">
                <div>
                  <p className="panel-kicker">{game.season} KBO</p>
                  <h2 className="mt-1 text-xl font-black">리그 순위</h2>
                </div>
                <span className="text-[10px] font-semibold text-[#8a92a0]">
                  {game.seasonRules?.sourceStatus === 'OFFICIAL' ? '공식 연도 규칙' : '승계 규칙'}
                </span>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="standings-table">
                  <thead>
                    <tr>
                      <th>순위</th>
                      <th>팀</th>
                      <th>경기</th>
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
                        <td>{winningPercentage(team).toFixed(3).replace(/^0/, '')}</td>
                        <td>{gamesBehind(standings[0], team)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </aside>
          </div>
        ) : null}

        {gameView === 'LEAGUE' ? (
          <LeagueRecordsPanel game={game} peopleSnapshot={gamePeopleSnapshot} />
        ) : null}

        {gameView === 'MARKET' ? (
          <div className="mt-5 grid gap-4 xl:grid-cols-2">
            <div className="space-y-4">
              <OfficeViewHeader
                kicker="PLAYER ACQUISITION"
                title="트레이드·국내 계약"
                description="트레이드 제안, FA 계약, 포스팅과 국내 선수 시장을 한곳에서 관리합니다."
              />
              {game.seasonPhase !== 'OFFSEASON' ? (
                <MarketHub
                  game={game}
                  peopleSnapshot={gamePeopleSnapshot}
                  onAcceptTrade={acceptTrade}
                  onRejectTrade={rejectTrade}
                  onProposeTrade={proposeTrade}
                  onPostingDecision={decidePosting}
                  onAdvancePosting={runPostingMarket}
                />
              ) : (
                <section className="panel">
                  <p className="panel-kicker">OFFSEASON MARKET</p>
                  <h2 className="mt-1 text-xl font-black">재계약·FA 시장 진행 중</h2>
                  <p className="mt-3 text-sm leading-6 text-[#667085]">
                    오프시즌 국내 재계약과 FA 계약은 스토브리그 메뉴의 현재 단계에서 처리합니다.
                  </p>
                  <button
                    type="button"
                    className="secondary-action mt-4"
                    onClick={() => setGameView('STOVE')}
                  >
                    스토브리그로 이동
                  </button>
                </section>
              )}
            </div>
            <div className="space-y-4">
              <OfficeViewHeader
                kicker="INTERNATIONAL DESK"
                title="외국인 선수 계약"
                description="재계약, 결별, 신규 스카우팅과 시즌 중 대체 외국인을 관리합니다."
              />
              {(game.seasonPhase === 'OFFSEASON' && game.offseason?.stage === 'FOREIGN_PLAYERS') ||
              game.foreignScoutCandidates?.some(
                (candidate) => candidate.targetTeamId === game.selectedTeamId,
              ) ? (
                <ForeignContractHub
                  game={game}
                  peopleSnapshot={gamePeopleSnapshot}
                  onRenew={renewForeignPlayer}
                  onRelease={releaseForeign}
                  onScout={scoutForeign}
                  onOfferCandidate={offerScoutedForeign}
                />
              ) : (
                <section className="panel">
                  <p className="text-sm leading-6 text-[#667085]">
                    외국인 계약 단계 또는 시즌 중 교체 안건이 열리면 이곳에서 후보 보고서와 협상을
                    진행할 수 있습니다.
                  </p>
                </section>
              )}
            </div>
          </div>
        ) : null}

        {gameView === 'FINANCE' ? (
          <div className="mt-5 grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <div className="lg:col-span-2 xl:col-span-3">
              <OfficeViewHeader
                kicker="CLUB OPERATIONS"
                title="재정·구단 운영"
                description="현금, 수입·지출, 구단주 평가, 단장 계약과 스태프 구성을 함께 확인합니다."
              />
            </div>
            <FinancePanel game={game} />
            <CareerCard game={game} />
            <StaffOfficePanel game={game} />
          </div>
        ) : null}

        {gameView === 'STOVE' ? (
          <div className="mt-5 space-y-4">
            <OfficeViewHeader
              kicker="OFFSEASON COMMAND CENTER"
              title="스토브리그"
              description="국내 재계약부터 FA, 외국인, 스태프, 광고, 스프링캠프까지 순서대로 시즌을 준비합니다."
            />
            {narrativeCheckpoint && narrativeCheckpoint.type !== 'PRESS_MIDSEASON' ? (
              <SeasonNarrativePanel
                game={game}
                checkpoint={narrativeCheckpoint}
                onResolve={resolveNarrative}
              />
            ) : null}
            {game.seasonPhase === 'OFFSEASON' ? (
              <>
                {game.career?.employmentStatus === 'EMPLOYED' ? (
                  <StoveLeagueHub
                    game={game}
                    peopleSnapshot={gamePeopleSnapshot}
                    onAdvanceStage={advanceStoveStage}
                    onDraftProspect={draftAmateur}
                    onRevealCpuDraftPick={revealCpuDraftPick}
                    onAutoCompleteDraft={autoCompleteDraft}
                    onRenewDomestic={renewDomestic}
                    onRenewAllDomestic={renewAllDomestic}
                    onReleaseDomestic={releaseDomestic}
                    onOfferFa={offerFreeAgent}
                    onAcceptFaCounter={acceptFaCounter}
                    onDeclineFaCounter={declineFaCounter}
                    onChooseStaff={setStaffPlan}
                    onChooseSponsor={setSponsor}
                    onChooseCamp={setSpringCamp}
                  />
                ) : null}

                {game.offseason?.stage === 'FOREIGN_PLAYERS' ? (
                  <ForeignContractHub
                    game={game}
                    peopleSnapshot={gamePeopleSnapshot}
                    onRenew={renewForeignPlayer}
                    onRelease={releaseForeign}
                    onScout={scoutForeign}
                    onOfferCandidate={offerScoutedForeign}
                  />
                ) : null}

                <section className="panel">
                  <p className="panel-kicker">GM CAREER MARKET</p>
                  <h2 className="mt-1 text-xl font-black">
                    {game.career?.employmentStatus === 'FREE_AGENT'
                      ? '다음 단장직을 선택하세요'
                      : `${game.season + 1}시즌으로 이동`}
                  </h2>
                  {game.career?.employmentStatus === 'FREE_AGENT' ? (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {game.career.jobOffers.map((offer) => (
                        <JobOfferCard
                          key={offer.id}
                          offer={offer}
                          game={game}
                          onAccept={acceptJob}
                        />
                      ))}
                    </div>
                  ) : (
                    <>
                      <p className="mt-3 text-sm leading-6 text-[#667085]">
                        {game.offseason?.stage === 'READY'
                          ? '스토브리그 준비를 마쳤습니다. 새 시즌에도 정규시즌과 가을야구가 반복됩니다.'
                          : '재계약·FA·외국인·스태프·광고·스프링캠프 업무를 마쳐야 다음 시즌을 시작할 수 있습니다.'}
                      </p>
                      <button
                        type="button"
                        onClick={beginNextSeason}
                        disabled={game.offseason?.stage !== 'READY' || Boolean(narrativeCheckpoint)}
                        className="primary-action mt-4 w-full sm:w-auto"
                      >
                        {game.season + 1}시즌 시작
                      </button>
                    </>
                  )}
                </section>
              </>
            ) : (
              <section className="panel">
                <h2 className="text-xl font-black">정규시즌 진행 중</h2>
                <p className="mt-3 text-sm leading-6 text-[#667085]">
                  시즌 종료 후 포스트시즌이 끝나면 다음 스토브리그 업무가 이 메뉴에 열립니다.
                </p>
              </section>
            )}
          </div>
        ) : null}

        {gameView === 'ROSTER' ? (
          <>
            <div className="mt-5">
              <OfficeViewHeader
                kicker="BASEBALL OPERATIONS"
                title="선수단 관리"
                description="1군·2군·재활군 분류, 퓨처스 육성, 능력 평가와 감독 기용 협의를 관리합니다."
              />
            </div>

            <div className="mt-4">
              <FuturesLeaguePanel game={game} peopleSnapshot={gamePeopleSnapshot} />
            </div>

            <RosterManagementPanel
              players={rosterManagementPlayers}
              rules={game.seasonRules ?? rulesForSeason(baseRules, game.season)}
              onMoveToFutures={(playerId) => changePlayerLevel(playerId, 'FUTURES')}
              onRequestCallUp={requestWeeklyCallUp}
              onApproveReturn={approveReturn}
            />

            {game.seasonPhase !== 'OFFSEASON' ? (
              <div className="mt-4">
                <ManagerDirectivePanel
                  game={game}
                  players={managerPlayerOptions}
                  onCallUp={requestWeeklyCallUp}
                  onBattingOrder={requestWeeklyBattingOrder}
                  onUsage={requestWeeklyUsage}
                  onForce={forceWeeklyDirective}
                />
              </div>
            ) : null}

            <section className="panel mt-4" aria-label="선수단">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <p className="panel-kicker">ORGANIZATION</p>
                  <h2 className="mt-1 text-2xl font-black">
                    {selectedOrganization?.officialName} 선수단
                  </h2>
                  <p className="mt-2 max-w-3xl text-xs leading-5 text-[#667085]">
                    KBO가 2026년 2월 10일 공시한 등록 명단입니다. 위 1군·2군·재활군 분류는 공식
                    엔트리 공시가 아니라 이 세이브의 단장 운영 상태로 저장됩니다.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-bold text-[#526077]">
                  <span className="roster-count">
                    선수 {selectedOrganization?.declaredCounts.players ?? 0}명
                  </span>
                  <span className="roster-count">
                    스태프{' '}
                    {(selectedOrganization?.declaredCounts.managers ?? 0) +
                      (selectedOrganization?.declaredCounts.coaches ?? 0)}
                    명
                  </span>
                  <a
                    href={peopleSnapshot.source.pageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="roster-count text-[#a13d2d]"
                  >
                    공식 출처 ↗
                  </a>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-3 border-y border-[#172238]/10 py-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={`roster-tab ${rosterTab === 'PLAYERS' ? 'roster-tab-active' : ''}`}
                    onClick={() => {
                      setRosterTab('PLAYERS');
                      setPositionFilter('ALL');
                      setRosterVisible(12);
                    }}
                  >
                    선수
                  </button>
                  <button
                    type="button"
                    className={`roster-tab ${rosterTab === 'STAFF' ? 'roster-tab-active' : ''}`}
                    onClick={() => {
                      setRosterTab('STAFF');
                      setPositionFilter('ALL');
                      setRosterVisible(12);
                    }}
                  >
                    감독·코치
                  </button>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  {rosterTab === 'PLAYERS' ? (
                    <select
                      aria-label="포지션 필터"
                      value={positionFilter}
                      onChange={(event) => {
                        setPositionFilter(event.target.value as PositionFilter);
                        setRosterVisible(12);
                      }}
                      className="roster-control"
                    >
                      <option value="ALL">전체 포지션</option>
                      <option value="PITCHER">투수</option>
                      <option value="CATCHER">포수</option>
                      <option value="INFIELDER">내야수</option>
                      <option value="OUTFIELDER">외야수</option>
                    </select>
                  ) : null}
                  <input
                    type="search"
                    value={rosterQuery}
                    onChange={(event) => {
                      setRosterQuery(event.target.value);
                      setRosterVisible(12);
                    }}
                    placeholder="이름 검색"
                    aria-label="선수단 이름 검색"
                    className="roster-control min-w-52"
                  />
                </div>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {rosterPeople.slice(0, rosterVisible).map((person) => (
                  <PersonCard
                    key={person.id}
                    person={person}
                    blurb={blurbByPersonId.get(person.id) ?? '공식 등록 정보 확인 완료.'}
                    assignment={
                      person.kind === 'PLAYER'
                        ? (assignmentByPlayerId.get(person.id as unknown as PlayerId)?.level ??
                          'REGISTERED')
                        : undefined
                    }
                    health={
                      person.kind === 'PLAYER'
                        ? healthByPlayerId.get(person.id as unknown as PlayerId)
                        : undefined
                    }
                    scoutingReport={
                      person.kind === 'PLAYER'
                        ? scoutingByPlayerId.get(person.id as unknown as PlayerId)
                        : undefined
                    }
                    contractProfile={
                      person.kind === 'PLAYER'
                        ? contractProfileByPlayerId.get(person.id as unknown as PlayerId)
                        : undefined
                    }
                    playerContract={
                      person.kind === 'PLAYER'
                        ? activeContractByPlayerId.get(person.id as unknown as PlayerId)
                        : undefined
                    }
                    stats={
                      person.kind === 'PLAYER'
                        ? (game.playerSeasonStats?.filter(
                            (stat) => stat.playerId === (person.id as unknown as PlayerId),
                          ) ?? [])
                        : []
                    }
                    season={game.season}
                    onAssign={changePlayerLevel}
                    onApproveReturn={approveReturn}
                  />
                ))}
              </div>

              {rosterPeople.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#77808f]">검색 결과가 없습니다.</p>
              ) : null}
              {rosterVisible < rosterPeople.length ? (
                <button
                  type="button"
                  className="secondary-action mx-auto mt-5 block"
                  onClick={() => setRosterVisible((current) => current + 12)}
                >
                  12명 더 보기 · {rosterPeople.length - rosterVisible}명 남음
                </button>
              ) : null}
            </section>
          </>
        ) : null}
        <ProductFooter />
      </div>
    </main>
  );
}

function OfficeViewHeader({
  kicker,
  title,
  description,
}: {
  readonly kicker: string;
  readonly title: string;
  readonly description: string;
}) {
  return (
    <section className="office-view-header">
      <p className="panel-kicker">{kicker}</p>
      <h2>{title}</h2>
      <p>{description}</p>
    </section>
  );
}

function ProductHeader({ status }: { readonly status: string }) {
  return (
    <header className="flex items-center justify-between border-b border-[#172238]/15 pb-4">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="brand-mark">
          144
        </span>
        <div>
          <p className="font-display text-sm font-bold tracking-[0.16em]">FRONT OFFICE</p>
          <p className="text-[10px] font-semibold tracking-[0.24em] text-[#667085]">
            KBO GM SIMULATION
          </p>
        </div>
      </div>
      <span className="rounded-full border border-[#172238]/15 bg-white/55 px-3 py-1.5 text-[11px] font-semibold text-[#526077]">
        {status}
      </span>
    </header>
  );
}

function ProductFooter() {
  return (
    <footer className="mt-7 flex items-center justify-between border-t border-[#172238]/15 pt-5 text-[10px] font-semibold tracking-[0.1em] text-[#77808f]">
      <span>BUILD {build.version} · CODEX SPEC V2</span>
      <span>DETERMINISTIC · LOCAL FIRST</span>
    </footer>
  );
}

function ErrorNotice({ message }: { readonly message: string }) {
  return (
    <p
      role="alert"
      className="mt-4 rounded-xl border border-[#a13d2d]/25 bg-[#a13d2d]/8 px-4 py-3 text-sm font-semibold text-[#8f3325]"
    >
      {message}
    </p>
  );
}

function CareerCard({ game }: { readonly game: GameState }) {
  const career = game.career;
  const contract = career?.currentContract;
  return (
    <section className="panel">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="panel-kicker">GM CAREER</p>
          <h2 className="mt-1 text-lg font-black">
            {career?.employmentStatus === 'FREE_AGENT' ? '구직 중' : '단장 계약'}
          </h2>
        </div>
        <span className="source-badge">게임 생성</span>
      </div>
      {contract ? (
        <div className="mt-4 space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-[#77808f]">계약</span>
            <strong>
              {contract.startSeason}–{contract.endSeason}
            </strong>
          </div>
          <div className="flex justify-between">
            <span className="text-[#77808f]">연봉</span>
            <strong>{formatGmSalary(contract.annualSalaryMillionsKrw)}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-[#77808f]">구단 기대</span>
            <strong>{gmExpectationName(contract.expectation)}</strong>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs leading-5 text-[#667085]">
          도착한 구단 오퍼를 선택하면 다음 시즌부터 소속 구단이 바뀝니다.
        </p>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-[#f7f3ea] px-2 py-2">
          <strong className="block">{career?.ownerConfidence ?? 50}</strong>
          <span className="text-[10px] text-[#77808f]">구단주 신뢰</span>
        </div>
        <div className="rounded-lg bg-[#f7f3ea] px-2 py-2">
          <strong className="block">{career?.reputation ?? 50}</strong>
          <span className="text-[10px] text-[#77808f]">단장 평판</span>
        </div>
      </div>
      <p className="mt-3 text-[10px] font-semibold text-[#77808f]">
        완료 시즌 {career?.history.length ?? 0} · 구단 이동 이력 보존
      </p>
    </section>
  );
}

function PostseasonCard({ game }: { readonly game: GameState }) {
  const postseason = game.postseason;
  if (!postseason) return null;
  const current = postseason.currentSeries;
  return (
    <section className="panel panel-dark">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="panel-kicker text-white/55">KBO POSTSEASON</p>
          <h2 className="mt-1 text-xl font-black">
            {current
              ? postseasonRoundName(current.round)
              : `${teamName(game, postseason.championTeamId)} 통합 우승`}
          </h2>
        </div>
        <a
          href={postseason.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="text-[10px] font-bold text-white/55"
        >
          KBO 방식 ↗
        </a>
      </div>
      {current ? (
        <div className="mt-4 rounded-xl bg-white/8 p-4">
          <div className="flex items-center justify-between gap-4 text-sm font-black">
            <span>{teamName(game, current.higherSeedTeamId)}</span>
            <span className="text-[#d8b49c]">
              {current.higherSeedWins} : {current.lowerSeedWins}
            </span>
            <span className="text-right">{teamName(game, current.lowerSeedTeamId)}</span>
          </div>
          <p className="mt-2 text-center text-[10px] text-white/55">
            {current.maximumGames}경기 이내 · {current.winsToAdvance}승 선착
            {current.round === 'WILD_CARD' ? ' · 4위 1승·무승부 시 진출' : ''}
          </p>
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {postseason.seeds.map((teamId, index) => (
          <span key={teamId} className="rounded-full bg-white/8 px-2.5 py-1 text-[10px] font-bold">
            {index + 1}위 {teamName(game, teamId)}
          </span>
        ))}
      </div>
    </section>
  );
}

function JobOfferCard({
  offer,
  game,
  onAccept,
}: {
  readonly offer: GmJobOffer;
  readonly game: GameState;
  readonly onAccept: (offerId: string) => Promise<void>;
}) {
  return (
    <article className="person-card min-h-0">
      <p className="text-[10px] font-black tracking-[0.12em] text-[#a13d2d]">GM OFFER</p>
      <h3 className="mt-1 text-lg font-black">{teamName(game, offer.teamId)}</h3>
      <p className="mt-2 text-xs leading-5 text-[#667085]">
        {offer.startSeason}–{offer.endSeason} · {gmExpectationName(offer.expectation)} · 연봉{' '}
        {formatGmSalary(offer.annualSalaryMillionsKrw)}
      </p>
      <button
        type="button"
        className="primary-action mt-3 w-full"
        onClick={() => void onAccept(offer.id)}
      >
        이 구단과 계약
      </button>
    </article>
  );
}

function PersonCard({
  person,
  blurb,
  assignment,
  health,
  scoutingReport,
  contractProfile,
  playerContract,
  stats,
  season,
  onAssign,
  onApproveReturn,
}: {
  readonly person: RegisteredPerson;
  readonly blurb: string;
  readonly assignment?: OrganizationLevel;
  readonly health?: PlayerHealthState;
  readonly scoutingReport?: PlayerScoutingReport;
  readonly contractProfile?: PlayerContractProfile;
  readonly playerContract?: PlayerContract;
  readonly stats: readonly PlayerSeasonStat[];
  readonly season: number;
  readonly onAssign: (playerId: PlayerId, level: OrganizationLevel) => Promise<void>;
  readonly onApproveReturn: (playerId: PlayerId) => Promise<void>;
}) {
  const playerId = person.id as unknown as PlayerId;
  return (
    <article className="person-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-black tracking-[-0.03em]">{person.displayName}</h3>
            <span className="person-role">{personRoleName(person)}</span>
          </div>
          <p className="mt-2 min-h-10 text-xs leading-5 text-[#667085]">{blurb}</p>
        </div>
        <span className="source-badge">
          {person.sourceStatus === 'GAME_GENERATED' ? '게임 생성' : '공식'}
        </span>
      </div>
      {person.rawNote ? (
        <p className="mt-3 text-[10px] font-bold text-[#a13d2d]">{person.rawNote}</p>
      ) : null}
      {person.kind === 'PLAYER' ? (
        <PlayerSeasonSummary stats={stats} season={season} position={person.role} />
      ) : null}
      {scoutingReport ? <PlayerRatingCard report={scoutingReport} /> : null}
      {contractProfile ? (
        <PlayerContractProfileCard
          profile={contractProfile}
          teamId={person.teamId}
          contract={playerContract}
        />
      ) : null}
      {health ? (
        <div className="mt-3 rounded-lg bg-white/70 px-3 py-2.5 text-[10px]">
          <div className="flex items-center justify-between gap-2 font-bold">
            <span
              className={health.availability === 'AVAILABLE' ? 'text-[#315f50]' : 'text-[#a13d2d]'}
            >
              {playerAvailabilityName(health)}
            </span>
            <span className="text-[#77808f]">피로 {health.fatigue}</span>
          </div>
          {health.injury ? (
            <p className="mt-1 leading-4 text-[#667085]">
              {health.injury.label} · 예상 복귀 {formatShortDate(health.injury.expectedReturnDate)}{' '}
              · 게임 생성
            </p>
          ) : null}
          {health.availability === 'REHAB' ? (
            <button
              type="button"
              className="assignment-button mt-2 w-full"
              onClick={() => void onApproveReturn(playerId)}
            >
              의료진 확인 후 복귀 승인
            </button>
          ) : null}
        </div>
      ) : null}
      {person.kind === 'PLAYER' && assignment ? (
        <div className="mt-4 border-t border-[#172238]/8 pt-3">
          <div className="mb-2 flex items-center justify-between text-[10px] font-bold">
            <span className="text-[#77808f]">게임 내 선수단 계획</span>
            <span className="text-[#172238]">{organizationLevelName(assignment)}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(['REGISTERED', 'FUTURES'] as const).map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={assignment === level}
                disabled={assignment === level}
                className={`assignment-button ${assignment === level ? 'assignment-button-active' : ''}`}
                onClick={() => void onAssign(playerId, level)}
              >
                {organizationLevelName(level)}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[9px] leading-4 text-[#8a92a0]">
            1군 콜업은 이번 주 감독실 협의에서 요청합니다.
          </p>
        </div>
      ) : null}
    </article>
  );
}

function PlayerSeasonSummary({
  stats,
  season,
  position,
}: {
  readonly stats: readonly PlayerSeasonStat[];
  readonly season: number;
  readonly position: RegisteredPerson['role'];
}) {
  const regularStats = stats.filter((stat) => stat.scope === 'REGULAR_SEASON');
  const current = regularStats.find((stat) => stat.season === season);
  const isPitcher = position === 'PITCHER';
  const career = regularStats.reduce(
    (total, stat) => ({
      atBats: total.atBats + stat.atBats,
      hits: total.hits + stat.hits,
      homeRuns: total.homeRuns + stat.homeRuns,
      runsBattedIn: total.runsBattedIn + stat.runsBattedIn,
      stolenBases: total.stolenBases + stat.stolenBases,
      wins: total.wins + stat.wins,
      saves: total.saves + stat.saves,
      inningsOuts: total.inningsOuts + stat.inningsOuts,
      earnedRuns: total.earnedRuns + stat.earnedRuns,
      strikeoutsPitched: total.strikeoutsPitched + stat.strikeoutsPitched,
    }),
    {
      atBats: 0,
      hits: 0,
      homeRuns: 0,
      runsBattedIn: 0,
      stolenBases: 0,
      wins: 0,
      saves: 0,
      inningsOuts: 0,
      earnedRuns: 0,
      strikeoutsPitched: 0,
    },
  );
  const currentValues = isPitcher
    ? [
        ['W', current?.wins ?? 0],
        ['ERA', formatPlayerEra(current?.earnedRuns ?? 0, current?.inningsOuts ?? 0)],
        ['SO', current?.strikeoutsPitched ?? 0],
        ['SV', current?.saves ?? 0],
      ]
    : [
        ['AVG', formatPlayerAverage(current?.hits ?? 0, current?.atBats ?? 0)],
        ['HR', current?.homeRuns ?? 0],
        ['RBI', current?.runsBattedIn ?? 0],
        ['SB', current?.stolenBases ?? 0],
      ];
  const careerLine = isPitcher
    ? `통산 ${career.wins}승 · ERA ${formatPlayerEra(career.earnedRuns, career.inningsOuts)} · ${career.strikeoutsPitched}K`
    : `통산 ${formatPlayerAverage(career.hits, career.atBats)} · ${career.homeRuns}HR · ${career.runsBattedIn}RBI`;

  return (
    <div className="player-stat-strip">
      <div className="flex items-center justify-between gap-2">
        <strong>{season} 정규시즌</strong>
        <span>{current ? '경기 반영' : '개막 전'}</span>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
        {currentValues.map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <p>{careerLine}</p>
    </div>
  );
}

function PlayerRatingCard({ report }: { readonly report: PlayerScoutingReport }) {
  const attributes = Object.entries(report.attributeRanges).slice(0, 4);
  return (
    <div className="mt-3 rounded-lg border border-[#172238]/8 bg-[#172238] px-3 py-3 text-white">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[9px] font-black tracking-[0.14em] text-white/45">우리 구단 평가</p>
          <p className="mt-1 text-lg font-black">
            {ratingRangeMidpoint(report.overallRange)}
            <span className="ml-1.5 text-[10px] font-semibold text-white/55">
              {report.overallRange.low}–{report.overallRange.high}
            </span>
          </p>
        </div>
        <span className="rounded-full bg-white/10 px-2 py-1 text-[9px] font-bold text-white/65">
          신뢰 {scoutingConfidenceName(report.confidence)}
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[9px]">
        {attributes.map(([name, range]) => (
          <div key={name} className="flex justify-between gap-2">
            <span className="text-white/45">{ratingAttributeName(name)}</span>
            <strong>
              {range.low}–{range.high}
            </strong>
          </div>
        ))}
      </div>
      <p className="mt-2 border-t border-white/10 pt-2 text-[9px] leading-4 text-white/45">
        20–80 게임용 스카우팅 수치 · 내부 정답값 아님
      </p>
    </div>
  );
}

function PlayerContractProfileCard({
  profile,
  teamId,
  contract,
}: {
  readonly profile: PlayerContractProfile;
  readonly teamId: TeamId;
  readonly contract?: PlayerContract;
}) {
  const affinity = profile.teamAffinities.find((entry) => entry.teamId === teamId)?.score ?? 25;
  return (
    <div className="mt-3 rounded-lg border border-[#172238]/8 bg-white/75 px-3 py-2.5 text-[10px]">
      <div className="flex items-center justify-between gap-2">
        <strong>계약 성향</strong>
        <span className="text-[#a13d2d]">게임 생성</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-[#667085]">
        <span>
          구단 친밀도 <strong className="text-[#172238]">{affinity}/100</strong>
        </span>
        <span>
          연봉 영향 <strong className="text-[#172238]">{profile.salarySensitivity}/100</strong>
        </span>
        <span>
          역할 중시 <strong className="text-[#172238]">{profile.roleImportance}/100</strong>
        </span>
        <span>
          장기 안정 <strong className="text-[#172238]">{profile.securityPreference}/100</strong>
        </span>
      </div>
      {contract ? (
        <p className="mt-2 border-t border-[#172238]/8 pt-2 text-[#667085]">
          현 계약 {formatPlayerSalary(contract.annualSalaryMillionsKrw)} · {contract.endSeason}
          년까지
        </p>
      ) : null}
      <p className="mt-1 text-[9px] leading-4 text-[#8a92a0]">{profile.basisLabel}</p>
    </div>
  );
}

function Metric({ label, value }: { readonly label: string; readonly value: number }) {
  return (
    <div className="rounded-xl bg-white/8 px-2 py-3">
      <strong className="block text-xl">{value}</strong>
      <span className="text-[10px] text-white/55">{label}</span>
    </div>
  );
}

function TrustBar({ label, value }: { readonly label: string; readonly value: number }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px]">
        <span className="text-white/60">{label}</span>
        <strong>{value}</strong>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <span className="block h-full rounded-full bg-[#c95d47]" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function GameLine({
  game,
  fixture,
  peopleSnapshot,
}: {
  readonly game: GameState;
  readonly fixture: GameState['lastWeekGames'][number];
  readonly peopleSnapshot: PeopleSnapshot;
}) {
  const home = game.teams.find((team) => team.id === fixture.homeTeamId);
  const away = game.teams.find((team) => team.id === fixture.awayTeamId);
  const selectedHome = fixture.homeTeamId === game.selectedTeamId;
  const selectedRuns = selectedHome ? fixture.homeRuns : fixture.awayRuns;
  const opponentRuns = selectedHome ? fixture.awayRuns : fixture.homeRuns;
  const result = selectedRuns > opponentRuns ? '승' : selectedRuns < opponentRuns ? '패' : '무';
  const selectedPlan = selectedHome ? fixture.homePlan : fixture.awayPlan;
  return (
    <div className="rounded-lg bg-[#f7f3ea] px-3 py-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className={`result-pill result-${result}`}>{result}</span>
        <span className="font-semibold">
          {away?.shortName} {fixture.awayRuns} : {fixture.homeRuns} {home?.shortName}
        </span>
      </div>
      {fixture.simulationModel ? (
        <p className="mt-1.5 text-[9px] font-semibold text-[#77808f]">
          감독 선발 {personDisplayName(game, peopleSnapshot, selectedPlan?.starterId)} · H{' '}
          {selectedHome ? fixture.homeHits : fixture.awayHits} · E{' '}
          {selectedHome ? fixture.homeErrors : fixture.awayErrors}
          {selectedPlan?.gmOverrideApplied ? ' · 단장 강행 반영' : ''}
        </p>
      ) : null}
    </div>
  );
}

function rankTeams(game: GameState) {
  return [...game.teams].sort(
    (a, b) => winningPercentage(b) - winningPercentage(a) || b.wins - a.wins,
  );
}

function winningPercentage(team: { readonly wins: number; readonly losses: number }) {
  return team.wins + team.losses === 0 ? 0 : team.wins / (team.wins + team.losses);
}

function gamesBehind(
  leader: { wins: number; losses: number },
  team: { wins: number; losses: number },
) {
  const value = (leader.wins - team.wins + team.losses - leader.losses) / 2;
  return value === 0 ? '-' : value.toFixed(1).replace('.0', '');
}

function formatGameDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}

function recommendedWeeklyAction(game: GameState): (typeof WEEKLY_ACTIONS)[number] {
  const health = (game.playerHealth ?? []).filter((entry) => entry.teamId === game.selectedTeamId);
  const averageFatigue =
    health.reduce((total, entry) => total + entry.fatigue, 0) / Math.max(1, health.length);
  const unavailable = health.filter((entry) => entry.availability !== 'AVAILABLE').length;
  const team = game.teams.find((entry) => entry.id === game.selectedTeamId);
  const recommendedId: WeeklyActionId =
    averageFatigue >= 45 || unavailable >= 4
      ? 'RECOVER'
      : (team?.managerTrust ?? 50) < 48
        ? 'ALIGN'
        : game.week % 4 === 0
          ? 'SCOUT'
          : game.week % 3 === 0
            ? 'DEVELOP'
            : 'ALIGN';
  return WEEKLY_ACTIONS.find((action) => action.id === recommendedId) ?? WEEKLY_ACTIONS[3];
}

function playerSeedsForLeague(
  peopleSnapshot: PeopleSnapshot,
  freeAgents: KboFreeAgentReferenceSnapshot,
): PlayerSimulationSeed[] {
  const overrides = contractProfileOverridesJson.profiles as Readonly<
    Record<string, PlayerContractProfileOverride>
  >;
  const officialFaByPlayerId = new Map(
    freeAgents.players.map((player) => [player.playerId, player]),
  );
  return peopleSnapshot.teams.flatMap((team) =>
    team.people.flatMap((person) =>
      person.kind === 'PLAYER' && isPlayerPosition(person.role)
        ? [
            {
              playerId: person.id as unknown as PlayerId,
              teamId:
                officialFaByPlayerId.get(person.id as unknown as PlayerId)?.originalTeamId ??
                team.teamId,
              salaryReferenceTeamId: team.teamId,
              position: person.role,
              displayName: person.displayName,
              rookie: person.tags.includes('ROOKIE'),
              foreignCategory: person.tags.includes('FOREIGN_PLAYER')
                ? ('STANDARD_FOREIGN' as const)
                : person.tags.includes('ASIAN_QUOTA')
                  ? ('ASIAN_QUOTA' as const)
                  : undefined,
              contractProfileOverride: overrides[person.id],
            },
          ]
        : [],
    ),
  );
}

function withSupplementalFaPeople(
  peopleSnapshot: PeopleSnapshot,
  freeAgents: KboFreeAgentReferenceSnapshot,
): PeopleSnapshot {
  const knownIds = new Set(
    peopleSnapshot.teams.flatMap((team) =>
      team.people.map((person) => person.id as unknown as string),
    ),
  );
  const missingByTeam = new Map<TeamId, RegisteredPerson[]>();
  for (const player of freeAgents.players) {
    if (knownIds.has(player.playerId as unknown as string)) continue;
    const additions = missingByTeam.get(player.originalTeamId) ?? [];
    additions.push({
      id: player.playerId as unknown as RegisteredPerson['id'],
      teamId: player.originalTeamId,
      kind: 'PLAYER',
      displayName: player.displayName,
      role: player.position,
      rawNote: '2026 KBO FA 승인 명단 보완 인물',
      tags: ['OTHER'],
      sourceStatus: 'OFFICIAL',
      identityResolution: 'SOURCE_POSITIONAL_PROVISIONAL',
      sourceLocator: { sheet: 'FA-2026', row: additions.length + 1, column: 1 },
    });
    missingByTeam.set(player.originalTeamId, additions);
  }
  if (missingByTeam.size === 0) return peopleSnapshot;
  return {
    ...peopleSnapshot,
    teams: peopleSnapshot.teams.map((team) => {
      const additions = missingByTeam.get(team.teamId) ?? [];
      if (additions.length === 0) return team;
      return {
        ...team,
        declaredCounts: {
          ...team.declaredCounts,
          total: team.declaredCounts.total + additions.length,
          players: team.declaredCounts.players + additions.length,
        },
        people: [...team.people, ...additions],
      };
    }),
  };
}

function isPlayerPosition(role: RegisteredPerson['role']): role is PlayerPosition {
  return ['PITCHER', 'CATCHER', 'INFIELDER', 'OUTFIELDER'].includes(role);
}

function personRoleName(person: RegisteredPerson): string {
  if (person.role === 'MANAGER') return '감독';
  if (person.role === 'COACH')
    return person.tags.includes('FUTURES_MANAGER') ? '퓨처스 감독' : '코치';
  return {
    PITCHER: '투수',
    CATCHER: '포수',
    INFIELDER: '내야수',
    OUTFIELDER: '외야수',
  }[person.role];
}

function organizationLevelName(level: OrganizationLevel): string {
  return {
    REGISTERED: '등록 풀',
    KBO_ACTIVE: '1군 계획',
    KBO_INACTIVE: '1군 비활성',
    FUTURES: '퓨처스',
    DEVELOPMENT: '육성군',
    REHAB: '재활군',
    MILITARY: '군보류',
    OVERSEAS: '해외',
    FREE_AGENT: 'FA',
  }[level];
}

function seasonPhaseName(game: GameState): string {
  return {
    REGULAR_SEASON: `${game.season} REGULAR`,
    POSTSEASON: `${game.season} POSTSEASON`,
    OFFSEASON: `${game.season} OFFSEASON`,
  }[game.seasonPhase ?? 'REGULAR_SEASON'];
}

function playerAvailabilityName(health: PlayerHealthState): string {
  return {
    AVAILABLE: '출전 가능',
    DAY_TO_DAY: '경기별 판단',
    INJURED: '부상 이탈',
    REHAB: '복귀 승인 대기',
  }[health.availability];
}

function formatShortDate(value: string): string {
  const [, month, day] = value.split('-');
  return `${Number(month)}/${Number(day)}`;
}

function postseasonRoundName(
  round: NonNullable<GameState['postseason']>['completedSeries'][number]['round'],
) {
  return {
    WILD_CARD: '와일드카드 결정전',
    SEMI_PLAYOFF: '준플레이오프',
    PLAYOFF: '플레이오프',
    KOREAN_SERIES: '한국시리즈',
  }[round];
}

function teamName(game: GameState, teamId: TeamId | undefined): string {
  return game.teams.find((team) => team.id === teamId)?.shortName ?? '미정';
}

function gmExpectationName(expectation: GmJobOffer['expectation']): string {
  return {
    REBUILD: '리빌딩',
    CONTEND: '가을야구 경쟁',
    CHAMPIONSHIP: '우승 경쟁',
  }[expectation];
}

function formatGmSalary(millionsKrw: number): string {
  return `${(millionsKrw / 100).toFixed(1)}억원`;
}

function formatPlayerSalary(millionsKrw: number): string {
  return `${(millionsKrw / 100).toFixed(1)}억원`;
}

function formatPlayerAverage(hits: number, atBats: number): string {
  return (atBats > 0 ? hits / atBats : 0).toFixed(3).replace(/^0/, '');
}

function formatPlayerEra(earnedRuns: number, inningsOuts: number): string {
  return (inningsOuts > 0 ? (earnedRuns * 27) / inningsOuts : 0).toFixed(2);
}

function ratingRangeMidpoint(range: PlayerScoutingReport['overallRange']): number {
  return Math.round((range.low + range.high) / 2);
}

function scoutingConfidenceName(confidence: PlayerScoutingReport['confidence']): string {
  return {
    LOW: '낮음',
    MEDIUM: '보통',
    HIGH: '높음',
    VERY_HIGH: '매우 높음',
  }[confidence];
}

function playerNameForEvent(
  playerId: PlayerId | undefined,
  players: readonly ManagerPlayerOption[],
): string | undefined {
  if (!playerId) return undefined;
  return players.find((player) => player.playerId === playerId)?.name ?? '선수 정보 확인 중';
}

function ratingAttributeName(attribute: string): string {
  return (
    {
      contact: '컨택',
      power: '파워',
      discipline: '선구안',
      avoidStrikeout: '삼진 억제',
      speed: '주력',
      defense: '수비',
      stuff: '구위',
      control: '제구',
      movement: '무브먼트',
      stamina: '체력',
    }[attribute] ?? attribute
  );
}

function personDisplayName(
  game: GameState,
  peopleSnapshot: PeopleSnapshot,
  playerId: PlayerId | undefined,
): string {
  if (!playerId) return '미정';
  const generated = game.generatedPlayers?.find((player) => player.playerId === playerId);
  if (generated) return generated.displayName;
  for (const team of peopleSnapshot.teams) {
    const person = team.people.find(
      (candidate) => (candidate.id as unknown as PlayerId) === playerId,
    );
    if (person) return person.displayName;
  }
  return '미정';
}
