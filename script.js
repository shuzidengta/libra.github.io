// Game state
const gameState = {
    isRunning: false,
    leftPanWeight: 0,
    rightPanWeight: 0,
    usedWeights: new Set()
};

// Adjustable parameters: maximum angle and displacement coefficient (pixels/degree)
const BALANCE_MAX_ANGLE_DEG = 20;
const PAN_TRANSLATE_PER_DEG = 1.5;

// DOM elements
const startButton = document.getElementById('start-btn');
const finishButton = document.getElementById('finish-btn');
const scaleBeam = document.querySelector('.scale-beam');
const leftPan = document.getElementById('left-pan');
const rightPan = document.getElementById('right-pan');
const resultAnimation = document.getElementById('result-animation');
const weights = document.querySelectorAll('.weight');
// New pan layers
const leftPanImg = document.querySelector('.pan-left-img');
const rightPanImg = document.querySelector('.pan-right-img');

// Calculate and layout weights in the pan, stacked overlapping: two columns, row by row stacking; earlier placed at bottom, later placed at top
function layoutPan(panContainer) {
    if (!panContainer) return;
    const items = Array.from(panContainer.children);
    const containerWidth = panContainer.clientWidth;
    const containerHeight = panContainer.clientHeight;
    const baseBottomPadding = -120;       // Spacing from container bottom
    const rowOverlapStep = 16;         // Vertical overlap height between rows
    const colPositions = [0.35, 0.65]; // Relative positions of two columns (container width percentage)

    items.forEach((item, index) => {
        // Make items absolutely positioned for free placement and ensure stacking order
        item.style.position = 'absolute';
        item.style.zIndex = String(100 + index); // Later placed items have higher index, appear on top

        const rect = item.getBoundingClientRect();
        const itemWidth = rect.width || 40;
        const itemHeight = rect.height || 40;

        const col = index % 2;                         // Two columns
        const row = Math.floor(index / 2);             // Row number from bottom to top
        const cx = containerWidth * colPositions[col]; // Column center point
        const left = Math.round(cx - itemWidth / 2);
        const top = Math.round(
            containerHeight - itemHeight - baseBottomPadding - row * rowOverlapStep
        );

        item.style.left = left + 'px';
        item.style.top = top + 'px';
    });
}

