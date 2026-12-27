// The driver's procedures, step by step, in the real order. Pure data and functions (no three.js, no DOM).
//
// A step:
//   id       stable id
//   title    what a driver's checklist says (short)
//   detail   one or two sentences on *why*, for a clever child, factually right
//   control  the control id the player uses for this step, or null (a step where the player waits or watches)
//   value    the control value the step wants, when it is a single value (for a lever range it is left out: see title).
//            It may be a function (state, controls) => value when the value depends on the situation: the door side
//            at a station is `value: (state) => state.station.side`. Use stepValue(step, state, controls) to read it.
//   where    'cab1RearWall' | 'desk' | 'outside' | null : where that control is
//   watch    (state, controls) => string | null : a short live reading while waiting or watching, else null
//   done     (state, controls) => boolean
//   latch    true on steps that are passed once and not asked again (the brake test, the wait for air): see currentStep
//
// Every step points at exactly one control (or none), so a hint can always point at one thing.

const bar = (x) => x.toFixed(1)
const NONE = Object.freeze({})
const hasTrain = (s) => !!(s.rake && s.rake.coupled)
function doorText(s) {
  const d = s.doors
  if (d.closed) return 'Doors closed and locked'
  const open = Math.max(d.left, d.right)
  return open >= 1 ? `Doors open on the ${d.left > d.right ? 'left' : 'right'}` : `Doors ${Math.round(open * 100)} % open`
}

