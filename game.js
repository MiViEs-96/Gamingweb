/**
 * Village Manager Game
 */

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Game Configuration
const CONFIG = {
    GRID_SIZE: 40,
    TAX_INTERVAL: 120000, // 2 minutes
    AGE_INTERVAL: 1800000, // 30 minutes
    CHANCE_BIRTH: 0.5,
    HUNGER_MAX: 5,
    COST_HOUSE: 5,
    COST_PLOT_SMALL: 1,
    COST_PLOT_MEDIUM: 3,
    COST_PLOT_LARGE: 10,
    COST_DESTROY: 5
};

// Game State
const state = {
    coins: 10,
    food: 20,
    population: [],
    buildings: [],
    gridOccupancy: {}, // "x,y" => building object
    selectedTool: null, // 'build', 'destroy', 'people', 'research'
    buildType: null,
    lastTick: Date.now(),
    lastTax: Date.now(),
    grid: [],
    workers: {
        small: 0,
        medium: 0,
        large: 0
    }
};

class Building {
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.w = 1;
        this.h = 1;
    }

    draw() {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        const px = this.x * CONFIG.GRID_SIZE;
        const py = this.y * CONFIG.GRID_SIZE;
        const sz = CONFIG.GRID_SIZE;

        if (this.type === 'house') {
            // House with roof
            ctx.strokeRect(px + 5, py + 15, sz - 10, sz - 20);
            ctx.beginPath();
            ctx.moveTo(px + 2, py + 15);
            ctx.lineTo(px + sz / 2, py + 5);
            ctx.lineTo(px + sz - 2, py + 15);
            ctx.stroke();
            // Door
            ctx.strokeRect(px + sz/2 - 4, py + sz - 12, 8, 7);
        } else if (this.type === 'well') {
            ctx.beginPath();
            ctx.arc(px + sz / 2, py + sz / 2, sz / 3, 0, Math.PI * 2);
            ctx.stroke();
            // Roof over well
            ctx.beginPath();
            ctx.moveTo(px + 5, py + 10);
            ctx.lineTo(px + sz/2, py + 2);
            ctx.lineTo(px + sz - 5, py + 10);
            ctx.stroke();
        } else if (this.type === 'road') {
            ctx.strokeStyle = '#333';
            ctx.strokeRect(px, py, sz, sz);
            ctx.strokeStyle = '#fff';
            ctx.beginPath();
            ctx.moveTo(px + sz/2, py);
            ctx.lineTo(px + sz/2, py + sz);
            ctx.setLineDash([5, 5]);
            ctx.stroke();
            ctx.setLineDash([]);
        } else if (this.type.startsWith('plot')) {
            ctx.strokeRect(px + 4, py + 4, sz - 8, sz - 8);
            // Rows
            for(let i=1; i<4; i++) {
                ctx.beginPath();
                ctx.moveTo(px + 6, py + (sz/4)*i);
                ctx.lineTo(px + sz - 6, py + (sz/4)*i);
                ctx.stroke();
            }
            // Small dots for crops
            ctx.fillStyle = '#fff';
            for(let i=1; i<4; i++) {
                for(let j=1; j<4; j++) {
                    ctx.fillRect(px + (sz/4)*j - 1, py + (sz/4)*i - 1, 2, 2);
                }
            }
        }
    }
}

class Person {
    constructor(x, y, isAdult = true) {
        this.x = x * CONFIG.GRID_SIZE;
        this.y = y * CONFIG.GRID_SIZE;
        this.targetX = this.x;
        this.targetY = this.y;
        this.isAdult = isAdult;
        this.health = CONFIG.HUNGER_MAX;
        this.birthTime = Date.now();
        this.state = 'idle'; // idle, walking, working, drinking
    }

