import type { ReactNode } from 'react';
import { RoleGate } from '@/components/RoleGate';

export default function TeamLayout({ children }: { children: ReactNode }) {
  return <RoleGate allowed={['team']}>{children}</RoleGate>;
}
