// Scroll buttons for the horizontal ebook rows on the home page. Rows still scroll by touch, trackpad, or keyboard without this.
for(const viewport of document.querySelectorAll('.ebook-row-viewport')){
	const track = viewport.querySelector('.ebook-row-track');
	const prev = viewport.querySelector('button.prev');
	const next = viewport.querySelector('button.next');

	const update = () => {
		const max = track.scrollWidth - track.clientWidth - 1;
		prev.hidden = track.scrollLeft <= 0;
		next.hidden = track.scrollLeft >= max;
	};

	const scrollByPage = direction => {
		const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		track.scrollBy({ left: direction * track.clientWidth * .85, behavior: reduceMotion ? 'auto' : 'smooth' });
	};

	prev.addEventListener('click', () => scrollByPage(-1));
	next.addEventListener('click', () => scrollByPage(1));
	track.addEventListener('scroll', update, { passive: true });
	window.addEventListener('resize', update);
	update();
}
