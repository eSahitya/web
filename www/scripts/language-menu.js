// Closes the language dropdown when you click elsewhere or press Escape.
(() => {
	'use strict';

	const menu = document.querySelector('details.language-menu');
	if(!menu){ return; }

	document.addEventListener('click', (e) => {
		if(menu.open && !menu.contains(e.target)){ menu.open = false; }
	});

	document.addEventListener('keydown', (e) => {
		if(e.key === 'Escape' && menu.open){
			menu.open = false;
			menu.querySelector('summary')?.focus();
		}
	});
})();
