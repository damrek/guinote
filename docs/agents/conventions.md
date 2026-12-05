# Conventions

## Git

- Commits use Conventional Commits in English, with no AI attribution or `Co-Authored-By`.
  Keep tests and docs in the same commit as the behavior.
- Branch names are English kebab-case with a Conventional prefix
  (`feat/online-weight-and-cache`), matching the commit type.

## Code style

- 2-space indent, double quotes, semicolons, `"use strict"` in the IIFE; keep section
  banners. There is no formatter, so these are manual and must not be normalized away.

## Language and frozen literals

- Keep Spanish domain terms and UI copy (`oros`, `arrastre`, `montar`, `fallar`, `baza`,
  `piedra`). Code identifiers are English.
- Persisted strings are frozen too: option values, `v: 1` save keys, card ids and asset
  names. `sungCantes` keeps its number list and `sungCanteSuits` adds the optional suit
  list.
- Rule-mode strings (`free`, `assist-partner`, `follow-suit`, `overtake`, `trump`,
  `free-void`) are consumed by UI and AI; change them in one commit with their consumers.
