// The reading bar on esahitya book pages: a small player floating over the text, which highlights each sentence as it
// is read. Playback itself is done by the narration engine (narration.js), which must load first. Here the browser's
// voice stands in wherever a paragraph has no narrated clip.
// Highlighting uses the CSS Custom Highlight API, so the book DOM is never modified.
(() => {
	'use strict';

	const { Narrator, NARRATOR } = window.EsahityaNarration ?? {};
	if(!Narrator){
		return;
	}

	const hasHighlights = typeof Highlight !== 'undefined' && 'highlights' in CSS;

	const NOTICES = {
		'no-narration': 'No narration for this part yet, so your device\'s voice is reading it.',
		'missing': 'No narration for this part yet.',
		'no-hindi-voice': 'No Hindi voice installed on this device; install one in your system settings for best results.',
	};

	const el = (tag, attrs = {}, ...kids) => {
		const n = document.createElementNS('http://www.w3.org/1999/xhtml', tag);
		for(const [k, v] of Object.entries(attrs)){ n.setAttribute(k, v); }
		n.append(...kids);
		return n;
	};

	const mount = () => {
		const root = document.querySelector('main');
		if(!root){ return; }
		const engine = new Narrator({ root, browserVoice: true });

		// Nothing readable here (table of contents, colophon, ...): don't show a player.
		// Without a browser voice, the bar can still play narrated clips, but it isn't worth showing for none.
		if(engine.units.length === 0 || (!engine.browserVoice && !engine.units.some(u => u.hash))){
			return;
		}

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

		const render = () => {
			const playing = engine.state === 'playing';
			btnPlay.textContent = playing ? '⏸' : '▶';
			btnPlay.setAttribute('aria-label', playing ? 'Pause' : 'Play');
			bar.hidden = engine.state === 'idle' && !bar.dataset.open;
			opener.hidden = !bar.hidden;
		};

		const renderVoices = () => {
			const { list, selected, hasHindi } = engine.voiceOptions();
			voiceSel.replaceChildren(...list.map(v => el('option', { value: v.value }, v.label)));
			voiceSel.value = selected;
			voiceSel.hidden = list.length === 0;
			const needsVoice = engine.browserVoice && !hasHindi && engine.voices.length > 0 && !engine.narratorFound;
			note.textContent = needsVoice ? NOTICES['no-hindi-voice'] : '';
		};

		const highlight = (i) => {
			if(!hasHighlights){ return; }
			CSS.highlights.delete('read-aloud');
			if(engine.units[i]){
				CSS.highlights.set('read-aloud', new Highlight(engine.units[i].range));
			}
		};

		const scrollInto = (i) => {
			const rect = engine.units[i]?.range.getBoundingClientRect();
			if(rect && (rect.top < 80 || rect.bottom > window.innerHeight - 100)){
				window.scrollBy({ top: rect.top - window.innerHeight / 3, behavior: 'smooth' });
			}
		};

		engine.addEventListener('state', render);
		engine.addEventListener('voices', renderVoices);
		engine.addEventListener('position', (e) => {
			highlight(e.detail.index);
			scrollInto(e.detail.index);
		});
		engine.addEventListener('notice', (e) => {
			note.textContent = NOTICES[e.detail.code] ?? '';
		});
		// Only without a browser voice: the engine paused at a paragraph that has no clip.
		engine.addEventListener('missing', () => {
			note.textContent = NOTICES.missing;
		});

		btnPlay.addEventListener('click', () => engine.state === 'playing' ? engine.pause() : engine.play());
		btnPrev.addEventListener('click', () => engine.skip(-1));
		btnNext.addEventListener('click', () => engine.skip(1));
		btnStop.addEventListener('click', () => { delete bar.dataset.open; engine.stop(); render(); });
		rateSel.addEventListener('change', () => engine.setRate(Number(rateSel.value)));
		voiceSel.addEventListener('change', () => engine.setVoice(voiceSel.value));
		opener.addEventListener('click', () => { bar.dataset.open = '1'; engine.play(); });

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
			const hit = engine.unitAt(node, offset);
			if(hit >= 0){ clickTimer = setTimeout(() => engine.play(hit), 300); }
		});

		rateSel.value = String(engine.prefs.rate);
		renderVoices();
		document.body.append(opener, bar);
		render();

		// Offer the narrator if any of the first few paragraphs has a clip.
		engine.findNarration();
	};

	if(document.readyState === 'loading'){
		document.addEventListener('DOMContentLoaded', mount);
	}
	else{
		mount();
	}
})();
