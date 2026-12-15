const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const script = readFileSync(require('node:path').join(__dirname, '../snake.js'), 'utf8');

function game(width = 600, height = 600, random = () => 0) {
    const listeners = { window: {}, canvas: {} };
    const timers = [];
    let now = 0;
    const score = { innerText: '' };
    const canvas = {
        addEventListener(type, handler, options) {
            listeners.canvas[type] = { handler, options };
        },
        getContext: () => ({ fillRect() {}, clearRect() {} }),
        getBoundingClientRect: () => ({ left: 20, top: 30, width: canvas.width, height: canvas.height })
    };
    const context = vm.createContext({
        window: {
            innerWidth: width, innerHeight: height,
            addEventListener(type, handler) { listeners.window[type] = { handler }; }
        },
        document: {
            createElement: () => canvas,
            body: { appendChild() {} },
            getElementById: () => score
        },
        Math: Object.assign(Object.create(Math), { random }),
        setTimeout(callback, delay) { timers.push({ callback, at: now + delay, delay }); }
    });
    vm.runInContext(script, context);
    return {
        c: context, canvas, listeners, score, timers,
        get now() { return now; },
        key(code, repeat = false) { listeners.window.keydown.handler({ keyCode: code, repeat }); },
        touch(direction, target = canvas) {
            const points = { up: [0.5, 0.1], down: [0.5, 0.9], left: [0.1, 0.5], right: [0.9, 0.5] };
            const [x, y] = points[direction];
            const event = {
                target, touches: [{ clientX: 20 + x * canvas.width, clientY: 30 + y * canvas.height }],
                defaultPrevented: false,
                preventDefault() { this.defaultPrevented = true; }
            };
            event.changedTouches = event.touches;
            listeners.canvas.touchstart.handler(event);
            return event;
        },
        resize(w, h) {
            context.window.innerWidth = w;
            context.window.innerHeight = h;
            listeners.window.resize.handler();
        },
        advance(ms) {
            const end = now + ms;
            while (true) {
                timers.sort((a, b) => a.at - b.at);
                if (!timers.length || timers[0].at > end) break;
                const timer = timers.shift();
                now = timer.at;
                timer.callback();
            }
            now = end;
        }
    };
}

function copy(value) { return JSON.parse(JSON.stringify(value)); }
function validEntities(c) {
    assert.ok(c.tileSize >= 1);
    for (const cell of [...c.snake.body, ...(c.food.pos ? [c.food.pos] : [])]) {
        assert.ok(cell.every(Number.isFinite));
        assert.ok(c.inBounds(cell), `off-board cell ${cell}`);
    }
}
function movingRight(c) {
    c.playing = true;
    c.snake.body = [[10, 10], [9, 10], [8, 10]];
    c.snake.direction = [1, 0];
    c.snake.lastDirection = [1, 0];
    c.snake.turned = false;
    c.food.pos = [30, 30];
}

test('tiny and narrow boards stay finite and pause when no start fits', () => {
    for (const [w, h] of [[59, 59], [1, 4], [4, 1], [2, 3], [3, 2], [2, 2], [0, 60], [60, 0]]) {
        const g = game(w, h);
        validEntities(g.c);
        if (!g.c.boardReady) {
            assert.equal(g.c.food.pos, null);
            assert.equal(g.c.snake.body.length, 0);
            g.key(38);
            g.touch('up');
            g.c.update();
            assert.equal(g.c.playing, false);
        } else {
            assert.equal(g.c.snake.body.length, 3);
            for (let i = 0; i < 100; i++) {
                g.c.update();
                validEntities(g.c);
                assert.equal(g.c.resetPending, false);
            }
        }
    }
});

test('resize before initialization is safe; normal start stays upward-facing', () => {
    const g = game();
    const canvas = g.c.canvas;
    g.c.canvas = undefined;
    assert.doesNotThrow(() => g.c.resizeWindow());
    g.c.canvas = canvas;
    g.c.newGame();
    assert.deepEqual(copy(g.c.snake.body), [[10, 10], [10, 11], [10, 12]]);
    assert.deepEqual(copy(g.c.snake.direction), [0, -1]);
});

