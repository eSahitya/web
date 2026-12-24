<?
use Safe\DateTimeImmutable;
use function Safe\filemtime;

/**
 * @var ?string $title
 * @var ?string $highlight
 * @var ?string $description
 * @var ?string $feedUrl
 * @var ?string $feedTitle
 * @var ?string $downloadUrl
 * @var ?string $canonicalUrl
 * @var ?string $coverUrl
 */

$title ??= null;
$highlight ??= null;
$description ??= null;
$feedUrl ??= null;
$feedTitle ??= null;
$downloadUrl ??= null;
$canonicalUrl ??= null;
$coverUrl ??= null;
$css ??= [];
$isManual ??= false;
$isXslt ??= false;
$isErrorPage ??= false;
$ogType ??= 'website';

$colorScheme = Enums\ColorSchemeType::tryFrom(Http::$Request->Cookies->Get('color-scheme') ?? Enums\ColorSchemeType::Dark->value) ?? Enums\ColorSchemeType::Dark;
$showPublicDomainDayBanner = false && PD_NOW > new DateTimeImmutable('January 1, 9:00 AM', SITE_TZ) && PD_NOW < new DateTimeImmutable('January 14', LATEST_CONTINENTAL_US_TZ) && !(Http::$Request->Cookies->Get('hide-public-domain-day-banner', 'bool') ?? false);

// As of Sep. 2022, all versions of Safari have a bug where if the page is served as XHTML, then `<picture>` elements download all `<source>`s instead of the first supported match.
// So, we try to detect Safari here, and don't use multiple `<source>` if we find Safari.
// See <https://bugs.webkit.org/show_bug.cgi?id=245411>.
$isSafari = stripos(Http::$Request->Headers['user-agent'] ?? '', 'safari') !== false;

