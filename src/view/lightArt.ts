// The tank lights (docs/core-design.md「缸的改裝」: 暖光、月光、霓虹), one recipe drawn in two places: over the
// water in the tank (Phaser) and on the shop's and drawer's previews. A light is a colour the whole tank is
// multiplied by, and glows added on top.

import type { Light } from '../core/content';
import type { Sky } from '../core/daylight';

interface Glow {
    /** Centre, as shares of the tank's width and height. */
    x: number;
    y: number;
    /** Reach, as a share of the tank's width. */
    r: number;
    rgb: string;
    /** Strength at the centre. */
    a: number;
}

export interface LightLook {
    /** The whole tank is multiplied by this, `tintAlpha` of the way. */
    tint: number;
    tintAlpha: number;
    glows: readonly Glow[];
    /** How strongly the glows are added. */
    glowAlpha: number;
    /** Seconds for one breath of the glows; 0 holds them still. */
    pulse: number;
}

export const LIGHT_LOOKS: Record<Light, LightLook> = {
    // Late-afternoon sun through the surface: honey water, a warm pool from above.
    warm: {
        tint: 0xffdcae,
        tintAlpha: 0.6,
        glows: [
            { x: 0.5, y: -0.1, r: 0.9, rgb: '255,196,120', a: 0.55 },
            { x: 0.15, y: 0.05, r: 0.45, rgb: '255,226,160', a: 0.35 },
        ],
        glowAlpha: 0.75,
        pulse: 0,
    },
    // Night: blue water, silver light from a moon past the top right corner.
    moon: {
        tint: 0x6a7cc4,
        tintAlpha: 0.55,
        glows: [
            { x: 0.85, y: -0.08, r: 0.8, rgb: '214,228,255', a: 0.6 },
            { x: 0.3, y: 1.0, r: 0.5, rgb: '120,150,255', a: 0.2 },
        ],
        glowAlpha: 0.7,
        pulse: 0,
    },
    // A party tank: dimmed water, pink from one side and cyan from the other, slowly breathing.
    neon: {
        tint: 0x6e5ad0,
        tintAlpha: 0.4,
        glows: [
            { x: -0.05, y: 0.85, r: 0.75, rgb: '255,70,210', a: 0.65 },
            { x: 1.05, y: 0.15, r: 0.75, rgb: '60,230,255', a: 0.6 },
        ],
        glowAlpha: 0.8,
        pulse: 3,
    },
    // The deep sea dome's light: dark navy water, cyan glows rising from the floor like living light.
    abyss: {
        tint: 0x2c4a9a,
        tintAlpha: 0.65,
        glows: [
            { x: 0.2, y: 1.0, r: 0.45, rgb: '80,240,255', a: 0.55 },
            { x: 0.75, y: 0.95, r: 0.4, rgb: '120,160,255', a: 0.45 },
            { x: 0.5, y: 0.45, r: 0.3, rgb: '90,230,230', a: 0.25 },
        ],
        glowAlpha: 0.8,
        pulse: 5,
    },
    // The night light show: four coloured spots round the tank, breathing quickly.
    show: {
        tint: 0x5a58b8,
        tintAlpha: 0.45,
        glows: [
            { x: 0.1, y: 0.1, r: 0.5, rgb: '255,90,200', a: 0.55 },
            { x: 0.9, y: 0.1, r: 0.5, rgb: '255,220,80', a: 0.5 },
            { x: 0.1, y: 0.95, r: 0.5, rgb: '70,230,255', a: 0.5 },
            { x: 0.9, y: 0.95, r: 0.5, rgb: '140,255,120', a: 0.45 },
        ],
        glowAlpha: 0.85,
        pulse: 1.6,
    },
};

/**
 * The light of the hour, on a tank without a light mod (core/daylight.ts); the plain day has none. Softer than
 * the lights sold in the shop: the time of day colours the water, a lamp is the player's own choice of look.
 */
export const SKY_LOOKS: Record<Exclude<Sky, 'day'>, LightLook> = {
    // The sun just up behind the top left: peach water, a pink-gold wash from that corner.
    dawn: {
        tint: 0xffd6c8,
        tintAlpha: 0.45,
        glows: [{ x: 0.05, y: -0.05, r: 0.9, rgb: '255,196,170', a: 0.45 }],
        glowAlpha: 0.6,
        pulse: 0,
    },
    // The sun low on the right: orange water, the last of it slanting in from that side.
    dusk: {
        tint: 0xffb07a,
        tintAlpha: 0.5,
        glows: [
            { x: 1.05, y: 0.1, r: 0.85, rgb: '255,150,80', a: 0.5 },
            { x: 0.4, y: 0.0, r: 0.5, rgb: '255,120,140', a: 0.2 },
        ],
        glowAlpha: 0.65,
        pulse: 0,
    },
    // Dark blue water and a faint moon straight above: darker and plainer than the 月光 lamp.
    night: {
        tint: 0x34468c,
        tintAlpha: 0.62,
        glows: [{ x: 0.5, y: -0.2, r: 0.85, rgb: '190,210,255', a: 0.42 }],
        glowAlpha: 0.7,
        pulse: 0,
    },
};

/** A look's glows on a transparent canvas `w` × `h`, for adding over the tank. */
export function paintGlows(look: LightLook, w: number, h: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.globalCompositeOperation = 'lighter';
    for (const g of look.glows) {
        const grad = ctx.createRadialGradient(g.x * w, g.y * h, 0, g.x * w, g.y * h, g.r * w);
        grad.addColorStop(0, `rgba(${g.rgb},${g.a})`);
        grad.addColorStop(0.55, `rgba(${g.rgb},${g.a * 0.35})`);
        grad.addColorStop(1, `rgba(${g.rgb},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
    }
    return canvas;
}

export const lightTextureKey = (light: Light) => `light-${light}`;
export const skyTextureKey = (sky: Exclude<Sky, 'day'>) => `sky-${sky}`;

/** The size the glow texture is drawn at; it is soft, so it scales up without showing. */
export const GLOW_TEXTURE_SIZE = 256;
