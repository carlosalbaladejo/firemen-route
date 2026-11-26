import { sampleStreet } from './city.js';

export function begin(city, {route,endpoint,blockedAt}) {
    const entry = route[0];
    const station = city.nodes[city.station];
    const heading = entry?.bearing ?? 0;
    return {
        route, blockedAt, index: 0, progress: 0, stage: 'drive', effect: 0, leadIn: .6,
        success: endpoint.id === city.fire, building: endpoint.building, endpoint,
        position: { x: station.x, y: station.y, heading }, camera: null,
    };
}
export function advance(movie, dt) {
    if (movie.stage === 'drive') {
        if (movie.leadIn > 0) {
            movie.leadIn = Math.max(0, movie.leadIn - dt);
            return null;
        }
        let budget = dt * 137;
        while (budget >= 0 && movie.index < movie.route.length) {
            const { edge, reverse } = movie.route[movie.index];
            const distance = Math.min(edge.length, movie.progress + budget);
            const sample = sampleStreet(edge, reverse ? 1 - distance / edge.length : distance / edge.length);
            movie.position = { ...sample, heading: sample.heading + (reverse ? Math.PI : 0) };
            if (distance < edge.length) { movie.progress = distance; return null; }
            budget -= edge.length - movie.progress;
            movie.index++;
            movie.progress = 0;
        }
        if (movie.index === movie.route.length) {
            // Stop at the exact programmed junction, not at the nearest building.
            movie.position.x = movie.endpoint.x;
            movie.position.y = movie.endpoint.y;
            movie.camera = { x: (movie.endpoint.x + movie.building.x) / 2,
                y: (movie.endpoint.y + movie.building.y) / 2 };
            movie.stage = 'water';
            return 'water';
        }
    } else {
        movie.effect += dt;
        if (movie.stage === 'water' && movie.effect >= 2.05) {
            movie.stage = 'result';
            movie.effect = 0;
            return movie.success ? 'success' : 'failure';
        }
    }
    return null;
}
