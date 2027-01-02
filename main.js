import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import { EffectComposer } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/RenderPass.js';
import { OutlinePass } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/OutlinePass.js';
import { ShaderPass } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/ShaderPass.js';

// =====================================
// 기본 설정
// =====================================

const DEBUG_DISABLE_RUNNER = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050608);
scene.fog = new THREE.FogExp2(0x050608, 0.035);

const camera = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    100
);

camera.position.set(0, 1.65, 5);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({
    antialias: false
});

// Chromebook 우선 성능 설정: 내부 렌더링 픽셀 수와 그림자 비용을 낮춘다.
const GAME_RENDER_PIXEL_RATIO = 0.65;
const OUTLINE_RENDER_SCALE = 0.5;

renderer.setPixelRatio(Math.min(window.devicePixelRatio, GAME_RENDER_PIXEL_RATIO));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

document.getElementById('game').prepend(renderer.domElement);

// =====================================
// POST PROCESSING
// =====================================

const composer = new EffectComposer(renderer);

const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);


const anxietyPass = new ShaderPass({
    uniforms: {
        tDiffuse: { value: null },
        anxiety: { value: 0 }
    },

    vertexShader: `
        varying vec2 vUv;

        void main() {
            vUv = uv;
            gl_Position = projectionMatrix *
                modelViewMatrix * vec4(position, 1.0);
        }
    `,

    fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float anxiety;

    varying vec2 vUv;

    void main() {
        vec4 color = texture2D(tDiffuse, vUv);

        float luminance = dot(
            color.rgb,
            vec3(0.299, 0.587, 0.114)
        );

        vec3 grayscale = vec3(luminance);

        color.rgb = mix(
            color.rgb,
            grayscale,
            anxiety * 0.95
        );

        float darkness = anxiety * 0.25;
        color.rgb *= (1.0 - darkness);

        gl_FragColor = color;
    }
`
});

composer.addPass(anxietyPass);



// 흰색 윤곽선
const outlinePass = new OutlinePass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    scene,
    camera
);

outlinePass.edgeStrength = 5.0;
outlinePass.edgeGlow = 0.0;
outlinePass.edgeThickness = 2.5;
outlinePass.pulsePeriod = 0;

outlinePass.visibleEdgeColor.set(0xffffff);
outlinePass.hiddenEdgeColor.set(0x000000);

// Apply outlines last so their white edge color is not desaturated.
composer.addPass(outlinePass);

// =====================================
// GREED VISION EFFECT
// =====================================

const greedVisionPass = new ShaderPass({
    uniforms: {
        tDiffuse: { value: null },
        time: { value: 0 },
        strength: { value: 0 },
        blackout: { value: 0 }
    },

    vertexShader: `
        varying vec2 vUv;

        void main() {
            vUv = uv;
            gl_Position = projectionMatrix *
                modelViewMatrix * vec4(position, 1.0);
        }
    `,

    fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float time;
        uniform float strength;
        uniform float blackout;

        varying vec2 vUv;

        void main() {
            vec2 uv = vUv;
            vec2 center = uv - 0.5;

            float radius = length(center);
            float angle = atan(center.y, center.x);

            float distortion =
                sin(radius * 22.0 - time * 5.0) * 0.025 +
                sin(angle * 7.0 + time * 3.0) * 0.018;

            angle += distortion * 3.0;

            uv.x += sin(time * 13.0 + uv.y * 35.0) * 0.009;
            uv.y += cos(time * 11.0 + uv.x * 28.0) * 0.007;

            uv.x += cos(angle) * distortion;
            uv.y += sin(angle) * distortion;

            float chromatic = 0.008 * strength;

            float red = texture2D(
                tDiffuse, uv + vec2(chromatic, 0.0)
            ).r;

            float green = texture2D(tDiffuse, uv).g;

            float blue = texture2D(
                tDiffuse, uv - vec2(chromatic, 0.0)
            ).b;

            vec3 distortedColor = vec3(red, green, blue);

            float beam1 = sin(
                uv.x * 35.0 + uv.y * 18.0 - time * 8.0
            );

            float beam2 = sin(
                uv.x * 17.0 - uv.y * 42.0 + time * 11.0
            );

            float beam3 = sin(
                angle * 9.0 + radius * 45.0 - time * 7.0
            );

            float streak =
                pow(max(beam1, 0.0), 9.0) * 0.8 +
                pow(max(beam2, 0.0), 11.0) * 0.7 +
                pow(max(beam3, 0.0), 8.0) * 0.6;

            vec3 purple = vec3(0.65, 0.05, 1.0);
            vec3 pink = vec3(1.0, 0.05, 0.65);

            distortedColor += purple * streak * strength;
            distortedColor += pink *
                pow(max(sin(time * 9.0 + radius * 30.0), 0.0), 8.0)
                * strength * 0.35;

            distortedColor *= vec3(0.85, 0.65, 1.2);

            float flicker = 0.88 + 0.12 * sin(time * 17.0);
            distortedColor *= flicker;

            distortedColor *= (1.0 - blackout);

            gl_FragColor = vec4(distortedColor, 1.0);
        }
    `
});

composer.addPass(greedVisionPass);







let greedVisionTime = 0;
let greedBlackoutTimer = 0;
let greedNextBlackout = 8;



// =====================================
// 조명
// =====================================

const ambient = new THREE.AmbientLight(0x263044, 0.22);
scene.add(ambient);



// 손전등
const flashlight = new THREE.SpotLight(
    0xffe8c2,
    30,
    45,
    Math.PI / 3,
    0.35,
    1.0
);

flashlight.castShadow = false;
flashlight.shadow.mapSize.set(1024, 1024);
flashlight.position.copy(camera.position);
scene.add(flashlight);
scene.add(flashlight.target);

let flashlightOn = true;

// =====================================
// CLASSROOM LIGHTS
// =====================================

let classroomLightOn = false;
const classroomLights = [];

// GREED 전용 정전 시스템
let greedBlackoutActive = false;
let greedBlackoutElapsed = 0;
let greedBlackoutNext = 30;
let greedBlackoutRestore = false;

for (const [x, z] of [
    [-3.2, -2.2],
    [3.2, -2.2],
    [-3.2, 2.2],
    [3.2, 2.2]
]) {
    const light = new THREE.PointLight(0xffe8c8, 2.8, 12, 2);
    light.position.set(x, 3.45, z);
    light.visible = false;
    scene.add(light);
    classroomLights.push(light);
}

// =====================================
// AUDIO SYSTEM
// =====================================

const audioListener = new THREE.AudioListener();
camera.add(audioListener);

const audioLoader = new THREE.AudioLoader();

// 문 개폐 효과음
const doorSlamAudio = new THREE.Audio(audioListener);

audioLoader.load(
    'assets/audio/door-slamming-fnaf-1-sound-effects.mp3',
    (buffer) => {
        doorSlamAudio.setBuffer(buffer);
        doorSlamAudio.setVolume(0.8);
    }
);

// 중앙 경고음
const warningAudio = new THREE.Audio(audioListener);

audioLoader.load(
    'assets/audio/a90-safe.mp3',
    (buffer) => {
        warningAudio.setBuffer(buffer);
        warningAudio.setVolume(0.8);
    }
);

// RUNNER 발소리
const runnerAudio = new THREE.PositionalAudio(audioListener);

audioLoader.load(
    'assets/audio/fnaf-4-breathing.mp3',
    (buffer) => {
        runnerAudio.setBuffer(buffer);
        runnerAudio.setLoop(true);
        runnerAudio.setVolume(0.9);
        runnerAudio.setRefDistance(3);
        runnerAudio.setMaxDistance(35);
        runnerAudio.setRolloffFactor(1.5);
    }
);

// =====================================
// FNAF RUNNING SOUND
// =====================================

const runningSoundSource = new THREE.Object3D();
camera.add(runningSoundSource);

const runningAudio = new THREE.PositionalAudio(audioListener);

runningSoundSource.add(runningAudio);

let runningSoundReady = false;

audioLoader.load(
    'assets/audio/fnaf-4-breathing.mp3',
    (buffer) => {
        runningAudio.setBuffer(buffer);
        runningAudio.setVolume(1.0);

        // 거리별 음량 감소
        runningAudio.setRefDistance(2);
        runningAudio.setMaxDistance(15);
        runningAudio.setRolloffFactor(1.5);

        runningSoundReady = true;

        console.log('[AUDIO] FNAF Running Sound Loaded');
    }
);

// =====================================
// RANDOM RUNNING SOUND
// =====================================

function playRandomRunningSound() {
    if (!gameStarted) {
        scheduleRunningSound();
        return;
    }

    if (!runningSoundReady || runningAudio.isPlaying) {
        scheduleRunningSound();
        return;
    }

    // 랜덤 방향
    const angle = Math.random() * Math.PI * 2;

    // 랜덤 거리
    const distance = 5 + Math.random() * 4;

    const x = Math.sin(angle) * distance;
    const z = -Math.cos(angle) * distance;

    runningSoundSource.position.set(x, 0, z);

    runningAudio.play();

    console.log(
        `[AUDIO] Running sound direction: ${angle.toFixed(2)}`
    );
}

// 다음 재생까지 랜덤 대기
function scheduleRunningSound() {
    const delay = 20000 + Math.random() * 35000;

    setTimeout(() => {
        playRandomRunningSound();
    }, delay);
}

// 사운드 종료 후 다음 재생 예약
runningAudio.onEnded = () => {
    scheduleRunningSound();
};



// 점프스케어 사운드
const jumpscareAudio = new THREE.Audio(audioListener);

audioLoader.load(
    'assets/audio/a90-attack.mp3',
    (buffer) => {
        jumpscareAudio.setBuffer(buffer);
        jumpscareAudio.setVolume(1.0);
    }
);

// GREED 전용 RUNNER 점프스케어 사운드
const greedRunnerJumpscareAudio = new THREE.Audio(audioListener);

audioLoader.load(
    './assets/audio/greed-runner-jumpscare.mp3',
    (buffer) => {
        greedRunnerJumpscareAudio.setBuffer(buffer);
        greedRunnerJumpscareAudio.setVolume(1.0);
    },
    undefined,
    (error) => {
        console.error('[GREED] RUNNER Jumpscare Audio Load Failed:', error);
    }
);

// GREED 전용 RUNNER 출현 경고 사운드
const greedRunnerWarningAudio = new THREE.Audio(audioListener);

audioLoader.load(
    'assets/audio/greed-runner-warning.mp3',
    (buffer) => {
        greedRunnerWarningAudio.setBuffer(buffer);
        greedRunnerWarningAudio.setVolume(1.0);
        console.log('[GREED] RUNNER Warning Audio Loaded');
    },
    undefined,
    (error) => {
        console.error('[GREED] RUNNER Warning Audio Load Failed:', error);
    }
);

// WATCHER 전용 점프스케어 사운드
const watcherJumpscareAudio = new THREE.Audio(audioListener);

audioLoader.load(
    'assets/audio/doors-glitch-jumpscare.mp3',
    (buffer) => {
        watcherJumpscareAudio.setBuffer(buffer);
        watcherJumpscareAudio.setVolume(1.0);
    }
);

// WATCHER 접근 발소리
const watcherApproachAudio = new THREE.Audio(audioListener);
let watcherApproachAudioReady = false;

audioLoader.load(
    'assets/audio/fnaf-1-footsteps.mp3',
    (buffer) => {
        watcherApproachAudio.setBuffer(buffer);
        watcherApproachAudio.setLoop(true);
        watcherApproachAudio.setVolume(0.75);
        watcherApproachAudioReady = true;
    }
);

function stopWatcherApproachSound() {
    if (watcherApproachAudio.isPlaying) {
        watcherApproachAudio.stop();
    }
}

// 책 장시간 독서 경고음
const bookWarningAudio = new THREE.Audio(audioListener);


audioLoader.load(
    './i-came.mp3',
    (buffer) => {
        bookWarningAudio.setBuffer(buffer);
        bookWarningAudio.setVolume(1.0);
    }
);

// 책을 닫았을 때 발생하는 RUNNER 점프스케어 효과음
const bookCloseJumpscareAudio = new THREE.Audio(audioListener);

audioLoader.load(
    './animatronic-in-door.mp3',
    (buffer) => {
        bookCloseJumpscareAudio.setBuffer(buffer);
        bookCloseJumpscareAudio.setVolume(1.0);
    }
);

// GAME OVER 사운드
const gameOverAudio = new THREE.Audio(audioListener);

audioLoader.load(
    'assets/audio/pvz-game-over-sound.mp3',
    (buffer) => {
        gameOverAudio.setBuffer(buffer);
        gameOverAudio.setVolume(1.0);
    }
);



// NIGHTMARE BGM
const nightmareBgm = new THREE.Audio(audioListener);

audioLoader.load(
    './nightmare-bgm.mp3',
    (buffer) => {
        nightmareBgm.setBuffer(buffer);
        nightmareBgm.setLoop(false);
        nightmareBgm.setVolume(0.25);

        

        // 게임 시작 전에 음악 로딩이 끝난 경우도 처리
        if (
            gameStarted &&
            selectedDifficulty === 'nightmare' &&
            !nightmareBgmStarted
        ) {
            nightmareBgmStarted = true;
            nightmareBgm.play();
        }
    }
);

// =====================================
// GREED BGM
// =====================================

const greedBgm = new THREE.Audio(audioListener);

audioLoader.load(
    './greed-bgm.mp3',
    (buffer) => {
        greedBgm.setBuffer(buffer);
        greedBgm.setLoop(true);
        greedBgm.setVolume(0.25);

        console.log('[AUDIO] GREED BGM Loaded');
    },
    undefined,
    (error) => {
        console.error('[AUDIO] GREED BGM Load Failed:', error);
    }
);

// =====================================
// 불안도 시스템
// =====================================

let gameOver = false;
let gameCleared = false;

// 12 AM부터 6 AM까지 실제 6분
const SHIFT_DURATION = 6 * 60;
let shiftElapsed = 0;

// NIGHTMARE 전용 진행 상태
let nightmareBgmStarted = false;
let anxiety = 0;
const maxAnxiety = 400;


let nightmareTransitionPlayed = false;



let anxietyIncreaseRate = 2;

let isReading = false;
let BOOK_ANXIETY_RECOVERY_RATE = 3;

// 장시간 독서 이벤트 설정
const BOOK_WARNING_DELAY = 15;
const BOOK_WARNING_GRACE_PERIOD = 4;
const BOOK_JUMPSCARE_DURATION = 950;
const BOOK_ESCAPE_WINDOW = 2500;

let bookReadElapsed = 0;
let bookWarningElapsed = 0;
let bookWarningTriggered = false;
let bookEscapeActive = false;
let bookEscapeTimeoutId = null;

// =====================================
// DIFFICULTY SYSTEM
// =====================================

