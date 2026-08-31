'use client';

import type { GameState, SeasonNarrativeCheckpoint, SeasonNarrativeChoice } from '@fo144/domain';

export default function SeasonNarrativePanel({
  game,
  checkpoint,
  onResolve,
}: {
  readonly game: GameState;
  readonly checkpoint: SeasonNarrativeCheckpoint;
  readonly onResolve: (choice: SeasonNarrativeChoice) => Promise<void>;
}) {
  const options = checkpointOptions(checkpoint.type);
  const team = game.teams.find((entry) => entry.id === game.selectedTeamId);
  const mood = Math.round(((team?.fanTrust ?? 50) + (team?.managerTrust ?? 50)) / 2);
  const pressure = mediaPressure(game);

  return (
    <section className="panel border-[#a13d2d]/25" aria-label={checkpointTitle(checkpoint.type)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="panel-kicker">SEASON STORY</p>
          <h2 className="mt-1 text-xl font-black">{checkpointTitle(checkpoint.type)}</h2>
          <p className="mt-2 text-xs leading-5 text-[#667085]">
            {checkpointDescription(checkpoint.type, checkpoint.season)}
          </p>
        </div>
        <div className="flex gap-2 text-[10px] font-black">
          <span className="roster-count">구단 분위기 {moodLabel(mood)}</span>
          <span className="roster-count text-[#a13d2d]">언론 압박 {pressure}</span>
        </div>
      </div>
      <div className="mt-4 grid gap-2 md:grid-cols-3">
        {options.map((option) => (
          <button
            key={option.choice}
            type="button"
            className="decision-card min-h-0"
            onClick={() => void onResolve(option.choice)}
          >
            <strong>{option.label}</strong>
            <span>{option.description}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function checkpointOptions(type: SeasonNarrativeCheckpoint['type']): readonly {
  readonly choice: SeasonNarrativeChoice;
  readonly label: string;
  readonly description: string;
}[] {
  if (type === 'OWNER_PRESEASON') {
    return [
      {
        choice: 'REBUILD',
        label: '육성 우선',
        description: '8위 이내 목표 · 선수 95억 / 육성 55억 / 운영 30억',
      },
      {
        choice: 'CONTEND',
        label: '가을야구',
        description: '5위 이내 목표 · 선수 120억 / 육성 35억 / 운영 25억',
      },
      {
        choice: 'CHAMPIONSHIP',
        label: '우승 도전',
        description: '2위 이내 목표 · 선수 150억 / 육성 25억 / 운영 20억',
      },
    ];
  }
  if (type === 'PRESS_POSTSEASON') {
    return [
      {
        choice: 'TAKE_RESPONSIBILITY',
        label: '결과는 내 책임',
        description: '구단주와 팬에게 책임지는 태도를 보입니다.',
      },
      {
        choice: 'STAY_BALANCED',
        label: '차분하게 평가',
        description: '성과와 문제를 과장 없이 설명합니다.',
      },
      {
        choice: 'PROTECT_TEAM',
        label: '선수단 보호',
        description: '비판을 단장이 받고 감독과 선수를 감쌉니다.',
      },
    ];
  }
  return [
    {
      choice: 'PROMISE_RESULTS',
      label: '성과를 약속',
      description: '팬과 구단주의 기대를 끌어올리는 강한 답변입니다.',
    },
    {
      choice: 'STAY_BALANCED',
      label: '계획대로 간다',
      description: '과장 없이 현재 운영 방향을 설명합니다.',
    },
    {
      choice: 'PROTECT_TEAM',
      label: '선수단 보호',
      description: '외부 압박보다 감독과 선수의 안정에 힘을 싣습니다.',
    },
  ];
}

function checkpointTitle(type: SeasonNarrativeCheckpoint['type']): string {
  return {
    OWNER_PRESEASON: '개막 전 구단주 면담',
    PRESS_PRESEASON: '개막 전 기자회견',
    PRESS_MIDSEASON: '시즌 중반 기자회견',
    PRESS_POSTSEASON: '시즌 종료 기자회견',
  }[type];
}

function checkpointDescription(type: SeasonNarrativeCheckpoint['type'], season: number): string {
  if (type === 'OWNER_PRESEASON') {
    return `${season}시즌 목표를 정하면 구단주가 그 방향에 맞춰 선수 보수·육성·운영 예산을 배분합니다.`;
  }
  if (type === 'PRESS_PRESEASON') return `${season}시즌을 앞두고 구단의 방향을 발표합니다.`;
  if (type === 'PRESS_MIDSEASON') return `${season}시즌 전반기 평가와 후반기 계획을 답합니다.`;
  return `${season}시즌 결과를 정리하고 책임과 다음 계획을 설명합니다.`;
}

function mediaPressure(game: GameState): '낮음' | '보통' | '높음' {
  const owner = game.career?.ownerConfidence ?? 50;
  const goal = game.clubFinances?.find((entry) => entry.teamId === game.selectedTeamId)?.ownerGoal;
  if (owner < 40 || goal === 'CHAMPIONSHIP') return '높음';
  if (owner >= 65 && goal === 'REBUILD') return '낮음';
  return '보통';
}

function moodLabel(value: number): '침체' | '보통' | '좋음' {
  if (value < 40) return '침체';
  if (value >= 65) return '좋음';
  return '보통';
}
