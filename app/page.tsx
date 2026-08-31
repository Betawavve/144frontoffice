import type { LeagueSnapshot, PeopleBlurbsSnapshot, PeopleSnapshot } from '@fo144/domain';
import blurbsSnapshot from '@/data/editorial/people-blurbs.ko.json';
import leagueSnapshot from '@/data/snapshots/kbo-2026-season-start/league.json';
import peopleSnapshot from '@/data/snapshots/kbo-2026-season-start/people.json';
import GameClient from './game-client';

export default function Home() {
  return (
    <GameClient
      snapshot={leagueSnapshot as unknown as LeagueSnapshot}
      peopleSnapshot={peopleSnapshot as unknown as PeopleSnapshot}
      blurbsSnapshot={blurbsSnapshot as unknown as PeopleBlurbsSnapshot}
    />
  );
}
