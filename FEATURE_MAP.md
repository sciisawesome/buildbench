# BuildBench feature map

## Header
- Build and Drive are the only tabs.
- The logo returns to nightlab.dev.
- Reset clears the bench. Reset and Reframe are plain text actions.
- Every visit starts at the first part. Nothing is saved between visits. Test scripts can seat every part with `__KIT__.instantBuild()`.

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
- The line under the tray says "Tap the missing part" at every step.
- Click a placed part on the 3D canvas to read its note. Reset starts over.
- The camera keeps the car between the headline and the tray at any window size. The headline steps aside when someone turns or zooms the view.
- After the last part seats, the car drives off in one unbroken shot of about three seconds (`src/engine/handover.ts`). The springs bounce, the tray drops away, the car squats and pulls out with the normal driving physics, and Tater's paint broom draws a line that opens out into the road. The driver takes over at the start line with the car already rolling. Any tap or key takes over early. With reduced motion it is a quick change of view.

## Drive
- The car goes by itself and keeps getting faster, to a bit over twice its first speed (`runTopSpeed` in `src/engine/run.ts`). The driver steers: a thumb slid left or right from wherever it lands, or A D or ← →. S or ↓ brakes.
- The car only turns the way the thumb goes, and goes straight on without one (`easySteer`). The help is in how much it turns: part of a slide goes into the bend, the rest moves the car across. The road's rim catches a wheel for about a third of a second (`leanOnRim`), then the car goes over.
- Eight stretches of road break away ahead of the car (`src/engine/breaks.ts`): one side, the other, or both. The pieces shake, then drop, about 1.7 seconds before the car gets there (`src/view/loose-road.ts`). With reduced motion they are simply gone. Where the road is broken, its real edge is what the car falls off.
- Fifteen eggs stand along the road. The corner counts them as they are hit. At the end stands a giant one, about 15 seconds in. It cracks, bursts, and somebody who is "Not an egg." is standing there with the count and a Drive again button. The eggs are in `src/view/egg-scene.ts`.
- "Stay on the road!" and one line on how to steer show until someone steers. The wheel at the bottom turns with the thumb.
- Sounds are made in code (`src/ui/sound.ts`): parts landing, the wrong part, driving off, the motor, eggs, the crash, the fall. They start with the first tap, stop when the tab is hidden, and an iPhone's silent switch mutes them.
- Steer and brake take effect on the next Drive frame.
- The body tilts with hills, lifts its nose under gas, and dips under braking. The road is level around the start, so the bench floor runs straight into it.
- Tater is only in the drive-off (`src/view/tater.ts`): the broom paints the road, then Tater climbs away before the driver takes over. An early takeover sends Tater off within a second. The model is `public/tater.glb`, a copy of the crew's file. The drive works without it.
- Top speed is 10 m/s, reached in about 1.7 seconds, and a full stop from there takes about 0.6. Above 4 m/s the steering gets calmer and the view widens slightly (not with reduced motion).
- The road floats in the white with nothing beside it. Driving off the edge ends the run (`src/engine/fall.ts`): the car tips over the rim under its own weight, lets go and tumbles down like off a cliff. Parts shake loose on the way, last built first, and fade into the white. Then it builds itself again at the start line. The eggs stand up again. It takes about 2.5 seconds. With reduced motion the car goes straight back to the start line.
- Space and Shift do not start a drift. The car stays planted, with no drift slide, mini-turbo, sparks, or side bars.
- The checkered inlay on the straight is where the run starts.