test('resize retains valid entities and resets invalid body or food and score', () => {
    const g = game();
    movingRight(g.c);
    g.c.ateFood = 5;
    const body = copy(g.c.snake.body);
    g.resize(610, 610);
    assert.deepEqual(copy(g.c.snake.body), body);
    assert.equal(g.c.playing, true);
    assert.equal(g.c.ateFood, 5);
    g.resize(5, 5);
    validEntities(g.c);
    assert.equal(g.c.playing, false);
    assert.equal(g.score.innerText, 'Score: 0');
    g.c.food.pos = [100, 100];
    g.c.ateFood = 3;
    g.resize(5, 5);
    validEntities(g.c);
    assert.equal(g.c.ateFood, 0);
    g.resize(2, 2);
    assert.equal(g.c.boardReady, false);
    g.resize(600, 600);
    validEntities(g.c);
    assert.equal(g.c.boardReady, true);
    assert.equal(g.c.playing, false);
});

test('resize resets an idle preview that no longer has a legal opening', () => {
    const g = game(4, 1);
    g.resize(4, 2);
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body), [[0, 0], [1, 0], [2, 0]]);
    g.resize(4, 1);
    assert.deepEqual(copy(g.c.snake.body), [[1, 0], [2, 0], [3, 0]]);
    g.key(37);
    assert.equal(g.c.playing, true);
    g.c.update();
    assert.equal(g.c.completed, true);
    assert.equal(g.c.resetPending, false);
});

test('widening a single lane resets a run with unreachable free cells behind its tail', () => {
    for (const vertical of [false, true]) {
        const g = game(vertical ? 1 : 4, vertical ? 4 : 1);
        g.key(vertical ? 38 : 37);
        g.resize(vertical ? 1 : 5, vertical ? 5 : 1);
        assert.equal(g.c.playing, false);
        assert.deepEqual(copy(g.c.snake.body[0]), vertical ? [0, 2] : [2, 0]);
        g.key(vertical ? 38 : 37);
        g.c.update();
        g.c.update();
        assert.equal(g.c.completed, true);
        assert.equal(g.c.ateFood, 2);
        assert.equal(g.c.resetPending, false);
    }
});

test('resize discards an off-board queued turn and allows a correction without losing the run', () => {
    const g = game();
    g.c.playing = true;
    g.c.snake.body = [[58, 10], [58, 11], [58, 12]];
    g.c.snake.direction = [0, -1];
    g.c.snake.lastDirection = [0, -1];
    g.c.food.pos = [30, 30];
    g.c.ateFood = 5;
    g.key(39);
    g.resize(590, 600);
    assert.equal(g.c.playing, true);
    assert.equal(g.c.ateFood, 5);
    assert.deepEqual(copy(g.c.snake.direction), [0, -1]);
    assert.equal(g.c.snake.turned, false);
    g.key(37);
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body[0]), [57, 10]);
    assert.equal(g.c.resetPending, false);
});

test('resize preserves a safe queued turn and its guard', () => {
    const g = game();
    movingRight(g.c);
    g.key(38);
    g.resize(590, 600);
    assert.deepEqual(copy(g.c.snake.direction), [0, -1]);
    assert.equal(g.c.snake.turned, true);
    g.key(40);
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body[0]), [10, 9]);
});

test('a shrink selects a legal turn when the queued and straight moves are blocked', () => {
    const g = game(610, 610);
    movingRight(g.c);
    g.c.snake.body = [[59, 59], [58, 59], [57, 59]];
    g.c.ateFood = 5;
    g.key(40);
    g.resize(600, 600);
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body[0]), [59, 58]);
    assert.equal(g.c.ateFood, 5);
    assert.equal(g.c.resetPending, false);
});

test('a shrink rescues straight movement without a queued turn', () => {
    const g = game(610, 610);
    movingRight(g.c);
    g.c.snake.body = [[59, 59], [58, 59], [57, 59]];
    g.c.ateFood = 5;
    g.score.innerText = 'Score: 5';
    g.resize(600, 600);
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body[0]), [59, 58]);
    assert.equal(g.c.resetPending, false);
    assert.equal(g.c.playing, true);
    assert.equal(g.score.innerText, 'Score: 5');
});

