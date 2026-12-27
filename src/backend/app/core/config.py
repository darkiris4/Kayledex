from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    attachments_dir: str = "/data/attachments"
    # Erasing everything is refused unless it is switched on.
    allow_factory_reset: bool = False
    # Where the backup taken before erasing is written. It has to exist already, so that
    # the archive cannot end up somewhere that is not kept.
    backup_dir: str = "/data/backups"
    # The largest export accepted for import. It may unpack to twice this.
    import_max_mb: int = 512
    # Set from the release tag at image build time; "dev" for a local or untagged build.
    kayledex_version: str = "dev"


settings = Settings()
