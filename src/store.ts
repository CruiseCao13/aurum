import {accounts, entries} from './fixtures.ts';
import type {Account, Currency, Entry} from './core.ts';

export const storageKey = 'aurum.v1';
export type Theme = 'system' | 'light' | 'dark' | 'aurum';
export type Language = 'system' | 'en' | 'zh';
export interface State {
  schema: 1;
  prefs: {theme: Theme; language: Language; currency: Currency; privacy: boolean};
  accounts: Account[];
  entries: Entry[];
  history: {at: string; action: 'save' | 'archive' | 'post' | 'undo'; id: string; before?: Account | Entry[]}[];
  feedback: string[];
}
export type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
export function initial(): State {
  return {schema:1, prefs:{theme:'system', language:'system', currency:'SGD', privacy:false}, accounts, entries, history:[], feedback:[]};
}
export function load(storage: StoragePort): State {
  const raw = storage.getItem(storageKey);
  if (!raw) return initial();
  const state = JSON.parse(raw);
  if (state.schema !== 1 || !Array.isArray(state.accounts) || !Array.isArray(state.entries) ||
    !Array.isArray(state.history) || !Array.isArray(state.feedback) ||
    !['system','light','dark','aurum'].includes(state.prefs?.theme) ||
    !['system','en','zh'].includes(state.prefs?.language) ||
    !['SGD','USD','CNY'].includes(state.prefs?.currency) || typeof state.prefs?.privacy !== 'boolean') {
    throw new Error('unreadable');
  }
  return state;
}
export function save(storage: StoragePort, state: State) {
  storage.setItem(storageKey, JSON.stringify(state));
}
