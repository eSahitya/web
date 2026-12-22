<?
$newEbooks = Ebook::GetAllByFilter(null, [], Enums\EbookSortType::Newest, 1, 20, Enums\EbookReleaseStatusFilter::Released)->Results;
$popularEbooks = Ebook::GetAllByFilter(null, [], Enums\EbookSortType::Popularity, 1, 20, Enums\EbookReleaseStatusFilter::Released)->Results;
?><?= Template::Header(description: I18n::Plain('site.description'), canonicalUrl: SITE_URL) ?>
<main class="ebooks home">
	<section class="home-hero">
		<h1><?= t('home.title') ?></h1>
		<p><?= t('home.subtitle') ?></p>
	</section>
	<? if(sizeof($newEbooks) == 0){ ?>
		<p class="no-results"><?= t('home.no_ebooks') ?></p>
	<? }else{ ?>
		<?= Template::EbookRow(title: I18n::Plain('home.new'), id: 'new', ebooks: $newEbooks, seeAllUrl: '/ebooks?sort=newest') ?>
		<?= Template::EbookRow(title: I18n::Plain('home.popular'), id: 'popular', ebooks: $popularEbooks, seeAllUrl: '/ebooks?sort=popularity') ?>
	<? } ?>
</main>
<script src="/scripts/ebook-rows.js" defer="defer"></script>
<?= Template::Footer() ?>
