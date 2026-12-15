from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    attachments_dir: str = "/data/attachments"
    # Set from the release tag at image build time; "dev" for a local or untagged build.
    kayledex_version: str = "dev"


settings = Settings()