const DIFFICULTIES = {
    easy: {
        name: 'EASY',
        recovery: 7,
        anxietyRate: 1.4,
        enemyInterval: 1.3
    },

    normal: {
        name: 'NORMAL',
        recovery: 3,
        anxietyRate: 2,
        enemyInterval: 1.0
    },

    hard: {
        name: 'HARD',
        recovery: 2,
        anxietyRate: 2.4,
        enemyInterval: 0.85
    },

    nightmare: {
        name: 'NIGHTMARE',
        recovery: 1,
        anxietyRate: 3,
        enemyInterval: 0.7
    }, 

    greed: {
        name: 'GREED',
        recovery: 0.5,
        anxietyRate: 7.5,
        enemyInterval: 0.5
    }
};

let selectedDifficulty = 'normal';
let enemyIntervalMultiplier = 1.0;

function applyDifficulty(difficultyKey) {
    const settings = DIFFICULTIES[difficultyKey];

    if (!settings) return;

    selectedDifficulty = difficultyKey;

    BOOK_ANXIETY_RECOVERY_RATE = settings.recovery;
    anxietyIncreaseRate = settings.anxietyRate;
    enemyIntervalMultiplier = settings.enemyInterval;
}

// =====================================
// SHARED POWER SYSTEM
// =====================================

const POWER_CAPACITY = 100;
let powerLevel = POWER_CAPACITY;

const POWER_BASE_DRAIN = 0.01;
const POWER_FLASHLIGHT_DRAIN = 0.025;
const POWER_DOOR_DRAIN = 0.55;
// 교실 조명은 WATCHER를 막아주는 강력한 수단인 만큼 전력을 빠르게 소모한다.
const POWER_CLASSROOM_LIGHT_DRAIN = 2.5;

const POWER_DIFFICULTY_MULTIPLIER = {
    easy: 0.7,
    normal: 1.0,
    hard: 1.3,
    nightmare: 1.6,
    greed: 2.0
};

const powerPanel = document.createElement('div');
Object.assign(powerPanel.style, {
    position: 'fixed',
    top: '16px',
    right: '16px',
    zIndex: '1200',
    width: '230px',
    padding: '15px 17px',
    boxSizing: 'border-box',
    color: '#eee',
    background: 'rgba(0, 0, 0, 0.78)',
    border: '1px solid rgba(220, 220, 220, 0.35)',
    fontFamily: 'Arial, sans-serif',
    letterSpacing: '1px'
});

const powerLabel = document.createElement('div');
powerLabel.textContent = `POWER ${POWER_CAPACITY}%`;
Object.assign(powerLabel.style, {
    fontSize: '18px',
    fontWeight: 'bold',
    marginBottom: '10px'
});

const powerBar = document.createElement('div');
Object.assign(powerBar.style, {
    width: '100%',
    height: '13px',
    background: '#333',
    overflow: 'hidden'
});

const powerBarFill = document.createElement('div');
Object.assign(powerBarFill.style, {
    width: '100%',
    height: '100%',
    background: '#d8d8d8',
    transition: 'width 0.15s linear, background 0.15s linear'
});

powerBar.appendChild(powerBarFill);
powerPanel.append(powerLabel, powerBar);
powerPanel.hidden = true;
document.body.appendChild(powerPanel);

let lastPowerDisplayValue = -1;

function updatePowerDisplay() {
    // 표시값이 바뀐 경우에만 DOM을 갱신한다.
    const value = Math.ceil(powerLevel);
    if (value === lastPowerDisplayValue) return;
    lastPowerDisplayValue = value;

    powerLabel.textContent = `POWER ${value}%`;
    const ratio = Math.max(0, Math.min(100, (powerLevel / POWER_CAPACITY) * 100));
    powerBarFill.style.width = `${ratio}%`;

    const color = ratio <= 15
        ? '#d13a3a'
        : ratio <= 40
            ? '#d0a43a'
            : '#d8d8d8';

    powerBarFill.style.background = color;
    powerLabel.style.color = color;
}

function updatePower(delta) {
    if (!gameStarted || powerLevel <= 0) return;

    let drainRate = POWER_BASE_DRAIN;

    if (flashlightOn) {
        drainRate += POWER_FLASHLIGHT_DRAIN;
    }

    if (runnerDoors.left.targetClosed) {
        drainRate += POWER_DOOR_DRAIN;
    }

    if (runnerDoors.right.targetClosed) {
        drainRate += POWER_DOOR_DRAIN;
    }

    if (classroomLightOn) {
        drainRate += POWER_CLASSROOM_LIGHT_DRAIN;
    }

    drainRate *= POWER_DIFFICULTY_MULTIPLIER[selectedDifficulty] ?? 1;

    // 전체 배터리 소모 속도 6배 감소
    drainRate /= 6;

    powerLevel = Math.max(0, powerLevel - drainRate * delta);

    if (powerLevel <= 0) {
        powerLevel = 0;

        // 전력이 바닥나면 모든 전력 장치를 정지시킨다.
        if (flashlightOn) updateFlashlight(false);
        runnerDoors.left.targetClosed = false;
        runnerDoors.right.targetClosed = false;
        setClassroomLights(false);
    }

    updatePowerDisplay();
}

updatePowerDisplay();

// =====================================
// BOOK SKILL CHECK
// =====================================

let qteActive = false;
let qteElapsed = 0;
let qteNextTrigger = 0;

const QTE_DURATION = 2.4;

function getCurrentQteDuration() {
    if (selectedDifficulty === 'nightmare') {
        return QTE_DURATION * 2;
    }

    return QTE_DURATION;
}

function getNextQteDelay() {
    return selectedDifficulty === 'nightmare'
        ? 1.0
        : 8 + Math.random() * 7;
}
flashlight.visible = true;

// =====================================
// 재질
// =====================================

const wallMat = new THREE.MeshStandardMaterial({
    color: 0x34363a,
    roughness: 0.95
});

const floorMat = new THREE.MeshStandardMaterial({
    color: 0x292724,
    roughness: 0.9
});

const woodMat = new THREE.MeshStandardMaterial({
    color: 0x59402c,
    roughness: 0.8
});

const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x30251e,
    roughness: 0.9
});

const metalMat = new THREE.MeshStandardMaterial({
    color: 0x35383c,
    metalness: 0.65,
    roughness: 0.55
});

const boardMat = new THREE.MeshStandardMaterial({
    color: 0x101c1a,
    roughness: 0.95
});

const windowMat = new THREE.MeshStandardMaterial({
    color: 0x101b30,
    emissive: 0x101b30,
    emissiveIntensity: 0.3
});

// =====================================
// 3D 오브젝트 생성 도구
// =====================================

function box(w, h, d, material, x, y, z) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geometry, material);

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    scene.add(mesh);
    return mesh;
}

// =====================================
// 교실 구조
// =====================================

// 바닥
box(12, 0.25, 14, floorMat, 0, -0.15, 0);

// 천장
box(12, 0.2, 14, wallMat, 0, 4, 0);

// 앞쪽 벽
box(12, 4, 0.25, wallMat, 0, 2, -7);

// 뒤쪽 벽
box(12, 4, 0.25, wallMat, 0, 2, 7);

// 왼쪽 벽 - 출입구 공간 확보
box(0.25, 4, 7, wallMat, -6, 2, -3.5);
box(0.25, 4, 4, wallMat, -6, 2, 5);

// 출입구 위쪽 벽
box(0.25, 1.2, 3, wallMat, -6, 3.4, 0.5);

// 오른쪽 벽 - 출입구 공간 확보
box(0.25, 4, 7, wallMat, 6, 2, -3.5);
box(0.25, 4, 4, wallMat, 6, 2, 5);

// 출입구 위쪽 벽
box(0.25, 1.2, 3, wallMat, 6, 3.4, 0.5);






// =====================================
// 오른쪽 복도
// =====================================

const corridorFloorMat = new THREE.MeshStandardMaterial({
    color: 0x242321,
    roughness: 0.95
});

const corridorWallMat = new THREE.MeshStandardMaterial({
    color: 0x292a2d,
    roughness: 0.95
});

// 복도 바닥
box(22, 0.25, 3, corridorFloorMat, 17.1, -0.15, 1.5);

// 복도 천장
box(22, 0.2, 3, corridorWallMat, 17.1, 4, 1.5);

// 복도 양쪽 벽
box(22, 4, 0.2, corridorWallMat, 17.1, 2, -0.1);
box(22, 4, 0.2, corridorWallMat, 17.1, 2, 3.1);

// 복도 끝 벽
box(0.2, 4, 3.2, corridorWallMat, 28.1, 2, 1.5);

// 복도 조명
const corridorLights = [];
const lightPositions = [9, 14, 19, 24];

for (let i = 0; i < lightPositions.length; i++) {
    const light = new THREE.PointLight(
        0x9aa9c5,
        2.0,
        7
    );

    light.position.set(lightPositions[i], 3.3, 1.5);

    scene.add(light);
    corridorLights.push(light);
}







// =====================================
// 왼쪽 복도
// =====================================

// 복도 바닥
box(22, 0.25, 3, corridorFloorMat, -17.1, -0.15, 1.5);

// 복도 천장
box(22, 0.2, 3, corridorWallMat, -17.1, 4, 1.5);

// 복도 양쪽 벽
box(22, 4, 0.2, corridorWallMat, -17.1, 2, -0.1);
box(22, 4, 0.2, corridorWallMat, -17.1, 2, 3.1);

// 복도 끝 벽
box(0.2, 4, 3.2, corridorWallMat, -28.1, 2, 1.5);

// 복도 조명
const leftCorridorLights = [];
const leftLightPositions = [-9, -14, -19, -24];

for (let i = 0; i < leftLightPositions.length; i++) {
    const light = new THREE.PointLight(
        0x9aa9c5,
        2.0,
        7
    );

    light.position.set(leftLightPositions[i], 3.3, 1.5);

    scene.add(light);
    leftCorridorLights.push(light);
}

// =====================================
// 불안도 기반 복도 조명
// =====================================

function updateCorridorLights(delta) {
    const anxietyRatio = anxiety / maxAnxiety;

    corridorLights.forEach((light, index) => {
        // 불안도가 높을수록 깜빡임 발생 확률 증가
        const flickerChance = anxietyRatio * 0.04;

        if (Math.random() < flickerChance) {
            light.intensity = Math.random() * 0.15;
        }

        // 불안도가 낮을 때는 안정적으로 복구
        else {
            const targetIntensity = 2.0 - anxietyRatio * 0.8;

            light.intensity = THREE.MathUtils.lerp(
                light.intensity,
                targetIntensity,
                delta * 3
            );
        }
    });

    // 왼쪽 복도 조명
    leftCorridorLights.forEach((light) => {
        const flickerChance = anxietyRatio * 0.04;

        if (Math.random() < flickerChance) {
            light.intensity = Math.random() * 0.15;
        } else {
            const targetIntensity = 2.0 - anxietyRatio * 0.8;

            light.intensity = THREE.MathUtils.lerp(
                light.intensity,
                targetIntensity,
                delta * 3
            );
        }
    });
}



 




// =====================================
// 칠판
// =====================================

box(4.8, 1.65, 0.12, darkWoodMat, 0, 2.55, -6.82);
box(4.55, 1.42, 0.04, boardMat, 0, 2.58, -6.73);
box(4.8, 0.08, 0.2, metalMat, 0, 1.7, -6.7);

// 교탁
box(1.5, 0.12, 0.85, woodMat, 0, 0.85, -5.5);
box(1.35, 0.7, 0.72, darkWoodMat, 0, 0.45, -5.5);


// =====================================
// BIBLE BOOK MODEL
// =====================================

const bookRoot = new THREE.Group();

const bookCoverMat = new THREE.MeshStandardMaterial({
    color: 0x24130e,
    roughness: 0.95
});

const bookPageMat = new THREE.MeshStandardMaterial({
    color: 0xc9b994,
    roughness: 1
});

const bookSpineMat = new THREE.MeshStandardMaterial({
    color: 0x100906,
    roughness: 1
});

// 교탁 상판 위에 배치
bookRoot.position.set(0, 0.91, -5.5);

// 표지
const bookCover = new THREE.Mesh(
    new THREE.BoxGeometry(0.98, 0.07, 0.68),
    bookCoverMat
);
bookCover.position.y = 0.035;
bookRoot.add(bookCover);

// 페이지
const leftPage = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.025, 0.59),
    bookPageMat
);
leftPage.position.set(-0.23, 0.084, 0);
bookRoot.add(leftPage);

const rightPage = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.025, 0.59),
    bookPageMat
);
rightPage.position.set(0.23, 0.084, 0);
bookRoot.add(rightPage);

// 책등
const spine = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.075, 0.68),
    bookSpineMat
);
spine.position.set(0, 0.04, 0);
bookRoot.add(spine);

// 클릭 판정용 목록
const bookMeshes = [
    bookCover,
    leftPage,
    rightPage,
    spine
];

bookMeshes.forEach(mesh => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
});

scene.add(bookRoot);


// =====================================
// 창문
// =====================================

for (let i = 0; i < 3; i++) {
    const x = -4.5 + i * 1.5;

    box(1.25, 1.8, 0.1, metalMat, x, 2.55, -6.82);
    box(1.1, 1.65, 0.04, windowMat, x, 2.55, -6.74);

    box(0.05, 1.8, 0.08, metalMat, x, 2.55, -6.68);
}

// =====================================
// 오른쪽 출입문
// =====================================


// 문틀
box(0.12, 2.8, 0.12, darkWoodMat, 6, 1.4, 0.06);
box(0.12, 2.8, 0.12, darkWoodMat, 6, 1.4, 2.94);
box(0.12, 0.12, 3, darkWoodMat, 6, 2.8, 1.5);


// =====================================
// 왼쪽 출입문
// =====================================

// 문틀
box(0.12, 2.8, 0.12, darkWoodMat, -6, 1.4, 0.06);
box(0.12, 2.8, 0.12, darkWoodMat, -6, 1.4, 2.94);
box(0.12, 0.12, 3, darkWoodMat, -6, 2.8, 1.5);

// =====================================
// RUNNER SECURITY DOORS
// =====================================

function createRunnerDoor(x) {
    // 문은 위로 올라가며 열리고, 아래로 내려오며 닫힌다.
    const mesh = box(
        0.16, 2.62, 2.72,
        metalMat,
        x, 4.15, 1.5
    );
    mesh.castShadow = false;
    mesh.receiveShadow = false;

    return {
        mesh,
        targetClosed: false,
        progress: 0
    };
}

const runnerDoors = {
    left: createRunnerDoor(-6.04),
    right: createRunnerDoor(6.04)
};

const RUNNER_DOOR_OPEN_Y = 4.15;
const RUNNER_DOOR_CLOSED_Y = 1.42;

function updateRunnerDoorAnimations(delta) {
    for (const door of Object.values(runnerDoors)) {
        const target = door.targetClosed ? 1 : 0;

        door.progress = THREE.MathUtils.damp(
            door.progress,
            target,
            7,
            delta
        );

        door.mesh.position.y = THREE.MathUtils.lerp(
            RUNNER_DOOR_OPEN_Y,
            RUNNER_DOOR_CLOSED_Y,
            door.progress
        );
    }
}


// =====================================
// 책상과 의자
// =====================================

