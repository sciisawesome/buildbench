import type { AssemblyStep } from '../../../src/framework/types';

function step(
  n: number,
  subsystem: string,
  title: string,
  add: readonly string[],
  caption: string,
): AssemblyStep {
  return {
    n,
    subsystem,
    title,
    add,
    instruction: caption,
    takeaway: caption,
    caption,
  };
}

export const CAR_LESSON: readonly AssemblyStep[] = [
  step(1, 'Frame', 'Chassis ladder frame', ['chassis'], 'Every car starts with a stiff frame to hold the axles, drivetrain, and steering in alignment.'),
  step(2, 'Frame', 'Rear cradle & front bulkhead', ['cradle'], 'Rigid cross-mounts anchor moving parts so driving forces do not twist the frame.'),
  step(3, 'Suspension', 'Rear coil springs & trailing arms', ['susp-rl', 'susp-rr'], 'Springs decouple the rear wheels from the frame so bumps do not bounce the car off the road.'),
  step(4, 'Suspension', 'Front suspension arms & coil springs', ['susp-fl', 'susp-fr'], 'Front springs keep both steering tires planted across uneven pavement.'),
  step(5, 'Suspension', 'Suspension mount pins', ['susp-pins'], 'Pins lock the springs to the frame while letting each arm pivot smoothly over dips.'),
  step(6, 'Drivetrain', 'Compact battery pack', ['battery'], 'Stored electrical energy powers the drive motor without needing an external push.'),
  step(7, 'Drivetrain', 'Electric drive motor', ['motor'], 'The motor converts stored energy into continuous rotational torque.'),
  step(8, 'Drivetrain', 'Driveshaft', ['driveshaft'], 'A rigid shaft carries torque from the motor straight back to the rear axle.'),
  step(9, 'Drivetrain', 'Rear axle & differential gear', ['rear-axle'], 'Meshing gears turn driveshaft spin into forward rotation at the rear wheels.'),
  step(10, 'Drivetrain', 'Axle bearings & retaining collars', ['bearings'], 'Low-friction bearings let the rear axle spin freely under full motor load.'),
  step(11, 'Steering', 'Steering rack & brass end-caps', ['rack', 'caps'], 'A toothed sliding rack converts rotational input into side-to-side motion.'),
  step(12, 'Steering', 'Pinion gear & steering column', ['steer-pinion', 'column'], 'The pinion meshes with the rack so turning the shaft slides it left and right.'),
  step(13, 'Steering', 'Left & right tie-rods', ['link-l', 'link-r'], 'Tie-rods link both ends of the sliding rack directly to the front wheel hubs.'),
  step(14, 'Steering', 'Kingpins & steering knuckles', ['kingpin-l', 'kingpin-r', 'knuckle-l', 'knuckle-r'], 'Knuckles pivot on vertical kingpins so both front wheels turn together cleanly.'),
  step(15, 'Steering', 'Tilted brass cockpit steering wheel', ['steer-wheel'], 'The steering wheel gives you leverage to rotate the column and aim both front tires.'),
  step(16, 'Brakes', 'Brake rotors', ['rotor-fl', 'rotor-fr', 'rotor-rl', 'rotor-rr'], 'Spinning metal discs bolted to each hub give the brakes a surface to grip.'),
  step(17, 'Brakes', 'Brake calipers', ['caliper-fl', 'caliper-fr', 'caliper-rl', 'caliper-rr'], 'When you press Brake, calipers squeeze the spinning rotors to turn speed into stopping friction.'),
  step(18, 'Cockpit', 'Flush-mounted birch cockpit seat', ['seat'], 'Bolted directly to the chassis floor so the driver sits low and centered.'),
  step(19, 'Cockpit', 'Open-cockpit cutaway birch body', ['body'], 'A light wooden shell frames the car while leaving the drivetrain, suspension, and steering visible.'),
  step(20, 'Cockpit', 'Rear left & right rubber tires', ['wheel-rl', 'wheel-rr'], 'Grippy rubber tires transfer rear-axle torque directly onto the asphalt.'),
  step(21, 'Cockpit', 'Front left & right steering tires', ['wheel-fl', 'wheel-fr'], 'Front tires translate knuckle angle into clean cornering grip.'),
  step(22, 'Cockpit', 'Brushed-brass hubcaps', ['hub-fl', 'hub-fr', 'hub-rl', 'hub-rr'], 'Hubcaps lock the wheels onto the axles so the car is ready for real roads.'),
];
