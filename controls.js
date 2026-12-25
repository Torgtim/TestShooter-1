/* Keyboard and mouse, or two thumbs on a touch screen: left moves, right aims and fires. */
const STICK = 60;
const KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export class Controls {
  constructor(canvas) {
    this.held = new Set();
    this.mouse = { x: 0, y: 0, down: false, used: false };
    this.sticks = new Map(); // pointer id -> {side, startX, startY, x, y}

    addEventListener("keydown", (event) => { if (KEYS[event.code]) { this.held.add(event.code); event.preventDefault(); } });
    addEventListener("keyup", (event) => this.held.delete(event.code));
    addEventListener("blur", () => this.release());
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    canvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse") Object.assign(this.mouse, { x: event.clientX, y: event.clientY, down: true, used: true });
      else {
        const side = event.clientX < innerWidth / 2 ? "move" : "aim";
        this.sticks.set(event.pointerId, { side, startX: event.clientX, startY: event.clientY, x: 0, y: 0 });
      }
    });
    addEventListener("pointermove", (event) => {
      if (event.pointerType === "mouse") return Object.assign(this.mouse, { x: event.clientX, y: event.clientY, used: true });
      const stick = this.sticks.get(event.pointerId);
      if (!stick) return;
      const dx = event.clientX - stick.startX;
      const dy = event.clientY - stick.startY;
      const reach = Math.max(STICK, Math.hypot(dx, dy));
      Object.assign(stick, { x: dx / reach, y: dy / reach });
    });
    for (const type of ["pointerup", "pointercancel"]) addEventListener(type, (event) => {
      this.sticks.delete(event.pointerId);
      if (event.pointerType === "mouse") this.mouse.down = false;
    });
  }

  release() {
    this.held.clear();
    this.sticks.clear();
    this.mouse.down = false;
  }

  #stick(side) { return [...this.sticks.values()].find((stick) => stick.side === side); }

  /** Direction to walk in, never longer than 1. */
  movement() {
    const stick = this.#stick("move");
    if (stick) return stick;
    let x = 0, y = 0;
    for (const code of this.held) { x += KEYS[code][0]; y += KEYS[code][1]; }
    const length = Math.hypot(x, y) || 1;
    return { x: x / length, y: y / length };
  }

  /** Where to aim, and whether to fire. angle is null when nothing has changed. */
  aim(screenX, screenY) {
    const stick = this.#stick("aim");
    if (stick) {
      const pushed = Math.hypot(stick.x, stick.y) > 0.25;
      return { angle: pushed ? Math.atan2(stick.y, stick.x) : null, fire: pushed };
    }
    if (!this.mouse.used) return { angle: null, fire: false };
    return { angle: Math.atan2(this.mouse.y - screenY, this.mouse.x - screenX), fire: this.mouse.down };
  }
}