function createDesk(x, z) {
    // 책상 다리
    for (const dx of [-0.48, 0.48]) {
        for (const dz of [-0.3, 0.3]) {
            box(0.055, 0.72, 0.055, metalMat,
                x + dx, 0.36, z + dz);
        }
    }

    // 책상 상판
    box(1.15, 0.09, 0.8, woodMat, x, 0.76, z);

    // 책상 앞면
    box(1.05, 0.28, 0.045, darkWoodMat,
        x, 0.57, z - 0.35);

    // 의자 다리
    for (const dx of [-0.2, 0.2]) {
        for (const dz of [-0.2, 0.2]) {
            box(0.04, 0.42, 0.04, metalMat,
                x + dx, 0.21, z + 0.95 + dz);
        }
    }

    // 의자 좌판과 등받이
    box(0.5, 0.07, 0.5, darkWoodMat,
        x, 0.45, z + 0.95);

    box(0.5, 0.65, 0.07, woodMat,
        x, 0.78, z + 1.18);
}

// 4열 책상 배치
for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 4; col++) {
        const x = -3.8 + col * 2.5;
        const z = -2.8 + row * 2.5;

        createDesk(x, z);
    }
}

// =====================================
// 사물함
// =====================================

for (let i = 0; i < 5; i++) {
    const z = -3.5 + i * 1.4;

    box(0.75, 1.5, 0.7, metalMat, -5.55, 0.85, z);
    box(0.04, 1.3, 0.03, darkWoodMat, -5.13, 0.85, z);
}


// =====================================
// RUNNER MODEL - HUMANOID HORROR
// =====================================

const runner = new THREE.Group();

// 재질
const runnerSkin = new THREE.MeshStandardMaterial({
    color: 0x160909,
    roughness: 1,
    metalness: 0
});

const runnerDark = new THREE.MeshStandardMaterial({
    color: 0x030303,
    roughness: 1
});

const runnerEye = new THREE.MeshStandardMaterial({
    color: 0x8b0000,
    emissive: 0xff0000,
    emissiveIntensity: 2.5
});

// 관절 생성
function createJoint(radius, material, parent, position) {
    const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 10, 8),
        material
    );

    mesh.position.copy(position);
    mesh.castShadow = true;
    parent.add(mesh);

    return mesh;
}

// 긴 신체 부위 생성
function createLimb(length, radius, material, parent) {
    const pivot = new THREE.Group();
    parent.add(pivot);

    const mesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(radius, length, 3, 8),
        material
    );

    mesh.position.y = -length * 0.5;
    mesh.castShadow = true;
    pivot.add(mesh);

    return pivot;
}

// 몸통
const torso = new THREE.Group();
runner.add(torso);

const torsoMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.34, 1.35, 9),
    runnerSkin
);

torsoMesh.position.y = 1.35;
torsoMesh.rotation.z = 0.2;
torsoMesh.castShadow = true;
torso.add(torsoMesh);

// 목
const neck = new THREE.Group();
neck.position.set(0, 2.0, 0);
runner.add(neck);

const neckMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.14, 0.45, 8),
    runnerSkin
);

neckMesh.position.y = 0.15;
neckMesh.rotation.z = -0.25;
neck.add(neckMesh);

// 머리
const head = new THREE.Group();
head.position.set(0, 2.35, -0.05);
neck.add(head);

const headMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 12, 10),
    runnerSkin
);

headMesh.scale.set(0.85, 1.25, 0.8);
headMesh.castShadow = true;
head.add(headMesh);

// 얼굴의 어두운 부분
const face = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 10, 8),
    runnerDark
);

face.scale.set(0.9, 0.85, 0.3);
face.position.set(0, -0.02, -0.19);
head.add(face);

// 눈
const eyes = [];

for (const x of [-0.105, 0.105]) {
    const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 8, 8),
        runnerEye
    );

    eye.position.set(x, 0.035, -0.245);
    head.add(eye);
    eyes.push(eye);
}

// 팔
const arms = [];

for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();

    shoulder.position.set(side * 0.3, 1.85, 0);
    runner.add(shoulder);

    createJoint(0.15, runnerSkin, shoulder, new THREE.Vector3());

    const upperArm = createLimb(
        0.85, 0.105, runnerSkin, shoulder
    );

    upperArm.position.y = -0.05;

    const elbow = new THREE.Group();
    elbow.position.y = -0.85;
    shoulder.add(elbow);

    createJoint(0.11, runnerSkin, elbow, new THREE.Vector3());

    const lowerArm = createLimb(
        0.85, 0.075, runnerSkin, elbow
    );

    lowerArm.position.y = -0.05;

    // 손
    const hand = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 8),
        runnerDark
    );

    hand.position.y = -0.85;
    elbow.add(hand);

    arms.push({ shoulder, elbow, side });
}

// 다리
const legs = [];

for (const side of [-1, 1]) {
    const hip = new THREE.Group();

    hip.position.set(side * 0.18, 0.85, 0);
    runner.add(hip);

    const upperLeg = createLimb(
        0.95, 0.13, runnerSkin, hip
    );

    const knee = new THREE.Group();
    knee.position.y = -0.95;
    hip.add(knee);

    createJoint(0.12, runnerSkin, knee, new THREE.Vector3());

    const lowerLeg = createLimb(
        0.95, 0.09, runnerSkin, knee
    );

    // 발
    const foot = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.15, 0.38),
        runnerDark
    );

    foot.position.set(0, -0.95, -0.08);
    knee.add(foot);

    legs.push({ hip, knee, side });
}

runner.add(runnerAudio);
runner.visible = false;
scene.add(runner);

// NIGHTMARE 전용 오른쪽 RUNNER
runner.remove(runnerAudio);
const runnerRight = runner.clone(true);
runnerRight.visible = false;
scene.add(runnerRight);

// 원본 모델과 복제 모델의 각 부위를 연결한다.
function mapRunnerParts(original, clone) {
    const originalNodes = [];
    const cloneNodes = [];

    original.traverse(node => originalNodes.push(node));
    clone.traverse(node => cloneNodes.push(node));

    const map = new Map();

    originalNodes.forEach((node, index) => {
        map.set(node, cloneNodes[index]);
    });

    return {
        torso: map.get(torso),
        neck: map.get(neck),
        head: map.get(head),
        arms: arms.map(arm => ({
            shoulder: map.get(arm.shoulder),
            elbow: map.get(arm.elbow),
            side: arm.side
        })),
        legs: legs.map(leg => ({
            hip: map.get(leg.hip),
            knee: map.get(leg.knee),
            side: leg.side
        }))
    };
}

const runnerRightParts = mapRunnerParts(runner, runnerRight);
runner.add(runnerAudio);

// 오른쪽 RUNNER 전용 위치 기반 발소리
const runnerRightAudio = new THREE.PositionalAudio(audioListener);
runnerRight.add(runnerRightAudio);

audioLoader.load(
    'assets/audio/fnaf-4-breathing.mp3',
    buffer => {
        runnerRightAudio.setBuffer(buffer);
        runnerRightAudio.setLoop(true);
        runnerRightAudio.setVolume(0.9);
        runnerRightAudio.setRefDistance(3);
        runnerRightAudio.setMaxDistance(35);
        runnerRightAudio.setRolloffFactor(1.5);
    }
);


// 복제된 오디오 객체는 제거
const clonedAudio = runnerRight.children.find(
    child => child.isAudio
);

if (clonedAudio) {
    runnerRight.remove(clonedAudio);
}

runnerRight.visible = false;
scene.add(runnerRight);


// =====================================
// WATCHER MODEL
// =====================================

const watcher = new THREE.Group();

const watcherMeshes = [];

const watcherSkin = new THREE.MeshStandardMaterial({
    color: 0x08090b,
    roughness: 1
});

const watcherFaceMat = new THREE.MeshStandardMaterial({
    color: 0x010101,
    roughness: 1
});

const watcherEyeMat = new THREE.MeshStandardMaterial({
    color: 0xbfc8cf,
    emissive: 0x8fa6bd,
    emissiveIntensity: 1.5
});

function watcherMesh(geometry, material, parent, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    parent.add(mesh);
    watcherMeshes.push(mesh);

    return mesh;
}

// 몸통
watcherMesh(
    new THREE.CapsuleGeometry(0.23, 1.15, 5, 8),
    watcherSkin,
    watcher,
    0, 1.35, 0
);

// 머리
const watcherHead = new THREE.Group();
watcherHead.position.set(0, 2.25, 0);
watcher.add(watcherHead);

watcherMesh(
    new THREE.SphereGeometry(0.25, 12, 10),
    watcherSkin,
    watcherHead,
    0, 0, 0
);

// 얼굴
watcherMesh(
    new THREE.SphereGeometry(0.19, 10, 8),
    watcherFaceMat,
    watcherHead,
    0, -0.015, -0.16
);

// 눈
for (const x of [-0.09, 0.09]) {
    watcherMesh(
        new THREE.SphereGeometry(0.025, 8, 8),
        watcherEyeMat,
        watcherHead,
        x, 0.025, -0.325
    );
}

// 긴 팔
for (const side of [-1, 1]) {
    const arm = watcherMesh(
        new THREE.CapsuleGeometry(0.065, 1.0, 4, 7),
        watcherSkin,
        watcher,
        side * 0.32, 1.05, 0
    );

    arm.rotation.z = side * -0.08;
}

// 긴 다리
for (const side of [-1, 1]) {
    watcherMesh(
        new THREE.CapsuleGeometry(0.085, 0.75, 4, 7),
        watcherSkin,
        watcher,
        side * 0.13, 0.35, 0
    );
}

watcher.visible = false;
scene.add(watcher);


// =====================================
// OUTLINE OBJECTS
// =====================================

const outlineObjects = [];

scene.traverse((object) => {
    if (object.isMesh) {
        outlineObjects.push(object);
    }
});

outlinePass.selectedObjects = outlineObjects;
outlinePass.setSize(
    Math.max(1, Math.floor(window.innerWidth * OUTLINE_RENDER_SCALE)),
    Math.max(1, Math.floor(window.innerHeight * OUTLINE_RENDER_SCALE))
);

// =====================================
// RUNNER WARNING UI
// =====================================

const runnerWarning = document.createElement('div');

runnerWarning.style.position = 'fixed';
runnerWarning.style.top = '50%';
runnerWarning.style.transform = 'translateY(-50%)';
runnerWarning.style.fontSize = '100px';
runnerWarning.style.fontWeight = 'bold';
runnerWarning.style.color = '#ff2020';
runnerWarning.style.textShadow = '0 0 25px red';
runnerWarning.style.display = 'none';
runnerWarning.style.zIndex = '1000';
runnerWarning.style.pointerEvents = 'none';

document.body.appendChild(runnerWarning);

// GREED 가짜 RUNNER 경고
let greedFakeArrowTimer = 0;
let greedFakeArrowNext = 5 + Math.random() * 7;
function showRunnerWarning(side) {

    // NIGHTMARE에서는 방향 화살표 표시 안 함
    if (selectedDifficulty === 'nightmare') {
        runnerWarning.style.display = 'none';
        return;
    }

    runnerWarning.textContent =
        side === 'left' ? '←' : '→';

    runnerWarning.style.left =
        side === 'left' ? '8%' : 'auto';

    runnerWarning.style.right =
        side === 'right' ? '8%' : 'auto';

    runnerWarning.style.display = 'block';
}
function hideRunnerWarning() {
    runnerWarning.style.display = 'none';
}

// =====================================
// RUNNER JUMPSCARE UI
// =====================================

const runnerJumpscareScreen =
    document.getElementById('runner-jumpscare');

const runnerJumpscareImage =
    document.getElementById('runner-jumpscare-image');

const originalRunnerJumpscareImageSrc =
    runnerJumpscareImage.getAttribute('src');

const bookEyesJumpscareSrc =
    './book-eyes-jumpscare.webp';

// 점프스케어가 시작되기 전에 눈 이미지를 미리 불러온다.
const bookEyesJumpscarePreload = new Image();
bookEyesJumpscarePreload.src = bookEyesJumpscareSrc;

// GREED 전용 RUNNER 점프스케어
const greedRunnerJumpscareSrc =
    './greed-runner-jumpscare.png';

// 점프스케어 이미지 사전 로딩
const greedRunnerJumpscarePreload = new Image();
greedRunnerJumpscarePreload.src = greedRunnerJumpscareSrc;

// 기존 RUNNER 점프스케어 화면을 재사용하되, 책 이벤트에서는 눈 이미지 전용 확대 연출을 적용한다.
const bookEyesJumpscareStyle = document.createElement('style');
bookEyesJumpscareStyle.textContent = `
    #runner-jumpscare.book-eyes-mode #runner-jumpscare-image {
        width: 90vmin;
        height: 90vmin;
        max-width: none;
        max-height: none;
        object-fit: contain;
        filter: contrast(1.65) brightness(1.05);
    }

    /* 눈 점프스케어에서는 전체 화면 흔들림과 글리치 애니메이션을 끈다. */
    #runner-jumpscare.book-eyes-mode.active {
        animation: none;
    }

    #runner-jumpscare.book-eyes-mode.active .runner-glitch {
        animation: none;
        opacity: 0.18;
    }

    #runner-jumpscare.book-eyes-mode.active #runner-jumpscare-image {
        animation: book-eyes-zoom 0.95s cubic-bezier(0.12, 0.82, 0.2, 1) forwards;
        will-change: transform;
    }

    @keyframes book-eyes-zoom {
        0% { transform: scale(0.06); }
        70% { transform: scale(1.15); }
        100% { transform: scale(2.0); }
    }
`;
document.head.appendChild(bookEyesJumpscareStyle);

