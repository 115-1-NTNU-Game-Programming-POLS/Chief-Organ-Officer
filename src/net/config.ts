import type { BoardConfig } from './leaderboard.ts';

/**
 * Where the global leaderboard lives. Everything here is public by nature: anyone who plays can read it in the network log.
 * While it is empty the game hides every leaderboard control. docs/leaderboard.md says where each value comes from.
 */
export const BOARD_CONFIG: BoardConfig = {
  formUrl: '',
  entries: { name: '', value: '', time: '', level: '', mode: '' },
  sheetId: '',
  sheetTab: '',
};
