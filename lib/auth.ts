/**
 * Team authentication email domain.
 * Centralized here pending supervisor confirmation of D15 (supabase/README.md §7).
 */
export const TEAM_EMAIL_DOMAIN = 'teams.syntax-stakes.example.com';

const TEAM_CODE_PATTERN = /^[A-Za-z0-9-]{1,20}$/;

export function normalizeTeamCode(code: string): string {
  return code.trim().toLowerCase();
}

export function isValidTeamCode(code: string): boolean {
  return TEAM_CODE_PATTERN.test(code.trim());
}

export function teamCodeToEmail(code: string): string {
  return `${normalizeTeamCode(code)}@${TEAM_EMAIL_DOMAIN}`;
}
