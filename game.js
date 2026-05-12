/**
 * GeoSurvival Game
 * Core logic for the game
 */

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Game State
const state = {
    screen: 'nickname', // nickname, shape, playing, house, gameover
    nickname: localStorage.getItem('geoSurvival_nickname') || '',
    selectedShape: null,
    score: 0,
    distance: 0,
    level: 1,
    highScore: parseInt(localStorage.getItem('geoSurvival_highScore')) || 0,
    gameSpeed: 5,
    baseSpeed: 5,
    gravity: 0.8,
    isPaused: false,
    lastTime: 0,
    keys: {},
    wind: 0
};

// Game Objects
let player;
let obstacles = [];
let points = [];
let pursuer;
let windLines = [];
let house = null;

let lastObstacleTime = 0;
let lastPointTime = 0;

// UI Elements
const screens = {
    nickname: document.getElementById('nickname-screen'),
    shape: document.getElementById('shape-screen'),
    house: document.getElementById('house-screen'),
    gameover: document.getElementById('game-over-screen'),
    overlay: document.getElementById('game-overlay')
};

// Initialization
function init() {
    resize();
    window.addEventListener('resize', resize);
    setupUIListeners();
}

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}

function setupUIListeners() {
    // Fill nickname if exists
    if (state.nickname) {
        document.getElementById('nickname-input').value = state.nickname;
    }

    // Nickname Submit
    document.getElementById('start-btn').addEventListener('click', () => {
        const input = document.getElementById('nickname-input');
        if (input.value.trim()) {
            state.nickname = input.value.trim();
            localStorage.setItem('geoSurvival_nickname', state.nickname);
            showScreen('shape');
        } else {
            alert('Inserisci un nickname!');
        }
    });

    // Shape Selection
    document.querySelectorAll('.shape-card').forEach(card => {
        card.addEventListener('click', () => {
            if (card.classList.contains('disabled')) return;
            state.selectedShape = card.dataset.shape;
            startGame();
        });
    });

    // House Choices
    document.getElementById('home-btn').addEventListener('click', () => {
        savePoints();
        resetGame();
        showScreen('nickname');
    });

    document.getElementById('continue-btn').addEventListener('click', () => {
        nextLevel();
    });

    // Restart
    document.getElementById('restart-btn').addEventListener('click', () => {
        resetGame();
        startGame();
    });

    // Input Listeners
    window.addEventListener('keydown', e => state.keys[e.key] = true);
    window.addEventListener('keyup', e => state.keys[e.key] = false);
}

function showScreen(screenName) {
    state.screen = screenName;
    Object.keys(screens).forEach(key => {
        if (key === 'overlay') return;
        screens[key].classList.add('hidden');
    });

    if (screens[screenName]) {
        screens[screenName].classList.remove('hidden');
    }

    if (screenName === 'playing') {
        screens.overlay.classList.remove('hidden');
    } else {
        screens.overlay.classList.add('hidden');
    }
}

function startGame() {
    showScreen('playing');
    document.getElementById('nickname-display').innerText = state.nickname;

    // Reset game objects
    player = new Player(200, canvas.height - 100, 20);
    obstacles = [];
    points = [];
    pursuer = new Pursuer();
    windLines = [];
    house = null;

    state.distance = 0;
    state.gameSpeed = state.baseSpeed + (state.level - 1);
    state.isPaused = false;
    state.lastTime = performance.now();

    requestAnimationFrame(gameLoop);
}

function gameLoop(timestamp) {
    if (state.screen !== 'playing' || state.isPaused) return;

    const deltaTime = timestamp - state.lastTime;
    state.lastTime = timestamp;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    update(deltaTime);
    draw();

    requestAnimationFrame(gameLoop);
}

function update(deltaTime) {
    // Update wind
    if (Math.random() < 0.01) {
        state.wind = (Math.random() - 0.5) * (state.level * 0.5);
        if (state.level >= 2) {
            spawnWindLines();
        }
    }

    // Update distance
    state.distance += state.gameSpeed * 0.05;
    if (state.distance >= 500 && !house) {
        spawnHouse();
    }

    // Update Player
    player.update();

    // Update Pursuer
    pursuer.update(player);

    // Update Wind lines
    windLines.forEach((line, index) => {
        line.update();
        if (line.x < -100 || line.x > canvas.width + 100) windLines.splice(index, 1);
    });

    // Update Obstacles
    if (!house) {
        if (Date.now() - lastObstacleTime > 2000 / (state.level * 0.5 + 1)) {
            spawnObstacle();
            lastObstacleTime = Date.now();
        }
    }
    obstacles.forEach((obs, index) => {
        obs.update();
        if (obs.x + obs.width < 0) obstacles.splice(index, 1);

        // Collision
        if (checkCollision(player, obs)) {
            gameOver();
        }
    });

    // Update Points
    if (!house) {
        if (Date.now() - lastPointTime > 1000) {
            spawnPoint();
            lastPointTime = Date.now();
        }
    }
    points.forEach((p, index) => {
        p.update();
        if (p.x + p.radius < 0) points.splice(index, 1);

        // Collection
        if (checkCircleCollision(player, p)) {
            points.splice(index, 1);
            state.score += 10;
        }
    });

    // Speed adjustment from keys
    if (state.keys['w'] || state.keys['W']) {
        state.gameSpeed = Math.min(state.baseSpeed * 2 + (state.level), state.gameSpeed + 0.1);
    } else if (state.keys['s'] || state.keys['S']) {
        state.gameSpeed = Math.max(state.baseSpeed * 0.5, state.gameSpeed - 0.1);
    } else {
        const targetSpeed = state.baseSpeed + (state.level - 1);
        if (state.gameSpeed > targetSpeed) state.gameSpeed -= 0.05;
        if (state.gameSpeed < targetSpeed) state.gameSpeed += 0.05;
    }

    // Collision with house
    if (house && player.x >= house.x - 50) {
        reachHouse();
    }

    updateUI();
}

