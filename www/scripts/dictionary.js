// Double-click a word in a book to look it up in Wiktionary (Hindi entries, English definitions).
(() => {
	'use strict';

	const API = 'https://en.wiktionary.org/api/rest_v1/page/definition/';
	const WIKI = 'https://en.wiktionary.org/wiki/';
	const XHTML = 'http://www.w3.org/1999/xhtml';
	const NUKTA = '\u093C';
	const NUKTA_LETTERS = new Set(['क', 'ख', 'ग', 'ज', 'ड', 'ढ', 'फ']);
	const MAX_REQUESTS = 14;

	// Common Hindi inflection endings and the endings of the dictionary form they may come from.
	const SUFFIXES = [
		['ियों', ['ी', 'ि']], ['ियाँ', ['ी']], ['ियां', ['ी']], ['ाओं', ['ा']], ['ाएँ', ['ा']], ['ाएं', ['ा']],
		['ेंगे', ['ना']], ['ेंगी', ['ना']], ['ेगा', ['ना']], ['ेगी', ['ना']],
		['ों', ['', 'ा', 'ी']], ['ओं', ['', 'ा']], ['ें', ['', 'ा']],
		['ता', ['ना']], ['ती', ['ना']], ['ते', ['ना']], ['या', ['ना']],
		['े', ['ा', 'ना']], ['ी', ['ा', '', 'ना']], ['ा', ['ना']],
	];


	// ---- Phonetic Latin spelling -------------------------------------------------------------
	// A readable spelling of how the word sounds (aa, ee, oo, ...), not a scholarly scheme.
	// Hindi drops many inherent "a" vowels when spoken (कमल is "kamal"), so schwa deletion is applied.

	const CONSONANTS = {
		'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
		'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
		'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
		'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
	};
	const WITH_NUKTA = { 'क': 'q', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f' };
	const INDEPENDENT_VOWELS = {
		'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
		'ऑ': 'o', 'ऍ': 'e',
	};
	const MATRAS = {
		'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
		'ॉ': 'o', 'ॅ': 'e',
	};
	const VIRAMA = '\u094D';

	const romanize = (input) => {
		const chars = [...input.normalize('NFC')];
		const n = chars.length;
		const units = [];  // {onset, vowel, inherent, nasal}
		let i = 0;

		while(i < n){
			const c = chars[i];

			if(INDEPENDENT_VOWELS[c] !== undefined){
				units.push({ onset: '', vowel: INDEPENDENT_VOWELS[c], inherent: false, nasal: '' });
				i++;
			}
			else if(CONSONANTS[c] !== undefined){
				let onset = '';
				let j = i;
				let endsWithVirama = false;
				for(;;){
					const ch = chars[j++];
					let r = CONSONANTS[ch];
					if(chars[j] === NUKTA){
						r = WITH_NUKTA[ch] ?? r;
						j++;
					}
					onset += r;
					endsWithVirama = false;
					if(chars[j] === VIRAMA){
						j++;
						endsWithVirama = true;
						if(CONSONANTS[chars[j]] !== undefined){ continue; }
					}
					break;
				}
				onset = onset.replace(/jny$/, 'gy');

				let vowel = 'a', inherent = true;
				if(endsWithVirama){
					vowel = ''; inherent = false;
				}
				else if(MATRAS[chars[j]] !== undefined){
					vowel = MATRAS[chars[j]]; inherent = false; j++;
				}
				units.push({ onset, vowel, inherent, nasal: '' });
				i = j;
			}
			else if(c === 'ं' || c === 'ँ' || c === 'ः'){
				const last = units[units.length - 1];
				if(last){ last.nasal = c === 'ः' ? 'h' : (c === 'ँ' ? 'n' : 'anusvara'); }
				i++;
			}
			else if(c === NUKTA || c === VIRAMA || c === 'ऽ'){
				i++;
			}
			else{
				units.push({ onset: c, vowel: '', inherent: false, nasal: '', literal: true });
				i++;
			}
		}

		// Schwa deletion: drop the final inherent "a" (except after a cluster ending in y, as in सत्य),
		// then medial ones between two vowels, working right to left (कमल, रमज़ान, समझना).
		const count = units.length;
		const hasVowel = (u) => u !== undefined && (u.vowel !== '' || u.literal);
		if(count > 1){
			const last = units[count - 1];
			if(last.inherent && !(last.onset.length > 1 && last.onset.endsWith('y'))){
				last.vowel = '';
			}
			for(let k = count - 2; k >= 1; k--){
				const u = units[k];
				if(u.inherent && u.vowel === 'a' && u.onset !== '' && hasVowel(units[k - 1]) && hasVowel(units[k + 1])){
					u.vowel = '';
				}
			}
		}

		let out = '';
		units.forEach((u, k) => {
			out += u.onset + u.vowel;
			if(u.nasal === 'h'){ out += 'h'; }
			else if(u.nasal === 'n'){ out += 'n'; }
			else if(u.nasal === 'anusvara'){
				out += /^(p|b|m)/.test(units[k + 1]?.onset ?? '') ? 'm' : 'n';
			}
		});
		return out;
	};

	// Carry nuktas found on a dictionary headword over to the word as written, so रमजान sounds like रमज़ान.
	const applyNuktas = (written, found) => {
		const w = [...written.normalize('NFC')], f = [...found.normalize('NFC')];
		let out = '', a = 0, b = 0;
		while(a < w.length && b < f.length){
			if(f[b] === w[a]){ out += w[a]; a++; b++; }
			else if(f[b] === NUKTA){ out += NUKTA; b++; }
			else{ break; }
		}
		return out + w.slice(a).join('');
	};

	if(typeof document === 'undefined'){
		module.exports = { romanize, applyNuktas };
		return;
	}

	const cache = new Map();
	let popup = null;
	let controller = null;

	// ---- Lookup ----------------------------------------------------------------------------

	// Variants with a nukta added after the letters that commonly carry one in Urdu-origin words.
	const nuktaVariants = (word) => {
		const spots = [];
		[...word].forEach((ch, i, arr) => {
			if(NUKTA_LETTERS.has(ch) && arr[i + 1] !== NUKTA){ spots.push(i); }
		});
		const chosen = spots.slice(0, 4);
		const out = [];
		for(let mask = 1; mask < (1 << chosen.length); mask++){
			const chars = [...word];
			let result = '';
			chars.forEach((ch, i) => {
				result += ch;
				const k = chosen.indexOf(i);
				if(k >= 0 && (mask & (1 << k))){ result += NUKTA; }
			});
			out.push(result);
		}
		return out.sort((a, b) => [...a].length - [...b].length);
	};

	const stems = (word) => {
		const out = [];
		for(const [suffix, replacements] of SUFFIXES){
			if(word.endsWith(suffix) && [...word].length - [...suffix].length >= 2){
				const base = word.slice(0, word.length - suffix.length);
				for(const r of replacements){ out.push(base + r); }
			}
		}
		return [...new Set(out)];
	};

	const textOf = (html) => new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();

	const isFormOf = (entry) => entry.every(group => group.definitions.every(d => /\bform of\b/i.test(d)));

	// Returns the Hindi entry for a single spelling as [{pos, definitions: [text]}], or null.
	const fetchEntry = async (word, signal) => {
		if(cache.has(word)){ return cache.get(word); }
		const response = await fetch(API + encodeURIComponent(word), { signal, headers: { Accept: 'application/json' } });
		let entry = null;
		if(response.ok){
			const data = await response.json();
			entry = (data.hi ?? []).map(group => ({
				pos: group.partOfSpeech,
				definitions: group.definitions.map(d => textOf(d.definition)).filter(Boolean),
			})).filter(group => group.definitions.length > 0);
			if(entry.length === 0){ entry = null; }
		}
		else if(response.status !== 404){
			throw new Error('HTTP ' + response.status);
		}
		cache.set(word, entry);
		return entry;
	};

	// Try the word as written, then with nuktas, then its likely dictionary forms.
	const lookup = async (original, signal) => {
		const word = original.normalize('NFC');
		const bases = [word, ...stems(word)];
		let requests = 0;
		let fallback = null;

		for(const base of bases){
			for(const candidate of [base, ...nuktaVariants(base)]){
				if(requests++ >= MAX_REQUESTS){ return fallback; }
				const entry = await fetchEntry(candidate, signal);
				if(!entry){ continue; }
				const result = { word: candidate, entry };
				if(!isFormOf(entry)){ return result; }
				fallback ??= result;
			}
		}
		return fallback;
	};

	// ---- Finding the word under the pointer --------------------------------------------------

	const wordAt = (x, y) => {
		const pos = document.caretPositionFromPoint?.(x, y);
		let node = pos?.offsetNode, offset = pos?.offset;
		if(!node){
			const r = document.caretRangeFromPoint?.(x, y);
			node = r?.startContainer; offset = r?.startOffset;
		}
		if(!node || node.nodeType !== Node.TEXT_NODE){ return null; }

		const text = node.data;
		let start = -1, end = -1;
		if(typeof Intl !== 'undefined' && Intl.Segmenter){
			for(const seg of new Intl.Segmenter('hi', { granularity: 'word' }).segment(text)){
				const s = seg.index, e = s + seg.segment.length;
				if(seg.isWordLike && offset >= s && offset <= e){ start = s; end = e; break; }
			}
		}
		else{
			for(const m of text.matchAll(/[\p{L}\p{M}]+/gu)){
				if(offset >= m.index && offset <= m.index + m[0].length){ start = m.index; end = start + m[0].length; break; }
			}
		}
		if(start < 0){ return null; }

		const word = text.slice(start, end).replace(/[^\p{L}\p{M}]/gu, '');
		if(!/[\u0900-\u097F]/.test(word)){ return null; }

		const range = document.createRange();
		range.setStart(node, start);
		range.setEnd(node, end);
		return { word, range };
	};

	// ---- Popup -----------------------------------------------------------------------------

	const el = (tag, attrs = {}, ...kids) => {
		const n = document.createElementNS(XHTML, tag);
		for(const [k, v] of Object.entries(attrs)){ n.setAttribute(k, v); }
		n.append(...kids);
		return n;
	};

	const closePopup = () => {
		controller?.abort();
		popup?.remove();
		popup = null;
	};

	const place = (range) => {
		const rect = range.getBoundingClientRect();
		const width = popup.offsetWidth;
		const left = Math.max(8, Math.min(rect.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - width - 8));
		popup.style.left = left + 'px';
		popup.style.top = (rect.bottom + window.scrollY + 8) + 'px';
	};

	const show = (range, ...content) => {
		popup.replaceChildren(...content);
		place(range);
	};

	const heading = (word, from) => {
		const close = el('button', { type: 'button', class: 'dict-close', 'aria-label': 'Close' }, '✕');
		close.addEventListener('click', closePopup);
		return el('div', { class: 'dict-head' },
			el('strong', { lang: 'hi' }, word),
			from ? el('span', { class: 'dict-from', lang: 'hi' }, ' (for ' + from + ')') : '',
			close);
	};

	const phonetic = (word) => el('div', { class: 'dict-phonetic' }, romanize(word));

	const credit = (word) => {
		const link = el('a', { href: WIKI + encodeURIComponent(word) + '#Hindi', target: '_blank', rel: 'noopener' }, 'Wiktionary');
		return el('div', { class: 'dict-credit' }, 'From ', link, ' (CC BY-SA)');
	};

	const openFor = async ({ word, range }) => {
		closePopup();
		controller = new AbortController();
		const { signal } = controller;

		popup = el('div', { id: 'dict-popup', role: 'dialog', 'aria-label': 'Dictionary' });
		document.body.append(popup);
		show(range, heading(word), phonetic(word), el('p', { class: 'dict-status' }, 'Looking up…'));

		try{
			const result = await lookup(word, signal);
			if(signal.aborted){ return; }

			if(!result){
				const search = el('a', { href: 'https://en.wiktionary.org/w/index.php?search=' + encodeURIComponent(word), target: '_blank', rel: 'noopener' }, 'Search Wiktionary');
				show(range, heading(word), phonetic(word), el('p', { class: 'dict-status' }, 'No entry found. ', search));
				return;
			}

			const groups = result.entry.slice(0, 3).map(group => el('div', { class: 'dict-group' },
				el('div', { class: 'dict-pos' }, group.pos),
				el('ol', {}, ...group.definitions.slice(0, 4).map(d => el('li', {}, d)))));
			show(range, heading(result.word, result.word === word.normalize('NFC') ? null : word), phonetic(applyNuktas(word, result.word)), ...groups, credit(result.word));
		}
		catch(error){
			if(signal.aborted){ return; }
			show(range, heading(word), phonetic(word), el('p', { class: 'dict-status' }, 'Couldn’t reach the dictionary. Check your connection and try again.'));
		}
		popup?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
	};

	document.addEventListener('dblclick', (e) => {
		const target = e.target;
		if(!(target instanceof Element) || !target.closest('main') || target.closest('#dict-popup, #read-aloud, #read-aloud-open, a, button, select, input, nav, header, footer')){
			return;
		}
		const hit = wordAt(e.clientX, e.clientY);
		if(!hit){ return; }

		// Show which word was looked up.
		const selection = window.getSelection();
		selection.removeAllRanges();
		selection.addRange(hit.range);

		openFor(hit);
	});

	document.addEventListener('click', (e) => {
		if(popup && !popup.contains(e.target)){ closePopup(); }
	});
	document.addEventListener('keydown', (e) => {
		if(e.key === 'Escape'){ closePopup(); }
	});
})();