    update(dt) {
        // Move towards target
        const dx = this.targetX - this.x;
        const dy = this.targetY - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 2) {
            this.x += (dx / dist) * 0.5; // slow speed
            this.y += (dy / dist) * 0.5;
            this.state = 'walking';
        } else {
            this.state = 'idle';
            // Simple AI: periodically change target
            if (Math.random() < 0.01) {
                const behaviors = ['home', 'work', 'well', 'idle'];
                const b = behaviors[Math.floor(Math.random() * behaviors.length)];

                if (b === 'idle') {
                    this.targetX = this.x + (Math.random() - 0.5) * 40;
                    this.targetY = this.y + (Math.random() - 0.5) * 40;
                } else if (b === 'home') {
                    const houses = state.buildings.filter(bu => bu.type === 'house');
                    if (houses.length) {
                        const h = houses[Math.floor(Math.random() * houses.length)];
                        this.targetX = h.x * CONFIG.GRID_SIZE;
                        this.targetY = h.y * CONFIG.GRID_SIZE;
                    }
                } else if (b === 'well') {
                    const well = state.buildings.find(bu => bu.type === 'well');
                    if (well) {
                        this.targetX = well.x * CONFIG.GRID_SIZE;
                        this.targetY = well.y * CONFIG.GRID_SIZE;
                    }
                } else if (b === 'work') {
                    const plots = state.buildings.filter(bu => bu.type.startsWith('plot'));
                    if (plots.length) {
                        const p = plots[Math.floor(Math.random() * plots.length)];
                        this.targetX = p.x * CONFIG.GRID_SIZE;
                        this.targetY = p.y * CONFIG.GRID_SIZE;
                    }
                }
            }
        }
    }

    draw() {
        ctx.fillStyle = '#fff';
        const size = this.isAdult ? 6 : 3;
        const cx = this.x + CONFIG.GRID_SIZE/2;
        const cy = this.y + CONFIG.GRID_SIZE/2;

        ctx.beginPath();
        ctx.arc(cx, cy, size, 0, Math.PI * 2);
        ctx.fill();

        // Health Bar
        if (this.health < CONFIG.HUNGER_MAX) {
            const barW = 20;
            const barH = 3;
            ctx.strokeStyle = '#fff';
            ctx.strokeRect(cx - barW/2, cy - size - 8, barW, barH);
            ctx.fillStyle = '#fff';
            ctx.fillRect(cx - barW/2, cy - size - 8, (this.health / CONFIG.HUNGER_MAX) * barW, barH);
        }
    }
}

function addBuilding(x, y, type, isFixed = false) {
    const b = new Building(x, y, type);
    b.isFixed = isFixed;
    state.buildings.push(b);
    state.gridOccupancy[`${x},${y}`] = b;
}

function init() {
    resize();
    window.addEventListener('resize', resize);

    // Initial Setup: Well at center, Road, 2 Houses, 1 Small Plot
    const cx = Math.floor(window.innerWidth / CONFIG.GRID_SIZE / 2);
    const cy = Math.floor(window.innerHeight / CONFIG.GRID_SIZE / 2);

    addBuilding(cx, cy, 'well', true);
    addBuilding(cx, cy + 1, 'road', true);
    addBuilding(cx - 1, cy, 'house');
    addBuilding(cx + 1, cy, 'house');
    addBuilding(cx, cy - 1, 'plot_small');

    // 2 Adults
    state.population.push(new Person(cx - 1, cy));
    state.population.push(new Person(cx + 1, cy));

    setupUI();
    requestAnimationFrame(gameLoop);
}

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}

function setupUI() {
    document.getElementById('btn-people').onclick = () => toggleMenu('people');
    document.getElementById('btn-build').onclick = () => toggleMenu('build');
    document.getElementById('btn-destroy').onclick = () => toggleMenu('destroy');
    document.getElementById('btn-research').onclick = () => toggleMenu('research');

    canvas.addEventListener('mousedown', handleCanvasClick);
}

function toggleMenu(menu) {
    const content = document.getElementById('dropdown-content');
    if (state.selectedTool === menu) {
        content.classList.add('hidden');
        state.selectedTool = null;
    } else {
        state.selectedTool = menu;
        content.classList.remove('hidden');
        renderMenuContent();
    }
}

function renderMenuContent() {
    const content = document.getElementById('dropdown-content');
    content.innerHTML = '';

    if (state.selectedTool === 'build') {
        const builds = [
            { id: 'house', name: 'House', cost: CONFIG.COST_HOUSE },
            { id: 'plot_small', name: 'Small Plot', cost: CONFIG.COST_PLOT_SMALL },
            { id: 'plot_medium', name: 'Medium Plot', cost: CONFIG.COST_PLOT_MEDIUM },
            { id: 'plot_large', name: 'Large Plot', cost: CONFIG.COST_PLOT_LARGE }
        ];
        builds.forEach(b => {
            const div = document.createElement('div');
            div.className = 'build-item';
            div.innerHTML = `${b.name} (${b.cost}c) <button onclick="setBuildType('${b.id}')">Select</button>`;
            content.appendChild(div);
        });
    } else if (state.selectedTool === 'people') {
        const adults = state.population.filter(p => p.isAdult).length;
        const assigned = state.workers.small + state.workers.medium + state.workers.large;
        const available = adults - assigned;

        content.innerHTML = `<h4>Workers</h4>`;
        content.innerHTML += `<p>Available: ${available} / ${adults}</p>`;

        const types = [
            { id: 'small', name: 'Small Plot (1)', size: 1 },
            { id: 'medium', name: 'Medium Plot (3)', size: 3 },
            { id: 'large', name: 'Large Plot (10)', size: 10 }
        ];

        types.forEach(t => {
            const div = document.createElement('div');
            div.className = 'worker-item';
            div.innerHTML = `
                ${t.name}: ${state.workers[t.id]}
                <button onclick="changeWorkers('${t.id}', -${t.size})">-</button>
                <button onclick="changeWorkers('${t.id}', ${t.size})">+</button>
            `;
            content.appendChild(div);
        });
    } else if (state.selectedTool === 'destroy') {
        content.innerHTML = 'Click on building to destroy (Cost: 5 coins)';
    } else if (state.selectedTool === 'research') {
        content.innerHTML = 'Research Menu (Not available)';
    }
}