export const PROCEDURES = {
  // ------------------------------------------------------------------------------------------------------------------
  startup: [
    {
      id: 'battery', title: 'Battery main switch ON',
      detail: 'The battery gives 110 volts for the control circuits, the lights and the computers. Nothing else on the locomotive can be switched on without it.',
      control: 'battery', value: 1, where: 'cab1RearWall',
      watch: (s) => (s.batteryOn ? `Battery ${Math.round(s.busVoltage)} V` : null),
      done: (s) => s.batteryOn,
    },
    {
      id: 'deskKey', title: "Driver's key ON: activate the desk",
      detail: 'The locomotive has two cabs, but only one desk may give orders. The key tells the control system which desk is the active one.',
      control: 'deskKey', value: 1, where: 'desk',
      watch: () => null,
      done: (s) => s.activeCab !== 0,
    },
    {
      id: 'displays', title: 'Wait for the displays',
      detail: 'The control computers and the screens start up, like a computer at home. The driver waits until they show the state of the locomotive.',
      control: null, where: null,
      watch: (s) => (s.displaysUp < 1 ? `Displays starting ${Math.round(s.displaysUp * 100)} %` : 'Displays ready'),
      done: (s) => s.displaysUp >= 1,
    },
    {
      id: 'panto', title: 'Pantograph UP',
      detail: 'Compressed air pushes the pantograph up to the wire. After a night there is none left, so a small battery-driven auxiliary compressor first pumps the pantograph circuit to 3.5 bar. The rear pantograph rises; the voltmeter jumps to 15 kV when it touches the wire.',
      control: 'panto', value: 1, where: 'desk',
      watch: (s) => {
        const p = s.panto[0].cmd ? s.panto[0] : s.panto[1]
        if (p.contact) return `Line voltage ${s.primaryVoltage.toFixed(1)} kV`
        if (p.h > 0) return `Pantograph rising ${Math.round(p.h * 100)} %`
        if (p.cmd) return `Pantograph air ${bar(s.pantoAir)} / 3.5 bar`
        return null
      },
      done: (s) => s.panto[0].contact || s.panto[1].contact,
    },
    {
      id: 'mcb', title: 'Main circuit breaker ON',
      detail: 'The main circuit breaker is the big switch on the roof between the pantograph and the transformer. Closing it lets 15,000 volts into the transformer: the auxiliary converter starts, the battery is charged and the main compressor begins to pump.',
      control: 'mcb', value: 1, where: 'desk',
      watch: (s) => (s.mcbClosed ? (s.auxConverterOn ? 'Auxiliary converter running' : 'Auxiliary converter starting') : `Line voltage ${s.primaryVoltage.toFixed(1)} kV`),
      done: (s) => s.mcbClosed,
    },
    {
      id: 'mainAir', title: 'Wait for the main reservoir: 8.5 bar',
      detail: 'The brakes work with compressed air stored in the main reservoirs. The compressor needs about a minute here (several minutes on the real locomotive) and switches off by itself at 10 bar.',
      control: null, where: null, latch: true,
      watch: (s) => `Main reservoir ${bar(s.mainRes)} / 8.5 bar`,
      done: (s) => s.mainRes >= 8.5,
    },
    {
      id: 'brakeTestApply', title: 'Brake test: brake valve to full service',
      detail: 'Before every run the driver proves that the brakes work. Pull the brake valve to full service: it lets air out of the brake pipe, and falling pipe pressure is the order to brake.',
      control: 'trainBrake', value: 1, where: 'desk', latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} bar`,
      done: (s, c = NONE) => c.trainBrake >= 1 || (s.brakePipe <= 3.6 && s.brakeCyl >= 3.5),
    },
    {
      id: 'brakeTestCylinders', title: 'Brake test: watch the brake cylinders rise',
      detail: 'The brake pipe must fall from 5.0 to 3.5 bar and the brake cylinders must fill to about 3.8 bar: that is the air pressing the brake pads on the discs.',
      control: null, where: null, latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} bar, brake cylinder ${bar(s.brakeCyl)} / 3.8 bar`,
      done: (s) => s.brakePipe <= 3.6 && s.brakeCyl >= 3.5,
    },
    {
      id: 'brakeTestRelease', title: 'Brake test: brake valve to release',
      detail: 'Push the brake valve back to the running position. It refills the brake pipe from the main reservoir, and rising pipe pressure is the order to release.',
      control: 'trainBrake', value: 0, where: 'desk', latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} bar`,
      done: (s, c = NONE) => c.trainBrake === 0 || (s.brakePipe >= 4.9 && s.brakeCyl <= 0.2),
    },
    {
      id: 'brakeTestPipe', title: 'Brake test: watch the pipe return to 5.0 bar',
      detail: 'The brake pipe must come back to 5.0 bar and the brake cylinders must empty to 0. Now the driver knows the brakes apply and release.',
      control: null, where: null, latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} / 5.0 bar, brake cylinder ${bar(s.brakeCyl)} bar`,
      done: (s) => s.brakePipe >= 4.9 && s.brakeCyl <= 0.2,
    },
    {
      id: 'lights', title: 'Signal lights ON',
      detail: 'Three white lights at the front and two red ones at the rear show everybody which way the locomotive is going. Without them it may not move.',
      control: 'headlights', value: 1, where: 'desk',
      watch: () => null,
      done: (s) => s.lights.head >= 1,
    },
  ],

  // ------------------------------------------------------------------------------------------------------------------
  depart: [
    {
      id: 'points', title: 'Set the points for the depot exit',
      detail: "The depot road joins the main line at a set of points. They must lie towards the depot road before the locomotive runs over them; if they lie the other way the wheels force the blades open and damage them (a 'run-through').",
      control: 'points', value: 'spur', where: 'outside',
      watch: (s) => (s.points === 'spur' ? 'Points: depot road' : 'Points: main line'),
      done: (s) => s.pos.edge !== 'spur' || s.points === 'spur',
    },
    {
      id: 'reverser', title: 'Reverser to V (forward)',
      detail: 'The reverser tells the traction converters which way the motors turn. V is forward seen from this cab, R is backward. It only moves at a stand with the power lever at 0.',
      control: 'reverser', value: 1, where: 'desk',
      watch: () => null,
      done: (s) => s.reverser !== 0,
    },
    {
      id: 'parkingBrake', title: 'Release the parking brake',
      detail: 'The parking brake is held on by strong springs and pushed off by air, so it holds even when all the air has leaked away. It needs at least 4.8 bar in the main reservoir to release.',
      control: 'parkingBrake', value: 0, where: 'desk',
      watch: (s) => (s.mainRes < 4.8 ? `Main reservoir ${bar(s.mainRes)} / 4.8 bar` : null),
      done: (s) => !s.parkingBrakeApplied,
    },
    {
      id: 'releaseTrainBrake', title: 'Brake valve to release',
      detail: 'The brake pipe must be at 5.0 bar and the brake cylinders empty. The locomotive refuses to give power while the brake pipe is below 4.7 bar. With coaches on, the pipe fills more slowly and their brakes need a quarter of a minute to let go.',
      control: 'trainBrake', value: 0, where: 'desk',
      watch: (s) => (hasTrain(s) ? `Brake pipe ${bar(s.brakePipe)} / 5.0 bar, train brake cylinders ${bar(s.rake.brakeCyl)} bar` : `Brake pipe ${bar(s.brakePipe)} / 5.0 bar`),
      done: (s) => s.brakePipe >= 4.7 && (!hasTrain(s) || s.rake.brakeCyl <= 0.3),
    },
    {
      id: 'doorsClosed', title: 'Doors closed',
      detail: 'A passenger train may only start when every door is shut and locked. The locomotive gives no power until the doors report closed.',
      control: 'doors', value: 0, where: 'desk',
      watch: (s) => doorText(s),
      done: (s) => !hasTrain(s) || s.doors.closed,
    },
    {
      id: 'releaseLocoBrake', title: 'Direct brake off',
      detail: "The direct brake fills the locomotive's own brake cylinders straight from the main reservoir. It holds the locomotive at a stand and is let go just before moving off.",
      control: 'locoBrake', value: 0, where: 'desk',
      watch: (s) => `Brake cylinder ${bar(s.brakeCyl)} bar`,
      done: (s) => s.brakeCyl <= 0.3,
    },
    {
      id: 'power', title: 'Power lever forward, gently',
      detail: 'Push the power lever forward a little and the motors start to pull. Keep to 20 km/h on the depot road. With the Sifa switched on, let go of its pedal and press it again at least every 30 seconds to show you are awake, or the locomotive brakes by itself.',
      control: 'throttle', where: 'desk',
      watch: (s) => (s.tractionInhibit ? `No power: ${s.tractionInhibit}` : `${Math.round(s.te)} kN, ${Math.round(s.speedKmh)} km/h`),
      done: (s) => s.speedKmh > 1,
    },
  ],

  // ------------------------------------------------------------------------------------------------------------------
  stop: [
    {
      id: 'powerOff', title: 'Power lever to 0',
      detail: 'First take the power off. The locomotive rolls a very long way by itself: steel wheels on steel rails have very little resistance.',
      control: 'throttle', value: 0, where: 'desk',
      watch: (s) => `${Math.round(s.te)} kN`,
      done: (s, c = NONE) => !(c.throttle > 0) && s.te <= 1,
    },
    {
      id: 'brake', title: 'Brake valve: a service application',
      detail: 'The electric brake does most of the work: the motors run as generators and feed electricity back into the wire. Below about 8 km/h it fades and the brake discs take over.',
      control: 'trainBrake', where: 'desk',
      watch: (s) => `${Math.round(s.speedKmh)} km/h, electric brake ${Math.round(Math.max(0, -s.te))} kN, brake cylinder ${bar(s.brakeCyl)} bar`,
      done: (s) => s.speedKmh < 0.5 || s.brakeCyl > 0.3 || s.te < -5,
    },
    {
      id: 'standstill', title: 'Come to a stand',
      detail: 'Ease the brake a little just before the stop so it is soft, and watch the speedometer go to 0.',
      control: null, where: null,
      watch: (s) => `${Math.round(s.speedKmh)} km/h`,
      done: (s) => s.speedKmh < 0.05,
    },
    {
      id: 'secure', title: 'Apply the direct brake',
      detail: "At a stand the driver holds the locomotive with the direct brake, which fills the locomotive's own brake cylinders straight from the main reservoir.",
      control: 'locoBrake', value: 1, where: 'desk',
      watch: (s) => `Brake cylinder ${bar(s.brakeCyl)} bar`,
      done: (s, c = NONE) => (c.locoBrake >= 0.5 && s.brakeCyl >= 1.5) || s.parkingBrakeApplied,
    },
  ],

  // ------------------------------------------------------------------------------------------------------------------
  changeEnds: [
    {
      id: 'standstill', title: 'Stop the locomotive',
      detail: 'The driver may only leave the desk when the locomotive stands still.',
      control: null, where: null,
      watch: (s) => `${Math.round(s.speedKmh)} km/h`,
      done: (s) => s.speedKmh < 0.05,
    },
    {
      id: 'hold', title: 'Brake valve to full service',
      detail: 'The brakes must hold the locomotive while nobody sits at a desk. With the brake pipe at 3.5 bar the cylinders stay filled.',
      control: 'trainBrake', value: 1, where: 'desk', latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} bar, brake cylinder ${bar(s.brakeCyl)} bar`,
      done: (s) => s.brakePipe <= 3.7 && s.brakeCyl >= 3.0,
    },
    {
      id: 'powerZero', title: 'Power lever to 0',
      detail: 'The power lever must be at 0 before the reverser can be moved.',
      control: 'throttle', value: 0, where: 'desk', latch: true,
      watch: () => null,
      done: (s, c = NONE) => !c.throttle,
    },
    {
      id: 'reverserZero', title: 'Reverser to 0',
      detail: 'The key can only be turned off with the reverser at 0. That makes sure a desk is never left ready to move.',
      control: 'reverser', value: 0, where: 'desk', latch: true,
      watch: () => null,
      done: (s) => s.reverser === 0,
    },
    {
      id: 'keyOff', title: "Driver's key OFF",
      detail: 'This desk is switched off. The pantograph stays up and the main circuit breaker stays closed, so the compressor and the battery charger keep running.',
      control: 'deskKey', value: 0, where: 'desk', latch: true,
      watch: () => null,
      done: (s, c, mem) => {
        if (mem && s.activeCab) mem.fromCab = s.activeCab
        return s.activeCab === 0
      },
    },
    {
      id: 'keyOn', title: "Walk to the other cab, driver's key ON",
      detail: 'Walk through the machine room, past the converters and the cooling towers, to the cab at the other end and turn the key there. That desk now gives the orders.',
      control: 'deskKey', value: 1, where: 'desk',
      watch: () => null,
      done: (s, c, mem) => s.activeCab !== 0 && (!mem || mem.fromCab == null || s.activeCab !== mem.fromCab),
    },
    {
      id: 'reverser', title: 'Reverser to V (forward)',
      detail: 'V is always forward seen from the cab you sit in, so the locomotive will now run the other way.',
      control: 'reverser', value: 1, where: 'desk',
      watch: () => null,
      done: (s) => s.reverser !== 0,
    },
    {
      id: 'release', title: 'Brake valve to release',
      detail: 'Wait for 5.0 bar in the brake pipe and empty brake cylinders. Then power as usual.',
      control: 'trainBrake', value: 0, where: 'desk',
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} / 5.0 bar`,
      done: (s) => s.brakePipe >= 4.7,
    },
  ],

  // ------------------------------------------------------------------------------------------------------------------
  stationStop: [
    {
      id: 'brakeToStand', title: 'Brake to a stand at the stop board (H)',
      detail: 'The H board shows where the front of the train must stop so that every door is at the platform. Brake early and gently: a train of 350 tonnes needs several hundred metres.',
      control: 'trainBrake', where: 'desk', latch: true,
      watch: (s) => {
        const st = s.station
        if (!st) return `${Math.round(s.speedKmh)} km/h`
        if (st.distance < -10) return `${st.name}: stop board overrun by ${Math.round(-st.distance)} m`
        return `${st.name}: stop board in ${Math.round(Math.max(0, st.distance))} m, ${Math.round(s.speedKmh)} km/h`
      },
      done: (s) => s.speedKmh < 0.05 && !!s.station && s.station.atPlatform,
    },
    {
      id: 'releaseDoors', title: 'Release the doors on the platform side',
      detail: 'The driver releases only the doors on the platform side; the passengers then open them. On the other side there is nothing but track, so those doors stay locked.',
      control: 'doors', value: (s) => (s.station ? s.station.side : 1), where: 'desk', latch: true,
      watch: (s) => (s.station ? `${s.station.name}: platform on the ${s.station.side < 0 ? 'left' : 'right'}` : null),
      done: (s) => !!s.station && (s.station.side < 0 ? s.doors.left : s.doors.right) > 0,
    },
    {
      id: 'boarding', title: 'Wait for the passengers: 20 s',
      detail: 'People get off first, then the others get on. The timetable gives the train a short stop; the driver uses it to look at the gauges.',
      control: null, where: null, latch: true,
      watch: (s) => (s.doors.openFor > 0 ? `Boarding: ${Math.max(0, Math.ceil(20 - s.doors.openFor))} s` : 'Doors opening'),
      done: (s) => s.doors.openFor >= 20,
    },
    {
      id: 'closeDoors', title: 'Close the doors',
      detail: 'A warning tone sounds, then the doors shut and lock. It takes about four seconds.',
      control: 'doors', value: 0, where: 'desk', latch: true,
      watch: (s) => doorText(s),
      done: (s, c = NONE) => c.doors === 0 || s.doors.closed,
    },
    {
      id: 'doorsShut', title: 'Wait until the doors are closed',
      detail: 'Only when every door reports closed and locked does the locomotive give power again.',
      control: null, where: null, latch: true,
      watch: (s) => doorText(s),
      done: (s) => s.doors.closed,
    },
    {
      id: 'releaseBrake', title: 'Brake valve to release',
      detail: 'The brake pipe goes back to 5.0 bar and the brakes of the coaches let go, the last coach a little after the first.',
      control: 'trainBrake', value: 0, where: 'desk', latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} / 5.0 bar, train brake cylinders ${bar(s.rake.brakeCyl)} bar`,
      done: (s) => s.brakePipe >= 4.7,
    },
    {
      id: 'power', title: 'Power lever forward: depart',
      detail: 'Pull away gently so that nobody in the coaches falls over, then build up to the line speed.',
      control: 'throttle', where: 'desk',
      watch: (s) => (s.tractionInhibit ? `No power: ${s.tractionInhibit}` : `${Math.round(s.te)} kN, ${Math.round(s.speedKmh)} km/h`),
      done: (s) => s.speedKmh > 1,
    },
  ],

  // ------------------------------------------------------------------------------------------------------------------
  coupleTrain: [
    {
      id: 'bufferUp', title: 'Buffer up to the train, below 5 km/h',
      detail: 'Roll up to the coaches at walking pace until the buffers touch. Faster than 5 km/h is a hard shunt: it throws the passengers about and can break the couplers.',
      control: 'throttle', where: 'desk',
      watch: (s) => (s.rake.gap === null ? 'The train is not ahead' : `Train in ${s.rake.gap.toFixed(1)} m, ${s.speedKmh.toFixed(1)} km/h`),
      done: (s) => s.buffered || !!s.rake.coupled,
    },
    {
      id: 'couple', title: 'Couple: screw coupling and air hoses',
      detail: 'Outside, between the buffers: the screw coupling is hung on the hook and tightened, the brake pipe hoses are joined and their cocks opened. Only then does the air reach the brakes of the coaches.',
      control: 'coupling', value: 1, where: 'outside',
      watch: () => null,
      done: (s) => !!s.rake.coupled,
    },
    {
      id: 'chargeValve', title: 'Brake valve to release',
      detail: 'The brake pipe of the coaches is empty. In the release position the brake valve fills the whole train from the main reservoir.',
      control: 'trainBrake', value: 0, where: 'desk', latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} / 5.0 bar`,
      done: (s, c = NONE) => c.trainBrake === 0 || s.brakePipe >= 4.9,
    },
    {
      id: 'chargePipe', title: 'Wait for the brake pipe: 5.0 bar',
      detail: 'Five coaches hold much more air than the locomotive alone, so this takes about half a minute and the compressor may start. No power before the pipe is full.',
      control: null, where: null, latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} / 5.0 bar, at the last coach ${bar(s.rake.brakePipe)} bar`,
      done: (s) => s.brakePipe >= 4.9 && s.rake.brakePipe >= 4.9,
    },
    {
      id: 'brakeTestApply', title: 'Brake test: brake valve to full service',
      detail: 'A newly coupled train must prove that the brakes of every coach obey the brake pipe before it may run.',
      control: 'trainBrake', value: 1, where: 'desk', latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} bar`,
      done: (s, c = NONE) => c.trainBrake >= 1 || (s.brakePipe <= 3.6 && s.rake.brakeCyl >= 3.5),
    },
    {
      id: 'brakeTestCylinders', title: "Brake test: watch the train's cylinders rise",
      detail: 'The brake pipe falls to 3.5 bar and the brake cylinders of the coaches fill to about 3.8 bar: the pads now grip the discs on every axle.',
      control: null, where: null, latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} bar, train brake cylinders ${bar(s.rake.brakeCyl)} / 3.8 bar`,
      done: (s) => s.brakePipe <= 3.6 && s.rake.brakeCyl >= 3.5,
    },
    {
      id: 'brakeTestRelease', title: 'Brake test: brake valve to release',
      detail: 'Now the other half of the test: the brakes must also let go again.',
      control: 'trainBrake', value: 0, where: 'desk', latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} bar`,
      done: (s, c = NONE) => c.trainBrake === 0 || (s.brakePipe >= 4.9 && s.rake.brakeCyl <= 0.2),
    },
    {
      id: 'brakeTestReleased', title: "Brake test: watch the train's cylinders fall",
      detail: 'The pipe returns to 5.0 bar and the cylinders of the coaches empty. A passenger brake lets go slowly, in about a quarter of a minute.',
      control: null, where: null, latch: true,
      watch: (s) => `Brake pipe ${bar(s.brakePipe)} / 5.0 bar, train brake cylinders ${bar(s.rake.brakeCyl)} bar`,
      done: (s) => s.brakePipe >= 4.9 && s.rake.brakeCyl <= 0.2,
    },
  ],

  // ------------------------------------------------------------------------------------------------------------------
  shutdown: [
    {
      id: 'standstill', title: 'Stop at the stabling place',
      detail: 'A locomotive is shut down only when it stands still, clear of the points.',
      control: null, where: null,
      watch: (s) => `${Math.round(s.speedKmh)} km/h`,
      done: (s) => s.speedKmh < 0.05,
    },
    {
      id: 'parkingBrake', title: 'Apply the parking brake',
      detail: 'The spring parking brake holds without air and without electricity, so the locomotive cannot roll away in the night while the air slowly leaks out.',
      control: 'parkingBrake', value: 1, where: 'desk',
      watch: () => null,
      done: (s) => s.parkingBrakeApplied,
    },
    {
      id: 'powerZero', title: 'Power lever to 0',
      detail: 'The power lever must be at 0 before the reverser can be moved.',
      control: 'throttle', value: 0, where: 'desk',
      watch: () => null,
      done: (s, c = NONE) => !c.throttle,
    },
    {
      id: 'reverserZero', title: 'Reverser to 0',
      detail: 'With the reverser at 0 the traction converters are blocked: the locomotive cannot give power.',
      control: 'reverser', value: 0, where: 'desk',
      watch: () => null,
      done: (s, c = NONE) => s.reverser === 0 && !c.reverser,
    },
    {
      id: 'lightsOff', title: 'Signal lights OFF',
      detail: 'A stabled locomotive in the depot shows no running lights, and they would drain the battery.',
      control: 'headlights', value: 0, where: 'desk',
      watch: () => null,
      done: (s, c = NONE) => s.lights.head === 0 && !c.headlights,
    },
    {
      id: 'mcbOff', title: 'Main circuit breaker OFF',
      detail: 'Always open the main circuit breaker before lowering the pantograph. The breaker is built to interrupt the current; the pantograph is not, it would draw an arc from the wire.',
      control: 'mcb', value: 0, where: 'desk',
      watch: () => null,
      done: (s) => !s.mcbClosed,
    },
    {
      id: 'pantoDown', title: 'Pantograph DOWN',
      detail: 'The pantograph folds down in about 3 seconds and the voltmeter falls to 0: the locomotive is cut off from the wire.',
      control: 'panto', value: 0, where: 'desk',
      watch: (s) => {
        const h = Math.max(s.panto[0].h, s.panto[1].h)
        return h > 0 ? `Pantograph lowering ${Math.round(h * 100)} %` : 'Pantograph down'
      },
      done: (s) => !s.panto[0].cmd && !s.panto[1].cmd && s.panto[0].h === 0 && s.panto[1].h === 0,
    },
    {
      id: 'keyOff', title: "Driver's key OFF",
      detail: 'The desk is switched off and the driver takes the key along.',
      control: 'deskKey', value: 0, where: 'desk',
      watch: () => null,
      done: (s, c = NONE) => s.activeCab === 0 && !c.deskKey,
    },
    {
      id: 'batteryOff', title: 'Battery main switch OFF',
      detail: 'With the charger off, everything left on would drain the battery. Switching it off keeps enough charge to raise the pantograph next morning.',
      control: 'battery', value: 0, where: 'cab1RearWall',
      watch: (s) => (s.batteryOn ? `Battery ${Math.round(s.busVoltage)} V` : null),
      done: (s) => !s.batteryOn,
    },
  ],
}

