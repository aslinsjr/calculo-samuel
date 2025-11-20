 // --- Configuração do Canvas ---
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');

    function resizeCanvas() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    // --- Estado do Jogo ---
    let gameState = 'start'; // start, playing, paused, gameover
    let frameCount = 0;
    let score = 0;
    
    // Variável temporária para guardar dados do modal
    let currentModalData = {
        type: 'loot', // 'loot' ou 'critical_heal'
        coinObj: null,
        coinIndex: -1,
        correctAnswer: 0,
        zombieRef: null // referência ao zumbi que atacou
    };

    // --- Áudio Simples (Osciladores) ---
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioContext();

    function playSound(type) {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);

        if (type === 'coin') {
            osc.type = 'sine';
            osc.frequency.setValueAtTime(800, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime + 0.1);
            gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.3);
        } else if (type === 'hit') {
            osc.type = 'square';
            osc.frequency.setValueAtTime(150, audioCtx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(50, audioCtx.currentTime + 0.1);
            gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.2);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.2);
        } else if (type === 'alarm') {
             // Som de alerta para o modal crítico
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(440, audioCtx.currentTime);
            osc.frequency.linearRampToValueAtTime(220, audioCtx.currentTime + 0.3);
            gainNode.gain.setValueAtTime(0.1, audioCtx.currentTime);
            gainNode.gain.linearRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.3);
        } else if (type === 'attack') {
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(300, audioCtx.currentTime);
            gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.1);
            osc.start();
            osc.stop(audioCtx.currentTime + 0.1);
        }
    }

    function startGame() {
        document.getElementById('start-screen').style.display = 'none';
        gameState = 'playing';
        // Tenta iniciar o áudio no clique do usuário (necessário para navegadores modernos)
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }
    }

    // --- Objetos do Jogo ---
    const hero = {
        x: canvas.width / 2,
        y: canvas.height / 2,
        targetX: canvas.width / 2,
        targetY: canvas.height / 2,
        radius: 20,
        speed: 4,
        color: '#3498db',
        health: 100,
        maxHealth: 100,
        gold: 0,
        attackRange: 60,
        attackCooldown: 0,
        isMoving: false,
        emoji: '🙎‍♂️'
    };

    let zombies = [];
    let coins = [];
    let floatingTexts = [];

    class Zombie {
        constructor() {
            const edge = Math.floor(Math.random() * 4);
            if (edge === 0) { this.x = Math.random() * canvas.width; this.y = -30; }
            if (edge === 1) { this.x = canvas.width + 30; this.y = Math.random() * canvas.height; }
            if (edge === 2) { this.x = Math.random() * canvas.width; this.y = canvas.height + 30; }
            if (edge === 3) { this.x = -30; this.y = Math.random() * canvas.height; }

            this.radius = 18;
            this.speed = 1 + Math.random(); 
            this.health = 30;
            this.color = '#27ae60';
            this.damage = 10;
            this.attackCooldown = 0;
            this.emoji = '🧟';
        }

        update() {
            const dx = hero.x - this.x;
            const dy = hero.y - this.y;
            const distance = Math.sqrt(dx * dx + dy * dy);

            // Mover
            if (distance > 5) {
                this.x += (dx / distance) * this.speed;
                this.y += (dy / distance) * this.speed;
            }

            // Colisão / Ataque
            if (distance < this.radius + hero.radius) {
                if (this.attackCooldown <= 0) {
                    
                    // Lógica Crítica: Se vida <= 10, trigger modal de salvamento
                    if (hero.health <= 10) {
                        openMathModal('critical_heal', null, -1, this);
                        this.attackCooldown = 60; // Reseta cooldown para não atacar imediatamente ao sair
                    } else {
                        // Dano normal
                        hero.health -= this.damage;
                        playSound('hit');
                        createFloatingText(hero.x, hero.y - 20, `-${this.damage}`, 'red');
                        this.attackCooldown = 60; 
                        updateHUD();
                        // Não precisa checkGameOver aqui pois o modal trata o caso <= 0 se falhar na próxima
                    }
                }
            }

            if (this.attackCooldown > 0) this.attackCooldown--;
        }

        draw() {
            ctx.font = "30px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(this.emoji, this.x, this.y);
            
            ctx.fillStyle = "red";
            ctx.fillRect(this.x - 15, this.y - 25, 30, 5);
            ctx.fillStyle = "#2ecc71";
            ctx.fillRect(this.x - 15, this.y - 25, (this.health/30)*30, 5);
        }
    }

    class Coin {
        constructor(x, y) {
            this.x = x;
            this.y = y;
            this.radius = 15;
            this.value = Math.floor(Math.random() * 5) + 1;
            this.bounce = 0;
            this.emoji = '💰';
        }

        draw() {
            this.bounce += 0.1;
            const floatY = Math.sin(this.bounce) * 5;
            ctx.font = "25px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.shadowColor = "rgba(0,0,0,0.5)";
            ctx.shadowBlur = 5;
            ctx.fillText(this.emoji, this.x, this.y + floatY);
            ctx.shadowBlur = 0;
        }
    }

    class FloatingText {
        constructor(x, y, text, color) {
            this.x = x;
            this.y = y;
            this.text = text;
            this.color = color;
            this.life = 30;
            this.opacity = 1;
        }
        update() {
            this.y -= 1;
            this.life--;
            this.opacity = this.life / 30;
        }
        draw() {
            ctx.globalAlpha = this.opacity;
            ctx.fillStyle = this.color;
            ctx.font = "bold 20px Arial";
            ctx.fillText(this.text, this.x, this.y);
            ctx.globalAlpha = 1;
        }
    }

    function createFloatingText(x, y, text, color) {
        floatingTexts.push(new FloatingText(x, y, text, color));
    }

    // --- Mecânica do Jogo ---

    function updateHUD() {
        document.getElementById('health-display').innerText = `${Math.max(0, hero.health)}/${hero.maxHealth}`;
        document.getElementById('gold-display').innerText = hero.gold;
    }

    function spawnZombie() {
        zombies.push(new Zombie());
    }

    function checkGameOver(reason) {
        if (hero.health <= 0) {
            gameState = 'gameover';
            if(reason) document.getElementById('game-over-reason').innerText = reason;
            document.getElementById('game-over-screen').style.display = 'flex';
        }
    }

    // --- Input / Controles ---

    canvas.addEventListener('pointerdown', (e) => {
        if (gameState !== 'playing') return;

        const rect = canvas.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;

        let clickedCoinIndex = -1;
        for (let i = 0; i < coins.length; i++) {
            const dx = clickX - coins[i].x;
            const dy = clickY - coins[i].y;
            if (Math.sqrt(dx*dx + dy*dy) < 30) {
                clickedCoinIndex = i;
                break;
            }
        }

        if (clickedCoinIndex !== -1) {
            openMathModal('loot', coins[clickedCoinIndex], clickedCoinIndex);
        } else {
            hero.targetX = clickX;
            hero.targetY = clickY;
            hero.isMoving = true;
            createTargetIndicator(clickX, clickY);
        }
    });

    let clickEffect = null;
    function createTargetIndicator(x, y) {
        clickEffect = { x, y, life: 10 };
    }

    // --- Lógica da Matemática (Modal Híbrido) ---

    function openMathModal(type, coinObj = null, coinIndex = -1, zombieRef = null) {
        gameState = 'paused';
        
        const modalBox = document.getElementById('modal-box');
        const modalTitle = document.getElementById('modal-title-text');
        const modalDesc = document.getElementById('modal-desc');
        const questionEl = document.getElementById('math-question');
        const inputEl = document.getElementById('math-answer');
        const feedbackEl = document.getElementById('feedback-msg');
        
        inputEl.value = '';
        feedbackEl.innerText = '';
        
        currentModalData.type = type;
        currentModalData.zombieRef = zombieRef;

        if (type === 'loot') {
            // Modo Pegar Moeda (SOMA)
            modalBox.classList.remove('danger');
            modalTitle.innerText = "Desafio Matemático!";
            modalDesc.innerText = "Some a moeda ao seu saldo:";
            
            currentModalData.coinObj = coinObj;
            currentModalData.coinIndex = coinIndex;
            
            currentModalData.correctAnswer = hero.gold + coinObj.value;
            questionEl.innerText = `${hero.gold} + ${coinObj.value} = ?`;
            
        } else if (type === 'critical_heal') {
            // Modo Emergência (SUBTRAÇÃO)
            modalBox.classList.add('danger');
            modalTitle.innerText = "PERIGO IMINENTE!";
            modalDesc.innerText = "Você foi pego! Resolva para sobreviver!";
            playSound('alarm');
            
            // Gerar números para subtração
            const numA = Math.floor(Math.random() * 10) + 10; // 10 a 20
            const numB = Math.floor(Math.random() * 9) + 1;   // 1 a 9
            
            currentModalData.correctAnswer = numA - numB;
            questionEl.innerText = `${numA} - ${numB} = ?`;
        }
        
        document.getElementById('math-modal').style.display = 'flex';
        inputEl.focus();
    }

    function checkAnswer() {
        const inputEl = document.getElementById('math-answer');
        const feedbackEl = document.getElementById('feedback-msg');
        const userAnswer = parseInt(inputEl.value);

        if (userAnswer === currentModalData.correctAnswer) {
            // --- ACERTOU ---
            if (currentModalData.type === 'loot') {
                hero.gold += currentModalData.coinObj.value;
                createFloatingText(hero.x, hero.y, `+${currentModalData.coinObj.value} Gold`, "gold");
                playSound('coin');
                if (currentModalData.coinIndex !== -1) {
                    coins.splice(currentModalData.coinIndex, 1);
                }
            } else if (currentModalData.type === 'critical_heal') {
                // Cura de Emergência
                hero.health = 50; // Recupera para metade
                createFloatingText(hero.x, hero.y, "ESCAPOU! +HP", "green");
                playSound('coin');
                
                // Empurrar zumbi levemente para não "grudar"
                if (currentModalData.zombieRef) {
                    const dx = hero.x - currentModalData.zombieRef.x;
                    const dy = hero.y - currentModalData.zombieRef.y;
                    currentModalData.zombieRef.x -= dx * 2;
                    currentModalData.zombieRef.y -= dy * 2;
                }
            }
            closeModal();
        } else {
            // --- ERROU ---
            if (currentModalData.type === 'loot') {
                // Se errar loot, apenas fecha e não pega a moeda
                feedbackEl.innerText = "Errou! Tente na próxima.";
                feedbackEl.style.color = "red";
                setTimeout(closeModal, 1000);
            } else if (currentModalData.type === 'critical_heal') {
                // Se errar cura crítica = MORTE
                hero.health = 0;
                closeModal();
                checkGameOver("Você errou o cálculo e foi pego!");
            }
        }
    }
    
    document.getElementById('math-answer').addEventListener("keypress", function(event) {
        if (event.key === "Enter") checkAnswer();
    });

    function closeModal() {
        document.getElementById('math-modal').style.display = 'none';
        // Só retoma se não for gameover
        if (hero.health > 0) {
            gameState = 'playing';
            updateHUD();
        }
    }

    // --- Loop Principal ---

    function update() {
        if (gameState !== 'playing') return;

        // 1. Mover Herói
        if (hero.isMoving) {
            const dx = hero.targetX - hero.x;
            const dy = hero.targetY - hero.y;
            const distance = Math.sqrt(dx * dx + dy * dy);

            if (distance > hero.speed) {
                hero.x += (dx / distance) * hero.speed;
                hero.y += (dy / distance) * hero.speed;
            } else {
                hero.x = hero.targetX;
                hero.y = hero.targetY;
                hero.isMoving = false;
            }
        }

        // 2. Ataque Automático
        if (hero.attackCooldown > 0) hero.attackCooldown--;

        zombies.forEach((zombie, index) => {
            const dx = zombie.x - hero.x;
            const dy = zombie.y - hero.y;
            const dist = Math.sqrt(dx*dx + dy*dy);

            if (dist < hero.attackRange && hero.attackCooldown <= 0) {
                zombie.health -= 10; 
                hero.attackCooldown = 15; 
                playSound('attack');
                createFloatingText(zombie.x, zombie.y, "HIT!", "white");

                if (zombie.health <= 0) {
                    coins.push(new Coin(zombie.x, zombie.y));
                    zombies.splice(index, 1);
                }
            }
        });

        // 3. Atualizar Zumbis
        zombies.forEach(z => z.update());

        // 4. Textos e Spawn
        floatingTexts.forEach((ft, i) => {
            ft.update();
            if (ft.life <= 0) floatingTexts.splice(i, 1);
        });

        frameCount++;
        if (frameCount % 300 === 0) { 
            spawnZombie();
        }
    }

    function drawGrid() {
        ctx.strokeStyle = "#4a6b8a";
        ctx.lineWidth = 2;
        const gridSize = 100;
        
        for(let x = 0; x < canvas.width; x+=gridSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
            
            ctx.strokeStyle = "#95a5a6";
            ctx.setLineDash([20, 20]);
            ctx.beginPath();
            ctx.moveTo(x + gridSize/2, 0);
            ctx.lineTo(x + gridSize/2, canvas.height);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.strokeStyle = "#4a6b8a";
        }
        
        for(let y = 0; y < canvas.height; y+=gridSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();

             ctx.strokeStyle = "#95a5a6";
             ctx.setLineDash([20, 20]);
             ctx.beginPath();
             ctx.moveTo(0, y + gridSize/2);
             ctx.lineTo(canvas.width, y + gridSize/2);
             ctx.stroke();
             ctx.setLineDash([]);
             ctx.strokeStyle = "#4a6b8a";
        }
    }

    function draw() {
        ctx.fillStyle = "#5D6D7E";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        drawGrid();

        if (clickEffect) {
            ctx.strokeStyle = `rgba(255, 255, 255, ${clickEffect.life / 10})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(clickEffect.x, clickEffect.y, 20 - clickEffect.life, 0, Math.PI * 2);
            ctx.stroke();
            clickEffect.life--;
            if (clickEffect.life <= 0) clickEffect = null;
        }

        coins.forEach(c => c.draw());
        zombies.forEach(z => z.draw());

        ctx.font = "40px Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        
        if (hero.attackCooldown > 5) {
             ctx.save();
             ctx.translate(hero.x + 20, hero.y);
             ctx.rotate(Math.PI / 4);
             ctx.fillStyle = "#bdc3c7";
             ctx.fillRect(0, -2, 30, 4);
             ctx.restore();
        }

        ctx.fillText(hero.emoji, hero.x, hero.y);

        ctx.fillStyle = "red";
        ctx.fillRect(hero.x - 20, hero.y - 30, 40, 5);
        ctx.fillStyle = "#3498db";
        ctx.fillRect(hero.x - 20, hero.y - 30, (hero.health/hero.maxHealth)*40, 5);

        floatingTexts.forEach(ft => ft.draw());
    }

    function gameLoop() {
        update();
        draw();
        requestAnimationFrame(gameLoop);
    }

    gameLoop();