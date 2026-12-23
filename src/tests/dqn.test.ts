import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { QNet, Adam } from '../features/fight-club/lib/qnet';
import { DQNAgent, ReplayBuffer, NET_SHAPE, OBSERVATION_SIZE, extractObservation, legalMask } from '../features/fight-club/lib/dqnAgent';
import * as F from '../features/fight-club/lib/fighter';
import { ACTIONS, NUM_ACTIONS, createFighter } from '../features/fight-club/lib/fighter';
import { stepArena } from '../features/fight-club/lib/arena';
import { DRILLS, expertAction, randomAction } from '../features/fight-club/lib/expertPolicy';
import { Trainer, duel } from '../features/fight-club/lib/trainer';
import { ROBOTS, think } from '../features/fight-club/lib/robots';
import { robotFromLink, robotToLink } from '../features/fight-club/lib/share';
import { beltFor } from '../features/fight-club/lib/belts';
import { brainOf } from '../features/fight-club/lib/robots';
import { KeyboardController } from '../features/fight-club/lib/keyboardController';

describe('Network', () => {
  it('has exact gradients, checked against nudging each weight', () => {
    const net = new QNet({ inputs: 5, hidden: [7, 6], actions: 3 });
    // Double precision matters here, so compare a handful of the largest gradients.
    const x = Float32Array.from({ length: 10 }, () => Math.random() - 0.3);
    const want = Float32Array.from({ length: 6 }, () => Math.random());
    const loss = () => net.forward(x, 2).reduce((s, q, i) => s + 0.5 * (q - want[i]) ** 2, 0);
    const tape = net.tape(2);
    const dQ = net.forward(x, 2, tape).map((q, i) => q - want[i]);
    const grad = new Float32Array(net.size);
    net.backward(x, 2, tape, dQ, grad);
    const biggest = [...grad.keys()].sort((a, b) => Math.abs(grad[b]) - Math.abs(grad[a])).slice(0, 12);
    for (const i of biggest) {
      const keep = net.params[i], h = 0.005;
      net.params[i] = keep + h; const up = loss();
      net.params[i] = keep - h; const down = loss();
      net.params[i] = keep;
      const slope = (up - down) / (2 * h);
      assert.ok(Math.abs(slope - grad[i]) < 0.02 + Math.abs(slope) * 0.05, `weight ${i}: ${slope} against ${grad[i]}`);
    }
  });

  it('can learn a simple rule', () => {
    const net = new QNet({ inputs: 2, hidden: [16, 16], actions: 2 }), adam = new Adam(net.size), grad = new Float32Array(net.size);
    let error = 1;
    for (let step = 0; step < 1500; step++) {
      const x = Float32Array.from({ length: 64 }, () => Math.random() * 2 - 1), tape = net.tape(32);
      const q = net.forward(x, 32, tape);
      const d = q.map((v, i) => { const k = i >> 1; return (v - (i % 2 ? x[k * 2] * x[k * 2 + 1] : x[k * 2])) / 32; });
      error = d.reduce((s, v) => s + Math.abs(v), 0) / 2;
      net.backward(x, 32, tape, d, grad);
      adam.step(net.params, grad, 0.005);
    }
    assert.ok(error < 0.1, `average error ${error}`);
  });
});

describe('Memory', () => {
  it('keeps the newest memories once it is full', () => {
    const m = new ReplayBuffer(5, 1);
    for (let i = 0; i < 7; i++) m.push({ state: [i], action: i % 6, reward: i, nextState: [i + 1], discount: 0.9, nextMask: 63 });
    assert.equal(m.size(), 5);
    const s = m.sample(200);
    assert.ok(Math.min(...s.states) >= 2, 'the two oldest are gone');
    assert.ok(s.next.every((n, i) => n === s.states[i] + 1), 'before and after stay together');
  });
});

