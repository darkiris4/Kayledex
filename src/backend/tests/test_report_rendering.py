from PIL import Image

from app.reports.pdf import _env, render_pdf

_HOSTILE = '<img src="file:///etc/passwd"><a rel="attachment" href="file:///etc/passwd">x</a>'
_TEMPLATE = "curriculum_progress.html"


def _context(**extra):
    return {
        "title": "Curriculum Progress",
        "family_name": _HOSTILE,
        "student_name": _HOSTILE,
        "grade": None,
        "school_year_name": _HOSTILE,
        "generated_date": "2026-01-01",
        "logo_data_uri": None,
        "data": [],
        **extra,
    }


def test_typed_text_is_not_read_as_markup():
    html = _env.get_template(_TEMPLATE).render(**_context())

    assert "<img src=" not in html
    assert "&lt;img src=" in html


def test_the_renderer_loads_no_local_file(tmp_path, caplog):
    logo = tmp_path / "logo.png"
    Image.new("RGB", (1, 1)).save(logo)

    pdf = render_pdf(_TEMPLATE, _context(logo_data_uri=logo.as_uri()))

    assert pdf.startswith(b"%PDF")
    assert b"/Subtype /Image" not in pdf
    assert str(logo) in caplog.text
