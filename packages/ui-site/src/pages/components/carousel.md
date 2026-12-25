---
title: "Carousel"
group: "Media"
order: 20
description: "Slides side by side on CSS scroll-snap, with previous and next buttons and a dot per slide."
---

# Carousel

<p class="td-lead">Slides side by side on CSS scroll-snap, with previous and next buttons and a dot per slide.</p>

<div class="demo-frame"><carousel-demo /></div>

## When to use

<when-to-use name="carousel" />

## Usage

Put the slides inside, one element each (a `<div>` or an `<article>`: each slide gets `role="group"`, which a `<figure>` doesn't allow), and say how many in `count`: one dot each.

- **Scrolling is the browser's:** the track is a scroll-snap row, so a swipe, a trackpad, the scrollbar or the arrow keys (on the focused track) move it, and it snaps to a slide. Without JavaScript all of that still works, and the buttons are hidden.
- **The buttons and dots** scroll to the previous, next or chosen slide; the dot of the slide in view is `aria-current`, and previous and next are disabled at the ends. The scroll is smooth unless the visitor asks for reduced motion.
- **Screen readers** hear a carousel with its `label`, and each slide as "2 of 3" (WAI-ARIA's carousel pattern). It never moves on its own: no autoplay to pause.
- **Several in view:** set the slides' width (`flex-basis: 50%`) and the dots follow the slide at the start.

<<< ../../registry/carousel-demo.tscl

## Examples

### Product photos

One photo at a time, each with a caption that says what it shows (and is its text alternative).

<div class="demo-frame"><carousel-gallery-demo /></div>

<<< ../../registry/carousel-gallery-demo.tscl

### Getting started

First-run tips as cards: swipe or use the dots, one thing to do on each.

<div class="demo-frame"><carousel-onboarding-demo /></div>

<<< ../../registry/carousel-onboarding-demo.tscl

## API

<component-api name="carousel" />

## Keyboard

<key-table name="carousel" />

## Source

Copy it into `src/components/ui/` as `carousel.tscl`: in plain CSS, or in Tailwind classes (switch below; the Tailwind version needs `tailwind.css`).

<source-flavor name="carousel">

<<< ../../registry/carousel.tscl

<<< ../../registry/carousel.tw.tscl

</source-flavor>

## Styling

- **On the root:** `class`, `style`, `id`, `aria-*` and `data-*` written on the tag land on its root element; `class` and `style` merge with its own.
- **Selectors:** `data-part` names `carousel`, `carousel-track`, `carousel-controls`, `carousel-button`, `carousel-dots` and `carousel-dot`; the slides are the track's children.
- **Your rules win:** every rule here has zero specificity (`:where()`) and sits in `@layer components`, so your own CSS and Tailwind utilities override it.

## Needs

<needs name="carousel" />
