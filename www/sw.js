/*
 * Service worker: lets the site open without a connection.
 *
 * - Pages: fetched from the network first, so readers see new deploys at once. A copy of each reading
 *   page is kept and used when the network is unavailable.
 * - Styles, scripts, fonts and images: saved copies are used to save time and to work offline.
 *
 * Change `VERSION` to throw away everything saved by earlier versions.
 */
'use strict';

const VERSION = 'v1';
const PAGES = `pages-${VERSION}`;
const ASSETS = `assets-${VERSION}`;
const OFFLINE = `offline-${VERSION}-3`; // Raise the number when the offline page changes.
const META = `meta-${VERSION}`;

const LANGUAGES = ['en', 'hi']; // Keep in sync with `I18n::LANGUAGES`.
const MAX_PAGES = 200;
const MAX_ASSETS = 300;
const SLOW_NETWORK_MS = 10000;

// Only public reading pages are kept. Settings, accounts, and forms are never saved.
const SAVED_PAGE = new RegExp(`^/(${LANGUAGES.join('|')})/($|ebooks(/|$)|authors/|collections(/|$)|about(/|$))`);
const ASSET = /\.(css|js|woff2?|ttf|otf|png|jpe?g|avif|webp|gif|svg|ico)$/;

self.addEventListener('install', (event) => {
	event.waitUntil(precacheOfflinePages().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
	const current = [PAGES, ASSETS, OFFLINE, META];

	event.waitUntil(caches.keys()
		.then((names) => Promise.all(names.filter((name) => !current.includes(name)).map((name) => caches.delete(name))))
		.then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
	const request = event.request;
	const url = new URL(request.url);

	if(request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')){
		return;
	}

	if(ASSET.test(url.pathname)){
		event.respondWith(asset(event, request, url));
	}
	else if(request.mode === 'navigate' && !/\.(?!xhtml$)[A-Za-z0-9]{1,6}$/.test(url.pathname)){
		// Downloads such as `.epub` are left to the browser.
		event.respondWith(page(event, request, url));
	}
});

// The first page a reader opens loads before this worker is in control, so the page asks for it to be saved.
self.addEventListener('message', (event) => {
	if(event.data?.type !== 'save-page'){
		return;
	}

	const url = new URL(event.data.url);
	const assets = event.data.assets.filter((asset) => {
		const assetUrl = new URL(asset);
		return assetUrl.origin === self.location.origin && ASSET.test(assetUrl.pathname);
	});

	const work = [saveAssets(ASSETS, assets)];
	if(url.origin === self.location.origin && SAVED_PAGE.test(url.pathname)){
		work.push(fetch(url.href).then((response) => savePage(url, response)));
	}

	event.waitUntil(Promise.allSettled(work));
});

async function precacheOfflinePages(){
	const cache = await caches.open(OFFLINE);

	for(const language of LANGUAGES){
		const path = `/${language}/offline`;
		// Without credentials, so that fetching `/hi/offline` doesn't set the reader's language cookie to Hindi.
		const response = await fetch(path, {cache: 'reload', credentials: 'omit'});
		if(!response.ok){
			throw new Error(`Could not fetch ${path}: ${response.status}`);
		}

		await cache.put(path, response.clone());

		// Save the styles, scripts and fonts that the offline page uses.
		const html = await response.text();
		const assets = [...html.matchAll(/(?:href|src)="(\/(?:css|scripts|fonts|images)\/[^"]+)"/g)].map((match) => match[1]);
		await saveAssets(OFFLINE, assets);
	}
}

async function saveAssets(cacheName, assets){
	const cache = await caches.open(cacheName);

	await Promise.allSettled(assets.map(async (asset) => {
		if(!await cache.match(asset)){
			await cache.add(asset);
		}
	}));
}

async function page(event, request, url){
	const language = url.pathname.split('/')[1];
	if(LANGUAGES.includes(language)){
		event.waitUntil(caches.open(META).then((cache) => cache.put('/last-language', new Response(language))));
	}

	const network = fetch(request).then((response) => {
		// Save in the background: a failure to save, such as full storage, must not look like being offline.
		if(SAVED_PAGE.test(url.pathname)){
			event.waitUntil(savePage(url, response.clone()).catch((error) => console.warn('Could not save page:', error)));
		}
		return response;
	});
	event.waitUntil(network.catch(() => {}));

	const saved = await caches.match(url.href, {cacheName: PAGES});

	try{
		if(!saved){
			return await network;
		}

		// On a very slow connection, show the saved copy instead of waiting.
		const slow = new Promise((resolve) => setTimeout(() => resolve(saved), SLOW_NETWORK_MS));
		return await Promise.race([network, slow]);
	}
	catch{
		return saved ?? await offlineFallback(url);
	}
}

async function savePage(url, response){
	// Redirects and errors are not saved.
	if(!response.ok || response.redirected){
		return;
	}

	const cache = await caches.open(PAGES);
	await cache.put(url.href, response);
	await trim(cache, MAX_PAGES);
}

async function offlineFallback(url){
	const last = await caches.match('/last-language', {cacheName: META});
	const preferred = last ? await last.text() : LANGUAGES[0];
	const languages = [preferred, ...LANGUAGES.filter((language) => language !== preferred)];
	const prefix = url.pathname.split('/')[1];

	// Links inside books have no language prefix, and the server's redirect is not available offline.
	if(!LANGUAGES.includes(prefix)){
		for(const language of languages){
			const target = `${url.origin}/${language}${url.pathname}${url.search}`;
			if(await caches.match(target, {cacheName: PAGES})){
				return Response.redirect(target, 302);
			}
		}
	}

	return await caches.match(`/${LANGUAGES.includes(prefix) ? prefix : preferred}/offline`, {cacheName: OFFLINE}) ?? Response.error();
}

async function asset(event, request, url){
	const saved = await caches.match(request);

	// A `?v=` or `?version=` URL changes whenever the file does, so a saved copy is always right.
	if(saved && (url.searchParams.has('v') || url.searchParams.has('version'))){
		return saved;
	}

	// Otherwise use the saved copy now and check for a newer one in the background.
	const network = fetch(request, saved ? {cache: 'no-cache'} : {}).then(async (response) => {
		if(response.status === 200){
			const cache = await caches.open(ASSETS);
			await cache.put(request, response.clone());
			await trim(cache, MAX_ASSETS);
		}
		return response;
	});
	event.waitUntil(network.catch(() => {}));

	return saved ?? network;
}

// Remove the oldest entries. Saving an entry again moves it to the end of the list.
async function trim(cache, limit){
	const keys = await cache.keys();
	await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)));
}
