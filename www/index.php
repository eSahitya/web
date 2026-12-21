<?
$newEbooks = Ebook::GetAllByFilter(null, [], Enums\EbookSortType::Newest, 1, 20, Enums\EbookReleaseStatusFilter::Released)->Results;
$popularEbooks = Ebook::GetAllByFilter(null, [], Enums\EbookSortType::Popularity, 1, 20, Enums\EbookReleaseStatusFilter::Released)->Results;
?><?= Template::Header(description: 'A free library of Hindi public-domain ebooks.', canonicalUrl: SITE_URL) ?>
<main class="ebooks home">
	<h1 class="visually-hidden">eSahitya</h1>
	<? if(sizeof($newEbooks) == 0){ ?>
		<p class="no-results">There are no ebooks yet.</p>
	<? }else{ ?>
		<?= Template::EbookRow(title: 'New', id: 'new', ebooks: $newEbooks, seeAllUrl: '/ebooks?sort=newest') ?>
		<?= Template::EbookRow(title: 'Popular', id: 'popular', ebooks: $popularEbooks, seeAllUrl: '/ebooks?sort=popularity') ?>
		<p class="center"><a href="/ebooks">Browse all ebooks</a></p>
	<? } ?>
</main>
<script src="/scripts/ebook-rows.js" defer="defer"></script>
<?= Template::Footer() ?>