const bookPages = [
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:1–4',
        content: `1   태초에 하나님이 천지를 창조하시니라

2   땅이 혼돈하고 공허하며 흑암이 깊음 위에 있고 하나님의 신은 수면에 운행하시니라

3   하나님이 가라사대 빛이 있으라 하시매 빛이 있었고

4   그 빛이 하나님의 보시기에 좋았더라 하나님이 빛과 어두움을 나누사`,
        footer: 'GENESIS · THE FIRST DAY'
    },
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:5–8',
        content: `5   빛을 낮이라 칭하시고 어두움을 밤이라 칭하시니라 저녁이 되며 아침이 되니 이는 첫째 날이니라

6   하나님이 가라사대 물 가운데 궁창이 있어 물과 물로 나뉘게 하리라 하시고

7   하나님이 궁창을 만드사 궁창 아래의 물과 궁창 위의 물로 나뉘게 하시매 그대로 되니라

8   하나님이 궁창을 하늘이라 칭하시니라 저녁이 되며 아침이 되니 이는 둘째 날이니라`,
        footer: 'GENESIS · THE SECOND DAY'
    },
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:9–12',
        content: `9   하나님이 가라사대 천하의 물이 한곳으로 모이고 뭍이 드러나라 하시매 그대로 되니라

10   하나님이 뭍을 땅이라 칭하시고 모인 물을 바다라 칭하시니라 하나님의 보시기에 좋았더라

11   하나님이 가라사대 땅은 풀과 씨 맺는 채소와 각기 종류대로 씨 가진 열매 맺는 과목을 내라 하시매 그대로 되어

12   땅이 풀과 각기 종류대로 씨 맺는 채소와 각기 종류대로 씨 가진 열매 맺는 나무를 내니 하나님의 보시기에 좋았더라`,
        footer: 'GENESIS · THE THIRD DAY'
    },
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:13–16',
        content: `13   저녁이 되며 아침이 되니 이는 세째 날이니라

14   하나님이 가라사대 하늘의 궁창에 광명이 있어 주야를 나뉘게 하라 또 그 광명으로 하여 징조와 사시와 일자와 연한이 이루라

15   또 그 광명이 하늘의 궁창에 있어 땅에 비취라 하시고 (그대로 되니라)

16   하나님이 두 큰 광명을 만드사 큰 광명으로 낮을 주관하게 하시고 작은 광명으로 밤을 주관하게 하시며 또 별들을 만드시고`,
        footer: 'GENESIS · THE FOURTH DAY'
    },
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:17–19',
        content: `17   하나님이 그것들을 하늘의 궁창에 두어 땅에 비취게 하시며

18   주야를 주관하게 하시며 빛과 어두움을 나뉘게 하시니라 하나님의 보시기에 좋았더라

19   저녁이 되며 아침이 되니 이는 네째 날이니라`,
        footer: 'GENESIS · THE FOURTH DAY'
    },
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:20–22',
        content: `20   하나님이 가라사대 물들은 생물로 번성케 하라 땅위 하늘의 궁창에는 새가 날으라 하시고

21   하나님이 큰 물고기와 물에서 번성하여 움직이는 모든 생물을 그 종류대로, 날개 있는 모든 새를 그 종류대로 창조하시니 하나님의 보시기에 좋았더라

22   하나님이 그들에게 복을 주어 가라사대 생육하고 번성하여 여러 바다 물에 충만하라 새들도 땅에 번성하라 하시니라`,
        footer: 'GENESIS · THE FIFTH DAY'
    },
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:23–25',
        content: `23   저녁이 되며 아침이 되니 이는 다섯째 날이니라

24   하나님이 가라사대 땅은 생물을 그 종류대로 내되 육축과 기는 것과 땅의 짐승을 종류대로 내라 하시고 (그대로 되니라)

25   하나님이 땅의 짐승을 그 종류대로, 육축을 그 종류대로, 땅에 기는 모든 것을 그 종류대로 만드시니 하나님의 보시기에 좋았더라`,
        footer: 'GENESIS · THE SIXTH DAY'
    },
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:26–28',
        content: `26   하나님이 가라사대 우리의 형상을 따라 우리의 모양대로 우리가 사람을 만들고 그로 바다의 고기와 공중의 새와 육축과 온 땅과 땅에 기는 모든 것을 다스리게 하자 하시고

27   하나님이 자기 형상 곧 하나님의 형상대로 사람을 창조하시되 남자와 여자를 창조하시고

28   하나님이 그들에게 복을 주시며 그들에게 이르시되 생육하고 번성하여 땅에 충만하라, 땅을 정복하라, 바다의 고기와 공중의 새와 땅에 움직이는 모든 생물을 다스리라 하시니라`,
        footer: 'GENESIS · THE CREATION OF MAN'
    },
    {
        status: 'GENESIS',
        reference: 'GENESIS 1:29–31',
        content: `29   하나님이 가라사대 내가 온 지면의 씨 맺는 모든 채소와 씨 가진 열매 맺는 모든 나무를 너희에게 주노니 너희 식물이 되리라

30   또 땅의 모든 짐승과 공중의 모든 새와 생명이 있어 땅에 기는 모든 것에게는 내가 모든 푸른 풀을 식물로 주노라 하시니 그대로 되니라

31   하나님이 그 지으신 모든 것을 보시니 보시기에 심히 좋았더라 저녁이 되며 아침이 되니 이는 여섯째 날이니라`,
        footer: 'GENESIS · THE SIXTH DAY'
    }
];



let currentBookPage = 0;
let bookWarningActive = false;

const bookOverlay = document.createElement('div');

bookOverlay.id = 'book-reading-overlay';

bookOverlay.innerHTML = `
    <div class="reading-book">

        <div class="reading-header">
            <span>HOLY BIBLE</span>
            <span id="book-status">GENESIS</span>
        </div>

        <div class="reading-page" id="reading-page">

            <div id="book-reference"></div>

            <div id="book-content"></div>

            <div id="book-footer"></div>

        </div>

        <div class="book-navigation">
            <button id="previous-book-page">이전</button>

            <span id="book-page-number">1 / 5</span>

            <button id="next-book-page">다음</button>
        </div>

        <button id="close-book-button">
            책 덮기
        </button>

    </div>
`;

document.getElementById('game').appendChild(bookOverlay);

// =====================================
// SKILL CHECK UI
// =====================================

const qteOverlay = document.createElement('div');

Object.assign(qteOverlay.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '10000',
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'rgba(0, 0, 0, 0.45)',
    pointerEvents: 'auto',
    touchAction: 'none',
    userSelect: 'none',
    WebkitTapHighlightColor: 'transparent',
    cursor: 'pointer'
});

const qteContainer = document.createElement('div');

Object.assign(qteContainer.style, {
    position: 'relative',
    width: '230px',
    height: '230px',
    borderRadius: '50%',
    background: `
        conic-gradient(
            from -90deg,
            #a52d2d 0% 40%,
            #d5a63d 40% 47%,
            #36b879 47% 53%,
            #d5a63d 53% 60%,
            #a52d2d 60% 100%
        )
    `,
    boxShadow: '0 0 30px rgba(0,0,0,0.8)'
});

const qteInner = document.createElement('div');

Object.assign(qteInner.style, {
    position: 'absolute',
    inset: '12px',
    borderRadius: '50%',
    background: '#101010',
    border: '2px solid #555'
});

const qteNeedle = document.createElement('div');

Object.assign(qteNeedle.style, {
    position: 'absolute',
    width: '3px',
    height: '92px',
    background: '#ffffff',
    top: '23px',
    left: 'calc(50% - 1.5px)',
    transformOrigin: '50% 92px',
    transform: 'rotate(0deg)',
    boxShadow: '0 0 8px white'
});

const qteCenter = document.createElement('div');

Object.assign(qteCenter.style, {
    position: 'absolute',
    width: '18px',
    height: '18px',
    borderRadius: '50%',
    background: '#ddd',
    top: 'calc(50% - 9px)',
    left: 'calc(50% - 9px)',
    zIndex: '2'
});

const qteLabel = document.createElement('div');

qteLabel.textContent = 'TAP / SPACE';

Object.assign(qteLabel.style, {
    position: 'absolute',
    width: '100%',
    top: '55%',
    textAlign: 'center',
    color: '#eee',
    fontSize: '14px',
    fontWeight: 'bold',
    letterSpacing: '2px',
    pointerEvents: 'none'
});

Object.assign(qteLabel.style, {
    position: 'absolute',
    width: '100%',
    top: '55%',
    textAlign: 'center',
    color: '#eee',
    fontSize: '20px',
    fontWeight: 'bold',
    letterSpacing: '3px'
});

qteContainer.append(
    qteInner,
    qteNeedle,
    qteCenter,
    qteLabel
);

qteOverlay.appendChild(qteContainer);
document.body.appendChild(qteOverlay);

const bookContent = bookOverlay.querySelector('#book-content');
const bookReference = bookOverlay.querySelector('#book-reference');
const bookStatus = bookOverlay.querySelector('#book-status');
const bookFooter = bookOverlay.querySelector('#book-footer');

const readingPage = bookOverlay.querySelector('#reading-page');
const bookPageNumber = bookOverlay.querySelector('#book-page-number');

const previousBookPage =
    bookOverlay.querySelector('#previous-book-page');

const nextBookPage =
    bookOverlay.querySelector('#next-book-page');

function renderBookPage() {
    const page = bookPages[currentBookPage];

    bookStatus.textContent = page.status;
    bookReference.textContent = page.reference;
    bookContent.textContent = page.content;
    bookFooter.textContent = page.footer;

    bookPageNumber.textContent =
        `${currentBookPage + 1} / ${bookPages.length}`;

    previousBookPage.disabled = currentBookPage === 0;
    nextBookPage.disabled =
        currentBookPage === bookPages.length - 1;

    bookContent.classList.remove('book-warning');

    previousBookPage.hidden = false;
    nextBookPage.hidden = false;
    bookPageNumber.hidden = false;

    readingPage.classList.remove('page-turn');

    // 페이지 전환 애니메이션 재시작
    void readingPage.offsetWidth;

    readingPage.classList.add('page-turn');
}

function updateBookPage() {
    if (!isReading) return;

    // RUNNER가 나타나면 경고 화면으로 전환
    if (runnerActive) {
        if (bookWarningActive) return;

        bookWarningActive = true;

        bookStatus.textContent = 'WARNING';
        bookReference.textContent = '';

        bookContent.textContent = 'IT CAME';
        bookContent.classList.add('book-warning');

        bookFooter.textContent = '';

        previousBookPage.hidden = true;
        nextBookPage.hidden = true;
        bookPageNumber.hidden = true;

        return;
    }

    // RUNNER가 사라졌다면 원래 페이지 복구
    if (bookWarningActive) {
        bookWarningActive = false;
        renderBookPage();
    }
}

function turnBookPage(direction) {
    if (!isReading || runnerActive || bookWarningActive) return;

    const nextPage = currentBookPage + direction;

    if (nextPage < 0 || nextPage >= bookPages.length) return;

    currentBookPage = nextPage;

    renderBookPage();
}

previousBookPage.addEventListener('click', () => {
    turnBookPage(-1);
});

nextBookPage.addEventListener('click', () => {
    turnBookPage(1);
});

function openBook() {
    if (!gameStarted || cameraMoving || gameOver || !flashlightOn) return;
    if (currentStation !== 2) return;
    if (isReading || jumpscareActive || bookEscapeActive) return;

    isReading = true;
    qteNextTrigger = selectedDifficulty === 'nightmare'
        ? 1.0
        : 0;
    bookReadElapsed = 0;
    bookWarningElapsed = 0;
    bookWarningTriggered = false;

    if (bookWarningAudio.isPlaying) {
        bookWarningAudio.stop();
    }

    qteActive = false;
    qteElapsed = 0;
    qteNextTrigger = getNextQteDelay();

    qteOverlay.style.display = 'none';

    currentBookPage = 0;
    bookWarningActive = false;

    bookOverlay.style.display = 'flex';

    renderBookPage();
    updateBookPage();
}

function closeBook(triggerBookEvent = true) {
    if (!isReading) return;

    // 일반 점프스케어/게임 종료가 책을 닫는 경우에는 책 이벤트를 중복 실행하지 않는다.
    const shouldTriggerBookEvent =
        triggerBookEvent &&
        bookWarningTriggered &&
        gameStarted &&
        !gameOver &&
        !gameCleared &&
        !jumpscareActive;

    isReading = false;
    bookWarningActive = false;

    bookReadElapsed = 0;
    bookWarningElapsed = 0;
    bookWarningTriggered = false;

    if (bookWarningAudio.isPlaying) {
        bookWarningAudio.stop();
    }

    endSkillCheck();

    bookOverlay.style.display = 'none';

    if (shouldTriggerBookEvent) {
        triggerBookRunnerJumpscare();
    }
}

function completeBookEscape() {
    if (!bookEscapeActive || !classroomLightOn) return;

    bookEscapeActive = false;

    if (bookEscapeTimeoutId !== null) {
        clearTimeout(bookEscapeTimeoutId);
        bookEscapeTimeoutId = null;
    }

    // 조명이 켜지면 진행 중인 눈 점프스케어도 즉시 종료한다.
    runnerJumpscareScreen.classList.remove('active', 'book-eyes-mode');
    runnerJumpscareScreen.hidden = true;
    runnerJumpscareImage.setAttribute('src', originalRunnerJumpscareImageSrc);
    jumpscareActive = false;

    if (bookCloseJumpscareAudio.isPlaying) {
        bookCloseJumpscareAudio.stop();
    }

    runnerActive = false;
    runner.visible = false;

    if (runnerAudio.isPlaying) {
        runnerAudio.stop();
    }

    hideRunnerWarning();

    
    runnerSpawnTimer = getRunnerSpawnDelay();

    const messageElement = document.getElementById('message');
    if (messageElement) {
        messageElement.textContent = 'RUNNER HAS RETREATED';
        setTimeout(() => {
            if (messageElement.textContent === 'RUNNER HAS RETREATED') {
                messageElement.textContent = '';
            }
        }, 1400);
    }
}

function triggerBookRunnerJumpscare() {
    if (jumpscareActive || gameOver || gameCleared) return;

    bookEscapeActive = true;

    // 이미 교실 조명이 켜져 있으면 눈 점프스케어를 발생시키지 않는다.
    if (classroomLightOn) {
        completeBookEscape();
        return;
    }

    jumpscareActive = true;

    stopWatcherApproachSound();

    runnerActive = false;
    runner.visible = false;

    if (runnerAudio.isPlaying) {
        runnerAudio.stop();
    }

    hideRunnerWarning();

    // 기존 RUNNER 점프스케어 화면에 책 이벤트 전용 눈 이미지를 잠시 적용한다.
    runnerJumpscareImage.setAttribute('src', bookEyesJumpscareSrc);
    runnerJumpscareScreen.classList.add('book-eyes-mode');
    runnerJumpscareScreen.hidden = false;
    runnerJumpscareScreen.classList.remove('active');

    void runnerJumpscareScreen.offsetWidth;
    runnerJumpscareScreen.classList.add('active');

    if (bookCloseJumpscareAudio.buffer) {
        if (bookCloseJumpscareAudio.isPlaying) {
            bookCloseJumpscareAudio.stop();
        }

        bookCloseJumpscareAudio.play();
    }

    // 눈 이미지가 확대된 뒤 조명으로 대응할 짧은 기회를 준다.
    setTimeout(() => {
        // 조명으로 이미 탈출했다면 예약된 점프스케어 후속 처리를 중단한다.
        if (!bookEscapeActive) return;

        runnerJumpscareScreen.classList.remove('active');
        runnerJumpscareScreen.classList.remove('book-eyes-mode');
        runnerJumpscareScreen.hidden = true;
        runnerJumpscareImage.setAttribute('src', originalRunnerJumpscareImageSrc);

        jumpscareActive = false;

        // 이미 교실 조명이 켜져 있었다면 즉시 생존 처리한다.
        if (classroomLightOn) {
            completeBookEscape();
            return;
        }

        const messageElement = document.getElementById('message');
        if (messageElement) {
            messageElement.textContent = 'TURN ON CLASSROOM LIGHTS! [L]';
        }

        bookEscapeTimeoutId = setTimeout(() => {
            if (bookEscapeActive) {
                bookEscapeActive = false;
                triggerGameOver();
            }
        }, BOOK_ESCAPE_WINDOW);
    }, BOOK_JUMPSCARE_DURATION);
}

bookOverlay.querySelector('#close-book-button')
    .addEventListener('click', closeBook);


// =====================================
// SKILL CHECK LOGIC
// =====================================

function startSkillCheck() {
    if (!isReading || qteActive) return;

    qteActive = true;
    qteElapsed = 0;

    qteOverlay.style.display = 'flex';
}

