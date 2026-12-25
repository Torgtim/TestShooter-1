/* Draws the match on the canvas and keeps the score list up to date. */
import { ARENA, RADIUS, WALLS } from "./arena.js";
import { SETTINGS } from "./settings.js";

const styles = getComputedStyle(document.documentElement);
const color = (name) => styles.getPropertyValue(`--${name}`).trim();
const COLORS = Object.fromEntries(
  ["floor", "grid", "wall", "ink", "me", "person", "bot", "bullet", "health"].map((name) => [name, color(name)]),
);

export class View {
  constructor(canvas, scores) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.scores = scores;
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  resize() {
    this.density = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = innerWidth * this.density;
    this.canvas.height = innerHeight * this.density;
    this.scale = Math.max(0.55, Math.min(1.2, Math.max(innerWidth / 1300, innerHeight / 850)));
  }

  /** Screen position of the followed player, used for aiming with the mouse. */
  toScreen(point) {
    return { x: (point.x - this.camera.x) * this.scale, y: (point.y - this.camera.y) * this.scale };
  }

  follow(body) {
    const place = (center, view, size) => (view > size ? (size - view) / 2 : Math.max(0, Math.min(size - view, center - view / 2)));
    this.camera = {
      x: place(body.x, innerWidth / this.scale, ARENA.width),
      y: place(body.y, innerHeight / this.scale, ARENA.height),
    };
  }

  draw(fighters, bullets, myId) {
    const { context: c } = this;
    const zoom = this.scale * this.density;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = COLORS.wall;
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(zoom, 0, 0, zoom, -this.camera.x * zoom, -this.camera.y * zoom);

    c.fillStyle = COLORS.floor;
    c.fillRect(0, 0, ARENA.width, ARENA.height);
    c.strokeStyle = COLORS.grid;
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 100; x < ARENA.width; x += 100) { c.moveTo(x, 0); c.lineTo(x, ARENA.height); }
    for (let y = 100; y < ARENA.height; y += 100) { c.moveTo(0, y); c.lineTo(ARENA.width, y); }
    c.stroke();
    c.fillStyle = COLORS.wall;
    for (const wall of WALLS) { c.beginPath(); c.roundRect(wall.x, wall.y, wall.w, wall.h, 10); c.fill(); }

    c.fillStyle = COLORS.bullet;
    for (const bullet of bullets) { c.beginPath(); c.arc(bullet.x, bullet.y, 5, 0, Math.PI * 2); c.fill(); }
    for (const fighter of fighters) if (fighter.health > 0) this.#fighter(fighter, fighter.id === myId);
  }

  #fighter(fighter, isMe) {
    const { context: c } = this;
    c.save();
    c.translate(fighter.x, fighter.y);
    c.save();
    c.rotate(fighter.angle);
    c.fillStyle = COLORS.ink;
    c.beginPath(); c.roundRect(8, -5, 28, 10, 4); c.fill();
    c.restore();
    c.fillStyle = isMe ? COLORS.me : fighter.bot ? COLORS.bot : COLORS.person;
    c.strokeStyle = COLORS.ink;
    c.lineWidth = 3;
    c.beginPath(); c.arc(0, 0, RADIUS, 0, Math.PI * 2); c.fill(); c.stroke();

    c.fillStyle = COLORS.ink;
    c.font = `600 15px ${styles.getPropertyValue("--face")}`;
    c.textAlign = "center";
    c.fillText(fighter.name, 0, -38);
    c.beginPath(); c.roundRect(-24, -33, 48, 7, 3); c.fill();
    c.fillStyle = COLORS.health;
    c.fillRect(-23, -32, 46 * Math.max(0, fighter.health / SETTINGS.health), 5);
    c.restore();
  }

  drawScores(fighters, myId) {
    const ranked = [...fighters].sort((a, b) => b.kills - a.kills);
    this.scores.replaceChildren(...ranked.map((fighter) => {
      const item = document.createElement("li");
      if (fighter.id === myId) item.className = "mine";
      const name = document.createElement("span");
      name.textContent = fighter.bot ? `${fighter.name} (bot)` : fighter.name;
      const kills = document.createElement("span");
      kills.textContent = fighter.kills;
      item.append(name, kills);
      return item;
    }));
  }
}
