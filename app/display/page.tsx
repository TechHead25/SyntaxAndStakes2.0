import { ProjectorDisplay } from '@/components/display/ProjectorDisplay';
import { isDevMockEnabled, type MockDisplayScenario } from '@/lib/mock';

export const dynamic = 'force-dynamic';

const VALID_SCENARIOS = new Set<MockDisplayScenario>([
  'live',
  'waiting',
  'timer',
  'paused',
  'r2_drop',
  'r3_bidding',
  'r3_awarded',
  'r3_awarded_none',
  'r3_solving',
  'board_r1',
  'board_r2',
  'board_r3',
  'board_few',
  'board_0',
  'board_1',
  'board_5',
  'board_50',
  'network_error',
]);

interface DisplayPageProps {
  searchParams: Promise<{ mockScenario?: string }>;
}

export default async function DisplayPage({ searchParams }: DisplayPageProps) {
  const devMockEnabled = isDevMockEnabled();
  let initialScenario: MockDisplayScenario = 'live';

  if (devMockEnabled) {
    const params = await searchParams;
    if (
      params.mockScenario &&
      VALID_SCENARIOS.has(params.mockScenario as MockDisplayScenario)
    ) {
      initialScenario = params.mockScenario as MockDisplayScenario;
    }
  }

  return (
    <ProjectorDisplay
      devMockEnabled={devMockEnabled}
      initialScenario={initialScenario}
    />
  );
}
