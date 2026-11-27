import { levels, makeCity, compile } from './city.js';
import { createPainter } from './render.js?v=replay-1';
import { begin, advance } from './simulation.js';
import { audio } from './audio.js';

import { t, languageOption, toggleLanguage, localizedHTML } from './locale.js';

const element = id => document.getElementById(id);
const ui = Object.fromEntries(['game','city','mission-count','scene-label','commands','program-queue',
    'undo','run','sound-button','modal','result','curtain'].map(id => [id,element(id)]));
const keys = new Map([
    ['ArrowUp','up'], ['ArrowDown','down'], ['ArrowLeft','left'], ['ArrowRight','right'],
    ['KeyX','add'], ['Enter','add'], ['NumpadEnter','add'], ['Space','add'],
    ['KeyZ','undo'], ['Backspace','undo'], ['KeyC','run'], ['KeyR','run'],
    ['Escape','pause'], ['KeyP','pause'], ['KeyV','menu'], ['ShiftRight','menu'],
]);
const pad = new Map([[0,'add'],[2,'undo'],[3,'run'],[8,'menu'],[9,'pause'],[12,'up'],[13,'down'],[14,'left'],[15,'right']]);
const allowed = new Set(pad.values());
const arrows = {up:'↑',down:'↓',left:'←',right:'→'};
const directionNames = {up:'Arriba',down:'Abajo',left:'Izquierda',right:'Derecha'};
const stepLimit = 32;
const painter = createPainter(ui.city);
const sound = audio();
const keyboard = new Set();
let gamepad = new Set(), host = null, held = new Set();
let city, instructions = [];
let movie = null, time = 0, modal = false, menuSelection = 0, phase = 'plan';
let lastStamp = 0, dirty = true, pending = '', lineFocus = -1;
let audioAttempted = false;

function newSeed() { return Math.floor(Math.random() * 0x100000000); }
function loadSave() {
    try {
        const saved = JSON.parse(localStorage.getItem('fire-route.mission'));
        if (Number.isInteger(saved?.level) && saved.level >= 0 && saved.level < levels.length && Number.isInteger(saved.seed)) return saved;
    } catch {}
    return { level:0, seed:newSeed() };
}
function mission(level, seed) {
    city = makeCity(level, seed);
    try { localStorage.setItem('fire-route.mission', JSON.stringify({ level, seed })); } catch {}
    painter.load(city);
    instructions = [];
    ui['mission-count'].textContent = `${level+1} / ${levels.length}`;
    resetPlan();
}
function resetPlan() {
    sound.stop();
    movie = null;
    pending = '';
    time = 0;
    setPhase('plan');
    renderPlan();
}
function renderPlan() {
    ui.commands.innerHTML = instructions.map(move =>
        `<li aria-label="${t(directionNames[move])}">${arrows[move]}</li>`).join('');
    ui.undo.disabled = instructions.length === 0;
    ui.run.disabled = instructions.length === 0;
    ui['program-queue'].dataset.full = String(instructions.length >= stepLimit);
    ui['program-queue'].scrollTop = ui['program-queue'].scrollHeight;
    ui['program-queue'].scrollLeft = ui['program-queue'].scrollWidth;
}
function activateAudio(explicit = false) {
    if (sound.active || (audioAttempted && !explicit)) return;
    audioAttempted = true;
    sound.unlock().then(active => {
        if (!active) return;
        ui['sound-button'].hidden = true;
        if (!modal && (phase === 'drive' || phase === 'water')) sound.loop(phase);
        if (pending) sound.play(pending);
        pending = '';
    });
}
function play(cue) {
    if (!sound.play(cue) && (cue==='success' || cue==='failure')) pending = cue;
}