/** The procedures, in the order of a session, and their names for a menu. */
export const PROCEDURE_ORDER = ['startup', 'depart', 'stationStop', 'stop', 'changeEnds', 'coupleTrain', 'shutdown']
export const PROCEDURE_TITLES = {
  startup: 'Start-up', depart: 'Departure', stationStop: 'Station stop', stop: 'Stopping', changeEnds: 'Changing ends',
  coupleTrain: 'Coupling the train', shutdown: 'Shutting down',
}
/** What follows by itself when a procedure is complete (the rest are chosen on request). A station stop repeats. */
export const PROCEDURE_NEXT = { startup: 'depart', depart: 'stationStop', stationStop: 'stationStop', coupleTrain: 'depart' }

// A procedure starts again from the top (its latched steps are forgotten) when this is true.
const RESTART = {
  startup: (s) => !s.batteryOn,
  changeEnds: (s) => s.speedKmh > 0.5,
  coupleTrain: (s) => !s.rake.coupled && !s.buffered,  // away from the train
}
// ... or when the train has moved this far (m) since the first latched step was passed. This does not depend on the
// procedure being looked at all the time, so a procedure chosen again later starts fresh.
const RESTART_AFTER_MOVING = { changeEnds: 1, coupleTrain: 1, stationStop: 35 }

