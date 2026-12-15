// See README.md for dependency and Chromium setup, then run npm test.
const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { pathToFileURL } = require('node:url');
const { join } = require('node:path');
const { chromium } = require('playwright');

let browser;
const pageUrl = pathToFileURL(join(__dirname, 'index.html')).href;

before(async () => {
    browser = await chromium.launch({ headless: true });
});

after(async () => {
    await browser?.close();
});

test('the game loads in HTML standards mode without declaration text', async () => {
    const page = await browser.newPage();
    try {
        await page.goto(pageUrl);
        const documentState = await page.evaluate(() => ({
            mode: document.compatMode,
            doctype: document.doctype?.name,
            text: document.body.innerText,
        }));
        assert.equal(documentState.mode, 'CSS1Compat');
        assert.equal(documentState.doctype, 'html');
        assert.doesNotMatch(documentState.text, /!DOCTYPE html>/i);
    } finally {
        await page.close();
    }
});

test('mobile pinch zoom enlarges the score and instructions', async () => {
    const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
    });
    try {
        const page = await context.newPage();
        await page.goto(pageUrl);
        const viewport = await page.locator('meta[name="viewport"]').getAttribute('content');
        assert.doesNotMatch(viewport, /user-scalable\s*=\s*(?:no|0)\b/i);
        assert.doesNotMatch(viewport, /(?:minimum|maximum)-scale\s*=/i);

        const measureText = () => page.evaluate(() => {
            const viewport = window.visualViewport;
            return {
                scale: viewport.scale,
                labels: ['#score', 'h1'].map(selector => {
                    const element = document.querySelector(selector);
                    const range = document.createRange();
                    range.selectNodeContents(element);
                    const bounds = range.getBoundingClientRect();
                    return {
                        height: bounds.height * viewport.scale,
                        intersectsViewport: Array.from(range.getClientRects()).some(rect =>
                            rect.right > viewport.offsetLeft &&
                            rect.left < viewport.offsetLeft + viewport.width &&
                            rect.bottom > viewport.offsetTop &&
                            rect.top < viewport.offsetTop + viewport.height),
                    };
                }),
            };
        });
        assert.ok(await page.locator('#score').isVisible());
        assert.ok(await page.locator('h1').isVisible());
        const beforeZoom = await measureText();
        const session = await context.newCDPSession(page);
        const touchPoints = distance => [
            { x: 130 - distance, y: 25, id: 0 },
            { x: 130 + distance, y: 25, id: 1 },
        ];
        await session.send('Input.dispatchTouchEvent', {
            type: 'touchStart', touchPoints: touchPoints(30),
        });
        for (let distance = 35; distance <= 120; distance += 5) {
            await session.send('Input.dispatchTouchEvent', {
                type: 'touchMove', touchPoints: touchPoints(distance),
            });
            // Space the touch moves so Chromium processes a real pinch gesture.
            await page.waitForTimeout(30);
        }
        await session.send('Input.dispatchTouchEvent', {
            type: 'touchEnd', touchPoints: [],
        });
        await page.waitForFunction(scale => window.visualViewport.scale > scale * 1.5,
            beforeZoom.scale, { timeout: 5000 });
        const afterZoom = await measureText();
        afterZoom.labels.forEach((label, index) => {
            const name = index === 0 ? 'Score' : 'Instructions';
            assert.ok(label.height > beforeZoom.labels[index].height * 1.5,
                `${name} must enlarge with pinch zoom`);
            assert.ok(label.intersectsViewport,
                `${name} text must intersect the visual viewport after pinch zoom`);
        });
    } finally {
        await context.close();
    }
});