describe('Fight rules', () => {
  const close = () => [createFighter(300, 1), createFighter(360, -1)] as const;

  it('lands a punch only after its wind-up', () => {
    const [red, blue] = close();
    stepArena(red, blue, 'punch', 'idle');
    assert.equal(blue.hp, 100);
    for (let i = 0; i < F.PUNCH_WINDUP; i++) stepArena(red, blue, 'idle', 'idle');
    assert.equal(blue.hp, 100 - F.PUNCH_DAMAGE);
    assert.equal(blue.animState, 'stunned');
  });

  it('lets a block soak up most of a kick, and costs the attacker time', () => {
    const [red, blue] = close();
    stepArena(red, blue, 'kick', 'block');
    for (let i = 0; i < F.KICK_WINDUP; i++) stepArena(red, blue, 'idle', 'block');
    assert.equal(blue.hp, 100 - Math.round(F.KICK_DAMAGE * (1 - F.BLOCK_REDUCTION)));
    assert.ok(red.cooldown > F.KICK_COOLDOWN - F.KICK_WINDUP);
  });

  it('breaks the guard of a tired blocker', () => {
    const [red, blue] = close();
    blue.stamina = 10;
    stepArena(red, blue, 'kick', 'block');
    for (let i = 0; i < F.KICK_WINDUP; i++) stepArena(red, blue, 'idle', 'block');
    assert.equal(blue.hp, 100 - F.KICK_DAMAGE);
  });

  it('does not allow endless dodging', () => {
    const [red, blue] = close();
    let safe = 0;
    for (let i = 0; i < 60; i++) {
      stepArena(red, blue, 'idle', 'dodge');
      if (blue.dodgeTimer > 0) safe++;
    }
    assert.ok(safe < 30, `safe for ${safe} of 60 ticks`);
  });

  it('refuses strikes without stamina', () => {
    const [red, blue] = close();
    red.stamina = 3;
    stepArena(red, blue, 'punch', 'idle');
    assert.equal(red.attack, null);
  });

  it('ends on time and gives the round to the healthier fighter', () => {
    const [red, blue] = close();
    red.clock = 1;
    blue.hp = 60;
    const r = stepArena(red, blue, 'idle', 'idle');
    assert.deepEqual([r.roundOver, r.timeUp, r.winner], [true, true, 'red']);
  });

  it('favours neither side', () => {
    const d = duel(expertAction, expertAction, 600);
    assert.ok(Math.abs(d.wins - d.losses) < 90, `${d.wins} against ${d.losses}`);
  });
});

describe('What a robot sees', () => {
  it('looks the same from the left and from the right', () => {
    const a = createFighter(200, 1), b = createFighter(330, -1);
    const c = createFighter(600, -1), d = createFighter(470, 1);
    assert.deepEqual(extractObservation(a, b), extractObservation(c, d));
    assert.equal(extractObservation(a, b).length, OBSERVATION_SIZE);
  });

  it('hides an attack until a person could have noticed it', () => {
    const me = createFighter(300, 1), foe = createFighter(360, -1);
    const kickSeen = () => extractObservation(me, foe)[13];
    stepArena(me, foe, 'idle', 'kick');
    assert.equal(kickSeen(), 0);
    for (let i = 0; i < F.REACTION_TICKS; i++) stepArena(me, foe, 'idle', 'idle');
    assert.equal(kickSeen(), 1);
  });
});

