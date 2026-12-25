/* Bots. Exactly one browser moves them at a time; the server decides which one,
 * and hands the job on when that player leaves. Everyone keeps a copy, so the
 * bots carry on from where they were. */
import { canSee, move, randomSpot } from "./arena.js";
import { SETTINGS } from "./settings.js";

const NAMES = ["Bolt", "Gizmo", "Sprocket", "Rusty", "Noodle", "Waffle", "Pixel", "Turnip"];

export const newBot = (index) => ({
  id: `bot${index}`, name: NAMES[index % NAMES.length], ...randomSpot(),
  angle: 0, health: SETTINGS.health, kills: 0, respawn: 0,
});

/** Adds or removes bots so that people and bots together reach the wanted number. */
export function balanceBots(bots, people) {
  const wanted = SETTINGS.bots ? Math.max(0, SETTINGS.fillTo - people) : 0;
  while (bots.size > wanted) bots.delete([...bots.keys()].at(-1));
  for (let i = 0; bots.size < wanted; i++) if (!bots.has(`bot${i}`)) bots.set(`bot${i}`, newBot(i));
}

export function moveBot(bot, targets, seconds, shoot) {
  if (bot.health <= 0) {
    bot.respawn -= seconds;
    if (bot.respawn <= 0) Object.assign(bot, randomSpot(), { health: SETTINGS.health });
    return;
  }
  const distance = (target) => Math.hypot(target.x - bot.x, target.y - bot.y);
  const target = targets
    .filter((other) => other.id !== bot.id && other.health > 0 && distance(other) < 620 && canSee(bot, other))
    .sort((a, b) => distance(a) - distance(b))[0];

  bot.turnIn = (bot.turnIn ?? 0) - seconds;
  if (bot.turnIn <= 0 || bot.heading === undefined) {
    bot.turnIn = 0.5 + Math.random();
    const sideways = Math.random() < 0.5 ? 1.3 : -1.3;
    bot.heading = target ? Math.atan2(target.y - bot.y, target.x - bot.x) + sideways : Math.random() * Math.PI * 2;
  }
  const before = { x: bot.x, y: bot.y };
  move(bot, Math.cos(bot.heading) * SETTINGS.botSpeed * seconds, Math.sin(bot.heading) * SETTINGS.botSpeed * seconds);
  if (Math.hypot(bot.x - before.x, bot.y - before.y) < 0.2 * SETTINGS.botSpeed * seconds) bot.turnIn = 0;

  bot.angle = target ? Math.atan2(target.y - bot.y, target.x - bot.x) : bot.heading;
  bot.reload = (bot.reload ?? SETTINGS.botFireDelay) - seconds;
  if (target && bot.reload <= 0) {
    bot.reload = SETTINGS.botFireDelay;
    shoot(bot, bot.angle + (Math.random() - 0.5) * 2 * SETTINGS.botAimError);
  }
}
