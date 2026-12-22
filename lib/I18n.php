<?
/**
 * Interface language support: the language of the site's own text, not of the books.
 *
 * Every page lives under a language prefix (`/en/ebooks`, `/hi/ebooks`). Apache strips the prefix, remembers it
 * in the `SITE_LANG` environment variable and in a `lang` cookie, and passes the request on, so no page needs
 * to know about it. See `config/apache/esahitya.org.conf`.
 *
 * To add a language: add it to `LANGUAGES` and to `site_langs` in the Apache config, then create `lang/<code>.php`
 * (missing keys fall back to English).
 */
class I18n{
	/**
	 * Language code => details. The first entry is the default.
	 *
	 * @var array<string, array{name: string, htmlLang: string, dir: string}>
	 */
	public const LANGUAGES = [
		'en' => ['name' => 'English', 'htmlLang' => 'en', 'dir' => 'ltr'],
		'hi' => ['name' => 'हिन्दी', 'htmlLang' => 'hi', 'dir' => 'ltr'],
	];

	public const DEFAULT_LANGUAGE = 'en';

	/** Top-level paths that are never pages, so never get a language prefix. Keep in sync with the Apache config. */
	private const NON_PAGE_ROOTS = 'css|scripts|fonts|images|feeds|webhooks|honeypot|opensearch|sitemap|vocab|\.well-known';

	public static string $Lang = self::DEFAULT_LANGUAGE;

	/** @var array<string, array<string, string|array<string, string>>> */
	private static array $Strings = [];

	/**
	 * Work out the language of this request. Call once, early.
	 */
	public static function Initialize(): void{
		$lang = $_SERVER['SITE_LANG'] ?? $_SERVER['REDIRECT_SITE_LANG'] ?? self::DEFAULT_LANGUAGE;

		self::$Lang = is_string($lang) && isset(self::LANGUAGES[$lang]) ? $lang : self::DEFAULT_LANGUAGE;

		// Only HTML pages need their links rewritten; the filter leaves other content types alone.
		if(PHP_SAPI != 'cli'){
			ob_start([self::class, 'FilterOutput']);
			header_register_callback([self::class, 'LocalizeRedirect']);
		}
	}

	// ---- Strings ---------------------------------------------------------------------------

	/**
	 * Translate a key. The result is HTML-safe, so it can be echoed anywhere, including attributes.
	 *
	 * Placeholders look like `{name}` and are replaced with the HTML-escaped value from `$params`. A value that
	 * is an array of plural forms (`one`, `other`) is chosen by `$params['count']`.
	 *
	 * @param array<string, scalar|\Stringable> $params
	 */
	public static function T(string $key, array $params = []): string{
		return Formatter::EscapeHtml(self::Plain($key, $params));
	}

	/**
	 * Like `T()`, but not HTML-escaped. Use for values that get escaped later, such as a page `<title>`.
	 *
	 * @param array<string, scalar|\Stringable> $params
	 */
	public static function Plain(string $key, array $params = []): string{
		$value = self::Load(self::$Lang)[$key] ?? self::Load(self::DEFAULT_LANGUAGE)[$key] ?? $key;

		if(is_array($value)){
			$form = self::PluralForm(self::$Lang, (int)($params['count'] ?? 0));
			$value = $value[$form] ?? $value['other'] ?? (string)reset($value);
		}

		if(sizeof($params) > 0){
			$replacements = [];
			foreach($params as $name => $param){
				$replacements['{' . $name . '}'] = (string)$param;
			}
			$value = strtr($value, $replacements);
		}

		return $value;
	}

	/**
	 * A translation that contains markup, with link or other HTML supplied by the caller as trusted placeholders.
	 *
	 * @param array<string, string> $html Placeholder name => trusted HTML.
	 * @param array<string, scalar|\Stringable> $params Ordinary placeholders, escaped.
	 */
	public static function Html(string $key, array $html, array $params = []): string{
		$value = Formatter::EscapeHtml(self::Plain($key, $params));
		$replacements = [];
		foreach($html as $name => $fragment){
			$replacements['{' . $name . '}'] = $fragment;
		}

		return strtr($value, $replacements);
	}

	/**
	 * @return array<string, string|array<string, string>>
	 */
	private static function Load(string $lang): array{
		if(!isset(self::$Strings[$lang])){
			$path = dirname(__DIR__) . '/lang/' . $lang . '.php';
			self::$Strings[$lang] = is_file($path) ? (require $path) : [];
		}

		return self::$Strings[$lang];
	}

	private static function PluralForm(string $lang, int $count): string{
		return match($lang){
			'hi' => $count == 0 || $count == 1 ? 'one' : 'other',
			default => $count == 1 ? 'one' : 'other',
		};
	}

