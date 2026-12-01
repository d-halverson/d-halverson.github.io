"""Local preview of a blog post without Jekyll (nothing to install).

Uses a published post from the live site as the page template (its layout and
inlined theme CSS), swaps in this post's title, date, tags and body (rendered
from the Markdown on every request, so edits show on refresh), and serves the
repo's /assets so unpublished images load. The Markdown renderer is a small
subset (headings, paragraphs, lists, bold, italics, code, links, raw <img>
lines), so a post using tables or code blocks needs it extended.

usage (from the repo root):
  python3 -I _tools/preview/serve_preview.py _posts/<post>.md [port] [template_url]
then open http://localhost:<port>/<slug>/   (port defaults to 4000)
"""
import html
import http.server
import math
import os
import re
import subprocess
import sys
from datetime import datetime

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
POST = os.path.abspath(sys.argv[1])
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 4000
TEMPLATE_URL = sys.argv[3] if len(sys.argv) > 3 else 'https://d-halverson.github.io/scan-the-bag/'
SLUG = re.sub(r'^\d{4}-\d{2}-\d{2}-', '', os.path.splitext(os.path.basename(POST))[0])
SITE = 'https://d-halverson.github.io'
# curl, not urllib: this Mac's python3 has no CA bundle, so its HTTPS fails
# with CERTIFICATE_VERIFY_FAILED, while curl uses the system's certificates.
TEMPLATE_HTML = subprocess.run(['curl', '-fsSL', '--max-time', '20', TEMPLATE_URL],
                               check=True, capture_output=True, text=True).stdout


def smart(text):
    """Curly apostrophes/quotes in text outside tags and code, like kramdown."""
    out = []
    for part in re.split(r'(<[^>]+>|<code>.*?</code>)', text):
        if part.startswith('<'):
            out.append(part)
            continue
        part = re.sub(r"(\w)'(\w)", '\\1\u2019\\2', part)
        part = re.sub(r'"([^"]*)"', '\u201c\\1\u201d', part)
        out.append(part)
    return ''.join(out)


def inline(s):
    if s.lstrip().startswith('<'):
        return s.replace(f'{SITE}/assets/', '/assets/')
    s = html.escape(s, quote=False)
    s = re.sub(r'`([^`]+)`', r'<code>\1</code>', s)
    s = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', s)
    s = re.sub(r'(?<![*\w])\*([^*]+)\*(?!\*)', r'<em>\1</em>', s)
    s = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'<a href="\2">\1</a>', s)
    return smart(s)


def slugify(text):
    text = re.sub(r'<[^>]+>', '', text).lower()
    text = re.sub(r'[^\w\- ]', '', text)
    return text.strip().replace(' ', '-')


def render(body):
    parts, in_list = [], False
    for line in body.strip().split('\n'):
        if line.startswith('- '):
            if not in_list:
                parts.append('<ul>')
                in_list = True
            parts.append(f'<li>{inline(line[2:])}</li>')
            continue
        if in_list:
            parts.append('</ul>')
            in_list = False
        if not line.strip():
            continue
        m = re.match(r'(#+) (.*)', line)
        if m:
            level, text = len(m.group(1)), inline(m.group(2))
            parts.append(f'<h{level} id="{slugify(text)}">{text}</h{level}>')
        else:
            parts.append(f'<p>{inline(line)}</p>')
    if in_list:
        parts.append('</ul>')
    return ' '.join(parts)


def build():
    src = open(POST, encoding='utf-8').read()
    _, fm, body = src.split('---', 2)
    title = re.search(r'^title:\s*"(.*)"', fm, re.M).group(1)
    date = datetime.strptime(re.search(r'^date:\s*(\S+)', fm, re.M).group(1), '%Y-%m-%d')
    tags = re.findall(r'^- (.+)$', fm.split('tag:', 1)[1].split('category:', 1)[0], re.M)
    content = render(body)
    words = len(re.sub(r'<[^>]+>', ' ', content).split())

    page = TEMPLATE_HTML
    # No analytics hits from a local preview.
    page = re.sub(r'<!-- Global site tag.*?</script>\s*<script>.*?</script>', '', page, flags=re.S)
    old_title = re.search(r'<h1 class="title">(.*?)</h1>', page).group(1)
    page = page.replace(old_title, html.escape(title, quote=False))
    page = re.sub(r'<time datetime="[^"]*">[^<]*</time>',
                  f'<time datetime="{date:%d-%m-%Y}">{date:%A. %B %-d, %Y}</time>', page, count=1)
    page = re.sub(r'(<span class="reading-time"[^>]*>)\s*\d+ mins?\s*(</span>)',
                  f'\\g<1> {max(1, math.ceil(words / 200))} mins \\2', page, count=1)
    tag_html = ' '.join(f'<a class="item" href="{SITE}/tags/#{slugify(t)}">{html.escape(t)}</a>' for t in tags)
    page = re.sub(r'(<div class="post-tags">).*?(</div>)', f'\\1 {tag_html} \\2', page, count=1, flags=re.S)
    start = page.index('</div>', page.index('<div class="post-tags">')) + len('</div>')
    end = page.index('<div class="blog-navigation">')
    return page[:start] + ' ' + content + ' ' + page[end:]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=REPO, **kw)

    def do_GET(self):
        path = self.path.split('?', 1)[0]
        if path in ('/', f'/{SLUG}', f'/{SLUG}/'):
            if path != f'/{SLUG}/':
                self.send_response(302)
                self.send_header('Location', f'/{SLUG}/')
                self.end_headers()
                return
            data = build().encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if not path.startswith('/assets/'):
            self.send_error(404)
            return
        super().do_GET()


if __name__ == '__main__':
    print(f'Preview: http://localhost:{PORT}/{SLUG}/', flush=True)
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
