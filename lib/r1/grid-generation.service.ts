import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  GridGenerationService,
  GridPreviewCell,
  GridPreviewTeam,
} from './types';
import { validateGridPreview } from './validation';

interface GridRpcRow {
  idx: number;
  value: string;
  claimed_question: number | null;
}

function throwDatabaseError(error: { code?: string; message: string }): never {
  if (error.code === '42501') {
    throw new Error('Permission denied. Sign in as an admin to generate grids.');
  }
  throw new Error(error.message);
}

export function createSupabaseGridGenerationService(
  supabase: SupabaseClient,
): GridGenerationService {
  return {
    async generateGrids(force) {
      const { data, error } = await supabase.rpc('r1_generate_grids', {
        p_force: force,
      });
      if (error) throwDatabaseError(error);
      if (typeof data !== 'number' || !Number.isInteger(data) || data < 0) {
        throw new Error('Grid generation returned an invalid team count.');
      }
      return data;
    },

    async listPreviewTeams() {
      const { data, error } = await supabase
        .from('teams')
        .select('id, code, name')
        .order('code', { ascending: true });

      if (error) throwDatabaseError(error);
      return (data ?? []) as GridPreviewTeam[];
    },

    async getGridForTeam(teamId) {
      const { data, error } = await supabase.rpc('r1_grid', {
        p_team: teamId,
      });
      if (error) throwDatabaseError(error);

      const cells = ((data ?? []) as GridRpcRow[]).map(
        ({ idx, value }): GridPreviewCell => ({ idx, value }),
      );
      validateGridPreview(cells);
      return cells;
    },
  };
}
