<?
$newEbooks = Ebook::GetAllByFilter(null, [], Enums\EbookSortType::Newest, 1, 20, Enums\EbookReleaseStatusFilter::Released)->Results;
$popularEbooks = Ebook::GetAllByFilter(null, [], Enums\EbookSortType::Popularity, 1, 20, Enums\EbookReleaseStatusFilter::Released)->Results;
?><?= Template::Header(description: 'A free library of Hindi public-domain ebooks.', canonicalUrl: SITE_URL) ?>
<main class="ebooks home">
	<section class="home-hero">
		<h1>Hindi literature, free for everyone</h1>
		<p>eSahitya is an open library of Hindi literature in the public domain. Every book is carefully formatted so it reads well on any device or ereader, and is free to read online, download and share.</p>
	</section>
	<? if(sizeof($newEbooks) == 0){ ?>
		<p class="no-results">There are no ebooks yet.</p>
	<? }else{ ?>
		<?= Template::EbookRow(title: 'New', id: 'new', ebooks: $newEbooks, seeAllUrl: '/ebooks?sort=newest') ?>
		<?= Template::EbookRow(title: 'Popular', id: 'popular', ebooks: $popularEbooks, seeAllUrl: '/ebooks?sort=popularity') ?>
	<? } ?>
</main>
<script src="/scripts/ebook-rows.js" defer="defer"></script>
<?= Template::Footer() ?>
