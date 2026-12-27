from pathlib import Path

from jinja2 import Environment, FileSystemLoader
from weasyprint import HTML
from weasyprint.urls import URLFetcher

TEMPLATES_DIR = Path(__file__).parent / "templates"
# The reports carry text the family typed or imported, which is never read as markup.
_env = Environment(loader=FileSystemLoader(TEMPLATES_DIR), autoescape=True)


def render_pdf(template_name: str, context: dict) -> bytes:
    template = _env.get_template(template_name)
    html = template.render(**context)
    # A report embeds all it shows, so the renderer reads no file and opens no connection.
    fetcher = URLFetcher(allowed_protocols=("data",), allow_redirects=False)
    return HTML(string=html, url_fetcher=fetcher).write_pdf()
