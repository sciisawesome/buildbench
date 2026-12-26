# BuildBench feature map

## Header
- Build and Drive are the only tabs.
- The logo returns to nightlab.dev.
- Reset clears the bench. Reset and Reframe are plain text actions.
- Every visit starts at the first part. Only two things are kept on the device (`src/state/best.ts`): the best time, and that the car has been built.

## Look
- Matches the Notanegg entrance: white page, Mochiy Pop One for the title and Zen Maru Gothic for the rest, plain text with no boxes.
- Light, floor shadow and room reflections are set in `src/view/studio.ts`. Colors are the `page`, `clay*` and `road*` tokens in `src/view/palette.ts`. Type and page colors are at the top of `src/styles.css`.
- `src/framework/sink-three.ts` rounds every part's edges inside its original dimensions.
- Tray pictures are drawn from the real parts when the page loads, so they cannot drift from the model.

## Build
- Small motions show a finished subsystem; nothing spins or circles before the last part is on.
- The build is ten taps, from the ground up (`src/engine/build-steps.ts`): frame, springs, axles, motor, battery, steering rod, steering wheel, brakes, body, wheels. Parts that belong together go on together.
- The missing part shows as a see-through gray shape in its place on the car. For parts under the frame the view drops down low.
- The tray offers three large cards that always fit the screen, so nothing scrolls. One matches the gray shape. Tap it, or drag it up onto the car: the part follows the finger. A touch that slides a little still counts as a tap. A sideways swipe makes the row give and spring back, and the right card hops. The right card never sits in the same place twice in a row.
- A wrong card is tried on the car (`src/view/tryout.ts`): it lands where the missing part goes, wobbles, and the car shakes it off. After two wrong tries the right card starts to hop. With reduced motion the wrong part only appears for a moment.
- The line under the tray says "Tap the missing part" at every step. After the first finished build on a device, "Instant build" stands beside it, puts every part on and drives off.
- Click a placed part on the 3D canvas to read its note. Reset starts over.
- The headline is "How to Build a Car" and nothing else. A low window hides it. The camera keeps the car between the headline and the tray at any window size. The headline steps aside when someone turns or zooms the view.
- After the last part seats, the car drives off in one unbroken shot of about three seconds (`src/engine/handover.ts`). The springs bounce, the tray drops away, the car squats and pulls out with the normal driving physics, and Tater's paint broom draws a line that opens out into the road. The driver takes over at the start line with the car already rolling. Any tap or key takes over early. With reduced motion it is a quick change of view.

## Drive
- A race: hit 50 eggs in the shortest time (`src/engine/run.ts`). The car goes by itself, and every egg makes it a little faster, up to almost twice its first speed. The driver steers: a finger pressed left or right of the middle, for as long as it stays, or A D or ← →. S or ↓ brakes.
- The control (`src/ui/thumb-steer.ts`): on the drawn wheel its own middle counts, elsewhere the middle of the screen. Sliding changes how much it steers, and every finger is followed from the moment it lands. The help (`easySteer`): the further the finger, the more the car points across the road, at about the same sideways speed however fast it goes. Letting go ends that move, and the car goes straight on in line with the road. It never follows a bend by itself. The road is flat right to the edge, and nothing holds the car on it.
- Ten stretches of road break away ahead of the car on every lap (`src/engine/breaks.ts`): one side, the other, or both. The pieces shake, then drop, about 1.7 seconds before the car gets there, and are back by the next lap (`src/view/loose-road.ts`). With reduced motion they are simply gone.
- Thirty-three gold eggs stand on a lap, and the ones that were hit come back for the next. The corners show the count and the clock, which stops at the 50th egg. Then a giant white egg drops onto the road ahead. The car runs into it, it cracks and bursts, and somebody who is "Not an egg." is standing there with the time, the best time and a Drive again button. The eggs are in `src/view/egg-scene.ts`. The best time is kept on the device (`src/state/best.ts`).
- "Hit 50 eggs, fast!" and one line on how to steer show until someone steers. The wheel at the bottom turns with the finger.
- Sounds are made in code (`src/ui/sound.ts`): parts landing, the wrong part, driving off, the motor, eggs, the crash, the fall. They start with the first tap, stop when the tab is hidden, and an iPhone's silent switch mutes them.
- Steer and brake take effect on the next Drive frame.
- The body tilts with hills, lifts its nose under gas, and dips under braking. The road is level around the start, so the bench floor runs straight into it.
- Tater is only in the drive-off (`src/view/tater.ts`): the broom paints the road, then Tater climbs away before the driver takes over. An early takeover sends Tater off within a second. The model is `public/tater.glb`, a copy of the crew's file. The drive works without it.
- Top speed is 10 m/s, reached in about 1.7 seconds, and a full stop from there takes about 0.6. Above 4 m/s the steering gets calmer and the view widens slightly (not with reduced motion).
- The road floats in the white with nothing beside it. Driving off the edge costs time (`src/engine/fall.ts`): the car tips over the edge under its own weight, lets go and tumbles down like off a cliff. Parts shake loose on the way, last built first, and fade into the white. Then it builds itself again at the start line. The eggs so far are lost, so it takes fifty in one go, and the clock keeps running. It takes about 2.5 seconds. With reduced motion the car goes straight back to the start line.
- Space and Shift do not start a drift. The car stays planted, with no drift slide, mini-turbo, sparks, or side bars.
- The checkered inlay on the straight is where the run starts.
