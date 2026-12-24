"""The name of the bundle of reports, which carries the school year's name."""

from __future__ import annotations

from urllib.parse import unquote

import pytest

from tests.helpers import household


@pytest.mark.parametrize(
    "year, sent_as, plain",
    [
        ('The "Big" Year', 'The "Big" Year', "The _Big_ Year"),
        ("Año escolar 二〇二六", "Año escolar 二〇二六", "A_o escolar ____"),
        ("2026/2027\nA", "2026-2027-A", "2026-2027-A"),
    ],
)
def test_the_bundle_downloads_whatever_the_year_is_called(client, year, sent_as, plain):
    _, _, _, school_year = household(client)
    renamed = client.patch(f"/api/school-years/{school_year['id']}", json={"name": year})
    assert renamed.status_code == 200, renamed.text

    response = client.get(f"/api/reports/all?school_year_id={school_year['id']}&format=csv")

    assert response.status_code == 200
    assert response.content.startswith(b"PK")
    disposition = response.headers["content-disposition"]
    fallback, encoded = disposition.split("; filename*=UTF-8''")
    assert fallback == f'attachment; filename="{plain}-reports-csv.zip"'
    assert unquote(encoded) == f"{sent_as}-reports-csv.zip"
