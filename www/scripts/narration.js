// Narration engine for esahitya book text: shared by the reading bar (read-aloud.js) and any other player.
//
// It splits the book's text into sentences ("units") and plays them in order. A paragraph with a narrated clip
// (`/audio/<narrator>/<data-tts hash>.mp3`) plays that clip; a missing clip is just a 404, so clips can be added on
// the server at any time without touching the pages. Without a clip, the engine either reads the paragraph with the
// browser's own voice (`browserVoice: true`) or pauses and reports a `missing` event (`browserVoice: false`).
//
// The engine draws nothing. A player listens for its events:
//   state     detail: { state }           idle | playing | paused
//   position  detail: { index }           the unit being read; -1 when nothing is
//   notice    detail: { code }            no-narration (the browser voice is standing in) | '' (clear the notice)
//   missing   detail: { index }           no clip for this unit's paragraph, and the browser voice isn't allowed
//   voices                                the voice list or the narrator's availability changed
window.EsahityaNarration = (() => {
	'use strict';

	const NARRATOR_URL = '/audio/v1/';
	const NARRATOR = 'narrator'; // the voice value for the narrated clips
	const SKIP_SECTIONS = ['colophon', 'imprint', 'copyright-page', 'titlepage', 'halftitlepage', 'endnotes'];
	const MAX_UNIT = 220;
	const STORE = 'esahitya-read-aloud';

	// A clip has no timing data, so estimate where each sentence starts from its share of the paragraph's
	// characters, plus a short pause for each sentence end. Narration speed is even enough that this
	// keeps the highlight on the right sentence most of the time.
	const PAUSE_CHARS = 5;

	// Silence after a clip, before the next paragraph: clips end almost at once, and a paragraph break should be
	// clearly longer than the pause between sentences. Longer after a heading. Shorter at faster speeds.
	const GAP_MS = 800;
	const GAP_AFTER_HEADING_MS = 1200;

	// ---- Settings, shared by every player ---------------------------------------------------

	const saved = (() => { try{ return JSON.parse(localStorage.getItem(STORE)) ?? {}; }catch{ return {}; } })();
	// `narrator`: prefer narrated clips where they exist. `voice`: the browser voice for everything else.
	const prefs = { rate: saved.rate ?? 1, voice: saved.voice ?? '', narrator: saved.narrator ?? true };
	const savePrefs = () => { try{ localStorage.setItem(STORE, JSON.stringify(prefs)); }catch{} };

	// ---- Text ----------------------------------------------------------------------------------

	const isSkipped = (el, root) => {
		for(let n = el; n && n !== root.ownerDocument.body; n = n.parentElement){
			const type = (n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') ?? n.getAttribute('epub:type') ?? '').split(/\s+/);
			if(type.some(t => SKIP_SECTIONS.includes(t))){
				return true;
			}
			if(n.localName === 'nav' || type.includes('noteref') || n.getAttribute('aria-hidden') === 'true'){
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
			while(end - start > MAX_UNIT){
				const slice = text.slice(start, start + MAX_UNIT);
				const cut = Math.max(slice.lastIndexOf(', '), slice.lastIndexOf('; '), slice.lastIndexOf('— '), slice.lastIndexOf(' '));
				const at = start + (cut > 40 ? cut + 1 : MAX_UNIT);
				out.push([start, at]);
				start = at;
			}
			out.push([start, end]);
		}
		return out;
	};

	// Every sentence under `root`, in reading order: { text, range, hash, first, last, heading }.
	// `first` and `last` are the indexes of the first and last unit of the sentence's paragraph.
	const buildUnits = (root) => {
		const doc = root.ownerDocument;
		const result = [];
		const blocks = root.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, figcaption');

		for(const block of blocks){
			if(isSkipped(block, root) || block.querySelector('p, li')){
				continue;
			}

			const nodes = [];
			let text = '';
			const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
			for(let n = walker.nextNode(); n; n = walker.nextNode()){
				if(n.parentElement && isSkipped(n.parentElement, root)){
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
			const heading = /^h[1-6]$/.test(block.localName);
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
				const range = doc.createRange();
				range.setStart(...a);
				range.setEnd(...b);
				result.push({ text: spoken, range, hash, first, heading });
			}
			for(let i = first; i < result.length; i++){
				result[i].last = result.length - 1;
			}
		}
		return result;
	};

	// ---- The engine ----------------------------------------------------------------------------

	class Narrator extends EventTarget{
		// `metadata`: what phones show on the lock screen ({ title, artist, album, artwork }); a player may change it later.
		constructor({ root, browserVoice = true, metadata = {} }){
			super();
			this.units = buildUnits(root);
			this.index = 0;          // unit currently being (or next to be) read
			this.state = 'idle';     // idle | playing | paused
			this.mode = 'speech';    // speech | clip: how the current unit is being read
			this.narratorFound = false;
			this.prefs = prefs;
			this.browserVoice = browserVoice && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
			this.voices = [];
			this.metadata = { title: document.title, artist: 'eSahitya', ...metadata };

			this._token = 0;         // invalidates callbacks from cancelled playback
			this._utterance = null;  // keep a reference so Chrome doesn't garbage-collect it
			this._clips = new Map(); // hash -> Promise<boolean>: does the server have a clip for it?
			this._audio = new Audio();
			this._preloader = new Audio();
			this._preloader.preload = 'auto';

			if(this.browserVoice){
				this._loadVoices();
				speechSynthesis.addEventListener?.('voiceschanged', () => this._loadVoices());
			}
			window.addEventListener('pagehide', () => this._silence());

			// Lock-screen and headset controls. Phones show these while a clip plays.
			if('mediaSession' in navigator){
				navigator.mediaSession.setActionHandler('play', () => this.play());
				navigator.mediaSession.setActionHandler('pause', () => this.pause());
				navigator.mediaSession.setActionHandler('nexttrack', () => this.skip(1));
				navigator.mediaSession.setActionHandler('previoustrack', () => this.skip(-1));
				try{
					navigator.mediaSession.setActionHandler('seekbackward', (e) => this.seekBy(-(e.seekOffset || 15)));
					navigator.mediaSession.setActionHandler('seekforward', (e) => this.seekBy(e.seekOffset || 15));
				}catch{} // older browsers don't know these actions
			}
		}

		// ---- Public --------------------------------------------------------------------------

		// Play from unit `from`, or carry on from where playback paused.
		play(from){
			const resume = typeof from !== 'number' && this.mode === 'clip';
			if(typeof from === 'number'){ this.index = from; }
			this._setState('playing');
			this._next(resume);
		}

		// The browser voice pauses by cancelling and later restarting the sentence: speechSynthesis.pause() is
		// unreliable on Android. A clip simply pauses, and carries on from the same spot.
		pause(){
			this._token++;
			this._silence();
			this._setState('paused');
		}

		stop(){
			this._token++;
			this._silence();
			this.index = 0;
			this.mode = 'speech';
			this._emit('position', { index: -1 });
			this._setState('idle');
		}

		// Sentence by sentence for the browser voice; paragraph by paragraph for clips.
		// Going back early in a clip goes to the previous paragraph; later on, it restarts this one.
		skip(delta){
			const unit = this.units[this.index];
			if(this.mode === 'clip' && unit){
				if(delta > 0){ this.index = unit.last + 1; }
				else if(this._audio.currentTime > 3){ this.index = unit.first; }
				else{ this.index = unit.first > 0 ? this.units[unit.first - 1].first : 0; }
				this.index = Math.min(this.index, this.units.length - 1);
			}
			else{
				this.index = Math.min(Math.max(this.index + delta, 0), this.units.length - 1);
			}
			if(this.state === 'playing'){ this._next(); }
			else{
				this.mode = 'speech';
				this._emit('position', { index: this.index });
			}
		}

		// Move to unit `i`: keep playing if playing, otherwise just move there.
		goTo(i){
			i = Math.min(Math.max(i, 0), this.units.length - 1);
			if(this.state === 'playing'){
				this.play(i);
				return;
			}
			this._token++;
			this._silence();
			this.index = i;
			this.mode = 'speech'; // so the next play starts at this unit instead of resuming the old clip
			this._emit('position', { index: i });
		}

		// Seek within the current clip by `seconds`. Past either end of the clip, move to the neighbouring paragraph.
		seekBy(seconds){
			const audio = this._audio;
			const unit = this.units[this.index];
			if(!unit){ return; }
			if(this.mode !== 'clip' || !Number.isFinite(audio.duration)){
				this.skip(Math.sign(seconds));
				return;
			}
			const t = audio.currentTime + seconds;
			if(t < 0){
				this.goTo(unit.first > 0 ? this.units[unit.first - 1].first : 0);
			}
			else if(t >= audio.duration){
				if(unit.last + 1 < this.units.length){ this.goTo(unit.last + 1); }
			}
			else{
				audio.currentTime = t;
			}
		}

		// How far through the current paragraph's clip playback is, from 0 to 1 (0 when no clip is loaded).
		clipFraction(){
			const audio = this._audio;
			return this.mode === 'clip' && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.currentTime / audio.duration : 0;
		}

		setRate(rate){
			prefs.rate = rate;
			savePrefs();
			if(this.mode === 'clip'){ this._audio.playbackRate = rate; }
			else if(this.state === 'playing'){ this._next(); }
		}

		// `NARRATOR`, or a browser voice's voiceURI.
		setVoice(value){
			prefs.narrator = value === NARRATOR;
			if(!prefs.narrator){ prefs.voice = value; }
			savePrefs();
			this._emit('notice', { code: '' });
			if(this.state === 'playing'){ this._next(); }
		}

		// The voices a player can offer, and the one in use.
		voiceOptions(){
			const hindi = this.voices.filter(v => v.lang.toLowerCase().replace('_', '-').startsWith('hi'));
			const list = (hindi.length ? hindi : this.voices).map(v => ({ value: v.voiceURI, label: v.name + ' (' + v.lang + ')' }));
			if(this.narratorFound){
				list.unshift({ value: NARRATOR, label: 'eSahitya narrator' });
			}
			const chosen = this._pickVoice();
			const selected = this.narratorFound && prefs.narrator ? NARRATOR : chosen?.voiceURI ?? '';
			return { list, selected, hasHindi: hindi.length > 0 };
		}

		// Does any of the first few paragraphs have a clip? If so, the narrator is offered as a voice.
		async findNarration(){
			const checks = [];
			for(let i = 0; i < this.units.length && checks.length < 3; i = this.units[i].last + 1){
				checks.push(this.hasClip(this.units[i].hash));
			}
			this.narratorFound = (await Promise.all(checks)).some(Boolean);
			this._emit('voices');
			return this.narratorFound;
		}

		hasClip(hash){
			if(!hash){ return Promise.resolve(false); }
			if(!this._clips.has(hash)){
				this._clips.set(hash, fetch(NARRATOR_URL + hash + '.mp3', { method: 'HEAD' }).then(r => r.ok, () => false));
			}
			return this._clips.get(hash);
		}

		// The unit containing a point in the text, or -1.
		unitAt(node, offset){
			return this.units.findIndex(u => {
				try{ return u.range.comparePoint(node, offset) === 0; }catch{ return false; }
			});
		}

		// ---- Internals -----------------------------------------------------------------------

		_emit(type, detail){
			this.dispatchEvent(new CustomEvent(type, { detail }));
		}

		_setState(state){
			this.state = state;
			this._emit('state', { state });
			this._setMediaSession();
		}

		_setMediaSession(){
			if(!('mediaSession' in navigator)){ return; }
			navigator.mediaSession.metadata = new MediaMetadata(this.metadata);
			navigator.mediaSession.playbackState = this.state === 'playing' ? 'playing' : 'paused';
		}

		_loadVoices(){
			this.voices = speechSynthesis.getVoices();
			this._emit('voices');
		}

		_pickVoice(){
			return this.voices.find(v => v.voiceURI === prefs.voice)
				?? this.voices.find(v => v.lang.toLowerCase().replace('_', '-').startsWith('hi'))
				?? null;
		}

		_silence(){
			if(this.browserVoice){ speechSynthesis.cancel(); }
			this._audio.pause();
		}

		_clipUrl(hash){
			return NARRATOR_URL + hash + '.mp3';
		}

		_sentenceTimes(unit, duration){
			const weights = [];
			for(let i = unit.first; i <= unit.last; i++){ weights.push(this.units[i].text.length + PAUSE_CHARS); }
			const total = weights.reduce((a, b) => a + b, 0);
			const starts = [];
			let acc = 0;
			for(const w of weights){ starts.push(acc / total * duration); acc += w; }
			return starts; // starts[k]: when unit `unit.first + k` begins, in seconds
		}

		// While one paragraph plays, find out about the next two, and start loading the next clip.
		_lookAhead(from){
			if(!prefs.narrator && this.browserVoice){ return; }
			let i = from;
			for(let n = 0; n < 2 && i < this.units.length; n++, i = this.units[i].last + 1){
				const hash = this.units[i].hash;
				const next = n === 0;
				this.hasClip(hash).then(ok => {
					if(ok && next && !this._preloader.src.endsWith(this._clipUrl(hash))){
						this._preloader.src = this._clipUrl(hash);
					}
				});
			}
		}

		// Read the current unit, by clip or by browser voice.
		async _next(resume = false){
			const my = ++this._token;
			this._silence();

			if(this.index >= this.units.length){
				this.stop();
				return;
			}

			const unit = this.units[this.index];
			const useClips = prefs.narrator || !this.browserVoice;
			const narrated = useClips && await this.hasClip(unit.hash);
			if(my !== this._token){ return; }
			if(narrated){
				this._playClip(my, resume);
				return;
			}
			if(!this.browserVoice){
				this.pause();
				this._emit('missing', { index: this.index });
				return;
			}
			if(prefs.narrator && unit.hash && this.narratorFound){
				this._emit('notice', { code: 'no-narration' });
			}
			this._speak(my);
		}

		// Play the current paragraph's clip, from the current sentence. `resume` continues a paused clip instead.
		_playClip(my, resume){
			const audio = this._audio;
			const unit = this.units[this.index];
			const from = this.index;
			this.index = unit.first;
			this.mode = 'clip';
			const url = this._clipUrl(unit.hash);
			if(!resume || !audio.src.endsWith(url)){
				audio.src = url;
				if(from > unit.first){
					audio.addEventListener('loadedmetadata', () => {
						if(my === this._token){ audio.currentTime = this._sentenceTimes(unit, audio.duration)[from - unit.first]; }
					}, { once: true });
				}
			}
			audio.playbackRate = prefs.rate;

			let lit = -1;
			const follow = () => {
				if(my !== this._token || !Number.isFinite(audio.duration)){ return; }
				const starts = this._sentenceTimes(unit, audio.duration);
				let k = 0;
				while(k + 1 < starts.length && starts[k + 1] <= audio.currentTime){ k++; }
				if(unit.first + k !== lit){
					lit = unit.first + k;
					this._emit('position', { index: lit });
				}
			};
			audio.ontimeupdate = follow;
			audio.onended = () => {
				if(my !== this._token || this.state !== 'playing'){ return; }
				// Pausing or skipping during the gap changes the token, which cancels it. Until the gap ends, the
				// finished paragraph stays current, so skipping behaves as it would at its end.
				setTimeout(() => {
					if(my === this._token && this.state === 'playing'){
						this.index = unit.last + 1;
						this._next();
					}
				}, (unit.heading ? GAP_AFTER_HEADING_MS : GAP_MS) / prefs.rate);
			};
			audio.onerror = () => {
				if(my !== this._token){ return; }
				// The clip went missing or won't decode: treat the paragraph as having no clip.
				this._clips.set(unit.hash, Promise.resolve(false));
				this._next();
			};

			this._emit('notice', { code: '' });
			if(resume){ follow(); }
			else{ this._emit('position', { index: from }); }
			this._setMediaSession();
			audio.play().catch(e => {
				if(my !== this._token){ return; }
				if(e.name === 'NotAllowedError'){ this.pause(); } // autoplay blocked, e.g. a media key on a cold page
			});
			this._lookAhead(unit.last + 1);
		}

		// Read the current sentence with the browser voice.
		_speak(my){
			this.mode = 'speech';
			const u = new SpeechSynthesisUtterance(this.units[this.index].text);
			const voice = this._pickVoice();
			u.lang = voice?.lang ?? 'hi-IN';
			if(voice){ u.voice = voice; }
			u.rate = prefs.rate;
			u.onend = () => {
				if(my !== this._token || this.state !== 'playing'){ return; }
				this.index++;
				this._next();
			};
			u.onerror = (e) => {
				if(my !== this._token || e.error === 'canceled' || e.error === 'interrupted'){ return; }
				this.stop();
			};
			this._utterance = u;

			this._emit('position', { index: this.index });
			speechSynthesis.speak(u);
			const unit = this.units[this.index];
			if(this.index === unit.first){ this._lookAhead(unit.last + 1); }
		}
	}

	return { Narrator, NARRATOR };
})();
