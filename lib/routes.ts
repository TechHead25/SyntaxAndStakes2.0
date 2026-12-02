import fs from 'node:fs';
import path from 'node:path';

export interface ModuleRouteAvailability {
  adminR1: boolean;
  adminR1Print: boolean;
  adminR2: boolean;
  adminR3: boolean;
  validator: boolean;
  judge: boolean;
  auctioneer: boolean;
  team: boolean;
}

function hasAppPage(routeSegments: string[]): boolean {
  try {
    const pagePath = path.join(process.cwd(), 'app', ...routeSegments, 'page.tsx');
    return fs.existsSync(pagePath);
  } catch {
    return false;
  }
}

/**
 * Dynamically inspects app/ on the server so links to M3/M4/M5 modules
 * activate automatically once their branches are merged, while preventing
 * 404 navigation before integration.
 */
export function getModuleRouteAvailability(): ModuleRouteAvailability {
  return {
    adminR1: hasAppPage(['admin', 'r1']),
    adminR1Print: hasAppPage(['admin', 'r1', 'print']),
    adminR2: hasAppPage(['admin', 'r2']),
    adminR3: hasAppPage(['admin', 'r3']),
    validator: hasAppPage(['validator']),
    judge: hasAppPage(['judge']),
    auctioneer: hasAppPage(['auctioneer']),
    team: hasAppPage(['team']),
  };
}