function setPhase(next) {
    phase = next;
    ui.game.dataset.screen = next;
    ui.city.setAttribute('aria-label', t(next === 'plan' ? 'Plano de la ciudad' : 'Simulación de la ruta de bomberos'));
    ui['scene-label'].textContent = {plan:'',drive:'▶',water:'',result:''}[next];
    ui['scene-label'].hidden = next !== 'drive';
    ui.result.hidden = next !== 'result';
    if (next !== 'result') ui.result.textContent = '';
    dirty = true;
}
function startMovie() {
    if (!instructions.length) return;
    movie = begin(city, compile(city,instructions));
    lineFocus = -1;
    setPhase('drive');
    ui.curtain.hidden = false;
    ui.curtain.classList.remove('flash');
    void ui.curtain.offsetWidth;
    ui.curtain.classList.add('flash');
    play('run');
}
ui.curtain.addEventListener('animationend', () => { ui.curtain.hidden = true; });
function renderResult() {
    const {success} = movie;
    const last = city.level === levels.length - 1;
    ui.result.dataset.success = success ? 'yes' : 'no';
    ui.result.innerHTML = localizedHTML(`<h2>${success ? '¡Apagado!' : '¡Uy!'}</h2>
        <div class="card-buttons"><button class="selected" data-choice="${success ? 'next' : 'review'}"><kbd>×</kbd> ${success ? (last ? 'Volver a empezar' : 'Siguiente') : 'Reintentar'}</button></div>`);
}
function renderSettings() {
    ui.modal.innerHTML = localizedHTML(`<div class="card"><h2>Configuración</h2><div class="card-buttons">
        <button data-choice="resume">Seguir</button><button data-choice="language">${languageOption()}</button>
        <button data-choice="review">Volver al plano</button><button data-choice="reroll">Nuevo mapa</button>
    </div></div>`);
    ui.modal.querySelectorAll('button')[menuSelection].classList.add('selected');
}
function changeModal(open) {
    modal = open;
    ui.modal.hidden = !open;
    if (open) {
        sound.stop();
        menuSelection = 0;
        renderSettings();
    } else {
        ui.modal.textContent = '';
        if (phase === 'water' || phase === 'drive') sound.loop(phase);
    }
    dirty = true;
}
function chooseMenu(choice) {
    if (choice === 'language') {
        const focus = ui.modal.contains(document.activeElement);
        toggleLanguage();
        dirty = true;
        ui.city.setAttribute('aria-label', t(phase === 'plan' ? 'Plano de la ciudad' : 'Simulación de la ruta de bomberos'));
        Array.from(ui.commands.children).forEach((line, i) => line.setAttribute('aria-label', t(directionNames[instructions[i]])));
        if (phase === 'result') renderResult();
        renderSettings();
        if (focus) ui.modal.querySelector('[data-choice="language"]').focus();
        return;
    }
    if (choice === 'resume') { changeModal(false); return; }
    if (modal) changeModal(false);
    if (choice === 'review') resetPlan();
    else if (choice === 'reroll') mission(city.level,newSeed());
    else if (choice === 'next') mission((city.level+1)%levels.length,newSeed());
}
function press(action) {
    if (action === 'pause' || action === 'menu') { changeModal(!modal); return; }
    if (modal) {
        const buttons = Array.from(ui.modal.querySelectorAll('button'));
        if (action === 'undo') changeModal(false);
        else if (action === 'add') chooseMenu(buttons[menuSelection].dataset.choice);
        else if (action in arrows) {
            const sign = action === 'left' || action === 'up' ? -1 : 1;
            menuSelection = (menuSelection+sign+buttons.length)%buttons.length;
            buttons.forEach((button,i)=>button.classList.toggle('selected',i===menuSelection));
        }
        return;
    }
    if (phase === 'result') {
        if (action === 'add') chooseMenu(movie.success ? 'next' : 'review');
        if (action === 'undo') chooseMenu('review');
        return;
    }
    if (phase !== 'plan') return;
    if (action in arrows && instructions.length < stepLimit) {
        instructions.push(action);
        renderPlan();
        play('add');
    } else if (action === 'undo' && instructions.length) {
        instructions.pop();
        renderPlan();
        play('undo');
    } else if (action === 'run') startMovie();
}

