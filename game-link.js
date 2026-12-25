/* GameLink: connects a browser game to the game server.
 *
 *   const net = new GameLink({ game: "my-game", title: "My Game", maxPlayers: 8 });
 *   net.on("ready", () => startPlaying());
 *   net.play("Player name");
 *
 * Send:    net.me(data)        your own position and so on; others see it in player.me
 *          net.say(data, to)   an event, such as a shot (leave out "to" for everyone)
 *          net.set(key, value) something the whole match shares, such as a score
 * Read:    net.id, net.players (Map of id -> {id, name, me}), net.state, net.ping
 *          net.runsBots        true in the one browser that moves the bots right now
 * Events:  ready, lost, join(player), leave(player), me(player), say(data, fromId), set(key, value)
 */
const ADDRESS_KEY = "gameserver.address";
const RETRY_MS = 3000;
const PING_MS = 2000;

const COPY = {
  address: ["Connect to the server", "Paste the server address. You only do this once."],
  connecting: ["Connecting", "Finding a match for you."],
  pending: ["Waiting for approval", "The server owner has to approve this game. You join by yourself when it happens."],
  offline: ["The server is not answering", "Trying again by itself. Check the address if this keeps happening."],
  blocked: ["This game is not allowed", "The server owner has blocked it or removed it."],
  busy: ["The server is busy", "Too many new games are waiting. Trying again by itself."],
};

