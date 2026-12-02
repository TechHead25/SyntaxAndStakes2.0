import type { GridPreviewCell, PrintableTeamGrid } from './types';

export interface PrintGridSheet {
  id: string;
  teamId: number | null;
  teamCode: string;
  teamName: string;
  cells: GridPreviewCell[];
}

export function buildPrintGridSheets(
  grids: readonly PrintableTeamGrid[],
  spareCopyCount: number,
): PrintGridSheet[] {
  if (!Number.isSafeInteger(spareCopyCount) || spareCopyCount < 0) {
    throw new Error('Spare copy count must be a non-negative integer.');
  }

  const blankCells = Array.from({ length: 15 }, (_, idx) => ({
    idx,
    value: '',
  }));
  return [
    ...grids.map(({ team, cells }) => ({
      id: `team-${team.id}`,
      teamId: team.id,
      teamCode: team.code,
      teamName: team.name,
      cells,
    })),
    ...Array.from({ length: spareCopyCount }, (_, index) => ({
      id: `spare-${index + 1}`,
      teamId: null,
      teamCode: '',
      teamName: '',
      cells: blankCells.map((cell) => ({ ...cell })),
    })),
  ];
}
