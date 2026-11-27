import { random, riverX, sampleStreet } from './city.js';

import { t } from './locale.js';

const movieCachePixels = 1800000;

function projectedX(x, y) { return x * .88 - y * .48; }
function projectedY(x, y) { return x * .36 + y * .66; }

function overlaps(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function boundsAt(x, y, left, top, right, bottom, scale) {
    return { left: x + left * scale, top: y + top * scale,
        right: x + right * scale, bottom: y + bottom * scale };
}
const roadFill = '#e3c392';
const palette = ['#6d895e', '#87a072', '#9fa56b', '#729482'];
const blockColors = ['#b0ba85', '#c3bb83', '#94ad81', '#a7b67f'];

function poly(c, points, fill, stroke, width = 1) {
    if (!points.length) return;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(); }
}
function line(c, points, color, width) {
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
}
function dot(c, x, y, r, color, border = null, width = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
    if (border) { c.strokeStyle = border; c.lineWidth = width; c.stroke(); }
}
function ellipse(c, x, y, rx, ry, color) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    c.fillStyle = color;
    c.fill();
}
function flame(c, x, y, scale, time, intensity = 1) {
    if (intensity <= .01) return;
    c.save();
    c.translate(x, y);
    c.scale(scale * intensity, scale * intensity);
    const flicker = 1.7 * Math.sin(time * 13);
    c.beginPath();
    c.moveTo(-11, 0);
    c.bezierCurveTo(-21, -11, -10, -20, -6, -20);
    c.quadraticCurveTo(-4, -15, 0, -18);
    c.bezierCurveTo(3, -23, 5 + flicker, -30, 0, -38);
    c.quadraticCurveTo(19 + flicker, -28, 17, -11);
    c.quadraticCurveTo(17, 2, -11, 0);
    c.fillStyle = '#e05c39';
    c.fill();
    c.strokeStyle = '#803d31';
    c.lineWidth = 2.3;
    c.stroke();
    c.beginPath();
    c.moveTo(-5, -1);
    c.quadraticCurveTo(-13, -8, 1, -23);
    c.quadraticCurveTo(2, -15, 8, -12);
    c.quadraticCurveTo(13, 0, -5, -1);
    c.fillStyle = '#ffd878';
    c.fill();
    c.restore();
}
function rectangularSite(x, y, w, d) {
    return [[x - w / 2, y - d / 2], [x + w / 2, y - d / 2], [x + w / 2, y + d / 2], [x - w / 2, y + d / 2]];
}
function districtDecoration(city) {
    const rng = random(city.seed ^ 0x32a970b1);
    const patches = [], strokes = [];
    for (let i = 0; i < 92; i++) {
        const x = -65 + rng() * 1090, y = -70 + rng() * 840;
        const radius = 19 + rng() * 86;
        patches.push({
            points: Array.from({ length: 9 }, (_, j) => {
                const r = radius * (.70 + rng() * .44), a = j / 9 * Math.PI * 2;
                return [x + Math.cos(a) * r, y + Math.sin(a) * r * .70];
            }),
            color: blockColors[i % blockColors.length],
        });
    }
    for (let i = 0; i < 190; i++) {
        const x = -80 + rng() * 1120, y = -80 + rng() * 880;
        if (Math.abs(x - riverX(y)) < 29) continue;
        strokes.push([x, y, 1.7 + rng() * 4.4]);
    }
    return { patches, strokes };
}

