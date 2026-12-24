---
"clarusjs": patch
---

A component whose top-level element is another component (`<card class="featured" />` on its own) now styles that component's top-level element with its `<style scoped>`, as a component with an element there does (#826). That root gets the class passed to the wrapper, which used to be lost, and, when the wrapper has scoped styles, its scope class as `cl-c-<id>-r`. The wrapper's rules reach the root and the content the wrapper passes in, not the inside of the child. A page's layouts are unchanged: a page's styles never reach them.
