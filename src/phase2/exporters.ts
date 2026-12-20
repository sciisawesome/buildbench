/**
 * Phase 2 plugin seam. No exporters ship in v1.
 * When an exporter is registered, the UI may show download actions.
 */
export interface Exporter {
  id: 'stl-binary' | '3mf' | 'kit-zip';
  run(build: unknown, params: unknown): Promise<Blob>;
}

export const EXPORTERS: readonly Exporter[] = [];
