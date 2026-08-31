'use client';

import type { GameState } from '@fo144/domain';

export default function FinancePanel({ game }: { readonly game: GameState }) {
  const finance = game.clubFinances?.find((entry) => entry.teamId === game.selectedTeamId);
  if (!finance) return null;
  const net = finance.seasonRevenueMillionsKrw - finance.seasonExpensesMillionsKrw;
  const danger = finance.cashBalanceMillionsKrw < -finance.allowedDeficitMillionsKrw;
  return (
    <section className="panel">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="panel-kicker">CLUB FINANCE</p>
          <h2 className="mt-1 text-xl font-black">구단 재정 장부</h2>
        </div>
        <span className={`source-badge ${danger ? 'text-[#a13d2d]' : ''}`}>
          {danger ? '구단주 경고' : '운영 가능'}
        </span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <FinanceMetric label="현금" value={formatMillions(finance.cashBalanceMillionsKrw)} />
        <FinanceMetric label="시즌 손익" value={formatSignedMillions(net)} />
        <FinanceMetric
          label="예상 시즌 손익"
          value={formatSignedMillions(finance.projectedSeasonProfitMillionsKrw)}
        />
        <FinanceMetric
          label="허용 적자"
          value={formatMillions(finance.allowedDeficitMillionsKrw)}
        />
      </div>
      {finance.ownerGoal ? (
        <div className="mt-4 rounded-xl border border-[#a13d2d]/15 bg-[#f7f3ea] p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[9px] font-black tracking-[0.1em] text-[#8a92a0]">
              구단주 시즌 목표
            </span>
            <strong className="text-xs text-[#a13d2d]">{ownerGoalName(finance.ownerGoal)}</strong>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[10px] text-[#667085]">
            <BudgetMetric label="선수 보수" value={finance.payrollBudgetMillionsKrw} />
            <BudgetMetric label="육성" value={finance.developmentBudgetMillionsKrw} />
            <BudgetMetric label="운영" value={finance.operationsBudgetMillionsKrw} />
          </div>
        </div>
      ) : null}
      <div className="mt-4 space-y-2 border-t border-[#172238]/10 pt-3 text-xs text-[#667085]">
        <FinanceLine label="관중 수입" value={finance.ticketRevenueMillionsKrw} />
        <FinanceLine label="광고·스폰서 수입" value={finance.sponsorRevenueMillionsKrw} />
        <FinanceLine label="포스팅 수입" value={finance.postingRevenueMillionsKrw} />
        <FinanceLine label="선수 보수 지출" value={-finance.payrollExpenseMillionsKrw} />
        <FinanceLine label="운영비 지출" value={-finance.operatingExpenseMillionsKrw} />
      </div>
      <p className="mt-3 text-[10px] leading-4 text-[#8a92a0]">
        비공개 실제 구단 재정이 아닌 세이브 전용 단순 장부입니다. 스토브리그에서 고른 광고 계약이
        다음 시즌 주간 수입에 반영됩니다.
      </p>
    </section>
  );
}

function BudgetMetric({ label, value }: { readonly label: string; readonly value?: number }) {
  return (
    <div>
      <span className="block">{label}</span>
      <strong className="mt-1 block text-[#172238]">{formatMillions(value ?? 0)}</strong>
    </div>
  );
}

function ownerGoalName(goal: 'REBUILD' | 'CONTEND' | 'CHAMPIONSHIP'): string {
  return {
    REBUILD: '육성 우선',
    CONTEND: '가을야구',
    CHAMPIONSHIP: '우승 도전',
  }[goal];
}

function FinanceMetric({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="rounded-xl bg-[#f7f3ea] px-3 py-3">
      <span className="text-[9px] font-black tracking-[0.1em] text-[#8a92a0]">{label}</span>
      <strong className="mt-1 block text-sm">{value}</strong>
    </div>
  );
}

function FinanceLine({ label, value }: { readonly label: string; readonly value: number }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <strong className={value < 0 ? 'text-[#a13d2d]' : 'text-[#172238]'}>
        {formatSignedMillions(value)}
      </strong>
    </div>
  );
}

function formatMillions(value: number): string {
  return `${(value / 100).toFixed(1)}억원`;
}

function formatSignedMillions(value: number): string {
  return `${value >= 0 ? '+' : ''}${formatMillions(value)}`;
}
