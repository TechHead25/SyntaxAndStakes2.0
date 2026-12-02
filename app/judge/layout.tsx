import type { ReactNode } from 'react';
import { RoleGate } from '@/components/RoleGate';

export default function JudgeLayout({ children }: { children: ReactNode }) {
  return <RoleGate allowed={['judge', 'admin']}>{children}</RoleGate>;
}