function endSkillCheck() {
    qteActive = false;
    qteElapsed = 0;

    qteOverlay.style.display = 'none';

    qteNeedle.style.transform = 'rotate(0deg)';
}

function failSkillCheck() {
    endSkillCheck();

    anxiety = Math.min(maxAnxiety, anxiety + 15);

    // NIGHTMARE에서는 실패해도 RUNNER를 추가 소환하지 않는다.
    if (selectedDifficulty !== 'nightmare') {
        if (!runnerActive) {
            spawnRunner();
        }
    }

    qteNextTrigger = getNextQteDelay();
}

function resolveSkillCheck() {
    if (!qteActive) return;

    new Audio('./assets/audio/dbd-great-skill-check-skillcheck.mp3').play();

    const rotations = selectedDifficulty === 'nightmare' ? 720 : 360;

    const angle =
        (qteElapsed / getCurrentQteDuration()) * rotations;

    const normalizedAngle = angle % 360;

    endSkillCheck();

    // 대성공
    if (normalizedAngle >= 169.2 && normalizedAngle <= 190.8) {
        qteNextTrigger = getNextQteDelay();
        return;
    }

    // 일반 성공
    if (normalizedAngle >= 144 && normalizedAngle <= 216) {

        if (selectedDifficulty === 'nightmare') {
            // NIGHTMARE: 배터리 1% 감소
            powerLevel = Math.max(0, powerLevel - 1);
            updatePowerDisplay();

            qteNextTrigger = getNextQteDelay();
            return;
        }

        // 기존 난이도는 책을 닫는다.
        closeBook();
        return;
    }

    // 실패
    failSkillCheck();
}

// 모바일 터치 및 마우스 입력
qteContainer.addEventListener('pointerdown', (event) => {
    if (!qteActive) return;

    event.preventDefault();
    event.stopPropagation();

    resolveSkillCheck();
});


/* =====================================
   FNAF STYLE CAMERA SYSTEM
===================================== */

const stations = [
    {
        name: 'LEFT DOOR',
        position: new THREE.Vector3(-4.5, 1.65, 1.5),
        target: new THREE.Vector3(-12, 1.65, 1.5)
    },
    {
    name: 'RIGHT DOOR',
    position: new THREE.Vector3(4.5, 1.65, 1.5),
    target: new THREE.Vector3(12, 1.65, 1.5)
},
    {
        name: 'TEACHER DESK',
        position: new THREE.Vector3(0, 1.65, -4.1),
        target: new THREE.Vector3(0, 1, -5.5)
    }
    ,
    {
        name: 'CENTER',
        position: new THREE.Vector3(0, 1.65, 5),
        target: new THREE.Vector3(0, 1.65, -5)
    }
];

let currentStation = -1;
let gameStarted = false;

let yaw = 0;
let pitch = 0;

let baseYaw = 0;
let basePitch = 0;

const maxYaw = 0.65;
const maxPitch = 0.35;

let cameraMoving = false;
let transitionProgress = 1;

let transitionStart = new THREE.Vector3();
let transitionEnd = new THREE.Vector3();

let transitionStartRotation = new THREE.Euler();
let transitionEndRotation = new THREE.Euler();



function calculateStationRotation(station) {
    const direction = new THREE.Vector3()
        .subVectors(station.target, station.position)
        .normalize();

    return {
        yaw: Math.atan2(-direction.x, -direction.z),
        pitch: Math.asin(direction.y)
    };
}

function lerpAngle(start, end, t) {
    const difference = Math.atan2(
        Math.sin(end - start),
        Math.cos(end - start)
    );

    return start + difference * t;
}


function changeStation(index) {
    if (!gameStarted || cameraMoving) return;
    if (index < 0 || index >= stations.length) return;
    if (index === currentStation) return;

    currentStation = index;

    transitionStart.copy(camera.position);
    transitionEnd.copy(stations[index].position);

    transitionStartRotation.copy(camera.rotation);

    const rotation = calculateStationRotation(stations[index]);

    baseYaw = rotation.yaw;
    basePitch = rotation.pitch;

    yaw = 0;
    pitch = 0;

    transitionEndRotation.set(
        basePitch,
        baseYaw,
        0,
        'YXZ'
    );

    transitionProgress = 0;
    cameraMoving = true;

    document.getElementById('message').textContent =
        stations[index].name;

    updateSystemControlUI();
}


// =====================================
// BOOK INTERACTION
// =====================================

const bookRaycaster = new THREE.Raycaster();
const bookPointer = new THREE.Vector2();

renderer.domElement.addEventListener('pointerdown', (event) => {
    if (!gameStarted || isReading || cameraMoving) return;
    if (currentStation !== 2) return;

    const rect = renderer.domElement.getBoundingClientRect();

    bookPointer.x =
        ((event.clientX - rect.left) / rect.width) * 2 - 1;

    bookPointer.y =
        -((event.clientY - rect.top) / rect.height) * 2 + 1;

    camera.updateMatrixWorld();

    bookRaycaster.setFromCamera(bookPointer, camera);

    const intersections = bookRaycaster.intersectObjects(
        bookMeshes,
        false
    );

    if (intersections.length > 0) {
        openBook();
    }
});


// =====================================
// RUNNER AI
// =====================================

const RUNNER_SPEED = 2.2;
const RUNNER_WARNING_DISTANCE = 16;
const RUNNER_DOOR_DISTANCE = 6.5;
const RUNNER_RETREAT_SPEED = 8.5;

let runnerActive = false;
let runnerRetreating = false;
let jumpscareActive = false;
let runnerSide = null;

function getRunnerSpawnDelay() {
    const progress = Math.min(1, shiftElapsed / SHIFT_DURATION);

    const minDelay = 12 - progress * 3;
    const randomRange = 10 - progress * 3;

    return (
        minDelay + Math.random() * randomRange
    ) * enemyIntervalMultiplier;
}

let runnerDistance = 27;
let runnerSpawnTimer = 8;
let runnerWarningShown = false;

// NIGHTMARE 좌우 RUNNER 독립 상태
const nightmareRunnerStates = {
    left: {
        side: 'left',
        model: runner,
        parts: {
            torso,
            neck,
            head,
            arms,
            legs
        },
        audio: runnerAudio,
        active: false,
        retreating: false,
        distance: 27,
        spawnTimer: 0,
        warningShown: false
    },

    right: {
        side: 'right',
        model: runnerRight,
        parts: runnerRightParts,
        audio: runnerRightAudio,
        active: false,
        retreating: false,
        distance: 27,
        spawnTimer: 0,
        warningShown: false
    }
};

let nightmareRunnerScheduleInitialized = false;

function spawnRunner() {
    if (runnerActive || !gameStarted) return;

    runnerActive = true;
    runnerRetreating = false;
    runnerSide = Math.random() < 0.5 ? 'left' : 'right';

    runnerDistance = 27;
    runnerWarningShown = false;

    runner.position.set(
        runnerSide === 'left' ? -runnerDistance : runnerDistance,
        0,
        1.5
    );

    runner.rotation.y =
        runnerSide === 'left' ? -Math.PI / 2 : Math.PI / 2;

    runner.visible = true;

    if (runnerAudio.buffer && !runnerAudio.isPlaying) {
        runnerAudio.play();
    }
}

function spawnNightmareRunner(state) {
    if (
        state.active ||
        !gameStarted ||
        (selectedDifficulty === 'nightmare' && !nightmareBgmStarted)
    ) {
        return;
    }

    state.active = true;
    state.retreating = false;
    state.distance = 27;
    state.warningShown = false;

    // GREED 전용 출현 경고
    if (
        selectedDifficulty === 'greed' &&
        greedRunnerWarningAudio.buffer
    ) {
        if (greedRunnerWarningAudio.isPlaying) {
            greedRunnerWarningAudio.stop();
        }

        greedRunnerWarningAudio.play();
    }

    state.model.position.set(
        state.side === 'left' ? -27 : 27,
        0,
        1.5
    );

    state.model.rotation.y =
        state.side === 'left' ? -Math.PI / 2 : Math.PI / 2;

    state.model.visible = true;

    if (state.audio.buffer && !state.audio.isPlaying) {
        state.audio.play();
    }
}

async function triggerRunnerJumpscare() {
    if (jumpscareActive) return;

    jumpscareActive = true;
    runnerActive = false;

    // NIGHTMARE RUNNER 상태 초기화
    if (['nightmare', 'greed'].includes(selectedDifficulty)) {
        Object.values(nightmareRunnerStates).forEach(state => {
            state.active = false;
            state.retreating = false;
            state.warningShown = false;
            state.distance = 27;

            state.model.visible = false;

            if (state.audio.isPlaying) {
                state.audio.stop();
            }

            // 점프스케어 직후 재공격 방지
            state.spawnTimer = 8 + Math.random() * 5;
        });
    }

    closeBook();

    // RUNNER 모델 숨기기
    runner.visible = false;

    // 발소리 정지
    if (runnerAudio.isPlaying) {
        runnerAudio.stop();
    }

    hideRunnerWarning();

    // GREED 이미지가 완전히 디코딩될 때까지 대기
    if (selectedDifficulty === 'greed') {
        try {
            await greedRunnerJumpscarePreload.decode();
        } catch (error) {
            console.error('[GREED] Jumpscare image decode failed:', error);
        }
    }

    // 난이도에 따라 RUNNER 점프스케어 이미지 선택
    runnerJumpscareImage.src =
        selectedDifficulty === 'greed'
            ? greedRunnerJumpscareSrc
            : originalRunnerJumpscareImageSrc;

    // 책 이벤트 전용 스타일 제거
    runnerJumpscareScreen.classList.remove('book-eyes-mode');

    // 전용 이미지 표시
    runnerJumpscareScreen.hidden = false;
    runnerJumpscareScreen.hidden = false;
    runnerJumpscareScreen.classList.remove('active');

    // 애니메이션 재시작
    void runnerJumpscareScreen.offsetWidth;

    runnerJumpscareScreen.classList.add('active');

    // 난이도별 점프스케어 사운드 선택
    const currentRunnerJumpscareAudio =
        selectedDifficulty === 'greed'
            ? greedRunnerJumpscareAudio
            : jumpscareAudio;

    // 점프스케어 사운드 재생
    if (currentRunnerJumpscareAudio.buffer) {
        if (currentRunnerJumpscareAudio.isPlaying) {
            currentRunnerJumpscareAudio.stop();
        }

        currentRunnerJumpscareAudio.play();
    }

    // 1.2초 후 복귀
    setTimeout(() => {
        runnerJumpscareScreen.classList.remove('active');
        runnerJumpscareScreen.hidden = true;

        // 다음 점프스케어를 위해 기본 이미지로 복구
        runnerJumpscareImage.setAttribute(
            'src',
            originalRunnerJumpscareImageSrc
        );

        if (currentRunnerJumpscareAudio.isPlaying) {
            currentRunnerJumpscareAudio.stop();
        }

        // 중앙으로 복귀
        currentStation = 3;
        camera.position.copy(stations[3].position);

        const rotation = calculateStationRotation(stations[3]);

        baseYaw = rotation.yaw;
        basePitch = rotation.pitch;

        yaw = 0;
        pitch = 0;

        camera.rotation.set(
            basePitch,
            baseYaw,
            0,
            'YXZ'
        );

        cameraMoving = false;

        // 불안도 증가
        const runnerAnxietyIncrease =
            selectedDifficulty === 'greed' ? 45 : 25;

        anxiety = Math.min(
            maxAnxiety,
            anxiety + runnerAnxietyIncrease
        );

        runnerSpawnTimer = getRunnerSpawnDelay();

        jumpscareActive = false;

    }, 1200);
}

// =====================================
// GAME CLEAR SYSTEM
// =====================================

const gameClearScreen = document.createElement('div');

gameClearScreen.id = 'game-clear-screen';

Object.assign(gameClearScreen.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '9999',
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'column',
    background: '#050705',
    color: '#e8e8dc',
    fontFamily: 'Arial, sans-serif',
    textAlign: 'center'
});

gameClearScreen.innerHTML = `
    <div style="
        font-size: clamp(48px, 12vw, 90px);
        font-weight: bold;
        color: #d8c99a;
        letter-spacing: 5px;
    ">6:00 AM</div>

    <div style="
        margin-top: 20px;
        font-size: clamp(28px, 7vw, 52px);
        font-weight: bold;
        letter-spacing: 4px;
    ">SHIFT COMPLETE</div>

    <p style="
        margin-top: 18px;
        color: #aaa;
        font-size: 16px;
    ">You survived the night.</p>

    <button id="clear-restart-button" style="
        margin-top: 35px;
        padding: 14px 35px;
        border: 1px solid #aaa;
        background: transparent;
        color: white;
        font-size: 16px;
        cursor: pointer;
    ">TRY AGAIN</button>
`;

document.body.appendChild(gameClearScreen);

document.getElementById('clear-restart-button')
    .addEventListener('click', () => {
        window.location.reload();
    });

function triggerGameClear() {
    if (gameCleared || gameOver) return;

    gameCleared = true;
    gameStarted = false;
    updateSystemControlUI();
    bookEscapeActive = false;

    if (bookEscapeTimeoutId !== null) {
        clearTimeout(bookEscapeTimeoutId);
        bookEscapeTimeoutId = null;
    }

    // 시간 확정
    if (selectedDifficulty !== 'nightmare') {
        shiftElapsed = SHIFT_DURATION;
    }

    const clockDisplay = document.getElementById('clock');

    const clearTime =
        ['nightmare', 'greed'].includes(selectedDifficulty)
            ? '3:00 AM'
            : '6:00 AM';

    if (clockDisplay) {
        clockDisplay.textContent = clearTime;
    }

    // 클리어 화면 시간 표시
    if (gameClearScreen.firstElementChild) {
        gameClearScreen.firstElementChild.textContent = clearTime;
    }

    // 적 정지
    runnerActive = false;
    watcherActive = false;

    runner.visible = false;
    watcher.visible = false;

    // 카메라 이동 정지
    cameraMoving = false;

    // 책 닫기
    closeBook();

    // 경고 및 점프스케어 제거
    hideRunnerWarning();

    runnerJumpscareScreen.hidden = true;
    runnerJumpscareScreen.classList.remove('active');
    runnerJumpscareScreen.classList.remove('book-eyes-mode');
    runnerJumpscareImage.setAttribute('src', originalRunnerJumpscareImageSrc);

    watcherJumpscareScreen.hidden = true;
    watcherJumpscareScreen.classList.remove('active');

    // 모든 게임 사운드 정지
    [
        runnerAudio,
        runnerRightAudio,
        warningAudio,
        jumpscareAudio,
        greedRunnerJumpscareAudio,
        watcherJumpscareAudio,
        watcherApproachAudio,
        bookWarningAudio,
        bookCloseJumpscareAudio,
        nightmareBgm,
        greedBgm,
        greedRunnerWarningAudio,
    ].forEach(audio => {
        if (audio && audio.isPlaying) {
            audio.stop();
        }
    });

    

    // 손전등 정지
    flashlight.visible = false;

    // 이동 조작 숨기기
    document.getElementById('movement-controls')
        .style.visibility = 'hidden';

    // 클리어 화면
    gameClearScreen.style.display = 'flex';
}

