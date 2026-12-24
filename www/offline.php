<?= Template::Header(title: I18n::Plain('offline.title'), isErrorPage: true) ?>
<main>
	<section class="narrow">
		<h1><?= t('offline.title') ?></h1>
		<p><?= t('offline.message') ?></p>
		<p><a href="/"><?= t('offline.home') ?></a></p>
	</section>
</main>
<?= Template::Footer() ?>
