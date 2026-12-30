---
'@clarusjs/theme-docs': patch
---

Search finds words in every script (#2030): Cyrillic, Greek, Devanagari and other pages are found by their own words, Chinese and Japanese text apart from the Latin next to it, and Latin letters that don't decompose (ł, ø, æ, ß, đ) stay in their words, folded as é is (Łódź is found by lodz). Term files of words outside a-z and 0-9 are named by their code points, so every index file name is ASCII.