// =====================================
// WATCHER JUMPSCARE
// =====================================

const watcherJumpscareScreen =
    document.getElementById('watcher-jumpscare');

function triggerWatcherJumpscare() {
    if (jumpscareActive || !watcherActive) return;

    jumpscareActive = true;
    stopWatcherApproachSound();
    watcherActive = false;
    watcherRetreating = false;
    watcherLightRepelled = false;

    // 책 닫기
    closeBook();

    // 3D WATCHER 숨기기
    watcher.visible = false;

    // 전용 점프스케어 화면 표시
    watcherJumpscareScreen.hidden = false;
    watcherJumpscareScreen.classList.remove('active');

    // 애니메이션 재시작
    void watcherJumpscareScreen.offsetWidth;

    watcherJumpscareScreen.classList.add('active');

    // 전용 사운드 재생
    if (watcherJumpscareAudio.buffer) {
        if (watcherJumpscareAudio.isPlaying) {
            watcherJumpscareAudio.stop();
        }

        watcherJumpscareAudio.play();
    }

    // 1.2초 후 복귀
    setTimeout(() => {

        // 점프스케어 화면 제거
        watcherJumpscareScreen.classList.remove('active');
        watcherJumpscareScreen.hidden = true;

        // 사운드 종료
        if (watcherJumpscareAudio.isPlaying) {
            watcherJumpscareAudio.stop();
        }

        // 중앙 위치로 복귀
        currentStation = 3;
        camera.position.copy(stations[3].position);

        const rotation = calculateStationRotation(stations[3]);

        baseYaw = rotation.yaw;
        basePitch = rotation.pitch;

        yaw = 0;
        pitch = 0;

        camera.rotation.set(
            basePitch,
            baseYaw,
            0,
            'YXZ'
        );

        cameraMoving = false;

        // 불안도 증가
        anxiety = Math.min(maxAnxiety, anxiety + 45);

        // WATCHER 다음 출현 시간
        watcherSpawnTimer = 40 + Math.random() * 20;

        watcherIsBeingWatched = false;

        jumpscareActive = false;

    }, 1200);
}

// =====================================
// GAME OVER SYSTEM
// =====================================

const gameOverScreen =
    document.getElementById('game-over-screen');

const restartButton =
    document.getElementById('restart-button');

restartButton.addEventListener('click', () => {
    window.location.reload();
});

function triggerGameOver() {
    if (gameOver || gameCleared) return;

    gameOver = true;
    gameStarted = false;
    updateSystemControlUI();
    bookEscapeActive = false;

    if (bookEscapeTimeoutId !== null) {
        clearTimeout(bookEscapeTimeoutId);
        bookEscapeTimeoutId = null;
    }

    // 불안도 최종 확정
    anxiety = maxAnxiety;

    // 모든 개체 정지
    runnerActive = false;
    watcherActive = false;

    runner.visible = false;
    runnerRight.visible = false;
    watcher.visible = false;

    Object.values(nightmareRunnerStates).forEach(state => {
        state.active = false;
        state.retreating = false;
        state.warningShown = false;

        if (state.audio.isPlaying) {
            state.audio.stop();
        }
    });

    // 카메라 이동 중단
    cameraMoving = false;

    // 책 닫기
    closeBook();

    // 경고 UI 제거
    hideRunnerWarning();

    // 점프스케어 화면 제거
    runnerJumpscareScreen.hidden = true;
    runnerJumpscareScreen.classList.remove('active');
    runnerJumpscareScreen.classList.remove('book-eyes-mode');
    runnerJumpscareImage.setAttribute('src', originalRunnerJumpscareImageSrc);

    watcherJumpscareScreen.hidden = true;
    watcherJumpscareScreen.classList.remove('active');

    // 기존 사운드 정지
    if (runnerAudio.isPlaying) runnerAudio.stop();
    if (warningAudio.isPlaying) warningAudio.stop();
    if (jumpscareAudio.isPlaying) jumpscareAudio.stop();

    if (greedRunnerJumpscareAudio.isPlaying) {
        greedRunnerJumpscareAudio.stop();
    }

    if (greedRunnerWarningAudio.isPlaying) {
        greedRunnerWarningAudio.stop();
    }

    if (watcherJumpscareAudio.isPlaying) {
        watcherJumpscareAudio.stop();
    }

    if (bookWarningAudio.isPlaying) bookWarningAudio.stop();
    if (bookCloseJumpscareAudio.isPlaying) bookCloseJumpscareAudio.stop();

    if (greedBgm.isPlaying) {
        greedBgm.stop();
    }

    // 손전등 조작 차단
    flashlight.visible = false;

    // 게임 오버 화면 표시
    gameOverScreen.hidden = false;

    // 게임 오버 사운드 재생
    if (gameOverAudio.buffer) {
        if (gameOverAudio.isPlaying) {
            gameOverAudio.stop();
        }

        gameOverAudio.play();
    }
}

function updateNightmareRunner(state, delta) {
    const {
        model,
        parts,
        audio,
        side
    } = state;

    if (!state.active) {
        const otherSide = side === 'left' ? 'right' : 'left';
        const other = nightmareRunnerStates[otherSide];

        // 반대쪽 RUNNER가 활동 중이면 출현 대기
        if (other.active) {
            return;
        }

        state.spawnTimer -= delta;

        if (state.spawnTimer <= 0) {
            spawnNightmareRunner(state);
        }

        return;
    }

    

    // 접근 경고
    if (
        state.distance <= RUNNER_WARNING_DISTANCE &&
        !state.warningShown
    ) {
        state.warningShown = true;
        showRunnerWarning(side);

        if (warningAudio.buffer) {
            if (warningAudio.isPlaying) {
                warningAudio.stop();
            }

            warningAudio.play();
        }
    }

    const activeDoor = runnerDoors[side];

    // 문이 닫혔다면 퇴각 시작
    if (
        !state.retreating &&
        activeDoor.targetClosed &&
        state.distance <= RUNNER_DOOR_DISTANCE + 0.2
    ) {
        state.retreating = true;

        state.distance = Math.max(
            state.distance,
            RUNNER_DOOR_DISTANCE + 2.2
        );

        if (audio.isPlaying) {
            audio.stop();
        }

        state.warningShown = false;

        const otherSide = side === 'left' ? 'right' : 'left';
        const other = nightmareRunnerStates[otherSide];

        if (other.active && other.warningShown && !other.retreating) {
            showRunnerWarning(otherSide);
        } else {
            hideRunnerWarning();
        }
    }

    // 퇴각
    if (state.retreating) {
        state.distance = Math.min(
            27,
            state.distance + RUNNER_RETREAT_SPEED * delta
        );

        model.position.x =
            side === 'left'
                ? -state.distance
                : state.distance;

        model.position.y = 0;

        parts.arms.forEach(({ shoulder, elbow, side: armSide }) => {
            shoulder.rotation.x = 0;
            shoulder.rotation.z = armSide * 0.35;
            elbow.rotation.x = -1.0;
        });

        parts.legs.forEach(({ hip, knee }) => {
            hip.rotation.x = 0;
            knee.rotation.x = 0;
        });

        parts.torso.rotation.set(0, 0, 0.12);
        parts.neck.rotation.set(0, 0, -0.15);
        parts.head.rotation.set(0, 0, 0);

        if (state.distance >= 27) {
            state.active = false;
            state.retreating = false;
            model.visible = false;

            state.spawnTimer = 3 + Math.random() * 5;

            const otherSide = side === 'left' ? 'right' : 'left';
            const other = nightmareRunnerStates[otherSide];

            if (other.active && other.warningShown && !other.retreating) {
                showRunnerWarning(otherSide);
            } else {
                hideRunnerWarning();
            }
        }

        return;
    }

    // 접근
    const currentRunnerSpeed =
        selectedDifficulty === 'greed'
            ? 15
            : RUNNER_SPEED;

    if (state.distance > RUNNER_DOOR_DISTANCE) {
        state.distance = Math.max(
            RUNNER_DOOR_DISTANCE,
            state.distance - currentRunnerSpeed * delta
        );
    }

    model.position.x =
        side === 'left'
            ? -state.distance
            : state.distance;

    // 문이 열려 있으면 공격 성공
    if (
        state.distance <= RUNNER_DOOR_DISTANCE &&
        !activeDoor.targetClosed
    ) {
        triggerRunnerJumpscare();
        return;
    }

    // 독립 애니메이션
    const time = performance.now() * 0.012;
    const runningMotion = Math.sin(time);

    parts.torso.rotation.z =
        0.2 + Math.sin(time * 2) * 0.12;

    parts.torso.rotation.x =
        Math.sin(time) * 0.08;

    model.position.y =
        Math.abs(runningMotion) * 0.09;

    parts.neck.rotation.z =
        -0.25 + Math.sin(time * 1.3) * 0.18;

    parts.neck.rotation.x =
        Math.sin(time * 0.7) * 0.12;

    parts.head.rotation.z =
        Math.sin(time * 0.8) * 0.18;

    parts.head.rotation.x =
        Math.sin(time * 1.1) * 0.12;

    parts.arms.forEach(({ shoulder, elbow, side: armSide }) => {
        shoulder.rotation.x =
            runningMotion * 0.8 * armSide;

        shoulder.rotation.z =
            armSide * 0.35 + Math.sin(time * 1.5) * 0.15;

        elbow.rotation.x =
            -0.5 + Math.max(0, runningMotion * armSide) * 0.8;
    });

    parts.legs.forEach(({ hip, knee, side: legSide }) => {
        hip.rotation.x =
            -runningMotion * 0.8 * legSide;

        knee.rotation.x =
            Math.max(0, runningMotion * legSide);
    });
}

function updateRunner(delta) {
    if (!gameStarted || jumpscareActive) return;

    // NIGHTMARE와 GREED는 독립 RUNNER AI 두 개를 사용한다.
    if (['nightmare', 'greed'].includes(selectedDifficulty)) {

        // NIGHTMARE만 BGM 시작을 기다린다.
        if (
            selectedDifficulty === 'nightmare' &&
            !nightmareBgmStarted
        ) {
            return;
        }

        if (!nightmareRunnerScheduleInitialized) {
            nightmareRunnerStates.left.spawnTimer =
                1.5 + Math.random() * 2;

            nightmareRunnerStates.right.spawnTimer =
                5 + Math.random() * 4;

            nightmareRunnerScheduleInitialized = true;
        }

        updateNightmareRunner(
            nightmareRunnerStates.left,
            delta
        );

        updateNightmareRunner(
            nightmareRunnerStates.right,
            delta
        );

        return;
    }

    // 책 읽기 화면은 전체 화면 오버레이이므로 RUNNER 모델을 가린다.
    // RUNNER가 생성된 즉시 책을 이벤트 없이 닫아 3D 장면을 다시 보여준다.
    if (runnerActive && isReading) {
        closeBook(false);
    }

    if (!runnerActive) {
        runnerSpawnTimer -= delta;

        if (runnerSpawnTimer <= 0) {
            spawnRunner();
        }

        return;
    }

    if (
        runnerDistance <= RUNNER_WARNING_DISTANCE &&
        !runnerWarningShown
    ) {
        runnerWarningShown = true;
        showRunnerWarning(runnerSide);

        if (warningAudio.buffer) {
            if (warningAudio.isPlaying) {
                warningAudio.stop();
            }

            warningAudio.play();
        }
    }

    const activeDoor = runnerDoors[runnerSide];

    // 문 앞까지 도달한 RUNNER를 막아내면 즉시 문 바깥쪽으로 물러나게 한다.
    // 문과 모델의 겹침을 막기 위해 퇴각 시작 시 안전거리를 먼저 확보한다.
    if (
        !runnerRetreating &&
        activeDoor.targetClosed &&
        runnerDistance <= RUNNER_DOOR_DISTANCE + 0.2
    ) {
        runnerRetreating = true;
        runnerDistance = Math.max(
            runnerDistance,
            RUNNER_DOOR_DISTANCE + 2.2
        );

        if (runnerAudio.isPlaying) {
            runnerAudio.stop();
        }

        hideRunnerWarning();
    }

    // 퇴각 중에는 문이 다시 열려도 공격을 재개하지 않고 완전히 사라진다.
    if (runnerRetreating) {
        runnerDistance = Math.min(
            27,
            runnerDistance + RUNNER_RETREAT_SPEED * delta
        );

        runner.position.x =
            runnerSide === 'left' ? -runnerDistance : runnerDistance;
        runner.position.y = 0;

        // 팔을 몸 쪽으로 접어 문을 관통하는 현상을 줄인다.
        arms.forEach(({ shoulder, elbow, side }) => {
            shoulder.rotation.x = 0;
            shoulder.rotation.z = side * 0.35;
            elbow.rotation.x = -1.0;
        });

        legs.forEach(({ hip, knee }) => {
            hip.rotation.x = 0;
            knee.rotation.x = 0;
        });

        torso.rotation.set(0, 0, 0.12);
        neck.rotation.set(0, 0, -0.15);
        head.rotation.set(0, 0, 0);

        if (runnerDistance >= 27) {
            runnerActive = false;
            nightmareRunnerStates.left.active = false;
            nightmareRunnerStates.right.active = false;

            nightmareRunnerStates.left.model.visible = false;
            nightmareRunnerStates.right.model.visible = false;

            if (runnerRightAudio.isPlaying) {
                runnerRightAudio.stop();
            }
            runner.visible = false;
            runnerRight.visible = false;
            watcher.visible = false;

            Object.values(nightmareRunnerStates).forEach(state => {
                state.active = false;
                state.retreating = false;
                state.warningShown = false;

                if (state.audio.isPlaying) {
                    state.audio.stop();
                }
            });
            runnerSpawnTimer = getRunnerSpawnDelay();

            const messageElement = document.getElementById('message');
            if (messageElement) {
                messageElement.textContent = 'RUNNER HAS RETREATED';
                setTimeout(() => {
                    if (messageElement.textContent === 'RUNNER HAS RETREATED') {
                        messageElement.textContent = '';
                    }
                }, 1400);
            }
        }

        return;
    }

    // RUNNER는 해당 출입문 앞까지만 접근한다.
    if (runnerDistance > RUNNER_DOOR_DISTANCE) {
        runnerDistance = Math.max(
            RUNNER_DOOR_DISTANCE,
            runnerDistance - RUNNER_SPEED * delta
        );
    }

    runner.position.x =
        runnerSide === 'left' ? -runnerDistance : runnerDistance;

    // 문이 열려 있으면 접근 성공으로 판정한다.
    if (
        runnerDistance <= RUNNER_DOOR_DISTANCE &&
        !activeDoor.targetClosed
    ) {
        triggerRunnerJumpscare();
        return;
    }

    // =====================================
    // RUNNER ANIMATION
    // =====================================

    const time = performance.now() * 0.012;
    const runningMotion = Math.sin(time);
    const runIntensity = 1.0;

    // 몸통 흔들림
    torso.rotation.z = 0.2 + Math.sin(time * 2) * 0.12;
    torso.rotation.x = Math.sin(time) * 0.08;
    runner.position.y = Math.abs(runningMotion) * 0.09;

    // 목과 머리
    neck.rotation.z = -0.25 + Math.sin(time * 1.3) * 0.18;
    neck.rotation.x = Math.sin(time * 0.7) * 0.12;
    head.rotation.z = Math.sin(time * 0.8) * 0.18;
    head.rotation.x = Math.sin(time * 1.1) * 0.12;

    // 팔
    arms.forEach(({ shoulder, elbow, side }) => {
        shoulder.rotation.x =
            runningMotion * 0.8 * side * runIntensity;
        shoulder.rotation.z =
            side * 0.35 + Math.sin(time * 1.5) * 0.15;
        elbow.rotation.x =
            -0.5 + Math.max(0, runningMotion * side) * 0.8;
    });

    // 다리
    legs.forEach(({ hip, knee, side }) => {
        hip.rotation.x =
            -runningMotion * 0.8 * side * runIntensity;
        knee.rotation.x =
            Math.max(0, runningMotion * side) * 1.0;
    });
}


