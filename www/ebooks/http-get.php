<?
/**
 * GET		/ebooks/:url-path
 */

// See <https://developers.google.com/search/docs/data-types/book> for RDFa metadata details.

use Safe\DateTimeImmutable;
use function Safe\preg_replace;

try{
	/** @var Ebook $ebook The `Ebook` for this request, passed in from the router. */
	$ebook = $resource ?? throw new Exceptions\EbookNotFoundException();

	if($ebook->IsPlaceholder()){
		require(WEB_ROOT . '/ebook-placeholders/http-get.php');
		exit();
	}

	$transcriptionSources = [];
	$wikisourceUrl = null;
	$scanSources = [];
	$otherSources = [];
	$carousel = [];
	$carouselTag = null;
	$targetCarouselSize = 5;

	// Divide our sources into transcriptions and scans.
	foreach($ebook->Sources as $source){
		switch($source->Type){
			case Enums\EbookSourceType::Wikisource:
				// Shown as a "View Wikisource" button, not in the Sources section.
				$wikisourceUrl ??= $source->Url;
				break;

			case Enums\EbookSourceType::ProjectGutenberg:
			case Enums\EbookSourceType::ProjectGutenbergAustralia:
			case Enums\EbookSourceType::ProjectGutenbergCanada:
			case Enums\EbookSourceType::FadedPage:
				$transcriptionSources[] = $source;
				break;

			case Enums\EbookSourceType::InternetArchive:
			case Enums\EbookSourceType::HathiTrust:
			case Enums\EbookSourceType::GoogleBooks:
				$scanSources[] = $source;
				break;

			case Enums\EbookSourceType::Other:
				$otherSources[] = $source;
				break;
		}
	}

	if(sizeof($ebook->Tags) > 0){
		$carouselTag = $ebook->Tags[rand(0, sizeof($ebook->Tags) - 1)];
	}

	$carousel = Ebook::GetAllByRelated($ebook, $targetCarouselSize, $carouselTag);
}
catch(Exceptions\EbookNotFoundException){
	Template::ExitWithCode(Enums\HttpCode::NotFound);
}
?><?= Template::Header(title: strip_tags($ebook->TitleWithCreditsHtml) . ' - Free ebook download', ogType: 'book', coverUrl: $ebook->DistCoverUrl, highlight: 'ebooks', description: 'Free epub ebook download of the eSahitya edition of ' . $ebook->Title . ': ' . $ebook->Abstract, canonicalUrl: SITE_URL . $ebook->Url, css: ['/css/player.css']) ?>
<main>
	<article class="ebook" typeof="schema:Book" about="<?= $ebook->Url ?>">
		<meta property="schema:abstract" content="<?= Formatter::EscapeHtml($ebook->Abstract) ?>"/>
		<meta property="schema:url" content="<?= SITE_URL . Formatter::EscapeHtml($ebook->Url) ?>"/>
		<? if($ebook->WikipediaUrl){ ?>
			<meta property="schema:sameAs" content="<?= Formatter::EscapeHtml($ebook->WikipediaUrl) ?>"/>
		<? } ?>
		<div class="book-summary">
			<div class="book-cover">
				<a href="<?= $ebook->TextUrl ?>" tabindex="-1" aria-hidden="true">
					<picture>
						<? if($ebook->CoverImage2xAvifUrl !== null){ ?><source srcset="<?= $ebook->CoverImage2xAvifUrl ?> 2x, <?= $ebook->CoverImageAvifUrl ?> 1x" type="image/avif"/><? } ?>
						<? if($ebook->CoverImage2xUrl !== null){ ?><source srcset="<?= $ebook->CoverImage2xUrl ?> 2x, <?= $ebook->CoverImageUrl ?> 1x" type="image/jpeg"/><? } ?>
						<img src="<?= $ebook->CoverImage2xUrl ?? $ebook->CoverImageUrl ?>" alt="Cover of <?= Formatter::EscapeHtml($ebook->Title) ?>" height="335" width="224"/>
					</picture>
				</a>
			</div>
			<div class="book-info">
				<hgroup>
					<h1 property="schema:name"><?= Formatter::EscapeHtml($ebook->Title) ?></h1>
					<? foreach($ebook->Authors as $author){ ?>
						<?
							/* We include the `resource` attr here because we can have multiple authors, and in that case their href URLs will link to their combined corpus.

							For example, William Wordsworth & Samuel Coleridge will both link to `/ebooks/william-wordsworth_samuel-taylor-coleridge`.

							But, each author is an individual, so we have to differentiate them in RDFa with `resource`.
						*/ ?>
						<? if($author->Name != 'Anonymous'){ ?>
							<p>
								<a property="schema:author" typeof="schema:Person" href="<?= Formatter::EscapeHtml($ebook->AuthorsUrl) ?>" resource="<?= '/ebooks/' . $author->UrlName ?>">
									<span property="schema:name"><?= Formatter::EscapeHtml($author->Name) ?></span>
									<meta property="schema:url" content="<?= SITE_URL . Formatter::EscapeHtml($ebook->AuthorsUrl) ?>"/>
									<? if($author->NacoafUrl){ ?>
										<meta property="schema:sameAs" content="<?= Formatter::EscapeHtml($author->NacoafUrl) ?>"/>
									<? } ?>
									<? if($author->WikipediaUrl){ ?>
										<meta property="schema:sameAs" content="<?= Formatter::EscapeHtml($author->WikipediaUrl) ?>"/>
									<? } ?>
								</a>
							</p>
						<? } ?>
					<? } ?>
				</hgroup>
			<aside id="reading-ease">
				<? if($ebook->WordCount !== null){ ?>
					<meta property="schema:wordCount" content="<?= Formatter::EscapeHtml((string)$ebook->WordCount) ?>"/>
					<p><?= number_format($ebook->WordCount) ?> words (<?= $ebook->ReadingTime ?>)<? if($ebook->ReadingEase > 0){ ?> with a reading ease of <?= $ebook->ReadingEase ?> (<?= $ebook->ReadingEaseDescription ?>)<? } ?></p>
				<? } ?>
				<? if($ebook->ContributorsHtml != ''){ ?>
					<p><?= $ebook->ContributorsHtml ?></p>
				<? } ?>
				<? if(sizeof($ebook->CollectionMemberships) > 0){ ?>
					<? foreach($ebook->GetCollectionsHtml() as $line){ ?>
						<p><?= $line ?></p>
					<? } ?>
				<? } ?>
				<ul class="tags">
					<? foreach($ebook->Tags as $tag){ ?>
						<li>
							<a href="<?= $tag->Url ?>"><?= Formatter::EscapeHtml($tag->Name) ?></a>
						</li>
					<? } ?>
				</ul>
			</aside>
			<section id="description">
				<h2>Description</h2>
				<?= Template::DonationDrive() ?>

				<?= Template::DonationAlert() ?>
				<div property="schema:description">
					<?= $ebook->Description ?>
				</div>
			</section>
				<div class="book-links">
					<? if($ebook->HasDownloads){ ?>
						<a class="button read-online" href="<?= $ebook->TextUrl ?>"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2z"/><path d="M22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z"/></svg>Read/Listen Online</a>
						<? /* Points the link above at the reader's last position, if this browser has one. */ ?>
						<script src="/scripts/reading-progress.js?v=<?= filemtime(WEB_ROOT . '/scripts/reading-progress.js') ?>" defer="defer"></script>
						<? /* The listen player. The button stays hidden unless the player finds narration for this book. */ ?>
						<a class="button listen-online" href="#listen" role="button" hidden="hidden" data-book="<?= Formatter::EscapeHtml($ebook->Url) ?>" data-transcript="<?= Formatter::EscapeHtml(I18n::Url($ebook->TextUrl . '/single-page')) ?>" data-title="<?= Formatter::EscapeHtml($ebook->Title) ?>" data-author="<?= Formatter::EscapeHtml($ebook->AuthorsString) ?>"<? if($ebook->DistCoverUrl !== null){ ?> data-cover="<?= Formatter::EscapeHtml($ebook->DistCoverUrl) ?>"<? } ?>><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1v-6h3zM3 19a2 2 0 0 0 2 2h1v-6H3z"/></svg>Listen</a>
						<script src="/scripts/narration.js?v=<?= filemtime(WEB_ROOT . '/scripts/narration.js') ?>" defer="defer"></script>
						<script src="/scripts/player.js?v=<?= filemtime(WEB_ROOT . '/scripts/player.js') ?>" defer="defer"></script>
					<? } ?>
					<? if($ebook->HasDownloads){ ?>
						<? /* The download buttons carry the schema.org work-example metadata, so they share one element. */ ?>
						<section id="read-free" property="schema:workExample" typeof="schema:Book" resource="<?= Formatter::EscapeHtml($ebook->Url) ?>/downloads">
						<meta property="schema:bookFormat" content="http://schema.org/EBook"/>
						<meta property="schema:url" content="<?= Formatter::EscapeHtml(SITE_URL . $ebook->Url) ?>"/>
						<meta property="schema:license" content="https://creativecommons.org/publicdomain/zero/1.0/"/>
						<div property="schema:publisher" typeof="schema:Organization">
							<meta property="schema:name" content="eSahitya"/>
							<meta property="schema:logo" content="<?= SITE_URL ?>/images/logo-full.svg"/>
							<meta property="schema:url" content="<?= SITE_URL ?>"/>
						</div>
						<meta property="schema:image" content="<?= Formatter::EscapeHtml(SITE_URL . $ebook->DistCoverUrl) ?>"/>
						<meta property="schema:thumbnailUrl" content="<?= Formatter::EscapeHtml(SITE_URL . $ebook->Url . '/downloads/cover-thumbnail.jpg') ?>"/>
						<meta property="schema:inLanguage" content="<?= Formatter::EscapeHtml($ebook->Language) ?>"/>
						<? if($ebook->EbookCreatedAt !== null){ ?>
							<meta property="schema:datePublished" content="<?= Formatter::EscapeHtml($ebook->EbookCreatedAt->format('Y-m-d')) ?>"/>
						<? } ?>
						<? if($ebook->EbookUpdatedAt !== null){ ?>
							<meta property="schema:dateModified" content="<?= Formatter::EscapeHtml($ebook->EbookUpdatedAt->format('Y-m-d')) ?>"/>
						<? } ?>
						<div property="schema:potentialAction" typeof="http://schema.org/ReadAction">
							<meta property="schema:actionStatus" content="http://schema.org/PotentialActionStatus"/>
							<div property="schema:target" typeof="schema:EntryPoint">
								<meta property="schema:urlTemplate" content="<?= Formatter::EscapeHtml(SITE_URL . $ebook->Url) ?>"/>
								<meta property="schema:actionPlatform" content="http://schema.org/DesktopWebPlatform"/>
								<meta property="schema:actionPlatform" content="http://schema.org/AndroidPlatform"/>
								<meta property="schema:actionPlatform" content="http://schema.org/IOSPlatform"/>
							</div>
							<div property="schema:expectsAcceptanceOf" typeof="schema:Offer">
								<meta property="schema:category" content="nologinrequired"/>
								<div property="schema:eligibleRegion" typeof="schema:Country">
									<meta property="schema:name" content="US"/>
								</div>
							</div>
						</div>
						<?= $ebook->GenerateContributorsRdfa() ?>
							<? /* Leave the @download attribute empty to have the browser use the target filename in the save-as dialog */ ?>
							<? if($ebook->EpubUrl !== null){ ?>
								<span property="schema:encoding" typeof="schema:MediaObject">
									<meta property="schema:description" content="epub"/>
									<meta property="schema:encodingFormat" content="application/epub+zip"/>
									<a class="button" property="schema:contentUrl" href="<?= $ebook->GetDownloadUrl(Enums\EbookFormatType::Epub) ?>"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>EPUB</a>
								</span>
							<? } ?>
							<? if($ebook->Azw3Url !== null){ ?>
								<span property="schema:encoding" typeof="schema:MediaObject">
									<meta property="schema:encodingFormat" content="application/x-mobipocket-ebook"/>
									<a class="button amazon" property="schema:contentUrl" href="<?= $ebook->GetDownloadUrl(Enums\EbookFormatType::Azw3) ?>"><span property="schema:description">Kindle</span></a>
								</span>
							<? } ?>
							<? if($ebook->KepubUrl !== null){ ?>
								<span property="schema:encoding" typeof="schema:MediaObject">
									<meta property="schema:encodingFormat" content="application/kepub+zip"/>
									<a class="button kobo" property="schema:contentUrl" href="<?= $ebook->GetDownloadUrl(Enums\EbookFormatType::Kepub) ?>"><span property="schema:description">Kobo</span></a>
								</span>
							<? } ?>
						</section>
					<? } ?>
					<? if($ebook->GitHubUrl !== null || $wikisourceUrl !== null || $ebook->WikipediaUrl !== null){ ?>
						<? /* The view buttons share their own row, under the read and download buttons. */ ?>
						<div class="book-view-links">
							<? if($ebook->GitHubUrl !== null){ ?>
								<a class="button github" href="<?= Formatter::EscapeHtml($ebook->GitHubUrl) ?>">View Git</a>
							<? } ?>
							<? if($wikisourceUrl !== null){ ?>
								<a class="button wikisource" href="<?= Formatter::EscapeHtml($wikisourceUrl) ?>">View Wikisource</a>
							<? } ?>
							<? if($ebook->WikipediaUrl !== null){ ?>
								<a class="button wikipedia" href="<?= Formatter::EscapeHtml($ebook->WikipediaUrl) ?>">View Wikipedia</a>
							<? } ?>
						</div>
					<? } ?>
				</div>
			</div>
		</div>

		<? if(sizeof($transcriptionSources) > 0 || sizeof($scanSources) > 0 || sizeof($otherSources) > 0){ ?>
			<section id="sources">
				<h2>Sources</h2>
				<? if(sizeof($transcriptionSources) > 0){ ?>
					<section id="transcriptions">
						<h3>Transcriptions</h3>
						<ul>
							<? foreach($transcriptionSources as $source){ ?>
								<li>
									<p>
										<? if($source->Type == Enums\EbookSourceType::ProjectGutenberg){ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="project-gutenberg">Transcription at Project Gutenberg</a>
										<? }elseif($source->Type == Enums\EbookSourceType::ProjectGutenbergAustralia){ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="project-gutenberg">Transcription at Project Gutenberg Australia</a>
										<? }elseif($source->Type == Enums\EbookSourceType::ProjectGutenbergCanada){ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="project-gutenberg">Transcription at Project Gutenberg Canada</a>
										<? }elseif($source->Type == Enums\EbookSourceType::Wikisource){ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="wikisource">Transcription at Wikisource</a>
										<? }elseif($source->Type == Enums\EbookSourceType::FadedPage){ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="globe">Transcription at Faded Page</a>
										<? }else{?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="globe">Transcription</a>
										<? } ?>
									</p>
								</li>
							<? } ?>
						</ul>
					</section>
				<? } ?>
				<? if(sizeof($scanSources) > 0){ ?>
					<section id="page-scans">
						<h3>Page scans</h3>
						<ul>
							<? foreach($scanSources as $source){ ?>
								<li>
									<p>
										<? if($source->Type == Enums\EbookSourceType::InternetArchive){ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="internet-archive">Page scans at the Internet Archive</a>
										<? }elseif($source->Type == Enums\EbookSourceType::HathiTrust){ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="hathitrust">Page scans at HathiTrust</a>
										<? }elseif($source->Type == Enums\EbookSourceType::GoogleBooks){ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="google">Page scans at Google Books</a>
										<? }else{ ?>
											<a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="globe">Page scans</a>
										<? } ?>
									</p>
								</li>
							<? } ?>
						</ul>
					</section>
				<? } ?>
				<? if(sizeof($otherSources) > 0){ ?>
					<section id="other-sources">
						<h3>Other sources</h3>
						<ul>
							<? foreach($otherSources as $source){ ?>
								<li>
									<p>
										<? if($source->Type == Enums\EbookSourceType::Other){ ?><a href="<?= Formatter::EscapeHtml($source->Url) ?>" class="globe"><?= Formatter::EscapeHtml(preg_replace(['|https?://(en\.)?|', '|/.+$|'], '', $source->Url)) ?></a><? } ?>
									</p>
								</li>
							<? } ?>
						</ul>
					</section>
				<? } ?>
			</section>
		<? } ?>

		<section id="improve-this-ebook">
			<h2>Improve this ebook</h2>
			<p>Anyone can contribute to make eSahitya better for everyone!</p>
			<p>To report typos, or other corrections, see <a href="/contribute">how to get involved</a>.</p>
		</section>

		<? if(Session::$User?->Benefits->CanEditEbooks){ ?>
			<?= Template::EbookMetadata(ebook: $ebook) ?>
		<? } ?>

		<? if(sizeof($carousel) > 0){ ?>
			<aside id="more-ebooks">
				<h2>More free<? if($carouselTag !== null){ ?> <?= mb_strtolower($carouselTag->Name, 'utf-8') ?><? } ?> ebooks</h2>
				<?= Template::EbookCarousel(ebooks: $carousel, isMultiSize: true) ?>
			</aside>
		<? } ?>
	</article>
</main>
<?= Template::Footer() ?>
