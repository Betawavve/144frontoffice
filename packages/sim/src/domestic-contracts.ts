import type { GameState, PlayerId } from '@fo144/domain';

const NON_FA_MULTI_YEAR_MESSAGE =
  '라이트 규칙에서는 비FA 국내 선수 다년계약을 지원하지 않습니다. 다년계약은 FA 시장에서만 가능합니다.';

export function domesticExtensionQuote(
  _state: GameState,
  _playerId: PlayerId,
  _years: number,
): never {
  throw new Error(NON_FA_MULTI_YEAR_MESSAGE);
}

export function submitDomesticExtensionOffer(
  _state: GameState,
  _playerId: PlayerId,
  _years: number,
  _annualSalaryMillionsKrw: number,
): never {
  throw new Error(NON_FA_MULTI_YEAR_MESSAGE);
}
