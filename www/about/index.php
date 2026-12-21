<?
$title = 'About eSahitya';
?><?= Template::Header(title: $title, highlight: 'about', description: 'eSahitya is a free library of carefully formatted Hindi public-domain ebooks.') ?>
<main>
	<article>
		<h1>About eSahitya</h1>
		<p>eSahitya is a growing, open library of Hindi literature that is in the public domain. Our aim is to make well-formatted ebooks that are free to read, download and share, and that display properly on every ereader.</p>
		<p>The project is just getting started. Many of our early texts come from Hindi Wikisource, and we are still working out how to check and proofread them. Each book will be marked with how far it has been checked, so that you always know what you are reading.</p>
		<p>The site is built on the open-source code of <a href="https://github.com/standardebooks/web">Standard Ebooks</a>, a similar project for English-language books. We are not affiliated with Standard Ebooks.</p>
		<section id="get-involved">
			<h2>Get involved<a class="heading-permalink" href="#get-involved" aria-label="Permalink"></a></h2>
			<p>eSahitya is built in the open. Every book and the site itself live in repositories on GitHub, and that is where you can report errors, suggest corrections, or help produce new books.</p>
			<p class="button-row"><a class="button" href="https://github.com/eSahitya">Contribute on GitHub</a></p>
		</section>
		<section id="more-information">
			<h2>More information<a class="heading-permalink" href="#more-information" aria-label="Permalink"></a></h2>
			<ul>
				<li>
					<p><a href="/about/accessibility">How we make our ebooks accessible</a></p>
				</li>
			</ul>
		</section>
	</article>
</main>
<?= Template::Footer() ?>
