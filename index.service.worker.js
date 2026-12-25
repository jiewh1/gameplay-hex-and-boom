// Saves the whole game on the first visit so that it opens offline afterwards.
//
// This replaces the service worker that Godot generates. Godot's version only
// saves the engine and game data on a second visit, and can't open the bare
// folder address (/hex-and-boom/) offline.
//
// tools/finish_web_build.py fills in FILES, which maps each file to its SHA-256.
const FILES = {
 "LilitaOne-Regular.ttf": "f5b641c45c69d772ee4eda687bc9fda411d5cad6b0b45371491da4580cbc8d59",
 "index.144x144.png": "cef88dd42a816c73c282901e2a722946e0637b7d49734a31932178338137936a",
 "index.180x180.png": "686824171b371aea0f17f32c53803fa68da58bc83d1f5a255bca97f4d9d9a4fd",
 "index.512x512.png": "a554a4c0400660aebf02ae1eb85ce1a6d83a36e43a81e2063b8df126f7164cf9",
 "index.apple-touch-icon.png": "2d6402ba14566656e7e1c51db49aacabbeec4e23253dfdae3a8e4a35798de11a",
 "index.audio.position.worklet.js": "9563a71ccf01e408b2ca37f5a0c9945a49f03c24971c3c7b88bc0c8f047a74a9",
 "index.audio.worklet.js": "5b476a9c9ce642c0ee4256436d1bc31d9c38f868aca0f9a8e2a57c18d2dec2a3",
 "index.html": "ec7b91606bacd26c0aa382ba35f57bf2a3e2c1b685d44349a18a970deb41428b",
 "index.icon.png": "6932af55924f5268ea5b087387cf14a9bcd13875a8c31942645d709ce3b77d51",
 "index.js": "c430d0e8fbfdbb756b1809ef7b5bb5a3131325ed100bd23c8ff9f353129bbd16",
 "index.manifest.json": "2092be4b39f26f54eb4179855b61927aa430a1bd5dc09eb92391883075a2d72e",
 "index.pck": "ea2eb5211800731d199962d9e4692b4407ccf21f6f9b4d5792247eac97f641f2",
 "index.png": "3cb4495c0b98dfbe4b663cbf2b6836473572339beb66d902367893162a70be0e",
 "index.wasm": "ff9a6dd128625680e56144c68144397c3ae8118f7b4af23ade85e5adee4446e0"
};
const VERSION = '71fb76d5ca7c';

const SCOPE = self.registration.scope;
// Every site on github.io/<user> shares one store, so keep to our own part of it.
const CACHE_PREFIX = `hex-and-boom ${SCOPE} `;
const CACHE_NAME = CACHE_PREFIX + VERSION;

async function sha256(response) {
	const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Keep files that haven't changed, so an update doesn't download the engine again.
async function findSaved(file, hash) {
	for (const name of await caches.keys()) {
		if (name.startsWith(CACHE_PREFIX)) {
			const saved = await (await caches.open(name)).match(SCOPE + file);
			if (saved && await sha256(saved.clone()) === hash) {
				return saved;
			}
		}
	}
	return null;
}

async function save(file, hash) {
	let response = await findSaved(file, hash);
	if (!response) {
		// 'no-cache' reuses what the page just downloaded if the server says it is current.
		response = await fetch(SCOPE + file, { cache: 'no-cache' });
		// A half-published update must not be saved. The browser retries on a later visit.
		if (!response.ok || await sha256(response.clone()) !== hash) {
			throw new Error(`${file} does not match version ${VERSION}`);
		}
	}
	await (await caches.open(CACHE_NAME)).put(SCOPE + file, response);
}

self.addEventListener('install', (event) => {
	event.waitUntil(Promise.all(Object.entries(FILES).map(([file, hash]) => save(file, hash))));
});

self.addEventListener('activate', (event) => {
	event.waitUntil(caches.keys().then((names) => Promise.all(names
		.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
		.map((name) => caches.delete(name)))));
});

self.addEventListener('fetch', (event) => {
	const url = event.request.url.split(/[?#]/)[0];
	if (event.request.method !== 'GET' || !url.startsWith(SCOPE)) {
		return;
	}
	const file = url.slice(SCOPE.length) || 'index.html';
	if (Object.hasOwn(FILES, file)) {
		event.respondWith(caches.open(CACHE_NAME)
			.then((cache) => cache.match(SCOPE + file))
			.then((saved) => saved || fetch(event.request)));
	}
});

// The page sends 'update' when the player accepts a new version, then reloads.
self.addEventListener('message', (event) => {
	if (event.data === 'update') {
		event.waitUntil(self.skipWaiting().then(() => self.clients.claim()));
	}
});