function draw() {
    // Draw floor
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height - 50);
    ctx.lineTo(canvas.width, canvas.height - 50);
    ctx.stroke();

    // Draw Obstacles
    obstacles.forEach(obs => obs.draw());

    // Draw Points
    points.forEach(p => p.draw());

    // Draw House
    if (house) {
        ctx.strokeStyle = '#fff';
        ctx.strokeRect(house.x - 40, canvas.height - 130, 80, 80);
        ctx.beginPath();
        ctx.moveTo(house.x - 50, canvas.height - 130);
        ctx.lineTo(house.x, canvas.height - 180);
        ctx.lineTo(house.x + 50, canvas.height - 130);
        ctx.closePath();
        ctx.stroke();
        house.x -= state.gameSpeed;
    }

    // Draw Player
    player.draw();

    // Draw Pursuer
    pursuer.draw();

    // Draw Wind lines
    windLines.forEach(line => line.draw());
}

function spawnHouse() {
    house = { x: canvas.width + 200 };
}

function spawnWindLines() {
    for (let i = 0; i < 5; i++) {
        windLines.push(new WindLine());
    }
}

function spawnObstacle() {
    const type = Math.random() > 0.5 ? 'triangle' : 'block';
    if (type === 'triangle') {
        obstacles.push(new Obstacle(canvas.width, canvas.height - 50, 30, 40, 'triangle'));
    } else {
        // Falling block
        obstacles.push(new Obstacle(canvas.width + 200, 0, 40, 40, 'block'));
    }
}

function spawnPoint() {
    const y = canvas.height - 100 - Math.random() * 200;
    points.push(new Point(canvas.width, y));
}

function checkCollision(circle, rect) {
    // AABB vs Circle collision
    let closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.width));
    let closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.height));

    let distanceX = circle.x - closestX;
    let distanceY = circle.y - closestY;

    let distanceSquared = (distanceX * distanceX) + (distanceY * distanceY);
    return distanceSquared < (circle.radius * circle.radius);
}

function checkCircleCollision(c1, c2) {
    let dx = c1.x - c2.x;
    let dy = c1.y - c2.y;
    let distance = Math.sqrt(dx * dx + dy * dy);
    return distance < c1.radius + c2.radius;
}

function reachHouse() {
    state.isPaused = true;
    showScreen('house');
    // Change animation to sleeping
    player.isSleeping = true;
}

// Classes
class Player {
    constructor(x, y, radius) {
        this.x = x;
        this.y = y;
        this.radius = radius;
        this.vy = 0;
        this.vx = 0; // Wind affect
        this.jumpForce = -15;
        this.isGrounded = false;
        this.rotation = 0;
        this.isSleeping = false;
    }

    update() {
        if (this.isSleeping) return;
        // Gravity
        this.vy += state.gravity;

        // Wind affect
        if (!this.isGrounded) {
            this.vx += state.wind * 0.1;
            this.vy += Math.abs(state.wind) * 0.05; // Wind can slow down jump
        } else {
            this.vx *= 0.9; // Friction
        }

        this.y += this.vy;
        this.x += this.vx;

        // Keep player in bounds (approx)
        if (this.x < 50) this.x = 50;
        if (this.x > 400) this.x = 400;

        // Floor collision
        const floorY = canvas.height - 50 - this.radius;
        if (this.y > floorY) {
            this.y = floorY;
            this.vy = 0;
            this.isGrounded = true;
        } else {
            this.isGrounded = false;
        }

        // Jump
        if (state.keys[' '] && this.isGrounded) {
            this.vy = this.jumpForce;
        }

        // Variable jump height
        if (!state.keys[' '] && this.vy < -5) {
            this.vy = -5;
        }

        // Rolling animation
        this.rotation += state.gameSpeed * 0.05;
    }

