import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
//import { select_multiple_value } from 'svelte/internal';

/*
test('index page has expected h1', async ({ page }) => {
	await page.goto('/');
	expect(await page.textContent('h1')).toBe('darthvid');
});
*/

/* 
	Parallel tests on this file.
	By default, test in a file are run serial, but are parallel between files.
*/
test.describe.configure({ mode: 'parallel' });

test('has title and header', async ({ page }) => {
	await page.goto('/');

	// Expect a title "to contain" a substring.
	await expect(page).toHaveTitle(/darthvid/);

	// header
	expect(await page.textContent('h1')).toBe('darthvid');

	// welcome statement
	expect(await page.textContent('p')).toContain('サイトへようこそ!');
});

test('has has footer', async ({ page }) => {
	await page.goto('/');

	// footer
	await expect(page.locator('footer').getByText('source')).toBeVisible();
	await expect(page.locator('footer').getByText('build')).toBeVisible();
});

test('has has all content', async ({ page }) => {
	await page.goto('/');

	// links
	await expect(page.locator('text=Letterboxd')).toBeVisible();
	// projects
	await expect(page.locator('text=this site')).toBeVisible();
	// can do
	await expect(page.locator('text=JavaScript')).toBeHidden();
	// want to do/learn
	await expect(page.locator('text=Rust')).toBeHidden();
	// currently into
	await expect(page.locator('.card').first()).toBeVisible();
});

test('renders one card per cache.json entry', async ({ page }) => {
	const cache = JSON.parse(
		readFileSync(new URL('../src/lib/data/cache.json', import.meta.url), 'utf-8')
	);
	await page.goto('/');

	await expect(page.locator('.card-wrap')).toHaveCount(cache.length);
});

// 1x1 PNG, served for YouTube still frames so tests stay offline
const STILL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
	'base64'
);

test('youtube card shows its still frame first, then plays once loaded', async ({ page }) => {
	await page.route('https://i.ytimg.com/**', (route) =>
		route.fulfill({ contentType: 'image/png', body: STILL })
	);
	// hold every player request until released, then answer with a stub page
	/** @type {() => void} */
	let release = () => {};
	const released = new Promise((resolve) => (release = () => resolve(undefined)));
	/** @type {string[]} */
	const playerHosts = [];
	page.on('request', (r) => {
		if (/youtube/.test(r.url())) playerHosts.push(new URL(r.url()).host);
	});
	await page.route('https://www.youtube-nocookie.com/embed/**', async (route) => {
		await released;
		await route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>stub</title>' });
	});

	await page.goto('/', { waitUntil: 'domcontentloaded' });

	const wrap = page.locator('.card-wrap:has(img.yt-still)').first();
	await wrap.scrollIntoViewIfNeeded();
	// the still frame fades the card in without waiting for the player
	await expect(wrap.locator('.card-bg')).toHaveClass(/card-bg__fade-in/);

	// the player loads after the page, and stays invisible until its iframe loads
	const iframe = wrap.locator('iframe');
	await expect(iframe).toHaveClass(/yt-pending/);
	release();
	await expect(iframe).not.toHaveClass(/yt-pending/);
	expect(new Set(playerHosts)).toEqual(new Set(['www.youtube-nocookie.com']));
});

test('youtube cards keep the still frame when data saver is on', async ({ page }) => {
	await page.addInitScript(() =>
		Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
	);
	await page.route('https://i.ytimg.com/**', (route) =>
		route.fulfill({ contentType: 'image/png', body: STILL })
	);
	await page.route(/youtube/, (route) => route.abort());
	await page.goto('/');

	const wrap = page.locator('.card-wrap:has(img.yt-still)').first();
	await wrap.scrollIntoViewIfNeeded();
	await expect(wrap.locator('.card-bg')).toHaveClass(/card-bg__fade-in/);
	await page.waitForTimeout(500);
	await expect(page.locator('.card-wrap iframe')).toHaveCount(0);
});

test('youtube cards keep the still frame when reduced motion is on', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.route('https://i.ytimg.com/**', (route) =>
		route.fulfill({ contentType: 'image/png', body: STILL })
	);
	await page.route(/youtube/, (route) => route.abort());
	await page.goto('/');

	const wrap = page.locator('.card-wrap:has(img.yt-still)').first();
	await wrap.scrollIntoViewIfNeeded();
	await expect(wrap.locator('.card-bg')).toHaveClass(/card-bg__fade-in/);
	await page.waitForTimeout(500);
	await expect(page.locator('.card-wrap iframe')).toHaveCount(0);
});

