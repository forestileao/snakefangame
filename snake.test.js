const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(`${__dirname}/snake.js`, 'utf8');

function loadGame() {
    const listeners = {};
    const context = vm.createContext({
        window: {
            innerWidth: 600,
            innerHeight: 600,
            addEventListener(type, handler) {
                listeners[type] = handler;
            }
        },
        document: {
            createElement() {
                return {
                    getContext() {
                        return { fillRect() {}, clearRect() {} };
                    }
                };
            },
            body: { appendChild() {} },
            getElementById() { return {}; }
        },
        // init runs one frame; scheduled frames never run in these tests.
        setTimeout() {}
    });
    vm.runInContext(source, context, { filename: 'snake.js' });
    context.sleep = () => {};
    context.food.pos = [50, 50];
    return {
        context,
        key(keyCode) { listeners.keydown({ keyCode }); },
        touch(pageX, pageY) {
            let prevented = false;
            listeners.touchstart({
                touches: [{ pageX, pageY }],
                preventDefault() { prevented = true; }
            });
            assert.equal(prevented, true);
        }
    };
}

function activeGame() {
    const game = loadGame();
    game.context.playing = true;
    game.context.snake.body = [[10, 10], [9, 10], [8, 10]];
    game.context.snake.direction = [1, 0];
    return game;
}

function tick(game, head, direction) {
    const snake = game.context.snake;
    snake.update();
    assert.deepEqual([...snake.body[0]], head);
    assert.deepEqual([...snake.direction], direction);
    assert.ok(!snake.detectCollision(), 'movement must not cause a collision');
}

test('rapid Up then Left turns take effect on separate movement ticks', () => {
    const game = activeGame();
    game.key(38);
    game.key(37);
    tick(game, [10, 9], [0, -1]);
    tick(game, [9, 9], [-1, 0]);
});

test('a direct reverse is ignored without using turn capacity', () => {
    const game = activeGame();
    game.key(37);
    game.key(38);
    game.key(37);
    tick(game, [10, 9], [0, -1]);
    tick(game, [9, 9], [-1, 0]);
});

test('a reverse relative to the last queued turn is ignored', () => {
    const game = activeGame();
    game.key(38);
    game.key(40);
    game.key(37);
    tick(game, [10, 9], [0, -1]);
    tick(game, [9, 9], [-1, 0]);
});

test('duplicate committed and queued directions do not delay a distinct turn', () => {
    const game = activeGame();
    game.key(39);
    game.key(38);
    game.key(38);
    game.key(37);
    tick(game, [10, 9], [0, -1]);
    tick(game, [9, 9], [-1, 0]);
});

test('only two pending turns are accepted and overflow preserves their order', () => {
    const game = activeGame();
    game.key(38);
    game.key(37);
    game.key(40);
    game.key(39);
    tick(game, [10, 9], [0, -1]);
    tick(game, [9, 9], [-1, 0]);
    tick(game, [8, 9], [-1, 0]);
    game.key(40);
    tick(game, [8, 10], [0, 1]);
});

test('touch uses the same buffered turns and reversal rules as keyboard input', () => {
    const game = activeGame();
    game.touch(100, 300); // Left: direct reverse.
    game.touch(300, 100); // Up.
    game.touch(300, 500); // Down: reverse of queued Up.
    game.key(38); // Duplicate queued Up.
    game.touch(100, 300); // Left.
    tick(game, [10, 9], [0, -1]);
    tick(game, [9, 9], [-1, 0]);
    game.touch(300, 500); // Down.
    game.touch(500, 300); // Right.
    tick(game, [9, 10], [0, 1]);
    tick(game, [10, 10], [1, 0]);
});

test('newGame clears pending input and an arrow still starts play', () => {
    const game = activeGame();
    game.key(40);
    game.key(37);
    const oldSnake = game.context.snake;
    game.context.newGame();
    assert.notEqual(game.context.snake, oldSnake);
    assert.equal(game.context.playing, false);
    game.key(65);
    assert.equal(game.context.playing, false);
    game.key(39);
    assert.equal(game.context.playing, true);
    tick(game, [11, 10], [1, 0]);
    tick(game, [12, 10], [1, 0]);
});

test('touch still starts play and buffers the starting turn', () => {
    const game = loadGame();
    game.context.newGame();
    game.touch(500, 300);
    assert.equal(game.context.playing, true);
    tick(game, [11, 10], [1, 0]);
});

test('genuine body collisions still end the game and clear pending input', () => {
    const game = activeGame();
    const oldSnake = game.context.snake;
    oldSnake.body = [[10, 10], [9, 10], [9, 11], [10, 11], [11, 11]];
    game.key(40);
    game.key(37);
    game.context.update();
    assert.equal(oldSnake.detectCollision(), true);
    assert.notEqual(game.context.snake, oldSnake);
    assert.equal(game.context.playing, false);
    game.key(39);
    tick(game, [11, 10], [1, 0]);
    tick(game, [12, 10], [1, 0]);
});

test('idle animation retains its movement and automatic boundary turn', () => {
    const game = loadGame();
    game.context.snake.body = [[10, 13], [10, 14], [10, 15]];
    game.context.snake.direction = [0, -1];
    tick(game, [10, 12], [1, 0]);
    tick(game, [11, 12], [1, 0]);
    assert.equal(game.context.playing, false);
});

const idleCorners = [
    { name: 'top', body: [[20, 13], [20, 14], [20, 15]], direction: [0, -1], head: [20, 12], next: [21, 12], heading: [1, 0], key: 40, touch: [300, 500] },
    { name: 'right', body: [[47, 20], [46, 20], [45, 20]], direction: [1, 0], head: [48, 20], next: [48, 21], heading: [0, 1], key: 37, touch: [100, 300] },
    { name: 'bottom', body: [[20, 53], [20, 52], [20, 51]], direction: [0, 1], head: [20, 54], next: [19, 54], heading: [-1, 0], key: 38, touch: [300, 100] },
    { name: 'left', body: [[13, 20], [14, 20], [15, 20]], direction: [-1, 0], head: [12, 20], next: [12, 19], heading: [0, -1], key: 39, touch: [500, 300] }
];

for (const corner of idleCorners) {
    for (const input of ['key', 'touch']) {
        test(`${input} starting at the ${corner.name} idle corner cannot turn into the neck`, () => {
            const game = loadGame();
            game.context.snake.body = corner.body.map(cell => [...cell]);
            game.context.snake.direction = [...corner.direction];
            tick(game, corner.head, corner.heading);
            assert.equal(game.context.playing, false);

            if (input === 'key') game.key(corner.key);
            else game.touch(...corner.touch);

            assert.equal(game.context.playing, true);
            assert.equal(game.context.snake.pendingTurns.length, 0);
            tick(game, corner.next, corner.heading);

            // Once the idle heading has actually moved, this turn is safe.
            if (input === 'key') game.key(corner.key);
            else game.touch(...corner.touch);
            tick(game, [corner.next[0] - corner.direction[0], corner.next[1] - corner.direction[1]], [-corner.direction[0] || 0, -corner.direction[1] || 0]);
        });
    }
}
