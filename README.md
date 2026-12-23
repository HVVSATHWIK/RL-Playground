# Robo-Dojo

**Fight a robot that taught itself to fight, or train your own in the browser.**

[![Two robots fighting in a wooden dojo](assets/readme/fight.jpg)](https://rl-playground-gamma.vercel.app/)

### [Play it now](https://rl-playground-gamma.vercel.app/)

## What you can do

- **Fight** a Rookie, a Contender, or the Champion, with a keyboard or on a phone.
- **Train** your own robot from nothing. It fights in the background while you watch it improve, and in about 500 rounds (a few minutes) it usually beats the Contender.
- **Earn belts.** Your robot moves from white to black by winning test fights against stronger opponents.
- **Challenge a friend.** Your whole robot fits inside a link. They can open it on any device, fight it, or keep training a copy.
- **Test** robots against each other over 100 rounds, with sides swapped to keep it fair.
- **Watch** two robots fight in slow motion and see the score they give each move.

Robots are saved in your own browser, and there is no account or server. To move one to another device, use its link or export it as a file.

## How it learns

A small neural network looks at 24 numbers, such as distance, health, stamina, and whether a kick is coming. It gives each of the six moves a score, and the robot picks the highest.

- **Double DQN** with a dueling network, a replay memory, and the Adam optimizer, all written from scratch in TypeScript. There is no machine learning library.
- **It learns from both fighters.** Q-learning can use anyone's experience, so the opponent's moves are lessons too.
- **It fights a mix of opponents:** older copies of itself, a hand-written robot, and simple one-trick fighters.
- **It plays fair.** Robots cannot see an attack until 104 ms after it starts, so they have to guess sometimes, like people do.
- Training runs in a Web Worker, so the page never freezes.

## Results

100 rounds each, everyone at full strength.

| Champion against | Won |
| --- | --- |
| Rookie | 100% |
| Contender | 99% |
| Table robot | 100% |
| Rule robot | 100% |

The Champion trained for 4,000 rounds. The Table robot uses classic Q-learning with 432 situations and no network, which makes it a good yardstick for what the network adds.

## Run it

```bash
npm install
npm run dev     # http://localhost:3000
npm test
npm run build
```

To retrain the robots that ship with the game:

```bash
npx tsx scripts/train.ts 4000 brains
```

## Where things are

| | |
| --- | --- |
| `lib/qnet.ts` | The network, its gradients, and Adam |
| `lib/dqnAgent.ts` | What a robot sees, its memory, and the learning step |
| `lib/trainer.ts` | Training rounds and fair tests |
| `lib/arena.ts` | The rules of the fight |
| `components/Arena3DCanvas.tsx` | The dojo, in Three.js |

All of these are in `src/features/fight-club`.

## License

[MIT](LICENSE)
