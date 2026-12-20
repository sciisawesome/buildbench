import { PARTS } from '../../registry/parts';
import type { PartPrimitive } from './types';

export function partById(id: string): PartPrimitive | undefined {
  return PARTS.find((part) => part.id === id);
}

export function requirePart(id: string): PartPrimitive {
  const part = partById(id);
  if (!part) throw new Error(`Unknown part ${id}`);
  return part;
}
