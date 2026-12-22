export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];
export type Mm = number;
export type Deg = number;

export type ParamKey = string;
export interface ParamSpec {
  key: ParamKey;
  label: string;
  unit: 'mm' | 'deg' | 'count' | 'ratio';
  min: number;
  max: number;
  step: number;
  default: number;
  learn?: string;
}
export type ParamValues = Readonly<Record<ParamKey, number>>;

/** Typed mount points. Two ports mate only if their kinds are compatible (see MATE_RULES). */
export type PortKind =
  | 'axle-bearing'
  | 'axle-journal'
  | 'wheel-hub'
  | 'axle-wheel-seat'
  | 'kingpin-socket'
  | 'kingpin-pin'
  | 'steer-arm-pin'
  | 'tie-rod-end'
  | 'drive-anchor';

export interface Port {
  id: string;
  kind: PortKind;
  position: (p: ParamValues, b: ParamValues) => Vec3;
  axis: Vec3;
  fit?: { role: 'hole' | 'shaft'; diameterParam: ParamKey };
}

export interface MechanicalProps {
  massHint?: 'light' | 'medium';
  rotates?: boolean;
  notes?: string;
}

export type PartCategory = 'structure' | 'axle' | 'wheel' | 'steering' | 'fastener' | 'drive';

/** Phase 2 only: kernel-agnostic solid description. Declared now, never implemented in v1. */
export interface SolidRecipe {
  op: string;
  args: unknown[];
}
export interface PrintSpec {
  orientation: 'flat' | 'upright';
  bedFaceDown: Vec3;
  supportsRequired: false;
  clearanceParam?: ParamKey;
}

export interface PartPrimitive<P extends Record<string, ParamSpec> = Record<string, ParamSpec>> {
  id: string;
  name: string;
  category: PartCategory;
  params: P;
  ports: readonly Port[];
  mechanical: MechanicalProps;
  draw(p: ParamValues, ctx: BuildContext, sink: GeometrySink): PartVisual;
  exportMesh?: (p: ParamValues, ctx: BuildContext) => SolidRecipe;
  printSpec?: PrintSpec;
}

export interface BuildContext {
  build: ParamValues;
  clearance: Mm;
}

/** Kernel-agnostic drawing sink. Phase 1 = ThreeSink. Phase 2 adds ManifoldSink for export. */
export interface GeometrySink {
  box(size: Vec3, at?: Vec3): Handle;
  cylinder(radius: Mm, height: Mm, axis: 'x' | 'y' | 'z', at?: Vec3, segments?: number): Handle;
  tube(outerR: Mm, innerR: Mm, height: Mm, axis: 'x' | 'y' | 'z', at?: Vec3): Handle;
  extrudePolygon(points: readonly (readonly [number, number])[], depth: Mm, axis: 'x' | 'y' | 'z'): Handle;
  extrudePlate(
    outline: readonly (readonly [number, number])[],
    holes: readonly { x: number; y: number; r: number }[],
    depth: Mm,
  ): Handle;
  union(parts: Handle[]): Handle;
  cut(base: Handle, tools: Handle[]): Handle;
}
export type Handle = unknown;
export interface PartVisual {
  root: unknown;
}

export type JointKind = 'fixed' | 'revolute' | 'four-bar-ackermann';

export interface MotionJoint {
  id: string;
  kind: JointKind;
  a: { instance: string; port: string };
  b: { instance: string; port: string };
  driver?: 'roll' | 'steer';
  limits?: { min: Deg; max: Deg };
}

export interface MotionInput {
  rollDistance: Mm;
  steerInput: Deg;
}

export interface CheckResult {
  id: string;
  level: CheckLevel;
  message: string;
  learn?: string;
}

export interface MotionState {
  transforms: Record<string, { position: Vec3; rotation: Quat }>;
  readouts: {
    wheelRotationDeg: Deg;
    rearAxleRotationDeg: Deg;
    innerSteerDeg: Deg;
    outerSteerDeg: Deg;
    turnRadiusMm: Mm;
    groundClearanceMm: Mm;
    ackermannIdealInnerDeg: Deg;
    ackermannErrorDeg: Deg;
    steerPinionDeg: Deg;
    drivePinionDeg: Deg;
    rackShiftMm: Mm;
  };
  flags: CheckResult[];
}

export interface PartInstance {
  id: string;
  part: string;
  params?: ParamValues;
  mirror?: 'z';
}

export interface Mate {
  from: { instance: string; port: string };
  to: { instance: string; port: string };
}

export type CheckLevel = 'pass' | 'caution' | 'blocked';

export interface SolvedPose {
  position: Vec3;
  rotation: Quat;
}

export interface SolvedAssembly {
  poses: Record<string, SolvedPose>;
  ports: Record<string, Record<string, { position: Vec3; axis: Vec3; kind: PortKind }>>;
}

export interface Validation {
  id: string;
  label: string;
  run(state: MotionState, b: ParamValues, asm: SolvedAssembly): CheckResult;
}

export interface AssemblyStep {
  n: number;
  title: string;
  subsystem: string;
  add: readonly string[];
  instruction: string;
  tryThis?: string;
  takeaway: string;
  caption: string;
}

export interface AssemblyBuild {
  id: string;
  title: string;
  buildParams: readonly ParamSpec[];
  parts: readonly PartInstance[];
  mates: readonly Mate[];
  joints: readonly MotionJoint[];
  validations: readonly Validation[];
  assemblySteps: readonly AssemblyStep[];
}

export const DEFAULT_CLEARANCE: Mm = 0.3;
