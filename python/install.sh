#!/bin/sh
# Installs `aws portal`, an AWS CLI v2 plugin, from this release folder. Needs nothing but the CLI.
#
#   ./install.sh                install or upgrade, into ~/.local/share/aws-portal
#   ./install.sh --dir DIR      install into DIR instead
#   ./install.sh --uninstall    remove it (give the same --dir if you installed with one)
#
# It copies the aws_sessions folder, then adds two lines to the [plugins] section of the AWS CLI
# config file (AWS_CONFIG_FILE, else ~/.aws/config) with `aws configure set`, and checks that the
# CLI still works; if not, it puts everything back as it was. --uninstall takes those lines back
# out, keeping a copy of the config from before as <config>.aws-portal-backup-<time>.
# AWS="path to aws" picks another AWS CLI than the first on PATH.
set -eu

AWS=${AWS:-aws}
CONFIG=${AWS_CONFIG_FILE:-$HOME/.aws/config}
DIR=${XDG_DATA_HOME:-$HOME/.local/share}/aws-portal
HERE=$(cd "$(dirname "$0")" && pwd)
ACTION=install
NO_PROMPT=--no-cli-auto-prompt # cli_auto_prompt = on would make every call below interactive
ROLLBACK=no
PLACED=no # yes from the moment this run puts its copy in place of the installed one
SNAPSHOT=
backup=

say() { printf '%s\n' "$*"; }
fail() {
	printf 'install.sh: %s\n' "$*" >&2
	exit 1
}

while [ $# -gt 0 ]; do
	case $1 in
	--dir)
		[ $# -ge 2 ] || fail "--dir needs a folder"
		DIR=$2
		shift 2
		;;
	--uninstall)
		ACTION=uninstall
		shift
		;;
	-h | --help)
		sed -n '2,12s/^# \{0,1\}//p' "$0"
		exit 0
		;;
	*) fail "unknown option: $1 (see --help)" ;;
	esac
done

# The file the CLI reads: it expands ~ and environment variables in AWS_CONFIG_FILE itself.
# shellcheck disable=SC2088 # a literal ~, which the shell left unexpanded
case $CONFIG in
"~" | "~/"*) CONFIG=$HOME${CONFIG#"~"} ;;
"~"*) fail "AWS_CONFIG_FILE=$CONFIG: write another user's home folder as a full path" ;;
esac
case $CONFIG in *'$'*) fail "AWS_CONFIG_FILE=$CONFIG: write it without variables" ;; esac
case $CONFIG in /*) ;; *) CONFIG=$(pwd)/$CONFIG ;; esac

# One spelling of the folder for install and uninstall: absolute, physical, no trailing slash.
case $DIR in /*) ;; *) DIR=$(pwd)/$DIR ;; esac
if [ -d "$DIR" ]; then DIR=$(cd "$DIR" && pwd -P); fi
while [ "$DIR" != / ] && [ "${DIR%/}" != "$DIR" ]; do DIR=${DIR%/}; done
case $DIR in *:*) fail "the folder may not contain ':', which separates plugin folders in the CLI's setting" ;; esac

# Reads [plugins] as the CLI does (Python's configparser): "key = value" or "key: value", keys in
# any case. Prints "key<TAB>value<TAB>form" per entry, the key in lower case; form is "plain" when
# the line reads "key = value" with a lower-case key, the only spelling `aws configure set` updates
# in place (for any other, it adds a second line, and the CLI can no longer read the file).
AWK_LIB='
function trim(s) { sub(/^[ \t]+/, "", s); sub(/[ \t\r]+$/, "", s); return s }
function header(s,   h) { h = substr(s, 2); sub(/\][^]]*$/, "", h); return h }
function delim(s,   e, c) { e = index(s, "="); c = index(s, ":"); if (e == 0) return c; if (c == 0) return e; return e < c ? e : c }
'

plugin_entries() {
	[ -f "$CONFIG" ] || return 0
	awk "$AWK_LIB"'
		{ s = trim($0) }
		s ~ /^\[/ { in_plugins = (header(s) == "plugins"); next }
		in_plugins && s != "" && s !~ /^[#;]/ && (d = delim(s)) > 0 {
			key = trim(substr(s, 1, d - 1))
			form = (substr(s, d, 1) == "=" && key == tolower(key)) ? "plain" : "other"
			printf "%s\t%s\t%s\n", tolower(key), trim(substr(s, d + 1)), form
		}
	' "$CONFIG"
}

entry_field() { plugin_entries | awk -F '\t' -v key="$1" -v n="$2" '$1 == key { print $n; exit }'; }

# Takes out every entry that loads aws_sessions and DIR from the plugin folders, then the [plugins]
# header if nothing, not even a comment, is left under it. Other lines are kept as they are.
# Succeeds only if it changed the file; the copy from before is then in $backup.
remove_settings() {
	[ -f "$CONFIG" ] || return 1
	tmp=$(mktemp "${TMPDIR:-/tmp}/aws-portal.XXXXXX")
	DIR=$DIR awk "$AWK_LIB"'
		BEGIN { dir = ENVIRON["DIR"] }
		{ line[NR] = $0 }
		END {
			for (i = 1; i <= NR; i++) {
				s = trim(line[i])
				if (s ~ /^\[/) {
					in_plugins = (header(s) == "plugins")
					if (in_plugins) { start = i; kept[i] = 0 }
					continue
				}
				if (!in_plugins || s == "") continue
				if (s !~ /^[#;]/ && (d = delim(s)) > 0) {
					k = tolower(trim(substr(s, 1, d - 1))); v = trim(substr(s, d + 1))
					if (v == "aws_sessions") { drop[i] = 1; continue }
					if (k == "cli_legacy_plugin_path") {
						n = split(v, parts, ":"); rest = ""
						for (j = 1; j <= n; j++) {
							p = parts[j]; sub(/\/+$/, "", p)
							if (parts[j] != "" && p != dir) rest = (rest == "" ? parts[j] : rest ":" parts[j])
						}
						if (rest == "") { drop[i] = 1; continue }
						if (rest != v) line[i] = trim(substr(s, 1, d - 1)) " " substr(s, d, 1) " " rest
					}
				}
				kept[start]++
			}
			for (h in kept) if (kept[h] == 0) drop[h] = 1
			for (i = 1; i <= NR; i++) if (!(i in drop)) print line[i]
		}
	' "$CONFIG" >"$tmp"
	if cmp -s "$tmp" "$CONFIG"; then
		rm -f "$tmp"
		return 1
	fi
	backup=$CONFIG.aws-portal-backup-$(date +%Y%m%d-%H%M%S)
	cp -p "$CONFIG" "$backup"
	cat "$tmp" >"$CONFIG" # in place: the file keeps its owner and mode
	rm -f "$tmp"
}

check_cli() {
	out=$("$AWS" --version 2>&1) || fail "\`$AWS --version\` failed: $out
If an earlier install broke it, run $0 --uninstall first."
	version=$(printf '%s\n' "$out" | grep '^aws-cli/' | head -n 1) || true
	case $version in
	aws-cli/2.*) ;;
	*) fail "this needs the AWS CLI v2; \`$AWS --version\` says: $out" ;;
	esac
	major_minor=$(printf '%s\n' "$version" | sed -n 's/.* Python\/\([0-9][0-9]*\)\.\([0-9][0-9]*\).*/\1 \2/p')
	# shellcheck disable=SC2086 # two numbers, split on purpose
	set -- $major_minor
	if [ $# -ne 2 ] || [ "$1" -lt 3 ] || { [ "$1" -eq 3 ] && [ "$2" -lt 10 ]; }; then
		fail "this needs an AWS CLI v2 that comes with Python 3.10 or later (official installers since 2.12.2); \`$AWS --version\` says: $version"
	fi
}

