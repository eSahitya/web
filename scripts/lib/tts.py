"""Shared rules for narrated audio: which elements of a book page are narrated, and the hash of each one's text.

A narrated clip is stored as `<audio root>/<narrator>/<hash>.mp3`, where the hash comes from the text it reads.
The deploy script stamps each block's hash on the page as `data-tts`, and the read-aloud player asks the server
for that file; if it isn't there, the player reads the block with the browser's own voice. So when a block's
text changes (a Wikisource fix, say), it gets a new hash, and only that block needs a new clip.

Everything that hashes text must go through `blocks()` here, so the page and the clips always agree.
Standard library only: the deploy runs with the container's system Python.
"""

import hashlib
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET

XHTML = "{http://www.w3.org/1999/xhtml}"
EPUB_TYPE = "{http://www.idpf.org/2007/ops}type"

# The elements narrated as one clip each. A block that contains another block (an `<li>` holding `<p>`s, say)
# is not narrated itself; its inner blocks are.
BLOCK_TAGS = ("p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "figcaption")
BLOCK_RE = re.compile(r"<(" + "|".join(BLOCK_TAGS) + r")(?=[\s>/])")


def _is_noteref(el: ET.Element) -> bool:
	return "noteref" in el.get(EPUB_TYPE, "").split()


def _spoken_text(el: ET.Element) -> str:
	"""The text a narrator reads for an element: its text without footnote reference numbers."""
	parts = [el.text or ""]
	for child in el:
		if not _is_noteref(child):
			parts.append(_spoken_text(child))
		parts.append(child.tail or "")
	return "".join(parts)


def normalize(text: str) -> str:
	return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text)).strip()


def text_hash(text: str) -> str:
	return hashlib.sha256(normalize(text).encode("utf-8")).hexdigest()[:16]


def _is_block(el: ET.Element) -> bool:
	return el.tag.startswith(XHTML) and el.tag[len(XHTML):] in BLOCK_TAGS


def blocks(xhtml: str) -> list[dict]:
	"""Every block element of the page in document order: its tag, spoken text and hash.

	Blocks that contain other blocks, or have no letters or digits to read, get `hash` None.
	"""
	root = ET.fromstring(xhtml.encode("utf-8"))
	result = []
	for el in root.iter():
		if not _is_block(el):
			continue
		text = normalize(_spoken_text(el))
		has_inner_block = any(_is_block(inner) for inner in el.iter() if inner is not el)
		readable = not has_inner_block and re.search(r"[^\W_]", text) is not None
		result.append({"tag": el.tag[len(XHTML):], "text": text, "hash": text_hash(text) if readable else None})
	return result


def stamp(xhtml: str) -> str:
	"""Return the page with `data-tts="<hash>"` added to each readable block. Nothing else in the file changes."""
	found = blocks(xhtml)
	body_start = xhtml.find("<body")
	matches = [m for m in BLOCK_RE.finditer(xhtml) if m.start() > body_start]
	if len(matches) != len(found) or any(m.group(1) != b["tag"] for m, b in zip(matches, found)):
		raise ValueError("block elements in the markup don't line up with the parsed page")

	out = []
	last = 0
	for m, b in zip(matches, found):
		out.append(xhtml[last:m.end()])
		if b["hash"]:
			out.append(f' data-tts="{b["hash"]}"')
		last = m.end()
	out.append(xhtml[last:])
	return "".join(out)


def main(argv: list[str]) -> int:
	usage = "usage: tts.py stamp FILE... | tts.py list FILE"
	if len(argv) < 2:
		print(usage, file=sys.stderr)
		return 2

	command, files = argv[0], argv[1:]
	if command == "stamp":
		status = 0
		for path in files:
			with open(path, encoding="utf-8") as f:
				xhtml = f.read()
			try:
				stamped = stamp(xhtml)
			except (ValueError, ET.ParseError) as e:
				# Not fatal: the page still works, read by the browser's voice only.
				print(f"Warning: not adding narration hashes to {path}: {e}", file=sys.stderr)
				status = 1
				continue
			with open(path, "w", encoding="utf-8") as f:
				f.write(stamped)
		return status

	if command == "list":
		with open(files[0], encoding="utf-8") as f:
			xhtml = f.read()
		for i, b in enumerate(b for b in blocks(xhtml) if b["hash"]):
			print(f"{i}\t{b['hash']}\t{len(b['text'])}\t{b['text'][:60]}")
		return 0

	print(usage, file=sys.stderr)
	return 2


if __name__ == "__main__":
	sys.exit(main(sys.argv[1:]))
