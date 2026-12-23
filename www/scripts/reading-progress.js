// Remember where the reader got to in each book, in this browser only.
// On book text pages the position is saved as the reader scrolls. On the book page, the
// "Read/Listen Online" button is pointed at that position.
(() => {
	'use strict';

	const STORE = 'esahitya-reading-progress';
	const RESUME = '#resume';
	const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li';
	// Reading these sections doesn't count as progress, so that a look at the imprint doesn't lose the reader's place.
	const SKIP_SECTIONS = ['titlepage', 'halftitlepage', 'imprint', 'colophon', 'copyright-page', 'endnotes', 'toc'];

	const load = () => {
		try{ return JSON.parse(localStorage.getItem(STORE)) ?? {}; }catch{ return {}; }
	};

	// Pages may be served under a language prefix, like `/hi/ebooks/...`. Positions are stored without it, so they carry across languages.
	const LANG_PREFIX = /^\/(en|hi)(?=\/)/;
	const langPrefix = location.pathname.match(LANG_PREFIX)?.[0] ?? '';
	const path = location.pathname.replace(LANG_PREFIX, '');
	const pathMatch = path.match(/^(\/ebooks\/.+?)\/text\//);

	// ---- Book page ---------------------------------------------------------------------------

	if(!pathMatch){
		const link = document.querySelector('a.read-online');
		if(!link){ return; }
		const textUrl = link.getAttribute('href');
		const bookUrl = textUrl.replace(LANG_PREFIX, '').replace(/\/text$/, '');

		const update = () => {
			const url = load()[bookUrl]?.url;
			// Only ever link within this book, whatever is in storage.
			const isValid = typeof url === 'string' && url.startsWith(bookUrl + '/text/');
			link.setAttribute('href', isValid ? langPrefix + url + RESUME : textUrl);
		};

		update();
		// The page may be restored from the back/forward cache after the reader has moved on.
		window.addEventListener('pageshow', update);
		return;
	}

	// ---- Book text pages ---------------------------------------------------------------------

	const bookUrl = pathMatch[1];

	const isSkipped = (el) => {
		for(let n = el; n; n = n.parentElement){
			const types = (n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') ?? n.getAttribute('epub:type') ?? '').split(/\s+/);
			if(n.localName === 'nav' || n.localName === 'header' || n.localName === 'footer' || types.some(t => SKIP_SECTIONS.includes(t))){
				return true;
			}
		}
		return false;
	};

	// Positions are relative to a section, which has the same ID on its chapter page and on the single-page view.
	const getBlocks = (section) => [...section.querySelectorAll(BLOCKS)].filter(b => b.closest('section[id]') === section);

	const textNodes = (block) => {
		const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
		const nodes = [];
		while(walker.nextNode()){ nodes.push(walker.currentNode); }
		return nodes;
	};

	// The on-screen rectangle of the character at `offset` in the block's text.
	const charRect = (nodes, offset) => {
		for(const node of nodes){
			if(offset < node.length){
				const range = document.createRange();
				range.setStart(node, offset);
				range.setEnd(node, offset + 1);
				return range.getClientRects()[0] ?? null;
			}
			offset -= node.length;
		}
		return null;
	};

	// Find the first character on the first line that starts at or below the top of the screen.
	const currentPosition = () => {
		for(const section of document.querySelectorAll('section[id]')){
			const blocks = getBlocks(section);
			for(let i = 0; i < blocks.length; i++){
				const block = blocks[i];
				if(block.getBoundingClientRect().bottom <= 0 || isSkipped(block)){ continue; }

				const nodes = textNodes(block);
				const text = block.textContent;
				let low = 0;
				let high = text.length;
				while(low < high){
					const mid = Math.floor((low + high) / 2);
					// Characters with no rectangle (collapsed white space) count as above the screen.
					const rect = charRect(nodes, mid);
					if(rect !== null && rect.top >= -1){ high = mid; }
					else{ low = mid + 1; }
				}
				if(low >= text.length){ continue; }

				return { section: section.id, block: i, offset: low, snippet: text.slice(low, low + 40) };
			}
		}
		return null;
	};

	// Only save after new scrolling, so that an old tab doesn't overwrite progress made since in another one.
	let hasScrolled = false;
	let timer = 0;

	const save = () => {
		clearTimeout(timer);
		if(!hasScrolled){ return; }
		hasScrolled = false;
		// The links out of the book are at the top, so readers scroll up there to leave. Keep their place when they do.
		const header = document.querySelector('header');
		if(header && header.getBoundingClientRect().bottom > 0){ return; }
		const position = currentPosition();
		if(position === null){ return; }
		const all = load();
		all[bookUrl] = { url: path, ...position, updatedAt: new Date().toISOString() };
		try{ localStorage.setItem(STORE, JSON.stringify(all)); }catch{}
	};

	const restore = () => {
		const saved = load()[bookUrl];
		if(!saved){ return; }
		const section = document.getElementById(saved.section);
		if(!section){ return; }

		const blocks = getBlocks(section);
		let block = blocks[saved.block];
		let offset = saved.offset;

		// If the text has been edited since the position was saved, look for the words that were there.
		if(saved.snippet && !block?.textContent.startsWith(saved.snippet, offset)){
			const moved = blocks.find(b => b.textContent.includes(saved.snippet));
			if(moved){
				block = moved;
				offset = moved.textContent.indexOf(saved.snippet);
			}
		}

		if(!block){
			section.scrollIntoView();
			return;
		}

		const rect = charRect(textNodes(block), Math.min(offset, block.textContent.length - 1)) ?? block.getBoundingClientRect();
		window.scrollBy({ top: rect.top, behavior: 'instant' });
	};

	const start = () => {
		window.addEventListener('scroll', () => {
			hasScrolled = true;
			clearTimeout(timer);
			timer = setTimeout(save, 500);
		}, { passive: true });
		window.addEventListener('pagehide', save);
		document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden'){ save(); } });
	};

	if(location.hash !== RESUME){
		start();
		return;
	}

	// Drop the marker, so that reloading the page doesn't jump back to an older position.
	history.replaceState(history.state, '', location.pathname + location.search);

	// Wait for styles and fonts, which change where lines fall. Don't move a reader who has already started scrolling.
	let interrupted = false;
	const interrupt = () => { interrupted = true; };
	const inputs = ['wheel', 'touchstart', 'keydown', 'mousedown'];
	inputs.forEach(type => window.addEventListener(type, interrupt, { passive: true }));

	const resume = async () => {
		await document.fonts.ready;
		if(!interrupted){ restore(); }
		inputs.forEach(type => window.removeEventListener(type, interrupt));
		start();
	};

	if(document.readyState === 'complete'){ resume(); }
	else{ window.addEventListener('load', resume); }
})();
