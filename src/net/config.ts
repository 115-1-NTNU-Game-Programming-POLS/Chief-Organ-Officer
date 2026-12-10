import type { BoardConfig } from './leaderboard.ts';

/**
 * Where the global leaderboard lives. Everything here is public by nature: anyone who plays can read it in the network log.
 * While it is empty the game hides every leaderboard control. docs/leaderboard.md says where each value comes from.
 */
export const BOARD_CONFIG: BoardConfig = {
  formUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSe7xtvR6DHW-dApWqnSl3NLheAczFxUXbaW2pgiENVSkQsBvw/formResponse',
  entries: { name: 'entry.1622247051', value: 'entry.1041739160', time: 'entry.237174163', level: 'entry.1442280943', mode: 'entry.538960026', pub: 'entry.130932865', sig: 'entry.1421127506', rev: 'entry.1085843936', save: 'entry.776718708' },
  sheetId: '1Ro_3hLGtCcsJXMchkITjkaH8UABEyvbwD15LjHES9Dg',
  sheetTab: '',
};
