// The .tscl grammar, copied from the VS Code extension (packages/vscode/syntaxes): code blocks are coloured as the
// editor colours them. test/tscl-grammar.test.ts fails when the two differ: after changing the extension's grammar,
// run UPDATE=1 pnpm --filter @clarusjs/content exec vitest run test/tscl-grammar.test.ts to copy it here.
import type { LanguageRegistration } from 'shiki/core'

export const template = {
  "$schema": "https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json",
  "name": "clarusjs template",
  "scopeName": "text.html.tscl",
  "patterns": [
    {
      "include": "#bracket-heavy-line"
    },
    {
      "include": "#comment"
    },
    {
      "include": "#verbatim"
    },
    {
      "include": "#directive"
    },
    {
      "include": "#script"
    },
    {
      "include": "#block"
    },
    {
      "include": "#hole"
    },
    {
      "include": "#component"
    },
    {
      "include": "text.html.basic"
    }
  ],
  "repository": {
    "bracket-heavy-line": {
      "comment": "A line with 1,000 or more opening brackets is left plain. Each bracket in embedded TypeScript nests a scope, and with the bindings injection active the engine reads the whole scope stack at every token, so tokenizing such a line grows with the square of its nesting (seconds for 20,000). ponytail: only lines that start at the template's top level (or at the top level of a <script>); nesting built up across many lines, or inside a multi-line TypeScript block, is not capped (moving the bindings into this grammar, with no injection, would be the full fix).",
      "match": "^(?=(?:[^{(\\[]*+[{(\\[]){1000}).*"
    },
    "comment": {
      "name": "comment.block.tscl",
      "begin": "\\{\\{--",
      "end": "--\\}\\}",
      "beginCaptures": {
        "0": {
          "name": "punctuation.definition.comment.begin.tscl"
        }
      },
      "endCaptures": {
        "0": {
          "name": "punctuation.definition.comment.end.tscl"
        }
      }
    },
    "directive": {
      "patterns": [
        {
          "comment": "@import card from './card.tscl', @import type { T } from '…', @import './x.css'",
          "name": "meta.directive.import.tscl",
          "begin": "^\\x{FEFF}?\\s*(@)(import)\\b",
          "end": "$",
          "beginCaptures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "keyword.control.import.tscl"
            }
          },
          "patterns": [
            {
              "match": "\\b(type|from)\\b",
              "name": "keyword.control.import.tscl"
            },
            {
              "match": "[A-Za-z_$][\\w$-]*",
              "name": "variable.other.readwrite.alias.tscl"
            },
            {
              "include": "source.ts"
            }
          ]
        },
        {
          "comment": "@event name: type (#442): what a component sends its parent; the type is optional",
          "name": "meta.directive.event.tscl",
          "begin": "^\\x{FEFF}?\\s*(@)(event)\\s+([A-Za-z_$][\\w$-]*)\\s*(:)?",
          "end": "$",
          "beginCaptures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "storage.type.tscl"
            },
            "3": {
              "name": "variable.parameter.tscl"
            },
            "4": {
              "name": "punctuation.separator.key-value.tscl"
            }
          },
          "contentName": "meta.type.annotation.tscl",
          "patterns": [
            {
              "include": "source.ts#type"
            }
          ]
        },
        {
          "comment": "@extends input (#2065): the HTML element whose attributes a component takes",
          "match": "^\\x{FEFF}?\\s*(@)(extends)\\s+([A-Za-z][\\w-]*)\\s*$",
          "captures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "storage.type.tscl"
            },
            "3": {
              "name": "entity.name.tag.html"
            }
          }
        },
        {
          "comment": "@layout none (#456): the page renders without its folder and config layouts",
          "match": "^\\x{FEFF}?\\s*(@)(layout)\\s+(none)\\s*$",
          "captures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "storage.type.tscl"
            },
            "3": {
              "name": "constant.language.tscl"
            }
          }
        },
        {
          "comment": "@input name: type = default and @model name: type = default (type and default may span lines) — ends at its line; a type or default that opens a bracket continues until it closes (nested rules)",
          "name": "meta.directive.input.tscl",
          "begin": "^\\x{FEFF}?\\s*(@)(input|model|context)\\s+([A-Za-z_$][\\w$]*)\\s*(\\??:)",
          "end": "$",
          "beginCaptures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "storage.type.tscl"
            },
            "3": {
              "name": "variable.parameter.tscl"
            },
            "4": {
              "name": "punctuation.separator.key-value.tscl"
            }
          },
          "contentName": "meta.type.annotation.tscl",
          "patterns": [
            {
              "include": "source.ts#type"
            },
            {
              "include": "source.ts"
            }
          ]
        },
        {
          "comment": "@type Name<T> = … and @interface Name<T> extends … { … } — ends at its line; a type or default that opens a bracket continues until it closes (nested rules)",
          "name": "meta.directive.type.tscl",
          "begin": "^\\x{FEFF}?\\s*(@)(type|interface)\\s+([A-Za-z_$][\\w$]*)",
          "end": "$",
          "beginCaptures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "storage.type.tscl"
            },
            "3": {
              "name": "entity.name.type.tscl"
            }
          },
          "patterns": [
            {
              "include": "source.ts#type"
            },
            {
              "include": "source.ts"
            }
          ]
        },
        {
          "comment": "@attrs [tag | type]: the passed attributes, placed with [...]=\"$attrs\". Not a line of text with HTML in it (#1886 review): a < only as a generic, right after a name",
          "match": "^\\x{FEFF}?\\s*(@)(attrs)\\b((?:[^<\\s]|\\s(?!<)|(?<=[\\w$])<)*)$",
          "captures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "storage.type.tscl"
            },
            "3": {
              "patterns": [
                {
                  "include": "source.ts#type"
                }
              ]
            }
          }
        }
      ]
    },
    "script": {
      "name": "meta.embedded.block.script.tscl",
      "begin": "(<)(script)\\b([^>]*)(>)",
      "end": "(</)(script)\\s*(>)",
      "beginCaptures": {
        "1": {
          "name": "punctuation.definition.tag.begin.html"
        },
        "2": {
          "name": "entity.name.tag.html"
        },
        "3": {
          "name": "meta.attribute.html",
          "patterns": [
            {
              "include": "text.html.basic#attribute"
            }
          ]
        },
        "4": {
          "name": "punctuation.definition.tag.end.html"
        }
      },
      "endCaptures": {
        "1": {
          "name": "punctuation.definition.tag.begin.html"
        },
        "2": {
          "name": "entity.name.tag.html"
        },
        "3": {
          "name": "punctuation.definition.tag.end.html"
        }
      },
      "contentName": "source.ts",
      "patterns": [
        {
          "include": "#bracket-heavy-line"
        },
        {
          "include": "source.ts"
        }
      ]
    },
    "block": {
      "patterns": [
        {
          "comment": "@if (…) {, @else if (…) {, @for (item of list; track key) {, @await (…) {, @then (value) {, @catch (error) {, @transition (name, options) {",
          "name": "meta.block.control.tscl",
          "begin": "(@)(if|else\\s+if|for|await|then|catch|transition)\\s*(\\()",
          "end": "\\)",
          "beginCaptures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "keyword.control.flow.tscl"
            },
            "3": {
              "name": "meta.brace.round.ts"
            }
          },
          "endCaptures": {
            "0": {
              "name": "meta.brace.round.ts"
            }
          },
          "contentName": "meta.embedded.expression.tscl",
          "patterns": [
            {
              "match": "\\b(of|track|let)\\b",
              "name": "keyword.control.flow.tscl"
            },
            {
              "include": "source.ts"
            }
          ]
        },
        {
          "comment": "@else, @empty",
          "match": "(?:(?<=[\\s}])|^)(@)(else|empty|placeholder|transition)(?=\\s*(?:\\{|$))",
          "captures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "keyword.control.flow.tscl"
            }
          }
        },
        {
          "comment": "@slot('name', { item }) { … }: a fill that receives what the slot passes (#455), named as TypeScript",
          "name": "meta.block.slot.tscl",
          "begin": "(@)(slot)\\s*(\\()\\s*(['\"][^'\"]*['\"])\\s*(,)",
          "end": "\\)",
          "beginCaptures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "keyword.control.flow.tscl"
            },
            "3": {
              "name": "meta.brace.round.ts"
            },
            "4": {
              "name": "string.quoted.tscl"
            },
            "5": {
              "name": "punctuation.separator.comma.tscl"
            }
          },
          "endCaptures": {
            "0": {
              "name": "meta.brace.round.ts"
            }
          },
          "contentName": "meta.embedded.expression.tscl",
          "patterns": [
            {
              "include": "source.ts"
            }
          ]
        },
        {
          "comment": "@slot('name') { … }",
          "match": "(@)(slot)\\s*(\\()\\s*(['\"][^'\"]*['\"])\\s*(\\))",
          "captures": {
            "1": {
              "name": "punctuation.definition.keyword.tscl"
            },
            "2": {
              "name": "keyword.control.flow.tscl"
            },
            "3": {
              "name": "meta.brace.round.ts"
            },
            "4": {
              "name": "string.quoted.tscl"
            },
            "5": {
              "name": "meta.brace.round.ts"
            }
          }
        }
      ]
    },
    "hole": {
      "comment": "{{ expression }}",
      "name": "meta.embedded.expression.tscl",
      "begin": "\\{\\{(?!--)",
      "end": "\\}\\}",
      "beginCaptures": {
        "0": {
          "name": "punctuation.section.embedded.begin.tscl"
        }
      },
      "endCaptures": {
        "0": {
          "name": "punctuation.section.embedded.end.tscl"
        }
      },
      "contentName": "source.ts",
      "patterns": [
        {
          "include": "source.ts#expression"
        }
      ]
    },
    "component": {
      "comment": "A component tag: any name that isn't an HTML element (HTML's grammar would mark <card> as unrecognized).",
      "name": "meta.tag.component.tscl",
      "begin": "(</?)(?!(?:a|abbr|address|area|article|aside|audio|b|base|bdi|bdo|blockquote|body|br|button|canvas|caption|cite|code|col|colgroup|data|datalist|dd|del|details|dfn|dialog|div|dl|dt|em|embed|fieldset|figcaption|figure|footer|form|h1|h2|h3|h4|h5|h6|head|header|hgroup|hr|html|i|iframe|img|input|ins|kbd|label|legend|li|link|main|map|mark|math|menu|meta|meter|nav|noscript|object|ol|optgroup|option|output|p|param|picture|pre|progress|q|rp|rt|ruby|s|samp|script|search|section|select|slot|small|source|span|strong|style|sub|summary|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead|time|title|tr|track|u|ul|var|video|wbr)(?![\\w-]))([A-Za-z][\\w-]*)(?=[\\s/>])",
      "end": "(/?>)",
      "beginCaptures": {
        "1": {
          "name": "punctuation.definition.tag.begin.html"
        },
        "2": {
          "name": "entity.name.tag.component.tscl"
        }
      },
      "endCaptures": {
        "1": {
          "name": "punctuation.definition.tag.end.html"
        }
      },
      "patterns": [
        {
          "include": "text.html.basic#attribute"
        }
      ]
    },
    "verbatim": {
      "comment": "<tag verbatim>…</tag>: its content as written, not template syntax. A void or self-closing element has no body.",
      "name": "meta.element.verbatim.tscl",
      "begin": "(<)(?!(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\\b)([A-Za-z][\\w-]*)(?=(?:[^>\"']|\"[^\"]*\"|'[^']*')*?\\sverbatim(?=[\\s/>]))((?:[^>\"']|\"[^\"]*\"|'[^']*')*)(?<!/)(>)",
      "end": "(</)(\\2)\\s*(>)",
      "beginCaptures": {
        "1": {
          "name": "punctuation.definition.tag.begin.html"
        },
        "2": {
          "name": "entity.name.tag.html"
        },
        "3": {
          "name": "meta.tag.verbatim.tscl",
          "patterns": [
            {
              "include": "text.html.basic#attribute"
            }
          ]
        },
        "4": {
          "name": "punctuation.definition.tag.end.html"
        }
      },
      "endCaptures": {
        "1": {
          "name": "punctuation.definition.tag.begin.html"
        },
        "2": {
          "name": "entity.name.tag.html"
        },
        "3": {
          "name": "punctuation.definition.tag.end.html"
        }
      }
    },
    "svg-binding": {
      "comment": "Bindings on svg and math elements, whose attributes the HTML grammar scopes like their text: one line each, so text that looks like one can't run past its line (#1884 review).",
      "patterns": [
        {
          "name": "meta.attribute.model.tscl",
          "match": "(\\[\\()([\\w.:-]+)(\\)\\])\\s*(=)\\s*(\")([^\"]*)(\")",
          "captures": {
            "1": {
              "name": "punctuation.definition.attribute.tscl"
            },
            "2": {
              "name": "entity.other.attribute-name.tscl"
            },
            "3": {
              "name": "punctuation.definition.attribute.tscl"
            },
            "4": {
              "name": "punctuation.separator.key-value.html"
            },
            "5": {
              "name": "punctuation.definition.string.begin.html"
            },
            "6": {
              "name": "meta.embedded.expression.tscl",
              "patterns": [
                {
                  "include": "source.ts#expression"
                }
              ]
            },
            "7": {
              "name": "punctuation.definition.string.end.html"
            }
          }
        },
        {
          "name": "meta.attribute.property.tscl",
          "match": "(\\[)([\\w.:-]+)(\\])\\s*(=)\\s*(\")([^\"]*)(\")",
          "captures": {
            "1": {
              "name": "punctuation.definition.attribute.tscl"
            },
            "2": {
              "name": "entity.other.attribute-name.tscl"
            },
            "3": {
              "name": "punctuation.definition.attribute.tscl"
            },
            "4": {
              "name": "punctuation.separator.key-value.html"
            },
            "5": {
              "name": "punctuation.definition.string.begin.html"
            },
            "6": {
              "name": "meta.embedded.expression.tscl",
              "patterns": [
                {
                  "include": "source.ts#expression"
                }
              ]
            },
            "7": {
              "name": "punctuation.definition.string.end.html"
            }
          }
        },
        {
          "name": "meta.attribute.event.tscl",
          "match": "(\\()([\\w.:-]+)(\\))\\s*(=)\\s*(\")([^\"]*)(\")",
          "captures": {
            "1": {
              "name": "punctuation.definition.attribute.tscl"
            },
            "2": {
              "name": "entity.other.attribute-name.tscl"
            },
            "3": {
              "name": "punctuation.definition.attribute.tscl"
            },
            "4": {
              "name": "punctuation.separator.key-value.html"
            },
            "5": {
              "name": "punctuation.definition.string.begin.html"
            },
            "6": {
              "name": "meta.embedded.expression.tscl",
              "patterns": [
                {
                  "include": "source.ts"
                }
              ]
            },
            "7": {
              "name": "punctuation.definition.string.end.html"
            }
          }
        }
      ]
    }
  },
  "injections": {
    "L:text.html.tscl (meta.element.structure.svg.html | meta.element.structure.math.html) -meta.tag -meta.attribute -comment -meta.embedded.expression.tscl -string -meta.element.verbatim.tscl": {
      "patterns": [
        {
          "include": "#verbatim"
        },
        {
          "include": "#comment"
        },
        {
          "include": "#block"
        },
        {
          "include": "#hole"
        },
        {
          "include": "#svg-binding"
        }
      ]
    }
  }
}

