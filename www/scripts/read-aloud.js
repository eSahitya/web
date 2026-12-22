// Read-aloud for esahitya single-page books, using the browser's Web Speech API.
// Sentences are highlighted via the CSS Custom Highlight API, so the book DOM is never modified.
(() => {
	'use strict';

	if(!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)){
		return;
	}

	const SKIP_SECTIONS = 'colophon, imprint, copyright-page, titlepage, halftitlepage, endnotes';
	const MAX_CHUNK = 220;
	const STORE = 'esahitya-read-aloud';
	const synth = window.speechSynthesis;
	const hasHighlights = typeof Highlight !== 'undefined' && 'highlights' in CSS;

	let chunks = [];     // [{text, range}]
	let index = 0;       // chunk currently being (or next to be) read
	let state = 'idle';  // idle | playing | paused
	let token = 0;       // invalidates callbacks from cancelled utterances
	let current = null;  // keep a reference so Chrome doesn't garbage-collect the utterance
	let voices = [];

	const saved = (() => { try{ return JSON.parse(localStorage.getItem(STORE)) ?? {}; }catch{ return {}; } })();
	const prefs = { rate: saved.rate ?? 1, voice: saved.voice ?? '' };
	const savePrefs = () => { try{ localStorage.setItem(STORE, JSON.stringify(prefs)); }catch{} };

	// ---- Text extraction -------------------------------------------------------------------

	const isSkipped = (el) => {
		for(let n = el; n && n !== document.body; n = n.parentElement){
			const type = n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') ?? n.getAttribute('epub:type') ?? '';
			if(type.split(/\s+/).some(t => SKIP_SECTIONS.split(/,\s*/).includes(t))){
				return true;
			}
			if(n.localName === 'nav' || type.split(/\s+/).includes('noteref') || n.getAttribute('aria-hidden') === 'true'){
				return true;
			}
		}
		return false;
	};

	// Split text into [start, end) offsets: sentences ending in ।.?! (plus closing quotes),
	// with over-long sentences further split at commas and similar.
	const splitOffsets = (text) => {
		const out = [];
		const re = /[^।.?!॥]*[।.?!॥]+["'”’)\]]*\s*|[^।.?!॥]+$/g;
		let m;
		while((m = re.exec(text)) !== null){
			if(m[0] === ''){ re.lastIndex++; continue; }
			let start = m.index;
			const end = m.index + m[0].length;
			while(end - start > MAX_CHUNK){
				const slice = text.slice(start, start + MAX_CHUNK);
				const cut = Math.max(slice.lastIndexOf(', '), slice.lastIndexOf('; '), slice.lastIndexOf('— '), slice.lastIndexOf(' '));
				const at = start + (cut > 40 ? cut + 1 : MAX_CHUNK);
				out.push([start, at]);
				start = at;
			}
			out.push([start, end]);
		}
		return out;
	};

	const buildChunks = () => {
		const result = [];
		const blocks = document.querySelectorAll('main h1, main h2, main h3, main h4, main h5, main h6, main p, main li, main figcaption');

		for(const block of blocks){
			if(isSkipped(block) || block.querySelector('p, li')){
				continue;
			}

			const nodes = [];
			let text = '';
			const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
			for(let n = walker.nextNode(); n; n = walker.nextNode()){
				if(n.parentElement && isSkipped(n.parentElement)){
					continue;
				}
				nodes.push({ node: n, start: text.length });
				text += n.data;
			}

			const locate = (offset, isEnd) => {
				for(let i = nodes.length - 1; i >= 0; i--){
					const { node, start } = nodes[i];
					if(offset > start || (offset === start && !isEnd) || i === 0){
						return [node, Math.min(Math.max(offset - start, 0), node.length)];
					}
				}
				return null;
			};

			for(const [s, e] of splitOffsets(text)){
				const spoken = text.slice(s, e).replace(/\s+/g, ' ').trim();
				if(!/[\p{L}\p{N}]/u.test(spoken)){
					continue;
				}
				const a = locate(s, false), b = locate(e, true);
				if(!a || !b){
					continue;
				}
				const range = document.createRange();
				range.setStart(...a);
				range.setEnd(...b);
				result.push({ text: spoken, range });
			}
		}
		return result;
	};

	// ---- Playback --------------------------------------------------------------------------

	const pickVoice = () => voices.find(v => v.voiceURI === prefs.voice)
		?? voices.find(v => v.lang.toLowerCase().replace('_', '-').startsWith('hi'))
		?? null;

	const highlight = (i) => {
		if(!hasHighlights){ return; }
		CSS.highlights.delete('read-aloud');
		if(chunks[i]){
			CSS.highlights.set('read-aloud', new Highlight(chunks[i].range));
		}
	};

	const scrollInto = (i) => {
		const rect = chunks[i]?.range.getBoundingClientRect();
		if(rect && (rect.top < 80 || rect.bottom > window.innerHeight - 100)){
			window.scrollBy({ top: rect.top - window.innerHeight / 3, behavior: 'smooth' });
		}
	};

	const speakCurrent = () => {
		const my = ++token;
		synth.cancel();

		if(index >= chunks.length){
			stop();
			return;
		}

		const u = new SpeechSynthesisUtterance(chunks[index].text);
		const voice = pickVoice();
		u.lang = voice?.lang ?? 'hi-IN';
		if(voice){ u.voice = voice; }
		u.rate = prefs.rate;
		u.onend = () => {
			if(my !== token || state !== 'playing'){ return; }
			index++;
			speakCurrent();
		};
		u.onerror = (e) => {
			if(my !== token || e.error === 'canceled' || e.error === 'interrupted'){ return; }
			stop();
		};
		current = u;

		highlight(index);
		scrollInto(index);
		synth.speak(u);
	};

	const play = (from) => {
		if(chunks.length === 0){ chunks = buildChunks(); }
		if(typeof from === 'number'){ index = from; }
		state = 'playing';
		render();
		speakCurrent();
	};

	// Pause is implemented as cancel-and-resume-from-sentence: synth.pause() is unreliable on Android.
	const pause = () => {
		state = 'paused';
		token++;
		synth.cancel();
		render();
	};

	const stop = () => {
		state = 'idle';
		token++;
		synth.cancel();
		index = 0;
		if(hasHighlights){ CSS.highlights.delete('read-aloud'); }
		render();
	};

	const skip = (delta) => {
		if(chunks.length === 0){ chunks = buildChunks(); }
		index = Math.min(Math.max(index + delta, 0), chunks.length - 1);
		if(state === 'playing'){ speakCurrent(); }
		else{ highlight(index); scrollInto(index); }
	};

	// ---- UI --------------------------------------------------------------------------------

	const el = (tag, attrs = {}, ...kids) => {
		const n = document.createElementNS('http://www.w3.org/1999/xhtml', tag);
		for(const [k, v] of Object.entries(attrs)){ n.setAttribute(k, v); }
		n.append(...kids);
		return n;
	};

	const bar = el('div', { id: 'read-aloud', role: 'region', 'aria-label': 'Read aloud', hidden: 'hidden' });
	const btnPlay = el('button', { type: 'button', 'aria-label': 'Play' }, '▶');
	const btnPrev = el('button', { type: 'button', 'aria-label': 'Previous sentence' }, '⏮');
	const btnNext = el('button', { type: 'button', 'aria-label': 'Next sentence' }, '⏭');
	const btnStop = el('button', { type: 'button', 'aria-label': 'Stop and close' }, '✕');
	const rateSel = el('select', { 'aria-label': 'Speed' },
		...[0.7, 0.85, 1, 1.15, 1.3, 1.5].map(r => el('option', { value: String(r) }, r + '×')));
	const voiceSel = el('select', { 'aria-label': 'Voice' });
	const note = el('span', { class: 'read-aloud-note' });
	bar.append(btnPrev, btnPlay, btnNext, rateSel, voiceSel, btnStop, note);

	const opener = el('button', { type: 'button', id: 'read-aloud-open' }, '🔊 Listen');

	function render(){
		btnPlay.textContent = state === 'playing' ? '⏸' : '▶';
		btnPlay.setAttribute('aria-label', state === 'playing' ? 'Pause' : 'Play');
		bar.hidden = state === 'idle' && !bar.dataset.open;
		opener.hidden = !bar.hidden;
	}

	const loadVoices = () => {
		voices = synth.getVoices();
		const hindi = voices.filter(v => v.lang.toLowerCase().replace('_', '-').startsWith('hi'));
		const list = hindi.length ? hindi : voices;
		voiceSel.replaceChildren(...list.map(v => el('option', { value: v.voiceURI }, v.name + ' (' + v.lang + ')')));
		const chosen = pickVoice();
		if(chosen && list.includes(chosen)){ voiceSel.value = chosen.voiceURI; }
		note.textContent = hindi.length || voices.length === 0 ? '' : 'No Hindi voice installed on this device; install one in your system settings for best results.';
	};

	btnPlay.addEventListener('click', () => state === 'playing' ? pause() : play());
	btnPrev.addEventListener('click', () => skip(-1));
	btnNext.addEventListener('click', () => skip(1));
	btnStop.addEventListener('click', () => { delete bar.dataset.open; stop(); });
	rateSel.addEventListener('change', () => {
		prefs.rate = Number(rateSel.value); savePrefs();
		if(state === 'playing'){ speakCurrent(); }
	});
	voiceSel.addEventListener('change', () => {
		prefs.voice = voiceSel.value; savePrefs();
		if(state === 'playing'){ speakCurrent(); }
	});
	opener.addEventListener('click', () => { bar.dataset.open = '1'; play(); });

	// While the player is open, clicking a sentence starts reading from there.
	// The start is delayed slightly so a double-click (a dictionary lookup) can cancel it.
	let clickTimer = 0;
	document.addEventListener('dblclick', () => clearTimeout(clickTimer));
	document.addEventListener('click', (e) => {
		clearTimeout(clickTimer);
		if(e.detail > 1 || !bar.dataset.open || bar.contains(e.target) || e.target.closest('a, button, select')){ return; }
		if(!window.getSelection().isCollapsed){ return; }
		const pos = document.caretPositionFromPoint?.(e.clientX, e.clientY);
		const node = pos?.offsetNode ?? document.caretRangeFromPoint?.(e.clientX, e.clientY)?.startContainer;
		const offset = pos?.offset ?? document.caretRangeFromPoint?.(e.clientX, e.clientY)?.startOffset;
		if(!node){ return; }
		if(chunks.length === 0){ chunks = buildChunks(); }
		const hit = chunks.findIndex(c => {
			try{ return c.range.comparePoint(node, offset) === 0; }catch{ return false; }
		});
		if(hit >= 0){ clickTimer = setTimeout(() => play(hit), 300); }
	});

	window.addEventListener('pagehide', () => synth.cancel());

	rateSel.value = String(prefs.rate);
	loadVoices();
	synth.addEventListener?.('voiceschanged', loadVoices);

	const mount = () => {
		// Nothing readable here (table of contents, colophon, ...): don't show a player.
		chunks = buildChunks();
		if(chunks.length === 0){ return; }
		document.body.append(opener, bar);
		render();
	};
	if(document.readyState === 'loading'){
		document.addEventListener('DOMContentLoaded', mount);
	}
	else{
		mount();
	}
})();
