<?
$ebooks = Ebook::GetAllByFilter(null, [], Enums\EbookSortType::Newest, 1, EBOOKS_PER_PAGE, Enums\EbookReleaseStatusFilter::All)->Results;
?><?= Template::Header(description: 'A free library of Hindi public-domain ebooks.', canonicalUrl: SITE_URL) ?>
<main class="ebooks">
	<h1>Recently added</h1>
	<? if(sizeof($ebooks) == 0){ ?>
		<p class="no-results">There are no ebooks yet.</p>
	<? }else{ ?>
		<?= Template::EbookGrid(ebooks: $ebooks, view: Enums\ViewType::Grid) ?>
		<p class="center"><a href="/ebooks">Browse all ebooks</a></p>
	<? } ?>
</main>
<?= Template::Footer() ?>
