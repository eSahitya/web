// On the offline page, list the books with text that `/sw.js` has saved on this device.
(async () => {
	const section = document.getElementById('saved-books');
	if(!section || !('caches' in window)){
		return;
	}

	// The unprefixed path of each saved part => its saved copy, preferring the current language.
	const parts = new Map();
	const language = window.location.pathname.split('/')[1];
	for(const name of (await caches.keys()).filter((name) => name.startsWith('pages-'))){
		const cache = await caches.open(name);
		for(const request of await cache.keys()){
			const match = new URL(request.url).pathname.match(/^\/(\w+)(\/ebooks\/.+\/text\/[^/]+)$/);
			if(match && (!parts.has(match[2]) || match[1] === language)){
				parts.set(match[2], {url: request.url, response: await cache.match(request)});
			}
		}
	}

	// Group the parts by book, in reading order for numbered chapters.
	const books = new Map();
	const paths = [...parts.keys()].sort((a, b) => a.localeCompare(b, undefined, {numeric: true}));
	for(const path of paths){
		const {url, response} = parts.get(path);
		const title = new DOMParser().parseFromString(await response.text(), 'text/html').title;
		const [book, ...rest] = title.split(' - ');
		const key = path.split('/text/')[0];

		if(!books.has(key)){
			books.set(key, {title: book, links: []});
		}
		books.get(key).links.push({url, label: rest.join(' - ') || book});
	}

	for(const book of books.values()){
		const heading = document.createElement('h3');
		heading.textContent = book.title;

		const list = document.createElement('ul');
		for(const {url, label} of book.links){
			const link = document.createElement('a');
			link.href = url;
			link.textContent = label;

			const item = document.createElement('li');
			item.append(link);
			list.append(item);
		}

		section.append(heading, list);
	}

	section.hidden = books.size === 0;
})();