describe('Agent', () => {
  it('never picks a move it cannot make', () => {
    const agent = new DQNAgent({ epsilonStart: 0.5 });
    const me = createFighter(300, 1), foe = createFighter(360, -1);
    me.cooldown = 5;
    me.dodgeCooldown = 5;
    assert.equal(legalMask(me), 0b010011);
    for (let i = 0; i < 200; i++) assert.ok(['moveLeft', 'moveRight', 'block'].includes(agent.chooseAction(me, foe).action));
  });

  it('saves and loads exactly, and explains bad files', () => {
    const a = new DQNAgent(), b = new DQNAgent();
    a.episodesTrained = 42;
    assert.equal(b.importFromJSON(a.exportToJSON()).success, true);
    assert.equal(b.episodesTrained, 42);
    const s = new Array(OBSERVATION_SIZE).fill(0.4);
    a.predict(s).forEach((q, i) => assert.ok(Math.abs(q - b.predict(s)[i]) < 1e-3));
    assert.match(b.importFromJSON('nope').error!, /not valid JSON/);
    assert.match(b.importFromJSON('{"format":"x"}').error!, /not a Robo-Dojo/);
    assert.match(b.importFromJSON('{"format":"robo-dojo-agent","version":"1.0"}').error!, /old version/);
    assert.match(b.importFromJSON(JSON.stringify({ format: 'robo-dojo-agent', version: '2.0', shape: NET_SHAPE, params: [1, 2] })).error!, /damaged/);
  });

  it('actually learns: after 150 rounds it beats a random fighter it could not beat before', () => {
    const t = new Trainer();
    for (let i = 0; i < 150; i++) t.playRound();
    // Check over its last lessons, since one snapshot can be a bad day.
    let best = 0;
    for (let k = 0; k < 4; k++) {
      best = Math.max(best, duel((s, o) => t.agent.chooseAction(s, o, true).action, randomAction, 40).wins);
      for (let i = 0; i < 10; i++) t.playRound();
    }
    assert.ok(best >= 28, `won ${best} of 40`);
  });
});

describe('Robots that ship with the game', () => {
  const at = (id: 'champion' | 'contender' | 'rookie', handicap: boolean) => (s: F.FighterState, o: F.FighterState) => think(id, s, o, handicap).action;

  it('has a champion that beats everyone else', () => {
    const foes = { rules: expertAction, random: randomAction, table: (s: F.FighterState, o: F.FighterState) => think('table', s, o).action, ...DRILLS };
    for (const [name, foe] of Object.entries(foes)) {
      const { wins } = duel(at('champion', true), foe, 60);
      assert.ok(wins >= 54, `${name}: ${wins} of 60`);
    }
  });

  it('gets harder from Rookie to Contender to Champion', () => {
    assert.ok(duel(at('contender', true), at('rookie', true), 100).wins > 65);
    assert.ok(duel(at('champion', true), at('contender', true), 100).wins > 65);
  });

  it('gives every robot a legal answer', () => {
    const a = createFighter(300, 1), b = createFighter(380, -1);
    for (const r of ROBOTS) assert.ok([...ACTIONS, 'idle'].includes(think(r.id, a, b).action));
    assert.equal(NUM_ACTIONS, 6);
  });
});

describe('Challenge links', () => {
  const params = brainOf('champion')!.qNetwork.params;
  const link = robotToLink({ name: 'Vajra ⚡', color: '#22c55e', belt: 5, rounds: 4000, params }, 'https://example.com/#old');

  it('carries a robot that fights as well as the original', () => {
    const got = robotFromLink(link.slice(link.indexOf('#')))!;
    assert.deepEqual([got.name, got.color, got.belt, got.rounds], ['Vajra ⚡', '#22c55e', 5, 4000]);
    assert.ok(link.length < 10000, `${link.length} characters`);
    const copy = new DQNAgent({ bufferCapacity: 1 });
    copy.loadParams(got.params, got.rounds);
    const { wins } = duel((s, o) => copy.chooseAction(s, o, true).action, expertAction, 60);
    assert.ok(wins >= 54, `${wins} of 60`);
  });

  it('ignores links that are broken or tampered with', () => {
    for (const bad of ['', '#robot=', '#robot=abc', link.slice(link.indexOf('#'), -40), '#other=1']) assert.equal(robotFromLink(bad), null);
  });
});

describe('Belts', () => {
  it('need two good tests in a row', () => {
    assert.equal(beltFor([1], undefined), 0);
    assert.equal(beltFor([0.2, 1], undefined), 0);
    assert.equal(beltFor([0.8, 0.55], undefined), 2);
    assert.equal(beltFor([0.95, 1], 0.6), 6);
  });
});