# What the CLI answers to `aws portal` with an unknown option, in lower case: it fails on the
# option if it knows the command, on the command ("invalid choice") if not.
portal_answer() {
	out=$("$AWS" portal --aws-portal-install-check $NO_PROMPT </dev/null 2>&1) || true
	printf '%s' "$out" | tr '[:upper:]' '[:lower:]'
}

portal_known() {
	case $(portal_answer) in *"invalid choice"*) return 1 ;; esac
}

command_works() {
	case $(portal_answer) in *"invalid choice"* | *"command is unavailable"*) return 1 ;; esac
	"$AWS" --version >/dev/null 2>&1
}

# Puts the config and the files back as they were before this run.
rollback() {
	if [ -n "$SNAPSHOT" ]; then
		cat "$SNAPSHOT" >"$CONFIG"
	else
		rm -f "$CONFIG" # there was none
	fi
	rm -rf "$DIR/aws_sessions.new"
	# The installed copy goes only if this run replaced it: until then, it is the one the config loads.
	if [ $PLACED = yes ]; then rm -rf "$DIR/aws_sessions"; fi
	if [ -e "$DIR/aws_sessions.old" ] && [ ! -e "$DIR/aws_sessions" ]; then mv "$DIR/aws_sessions.old" "$DIR/aws_sessions"; fi
	rmdir "$DIR" 2>/dev/null || true
}

on_exit() {
	status=$?
	if [ $ROLLBACK = yes ]; then
		ROLLBACK=no
		rollback
		printf 'install.sh: the config and the files are back as they were.\n' >&2
	fi
	if [ -n "$SNAPSHOT" ]; then rm -f "$SNAPSHOT"; fi
	exit $status
}
trap on_exit EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

not_written() { fail "the AWS CLI did not write to $CONFIG; is AWS_CONFIG_FILE what the CLI reads?"; }

add_package_entry() {
	[ -z "$portal" ] || return 0
	"$AWS" configure set plugins.portal aws_sessions $NO_PROMPT </dev/null
	[ "$(entry_field portal 2)" = aws_sessions ] || not_written
}

