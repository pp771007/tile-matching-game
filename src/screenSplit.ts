// How the screen is shared between the tank and the board, and how big the interface is drawn on it.

import { COLS, ROWS } from './core/board';
import { BoardView } from './view/BoardView';

/** Landscape: the tank is at least this share of the screen height wide. */
const TANK_MIN_WIDTH_SHARE = 0.75;
/** Portrait: the board takes at most this share of the screen height. */
const BOARD_MAX_HEIGHT_SHARE = 0.5;

/**
 * Landscape: tank left, board right. Portrait: tank on top, board below. The board's region is sized from
 * its own 6:5 shape and the tank takes the rest, so the board fills its side instead of leaving a gap; the
 * limits keep the square tank picture from being squeezed too thin. Any unit, as long as `tray` (the
 * board's frame on both sides) is in the same one.
 */
export function splitScreen(width: number, height: number, tray: number) {
    if (width > height) {
        const boardW = Math.min(((height - tray) * COLS) / ROWS + tray, width - height * TANK_MIN_WIDTH_SHARE);
        return { tank: { w: width - boardW, h: height }, board: { x: width - boardW, y: 0, w: boardW, h: height } };
    }
    const boardH = Math.min(((width - tray) * ROWS) / COLS + tray, height * BOARD_MAX_HEIGHT_SHARE);
    return { tank: { w: width, h: height - boardH }, board: { x: 0, y: height - boardH, w: width, h: boardH } };
}

/** CSS px: the board's frame on both sides. */
const TRAY_CSS = 2 * BoardView.TRAY_INSET;

/**
 * The interface was laid out for the tank of a common phone: 390 × 844 CSS px, the iPhone 12–15's screen.
 * A bigger tank draws it bigger in step, the way game engines scale a UI to the screen (Unity's Canvas
 * Scaler, "Scale With Screen Size", taking the smaller of the two ratios so it fits both ways); a smaller
 * one keeps it as it is, so buttons stay at least the 44 px Apple asks for.
 */
const REFERENCE_TANK = splitScreen(390, 844, TRAY_CSS).tank;

/** How many times its phone size the interface is drawn on a screen of this many CSS px. */
export function uiScale(width: number, height: number) {
    const { tank } = splitScreen(width, height, TRAY_CSS);
    return Math.max(1, Math.min(tank.w / REFERENCE_TANK.w, tank.h / REFERENCE_TANK.h));
}

/** The page's own controls (buttons, windows) follow it through this CSS variable; style.css zooms them by it. */
export function applyUiScale(scale: number) {
    document.documentElement.style.setProperty('--ui-scale', String(scale));
}

/** The scale applyUiScale last set, for placing a zoomed control from script. */
export function shownUiScale() {
    return parseFloat(document.documentElement.style.getPropertyValue('--ui-scale')) || 1;
}
