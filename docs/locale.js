const messages = new Map(Object.entries({
    "Activar sonido": "Enable sound",
    "Configuración": "Settings",
    "Plano de la ciudad": "City map",
    "Simulación de la ruta de bomberos": "Fire route simulation",
    "Programa": "Program",
    "Cuadrado: borrar. Triángulo: simular.": "Square: undo. Triangle: run.",
    "Flechas del programa": "Program arrows",
    "Elegir dirección": "Choose a direction",
    "Izquierda": "Left",
    "Derecha": "Right",
    "Arriba": "Up",
    "Abajo": "Down",
    "Borrar": "Undo",
    "Simular": "Run",
    "¡Apagado!": "Fire out!",
    "¡Uy!": "Oops!",
    "Volver a empezar": "Start over",
    "Siguiente": "Next",
    "Reintentar": "Retry",
    "Seguir": "Resume",
    "Volver al plano": "Back to the map",
    "Nuevo mapa": "New map",
    "B": "F"
}));
const preference = 'firemen-route.language';
let language = 'es';
try {
    const saved = localStorage.getItem(preference);
    if (saved === 'en' || saved === 'es') language = saved;
} catch {}

export const t = text => language === 'es' ? text : messages.get(text) ?? text;
export const languageOption = () => language === 'es' ? 'Idioma: Español' : 'Language: English';

function capture(root) {
    const bindings = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const source = node.data.trim();
        if (messages.has(source) && !node.parentElement?.closest('script, style')) {
            bindings.push(() => { node.data = node.data.replace(node.data.trim(), t(source)); });
        }
    }
    for (const node of root.querySelectorAll('[aria-label], [title]')) {
        for (const attr of ['aria-label', 'title']) {
            const source = node.getAttribute(attr);
            if (messages.has(source)) bindings.push(() => node.setAttribute(attr, t(source)));
        }
    }
    return bindings;
}

const page = capture(document.body);
function applyLanguage() {
    document.documentElement.lang = language;
    page.forEach(update => update());
}
applyLanguage();

export function toggleLanguage() {
    language = language === 'es' ? 'en' : 'es';
    try { localStorage.setItem(preference, language); } catch {}
    applyLanguage();
}

export function localizedHTML(markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    capture(template.content).forEach(update => update());
    return template.innerHTML;
}
