// src/core/decision.js — JEV / structured-decision wire codecs (pure, tested).
//
// Decision models (vLLM "Structured Decisions"/Jev, OpenAI Decisions API) map a
// state to typed probability distributions — vastly better suited to creature
// brains than free-form chat: one request returns calibrated distributions for
// turn/act, and `confidence` tells us how sure the model was.
//
// Two dialects, same semantics:
//  • POST /v1/decision|/v1/decisions  (OpenAI Decisions API: questions array,
//    predicate/choice/score, answers echo `name`)
//  • POST /v1/systemone               (TypeSafe Jev: questions map with
//    choice/noul/score, answers keyed by id)
//
// Both are compiled into the same creature action:
//   { turn:-1..1, thrust:0..1, eat, attack, mate, why, confidence }

export const TURN_LEVELS = ['hard left', 'left', 'hold', 'right', 'hard right'];
export const THRUST_LEVELS = ['stop', 'crawl', 'cruise', 'sprint'];

/** The observation the model sees. Same info as the neural vector, words. */
export function describeState(c) {
    const hyp = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
    const bearing = (a, b) => +(Math.atan2(b.y - a.y, b.x - a.x) - a.heading).toFixed(2);
    return {
        energy: Math.round(c.energy), energyMax: Math.round(c.maxEnergy),
        hunger: +(1 - c.energy / c.maxEnergy).toFixed(2),
        age: Math.round(c.age), size: +c.pheno.size.toFixed(1),
        diet: +c.pheno.diet.toFixed(2), aggression: +c.pheno.aggression.toFixed(2),
        crowd: c.crowd ?? 0, // creatures in the FOV — packs and herds are visible
        attackReady: c.attackCool <= 0, mateReady: c.mateCool <= 0,
        food: c.sight.plant && { dist: Math.round(hyp(c, c.sight.plant)), bearing: bearing(c, c.sight.plant), energy: Math.round(c.sight.plant.energy) },
        kin: c.sight.kin && { species: c.sight.kin.species?.name, dist: Math.round(hyp(c, c.sight.kin)), bearing: bearing(c, c.sight.kin), energy: Math.round(c.sight.kin.energy) },
        foe: c.sight.foe && { species: c.sight.foe.species?.name, size: +c.sight.foe.pheno.size.toFixed(1), dist: Math.round(hyp(c, c.sight.foe)), bearing: bearing(c, c.sight.foe) },
        daylight: c.obs ? +c.obs[6].toFixed(2) : undefined,
    };
}

const QUESTION_TEXT = {
    turn: 'Which way should it steer?',
    thrust: 'How fast should it move?',
    eat: 'Should it eat now?',
    attack: 'Should it attack the creature it touches?',
    mate: 'Should it try to mate?',
    mood: 'What should its visible mood signal be? (kin read this)',
    share: 'Should it give food to the kin it touches? (alliances pay)',
    beg: 'Should it beg this elder for food? (young and hungry)',
};

/** TypeSafe System One request. `state` may be object (sent as JSON text) or string. */
export function systemOneRequest(state, model) {
    return {
        model,
        state: typeof state === 'string' ? state : JSON.stringify(state),
        questions: {
            turn: { type: 'score', instructions: QUESTION_TEXT.turn, criteria: [...TURN_LEVELS] },
            thrust: { type: 'score', instructions: QUESTION_TEXT.thrust, criteria: [...THRUST_LEVELS] },
            eat: { type: 'noul', instructions: QUESTION_TEXT.eat, criteria: null },
            attack: { type: 'noul', instructions: QUESTION_TEXT.attack, criteria: null },
            mate: { type: 'noul', instructions: QUESTION_TEXT.mate, criteria: null },
            mood: { type: 'score', instructions: QUESTION_TEXT.mood, criteria: [...MOOD_LEVELS] },
            share: { type: 'noul', instructions: QUESTION_TEXT.share, criteria: null },
            beg: { type: 'noul', instructions: QUESTION_TEXT.beg, criteria: null },
        },
    };
}

/** OpenAI Decisions request. */
export function openAiDecisionRequest(state, model) {
    const input = typeof state === 'string' ? state : JSON.stringify(state);
    return {
        model,
        input,
        questions: [
             { type: 'score', name: 'turn', instructions: QUESTION_TEXT.turn, levels: TURN_LEVELS.map((label) => ({ label })) },
            { type: 'score', name: 'thrust', instructions: QUESTION_TEXT.thrust, levels: THRUST_LEVELS.map((label) => ({ label })) },
            { type: 'predicate', name: 'eat', instructions: QUESTION_TEXT.eat },
            { type: 'predicate', name: 'attack', instructions: QUESTION_TEXT.attack },
            { type: 'predicate', name: 'mate', instructions: QUESTION_TEXT.mate },
            { type: 'score', name: 'mood', instructions: QUESTION_TEXT.mood, levels: MOOD_LEVELS.map((label) => ({ label })) },
            { type: 'predicate', name: 'share', instructions: QUESTION_TEXT.share },
            { type: 'predicate', name: 'beg', instructions: QUESTION_TEXT.beg },
        ],
    };
}