// =====================================
// WATCHER AI
// =====================================

const WATCHER_SPEED = 1;
const WATCHER_LOOK_ANXIETY_RATE = 45;
const WATCHER_STOP_DISTANCE = 1.5;
const WATCHER_RETREAT_DISTANCE = 5.5;
const WATCHER_RETREAT_SPEED = 4.5;

let watcherActive = false;
let watcherSpawnTimer = 45;
let watcherIsBeingWatched = false;
let watcherRetreating = false;
let watcherLightRepelled = false;
let watcherRetreatProgress = 0;

const watcherRetreatStart = new THREE.Vector3();
const watcherRetreatTarget = new THREE.Vector3();
const watcherRetreatDirection = new THREE.Vector3();

const watcherLookRaycaster = new THREE.Raycaster();
const watcherLookCenter = new THREE.Vector2(0, 0);

function spawnWatcher() {
    if (
        watcherActive ||
        !gameStarted ||
        classroomLightOn
    ) return;

    watcherActive = true;
    watcherRetreating = false;
    watcherLightRepelled = false;
    watcherRetreatProgress = 0;
    watcher.rotation.set(0, 0, 0);

    // 교탁에 있을 때는 조금 더 교실 중앙에 생성
    const spawnZ = currentStation === 2 ? -1.5 : -5.5;

    watcher.position.set(
        (Math.random() - 0.5) * 3.5,
        0,
        spawnZ
    );

    watcher.visible = true;
}

function removeWatcher() {
    watcherActive = false;
    stopWatcherApproachSound();
    watcher.visible = false;

    watcherIsBeingWatched = false;
    watcherRetreating = false;
    watcherLightRepelled = false;
    watcher.rotation.set(0, 0, 0);
}

function beginWatcherRetreat() {
    if (!watcherActive || watcherRetreating || watcherLightRepelled) return;

    watcherRetreating = true;
    stopWatcherApproachSound();
    watcherRetreatProgress = 0;
    watcherIsBeingWatched = false;

    watcherRetreatStart.copy(watcher.position);

    // 플레이어와 반대 방향으로 후퇴
    watcherRetreatDirection
        .subVectors(watcher.position, camera.position);
    watcherRetreatDirection.y = 0;

    if (watcherRetreatDirection.lengthSq() < 0.001) {
        watcherRetreatDirection.set(0, 0, -1);
    } else {
        watcherRetreatDirection.normalize();
    }

    watcherRetreatTarget
        .copy(watcherRetreatStart)
        .addScaledVector(
            watcherRetreatDirection,
            WATCHER_RETREAT_DISTANCE
        );
}

function updateWatcherRetreat(delta) {
    watcherRetreatProgress +=
        (WATCHER_RETREAT_SPEED * delta) / WATCHER_RETREAT_DISTANCE;

    const t = THREE.MathUtils.clamp(watcherRetreatProgress, 0, 1);
    const eased = t * t * (3 - 2 * t);
    const recoil = Math.sin(t * Math.PI);

    // 위치 자체를 이동시키고, 상체와 머리를 뒤로 젖혀 후퇴 연출
    watcher.position.lerpVectors(
        watcherRetreatStart,
        watcherRetreatTarget,
        eased
    );

    watcher.rotation.z = -0.22 * recoil;
    watcherHead.rotation.x = -0.24 * recoil;
    watcherHead.rotation.z = Math.sin(t * Math.PI * 3) * 0.08;

    if (t >= 1) {
        watcherRetreating = false;
        watcherLightRepelled = true;
        watcher.rotation.z = 0;
        watcherHead.rotation.set(0, 0, 0);
    }
}

function updateWatcher(delta) {
    if (!gameStarted || jumpscareActive) return;

    // 교실 전체 조명이 켜져 있으면 WATCHER는 출현하지 않는다.
    if (!watcherActive) {
        if (!isReading && !classroomLightOn) {
            watcherSpawnTimer -= delta;

            if (watcherSpawnTimer <= 0) {
                spawnWatcher();
            }
        }

        return;
    }

    // 조명으로 후퇴 중이면 애니메이션이 끝날 때까지 이동한다.
    if (watcherRetreating) {
        updateWatcherRetreat(delta);
        return;
    }

    // 조명이 켜진 순간 한 번 후퇴하고, 켜져 있는 동안 접근하지 않는다.
    if (classroomLightOn) {
        if (!watcherLightRepelled) {
            beginWatcherRetreat();
            updateWatcherRetreat(delta);
        }

        watcherIsBeingWatched = false;
        return;
    }

    // 조명이 꺼지면 다시 접근할 수 있다.
    watcherLightRepelled = false;

    // 플레이어를 향해 이동
    const direction = new THREE.Vector3(
        camera.position.x - watcher.position.x,
        0,
        camera.position.z - watcher.position.z
    );

    // WATCHER 접근 중 발소리 재생
    if (
        watcherApproachAudioReady &&
        !watcherApproachAudio.isPlaying
    ) {
        watcherApproachAudio.play();
    }

    const distance = direction.length();

    if (distance > WATCHER_STOP_DISTANCE) {
        direction.normalize();
        watcher.position.addScaledVector(
            direction,
            WATCHER_SPEED * delta
        );
    } else {
        triggerWatcherJumpscare();
        return;
    }

    // 플레이어를 바라보도록 회전
    watcher.lookAt(
        camera.position.x,
        0,
        camera.position.z
    );

    // 머리의 미세한 움직임
    const time = performance.now() * 0.001;
    watcherHead.rotation.z = Math.sin(time * 1.3) * 0.08;
    watcherHead.rotation.x = Math.sin(time * 0.8) * 0.04;

    // 카메라 중앙에 WATCHER가 있는지 검사
    camera.updateMatrixWorld();
    watcherLookRaycaster.setFromCamera(
        watcherLookCenter,
        camera
    );

    const intersections = watcherLookRaycaster.intersectObject(
        watcher,
        true
    );

    watcherIsBeingWatched = intersections.length > 0;

    
}


// =====================================
// FNAF STYLE INPUT SYSTEM
// =====================================

renderer.domElement.style.touchAction = 'none';

// =====================================
// 손전등 조작 및 조준
// =====================================

const flashlightAim = new THREE.Vector2(0, 0);
const flashlightRaycaster = new THREE.Raycaster();

const flashlightStatus = document.getElementById('flashlight-status');

function updateFlashlight(on) {
    if (on && powerLevel <= 0) return;

    flashlightOn = on;
    flashlight.visible = on;

    flashlightStatus.textContent =
        on ? 'FLASHLIGHT : ON' : 'FLASHLIGHT : OFF';

    flashlightStatus.style.color =
        on ? '#aaa' : '#555';
}

function setClassroomLights(on) {
    if (on && powerLevel <= 0) return;

    classroomLightOn = on;
    classroomLights.forEach(light => {
        light.visible = classroomLightOn;
    });

    updateSystemControlUI();
}

function toggleClassroomLights() {
    if (!gameStarted || isReading) return;
    if (greedBlackoutActive) return;

    // 책 이벤트 중에는 교실 조명을 켜는 행동만 생존 수단으로 허용한다.
    if (bookEscapeActive) {
        if (!classroomLightOn) {
            if (powerLevel <= 0) return;
            setClassroomLights(true);
        }

        if (classroomLightOn) {
            completeBookEscape();
        }

        return;
    }

    if (jumpscareActive) return;
    if (!classroomLightOn && powerLevel <= 0) return;

    setClassroomLights(!classroomLightOn);
}

function toggleRunnerDoor(sideOverride = null) {
    if (!gameStarted || cameraMoving || isReading || jumpscareActive) return;
    if (powerLevel <= 0) return;

    const side = sideOverride ??
        (currentStation === 0 ? 'left' :
            currentStation === 1 ? 'right' : null);

    if (!side) return;

    const otherSide = side === 'left' ? 'right' : 'left';

    const door = runnerDoors[side];
    const otherDoor = runnerDoors[otherSide];

    // NIGHTMARE에서는 양쪽 문을 동시에 닫을 수 없다.
    if (
        ['nightmare', 'greed'].includes(selectedDifficulty) &&
        !door.targetClosed &&
        (otherDoor.targetClosed || otherDoor.progress > 0.02)
    ) {
        const messageElement = document.getElementById('message');

        if (messageElement) {
            messageElement.textContent = 'OTHER DOOR IS STILL CLOSED';
        }

        return;
    }

    door.targetClosed = !door.targetClosed;
    
    // 문 개폐 효과음 재생
    if (door.targetClosed) {
        doorSlamAudio.play();
    }

    updateSystemControlUI();
}

flashlightStatus.addEventListener('pointerdown', (event) => {
    event.stopPropagation();

    if (!gameStarted || isReading) return;

    updateFlashlight(!flashlightOn);
});

// 마우스 및 터치 조준
function updateFlashlightAim(event) {
    const rect = renderer.domElement.getBoundingClientRect();

    const x = THREE.MathUtils.clamp(
        (event.clientX - rect.left) / rect.width,
        0,
        1
    );

    const y = THREE.MathUtils.clamp(
        (event.clientY - rect.top) / rect.height,
        0,
        1
    );

    flashlightAim.set(
        x * 2 - 1,
        -(y * 2 - 1)
    );
}



window.addEventListener('pointermove', (event) => {
    if (!gameStarted || cameraMoving || jumpscareActive) return;

    if (!(event.target instanceof Element)) return;

    if (event.target.closest('#movement-controls')) return;
    if (event.target.closest('#hud')) return;

    updateFlashlightAim(event);
});

// =====================================
// 위치 이동 버튼
// =====================================

const moveLeftButton = document.getElementById('move-left');
const moveRightButton = document.getElementById('move-right');
const moveDeskButton = document.getElementById('move-desk');
const moveCenterButton = document.getElementById('move-center');

function bindMovementButton(button, stationIndex) {
    button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();

        if (!gameStarted || cameraMoving || isReading) return;

        changeStation(stationIndex);
    });
}

bindMovementButton(moveLeftButton, 0);
bindMovementButton(moveRightButton, 1);
bindMovementButton(moveDeskButton, 2);
bindMovementButton(moveCenterButton, 3);

// =====================================
// POWER SYSTEM CONTROLS
// =====================================

const systemControlPanel = document.createElement('div');
Object.assign(systemControlPanel.style, {
    position: 'fixed',
    top: '82px',
    right: '16px',
    zIndex: '1200',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    width: '160px'
});

function styleSystemButton(button) {
    Object.assign(button.style, {
        width: '100%',
        minHeight: '42px',
        padding: '9px 10px',
        color: '#eee',
        background: 'rgba(0, 0, 0, 0.82)',
        border: '1px solid rgba(220, 220, 220, 0.45)',
        fontSize: '11px',
        fontWeight: 'bold',
        letterSpacing: '1px',
        cursor: 'pointer',
        touchAction: 'manipulation'
    });
}

const doorControlButton = document.createElement('button');
styleSystemButton(doorControlButton);
doorControlButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleRunnerDoor();
});

const classroomLightButton = document.createElement('button');
styleSystemButton(classroomLightButton);
classroomLightButton.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleClassroomLights();
});

systemControlPanel.append(doorControlButton, classroomLightButton);
systemControlPanel.hidden = true;
document.body.appendChild(systemControlPanel);

function updateSystemControlUI() {
    const inDoorStation = currentStation === 0 || currentStation === 1;
    const side = currentStation === 0 ? 'left' : 'right';
    const door = runnerDoors[side];

    powerPanel.hidden = !gameStarted;
    systemControlPanel.hidden = !gameStarted;
    doorControlButton.hidden = !gameStarted || !inDoorStation;
    classroomLightButton.hidden = !gameStarted;

    if (inDoorStation) {
        doorControlButton.textContent =
            `${side.toUpperCase()} DOOR : ${door.targetClosed ? 'OPEN' : 'CLOSE'} [${side === 'left' ? 'Q' : 'E'}]`;
        doorControlButton.style.borderColor = door.targetClosed
            ? '#b58a55'
            : 'rgba(220, 220, 220, 0.45)';
    }

    classroomLightButton.textContent =
        `CLASS LIGHT : ${classroomLightOn ? 'ON' : 'OFF'} [L]`;
    classroomLightButton.style.borderColor = classroomLightOn
        ? '#e8d8a8'
        : 'rgba(220, 220, 220, 0.45)';

    const disabled = powerLevel <= 0;
    doorControlButton.disabled = disabled;
    classroomLightButton.disabled = disabled && !classroomLightOn;
    doorControlButton.style.opacity = disabled ? '0.45' : '1';
    classroomLightButton.style.opacity =
        disabled && !classroomLightOn ? '0.45' : '1';
}

updateSystemControlUI();


// =====================================
// MENU SYSTEM
// =====================================

const startScreen = document.getElementById('start-screen');
const startButton = document.getElementById('start-button');
// =====================================
// DIFFICULTY SELECT UI
// =====================================

const difficultyPanel = document.createElement('div');

Object.assign(difficultyPanel.style, {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '10px',
    margin: '20px auto',
    width: 'min(90%, 360px)',
    color: '#ddd',
    fontFamily: 'Arial, sans-serif'
});

const difficultyTitle = document.createElement('div');

difficultyTitle.textContent = 'SELECT DIFFICULTY';

Object.assign(difficultyTitle.style, {
    fontSize: '14px',
    letterSpacing: '3px',
    marginBottom: '5px'
});

difficultyPanel.appendChild(difficultyTitle);

const difficultyButtons = {};

for (const [key, settings] of Object.entries(DIFFICULTIES)) {
    const button = document.createElement('button');

    button.textContent = settings.name;

    Object.assign(button.style, {
        width: '100%',
        padding: '12px',
        background: key === 'normal'
            ? '#343434'
            : 'rgba(0,0,0,0.65)',
        color: '#ddd',
        border: key === 'normal'
            ? '1px solid #ddd'
            : '1px solid #555',
        fontSize: '14px',
        letterSpacing: '2px',
        cursor: 'pointer',
        transition: '0.2s'
    });

    button.addEventListener('click', () => {
        applyDifficulty(key);

        for (const [buttonKey, difficultyButton]
            of Object.entries(difficultyButtons)) {

            const selected = buttonKey === key;

            difficultyButton.style.background = selected
                ? '#343434'
                : 'rgba(0,0,0,0.65)';

            difficultyButton.style.border = selected
                ? '1px solid #ddd'
                : '1px solid #555';

            nightmareBgmStarted = false;
            nightmareTransitionPlayed = false;

            if (nightmareBgm.isPlaying) {
                nightmareBgm.stop();
            }

            difficultyButton.style.color = selected
                ? '#fff'
                : '#999';
        }
    });

    difficultyButtons[key] = button;
    difficultyPanel.appendChild(button);
}

