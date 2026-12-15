// Requires Playwright and its Chromium browser. With a global Playwright install:
// NODE_PATH=$(npm root -g) node --test index.test.cjs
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

        const measureText = () => page.evaluate(() => ({
            scale: window.visualViewport.scale,
            heights: ['#score', 'h1'].map(selector => {
                const element = document.querySelector(selector);
                return element.getBoundingClientRect().height * window.visualViewport.scale;
            }),
        }));
        assert.ok(await page.locator('#score').isVisible());
        assert.ok(await page.locator('h1').isVisible());
        const beforeZoom = await measureText();
        const session = await context.newCDPSession(page);
        const touchPoints = distance => [
            { x: 195 - distance, y: 400, id: 0 },
            { x: 195 + distance, y: 400, id: 1 },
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
        afterZoom.heights.forEach((height, index) => {
            assert.ok(height > beforeZoom.heights[index] * 1.5,
                `${index === 0 ? 'Score' : 'Instructions'} must enlarge with pinch zoom`);
        });
    } finally {
        await context.close();
    }
});
