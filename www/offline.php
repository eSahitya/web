<?
use function Safe\filemtime;
?>
<?= Template::Header(title: I18n::Plain('offline.title'), isErrorPage: true) ?>
<main>
	<section class="narrow">
		<h1><?= t('offline.title') ?></h1>
		<p><?= t('offline.message') ?></p>
		<p><a href="/"><?= t('offline.home') ?></a></p>
	</section>
	<section id="saved-books" class="narrow" hidden="hidden">
		<h2><?= t('offline.saved_books') ?></h2>
	</section>
	<script src="/scripts/offline-books.js?version=<?= filemtime(WEB_ROOT . '/scripts/offline-books.js') ?>" defer="defer"></script>
</main>
<?= Template::Footer() ?>
