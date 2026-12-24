// The listen player on book pages, for listening rather than reading: a panel on the right on computers, a full-screen
// player on phones (minimizable to a bar at the bottom), with the book's text as a transcript that follows along.
//
// It plays narrated clips only, never the browser's voice: where the narration stops, it pauses and says so.
// Playback is done by the narration engine (narration.js), which must load first.
//
// The Listen button (a.listen-online) starts hidden. Once the page is idle, the player fetches the book's single-page
// text, and shows the button only if the book has narration.
(() => {
	'use strict';

	const { Narrator } = window.EsahityaNarration ?? {};
	const button = document.querySelector('a.listen-online');
	if(!Narrator || !button){
		return;
	}

	const XHTML = 'http://www.w3.org/1999/xhtml';
	const OPS = 'http://www.idpf.org/2007/ops';
	const HIDDEN_SECTIONS = ['titlepage', 'halftitlepage', 'imprint', 'colophon', 'copyright-page', 'endnotes', 'toc'];
	const CHARS_PER_SECOND = 13; // narration speed, for estimating times
	const SKIP_SECONDS = 15;
	const HOLD_SCROLL_MS = 4000; // after the reader scrolls the transcript, leave it alone this long
	const book = button.dataset;
	const STORE = 'esahitya-listen:' + book.book;
	const hasHighlights = typeof Highlight !== 'undefined' && 'highlights' in CSS;

	const el = (tag, attrs = {}, ...kids) => {
		const n = document.createElementNS(XHTML, tag);
		for(const [k, v] of Object.entries(attrs)){ n.setAttribute(k, v); }
		n.append(...kids);
		return n;
	};

	const svg = (body) => {
		const wrap = document.createElementNS(XHTML, 'span');
		wrap.className = 'player-icon';
		wrap.setAttribute('aria-hidden', 'true');
		const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`, 'image/svg+xml');
		wrap.append(document.importNode(doc.documentElement, true));
		return wrap;
	};

	const ICONS = {
		play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
		pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/>',
		back: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v5h5"/><text x="12" y="15.5" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif">15</text>',
		forward: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v5h-5"/><text x="12" y="15.5" font-size="7.5" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif">15</text>',
		prevChapter: '<path d="M6 5v14"/><path d="M19 5 9 12l10 7z" fill="currentColor"/>',
		nextChapter: '<path d="M18 5v14"/><path d="M5 5l10 7-10 7z" fill="currentColor"/>',
		minimize: '<path d="m6 9 6 6 6-6"/>',
		expand: '<path d="m6 15 6-6 6 6"/>',
		close: '<path d="M6 6l12 12M18 6 6 18"/>',
		transcript: '<path d="M4 6h16M4 12h16M4 18h10"/>',
	};

	const iconButton = (name, label, cls = '') => el('button', { type: 'button', class: cls, 'aria-label': label, title: label }, svg(ICONS[name]));

	const clock = (seconds) => {
		seconds = Math.max(0, Math.round(seconds));
		const h = Math.floor(seconds / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
		return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
	};

	// ---- The transcript: the book's single-page text, without front and back matter ------------

	const loadTranscript = async () => {
		const response = await fetch(book.transcript);
		if(!response.ok){ throw new Error('transcript ' + response.status); }
		const doc = new DOMParser().parseFromString(await response.text(), 'application/xhtml+xml');
		const main = doc.querySelector('main');
		if(!main || doc.querySelector('parsererror')){ throw new Error('transcript unreadable'); }

		for(const section of [...main.querySelectorAll('section, nav')]){
			const types = (section.getAttributeNS(OPS, 'type') ?? '').split(/\s+/);
			if(section.localName === 'nav' || types.some(t => HIDDEN_SECTIONS.includes(t))){
				section.remove();
			}
		}
		// The book page has its own ids; don't let the book's clash with them.
		for(const n of main.querySelectorAll('[id]')){ n.removeAttribute('id'); }

		const text = el('div', { class: 'player-text', lang: main.getAttribute('lang') ?? 'hi' });
		text.append(...[...main.childNodes].map(n => document.importNode(n, true)));
		return text;
	};

	// ---- The player ------------------------------------------------------------------------

	let engine = null;
	let ui = null;

	// The player and its transcript go into the page (hidden) before the engine looks at the text, and the transcript
	// never moves after that: the engine keeps a Range for every sentence, and Firefox empties Ranges inside text that
	// is inserted into the page afterwards, and every browser does when the text is moved.
	const player = el('aside', { id: 'player', 'aria-label': 'Audio player', 'data-view': 'cover', hidden: 'hidden' });
	const transcript = el('div', { class: 'player-transcript', tabindex: '0', 'aria-label': 'Transcript' });
	player.append(transcript);

	const prepare = async () => {
		try{
			transcript.append(await loadTranscript());
		}catch{
			return;
		}
		document.body.append(player);
		const text = transcript.firstChild;
		engine = new Narrator({
			root: text,
			browserVoice: false,
			metadata: {
				title: book.title,
				artist: book.author,
				album: 'eSahitya',
				artwork: book.cover ? [{ src: book.cover, type: 'image/jpeg' }] : [],
			},
		});
		if(engine.units.length && await engine.findNarration()){
			button.hidden = false;
			button.removeAttribute('hidden');
		}
		else{
			player.remove(); // no narration: don't keep the book's text in the page
			engine = null;
		}
	};

	const build = () => {
		const units = engine.units;

		// Characters before each unit: the basis for the progress bar and time estimates.
		const before = [];
		let total = 0;
		for(const u of units){ before.push(total); total += u.text.length; }

		// Chapters start at headings.
		const chapters = units.map((u, i) => i).filter(i => units[i].heading && units[i].first === i);
		if(chapters[0] !== 0){ chapters.unshift(0); }
		const chapterOf = (i) => {
			let c = 0;
			while(c + 1 < chapters.length && chapters[c + 1] <= i){ c++; }
			return c;
		};
		const chapterTitle = (c) => units[chapters[c]].heading ? units[chapters[c]].text : '';

		// Where playback is, in characters from the start.
		const position = () => {
			const unit = units[engine.index];
			if(!unit){ return 0; }
			if(engine.mode === 'clip'){
				const paragraph = before[unit.last] + units[unit.last].text.length - before[unit.first];
				return before[unit.first] + engine.clipFraction() * paragraph;
			}
			return before[engine.index];
		};

		// Elements.
		const btnMinimize = iconButton('minimize', 'Minimize player', 'player-minimize');
		const btnClose = iconButton('close', 'Stop and close player', 'player-close');
		const top = el('div', { class: 'player-top' }, btnMinimize, el('span', { class: 'player-label' }, 'Now playing'), btnClose);

		const art = el('div', { class: 'player-art' });
		if(book.cover){ art.append(el('img', { src: book.cover, alt: '' })); }

		const titleEl = el('p', { class: 'player-title' }, book.title);
		const subEl = el('p', { class: 'player-sub' }, book.author);
		const meta = el('div', { class: 'player-meta' }, titleEl, subEl);

		const scrub = el('input', { type: 'range', min: '0', max: '1000', value: '0', step: '1', 'aria-label': 'Position' });
		const elapsed = el('span', {}, '0:00');
		const remaining = el('span', {}, '-' + clock(total / CHARS_PER_SECOND));
		const progress = el('div', { class: 'player-progress' }, scrub, el('div', { class: 'player-times' }, elapsed, remaining));

		const btnPrevCh = iconButton('prevChapter', 'Previous chapter');
		const btnBack = iconButton('back', 'Back 15 seconds');
		const btnPlay = iconButton('play', 'Play', 'player-play');
		const btnForward = iconButton('forward', 'Forward 15 seconds');
		const btnNextCh = iconButton('nextChapter', 'Next chapter');
		const controls = el('div', { class: 'player-controls' }, btnPrevCh, btnBack, btnPlay, btnForward, btnNextCh);

		const rateSel = el('select', { 'aria-label': 'Speed' },
			...[0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2].map(r => el('option', { value: String(r) }, r + '×')));
		const sleepSel = el('select', { 'aria-label': 'Sleep timer' },
			el('option', { value: '' }, 'Sleep timer'),
			el('option', { value: '15' }, 'Stop in 15 min'),
			el('option', { value: '30' }, 'Stop in 30 min'),
			el('option', { value: '60' }, 'Stop in 60 min'),
			el('option', { value: 'chapter' }, 'Stop at end of chapter'));
		const btnText = el('button', { type: 'button', class: 'player-text-toggle', 'aria-pressed': 'false' }, svg(ICONS.transcript), 'Transcript');
		const extras = el('div', { class: 'player-extras' }, rateSel, sleepSel, btnText);

		const note = el('p', { class: 'player-note', role: 'status' });

		// Around the transcript, not re-appending it: moving it would empty the engine's Ranges.
		transcript.before(top, art);
		transcript.after(meta, progress, controls, extras, note);

		const miniPlay = iconButton('play', 'Play', 'player-mini-play');
		const miniExpand = iconButton('expand', 'Open player', 'player-mini-expand');
		const miniTitle = el('span', { class: 'player-mini-title' }, book.title);
		const miniSub = el('span', { class: 'player-mini-sub' }, book.author);
		const mini = el('div', { id: 'player-mini', hidden: 'hidden' },
			book.cover ? el('img', { src: book.cover, alt: '' }) : el('span'),
			el('span', { class: 'player-mini-text' }, miniTitle, miniSub),
			miniPlay, miniExpand);

		document.body.append(mini);

		// Showing and hiding.
		let minimized = false;
		const layout = () => {
			const open = !player.hidden && !minimized;
			player.classList.toggle('is-minimized', minimized);
			document.body.classList.toggle('player-open', open);
			mini.hidden = player.hidden || !minimized;
			document.body.classList.toggle('player-mini-open', !mini.hidden);
		};
		const show = () => { player.hidden = false; minimized = false; layout(); scrollToCurrent(true); };
		const minimize = () => { minimized = true; layout(); };
		const close = () => {
			engine.stop();
			player.hidden = true;
			minimized = false;
			setSleep('');
			layout();
		};

		// Playback state.
		const setPlayIcon = (b, playing) => {
			b.replaceChildren(svg(playing ? ICONS.pause : ICONS.play));
			b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
			b.title = playing ? 'Pause' : 'Play';
		};
		let ticker = 0;
		const renderState = () => {
			const playing = engine.state === 'playing';
			setPlayIcon(btnPlay, playing);
			setPlayIcon(miniPlay, playing);
			clearInterval(ticker);
			if(playing){ ticker = setInterval(renderProgress, 500); }
			renderProgress();
		};

		let dragging = false;
		const renderProgress = () => {
			const at = position();
			if(!dragging){ scrub.value = String(Math.round(at / total * 1000)); }
			elapsed.textContent = clock(at / CHARS_PER_SECOND);
			remaining.textContent = '-' + clock((total - at) / CHARS_PER_SECOND);
		};

		let chapter = -1;
		const renderChapter = (i) => {
			const c = chapterOf(i);
			if(c === chapter){ return; }
			chapter = c;
			const name = chapterTitle(c);
			subEl.textContent = name && name !== book.title ? book.author + ' · ' + name : book.author;
			miniSub.textContent = subEl.textContent;
			engine.metadata = { ...engine.metadata, title: name && name !== book.title ? name : book.title, album: book.title };
			btnPrevCh.disabled = false;
			btnNextCh.disabled = c + 1 >= chapters.length;
		};

		// Highlight and follow the current sentence, like song lyrics.
		let heldAt = 0;
		let current = -1; // the sentence being read; during a clip, the engine's own index stays on the paragraph's first
		const hold = () => { heldAt = Date.now(); };
		const scrollToCurrent = (now = false) => {
			const range = units[current >= 0 ? current : engine.index]?.range;
			if(!range || transcript.clientHeight === 0 || (!now && Date.now() - heldAt < HOLD_SCROLL_MS)){ return; }
			const r = range.getBoundingClientRect(), box = transcript.getBoundingClientRect();
			const top = transcript.scrollTop + (r.top - box.top) - transcript.clientHeight / 3;
			transcript.scrollTo({ top, behavior: now ? 'auto' : 'smooth' });
		};
		const highlight = (i) => {
			if(!hasHighlights){ return; }
			CSS.highlights.delete('listen');
			if(units[i]){ CSS.highlights.set('listen', new Highlight(units[i].range)); }
		};

		// Remember where the listener is, to carry on next time.
		const save = (i) => {
			try{ localStorage.setItem(STORE, JSON.stringify({ i, h: units[i]?.hash ?? null })); }catch{}
		};
		const restore = () => {
			try{
				const saved = JSON.parse(localStorage.getItem(STORE));
				if(!saved){ return 0; }
				if(units[saved.i] && units[saved.i].hash === saved.h){ return saved.i; }
				// The text changed since: find the same paragraph by its hash.
				const found = units.findIndex(u => u.hash === saved.h);
				return found >= 0 ? found : 0;
			}catch{
				return 0;
			}
		};

		// Sleep timer.
		let sleepTimer = 0;
		let sleepAtChapter = -1;
		const setSleep = (value) => {
			clearTimeout(sleepTimer);
			sleepAtChapter = -1;
			sleepSel.value = value;
			if(value === 'chapter'){
				sleepAtChapter = chapterOf(engine.index);
			}
			else if(value){
				sleepTimer = setTimeout(() => { engine.pause(); setSleep(''); }, Number(value) * 60000);
			}
		};

		engine.addEventListener('state', renderState);
		engine.addEventListener('position', (e) => {
			const i = e.detail.index;
			current = i;
			highlight(i);
			if(i < 0){ return; }
			if(sleepAtChapter >= 0 && chapterOf(i) > sleepAtChapter){
				engine.pause();
				setSleep('');
			}
			note.textContent = '';
			renderChapter(i);
			renderProgress();
			scrollToCurrent();
			save(i);
		});
		engine.addEventListener('missing', () => {
			note.textContent = 'The narration doesn\'t go further yet. Please check back soon.';
		});

		// Controls.
		btnPlay.addEventListener('click', () => engine.state === 'playing' ? engine.pause() : engine.play());
		miniPlay.addEventListener('click', () => engine.state === 'playing' ? engine.pause() : engine.play());
		btnBack.addEventListener('click', () => { engine.seekBy(-SKIP_SECONDS); renderProgress(); });
		btnForward.addEventListener('click', () => { engine.seekBy(SKIP_SECONDS); renderProgress(); });
		btnPrevCh.addEventListener('click', () => {
			const c = chapterOf(engine.index);
			// Well into a chapter, go back to its start; near the start, go to the previous one.
			const into = position() - before[chapters[c]];
			engine.goTo(into > 3 * CHARS_PER_SECOND || c === 0 ? chapters[c] : chapters[c - 1]);
		});
		btnNextCh.addEventListener('click', () => {
			const c = chapterOf(engine.index);
			if(c + 1 < chapters.length){ engine.goTo(chapters[c + 1]); }
		});

		scrub.addEventListener('input', () => {
			dragging = true;
			const at = Number(scrub.value) / 1000 * total;
			elapsed.textContent = clock(at / CHARS_PER_SECOND);
			remaining.textContent = '-' + clock((total - at) / CHARS_PER_SECOND);
		});
		scrub.addEventListener('change', () => {
			dragging = false;
			const at = Number(scrub.value) / 1000 * total;
			let i = 0;
			while(i + 1 < units.length && before[i + 1] <= at){ i++; }
			engine.goTo(i);
			scrollToCurrent(true);
		});

		rateSel.addEventListener('change', () => engine.setRate(Number(rateSel.value)));
		sleepSel.addEventListener('change', () => setSleep(sleepSel.value));
		btnText.addEventListener('click', () => {
			const on = player.dataset.view !== 'text';
			player.dataset.view = on ? 'text' : 'cover';
			btnText.setAttribute('aria-pressed', String(on));
			scrollToCurrent(true);
		});

		btnMinimize.addEventListener('click', minimize);
		btnClose.addEventListener('click', close);
		miniExpand.addEventListener('click', show);
		mini.addEventListener('click', (e) => { if(!e.target.closest('button')){ show(); } });
		player.addEventListener('keydown', (e) => { if(e.key === 'Escape'){ minimize(); } });

		// The transcript: scrolling it pauses the follow-along for a moment; tapping a sentence plays from there.
		for(const type of ['wheel', 'touchmove', 'keydown']){
			transcript.addEventListener(type, hold, { passive: true });
		}
		transcript.addEventListener('click', (e) => {
			if(!window.getSelection().isCollapsed){ return; }
			const pos = document.caretPositionFromPoint?.(e.clientX, e.clientY);
			const node = pos?.offsetNode ?? document.caretRangeFromPoint?.(e.clientX, e.clientY)?.startContainer;
			const offset = pos?.offset ?? document.caretRangeFromPoint?.(e.clientX, e.clientY)?.startOffset;
			if(!node){ return; }
			const hit = engine.unitAt(node, offset);
			if(hit >= 0){ heldAt = 0; engine.play(hit); }
		});

		// The reading bar offers slightly different speeds; show whichever one is saved.
		if(![...rateSel.options].some(o => o.value === String(engine.prefs.rate))){
			rateSel.append(el('option', { value: String(engine.prefs.rate) }, engine.prefs.rate + '×'));
		}
		rateSel.value = String(engine.prefs.rate);

		return {
			open(){
				show();
				if(engine.state === 'idle'){
					engine.play(restore());
				}
			},
		};
	};

	button.addEventListener('click', (e) => {
		e.preventDefault();
		if(!engine){ return; }
		ui ??= build();
		ui.open();
	});

	// Look for narration once the page has settled, so it doesn't compete with the page's own loading.
	const idle = window.requestIdleCallback ?? ((f) => setTimeout(f, 300));
	idle(() => prepare());
})();