test('a second resize recovers a turn invalidated by the first resize', () => {
    for (const newTurn of [false, true]) {
        const g = game(610, 610);
        movingRight(g.c);
        g.c.snake.body = [[59, 59], [58, 59], [58, 58], [59, 58], [59, 57]];
        g.c.ateFood = 5;
        g.score.innerText = 'Score: 5';
        g.key(40);
        g.resize(600, 600);
        assert.deepEqual(copy(g.c.snake.direction), [0, 1]);
        assert.equal(g.c.resetPending, false);
        g.resize(610, 600);
        assert.deepEqual(copy(g.c.snake.direction), [1, 0]);
        assert.equal(g.c.snake.turned, false);
        if (newTurn) {
            // Recovery must not forgive a newly entered off-board turn.
            g.key(40);
            g.resize(615, 600);
            assert.deepEqual(copy(g.c.snake.direction), [0, 1]);
            assert.equal(g.c.snake.turned, true);
        } else {
            g.c.update();
            assert.deepEqual(copy(g.c.snake.body[0]), [60, 59]);
            assert.equal(g.c.resetPending, false);
            assert.equal(g.c.playing, true);
            assert.equal(g.score.innerText, 'Score: 5');
        }
    }
});

test('resizing preserves an already off-board queued turn and its guard', () => {
    for (const width of [605, 590]) {
        const g = game();
        movingRight(g.c);
        g.c.snake.body = [[10, 0], [9, 0], [8, 0]];
        g.key(38);
        g.resize(width, 600);
        assert.deepEqual(copy(g.c.snake.direction), [0, -1]);
        assert.equal(g.c.snake.turned, true);
        g.key(40);
        assert.deepEqual(copy(g.c.snake.direction), [0, -1]);
    }
});

test('widening a completed lane preserves the earned score until input', () => {
    for (const vertical of [false, true]) {
        const g = game(vertical ? 1 : 4, vertical ? 4 : 1);
        g.key(vertical ? 38 : 37);
        g.c.update();
        assert.equal(g.c.completed, true);
        const body = copy(g.c.snake.body);
        g.resize(vertical ? 1 : 5, vertical ? 5 : 1);
        g.advance(1000);
        assert.equal(g.c.completed, true);
        assert.deepEqual(copy(g.c.snake.body), body);
        assert.equal(g.score.innerText, 'Score: 1');
        g.key(vertical ? 38 : 37);
        assert.equal(g.c.completed, false);
        assert.equal(g.score.innerText, 'Score: 0');
    }
});

test('retained lanes feed every next cell through completion in all directions', () => {
    for (const direction of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const g = game(7, 7, () => 0.999999);
        const vertical = direction[0] === 0;
        const head = direction.some(value => value === 1) ? 2 : 4;
        g.c.playing = true;
        g.c.snake.body = [0, 1, 2].map(index => vertical ?
            [0, head - index * direction[1]] : [head - index * direction[0], 0]);
        g.c.snake.direction = direction.slice();
        g.c.snake.lastDirection = direction.slice();
        g.c.snake.turned = false;
        const food = direction.some(value => value === 1) ? 3 : 1;
        g.c.food.pos = vertical ? [0, food] : [food, 0];
        g.resize(vertical ? 1 : 7, vertical ? 7 : 1);
        assert.equal(g.c.playing, true);
        for (let eaten = 1; eaten <= 4; eaten++) {
            const head = g.c.snake.body[0];
            assert.deepEqual(copy(g.c.food.pos), [head[0] + direction[0], head[1] + direction[1]]);
            g.c.update();
            assert.equal(g.c.ateFood, eaten);
            assert.equal(g.c.resetPending, false);
            validEntities(g.c);
        }
        assert.equal(g.c.completed, true);
        assert.equal(g.c.food.pos, null);
    }
});

