import type { DeviceId, HLC } from '../events/types';

export function nextHLC(prev: HLC, deviceId: DeviceId): HLC {
  const now = Date.now();
  if (now > prev.wallTime) return { wallTime: now, logical: 0, deviceId };
  return { wallTime: prev.wallTime, logical: prev.logical + 1, deviceId };
}

export function receiveHLC(local: HLC, remote: HLC, deviceId: DeviceId): HLC {
  const now = Date.now();
  const maxWall = Math.max(now, local.wallTime, remote.wallTime);
  if (maxWall === local.wallTime && maxWall === remote.wallTime) {
    return { wallTime: maxWall, logical: Math.max(local.logical, remote.logical) + 1, deviceId };
  }
  if (maxWall === local.wallTime) return { wallTime: maxWall, logical: local.logical + 1, deviceId };
  if (maxWall === remote.wallTime) return { wallTime: maxWall, logical: remote.logical + 1, deviceId };
  return { wallTime: maxWall, logical: 0, deviceId };
}

export function compareHLC(a: HLC, b: HLC): number {
  if (a.wallTime !== b.wallTime) return a.wallTime - b.wallTime;
  if (a.logical !== b.logical) return a.logical - b.logical;
  return a.deviceId < b.deviceId ? -1 : a.deviceId > b.deviceId ? 1 : 0;
}

export const EPOCH_HLC: HLC = { wallTime: 0, logical: 0, deviceId: '' };
