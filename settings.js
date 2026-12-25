/* The game's own rules. The server knows nothing about these. */
export const SETTINGS = {
  game: "test-shooter", // short id: lower case letters, digits and dashes
  title: "Test Shooter",
  maxPlayers: 8,

  bots: true,
  fillTo: 4, // bots fill the match up to this many, and leave as people join

  health: 100,
  damage: 25,
  playerSpeed: 260,
  botSpeed: 170,
  bulletSpeed: 720,
  bulletLife: 1.1,
  fireDelay: 0.22,
  botFireDelay: 0.75,
  botAimError: 0.16,
  respawnDelay: 2,
};
