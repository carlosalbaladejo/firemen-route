const TAU = Math.PI * 2;
export const levels = [
    { splits: 5, distance: 3, closures: 0 },
    { splits: 7, distance: 4, closures: 0 },
    { splits: 9, distance: 5, closures: 1 },
    { splits: 12, distance: 6, closures: 2 },
    { splits: 15, distance: 7, closures: 3 },
    { splits: 19, distance: 8, closures: 4 },
];
export function random(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) | 0;
        let n = Math.imul(state ^ state >>> 15, 1 | state);
        n = n + Math.imul(n ^ n >>> 7, 61 | n) ^ n;
        return ((n ^ n >>> 14) >>> 0) / 4294967296;
    };
}
const close = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export const riverX = y => 558 + Math.sin((y - 100) / 119) * 46 + y * .065;
const waterSide = (x, y) => x - riverX(y);

// Splits stop at the boundaries of their own block. They produce T-junctions
// and unequal blocks rather than propagating a rectangular lattice across town.
function streetNetwork(spec, rng) {
    const left = 112 + Math.round(rng() * 55), right = 858 - Math.round(rng() * 37);
    const top = 98 + Math.round(rng() * 37), bottom = 610 - Math.round(rng() * 38);
    const blocks = [[left, top, right, bottom]];
    const horizontal = [[top,left,right], [bottom,left,right]];
    const vertical = [[left,top,bottom], [right,top,bottom]];
    const xCuts = [left,right], yCuts = [top,bottom];
    const separation = 48;
    for (let i=0;i<spec.splits;i++) {
        const options = blocks.map((rect,index)=>{
            const [x,y,r,b]=rect;
            const lanes = (lo,hi,cuts,river) => {
                const places=[];
                for(let value=lo+separation;value<=hi-separation;value+=3) {
                    if (river && value>510 && value<665) continue;
                    if (cuts.every(cut=>Math.abs(value-cut)<1 || Math.abs(value-cut)>=32)) places.push(value);
                }
                return places;
            };
            const xs=lanes(x,r,xCuts,true), ys=lanes(y,b,yCuts,false);
            return {rect,index,xs,ys,score:(r-x)*(b-y)*(.7+rng()*.6)};
        }).filter(item=>item.xs.length || item.ys.length).sort((a,b)=>b.score-a.score);
        if (!options.length) break;
        const {rect:[x,y,r,b],index,xs,ys}=options[0];
        const useX=xs.length && (!ys.length || rng()<(r-x)/((r-x)+(b-y)));
        if (useX) {
            const split=xs[Math.floor(rng()*xs.length)];
            xCuts.push(split); vertical.push([split,y,b]);
            blocks.splice(index,1,[x,y,split,b],[split,y,r,b]);
        } else {
            const split=ys[Math.floor(rng()*ys.length)];
            yCuts.push(split); horizontal.push([split,x,r]);
            blocks.splice(index,1,[x,y,r,split],[x,split,r,b]);
        }
    }
    const nodes=[], edges=[], known=new Map();
    function junction(x,y) {
        const key=x+':'+y;
        if (!known.has(key)) {
            const id=nodes.length;
            known.set(key,id);
            nodes.push({id,x,y});
        }
        return known.get(key);
    }
    for (const [y,x0,x1] of horizontal) {
        junction(x0,y); junction(x1,y);
        for (const [x,y0,y1] of vertical) if (x>=x0 && x<=x1 && y>=y0 && y<=y1) junction(x,y);
    }
    for (const [x,y0,y1] of vertical) { junction(x,y0); junction(x,y1); }
    const pairs=new Set();
    function street(a,b) {
        const k=Math.min(a.id,b.id)+':'+Math.max(a.id,b.id);
        if (pairs.has(k)) return;
        pairs.add(k);
        const length=close(a,b);
        const points=Array.from({length:21},(_,i)=>({
            x:a.x+(b.x-a.x)*i/20, y:a.y+(b.y-a.y)*i/20, distance:length*i/20,
        }));
        edges.push({id:edges.length,a:a.id,b:b.id,points,length,closed:false,
            bridge:points.some(p=>Math.abs(waterSide(p.x,p.y))<20),
            bounds:[Math.min(a.x,b.x),Math.max(a.x,b.x),Math.min(a.y,b.y),Math.max(a.y,b.y)]});
    }
    for (const [y,x0,x1] of horizontal) {
        const along=nodes.filter(n=>n.y===y&&n.x>=x0&&n.x<=x1).sort((a,b)=>a.x-b.x);
        for (let i=1;i<along.length;i++) street(along[i-1],along[i]);
    }
    for (const [x,y0,y1] of vertical) {
        const along=nodes.filter(n=>n.x===x&&n.y>=y0&&n.y<=y1).sort((a,b)=>a.y-b.y);
        for (let i=1;i<along.length;i++) street(along[i-1],along[i]);
    }
    // Give the outline its own shape: an outlying block branches off a
    // perimeter street, rather than extending every street into a grid.
    const perimeter = rng() < .5 ? [[top,-1],[bottom,1]] : [[bottom,1],[top,-1]];
    for (const [y,sign] of perimeter.slice(0,spec.splits<9?1:2)) {
        const curb=nodes.filter(n=>n.y===y).sort((a,b)=>a.x-b.x);
        const slots=curb.slice(1).map((b,i)=>({a:curb[i],b,rank:rng()}))
            .filter(({a,b})=>b.x-a.x>=84 && (b.x<510 || a.x>665))
            .sort((a,b)=>a.rank-b.rank);
        if (!slots.length) continue;
        const {a,b}=slots[0], outY=y+sign*(34+Math.round(rng()*36));
        const c=nodes[junction(a.x,outY)], d=nodes[junction(b.x,outY)];
        street(a,c); street(c,d); street(b,d);
    }
    return {nodes,edges,left,right,top,bottom};
}
function pointSegment(point, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t);
}
function crosses(a, b) {
    if (a.bounds[0] > b.bounds[1] || b.bounds[0] > a.bounds[1] ||
        a.bounds[2] > b.bounds[3] || b.bounds[2] > a.bounds[3]) return false;
    const side = (p, q, r) => (q.x-p.x)*(r.y-p.y) - (q.y-p.y)*(r.x-p.x);
    for (let i = 1; i < a.points.length; i++) for (let j = 1; j < b.points.length; j++) {
        const p = a.points[i-1], q = a.points[i], r = b.points[j-1], s = b.points[j];
        if (side(p,q,r)*side(p,q,s) < -1e-5 && side(r,s,p)*side(r,s,q) < -1e-5) return true;
    }
    return false;
}
function distances(nodes, edges, start) {
    const queue = [start];
    const depths = Array(nodes.length).fill(-1);
    depths[start] = 0;
    for (const id of queue) for (const edge of edges) {
        if (edge.closed || (edge.a !== id && edge.b !== id)) continue;
        const next = edge.a === id ? edge.b : edge.a;
        if (depths[next] !== -1) continue;
        depths[next] = depths[id] + 1;
        queue.push(next);
    }
    return depths;
}
function siteAlongRoad(point, edges, clearance) {
    return edges.some(edge => {
        if (point.x < edge.bounds[0] - clearance || point.x > edge.bounds[1] + clearance ||
            point.y < edge.bounds[2] - clearance || point.y > edge.bounds[3] + clearance) return false;
        return edge.points.slice(1).some((p, i) => pointSegment(point, edge.points[i], p) < clearance);
    });
}

