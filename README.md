# Snaketopia

A cheerful 3D snake arena on a sunny desert island. Steer your striped snake, eat candy-coloured bits to grow, and trick the computer snakes into bonking into you so they burst into a trail of snacks.

![Snaketopia gameplay](docs/screenshot.png)

No ads, no purchases, no accounts. It's a single web page.

## Play

Open the [welcome page](welcome.html), or go straight to the game at [`index.html`](index.html).

Because the page loads its scripts as files, serve the folder rather than double-clicking it:

```bash
python3 -m http.server 8123
```

Then visit <http://localhost:8123/welcome.html>.

## Play together

The [`server/`](server) folder runs one shared island for up to 12 players. Everyone opens the same address, types a name and taps **Play together**. The menu shows a code for the next person to scan. Come and go as you like: there are no rounds.

```bash
cd server
npm install
node server.js          # quick try, needs Node 18+
sudo ./install.sh       # or: install it as a service that starts on boot
```

It listens on port 8090. See [`server/README.md`](server/README.md) for the firewall, settings and updating.

## How to play

| | Desktop | Touch |
|---|---|---|
| Steer | Mouse or arrow keys | Drag anywhere |
| Zoom (speed boost) | Hold click or Space | Hold the **Zoom** button |

- Eat bits to grow longer.
- If another snake's head bumps into your body, it bursts and leaves a trail of bits behind. Gobble them up.
- If *your* head bumps into another snake, it's game over.
- Crossing your own body is safe.
- Zooming is fast, but it uses up your tail.

Pick one of eight snake patterns and how the other snakes behave:

- **Sleepy**: slow, careless, and they stay small.
- **Playful**: the default, with a bit of chasing.
- **Sneaky**: more snakes, they hunt you, and they can outgrow you.

Your longest snake, chosen pattern and sound setting are saved in your browser.

## Project layout

| File | What it does |
|---|---|
| `index.html` | The game page: canvas, HUD and menus |
| `game.js` | Drawing (three.js), input, sound and menus |
| `sim.js` | The rules. No graphics, so it also runs in Node |
| `net.js` | Shows the shared island when playing together |
| `server/` | The server for playing together, and its installer |
| `welcome.html` | Landing page that links into the game |

### Writing your own snake brain

`sim.js` keeps the rules separate from the graphics, so you can run the simulation headless:

```js
const { Sim } = require('./sim.js');
```

A "brain" is any function `(snake, sim) => { angle, boost }`. `sim.sense(snake)` returns a fixed-size view of the world around a snake, ready to feed a trained model. Swap in your own with `snake.brain = myBrain`.