/** Pull a 0..1 yes-probability out of any predicate-ish answer shape. */
function predicateYes(a) {
    if (a == null) return null;
    for (const k of ['predicate', 'noul', 'yes', 'boolean', 'value']) {
        const v = a[k];
        if (typeof v === 'boolean') return v ? 1 : 0;
        if (typeof v === 'number') return v;
    }
    if (a.probabilities && typeof a.probabilities === 'object') {
        const p = a.probabilities;
        for (const k of ['yes', 'true', '1']) if (typeof p[k] === 'number') return p[k];
        const vals = Object.values(p).filter((v) => typeof v === 'number');
        if (vals.length === 2) return Math.max(...vals) === vals[0] ? vals[0] : vals[1];
    }
    if (a.choice !== undefined) return a.choice === true || a.choice === 'yes' ? 1 : 0;
    return null;
}

/** Pull an expected level index (0..n-1) out of any score-ish answer shape. */
function scoreIndex(a, n) {
    if (a == null) return null;
    if (typeof a.score === 'number') return a.score;
    if (typeof a.value === 'number') return a.value;
    if (a.probabilities && typeof a.probabilities === 'object') {
        let acc = 0, mass = 0;
        for (const [k, v] of Object.entries(a.probabilities)) {
            const i = +k, pv = +v;
            if (Number.isFinite(i) && Number.isFinite(pv)) { acc += i * pv; mass += pv; }
        }
        if (mass > 0) return acc / mass;
    }
    const label = a.choice ?? a.label;
    if (typeof label === 'string' && a.levels) {
        const i = a.levels.indexOf(label); // per-question levels — no cross-routing (CR P2)
        if (i >= 0) return Math.min(i, n - 1);
    }
    return null;
}

export const MOOD_LEVELS = ['alarmed', 'calm', 'content'];

const confOf = (...answers) => {
    for (const a of answers) if (a && typeof a.confidence === 'number') return a.confidence;
    return null;
};

/** Social outputs shared by both dialects (absent answers => neutral). */
function socialOf(moodAns, shareAns, begAns) {
    const moodIdx = scoreIndex(moodAns, MOOD_LEVELS.length);
    const mood = moodIdx == null ? 0 : (moodIdx - (MOOD_LEVELS.length - 1) / 2) / ((MOOD_LEVELS.length - 1) / 2);
    return {
        mood: Math.max(-1, Math.min(1, mood)),
        share: (predicateYes(shareAns) ?? 0) > 0.5 ? 0.8 : 0,
        beg: (predicateYes(begAns) ?? 0) > 0.5 ? 0.8 : 0,
    };
}

/** Compile a System One response into a creature action. */
export function fromSystemOne(resp) {
    const a = resp?.answers;
    if (!a) return null;
    const turnIdx = scoreIndex(a.turn, TURN_LEVELS.length);
    const thrustIdx = scoreIndex(a.thrust, THRUST_LEVELS.length);
    if (turnIdx == null || thrustIdx == null) return null;
    const eat = predicateYes(a.eat), attack = predicateYes(a.attack), mate = predicateYes(a.mate);
    const conf = confOf(a.turn, a.thrust, a.eat);
    return {
        turn: Math.max(-1, Math.min(1, (turnIdx - (TURN_LEVELS.length - 1) / 2) / ((TURN_LEVELS.length - 1) / 2))),
        thrust: Math.max(0, Math.min(1, thrustIdx / (THRUST_LEVELS.length - 1))),
        eat: (eat ?? 0) > 0.5,
        attack: (attack ?? 0) > 0.5,
        mate: (mate ?? 0) > 0.5,
        ...socialOf(a.mood, a.share, a.beg),
        confidence: conf,
        why: `${TURN_LEVELS[Math.round(turnIdx)] ?? '?'} · ${THRUST_LEVELS[Math.round(thrustIdx)] ?? '?'} · ${(conf * 100) | 0}%`,
    };
}

/** Compile an OpenAI Decisions response (answers is an array with `name`). */
export function fromOpenAiDecision(resp) {
    const arr = resp?.answers;
    if (!Array.isArray(arr)) return null;
    const byName = Object.fromEntries(arr.filter((a) => a?.name).map((a) => [a.name, a]));
    const turnIdx = scoreIndex(byName.turn, TURN_LEVELS.length);
    const thrustIdx = scoreIndex(byName.thrust, THRUST_LEVELS.length);
    if (turnIdx == null || thrustIdx == null) return null;
    const eat = predicateYes(byName.eat), attack = predicateYes(byName.attack), mate = predicateYes(byName.mate);
    const conf = confOf(byName.turn, byName.thrust, byName.eat);
    return {
        turn: Math.max(-1, Math.min(1, (turnIdx - (TURN_LEVELS.length - 1) / 2) / ((TURN_LEVELS.length - 1) / 2))),
        thrust: Math.max(0, Math.min(1, thrustIdx / (THRUST_LEVELS.length - 1))),
        eat: (eat ?? 0) > 0.5,
        attack: (attack ?? 0) > 0.5,
        mate: (mate ?? 0) > 0.5,
        ...socialOf(byName.mood, byName.share, byName.beg),
        confidence: conf,
        why: `${TURN_LEVELS[Math.round(turnIdx)] ?? '?'} · ${THRUST_LEVELS[Math.round(thrustIdx)] ?? '?'} · ${(conf * 100) | 0}%`,
    };
}
