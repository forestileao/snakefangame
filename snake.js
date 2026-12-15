        /*
        < ------------------------------------------------------- >
        THIS PROGRAM IS A FANGAME OF THE CLASSIC SNAKE.

        - Coded in Javascript using the CANVAS TAG from html5.
        - By: P. F. Leão

        < --------------------- HAVE FUN :D --------------------- >
        */

        var canvas, score, ctx, HEIGHT, WIDTH, FPS, tileSize, playing;
        var snake, food, ateFood, columns, rows, boardReady;
        var resetPending = false, completed = false;

        var keys = {
            left: 37,
            up: 38,
            right: 39,
            down: 40
        }
        window.addEventListener("resize", resizeWindow);
        // Resizes the canvas based in the window resolution.

        window.addEventListener('keydown', keyDown);

        function touchStart(e) {
            if (e.target != canvas || !e.changedTouches || !e.changedTouches.length) return;
            e.preventDefault();
            var touch = e.changedTouches[0];
            var bounds = canvas.getBoundingClientRect();
            var x = touch.clientX - bounds.left;
            var y = touch.clientY - bounds.top;
            if (y < bounds.height * 0.35) requestTurn([0, -1]);
            else if (y > bounds.height * 0.65) requestTurn([0, 1]);
            else if (x > bounds.width / 2) requestTurn([1, 0]);
            else requestTurn([-1, 0]);
        }

        function keyDown(e) {
            if (completed && e.repeat) return;
            switch (e.keyCode) {
                case keys.left: requestTurn([-1, 0]); break;
                case keys.up: requestTurn([0, -1]); break;
                case keys.right: requestTurn([1, 0]); break;
                case keys.down: requestTurn([0, 1]); break;
            }
        }

        function requestTurn(direction) {
            if (!boardReady || resetPending) return;
            if (completed) newGame();
            if (completed) return;
            if (!playing) {
                if (food.pos && snake.body.some(function(cell) {
                    return cell[0] == food.pos[0] && cell[1] == food.pos[1];
                })) food.newPos();
                if (completed) return;
                // Start with the requested move, or a legal turn if it is blocked.
                var opening = direction.slice();
                for (var turn = 0; turn < 4; turn++) {
                    if (canMove(opening)) {
                        snake.direction = opening;
                        snake.turned = opening[0] != snake.lastDirection[0] || opening[1] != snake.lastDirection[1];
                        snake.resizeInvalidated = false;
                        playing = true; // Press any arrow key or touch the game to play.
                        return;
                    }
                    opening = [-opening[1], opening[0]];
                }
                return;
            }
            var last = snake.lastDirection;
            if (direction[0] == -last[0] && direction[1] == -last[1]) return;
            if (direction[0] == snake.direction[0] && direction[1] == snake.direction[1]) return;
            if (snake.turned) return;
            snake.direction = direction;
            snake.turned = true;
            snake.resizeInvalidated = false;
        }

        function inBounds(pos) {
            return pos[0] >= 0 && pos[0] < columns && pos[1] >= 0 && pos[1] < rows;
        }

        function canMove(direction) {
            var head = snake.body[0];
            var next = [head[0] + direction[0], head[1] + direction[1]];
            var growing = food.pos && next[0] == food.pos[0] && next[1] == food.pos[1];
            return inBounds(next) &&
                !(direction[0] == -snake.lastDirection[0] && direction[1] == -snake.lastDirection[1]) &&
                !snake.body.slice(0, growing ? snake.body.length : -1).some(function(cell) {
                    return cell[0] == next[0] && cell[1] == next[1];
                });
        }

        function resizeWindow() {
            if (!canvas) return;
            var previousColumns = columns, previousRows = rows;
            WIDTH = window.innerWidth;
            HEIGHT = window.innerHeight;

            canvas.width = WIDTH;
            canvas.height = HEIGHT;

            tileSize = Math.max(1, Math.floor(WIDTH / 60), Math.floor(HEIGHT / 60));
            // Only whole tiles are playable; exclude partial edge strips.
            columns = Math.floor(WIDTH / tileSize);
            rows = Math.floor(HEIGHT / tileSize);
            var wasReady = boardReady;
            boardReady = columns > 0 && rows > 0 && (columns >= 3 || rows >= 3);
            if (!snake || resetPending) return;
            if (!boardReady || !wasReady || !snake.body.every(inBounds) ||
                (food.pos && !inBounds(food.pos))) {
                newGame();
                return;
            }
            var head = snake.body[0];
            var last = snake.lastDirection;
            var queued = [head[0] + snake.direction[0], head[1] + snake.direction[1]];
            if (playing && !inBounds(queued) && (snake.resizeInvalidated ||
                (queued[0] >= 0 && queued[0] < previousColumns && queued[1] >= 0 && queued[1] < previousRows))) {
                // Keep retrying across resizes until this invalidated move is replaced.
                snake.resizeInvalidated = true;
                var fallback = [last, [1, 0], [0, 1], [-1, 0], [0, -1]].find(canMove);
                if (fallback) {
                    snake.direction = fallback.slice();
                    snake.turned = fallback[0] != last[0] || fallback[1] != last[1];
                    snake.resizeInvalidated = false;
                }
            } else if (inBounds(queued)) snake.resizeInvalidated = false;
            // Every free single-lane cell must be ahead of a straight snake.
            if (!completed && (columns == 1 || rows == 1) && snake.body.length < columns * rows) {
                var tail = snake.body[snake.body.length - 1];
                if (inBounds([tail[0] - last[0], tail[1] - last[1]]) ||
                    !snake.body.every(function(cell, index) {
                        return cell[0] == head[0] - index * last[0] && cell[1] == head[1] - index * last[1];
                    })) {
                    newGame();
                    return;
                }
                food.newPos();
            }
            if (!playing && !completed && ![[1, 0], [0, 1], [-1, 0], [0, -1]].some(canMove)) newGame();
        }

        function init() {
            canvas = document.createElement('canvas');
            canvas.addEventListener('touchstart', touchStart, { passive: false });
            resizeWindow();
            document.body.appendChild(canvas);
            ctx = canvas.getContext("2d");
            FPS = 15;
            ateFood = 0;
            score = document.getElementById('score');
            score.innerText = `Score: ${ateFood}`;

            newGame();
            run();
        }

        function newGame() {
            playing = false;
            completed = false;
            snake = new Snake();
            food = new Food();
            ateFood = 0;
            score.innerText = `Score: ${ateFood}`;
            if (boardReady) food.newPos();
        }

        function Snake() {
            this.body = [];
            this.color = "#82047A";
            this.direction = [0, -1];
            if (boardReady) {
                if (columns > 10 && rows > 12) this.body = [[10, 10], [10, 11], [10, 12]];
                else if (rows >= 3) {
                    var x = Math.floor(columns / 2);
                    var y = columns == 1 ? rows - 3 : Math.min(10, rows - 3);
                    this.body = [[x, y], [x, y + 1], [x, y + 2]];
                } else {
                    var x = rows == 1 ? columns - 3 : Math.min(10, columns - 3);
                    var y = Math.floor(rows / 2);
                    this.body = [[x, y], [x + 1, y], [x + 2, y]];
                    this.direction = [-1, 0];
                }
            }
            this.lastDirection = this.direction.slice();
            this.turned = false;
            this.resizeInvalidated = false;
            this.update = function() {
                if (!playing) {
                    if (columns == 1 || rows == 1) return;
                    // Try clockwise turns before moving, including on narrow boards.
                    var direction = this.direction.slice();
                    var head = this.body[0];
                    if ((direction[1] == -1 && head[1] <= rows * 0.2) ||
                        (direction[0] == 1 && head[0] >= columns * 0.8) ||
                        (direction[1] == 1 && head[1] >= rows * 0.9) ||
                        (direction[0] == -1 && head[0] <= columns * 0.2)) {
                        direction = [-direction[1], direction[0]];
                    }
                    var found = false;
                    for (var turn = 0; turn < 4; turn++) {
                        var candidate = [head[0] + direction[0], head[1] + direction[1]];
                        if (inBounds(candidate) && !this.body.slice(0, -1).some(function(cell) {
                            return cell[0] == candidate[0] && cell[1] == candidate[1];
                        })) {
                            this.direction = direction;
                            found = true;
                            break;
                        }
                        direction = [-direction[1], direction[0]];
                    }
                    if (!found) return;
                }
                var nextPos = [this.body[0][0] + this.direction[0], this.body[0][1] + this.direction[1]];
                this.lastPos = this.body.pop();
                this.body.splice(0, 0, nextPos);
                this.lastDirection = this.direction.slice();
                this.turned = false;
                this.resizeInvalidated = false;
            }
            this.addCell = function() {
                this.body.push(this.lastPos);
            }
            this.draw = function() {
                ctx.fillStyle = this.color;

                for (var i = 0; i < this.body.length; i++) {
                    ctx.fillRect(this.body[i][0] * tileSize, this.body[i][1] * tileSize, tileSize, tileSize);
                }
            }
            this.die = function() {
                if (resetPending) return;
                resetPending = true;
                playing = false;
                setTimeout(function() {
                    resetPending = false;
                    newGame();
                }, 1000);
            }
            this.detectCollision = function() {
                if (!this.body.length) return false;
                if (!inBounds(this.body[0])) return true;
                for (var part = 1; part < this.body.length; part++) {
                    if (this.body[0][0] == this.body[part][0] && this.body[0][1] == this.body[part][1]) {
                        return true;
                    }
                }
                return false;
            }
        }
        function Food() {
            this.color = "#E31C29";
            this.pos = null;

            this.newPos = function() {
                this.pos = null;
                if (!boardReady) return;
                var occupied = new Set(snake.body.map(function(cell) { return cell.join(','); }));
                var free = [];
                for (var y = 0; y < rows; y++) {
                    for (var x = 0; x < columns; x++) {
                        if (!occupied.has(x + ',' + y)) free.push([x, y]);
                    }
                }
                if (!free.length) {
                    completed = true;
                    playing = false;
                    return;
                }
                // Feed the next cell ahead in either direction along a single lane.
                this.pos = columns == 1 || rows == 1 ?
                    [snake.body[0][0] + snake.lastDirection[0], snake.body[0][1] + snake.lastDirection[1]] :
                    free[Math.floor(Math.random() * free.length)];
            }

            this.draw = function() {
                if (!this.pos) return;
                ctx.fillStyle = this.color;
                ctx.fillRect(this.pos[0] * tileSize,this.pos[1] * tileSize,tileSize,tileSize);
            }
        }

        function update() {
            if (!boardReady || resetPending || completed) return;
            snake.update();
            // Check collision before consuming food or changing the score.
            if (snake.detectCollision()) {
                snake.die();
                return;
            }
            if (playing && food.pos && food.pos[0] == snake.body[0][0] && food.pos[1] == snake.body[0][1]) {
                snake.addCell();
                ateFood += 1;
                score.innerText = `Score: ${ateFood}`;
                food.newPos();
            }
        }
        function run () {
            update();
            draw();
            setTimeout(run, 1000 / FPS);
        }
        function draw() {
            ctx.clearRect(0, 0, WIDTH, HEIGHT);
            if (playing) {
                food.draw();
            }
            snake.draw();
        }

        init();
