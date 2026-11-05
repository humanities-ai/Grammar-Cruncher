from dotenv import load_dotenv

from rules.app import create_app

load_dotenv(override=False)

app = create_app()
