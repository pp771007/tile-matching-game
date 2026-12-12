// The 改裝 tab's picture, in the shop and in the drawer: a tab for a kind of thing shows two of those things
// overlapped (docs/visual-style.md「插畫」), so two small tanks wearing mods.

import type Phaser from 'phaser';
import { type TankMods, dressedLook, tankLight } from '../core/content';
import { tankPreviewTexture, tankPreviewUrl } from './tankPreview';

/** Back one first. */
const TAB_TANKS: readonly TankMods[] = [
    { back: 'kelp', frame: 'wood' },
    { back: 'deep', frame: 'gold', light: 'moon' },
];

const lookOf = (mods: TankMods) => [dressedLook('reef', mods), tankLight(mods)] as const;

/** The two pictures as texture keys, for the drawer; null while one is loading. */
export const lookArtTextures = (textures: Phaser.Textures.TextureManager) => TAB_TANKS.map((m) => tankPreviewTexture(textures, ...lookOf(m)));

/** The two pictures as URLs, for the shop's tab; null while one is loading. */
export const lookArtUrls = (textures: Phaser.Textures.TextureManager) => TAB_TANKS.map((m) => tankPreviewUrl(textures, ...lookOf(m)));