export function makeCity(level, seed, attempt = 0) {
    const spec = levels[level];
    const rng = random(seed);
    const choose = list => list[Math.floor(rng() * list.length)];
    const {nodes,edges,left,right,top,bottom}=streetNetwork(spec,rng);
    const blocks=[], trees=[];
    const cx=(left+right)/2, cy=(top+bottom)/2;
    let closures = spec.closures;
    const candidates = edges.map(edge => ({ edge, roll: rng() })).sort((a, b) => a.roll - b.roll);
    for (const { edge } of candidates) {
        if (!closures) break;
        edge.closed = true;
        if (distances(nodes, edges, 0).every(depth => depth >= 0)) closures--;
        else edge.closed = false;
    }

    let station, fire, minimum = -1;
    const starts = nodes.filter(n => n.x < cx && Math.abs(waterSide(n.x,n.y)) >= 25);
    const order = starts.map(n => ({ n, roll: rng() })).sort((a, b) => a.roll - b.roll);
    for (const { n } of order) {
        const lengths = distances(nodes, edges, n.id);
        const desired = nodes.filter(other => lengths[other.id] === spec.distance && close(n,other) >= 85 && Math.abs(waterSide(other.x,other.y)) >= 25);
        if (desired.length) {
            station = n.id;
            fire = choose(desired).id;
            minimum = spec.distance;
            break;
        }
        const max = Math.max(...lengths);
        if (max > minimum) {
            station = n.id;
            fire = lengths.indexOf(max);
            minimum = max;
        }
    }

    if ((minimum !== spec.distance || closures) && attempt < 40) {
        return makeCity(level, (seed + 0x9e3779b9) >>> 0, attempt + 1);
    }

    const roofs = ['#ae654f', '#ad8060', '#657e7e', '#cc9764', '#ad7757', '#7d805e'];
    function addBlock(x, y, size, node = null) {
        const special = node === station ? 'station' : node === fire ? 'fire' : null;
        const width = size * (special ? 1.19 : .85 + rng() * .27);
        const depth = size * (.72 + rng() * .25);
        const b = { x, y, width, depth, height: (special ? 1.22 : .65 + rng() * .76) * size,
            roof: special === 'station' ? '#a9544c' : choose(roofs), node, special };
        blocks.push(b);
        return b;
    }
    for (const node of nodes) {
        const theta = rng() * TAU;
        const size = node.id === station || node.id === fire ? 24 : 17;
        const candidates = Array.from({ length: 72 }, (_, i) => {
            const angle = theta + i * 2.399963;
            const distance = 27 + Math.floor(i / 12) * 4;
            const position = { x: node.x + Math.cos(angle) * distance, y: node.y + Math.sin(angle) * distance };
            let score = Math.abs(waterSide(position.x, position.y)) < 20 + size / 2 ? 180 : 0;
            if (siteAlongRoad(position, edges, size * .63 + 6)) score += 80;
            if (blocks.some(block => close(position, block) < (block.width + size) * .57)) score += 90;
            return { ...position, score: score + distance * .15 };
        });
        candidates.sort((a, b) => a.score - b.score);
        node.building = addBlock(candidates[0].x, candidates[0].y, size, node.id);
    }
    // Build street-front lots before scattering parks and the occasional outlying house.
    for (const edge of edges) for (const t of [.19, .41, .65, .83]) {
        if (rng() < .20) continue;
        const road = sampleStreet(edge, t);
        const distance = 16 + rng() * 8;
        const side = rng() < .5 ? -1 : 1;
        const p = { x: road.x - Math.sin(road.heading) * distance * side,
            y: road.y + Math.cos(road.heading) * distance * side };
        if (Math.abs(waterSide(p.x, p.y)) < 30 ||
            siteAlongRoad(p, edges, 13) || blocks.some(b => close(p, b) < b.width * .55 + 12)) continue;
        addBlock(p.x, p.y, 13 + rng() * 6);
    }
    for (let i = 0; i < 350; i++) {
        const p = { x: 76 + rng() * 808, y: 49 + rng() * 618 };
        const radial = Math.hypot((p.x-cx) / 400, (p.y-cy) / 288);
        if (radial > 1.15 || Math.abs(waterSide(p.x, p.y)) < 32) continue;
        if (siteAlongRoad(p, edges, 16) || blocks.some(b => close(p, b) < b.width * .65 + 9)) continue;
        if (i < 55 && blocks.length < 115 && radial > .18) addBlock(p.x, p.y, 11 + rng() * 11);
        else if (!trees.some(tree => close(tree, p) < 15)) trees.push({ ...p, r: 4 + rng() * 8, tone: Math.floor(rng() * 4) });
    }
    // Seed the larger parks and the outskirts independently from building footprints.
    for (let i = 0; i < 145; i++) {
        const p = { x: rng() * 960, y: rng() * 700 };
        if (Math.abs(waterSide(p.x, p.y)) < 25 || siteAlongRoad(p, edges, 12) ||
            blocks.some(b => close(p, b) < b.width * .65 + 8) || trees.some(t => close(t, p) < 14)) continue;
        trees.push({ ...p, r: 5 + rng() * 8, tone: Math.floor(rng() * 4) });
    }
    return { level, seed, spec, nodes, edges, blocks, trees, station, fire, minimum, cx, cy };
}
export function direction(from,to) {
    if (to.x < from.x) return 'left';
    if (to.x > from.x) return 'right';
    return to.y < from.y ? 'up' : 'down';
}
export function connections(city,nodeId) {
    const node=city.nodes[nodeId];
    return city.edges.filter(edge=>!edge.closed && (edge.a===nodeId || edge.b===nodeId)).map(edge=>{
        const target=city.nodes[edge.a===nodeId?edge.b:edge.a];
        return {edge,target,direction:direction(node,target),
            bearing:Math.atan2(target.y-node.y,target.x-node.x)};
    });
}
export function sampleStreet(edge, fraction) {
    const d = Math.max(0, Math.min(1, fraction)) * edge.length;
    const points = edge.points;
    let hi = 1;
    while (hi < points.length - 1 && points[hi].distance < d) hi++;
    const a = points[hi - 1], b = points[hi];
    const t = (d - a.distance) / (b.distance - a.distance);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, heading: Math.atan2(b.y - a.y, b.x - a.x) };
}
export function compile(city,moves) {
    let endpoint=city.nodes[city.station];
    const route=[];
    for (const [index,move] of moves.entries()) {
        const choice=connections(city,endpoint.id).find(option=>option.direction===move);
        if (!choice) return {route,endpoint,blockedAt:index};
        route.push({...choice,from:endpoint.id,reverse:choice.edge.b===endpoint.id});
        endpoint=choice.target;
    }
    return {route,endpoint,blockedAt:null};
}
