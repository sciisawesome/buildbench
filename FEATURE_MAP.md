# BuildBench feature map

## Header
- Build and Drive are the only tabs.
- The potato mark returns to nightlab.dev.
- Instant Build seats every part. Reset clears the bench. Instant Build, Reset, and Reframe are plain text actions.

## Look
- Matches the Multi Potato Heads entrance: white page, Mochiy Pop One for the title and Zen Maru Gothic for the rest, plain text with no boxes.
- Light, floor shadow and room reflections are set in `src/view/studio.ts`. Colors are the `page`, `clay*` and `road*` tokens in `src/view/palette.ts`. Type and page colors are at the top of `src/styles.css`.
- `src/framework/sink-three.ts` rounds every part's edges inside its original dimensions.
- Tray pictures are drawn from the real parts when the page loads, so they cannot drift from the model.

## Build
- 21 steps in six subsystems: Frame, Suspension, Drivetrain, Steering, Brakes, Cockpit.
- Tray groups that can attach now stay highlighted. The rest stay dimmed but tappable.
- Tap a part to select it. The bench shows where that part belongs. Tap the shown place, or tap the same tray part again, to put it in place.
- If a waiting group is tapped, the hint names the tray button to tap next, highlights that button, and on a phone scrolls it into view.
- The bench does not keep a step counter or a prescribed next-part prompt.
- Click a placed part on the 3D canvas to inspect it. Remove unseats that part. Undo puts the last removal back.
- Click a fitted tray group again to toggle its placed-group note.
- After the last part seats, the tray fades and the finished car stays on the bench. The car checks its drivetrain, steering, and brakes, then the bench becomes the road and Drive controls fade in. There is no ready card and no Drive it button. Instant Build uses the same sequence.

## Drive
- Desktop gas: W or ↑. Brake: S or ↓. Steer: A D or ← →.
- Desktop Drive shows "W/↑ gas · S/↓ brake · A D or ← → steer" until the car starts moving, then hides it after the first few seconds of driving. Touch screens skip the key hint. On-screen Drive controls sit at the sides so they leave the car visible.
- Touch: Steer wheel, Brake, and Gas.
- Steer, gas, and brake take effect on the next Drive frame. Keyboard steer snaps to lock; lifting the key damps the wheel home.
- Space and Shift do not start a drift. The car stays planted, with no drift slide, mini-turbo, sparks, or side bars.
- The checkered inlay on the straight is Start/Finish. The corner text reads Lap and the running time. The timer starts when the car first moves. After lap 1 it adds Best beside it. Driving is never interrupted by a modal.
