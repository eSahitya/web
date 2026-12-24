// Turn on offline reading. See `/sw.js`.
if('serviceWorker' in navigator){
	window.addEventListener('load', () => {
		const firstVisit = !navigator.serviceWorker.controller;

		navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((registration) => {
			if(firstVisit){
				registration.active.postMessage({
					type: 'save-page',
					url: window.location.href,
					assets: performance.getEntriesByType('resource').map((entry) => entry.name),
				});
			}
		}).catch((error) => console.warn('Offline reading is unavailable:', error));
	});
}
