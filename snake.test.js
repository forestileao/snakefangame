const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const source = readFileSync(join(__dirname, 'snake.js'), 'utf8');

function startGame() {
    const handlers = {};
    const timers = [];
    const score = {};
    let frame;
    const context = {
        clearRect() { frame = { tiles: [], labels: [] }; },
        fillRect(...tile) { frame.tiles.push(tile); },
        fillText(text) { frame.labels.push(text); },
        save() {},
        restore() {},
    };
    const game = {
        window: {
            innerWidth: 600,
            innerHeight: 600,
            addEventListener(name, handler) { handlers[name] = handler; },
        },
        document: {
            createElement() { return { getContext: () => context }; },
            body: { appendChild() {} },
            getElementById() { return score; },
        },
        Math: Object.create(Math, { random: { value: () => 0.5 } }),
        setTimeout(callback) { timers.push(callback); },
    };
    runInNewContext(source, game);

    return {
        game,
        press(keyCode, repeat = false) { handlers.keydown({ keyCode, repeat }); },
        touch(x, y) {
            handlers.touchstart({ preventDefault() {}, touches: [{ pageX: x, pageY: y }] });
        },
        tick() {
            assert.equal(timers.length, 1);
            timers.shift()();
            return frame;
        },
        state() {
            return JSON.parse(JSON.stringify({
                body: game.snake.body,
                direction: game.snake.direction,
                food: game.food.pos,
                score: score.innerText,
            }));
        },
    };
}

test('P leaves the waiting board running until an arrow key or touch starts play', () => {
    for (const start of [({ press }) => press(39), ({ touch }) => touch(500, 300)]) {
        const board = startGame();
        const before = board.state();
        board.press(80);
        const waiting = board.tick();
        assert.notDeepEqual(board.state().body, before.body);
        assert.equal(waiting.tiles.length, before.body.length);
        assert.deepEqual(waiting.labels, []);

        start(board);
        const active = board.tick();
        assert.equal(active.tiles.length, before.body.length + 1);
        assert.deepEqual(board.state().direction, [1, 0]);
    }
});

test('P freezes the visible board and resumes with the saved direction and score', () => {
    const board = startGame();
    board.press(39);
    const [x, y] = board.state().body[0];
    board.game.food.pos = [x + 1, y];
    const active = board.tick();
    const saved = board.state();
    assert.equal(saved.score, 'Score: 1');

    board.press(80);
    for (let i = 0; i < 3; i++) {
        board.press(80, true);
        board.press(38);
        board.touch(300, 500);
        const paused = board.tick();
        assert.deepEqual(board.state(), saved);
        assert.deepEqual(paused.tiles, active.tiles);
        assert.deepEqual(paused.labels, ['Paused']);
    }

    board.press(80);
    board.press(80, true);
    assert.deepEqual(board.tick().labels, []);
    assert.deepEqual(board.state(), {
        ...saved,
        body: [[x + 2, y], ...saved.body.slice(0, -1)],
    });
});

test('a new game starts unpaused even if the last game was paused', () => {
    const board = startGame();
    board.press(39);
    board.press(80);
    assert.deepEqual(board.tick().labels, ['Paused']);

    board.game.newGame();
    const reset = board.state();
    assert.deepEqual(board.tick().labels, []);
    assert.notDeepEqual(board.state().body, reset.body);

    board.press(39);
    assert.equal(board.tick().tiles.length, reset.body.length + 1);
});
