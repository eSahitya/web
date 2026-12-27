<?
// Composer auto-loads the `lib/` directory in `composer.json`.
require __DIR__ . '/../vendor/autoload.php';
require_once('Constants.php');

use function Safe\error_log;
use function Safe\mb_internal_encoding;
use function Safe\mb_http_output;
use function Safe\ob_end_clean;
use function Safe\ob_start;
use function Safe\preg_match;
use function Safe\preg_replace;

mb_internal_encoding('UTF-8');
mb_http_output('UTF-8');
date_default_timezone_set('UTC');

/**
 * Convenient shorthand alias of `var_dump()`.
 *
 * @param mixed $var The variable to dump.
 */
function vd(mixed $var): void{
	var_dump($var);
}

/**
 * Convenient shorthand alias to `var_dump()`, then `die()`.
 *
 * @param mixed $var The variable to dump.
 */
function vdd(mixed $var): void{
	var_dump($var);
	die();
}

/**
 * `var_dump()` into a string.
 *
 * @param mixed $var The variable to dump into a string.
 *
 * @return string The output of `var_dump()`.
 */
function vds(mixed $var): string{
	ob_start();
	var_dump($var);
	$str = ob_get_contents();
	if($str === false){
		$str = '';
	}
	ob_end_clean();
	return $str;
}

// Custom error handler to output more details about the specific Apache request that caused an exception.
if(SITE_STATUS == SITE_STATUS_LIVE){
	set_exception_handler(function(Throwable $ex): void{
		$errorString = "----------------------------------------\n";
		$errorString .= trim(vds(array_intersect_key($_SERVER, ['REQUEST_URI' => '', 'QUERY_STRING' => '', 'REQUEST_METHOD' => '', 'REDIRECT_QUERY_STRING' => '', 'REDIRECT_URL' => '', 'SCRIPT_FILENAME' => '', 'REMOTE_ADDR' => '', 'HTTP_COOKIE' => '', 'HTTP_USER_AGENT' => '', 'SCRIPT_URI' => ''])));

		if(sizeof($_POST) > 0){
			$errorString .= "POST DATA:\n";
			$errorString .= vds($_POST);
		}

		error_log($errorString);

		throw $ex; // Send the exception back to PHP for its usual logging routine.
	});
}

// Loaded explicitly because it also defines the `t()` helper function, which the class autoloader can't provide.
require_once(__DIR__ . '/I18n.php');

Http::Initialize();
I18n::Initialize();
Session::InitializeFromCookie();

// Every PHP response is `no-store` unless the page says otherwise. This is set here rather than in Apache, because Apache's
// `Header` directives can't see headers that PHP-FPM sends, so they could only add a second, conflicting `cache-control`.
header('cache-control: no-store');

// Let browsers and crawlers revalidate a page instead of downloading it again. A successful GET page gets an `ETag` hashed from
// its body, and a request whose `If-None-Match` matches gets an empty HTTP 304. Pages can differ per visitor (colour scheme,
// banners), but the hash covers the whole body, so a visitor only ever gets a 304 for the exact page they already hold.
// Skipped for logged-in users, file downloads, and responses that set their own `ETag` or `cache-control`, such as feeds.
if(in_array(Http::$Request->RawMethod, [Enums\HttpMethod::Get, Enums\HttpMethod::Head], true) && Session::$User === null){
	ob_start(function(string $body, int $phase): string{
		$isWholeBody = ($phase & PHP_OUTPUT_HANDLER_START) && ($phase & PHP_OUTPUT_HANDLER_FINAL);
		if(!$isWholeBody || $body === '' || headers_sent() || http_response_code() !== 200){
			return $body;
		}

		foreach(headers_list() as $header){
			if(preg_match('/^(etag|x-sendfile):/i', $header) || (preg_match('/^cache-control:/i', $header) && !preg_match('/^cache-control:\s*no-store\s*$/i', $header))){
				return $body;
			}
		}

		$etag = hash('xxh128', $body);
		header('etag: "' . $etag . '"');
		// `private`: the page can vary by cookie, so shared caches must not keep it.
		header('cache-control: private, no-cache');

		// Compare ignoring a weak `W/` prefix and the `-gzip` suffix that compression (Apache or Caddy) adds to the tag.
		foreach(explode(',', Http::$Request->Headers['if-none-match'] ?? '') as $candidate){
			$candidate = preg_replace('/^\s*(?:W\/)?"?|(?:-gzip)?"?\s*$/', '', $candidate);
			if($candidate === $etag || $candidate === '*'){
				http_response_code(Enums\HttpCode::NotModified->value);
				return '';
			}
		}

		return $body;
	});
}
