<?
use function Safe\preg_match;

$feedType = null;
preg_match('/^\/feeds\/(opds|atom)/ius', Http::$Request->RelativeUri->getPath(), $matches);

if(isset($matches[1])){
	$feedType = Enums\FeedFormatType::tryFrom(strtolower($matches[1]));
}

$title = 'eSahitya Ebook Feeds';
if($feedType == Enums\FeedFormatType::Opds){
	$title = 'The eSahitya OPDS Feed';
}

if($feedType == Enums\FeedFormatType::Atom){
	$title = 'eSahitya RSS/Atom Feeds';
}

?><?= Template::Header(title: 'The eSahitya OPDS feed', description: 'Get access to the eSahitya OPDS feed for use in ereading programs in scripting.') ?>
<main>
	<section class="narrow has-hero">
		<? if($feedType == Enums\FeedFormatType::Opds){ ?>
			<h1>The eSahitya OPDS Feed</h1>
		<? }elseif($feedType == Enums\FeedFormatType::Atom){ ?>
			<h1>eSahitya RSS/Atom Feeds</h1>
		<? }else{ ?>
			<h1>eSahitya Ebook Feeds</h1>
		<? } ?>
		<picture data-caption="Rack Pictures for Dr. Nones. William A. Mitchell, 1879">
			<source srcset="/images/rack-picture-for-dr-nones@2x.avif 2x, /images/rack-picture-for-dr-nones.avif 1x" type="image/avif"/>
			<source srcset="/images/rack-picture-for-dr-nones@2x.jpg 2x, /images/rack-picture-for-dr-nones.jpg 1x" type="image/jpeg"/>
			<img src="/images/rack-picture-for-dr-nones@2x.jpg" alt="Postal mail attached to a billboard."/>
		</picture>
		<ul class="message error">
			<li>
			</li>
		</ul>
		<?= Template::FeedHowTo() ?>
	</section>
</main>
<?= Template::Footer() ?>