test('walls use whole-tile bounds even for a one-cell body', () => {
    const g = game();
    assert.equal(g.c.tileSize, 10);
    for (const head of [[60, 0], [0, 60], [-1, 0], [0, -1]]) {
        g.c.snake.body = [head];
        assert.equal(g.c.snake.detectCollision(), true);
    }
    g.c.snake.body = [[59, 59]];
    assert.equal(g.c.snake.detectCollision(), false);
    g.c.snake.body = [[5, 5], [4, 5], [5, 5]];
    assert.equal(g.c.snake.detectCollision(), true);
    g.resize(605, 609);
    assert.equal(g.c.columns, 60);
    assert.equal(g.c.rows, 60);
    g.c.Math.random = () => 0.999999;
    g.c.food.newPos();
    assert.deepEqual(copy(g.c.food.pos), [59, 59]);
});

test('keyboard, touch, and mixed turns cannot reverse before a tick', () => {
    for (const mode of ['keyboard', 'touch', 'mixed']) {
        const g = game();
        movingRight(g.c);
        if (mode === 'touch') g.touch('up');
        else g.key(38);
        if (mode === 'keyboard') g.key(37);
        else g.touch('left');
        assert.deepEqual(copy(g.c.snake.direction), [0, -1]);
        g.c.update();
        assert.deepEqual(copy(g.c.snake.body[0]), [10, 9]);
        assert.equal(g.c.resetPending, false);
        g.key(37);
        g.c.update();
        assert.deepEqual(copy(g.c.snake.body[0]), [9, 9]);
    }
});

test('invalid and same-direction requests do not consume the turn allowance', () => {
    const g = game();
    movingRight(g.c);
    g.key(65);
    g.key(37);
    g.touch('right');
    assert.equal(g.c.snake.turned, false);
    g.key(38);
    assert.deepEqual(copy(g.c.snake.direction), [0, -1]);
    g.c.playing = false;
    g.c.update();
    assert.deepEqual(copy(g.c.snake.lastDirection), copy(g.c.snake.direction));
    assert.equal(g.c.snake.turned, false);
});

test('starting in the demo heading leaves the turn allowance available to mixed input', () => {
    for (const keyboardStart of [false, true]) {
        const g = game();
        movingRight(g.c);
        g.c.playing = false;
        if (keyboardStart) g.key(39);
        else g.touch('right');
        assert.equal(g.c.playing, true);
        assert.equal(g.c.snake.turned, false);
        if (keyboardStart) g.touch('up');
        else g.key(38);
        g.c.update();
        assert.deepEqual(copy(g.c.snake.body[0]), [10, 9]);
        assert.equal(g.c.resetPending, false);
    }
});

test('food samples only free cells, excluding every starting and grown body cell', () => {
    const g = game();
    g.c.newGame();
    for (let sample = 0; sample < 3600; sample++) {
        g.c.Math.random = () => sample / 3600;
        g.c.food.newPos();
        assert.ok(!g.c.snake.body.some(cell => cell.join() === g.c.food.pos.join()));
        validEntities(g.c);
    }
    movingRight(g.c);
    g.c.food.pos = [11, 10];
    g.c.Math.random = () => 0.17;
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body), [[11, 10], [10, 10], [9, 10], [8, 10]]);
    assert.equal(g.c.ateFood, 1);
    assert.equal(g.score.innerText, 'Score: 1');
    assert.ok(!g.c.snake.body.some(cell => cell.join() === g.c.food.pos.join()));
});

test('idle hidden food does not score or grow; active food does', () => {
    const g = game();
    g.c.newGame();
    g.c.food.pos = [11, 10];
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body[0]), [11, 10]);
    assert.equal(g.c.snake.body.length, 3);
    assert.equal(g.score.innerText, 'Score: 0');
    g.key(39);
    g.c.food.pos = [12, 10];
    g.c.update();
    assert.equal(g.c.snake.body.length, 4);
    assert.equal(g.score.innerText, 'Score: 1');
    g.c.update();
    assert.equal(g.score.innerText, 'Score: 1');
});

test('starting play relocates hidden food occupied by the demo body', () => {
    for (const input of ['keyboard', 'touch']) {
        const g = game();
        g.c.newGame();
        g.c.food.pos = [11, 10];
        g.c.update();
        g.c.update();
        assert.deepEqual(copy(g.c.snake.body[1]), [11, 10]);
        if (input === 'keyboard') g.key(39);
        else g.touch('right');
        assert.equal(g.c.playing, true);
        assert.ok(!g.c.snake.body.some(cell => cell.join() === g.c.food.pos.join()));
        assert.equal(g.c.snake.body.length, 3);
        assert.equal(g.score.innerText, 'Score: 0');
        validEntities(g.c);
    }
});

