<?
/**
 * GET	/ebooks/:url-path/downloads/*
 *
 * Download an ebook file, i.e. an epub or azw3 file.
 *
 * Logged-in users are exempt from the download rate limit, as are requests with an email address or API key for an account with `CanAccessFeeds`.
 *
 * For an available file, a request that passes any applicable rate-limit checks skips the donation page if any of these conditions apply.
 * - The user is logged in.
 * - The `hide-donation-messages` cookie is true and the HTTP referrer is on `standardebooks.org` or one of its subdomains.
 * - The `download-count` cookie is greater than four and the HTTP referrer is on `standardebooks.org` or one of its subdomains.
 * - The Basic Auth username or `identifier` query parameter matches an email address or API key for an account with `CanAccessFeeds`.
 * - The `download-token` is valid for the requested file.
 */

use Safe\DateTimeImmutable;
use Uri\Rfc3986\Uri;

$ebook = null;
$downloadUrl = null;
$downloadCount = Http::$Request->Cookies->Get('download-count', 'int') ?? 0;

$identifier = Http::$Request->Username ?? Http::$Request->UriQueryString->Get('identifier');
$hasEligibleIdentifier = Feed::IdentifierCanAccessFeeds($identifier);

try{
	/** @var non-falsy-string $urlPath Contains the portion of the URL (without query string) that comes after `https://standardebooks.org/ebooks/`. */
	$urlPath = Http::$Request->QueryString->Get('url-path') ?? null;
	$ebookIdentifier = EBOOKS_IDENTIFIER_PREFIX . $urlPath;
	$ebook = Ebook::GetByIdentifier($ebookIdentifier);

	if($ebook->IsPlaceholder()){
		throw new Exceptions\FileInvalidException();
	}

	$filename = Http::$Request->QueryString->Get('filename');
	if(!isset($filename)){
		throw new Exceptions\FileInvalidException();
	}

	try{
		$format = Enums\EbookFormatType::FromFilename($filename);
	}
	catch(Exceptions\EbookFormatInvalidException){
		throw new Exceptions\FileInvalidException();
	}

	$downloadUrl = $ebook->GetDownloadUrl($format);

	if($downloadUrl === null){
		throw new Exceptions\FileInvalidException();
	}

	$downloadPath = WEB_ROOT . $downloadUrl;
	if(!is_file($downloadPath)){
		throw new Exceptions\FileInvalidException();
	}

	$ipAddress = Http::$Request->RemoteAddress;
	$userAgent = Http::$Request->Headers['user-agent'] ?? null;

	if(!isset(Session::$User) && !$hasEligibleIdentifier && $ipAddress !== null){
		$limitExceeded = false;

		// Check for excessive downloads.
		$shortDownloadCount = EbookDownload::GetCountByIpAddressSince($ipAddress, NOW->modify('-30 seconds'));
		if($shortDownloadCount > SHORT_DOWNLOAD_COUNT){
			$limitExceeded = true;
		}
		else{
			$longDownloadCount = EbookDownload::GetCountByIpAddressSince($ipAddress, NOW->modify('-6 hour'));
			if($longDownloadCount > LONG_DOWNLOAD_COUNT){
				$limitExceeded = true;
			}
		}

		if($limitExceeded){
			$rateLimitedIp = new RateLimitedIp();
			$rateLimitedIp->IpAddress = $ipAddress;
			$rateLimitedIp->Create();
			Template::ExitWithCode(Enums\HttpCode::TooManyRequests);
		}
	}

	// A valid continuation token lets the donation page start the download even without cookies.
	$hasValidDownloadToken = EbookDownload::IsTokenValid(Http::$Request->QueryString->Get('download-token'), $downloadUrl);

	$hasDownloadCookie = (Http::$Request->Cookies->Get('hide-donation-messages', 'bool') ?? false) || $downloadCount > 4;
	$hasCookieExemption = false;
	$referrer = Http::$Request->Headers['referer'] ?? null;
	if($hasDownloadCookie && $referrer !== null){
		$referrerUrl = Uri::parse($referrer);
		$referrerHost = $referrerUrl?->getHost() ?? '';
		$hasCookieExemption = $referrerHost === 'standardebooks.org' || str_ends_with($referrerHost, '.standardebooks.org');
	}

	if(isset(Session::$User) || $hasCookieExemption || $hasEligibleIdentifier || $hasValidDownloadToken){
		// Download the file directly, without showing the thank you page.
		$source = Enums\EbookDownloadSource::DownloadPage;
		if($hasEligibleIdentifier || (!$hasValidDownloadToken && Http::$Request->QueryString->Get('source') === Enums\EbookDownloadSource::Feed->value)){
			$source = Enums\EbookDownloadSource::Feed;
		}

		try{
			$ebook->AddDownload($ipAddress, $userAgent, $source);
		}
		catch(Exceptions\EbookDownloadInvalidException){
			// Pass. Allow the download to continue even if it isn't recorded.
		}

		// Everything OK, serve the file using Apache.
		// The `xsendfile` Apache module tells Apache to serve the file, including `not-modified` or `etag` headers.
		// Much more efficient than reading it in PHP and outputting it that way.
		header('x-sendfile: ' . $downloadPath);
		header('content-type: ' . $format->GetMimeType());
		header('content-disposition: attachment; filename="' . basename($downloadPath) . '"');
		exit();
	}

	$downloadUrl .= '?download-token=' . EbookDownload::CreateToken($downloadUrl);

	// Increment local download count, expires in 2 weeks.
	$downloadCount++;
	setcookie('download-count', (string)$downloadCount, ['expires' => intval((new DateTimeImmutable('+2 week'))->format(Enums\DateTimeFormat::UnixTimestamp->value)), 'path' => '/', 'domain' => SITE_DOMAIN, 'secure' => true, 'httponly' => false, 'samesite' => 'Lax']);
}
catch(Exceptions\FileInvalidException | Exceptions\EbookNotFoundException){
	Template::ExitWithCode(Enums\HttpCode::NotFound);
}
?><?= Template::Header(title: 'Your Download Has Started!', downloadUrl: $downloadUrl, canonicalUrl: $ebook->Url . '/downloads/' . rawurlencode($filename)) ?>
<main class="donate">
	<h1>Your Download Has Started!</h1>
	<div class="thank-you-container">
		<picture>
			<? if($ebook->CoverImage2xAvifUrl !== null){ ?><source srcset="<?= $ebook->CoverImage2xAvifUrl ?> 2x, <?= $ebook->CoverImageAvifUrl ?> 1x" type="image/avif"/><? } ?>
			<source srcset="<?= $ebook->CoverImage2xUrl ?> 2x, <?= $ebook->CoverImageUrl ?> 1x" type="image/jpeg"/>
			<img class="ebook" src="<?= $ebook->CoverImage2xUrl ?>" alt="The cover for the Standard Ebooks edition of <?= Formatter::EscapeHtml(strip_tags($ebook->TitleWithCreditsHtml)) ?>" property="schema:image" height="335" width="224"/>
		</picture>
		<div>
		</div>
	</div>
</main>
<?= Template::Footer() ?>
