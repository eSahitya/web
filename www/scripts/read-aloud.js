// Read-aloud for esahitya book pages.
// A paragraph with a narrated clip (`/audio/<narrator>/<data-tts hash>.mp3`) plays that clip; anything without one is
// read sentence by sentence with the browser's Web Speech API. A missing clip is just a 404, so clips can be added on the
// server at any time without touching the pages.
// Highlighting uses the CSS Custom Highlight API, so the book DOM is never modified.
(() => {
	'use strict';

	if(!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)){
		return;
	}

	const NARRATOR_URL = '/audio/v1/';
	const NARRATOR = 'narrator'; // the voice menu's value for the narrated clips
	const SKIP_SECTIONS = 'colophon, imprint, copyright-page, titlepage, halftitlepage, endnotes';
	const MAX_CHUNK = 220;
	const STORE = 'esahitya-read-aloud';
	const synth = window.speechSynthesis;
	const hasHighlights = typeof Highlight !== 'undefined' && 'highlights' in CSS;

	let chunks = [];     // [{text, range, hash, first, last}]: a sentence, and the first and last chunk of its paragraph
	let index = 0;       // chunk currently being (or next to be) read
	let state = 'idle';  // idle | playing | paused
	let token = 0;       // invalidates callbacks from cancelled utterances
	let current = null;  // keep a reference so Chrome doesn't garbage-collect the utterance
	let voices = [];
	let mode = 'speech'; // speech | clip: how the current chunk is being read
	let narratorFound = false;

	const saved = (() => { try{ return JSON.parse(localStorage.getItem(STORE)) ?? {}; }catch{ return {}; } })();
	// `narrator`: prefer narrated clips where they exist. `voice`: the browser voice for everything else.
	const prefs = { rate: saved.rate ?? 1, voice: saved.voice ?? '', narrator: saved.narrator ?? true };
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

			const hash = block.getAttribute('data-tts');
			const first = result.length;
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
				result.push({ text: spoken, range, hash, first, heading: /^h[1-6]$/.test(block.localName) });
			}
			for(let i = first; i < result.length; i++){
				result[i].last = result.length - 1;
			}
		}
		return result;
	};

	// ---- Playback --------------------------------------------------------------------------

	// ---- Narrated clips --------------------------------------------------------------------

	const audio = new Audio();
	const preloader = new Audio();
	preloader.preload = 'auto';
	const clips = new Map(); // hash -> Promise<boolean>: does the server have a clip for it?

	const clipUrl = (hash) => NARRATOR_URL + hash + '.mp3';

	// A clip has no timing data, so estimate where each sentence starts from its share of the paragraph's
	// characters, plus a short pause for each sentence end. Narration speed is even enough that this
	// keeps the highlight on the right sentence most of the time.
	const PAUSE_CHARS = 5;

	// Silence after a clip, before the next paragraph: clips end almost at once, and a paragraph break should be
	// clearly longer than the pause between sentences. Longer after a heading. Shorter at faster speeds.
	const GAP_MS = 800;
	const GAP_AFTER_HEADING_MS = 1200;
	const sentenceTimes = (chunk, duration) => {
		const weights = [];
		for(let i = chunk.first; i <= chunk.last; i++){ weights.push(chunks[i].text.length + PAUSE_CHARS); }
		const total = weights.reduce((a, b) => a + b, 0);
		const starts = [];
		let acc = 0;
		for(const w of weights){ starts.push(acc / total * duration); acc += w; }
		return starts; // starts[k]: when sentence chunk.first + k begins, in seconds
	};

	const hasClip = (hash) => {
		if(!hash){ return Promise.resolve(false); }
		if(!clips.has(hash)){
			clips.set(hash, fetch(clipUrl(hash), { method: 'HEAD' }).then(r => r.ok, () => false));
		}
		return clips.get(hash);
	};

	// While one paragraph plays, find out about the next two, and start loading the next clip.
	const lookAhead = (from) => {
		if(!prefs.narrator){ return; }
		let i = from;
		for(let n = 0; n < 2 && i < chunks.length; n++, i = chunks[i].last + 1){
			const hash = chunks[i].hash;
			const next = n === 0;
			hasClip(hash).then(ok => {
				if(ok && next && !preloader.src.endsWith(clipUrl(hash))){
					preloader.src = clipUrl(hash);
				}
			});
		}
	};

	const setMediaSession = () => {
		if(!('mediaSession' in navigator)){ return; }
		navigator.mediaSession.metadata = new MediaMetadata({ title: document.title, artist: 'eSahitya' });
		navigator.mediaSession.playbackState = state === 'playing' ? 'playing' : 'paused';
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

	const silence = () => {
		synth.cancel();
		audio.pause();
	};

	// Play the current paragraph's clip, from the current sentence. `resume` continues a paused clip instead.
	const playClip = (my, resume) => {
		const chunk = chunks[index];
		const from = index;
		index = chunk.first;
		mode = 'clip';
		const url = clipUrl(chunk.hash);
		if(!resume || !audio.src.endsWith(url)){
			audio.src = url;
			if(from > chunk.first){
				audio.addEventListener('loadedmetadata', () => {
					if(my === token){ audio.currentTime = sentenceTimes(chunk, audio.duration)[from - chunk.first]; }
				}, { once: true });
			}
		}
		audio.playbackRate = prefs.rate;
		let lit = -1;
		const follow = () => {
			if(my !== token || !Number.isFinite(audio.duration)){ return; }
			const starts = sentenceTimes(chunk, audio.duration);
			let k = 0;
			while(k + 1 < starts.length && starts[k + 1] <= audio.currentTime){ k++; }
			if(chunk.first + k !== lit){
				lit = chunk.first + k;
				highlight(lit);
				scrollInto(lit);
			}
		};
		audio.ontimeupdate = follow;
		audio.onended = () => {
			if(my !== token || state !== 'playing'){ return; }
			// Pausing or skipping during the gap changes `token`, which cancels it. Until the gap ends, the
			// finished paragraph stays current, so skip buttons behave as they would at its end.
			setTimeout(() => {
				if(my === token && state === 'playing'){
					index = chunk.last + 1;
					speakCurrent();
				}
			}, (chunk.heading ? GAP_AFTER_HEADING_MS : GAP_MS) / prefs.rate);
		};
		audio.onerror = () => {
			if(my !== token){ return; }
			// The clip went missing or won't decode: read this paragraph with the browser voice instead.
			clips.set(chunk.hash, Promise.resolve(false));
			speakCurrent();
		};
		note.textContent = '';
		if(resume){ follow(); }
		else{ highlight(from); scrollInto(from); }
		setMediaSession();
		audio.play().catch(e => {
			if(my !== token){ return; }
			if(e.name === 'NotAllowedError'){ pause(); } // autoplay blocked, e.g. a media key on a cold page
		});
		lookAhead(chunk.last + 1);
	};

	const speakSentence = (my) => {
		mode = 'speech';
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
		if(index === chunks[index].first){ lookAhead(chunks[index].last + 1); }
	};

	const speakCurrent = async (resume = false) => {
		const my = ++token;
		silence();

		if(index >= chunks.length){
			stop();
			return;
		}

		const chunk = chunks[index];
		const narrated = prefs.narrator && await hasClip(chunk.hash);
		if(my !== token){ return; }
		if(narrated){
			playClip(my, resume);
			return;
		}
		if(prefs.narrator && chunk.hash && narratorFound){
			note.textContent = 'No narration for this part yet, so your device\'s voice is reading it.';
		}
		speakSentence(my);
	};

	const play = (from) => {
		if(chunks.length === 0){ chunks = buildChunks(); }
		const resume = typeof from !== 'number' && mode === 'clip';
		if(typeof from === 'number'){ index = from; }
		state = 'playing';
		render();
		speakCurrent(resume);
	};

	// Pause is implemented as cancel-and-resume-from-sentence: synth.pause() is unreliable on Android.
	// A clip simply pauses, and carries on from the same spot.
	const pause = () => {
		state = 'paused';
		token++;
		silence();
		render();
		setMediaSession();
	};

	const stop = () => {
		state = 'idle';
		token++;
		silence();
		index = 0;
		mode = 'speech';
		if(hasHighlights){ CSS.highlights.delete('read-aloud'); }
		render();
		setMediaSession();
	};

	// Sentence by sentence for the browser voice; paragraph by paragraph for clips.
	// Going back early in a clip goes to the previous paragraph; later on, it restarts this one.
	const skip = (delta) => {
		if(chunks.length === 0){ chunks = buildChunks(); }
		const chunk = chunks[index];
		if(mode === 'clip' && chunk){
			if(delta > 0){ index = chunk.last + 1; }
			else if(audio.currentTime > 3){ index = chunk.first; }
			else{ index = chunk.first > 0 ? chunks[chunk.first - 1].first : 0; }
			index = Math.min(index, chunks.length - 1);
		}
		else{
			index = Math.min(Math.max(index + delta, 0), chunks.length - 1);
		}
		if(state === 'playing'){ speakCurrent(); }
		else{ mode = 'speech'; highlight(index); scrollInto(index); }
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
	const btnPrev = el('button', { type: 'button', 'aria-label': 'Back' }, '⏮');
	const btnNext = el('button', { type: 'button', 'aria-label': 'Forward' }, '⏭');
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
		const options = list.map(v => el('option', { value: v.voiceURI }, v.name + ' (' + v.lang + ')'));
		if(narratorFound){
			options.unshift(el('option', { value: NARRATOR }, 'eSahitya narrator'));
		}
		voiceSel.replaceChildren(...options);
		const chosen = pickVoice();
		if(narratorFound && prefs.narrator){ voiceSel.value = NARRATOR; }
		else if(chosen && list.includes(chosen)){ voiceSel.value = chosen.voiceURI; }
		note.textContent = hindi.length || voices.length === 0 || narratorFound ? '' : 'No Hindi voice installed on this device; install one in your system settings for best results.';
	};

	btnPlay.addEventListener('click', () => state === 'playing' ? pause() : play());
	btnPrev.addEventListener('click', () => skip(-1));
	btnNext.addEventListener('click', () => skip(1));
	btnStop.addEventListener('click', () => { delete bar.dataset.open; stop(); });
	rateSel.addEventListener('change', () => {
		prefs.rate = Number(rateSel.value); savePrefs();
		if(mode === 'clip'){ audio.playbackRate = prefs.rate; }
		else if(state === 'playing'){ speakCurrent(); }
	});
	voiceSel.addEventListener('change', () => {
		prefs.narrator = voiceSel.value === NARRATOR;
		if(!prefs.narrator){ prefs.voice = voiceSel.value; }
		savePrefs();
		note.textContent = '';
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

	window.addEventListener('pagehide', silence);

	// Lock-screen and headset controls. Phones show these while a clip plays.
	if('mediaSession' in navigator){
		navigator.mediaSession.setActionHandler('play', () => play());
		navigator.mediaSession.setActionHandler('pause', pause);
		navigator.mediaSession.setActionHandler('nexttrack', () => skip(1));
		navigator.mediaSession.setActionHandler('previoustrack', () => skip(-1));
	}

	rateSel.value = String(prefs.rate);
	loadVoices();
	synth.addEventListener?.('voiceschanged', loadVoices);

	const mount = () => {
		// Nothing readable here (table of contents, colophon, ...): don't show a player.
		chunks = buildChunks();
		if(chunks.length === 0){ return; }
		document.body.append(opener, bar);
		render();

		// Offer the narrator if any of the first few paragraphs has a clip.
		const firstParagraphs = [];
		for(let i = 0; i < chunks.length && firstParagraphs.length < 3; i = chunks[i].last + 1){
			firstParagraphs.push(hasClip(chunks[i].hash));
		}
		Promise.all(firstParagraphs).then(found => {
			if(found.some(Boolean)){
				narratorFound = true;
				loadVoices();
			}
		});
	};
	if(document.readyState === 'loading'){
		document.addEventListener('DOMContentLoaded', mount);
	}
	else{
		mount();
	}
})();
