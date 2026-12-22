---
'clarusjs': patch
---

In an island, an `@await` without `@catch` whose promise rejects now logs the error in development, naming the component (`[clarusjs] <name>: @await rejected and has no @catch`), instead of its pending content just disappearing. Production builds drop the message.