// Video related
const videoOverlay = document.getElementById('video-overlay');
const resultVideo = document.getElementById('result-video');
const videoCloseButton = document.getElementById('video-close');
// Ratio to URL mapping (see 播放地址.md)
function getVideoUrlByRatio(leftWeight, rightWeight) {
    // Boundary: if both sides are 0, default to 50/50
    if (leftWeight === 0 && rightWeight === 0) {
        return 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/t50f50.mp4';
    }
    // Right side is 0 → treat as 100/0, closest to 80/20
    if (rightWeight === 0) {
        return 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/t80f20.mp4';
    }
    // Left side is 0 → treat as 0/100, closest to 20/80
    if (leftWeight === 0) {
        return 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/t20f80.mp4';
    }

    const ratioLeft = leftWeight / (leftWeight + rightWeight); // [0,1]

    // Target band list (using center values and URLs)
    const bands = [
        { center: 0.20, url: 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/t20f80.mp4' },
        { center: 0.30, url: 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/T30%20F70.mp4' },
        { center: 0.40, url: 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/t40f60.mp4' },
        { center: 0.50, url: 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/t50f50.mp4' },
        { center: 0.60, url: 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/t60f40.mp4' },
        { center: 0.80, url: 'https://libra-lulu.oss-cn-beijing.aliyuncs.com/video/t80f20.mp4' }
    ];

    // Select the band closest to ratioLeft
    let best = bands[0];
    let bestDist = Math.abs(ratioLeft - bands[0].center);
    for (let i = 1; i < bands.length; i++) {
        const dist = Math.abs(ratioLeft - bands[i].center);
        if (dist < bestDist) {
            best = bands[i];
            bestDist = dist;
        }
    }
    return best.url;
}

// Initialize
function init() {
    updateScaleBalance();
    
    // 添加事件监听器
    startButton.addEventListener('click', startGame);
    finishButton.addEventListener('click', endGame);
    finishButton.disabled = true;

    // 视频弹层事件
    videoCloseButton.addEventListener('click', hideVideo);
    videoOverlay.addEventListener('click', (e) => { if (e.target === videoOverlay) hideVideo(); });

    weights.forEach(weight => {
        weight.addEventListener('click', handleWeightClick);
        
        // 添加悬停效果
        weight.addEventListener('mouseenter', () => {
            if (!gameState.isRunning || gameState.usedWeights.has(weight.dataset.weight + '-' + weight.dataset.side)) return;
            weight.style.transform = 'scale(1.1)';
            weight.style.boxShadow = '0 0 15px rgba(0, 0, 0, 0.3)';
        });
        
        weight.addEventListener('mouseleave', () => {
            weight.style.transform = '';
            weight.style.boxShadow = '';
        });
    });
    
    // 添加键盘快捷键
    document.addEventListener('keydown', (e) => {
        if (e.code === 'Space') {
            if (!gameState.isRunning) {
                startGame();
            }
        }
    });
    
    // Show initial prompt (play corresponding video by ratio when finished)
    showGameStatus('Click "Start Placing" or press spacebar to begin. When finished, click "Finish Placing Weights" to play the corresponding video based on left-right weight ratio.');
}

function showVideo(src) {
    resultVideo.src = src;
    videoOverlay.classList.add('show');
    videoOverlay.setAttribute('aria-hidden', 'false');
    // 用户交互触发，应允许自动播放
    resultVideo.play().catch(() => {});
}

function hideVideo() {
    try {
        resultVideo.pause();
    } catch {}
    resultVideo.currentTime = 0;
    resultVideo.removeAttribute('src');
    resultVideo.load();
    videoOverlay.classList.remove('show');
    videoOverlay.setAttribute('aria-hidden', 'true');
}

// 显示游戏状态提示
function showGameStatus(message) {
    resultAnimation.textContent = message;
    resultAnimation.style.color = '#333';
    resultAnimation.style.opacity = '0.7';
    
    // 清除之前的动画效果
    anime.remove(resultAnimation);
    
    // 应用简单的淡入效果
    anime({
        targets: resultAnimation,
        opacity: [0, 0.7],
        duration: 500,
        easing: 'easeOutQuad'
    });
}

// 开始游戏
function startGame() {
    if (gameState.isRunning) return;

    // 若有视频在播放，先关闭
    hideVideo();
    
    // 清理可能残留的动画
    anime.remove(resultAnimation);
    anime.remove(scaleBeam);
    anime.remove('.scale-left-pan');
    anime.remove('.scale-right-pan');
    anime.remove('#left-pan .weight');
    anime.remove('#right-pan .weight');
    anime.remove('.pan-left-img');
    anime.remove('.pan-right-img');

    // 重置UI与状态
    gameState.isRunning = true;
    gameState.leftPanWeight = 0;
    gameState.rightPanWeight = 0;
    gameState.usedWeights.clear();
    
    leftPan.innerHTML = '';
    rightPan.innerHTML = '';
    resultAnimation.style.opacity = '0';
    resultAnimation.textContent = '';
    weights.forEach(weight => weight.classList.remove('used'));

    // 重置天秤位置
    scaleBeam.style.transform = 'translateX(-50%) rotate(0deg)';
    const leftPanParent = document.querySelector('.scale-left-pan');
    const rightPanParent = document.querySelector('.scale-right-pan');
    leftPanParent.style.transform = 'translateY(0px)';
    rightPanParent.style.transform = 'translateY(0px)';
    if (leftPanImg) leftPanImg.style.transform = 'translateY(0px)';
    if (rightPanImg) rightPanImg.style.transform = 'translateY(0px)';

    updateScaleBalance();
    
    // 按钮状态
    startButton.disabled = true;
    finishButton.disabled = false;
    
    // Display status
    showGameStatus('Game started! Click weights to place them on the scale, click weights in the pans to remove them. When finished, click "Finish Placing Weights" to play the corresponding video.');
    
    // 开始动画效果
    anime({
        targets: '.scale',
        translateY: [10, 0],
        duration: 800,
        easing: 'easeOutElastic(1, .6)'
    });
}

// 处理砝码点击
function handleWeightClick(event) {
    if (!gameState.isRunning) return;
    
    const weight = event.currentTarget;
    const weightId = weight.dataset.weight + '-' + weight.dataset.side;
    
    // 检查砝码是否已被使用
    if (gameState.usedWeights.has(weightId)) return;
    
    // 标记砝码为已使用
    gameState.usedWeights.add(weightId);
    weight.classList.add('used');
    
    // 创建砝码副本放到秤盘上
    const weightValue = parseInt(weight.dataset.weight);
    const side = weight.dataset.side;
    const weightCopy = document.createElement('div');
    
    weightCopy.className = 'weight weight-on-pan';
    weightCopy.textContent = weightValue + 'g';
    weightCopy.dataset.weight = weightValue;
    weightCopy.dataset.side = side;
    weightCopy.dataset.originalId = weightId;
    // 叠放布局准备：绝对定位，并先隐藏用于放置后淡入
    weightCopy.style.position = 'absolute';
    weightCopy.style.opacity = '0';
    
    // 添加点击事件，实现砝码移出功能
    weightCopy.addEventListener('click', handlePanWeightClick);
    
    // 添加到对应的秤盘并更新重量
    if (side === 'left') {
        leftPan.appendChild(weightCopy);
        gameState.leftPanWeight += weightValue;
    } else {
        rightPan.appendChild(weightCopy);
        gameState.rightPanWeight += weightValue;
    }
    // 放置后根据当前数量重排位置（两列重叠堆放，后放在上）
    layoutPan(side === 'left' ? leftPan : rightPan);
    
    // 添加放置砝码的动画效果
    anime({
        targets: weightCopy,
        scale: [0, 1],
        opacity: [0, 1],
        duration: 300,
        easing: 'easeOutQuad'
    });
    
    // 更新天秤平衡
    updateScaleBalance();
    
    // 更新游戏状态提示
    updateGameStatusDisplay();
}

// 处理秤盘中砝码的点击（移出功能）
function handlePanWeightClick(event) {
    if (!gameState.isRunning) return;
    
    const weightCopy = event.currentTarget;
    const weightValue = parseInt(weightCopy.dataset.weight);
    const side = weightCopy.dataset.side;
    const originalId = weightCopy.dataset.originalId;
    
    // 添加移出砝码的动画效果
    anime({
        targets: weightCopy,
        scale: [1, 0],
        opacity: [1, 0],
        duration: 300,
        easing: 'easeOutQuad',
        complete: function() {
            // 动画完成后从秤盘中移除砝码
            weightCopy.remove();
            
            // 更新重量
            if (side === 'left') {
                gameState.leftPanWeight -= weightValue;
            } else {
                gameState.rightPanWeight -= weightValue;
            }
            
            // 从已使用砝码集合中移除
            gameState.usedWeights.delete(originalId);
            
            // 恢复原始砝码的可用状态
            const originalWeights = document.querySelectorAll('.weight:not(.weight-on-pan)');
            originalWeights.forEach(weight => {
                if (weight.dataset.weight + '-' + weight.dataset.side === originalId) {
                    weight.classList.remove('used');
                    
                    // 添加恢复砝码可用状态的动画效果
                    anime({
                        targets: weight,
                        scale: [0.9, 1.1, 1],
                        duration: 500,
                        easing: 'easeOutElastic(1, .6)'
                    });
                }
            });
            
            // 更新天秤平衡
            updateScaleBalance();
            
            // 更新游戏状态提示
            updateGameStatusDisplay();

            // 重新为对应秤盘布局叠放
            layoutPan(side === 'left' ? leftPan : rightPan);
        }
    });
}

// 更新游戏状态显示
function updateGameStatusDisplay() {
    const leftWeight = gameState.leftPanWeight;
    const rightWeight = gameState.rightPanWeight;
    
    if (leftWeight === rightWeight) {
        showGameStatus(`Scale balanced! Both sides: ${leftWeight}g each`);
    } else if (leftWeight > rightWeight) {
        showGameStatus(`Left side heavier: Left ${leftWeight}g vs Right ${rightWeight}g`);
    } else {
        showGameStatus(`Right side heavier: Left ${leftWeight}g vs Right ${rightWeight}g`);
    }
}

// 更新天秤平衡状态
function updateScaleBalance() {
    const leftWeight = gameState.leftPanWeight;
    const rightWeight = gameState.rightPanWeight;
    
    let angle = 0;
    
    if (leftWeight > rightWeight) {
        angle = Math.min(BALANCE_MAX_ANGLE_DEG, (leftWeight - rightWeight));
    } else if (rightWeight > leftWeight) {
        // Right side heavier should produce a negative angle
        angle = Math.max(-BALANCE_MAX_ANGLE_DEG, (leftWeight - rightWeight));
    }
    
    anime({
        targets: scaleBeam,
        transform: `translateX(-50%) rotate(${angle}deg)`,
        duration: 500,
        easing: 'easeOutElastic(1, .7)'
    });
    
    const leftPanParent = document.querySelector('.scale-left-pan');
    const rightPanParent = document.querySelector('.scale-right-pan');
    
    anime({
        targets: leftPanParent,
        translateY: angle * PAN_TRANSLATE_PER_DEG,
        duration: 500,
        easing: 'easeOutElastic(1, .7)'
    });
    
    anime({
        targets: rightPanParent,
        translateY: -angle * PAN_TRANSLATE_PER_DEG,
        duration: 500,
        easing: 'easeOutElastic(1, .7)'
    });

    // 同步驱动新的秤盘图层
    if (leftPanImg) {
        anime({
            targets: leftPanImg,
            translateY: angle * PAN_TRANSLATE_PER_DEG,
            duration: 500,
            easing: 'easeOutElastic(1, .7)'
        });
    }
    if (rightPanImg) {
        anime({
            targets: rightPanImg,
            translateY: -angle * PAN_TRANSLATE_PER_DEG,
            duration: 500,
            easing: 'easeOutElastic(1, .7)'
        });
    }
}

// 结束游戏（随机播放视频）
function endGame() {
    if (!gameState.isRunning) return;

    gameState.isRunning = false;
    startButton.disabled = false;
    finishButton.disabled = true;
    startButton.textContent = 'Play Again';

    // 根据比例选择视频
    const selectedSrc = getVideoUrlByRatio(gameState.leftPanWeight, gameState.rightPanWeight);
    showVideo(selectedSrc);
    console.log('selectedSrc', selectedSrc);

    // 启动按钮的轻微反馈动画
    anime({
        targets: startButton,
        scale: [1, 1.08, 1],
        duration: 600,
        easing: 'easeInOutQuad'
    });
}

// 初始化
init(); 