if(!$isXslt){
	if(!$isSafari){
		header('content-type: application/xhtml+xml; charset=utf-8');
		print("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n");
	}
	print("<!DOCTYPE html>\n");
}
?>
<html xmlns="http://www.w3.org/1999/xhtml" lang="<?= I18n::HtmlLang() ?>"<? if(I18n::Direction() == 'rtl'){ ?> dir="rtl"<? } ?>>
<head prefix="twitter: https://twitter.com/ schema: http://schema.org/"><? /* The `og` RDFa prefix is part of the RDFa spec */ ?>
	<meta charset="utf-8"/>
	<title><? if($title !== null){ ?><?= Formatter::EscapeHtml($title) ?> - <? } ?><?= t('site.tagline') ?></title>
	<? if($description !== null){ ?>
		<meta content="<?= Formatter::EscapeHtml($description) ?>" name="description"/>
	<? } ?>
	<meta content="width=device-width, initial-scale=1" name="viewport"/>
	<link rel="preload" as="font" href="/fonts/crimson-pro.woff2" type="font/woff2" crossorigin="anonymous"/> <? /* Fonts require the crossorigin attribute */ ?>
	<link rel="preload" as="font" href="/fonts/league-spartan-bold.woff2" type="font/woff2" crossorigin="anonymous"/>
	<link rel="preload" as="font" href="/fonts/fork-awesome-subset.woff2" type="font/woff2" crossorigin="anonymous"/>
	<link rel="preload" as="font" href="/fonts/crimson-pro-italic.woff2" type="font/woff2" crossorigin="anonymous"/> <? /* Don't preload bold/bold-italic as those are used far less frequently */ ?>
	<? if(Template::IsEreaderBrowser()){ ?>
		<link rel="preload" as="font" href="/fonts/league-spartan-bold.ttf" type="font/ttf" crossorigin="anonymous"/>
		<link href="/css/ereader.css?version=<?= filemtime(WEB_ROOT . '/css/ereader.css') ?>" media="screen" rel="stylesheet" type="text/css"/>
	<? }else{ ?>
		<link href="/css/core.css?version=<?= filemtime(WEB_ROOT . '/css/core.css') ?>" media="screen" rel="stylesheet" type="text/css"/>
		<link href="/css/language.css?version=<?= filemtime(WEB_ROOT . '/css/language.css') ?>" media="screen" rel="stylesheet" type="text/css"/>
		<script src="/scripts/language-menu.js" defer="defer"></script>
		<? if($colorScheme == Enums\ColorSchemeType::Auto || $colorScheme == Enums\ColorSchemeType::Dark){ ?>
			<link href="/css/dark.css?version=<?= filemtime(WEB_ROOT . '/css/dark.css') ?>" media="screen<? if($colorScheme == Enums\ColorSchemeType::Auto){ ?> and (prefers-color-scheme: dark)<? } ?>" rel="stylesheet" type="text/css"/>
		<? } ?>
	<? } ?>
	<? if($isManual){ ?>
		<link href="/css/manual.css?version=<?= filemtime(WEB_ROOT . '/css/manual.css') ?>" media="screen" rel="stylesheet" type="text/css"/>
		<? if($colorScheme == Enums\ColorSchemeType::Auto || $colorScheme == Enums\ColorSchemeType::Dark){ ?>
			<link href="/css/manual-dark.css?version=<?= filemtime(WEB_ROOT . '/css/manual-dark.css') ?>" media="screen<? if($colorScheme == Enums\ColorSchemeType::Auto){ ?> and (prefers-color-scheme: dark)<? } ?>" rel="stylesheet" type="text/css"/>
		<? } ?>
	<? } ?>
	<? foreach($css as $url){ ?>
		<link href="<?= Formatter::EscapeHtml($url) ?>?version=<?= filemtime(WEB_ROOT . $url) ?>" media="screen" rel="stylesheet" type="text/css"/>
	<? } ?>
	<? if($canonicalUrl !== null){ ?>
		<link rel="canonical" href="<?= Formatter::EscapeHtml(I18n::AbsoluteUrl($canonicalUrl)) ?>" />
	<? } ?>
	<? if(!$isErrorPage){ ?>
		<? foreach(array_keys(I18n::LANGUAGES) as $languageCode){ ?>
			<link rel="alternate" hreflang="<?= $languageCode ?>" href="<?= Formatter::EscapeHtml(SITE_URL . I18n::SwitchUrl($languageCode)) ?>"/>
		<? } ?>
		<link rel="alternate" hreflang="x-default" href="<?= Formatter::EscapeHtml(SITE_URL . I18n::SwitchUrl(I18n::DEFAULT_LANGUAGE)) ?>"/>
	<? } ?>
	<link href="/images/favicons/apple-touch-icon.png?v=2" rel="apple-touch-icon" sizes="180x180"/>
	<link href="/images/favicons/favicon-64x64.png?v=2" rel="icon" sizes="64x64" type="image/png"/>
	<link href="/images/favicons/favicon-32x32.png?v=2" rel="icon" sizes="32x32" type="image/png"/>
	<link href="/images/favicons/favicon-16x16.svg?v=2" rel="icon" sizes="16x16" type="image/svg+xml"/>
	<link href="/manifest.json" rel="manifest"/>
	<script src="/scripts/register-service-worker.js?version=<?= filemtime(WEB_ROOT . '/scripts/register-service-worker.js') ?>" defer="defer"></script>
	<? if($feedUrl !== null){ ?>
		<link rel="alternate" type="application/atom+xml" title="<?= Formatter::EscapeHtml($feedTitle) ?>" href="<?= SITE_URL ?>/feeds/atom<?= Formatter::EscapeHtml($feedUrl) ?>"/>
		<link rel="alternate" type="application/atom+xml;profile=opds-catalog;kind=acquisition" title="<?= Formatter::EscapeHtml($feedTitle) ?>" href="<?= SITE_URL ?>/feeds/opds<?= Formatter::EscapeHtml($feedUrl) ?>"/>
	<? } ?>
	<link rel="alternate" type="application/atom+xml" title="eSahitya - New Releases" href="<?= SITE_URL ?>/feeds/atom/new-releases"/>
	<link rel="alternate" type="application/atom+xml;profile=opds-catalog;kind=acquisition" title="eSahitya - New Releases" href="<?= SITE_URL ?>/feeds/opds/new-releases"/>
	<link rel="search" href="<?= SITE_URL ?>/opensearch" type="application/opensearchdescription+xml" title="eSahitya"/><? // Firefox will show this as `Search with eSahitya`. Can't include `charset` in the MIME type because Chrome will refuse it. ?>
	<? if(!$isErrorPage){ ?>
		<meta content="#394451" name="theme-color"/>
		<meta content="<? if($title !== null){ ?><?= Formatter::EscapeHtml($title) ?><? }else{ ?>eSahitya<? } ?>" property="og:title"/>
		<meta content="<?= $ogType ?>" property="og:type"/>
		<meta content="<?= SITE_URL . Http::$Request->RelativeUri->getPath() ?>" property="og:url"/>
		<meta content="<?= SITE_URL . ($coverUrl ?? '/images/logo.png?v=2') ?>" property="og:image"/>
		<meta content="summary_large_image" name="twitter:card"/>
	<? } ?>
	<? if($downloadUrl !== null){ ?>
		<meta http-equiv="refresh" content="0; url=<?= Formatter::EscapeHtml($downloadUrl) ?>" />
	<? } ?>
