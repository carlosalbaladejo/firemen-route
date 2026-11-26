const motifs = {
    add: [[410, .00, .09, .12], [632, .075, .13, .10]],
    undo: [[365, 0, .08, .09], [246, .05, .11, .08]],
    run: [[294, 0, .08, .08], [440, .08, .18, .09]],
    success: [[523, 0, .18, .10], [659, .12, .18, .10], [784, .24, .18, .10], [1046, .36, .42, .11], [523, .36, .35, .07]],
    failure: [[410, 0, .18, .11], [343, .15, .17, .10], [256, .31, .29, .12]],
};

export function audio() {
    let ctx, current, lastCue;
    function unlock() {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return Promise.resolve(false);
        try {
            if (!ctx) ctx = new Audio();
            if (ctx.state === 'running') return Promise.resolve(true);
            return ctx.resume().then(() => ctx.state === 'running', () => false);
        } catch { return Promise.resolve(false); }
    }
    function play(cue) {
        if (ctx?.state !== 'running') return false;
        lastCue = cue;
        const start = ctx.currentTime;
        for (const [pitch, delay, duration, gain] of motifs[cue]) {
            const wave = ctx.createOscillator(), amp = ctx.createGain();
            wave.type = cue === 'failure' ? 'sine' : 'triangle';
            const t = start + delay;
            wave.frequency.setValueAtTime(pitch, t);
            amp.gain.setValueAtTime(.0001,t);
            amp.gain.exponentialRampToValueAtTime(gain,t+.019);
            amp.gain.exponentialRampToValueAtTime(.0001,t+duration);
            wave.connect(amp).connect(ctx.destination);
            wave.start(t);
            wave.stop(t+duration+.01);
            wave.addEventListener('ended', () => { wave.disconnect(); amp.disconnect(); }, { once:true });
        }
        return true;
    }
    function stop() {
        if (!current || !ctx) return;
        const sound = current;
        const t = ctx.currentTime;
        sound.amp.gain.cancelScheduledValues(t);
        sound.amp.gain.setTargetAtTime(.0001, t, .045);
        for (const source of sound.sources) source.stop(t+.16);
        current = null;
    }
    function loop(stage) {
        if (current?.stage === stage) return;
        stop();
        if (ctx?.state !== 'running') return;
        const amp = ctx.createGain(), t = ctx.currentTime;
        amp.gain.setValueAtTime(.0001,t);
        amp.gain.setTargetAtTime(stage === 'water' ? .16 : .058,t,.13);
        amp.connect(ctx.destination);
        let sources;
        if (stage === 'water') {
            const size = ctx.sampleRate;
            const buffer = ctx.createBuffer(1,size,ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i=0;i<size;i++) data[i] = Math.random()*2-1;
            const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
            noise.buffer=buffer; noise.loop=true;
            filter.type='bandpass'; filter.frequency.value=980; filter.Q.value=.65;
            noise.connect(filter).connect(amp);
            noise.start();
            sources=[noise];
        } else {
            const siren=ctx.createOscillator(), lfo=ctx.createOscillator(), depth=ctx.createGain();
            siren.type='triangle'; siren.frequency.value=535;
            lfo.frequency.value=.77; depth.gain.value=145;
            lfo.connect(depth).connect(siren.frequency);
            siren.connect(amp);
            siren.start(); lfo.start();
            sources=[siren,lfo];
        }
        for (const source of sources) source.addEventListener('ended', () => source.disconnect(), { once:true });
        sources[0].addEventListener('ended', () => amp.disconnect(), { once:true });
        current={stage,amp,sources};
    }
    return { unlock, play, loop, stop, get active() { return ctx?.state === 'running'; }, get lastCue() { return lastCue; } };
}
