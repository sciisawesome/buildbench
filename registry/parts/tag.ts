import type { Handle } from '../../src/framework/types';

export function tag(handle: Handle, name: string): Handle {
  const object = handle as { name?: string };
  object.name = name;
  return handle;
}
