import type { LeagueSnapshot } from '@fo144/domain';
import leagueSnapshot from '@/data/snapshots/kbo-2026-08-31/league.json';
import GameClient from './game-client';

export default function Home() {
  return <GameClient snapshot={leagueSnapshot as unknown as LeagueSnapshot} />;
}