	// ---- Language details ------------------------------------------------------------------

	public static function HtmlLang(): string{
		return self::LANGUAGES[self::$Lang]['htmlLang'];
	}

	public static function Direction(): string{
		return self::LANGUAGES[self::$Lang]['dir'];
	}

	// ---- URLs ------------------------------------------------------------------------------

	/**
	 * Whether a root-relative URL is a page that lives under a language prefix, as opposed to a file (CSS, an image,
	 * an epub download), a feed, or a URL that is already prefixed. Must agree with the Apache config.
	 */
	public static function IsPagePath(string $url): bool{
		if($url === '' || $url[0] !== '/' || str_starts_with($url, '//')){
			return false;
		}

		$path = preg_split('/[?#]/', $url, 2)[0];
		$langs = implode('|', array_keys(self::LANGUAGES));

		return !preg_match('~^/(' . $langs . ')(/|$)~', $path)
			&& !preg_match('~^/(' . self::NON_PAGE_ROOTS . ')(/|$)~', $path)
			&& !preg_match('~\.[A-Za-z0-9]{1,6}$~', $path);
	}

	/**
	 * Add the language prefix to a root-relative page URL. Anything else is returned unchanged.
	 */
	public static function Url(string $url, ?string $lang = null): string{
		return self::IsPagePath($url) ? '/' . ($lang ?? self::$Lang) . $url : $url;
	}

	/**
	 * Like `Url()`, for an absolute URL on this site (as used by canonical links).
	 */
	public static function AbsoluteUrl(string $url, ?string $lang = null): string{
		if(str_starts_with($url, SITE_URL . '/') || $url === SITE_URL){
			$relative = substr($url, strlen(SITE_URL));

			return SITE_URL . self::Url($relative === '' ? '/' : $relative, $lang);
		}

		return $url;
	}

	/**
	 * The path of the current request without its language prefix, plus the query string.
	 */
	public static function CurrentPathWithoutPrefix(): string{
		$uri = Http::$Request->RelativeUri;
		$langs = implode('|', array_keys(self::LANGUAGES));
		$path = preg_replace('~^/(' . $langs . ')(?=/|$)~', '', $uri->getRawPath()) ?? '';
		$query = $uri->getRawQuery();

		return ($path === '' ? '/' : $path) . ($query !== null && $query !== '' ? '?' . $query : '');
	}

	/**
	 * The URL of the current page in another language.
	 */
	public static function SwitchUrl(string $lang): string{
		return self::Url(self::CurrentPathWithoutPrefix(), $lang);
	}

	// ---- Output filter ---------------------------------------------------------------------

	/**
	 * Header callback: a redirect to one of our own pages keeps the reader's language.
	 */
	public static function LocalizeRedirect(): void{
		foreach(headers_list() as $header){
			if(stripos($header, 'location:') !== 0){
				continue;
			}

			$target = trim(substr($header, 9));
			$parts = parse_url($target);
			$host = $_SERVER['HTTP_HOST'] ?? '';

			if($parts === false || !isset($parts['path'])){
				return;
			}

			// Only rewrite relative redirects and ones to this site.
			if(isset($parts['host']) && $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '') !== $host && $parts['host'] !== SITE_DOMAIN){
				return;
			}

			$relative = $parts['path'] . (isset($parts['query']) ? '?' . $parts['query'] : '') . (isset($parts['fragment']) ? '#' . $parts['fragment'] : '');
			$localized = self::Url($relative);

			if($localized !== $relative){
				header('Location: ' . (isset($parts['host']) ? ($parts['scheme'] ?? 'https') . '://' . $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '') : '') . $localized);
			}

			return;
		}
	}

	/**
	 * Output-buffer callback: add the language prefix to every page link (`href` and `action`) in HTML output,
	 * so templates can keep writing `/ebooks` and still link to `/en/ebooks`.
	 */
	public static function FilterOutput(string $buffer): string{
		foreach(headers_list() as $header){
			if(stripos($header, 'content-type:') === 0){
				if(!preg_match('~xhtml\+xml|text/html~i', $header)){
					return $buffer;
				}
				break;
			}
		}

		$result = preg_replace_callback('~\b(href|action)="(/[^"]*)"~', function(array $m): string{
			return $m[1] . '="' . self::Url($m[2]) . '"';
		}, $buffer);

		return $result ?? $buffer;
	}
}

/**
 * Translate a key into the current language; the result is HTML-safe. See `I18n::T()`.
 *
 * @param array<string, scalar|\Stringable> $params
 */
function t(string $key, array $params = []): string{
	return I18n::T($key, $params);
}