/**
 * Skips when no video loops were built (they need ffmpeg: `node scripts/clips.js`).
 * @param {import('@playwright/test').Page} page
 */
async function skipWithoutLoops(page) {
	test.skip(
		(await page.locator('.card-wrap video, .card-wrap img.cover').count()) === 0,
		'no loops'
	);
}

test('loop cards show their poster first, then add the self-hosted video', async ({ page }) => {
	await page.route(/youtube|ytimg/, (route) => route.abort());
	await page.goto('/', { waitUntil: 'domcontentloaded' });
	await skipWithoutLoops(page);

	const wrap = page.locator('.card-wrap:has(img.cover)').first();
	await wrap.scrollIntoViewIfNeeded();
	const video = wrap.locator('video');
	// served from the site itself: the CSP's media-src is 'self'
	await expect(video).toHaveAttribute('src', /\/_app\/immutable\/assets\/.+\.mp4$/);
	expect(new URL(/** @type {string} */ (await video.getAttribute('src')), page.url()).host).toBe(
		new URL(page.url()).host
	);
	await expect(video).toHaveJSProperty('muted', true);
	await expect(video).toHaveAttribute('playsinline', '');
});

for (const [name, setup] of /** @type {const} */ ([
	[
		'data saver',
		(/** @type {import('@playwright/test').Page} */ page) =>
			page.addInitScript(() =>
				Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
			)
	],
	[
		'reduced motion',
		(/** @type {import('@playwright/test').Page} */ page) =>
			page.emulateMedia({ reducedMotion: 'reduce' })
	]
])) {
	test(`loop cards keep the poster when ${name} is on`, async ({ page }) => {
		await setup(page);
		await page.route(/youtube|ytimg/, (route) => route.abort());
		await page.goto('/');
		await skipWithoutLoops(page);

		const wrap = page.locator('.card-wrap:has(img.cover)').first();
		await wrap.scrollIntoViewIfNeeded();
		await expect(wrap.locator('.card-bg')).toHaveClass(/card-bg__fade-in/);
		await page.waitForTimeout(500);
		await expect(page.locator('.card-wrap video')).toHaveCount(0);
	});
}

test('double-clicking a card opens its url in a new tab', async ({ page, context }) => {
	const cache = JSON.parse(
		readFileSync(new URL('../src/lib/data/cache.json', import.meta.url), 'utf-8')
	);
	const card = cache.find((/** @type {{ url?: string }} */ c) => c.url);
	// answer the new tab with a stub so the test doesn't depend on the external site
	await context.route(card.url, (route) =>
		route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>stub</title>' })
	);
	await page.goto('/');

	const popup = page.waitForEvent('popup');
	await page
		.locator('.card-wrap')
		.and(page.getByRole('img', { name: card.title, exact: true }))
		.dblclick();
	const tab = await popup;
	expect(tab.url()).toBe(card.url);
	// opened with noopener, so the external site can't reach back into this tab
	expect(await tab.evaluate(() => window.opener)).toBeNull();
});

test('icon links open in a new tab without opener access', async ({ page }) => {
	await page.goto('/');
	const links = page.locator('div.icon > a');
	expect(await links.count()).toBeGreaterThan(0);
	for (const link of await links.all()) {
		await expect(link).toHaveAttribute('target', '_blank');
		await expect(link).toHaveAttribute('rel', /\bnoopener\b/);
	}
});

test('1rm page loads', async ({ page }) => {
	await page.goto('/1rm');

	await expect(page).toHaveTitle('1rm calculator');
	await expect(page.locator('h1')).toHaveText('1rm calculator');
	await expect(page.locator('.formula')).toHaveCount(7);
});

test('1rm shows default results', async ({ page }) => {
	await page.goto('/1rm');

	// defaults: weight 85.5, reps 5
	/** @param {string} name */
	const result = (name) => page.locator('.formula', { hasText: name }).locator('+ .formula-result');
	await expect(result('Elpey')).toHaveText('99.74');
	await expect(result('Brzycki')).toHaveText('96.20');
	// Wendler is an alias of Epley
	await expect(result('Wendler')).toHaveText('99.74');
});

test('1rm reacts to input', async ({ page }) => {
	await page.goto('/1rm');

	await page.fill('input[name="weight"]', '100');
	await page.fill('input[name="reps"]', '1');

	await expect(
		page.locator('.formula', { hasText: 'Elpey' }).locator('+ .formula-result')
	).toHaveText('103.33');
});