/** Turns whatever was pasted into a WebSocket address, or null if it makes no sense. */
export function socketAddress(text) {
  const typed = text.trim();
  if (!typed) return null;
  const local = /^(\w+:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/i.test(typed);
  try {
    const url = new URL(/^\w+:\/\//.test(typed) ? typed : `https://${typed}`);
    if (!local && !url.hostname.includes(".")) return null;
    return `${local ? "ws" : "wss"}://${url.host}/play`;
  } catch {
    return null;
  }
}

const storage = {
  read() { try { return localStorage.getItem(ADDRESS_KEY) ?? ""; } catch { return ""; } },
  write(value) { try { localStorage.setItem(ADDRESS_KEY, value); } catch { /* private mode: ask again next time */ } },
};

const PANEL = `
<style>
  :host { --paper: oklch(98.8% 0.007 95); --ink: oklch(20% 0.014 255); --muted: oklch(47% 0.014 255);
    --edge: oklch(83% 0.04 88); --pear: oklch(87% 0.175 96); --pear-deep: oklch(72% 0.16 92);
    --focus: oklch(50% 0.17 250); --error: oklch(52% 0.19 27); --veil: oklch(20% 0.014 255 / 0.6);
    --face: "Chillax", ui-rounded, system-ui, sans-serif; }
  .veil { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; padding: 16px; background: var(--veil); font: 500 16px/1.5 var(--face); color: var(--ink); }
  [hidden] { display: none !important; }
  .panel { box-sizing: border-box; width: min(100%, 26rem); padding: 24px; border-radius: 24px; background: var(--paper); display: grid; gap: 12px; }
  h2, p { margin: 0; } h2 { font-size: 1.44rem; line-height: 1.1; letter-spacing: -0.03em; } p { color: var(--muted); }
  form { display: grid; gap: 12px; } label { font-weight: 600; }
  input { box-sizing: border-box; width: 100%; height: 48px; padding: 0 14px; border: 1px solid var(--muted); border-radius: 14px; background: var(--paper); color: inherit; font: inherit; }
  button { min-height: 44px; border: 0; border-radius: 16px; padding: 0 16px; font: inherit; font-weight: 600; color: inherit; cursor: pointer; }
  .go { background: var(--pear); box-shadow: 0 4px 0 var(--pear-deep); } .go:hover { background: oklch(from var(--pear) calc(l + 0.03) c h); }
  .go:active { transform: translateY(3px); box-shadow: 0 1px 0 var(--pear-deep); }
  .change { background: none; justify-self: start; padding: 0; text-decoration: underline; }
  .wrong { color: var(--error); } :focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
</style>
<div class="veil" hidden><div class="panel" role="dialog" aria-labelledby="t">
  <h2 id="t"></h2><p class="text" role="status"></p>
  <form hidden><label for="a">Server address</label>
    <input id="a" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url" placeholder="https://server.example.ts.net">
    <p class="wrong" role="alert" hidden>That does not look like a server address.</p>
    <button class="go">Connect</button></form>
  <button class="change" type="button">Change address</button>
</div></div>`;

class LinkPanel {
  constructor(onAddress) {
    const host = document.createElement("div");
    this.root = host.attachShadow({ mode: "open" });
    this.root.innerHTML = PANEL;
    document.body.append(host);
    this.find = (selector) => this.root.querySelector(selector);
    // Typing here must not steer the game underneath.
    for (const type of ["keydown", "keyup"]) host.addEventListener(type, (event) => event.stopPropagation());
    this.find("form").addEventListener("submit", (event) => {
      event.preventDefault();
      const text = this.find("input").value.trim();
      const valid = Boolean(socketAddress(text));
      this.find(".wrong").hidden = valid;
      if (valid) onAddress(text);
    });
    this.find(".change").addEventListener("click", () => onAddress(null));
  }

  show(name) {
    const [title, text] = COPY[name];
    const asking = name === "address";
    this.find(".veil").hidden = false;
    this.find("h2").textContent = title;
    this.find(".text").textContent = text;
    this.find("form").hidden = !asking;
    this.find(".change").hidden = asking;
    if (asking) {
      this.find("input").value = storage.read();
      this.find("input").focus();
    }
  }

  hide() { this.find(".veil").hidden = true; }
}

export class GameLink {
  constructor({ game, title = game, maxPlayers = 8, mode = "default" }) {
    this.options = { game, title, maxPlayers, mode };
    this.listeners = {};
    this.panel = new LinkPanel((address) => this.#useAddress(address));
    this.#reset();
    document.addEventListener("visibilitychange", () => this.#sendVisibility());
    setInterval(() => this.#send({ t: "ping", n: performance.now() }), PING_MS);
  }

  on(event, listener) {
    (this.listeners[event] ??= []).push(listener);
    return this;
  }

  /** Joins a match. The player is asked for the server address the first time. */
  play(name) {
    this.name = name;
    this.playing = true;
    if (socketAddress(storage.read())) this.#connect();
    else this.panel.show("address");
  }

  stop() {
    this.playing = false;
    this.#disconnect();
    this.panel.hide();
  }

  me(data) { this.#send({ t: "me", d: data }); }
  say(data, to) { this.#send(to === undefined ? { t: "say", d: data } : { t: "say", d: data, to }); }
  set(key, value) { this.#send({ t: "set", k: key, v: value }); }
  get connected() { return this.id !== null; }
  get runsBots() { return this.connected && this.botRunner === this.id; }

  #reset() {
    this.id = null;
    this.botRunner = null;
    this.ping = null;
    this.players = new Map();
    this.state = {};
  }

  #useAddress(address) {
    this.#disconnect();
    if (address === null) return this.panel.show("address");
    storage.write(address);
    this.#connect();
  }

  #disconnect() {
    clearTimeout(this.retry);
    const socket = this.socket;
    this.socket = null; // its late events are ignored from here on
    socket?.close();
    if (this.connected) this.#lose();
  }

  #lose() {
    this.#reset();
    this.#emit("lost");
  }

  #connect() {
    this.#disconnect();
    this.panel.show("connecting");
    const socket = new WebSocket(socketAddress(storage.read()));
    this.socket = socket;
    let refused = null;
    socket.onopen = () => socket.send(JSON.stringify({
      t: "hello", ...this.options, name: this.name, url: location.origin === "null" ? "" : location.origin + location.pathname,
    }));
    socket.onmessage = ({ data }) => {
      if (socket !== this.socket) return;
      const message = JSON.parse(data);
      if (message.t === "refused") refused = message.why;
      else this.#receive(message);
    };
    socket.onclose = () => {
      if (socket !== this.socket) return;
      if (this.connected) this.#lose();
      this.panel.show(refused ?? "offline");
      if (refused !== "blocked") this.retry = setTimeout(() => this.#connect(), RETRY_MS);
    };
  }

  #receive(message) {
    const player = this.players.get(message.id);
    switch (message.t) {
      case "pending":
        this.panel.show("pending");
        break;
      case "welcome":
        this.id = message.id;
        this.botRunner = message.botRunner;
        this.state = message.state;
        this.players = new Map(message.players.map((other) => [other.id, other]));
        this.panel.hide();
        this.#sendVisibility();
        this.#emit("ready");
        break;
      case "join": {
        const joined = { id: message.id, name: message.name, me: null };
        this.players.set(joined.id, joined);
        this.#emit("join", joined);
        break;
      }
      case "leave":
        this.players.delete(message.id);
        if (player) this.#emit("leave", player);
        break;
      case "me":
        if (player) {
          player.me = message.d;
          this.#emit("me", player);
        }
        break;
      case "say":
        this.#emit("say", message.d, message.id);
        break;
      case "set":
        this.state[message.k] = message.v;
        this.#emit("set", message.k, message.v);
        break;
      case "botRunner":
        this.botRunner = message.id;
        break;
      case "pong":
        this.ping = Math.round(performance.now() - message.n);
        break;
    }
  }

  #sendVisibility() { this.#send({ t: "visible", v: !document.hidden }); }
  #send(message) { if (this.connected && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }
  #emit(event, ...values) { for (const listener of this.listeners[event] ?? []) listener(...values); }
}