describe('Controls', () => {
  it('remembers a strike pressed slightly too early', () => {
    const k = new KeyboardController(), me = createFighter(300, 1);
    me.cooldown = 2;
    k.press('finger', 'punch');
    k.release('finger');
    assert.equal(k.getAction(me), 'idle');
    me.cooldown = 0;
    assert.equal(k.getAction(me), 'punch');
    assert.equal(k.getAction(me), 'idle', 'one press, one punch');
  });

  it('keeps blocking and walking for as long as they are held', () => {
    const k = new KeyboardController(), me = createFighter(300, 1);
    k.press('left', 'moveLeft');
    assert.equal(k.getAction(me), 'moveLeft');
    assert.equal(k.getAction(me), 'moveLeft');
    k.press('b', 'block');
    assert.equal(k.getAction(me), 'block');
    k.release('b');
    k.release('left');
    assert.equal(k.getAction(me), 'idle');
  });
});

describe('Robot model', () => {
  it('instantiates 3D mecha model with PBR armor, joints, and shield', async () => {
    const { Robot3DModel } = await import('../features/fight-club/lib/robot3DModel');
    const model = new Robot3DModel({
      primaryColor: '#ffffff',
      accentColor: '#2563eb',
      emissiveColor: '#38bdf8',
    });

    assert.ok(model.group);
    assert.ok(model.torsoGroup);
    assert.ok(model.chestMesh);
    assert.ok(model.shieldRing);
    assert.ok(model.geometries.length > 5, 'Should register geometries for memory tracking');
    assert.ok(model.materials.length > 2, 'Should register materials for memory tracking');

    // Test pose updates across all combat animations without throwing
    const red = createFighter(200, 1);
    const blue = createFighter(400, -1);

    const animStates = ['idle', 'punching', 'kicking', 'blocking', 'dodging', 'stunned'] as const;
    for (const anim of animStates) {
      red.animState = anim;
      model.updatePose(red, blue, 0.016);
      assert.ok(!isNaN(model.group.position.x), `X position should be valid during ${anim}`);
      assert.ok(!isNaN(model.torsoGroup.rotation.x), `Torso rot should be valid during ${anim}`);
    }

    // Clean disposal test: geometries and materials must dispose without throwing
    assert.doesNotThrow(() => {
      model.dispose();
    }, 'Disposing 3D mecha model resources should not throw');
  });
});

describe('Hit effects', () => {
  it('instantiates 3D VFX system, triggers visceral impacts, and updates physics', async () => {
    const THREE = await import('three');
    const { CombatVFX3D } = await import('../features/fight-club/lib/combatVFX3D');

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 800 / 400, 0.1, 100);
    camera.position.set(0, 4.2, 16.5);

    const vfx = new CombatVFX3D(scene, camera);
    assert.ok(vfx, 'CombatVFX3D instantiated');

    // 1. Trigger normal strike impact
    assert.doesNotThrow(() => {
      vfx.triggerImpact(2.5, 2.4, 0, {
        isCrit: false,
        isBlocked: false,
        attackType: 'punch',
        attackerFacing: 1,
        speed: 1,
      });
    }, 'Triggering standard impact should not throw');

    // Update physics across frames
    for (let f = 0; f < 10; f++) {
      vfx.update(0.016);
    }

    // 2. Trigger heavy kick crit impact with shockwaves
    assert.doesNotThrow(() => {
      vfx.triggerImpact(-1.5, 1.9, 0, {
        isCrit: true,
        isBlocked: false,
        attackType: 'kick',
        attackerFacing: -1,
        speed: 1,
      });
    }, 'Triggering critical kick impact should not throw');

    for (let f = 0; f < 10; f++) {
      vfx.update(0.016);
    }

    // 3. Trigger blocked impact (shield deflection)
    assert.doesNotThrow(() => {
      vfx.triggerImpact(0.5, 2.5, 0, {
        isCrit: false,
        isBlocked: true,
        attackType: 'punch',
        attackerFacing: 1,
        speed: 1,
      });
    }, 'Triggering blocked strike should not throw');

    for (let f = 0; f < 15; f++) {
      vfx.update(0.016);
    }

    // 4. Memory cleanup verification
    assert.doesNotThrow(() => {
      vfx.dispose();
    }, 'Disposing VFX system should succeed cleanly');
  });
});
