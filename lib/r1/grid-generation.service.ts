import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  GridGenerationService,
  GridPreviewCell,
  GridPreviewTeam,
  PrintableTeamGrid,
} from './types';
import { validateGridPreview } from './validation';

interface GridRpcRow {
  idx: number;
  value: string;
  claimed_question: number | null;
}

interface GridTableRow {
  team_id: number;
  idx: number;
  value: string;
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

    async listPrintableGrids() {
      const { data: teamData, error: teamError } = await supabase
        .from('teams')
        .select('id, code, name')
        .order('code', { ascending: true });

      if (teamError) throwDatabaseError(teamError);
      const teams = (teamData ?? []) as GridPreviewTeam[];

      const { data: gridData, error: gridError } = await supabase
        .from('r1_grid_cells')
        .select('team_id, idx, value')
        .order('team_id', { ascending: true })
        .order('idx', { ascending: true });

      if (gridError) throwDatabaseError(gridError);
      const rows = (gridData ?? []) as GridTableRow[];
      if (rows.length === 0) return [];

      const cellsByTeam = new Map<number, GridPreviewCell[]>();
      for (const row of rows) {
        const cells = cellsByTeam.get(row.team_id) ?? [];
        cells.push({ idx: row.idx, value: row.value });
        cellsByTeam.set(row.team_id, cells);
      }

      const printableGrids: PrintableTeamGrid[] = teams.map((team) => {
        const cells = cellsByTeam.get(team.id) ?? [];
        validateGridPreview(cells);
        return { team, cells };
      });

      if (printableGrids.length !== teams.length) {
        throw new Error('Could not load all generated team grids.');
      }
      return printableGrids;
    },
  };
}
