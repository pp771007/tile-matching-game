// Draws every app icon from tools/icon.svg: run `node tools/make-icons.mjs` after changing it or the art it uses.
//   icon.svg               the browser tab, with its pictures inlined (an SVG favicon may not load files)
//   icon-192/512.png       installed app ("any"): rounded corners, transparent outside them
//   icon-maskable-512.png  Android cuts its own shape: edge to edge, art shrunk into the safe circle
//   apple-touch-icon.png   iOS rounds the corners itself: a full square, no transparency
//   favicon.ico            16/32/48 for browsers that don't take the SVG
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const svg = readFileSync(fileURLToPath(new URL('icon.svg', import.meta.url)), 'utf8').replace(
    /href="([^"]+\.webp)"/g,
    (_, file) => `href="data:image/webp;base64,${readFileSync(PUBLIC + file).toString('base64')}"`,
);
writeFileSync(`${PUBLIC}icon.svg`, svg);
/** Corner radius of the "any" icons, as a share of the side (the usual app-icon rounding). */
const CORNER_SHARE = 0.22;
/** The maskable safe zone is the middle circle of 80% of the side (web.dev/maskable-icon). */
const MASKABLE_ART_SCALE = 0.8;
const FAVICON_SIZES = [16, 32, 48];

if (!svg.includes('<g id="art">')) throw new Error('icon.svg needs its foreground in <g id="art">');
const maskableSvg = svg.replace(
    '<g id="art">',
    `<g id="art" transform="translate(256 256) scale(${MASKABLE_ART_SCALE}) translate(-256 -256)">`,
);

const browser = await chromium.launch();
const page = await browser.newPage();

async function render(source, size, corner) {
    await page.setViewportSize({ width: size, height: size });
    const url = `data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}`;
    await page.setContent(
        `<body style="margin:0;background:transparent"><img src="${url}" style="display:block;width:${size}px;height:${size}px;border-radius:${corner * size}px"></body>`,
    );
    await page.locator('img').evaluate((img) => img.decode());
    return page.screenshot({ omitBackground: true });
}

writeFileSync(`${PUBLIC}icon-192.png`, await render(svg, 192, CORNER_SHARE));
writeFileSync(`${PUBLIC}icon-512.png`, await render(svg, 512, CORNER_SHARE));
writeFileSync(`${PUBLIC}icon-maskable-512.png`, await render(maskableSvg, 512, 0));
writeFileSync(`${PUBLIC}apple-touch-icon.png`, await render(svg, 180, 0));

// ICO holding PNG images: a 6-byte header, a 16-byte entry per image, then the images.
const pngs = [];
for (const size of FAVICON_SIZES) pngs.push({ size, data: await render(svg, size, CORNER_SHARE) });
await browser.close();
const header = Buffer.alloc(6 + 16 * pngs.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);
let offset = header.length;
pngs.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
});
writeFileSync(`${PUBLIC}favicon.ico`, Buffer.concat([header, ...pngs.map((p) => p.data)]));
console.log('icons written');
