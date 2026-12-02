import type { ReactNode } from 'react';
import { RoleGate } from '@/components/RoleGate';

export default function DisplayLayout({ children }: { children: ReactNode }) {
  return (
    <RoleGate
      allowed={['display', 'admin', 'validator', 'judge', 'auctioneer']}
    >
      {children}
    </RoleGate>
  );
}
