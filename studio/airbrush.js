// Pointer events and the hold timer share one clock.
export const sprayInterval = 1000 / 30;

// Airbrush Size is a nozzle control. At 100, the mist spans about 740 canvas
// pixels on an untilted, medium-pressure pass; the low end permits fine detail.
export const sprayDiameter = size => size * (1.2 + 0.062 * size);

const flow = pressure => 0.7 + 2.1 * pressure;
const holdDelay = 260;
const holdRamp = 180;

// Integral of the hold flow. Taking a difference gives each interval's dose,
// including an interval that crosses the start or the end of the ramp.
function heldMilliseconds(age) {
  const t = Math.max(0, age - holdDelay);
  return t < holdRamp ? t * t / (2 * holdRamp) : t - holdRamp / 2;
}

export function createSpray(point, time, emit) {
  let anchor = point;
  let anchorTime = time;
  let restPoint = point;
  let stillSince = time;
  let moved = false;
  let deposited = 0;

  return function advance(point, time, flush = false) {
    time = Math.max(anchorTime, time);
    // Pencil or trackpad jitter within a pixel can still be an intentional hold.
    const slop = Math.max(0.4, Math.min(1.2, point.minor * 0.04));
    if (Math.hypot(point.x - restPoint.x, point.y - restPoint.y) > slop) {
      restPoint = point;
      stillSince = time;
      moved = true;
    } else {
      point = {...point, x: restPoint.x, y: restPoint.y};
    }

    const elapsed = Math.min(100, time - anchorTime);
    const dx = point.x - anchor.x, dy = point.y - anchor.y;
    const distance = Math.hypot(dx, dy);
    const spacing = Math.max(1, Math.min(anchor.minor, point.minor) * 0.38);
    const intervals = Math.max(elapsed / sprayInterval, distance / spacing);
    if (!flush && intervals < 1) return;

    const angle = point.angle - anchor.angle;
    const turn = Math.atan2(Math.sin(2 * angle), Math.cos(2 * angle)) / 2;
    const at = t => ({
      x: anchor.x + t * dx, y: anchor.y + t * dy,
      major: anchor.major + t * (point.major - anchor.major),
      minor: anchor.minor + t * (point.minor - anchor.minor),
      angle: anchor.angle + t * turn, pressure: anchor.pressure + t * (point.pressure - anchor.pressure)
    });
    const count = flush ? Math.ceil(intervals) : Math.floor(intervals);
    const startAge = time - elapsed - stillSince;
    let previous = 0;
    for (let i = 1; i <= count; i++) {
      const next = Math.min(1, i / intervals);
      const fraction = next - previous;
      const mark = at((previous + next) / 2);
      const travel = distance * fraction / mark.minor;
      // Limit how much a decelerating hand deposits in the last fraction of a brush width.
      const movingMs = Math.min(elapsed * fraction, 110 * travel);
      const holdMs = heldMilliseconds(startAge + elapsed * next)
                   - heldMilliseconds(startAge + elapsed * previous);
      const dose = (0.60 * movingMs + holdMs) / 1000 * flow(mark.pressure) + (0.06 + 0.24 * mark.pressure) * travel;
      if (dose > 0) {
        emit(mark, dose);
        deposited += dose;
      }
      previous = next;
    }
    anchor = at(previous);
    anchorTime = time - elapsed * (1 - previous);

    // A quick tap leaves one faint spot. Drags get their paint along the path.
    if (flush && !moved) {
      const tapDose = 0.016 * flow(point.pressure);
      if (deposited < tapDose) {
        emit(point, tapDose - deposited);
        deposited = tapDose;
      }
    }
  };
}