startButton.parentElement.insertBefore(
    difficultyPanel,
    startButton
);

// 기본 난이도 NORMAL
applyDifficulty('normal');

const howToPlayScreen =
    document.getElementById('how-to-play-screen');

const howToPlayButton =
    document.getElementById('how-to-play-button');

const backToMenuButton =
    document.getElementById('back-to-menu-button');

// HOW TO PLAY 열기
howToPlayButton.addEventListener('click', () => {
    startScreen.style.display = 'none';
    howToPlayScreen.hidden = false;
});

// 메뉴로 돌아가기
backToMenuButton.addEventListener('click', () => {
    howToPlayScreen.hidden = true;
    startScreen.style.display = '';
});

// 게임 시작
startButton.addEventListener('click', async () => {
    // 선택한 난이도 적용
    applyDifficulty(selectedDifficulty);

    // 최초 적 등장 대기시간 적용
    runnerSpawnTimer =
        8 * enemyIntervalMultiplier;

    watcherSpawnTimer =
        45 * enemyIntervalMultiplier;

    gameStarted = true;
    updateSystemControlUI();

    scheduleRunningSound();

    await audioListener.context.resume();

    // NIGHTMARE는 게임 시작과 동시에 BGM 재생
    if (
        selectedDifficulty === 'nightmare' &&
        nightmareBgm.buffer &&
        !nightmareBgmStarted
    ) {
        nightmareBgmStarted = true;
        nightmareBgm.play();
    }

    startScreen.style.display = 'none';
    howToPlayScreen.hidden = true;

    document.getElementById('movement-controls')
        .style.visibility = 'visible';

    // GREED 전용 BGM
    if (
        selectedDifficulty === 'greed' &&
        greedBgm.buffer &&
        !greedBgm.isPlaying
    ) {
        greedBgm.play();
    }
});




// =====================================
// 창 크기 대응
// =====================================

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, GAME_RENDER_PIXEL_RATIO));
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);

    // OutlinePass는 낮은 해상도에서 계산해 GPU 부담을 줄인다.
    outlinePass.setSize(
        Math.max(1, Math.floor(window.innerWidth * OUTLINE_RENDER_SCALE)),
        Math.max(1, Math.floor(window.innerHeight * OUTLINE_RENDER_SCALE))
    );
});


/* =====================================
   RENDERING
===================================== */

const clock = new THREE.Clock();
let anxietyLogElapsed = 0;
const clockDisplayElement = document.getElementById('clock');
let lastClockDisplayText = clockDisplayElement?.textContent ?? '';

function animate() {
    requestAnimationFrame(animate);

    const delta = clock.getDelta();

    // GREED: 가짜 RUNNER 경고 화살표
    if (
        gameStarted &&
        !gameOver &&
        !gameCleared &&
        selectedDifficulty === 'greed' &&
        shiftElapsed >= 48
    ) {
        if (greedFakeArrowTimer > 0) {
            greedFakeArrowTimer -= delta;

            // 진짜 러너 경고가 나오면 가짜 타이머는 간섭하지 않는다.
            if (greedFakeArrowTimer <= 0 && !runnerWarningShown) {
                hideRunnerWarning();
            }
        } else {
            greedFakeArrowNext -= delta;

            if (greedFakeArrowNext <= 0) {
                const fakeSide = Math.random() < 0.5
                    ? 'left'
                    : 'right';

                // 실제 RUNNER 경고가 표시 중이면 가짜 경고 생략
                if (!runnerWarningShown) {
                    showRunnerWarning(fakeSide);
                    greedFakeArrowTimer = 0.7 + Math.random() * 0.5;
                }

                greedFakeArrowNext = 3 + Math.random() * 4;
            }
        }
    } else {
        greedFakeArrowTimer = 0;
        greedFakeArrowNext = 3 + Math.random() * 4;
    }

    // GREED 랜덤 정전 시스템
    if (
        gameStarted &&
        !gameOver &&
        !gameCleared &&
        selectedDifficulty === 'greed'
    ) {
        if (greedBlackoutActive) {
            greedBlackoutElapsed -= delta;

            if (greedBlackoutElapsed <= 0) {
                greedBlackoutActive = false;

                if (greedBlackoutRestore && powerLevel > 0) {
                    setClassroomLights(true);
                }

                greedBlackoutRestore = false;
                greedBlackoutNext = 30 + Math.random() * 30;
            }
        } else {
            greedBlackoutNext -= delta;

            if (greedBlackoutNext <= 0 && classroomLightOn) {
                greedBlackoutActive = true;
                greedBlackoutElapsed = 8 + Math.random() * 6;
                greedBlackoutRestore = true;

                setClassroomLights(false);

                console.warn('[GREED] CLASSROOM BLACKOUT!');
            }
        }
    }

    // NIGHTMARE 전용 강화 손전등
    if (selectedDifficulty === 'nightmare') {
        flashlight.intensity = 55;
        flashlight.distance = 70;
    } else {
        flashlight.intensity = 30;
        flashlight.distance = 45;
    }

    // 1초마다 현재 불안도 출력
    if (gameStarted && !gameOver && !gameCleared) {
        anxietyLogElapsed += delta;

        if (anxietyLogElapsed >= 1) {
            anxietyLogElapsed -= 1;

            console.log(
                `[ANXIETY] ${anxiety.toFixed(2)} / ${maxAnxiety}`
            );
        }
    }

    // 게임 시간 진행
    if (gameStarted && !gameOver && !gameCleared) {
        shiftElapsed += delta;

        const gameHour = Math.floor(shiftElapsed / 60);
        const displayHour = gameHour === 0 ? 12 : gameHour;

        const nextClockDisplayText = `${displayHour}:00 AM`;

        if (
            clockDisplayElement &&
            nextClockDisplayText !== lastClockDisplayText
        ) {
            clockDisplayElement.textContent = nextClockDisplayText;
            lastClockDisplayText = nextClockDisplayText;
        }

        if (
            ['nightmare', 'greed'].includes(selectedDifficulty)
                ? shiftElapsed >= 180
                : shiftElapsed >= SHIFT_DURATION
        ) {
            triggerGameClear();
        }

        
    }

    // =====================================
    // 불안도 및 QTE 관리
    // =====================================

    if (gameStarted) {

        if (isReading) {

            // 일정 시간 이상 책을 읽으면 첫 번째 경고음을 재생한다.
            if (!bookWarningTriggered) {
                bookReadElapsed += delta;

                const warningDelay = selectedDifficulty === 'greed'
                    ? 5
                    : BOOK_WARNING_DELAY;

                if (bookReadElapsed >= warningDelay) {
                    triggerBookWarning();   
                }
            } else {
                // 경고 후에도 책을 계속 읽으면 잠시 뒤 강제로 책을 닫는다.
                bookWarningElapsed += delta;

                if (bookWarningElapsed >= BOOK_WARNING_GRACE_PERIOD) {
                    closeBook();
                }
            }

            // 자동으로 책이 닫힌 경우에는 아래 QTE 처리를 진행하지 않는다.
            if (isReading) {
                // QTE 진행 여부와 관계없이 동일한 속도로 불안도 회복
                anxiety = Math.max(
                    0,
                    anxiety - BOOK_ANXIETY_RECOVERY_RATE * delta
                );

                // QTE는 GREED에서 비활성화
                if (selectedDifficulty !== 'greed') {
                    // QTE가 진행 중이 아닐 때만 다음 QTE 대기
                    if (!qteActive) {
                        qteNextTrigger -= delta;

                        if (qteNextTrigger <= 0) {
                            startSkillCheck();
                        }
                    }

                    // QTE 진행
                    if (isReading && qteActive) {
                        qteElapsed += delta;

                        const currentDuration = getCurrentQteDuration();

                        const progress = Math.min(
                            1,
                            qteElapsed / currentDuration
                        );

                        const rotations = selectedDifficulty === 'nightmare' ? 720 : 360;
                        const angle = progress * rotations;

                        qteNeedle.style.transform = `rotate(${angle}deg)`;

                        if (qteElapsed >= currentDuration) {
                            failSkillCheck();
                        }
                    }
                }
                else {
                    qteActive = false;
                    qteElapsed = 0;
                    qteOverlay.style.display = 'none';
                }

            } else if (
                selectedDifficulty !== 'nightmare' ||
                shiftElapsed >= 60
            ) {
                anxiety = Math.min(
                    maxAnxiety,
                    anxiety + anxietyIncreaseRate * delta
                );
            }
        }
    }

    // 불안도 최대치 도달 시 게임 오버
    if (
        gameStarted &&
        anxiety >= maxAnxiety &&
        !(
            selectedDifficulty === 'nightmare' &&
            shiftElapsed < 60
        )
    ) {
        triggerGameOver();
    }

    // 문 애니메이션과 전력 소비
    updateRunnerDoorAnimations(delta);

    if (gameStarted && !gameOver && !gameCleared) {
        updatePower(delta);
    }

    // 시스템 컨트롤 UI는 조작 상태가 바뀔 때만 갱신한다.

    // 복도 조명 업데이트
    updateCorridorLights(delta);

    const anxietyRatio = anxiety / maxAnxiety;
    anxietyPass.uniforms.anxiety.value = anxietyRatio;

    // GREED: 48초 이후 시야 오염
    if (
        gameStarted &&
        !gameOver &&
        !gameCleared &&
        selectedDifficulty === 'greed' &&
        shiftElapsed >= 48
    ) {
        greedVisionTime += delta;

        greedVisionPass.uniforms.time.value = greedVisionTime;
        greedVisionPass.uniforms.strength.value = 1.5;

        if (greedBlackoutTimer > 0) {
            greedBlackoutTimer -= delta;

            greedVisionPass.uniforms.blackout.value = 1.0;
        } else {
            greedVisionPass.uniforms.blackout.value = 0;

            greedNextBlackout -= delta;

            if (greedNextBlackout <= 0) {
                greedBlackoutTimer = 0.8 + Math.random() * 0.7;
                greedNextBlackout = 6 + Math.random() * 9;
            }
        }
    } else {
        greedVisionPass.uniforms.strength.value = 0;
        greedVisionPass.uniforms.blackout.value = 0;
    }

    // 적 AI 업데이트
    const nightmareSafePhase =
        selectedDifficulty === 'nightmare' &&
        shiftElapsed < 60;

    if (
        gameStarted &&
        !gameOver &&
        !gameCleared &&
        !nightmareSafePhase
    ) {
        if (!DEBUG_DISABLE_RUNNER) {
            updateRunner(delta);
        }

        updateWatcher(delta);
    }



    // 불안도가 거의 없을 때는 비용이 큰 OutlinePass를 비활성화한다.
    outlinePass.enabled = anxietyRatio > 0.01;
    outlinePass.edgeStrength = anxietyRatio * 3.5;
    outlinePass.edgeThickness = 2.0;

    // 카메라 이동
    if (cameraMoving) {
        transitionProgress += delta / 0.8;

        const t = THREE.MathUtils.clamp(
            transitionProgress,
            0,
            1
        );

        const smooth = t * t * (3 - 2 * t);

        camera.position.lerpVectors(
            transitionStart,
            transitionEnd,
            smooth
        );

        const currentYaw = lerpAngle(
            transitionStartRotation.y,
            transitionEndRotation.y,
            smooth
        );

        const currentPitch = THREE.MathUtils.lerp(
            transitionStartRotation.x,
            transitionEndRotation.x,
            smooth
        );

        const headDip = Math.sin(Math.PI * smooth) * 0.22;

        camera.rotation.set(
            currentPitch + headDip,
            currentYaw,
            0,
            'YXZ'
        );

        if (t >= 1) {
            cameraMoving = false;

            camera.position.copy(transitionEnd);
            camera.rotation.copy(transitionEndRotation);

            baseYaw = transitionEndRotation.y;
            basePitch = transitionEndRotation.x;

            yaw = 0;
            pitch = 0;
        }
    }



    // 손전등 조준 방향
    camera.updateMatrixWorld();

    flashlightRaycaster.setFromCamera(
        flashlightAim,
        camera
    );

    flashlight.position.copy(camera.position);

    flashlight.target.position
        .copy(camera.position)
        .addScaledVector(
              flashlightRaycaster.ray.direction,
            10
        );
    // 메뉴, 게임 오버, 점프스케어 오버레이가 화면을 덮을 때는
    // 뒤쪽 3D 장면을 렌더링하지 않아 GPU 부하를 줄인다.
    if (gameStarted && !gameOver && !gameCleared && !jumpscareActive) {
        composer.render();
    }

}

    







// =====================================
// KEYBOARD CONTROLS
// =====================================

window.addEventListener('keydown', (event) => {
    // 책 이벤트에서는 점프스케어 도중에도 L 키로 교실 조명을 켤 수 있다.
    if (bookEscapeActive && event.key.toLowerCase() === 'l') {
        event.preventDefault();
        if (!event.repeat) toggleClassroomLights();
        return;
    }

    if (!gameStarted || isReading || jumpscareActive) return;
    if (cameraMoving) return;

    // 방향키 기본 스크롤 방지
    if (event.key.startsWith('Arrow')) {
        event.preventDefault();
    }

    if (event.repeat) return;

    // 위치 이동
    switch (event.key.toLowerCase()) {
        case 'w':
            changeStation(3);
            return;

        case 'a':
            changeStation(0);
            return;

        case 's':
            changeStation(2);
            return;

        case 'd':
            changeStation(1);
            return;

        case 'f':
            updateFlashlight(!flashlightOn);
            return;

        case 'q':
            toggleRunnerDoor('left');
            return;

        case 'e':
            toggleRunnerDoor('right');
            return;

        case 'l':
            toggleClassroomLights();
            return;
    }

    // 방향키로 손전등 조준 보조
    const aimStep = 0.08;

    switch (event.key) {
        case 'ArrowLeft':
            flashlightAim.x = THREE.MathUtils.clamp(
                flashlightAim.x - aimStep, -1, 1
            );
            break;

        case 'ArrowRight':
            flashlightAim.x = THREE.MathUtils.clamp(
                flashlightAim.x + aimStep, -1, 1
            );
            break;

        case 'ArrowUp':
            flashlightAim.y = THREE.MathUtils.clamp(
                flashlightAim.y + aimStep, -1, 1
            );
            break;

        case 'ArrowDown':
            flashlightAim.y = THREE.MathUtils.clamp(
                flashlightAim.y - aimStep, -1, 1
            );
            break;
    }
});


// =====================================
// SKILL CHECK INPUT
// =====================================

window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space') return
    if (!qteActive) return;

    event.preventDefault();

    if (event.repeat) return;

    resolveSkillCheck();
});


// 게임 루프 최초 실행
animate();
