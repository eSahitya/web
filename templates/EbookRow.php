<?
/**
 * @var string $title
 * @var string $id
 * @var array<Ebook> $ebooks
 * @var ?string $seeAllUrl
 */

$seeAllUrl ??= null;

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
						<a href="<?= $ebook->Url ?>">
							<picture>
								<? if($ebook->CoverImage2xAvifUrl !== null){ ?><source srcset="<?= $ebook->CoverImage2xAvifUrl ?> 2x, <?= $ebook->CoverImageAvifUrl ?> 1x" type="image/avif"/><? } ?>
								<? if($ebook->CoverImage2xUrl !== null){ ?><source srcset="<?= $ebook->CoverImage2xUrl ?> 2x, <?= $ebook->CoverImageUrl ?> 1x" type="image/jpeg"/><? } ?>
								<img src="<?= $ebook->CoverImageUrl ?>" alt="" height="335" width="224" loading="lazy"/>
							</picture>
							<span class="info">
								<span class="title"><?= Formatter::EscapeHtml($ebook->Title) ?></span>
								<? if((string)$ebook->AuthorsHtml != ''){ ?><span class="author"><?= Formatter::EscapeHtml(strip_tags((string)$ebook->AuthorsHtml)) ?></span><? } ?>
							</span>
						</a>
					</li>
				<? } ?>
			</ul>
			<button type="button" class="scroll next" aria-label="<?= t('row.scroll_right', ['title' => $title]) ?>" hidden="hidden">›</button>
		</div>
	</section>
<? } ?>
