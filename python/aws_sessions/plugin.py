"""The `aws portal` command. Imported inside the AWS CLI whenever it builds its command table, so it imports
nothing of the server until the command runs."""

from __future__ import annotations

from awscli.customizations.commands import BasicCommand

from .config import DESCRIPTION


class PortalCommand(BasicCommand):
    NAME = "portal"
    DESCRIPTION = DESCRIPTION
    ARG_TABLE = [
        {"name": "fake", "action": "store_true", "help_text": "Built-in fake sessions and accounts; no AWS call."},
        {"name": "no-open", "action": "store_true", "help_text": "Do not open the unlock link in the browser."},
        {"name": "dev", "action": "store_true", "help_text": "For the Vite dev server on port 47821; no built files."},
    ]

    def _run_main(self, parsed_args, parsed_globals):
        from .cli import serve

        return serve(dev=parsed_args.dev, fake=parsed_args.fake, open_browser=not parsed_args.no_open)
