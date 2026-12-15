# Database credentials never enter the repository or Compose interpolation.
from pathlib import Path
import os
import secrets

for role in ("owner", "reader", "writer"):
    file = Path("/secrets") / role / ("pulse_" + role)
    if not file.exists():
        with file.open("x") as target:
            target.write(secrets.token_hex(32))
    os.chown(file, 10001, 10001)
    file.chmod(0o400)
    if role == "owner":
        # The postgres entrypoint rereads POSTGRES_PASSWORD_FILE as its own user.
        file.chmod(0o444)
