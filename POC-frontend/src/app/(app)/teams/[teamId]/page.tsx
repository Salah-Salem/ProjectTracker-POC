import { routeId } from 'lib/route-id';
import { TeamDetail } from 'features/teams/TeamDetail';

export default async function TeamRoute({ params }: { params: Promise<{ teamId: string }> }) {
  return <TeamDetail teamId={routeId((await params).teamId)} />;
}