// Global functions for UI
window.setBuildType = (type) => {
    state.buildType = type;
    document.getElementById('dropdown-content').classList.add('hidden');
};

window.changeWorkers = (type, amount) => {
    const adults = state.population.filter(p => p.isAdult).length;
    const assigned = state.workers.small + state.workers.medium + state.workers.large;

    if (amount > 0) {
        if (assigned + amount <= adults) {
            state.workers[type] += amount;
        }
    } else {
        if (state.workers[type] + amount >= 0) {
            state.workers[type] += amount;
        }
    }
    renderMenuContent();
};

function handleCanvasClick(e) {
    const rect = canvas.getBoundingClientRect();
    const gx = Math.floor((e.clientX - rect.left) / CONFIG.GRID_SIZE);
    const gy = Math.floor((e.clientY - rect.top) / CONFIG.GRID_SIZE);
    const key = `${gx},${gy}`;

    if (state.selectedTool === 'build' && state.buildType) {
        if (state.gridOccupancy[key]) {
            alert('Space occupied!');
            return;
        }
        let cost = 0;
        if (state.buildType === 'house') cost = CONFIG.COST_HOUSE;
        if (state.buildType === 'plot_small') cost = CONFIG.COST_PLOT_SMALL;
        if (state.buildType === 'plot_medium') cost = CONFIG.COST_PLOT_MEDIUM;
        if (state.buildType === 'plot_large') cost = CONFIG.COST_PLOT_LARGE;

        if (state.coins >= cost) {
            state.coins -= cost;
            addBuilding(gx, gy, state.buildType);
        } else {
            alert('Not enough coins!');
        }
    } else if (state.selectedTool === 'destroy') {
        const b = state.gridOccupancy[key];
        if (b) {
            if (b.isFixed) {
                alert('Cannot destroy this!');
                return;
            }
            if (state.coins >= CONFIG.COST_DESTROY) {
                state.coins -= CONFIG.COST_DESTROY;

                // If we destroy a house, we might need to kick people out if over capacity
                // For simplicity, we just remove the building and the capacity logic in update() will handle the rest

                state.buildings = state.buildings.filter(item => item !== b);
                delete state.gridOccupancy[key];

                // Recalculate workers to ensure they don't exceed plots available
                const smallPlots = state.buildings.filter(bu => bu.type === 'plot_small').length;
                const medPlots = state.buildings.filter(bu => bu.type === 'plot_medium').length;
                const largePlots = state.buildings.filter(bu => bu.type === 'plot_large').length;

                state.workers.small = Math.min(state.workers.small, smallPlots);
                state.workers.medium = Math.min(state.workers.medium, Math.floor(state.workers.medium / 3) * 3); // Ensure multiples of 3
                state.workers.medium = Math.min(state.workers.medium, medPlots * 3);
                state.workers.large = Math.min(state.workers.large, largePlots * 10);

            } else {
                alert('Not enough coins to destroy!');
            }
        }
    }
}

function gameLoop() {
    const now = Date.now();
    const dt = now - state.lastTick;
    state.lastTick = now;

    update(dt);
    draw();

    requestAnimationFrame(gameLoop);
}

