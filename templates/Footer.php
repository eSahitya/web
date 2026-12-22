	<footer>
		<ul class="nav-links">
			<li>
				<a href="/ebooks"><?= t('nav.ebooks') ?></a>
			</li>
			<li>
				<a href="/about"><?= t('nav.about') ?></a>
			</li>
		</ul>
		<ul class="nav-links">
			<li>
				<a href="https://github.com/eSahitya"><?= t('nav.github') ?></a>
			</li>
			<li>
				<a href="/feeds"><?= t('nav.feeds') ?></a>
			</li>
			<li>
				<a href="/about/accessibility"><?= t('nav.accessibility') ?></a>
			</li>
			<li>
				<a href="/settings"><?= t('nav.settings') ?></a>
			</li>
		</ul>
		<p><?= I18n::Html('footer.public_domain', [
			'public_domain' => '<a href="https://en.wikipedia.org/wiki/Public_domain">' . t('footer.public_domain_link') . '</a>',
			'cc0' => '<a href="https://creativecommons.org/publicdomain/zero/1.0/" rel="license">' . t('footer.cc0_link') . '</a>',
		]) ?></p>
		<p><?= t('footer.third_party') ?></p>
	</footer>
</body>
</html>
