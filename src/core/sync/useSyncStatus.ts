import { useSyncExternalStore } from 'react';
import { getSyncStatus, subscribeSyncStatus } from './syncEngine';

export function useSyncStatus() {
  return useSyncExternalStore(subscribeSyncStatus, getSyncStatus);
}