function sync() {
    const next = new Set([...keyboard, ...(host ?? gamepad)]);
    const previous = held;
    held = next;
    for (const action of held) if (!previous.has(action)) press(action);
}
function keysUp() {
    keyboard.clear();
    gamepad.clear();
    host?.clear();
    held.clear();
}
function pollPad() {
    if (host !== null || !document.hasFocus()) return;
    const device = Array.from(navigator.getGamepads?.() || []).find(p=>p?.mapping==='standard');
    gamepad = new Set();
    if (device) for (const [index,action] of pad) {
        if (device.buttons[index]?.pressed) gamepad.add(action);
    }
    if (gamepad.size) activateAudio();
    sync();
}
window.addEventListener('message', ({data,source})=>{
    if (typeof data!=='string' || (source && source!==window && source!==window.parent)) return;
    let message;
    try { message=JSON.parse(data); } catch { return; }
    if (message?.type!=='tv-game-input' || message.version!==1 || !Array.isArray(message.pressed)) return;
    if (host===null) {
        keyboard.clear();
        gamepad.clear();
        ui.game.classList.add('hosted');
        dirty=true;
    }
    host=new Set(message.pressed.filter(action=>allowed.has(action)));
    if (host.size) activateAudio();
    sync();
});
window.addEventListener('keydown',event=>{
    const action=keys.get(event.code);
    if (!action || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target?.localName === 'button' && ['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    if (event.repeat || host!==null) return;
    activateAudio(true);
    keyboard.add(action);
    sync();
});
window.addEventListener('keyup',event=>{
    if (keys.has(event.code)) { keyboard.delete(keys.get(event.code)); sync(); }
});
window.addEventListener('blur',keysUp);
window.addEventListener('resize',()=>{dirty=true;});
document.addEventListener('visibilitychange',()=>{
    dirty=true;
    lastStamp=0;
    if (!document.hidden) return;
    keysUp();
    if (phase==='drive' || phase==='water') changeModal(true);
});
ui.game.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button || button.disabled) return;
    activateAudio(true);
    if (button.dataset.control) press(button.dataset.control);
    if (button.dataset.choice) chooseMenu(button.dataset.choice);
});
function highlightStep() {
    const index=movie.index;
    if (lineFocus === index && movie.stage === 'drive') return;
    const lines=Array.from(ui.commands.children);
    if (movie.blockedAt !== null && movie.stage !== 'drive') {
        lines[movie.blockedAt]?.classList.add('blocked');
        lines[movie.blockedAt]?.classList.remove('current');
    }
    if (lineFocus===index) return;
    lineFocus=index;
    lines.forEach((line,i)=>{
        line.classList.toggle('current',i===index && movie.stage==='drive');
        line.classList.toggle('done',i<index);
    });
    const current=lines[index];
    if (current) {
        ui['program-queue'].scrollTop = current.offsetTop - 2;
        ui['program-queue'].scrollLeft = current.offsetLeft - 2;
    }
}
function frame(stamp) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const dt=lastStamp ? Math.min(.06,(stamp-lastStamp)/1000) : 0;
    lastStamp=stamp;
    pollPad();
    if (movie && !modal && (phase !== 'result' || movie.effect < 4.5)) {
        time+=dt;
        const cue=advance(movie,dt);
        if (cue==='water') {
            highlightStep();
            setPhase('water');
            sound.loop('water');
        } else if (cue==='success' || cue==='failure') {
            sound.stop();
            setPhase('result');
            renderResult();
            play(cue);
        } else if (phase==='drive') {
            highlightStep();
            if (movie.leadIn<=0) sound.loop('drive');
        }
        dirty=true;
    }
    if (dirty) {
        painter.draw({movie,time}, modal ? 0 : dt);
        dirty=false;
    }
}
const saved=loadSave();
mission(saved.level,saved.seed);
ui.game.dataset.ready='true';
requestAnimationFrame(frame);
