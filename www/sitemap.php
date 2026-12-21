<?
/**
 * GET		/sitemap
 */

$ebooks = Ebook::GetAll();
$authors = Contributor::GetDistinctByMarcRole(Enums\MarcRole::Author);
$collections = Collection::GetAll();

header('content-type: application/xml');
print("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
?>
<urlset xmlns="https://www.sitemaps.org/schemas/sitemap/0.9">
	<url>
		<loc><?= SITE_URL ?>/</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/about</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/authors</loc>
	</url>
	<? foreach($authors as $author){ ?>
		<url>
			<loc><?= SITE_URL ?><?= $author->Url ?></loc>
		</url>
	<? } ?>
	<url>
		<loc><?= SITE_URL ?>/about/accessibility</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/bulk-downloads/authors</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/bulk-downloads/collections</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/bulk-downloads/months</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/collections</loc>
	</url>
	<? foreach($collections as $collection){ ?>
		<url>
			<loc><?= SITE_URL ?><?= $collection->Url ?></loc>
		</url>
	<? } ?>
	<url>
		<loc><?= SITE_URL ?>/ebooks</loc>
	</url>
	<? foreach($ebooks as $ebook){ ?>
		<url>
			<loc><?= SITE_URL ?><?= $ebook->Url ?></loc>
		</url>
		<? if(!$ebook->IsPlaceholder()){ ?>
			<url>
				<loc><?= SITE_URL ?><?= $ebook->TextUrl ?></loc>
			</url>
			<url>
				<loc><?= SITE_URL ?><?= $ebook->TextSinglePageUrl ?></loc>
			</url>
		<? } ?>
	<? } ?>
	<url>
		<loc><?= SITE_URL ?>/feeds</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/feeds/atom</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/feeds/opds</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/help/how-to-use-our-ebooks</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/vocab/1.0</loc>
	</url>
	<url>
		<loc><?= SITE_URL ?>/vocab/subjects</loc>
	</url>
</urlset>
