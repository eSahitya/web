<section id="accessing-the-feeds">
	<h2>How to access the feeds<a class="heading-permalink" href="#accessing-the-feeds" aria-label="Permalink"></a></h2>
	<? if(Session::$User?->Benefits->CanAccessFeeds){ ?>
		<p>When prompted, enter your email address and leave the password field blank to access a feed.</p>
	<? }else{ ?>
		<p>Our <a href="/feeds/atom/new-releases">New Releases RSS/Atom ebook feeds</a> are open to everyone.</p>
		<ul>
			<li>
				<p><a href="/contribute">Produce an ebook</a> for Standard Ebooks to get lifetime access to our ebook feeds. (If you’ve already done that, <a href="/about#editor-in-chief">contact us</a> to enable your access.)</p>
			</li>
		</ul>
	<? } ?>
</section>