function update(dt) {
    const now = Date.now();

    // Resource Logic (per second)
    const secondElapsed = dt / 1000;

    // 1. Calculate Production
    let currentProd = 0;
    const smallPlotsCount = state.buildings.filter(b => b.type === 'plot_small').length;
    const medPlotsCount = state.buildings.filter(b => b.type === 'plot_medium').length;
    const largePlotsCount = state.buildings.filter(b => b.type === 'plot_large').length;

    currentProd += Math.min(state.workers.small, smallPlotsCount) * 1.5;
    currentProd += Math.min(Math.floor(state.workers.medium / 3), medPlotsCount) * 5;
    currentProd += Math.min(Math.floor(state.workers.large / 10), largePlotsCount) * 20;

    state.food += currentProd * secondElapsed;

    // 2. Consumption and Hunger
    for (let i = state.population.length - 1; i >= 0; i--) {
        const p = state.population[i];
        const consumption = p.isAdult ? 1 : 0.5;
        const needed = consumption * secondElapsed;

        if (state.food >= needed) {
            state.food -= needed;
            // Recover health if food available
            if (p.health < CONFIG.HUNGER_MAX) {
                p.health += 0.1 * secondElapsed;
            }
        } else {
            state.food = 0;
            p.health -= 1 * secondElapsed;
            if (p.health <= 0) {
                // Remove person
                state.population.splice(i, 1);
                // Auto-unassign worker if adult died
                if (p.isAdult) {
                    // Simple unassign from anywhere
                    if (state.workers.large > 0) state.workers.large--;
                    else if (state.workers.medium > 0) state.workers.medium--;
                    else if (state.workers.small > 0) state.workers.small--;
                }
                continue;
            }
        }

        p.update(dt);

        // Aging
        if (!p.isAdult && now - p.birthTime > CONFIG.AGE_INTERVAL) {
            p.isAdult = true;
            // Check if there is space in houses for new adult
            const houseCapacity = state.buildings.filter(b => b.type === 'house').length * 2; // 2 adults per house
            const adults = state.population.filter(pers => pers.isAdult).length;
            if (adults > houseCapacity) {
                // No space, they leave
                state.population.splice(i, 1);
            }
        }
    }

    // 3. Taxes (every 2 mins)
    if (now - state.lastTax > CONFIG.TAX_INTERVAL) {
        const adults = state.population.filter(p => p.isAdult).length;
        state.coins += adults; // 1 coin per adult
        state.lastTax = now;
    }

    // 4. Growth (Births and Foreigners)
    // Check every 10 seconds for simplified performance
    if (!state.lastGrowthCheck || now - state.lastGrowthCheck > 10000) {
        state.lastGrowthCheck = now;

        const adultsCount = state.population.filter(p => p.isAdult).length;
        const childrenCount = state.population.length - adultsCount;
        const housesCount = state.buildings.filter(b => b.type === 'house').length;
        const totalCapacity = housesCount * 4; // 2 adults + 2 children
        const adultCapacity = housesCount * 2;
        const childCapacity = housesCount * 2;

        const consumption = (adultsCount * 1) + (childrenCount * 0.5);
        const surplus = currentProd - consumption;

        // Birth Logic
        // 50% chance if 2 adults in a house and space for child
        if (adultsCount >= 2 && childrenCount < childCapacity) {
            if (Math.random() < 0.5) {
                const cx = Math.floor(canvas.width / CONFIG.GRID_SIZE / 2);
                const cy = Math.floor(canvas.height / CONFIG.GRID_SIZE / 2);
                state.population.push(new Person(cx, cy, false));
            }
        }

        // Foreigner Logic
        // Probability = surplus / 100
        if (surplus > 0 && adultsCount < adultCapacity) {
            const prob = surplus / 100;
            if (Math.random() < prob) {
                const cx = Math.floor(canvas.width / CONFIG.GRID_SIZE / 2);
                const cy = Math.floor(canvas.height / CONFIG.GRID_SIZE / 2);
                state.population.push(new Person(cx, cy, true));
            }
        }
    }

    updateStats();
}

function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Grid
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1;
    for(let x=0; x<canvas.width; x+=CONFIG.GRID_SIZE) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for(let y=0; y<canvas.height; y+=CONFIG.GRID_SIZE) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }

    state.buildings.forEach(b => b.draw());
    state.population.forEach(p => p.draw());
}

function updateStats() {
    document.getElementById('stat-coins').innerText = Math.floor(state.coins);
    document.getElementById('stat-food').innerText = Math.floor(state.food);

    const adults = state.population.filter(p => p.isAdult).length;
    const children = state.population.length - adults;

    let currentProd = 0;
    const smallPlots = state.buildings.filter(b => b.type === 'plot_small').length;
    const medPlots = state.buildings.filter(b => b.type === 'plot_medium').length;
    const largePlots = state.buildings.filter(b => b.type === 'plot_large').length;

    currentProd += Math.min(state.workers.small, smallPlots) * 1.5;
    currentProd += Math.min(Math.floor(state.workers.medium / 3), medPlots) * 5;
    currentProd += Math.min(Math.floor(state.workers.large / 10), largePlots) * 20;

    document.getElementById('stat-prod').innerText = currentProd.toFixed(1);
    document.getElementById('stat-pop').innerText = state.population.length;
    document.getElementById('stat-adults').innerText = adults;
    document.getElementById('stat-children').innerText = children;
}

init();