test('single-row and single-column previews preserve the move that completes the board', () => {
    for (const [w, h] of [[1, 4], [4, 1]]) {
        for (const input of ['keyboard', 'touch']) {
            const g = game(w, h);
            const body = copy(g.c.snake.body);
            assert.deepEqual(body, w === 1 ? [[0, 1], [0, 2], [0, 3]] : [[1, 0], [2, 0], [3, 0]]);
            g.advance(1000);
            assert.deepEqual(copy(g.c.snake.body), body);
            if (input === 'keyboard') g.key(38);
            else g.touch('up');
            g.c.update();
            assert.equal(g.c.resetPending, false);
            assert.equal(g.c.completed, true);
            assert.equal(g.c.snake.body.length, 4);
            assert.equal(g.score.innerText, 'Score: 1');
            validEntities(g.c);
        }
    }
});

test('single-lane boards can be completed regardless of random food sampling', () => {
    for (const length of [5, 12, 20, 59]) {
        for (const [w, h] of [[1, length], [length, 1]]) {
            for (const random of [() => 0, () => 0.5, () => 0.999999]) {
                const g = game(w, h, random);
                const tail = copy(g.c.snake.body[2]);
                assert.deepEqual(tail, w === 1 ? [0, length - 1] : [length - 1, 0]);
                g.key(w === 1 ? 38 : 37);
                for (let eaten = 1; eaten <= length - 3; eaten++) {
                    const head = g.c.snake.body[0];
                    const direction = g.c.snake.direction;
                    assert.deepEqual(copy(g.c.food.pos), [head[0] + direction[0], head[1] + direction[1]]);
                    g.c.update();
                    assert.equal(g.c.resetPending, false);
                    assert.equal(g.c.ateFood, eaten);
                    assert.equal(g.c.snake.body.length, eaten + 3);
                    assert.deepEqual(copy(g.c.snake.body.at(-1)), tail);
                    validEntities(g.c);
                }
                assert.equal(g.c.completed, true);
                assert.equal(g.c.playing, false);
                assert.equal(g.c.food.pos, null);
                assert.equal(g.score.innerText, `Score: ${length - 3}`);
            }
        }
    }
});

test('eating the final free cell completes and a valid input restarts fresh', () => {
    for (const input of ['keyboard', 'touch']) {
        const g = game(2, 3);
        g.c.playing = true;
        g.c.snake.body = [[0, 1], [0, 0], [1, 0], [1, 1], [1, 2]];
        g.c.snake.direction = [0, 1];
        g.c.snake.lastDirection = [0, 1];
        g.c.food.pos = [0, 2];
        g.c.update();
        assert.equal(g.c.completed, true);
        assert.equal(g.c.playing, false);
        assert.equal(g.c.food.pos, null);
        assert.equal(g.score.innerText, 'Score: 1');
        assert.equal(g.timers.filter(t => t.delay === 1000).length, 0);
        const body = copy(g.c.snake.body);
        g.advance(1000);
        assert.deepEqual(copy(g.c.snake.body), body);
        g.key(65);
        assert.equal(g.c.completed, true);
        for (const code of [37, 38, 39, 40]) {
            g.key(code, true);
            g.advance(100);
            assert.equal(g.c.completed, true);
            assert.equal(g.c.playing, false);
            assert.deepEqual(copy(g.c.snake.body), body);
            assert.equal(g.score.innerText, 'Score: 1');
        }
        if (input === 'keyboard') g.key(38);
        else g.touch('up');
        assert.equal(g.c.completed, false);
        assert.equal(g.c.playing, true);
        assert.equal(g.c.snake.body.length, 3);
        assert.equal(g.score.innerText, 'Score: 0');
        validEntities(g.c);
        g.c.update();
        assert.equal(g.c.resetPending, false);
        assert.equal(g.c.playing, true);
        assert.deepEqual(copy(g.c.snake.body[0]), [0, 0]);
        validEntities(g.c);
    }
});

