# AGENTS.md — Motion Match

Sim-specific context for AI assistants. General SceneryStack guidance:
[OpenLyceum/.github/AGENTS.md](https://github.com/OpenLyceum/.github/blob/main/AGENTS.md).

## Project

Match a target position-vs-time or velocity-vs-time graph by moving — with the
mouse on the **Simulation** screen, or in front of a PASCO Wireless Motion
Sensor (PS-3219) over Web Bluetooth on the **Motion Sensor** screen. An
independent reimplementation of PASCO's MatchGraph activity.

Architecture and rationale live in [`doc/implementation-notes.md`](doc/implementation-notes.md);
the profiles, the derivative relationship and the scoring rule are in
[`doc/model.md`](doc/model.md). Read both before changing model code.

## Key files

| File | Purpose |
|---|---|
| `src/MotionMatchConstants.ts` | Ranges, defaults, sampling, layout, chart and walker proportions |
| `src/common/model/MotionMatchModel.ts` | The whole activity: run state machine, fixed-rate sampling, scoring |
| `src/common/model/profiles.ts` | The nine curves A–I |
| `src/common/model/MotionProfile.ts` | Profile shapes + corner smoothing for velocity targets |
| `src/common/model/scoring.ts` | Fraction-in-band score (pure) |
| `src/common/model/motionMath.ts` | Least-squares derivative + windowed differentiator (pure) |
| `src/common/model/PositionSource.ts` | `TPositionSource` — the seam between the two screens |
| `src/common/model/MotionSensorSource.ts` | The PASCO link: transport choice, sampling loop, never-rejecting connect |
| `src/common/model/transportSupport.ts` | Whether this browser has Web Bluetooth / WebUSB at all |
| `src/common/model/hardware/MotionSensorDevice.ts` | `TMotionSensorDevice` — the seam between the two transports |
| `src/common/model/hardware/BluetoothMotionSensor.ts` | Web Bluetooth transport |
| `src/common/model/hardware/UsbMotionSensor.ts` | WebUSB sibling of `BluetoothMotionSensor`; same packets |
| `src/common/view/MotionMatchScreenView.ts` | **One** ScreenView, used by both screens |
| `src/common/view/MatchChartNode.ts` | bamboo chart: target, tolerance band, live trace |
| `src/common/view/PlayAreaNode.ts` | Track, sensor, walker + drag / keyboard listeners |
| `src/simulation/`, `src/sensor/` | Thin screen packages; the models are ten lines each |

## Model

### The two screens are one view

`SimulationModel` and `MotionSensorModel` differ only in which
`TPositionSource` they construct, and both screens instantiate the same
`MotionMatchScreenView`. Two options carry the entire difference:
`writablePositionProperty` (makes the walker draggable) and `sensorSource`
(adds the connection panel). **Do not fork the view.** A student should
recognise the sensor screen instantly, and sameness by construction is the only
way to guarantee that.

## Accessibility

Follows the shared [OpenLyceum accessibility convention](https://github.com/OpenLyceum/Baton/blob/main/ACCESSIBILITY.md).
A11y strings live under the `a11y` key of each locale JSON, read through `StringManager`.

- Screen summaries: `src/sensor/view/MotionSensorScreenSummaryContent.ts`, `src/simulation/view/SimulationScreenSummaryContent.ts`
- Keyboard Shortcuts dialog: `src/common/view/MotionMatchKeyboardHelpContent.ts`
- Keyboard-draggable objects: `src/common/view/PlayAreaNode.ts`

## Compliance carve-outs

None.

## Testing

| Path | Covers |
|---|---|
| `tests/common/model/MotionMatchModel.test.ts` | unit tests |
| `tests/common/model/motionMath.test.ts` | unit tests |
| `tests/common/model/profiles.test.ts` | unit tests |
| `tests/common/model/scoring.test.ts` | unit tests |
| `tests/common/model/MotionSensorSource.test.ts` | silent, failing and reconnecting sensors; missed echoes |
| `tests/common/model/Trace.test.ts` | gaps in the trace |
| `tests/common/view/` | tick labels; interrupting a run when the screen is left |
| `tests/memory-leak.test.ts` | `describeDisposalLeaks` over the sim's disposables (shared harness `tests/helpers/memoryLeak.ts`) |
| `tests/sensor/model/PascoMotionProtocol.test.ts` | unit tests |
| `tests/sensor/model/BluetoothMotionSensor.test.ts` | reads and teardown against a mocked GATT server |
| `tests/sensor/model/UsbMotionSensor.test.ts` | unit tests |
| `tests/browser/` | tab order, focus, announcements, score-card layout — `npm run test:browser` |
| `tests/fuzz/fuzz.spec.ts` | template fuzz smoke (pointer + keyboard, `?ea`) — `npm run test:fuzz` |

### Hardware testing

Needs a PS-3219, Chrome/Edge/Opera, and HTTPS or `localhost`. The panel offers
one Connect button per transport the browser supports — Bluetooth and USB — so
either can be tried without a query parameter; `?usbBringUp=probe` still claims
a USB device and reports its descriptors without sending it anything. There is
no way to exercise either transport in CI, which is why everything above them is
pure and unit tested.

```bash
npm start   # then open the Motion Sensor screen
```

`?showDiagnostics=true` prints the device's measurement list and the raw value
of every measurement each poll — the way to tell a genuine zero reading
(nothing within 0.15–4 m to echo off) from a device answering nothing at all.
`?sensorSampleRateHz=` sets how often a reading is taken, 5–50 Hz; the same
number is a slider in Preferences → Simulation, and changing it re-times a run
already in flight. `?sensorStreaming=false` forces polling on a transport that
would otherwise keep the device's own clock (USB does; Bluetooth cannot).
`?sensorRange=short` asks the device for its close-range receiver setting; the
default `device` sends no range command and leaves it on `long`, which is what it
powers up on. The command was recovered from SPARKvue's WebAssembly build, not
captured off the wire — verify `short` on hardware before making it the default.

## Development notes

`npm run test:fuzz:quick` is the check that constructs both screens in a real browser. Run it after a change to the sensor path.

### Things that will bite

- **Web Bluetooth needs a user gesture** — `requestDevice()` must be reached
  directly from the Connect button. Do not add an `await` ahead of it.
- **`connect()` never rejects.** Outcomes land on Properties. A dismissed picker
  throws `DeviceSelectionCancelled` internally and is not shown as an error.
- **A streaming device must be told to stop.** Clearing a timer silences a
  polled sensor; a streamed one keeps its own clock until `STOP_SAMPLING`
  arrives, and USB keeps it powered. `deviceIsSampling` (a stop is owed) is
  deliberately separate from `draining` (the read loop is alive) — never merge
  them.
- **Never accumulate run time in a float.** Sample times are `index × period`.
  An earlier version drifted and ended runs a sample early; tests pin it.
- **Never sample `positionProperty` for a run.** It keeps the last reading however
  old; `getCurrentPosition()` returns null when there is no current one.
- **`dispose()` must stay idempotent** — axon Properties throw on double
  dispose, and the memory-leak suite disposes twice on purpose.
- **`AxisLine` is shown only in velocity mode**; in position mode (0–2 m) it
  would sit on the bottom border and say nothing.
- **`ScreenView` throws if you set `pdomOrder` on itself** — it lives on a
  wrapper `Node`.
- **Preferences dialog is always light** — use `controlSurfaceTextColorProperty`
  there, never `textColorProperty`.
- **`LocalizedString` suffixes every leaf key**: profile `a`'s description is
  `profiles.aStringProperty`. Getting it wrong renders the literal `undefined`.
