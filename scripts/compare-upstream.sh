#!/bin/sh
# Shows what changed upstream in the Paseo skills you copied into the context folder.
# Run it by hand after a Paseo update. It downloads and prints, and changes nothing.
#
#   sh scripts/compare-upstream.sh [-l] [new-tag]
#
# It reads <context folder>/upstream-skills.txt, one line per copied skill:
#
#   <skill folder> <Paseo tag the copy was taken from>      for example: paseo v0.22.3
#
# For each line it diffs the upstream SKILL.md at that tag against the one at new-tag
# (default: the installed Paseo version). Your own edits don't show up as drift this way.
# -l also prints your edits: the diff from the upstream file at the recorded tag to your copy.
#
# Exit status: 0 nothing changed upstream, 1 something changed, 2 something could not be checked.
set -u

RAW=https://raw.githubusercontent.com/getpaseo/paseo

usage() {
  echo "Usage: sh scripts/compare-upstream.sh [-l] [new-tag]" >&2
  exit 2
}

# Skill names and tags go into a URL and a file name, so keep them to plain characters.
plain() {
  case $1 in
    '' | *[!A-Za-z0-9._-]*) return 1 ;;
  esac
  return 0
}

show_local=0
new=
for arg in "$@"; do
  case $arg in
    -l) show_local=1 ;;
    -*) usage ;;
    *)
      [ -z "$new" ] || usage
      new=$arg
      ;;
  esac
done

dir=${PASEO_ONLY_SKILLS_DIR:-$HOME/.agents/paseo}
case $dir in
  "~") dir=$HOME ;;
  "~/"*) dir=$HOME/${dir#"~/"} ;;
esac
list=$dir/upstream-skills.txt
if [ ! -f "$list" ] || [ ! -r "$list" ]; then
  echo "Can't read $list. Add one line per copied skill: <skill folder> <Paseo tag>, for example: paseo v0.22.3" >&2
  exit 2
fi

if [ -z "$new" ]; then
  version=$(paseo --version 2>/dev/null | tail -n 1)
  if [ -z "$version" ]; then
    echo "Can't read the installed version with 'paseo --version'. Pass the tag, for example: v0.22.3" >&2
    exit 2
  fi
  new=v${version#v}
fi
if ! plain "$new"; then
  echo "'$new' doesn't look like a tag. Pass one like v0.22.3" >&2
  exit 2
fi

tmp=$(mktemp -d) || exit 2
trap 'rm -rf "$tmp"' EXIT

fetch() {
  curl -fsSL -g "$RAW/$1/skills/$2/SKILL.md" -o "$3"
}

# 0 the files are the same, 1 they differ, 2 they can't be compared.
same() {
  cmp -s "$1" "$2"
  rc=$?
  [ "$rc" -le 1 ] || rc=2
  return "$rc"
}

# Prints a diff. Returns 2 when diff itself failed.
show_diff() {
  diff -u -L "$1" -L "$2" "$3" "$4"
  [ "$?" -le 1 ] || return 2
  return 0
}

status=0
note() {
  [ "$status" -ge "$1" ] || status=$1
}

checked=0
# The second test keeps a last line that has no newline at its end.
while read -r name tag extra || [ -n "$name" ]; do
  case $name in '' | '#'*) continue ;; esac
  if ! plain "$name" || ! plain "$tag" || [ -n "$extra" ]; then
    echo "$name: skipped, its line should be: <skill folder> <Paseo tag>"
    note 2
    continue
  fi
  checked=$((checked + 1))
  mine=$dir/skills/$name/SKILL.md
  old=$tmp/$name.old.md
  next=$tmp/$name.new.md
  if ! fetch "$tag" "$name" "$old"; then
    echo "$name: can't download the upstream file at $tag"
    note 2
    continue
  fi

  # Your copy against the upstream file it came from.
  if [ ! -f "$mine" ]; then
    edits=missing
    echo "$name: no local copy at $mine"
    note 2
  else
    same "$old" "$mine"
    case $? in
      0) edits=no ;;
      1) edits=yes ;;
      *)
        edits=unknown
        echo "$name: can't compare $mine with upstream $tag"
        note 2
        ;;
    esac
  fi

  if [ "$tag" = "$new" ]; then
    echo "$name: copied from $new, nothing newer to compare"
  elif ! fetch "$new" "$name" "$next"; then
    echo "$name: can't download the upstream file at $new"
    note 2
  else
    same "$old" "$next"
    case $? in
      0) echo "$name: no upstream changes from $tag to $new. You can set its line to $new." ;;
      1)
        note 1
        echo "$name: upstream changed from $tag to $new"
        show_diff "upstream $name $tag" "upstream $name $new" "$old" "$next" || note 2
        case $edits in
          no) echo "$name: your copy has no edits, so you can replace it with the $new file." ;;
          yes) echo "$name: your copy has its own edits (see them with -l). Merge the changes above by hand." ;;
        esac
        echo "$name: afterwards set its line in $list to $new."
        ;;
      *)
        echo "$name: can't compare the upstream files at $tag and $new"
        note 2
        ;;
    esac
  fi

  if [ "$show_local" -eq 1 ]; then
    case $edits in
      no) echo "$name: your copy is the same as upstream $tag" ;;
      yes)
        echo "$name: your edits on top of upstream $tag"
        show_diff "upstream $name $tag" "$mine" "$old" "$mine" || note 2
        ;;
    esac
  fi
done <"$list"

if [ "$checked" -eq 0 ]; then
  echo "No skills listed in $list, so nothing was checked." >&2
  note 2
fi

exit "$status"
