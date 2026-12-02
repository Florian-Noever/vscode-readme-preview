/** What the overlay offers the recorder from inside the page. */
export interface Overlay {
    /** Glides the pointer to a point of the viewport. */
    move(x: number, y: number, duration: number): void;
    /** Shows a click at the pointer. */
    ripple(): void;
    /** Shows a shortcut as key caps at the bottom of the window. */
    keys(labels: readonly string[], duration: number): void;
}

/** The page's global object once the overlay is installed. */
export type OverlayWindow = typeof globalThis & { __readmePreview?: Overlay };

/**
 * Draws a pointer, click ripples and key caps above the workbench, because a screencast shows
 * neither the system pointer nor the keys that were pressed. Also leaves VS Code's elevation
 * suffix ("[Administrator]", "[Superuser]") out of the title bar: it says something about the
 * recording machine (Windows Sandbox runs everything elevated), not about the extension.
 *
 * Runs inside the page, so it must stay self-contained: no imports, no module-level values.
 */
export function installOverlay(start: { readonly x: number; readonly y: number }): void {
    const page = globalThis as OverlayWindow;
    document.getElementById('readme-preview-overlay')?.remove();
    const svg = 'http://www.w3.org/2000/svg';

    const layer = document.createElement('div');
    layer.id = 'readme-preview-overlay';
    Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '2147483647', overflow: 'hidden' });

    const pointer = document.createElementNS(svg, 'svg');
    pointer.setAttribute('width', '20');
    pointer.setAttribute('height', '28');
    pointer.setAttribute('viewBox', '0 0 20 28');
    Object.assign(pointer.style, { position: 'absolute', left: '0', top: '0', overflow: 'visible', filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7))' });
    const arrow = document.createElementNS(svg, 'path');
    arrow.setAttribute('d', 'M1.5 1.5 L1.5 21.5 L6.6 16.8 L10.2 25 L13.8 23.5 L10.3 15.4 L17.2 15.4 Z');
    arrow.setAttribute('fill', '#ffffff');
    arrow.setAttribute('stroke', '#111111');
    arrow.setAttribute('stroke-width', '1.4');
    arrow.setAttribute('stroke-linejoin', 'round');
    pointer.appendChild(arrow);

    const caps = document.createElement('div');
    Object.assign(caps.style, { position: 'absolute', left: '50%', bottom: '72px', display: 'flex', gap: '6px', opacity: '0', transform: 'translateX(-50%)' });

    layer.append(caps, pointer);
    document.body.appendChild(layer);

    const titleBar = document.querySelector('.part.titlebar');
    if (titleBar) {
        const elevation = / \[(Administrator|Superuser)\]/g;
        const strip = (): void => {
            const walker = document.createTreeWalker(titleBar, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                if (node.nodeValue && elevation.test(node.nodeValue)) {
                    node.nodeValue = node.nodeValue.replace(elevation, '');
                }
                elevation.lastIndex = 0;
            }
        };
        new MutationObserver(strip).observe(titleBar, { subtree: true, childList: true, characterData: true });
        strip();
    }

    let position = { x: start.x, y: start.y };
    const place = (point: { readonly x: number; readonly y: number }): string => `translate(${point.x - 1.5}px, ${point.y - 1.5}px)`;
    pointer.style.transform = place(position);

    page.__readmePreview = {
        move(x, y, duration) {
            const from = place(position);
            position = { x, y };
            for (const animation of pointer.getAnimations()) {
                animation.cancel();
            }
            pointer.style.transform = place(position);
            if (duration > 0) {
                pointer.animate([{ transform: from }, { transform: place(position) }], { duration, easing: 'cubic-bezier(0.45, 0, 0.25, 1)' });
            }
        },
        ripple() {
            const ring = document.createElement('div');
            Object.assign(ring.style, {
                position: 'absolute',
                left: `${position.x - 15}px`,
                top: `${position.y - 15}px`,
                width: '30px',
                height: '30px',
                borderRadius: '50%',
                border: '2px solid rgba(0, 120, 212, 0.95)',
                background: 'rgba(0, 120, 212, 0.3)'
            });
            layer.insertBefore(ring, pointer);
            ring.animate([{ transform: 'scale(0.35)', opacity: 1 }, { transform: 'scale(1.25)', opacity: 0 }], { duration: 520, easing: 'ease-out', fill: 'forwards' })
                .finished.then(() => { ring.remove(); }, () => { ring.remove(); });
        },
        keys(labels, duration) {
            caps.replaceChildren(...labels.map(label => {
                const cap = document.createElement('span');
                cap.textContent = label;
                Object.assign(cap.style, {
                    padding: '7px 13px',
                    borderRadius: '7px',
                    background: 'rgba(37, 37, 38, 0.94)',
                    border: '1px solid rgba(255, 255, 255, 0.28)',
                    boxShadow: '0 2px 0 rgba(255, 255, 255, 0.12), 0 8px 22px rgba(0, 0, 0, 0.5)',
                    color: '#ffffff',
                    font: '600 18px "Segoe UI", system-ui, sans-serif',
                    letterSpacing: '0.2px'
                });
                return cap;
            }));
            for (const animation of caps.getAnimations()) {
                animation.cancel();
            }
            caps.animate([
                { opacity: 0, transform: 'translateX(-50%) translateY(8px)' },
                { opacity: 1, transform: 'translateX(-50%) translateY(0)', offset: 0.1 },
                { opacity: 1, transform: 'translateX(-50%) translateY(0)', offset: 0.85 },
                { opacity: 0, transform: 'translateX(-50%) translateY(0)' }
            ], { duration, fill: 'forwards' });
        }
    };
}