test('repeated arrow events still steer during active play', () => {
    const g = game();
    movingRight(g.c);
    g.key(38, true);
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body[0]), [10, 9]);
    assert.equal(g.c.playing, true);
    assert.equal(g.c.resetPending, false);
});

test('a full starting board completes without random sampling or retrying', () => {
    const g = game(1, 3, () => { throw new Error('no random call on full board'); });
    assert.equal(g.c.completed, true);
    assert.equal(g.c.food.pos, null);
    const body = copy(g.c.snake.body);
    g.advance(1000);
    assert.deepEqual(copy(g.c.snake.body), body);
    assert.equal(g.c.resetPending, false);
});

test('collision resets asynchronously once and rejects input throughout resize cooldown', () => {
    for (const size of [[5, 5], [2, 2]]) {
        const g = game();
        movingRight(g.c);
        g.c.ateFood = 5;
        g.score.innerText = 'Score: 5';
        g.c.snake.body = [[59, 10], [58, 10], [57, 10]];
        g.c.update();
        assert.equal(g.now, 0);
        assert.equal(g.c.resetPending, true);
        assert.equal(g.c.playing, false);
        g.c.snake.die();
        g.c.update();
        assert.equal(g.timers.filter(t => t.delay === 1000).length, 1);
        const body = copy(g.c.snake.body);
        const snake = g.c.snake;
        g.key(38);
        g.touch('up');
        g.advance(500);
        assert.deepEqual(copy(g.c.snake.body), body);
        g.resize(...size);
        assert.equal(g.canvas.width, size[0]);
        assert.equal(g.canvas.height, size[1]);
        assert.equal(g.c.snake, snake);
        assert.deepEqual(copy(g.c.snake.body), body);
        assert.equal(g.c.ateFood, 5);
        assert.equal(g.score.innerText, 'Score: 5');
        g.key(39);
        g.touch('right');
        g.advance(499);
        assert.equal(g.c.resetPending, true);
        assert.equal(g.c.playing, false);
        assert.equal(g.c.snake, snake);
        assert.deepEqual(copy(g.c.snake.body), body);
        assert.equal(g.c.ateFood, 5);
        assert.equal(g.score.innerText, 'Score: 5');
        g.advance(1);
        assert.equal(g.c.resetPending, false);
        assert.equal(g.c.playing, false);
        assert.notEqual(g.c.snake, snake);
        assert.equal(g.score.innerText, 'Score: 0');
        validEntities(g.c);
        assert.equal(g.timers.filter(t => t.delay === 1000).length, 0);
    }
});

test('touch listener is non-passive and scoped to canvas client coordinates', () => {
    const g = game();
    assert.equal(g.listeners.window.touchstart, undefined);
    assert.equal(g.listeners.canvas.touchstart.options.passive, false);
    movingRight(g.c);
    assert.equal(g.touch('up', {}).defaultPrevented, false);
    assert.deepEqual(copy(g.c.snake.direction), [1, 0]);
    assert.equal(g.touch('up').defaultPrevented, true);
    assert.deepEqual(copy(g.c.snake.direction), [0, -1]);
    assert.doesNotThrow(() => g.listeners.canvas.touchstart.handler({ target: g.canvas, changedTouches: [] }));
    for (const [name, expected] of [['up', [0, -1]], ['down', [0, 1]], ['left', [-1, 0]], ['right', [1, 0]]]) {
        g.c.snake.turned = false;
        g.c.snake.direction = name === 'left' ? [0, -1] : [1, 0];
        g.c.snake.lastDirection = copy(g.c.snake.direction);
        g.touch(name);
        assert.deepEqual(copy(g.c.snake.direction), expected);
    }
});

test('a canvas tap uses the new contact while another finger is already down', () => {
    const g = game();
    movingRight(g.c);
    const older = { clientX: 20, clientY: 1000 };
    const newer = { clientX: 320, clientY: 90 };
    let prevented = false;
    g.listeners.canvas.touchstart.handler({
        target: g.canvas,
        touches: [older, newer],
        changedTouches: [newer],
        preventDefault() { prevented = true; }
    });
    assert.equal(prevented, true);
    g.c.update();
    assert.deepEqual(copy(g.c.snake.body[0]), [10, 9]);
    assert.equal(g.c.resetPending, false);
});
