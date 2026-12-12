// A small picture of a tank with its mods on, for the shop's mod cards, the undo bar and the drawer's 改裝
// page: the layers the tank draws, flattened, with the light mixed the way the tank mixes it.

import type Phaser from 'phaser';
import { tankLayerKey } from '../config';
import type { Light, TankLook } from '../core/content';
import { GLOW_TEXTURE_SIZE, LIGHT_LOOKS, paintGlows } from './lightArt';

/** About a phone tank's shape. */
export const PREVIEW_W = 240;
export const PREVIEW_H = 180;

const drawn = new Map<string, HTMLCanvasElement>();
const urls = new Map<string, string>();

const previewKey = (look: TankLook, light: Light | null) => `${look.back}|${look.sand}|${look.frame}|${light ?? ''}`;

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** The picture, drawn from the loaded tank textures; null while one of them is still loading. */
export function tankPreview(textures: Phaser.Textures.TextureManager, look: TankLook, light: Light | null): HTMLCanvasElement | null {
    const key = previewKey(look, light);
    const done = drawn.get(key);
    if (done) return done;
    const files = [look.back, look.sand, look.frame];
    if (!files.every((f) => textures.exists(tankLayerKey(f)))) return null;
    const [back, sand, frame] = files.map((f) => textures.get(tankLayerKey(f)).getSourceImage() as CanvasImageSource);
    const canvas = document.createElement('canvas');
    canvas.width = PREVIEW_W;
    canvas.height = PREVIEW_H;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(back, 0, 0, PREVIEW_W, PREVIEW_H);
    ctx.drawImage(sand, 0, 0, PREVIEW_W, PREVIEW_H);
    ctx.drawImage(frame, 0, 0, PREVIEW_W, PREVIEW_H);
    if (light) {
        // As the tank: over the frame too, the colour multiplied in part of the way, the glows added
        // (Aquarium.setLight).
        const l = LIGHT_LOOKS[light];
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = l.tintAlpha;
        ctx.fillStyle = hex(l.tint);
        ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = l.glowAlpha;
        ctx.drawImage(paintGlows(light, GLOW_TEXTURE_SIZE, GLOW_TEXTURE_SIZE), 0, 0, PREVIEW_W, PREVIEW_H);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
    }
    drawn.set(key, canvas);
    return canvas;
}

/** The same picture as a URL, for the page's images. */
export function tankPreviewUrl(textures: Phaser.Textures.TextureManager, look: TankLook, light: Light | null): string | null {
    const key = previewKey(look, light);
    const known = urls.get(key);
    if (known) return known;
    const canvas = tankPreview(textures, look, light);
    if (!canvas) return null;
    const url = canvas.toDataURL();
    urls.set(key, url);
    return url;
}

/** The picture as a texture, for the drawer; its key, or null while loading. */
export function tankPreviewTexture(textures: Phaser.Textures.TextureManager, look: TankLook, light: Light | null): string | null {
    const key = `preview-${previewKey(look, light)}`;
    if (textures.exists(key)) return key;
    const canvas = tankPreview(textures, look, light);
    if (!canvas) return null;
    textures.addCanvas(key, canvas);
    return key;
}
