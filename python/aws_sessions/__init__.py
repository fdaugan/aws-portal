"""AWS Sessions, served by the Python that comes with the AWS CLI.

Once listed in the `[plugins]` section of the AWS config file, this package is imported by every `aws`
command, and `_add_command` runs each time the CLI builds its command table. Both must stay cheap and
must never fail: a failure here would break every `aws` command, not only `aws portal`.
"""


def awscli_initialize(cli):
    cli.register("building-command-table.main", _add_command)


def _add_command(command_table, session, **kwargs):
    try:
        from .plugin import PortalCommand
    except Exception as e:  # noqa: BLE001 - whatever it is, the other commands must keep working
        import sys

        sys.stderr.write(f"aws-sessions: the `aws portal` command is unavailable ({type(e).__name__}: {e})\n")
        return
    command_table["portal"] = PortalCommand(session)
