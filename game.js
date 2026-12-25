import { hitsWall, move, randomSpot, RADIUS } from "./arena.js";
import { balanceBots, moveBot } from "./bots.js";
import { Controls } from "./controls.js";
import { GameLink } from "./game-link.js";
import { SETTINGS } from "./settings.js";
import { View } from "./view.js";

const SEND_EVERY = 1 / 20;
const NAME_KEY = "test-shooter.name";
const byId = (id) => document.getElementById(id);

const net = new GameLink(SETTINGS);
const view = new View(byId("game"), byId("scores"));
const controls = new Controls(byId("game"));

const me = { id: null, name: "", x: 0, y: 0, angle: 0, health: 0, kills: 0, respawn: 0, reload: 0 };
const others = new Map(); // id -> fighter, gliding towards the last position we were sent
let bots = new Map();
let bullets = [];
let running = false;
let sinceSend = 0;

const round = Math.round;
const allBots = () => [...bots.values()].map((bot) => Object.assign(bot, { bot: true }));
const fighters = () => [me, ...others.values(), ...allBots()];

/* ---- Messages ---- */

const packMe = () => [round(me.x), round(me.y), +me.angle.toFixed(2), document.hidden ? 0 : me.health, me.kills];
const packBot = (bot) => [bot.id, bot.name, round(bot.x), round(bot.y), +bot.angle.toFixed(2), bot.health, bot.kills];

/** Remembers the newest position; glide() moves the fighter there smoothly. */
function aimFor(fighter, x, y, angle, health, kills) {
  const reappeared = fighter.x === undefined || (fighter.health <= 0 && health > 0);
  if (reappeared) Object.assign(fighter, { x, y });
  Object.assign(fighter, { toX: x, toY: y, angle, health, kills });
}

function receivePlayer(player) {
  if (!Array.isArray(player.me)) return;
  const fighter = others.get(player.id) ?? { id: player.id, name: player.name };
  aimFor(fighter, ...player.me);
  others.set(player.id, fighter);
}

function receiveBots(list) {
  const next = new Map();
  for (const [id, name, ...rest] of list) {
    const bot = bots.get(id) ?? { id, name, respawn: SETTINGS.respawnDelay };
    aimFor(bot, ...rest);
    next.set(id, bot);
  }
  bots = next;
}

function receive(data, from) {
  if (data.bots && from === net.botRunner) receiveBots(data.bots);
  if (data.shot) bullets.push(makeBullet(...data.shot));
  if (data.killedBy === net.id) me.kills++;
  if (net.runsBots && bots.has(data.killedBy)) bots.get(data.killedBy).kills++;
}

/* ---- Shooting. Each browser decides when its own player is hit. ---- */

const makeBullet = (owner, x, y, angle) => ({ owner, x, y, angle, life: SETTINGS.bulletLife });

function shoot(fighter, angle) {
  const reach = RADIUS + 14;
  const shot = [fighter.id, round(fighter.x + Math.cos(angle) * reach), round(fighter.y + Math.sin(angle) * reach), +angle.toFixed(3)];
  bullets.push(makeBullet(...shot));
  net.say({ shot });
}

function hurt(fighter, owner) {
  fighter.health -= SETTINGS.damage;
  if (fighter.health > 0) return;
  fighter.respawn = SETTINGS.respawnDelay;
  const news = { killedBy: owner };
  net.say(news);
  receive(news, net.id); // say() does not come back to the sender
}

function moveBullets(seconds) {
  const everyone = fighters().filter((fighter) => fighter.health > 0);
  bullets = bullets.filter((bullet) => {
    const steps = Math.ceil((SETTINGS.bulletSpeed * seconds) / 10); // small steps, so nothing is jumped over
    for (let i = 0; i < steps; i++) {
      bullet.x += (Math.cos(bullet.angle) * SETTINGS.bulletSpeed * seconds) / steps;
      bullet.y += (Math.sin(bullet.angle) * SETTINGS.bulletSpeed * seconds) / steps;
      if (hitsWall(bullet.x, bullet.y, 3)) return false;
      const hit = everyone.find((f) => f.id !== bullet.owner && Math.hypot(f.x - bullet.x, f.y - bullet.y) < RADIUS + 4);
      if (hit) {
        if (hit === me || (hit.bot && net.runsBots)) hurt(hit, bullet.owner);
        return false;
      }
    }
    bullet.life -= seconds;
    return bullet.life > 0;
  });
}

/* ---- Each frame ---- */

function moveMe(seconds) {
  if (me.health <= 0) {
    me.respawn -= seconds;
    if (me.respawn <= 0) spawn();
    return;
  }
  const walk = controls.movement();
  move(me, walk.x * SETTINGS.playerSpeed * seconds, walk.y * SETTINGS.playerSpeed * seconds);
  view.follow(me);
  const { x, y } = view.toScreen(me);
  const { angle, fire } = controls.aim(x, y);
  me.angle = angle ?? me.angle;
  me.reload -= seconds;
  if (fire && me.reload <= 0) {
    me.reload = SETTINGS.fireDelay;
    shoot(me, me.angle);
  }
}

function spawn() {
  Object.assign(me, randomSpot(), { health: SETTINGS.health });
}

function glide(fighter, seconds) {
  const part = 1 - Math.exp(-18 * seconds);
  fighter.x += (fighter.toX - fighter.x) * part;
  fighter.y += (fighter.toY - fighter.y) * part;
}

function step(seconds) {
  moveMe(seconds);
  others.forEach((other) => glide(other, seconds));
  if (net.runsBots) {
    balanceBots(bots, net.players.size + 1);
    const targets = fighters();
    for (const bot of allBots()) moveBot(bot, targets, seconds, shoot);
  } else {
    bots.forEach((bot) => glide(bot, seconds));
  }
  moveBullets(seconds);

  sinceSend += seconds;
  if (sinceSend < SEND_EVERY) return;
  sinceSend = 0;
  net.me(packMe());
  if (net.runsBots) net.say({ bots: [...bots.values()].map(packBot) });
}

let last = performance.now();
function frame(now) {
  const seconds = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (running) {
    step(seconds);
    view.follow(me);
    view.draw(fighters(), bullets, me.id);
    byId("down").hidden = me.health > 0;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function updateInfo() {
  if (!running) return;
  view.drawScores(fighters(), me.id);
  byId("ping").textContent = net.ping === null ? "" : `${net.ping} ms`;
}
setInterval(updateInfo, 250);

/* ---- Starting and stopping ---- */

function setRunning(value) {
  running = value;
  byId("hud").hidden = !value;
}

net.on("ready", () => {
  Object.assign(me, { id: net.id, kills: 0 });
  others.clear();
  bots.clear();
  bullets = [];
  net.players.forEach(receivePlayer);
  spawn();
  setRunning(true);
});
net.on("lost", () => setRunning(false));
net.on("me", receivePlayer);
net.on("leave", (player) => others.delete(player.id));
net.on("say", receive);
document.addEventListener("visibilitychange", () => { if (running) net.me(packMe()); }); // step out of the match while hidden

try { byId("name").value = localStorage.getItem(NAME_KEY) ?? ""; } catch { /* no storage: just ask */ }
byId("start").addEventListener("submit", (event) => {
  event.preventDefault();
  me.name = byId("name").value.trim() || "Player";
  try { localStorage.setItem(NAME_KEY, me.name); } catch { /* fine */ }
  document.activeElement?.blur();
  byId("menu").hidden = true;
  net.play(me.name);
});
