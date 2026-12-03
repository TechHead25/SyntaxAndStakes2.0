import type { ReactNode } from 'react';
import { RoleGate } from '@/components/RoleGate';

export default function AuctioneerLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <RoleGate allowed={['auctioneer', 'admin']}>{children}</RoleGate>;
}