/** The value a step wants for its control (resolves a function value), or undefined. */
export function stepValue(step, state, controls = NONE) {
  return typeof step.value === 'function' ? step.value(state, controls) : step.value
}

// Progress of the latched steps, kept per sim.state object so that currentStep can stay a plain function.
const memory = new WeakMap()
function memFor(state, name) {
  let m = memory.get(state)
  if (!m) memory.set(state, (m = {}))
  return m[name] ?? (m[name] = { passed: new Set(), data: {}, odo: null })
}

function firstOpen(name, state, controls) {
  const steps = PROCEDURES[name]
  if (!steps) throw new Error(`Unknown procedure '${name}'`)
  const m = memFor(state, name)
  const far = RESTART_AFTER_MOVING[name]
  if (RESTART[name]?.(state, controls) || (far !== undefined && m.odo !== null && Math.abs(state.odometer - m.odo) > far)) {
    m.passed.clear(); m.data = {}; m.odo = null
  }
  for (let i = 0; i < steps.length; i++) {
    const st = steps[i]
    if (st.latch && m.passed.has(st.id)) continue
    if (st.done(state, controls, m.data)) {
      if (st.latch) { m.passed.add(st.id); if (m.odo === null) m.odo = state.odometer }
      continue
    }
    return i
  }
  return steps.length
}

/**
 * The first step of the procedure that is not yet done, or null when all are.
 * Steps are taken in order. A step marked `latch` counts once it has been done after everything before it (so the
 * brake test is not asked again when the brakes are used later); every other step is checked live, so if for example
 * the main circuit breaker trips, the procedure points at it again.
 */
export function currentStep(procedureName, state, controls = NONE) {
  const steps = PROCEDURES[procedureName]
  const i = firstOpen(procedureName, state, controls)
  return i < steps.length ? steps[i] : null
}

/** Where the procedure stands: { name, index, total, step, complete }. index = number of steps done. */
export function procedureProgress(procedureName, state, controls = NONE) {
  const steps = PROCEDURES[procedureName]
  const i = firstOpen(procedureName, state, controls)
  return { name: procedureName, index: i, total: steps.length, step: i < steps.length ? steps[i] : null, complete: i >= steps.length }
}

/** Forget the latched progress of one procedure (or of all) for this state: start it from the top. */
export function restartProcedure(state, procedureName) {
  const m = memory.get(state)
  if (!m) return
  if (procedureName) delete m[procedureName]
  else memory.delete(state)
}
