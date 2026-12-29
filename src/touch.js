// Capture multi-touch before the viewer's single-pointer gesture handlers.
export function installPinch(element, { begin, move }) {
  const contacts = new Map();
  let pinching = false;
  let previous = null;
  function measure() {
    const [a, b] = contacts.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"]) {
    element.addEventListener(type, event => {
      if (event.pointerType !== "touch") return;
      const id = event.pointerId;
      if (type === "pointerdown" || (type === "pointermove" && contacts.has(id))) {
        contacts.set(id, { x: event.clientX, y: event.clientY });
      } else if (type !== "pointermove") {
        contacts.delete(id);
      }
      if (contacts.size >= 2 && !pinching) {
        pinching = true;
        begin();
      }
      if (!pinching) return;
      event.stopImmediatePropagation();
      if (type === "pointerdown") element.setPointerCapture(id);
      const current = contacts.size >= 2 ? measure() : null;
      if (type === "pointermove" && current && previous?.distance > 0 && current.distance > 0) {
        move(previous, current, current.distance / previous.distance);
      }
      previous = current;
      if (!contacts.size) pinching = false;
    }, { capture: true });
  }
}
