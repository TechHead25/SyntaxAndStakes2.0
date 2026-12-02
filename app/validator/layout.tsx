import type { ReactNode } from 'react';
import { RoleGate } from '@/components/RoleGate';

export default function ValidatorLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <RoleGate allowed={['validator', 'admin']}>{children}</RoleGate>;
}
