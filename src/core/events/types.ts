export type DeviceId = string;

export interface HLC {
  wallTime: number;
  logical: number;
  deviceId: DeviceId;
}

export type EntityType =
  | 'transaction'
  | 'envelope'
  | 'account'
  | 'category'
  | 'recurringRule'
  | 'balanceSnapshot'
  | 'scenario'
  | 'yearlyGoal';

export type Op = 'create' | 'update' | 'delete';

export interface Event<P = unknown> {
  id: string;
  deviceId: DeviceId;
  hlc: HLC;
  createdAt: number; // display/debug only — never used for ordering
  entityType: EntityType;
  entityId: string;
  op: Op;
  payload: P;
  schemaVersion: number;
  synced: 0 | 1;
}