    draw() {
        ctx.save();
        ctx.translate(this.x, this.y);

        // Ensure player is always white even if other things change
        ctx.strokeStyle = '#fff';
        ctx.fillStyle = '#fff';

        if (this.isSleeping) {
            // Sleeping animation: "Zzz"
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.font = '20px Courier New';
            ctx.fillStyle = '#fff';
            const zOffset = Math.sin(Date.now() * 0.005) * 10;
            ctx.fillText('Z', this.radius + 5, -this.radius - zOffset);
            ctx.fillText('z', this.radius + 15, -this.radius - 10 - zOffset);
        } else {
            ctx.rotate(this.rotation);
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
            ctx.stroke();
            // Line inside to show rotation
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(this.radius, 0);
            ctx.stroke();
        }
        ctx.restore();
    }
}

class Obstacle {
    constructor(x, y, width, height, type) {
        this.x = x;
        this.y = y;
        this.width = width;
        this.height = height;
        this.type = type; // triangle, block
        if (this.type === 'triangle') {
            this.y = y - height;
        }
    }

    update() {
        if (this.type === 'block') {
            if (this.y < canvas.height - 50 - this.height) {
                this.y += 5; // Gravity for falling block
            }
        }
        this.x -= state.gameSpeed;
    }

    draw() {
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        if (this.type === 'triangle') {
            ctx.beginPath();
            ctx.moveTo(this.x, this.y + this.height);
            ctx.lineTo(this.x + this.width / 2, this.y);
            ctx.lineTo(this.x + this.width, this.y + this.height);
            ctx.closePath();
            ctx.fill();
        } else {
            ctx.fillRect(this.x, this.y, this.width, this.height);
        }
    }
}

class WindLine {
    constructor() {
        this.x = state.wind > 0 ? -50 : canvas.width + 50;
        this.y = Math.random() * canvas.height;
        this.speed = (Math.abs(state.wind) + 2) * (state.wind > 0 ? 1 : -1);
        this.length = 20 + Math.random() * 30;
    }

    update() {
        this.x += this.speed + (state.wind > 0 ? state.gameSpeed * -1 : state.gameSpeed * -1);
        // Wind lines should move relative to wind and ground speed
        this.x += state.wind * 2;
    }

    draw() {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.bezierCurveTo(this.x + 10, this.y - 10, this.x + 20, this.y + 10, this.x + this.length, this.y);
        ctx.stroke();
    }
}

class Point {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.radius = 8;
    }

    update() {
        this.x -= state.gameSpeed;
    }

    draw() {
        ctx.fillStyle = '#ff0';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fill();
    }
}

class Pursuer {
    constructor() {
        this.x = -100;
        this.y = canvas.height - 90;
        this.radius = 40;
    }

    update(player) {
        const targetSpeed = state.baseSpeed + (state.level - 1);
        if (state.gameSpeed < targetSpeed) {
            this.x += 1;
        } else if (state.gameSpeed > targetSpeed) {
            this.x -= 1;
        }

        if (this.x < -100) this.x = -100;

        // Collision with player
        if (this.x + this.radius > player.x - player.radius) {
            gameOver();
        }
    }

    draw() {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Pacman shape
        const mouthOpen = Math.sin(Date.now() * 0.01) * 0.2 + 0.2;
        ctx.arc(this.x, this.y, this.radius, mouthOpen * Math.PI, (2 - mouthOpen) * Math.PI);
        ctx.lineTo(this.x, this.y);
        ctx.closePath();
        ctx.stroke();
    }
}

function gameOver() {
    state.screen = 'gameover';
    savePoints();
    showScreen('gameover');
    document.getElementById('final-score').innerText = `Punteggio finale: ${state.score}`;
}

function resetGame() {
    state.score = 0;
    state.distance = 0;
    state.level = 1;
    updateUI();
}

function nextLevel() {
    state.level++;
    state.distance = 0;
    state.isPaused = false;
    house = null;

    // Reset player and objects for new level
    player.isSleeping = false;
    player.x = 200;
    player.vx = 0;
    player.vy = 0;

    obstacles = [];
    points = [];
    windLines = [];
    pursuer.x = -100;

    state.gameSpeed = state.baseSpeed + (state.level - 1);
    state.lastTime = performance.now();

    showScreen('playing');
    updateUI();
    requestAnimationFrame(gameLoop);
}

function savePoints() {
    if (state.score > state.highScore) {
        state.highScore = state.score;
        localStorage.setItem('geoSurvival_highScore', state.highScore);
    }
}

function updateUI() {
    document.getElementById('score-display').innerText = `Punti: ${state.score}`;
    document.getElementById('distance-display').innerText = `Distanza: ${Math.floor(state.distance)}m / 500m`;
    document.getElementById('level-display').innerText = `Livello: ${state.level}`;
}

// Initial Call
init();