install() {
	{ [ -f "$HERE/aws_sessions/__init__.py" ] && [ -f "$HERE/aws_sessions/web/index.html" ]; } ||
		fail "run the install.sh of an extracted release archive: aws_sessions/, with its web/ folder, must be next to it"
	if [ -e "$DIR/aws_sessions" ] && [ ! -f "$DIR/aws_sessions/web/index.html" ]; then
		fail "$DIR/aws_sessions is not an installed copy (a source checkout?); pick another folder with --dir"
	fi
	check_cli

	for key in cli_legacy_plugin_path portal; do
		if [ "$(entry_field $key 3)" = other ]; then
			fail "$CONFIG spells the $key line of [plugins] in a way \`aws configure set\` cannot update; write it as: $key = $(entry_field $key 2)"
		fi
	done
	path=$(entry_field cli_legacy_plugin_path 2)
	portal=$(entry_field portal 2)
	[ -z "$portal" ] || [ "$portal" = aws_sessions ] || fail "the [plugins] section of $CONFIG already has portal = $portal"
	others=$(plugin_entries | awk -F '\t' '$1 != "cli_legacy_plugin_path" && $2 != "aws_sessions" { printf "%s ", $1 }')
	if [ -z "$path" ] && [ -n "$others" ]; then
		fail "the [plugins] section of $CONFIG has entries that the AWS CLI v2 ignores until a plugin folder is set: ${others% }. Setting a folder would load them, and break every aws command if they are not installed. Remove them first."
	fi
	old_ifs=$IFS
	IFS=:
	for entry in $path; do
		entry=${entry%/}
		if [ -n "$entry" ] && [ "$entry" != "$DIR" ] && [ -e "$entry/aws_sessions" ]; then
			IFS=$old_ifs
			fail "$entry/aws_sessions is already on the CLI's plugin path, and the CLI loads the first copy it finds. Remove $entry from cli_legacy_plugin_path in $CONFIG first."
		fi
	done
	IFS=$old_ifs

	if [ -f "$CONFIG" ]; then
		SNAPSHOT=$(mktemp "${TMPDIR:-/tmp}/aws-portal-config.XXXXXX")
		cat "$CONFIG" >"$SNAPSHOT"
	fi
	ROLLBACK=yes

	# Files first: once the config names the package, every aws command imports it.
	mkdir -p "$DIR"
	DIR=$(cd "$DIR" && pwd -P)
	rm -rf "$DIR/aws_sessions.new" "$DIR/aws_sessions.old"
	cp -R "$HERE/aws_sessions" "$DIR/aws_sessions.new"
	if [ -e "$DIR/aws_sessions" ]; then mv "$DIR/aws_sessions" "$DIR/aws_sessions.old"; fi
	PLACED=yes
	mv "$DIR/aws_sessions.new" "$DIR/aws_sessions"

	# Each `aws configure set` loads the plugins already configured, so the order matters. With no
	# folder set yet, the CLI v2 loads nothing from [plugins]: the package entry goes first. With a
	# folder, ours joins it first, so that the package entry can then be loaded.
	if [ -z "$path" ]; then
		add_package_entry
		"$AWS" configure set plugins.cli_legacy_plugin_path "$DIR" $NO_PROMPT </dev/null
	else
		case ":$path:" in
		*":$DIR:"* | *":$DIR/:"*) ;;
		*) "$AWS" configure set plugins.cli_legacy_plugin_path "$path:$DIR" $NO_PROMPT </dev/null ;;
		esac
		case ":$(entry_field cli_legacy_plugin_path 2):" in *":$DIR:"* | *":$DIR/:"*) ;; *) not_written ;; esac
		add_package_entry
	fi

	command_works || fail "the AWS CLI could not load the plugin."
	ROLLBACK=no
	rm -rf "$DIR/aws_sessions.old"
	say "Installed in $DIR/aws_sessions, loaded by the AWS CLI through $CONFIG."
	say "Start it with: aws portal (aws portal help for its options)"
}

uninstall() {
	installed=no
	if [ -f "$DIR/aws_sessions/web/index.html" ]; then installed=yes; fi
	if remove_settings; then
		say "The AWS CLI no longer loads aws_sessions through $CONFIG. The config from before is saved as $backup."
	elif [ $installed = yes ]; then
		fail "$CONFIG does not load aws_sessions, so the files in $DIR are kept: another config file may still load them. Run this again with AWS_CONFIG_FILE set to that file."
	else
		say "Nothing to uninstall: $CONFIG does not load aws_sessions."
	fi
	if [ $installed = yes ]; then
		if command -v "$AWS" >/dev/null 2>&1 && portal_known; then
			fail "the AWS CLI still loads aws_sessions from somewhere else than $CONFIG, so the files in $DIR are kept."
		fi
		rm -rf "$DIR/aws_sessions" "$DIR/aws_sessions.new" "$DIR/aws_sessions.old"
		rmdir "$DIR" 2>/dev/null || true
		say "Removed $DIR/aws_sessions."
	fi
}

$ACTION