</head>
<body>
	<header>
		<? if($showPublicDomainDayBanner){ ?>
			<div class="public-domain-day-banner">
				<div id="confettis">
					<div class="confetti"></div>
					<div class="confetti"></div>
					<div class="confetti"></div>
					<div class="confetti"></div>
					<div class="confetti"></div>
					<div class="confetti"></div>
					<div class="confetti"></div>
					<div class="confetti"></div>
					<div class="confetti"></div>
				</div>
				<a href="/blog/public-domain-day-<?= PD_NOW->format('Y') ?>"><strong>Happy Public Domain Day <?= PD_NOW->format('Y') ?>!</strong> See what new books are free to read this January 1.</a>
				<form action="/settings" method="<?= Enums\HttpMethod::Post->value ?>">
					<input type="hidden" name="_method" value="<?= Enums\HttpMethod::Patch->value ?>" />
					<input type="hidden" name="hide-public-domain-day-banner" value="true" />
					<button class="close" title="Hide this banner">Hide this banner</button>
				</form>
			</div>
		<? } ?>
		<a href="/">eSahitya</a>
		<form class="header-search" action="/ebooks" method="get" role="search">
			<input type="search" name="query" placeholder="<?= t('search.placeholder') ?>" aria-label="<?= t('search.placeholder') ?>"/>
			<button type="submit" aria-label="<?= t('nav.advanced_search') ?>" title="<?= t('nav.advanced_search') ?>"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/></svg></button>
		</form>
		<? /* This link is hidden to regular users, and also disallowed by `robots.txt`. If a rude bot crawls this URL, `fail2ban` bans the IP for 24 hours. See `./config/fail2ban/filter.d/se.conf`. */ ?>
		<a href="/honeypot" hidden="hidden" class="honeypot" rel="nofollow">Following this link will ban your IP for 24 hours</a>
		<button type="button" class="menu-toggle" popovertarget="site-menu" aria-label="<?= t('nav.menu') ?>" title="<?= t('nav.menu') ?>"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
		<nav id="site-menu" popover="auto">
			<ul>
				<li>
					<a<? if($highlight == 'about'){ ?> aria-current="page"<? } ?> href="/about"><?= t('nav.about') ?></a>
				</li>
			</ul>
			<? /* Flat list shown in the small-screen menu, in place of the dropdown below. */ ?>
			<ul class="menu-languages" aria-label="<?= t('language.switcher') ?>">
				<? foreach(I18n::LANGUAGES as $languageCode => $language){ ?>
					<li>
						<a lang="<?= $language['htmlLang'] ?>" hreflang="<?= $languageCode ?>" href="<?= Formatter::EscapeHtml(I18n::SwitchUrl($languageCode)) ?>"<? if($languageCode == I18n::$Lang){ ?> aria-current="true"<? } ?>><?= Formatter::EscapeHtml($language['name']) ?></a>
					</li>
				<? } ?>
			</ul>
			<details class="language-menu">
				<summary aria-label="<?= t('language.switcher') ?>" title="<?= t('language.switcher') ?>">
					<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z"/></svg>
					<span><?= strtoupper(I18n::$Lang) ?></span>
					<svg class="chevron" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>
				</summary>
				<ul>
					<? foreach(I18n::LANGUAGES as $languageCode => $language){ ?>
						<li>
							<a lang="<?= $language['htmlLang'] ?>" hreflang="<?= $languageCode ?>" href="<?= Formatter::EscapeHtml(I18n::SwitchUrl($languageCode)) ?>"<? if($languageCode == I18n::$Lang){ ?> aria-current="true"<? } ?>><?= Formatter::EscapeHtml($language['name']) ?></a>
						</li>
					<? } ?>
				</ul>
			</details>
		</nav>
	</header>