export function createPainter(canvas) {
    const c = canvas.getContext('2d', { alpha: false });
    let w = 1, h = 1, ratio = 1;
    let city = null, decoration, mapCamera, mapLayer, stationLabel;
    let movieCamera = null, movieLayers = null, scenery = [], fireBuilding;
    let vignette;

    function releaseMovieLayers() {
        if (!movieLayers) return;
        movieLayers.ground.width = movieLayers.city.width = 1;
        movieLayers = null;
    }

    function resize() {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        if (w === width && h === height && canvas.width > 1) return false;
        w = Math.max(1, width);
        h = Math.max(1, height);
        ratio = Math.min(1.6, window.devicePixelRatio || 1, Math.sqrt(1152000 / (w * h)));
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
        c.setTransform(ratio, 0, 0, ratio, 0, 0);
        mapLayer = null;
        releaseMovieLayers();
        vignette = null;
        return true;
    }
    function load(next) {
        city = next;
        decoration = districtDecoration(city);
        mapLayer = null;
        movieCamera = null;
        releaseMovieLayers();
        scenery = [
            ...city.blocks.map(item => ({ item, draw: model, order: projectedY(item.x, item.y) + item.depth * .32 })),
            ...city.trees.map(item => ({ item, draw: treeItem, order: projectedY(item.x, item.y) })),
        ].sort((a, b) => a.order - b.order);
        fireBuilding = city.blocks.find(item => item.special === 'fire');
    }
    function mapProjection() {
        const s = Math.min((w - 22) / 965, (h - 16) / 684);
        const x0 = (w - s * 960) / 2, y0 = (h - s * 700) / 2;
        return { s, xy: (x, y) => [x0 + x * s, y0 + y * s] };
    }
    function follow(target, dt) {
        if (!movieCamera) movieCamera = { x: target.x, y: target.y };
        const gain = 1 - Math.exp(-dt * 5.2);
        movieCamera.x += (target.x - movieCamera.x) * gain;
        movieCamera.y += (target.y - movieCamera.y) * gain;
        return movieCamera;
    }
    function bank(projection, width) {
        const left = [], right = [];
        for (let y = -950; y < 1660; y += 14) {
            const x = riverX(y);
            left.push(projection.xy(x - width, y));
            right.push(projection.xy(x + width, y));
        }
        return left.concat(right.reverse());
    }
    function background(c, projection, tilted, area = { left: 0, top: 0, width: w, height: h }) {
        const { xy, s } = projection;
        c.fillStyle = tilted ? '#a6ae7d' : '#a9b489';
        c.fillRect(area.left, area.top, area.width, area.height);
        for (const patch of decoration.patches) poly(c, patch.points.map(p => xy(...p)), patch.color);
        c.globalAlpha = .27;
        for (const [x, y, size] of decoration.strokes) {
            const a = xy(x, y), b = xy(x + size, y - size * .3);
            line(c, [a, b], '#6c7755', Math.max(.7, s));
        }
        c.globalAlpha = 1;
        poly(c, bank(projection, 25), '#c8bf91');
        poly(c, bank(projection, 20), '#86a9a8', '#547f82', Math.max(1, s * 2));
        for (let y = -410; y < 1200; y += 22) {
            const x = riverX(y) + Math.sin(y / 19) * 9;
            line(c, [xy(x - 4, y), xy(x + 4, y + 7), xy(x + 6, y + 10)], '#adc5b5', Math.max(.7, s));
        }
        for (const edge of city.edges) {
            const points = edge.points.map(p => xy(p.x, p.y));
            line(c, points, '#625a43', s * (tilted ? 15 : 17));
            if (edge.bridge) {
                const bridge = edge.points.filter(p => Math.abs(p.x - riverX(p.y)) < 25).map(p => xy(p.x, p.y));
                if (bridge.length > 1) line(c, bridge, '#735e48', s * 24);
            }
            line(c, points, edge.closed ? '#ac9877' : roadFill, s * 11);
            if (tilted && !edge.closed) {
                c.setLineDash([4 * s, 8 * s]);
                line(c, points, '#f1dab0', s * 1.4);
                c.setLineDash([]);
            }
            if (edge.closed) {
                const mid = sampleStreet(edge, .5), center = xy(mid.x, mid.y);
                const size = Math.max(6, 9 * s);
                if (!tilted) {
                    dot(c,...center,size,'#ad543e','#6c3e31',1.1);
                    line(c,[[center[0]-size*.51,center[1]],[center[0]+size*.51,center[1]]],'#ffebbd',Math.max(1.5,s*2.4));
                    continue;
                }
                c.save();
                c.translate(...center);
                c.rotate(.45);
                c.fillStyle = '#8a4937';
                c.fillRect(-size, -size * .4, size * 2, size * .8);
                c.fillStyle = '#f8dfaa';
                c.fillRect(-size * .70, -size * .12, size * 1.4, size * .24);
                c.restore();
            }
        }
    }
    function flatBlock(block, projection) {
        const { xy, s } = projection;
        const p = rectangularSite(block.x, block.y, block.width, block.depth);
        poly(c, p.map(([x, y]) => xy(x + 3, y + 4)), '#838868');
        poly(c, p.map(([x, y]) => xy(x, y)), block.roof, '#58503e', Math.max(.6, s * 1.6));
        line(c, [xy(block.x - block.width * .44, block.y), xy(block.x + block.width * .44, block.y)],
            '#dfaa7c', Math.max(.7, s * 1.15));
    }
    function treeItem(c, tree, projection, tilted) {
        const { xy, s } = projection;
        const x = tree.x, y = tree.y, r = tree.r;
        if (!tilted) {
            const p = xy(x, y);
            dot(c, ...p, r * s * .63, palette[tree.tone], '#6e8059', Math.max(.55, s));
            return;
        }
        const ground = xy(x, y), crown = xy(x, y, r * 1.4);
        ellipse(c, ground[0] + s * r * .33, ground[1], r * .9 * s, r * .32 * s, '#7b875f');
        line(c, [ground, xy(x, y, r * 1.25)], '#716048', r * .22 * s);
        ellipse(c, crown[0], crown[1], r * .83 * s, r * .98 * s, '#647853');
        ellipse(c, crown[0] - r * .18 * s, crown[1] - r * .16 * s, r * .66 * s, r * .77 * s, palette[tree.tone]);
        ellipse(c, crown[0] - r * .37 * s, crown[1] - r * .45 * s, r * .34 * s, r * .32 * s, '#a6ae73');
    }
    function model(c, box, projection) {
        const { xy, s } = projection;
        const ground = rectangularSite(box.x, box.y, box.width, box.depth);
        const base = ground.map(p => xy(...p));
        const top = ground.map(p => xy(...p, box.height));
        const leftPeak = xy(ground[0][0], box.y, box.height + box.depth * .34);
        const rightPeak = xy(ground[1][0], box.y, box.height + box.depth * .34);
        const outline = '#614d3c', wall = box.special === 'station' ? '#d6bda0' : '#d8bf96';
        poly(c, ground.map(([x,y]) => xy(x + 7, y + 7)), '#869068');
        poly(c, [base[1], base[2], top[2], top[1]], '#ad8c68', outline, 1.05 * s);
        poly(c, [base[3], base[2], top[2], top[3]], wall, outline, 1.05 * s);
        poly(c, [top[1], rightPeak, top[2]], '#c5a480', outline, 1.05 * s);
        poly(c, [top[0], top[1], rightPeak, leftPeak], '#daa983', outline, 1.05 * s);
        poly(c, [top[3], top[2], rightPeak, leftPeak], box.roof, outline, 1.35 * s);
        for (const t of [.30, .67]) {
            const across = box.x - box.width * .5 + box.width * t;
            const outer = box.y + box.depth * .51;
            const sz = box.width * (box.special === 'station' ? .19 : .12);
            const z = box.special === 'station' ? 0 : box.height * .44;
            poly(c, [xy(across - sz,outer,z), xy(across + sz,outer,z), xy(across + sz,outer,z + box.height * .35),
                xy(across - sz,outer,z + box.height * .35)], box.special === 'station' ? '#994d47' : '#78918a', outline, .85 * s);
        }
        if (box.special === 'station') {
            const flag = xy(box.x, box.y, box.height + box.depth * .35);
            line(c, [flag, [flag[0], flag[1] - 15 * s]], '#534439', 1.7 * s);
            poly(c, [[flag[0], flag[1] - 15*s], [flag[0] + 14*s, flag[1] - 12*s], [flag[0], flag[1] - 8*s]], '#bd5d51');
        }
    }

    function paintMap() {
        if (!mapLayer || stationLabel !== t('B')) {
            stationLabel = t('B');
            mapCamera = mapProjection();
            const savedCanvas = document.createElement('canvas');
            savedCanvas.width = canvas.width;
            savedCanvas.height = canvas.height;
            background(c, mapCamera, false);
            city.trees.forEach(item => treeItem(c, item, mapCamera, false));
            city.blocks.forEach(item => flatBlock(item, mapCamera));
            const {xy,s}=mapCamera;
            for (const node of city.nodes) {
                const [x,y]=xy(node.x,node.y);
                dot(c,x,y,Math.max(2.5,s*4.5),'#f4e4b3','#6c6247',Math.max(.75,s*1.33));
            }
            const start=city.nodes[city.station], fire=city.nodes[city.fire];
            const [sx,sy]=xy(start.x,start.y), [fx,fy]=xy(fire.x,fire.y);
            const size=Math.max(9,15*s);
            dot(c,sx,sy,size,'#417365','#fff1c4',2);
            c.font=`900 ${Math.max(11,16*s)}px system-ui`;
            c.textAlign='center'; c.textBaseline='middle';
            c.fillStyle='#fff1c4'; c.fillText(stationLabel,sx,sy+1);
            dot(c,fx,fy,size,'#f4cc84','#9f4d39',2);
            flame(c,fx,fy+5,Math.max(.35,s*.64),0,.85);
            const saved=savedCanvas.getContext('2d');
            saved.drawImage(canvas,0,0);
            mapLayer=savedCanvas;
        }
        c.drawImage(mapLayer,0,0,w,h);
    }

    function truck(position, heading, project, time) {
        const { xy, s } = project;
        const point = (along, side, height = 0) =>
            xy(position.x + along * Math.cos(heading) - side * Math.sin(heading),
               position.y + along * Math.sin(heading) + side * Math.cos(heading), height);
        const body = (length, width, height, z, colors, offset = 0) => {
            const at = (x, y, h) => point(x + offset, y, h + z);
            const a = at(-length/2,-width/2,0), b = at(length/2,-width/2,0);
            const d = at(-length/2,width/2,0), e = at(length/2,width/2,0);
            const p = at(-length/2,-width/2,height), q = at(length/2,-width/2,height);
            const r = at(-length/2,width/2,height), t = at(length/2,width/2,height);
            poly(c, [a, b, q, p], colors[0], '#61413a', 1.15*s);
            poly(c, [d, e, t, r], colors[0], '#61413a', 1.15*s);
            poly(c, [b, e, t, q], colors[1], '#61413a', 1.15*s);
            poly(c, [p, q, t, r], colors[2], '#61413a', 1.15*s);
        };
        const ground = point(0,0);
        ellipse(c, ground[0]+s*2, ground[1]+s*2, 17*s, 7*s, '#696f52');
        for (const a of [-9, 8]) for (const side of [-6.6,6.6]) {
            const p = point(a,side,3.65);
            dot(c,...p,3.65*s,'#463d32','#312f28',s);
            dot(c,...p,1.35*s,'#c4a98e');
        }
        body(27,13,5,3,['#9a4844','#d6634d','#cf634f']);
        body(12,12,7,7,['#ab4a46','#de755c','#ed8964'],6.7);
        body(13,10,5,7,['#96554a','#b97364','#e3ba91'],-6.8);
        const front = [point(12.8,-5,10.1),point(12.8,5,10.1),point(12.8,5,13.6),point(12.8,-5,13.6)];
        poly(c, front, '#385e64', '#dec291', s);
        for (const d of [-3,3]) dot(c,...point(5.3,d,15.4),2.2*s,Math.sin(time * 15 + d) > 0 ? '#c9f0e1' : '#538c9a','#4a6470',.7*s);
        for (const d of [-2.8,2.8]) line(c,[point(-12,d,12.45),point(-2,d,12.45)],'#f2e4bc',s * 1.35);
        for (const a of [-11,-8,-5,-2]) line(c,[point(a,-2.8,12.5),point(a,2.8,12.5)],'#e9d6b3',s);
    }

    function people(scene, projection) {
        const { building, success, effect } = scene;
        const { xy, s } = projection;
        if (effect < .1) return;
        for (let i = 0; i < 6; i++) {
            const x = building.x + (i - 2.5) * 7;
            const y = building.y + building.depth / 2 + 10 + i % 2 * 7;
            const hop = success ? Math.abs(Math.sin(effect * 5.3 + i * .78)) * 4 : 0;
            const [px, py] = xy(x, y, hop);
            const shirt = ['#b66051','#587974','#9a7655','#d7a15e','#718467','#987a91'][i];
            ellipse(c, px + s, py + s * 1.4, 3.8*s, 1.8*s, '#777c58');
            line(c, [[px - 1.7*s,py], [px-s,py-4*s], [px+s,py-4*s], [px+1.7*s,py]], '#594739', 1.05*s);
            line(c, [[px,py-4*s],[px,py-8*s]], shirt, 4*s);
            line(c, [[px-4*s,py-(success?12:4)*s],[px,py-7*s],[px+4*s,py-(success?12:5)*s]], '#835744', s);
            dot(c,px,py-10.2*s,2.5*s,['#ddaa83','#ad7659','#dd9d74'][i%3],'#604739',.75*s);
            line(c, [[px-1.25*s,py-(success?10.15:9.6)*s],
                [px,py-(success?9.4:10.3)*s], [px+1.15*s,py-(success?10.15:9.6)*s]], '#694737', .7*s);
            if (!success) dot(c, px + Math.sin(i) * 3*s, py - (12 + ((effect * 11 + i * 4) % 10))*s, 1.2*s, '#6ea7af');
        }
    }
    function action(scene, projection, time) {
        if (scene.stage !== 'water' && scene.stage !== 'result') return;
        const { xy, s } = projection;
        const target = scene.building;
        if (scene.stage === 'water') {
            const a = xy(scene.position.x,scene.position.y,14);
            const b = xy(target.x,target.y,target.height * .69);
            const progress = Math.min(1, scene.effect * 2.4);
            const curve = t => [
                a[0] + (b[0] - a[0]) * t,
                a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * s * 25,
            ];
            line(c, Array.from({length:22}, (_,i)=>curve(i/21 * progress)), '#e4f3de', s * 3.3);
            line(c, Array.from({length:22}, (_,i)=>curve(i/21 * progress)), '#80bec0', s * 1.6);
            for (let i=0; i<18; i++) {
                const t = (time * 1.7 + i / 18) % 1;
                if (t > progress) continue;
                const p = curve(t);
                dot(c, p[0] + Math.sin(i * 2.7 + time * 8)*s*2, p[1] + Math.cos(i * 3.1 + time*8)*s*3, s*1.25, '#cce9dc');
            }
            if (progress > .95) {
                for (let i=0; i<10; i++) {
                    const t = ((time * 4 + (i % 5) * .17) % 1);
                    dot(c,b[0]+Math.sin(i*2.4)*s*14*t,b[1] - s*8*t+s*12*t*t,Math.max(.5,s*(2-t)),'#b5ded5');
                }
            }
        } else {
            people(scene, projection);
            if (scene.success) {
                const [fx, fy] = xy(target.x,target.y,target.height + 15);
                for (let i=0; i<20; i++) {
                    const t = Math.min(1.3, scene.effect*.52 + (i % 5) * .052);
                    const x = fx + Math.sin(i * 2.399) * 31 * s * t;
                    const y = fy + (Math.cos(i * 2.399) * 20 * t + t*t * 13 - t*32) * s;
                    c.fillStyle = ['#f5d678','#f5edd0','#d68a70','#9cd1bb'][i%4];
                    c.fillRect(x,y,3.5*s,2.5*s);
                }
            }
        }
    }

    function bakeMovie() {
        const s = Math.max(.52, Math.min(w / 420, h / 267));
        const projection = { s, xy: (x, y, z = 0) => [
            projectedX(x, y) * s, (projectedY(x, y) - z * .86) * s,
        ] };

        // Camera targets are street positions, or a junction/building midpoint.
        // Pad their projected bounds by a viewport so every pan is a bitmap crop.
        const centers = city.nodes.flatMap(node => [
            projection.xy(node.x, node.y),
            projection.xy((node.x + node.building.x) / 2, (node.y + node.building.y) / 2),
        ]);
        const xs = centers.map(point => point[0]), ys = centers.map(point => point[1]);
        const left = Math.floor(Math.min(...xs) - w * .5) - 2;
        const top = Math.floor(Math.min(...ys) - h * .52) - 2;
        const width = Math.ceil(Math.max(...xs) + w * .5) + 2 - left;
        const height = Math.ceil(Math.max(...ys) + h * .48) + 2 - top;
        const density = Math.min(ratio, Math.sqrt(movieCachePixels / (width * height)), 3072 / Math.max(width, height));
        const makeLayer = () => {
            const layer = document.createElement('canvas');
            layer.width = Math.ceil(width * density);
            layer.height = Math.ceil(height * density);
            return layer;
        };

        const ground = makeLayer(), cityLayer = makeLayer();
        const groundContext = ground.getContext('2d', { alpha: false });
        const cityContext = cityLayer.getContext('2d', { alpha: false });
        groundContext.setTransform(density, 0, 0, density, -left * density, -top * density);
        groundContext.lineCap = groundContext.lineJoin = 'round';
        background(groundContext, projection, true, { left, top, width, height });
        cityContext.drawImage(ground, 0, 0);
        cityContext.setTransform(density, 0, 0, density, -left * density, -top * density);
        cityContext.lineCap = cityContext.lineJoin = 'round';
        for (const entry of scenery) {
            const [x, y] = projection.xy(entry.item.x, entry.item.y);
            // Includes the tallest roof and station flag, and the tree shadows.
            entry.bounds = boundsAt(x, y, -26, -56, 35, 29, s);
            entry.draw(cityContext, entry.item, projection, true);
        }

        movieLayers = { ground, city: cityLayer, left, top, density, projection };
        vignette = c.createRadialGradient(w*.5,h*.47,Math.min(w,h)*.23,w*.5,h*.47,Math.max(w,h)*.68);
        vignette.addColorStop(0,'#33292800');
        vignette.addColorStop(1,'#33292854');
    }

    function copyMovieLayer(layer, area) {
        const { left, top, density } = movieLayers;
        const width = area.right - area.left, height = area.bottom - area.top;
        c.drawImage(layer, (area.left - left) * density, (area.top - top) * density,
            width * density, height * density, area.left, area.top, width, height);
    }

    function roofFire(x, y, s, time, power) {
        for (let i = 0; i < 5; i++) {
            const a = (time*.7 + i / 5) % 1;
            c.globalAlpha = (1-a)*.45*power;
            ellipse(c,x+(a*17+Math.sin(time+i)*4)*s,y-(a*39+8)*s,(4+a*8)*s,(4+a*5)*s,'#675e4b');
        }
        c.globalAlpha=1;
        flame(c,x,y,s*.81,time,power);
        flame(c,x+8*s,y+2*s,s*.49,time+.21,power);
    }

    function paintMovie(scene, time, dt) {
        if (!movieLayers) bakeMovie();
        const { projection, city: cityLayer, ground } = movieLayers;
        const { xy, s } = projection;
        const camera = follow(scene.camera || scene.position, dt);
        const [cx, cy] = xy(camera.x, camera.y);
        const view = { left: cx - w * .5, top: cy - h * .52, right: cx + w * .5, bottom: cy + h * .48 };
        const { position } = scene;
        const [tx, ty] = xy(position.x, position.y);
        const [fx, fy] = xy(fireBuilding.x, fireBuilding.y, fireBuilding.height + 5);
        const power = scene.success && scene.stage === 'result' ? 0 :
            scene.success && scene.stage === 'water' ? Math.max(0, 1 - Math.max(0,scene.effect-.42)/1.35) : 1;
        const actors = [
            { bounds: boundsAt(tx, ty, -24, -27, 24, 12, s), order: projectedY(position.x, position.y) + 4,
                draw: () => truck(position, position.heading, projection, time) },
            { bounds: boundsAt(fx, fy, -22, -58, 36, 6, s),
                order: projectedY(fireBuilding.x, fireBuilding.y) + fireBuilding.depth * .32,
                draw: () => roofFire(fx, fy, s, time, power) },
        ].filter((actor, i) => (i === 0 || power > 0) && overlaps(actor.bounds, view))
            .sort((a, b) => a.order - b.order);

        c.save();
        c.translate(-view.left, -view.top);
        copyMovieLayer(cityLayer, view);

        // Restore only the animated footprints, then replay nearby objects in
        // depth order so a house or tree still hides the truck and roof fire.
        if (actors.length) {
            const damage = actors.map(({ bounds }) => ({
                left: Math.max(view.left, bounds.left), top: Math.max(view.top, bounds.top),
                right: Math.min(view.right, bounds.right), bottom: Math.min(view.bottom, bounds.bottom),
            }));
            c.save();
            c.beginPath();
            for (const area of damage) c.rect(area.left, area.top, area.right-area.left, area.bottom-area.top);
            c.clip();
            for (const area of damage) copyMovieLayer(ground, area);
            let index = 0;
            for (const entry of scenery) {
                while (index < actors.length && actors[index].order < entry.order) actors[index++].draw();
                if (damage.some(area => overlaps(entry.bounds, area))) entry.draw(c, entry.item, projection, true);
            }
            while (index < actors.length) actors[index++].draw();
            c.restore();
        }
        action(scene, projection, time);
        c.restore();
        c.fillStyle = vignette;
        c.fillRect(0, 0, w, h);
    }

    return {
        load,
        draw(state, dt) {
            resize();
            c.lineJoin = 'round'; c.lineCap = 'round';
            if (state.movie) paintMovie(state.movie, state.time, dt);
            else { movieCamera = null; paintMap(); }
        },

    };
}
