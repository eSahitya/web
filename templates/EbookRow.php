<?
/**
 * @var string $title
 * @var string $id
 * @var array<Ebook> $ebooks
 * @var ?string $seeAllUrl
 */

$seeAllUrl ??= null;

// The covers are in Hindi, so the caption under each one gives the English title and author. The English title is the
// ebook's alternate title, and the English author name is the contributor's sort name, "Family, Given" flipped to "Given Family".
$englishAuthor = function(Ebook $ebook): string{
	$names = [];
	foreach($ebook->Authors as $author){
		$name = $author->SortName ?? '';
		if(str_contains($name, ', ')){
			[$family, $given] = explode(', ', $name, 2);
			$name = $given . ' ' . $family;
		}
		$names[] = $name !== '' ? $name : $author->Name;
	}

	return implode(' and ', $names);
};

?>
<? if(sizeof($ebooks) > 0){ ?>
	<section class="ebook-row" aria-labelledby="<?= $id ?>">
		<header>
			<h2 id="<?= $id ?>"><?= Formatter::EscapeHtml($title) ?></h2>
			<? if($seeAllUrl !== null){ ?>
				<a href="<?= $seeAllUrl ?>"><?= t('row.see_all') ?></a>
			<? } ?>
		</header>
		<div class="ebook-row-viewport">
			<button type="button" class="scroll prev" aria-label="<?= t('row.scroll_left', ['title' => $title]) ?>" hidden="hidden">‹</button>
			<ul class="ebook-row-track">
				<? foreach($ebooks as $ebook){ ?>
					<li>
						<a class="cover" href="<?= $ebook->Url ?>" tabindex="-1" aria-hidden="true">
							<picture>
								<? if($ebook->CoverImage2xAvifUrl !== null){ ?><source srcset="<?= $ebook->CoverImage2xAvifUrl ?> 2x, <?= $ebook->CoverImageAvifUrl ?> 1x" type="image/avif"/><? } ?>
								<? if($ebook->CoverImage2xUrl !== null){ ?><source srcset="<?= $ebook->CoverImage2xUrl ?> 2x, <?= $ebook->CoverImageUrl ?> 1x" type="image/jpeg"/><? } ?>
								<img src="<?= $ebook->CoverImageUrl ?>" alt="" height="335" width="224" loading="lazy"/>
							</picture>
						</a>
						<? $author = $englishAuthor($ebook); ?>
						<a class="caption" href="<?= $ebook->Url ?>">
							<span class="title"><?= Formatter::EscapeHtml($ebook->AlternateTitle ?? $ebook->Title) ?></span>
							<? if($author != ''){ ?><span class="author">by <?= Formatter::EscapeHtml($author) ?></span><? } ?>
						</a>
					</li>
				<? } ?>
			</ul>
			<button type="button" class="scroll next" aria-label="<?= t('row.scroll_right', ['title' => $title]) ?>" hidden="hidden">›</button>
		</div>
	</section>
<? } ?>