export const bindings = {
  "$schema": "https://raw.githubusercontent.com/martinring/tmlanguage/master/tmlanguage.json",
  "name": "clarusjs template bindings",
  "scopeName": "text.html.tscl.bindings",
  "injectionSelector": "L:text.html.tscl meta.tag -comment -meta.embedded.expression.tscl",
  "patterns": [
    {
      "name": "meta.attribute.model.tscl",
      "begin": "(\\[\\()([\\w.:-]+)(\\)\\])\\s*(=)\\s*(\")",
      "end": "\"",
      "beginCaptures": {
        "1": {
          "name": "punctuation.definition.attribute.tscl"
        },
        "2": {
          "name": "entity.other.attribute-name.tscl"
        },
        "3": {
          "name": "punctuation.definition.attribute.tscl"
        },
        "4": {
          "name": "punctuation.separator.key-value.html"
        },
        "5": {
          "name": "punctuation.definition.string.begin.html"
        }
      },
      "endCaptures": {
        "0": {
          "name": "punctuation.definition.string.end.html"
        }
      },
      "contentName": "meta.embedded.expression.tscl",
      "patterns": [
        {
          "include": "source.ts#expression"
        }
      ]
    },
    {
      "name": "meta.attribute.property.tscl",
      "begin": "(\\[)([\\w.:-]+)(\\])\\s*(=)\\s*(\")",
      "end": "\"",
      "beginCaptures": {
        "1": {
          "name": "punctuation.definition.attribute.tscl"
        },
        "2": {
          "name": "entity.other.attribute-name.tscl"
        },
        "3": {
          "name": "punctuation.definition.attribute.tscl"
        },
        "4": {
          "name": "punctuation.separator.key-value.html"
        },
        "5": {
          "name": "punctuation.definition.string.begin.html"
        }
      },
      "endCaptures": {
        "0": {
          "name": "punctuation.definition.string.end.html"
        }
      },
      "contentName": "meta.embedded.expression.tscl",
      "patterns": [
        {
          "include": "source.ts#expression"
        }
      ]
    },
    {
      "name": "meta.attribute.event.tscl",
      "begin": "(\\()([\\w.:-]+)(\\))\\s*(=)\\s*(\")",
      "end": "\"",
      "beginCaptures": {
        "1": {
          "name": "punctuation.definition.attribute.tscl"
        },
        "2": {
          "name": "entity.other.attribute-name.tscl"
        },
        "3": {
          "name": "punctuation.definition.attribute.tscl"
        },
        "4": {
          "name": "punctuation.separator.key-value.html"
        },
        "5": {
          "name": "punctuation.definition.string.begin.html"
        }
      },
      "endCaptures": {
        "0": {
          "name": "punctuation.definition.string.end.html"
        }
      },
      "contentName": "meta.embedded.expression.tscl",
      "patterns": [
        {
          "include": "source.ts"
        }
      ]
    },
    {
      "comment": "{{ }} inside a plain attribute value",
      "name": "meta.embedded.expression.tscl",
      "begin": "\\{\\{",
      "end": "\\}\\}",
      "beginCaptures": {
        "0": {
          "name": "punctuation.section.embedded.begin.tscl"
        }
      },
      "endCaptures": {
        "0": {
          "name": "punctuation.section.embedded.end.tscl"
        }
      },
      "contentName": "source.ts",
      "patterns": [
        {
          "include": "source.ts"
        }
      ]
    }
  ]
}

/** For Shiki: the template grammar (HTML and TypeScript inside it) and its bindings, injected into its tags. */
export const tscl = [
  { ...template, name: 'tscl', embeddedLangs: ['html', 'typescript', 'css'] },
  { ...bindings, name: 'tscl-bindings', injectTo: ['text.html.tscl'], embeddedLangs: ['typescript'] },
] as unknown as LanguageRegistration[]
