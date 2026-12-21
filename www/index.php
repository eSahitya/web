<?= Template::Header(description: 'A free, open library of Hindi public-domain ebooks.', canonicalUrl: SITE_URL) ?>
<main class="front-page">
	<h1>A free library of<br/> Hindi public-domain ebooks.</h1>
	<p>eSahitya is a new, open project that collects Hindi literature in the public domain and turns it into ebooks you can read for free, on any device.</p>
	<p>We are at a very early stage. Most of our texts start from <a href="https://hi.wikisource.org">Hindi Wikisource</a> and are still being checked, so you will find a small number of books for now. We plan to mark each one with how far it has been proofread, so you will always know what you are reading.</p><a class="button next" href="/ebooks">Browse the library</a>
	<section>
		<h2>How we work</h2>
		<section>
			<h3>Honest about quality</h3>
			<div>
				<div>
					<p>Good Hindi texts are harder to find than English ones, and there are fewer volunteers to proofread them. Instead of pretending every book is perfect, we label each one by how thoroughly it has been checked.</p>
				</div>
			</div>
		</section>
		<section>
			<h3>Free, open source &amp; public domain</h3>
			<div>
				<div>
					<p>Every book is kept in its own Git repository, so anyone can see its history or suggest a correction. The books we feature are believed to be in the public domain, and we release our own work on each ebook into the public domain too.</p>
					<p>This site is built on the open-source code of <a href="https://github.com/standardebooks/web">Standard Ebooks</a>, a similar project for English-language books. We are not affiliated with Standard Ebooks.</p>
				</div>
				<figure class="oss">
					<img alt="The Git SCM logo." src="/images/git.svg" height="150" width="150" loading="lazy"/>
					<img alt="The no-copyright symbol." src="/images/no-copyright.svg" height="150" width="150" loading="lazy"/>
					<img alt="The anti-DRM symbol." src="/images/no-drm.svg" height="137" width="150" loading="lazy"/>
				</figure>
			</div>
		</section>
	</section>
</main>
<?= Template::Footer() ?>
