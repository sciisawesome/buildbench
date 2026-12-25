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
- The missing part shows as a gray shape in its place on the car. For parts under the frame the view drops down low.
- The tray offers three large cards that always fit the screen, so nothing scrolls. One matches the gray shape. Tap it, or drag it up onto the car: the part follows the finger. A touch that slides a little still counts as a tap. A sideways swipe makes the row give and spring back, and the right card hops. The right card never sits in the same place twice in a row.
- A wrong card is tried on the car (`src/view/tryout.ts`): it lands where the missing part goes, wobbles, and the car shakes it off. After two wrong tries the right card starts to hop. With reduced motion the wrong part only appears for a moment.
- The line under the tray says "Tap the missing part" at the start, then counts down: "9 parts to go".
- Click a placed part on the 3D canvas to read its note. Reset starts over.
- The camera keeps the car between the headline and the tray at any window size. The headline steps aside when someone turns or zooms the view.
- After the last part seats, the car drives off in one unbroken shot of about three seconds (`src/engine/handover.ts`). The springs bounce, the tray drops away, the car squats and pulls out with the normal driving physics, and Tater's paint broom draws a line that opens out into the road. The driver takes over at the start line with the car already rolling. Any tap or key takes over early. With reduced motion it is a quick change of view.

## Drive
- Desktop gas: W or ↑. Brake: S or ↓. Steer: A D or ← →.
- Desktop Drive shows "W/↑ gas · S/↓ brake · A D or ← → steer" until the car starts moving, then hides it after the first few seconds of driving. Touch screens skip the key hint. On-screen Drive controls sit at the sides so they leave the car visible.
- Touch: Steer wheel, Brake, and Gas.
- Steer, gas, and brake take effect on the next Drive frame. Keyboard steer snaps to lock; lifting the key damps the wheel home.
- The body tilts with hills, lifts its nose under gas, and dips under braking. The road is level around the start, so the bench floor runs straight into it.
- Tater is only in the drive-off (`src/view/tater.ts`): the broom paints the road, then Tater climbs away before the driver takes over. An early takeover sends Tater off within a second. The model is `public/tater.glb`, a copy of the crew's file. The drive works without it.
- Top speed is 10 m/s, reached in about 1.7 seconds, and a full stop from there takes about 0.6. A lap takes about 18 seconds. Above 4 m/s the steering gets calmer and the view widens slightly (not with reduced motion).
- The road floats in the white with nothing beside it. Driving off the edge ends the run (`src/engine/fall.ts`): the car tips over the rim under its own weight, lets go and tumbles down like off a cliff. Parts shake loose on the way, last built first, and fade into the white. Then it builds itself again at the start line. The lap count and clock start over; Best stays. It takes about 3.2 seconds. With reduced motion the car goes straight back to the start line.
- Space and Shift do not start a drift. The car stays planted, with no drift slide, mini-turbo, sparks, or side bars.
- The checkered inlay on the straight is Start/Finish. The corner text reads Lap and the running time. The timer starts when the car first crosses it. After lap 1 it adds Best beside it. Driving is never interrupted by a modal.
