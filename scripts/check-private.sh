#!/usr/bin/env bash
# Fails if a word from the owner's private list appears in any file.
# The list has one word or phrase per line. Matched words are never printed.
# Exit codes: 0 no hits or no list, 1 hits, anything else is an error.
set -euo pipefail

list="${NONLINEAR_PRIVATE_WORDS:-}"
if [ -z "$list" ]; then
  # The default sits beside the main checkout, also when run from a worktree.
  git_dir="$(git rev-parse --path-format=absolute --git-common-dir)"
  list="$(dirname "$(dirname "$git_dir")")/nonlinear-private/private-words.txt"
fi
if [ ! -f "$list" ]; then
  echo "No private word list here, skipped."
  exit 0
fi
# Make a relative path absolute before changing folder.
list="$(cd "$(dirname "$list")" && pwd)/$(basename "$list")"
cd "$(git rev-parse --show-toplevel)"

# Tracked files, plus new files that are not ignored.
git ls-files -z --cached --others --exclude-standard | LIST="$list" perl -e '
  use strict;
  use warnings;
  use Encode qw(decode);

  my @patterns;
  open my $words, "<", $ENV{LIST} or do { print STDERR "Cannot read the private word list.\n"; exit 2 };
  while (my $raw = <$words>) {
    my $word = decode("UTF-8", $raw);
    $word =~ s/^\x{FEFF}|^\s+|\s+$//g;
    next if $word eq "";
    # Whole words only, on each side that ends in a letter or digit.
    my $before = $word =~ /^[\p{L}\p{N}]/ ? "(?<![\\p{L}\\p{N}])" : "";
    my $after  = $word =~ /[\p{L}\p{N}]$/ ? "(?![\\p{L}\\p{N}])" : "";
    my $middle = quotemeta $word;
    push @patterns, qr/$before$middle$after/i;
  }
  if (!@patterns) { print STDERR "The private word list is empty.\n"; exit 2 }

  my $hits = 0;
  local $/ = "\0";
  my @files = <STDIN>;
  chomp @files;
  $/ = "\n";
  for my $file (@files) {
    next unless -f $file;    # deleted but not yet staged
    open my $in, "<", $file or do { print STDERR "Cannot read $file\n"; exit 2 };
    while (my $raw = <$in>) {
      my $line = decode("UTF-8", $raw);
      $line =~ s/mmayasaurus/ /gi;    # the public GitHub user name is allowed
      if (grep { $line =~ $_ } @patterns) {
        print "$file:$.\n";
        $hits = 1;
      }
    }
    close $in;
  }
  exit $hits;
'
