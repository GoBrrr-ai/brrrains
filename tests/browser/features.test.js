// tests/browser/features.test.js — JEV decision codecs & share-link DNA.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    systemOneRequest, openAiDecisionRequest,
    fromSystemOne, fromOpenAiDecision, describeState,
} from '../../src/core/decision.js';

const fakeCreature = () => ({
    energy: 90, maxEnergy: 200, age: 400,
    pheno: { size: 8, vision: 120, diet: 0.7, aggression: 0.4 },
    obs: new Float32Array([1, .1, .2, .3, 0, 1, .5, .4, 1, 0, .5, .6, 0, 1, .2, .7, 1, 0, .3, 0, 0]),
    sight: { plant: { energy: 12 }, kin: null, foe: { pheno: { size: 6 } } },
    attackCool: 0, mateCool: 10,
});

test('systemone request: typed questions, stringified state', () => {
    const req = systemOneRequest({ hello: 'world' }, 'm');
    assert.equal(req.model, 'm');
    assert.equal(req.state, '{"hello":"world"}');
    assert.equal(req.questions.turn.type, 'score');
    assert.equal(req.questions.turn.criteria.length, 5);
    assert.equal(req.questions.eat.type, 'noul');
    assert.equal(Object.keys(req.questions).length, 8); // + mood/share/beg — the social layer
    assert.equal(req.questions.mood.criteria.length, 3);
});

test('openai decision request: predicate/score array w/ names', () => {
    const req = openAiDecisionRequest('state', 'm');
    assert.equal(req.input, 'state');
    const names = req.questions.map((q) => q.name);
    assert.deepEqual(names, ['turn', 'thrust', 'eat', 'attack', 'mate', 'mood', 'share', 'beg']);
    assert.equal(req.questions[0].levels.length, 5);
    assert.equal(req.questions[2].type, 'predicate');
});

test('systemone response -> centered turn, scaled thrust, why', () => {
    const resp = {
        answers: {
            turn: { type: 'score', score: 4, probabilities: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 1 }, confidence: 0.9 },  // hard right
            thrust: { type: 'score', score: 3, probabilities: { 0: 0, 1: 0, 2: 0, 3: 1 }, confidence: 0.8 },      // sprint
            eat: { type: 'noul', noul: 0.93, confidence: 0.7 },
            attack: { type: 'noul', noul: 0.1 },
            mate: { type: 'noul', noul: 0.4 },
        },
    };
    const a = fromSystemOne(resp);
    assert.equal(a.turn, 1);            // (4-2)/2
    assert.equal(a.thrust, 1);          // 3/3
    assert.ok(a.eat && !a.attack && !a.mate);
    assert.ok(Math.abs(a.confidence - 0.9) < 1e-9);
    assert.match(a.why, /hard right · sprint · 90%/);
});

test('openai decision response (array w/ names) -> same action shape', () => {
    const resp = {
        answers: [
            { name: 'turn', type: 'score', score: 0 },   // hard left
            { name: 'thrust', type: 'score', score: 1 }, // crawl
            { name: 'eat', type: 'predicate', value: true },
            { name: 'attack', type: 'predicate', value: false },
            { name: 'mate', type: 'predicate', value: false },
        ],
    };
    const a = fromOpenAiDecision(resp);
    assert.equal(a.turn, -1);
    assert.ok(Math.abs(a.thrust - 1 / 3) < 1e-9);
    assert.ok(a.eat && !a.attack);
});

test('probability-weighted score indices are honored (soft decisions)', () => {
    const resp = {
        answers: {
            // no explicit `score`: server-side weighting must be reconstructed
            turn: { probabilities: { 0: 0.5, 2: 0.5 } },          // E[idx]=1 → turn −0.5
            thrust: { probabilities: { 1: 0.25, 3: 0.75 } },      // E[idx]=2.5 → 2.5/3
            eat: { noul: 1 }, attack: { noul: 0 }, mate: { noul: 0 },
        },
    };
    const a = fromSystemOne(resp);
    assert.ok(Math.abs(a.turn - -0.5) < 1e-9);
    assert.ok(Math.abs(a.thrust - 2.5 / 3) < 1e-9);
});

test('explicit score field wins over raw probabilities (server pre-weighted)', () => {
    const resp = {
        answers: {
            turn: { score: 4, probabilities: { 0: 1 } }, // contradictory: 4 is authoritative
            thrust: { score: 0 },
            eat: { noul: 1 }, attack: { noul: 0 }, mate: { noul: 0 },
        },
    };
    const a = fromSystemOne(resp);
    assert.equal(a.turn, 1);
    assert.equal(a.thrust, 0);
});

test('malformed responses degrade to null, never throw', () => {
    assert.equal(fromSystemOne(null), null);
    assert.equal(fromSystemOne({}), null);
    assert.equal(fromSystemOne({ answers: {} }), null);
    assert.equal(fromOpenAiDecision(null), null);
    assert.equal(fromOpenAiDecision({ answers: 'nope' }), null);
    assert.equal(fromOpenAiDecision({ answers: [] }), null);
});

test('describeState hides absent sights, keeps booleans honest', () => {
    const s = describeState(fakeCreature());
    assert.equal(s.crowd, 0);
    assert.equal(s.attackReady, true);
    assert.ok(s.food && s.food.energy === 12);
    assert.equal(s.kin, null);
    assert.ok(s.foe);
});

// -- share-codec round trip (mirrors plugin logic; kept DOM-free) ------------
test('share payload: genes survive base64 round trip', () => {
    const genes = Array.from({ length: 16 }, (_, i) => +(i / 17).toFixed(4));
    const payload = { v: 1, g: genes, m: 'neural', n: 'Rumon' };
    const enc = btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/=+$/, '');
    const back = JSON.parse(decodeURIComponent(escape(atob(enc))));
    assert.deepEqual(back.g, genes);
    assert.equal(back.m, 'neural');
    // clamp tolerance
    const clamped = back.g.map((x) => Math.min(1, Math.max(0, +x || 0)));
    assert.deepEqual(clamped, genes);
});
