---
"clarusjs": minor
---

The forms markers `data-cl-step`, `data-cl-field`, `data-cl-message` and `data-cl-swap` written on a component's tag now land on its root element, as other `data-*` attributes do: `<address-step id="address" data-cl-step />` makes the component a step of the form around it. They were dropped, with every `data-cl-` attribute, so a step component had to mark its own root. Only what's written on the tag (as is or bound) counts: from a spread (`[...]`) they're still dropped, and so are the framework's other `data-cl-` attributes, so data passed in can't mark a step or fake the runtime's wiring.
