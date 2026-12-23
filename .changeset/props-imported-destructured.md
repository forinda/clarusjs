---
'clarusjs': minor
---

`defProps<T>()` takes a type imported from another file when it's destructured (#1716): `const { title, done = false } = defProps<Task>()` names the props by the pattern and types each as the import's member (`Task['title']`), so `clarusjs check` reports a name the type lacks and a wrong value from a parent. The compiler still reads only the component's own file. Not destructured, an imported type is still an error, which now suggests destructuring.