test('navigates between home and 1rm', async ({ page }) => {
	await page.goto('/');

	await page.getByRole('link', { name: '1rm calculator' }).click();
	await expect(page).toHaveURL(/\/1rm$/);

	await page.getByRole('link', { name: 'darthvid' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('h1').first()).toHaveText('darthvid');
});

test('homepage links match content.json', async ({ page }) => {
	const content = JSON.parse(
		readFileSync(new URL('../src/lib/data/content.json', import.meta.url), 'utf-8')
	);
	await page.goto('/');

	for (const { title, url } of [...content.links, ...content.projects]) {
		await expect(page.getByRole('link', { name: title, exact: true }).first()).toHaveAttribute(
			'href',
			url
		);
	}
});

test('dice page defaults to 2 dice', async ({ page }) => {
	await page.goto('/dice');

	await expect(page).toHaveTitle('dice roller');
	await expect(page.locator('h1')).toHaveText('dice roller');
	await expect(page.locator('input[name="count"]')).toHaveValue('2');
	await expect(page.locator('.die')).toHaveCount(2);
});

test('dice roll gives values 1-6 and a matching total', async ({ page }) => {
	await page.goto('/dice');

	await page.fill('input[name="count"]', '5');
	await expect(page.locator('.die')).toHaveCount(5);

	await page.getByRole('button', { name: 'roll' }).click();
	// button re-enables once the animation finishes
	await expect(page.getByRole('button', { name: 'roll' })).toBeEnabled();

	const values = await page
		.locator('.die')
		.evaluateAll((dice) => dice.map((d) => Number(d.dataset.value)));
	expect(values).toHaveLength(5);
	for (const v of values) {
		expect(v).toBeGreaterThanOrEqual(1);
		expect(v).toBeLessThanOrEqual(6);
	}
	await expect(page.locator('.total span')).toHaveText(String(values.reduce((a, b) => a + b, 0)));
});

test('fonts are self-hosted and allowed by the CSP', async ({ page }) => {
	// keep the test offline: YouTube players aren't what this checks
	await page.route(/youtube(-nocookie)?\.com|ytimg\.com|googlevideo\.com/, (route) =>
		route.abort()
	);
	/** @type {string[]} */
	const fontHosts = [];
	/** @type {string[]} */
	const cspErrors = [];
	page.on('request', (r) => {
		if (r.resourceType() === 'font' || /fonts\.(googleapis|gstatic)\.com/.test(r.url())) {
			fontHosts.push(new URL(r.url()).host);
		}
	});
	page.on('console', (m) => {
		if (/Content Security Policy/.test(m.text())) cspErrors.push(m.text());
	});
	await page.goto('/');
	await page.evaluate(() => document.fonts.ready);
	await expect
		.poll(() => page.evaluate(() => document.fonts.check('16px "Noto Sans JP"', 'サイト')))
		.toBe(true);
	expect(fontHosts.length).toBeGreaterThan(0);
	expect(new Set(fontHosts)).toEqual(new Set([new URL(page.url()).host]));
	expect(cspErrors).toEqual([]);
});

test('CSP allows no inline scripts except SvelteKit-hashed ones, with no violations', async ({
	page
}) => {
	// keep the test offline, but serve still frames: their <img onload="this.__e=event"> (from
	// Svelte's server render) must be allowed by the CSP's 'unsafe-hashes' entry
	await page.route('https://i.ytimg.com/**', (route) =>
		route.fulfill({ contentType: 'image/png', body: STILL })
	);
	await page.route(/youtube\.com|googlevideo\.com/, (route) => route.abort());
	await page.addInitScript(() => {
		/** @type {string[]} */
		const v = [];
		// @ts-ignore
		window.__cspViolations = v;
		document.addEventListener('securitypolicyviolation', (e) =>
			v.push(`${e.violatedDirective} ${e.blockedURI}`)
		);
	});
	for (const path of ['/', '/1rm', '/dice']) {
		await page.goto(path);
		const csp = await page
			.locator('meta[http-equiv="content-security-policy" i]')
			.getAttribute('content');
		const scriptSrc = csp?.split(';').find((d) => d.trim().startsWith('script-src')) ?? '';
		expect(scriptSrc).toContain("'sha256-");
		expect(scriptSrc).not.toContain("'unsafe-inline'");
		// SvelteKit's own (hashed) inline startup script ran: it sets a __sveltekit_* global ...
		await page.waitForFunction(() => Object.keys(window).some((k) => k.startsWith('__sveltekit_')));
		// @ts-ignore
		expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
		// ... but an injected inline script is blocked
		const ran = await page.evaluate(() => {
			const s = document.createElement('script');
			s.textContent = 'window.__injected = true';
			document.head.append(s);
			// @ts-ignore
			return window.__injected === true;
		});
		expect(ran).toBe(false);
	}
});
